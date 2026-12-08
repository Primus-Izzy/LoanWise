// Unit tests for LoanWise, run against the gas-mock Apps Script runtime.
// Expected figures come from an independent implementation of the same rules in exact rational
// arithmetic (Python fractions: payment from the PMT formula rounded half-up to the cent, interest
// per period rounded half-up, the last payment clears the balance). The monthly payments agree
// with the values published by common mortgage calculators.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createAddonRuntime } from '../tools/gas-mock/index.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const newRuntime = (options = {}) => createAddonRuntime(SRC, { spreadsheet: { name: 'Loans', sheets: { Sheet1: [['']] } }, ...options });
const summaryOf = (rt, loan) => {
  const result = rt.callFromClient('calculateLoanSummary', loan);
  assert.ok(result && result.success, JSON.stringify(result));
  return result.summary;
};
const inZone = (rt, date, pattern = 'yyyy-MM-dd') =>
  rt.eval(`Utilities.formatDate(new Date(${date.getTime()}), SpreadsheetApp.getActive().getSpreadsheetTimeZone(), '${pattern}')`);
const todayIn = rt => rt.eval("Utilities.formatDate(new Date(), SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd')");
/** The schedule rows of a sheet written by createAmortizationSheet (between the header and TOTALS). */
function scheduleRows(rt, sheetName) {
  const values = rt.values(sheetName);
  const header = values.findIndex(row => row[0] === 'Payment #');
  const totals = values.findIndex(row => row[0] === 'TOTALS');
  return { header: header + 1, rows: values.slice(header + 1, totals), values };
}
const labelValue = (values, label) => {
  for (const row of values) {
    if (row[0] === label) return row[1];
    if (row[3] === label) return row[4];
  }
  return undefined;
};

test('the menu keeps the owner\'s items, Compare Loans opens the Compare tab and Help describes the real tools', () => {
  const rt = newRuntime();
  const items = rt.open('NONE');
  assert.deepEqual(items.map(i => i.functionName),
    ['openSidebar', 'quickLoanCalculator', 'compareLoans', 'setupInputsSheetFromMenu', 'chooseCurrencyFromMenu', 'showHelp']);
  rt.call('compareLoans');
  assert.equal(rt.lastUi().type, 'sidebar');
  assert.match(rt.lastUi().html, /data-initial-tab="compare"/);
  rt.call('openSidebar');
  assert.match(rt.lastUi().html, /data-initial-tab="loan"/);
  assert.equal(rt.state.alerts.length, 0, 'Compare Loans no longer answers with a message');
  rt.call('showHelp');
  const help = rt.state.alerts.at(-1).prompt;
  assert.match(help, /principal vs interest chart/);
  assert.match(help, /Refinance/);
  assert.doesNotMatch(help, /Visualize payment breakdowns/);
});

test('payments match published values and the sidebar receives plain data', () => {
  const rt = newRuntime();
  const cases = [
    [[200000, 6, 30], 1199.1],
    [[100000, 5, 15], 790.79],
    [[250000, 4.5, 30], 1266.71],
    [[300000, 7, 30], 1995.91],
    [[250000, 4, 15], 1849.22],
    [[1000, 12, 1], 88.85],
    [[10000, 0, 1], 833.33],
    [['250,000', '4.5%', '30'], 1266.71],
  ];
  for (const [[principal, annualRate, years], payment] of cases) {
    assert.equal(summaryOf(rt, { principal, annualRate, years }).monthlyPayment, payment, JSON.stringify([principal, annualRate, years]));
  }
  const full = rt.callFromClient('generateAmortizationSchedule', { principal: 1000, annualRate: 12, years: 1, startDate: '2027-01-31' });
  assert.ok(full, 'version 1.0 returned Date objects, so google.script.run delivered null');
  assert.deepEqual(full.schedule.slice(0, 3).map(r => r.paymentDate), ['2027-01-31', '2027-02-28', '2027-03-31']);
  assert.equal(rt.state.clientProblems.length, 0);
});

