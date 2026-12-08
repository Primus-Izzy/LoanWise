/**
 * LoanWise - A Google Sheets add-on for loan amortization schedules and calculations
 * Author: Isreal Oyarinde
 */

// Input limits. The sidebar enforces the same ranges (rates up to 200%, terms up to 60 years).
var LOAN_LIMITS = {
  MAX_PRINCIPAL: 1e12,
  MAX_RATE: 200,
  MAX_YEARS: 60
};

var SCHEDULE_HEADERS = [
  'Payment #', 'Payment Date', 'Beginning Balance', 'Payment', 'Interest',
  'Principal', 'Extra Principal', 'Ending Balance', 'Cumulative Interest'
];

/**
 * Creates menu when add-on is installed
 */
function onInstall(e) {
  onOpen(e);
}

/**
 * Creates custom menu in the spreadsheet
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createAddonMenu()
    .addItem('Open LoanWise', 'openSidebar')
    .addSeparator()
    .addItem('Quick Loan Calculator', 'quickLoanCalculator')
    .addItem('Compare Loans', 'compareLoans')
    .addSeparator()
    .addItem('Create inputs sheet', 'setupInputsSheetFromMenu')
    .addItem('Set currency', 'chooseCurrencyFromMenu')
    .addItem('Help', 'showHelp')
    .addToUi();
}

/**
 * Opens the LoanWise sidebar
 */
function openSidebar() {
  openSidebarOnTab_('loan');
}

/**
 * Compare loans menu action: opens the sidebar on the Compare tab.
 */
function compareLoans() {
  openSidebarOnTab_('compare');
}

/**
 * Sidebars are always 300 px wide in Sheets, so no width is set.
 */
function openSidebarOnTab_(tab) {
  const template = HtmlService.createTemplateFromFile('sidebar');
  template.initialTab = tab;
  SpreadsheetApp.getUi().showSidebar(template.evaluate().setTitle('LoanWise'));
}

/**
 * Shows help dialog
 */
function showHelp() {
  const ui = SpreadsheetApp.getUi();
  ui.alert('LoanWise Help',
    'Open the sidebar with Extensions > LoanWise > Open LoanWise. Choose your currency and your ' +
    'country / lending profile at the top; both are saved with this spreadsheet.\n\n' +
    '• Loan: payment per period, total interest, APR with up-front fees and the payoff date, paid ' +
    'monthly, semi-monthly, biweekly, weekly or quarterly. "Write schedule to sheet" creates a new ' +
    'sheet with every payment, totals, yearly totals and a principal vs interest chart. "Calculate ' +
    'impact" shows what an extra amount with every payment saves.\n' +
    '• Mortgage: property price and your contribution (percentage or amount), loan-to-value, running ' +
    'costs and a check against the typical minimum contribution for the selected market.\n' +
    '• Afford: the highest property price an income supports at a debt-to-income limit.\n' +
    '• Refinance: the current loan against a new one, with switching costs and the break-even month.\n' +
    '• Compare: several loans side by side (payment, interest, fees, APR); save them to a sheet.\n\n' +
    'Create inputs sheet keeps loan figures in the spreadsheet; "Read inputs from sheet" in the ' +
    'sidebar loads them into the tab you are on. Quick Loan Calculator answers three questions.\n\n' +
    'Interest is charged per payment period (yearly rate / payments per year) and rounded to two ' +
    'decimals; the last payment clears what is left, so it can differ slightly from the others. Lending ' +
    'profiles are typical market guidance, not a lender\'s terms. Treat results as estimates.',
    ui.ButtonSet.OK);
}

/**
 * Calculates loan payment using PMT formula, rounded to two decimals.
 * Invalid input throws an error with a message meant for the user.
 */
function calculateLoanPayment(principal, annualRate, years, paymentsPerYear = 12) {
  const loan = normalizeLoanInput_({ principal: principal, annualRate: annualRate, years: years }, paymentsPerYear);
  return periodicPayment_(loan.principal, loan.annualRate, loan.totalPayments, loan.paymentsPerYear);
}

/**
 * Generates a complete amortization schedule. Every value in the result is plain data (payment
 * dates are 'yyyy-MM-dd' text in the spreadsheet's time zone), so it can be sent to the sidebar.
 */
