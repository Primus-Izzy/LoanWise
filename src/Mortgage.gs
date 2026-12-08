/**
 * Mortgage, affordability and true-cost calculations for any country.
 *
 * The buyer's own money in a purchase is called different things in different
 * places — equity contribution in Nigeria, deposit in the UK, down payment in
 * the US and Canada — and the minimum differs by market, often tiered by price
 * or loan size. Rather than hardcode one country, the user picks a lending
 * profile and the calculator uses that market's terminology and thresholds.
 *
 * Every threshold below is typical market guidance, not a guarantee: individual
 * lenders set their own terms. The UI says so rather than presenting these as
 * rules the user must meet.
 */

var PAYMENT_FREQUENCIES = [
  { id: 'monthly', label: 'Monthly', perYear: 12 },
  { id: 'semimonthly', label: 'Semi-monthly (twice a month)', perYear: 24 },
  { id: 'biweekly', label: 'Biweekly (every 2 weeks)', perYear: 26 },
  { id: 'weekly', label: 'Weekly', perYear: 52 },
  { id: 'quarterly', label: 'Quarterly', perYear: 4 }
];

/**
 * Lending profiles.
 *  equityLabel  - what this market calls the buyer's contribution
 *  basis        - whether the minimum is tiered on 'price', on 'loan', or flat
 *  tiers        - ascending thresholds; the first whose limit is not exceeded applies
 *  minPercent   - used when there are no tiers
 *  dtiLimit     - share of gross income typically allowed for debt service
 */
var LENDING_PROFILES = [
  {
    id: 'generic', country: 'Other / not listed', currency: null,
    equityLabel: 'Down payment', basis: 'flat', minPercent: 20, tiers: null,
    dtiLimit: 36, maxYears: 30,
    note: 'A 20% contribution is a common benchmark worldwide, but your lender sets the actual minimum.'
  },
  {
    id: 'ng-nhf', country: 'Nigeria — National Housing Fund', currency: 'NGN',
    equityLabel: 'Equity contribution', basis: 'loan',
    tiers: [
      { limit: 5000000, percent: 10 },
      { limit: 15000000, percent: 20 },
      { limit: 50000000, percent: 30 }
    ],
    maxLoan: 50000000, typicalRate: 6, dtiLimit: 33, maxYears: 30,
    note: 'NHF tiers equity by loan size and lends up to ₦50m at about 6% over up to 30 years.'
  },
  {
    id: 'ng-commercial', country: 'Nigeria — commercial mortgage', currency: 'NGN',
    equityLabel: 'Equity contribution', basis: 'flat', minPercent: 20, tiers: null,
    dtiLimit: 33, maxYears: 20,
    note: 'Commercial Nigerian lenders commonly ask 20-30% equity at rates well above NHF.'
  },
  {
    id: 'us-conventional', country: 'United States — conventional', currency: 'USD',
    equityLabel: 'Down payment', basis: 'flat', minPercent: 3, tiers: null,
    dtiLimit: 43, maxYears: 30,
    note: 'Conventional loans start near 3% down, but below 20% you normally pay mortgage insurance.'
  },
  {
    id: 'us-fha', country: 'United States — FHA', currency: 'USD',
    equityLabel: 'Down payment', basis: 'flat', minPercent: 3.5, tiers: null,
    dtiLimit: 43, maxYears: 30,
    note: 'FHA needs about 3.5% down with a 580+ score, or 10% for lower scores.'
  },
  {
    id: 'uk', country: 'United Kingdom', currency: 'GBP',
    equityLabel: 'Deposit', basis: 'flat', minPercent: 5, tiers: null,
    dtiLimit: 35, maxYears: 35,
    note: 'A 5% deposit is the practical floor; rates improve sharply at 10%, 15% and 25%.'
  },
  {
    id: 'ca', country: 'Canada', currency: 'CAD',
    equityLabel: 'Down payment', basis: 'price',
    tiers: [
      { limit: 500000, percent: 5 },
      { limit: 1500000, percent: 10 },
      { limit: Infinity, percent: 20 }
    ],
    dtiLimit: 39, maxYears: 30,
    note: 'Canada tiers by price: 5% under $500k, more above, and 20% from $1.5m up.'
  },
  {
    id: 'in', country: 'India', currency: 'INR',
    equityLabel: 'Down payment', basis: 'price',
    tiers: [
      { limit: 3000000, percent: 10 },
      { limit: 7500000, percent: 20 },
      { limit: Infinity, percent: 25 }
    ],
    dtiLimit: 40, maxYears: 30,
    note: 'RBI caps lending by property value: about 90% up to ₹30 lakh, 80% to ₹75 lakh, 75% above.'
  },
  {
    id: 'au', country: 'Australia', currency: 'AUD',
    equityLabel: 'Deposit', basis: 'flat', minPercent: 20, tiers: null,
    dtiLimit: 35, maxYears: 30,
    note: 'Under a 20% deposit you generally pay lenders mortgage insurance.'
  },
  {
    id: 'ke', country: 'Kenya', currency: 'KES',
    equityLabel: 'Deposit', basis: 'flat', minPercent: 10, tiers: null,
    dtiLimit: 33, maxYears: 25,
    note: 'Kenyan lenders commonly ask 10-20% deposit.'
  },
  {
    id: 'gh', country: 'Ghana', currency: 'GHS',
    equityLabel: 'Equity contribution', basis: 'flat', minPercent: 20, tiers: null,
    dtiLimit: 33, maxYears: 20,
    note: 'Ghanaian mortgages typically require 20% or more equity.'
  },
  {
    id: 'za', country: 'South Africa', currency: 'ZAR',
    equityLabel: 'Deposit', basis: 'flat', minPercent: 10, tiers: null,
    dtiLimit: 30, maxYears: 30,
    note: '100% bonds exist for strong applicants, but 10% deposit is the common expectation.'
  },
  {
    id: 'ae', country: 'United Arab Emirates', currency: 'AED',
    equityLabel: 'Down payment', basis: 'flat', minPercent: 20, tiers: null,
    dtiLimit: 50, maxYears: 25,
    note: 'Expatriate buyers are generally asked for 20-25% on a first property.'
  }
];