test('a 30-year loan repays exactly the principal, with the last payment absorbing the rounding', () => {
  const rt = newRuntime();
  const s = summaryOf(rt, { principal: 200000, annualRate: 6, years: 30, startDate: '2027-01-01' });
  assert.deepEqual(
    [s.monthlyPayment, s.finalPayment, s.totalPayments, s.totalInterest, s.totalAmount, s.payoffDate, s.durationLabel, s.apr],
    [1199.1, 1200.14, 360, 231677.04, 431677.04, '2056-12-01', '30 years', 6]
  );
  const schedule = rt.callFromClient('generateAmortizationSchedule', { principal: 1000, annualRate: 12, years: 1, startDate: '2027-01-15' }).schedule;
  assert.deepEqual(schedule.map(r => [r.period, r.interestPayment, r.principalPayment, r.endingBalance]), [
    [1, 10, 78.85, 921.15], [2, 9.21, 79.64, 841.51], [3, 8.42, 80.43, 761.08], [4, 7.61, 81.24, 679.84],
    [5, 6.8, 82.05, 597.79], [6, 5.98, 82.87, 514.92], [7, 5.15, 83.7, 431.22], [8, 4.31, 84.54, 346.68],
    [9, 3.47, 85.38, 261.3], [10, 2.61, 86.24, 175.06], [11, 1.75, 87.1, 87.96], [12, 0.88, 87.96, 0],
  ]);
  assert.deepEqual(schedule.map(r => r.payment), [...Array(11).fill(88.85), 88.84]);
});

test('every payment frequency repays the loan and matches the exact reference', () => {
  const rt = newRuntime();
  // [frequency, payment, last payment, number of payments, total interest] for 350,000 at 11.25% over 20 years
  const expected = [
    ['monthly', 3672.4, 3668.97, 240, 531372.57],
    ['semimonthly', 1835.06, 1831.94, 480, 530825.68],
    ['biweekly', 1693.82, 1691.73, 520, 530784.31],
    ['weekly', 846.67, 833.32, 1040, 530523.45],
    ['quarterly', 11044.56, 11045.05, 80, 533565.29],
  ];
  for (const [frequency, payment, last, count, interest] of expected) {
    const s = summaryOf(rt, { principal: 350000, annualRate: 11.25, years: 20, frequency });
    assert.deepEqual([s.monthlyPayment, s.finalPayment, s.totalPayments, s.totalInterest], [payment, last, count, interest], frequency);
  }
  // The owner's finance.js loans: ends at zero, repays the principal, interest agrees with the annuity formula.
  const loans = [
    [250000, 6.5, 30, 'monthly', 12], [1000000, 24, 5, 'monthly', 12], [50000, 0, 3, 'monthly', 12],
    [350000, 11.25, 20, 'biweekly', 26], [75000, 4.9, 10, 'weekly', 52],
  ];
  for (const [principal, annualRate, years, frequency, perYear] of loans) {
    const { schedule, summary } = rt.call('generateAmortizationSchedule', { principal, annualRate, years, frequency, startDate: '2026-01-01' });
    const repaid = schedule.reduce((sum, r) => sum + r.principalPayment, 0);
    assert.equal(schedule.at(-1).endingBalance, 0);
    assert.ok(Math.abs(repaid - principal) < 0.005, `${frequency} repaid ${repaid}`);
    const i = annualRate / 100 / perYear;
    const n = schedule.length;
    const level = i === 0 ? principal / n : principal * i / (1 - Math.pow(1 + i, -n));
    assert.ok(Math.abs(summary.totalInterest - (level * n - principal)) <= Math.max(1, n * 0.01), `${frequency} interest`);
    assert.ok(schedule.every(r => r.payment <= level * 1.5 + 1), `${frequency} has no balloon payment`);
  }
});

test('payment dates follow the calendar: same day each month, exact weeks, two a month, quarters', () => {
  const rt = newRuntime();
  const dates = (frequency, startDate, count) =>
    rt.callFromClient('generateAmortizationSchedule', { principal: 10000, annualRate: 5, years: 2, frequency, startDate }).schedule.slice(0, count).map(r => r.paymentDate);
  assert.deepEqual(dates('monthly', '2028-01-31', 4), ['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30']);
  assert.deepEqual(dates('quarterly', '2027-01-31', 4), ['2027-01-31', '2027-04-30', '2027-07-31', '2027-10-31']);
  assert.deepEqual(dates('semimonthly', '2027-01-31', 5), ['2027-01-31', '2027-02-15', '2027-02-28', '2027-03-15', '2027-03-31']);
  assert.deepEqual(dates('biweekly', '2027-01-04', 3), ['2027-01-04', '2027-01-18', '2027-02-01']);
  const weekly = rt.callFromClient('generateAmortizationSchedule', { principal: 75000, annualRate: 4.9, years: 10, frequency: 'weekly', startDate: '2027-01-04' }).schedule;
  assert.deepEqual([weekly[71].paymentDate, weekly[519].paymentDate], ['2028-05-15', '2036-12-15'], 'version 1.0 drifted to a Tuesday and a Thursday');
});

