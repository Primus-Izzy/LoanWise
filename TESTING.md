# LoanWise test report

Version 1.1.0, last tested 2026-12-02 (every suite re-run after the final sync of the shared tooling).

## How this version was made

Two improvement efforts started from the same January 2026 code: the owner's remediation of August 2026 (the owner's latest version, which added currencies, mortgages, lending profiles, affordability, refinance, payment frequencies, APR and an inputs sheet) and our January review (22 bugs, listed below). This version starts from the owner's files (`Code.gs`, `Currency.gs`, `Mortgage.gs`, `sidebar.html`, `appsscript.json`; `specs/` from the owner's `.kiro/specs`, identical to the January copy). Every bug from our review was checked against the owner's code, and our fixes and features were ported where they were still missing. `Currency.gs` is unchanged: it is a shared module, identical in the owner's other money add-ons.

Line numbers in the tables below refer to the owner's version (`/home/user/gsheet/LoanWise/`, August 2026) unless they say "January".

## How it was tested

| Layer | Command | What it does | Result |
|---|---|---|---|
| Static checks | `npm run check` (also part of `npm test`) | Parses server and client code, checks every `google.script.run` target, menu handler and HTML file, typechecks Apps Script calls against the official typings, compares manifest scopes with the code, inline handlers and unescaped `innerHTML`. | 0 errors, 0 warnings |
| Runtime smoke tests | `npm test` (`test/smoke.test.mjs`) | Loads the code in the Apps Script mock, builds the menu in `AuthMode.NONE` and `FULL`, runs `onInstall` and every menu item. | pass |
| Unit tests | `npm test` (`test/loanwise.test.mjs`) | 16 tests through the mock runtime (list below). | 16/16 pass (`npm test`: 30 tests, 30 pass) |
| Browser flows | `npm run test:ui` (`test-ui/loanwise-flows.test.mjs`) | Drives the sidebar in headless Chromium at 300 px with `google.script.run` wired to the server code, step by step through every tab; fails on page errors and on return values `google.script.run` could not deliver. | 10/10 steps pass |
| Generic browser test | `npm run test:ui` (`test-ui/ui.test.mjs`) | Fills fields and clicks every visible button. | pass (`npm run test:ui`: 13 tests, 13 pass) |
| Owner's checkers | 24 checkers from the owner's `tools/` run on the final `src/` | See "The owner's checkers" below. | all clean except one deliberate dead-code finding |
| Independent math | Python, exact rational arithmetic (`fractions`) | The same rules computed without floating point; APR by a separate bisection on the payment list. | every figure asserted in the tests agrees |

### How the math was verified

Expected values come from an independent implementation in exact rational arithmetic: the payment from the PMT formula for the actual number of payments, rounded half-up to the cent; each period's interest rounded half-up; the last payment pays off what is left. The monthly payments agree with the values published by common mortgage calculators.

| Loan | Payment | Last payment | Payments | Total interest |
|---|---|---|---|---|
| 200,000 at 6%, 30 years, monthly | 1,199.10 | 1,200.14 | 360 | 231,677.04 (APR 6.00%; 6.14% with 3,000 fees) |
| 200,000 at 6%, 30 years, + 100 extra a month | 1,199.10 | 602.79 | 295 | 182,538.19 (saves 49,138.85; APR still 6.00%) |
| 200,000 at 6%, 30 years, biweekly, + 50 extra | 553.17 | 369.08 | 629 (instead of 780) | 179,159.84 (instead of 231,464.10) |
| 350,000 at 11.25%, 20 years: monthly / semi-monthly / biweekly / weekly / quarterly | 3,672.40 / 1,835.06 / 1,693.82 / 846.67 / 11,044.56 | 3,668.97 / 1,831.94 / 1,691.73 / 833.32 / 11,045.05 | 240 / 480 / 520 / 1,040 / 80 | 531,372.57 / 530,825.68 / 530,784.31 / 530,523.45 / 533,565.29 |
| 1,000 at 12%, 1 year | 88.85 | 88.84 | 12 | 66.19 (every row checked) |
| 10,000 at 0%, 1 year | 833.33 | 833.37 | 12 | 0 |
| 1,000 at 12%, 0.3 years | 256.28 | 256.29 | 4 | 25.13 |
| 100,000 and 200,000 at 5%, 15 years | 790.79 / 1,581.59 | | 180 | 42,343.24 / 84,685.48 |