function generateAmortizationSchedule(loanData) {
  try {
    const data = loanData || {};

    // Frequency is chosen by the user: biweekly payments alone typically remove
    // years from a term because there are 26 of them rather than 12.
    const frequency = frequencyOrDefault_(data.frequency);
    const paymentsPerYear = paymentsPerYearFor(frequency);
    const loan = normalizeLoanInput_(data, paymentsPerYear);
    const firstPaymentDate = dateKeyFrom_(data.startDate);
    const payment = periodicPayment_(loan.principal, loan.annualRate, loan.totalPayments, paymentsPerYear);
    const upfrontFees = optionalAmount_(data.upfrontFees, 'Up-front fees');
    const recurring = calculateRecurringCosts(readRecurringCosts_(data.recurringCosts), paymentsPerYear);

    const schedule = [];
    let balance = loan.principal;
    let cumulativeInterest = 0;

    for (let period = 1; period <= loan.totalPayments && balance > 0; period++) {
      // One multiplication and one division keep floating-point error away from half-cent ties
      // (checked against exact rational arithmetic).
      const interestPayment = round2(balance * loan.annualRate / (100 * paymentsPerYear));
      let principalPart = Math.max(0, round2(payment - interestPayment));
      let extra = 0;
      if (period === loan.totalPayments || principalPart >= balance) {
        // The last payment pays off what is left, so principal repaid totals the loan exactly.
        principalPart = balance;
      } else {
        extra = Math.min(loan.extraPayment, round2(balance - principalPart));
      }
      let endingBalance = round2(balance - principalPart - extra);

      // Absorb a one-cent rounding residual instead of leaving a one-cent payment behind.
      if (endingBalance > 0 && endingBalance <= 0.01) {
        principalPart = round2(principalPart + endingBalance);
        endingBalance = 0;
      }

      cumulativeInterest = round2(cumulativeInterest + interestPayment);
      schedule.push({
        period: period,
        paymentDate: paymentDateKey_(firstPaymentDate, frequency, period - 1),
        beginningBalance: balance,
        payment: round2(interestPayment + principalPart + extra),
        interestPayment: interestPayment,
        principalPayment: round2(principalPart + extra),
        extraPayment: extra,
        endingBalance: endingBalance,
        cumulativeInterest: cumulativeInterest
      });

      balance = endingBalance;
    }

    const totalInterest = round2(schedule.reduce((sum, p) => sum + p.interestPayment, 0));
    const totalAmount = round2(schedule.reduce((sum, p) => sum + p.payment, 0));
    const last = schedule[schedule.length - 1];

    return {
      success: true,
      schedule: schedule,
      summary: {
        originalLoan: loan.principal,
        annualRate: loan.annualRate,
        years: loan.years,
        currency: getSelectedCurrency().code,
        frequency: frequency,
        paymentsPerYear: paymentsPerYear,
        // The regular payment per period (the name predates payment frequencies).
        monthlyPayment: payment,
        finalPayment: last.payment,
        extraPayment: loan.extraPayment,
        paymentWithCosts: round2(payment + recurring.perPeriod),
        recurringPerPeriod: recurring.perPeriod,
        recurringAnnual: recurring.annualTotal,
        upfrontFees: upfrontFees,
        totalPayments: schedule.length,
        totalInterest: totalInterest,
        totalExtra: round2(schedule.reduce((sum, p) => sum + p.extraPayment, 0)),
        totalAmount: totalAmount,
        // Everything the borrower parts with, not just principal and interest.
        totalCostOfBorrowing: round2(totalAmount + upfrontFees + (recurring.perPeriod * schedule.length)),
        interestShare: totalAmount > 0 ? Math.round((totalInterest / totalAmount) * 1000) / 10 : 0,
        // From the actual payments, so a shorter loan (extra payments) or a different last payment
        // does not distort it.
        apr: calculateAPR(loan.principal, schedule.map(p => p.payment), paymentsPerYear, schedule.length, upfrontFees),
        firstPaymentDate: firstPaymentDate,
        payoffDate: last.paymentDate,
        durationLabel: durationLabel_(schedule.length, paymentsPerYear)
      }
    };

  } catch (error) {
    return {
      success: false,
      error: errorText_(error)
    };
  }
}

/**
 * The summary of a loan without the payment-by-payment rows, for the sidebar.
 */
function calculateLoanSummary(loanData) {
  const result = generateAmortizationSchedule(loanData);
  return result.success ? { success: true, summary: result.summary } : result;
}

/**
 * Returns a sheet name that is not already in use, appending a counter when
 * needed. Prevents same-day schedules from clobbering each other.
 */
function getUniqueSheetName(spreadsheet, baseName) {
  let name = baseName;
  let counter = 2;
  while (spreadsheet.getSheetByName(name)) {
    name = `${baseName} (${counter})`;
    counter++;
  }
  return name;
}

/**
 * Creates amortization schedule in a new sheet
 * Optional loanData.mortgage ({propertyPrice, equityAmount, equityPercent, loanToValue}) and
 * loanData.equityLabel add the purchase to the summary block.
 */
