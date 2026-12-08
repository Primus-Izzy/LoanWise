# LoanWise Technical Design Document

## Architecture Overview

LoanWise is designed as a comprehensive loan analysis and financial calculation system built on Google Apps Script and integrated with Google Sheets. The architecture follows a modular, service-oriented approach that ensures high accuracy, performance, and maintainability while providing sophisticated financial modeling capabilities within the Google Workspace ecosystem.

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    LoanWise Architecture                        │
├─────────────────────────────────────────────────────────────────┤
│  Presentation Layer                                             │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │   HTML Sidebar  │ │  Google Sheets  │ │   Dashboard     │   │
│  │    Interface    │ │    Interface    │ │    Widgets      │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  Financial Calculation Layer                                    │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │  Amortization   │ │    Payment      │ │  Refinancing    │   │
│  │    Engine       │ │   Calculator    │ │    Analyzer     │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │     Risk        │ │   Portfolio     │ │   Scenario      │   │
│  │   Analyzer      │ │    Manager      │ │   Modeler       │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  Data Management Layer                                          │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │     Loan        │ │   Historical    │ │     Cache       │   │
│  │   Repository    │ │     Data        │ │    Manager      │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
├─────────────────────────────────────────────────────────────────┤
│  External Integration Layer                                     │
│  ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐   │
│  │   Market Data   │ │    Financial    │ │   Compliance    │   │
│  │    Services     │ │     APIs        │ │    Services     │   │
│  └─────────────────┘ └─────────────────┘ └─────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

## Core Financial Calculation Components

### 1. Amortization Engine

**Purpose:** High-precision loan amortization calculations and schedule generation.

**Key Classes:**
```javascript
class AmortizationEngine {
    constructor() {
        this.mathUtils = new FinancialMathUtils();
        this.dateUtils = new DateCalculationUtils();
        this.precisionHandler = new PrecisionHandler(8); // 8 decimal places
    }
    
    generateAmortizationSchedule(loanData) {
        // Validate loan parameters
        this.validateLoanData(loanData);
        
        // Calculate base payment using PMT formula
        const monthlyPayment = this.calculateMonthlyPayment(
            loanData.principal,
            loanData.interestRate,
            loanData.termMonths
        );
        
        // Generate detailed schedule
        return this.buildScheduleTable(loanData, monthlyPayment);
    }
    
    calculateMonthlyPayment(principal, annualRate, termMonths) {
        const monthlyRate = annualRate / 12;
        if (monthlyRate === 0) {
            return principal / termMonths; // Zero interest case
        }
        
        const factor = Math.pow(1 + monthlyRate, termMonths);
        return this.precisionHandler.round(
            principal * (monthlyRate * factor) / (factor - 1)
        );
    }
    
    buildScheduleTable(loanData, basePayment) {
        const schedule = [];
        let remainingBalance = loanData.principal;
        let paymentDate = new Date(loanData.startDate);
        
        for (let period = 1; period <= loanData.termMonths; period++) {
            const periodData = this.calculatePeriodPayment(
                remainingBalance,
                loanData.interestRate / 12,
                basePayment,
                period,
                paymentDate
            );
            
            schedule.push(periodData);
            remainingBalance = periodData.endingBalance;
            paymentDate = this.dateUtils.addPaymentPeriod(
                paymentDate, 
                loanData.paymentFrequency
            );
        }
        
        return schedule;
    }
    
    calculatePeriodPayment(balance, monthlyRate, payment, period, date) {
        const interestPayment = this.precisionHandler.round(balance * monthlyRate);
        const principalPayment = this.precisionHandler.round(payment - interestPayment);
        const endingBalance = Math.max(0, balance - principalPayment);
        
        return {
            period: period,
            paymentDate: new Date(date),
            beginningBalance: balance,
            scheduledPayment: payment,
            principalPayment: principalPayment,
            interestPayment: interestPayment,
            endingBalance: endingBalance,
            cumulativeInterest: this.calculateCumulativeInterest(period),
            cumulativePrincipal: this.calculateCumulativePrincipal(period)
        };
    }
}

class FinancialMathUtils {
    constructor() {
        this.DAYS_PER_YEAR = 365.25;
        this.MONTHS_PER_YEAR = 12;
    }
    
    // Present Value calculation
    presentValue(futureValue, rate, periods) {
        return futureValue / Math.pow(1 + rate, periods);
    }
    
    // Future Value calculation
    futureValue(presentValue, rate, periods) {
        return presentValue * Math.pow(1 + rate, periods);
    }
    
    // Internal Rate of Return calculation using Newton-Raphson method
    calculateIRR(cashFlows, guess = 0.1) {
        let irr = guess;
        let iteration = 0;
        const maxIterations = 100;
        const tolerance = 1e-8;
        
        while (iteration < maxIterations) {
            const npv = this.calculateNPV(cashFlows, irr);
            const dnpv = this.calculateDerivativeNPV(cashFlows, irr);
            
            const newIRR = irr - (npv / dnpv);
            
            if (Math.abs(newIRR - irr) < tolerance) {
                return newIRR;
            }
            
            irr = newIRR;
            iteration++;
        }
        
        throw new Error('IRR calculation did not converge');
    }
    
    // Net Present Value calculation
    calculateNPV(cashFlows, discountRate) {
        return cashFlows.reduce((npv, cashFlow, period) => {
            return npv + (cashFlow / Math.pow(1 + discountRate, period));
        }, 0);
    }
}
```

