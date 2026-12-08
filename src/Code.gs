/**
 * LoanWise - A Google Sheets add-on for loan amortization schedules and calculations
 * Author: Isreal Oyarinde
 */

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
  const html = HtmlService.createTemplateFromFile('sidebar')
    .evaluate()
    .setTitle('LoanWise')
    .setWidth(400);

  SpreadsheetApp.getUi().showSidebar(html);
}

/**
 * Shows help dialog
 */
function showHelp() {
  const ui = SpreadsheetApp.getUi();
  ui.alert('LoanWise Help',
    'LoanWise helps you analyze loans and create amortization schedules:\n\n' +
    '• Calculate monthly payments and total interest\n' +
    '• Generate detailed amortization schedules\n' +
    '• Analyze the impact of extra payments\n' +
    '• Compare different loan scenarios\n' +
    '• Visualize payment breakdowns\n\n' +
    'Enter your loan details to get started!',
    ui.ButtonSet.OK);
}

/**
 * Calculates loan payment using PMT formula
 */
function calculateLoanPayment(principal, annualRate, years, paymentsPerYear = 12) {
  try {
    if (principal <= 0 || annualRate < 0 || years <= 0) {
      throw new Error('Invalid loan parameters');
    }

    const monthlyRate = annualRate / 100 / paymentsPerYear;
    const totalPayments = years * paymentsPerYear;

    if (monthlyRate === 0) {
      return principal / totalPayments;
    }

    const payment = principal * (monthlyRate * Math.pow(1 + monthlyRate, totalPayments)) /
                   (Math.pow(1 + monthlyRate, totalPayments) - 1);

    return Math.round(payment * 100) / 100;

  } catch (error) {
    throw new Error('Error calculating payment: ' + error.toString());
  }
}

/**
 * Generates a complete amortization schedule
 */