function createAmortizationSheet(loanData) {
  try {
    const data = loanData || {};
    const result = generateAmortizationSchedule(data);
    if (!result.success) {
      throw new Error(result.error);
    }

    const summary = result.summary;
    const money = currencyNumberFormat(getSelectedCurrency());
    const tz = spreadsheetTimeZone_();
    const toDate = key => Utilities.parseDate(key, tz, 'yyyy-MM-dd');

    const sheetName = withLock_(function () {
      const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      const name = getUniqueSheetName(spreadsheet, `Loan Schedule - ${todayKey_()}`);

      // Always create a fresh sheet; never overwrite an earlier schedule
      const sheet = spreadsheet.insertSheet(name);

      // Add title and loan summary
      sheet.getRange(1, 1).setValue('LOAN AMORTIZATION SCHEDULE').setFontSize(16).setFontWeight('bold');
      sheet.getRange(1, 1, 1, SCHEDULE_HEADERS.length).merge().setHorizontalAlignment('center');

      const summaryBlock = scheduleSummaryRows_(data, summary, money, toDate);
      sheet.getRange(3, 1, summaryBlock.values.length, 5).setValues(summaryBlock.values)
        .setNumberFormats(summaryBlock.formats);
      sheet.getRange(3, 1, summaryBlock.values.length, 1).setFontWeight('bold');
      sheet.getRange(3, 4, summaryBlock.values.length, 1).setFontWeight('bold');

      // Add schedule headers
      const headerRow = 3 + summaryBlock.values.length + 1;
      sheet.getRange(headerRow, 1, 1, SCHEDULE_HEADERS.length).setValues([SCHEDULE_HEADERS])
        .setFontWeight('bold').setBackground('#4285f4').setFontColor('white');

      // Add schedule data: dates are real dates at midnight in the spreadsheet's time zone.
      const firstDataRow = headerRow + 1;
      const scheduleData = result.schedule.map(payment => [
        payment.period,
        toDate(payment.paymentDate),
        payment.beginningBalance,
        payment.payment,
        payment.interestPayment,
        round2(payment.principalPayment - payment.extraPayment),
        payment.extraPayment,
        payment.endingBalance,
        payment.cumulativeInterest
      ]);
      sheet.getRange(firstDataRow, 1, scheduleData.length, SCHEDULE_HEADERS.length).setValues(scheduleData);
      sheet.getRange(firstDataRow, 2, scheduleData.length, 1).setNumberFormat('yyyy-mm-dd');
      sheet.getRange(firstDataRow, 3, scheduleData.length, 7).setNumberFormat(money);

      // Add totals row
      const totalRow = firstDataRow + scheduleData.length;
      const sumOf = column => `=SUM(${column}${firstDataRow}:${column}${totalRow - 1})`;
      sheet.getRange(totalRow, 1, 1, SCHEDULE_HEADERS.length)
        .setValues([['TOTALS', '', '', sumOf('D'), sumOf('E'), sumOf('F'), sumOf('G'), '', '']])
        .setFontWeight('bold').setBackground('#f0f0f0');
      sheet.getRange(totalRow, 4, 1, 4).setNumberFormat(money);

      // Yearly totals and a stacked chart of principal vs interest per loan year.
      const yearly = yearlyTotals_(result.schedule, summary.paymentsPerYear);
      const yearColumn = SCHEDULE_HEADERS.length + 2;
      sheet.getRange(headerRow, yearColumn, 1, 4).setValues([['Loan Year', 'Interest', 'Principal', 'Ending Balance']])
        .setFontWeight('bold').setBackground('#e8f5e9');
      sheet.getRange(firstDataRow, yearColumn, yearly.length, 4)
        .setValues(yearly.map(y => ['Year ' + y.year, y.interest, y.principal, y.ending]));
      sheet.getRange(firstDataRow, yearColumn + 1, yearly.length, 3).setNumberFormat(money);
      const chart = sheet.newChart()
        .setChartType(Charts.ChartType.COLUMN)
        .addRange(sheet.getRange(headerRow, yearColumn, yearly.length + 1, 3))
        .setOption('isStacked', true)
        .setOption('title', 'Principal and interest paid per loan year')
        .setPosition(3, yearColumn + 5, 0, 0)
        .build();
      sheet.insertChart(chart);

      // Auto-resize columns
      sheet.autoResizeColumns(1, SCHEDULE_HEADERS.length);
      sheet.activate();
      return name;
    });

    return {
      success: true,
      sheetName: sheetName,
      summary: summary,
      message: `Amortization schedule created in sheet: ${sheetName}`
    };

  } catch (error) {
    return {
      success: false,
      error: errorText_(error)
    };
  }
}

/**
 * The summary block of a schedule sheet as label/value pairs in two columns, with a number
 * format for every cell (amounts in the chosen currency, real dates and percentages).
 */
function scheduleSummaryRows_(data, summary, money, toDate) {
  const left = [
    ['Loan amount', summary.originalLoan, money],
    ['Interest rate (yearly)', summary.annualRate / 100, '0.000%'],
    ['Term', summary.years + (summary.years === 1 ? ' year' : ' years') + ' (' + summary.totalPayments + ' payments)', '@'],
    ['Payment frequency', frequencyLabel_(summary.frequency), '@'],
    ['First payment', toDate(summary.firstPaymentDate), 'yyyy-mm-dd'],
    ['Extra payment per period', summary.extraPayment, money],
    ['Up-front fees', summary.upfrontFees, money]
  ];
  const mortgage = data.mortgage;
  if (mortgage && isFinite(Number(mortgage.propertyPrice)) && Number(mortgage.propertyPrice) > 0) {
    const label = safeText_(cleanText_(data.equityLabel).slice(0, 60)) || 'Contribution';
    left.push(['Property price', Number(mortgage.propertyPrice), money]);
    left.push([label, Number(mortgage.equityAmount) || 0, money]);
    left.push([label + ' share', (Number(mortgage.equityPercent) || 0) / 100, '0.00%']);
    left.push(['Loan to value', (Number(mortgage.loanToValue) || 0) / 100, '0.00%']);
  }

  const right = [
    ['Payment per period', summary.monthlyPayment, money],
    ['Last payment', summary.finalPayment, money],
    ['Number of payments', summary.totalPayments, '0'],
    ['Total interest', summary.totalInterest, money],
    ['Total paid (principal + interest)', summary.totalAmount, money],
    ['Payoff date', toDate(summary.payoffDate), 'yyyy-mm-dd'],
    ['APR (with up-front fees)', summary.apr === null ? '' : summary.apr / 100, '0.00%'],
    ['Interest share of total paid', summary.interestShare / 100, '0.0%']
  ];
  if (summary.recurringPerPeriod > 0) {
    right.push(['Running costs per year', summary.recurringAnnual, money]);
    right.push(['Payment incl. running costs', summary.paymentWithCosts, money]);
  }
  right.push(['Total incl. fees and running costs', summary.totalCostOfBorrowing, money]);

  const values = [];
  const formats = [];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const l = left[i] || ['', '', '@'];
    const r = right[i] || ['', '', '@'];
    values.push([l[0], l[1], '', r[0], r[1]]);
    formats.push(['@', l[2], '@', '@', r[2]]);
  }
  return { values: values, formats: formats };
}

/**
 * Totals per loan year (the first paymentsPerYear payments are year 1) for the sheet's chart.
 */
function yearlyTotals_(schedule, paymentsPerYear) {
  const years = [];
  schedule.forEach(function (row) {
    const index = Math.floor((row.period - 1) / paymentsPerYear);
    if (!years[index]) years[index] = { year: index + 1, interest: 0, principal: 0, ending: 0 };
    years[index].interest = round2(years[index].interest + row.interestPayment);
    years[index].principal = round2(years[index].principal + row.principalPayment);
    years[index].ending = row.endingBalance;
  });
  return years;
}

/**
 * Calculates loan comparison scenarios. Blank scenarios are skipped; a partly filled one is
 * reported by name instead of being dropped without a word.
 * Each scenario: {name, label, principal, annualRate, years, frequency, upfrontFees}.
 */