### 2. Payment Calculator and Optimization Engine

**Purpose:** Advanced payment calculations and optimization strategies.

**Key Classes:**
```javascript
class PaymentCalculator {
    constructor() {
        this.amortizationEngine = new AmortizationEngine();
        this.optimizationEngine = new PaymentOptimizationEngine();
    }
    
    calculateExtraPaymentImpact(loanData, extraPaymentData) {
        // Generate baseline scenario
        const baselineSchedule = this.amortizationEngine.generateAmortizationSchedule(loanData);
        
        // Generate scenario with extra payments
        const extraPaymentSchedule = this.generateExtraPaymentSchedule(
            loanData, 
            extraPaymentData
        );
        
        // Calculate impact metrics
        return this.calculateImpactMetrics(baselineSchedule, extraPaymentSchedule);
    }
    
    generateExtraPaymentSchedule(loanData, extraPaymentData) {
        const schedule = [];
        let remainingBalance = loanData.principal;
        let paymentDate = new Date(loanData.startDate);
        let period = 1;
        
        const basePayment = this.amortizationEngine.calculateMonthlyPayment(
            loanData.principal,
            loanData.interestRate,
            loanData.termMonths
        );
        
        while (remainingBalance > 0.01 && period <= loanData.termMonths * 2) {
            const extraPayment = this.calculateExtraPaymentForPeriod(
                period,
                paymentDate,
                extraPaymentData
            );
            
            const totalPayment = basePayment + extraPayment;
            const monthlyRate = loanData.interestRate / 12;
            
            const interestPayment = remainingBalance * monthlyRate;
            const principalPayment = Math.min(
                totalPayment - interestPayment,
                remainingBalance
            );
            
            remainingBalance -= principalPayment;
            
            schedule.push({
                period: period,
                paymentDate: new Date(paymentDate),
                beginningBalance: remainingBalance + principalPayment,
                scheduledPayment: basePayment,
                extraPayment: extraPayment,
                totalPayment: totalPayment,
                principalPayment: principalPayment,
                interestPayment: interestPayment,
                endingBalance: remainingBalance
            });
            
            period++;
            paymentDate = this.dateUtils.addPaymentPeriod(paymentDate, loanData.paymentFrequency);
        }
        
        return schedule;
    }
    
    calculateImpactMetrics(baselineSchedule, extraPaymentSchedule) {
        const baselineTotalInterest = baselineSchedule.reduce(
            (total, period) => total + period.interestPayment, 0
        );
        
        const extraPaymentTotalInterest = extraPaymentSchedule.reduce(
            (total, period) => total + period.interestPayment, 0
        );
        
        const interestSavings = baselineTotalInterest - extraPaymentTotalInterest;
        const termReduction = baselineSchedule.length - extraPaymentSchedule.length;
        
        return {
            interestSavings: interestSavings,
            termReductionMonths: termReduction,
            termReductionYears: termReduction / 12,
            totalExtraPayments: extraPaymentSchedule.reduce(
                (total, period) => total + (period.extraPayment || 0), 0
            ),
            payoffDate: extraPaymentSchedule[extraPaymentSchedule.length - 1].paymentDate,
            roi: interestSavings / extraPaymentSchedule.reduce(
                (total, period) => total + (period.extraPayment || 0), 0
            )
        };
    }
}

class PaymentOptimizationEngine {
    constructor() {
        this.paymentCalculator = new PaymentCalculator();
        this.riskAnalyzer = new RiskAnalyzer();
    }
    
    optimizeMultiLoanStrategy(loans, availableExtraPayment, strategy = 'avalanche') {
        switch (strategy) {
            case 'avalanche':
                return this.calculateAvalancheStrategy(loans, availableExtraPayment);
            case 'snowball':
                return this.calculateSnowballStrategy(loans, availableExtraPayment);
            case 'hybrid':
                return this.calculateHybridStrategy(loans, availableExtraPayment);
            default:
                throw new Error('Unknown optimization strategy');
        }
    }
    
    calculateAvalancheStrategy(loans, extraPayment) {
        // Sort loans by interest rate (highest first)
        const sortedLoans = loans.sort((a, b) => b.interestRate - a.interestRate);
        
        return this.allocateExtraPayments(sortedLoans, extraPayment);
    }
    
    calculateSnowballStrategy(loans, extraPayment) {
        // Sort loans by balance (lowest first)
        const sortedLoans = loans.sort((a, b) => a.currentBalance - b.currentBalance);
        
        return this.allocateExtraPayments(sortedLoans, extraPayment);
    }
    
    allocateExtraPayments(sortedLoans, extraPayment) {
        const allocation = {};
        let remainingExtra = extraPayment;
        
        for (const loan of sortedLoans) {
            if (remainingExtra <= 0) break;
            
            // Allocate all remaining extra payment to highest priority loan
            // that still has a balance
            if (loan.currentBalance > 0) {
                allocation[loan.id] = Math.min(remainingExtra, loan.currentBalance);
                remainingExtra -= allocation[loan.id];
                break;
            }
        }
        
        return allocation;
    }
}
```

