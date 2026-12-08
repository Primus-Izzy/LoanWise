# LoanWise

**Author:** [Isreal Oyarinde](https://github.com/Primus-Izzy)

Loan, mortgage, affordability and refinance calculators with full amortization schedules, right inside Google Sheets, in the currency you use.

Repository: https://github.com/Primus-Izzy/LoanWise · Website: https://primus-izzy.github.io/LoanWise/

## Features

- **Loan**: payment per period, total interest, total paid, APR including up-front fees, number of payments and payoff date, for monthly, semi-monthly, biweekly, weekly or quarterly payments (0% loans included). A bar shows how much of what you pay is principal and how much is interest.
- **Extra payment impact**: how much interest and time an extra amount paid with every payment saves.
- **Amortization schedule sheet**: a new sheet with every payment (date, beginning balance, payment, interest, principal, extra principal, ending balance, cumulative interest), a summary (rate, frequency, fees, APR, payoff date, running costs), totals, yearly totals and a stacked chart of principal vs interest per loan year. Monthly and quarterly payments keep the day of the month (the 31st becomes the last day of shorter months), weekly and biweekly payments are exactly 7 and 14 days apart, semi-monthly payments fall on the first payment's day and 15 days later. Every schedule ends at exactly zero, and an earlier sheet is never overwritten.
- **Mortgage**: property price and your contribution as a percentage or an amount (each fills in the other), financed amount, loan-to-value, up-front fees and yearly running costs (insurance, property tax, service charge) added to the payment, and a schedule sheet that includes the purchase.
- **Lending profiles**: Nigeria (National Housing Fund, commercial), United States (conventional, FHA), United Kingdom, Canada, India, Australia, Kenya, Ghana, South Africa, United Arab Emirates, or generic. The profile names the contribution the local way (equity contribution, deposit, down payment), suggests the market's currency and debt-to-income limit, and the Mortgage tab says whether your contribution meets the market's typical minimum (tiered by price or loan size where the market does that). This is market guidance, not a lender's terms.
- **Affordability**: the highest property price a monthly income supports after existing debt payments, at a debt-to-income limit.
- **Refinance**: the current loan against a new one, with switching costs, the monthly saving, the break-even month and the lifetime difference.
- **Compare**: several loans side by side, optionally named, each with its own frequency and up-front fees: payment, total interest, interest plus fees, APR, total paid and the saving against the first loan. The cheapest (lowest interest plus fees) is highlighted; write the comparison to a sheet to keep it.
- **Currency**: 36 fiat currencies and 6 crypto assets (BTC, ETH, USDT, USDC, BNB, SOL), with the right symbol and number of decimals, chosen once per spreadsheet from the sidebar or **Extensions > LoanWise > Set currency**. Amounts are displayed in that currency; LoanWise does not convert between currencies.
- **Inputs sheet**: keeps your loan figures in the spreadsheet; **Read inputs from sheet** loads them into the tab you are on. Creating it again keeps the values (and formulas) you typed.
- **Quick Loan Calculator** in the menu: three questions, answered with the monthly payment and totals.

## Install

**Google Workspace Marketplace:** coming soon.

### Try it from source

**(a) Without any tools**

1. Create a new Google Sheets spreadsheet.
2. Open **Extensions > Apps Script**.
3. In **Project Settings** (gear icon), tick **Show "appsscript.json" manifest file in editor**.
4. For each file in [`src/`](src/), create a file with the same name in the editor and paste its contents: `Code.gs`, `Currency.gs`, `Mortgage.gs`, `sidebar.html` (lowercase, as in the repository), and replace `appsscript.json` with [`src/appsscript.json`](src/appsscript.json).
5. Name the project **LoanWise**, save, then reload the spreadsheet. The menu appears under **Extensions > LoanWise**.

**(b) With clasp**

1. Turn on the Apps Script API at https://script.google.com/home/usersettings (once).
2. In this folder run:
   ```bash
   npm install
   npm run deploy -- login
   npm run deploy -- setup
   npm run deploy -- push
   ```
3. In the Apps Script editor (`npm run deploy -- open`), choose **Deploy > Test deployments > Install**, then open any spreadsheet and use **Extensions > LoanWise**.

## Usage

1. **Extensions > LoanWise > Open LoanWise** opens the sidebar. At the top, choose the **currency** and the **country / lending profile**; both are saved with the spreadsheet.
2. **Loan** tab: enter the loan amount, the yearly interest rate, the term in years and the payment frequency (optionally an extra amount per payment, up-front fees and the first payment date), then click **Calculate loan**. **Write schedule to sheet** creates a sheet named "Loan Schedule - date"; another one the same day gets "(2)", "(3)". **Calculate impact** compares the loan with and without the extra amount.
3. **Mortgage** tab: enter the property price and your contribution (percentage or amount), the rate, term, frequency and any fees and yearly running costs, then click **Calculate mortgage**. **Write schedule to sheet** writes the mortgage you calculated.
4. **Afford** tab: monthly income, existing monthly debt payments, rate, term, contribution and debt-to-income limit (pre-filled from the lending profile), then **Calculate affordability**.
5. **Refinance** tab: the outstanding balance, current rate and years remaining, the new rate and term and the switching costs, then **Compare with current loan**.
6. **Compare** tab (also **Extensions > LoanWise > Compare Loans**): fill in two or more scenarios (amount, rate and term; name, frequency and up-front fees are optional), click **Compare**, then **Write comparison to sheet** to keep it. A scenario left completely blank is ignored; a partly filled one is named in an error message.
7. **Inputs sheet** (bottom of the sidebar, or **Extensions > LoanWise > Create inputs sheet**): type your figures in column B of the "LoanWise Inputs" sheet, then click **Read inputs from sheet** to load them into the open tab. Values that cannot be used (for example text in an amount cell) are reported and replaced by 0.
8. **Extensions > LoanWise > Quick Loan Calculator** asks for the amount, rate and term; **Set currency** changes the currency without opening the sidebar; **Help** summarizes the tools.

How the numbers are calculated: each payment's interest is the balance times the yearly rate divided by the number of payments per year, rounded to two decimals. The payment comes from the standard annuity (PMT) formula for the actual number of payments, rounded to two decimals, and the last payment pays off whatever is left, so it can differ slightly from the others. A term like 2.5 years means 30 monthly (or 65 biweekly) payments. An extra amount goes straight to principal. The APR is the yearly rate at which the actual payments repay the loan amount minus up-front fees. Lenders can use other conventions (daily interest, other rounding, other fees), so treat the results as estimates.

## Permissions

| Scope | Why |
|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | Create the schedule, comparison and inputs sheets in the spreadsheet where you use the add-on, read the inputs sheet, and save the chosen currency and lending profile with that spreadsheet. No other spreadsheet is accessed. |
| `https://www.googleapis.com/auth/script.container.ui` | Show the LoanWise menu, sidebar, prompts and messages inside Google Sheets. |

## Privacy

All calculations run in the add-on's Apps Script code in your Google account. Results are written only to your spreadsheet, and the chosen currency and lending profile are stored in that spreadsheet's document properties. LoanWise calls no external services, loads no third-party scripts and collects no analytics.

## Development

```bash
npm install
npm test          # static checks, runtime smoke tests and unit tests (node:test)
npm run test:ui   # browser tests of the sidebar (needs: npx playwright install chromium)
npm run check     # readable static-check report
```

Layout:

- `src/`: the add-on (`Code.gs` menu, schedules, sheets, comparison and inputs sheet; `Mortgage.gs` frequencies, lending profiles, equity split, APR, affordability and refinance; `Currency.gs` currencies and formatting; `sidebar.html`; `appsscript.json`)
- `test/`: unit tests (`loanwise.test.mjs`, checked against published payments and an exact-arithmetic reference) and the generic static and smoke tests
- `test-ui/`: step-by-step browser test of the sidebar flows (`loanwise-flows.test.mjs`) and the generic browser test
- `tools/`: the Apps Script mock runtime, static checker, browser harness and clasp deploy helper
- `specs/`: original design documents (some ideas there, such as variable rates, are not implemented; the features above describe what the add-on does)

See [TESTING.md](TESTING.md) for the test report and [CHANGELOG.md](CHANGELOG.md) for changes.

## Contributing

Issues and pull requests are welcome on GitHub: https://github.com/Primus-Izzy/LoanWise. Please run `npm test` and `npm run test:ui` before opening a pull request.

## License

MIT, see [LICENSE](LICENSE).