function compareLoanScenarios(scenarios) {
  try {
    const filled = (Array.isArray(scenarios) ? scenarios : []).filter(s => s && !isBlankScenario_(s));
    if (filled.length < 2) {
      throw new Error('Fill in at least two scenarios with an amount, a rate and a term.');
    }

    const comparisons = filled.map((scenario, index) => {
      const name = cleanText_(scenario.name).slice(0, 60) || cleanText_(scenario.label).slice(0, 60) || `Loan ${index + 1}`;
      const result = generateAmortizationSchedule(Object.assign({}, scenario, { extraPayment: scenario.extraPayment || 0 }));
      if (!result.success) {
        throw new Error(name + ': ' + result.error);
      }
      const summary = result.summary;
      return {
        scenario: name,
        principal: summary.originalLoan,
        rate: summary.annualRate,
        years: summary.years,
        frequency: summary.frequency,
        paymentsPerYear: summary.paymentsPerYear,
        monthlyPayment: summary.monthlyPayment,
        totalPayments: summary.totalPayments,
        totalInterest: summary.totalInterest,
        upfrontFees: summary.upfrontFees,
        // What the loan costs beyond the amount borrowed.
        costOfBorrowing: round2(summary.totalInterest + summary.upfrontFees),
        apr: summary.apr,
        totalAmount: summary.totalAmount,
        savings: 0 // Will be calculated relative to first scenario
      };
    });

    // Savings relative to the first scenario: the difference in interest plus fees, which stays
    // meaningful when the loan amounts differ (total paid would mostly compare the amounts).
    const baseCost = comparisons[0].costOfBorrowing;
    comparisons.forEach(comp => {
      comp.savings = round2(baseCost - comp.costOfBorrowing);
    });

    const lowest = valueOf => comparisons.reduce((best, comp, i) => (valueOf(comp) < valueOf(comparisons[best]) ? i : best), 0);
    return {
      success: true,
      comparisons: comparisons,
      lowestCostIndex: lowest(comp => comp.costOfBorrowing),
      // Payments a year, so weekly and monthly loans are compared fairly.
      lowestPaymentIndex: lowest(comp => comp.monthlyPayment * comp.paymentsPerYear)
    };

  } catch (error) {
    return {
      success: false,
      error: errorText_(error)
    };
  }
}

/**
 * Creates loan comparison sheet
 */
function createComparisonSheet(scenarios) {
  try {
    const result = compareLoanScenarios(scenarios);
    if (!result.success) {
      throw new Error(result.error);
    }

    const money = currencyNumberFormat(getSelectedCurrency());
    const headers = [
      'Scenario', 'Loan Amount', 'Interest Rate', 'Term (Years)', 'Payment Frequency',
      'Payment per Period', 'Number of Payments', 'Total Interest', 'Up-front Fees',
      'Interest + Fees', 'APR (with fees)', 'Total Paid', 'Saving vs First'
    ];
    const columnFormats = { 2: money, 3: '0.000%', 6: money, 7: '0', 8: money, 9: money, 10: money, 11: '0.00%', 12: money, 13: money };

    const sheetName = withLock_(function () {
      const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      const name = getUniqueSheetName(spreadsheet, `Loan Comparison - ${todayKey_()}`);

      // Always create a fresh sheet; never overwrite an earlier comparison
      const sheet = spreadsheet.insertSheet(name);

      // Add title
      sheet.getRange(1, 1).setValue('LOAN COMPARISON ANALYSIS').setFontSize(16).setFontWeight('bold');
      sheet.getRange(1, 1, 1, headers.length).merge().setHorizontalAlignment('center');

      // Add headers
      sheet.getRange(3, 1, 1, headers.length).setValues([headers])
        .setFontWeight('bold').setBackground('#4285f4').setFontColor('white');

      // Add comparison data; a name that looks like a formula, number or date stays text.
      const comparisonData = result.comparisons.map(comp => [
        safeText_(comp.scenario),
        comp.principal,
        comp.rate / 100,
        comp.years,
        frequencyLabel_(comp.frequency),
        comp.monthlyPayment,
        comp.totalPayments,
        comp.totalInterest,
        comp.upfrontFees,
        comp.costOfBorrowing,
        comp.apr === null ? '' : comp.apr / 100,
        comp.totalAmount,
        comp.savings
      ]);
      sheet.getRange(4, 1, comparisonData.length, headers.length).setValues(comparisonData);
      sheet.getRange(4, 1, comparisonData.length, 1).setNumberFormat('@');
      Object.keys(columnFormats).forEach(col => {
        sheet.getRange(4, Number(col), comparisonData.length, 1).setNumberFormat(columnFormats[col]);
      });

      sheet.getRange(4 + result.lowestCostIndex, 1, 1, headers.length).setBackground('#e8f5e9');
      sheet.getRange(5 + comparisonData.length, 1)
        .setValue('Highlighted: lowest interest plus up-front fees. "Saving vs First" compares interest plus fees with the first scenario.')
        .setFontStyle('italic');

      sheet.autoResizeColumns(1, headers.length);
      sheet.activate();
      return name;
    });

    return Object.assign({
      success: true,
      sheetName: sheetName,
      message: `Loan comparison created in sheet: ${sheetName}`
    }, result);

  } catch (error) {
    return {
      success: false,
      error: errorText_(error)
    };
  }
}

/**
 * Quick loan calculator for menu action
 */