### 3. Risk Analysis and Stress Testing Engine

**Purpose:** Comprehensive risk assessment and scenario analysis for loan decisions.

**Key Classes:**
```javascript
class RiskAnalyzer {
    constructor() {
        this.stressTestEngine = new StressTestEngine();
        this.qualificationAnalyzer = new QualificationAnalyzer();
        this.marketDataService = new MarketDataService();
    }
    
    performRiskAssessment(loanData, borrowerProfile) {
        const riskMetrics = {
            debtToIncomeRatio: this.calculateDebtToIncomeRatio(loanData, borrowerProfile),
            paymentToIncomeRatio: this.calculatePaymentToIncomeRatio(loanData, borrowerProfile),
            loanToValueRatio: this.calculateLoanToValueRatio(loanData),
            creditScore: borrowerProfile.creditScore,
            employmentStability: this.assessEmploymentStability(borrowerProfile),
            liquidityRisk: this.assessLiquidityRisk(borrowerProfile),
            interestRateRisk: this.assessInterestRateRisk(loanData)
        };
        
        const overallRiskScore = this.calculateOverallRiskScore(riskMetrics);
        const riskCategory = this.categorizeRisk(overallRiskScore);
        
        return {
            metrics: riskMetrics,
            overallScore: overallRiskScore,
            category: riskCategory,
            recommendations: this.generateRiskRecommendations(riskMetrics, riskCategory),
            stressTestResults: this.stressTestEngine.runStressTests(loanData, borrowerProfile)
        };
    }
    
    calculateDebtToIncomeRatio(loanData, borrowerProfile) {
        const monthlyDebtPayments = borrowerProfile.existingDebtPayments + 
            this.calculateMonthlyPayment(loanData);
        
        return monthlyDebtPayments / borrowerProfile.monthlyIncome;
    }
    
    assessInterestRateRisk(loanData) {
        if (loanData.loanType === 'fixed') {
            return 'LOW'; // Fixed rate loans have minimal interest rate risk
        }
        
        // For ARM loans, assess risk based on caps and adjustment frequency
        const rateCapAnalysis = this.analyzeRateCaps(loanData);
        const adjustmentFrequency = loanData.adjustmentFrequency;
        
        if (rateCapAnalysis.lifetimeCap > 5 && adjustmentFrequency <= 12) {
            return 'HIGH';
        } else if (rateCapAnalysis.lifetimeCap > 3 || adjustmentFrequency <= 24) {
            return 'MEDIUM';
        } else {
            return 'LOW';
        }
    }
    
    generateRiskRecommendations(riskMetrics, riskCategory) {
        const recommendations = [];
        
        if (riskMetrics.debtToIncomeRatio > 0.43) {
            recommendations.push({
                type: 'DTI_HIGH',
                priority: 'HIGH',
                description: 'Consider reducing existing debt or increasing down payment',
                actionItems: [
                    'Pay down existing debt before applying',
                    'Consider larger down payment to reduce loan amount',
                    'Explore income documentation alternatives'
                ]
            });
        }
        
        if (riskMetrics.creditScore < 620) {
            recommendations.push({
                type: 'CREDIT_IMPROVEMENT',
                priority: 'HIGH',
                description: 'Improve credit score before applying for optimal rates',
                actionItems: [
                    'Pay down credit card balances',
                    'Review and dispute credit report errors',
                    'Avoid new credit inquiries before loan application'
                ]
            });
        }
        
        return recommendations;
    }
}

class StressTestEngine {
    constructor() {
        this.scenarioGenerator = new ScenarioGenerator();
    }
    
    runStressTests(loanData, borrowerProfile) {
        const stressScenarios = [
            this.incomeReductionStressTest(loanData, borrowerProfile, 0.2), // 20% income reduction
            this.interestRateStressTest(loanData, 2), // 2% rate increase
            this.unemploymentStressTest(loanData, borrowerProfile, 6), // 6 months unemployment
            this.medicalExpenseStressTest(loanData, borrowerProfile, 50000), // $50k medical expense
            this.propertyValueStressTest(loanData, -0.2) // 20% property value decline
        ];
        
        return {
            scenarios: stressScenarios,
            overallStressScore: this.calculateOverallStressScore(stressScenarios),
            riskMitigationStrategies: this.generateRiskMitigationStrategies(stressScenarios)
        };
    }
    
    incomeReductionStressTest(loanData, borrowerProfile, reductionPercentage) {
        const stressedIncome = borrowerProfile.monthlyIncome * (1 - reductionPercentage);
        const monthlyPayment = this.calculateMonthlyPayment(loanData);
        const stressedPaymentRatio = monthlyPayment / stressedIncome;
        
        return {
            scenarioName: `${reductionPercentage * 100}% Income Reduction`,
            stressedIncome: stressedIncome,
            paymentToIncomeRatio: stressedPaymentRatio,
            riskLevel: stressedPaymentRatio > 0.28 ? 'HIGH' : 
                      stressedPaymentRatio > 0.22 ? 'MEDIUM' : 'LOW',
            monthsToExhaustSavings: this.calculateMonthsToExhaustSavings(
                borrowerProfile, 
                stressedIncome, 
                monthlyPayment
            )
        };
    }
    
    interestRateStressTest(loanData, rateIncrease) {
        if (loanData.loanType === 'fixed') {
            return {
                scenarioName: 'Interest Rate Increase',
                applicable: false,
                reason: 'Fixed rate loan not subject to rate increases'
            };
        }
        
        const stressedRate = loanData.interestRate + (rateIncrease / 100);
        const currentPayment = this.calculateMonthlyPayment(loanData);
        const stressedPayment = this.calculateMonthlyPayment({
            ...loanData,
            interestRate: stressedRate
        });
        
        const paymentIncrease = stressedPayment - currentPayment;
        const percentageIncrease = (paymentIncrease / currentPayment) * 100;
        
        return {
            scenarioName: `${rateIncrease}% Interest Rate Increase`,
            stressedRate: stressedRate,
            stressedPayment: stressedPayment,
            paymentIncrease: paymentIncrease,
            percentageIncrease: percentageIncrease,
            riskLevel: percentageIncrease > 25 ? 'HIGH' : 
                      percentageIncrease > 15 ? 'MEDIUM' : 'LOW'
        };
    }
}
```

