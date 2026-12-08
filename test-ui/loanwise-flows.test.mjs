// Browser test of LoanWise's main sidebar flows, driven step by step (the generic ui.test.mjs
// clicks buttons at random): loan, extra payment impact, schedule sheet, mortgage, affordability,
// refinance, comparison, inputs sheet and currency. google.script.run is wired to the real server
// code running in tools/gas-mock, and any return value google.script.run could not deliver (such
// as a Date) fails the test.
//
// Requires Playwright with Chromium: npx playwright install chromium
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';
import { loadPlaywright } from '../tools/ui-harness.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const pw = loadPlaywright();

function bridgeScript(serverFunctions) {
  return `(() => {
    const names = ${JSON.stringify(serverFunctions)};
    window.__pending = 0;
    const runner = (success, failure) => {
      const r = { withSuccessHandler: fn => runner(fn, failure), withFailureHandler: fn => runner(success, fn), withUserObject: () => r };
      for (const name of names) {
        r[name] = (...args) => {
          window.__pending++;
          window.__gasCall(name, JSON.stringify(args)).then(raw => {
            const res = JSON.parse(raw);
            setTimeout(() => {
              window.__pending--;
              if (res.ok) { if (success) success(res.value); }
              else if (failure) failure(new Error(res.error));
              else console.error('google.script.run.' + name + ' failed without a failure handler: ' + res.error);
            }, 0);
          });
        };
      }
      return r;
    };
    window.google = { script: { run: runner(null, null), host: { close: () => {}, setHeight() {}, setWidth() {} } } };
  })();`;
}