function getPaymentFrequencies() {
  return PAYMENT_FREQUENCIES.map(function (f) { return { id: f.id, label: f.label, perYear: f.perYear }; });
}

function getLendingProfiles() {
  return LENDING_PROFILES.map(publicLendingProfile_);
}

/**
 * The fields the sidebar uses. Tiers are left out: their open-ended limits are Infinity, which
 * cannot be sent through google.script.run.
 */
function publicLendingProfile_(p) {
  return {
    id: p.id, country: p.country, currency: p.currency, equityLabel: p.equityLabel,
    minPercent: p.minPercent || null, dtiLimit: p.dtiLimit, maxYears: p.maxYears,
    typicalRate: p.typicalRate || null, note: p.note
  };
}

function getLendingProfile(id) {
  for (var i = 0; i < LENDING_PROFILES.length; i++) {
    if (LENDING_PROFILES[i].id === id) return LENDING_PROFILES[i];
  }
  return LENDING_PROFILES[0];
}

function paymentsPerYearFor(frequencyId) {
  for (var i = 0; i < PAYMENT_FREQUENCIES.length; i++) {
    if (PAYMENT_FREQUENCIES[i].id === frequencyId) return PAYMENT_FREQUENCIES[i].perYear;
  }
  return 12;
}

/**
 * Splits a purchase into the buyer's contribution and the financed principal.
 * Either the percent or the amount may be given; each derives the other.
 */
function calculateEquitySplit(propertyPrice, equityPercent, equityAmount) {
  var price = Number(propertyPrice);
  if (!isFinite(price) || price <= 0) {
    return { success: false, error: 'Enter a property price greater than zero.' };
  }

  var amount, percent;
  if (equityAmount !== undefined && equityAmount !== null && equityAmount !== '') {
    amount = Number(equityAmount);
    if (!isFinite(amount) || amount < 0) return { success: false, error: 'Contribution must be zero or more.' };
    percent = (amount / price) * 100;
  } else {
    percent = Number(equityPercent);
    if (!isFinite(percent) || percent < 0) return { success: false, error: 'Contribution percentage must be zero or more.' };
    amount = price * (percent / 100);
  }

  if (amount >= price) {
    return { success: false, error: 'The contribution covers the whole price, so there is no loan to calculate.' };
  }

  var principal = price - amount;
  return {
    success: true,
    propertyPrice: round2(price),
    equityAmount: round2(amount),
    equityPercent: Math.round(percent * 100) / 100,
    principal: round2(principal),
    loanToValue: Math.round((principal / price) * 10000) / 100
  };
}

/**
 * The minimum contribution this market expects for a purchase of this size.
 * Tiers apply to whichever basis the market uses — price or loan amount.
 */
function requiredEquityPercent(profile, propertyPrice, principal) {
  if (!profile.tiers) return profile.minPercent;
  var basisValue = profile.basis === 'loan' ? Number(principal) : Number(propertyPrice);
  for (var i = 0; i < profile.tiers.length; i++) {
    if (basisValue <= profile.tiers[i].limit) return profile.tiers[i].percent;
  }
  return profile.tiers[profile.tiers.length - 1].percent;
}

