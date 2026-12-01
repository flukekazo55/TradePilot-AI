import type Decimal from 'decimal.js';
import type { FilingInput, FundamentalResearch, ResearchReport, RiskStatistics, TechnicalResearch } from '@tradepilot/shared-types';
import { Money, dayGap } from './inputs';

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number) => Number.isFinite(value) ? value.toFixed(2) : null;

export function technicalResearch(closes: number[]): TechnicalResearch {
  const average = (size: number) => closes.length >= size ? round(mean(closes.slice(-size))) : null;
  const values = closes.slice(-20);
  let rsi14: string | null = null;
  if (closes.length >= 15) {
    const changes = closes.slice(1).map((price, index) => price - closes[index]);
    let gain = mean(changes.slice(0, 14).map(value => Math.max(0, value)));
    let loss = mean(changes.slice(0, 14).map(value => Math.max(0, -value)));
    for (const delta of changes.slice(14)) {
      gain = (13 * gain + Math.max(0, delta)) / 14;
      loss = (13 * loss + Math.max(0, -delta)) / 14;
    }
    rsi14 = round(loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss));
  }
  return {
    sma20: average(20), sma50: average(50), sma200: average(200), rsi14,
    support20: values.length === 20 ? round(Math.min(...values)) : null,
    resistance20: values.length === 20 ? round(Math.max(...values)) : null,
    return20: closes.length >= 21 ? round((closes.at(-1)! / closes.at(-21)! - 1) * 100) : null,
  };
}

export function researchRisk(closes: number[], frequency: RiskStatistics['frequency']): RiskStatistics {
  const returns = closes.slice(1).map((price, index) => price / closes[index] - 1);
  const count = returns.length;
  const periodsPerYear = frequency === 'DAILY' ? 252 : 52;
  let peak = 0;
  let drawdown = 0;
  for (const value of closes) {
    peak = Math.max(peak, value);
    drawdown = Math.min(drawdown, value / peak - 1);
  }
  const result: RiskStatistics = {
    frequency, returnCount: count, maxDrawdown: count >= 1 ? round(drawdown * 100) : null,
    annualVolatility: null, historicalVar95: null, sharpe: null,
  };
  if (count < (frequency === 'DAILY' ? 60 : 40)) return result;
  const average = mean(returns);
  const deviation = Math.sqrt(returns.reduce((sum, value) => sum + (value - average) ** 2, 0) / (count - 1));
  const annual = Math.sqrt(periodsPerYear);
  const quantile = [...returns].sort((a, b) => a - b)[Math.ceil(count * 0.05) - 1];
  return {
    ...result, annualVolatility: round(deviation * annual * 100), historicalVar95: round(Math.max(0, -quantile) * 100),
    sharpe: deviation > 1e-12 ? round(average / deviation * annual) : null,
  };
}

export type ResearchFiling = FilingInput & Pick<FundamentalResearch, 'origin' | 'sources'>;

export function companyRatios(filing: ResearchFiling, latest: string | null, priceDate: string | null, today: string): FundamentalResearch {
  const { periodEnd, filedOn, origin, sources } = filing;
  const stale = dayGap(periodEnd, today) > 460;
  const values = filing.values;
  const decimal = (field: keyof FilingInput['values']) => values[field] === undefined ? null : new Money(values[field]!);
  const ratio = (numerator: Decimal | null, denominator: Decimal | null, scale = 1) =>
    numerator !== null && denominator?.isPositive() ? numerator.div(denominator).times(scale).toFixed(4) : null;
  const minus = (a: Decimal | null, b: Decimal | null) => a !== null && b !== null ? a.minus(b) : null;
  const average = (a: Decimal | null, b: Decimal | null) => a !== null && b !== null ? a.plus(b).div(2) : null;
  const price = latest && priceDate && priceDate >= filedOn && !stale ? new Money(latest) : null;
  const cap = price && decimal('shares')?.isPositive() ? price.times(decimal('shares')!) : null;
  const income = decimal('netIncome');
  const equity = decimal('equity');
  const revenue = decimal('revenue');
  const eps = decimal('dilutedEps');
  const previousEps = decimal('previousEps');
  const epsGrowth = ratio(minus(eps, previousEps), previousEps, 100);
  const pe = ratio(price, eps);
  return {
    periodEnd, filedOn, sources, origin, stale,
    metrics: {
      grossMargin: ratio(decimal('grossProfit'), revenue, 100),
      operatingMargin: ratio(decimal('operatingIncome'), revenue, 100), netMargin: ratio(income, revenue, 100),
      roa: ratio(income, average(decimal('assets'), decimal('previousAssets')), 100),
      roe: ratio(income, average(equity, decimal('previousEquity')), 100),
      currentRatio: ratio(decimal('currentAssets'), decimal('currentLiabilities')),
      quickRatio: ratio(minus(decimal('currentAssets'), decimal('inventory')), decimal('currentLiabilities')),
      debtEquity: ratio(decimal('debt'), equity), freeCashFlowMillions: minus(decimal('operatingCashFlow'), decimal('capex'))?.toFixed(2) ?? null,
      epsGrowth, pe, pb: ratio(cap, equity), ps: ratio(cap, revenue),
      historicalPeg: ratio(pe === null ? null : new Money(pe), epsGrowth === null ? null : new Money(epsGrowth)),
      dividendYield: ratio(decimal('dividendPerShare'), price, 100),
    },
  };
}

export function companyConclusion(prices: ResearchReport['prices'], technical: TechnicalResearch, fundamentals: FundamentalResearch | null): NonNullable<ResearchReport['conclusion']> {
  const metrics = fundamentals?.metrics;
  if (prices.status !== 'CURRENT' || fundamentals?.stale !== false || fundamentals.filedOn > prices.asOf!
      || technical.sma20 === null || technical.sma50 === null || metrics?.netMargin == null || metrics.freeCashFlowMillions === null) {
    return { label: 'INSUFFICIENT', score: null, factors: [] };
  }
  const factors: NonNullable<ResearchReport['conclusion']>['factors'] = [
    { id: 'TREND', contribution: Math.sign(Number(technical.sma20) - Number(technical.sma50)) * 2 },
    { id: 'NET_INCOME', contribution: Math.sign(Number(metrics.netMargin)) },
    { id: 'FREE_CASH_FLOW', contribution: Math.sign(Number(metrics.freeCashFlowMillions)) },
  ];
  const score = factors.reduce((sum, factor) => sum + factor.contribution, 0);
  return { score, factors, label: score >= 3 ? 'POSITIVE' : score <= -3 ? 'NEGATIVE' : 'MIXED' };
}