test('the schedule sheet shows the right dates in any time zone and never overwrites a sheet', () => {
  for (const timeZone of ['America/Los_Angeles', 'Asia/Tokyo']) {
    const rt = newRuntime({ timeZone });
    const first = rt.callFromClient('createAmortizationSheet', { principal: 6000, annualRate: 5, years: 0.5, startDate: '2028-01-31' });
    assert.ok(first && first.success, JSON.stringify(first));
    assert.equal(first.sheetName, 'Loan Schedule - ' + todayIn(rt));
    const { rows } = scheduleRows(rt, first.sheetName);
    assert.deepEqual(rows.map(r => inZone(rt, r[1])), ['2028-01-31', '2028-02-29', '2028-03-31', '2028-04-30', '2028-05-31', '2028-06-30'], timeZone);
    const second = rt.callFromClient('createAmortizationSheet', { principal: 6000, annualRate: 5, years: 0.5, startDate: '2028-01-31' });
    assert.equal(second.sheetName, first.sheetName + ' (2)');
  }
});

test('the schedule sheet: summary in the chosen currency, totals, yearly figures and a chart', () => {
  const rt = newRuntime();
  rt.call('setSelectedCurrency', 'NGN');
  const result = rt.callFromClient('createAmortizationSheet', { principal: 24000, annualRate: 6, years: 2, startDate: '2027-01-01', extraPayment: 0, upfrontFees: 500 });
  const { header, rows, values } = scheduleRows(rt, result.sheetName);
  assert.equal(values[0][0], 'LOAN AMORTIZATION SCHEDULE');
  assert.deepEqual(values[header - 1].slice(0, 9), ['Payment #', 'Payment Date', 'Beginning Balance', 'Payment', 'Interest', 'Principal', 'Extra Principal', 'Ending Balance', 'Cumulative Interest']);
  assert.equal(labelValue(values, 'Loan amount'), 24000);
  assert.equal(labelValue(values, 'Payment per period'), 1063.69);
  assert.equal(labelValue(values, 'Last payment'), 1063.81);
  assert.equal(labelValue(values, 'Total interest'), 1528.68);
  assert.equal(labelValue(values, 'Up-front fees'), 500);
  assert.equal(labelValue(values, 'Payment frequency'), 'Monthly');
  assert.equal(rows.length, 24);
  const sheet = rt.sheet(result.sheetName);
  assert.equal(sheet.getRange(header + 1, 3).getNumberFormat(), '"₦"#,##0.00', 'version 1.0 always used $');
  assert.equal(sheet.getRange(3, 2).getNumberFormat(), '"₦"#,##0.00');
  assert.deepEqual(rt.formulas(result.sheetName).map(f => f.formula),
    [`=SUM(D${header + 1}:D${header + 24})`, `=SUM(E${header + 1}:E${header + 24})`, `=SUM(F${header + 1}:F${header + 24})`, `=SUM(G${header + 1}:G${header + 24})`]);
  assert.deepEqual(rows.slice(0, 2).map(r => r.slice(10, 14)), [['Year 1', 1123.32, 11640.96, 12359.04], ['Year 2', 405.36, 12359.04, 0]]);
  assert.equal(sheet.getCharts().length, 1);
  rt.call('setSelectedCurrency', 'JPY');
  const yen = rt.callFromClient('createAmortizationSheet', { principal: 1000000, annualRate: 2, years: 1, startDate: '2027-01-01' });
  assert.equal(rt.sheet(yen.sheetName).getRange(3, 2).getNumberFormat(), '"¥"#,##0');
});

