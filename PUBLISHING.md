# Publishing LoanWise on the Google Workspace Marketplace

This guide takes LoanWise from this repository to a public listing on the
[Google Workspace Marketplace](https://workspace.google.com/marketplace). Steps 1 to 3 are done once
per Google account; the rest once per add-on. Google's reference:
[Publish an add-on](https://developers.google.com/workspace/add-ons/how-tos/publish-add-on-overview),
[Configure the Marketplace SDK](https://developers.google.com/workspace/marketplace/enable-configure-sdk),
[Create a store listing](https://developers.google.com/workspace/marketplace/create-listing).

**OAuth verification needed:** yes, sensitive-scope verification (free; Google asks for a demo video and it typically takes up to about 10 days).
Check the classification Google shows for each scope on the consent screen's Data Access page; it is authoritative.

## 1. Prepare your computer (once)

1. Install [Node.js](https://nodejs.org) 22 or later and [Git](https://git-scm.com).
2. Turn on the Apps Script API for your Google account: <https://script.google.com/home/usersettings>.
3. In this folder: `npm install`, then `npm run deploy -- login` (opens a browser to sign in).

## 2. Website and domain (once for all add-ons)

The listing needs a homepage, privacy policy, terms of service and support URL. They are already
written for LoanWise and served by GitHub Pages:

| Page | URL |
|---|---|
| Homepage | https://primus-izzy.github.io/LoanWise/ |
| Privacy policy | https://primus-izzy.github.io/LoanWise/privacy.html |
| Terms of service | https://primus-izzy.github.io/LoanWise/terms.html |
| Support | https://github.com/Primus-Izzy/LoanWise/issues |

They are published from the `Primus-Izzy.github.io` repository (Settings > Pages > Deploy from
branch `main`, folder `/`). For the OAuth consent screen, Google must see that you own the domain:
in [Google Search Console](https://search.google.com/search-console) add the URL-prefix property
`https://primus-izzy.github.io/`, choose *HTML file* verification, and put the downloaded file in `publish/site-extra/` of
the GSheet-Addons repository (the website is rebuilt from that repository each time it is published,
so a file committed straight to `Primus-Izzy.github.io` would be removed). Once the website has been
published again with the file, press Verify. One verification covers all add-ons.

## 3. Create the Apps Script project

```bash
npm run deploy -- setup
npm run deploy -- push
```

`setup` creates a standalone Apps Script project called "LoanWise" and writes `.clasp.json`
(keep it; it is ignored by git). To try the add-on before publishing: `npm run deploy -- open`, then
in the Apps Script editor **Deploy > Test deployments > Install**, open any spreadsheet and use
**Extensions > LoanWise**.

## 4. Google Cloud project

1. In the [Google Cloud console](https://console.cloud.google.com/projectcreate) create a project
   named `loanwise`. Note its **project number** (Dashboard).
   Publishing needs this *standard* project; the default one Apps Script creates cannot be used.
2. In the Apps Script editor: **Project Settings > Google Cloud Platform (GCP) Project > Change
   project**, paste the project number, and confirm.

## 5. OAuth consent screen (Google Auth Platform)

In the Cloud console open **Google Auth Platform** (formerly *OAuth consent screen*):

- **Branding**: App name `LoanWise` (50 characters max, must not contain "Google"); user support
  email; app logo `docs/assets/logo-120.png`; app homepage, privacy policy and terms links from the
  table above; authorized domain `primus-izzy.github.io`; developer contact email.
- **Audience**: User type **External**, then **Publish app** so the status is *In production* (an app
  left in *Testing* or set to *Internal* is a common rejection reason).
- **Data access**: add exactly these scopes (the same list as `src/appsscript.json`):

| Scope | What users see | Justification to paste |
|---|---|---|
| `https://www.googleapis.com/auth/spreadsheets.currentonly` | View and manage the spreadsheet you use the add-on in | Creates the amortization schedule, loan comparison and inputs sheets in the spreadsheet where the add-on is used, reads the inputs sheet, and saves the chosen currency and lending profile with that spreadsheet. No other spreadsheet is accessed. |
| `https://www.googleapis.com/auth/script.container.ui` | Display and run third-party web content in prompts and sidebars inside Google applications | Shows the LoanWise menu, sidebar, prompts and messages inside Google Sheets. |

- **Verification**: submit the app for verification. Record a short screen video (unlisted YouTube
  link) that shows installing LoanWise, the consent screen with the scopes above, and each feature
  that uses them.
  You can configure the Marketplace listing while verification is pending, but cannot publish until
  it is approved.

## 6. Google Workspace Marketplace SDK

1. **APIs & Services > Library**: enable **Google Workspace Marketplace SDK**.
2. Create a version to publish:
   ```bash
   npm run deploy -- release "LoanWise 1.1.0"
   ```
   It prints the **Script ID** and **version number**.
3. Marketplace SDK > **App Configuration**:
   - App visibility: **Public**. This choice is permanent.
   - Installation settings: Individual + Admin install.
   - App integration: **Google Workspace add-on > Editor add-on > Sheets add-on**: enter the Script
     ID and the version number.
   - OAuth scopes: the same scopes as in step 5.
   - Developer information: name, website `https://primus-izzy.github.io/LoanWise/`, email.
4. Marketplace SDK > **Store Listing**:

| Field | Value |
|---|---|
| App name | LoanWise |
| Short description (200 characters max) | Loan and mortgage payments in 42 currencies, amortization schedules with charts, affordability, refinancing and side-by-side loan comparisons by interest, fees and APR. |
| Detailed description | the `description` text in `marketplace.json` (copy below) |
| Category | Accounting & finance |
| Application icon 128x128 | `docs/assets/icon-128.png` |
| Application icon 32x32 | `docs/assets/icon-32.png` |
| Card banner 220x140 | `docs/assets/banner-220x140.png` |
| Screenshots (1280x800) | `docs/assets/screenshot-1.png`; add real screenshots from your own spreadsheets too |
| Terms of service URL | https://primus-izzy.github.io/LoanWise/terms.html |
| Privacy policy URL | https://primus-izzy.github.io/LoanWise/privacy.html |
| Support URL | https://github.com/Primus-Izzy/LoanWise/issues |

Detailed description to paste:

```text
LoanWise is a loan and mortgage calculator that lives in your spreadsheet. Enter an amount, a yearly interest rate and a term to see the payment, the total interest, the APR including up-front fees and the payoff date. Payments can be monthly, semi-monthly, biweekly, weekly or quarterly, and an extra amount with every payment shows how much interest and time it saves.

Write any loan to a new sheet as a full amortization schedule: every payment with its date, interest, principal, extra principal and balance, plus totals, yearly totals and a chart of principal and interest per loan year. Payment dates follow the calendar and every schedule ends at exactly zero. Earlier sheets are never overwritten.

The Mortgage tab takes the property price and your contribution as a percentage or an amount, shows the loan-to-value and adds insurance, property tax and service charges to the payment. Pick a country or lending profile (Nigeria NHF and commercial, US conventional and FHA, UK, Canada, India, Australia, Kenya, Ghana, South Africa, UAE or generic) and LoanWise uses that market's name for the contribution and compares your plan with its typical minimum, as guidance rather than a lender's terms.

The Afford tab works out the highest property price an income supports at a debt-to-income limit. The Refinance tab compares the current loan with a new one, including switching costs and the break-even month. The Compare tab ranks several named loans by interest plus fees, shows each APR and saves the comparison to a sheet.

Amounts are shown in the currency you choose for the spreadsheet: 36 fiat currencies and 6 crypto assets, with the right symbol and decimals. LoanWise does not convert between currencies. An inputs sheet keeps your figures in the spreadsheet so you can edit them and load them into the sidebar.

All calculations run in your Google account and LoanWise only writes to the spreadsheet you use it in; it calls no outside services. Results are estimates: lenders may use other conventions.

Features:
- Payment, total interest, APR with up-front fees and payoff date for monthly, semi-monthly, biweekly, weekly or quarterly payments
- Extra payment impact: interest and time saved by paying more with every payment
- Amortization schedule sheet with summary, totals, yearly totals and a principal vs interest chart
- Mortgage calculator: contribution as a percentage or an amount, loan-to-value, insurance, property tax and service charges
- 13 lending profiles that name the contribution the local way and check it against the market's typical minimum
- Affordability from income, existing debts and a debt-to-income limit
- Refinance analysis with switching costs and the break-even month
- Comparison of several named loans by payment, interest plus fees and APR, saved to a sheet on request
- 42 display currencies (36 fiat, 6 crypto), chosen once per spreadsheet
- Inputs sheet to keep loan figures in the spreadsheet and read them into the sidebar
- Quick Loan Calculator in the menu

How to use:
1. Open a spreadsheet and choose Extensions > LoanWise > Open LoanWise.
2. Choose the currency and the country or lending profile at the top of the sidebar.
3. In the Loan tab, enter the amount, rate, term and payment frequency, then click Calculate loan; click Write schedule to sheet for the full schedule.
4. Enter an extra amount per payment and click Calculate impact to see the savings.
5. Use the Mortgage, Afford and Refinance tabs for purchases, budgets and switching lenders.
6. In the Compare tab, fill in two or more loans and click Compare, then Write comparison to sheet to keep it.
7. Optionally choose Create inputs sheet, type your figures there and click Read inputs from sheet.

LoanWise is free and open source: https://github.com/Primus-Izzy/LoanWise
```

5. Press **Publish**. Google reviews the listing (and the OAuth verification if needed) and emails
   you the result.

## 7. Releasing updates

```bash
npm test && npm run test:ui
npm run deploy -- release "What changed"
```

Then change the version number on the Marketplace SDK **App Configuration** page and save. Do not
create a new *deployment* for updates; editor add-ons are published by version number.