function quickLoanCalculator() {
  const ui = SpreadsheetApp.getUi();
  const ask = function (title, question) {
    const response = ui.prompt(title, question, ui.ButtonSet.OK_CANCEL);
    return response.getSelectedButton() === ui.Button.OK ? response.getResponseText() : null;
  };

  const principal = ask('Loan Amount', 'Enter the loan amount (e.g., 250000):');
  if (principal === null) return;

  const rate = ask('Interest Rate', 'Enter the annual interest rate in % (e.g., 4.5):');
  if (rate === null) return;

  const years = ask('Loan Term', 'Enter the loan term in years (e.g., 30):');
  if (years === null) return;

  // Text such as "250,000" or "4.5%" is understood; monthly payments.
  const result = generateAmortizationSchedule({ principal: principal, annualRate: rate, years: years, frequency: 'monthly' });
  if (!result.success) {
    ui.alert('Loan Payment Calculation', result.error, ui.ButtonSet.OK);
    return;
  }

  const s = result.summary;
  ui.alert('Loan Payment Calculation',
    `Loan Amount: ${formatMoney(s.originalLoan)}\n` +
    `Interest Rate: ${s.annualRate}% a year\n` +
    `Term: ${s.durationLabel} (${s.totalPayments} monthly payments)\n\n` +
    `Monthly Payment: ${formatMoney(s.monthlyPayment)}\n` +
    (s.finalPayment !== s.monthlyPayment ? `Last Payment: ${formatMoney(s.finalPayment)}\n` : '') +
    `Total Interest: ${formatMoney(s.totalInterest)}\n` +
    `Total Paid: ${formatMoney(s.totalAmount)}`,
    ui.ButtonSet.OK);
}

/**
 * Calculates the impact of extra payments. Takes the loan as an object
 * {principal, annualRate, years, extraPayment, frequency} or, as in version 1.0, as
 * (principal, annualRate, years, extraPayment). The extra amount is paid with every payment.
 */
function calculateExtraPaymentImpact(input, annualRate, years, extraPayment) {
  try {
    const data = input !== null && typeof input === 'object'
      ? input
      : { principal: input, annualRate: annualRate, years: years, extraPayment: extraPayment };

    // Calculate without extra payments
    const normal = generateAmortizationSchedule(Object.assign({}, data, { extraPayment: 0 }));
    if (!normal.success) return normal;

    // Calculate with extra payments
    const withExtra = generateAmortizationSchedule(data);
    if (!withExtra.success) return withExtra;
    if (!(withExtra.summary.extraPayment > 0)) {
      return { success: false, error: 'Enter an extra payment greater than zero.' };
    }

    const perYear = normal.summary.paymentsPerYear;
    const paymentsSaved = normal.summary.totalPayments - withExtra.summary.totalPayments;

    return {
      success: true,
      impact: {
        frequency: normal.summary.frequency,
        extraPayment: withExtra.summary.extraPayment,
        interestSaved: round2(normal.summary.totalInterest - withExtra.summary.totalInterest),
        paymentsSaved: paymentsSaved,
        monthsSaved: Math.round(paymentsSaved * 12 / perYear),
        yearsSaved: Math.round((paymentsSaved / perYear) * 10) / 10,
        timeSavedLabel: durationLabel_(paymentsSaved, perYear),
        originalTotalInterest: normal.summary.totalInterest,
        originalPayments: normal.summary.totalPayments,
        newTotalInterest: withExtra.summary.totalInterest,
        newPayoffTime: withExtra.summary.totalPayments,
        newPayoffDate: withExtra.summary.payoffDate
      }
    };

  } catch (error) {
    return {
      success: false,
      error: errorText_(error)
    };
  }
}

/**
 * Everything the sidebar needs to build its form: currencies, the chosen one,
 * payment frequencies and lending profiles.
 */
function getLoanWiseOptions() {
  var profile = getLendingProfile(
    PropertiesService.getDocumentProperties().getProperty(PROFILE_PROPERTY_KEY) || 'generic'
  );
  return {
    currencies: getCurrencies(),
    selectedCurrency: getSelectedCurrency(),
    frequencies: getPaymentFrequencies(),
    profiles: getLendingProfiles(),
    selectedProfile: profile.id,
    equityLabel: profile.equityLabel,
    // Today in the spreadsheet's time zone, the default first payment date.
    today: todayKey_()
  };
}

var PROFILE_PROPERTY_KEY = 'LOANWISE_PROFILE';
var INPUTS_SHEET = 'LoanWise Inputs';

function setLendingProfileChoice(profileId) {
  var profile = getLendingProfile(profileId);
  PropertiesService.getDocumentProperties().setProperty(PROFILE_PROPERTY_KEY, profile.id);
  // Adopt the market's usual currency unless the user already chose one.
  if (profile.currency && !PropertiesService.getDocumentProperties().getProperty(CURRENCY_PROPERTY_KEY)) {
    setSelectedCurrency(profile.currency);
  }
  // The public view of the profile: its tiers hold Infinity, which cannot be sent to the sidebar.
  return { success: true, profile: publicLendingProfile_(profile), currency: getSelectedCurrency() };
}

/**
 * A full mortgage calculation: contribution split, market check, schedule and
 * true cost, in one call so the sidebar does not have to orchestrate it.
 */
function calculateMortgage(input) {
  try {
    var data = input || {};
    var split = calculateEquitySplit(data.propertyPrice, data.equityPercent, data.equityAmount);
    if (!split.success) return split;

    var schedule = generateAmortizationSchedule({
      principal: split.principal,
      annualRate: data.annualRate,
      years: data.years,
      startDate: data.startDate,
      extraPayment: data.extraPayment,
      frequency: data.frequency || 'monthly',
      upfrontFees: data.upfrontFees,
      recurringCosts: data.recurringCosts || {}
    });
    if (!schedule.success) return schedule;

    return {
      success: true,
      equity: split,
      requirement: checkEquityRequirement(data.profileId, split.propertyPrice, split.principal, split.equityPercent),
      summary: schedule.summary
    };
  } catch (error) {
    return { success: false, error: errorText_(error) };
  }
}