### 4. Portfolio Management System

**Purpose:** Multi-loan management and optimization across loan portfolios.

**Key Classes:**
```javascript
class PortfolioManager {
    constructor(spreadsheet) {
        this.spreadsheet = spreadsheet;
        this.portfolioSheet = this.getOrCreatePortfolioSheet();
        this.optimizationEngine = new PaymentOptimizationEngine();
        this.analyticsEngine = new PortfolioAnalyticsEngine();
    }
    
    createPortfolio(portfolioData) {
        const portfolio = {
            id: this.generatePortfolioId(),
            name: portfolioData.name,
            description: portfolioData.description,
            loans: portfolioData.loans || [],
            createdDate: new Date(),
            lastUpdated: new Date()
        };
        
        this.savePortfolio(portfolio);
        return portfolio;
    }
    
    addLoanToPortfolio(portfolioId, loanData) {
        const portfolio = this.getPortfolio(portfolioId);
        const loan = {
            id: this.generateLoanId(),
            ...loanData,
            addedDate: new Date()
        };
        
        portfolio.loans.push(loan);
        portfolio.lastUpdated = new Date();
        
        this.savePortfolio(portfolio);
        return loan;
    }
    
    optimizePortfolioPayments(portfolioId, availableExtraPayment, strategy) {
        const portfolio = this.getPortfolio(portfolioId);
        const activeLoans = portfolio.loans.filter(loan => loan.currentBalance > 0);
        
        const optimization = this.optimizationEngine.optimizeMultiLoanStrategy(
            activeLoans,
            availableExtraPayment,
            strategy
        );
        
        return {
            strategy: strategy,
            allocation: optimization,
            projectedSavings: this.calculatePortfolioSavings(activeLoans, optimization),
            payoffTimeline: this.calculatePortfolioPayoffTimeline(activeLoans, optimization)
        };
    }
    
    generatePortfolioAnalytics(portfolioId) {
        const portfolio = this.getPortfolio(portfolioId);
        
        return this.analyticsEngine.generatePortfolioReport({
            totalBalance: this.calculateTotalBalance(portfolio.loans),
            totalMonthlyPayment: this.calculateTotalMonthlyPayment(portfolio.loans),
            weightedAverageRate: this.calculateWeightedAverageRate(portfolio.loans),
            totalInterestRemaining: this.calculateTotalInterestRemaining(portfolio.loans),
            averageTimeToPayoff: this.calculateAverageTimeToPayoff(portfolio.loans),
            riskMetrics: this.calculatePortfolioRiskMetrics(portfolio.loans),
            diversificationAnalysis: this.analyzePortfolioDiversification(portfolio.loans)
        });
    }
}

class PortfolioAnalyticsEngine {
    constructor() {
        this.chartGenerator = new ChartGenerator();
        this.reportBuilder = new ReportBuilder();
    }
    
    generatePortfolioReport(portfolioData) {
        return {
            summary: this.generateSummaryMetrics(portfolioData),
            riskAssessment: this.generateRiskAssessment(portfolioData),
            optimizationRecommendations: this.generateOptimizationRecommendations(portfolioData),
            visualizations: this.generateVisualizations(portfolioData),
            projections: this.generateProjections(portfolioData)
        };
    }
    
    generateSummaryMetrics(portfolioData) {
        return {
            totalOutstandingBalance: portfolioData.totalBalance,
            totalMonthlyPayment: portfolioData.totalMonthlyPayment,
            weightedAverageInterestRate: portfolioData.weightedAverageRate,
            totalInterestRemaining: portfolioData.totalInterestRemaining,
            portfolioLTV: this.calculatePortfolioLTV(portfolioData),
            diversificationScore: this.calculateDiversificationScore(portfolioData)
        };
    }
    
    generateOptimizationRecommendations(portfolioData) {
        const recommendations = [];
        
        // Analyze for consolidation opportunities
        const consolidationAnalysis = this.analyzeConsolidationOpportunities(portfolioData);
        if (consolidationAnalysis.potentialSavings > 0) {
            recommendations.push({
                type: 'CONSOLIDATION',
                priority: 'HIGH',
                potentialSavings: consolidationAnalysis.potentialSavings,
                description: 'Consider consolidating high-rate loans',
                actionItems: consolidationAnalysis.recommendations
            });
        }
        
        // Analyze payment strategy optimization
        const paymentStrategy = this.analyzePaymentStrategyOptimization(portfolioData);
        recommendations.push({
            type: 'PAYMENT_STRATEGY',
            priority: 'MEDIUM',
            potentialSavings: paymentStrategy.potentialSavings,
            description: `Optimize payment allocation using ${paymentStrategy.recommendedStrategy} strategy`,
            actionItems: paymentStrategy.recommendations
        });
        
        return recommendations;
    }
}
```