The owner's version computed interest as balance x (rate / 100 / payments per year) and drifted at half-cent ties: it gave 84,685.46 for the 200,000 loan above. Interest is now computed as balance x rate / (100 x payments per year), which agrees with exact arithmetic on every case above.

## Our January bugs, checked against the owner's version

10 of the 22 were already fixed in the owner's version; 12 were still present (fully or partly) and are fixed here.

| # | January finding | In the owner's version | Decision |
|---|---|---|---|
| 1 | Schedules ended with a balance (1.03 unpaid on 200,000 / 6% / 30 years) | Fixed: the last period absorbs the residual (`Code.gs:119-124`) | Kept their rule (the rewritten loop still pays off the balance in the last period and absorbs a one-cent residual) |
| 2 | `setMonth()` rolled month ends over (Jan 31, then Mar 3) | Still present (`Code.gs:104-110`) | Fixed: dates are calendar keys; the 31st becomes the last day of shorter months |
| 3 | `new Date('yyyy-mm-dd')` is midnight UTC, so dates showed a day early west of UTC | Still present (`Code.gs:101`) | Fixed: dates are created at midnight in the spreadsheet's time zone |
| 4 | 0% loans had an unrounded payment | Still present (`Code.gs:70-71`: 142.857142...) | Fixed: rounded to the cent, the last payment takes the leftover |
| 5 | Validation let `NaN`, any rate, negative extra payments and fractional terms through | Partly: the sidebar validates, the server does not (`Code.gs:63` lets `NaN` through); the payment was worked out for `years x 12` periods (`Code.gs:68`) but the schedule used the rounded count (`Code.gs:95`), so 0.3 years gave 3 payments of 284.19 and a last one of 170.87 | Fixed: server-side parsing and validation with friendly messages; the payment uses the actual number of payments |
| 6 | A second schedule the same day overwrote the first | Fixed (`getUniqueSheetName`) | Kept, plus a document lock so two quick clicks cannot pick the same name |
| 7 | Summary values written as "$..." text, US dollar formats, mm/dd/yyyy dates, UTC date in the sheet name | Still present (`Code.gs:202`, `212-215`, `247`, `251`, `338`, `360`, `373`), and the sheets ignored the owner's own currency choice | Fixed: numbers with the chosen currency's number format, real percentages, `yyyy-mm-dd` dates, sheet names in the spreadsheet's time zone |
| 8 | "Savings vs Loan 1" compared total paid; invalid scenarios silently dropped | Still present (`Code.gs:307-311`; drops at `Code.gs:292` and `sidebar.html:1353`) | Fixed: the saving compares interest plus up-front fees; a partly filled scenario is named in an error, a blank one is ignored |
| 9 | Quick Loan Calculator read "250,000" as 250 and showed "$NaN" | Still present (`Code.gs:409-423`) | Fixed: text such as "250,000" or "4.5%" is understood, errors are friendly, totals are shown in the chosen currency |
| 10 | "Compare Loans" only showed a message | Still present (`Code.gs:430-436`) | Fixed: opens the sidebar on the Compare tab |
| 11 | `createAddonMenu('LoanWise')` takes no argument | Fixed | Kept |
| 12 | Help promised "Visualize payment breakdowns"; no chart existed | Still present (`Code.gs:53`, README) | Fixed: yearly totals and a stacked principal vs interest chart in every schedule sheet (ported); Help describes the real tools |
| 13 | Schedules contained `Date` objects, which `google.script.run` cannot return | Still present and now visible: the owner's sidebar calls these functions directly, so Calculate loan (`sidebar.html:959`), the schedule result (`975`), Calculate mortgage (`1117`) and Read inputs from sheet (`1468`, `Code.gs:633`) all received `null` and showed an error | Fixed: dates are `yyyy-MM-dd` text in the spreadsheet's time zone; every sidebar call is checked by the flow test |
| 14 | Totals row without number format | Still present (`Code.gs:259-266`) | Fixed: currency format. (`insertSheet()` already activates the new sheet, so the other half of the January finding was not a real problem.) |
| 15 | The sidebar rejected a 0% rate | Fixed | Kept |
| 16 | Totals computed in the browser, "Payoff Date: 30 years", lost trailing zeros | Fixed (server summary, fixed decimals) | Kept |
| 17 | `showTab()` relied on the global `event` | Fixed (`showTab(name, this)`) | Kept |
| 18 | Default date from `toISOString()` (tomorrow in the evening in the Americas) | Fixed (local date) | Kept; the spreadsheet's date replaces it while the field is untouched |
| 19 | Results inserted with `innerHTML` without escaping | Fixed (`textContent` everywhere) | Kept |
| 20 | Blocking `alert()`s; buttons stayed active so a double click created two sheets | Partly: inline messages, but buttons stay active (`sidebar.html:374-375`, `463`, `572`) | Fixed: every button is disabled while its request runs |
| 21 | Labels not linked; `step="1000"` | Fixed | Kept |
| 22 | No `appsscript.json` | Fixed | Kept; the time zone changed from `Africa/Lagos` to `Etc/UTC` (dates use the spreadsheet's zone) |

## New bugs found in the owner's version

| # | Where | Symptom | Fix |
|---|---|---|---|
| 1 | `Code.gs:109` | Weekly and biweekly dates advanced by 365/52 = 7.02 days, so payment 72 of a Monday loan fell on a Tuesday and payment 520 on a Thursday | Exactly 7 and 14 days |
| 2 | `Code.gs:105-109` | Semi-monthly payments every 15.2 days drifted across the month | The first payment's day and 15 days later, every month |
| 3 | `Code.gs:106` | Quarterly payments rolled month ends over (Jan 31, then May 1) | Calendar months, clamped |
| 4 | `Code.gs:164`, `Mortgage.gs:269` | The APR used the level payment over the shortened count, so extra payments lowered it: 5.17% for a 6% loan with no fees | `calculateAPR` also takes the list of actual payments (the level-payment form is kept); 6.00% |
| 5 | `Code.gs:552-580` | Creating the inputs sheet again overwrote every typed value with its default (and would flatten a formula) | Values and formulas in column B are kept; the message says how many |
| 6 | `Code.gs:510`, `Mortgage.gs:79`, `90` | `setLendingProfileChoice` returned the raw profile, whose tiers hold `Infinity`, through `google.script.run` | Returns the public profile fields only |
| 7 | `Mortgage.gs:299-300` | Afford: a blank contribution arrives as `null`, `Number(null)` is 0, so 0% was used instead of the market minimum; negative debts and rates were not checked | Blank uses the profile minimum; friendly errors |
| 8 | `sidebar.html:1256`, `1258` | Refinance: a blank rate was sent as 0% | Both rates are required |
| 9 | `sidebar.html:994`, `1135`, `Code.gs:163` | "Total cost of borrowing" labelled a figure that includes the principal | "Total incl. fees" / "Total incl. fees & running costs"; the comparison adds a real interest-plus-fees figure |
| 10 | `sidebar.html:1160-1197` | Mortgage "Write schedule to sheet" rebuilt the loan from the current form fields, not from the mortgage on screen | `createMortgageScheduleSheet` recomputes the same split from the calculated input; the sheet shows the property price, contribution and loan-to-value |
| 11 | `sidebar.html:1033-1036`, `Code.gs:441-451` | Extra payment impact always used monthly payments | Uses the chosen frequency; shows time saved and the new payoff date |
| 12 | `Code.gs:112` | Interest lost precision at half-cent ties (84,685.46 instead of 84,685.48 above) | Computed as balance x rate / (100 x payments per year) |
| 13 | `Mortgage.gs:148-152` | An unknown frequency silently meant monthly | An error in calculations; a warning (and monthly) when read from the inputs sheet; "Bi-weekly", "semi monthly" and "fortnightly" are understood |
| 14 | `Code.gs:37` | The sidebar asked for 400 px; sidebars are always 300 px | Removed |
| 15 | `sidebar.html:712-719` | Negative amounts showed as "₦-1,234.00" | "-₦1,234.00" |
| 16 | `Code.gs:172`, `278`, `322`, `388`, `474`, `542`, `599`, `637` | Errors reached the user as "Error: ..." (`error.toString()`) | The message only |
| 17 | `Code.gs:680` | `include()` was never used | Removed |

## Features ported from our January review

- Calendar-correct payment dates created in the spreadsheet's time zone, and robust number parsing with friendly messages.
- Yearly totals and a stacked principal vs interest chart in the schedule sheet; Extra Principal and Cumulative Interest columns.
- Comparison names (stored as text when they look like formulas, numbers or dates), the cheapest scenario highlighted, the lowest payments named, invalid scenarios reported by name.
- Quick Loan Calculator: thousands separators, totals, last payment.
- Compare Loans opens the Compare tab; Help describes the actual tools.
- Document lock around sheet creation; buttons disabled while working; last payment and principal/interest share in the results.

## The owner's features

All kept and tested: the 42 currencies (sidebar and **Set currency** menu, number formats in every sheet), the 13 lending profiles with their equity labels, tiers and debt-to-income limits, payment frequencies, the Mortgage, Afford and Refinance tabs, APR and fees, running costs, the inputs sheet (menu and sidebar), and the Quick Loan Calculator.

Removed: nothing of theirs, except the unused `include()` helper and the `schedule` list in `calculateMortgage`'s result, which the sidebar never used. The GOOGLEFINANCE helpers in `Currency.gs` (`exchangeRateFormula`, `writeConversionBlock`) are kept unchanged although no LoanWise feature calls them, because the module is shared with the owner's other add-ons; no document claims currency conversion.

## What the tests cover

Unit tests (`test/loanwise.test.mjs`):

1. The owner's menu items in `AuthMode.NONE`, Compare Loans opening the Compare tab, Help text.
2. Payments for eight loans against published values (text input included); the full schedule reaches the sidebar as plain data.
3. A 30-year loan repaying exactly 200,000; a 12-month table row by row.
4. All five frequencies against the exact reference, and the owner's five `finance.js` loans: ends at zero, principal repaid, interest against the annuity formula, no balloon.
5. Payment dates for monthly, quarterly, semi-monthly, biweekly and weekly loans.
6. Schedule sheet dates in Los Angeles and Tokyo spreadsheets; the sheet name in the spreadsheet's zone; a second sheet gets "(2)".
7. The schedule sheet: summary, chosen currency's number format (NGN, JPY), totals formulas, yearly totals, chart.
8. Extra payment impact (monthly, version 1.0 argument list, biweekly); APR from actual payments with and without fees; the level-payment `calculateAPR` form.
9. 0% loans.
10. Friendly errors for ten kinds of bad input; nothing created; the fractional-term payment.
11. Mortgage: equity split, NHF tier check (meets / below), running costs, plain result, schedule sheet with the purchase.
12. Comparison: names, blank and partly filled scenarios, interest plus fees, APR, savings with different amounts, fair payment ranking, saved sheet, formula-looking name kept as text.
13. Quick Loan Calculator: currency, separators, invalid input, Cancel.
14. Currency and lending profile: options, profile without `Infinity`, currency adoption and override, menu picker valid and unknown.
15. Inputs sheet: create, read back (number, text number, formula, frequency alias, date in Tokyo), warnings, second setup keeps values and formulas.
16. Affordability (blank contribution, invalid rate, no room) and refinance (break-even, worse terms, invalid rate).

Browser flows (`test-ui/loanwise-flows.test.mjs`): options load and the page fits 300 px; Loan result with payoff date and split bar; extra payment impact; write schedule; mortgage (percent and amount derive each other, the sheet uses the calculated mortgage); Afford; Refinance (blank rate refused); Compare (partly filled scenario named, HTML in a name shown as text, cheapest highlighted, sheet written); inputs sheet read into the Loan tab; currency change; Compare Loans opening the Compare tab.

## The owner's checkers

Run from a copy of the owner's `tools/` on the final `src/` laid out as `layout/LoanWise/`:

| Checker | Result |
|---|---|
| wiring, callgraph, apisig, honesty, scopes, addon, tz, stub, xss, smoke, ux | 0 findings |
| run | 9 functions executed, 0 errors |
| silent, formula, blast | 3 menu items / transforms, 0 problems |
| finance | 53 invariants held, 0 broken |
| idtest, crud, undo, preview, locale, logic, injection | nothing applicable to LoanWise (0 cases) |
| dead | 1: `writeConversionBlock` (the same finding as on the owner's version; kept, see above) |
| fix-labels `--dry` | would fix 0 labels |

Where the checkers differ: our static checker has no dead-code rule; the owner's `dead.js` reports the shared `Currency.gs` helper, kept on purpose. The owner's mock returns `{}` from the chart builder's methods, so a chained `sheet.newChart().setChartType(...).addRange(...)` (the documented `EmbeddedChartBuilder` usage) would throw there; none of the owner's checkers calls `createAmortizationSheet`, so this did not affect any result.

## Mock notes

- `uiResponses.promptText` gives the same answer to every prompt, so the Quick Loan Calculator test uses one value for the amount, rate and term.
- Arrays returned by `rt.call` come from the mock's own JavaScript realm and fail `deepStrictEqual` against test arrays; structured results are compared through `rt.callFromClient`, which JSON round-trips them like `google.script.run`.
- No mock change was needed.

## Known limitations

- Fixed-rate loans only: no variable rates, interest-only or balloon periods.
- Interest per period is the yearly rate divided by the payments per year, rounded to two decimals; lenders that charge daily interest or round differently will differ slightly.
- The extra payment is the same with every payment from the first one; one-time extra payments are not modelled.
- The term is rounded to whole payment periods.
- Affordability and refinance use monthly payments.
- Lending profile thresholds are typical market guidance from the owner's research; they are not a lender's terms and are not checked against live data.
- The currency is a display choice: amounts are not converted.
- The comparison's saving is a simple difference in money and does not discount future payments; the APR is shown for a rate comparison.

## Manual checklist in Google Sheets

1. Install a test deployment, open a spreadsheet, choose **Extensions > LoanWise > Open LoanWise**; the authorization prompt lists only the two scopes in `appsscript.json`, and no authorization error appears while using any tab.
2. Loan: 200,000 at 6% for 30 years, monthly, first payment 2027-01-01: payment 1,199.10, total interest 231,677.04, APR 6%, payoff 2056-12-01, last payment 1,200.14.
3. **Write schedule to sheet**: the last ending balance is 0.00 and Principal + Extra Principal in the TOTALS row add up to 200,000.00 (the WAVES.md check: final-period rounding, totals repay the principal exactly); the yearly totals and the chart are next to the schedule.
4. Set the spreadsheet's time zone to America/Los_Angeles (File > Settings) and write a schedule whose first payment is January 31: the dates read Jan 31, Feb 28 (or 29), Mar 31, not a day early.
5. Write a second schedule the same day: a "(2)" sheet appears and the first is unchanged. Double-click **Write schedule to sheet**: only one sheet is added.
6. Enter 100 in Extra per payment and click **Calculate impact**: interest saved 49,138.85, time saved 5 years 5 months; Calculate loan still shows APR 6%.
7. Choose Weekly: the schedule's dates are 7 days apart on the same weekday.
8. Choose GBP in the sidebar: results show £, and a new schedule sheet shows £ amounts. **Extensions > LoanWise > Set currency** with BTC: the confirmation shows ₿1,234,567.89000000.
9. Mortgage with the "Nigeria — National Housing Fund" profile: price 30,000,000 and 30%: loan 21,000,000, loan-to-value 70%, "meets the 30%" note; with 5%, a warning. **Write schedule to sheet** shows the property price and contribution.
10. Afford with the contribution left blank uses the profile's minimum; Refinance with a blank current rate asks for it.
11. Compare: two named scenarios, one with up-front fees: the cheapest is highlighted; **Write comparison to sheet**; a name starting with "=" stays text.
12. **Create inputs sheet**, type values (including a formula such as `=10+5` in Term), then **Read inputs from sheet** on the Loan tab. Create the inputs sheet again: every value and the formula are still there (the DEPLOYMENT.md "run setup a second time" check and the LIVE_TEST_FINDINGS formula-preservation rule).
13. **Extensions > LoanWise > Quick Loan Calculator** with "250,000", "4.5" and "30": payment 1,266.71. **Compare Loans** opens the Compare tab; **Help** shows the instructions.