test('extra payments: impact per frequency and an APR that stays honest', () => {
  const rt = newRuntime();
  const monthly = rt.callFromClient('calculateExtraPaymentImpact', { principal: 200000, annualRate: 6, years: 30, extraPayment: 100 }).impact;
  assert.deepEqual([monthly.newPayoffTime, monthly.newTotalInterest, monthly.interestSaved, monthly.paymentsSaved, monthly.timeSavedLabel, monthly.yearsSaved],
    [295, 182538.19, 49138.85, 65, '5 years 5 months', 5.4]);
  const legacy = rt.callFromClient('calculateExtraPaymentImpact', 200000, 6, 30, 100);
  assert.equal(legacy.impact.interestSaved, 49138.85, 'the version 1.0 argument list still works');
  const biweekly = rt.callFromClient('calculateExtraPaymentImpact', { principal: 200000, annualRate: 6, years: 30, extraPayment: 50, frequency: 'biweekly' }).impact;
  assert.deepEqual([biweekly.originalPayments, biweekly.newPayoffTime, biweekly.originalTotalInterest, biweekly.newTotalInterest, biweekly.paymentsSaved],
    [780, 629, 231464.1, 179159.84, 151]);
  assert.match(rt.call('calculateExtraPaymentImpact', { principal: 200000, annualRate: 6, years: 30, extraPayment: 0 }).error, /extra payment greater than zero/);

  // APR from the actual payments: 6% with no fees even when extra payments shorten the loan (version 1.0 said 5.17%).
  assert.equal(summaryOf(rt, { principal: 200000, annualRate: 6, years: 30, extraPayment: 100 }).apr, 6);
  assert.equal(summaryOf(rt, { principal: 200000, annualRate: 6, years: 30, upfrontFees: 3000 }).apr, 6.14);
  const level = rt.call('calculateLoanPayment', 200000, 7, 25, 12);
  assert.equal(rt.call('calculateAPR', 200000, level, 12, 300, 0), 7, 'the level-payment form still works');
  assert.ok(rt.call('calculateAPR', 200000, level, 12, 300, 5000) > 7);
});

test('zero-interest loans: payments rounded to the cent, the last one takes the leftover', () => {
  const rt = newRuntime();
  const year = rt.callFromClient('generateAmortizationSchedule', { principal: 10000, annualRate: 0, years: 1 }).schedule;
  assert.deepEqual(year.map(r => r.payment), [...Array(11).fill(833.33), 833.37]);
  const seven = summaryOf(rt, { principal: 1000, annualRate: 0, years: 7 / 12 });
  assert.deepEqual([seven.monthlyPayment, seven.finalPayment, seven.totalInterest, seven.apr], [142.86, 142.84, 0, 0], 'version 1.0 returned 142.857142...');
});

test('invalid input gets a friendly message and creates nothing', () => {
  const rt = newRuntime();
  const cases = [
    [{ principal: 'abc', annualRate: 5, years: 30 }, /loan amount greater than zero/],
    [{ principal: -5000, annualRate: 5, years: 30 }, /loan amount greater than zero/],
    [{ principal: NaN, annualRate: 5, years: 30 }, /loan amount greater than zero/],
    [{ principal: 10000, annualRate: 250, years: 30 }, /between 0 and 200%/],
    [{ principal: 10000, annualRate: 5, years: 0 }, /up to 60 years/],
    [{ principal: 10000, annualRate: 5, years: 0.01 }, /shorter than one payment period/],
    [{ principal: 10000, annualRate: 5, years: 30, extraPayment: -10 }, /extra payment must be zero or more/],
    [{ principal: 10000, annualRate: 5, years: 30, upfrontFees: -1 }, /Up-front fees must be zero or more/],
    [{ principal: 10000, annualRate: 5, years: 30, frequency: 'daily' }, /Choose a payment frequency/],
    [{ principal: 10000, annualRate: 5, years: 30, startDate: '2027-02-30' }, /valid first payment date/],
  ];
  for (const [input, message] of cases) {
    const result = rt.call('calculateLoanSummary', input);
    assert.equal(result.success, false, JSON.stringify(input));
    assert.match(result.error, message, JSON.stringify(input));
    assert.doesNotMatch(result.error, /^Error:/);
  }
  assert.equal(rt.call('createAmortizationSheet', { principal: 10000, annualRate: 5, years: 30, startDate: '2027-02-30' }).success, false);
  assert.deepEqual(rt.sheetNames(), ['Sheet1'], 'nothing is created for invalid input');
  // 0.3 years is 4 monthly payments, and the payment is worked out for 4 (version 1.0 used 3.6).
  const short = summaryOf(rt, { principal: 1000, annualRate: 12, years: 0.3 });
  assert.deepEqual([short.totalPayments, short.monthlyPayment, short.finalPayment], [4, 256.28, 256.29]);
});