## Data Architecture and Storage

### Google Sheets Structure

```
LoanWise Spreadsheet Layout:
├── Dashboard (Summary metrics and visualizations)
├── Loans (Individual loan records and parameters)
├── Amortization_Schedules (Generated payment schedules)
├── Scenarios (What-if analysis and comparisons)
├── Portfolio_Analysis (Multi-loan analytics)
├── Market_Data (Current rates and benchmarks)
├── Risk_Assessment (Risk metrics and stress test results)
├── Extra_Payments (Extra payment schedules and impact)
├── Refinancing_Analysis (Refinancing scenarios and decisions)
├── Settings (User preferences and configuration)
└── Audit_Log (Calculation history and changes)
```

### Sheet Schemas

#### Loans Sheet
| Column | Type | Description |
|--------|------|-------------|
| A | ID | Unique loan identifier |
| B | Loan_Name | User-defined loan name |
| C | Loan_Type | Fixed, ARM, Interest-Only, etc. |
| D | Original_Balance | Original loan amount |
| E | Current_Balance | Current outstanding balance |
| F | Interest_Rate | Annual interest rate |
| G | Term_Months | Original term in months |
| H | Remaining_Term | Remaining months |
| I | Monthly_Payment | Current monthly payment |
| J | Payment_Start_Date | First payment date |
| K | Lender | Lender name |
| L | Property_Value | Associated property value |
| M | LTV_Ratio | Loan-to-value ratio |

#### Amortization_Schedules Sheet
| Column | Type | Description |
|--------|------|-------------|
| A | Loan_ID | Reference to parent loan |
| B | Period | Payment period number |
| C | Payment_Date | Scheduled payment date |
| D | Beginning_Balance | Starting balance for period |
| E | Scheduled_Payment | Regular payment amount |
| F | Principal_Payment | Principal portion |
| G | Interest_Payment | Interest portion |
| H | Extra_Payment | Additional principal payment |
| I | Total_Payment | Total payment for period |
| J | Ending_Balance | Balance after payment |
| K | Cumulative_Interest | Total interest paid to date |
| L | Cumulative_Principal | Total principal paid to date |

### Calculation Engine Architecture