async function openUi(browser, rt, ui) {
  const page = await browser.newPage({ viewport: { width: 300, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(`${error.name}: ${error.message}`));
  page.on('console', message => message.type() === 'error' && !/Failed to load resource|net::ERR_/.test(message.text()) && errors.push(message.text()));
  page.on('dialog', dialog => {
    errors.push(`unexpected browser dialog: ${dialog.message()}`);
    dialog.dismiss();
  });
  await page.route('**/*', route => (/^(data:|about:blank)/.test(route.request().url()) ? route.continue() : route.abort()));
  await page.exposeBinding('__gasCall', async (_source, name, json) => {
    try {
      const value = rt.callFromClient(name, ...JSON.parse(json));
      for (const problem of rt.state.clientProblems.splice(0)) errors.push(`unsendable return value from ${problem.fn}(): ${problem.problems[0]}`);
      return JSON.stringify({ ok: true, value: value === undefined ? null : value });
    } catch (error) {
      return JSON.stringify({ ok: false, error: String(error.message) });
    }
  });
  const html = ui.html.replace(/<head[^>]*>/i, head => `${head}<script>${bridgeScript(rt.functionNames().filter(n => !n.endsWith('_')))}</script>`);
  await page.setContent(html, { waitUntil: 'load' });
  await settle(page);
  return { page, errors };
}

async function settle(page) {
  await page.waitForTimeout(60);
  for (let i = 0; i < 200 && (await page.evaluate(() => window.__pending).catch(() => 0)); i++) await page.waitForTimeout(25);
  await page.waitForTimeout(60);
}

test('loan, schedule, mortgage, affordability, refinance, comparison and inputs from the sidebar', { skip: !pw && 'playwright is not installed', timeout: 240000 }, async t => {
  const browser = await pw.chromium.launch();
  const rt = createAddonRuntime(SRC, { spreadsheet: { name: 'Home loan', sheets: { Sheet1: [['']] } }, timeZone: 'Africa/Lagos' });
  rt.open('FULL');
  try {
    rt.call('openSidebar');
    const { page, errors } = await openUi(browser, rt, rt.lastUi());
    const tab = async name => {
      await page.click(`.tab[data-tab="${name}"]`);
      await settle(page);
    };
    const click = async selector => {
      await page.click(selector);
      await settle(page);
    };
    const text = selector => page.locator(selector).innerText();

    await t.test('the sidebar loads its options and fits 300 px', async () => {
      assert.equal(await page.inputValue('#currencySelect'), 'NGN');
      assert.ok((await page.locator('#profileSelect option').count()) >= 13);
      assert.equal(await page.locator('#loanFrequency option').count(), 5);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 0, `the page is ${overflow}px wider than the sidebar`);
    });

    await t.test('Loan: the payment, totals, payoff date and principal/interest split are shown', async () => {
      await page.fill('#loanAmount', '200000');
      await page.fill('#loanRate', '6');
      await page.fill('#loanYears', '30');
      await page.fill('#loanStartDate', '2027-01-01');
      await click('#calculateLoanButton');
      const result = await text('#loanResult');
      assert.match(result, /₦1,199\.10/, 'version 1.0 received null and showed "The calculation did not return a result."');
      assert.match(result, /₦231,677\.04/);
      assert.match(result, /2056-12-01/);
      assert.match(result, /Last payment\s+₦1,200\.14/);
      assert.match(result, /Principal 46\.3%\s+Interest 53\.7%/);
    });

    await t.test('Extra payment impact uses the loan above', async () => {
      await page.fill('#loanExtra', '100');
      await click('#impactButton');
      const result = await text('#impactResult');
      assert.match(result, /Interest saved\s+₦49,138\.85/);
      assert.match(result, /Time saved\s+5 years 5 months/);
      assert.match(result, /₦100\.00 extra with every monthly payment/);
    });

    await t.test('Write schedule to sheet creates a new sheet and reports it', async () => {
      await page.fill('#loanExtra', '0');
      await click('#writeLoanButton');
      assert.match(await text('#loanResult'), /Amortization schedule created in sheet: Loan Schedule - /);
      const sheets = rt.sheetNames().filter(n => n.startsWith('Loan Schedule'));
      assert.equal(sheets.length, 1);
      assert.equal(await page.isDisabled('#writeLoanButton'), false, 'the button is enabled again');
    });

    await t.test('Mortgage: the contribution percent and amount derive each other and the schedule matches', async () => {
      await tab('mortgage');
      await page.fill('#mortgagePrice', '30000000');
      await page.fill('#mortgageEquityPercent', '30');
      assert.equal(await page.inputValue('#mortgageEquityAmount'), '9000000.00');
      await page.fill('#mortgageRate', '6');
      await page.fill('#mortgageYears', '25');
      await page.fill('#mortgageInsurance', '120000');
      await click('#calculateMortgageButton');
      const result = await text('#mortgageResult');
      assert.match(result, /Financed principal\s+₦21,000,000\.00/, 'version 1.0 received null');
      assert.match(result, /Loan to value\s+70%/);
      assert.match(result, /Running costs per year\s+₦120,000\.00/);
      await page.fill('#mortgagePrice', '1');
      await click('#writeMortgageButton');
      assert.match(await text('#mortgageResult'), /Amortization schedule created/);
      const sheet = rt.sheetNames().filter(n => n.startsWith('Loan Schedule')).at(-1);
      const values = rt.values(sheet);
      assert.ok(values.some(row => row[0] === 'Property price' && row[1] === 30000000), 'the sheet uses the mortgage that was calculated, not the edited field');
    });

    await t.test('Afford and Refinance', async () => {
      await tab('afford');
      await page.fill('#affordIncome', '5000');
      await page.fill('#affordDebts', '300');
      await page.fill('#affordRate', '6');
      await page.fill('#affordYears', '30');
      await page.fill('#affordEquityPercent', '20');
      await page.fill('#affordDti', '36');
      await click('#affordButton');
      assert.match(await text('#affordResult'), /Max loan\s+₦250,187\.42/);

      await tab('refi');
      await page.fill('#refiBalance', '200000');
      await page.fill('#refiYears', '25');
      await page.fill('#refiNewRate', '5.5');
      await page.fill('#refiNewYears', '25');
      await click('#refiButton');
      assert.match(await text('#refiResult'), /Enter the current and the new interest rate/, 'a blank rate is not treated as 0%');
      await page.fill('#refiRate', '7');
      await page.fill('#refiCosts', '4000');
      await click('#refiButton');
      assert.match(await text('#refiResult'), /Break-even\s+22 month\(s\)/);
    });

    await t.test('Compare: named scenarios, the cheapest highlighted, a partly filled one reported, saved to a sheet', async () => {
      await tab('compare');
      await page.fill('#scenName1', 'Bank <b>A</b>');
      await page.fill('#scenAmount1', '250000');
      await page.fill('#scenRate1', '4.5');
      await page.fill('#scenYears1', '30');
      await page.fill('#scenAmount2', '250000');
      await page.fill('#scenYears2', '15');
      await click('#compareButton');
      assert.match(await text('#comparisonResult'), /Scenario 2: Enter an interest rate/);
      await page.fill('#scenRate2', '4');
      await page.fill('#scenFees2', '2500');
      await click('#compareButton');
      const result = await text('#comparisonResult');
      assert.match(result, /Bank <b>A<\/b>/, 'names are shown as text');
      assert.match(result, /Interest \+ fees\s+₦85,359\.53/);
      assert.match(result, /Saving vs first\s+₦120,658\.68/);
      assert.match(result, /Lowest interest plus fees: Scenario 2/);
      assert.equal(await page.locator('.scenario-result.best h4').innerText(), 'Scenario 2');
      await click('#writeComparisonButton');
      assert.match(await text('#comparisonResult'), /Loan comparison created in sheet: Loan Comparison - /);
      const sheet = rt.sheetNames().find(n => n.startsWith('Loan Comparison'));
      assert.equal(rt.values(sheet)[3][0], 'Bank <b>A</b>');
    });

    await t.test('Inputs sheet: create it, edit it, read it into the current tab', async () => {
      await tab('loan');
      await click('#createInputsButton');
      assert.match(await text('#toolsStatus'), /Inputs sheet ready/);
      rt.eval(`(function () {
        var sheet = SpreadsheetApp.getActive().getSheetByName('LoanWise Inputs');
        sheet.getRange('B7').setValue(75000);
        sheet.getRange('B8').setValue(4.9);
        sheet.getRange('B9').setValue(10);
        sheet.getRange('B10').setValue('Weekly');
        sheet.getRange('B16').setValue(Utilities.parseDate('2027-01-04', 'Africa/Lagos', 'yyyy-MM-dd'));
      })()`);
      await click('#readInputsButton');
      assert.match(await text('#toolsStatus'), /Inputs loaded into the loan tab/, 'version 1.0 received null because of the date');
      assert.equal(await page.inputValue('#loanAmount'), '75000');
      assert.equal(await page.inputValue('#loanFrequency'), 'weekly');
      assert.equal(await page.inputValue('#loanStartDate'), '2027-01-04');
    });

    await t.test('changing the currency changes how amounts are shown', async () => {
      await page.selectOption('#currencySelect', 'USD');
      await settle(page);
      assert.match(await text('#settingsStatus'), /Amounts now shown in USD/);
      await click('#calculateLoanButton');
      assert.match(await text('#loanResult'), /\$\d/);
      assert.equal(rt.state.properties.document.get('LOANWISE_CURRENCY'), 'USD');
    });

    assert.deepEqual(errors, []);
    await page.close();

    await t.test('Compare Loans in the menu opens the Compare tab', async () => {
      rt.call('compareLoans');
      const compare = await openUi(browser, rt, rt.lastUi());
      assert.equal(await compare.page.isVisible('#compare-tab'), true);
      assert.equal(await compare.page.isVisible('#loan-tab'), false);
      assert.match(await compare.page.locator('.tab.active').innerText(), /Compare/);
      assert.deepEqual(compare.errors, []);
      await compare.page.close();
    });
  } finally {
    await browser.close();
  }
});