test('mortgage: equity split, market check, plain results and a schedule sheet that matches', () => {
  const rt = newRuntime();
  const input = {
    propertyPrice: 30000000, equityPercent: 30, equityAmount: '', annualRate: 6, years: 25, frequency: 'monthly',
    profileId: 'ng-nhf', startDate: '2027-01-01', upfrontFees: 250000,
    recurringCosts: { annualInsurance: 120000, annualPropertyTax: 60000, annualServiceCharge: 0 },
  };
  const result = rt.callFromClient('calculateMortgage', input);
  assert.ok(result && result.success, 'version 1.0 returned Date objects, so the sidebar received null');
  assert.deepEqual([result.equity.equityAmount, result.equity.principal, result.equity.loanToValue], [9000000, 21000000, 70]);
  // NHF tiers equity by loan size: a 21m loan sits in the 30% tier.
  assert.equal(result.requirement.meetsRequirement, true);
  assert.match(result.requirement.message, /30% meets the 30% equity contribution/);
  assert.deepEqual([result.summary.recurringAnnual, result.summary.recurringPerPeriod, result.summary.paymentWithCosts],
    [180000, 15000, round2(result.summary.monthlyPayment + 15000)]);
  assert.equal(result.schedule, undefined, 'the unused payment list is no longer sent to the sidebar');

  const short = rt.callFromClient('calculateMortgage', { ...input, equityPercent: 5 });
  assert.equal(short.requirement.meetsRequirement, false);
  assert.match(short.requirement.message, /expects at least 30% equity contribution/);

  const sheet = rt.callFromClient('createMortgageScheduleSheet', input);
  assert.ok(sheet.success, JSON.stringify(sheet));
  const { values, rows } = scheduleRows(rt, sheet.sheetName);
  assert.equal(labelValue(values, 'Property price'), 30000000);
  assert.equal(labelValue(values, 'Equity contribution'), 9000000);
  assert.equal(labelValue(values, 'Loan amount'), 21000000);
  assert.equal(labelValue(values, 'Running costs per year'), 180000);
  assert.equal(rows[0][2], 21000000);
  assert.equal(labelValue(values, 'Payment per period'), result.summary.monthlyPayment);
});

function round2(n) {
  return Math.round(n * 100) / 100;
}

test('comparison: names, blank and invalid scenarios, cost of borrowing, fair payment ranking and a saved sheet', () => {
  const rt = newRuntime();
  rt.call('setSelectedCurrency', 'USD');
  const scenarios = [
    { name: 'Bank A', principal: 250000, annualRate: 4.5, years: 30 },
    { name: '=Credit union', principal: '250,000', annualRate: '4', years: '15', upfrontFees: 2500 },
    { name: '', label: 'Scenario 3', principal: '', annualRate: '', years: '' },
    { label: 'Scenario 4', principal: 250000, annualRate: 0, years: 30, frequency: 'biweekly' },
  ];
  const result = rt.callFromClient('compareLoanScenarios', scenarios);
  assert.deepEqual(result.comparisons.map(c => [c.scenario, c.monthlyPayment, c.totalInterest, c.costOfBorrowing, c.apr, c.savings]), [
    ['Bank A', 1266.71, 206018.21, 206018.21, 4.5, 0],
    ['=Credit union', 1849.22, 82859.53, 85359.53, 4.15, 120658.68],
    ['Scenario 4', 320.51, 0, 0, 0, 206018.21],
  ]);
  assert.deepEqual([result.lowestCostIndex, result.lowestPaymentIndex], [2, 2]);
  // Different loan amounts: the saving compares interest plus fees, not total paid (version 1.0 reported -142,342).
  const amounts = rt.call('compareLoanScenarios', [
    { principal: 100000, annualRate: 5, years: 15 }, { principal: 200000, annualRate: 5, years: 15 },
  ]);
  assert.equal(amounts.comparisons[1].savings, -42342.24);
  assert.match(rt.call('compareLoanScenarios', [scenarios[0]]).error, /at least two scenarios/);
  assert.match(rt.call('compareLoanScenarios', [scenarios[0], { label: 'Scenario 2', principal: 1000, annualRate: '', years: 5 }]).error,
    /^Scenario 2: Enter an interest rate/, 'a partly filled scenario is reported by name');

  const saved = rt.callFromClient('createComparisonSheet', scenarios);
  assert.ok(saved.success);
  const rows = rt.values(saved.sheetName);
  assert.deepEqual(rows[2].slice(0, 13), ['Scenario', 'Loan Amount', 'Interest Rate', 'Term (Years)', 'Payment Frequency', 'Payment per Period',
    'Number of Payments', 'Total Interest', 'Up-front Fees', 'Interest + Fees', 'APR (with fees)', 'Total Paid', 'Saving vs First']);
  assert.deepEqual(rows[3].slice(0, 13), ['Bank A', 250000, 0.045, 30, 'Monthly', 1266.71, 360, 206018.21, 0, 206018.21, 0.045, 456018.21, 0]);
  assert.equal(rows[4][0], '=Credit union', 'a name starting with = is stored as text');
  assert.deepEqual(rt.formulas(saved.sheetName), []);
  assert.equal(rt.sheet(saved.sheetName).getRange(4, 2).getNumberFormat(), '"$"#,##0.00');
});