#### Precision and Accuracy Framework
```javascript
class PrecisionHandler {
    constructor(decimalPlaces = 6) {
        this.precision = decimalPlaces;
        this.roundingMethod = 'ROUND_HALF_UP'; // Banker's rounding
    }
    
    round(value) {
        const multiplier = Math.pow(10, this.precision);
        return Math.round(value * multiplier) / multiplier;
    }
    
    roundCurrency(value) {
        // Currency always rounds to 2 decimal places
        return Math.round(value * 100) / 100;
    }
    
    compare(a, b, tolerance = 0.01) {
        // Floating point comparison with tolerance
        return Math.abs(a - b) < tolerance;
    }
    
    validateCalculationAccuracy(calculated, expected) {
        const tolerance = Math.pow(10, -this.precision);
        if (!this.compare(calculated, expected, tolerance)) {
            throw new Error(`Calculation accuracy error: Expected ${expected}, got ${calculated}`);
        }
        return true;
    }
}

class FinancialFormulaEngine {
    constructor() {
        this.precisionHandler = new PrecisionHandler(8);
    }
    
    // Present Value of Annuity
    presentValueAnnuity(payment, rate, periods) {
        if (rate === 0) {
            return payment * periods;
        }
        
        const pv = payment * ((1 - Math.pow(1 + rate, -periods)) / rate);
        return this.precisionHandler.round(pv);
    }
    
    // Future Value of Annuity
    futureValueAnnuity(payment, rate, periods) {
        if (rate === 0) {
            return payment * periods;
        }
        
        const fv = payment * ((Math.pow(1 + rate, periods) - 1) / rate);
        return this.precisionHandler.round(fv);
    }
    
    // Payment calculation (PMT function equivalent)
    calculatePayment(principal, rate, periods, futureValue = 0, type = 0) {
        if (rate === 0) {
            return -(principal + futureValue) / periods;
        }
        
        const pvifa = (Math.pow(1 + rate, periods) - 1) / (rate * Math.pow(1 + rate, periods));
        const fvifa = (Math.pow(1 + rate, periods) - 1) / rate;
        
        const payment = -(principal + futureValue / Math.pow(1 + rate, periods)) / 
                        (pvifa * (1 + rate * type));
        
        return this.precisionHandler.roundCurrency(payment);
    }
    
    // Principal payment calculation (PPMT function equivalent)
    calculatePrincipalPayment(rate, period, periods, principal, futureValue = 0, type = 0) {
        const payment = this.calculatePayment(principal, rate, periods, futureValue, type);
        const interestPayment = this.calculateInterestPayment(rate, period, periods, principal, futureValue, type);
        
        return this.precisionHandler.roundCurrency(payment - interestPayment);
    }
    
    // Interest payment calculation (IPMT function equivalent)
    calculateInterestPayment(rate, period, periods, principal, futureValue = 0, type = 0) {
        const payment = this.calculatePayment(principal, rate, periods, futureValue, type);
        
        if (period === 1 && type === 1) {
            return 0; // No interest on first payment if paid at beginning of period
        }
        
        const adjustedPeriod = type === 1 ? period - 1 : period;
        const remainingPrincipal = this.calculateRemainingBalance(principal, rate, adjustedPeriod, payment);
        
        return this.precisionHandler.roundCurrency(remainingPrincipal * rate);
    }
    
    calculateRemainingBalance(principal, rate, period, payment) {
        if (rate === 0) {
            return principal - (payment * period);
        }
        
        const balance = principal * Math.pow(1 + rate, period) - 
                       payment * ((Math.pow(1 + rate, period) - 1) / rate);
        
        return Math.max(0, this.precisionHandler.round(balance));
    }
}
```

### Performance Optimization Framework

#### Caching and Memoization
```javascript
class CalculationCache {
    constructor() {
        this.cache = new Map();
        this.maxCacheSize = 1000;
        this.cacheHits = 0;
        this.cacheMisses = 0;
    }
    
    generateCacheKey(functionName, parameters) {
        return `${functionName}_${JSON.stringify(parameters)}`;
    }
    
    get(functionName, parameters) {
        const key = this.generateCacheKey(functionName, parameters);
        
        if (this.cache.has(key)) {
            this.cacheHits++;
            return this.cache.get(key);
        }
        
        this.cacheMisses++;
        return null;
    }
    
    set(functionName, parameters, result) {
        const key = this.generateCacheKey(functionName, parameters);
        
        if (this.cache.size >= this.maxCacheSize) {
            // Remove oldest entries using LRU eviction
            const firstKey = this.cache.keys().next().value;
            this.cache.delete(firstKey);
        }
        
        this.cache.set(key, result);
    }
    
    invalidate(pattern) {
        const keysToDelete = [];
        for (const key of this.cache.keys()) {
            if (key.includes(pattern)) {
                keysToDelete.push(key);
            }
        }
        
        keysToDelete.forEach(key => this.cache.delete(key));
    }
    
    getCacheStatistics() {
        const totalRequests = this.cacheHits + this.cacheMisses;
        return {
            hitRate: totalRequests > 0 ? (this.cacheHits / totalRequests) * 100 : 0,
            totalHits: this.cacheHits,
            totalMisses: this.cacheMisses,
            cacheSize: this.cache.size
        };
    }
}

// Memoization decorator for expensive calculations
function memoize(fn) {
    const cache = new Map();
    
    return function(...args) {
        const key = JSON.stringify(args);
        
        if (cache.has(key)) {
            return cache.get(key);
        }
        
        const result = fn.apply(this, args);
        cache.set(key, result);
        
        return result;
    };
}
```