/**
 * Writes the schedule of a mortgage to a new sheet, recomputing the split from the same input
 * the sidebar calculated with, so the sheet always matches the figures on screen.
 */
function createMortgageScheduleSheet(input) {
  try {
    var data = input || {};
    var split = calculateEquitySplit(data.propertyPrice, data.equityPercent, data.equityAmount);
    if (!split.success) return split;
    return createAmortizationSheet(Object.assign({}, data, {
      principal: split.principal,
      mortgage: split,
      equityLabel: getLendingProfile(data.profileId).equityLabel
    }));
  } catch (error) {
    return { success: false, error: errorText_(error) };
  }
}

/**
 * Creates a sheet the user can type into, so values live in the spreadsheet and
 * can be edited and recalculated instead of retyped into the sidebar each time.
 * Running it again keeps every value (and formula) already in column B.
 */
function setupInputsSheet() {
  try {
    return withLock_(function () {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sheet = ss.getSheetByName(INPUTS_SHEET);
      var existing = sheet ? sheet.getRange(1, 1, 16, 2) : null;
      var existingValues = existing ? existing.getValues() : null;
      var existingFormulas = existing ? existing.getFormulas() : null;
      if (!sheet) sheet = ss.insertSheet(INPUTS_SHEET);

      var currency = getSelectedCurrency();
      var profile = getLendingProfile(
        PropertiesService.getDocumentProperties().getProperty(PROFILE_PROPERTY_KEY) || 'generic'
      );

      var rows = [
        ['LoanWise Inputs', ''],
        ['Edit the values in column B, then use "Read inputs from sheet" in the sidebar.', ''],
        ['', ''],
        ['Property price', 0],
        [profile.equityLabel + ' (%)', profile.minPercent || 20],
        [profile.equityLabel + ' (amount, optional)', ''],
        ['Loan amount (used when there is no property price)', 0],
        ['Annual interest rate (%)', 0],
        ['Term (years)', 20],
        ['Payment frequency (monthly/biweekly/weekly/semimonthly/quarterly)', 'monthly'],
        ['Extra payment per period', 0],
        ['Up-front fees', 0],
        ['Annual insurance', 0],
        ['Annual property tax', 0],
        ['Annual service charge', 0],
        ['Start date', Utilities.parseDate(todayKey_(), spreadsheetTimeZone_(), 'yyyy-MM-dd')]
      ];

      // Keep what the user already entered: a formula as its formula, a value as its value.
      var kept = 0;
      if (existingValues) {
        for (var r = 3; r < rows.length; r++) {
          if (existingFormulas[r][1]) {
            rows[r][1] = existingFormulas[r][1];
            kept++;
          } else if (existingValues[r][1] !== '' && existingValues[r][1] !== null) {
            rows[r][1] = existingValues[r][1];
            kept++;
          }
        }
      }

      sheet.getRange(1, 1, rows.length, 2).setValues(rows);
      sheet.getRange(1, 1).setFontWeight('bold').setFontSize(14);
      sheet.getRange(2, 1).setFontStyle('italic').setFontColor('#666666');
      sheet.getRange(4, 1, rows.length - 3, 1).setFontWeight('bold');

      var moneyFormat = currencyNumberFormat(currency);
      [4, 6, 7, 11, 12, 13, 14, 15].forEach(function (r) {
        sheet.getRange(r, 2).setNumberFormat(moneyFormat);
      });
      sheet.getRange(5, 2).setNumberFormat('0.00"%"');
      sheet.getRange(8, 2).setNumberFormat('0.00"%"');
      sheet.getRange(16, 2).setNumberFormat('yyyy-mm-dd');
      sheet.setColumnWidth(1, 340);
      sheet.setColumnWidth(2, 180);
      sheet.getRange(4, 2, rows.length - 3, 1).setBackground('#fff8e1');

      sheet.activate();
      return {
        success: true,
        message: existingValues
          ? 'Inputs sheet refreshed. ' + kept + ' value(s) already in column B were kept.'
          : 'Inputs sheet ready. Fill in column B, then read it from the sidebar.'
      };
    });
  } catch (error) {
    return { success: false, error: errorText_(error) };
  }
}

/**
 * Reads the Inputs sheet back into the shape the sidebar and calculators use.
 * Values that cannot be used are replaced by a default and listed in `warnings`.
 */
function readInputsFromSheet() {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(INPUTS_SHEET);
    if (!sheet) {
      return { success: false, error: 'No inputs sheet yet. Use "Create inputs sheet" first.' };
    }
    var values = sheet.getRange(1, 1, 16, 2).getValues();
    var warnings = [];
    var v = function (row) { return values[row - 1][1]; };
    var label = function (row) { return String(values[row - 1][0] || 'Row ' + row); };
    var num = function (row) {
      var raw = v(row);
      if (raw === '' || raw === null) return 0;
      var n = parseNumber_(raw);
      if (n === null) {
        warnings.push(label(row) + ': "' + String(raw) + '" is not a number, so 0 was used.');
        return 0;
      }
      return n;
    };

    var frequency = normalizeFrequency_(v(10));
    if (!frequency) {
      if (String(v(10)).trim()) warnings.push(label(10) + ': "' + String(v(10)) + '" is not a known frequency, so monthly was used.');
      frequency = 'monthly';
    }

    var startDate;
    try {
      startDate = dateKeyFrom_(v(16));
    } catch (e) {
      startDate = todayKey_();
      warnings.push(label(16) + ' is not a date, so today was used.');
    }

    return {
      success: true,
      inputs: {
        propertyPrice: num(4),
        equityPercent: num(5),
        equityAmount: v(6) === '' ? '' : num(6),
        principal: num(7),
        annualRate: num(8),
        years: num(9),
        frequency: frequency,
        extraPayment: num(11),
        upfrontFees: num(12),
        recurringCosts: {
          annualInsurance: num(13),
          annualPropertyTax: num(14),
          annualServiceCharge: num(15)
        },
        // 'yyyy-MM-dd' in the spreadsheet's time zone (a Date cannot be sent to the sidebar).
        startDate: startDate
      },
      warnings: warnings
    };
  } catch (error) {
    return { success: false, error: errorText_(error) };
  }
}