function generateAmortizationSchedule(loanData) {
  try {
    const { principal, annualRate, years, startDate, extraPayment = 0 } = loanData;

    // Frequency is chosen by the user: biweekly payments alone typically remove
    // years from a term because there are 26 of them rather than 12.
    const paymentsPerYear = paymentsPerYearFor(loanData.frequency || 'monthly');
    const monthlyRate = annualRate / 100 / paymentsPerYear;
    const totalPayments = Math.round(years * paymentsPerYear);
    const monthlyPayment = calculateLoanPayment(principal, annualRate, years, paymentsPerYear);
    const monthsPerPeriod = 12 / paymentsPerYear;

    const schedule = [];
    let currentBalance = Math.round(principal * 100) / 100;
    const start = new Date(startDate);

    for (let period = 1; period <= totalPayments && currentBalance > 0; period++) {
      const paymentDate = new Date(start);
      if (monthsPerPeriod >= 1) {
        paymentDate.setMonth(start.getMonth() + Math.round(monthsPerPeriod * (period - 1)));
      } else {
        // Weekly and biweekly advance by days, not months.
        paymentDate.setDate(start.getDate() + Math.round((365 / paymentsPerYear) * (period - 1)));
      }

      const interestPayment = Math.round(currentBalance * monthlyRate * 100) / 100;
      const principalPayment = Math.round((monthlyPayment - interestPayment) * 100) / 100;

      // Handle extra payments
      let totalPrincipalPayment = Math.min(principalPayment + extraPayment, currentBalance);
      let endingBalance = Math.round((currentBalance - totalPrincipalPayment) * 100) / 100;

      // Absorb the rounding residual into the final payment so principal repaid
      // totals the loan amount exactly (no lingering ±$0.01 balance).
      if (period === totalPayments || endingBalance <= 0.01) {
        totalPrincipalPayment = currentBalance;
        endingBalance = 0;
      }

      const actualPayment = interestPayment + totalPrincipalPayment;

      schedule.push({
        period: period,
        paymentDate: paymentDate,
        beginningBalance: Math.round(currentBalance * 100) / 100,
        payment: Math.round(actualPayment * 100) / 100,
        interestPayment: interestPayment,
        principalPayment: Math.round(totalPrincipalPayment * 100) / 100,
        endingBalance: Math.round(endingBalance * 100) / 100
      });

      currentBalance = endingBalance;
    }

    const upfrontFees = Number(loanData.upfrontFees) || 0;
    const recurring = calculateRecurringCosts(loanData.recurringCosts, paymentsPerYear);
    const totalInterest = Math.round(schedule.reduce((sum, p) => sum + p.interestPayment, 0) * 100) / 100;
    const totalAmount = Math.round(schedule.reduce((sum, p) => sum + p.payment, 0) * 100) / 100;

    return {
      success: true,
      schedule: schedule,
      summary: {
        originalLoan: principal,
        currency: getSelectedCurrency().code,
        frequency: loanData.frequency || 'monthly',
        paymentsPerYear: paymentsPerYear,
        monthlyPayment: monthlyPayment,
        paymentWithCosts: Math.round((monthlyPayment + recurring.perPeriod) * 100) / 100,
        recurringPerPeriod: recurring.perPeriod,
        recurringAnnual: recurring.annualTotal,
        upfrontFees: Math.round(upfrontFees * 100) / 100,
        totalPayments: schedule.length,
        totalInterest: totalInterest,
        totalAmount: totalAmount,
        // Everything the borrower parts with, not just principal and interest.
        totalCostOfBorrowing: Math.round((totalAmount + upfrontFees + (recurring.perPeriod * schedule.length)) * 100) / 100,
        apr: calculateAPR(principal, monthlyPayment, paymentsPerYear, schedule.length, upfrontFees),
        payoffDate: schedule.length ? schedule[schedule.length - 1].paymentDate : null
      }
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
  }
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
 */
function createAmortizationSheet(loanData) {
  try {
    const result = generateAmortizationSchedule(loanData);
    if (!result.success) {
      throw new Error(result.error);
    }

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const timestamp = new Date().toISOString().slice(0, 10);
    const sheetName = getUniqueSheetName(spreadsheet, `Loan Schedule - ${timestamp}`);

    // Always create a fresh sheet; never overwrite an earlier schedule
    const sheet = spreadsheet.insertSheet(sheetName);

    // Add title and loan summary
    sheet.getRange('A1:G1').merge().setValue('LOAN AMORTIZATION SCHEDULE').setFontSize(16).setFontWeight('bold').setHorizontalAlignment('center');

    const summaryData = [
      ['Loan Amount:', `$${loanData.principal.toLocaleString()}`, '', 'Interest Rate:', `${loanData.annualRate}%`],
      ['Loan Term:', `${loanData.years} years`, '', 'Monthly Payment:', `$${result.summary.monthlyPayment.toLocaleString()}`],
      ['Start Date:', loanData.startDate, '', 'Total Interest:', `$${result.summary.totalInterest.toLocaleString()}`],
      ['Extra Payment:', `$${loanData.extraPayment || 0}`, '', 'Total Amount:', `$${result.summary.totalAmount.toLocaleString()}`]
    ];

    sheet.getRange(3, 1, summaryData.length, 5).setValues(summaryData);
    sheet.getRange(3, 1, summaryData.length, 5).setFontWeight('bold');

    // Add schedule headers
    const headers = [
      'Payment #', 'Payment Date', 'Beginning Balance', 'Payment Amount',
      'Interest Payment', 'Principal Payment', 'Ending Balance'
    ];

    sheet.getRange(8, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(8, 1, 1, headers.length).setFontWeight('bold').setBackground('#4285f4').setFontColor('white');

    // Add schedule data
    const scheduleData = result.schedule.map(payment => [
      payment.period,
      payment.paymentDate,
      payment.beginningBalance,
      payment.payment,
      payment.interestPayment,
      payment.principalPayment,
      payment.endingBalance
    ]);

    if (scheduleData.length > 0) {
      sheet.getRange(9, 1, scheduleData.length, headers.length).setValues(scheduleData);

      // Format currency columns
      const currencyColumns = [3, 4, 5, 6, 7]; // C, D, E, F, G
      currencyColumns.forEach(col => {
        sheet.getRange(9, col, scheduleData.length, 1).setNumberFormat('$#,##0.00');
      });

      // Format date column
      sheet.getRange(9, 2, scheduleData.length, 1).setNumberFormat('mm/dd/yyyy');
    }

    // Auto-resize columns
    sheet.autoResizeColumns(1, headers.length);

    // Add totals row
    const totalRow = 9 + scheduleData.length;
    sheet.getRange(totalRow, 1, 1, 7).setValues([
      ['TOTALS', '', '',
       `=SUM(D9:D${totalRow - 1})`,
       `=SUM(E9:E${totalRow - 1})`,
       `=SUM(F9:F${totalRow - 1})`,
       '']
    ]);
    sheet.getRange(totalRow, 1, 1, 7).setFontWeight('bold').setBackground('#f0f0f0');

    return {
      success: true,
      sheetName: sheetName,
      summary: result.summary,
      message: `Amortization schedule created in sheet: ${sheetName}`
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
  }
}

/**
 * Calculates loan comparison scenarios
 */
function compareLoanScenarios(scenarios) {
  try {
    const comparisons = [];

    scenarios.forEach((scenario, index) => {
      const result = generateAmortizationSchedule(scenario);
      if (result.success) {
        comparisons.push({
          scenario: `Loan ${index + 1}`,
          principal: scenario.principal,
          rate: scenario.annualRate,
          years: scenario.years,
          monthlyPayment: result.summary.monthlyPayment,
          totalInterest: result.summary.totalInterest,
          totalAmount: result.summary.totalAmount,
          savings: 0 // Will be calculated relative to first scenario
        });
      }
    });

    // Calculate savings relative to first scenario
    if (comparisons.length > 1) {
      const baseTotal = comparisons[0].totalAmount;
      comparisons.forEach(comp => {
        comp.savings = Math.round((baseTotal - comp.totalAmount) * 100) / 100;
      });
    }

    return {
      success: true,
      comparisons: comparisons
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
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

    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const timestamp = new Date().toISOString().slice(0, 10);
    const sheetName = getUniqueSheetName(spreadsheet, `Loan Comparison - ${timestamp}`);

    // Always create a fresh sheet; never overwrite an earlier comparison
    const sheet = spreadsheet.insertSheet(sheetName);

    // Add title
    sheet.getRange('A1:H1').merge().setValue('LOAN COMPARISON ANALYSIS').setFontSize(16).setFontWeight('bold').setHorizontalAlignment('center');

    // Add headers
    const headers = [
      'Scenario', 'Loan Amount', 'Interest Rate', 'Term (Years)',
      'Monthly Payment', 'Total Interest', 'Total Amount', 'Savings vs Loan 1'
    ];

    sheet.getRange(3, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(3, 1, 1, headers.length).setFontWeight('bold').setBackground('#4285f4').setFontColor('white');

    // Add comparison data
    const comparisonData = result.comparisons.map(comp => [
      comp.scenario,
      comp.principal,
      `${comp.rate}%`,
      comp.years,
      comp.monthlyPayment,
      comp.totalInterest,
      comp.totalAmount,
      comp.savings
    ]);

    sheet.getRange(4, 1, comparisonData.length, headers.length).setValues(comparisonData);

    // Format currency columns
    const currencyColumns = [2, 5, 6, 7, 8]; // B, E, F, G, H
    currencyColumns.forEach(col => {
      sheet.getRange(4, col, comparisonData.length, 1).setNumberFormat('$#,##0.00');
    });

    sheet.autoResizeColumns(1, headers.length);

    return {
      success: true,
      sheetName: sheetName,
      comparisons: result.comparisons,
      message: `Loan comparison created in sheet: ${sheetName}`
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
  }
}

/**
 * Quick loan calculator for menu action
 */
function quickLoanCalculator() {
  const ui = SpreadsheetApp.getUi();

  const principal = ui.prompt('Loan Amount', 'Enter the loan amount (e.g., 250000):', ui.ButtonSet.OK_CANCEL);
  if (principal.getSelectedButton() !== ui.Button.OK) return;

  const rate = ui.prompt('Interest Rate', 'Enter the annual interest rate (e.g., 4.5):', ui.ButtonSet.OK_CANCEL);
  if (rate.getSelectedButton() !== ui.Button.OK) return;

  const years = ui.prompt('Loan Term', 'Enter the loan term in years (e.g., 30):', ui.ButtonSet.OK_CANCEL);
  if (years.getSelectedButton() !== ui.Button.OK) return;

  try {
    const payment = calculateLoanPayment(
      parseFloat(principal.getResponseText()),
      parseFloat(rate.getResponseText()),
      parseFloat(years.getResponseText())
    );

    ui.alert('Loan Payment Calculation',
      `Loan Amount: $${parseFloat(principal.getResponseText()).toLocaleString()}\n` +
      `Interest Rate: ${rate.getResponseText()}%\n` +
      `Term: ${years.getResponseText()} years\n\n` +
      `Monthly Payment: $${payment.toLocaleString()}`,
      ui.ButtonSet.OK);

  } catch (error) {
    ui.alert('Error', error.toString(), ui.ButtonSet.OK);
  }
}

/**
 * Compare loans menu action
 */
function compareLoans() {
  const ui = SpreadsheetApp.getUi();
  ui.alert('Loan Comparison',
    'Use the LoanWise sidebar to compare multiple loan scenarios.\n\n' +
    'Click "Open LoanWise" and go to the Comparison tab.',
    ui.ButtonSet.OK);
}

/**
 * Calculates the impact of extra payments
 */
function calculateExtraPaymentImpact(principal, annualRate, years, extraPayment) {
  try {
    // Calculate without extra payments
    const normal = generateAmortizationSchedule({
      principal, annualRate, years, startDate: new Date(), extraPayment: 0
    });

    // Calculate with extra payments
    const withExtra = generateAmortizationSchedule({
      principal, annualRate, years, startDate: new Date(), extraPayment
    });

    if (!normal.success || !withExtra.success) {
      throw new Error('Error calculating impact');
    }

    const interestSaved = normal.summary.totalInterest - withExtra.summary.totalInterest;
    const timeSaved = normal.summary.totalPayments - withExtra.summary.totalPayments;

    return {
      success: true,
      impact: {
        interestSaved: Math.round(interestSaved * 100) / 100,
        monthsSaved: timeSaved,
        yearsSaved: Math.round((timeSaved / 12) * 10) / 10,
        newTotalInterest: withExtra.summary.totalInterest,
        newPayoffTime: withExtra.summary.totalPayments
      }
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
  }
}

/**
 * Helper function to include HTML files
 */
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
    equityLabel: profile.equityLabel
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
  return { success: true, profile: profile, currency: getSelectedCurrency() };
}

/**
 * A full mortgage calculation: contribution split, market check, schedule and
 * true cost, in one call so the sidebar does not have to orchestrate it.
 */
function calculateMortgage(input) {
  try {
    var split = calculateEquitySplit(input.propertyPrice, input.equityPercent, input.equityAmount);
    if (!split.success) return split;

    var schedule = generateAmortizationSchedule({
      principal: split.principal,
      annualRate: Number(input.annualRate),
      years: Number(input.years),
      startDate: input.startDate || new Date(),
      extraPayment: Number(input.extraPayment) || 0,
      frequency: input.frequency || 'monthly',
      upfrontFees: Number(input.upfrontFees) || 0,
      recurringCosts: input.recurringCosts || {}
    });
    if (!schedule.success) return schedule;

    return {
      success: true,
      equity: split,
      requirement: checkEquityRequirement(input.profileId, split.propertyPrice, split.principal, split.equityPercent),
      summary: schedule.summary,
      schedule: schedule.schedule
    };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Creates a sheet the user can type into, so values live in the spreadsheet and
 * can be edited and recalculated instead of retyped into the sidebar each time.
 */
function setupInputsSheet() {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(INPUTS_SHEET);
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
      ['Start date', new Date()]
    ];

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
    return { success: true, message: 'Inputs sheet ready. Fill in column B, then read it from the sidebar.' };
  } catch (error) {
    return { success: false, error: error.toString() };
  }
}

/**
 * Reads the Inputs sheet back into the shape the sidebar and calculators use.
 */
function readInputsFromSheet() {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(INPUTS_SHEET);
    if (!sheet) {
      return { success: false, error: 'No inputs sheet yet. Use "Create inputs sheet" first.' };
    }
    var values = sheet.getRange(1, 1, 16, 2).getValues();
    var v = function (row) { return values[row - 1][1]; };
    var num = function (row) { var n = Number(v(row)); return isFinite(n) ? n : 0; };

    return {
      success: true,
      inputs: {
        propertyPrice: num(4),
        equityPercent: num(5),
        equityAmount: v(6) === '' ? '' : num(6),
        principal: num(7),
        annualRate: num(8),
        years: num(9),
        frequency: String(v(10) || 'monthly').toLowerCase().trim(),
        extraPayment: num(11),
        upfrontFees: num(12),
        recurringCosts: {
          annualInsurance: num(13),
          annualPropertyTax: num(14),
          annualServiceCharge: num(15)
        },
        startDate: v(16) instanceof Date ? v(16) : new Date()
      }
    };
  } catch (error) {
    return { success: false, error: error.toString() };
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

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}