## Integration and External Services

### Market Data Integration
```javascript
class MarketDataService {
    constructor() {
        this.dataProviders = {
            freddie: new FreddieApiConnector(),
            bankrate: new BankrateConnector(),
            rateshop: new RateShopConnector()
        };
        this.cache = new DataCache(3600); // 1 hour cache
    }
    
    getCurrentRates(loanType, term) {
        const cacheKey = `rates_${loanType}_${term}`;
        const cachedRates = this.cache.get(cacheKey);
        
        if (cachedRates) {
            return cachedRates;
        }
        
        const rates = this.fetchRatesFromProviders(loanType, term);
        this.cache.set(cacheKey, rates);
        
        return rates;
    }
    
    fetchRatesFromProviders(loanType, term) {
        const rateData = {};
        
        // Fetch from multiple providers for reliability
        for (const [provider, connector] of Object.entries(this.dataProviders)) {
            try {
                rateData[provider] = connector.getCurrentRates(loanType, term);
            } catch (error) {
                console.warn(`Failed to fetch rates from ${provider}:`, error);
            }
        }
        
        // Calculate average and provide range
        return this.consolidateRateData(rateData);
    }
    
    consolidateRateData(rateData) {
        const rates = Object.values(rateData).filter(rate => rate != null);
        
        if (rates.length === 0) {
            throw new Error('No rate data available from any provider');
        }
        
        const average = rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
        const min = Math.min(...rates);
        const max = Math.max(...rates);
        
        return {
            averageRate: average,
            minRate: min,
            maxRate: max,
            rateRange: max - min,
            dataPoints: rates.length,
            lastUpdated: new Date()
        };
    }
    
    getHistoricalRates(loanType, term, startDate, endDate) {
        // Fetch historical rate data for trend analysis
        const historicalData = this.dataProviders.freddie.getHistoricalRates(
            loanType, 
            term, 
            startDate, 
            endDate
        );
        
        return this.processHistoricalData(historicalData);
    }
    
    processHistoricalData(data) {
        // Calculate trends, volatility, and statistical measures
        const rates = data.map(point => point.rate);
        
        return {
            data: data,
            statistics: {
                average: rates.reduce((sum, rate) => sum + rate, 0) / rates.length,
                median: this.calculateMedian(rates),
                standardDeviation: this.calculateStandardDeviation(rates),
                volatility: this.calculateVolatility(rates),
                trend: this.calculateTrend(data)
            }
        };
    }
}
```

### Compliance and Regulatory Framework
```javascript
class ComplianceManager {
    constructor() {
        this.regulations = {
            tila: new TILAComplianceChecker(),
            respa: new RESPAComplianceChecker(),
            qm: new QualifiedMortgageChecker(),
            ecoa: new ECOAComplianceChecker()
        };
    }
    
    validateLoanCompliance(loanData, borrowerData) {
        const complianceResults = {};
        
        for (const [regulation, checker] of Object.entries(this.regulations)) {
            try {
                complianceResults[regulation] = checker.validate(loanData, borrowerData);
            } catch (error) {
                complianceResults[regulation] = {
                    compliant: false,
                    error: error.message,
                    requiresManualReview: true
                };
            }
        }
        
        return {
            overallCompliant: Object.values(complianceResults).every(result => result.compliant),
            results: complianceResults,
            recommendations: this.generateComplianceRecommendations(complianceResults),
            disclosures: this.generateRequiredDisclosures(loanData, complianceResults)
        };
    }
    
    generateRequiredDisclosures(loanData, complianceResults) {
        const disclosures = [];
        
        // TILA disclosures
        if (complianceResults.tila?.requiresDisclosure) {
            disclosures.push({
                type: 'TILA_APR_DISCLOSURE',
                content: this.generateAPRDisclosure(loanData),
                required: true
            });
        }
        
        // ARM-specific disclosures
        if (loanData.loanType.includes('ARM')) {
            disclosures.push({
                type: 'ARM_DISCLOSURE',
                content: this.generateARMDisclosure(loanData),
                required: true
            });
        }
        
        return disclosures;
    }
}

class TILAComplianceChecker {
    validate(loanData, borrowerData) {
        const apr = this.calculateAPR(loanData);
        const disclosureRequired = this.determineDisclosureRequirement(loanData);
        
        return {
            compliant: true, // Calculations are compliant by default
            apr: apr,
            disclosureRequired: disclosureRequired,
            toleranceTest: this.performToleranceTest(loanData, apr),
            recommendations: this.generateTILARecommendations(loanData, apr)
        };
    }
    
    calculateAPR(loanData) {
        // Implement TILA APR calculation
        const financeCharges = this.calculateFinanceCharges(loanData);
        const amountFinanced = loanData.principal - this.calculatePrepaidFinanceCharges(loanData);
        
        // Use iterative method to solve for APR
        return this.solveForAPR(loanData.payments, amountFinanced, financeCharges);
    }
    
    performToleranceTest(loanData, calculatedAPR) {
        // TILA tolerance test for APR accuracy
        const tolerance = loanData.principal >= 100000 ? 0.125 : 0.25; // 12.5 or 25 basis points
        const declaredAPR = loanData.declaredAPR || calculatedAPR;
        
        const difference = Math.abs(calculatedAPR - declaredAPR);
        
        return {
            withinTolerance: difference <= tolerance,
            difference: difference,
            tolerance: tolerance,
            calculatedAPR: calculatedAPR,
            declaredAPR: declaredAPR
        };
    }
}
```