test('the quick calculator reads thousands separators, shows totals in the chosen currency and handles errors', () => {
  // The mock answers every prompt with the same text, so one value is used for amount, rate and term.
  const valid = newRuntime({ uiResponses: { promptText: '12' } });
  valid.call('quickLoanCalculator');
  const message = valid.state.alerts.at(-1).prompt;
  assert.match(message, /Loan Amount: ₦12\.00/);
  assert.match(message, /\(140 monthly payments\)/, 'a payment rounded up to 0.16 repays the 12 early');
  assert.match(message, /Monthly Payment: ₦0\.16/);
  assert.match(message, /Total Interest: ₦/);

  const separators = newRuntime({ uiResponses: { promptText: '1,000' } });
  separators.call('quickLoanCalculator');
  assert.match(separators.state.alerts.at(-1).prompt, /interest rate between 0 and 200%/, '1,000 is read as one thousand (version 1.0 read 1)');

  const invalid = newRuntime({ uiResponses: { promptText: 'abc' } });
  invalid.call('quickLoanCalculator');
  assert.equal(invalid.state.alerts.at(-1).prompt, 'Enter a loan amount greater than zero.', 'version 1.0 showed $NaN');

  const cancelled = newRuntime({ uiResponses: { promptButton: 'CANCEL' } });
  cancelled.call('quickLoanCalculator');
  assert.equal(cancelled.state.alerts.length, 0);
  assert.equal(cancelled.state.prompts.length, 1);
});

test('currency and lending profile choices are saved per spreadsheet and sent as plain data', () => {
  const rt = newRuntime({ timeZone: 'Pacific/Auckland' });
  const options = rt.callFromClient('getLoanWiseOptions');
  assert.ok(options);
  assert.equal(options.selectedCurrency.code, 'NGN');
  assert.equal(options.today, todayIn(rt));
  assert.equal(options.currencies.length, 42);
  assert.deepEqual(options.frequencies.map(f => f.id), ['monthly', 'semimonthly', 'biweekly', 'weekly', 'quarterly']);

  const canada = rt.callFromClient('setLendingProfileChoice', 'ca');
  assert.ok(canada, 'the raw profile held Infinity in its tiers');
  assert.equal(canada.profile.tiers, undefined);
  assert.equal(canada.currency.code, 'CAD', 'the market currency is adopted while none was chosen');
  rt.call('setSelectedCurrency', 'EUR');
  assert.equal(rt.callFromClient('setLendingProfileChoice', 'uk').currency.code, 'EUR', 'a chosen currency is kept');
  assert.equal(rt.state.properties.document.get('LOANWISE_PROFILE'), 'uk');

  const menu = newRuntime({ uiResponses: { promptText: 'btc' } });
  menu.call('chooseCurrencyFromMenu');
  assert.match(menu.state.alerts.at(-1).prompt, /₿1,234,567\.89000000 \(Bitcoin\)/);
  const unknown = newRuntime({ uiResponses: { promptText: 'XYZ' } });
  unknown.call('chooseCurrencyFromMenu');
  assert.match(unknown.state.alerts.at(-1).prompt, /XYZ is not in the list/);
  assert.equal(unknown.state.properties.document.get('LOANWISE_CURRENCY'), undefined);
});