/**
 * Advisory check against the selected market. It reports, never blocks: a
 * lender may well accept less, and this add-on cannot know the applicant.
 */
function checkEquityRequirement(profileId, propertyPrice, principal, equityPercent) {
  var profile = getLendingProfile(profileId);
  var loan = Number(principal);
  if (!isFinite(loan) || loan <= 0) return { applicable: false };

  if (profile.maxLoan && loan > profile.maxLoan) {
    return {
      applicable: true, meetsRequirement: false, requiredPercent: null,
      equityLabel: profile.equityLabel,
      message: 'A loan of ' + formatMoney(loan) + ' exceeds this scheme\'s ceiling of ' +
        formatMoney(profile.maxLoan) + ', so its terms would not apply.'
    };
  }

  var required = requiredEquityPercent(profile, propertyPrice, loan);
  if (required === null || required === undefined) return { applicable: false };

  var actual = Math.round(Number(equityPercent) * 100) / 100;
  var meets = actual >= required;

  return {
    applicable: true,
    meetsRequirement: meets,
    requiredPercent: required,
    equityLabel: profile.equityLabel,
    country: profile.country,
    message: meets
      ? 'This plan\'s ' + actual + '% meets the ' + required + '% ' + profile.equityLabel.toLowerCase() +
        ' typical for ' + profile.country + '.'
      : profile.country + ' typically expects at least ' + required + '% ' + profile.equityLabel.toLowerCase() +
        ' here. This plan has ' + actual + '%.',
    note: profile.note
  };
}

/**
 * Recurring costs beyond principal and interest. Quoting only P&I understates
 * what a borrower actually pays each period.
 */
function calculateRecurringCosts(costs, paymentsPerYear) {
  var c = costs || {};
  var annualInsurance = Number(c.annualInsurance) || 0;
  var annualPropertyTax = Number(c.annualPropertyTax) || 0;
  var annualServiceCharge = Number(c.annualServiceCharge) || 0;
  var perYear = paymentsPerYear || 12;

  var annualTotal = annualInsurance + annualPropertyTax + annualServiceCharge;
  return {
    annualInsurance: round2(annualInsurance),
    annualPropertyTax: round2(annualPropertyTax),
    annualServiceCharge: round2(annualServiceCharge),
    annualTotal: round2(annualTotal),
    perPeriod: round2(annualTotal / perYear)
  };
}

/**
 * Annual percentage rate including up-front fees (the period rate times payments
 * per year), found by bisection on the rate that makes discounted payments equal
 * the money actually received. This is the only figure that compares two offers
 * honestly.
 *
 * `payment` is either the level payment, repeated totalPeriods times, or the list
 * of actual payments. The list gives the exact rate when the last payment differs
 * or extra payments shorten the loan; a level payment over the shortened count
 * would understate it.
 */
function calculateAPR(principal, payment, paymentsPerYear, totalPeriods, upfrontFees) {
  var net = Number(principal) - (Number(upfrontFees) || 0);
  var payments = Array.isArray(payment) ? payment.map(Number) : null;
  var level = payments ? 0 : Number(payment);
  var periods = payments ? payments.length : Number(totalPeriods);
  if (!(net > 0) || !(periods > 0)) return null;
  if (payments ? payments.some(function (p) { return !(p >= 0); }) : !(level > 0)) return null;

  function presentValue(periodRate) {
    if (payments) {
      var total = 0;
      var discount = 1;
      for (var p = 0; p < payments.length; p++) {
        discount = discount / (1 + periodRate);
        total += payments[p] * discount;
      }
      return total;
    }
    if (periodRate === 0) return level * periods;
    return level * (1 - Math.pow(1 + periodRate, -periods)) / periodRate;
  }

  var low = 0, high = 1;
  if (presentValue(high) > net) return null;

  for (var i = 0; i < 200; i++) {
    var mid = (low + high) / 2;
    if (presentValue(mid) > net) low = mid; else high = mid;
  }
  var periodRate = (low + high) / 2;
  return Math.round(periodRate * paymentsPerYear * 10000) / 100;
}

/**
 * Largest property price affordable at a given income and debt-service limit.
 */