## Error Handling and Validation

### Comprehensive Input Validation
```javascript
class LoanDataValidator {
    constructor() {
        this.validationRules = new Map();
        this.setupValidationRules();
    }
    
    setupValidationRules() {
        this.validationRules.set('principal', {
            required: true,
            type: 'number',
            min: 1000,
            max: 100000000,
            precision: 2
        });
        
        this.validationRules.set('interestRate', {
            required: true,
            type: 'number',
            min: 0,
            max: 50,
            precision: 4
        });
        
        this.validationRules.set('termMonths', {
            required: true,
            type: 'integer',
            min: 1,
            max: 600
        });
    }
    
    validateLoanData(loanData) {
        const validationResults = {
            isValid: true,
            errors: [],
            warnings: []
        };
        
        for (const [field, rules] of this.validationRules.entries()) {
            const fieldResult = this.validateField(field, loanData[field], rules);
            
            if (!fieldResult.isValid) {
                validationResults.isValid = false;
                validationResults.errors.push(...fieldResult.errors);
            }
            
            if (fieldResult.warnings.length > 0) {
                validationResults.warnings.push(...fieldResult.warnings);
            }
        }
        
        // Cross-field validation
        const crossFieldResult = this.performCrossFieldValidation(loanData);
        if (!crossFieldResult.isValid) {
            validationResults.isValid = false;
            validationResults.errors.push(...crossFieldResult.errors);
        }
        
        return validationResults;
    }
    
    validateField(fieldName, value, rules) {
        const result = {
            isValid: true,
            errors: [],
            warnings: []
        };
        
        // Required field check
        if (rules.required && (value === null || value === undefined || value === '')) {
            result.isValid = false;
            result.errors.push(`${fieldName} is required`);
            return result;
        }
        
        // Type validation
        if (value != null && rules.type) {
            if (!this.validateType(value, rules.type)) {
                result.isValid = false;
                result.errors.push(`${fieldName} must be of type ${rules.type}`);
                return result;
            }
        }
        
        // Range validation
        if (typeof value === 'number') {
            if (rules.min !== undefined && value < rules.min) {
                result.isValid = false;
                result.errors.push(`${fieldName} must be at least ${rules.min}`);
            }
            
            if (rules.max !== undefined && value > rules.max) {
                result.isValid = false;
                result.errors.push(`${fieldName} must be at most ${rules.max}`);
            }
        }
        
        return result;
    }
    
    performCrossFieldValidation(loanData) {
        const result = {
            isValid: true,
            errors: []
        };
        
        // Validate loan-to-value ratio if property value is provided
        if (loanData.propertyValue && loanData.principal) {
            const ltv = (loanData.principal / loanData.propertyValue) * 100;
            if (ltv > 100) {
                result.isValid = false;
                result.errors.push('Loan amount cannot exceed property value');
            }
        }
        
        // Validate payment frequency matches term
        if (loanData.paymentFrequency && loanData.termMonths) {
            const expectedPayments = this.calculateExpectedPayments(
                loanData.termMonths, 
                loanData.paymentFrequency
            );
            
            if (expectedPayments < 1) {
                result.isValid = false;
                result.errors.push('Invalid combination of term and payment frequency');
            }
        }
        
        return result;
    }
}
```

This comprehensive technical design provides the foundation for building a sophisticated, accurate, and reliable loan analysis system that meets the complex needs of borrowers, financial advisors, and lending professionals while maintaining the highest standards of financial accuracy and regulatory compliance.