test('the inputs sheet: created once, read back as plain data, and a second setup keeps what was typed', () => {
  const rt = newRuntime({ timeZone: 'Asia/Tokyo' });
  rt.call('setupInputsSheetFromMenu');
  assert.match(rt.state.alerts.at(-1).prompt, /Inputs sheet ready/);
  rt.eval(`(function () {
    var sheet = SpreadsheetApp.getActive().getSheetByName('LoanWise Inputs');
    sheet.getRange('B4').setValue(450000);
    sheet.getRange('B8').setValue('7.5');
    sheet.getRange('B9').setFormula('=10+5');
    sheet.getRange('B10').setValue('Bi-weekly');
    sheet.getRange('B12').setValue('abc');
    sheet.getRange('B16').setValue(Utilities.parseDate('2027-03-01', 'Asia/Tokyo', 'yyyy-MM-dd'));
  })()`);
  const read = rt.callFromClient('readInputsFromSheet');
  assert.ok(read, 'version 1.0 returned a Date, so the sidebar received null');
  assert.deepEqual([read.inputs.propertyPrice, read.inputs.annualRate, read.inputs.years, read.inputs.frequency, read.inputs.startDate],
    [450000, 7.5, 15, 'biweekly', '2027-03-01']);
  assert.deepEqual(read.warnings, ['Up-front fees: "abc" is not a number, so 0 was used.']);

  const again = rt.call('setupInputsSheet');
  assert.match(again.message, /were kept/);
  const values = rt.values('LoanWise Inputs');
  assert.equal(values[3][1], 450000, 'version 1.0 reset every value to its default');
  assert.deepEqual(rt.formulas('LoanWise Inputs').map(f => f.formula), ['=10+5']);
  assert.equal(rt.callFromClient('readInputsFromSheet').inputs.years, 15);
});

test('affordability and refinance', () => {
  const rt = newRuntime();
  // A blank contribution (null from the sidebar) uses the market minimum, not 0% (version 1.0).
  const blank = rt.callFromClient('calculateAffordability', { monthlyIncome: 5000, monthlyDebts: 300, annualRate: 6, years: 30, equityPercent: null, dtiLimit: null, profileId: 'generic' });
  const twenty = rt.callFromClient('calculateAffordability', { monthlyIncome: 5000, monthlyDebts: 300, annualRate: 6, years: 30, equityPercent: 20, dtiLimit: 36, profileId: 'generic' });
  assert.deepEqual([blank.maxPayment, blank.maxPropertyPrice], [twenty.maxPayment, twenty.maxPropertyPrice]);
  assert.equal(blank.maxPayment, 1500);
  assert.equal(blank.maxLoan, 250187.42);
  assert.match(rt.call('calculateAffordability', { monthlyIncome: 5000, annualRate: -1, years: 30 }).error, /interest rate of zero or more/);
  assert.equal(rt.call('calculateAffordability', { monthlyIncome: 1000, monthlyDebts: 500, annualRate: 6, years: 30, profileId: 'generic' }).affordable, false);

  const refi = rt.callFromClient('calculateRefinance', { currentBalance: 200000, currentRate: 7, remainingYears: 25, newRate: 5.5, newYears: 25, switchingCosts: 4000 });
  assert.deepEqual([refi.currentPayment, refi.newPayment, refi.monthlySaving, refi.breakEvenMonths, refi.worthwhile], [1413.56, 1228.17, 185.39, 22, true]);
  const worse = rt.call('calculateRefinance', { currentBalance: 200000, currentRate: 5, remainingYears: 10, newRate: 5, newYears: 30, switchingCosts: 1000 });
  assert.equal(worse.worthwhile, false);
  assert.match(rt.call('calculateRefinance', { currentBalance: 200000, currentRate: 'x', remainingYears: 10, newRate: 5, newYears: 30 }).error, /interest rate/);
});
