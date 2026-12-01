import type { DcaProjection, DcaProjectionPoint, DcaRequest, FundOverview, FundScreenRequest, FundScreenResult, RiskAnswers, RiskAssessment, RiskProfile } from '@tradepilot/shared-types';
import { Money, formatMoney, invalid, unsigned } from './inputs';

const profiles: RiskProfile[] = ['Conservative', 'Moderately Conservative', 'Moderate', 'Moderately Aggressive', 'Aggressive'];

export function assessRisk(answers: RiskAnswers): RiskAssessment {
  const rated = [answers.experience, answers.emergency, answers.liquidity, answers.stability,
    answers.maxLoss, answers.reaction, answers.obligations];
  if (rated.some(value => !Number.isInteger(value) || value < 0 || value > 4)
    || !Number.isInteger(answers.horizon) || answers.horizon < 1 || answers.horizon > 50
    || !['PRESERVE', 'INCOME', 'GROWTH'].includes(answers.objective)) {
    return invalid('Answer all risk questionnaire fields.');
  }
  unsigned(answers.monthly, 'Monthly budget', true);
  const horizonScore = answers.horizon < 2 ? 0 : answers.horizon < 3 ? 1 : answers.horizon < 5 ? 2 : answers.horizon < 10 ? 3 : 4;
  const objectiveScore = { PRESERVE: 0, INCOME: 2, GROWTH: 4 }[answers.objective];
  const score = rated.reduce((total, value) => total + value, 0) + horizonScore + objectiveScore;
  let level = Math.min(4, Math.floor(score / 8));
  const reasons: string[] = [];
  if (answers.emergency === 0) reasons.push('NO_EMERGENCY_SAVINGS');
  if (answers.maxLoss === 0) reasons.push('NO_LOSS_TOLERANCE');
  if (answers.liquidity === 0) reasons.push('IMMEDIATE_LIQUIDITY');
  if (answers.horizon === 1) reasons.push('SHORT_HORIZON');
  if (answers.stability === 0 || answers.obligations === 0) reasons.push('LIMITED_FINANCIAL_CAPACITY');
  if (reasons.length) level = Math.min(level, 1);
  if (answers.maxLoss === 0 || answers.liquidity === 0) level = 0;
  return { answers, profile: profiles[level], score, maxScore: 36, suggestedFundRisk: [2, 4, 5, 6, 8][level], reasons };
}

export function screenFunds(funds: FundOverview[], input: FundScreenRequest): FundScreenResult[] {
  const initial = unsigned(input.initial, 'Initial budget', true);
  const monthly = unsigned(input.monthly, 'Monthly budget', true);
  return funds.map(fund => {
    const reasons: string[] = [];
    const tradeoffs: string[] = [];
    if (fund.initialMinimum === null || (monthly.gt(0) && fund.subsequentMinimum === null)) reasons.push('MINIMUM_UNKNOWN');
    if (fund.initialMinimum !== null && initial.lt(fund.initialMinimum)) reasons.push('INITIAL_BUDGET_TOO_LOW');
    if (monthly.gt(0) && fund.subsequentMinimum !== null && monthly.lt(fund.subsequentMinimum)) reasons.push('MONTHLY_BUDGET_TOO_LOW');
    if (fund.risk > input.maxRisk) reasons.push('RISK_ABOVE_LIMIT');
    if (input.platform !== 'ANY' && !fund.platforms.includes(input.platform)) reasons.push('PLATFORM_NOT_VERIFIED');
    if (fund.settlementDays === null || fund.settlementDays > input.liquidity) reasons.push('LIQUIDITY_LIMIT');
    if (fund.risk >= 6 && input.horizon < 5) reasons.push('HIGH_RISK_SHORT_HORIZON');
    if (input.objective === 'PRESERVE' && fund.risk >= 5) reasons.push('PRESERVATION_MISMATCH');
    if (input.objective === 'INCOME') tradeoffs.push('ACCUMULATING_CLASS');
    if (input.objective === 'GROWTH' && fund.risk <= 4) tradeoffs.push('LOWER_GROWTH_EXPOSURE');
    if (fund.risk >= 6) tradeoffs.push('EQUITY_DRAWDOWN');
    else if (fund.category === 'MIXED') tradeoffs.push('MULTI_ASSET_DOWNSIDE');
    else tradeoffs.push('RATE_AND_CREDIT_RISK');
    if (fund.navStatus !== 'RECENT') tradeoffs.push(fund.navStatus === 'MISSING' ? 'NAV_MISSING' : 'NAV_STALE');
    return { fund, eligible: reasons.length === 0, reasons, tradeoffs };
  }).sort((a, b) => Number(b.eligible) - Number(a.eligible) || a.fund.risk - b.fund.risk || a.fund.code.localeCompare(b.fund.code));
}

export function projectDca(input: DcaRequest): DcaProjection {
  const initial = unsigned(input.initial, 'Initial contribution', true);
  const monthly = unsigned(input.monthly, 'Monthly contribution', true);
  if (!Number.isInteger(input.years) || input.years < 1 || input.years > 30) return invalid('Choose 1 to 30 years.');
  if (!/^-?\d{1,3}(\.\d{1,4})?$/.test(input.annualReturn)) return invalid('Enter a valid annual return.');
  const base = new Money(input.annualReturn);
  const fee = unsigned(input.annualFee, 'Annual fee', true);
  const inflation = unsigned(input.inflation, 'Inflation', true);
  if (base.lt(-99) || base.gt(100) || fee.gt(20) || inflation.gt(30)) {
    return invalid('Return must be -99 to 100%, annual fee 0 to 20%, and inflation 0 to 30%.');
  }
  const returns = [Money.max(-99, base.minus(5)), base, base.plus(5)];
  const monthlyPower = new Money(1).div(12);
  const factors = returns.map(rate => rate.div(100).plus(1).times(new Money(1).minus(fee.div(100))).pow(monthlyPower));
  const inflationFactor = inflation.div(100).plus(1).pow(monthlyPower);
  let balance = returns.map(() => initial);
  let priceLevel = new Money(1);
  let total = initial;
  const months: DcaProjectionPoint[] = [];
  for (let month = 0; month <= input.years * 12; month++) {
    const contribution = month === 0 ? initial : monthly;
    if (month) {
      balance = balance.map((value, index) => value.times(factors[index]).plus(contribution));
      total = total.plus(contribution);
      priceLevel = priceLevel.times(inflationFactor);
    }
    months.push({
      month, contribution: formatMoney(contribution), contributed: formatMoney(total),
      pessimistic: formatMoney(balance[0]), base: formatMoney(balance[1]), optimistic: formatMoney(balance[2]),
      baseReal: formatMoney(balance[1].div(priceLevel)),
    });
  }
  return {
    assumptions: { pessimistic: returns[0].toString(), base: returns[1].toString(), optimistic: returns[2].toString() },
    months, profit: formatMoney(balance[1].minus(total)),
  };
}