function calculateAffordability(input) {
  try {
    var profile = getLendingProfile(input.profileId);
    var monthlyIncome = Number(input.monthlyIncome);
    var monthlyDebts = Number(input.monthlyDebts) || 0;
    var annualRate = Number(input.annualRate);
    var years = Number(input.years);
    // A blank contribution arrives as null (or ''), and Number(null) is 0: use the market's minimum.
    var equityGiven = input.equityPercent !== null && input.equityPercent !== undefined && input.equityPercent !== '';
    var equityPercent = equityGiven ? Number(input.equityPercent) : NaN;
    if (!isFinite(equityPercent)) equityPercent = profile.minPercent || 20;
    var dtiLimit = Number(input.dtiLimit) || profile.dtiLimit || 36;

    if (!(monthlyIncome > 0)) return { success: false, error: 'Enter a monthly income greater than zero.' };
    if (!isFinite(monthlyDebts) || monthlyDebts < 0) return { success: false, error: 'Existing debt payments must be zero or more.' };
    if (!isFinite(annualRate) || annualRate < 0) return { success: false, error: 'Enter an interest rate of zero or more.' };
    if (!(years > 0)) return { success: false, error: 'Enter a loan term greater than zero.' };
    if (equityPercent < 0 || equityPercent >= 100) return { success: false, error: 'Contribution must be between 0% and 100%.' };

    var available = (monthlyIncome * (dtiLimit / 100)) - monthlyDebts;
    if (available <= 0) {
      return {
        success: true, affordable: false, maxPayment: 0, maxLoan: 0, maxPropertyPrice: 0, dtiLimit: dtiLimit,
        message: 'Existing debt already uses the whole ' + dtiLimit + '% allowance, so no additional loan fits.'
      };
    }

    var periodRate = annualRate / 100 / 12;
    var periods = years * 12;
    var maxLoan = periodRate === 0
      ? available * periods
      : available * (1 - Math.pow(1 + periodRate, -periods)) / periodRate;
    var maxPrice = maxLoan / (1 - (equityPercent / 100));

    return {
      success: true, affordable: true, dtiLimit: dtiLimit,
      equityLabel: profile.equityLabel,
      maxPayment: round2(available),
      maxLoan: round2(maxLoan),
      maxPropertyPrice: round2(maxPrice),
      requiredEquity: round2(maxPrice - maxLoan),
      message: 'At ' + dtiLimit + '% of income, ' + formatMoney(available) + ' per month supports a loan of about ' +
        formatMoney(maxLoan) + '.'
    };
  } catch (error) {
    return { success: false, error: errorText_(error) };
  }
}

/**
 * Keeping the current loan versus refinancing, including switching costs and
 * the month at which the new loan overtakes the old one.
 */
function calculateRefinance(input) {
  try {
    var balance = Number(input.currentBalance);
    var currentRate = Number(input.currentRate);
    var remainingYears = Number(input.remainingYears);
    var newRate = Number(input.newRate);
    var newYears = Number(input.newYears);
    var switchingCosts = Number(input.switchingCosts) || 0;

    if (!(balance > 0)) return { success: false, error: 'Enter the outstanding balance.' };
    if (!(remainingYears > 0) || !(newYears > 0)) return { success: false, error: 'Enter both loan terms in years.' };

    var currentPayment = calculateLoanPayment(balance, currentRate, remainingYears, 12);
    var newPayment = calculateLoanPayment(balance, newRate, newYears, 12);
    var currentTotal = currentPayment * remainingYears * 12;
    var newTotal = (newPayment * newYears * 12) + switchingCosts;
    var monthlySaving = currentPayment - newPayment;
    var breakEvenMonths = monthlySaving > 0 ? Math.ceil(switchingCosts / monthlySaving) : null;

    return {
      success: true,
      currentPayment: round2(currentPayment),
      newPayment: round2(newPayment),
      monthlySaving: round2(monthlySaving),
      currentTotalCost: round2(currentTotal),
      newTotalCost: round2(newTotal),
      lifetimeSaving: round2(currentTotal - newTotal),
      switchingCosts: round2(switchingCosts),
      breakEvenMonths: breakEvenMonths,
      worthwhile: (currentTotal - newTotal) > 0,
      message: monthlySaving > 0
        ? 'Saves ' + formatMoney(monthlySaving) + ' a month; switching costs are recovered after ' +
          breakEvenMonths + ' month(s).'
        : 'The new terms do not reduce the monthly payment.'
    };
  } catch (error) {
    return { success: false, error: errorText_(error) };
  }
}

/**
 * Rounds to two decimals, half away from zero (and never returns -0).
 */
function round2(n) {
  var value = Number(n);
  var rounded = Math.round((Math.abs(value) + Number.EPSILON) * 100) / 100;
  return value < 0 && rounded !== 0 ? -rounded : rounded;
}
