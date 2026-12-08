# Changelog

## 1.1.0 - 2026-12-01

This version is built on the owner's August 2026 remediation of LoanWise (currency support, mortgages, lending profiles, affordability, refinance, payment frequencies, APR, inputs sheet) with the fixes and features of the January 2026 review merged in. Compared with 1.0.0:

### Added

- Payment frequencies: monthly, semi-monthly, biweekly, weekly and quarterly.
- APR including up-front fees, worked out from the actual payments; up-front fees and yearly running costs (insurance, property tax, service charge) in the totals.
- Mortgage tab: property price, contribution as a percentage or an amount, loan-to-value, running costs, and a schedule sheet that includes the purchase.
- 13 lending profiles (Nigeria NHF and commercial, US conventional and FHA, UK, Canada, India, Australia, Kenya, Ghana, South Africa, UAE, generic) that name the contribution the local way and check it against the market's typical minimum.
- Affordability and Refinance tabs.
- Currency per spreadsheet: 36 fiat currencies and 6 crypto assets, in the sidebar, the sheets and the menu (**Set currency**).
- Inputs sheet (**Create inputs sheet**, **Read inputs from sheet**); creating it again keeps the values and formulas already typed.
- Schedule sheet: Extra Principal and Cumulative Interest columns, a summary with frequency, fees, APR, payoff date and running costs, yearly totals and a stacked principal vs interest chart per loan year.
- Comparison: names, frequency and up-front fees per scenario, interest plus fees, APR, the cheapest scenario highlighted, the lowest yearly payments named.
- Last payment and a principal vs interest bar in the sidebar results; payments saved, time saved and the new payoff date in the extra payment impact.
- Unit tests (`test/loanwise.test.mjs`) checked against published payments and an exact-arithmetic reference, a step-by-step browser test of the sidebar (`test-ui/loanwise-flows.test.mjs`), README, test report and Marketplace listing data.

### Fixed

- Schedules ended with part of the loan unpaid (1.03 on a 200,000 / 6% / 30-year loan); every schedule now ends at exactly zero.
- Payment dates skipped short months (January 31 was followed by March 3) and showed one day early in time zones west of UTC; weekly and biweekly dates drifted off their weekday.
- The sidebar's loan, mortgage, schedule and inputs-sheet results contained `Date` objects, which `google.script.run` cannot deliver, so those buttons showed an error instead of the result.
- 0% loans had an unrounded payment (142.857142...); a fractional term was paid off with payments worked out for a different number of periods.
- Invalid input produced `NaN` or "Error: Error calculating payment: Error: ..."; "250,000" in the Quick Loan Calculator was read as 250.
- A second schedule or comparison on the same day overwrote the first sheet.
- Sheets showed amounts as "$" text and US dates whatever currency was chosen.
- The comparison's "savings" compared total amount paid, which mostly compares the loan amounts; it now compares interest plus fees, and a partly filled scenario is reported instead of dropped.
- The APR was too low when extra payments shortened the loan (5.17% for a 6% loan with no fees).
- Creating the inputs sheet again reset every value to its default; reading it failed on the date.
- A blank contribution in the Afford tab counted as 0%, and a blank rate in the Refinance tab as 0%.
- "Compare Loans" in the menu only showed a message; it now opens the Compare tab.
- Help promised a visualization that did not exist; buttons could be clicked twice while a sheet was being written; the sidebar asked for a 400 px width that sidebars do not have.

### Changed

- "Total cost of borrowing" (which included the principal) is labelled "Total incl. fees" or "Total incl. fees & running costs".
- `calculateExtraPaymentImpact` also accepts an object, including the payment frequency; the sidebar's Calculate button uses the new `calculateLoanSummary`; `calculateMortgage` no longer returns the payment list the sidebar never used.
- The manifest's time zone is `Etc/UTC`; every date is created and shown in the spreadsheet's time zone.

### Removed

- The unused `include()` helper.

## 1.0.0

- Original release.
