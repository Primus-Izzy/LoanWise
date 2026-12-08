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
    .createAddonMenu('LoanWise')
    .addItem('Open LoanWise', 'openSidebar')
    .addSeparator()
    .addItem('Quick Loan Calculator', 'quickLoanCalculator')
    .addItem('Compare Loans', 'compareLoans')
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

    const paymentsPerYear = 12;
    const monthlyRate = annualRate / 100 / paymentsPerYear;
    const totalPayments = years * paymentsPerYear;
    const monthlyPayment = calculateLoanPayment(principal, annualRate, years);

    const schedule = [];
    let currentBalance = principal;
    const start = new Date(startDate);

    for (let period = 1; period <= totalPayments && currentBalance > 0.01; period++) {
      const paymentDate = new Date(start);
      paymentDate.setMonth(start.getMonth() + period - 1);

      const interestPayment = Math.round(currentBalance * monthlyRate * 100) / 100;
      let principalPayment = Math.round((monthlyPayment - interestPayment) * 100) / 100;

      // Handle extra payments
      const totalPrincipalPayment = Math.min(principalPayment + extraPayment, currentBalance);
      const actualPayment = interestPayment + totalPrincipalPayment;

      const endingBalance = Math.max(0, currentBalance - totalPrincipalPayment);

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

    return {
      success: true,
      schedule: schedule,
      summary: {
        originalLoan: principal,
        monthlyPayment: monthlyPayment,
        totalPayments: schedule.length,
        totalInterest: Math.round(schedule.reduce((sum, payment) => sum + payment.interestPayment, 0) * 100) / 100,
        totalAmount: Math.round((schedule.reduce((sum, payment) => sum + payment.payment, 0)) * 100) / 100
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
    const sheetName = `Loan Schedule - ${timestamp}`;

    // Create new sheet
    let sheet;
    try {
      sheet = spreadsheet.getSheetByName(sheetName);
      sheet.clear();
    } catch (e) {
      sheet = spreadsheet.insertSheet(sheetName);
    }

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
    const sheetName = `Loan Comparison - ${timestamp}`;

    let sheet;
    try {
      sheet = spreadsheet.getSheetByName(sheetName);
      sheet.clear();
    } catch (e) {
      sheet = spreadsheet.insertSheet(sheetName);
    }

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
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}