/**
 * Menu wrapper: the sidebar path returns a value, the menu path reports.
 */
function setupInputsSheetFromMenu() {
  var result = setupInputsSheet();
  var ui = SpreadsheetApp.getUi();
  ui.alert(result.success ? 'Inputs sheet ready' : 'Could not create inputs sheet',
    result.success ? result.message : result.error, ui.ButtonSet.OK);
}

/**
 * Menu currency picker. The sidebar has a dropdown; this is for users who never
 * open it.
 */
function chooseCurrencyFromMenu() {
  var ui = SpreadsheetApp.getUi();
  var current = getSelectedCurrency();
  var codes = getCurrencies().map(function (c) { return c.code; }).join(', ');
  var response = ui.prompt(
    'Set currency',
    'Currency code to use for this spreadsheet (currently ' + current.code + ').\n\n' +
    'Fiat and crypto are both supported:\n' + codes,
    ui.ButtonSet.OK_CANCEL);

  if (response.getSelectedButton() !== ui.Button.OK) return;
  var wanted = String(response.getResponseText() || '').trim().toUpperCase();
  if (!wanted) return;

  var matched = getCurrencies().some(function (c) { return c.code === wanted; });
  if (!matched) {
    ui.alert('Unknown currency', wanted + ' is not in the list. Nothing was changed.', ui.ButtonSet.OK);
    return;
  }
  setSelectedCurrency(wanted);
  var now = getSelectedCurrency();
  ui.alert('Currency set', 'Amounts will now show as ' + formatMoney(1234567.89, now) + ' (' + now.name + ').',
    ui.ButtonSet.OK);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Validates and normalizes a loan. Numbers may arrive as numbers or as text such as "250,000"
 * or "4.5%". The term is rounded to whole payment periods.
 */
function normalizeLoanInput_(input, paymentsPerYear) {
  const data = input || {};
  const perYear = Number(paymentsPerYear) > 0 ? Number(paymentsPerYear) : 12;

  const principal = parseNumber_(data.principal);
  if (principal === null || !(principal > 0)) throw new Error('Enter a loan amount greater than zero.');
  if (principal > LOAN_LIMITS.MAX_PRINCIPAL) throw new Error('The loan amount is too large.');

  const annualRate = parseNumber_(data.annualRate);
  if (annualRate === null || annualRate < 0 || annualRate > LOAN_LIMITS.MAX_RATE) {
    throw new Error('Enter an interest rate between 0 and ' + LOAN_LIMITS.MAX_RATE + '%.');
  }

  const years = parseNumber_(data.years);
  if (years === null || !(years > 0) || years > LOAN_LIMITS.MAX_YEARS) {
    throw new Error('Enter a term greater than zero and up to ' + LOAN_LIMITS.MAX_YEARS + ' years.');
  }
  const totalPayments = Math.round(years * perYear);
  if (totalPayments < 1) throw new Error('The term is shorter than one payment period.');

  return {
    principal: round2(principal),
    annualRate: annualRate,
    years: years,
    paymentsPerYear: perYear,
    totalPayments: totalPayments,
    extraPayment: optionalAmount_(data.extraPayment, 'The extra payment')
  };
}

/**
 * The level payment from the annuity (PMT) formula for the actual number of payments, rounded
 * to two decimals. At 0% it is the principal divided by the number of payments.
 */
function periodicPayment_(principal, annualRate, totalPayments, paymentsPerYear) {
  const periodRate = annualRate / 100 / paymentsPerYear;
  if (periodRate === 0) return round2(principal / totalPayments);
  const factor = Math.pow(1 + periodRate, totalPayments);
  return round2(principal * periodRate * factor / (factor - 1));
}

/** An optional amount (blank is 0) that must not be negative. */
function optionalAmount_(value, label) {
  if (value === undefined || value === null || String(value).trim() === '') return 0;
  const amount = parseNumber_(value);
  if (amount === null || amount < 0) throw new Error(label + ' must be zero or more.');
  return round2(amount);
}

/** Validated yearly running costs for calculateRecurringCosts. */
function readRecurringCosts_(costs) {
  const c = costs || {};
  return {
    annualInsurance: optionalAmount_(c.annualInsurance, 'Insurance'),
    annualPropertyTax: optionalAmount_(c.annualPropertyTax, 'Property tax'),
    annualServiceCharge: optionalAmount_(c.annualServiceCharge, 'Service charge')
  };
}

/** A frequency id from 'monthly', 'Bi-weekly', 'semi monthly', 'fortnightly'...; null when unknown. */
function normalizeFrequency_(value) {
  const key = String(value === undefined || value === null ? '' : value).toLowerCase().replace(/[^a-z]/g, '');
  if (!key) return null;
  const aliases = { fortnightly: 'biweekly', twiceamonth: 'semimonthly', twicemonthly: 'semimonthly' };
  const id = aliases[key] || key;
  return getPaymentFrequencies().some(f => f.id === id) ? id : null;
}

/** The frequency to use: monthly when none is given, an error when an unknown one is. */
function frequencyOrDefault_(value) {
  if (value === undefined || value === null || String(value).trim() === '') return 'monthly';
  const id = normalizeFrequency_(value);
  if (!id) throw new Error('Choose a payment frequency: monthly, semi-monthly, biweekly, weekly or quarterly.');
  return id;
}

function frequencyLabel_(id) {
  const match = getPaymentFrequencies().filter(f => f.id === id)[0];
  return match ? match.label : String(id || '');
}

/**
 * The date of payment number index + 1 as 'yyyy-MM-dd'. Monthly and quarterly payments keep the
 * day of the month (the 31st becomes the last day of shorter months); weekly and biweekly ones
 * are exactly 7 and 14 days apart; semi-monthly ones fall on the first payment's day and 15 days
 * later, every month.
 */
function paymentDateKey_(firstKey, frequency, index) {
  switch (frequency) {
    case 'weekly':
      return addDaysKey_(firstKey, 7 * index);
    case 'biweekly':
      return addDaysKey_(firstKey, 14 * index);
    case 'semimonthly': {
      const monthDate = addMonthsKeepDay_(firstKey, Math.floor(index / 2));
      return index % 2 === 0 ? monthDate : addDaysKey_(monthDate, 15);
    }
    case 'quarterly':
      return addMonthsKeepDay_(firstKey, 3 * index);
    default:
      return addMonthsKeepDay_(firstKey, index);
  }
}

/** 'yyyy-MM-dd' plus whole months, keeping the day of the month (clamped to shorter months). */
function addMonthsKeepDay_(dayKey, months) {
  const year = Number(dayKey.slice(0, 4));
  const month = Number(dayKey.slice(5, 7)) - 1 + months;
  const day = Number(dayKey.slice(8, 10));
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = ((month % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** 'yyyy-MM-dd' plus a number of days (calendar arithmetic, no time zone involved). */
function addDaysKey_(dayKey, days) {
  const date = new Date(Date.UTC(Number(dayKey.slice(0, 4)), Number(dayKey.slice(5, 7)) - 1, Number(dayKey.slice(8, 10)) + days));
  return date.toISOString().slice(0, 10);
}

/**
 * A first payment date as 'yyyy-MM-dd': from that text, from a Date (read in the spreadsheet's
 * time zone), or today when empty.
 */
function dateKeyFrom_(value) {
  if (value === undefined || value === null || value === '') return todayKey_();
  if (Object.prototype.toString.call(value) === '[object Date]') {
    if (isNaN(value.getTime())) throw new Error('Enter a valid first payment date.');
    return Utilities.formatDate(value, spreadsheetTimeZone_(), 'yyyy-MM-dd');
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value).trim());
  const year = match ? Number(match[1]) : 0;
  const month = match ? Number(match[2]) : 0;
  const day = match ? Number(match[3]) : 0;
  const valid = match && year >= 1900 && year <= 2200 && month >= 1 && month <= 12 &&
    day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (!valid) throw new Error('Enter a valid first payment date (yyyy-mm-dd).');
  return match[1] + '-' + match[2] + '-' + match[3];
}

/** Today as 'yyyy-MM-dd' in the spreadsheet's time zone. */
function todayKey_() {
  return Utilities.formatDate(new Date(), spreadsheetTimeZone_(), 'yyyy-MM-dd');
}

function spreadsheetTimeZone_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  return (spreadsheet && spreadsheet.getSpreadsheetTimeZone()) || Session.getScriptTimeZone();
}

/** A number of payments as time: 295 monthly payments -> '24 years 7 months'. */
function durationLabel_(payments, paymentsPerYear) {
  const months = Math.round(payments * 12 / (paymentsPerYear || 12));
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [];
  if (years) parts.push(years + (years === 1 ? ' year' : ' years'));
  if (rest || !years) parts.push(rest + (rest === 1 ? ' month' : ' months'));
  return parts.join(' ');
}

/** A comparison scenario with no amount, rate or term at all is ignored. */
function isBlankScenario_(scenario) {
  const blank = value => value === undefined || value === null || String(value).trim() === '' ||
    (typeof value === 'number' && !isFinite(value));
  return blank(scenario.principal) && blank(scenario.annualRate) && blank(scenario.years);
}

/** Numbers, or text such as "250,000", "₦1,200.50", "4.5%" or "250.000,50"; null when not a number. */
function parseNumber_(value) {
  if (typeof value === 'number') return isFinite(value) ? value : null;
  if (value === null || value === undefined || Object.prototype.toString.call(value) === '[object Date]') return null;
  let text = String(value).replace(/\s+/g, '');
  if (!text) return null;
  let negative = false;
  if (text.charAt(0) === '-') {
    negative = true;
    text = text.slice(1);
  }
  text = text.replace(/^[A-Z]{3}(?=[^A-Za-z]*\d)/, '').replace(/([\d.,])[A-Z]{3}$/, '$1');
  if (/[A-Za-z]/.test(text)) return null;
  text = text.replace(/[^\d.,]/g, '');
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(text) || /^\d+,\d{1,2}$/.test(text)) {
    text = text.replace(/\./g, '').replace(',', '.'); // decimal comma
  } else {
    text = text.replace(/,/g, '');
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = parseFloat(text);
  return negative ? -number : number;
}

function cleanText_(value) {
  if (value === null || value === undefined || Object.prototype.toString.call(value) === '[object Date]') return '';
  return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
}

/** Text that Sheets would turn into a formula, number or date is stored as text. */
function safeText_(text) {
  if (!text) return '';
  return /^[=+\-@]/.test(text) || /^[\d.,]+%?$/.test(text) || /^\d{1,4}[-/.]\d{1,2}([-/.]\d{1,4})?$/.test(text) ? '\'' + text : text;
}

/** Serializes sheet creation so two quick clicks cannot pick the same sheet name. */
function withLock_(callback) {
  const lock = LockService.getDocumentLock() || LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('LoanWise is busy updating this spreadsheet. Please try again in a moment.');
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

/** An error's message without the "Error: " prefix that toString() adds. */
function errorText_(error) {
  return error && error.message ? error.message : String(error);
}
