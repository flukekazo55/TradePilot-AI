import type { PortfolioSummary, RebalanceInput, RebalanceResult } from '@tradepilot/shared-types';
import { Money, formatMoney, invalid, unsigned } from './inputs';

export function simulateRebalance(portfolio: PortfolioSummary, input: RebalanceInput): RebalanceResult {
  if (portfolio.currentValueThb === null || new Money(portfolio.currentValueThb).lte(0)) {
    return invalid('Rebalancing requires a positive valuation and recent prices and FX.');
  }
  const total = new Money(portfolio.currentValueThb);
  const current = new Map(portfolio.holdings.map(holding => [holding.asset.code, new Money(holding.valueThb!)]));
  const cash = total.minus([...current.values()].reduce((sum, value) => sum.plus(value), new Money(0)));
  if (cash.lt(0)) {
    // Individual holdings can round up by more than the rounded total.
    const largest = [...current].sort((a, b) => b[1].cmp(a[1]))[0];
    current.set(largest[0], largest[1].plus(cash));
  }
  current.set('CASH', Money.max(0, cash));
  const weights = new Map(input.targets.map(row => [row.code, unsigned(row.weight, 'Target weight', true)]));
  if (weights.size !== current.size || input.targets.length !== weights.size || [...current.keys()].some(code => !weights.has(code))) {
    return invalid('Supply one target weight per holding and cash.');
  }
  if (![...weights.values()].reduce((sum, weight) => sum.plus(weight), new Money(0)).eq(100)) {
    return invalid('Target weights must total 100%.');
  }
  const rate = unsigned(input.feePercent, 'Fees', true);
  if (rate.gt(20)) return invalid('Fees must be between 0 and 20%.');
  const tax = unsigned(input.taxReserveThb, 'Tax reserve', true);
  let remaining = total;
  let turnover = new Money(0);
  const rows = [...current.keys()].map(code => {
    const currentValue = current.get(code)!;
    const target = code === 'CASH' ? remaining : total.times(weights.get(code)!).div(100).toDecimalPlaces(2, Money.ROUND_DOWN);
    const change = target.minus(currentValue);
    if (code !== 'CASH') turnover = turnover.plus(change.abs());
    remaining = remaining.minus(target);
    return { code, currentThb: formatMoney(currentValue), targetThb: formatMoney(target), changeThb: formatMoney(change) };
  });
  const fee = turnover.times(rate).div(100).toDecimalPlaces(2);
  const after = new Money(rows.at(-1)!.targetThb).minus(fee).minus(tax);
  return {
    asOf: portfolio.asOf, estimatedFeeThb: formatMoney(fee), taxReserveThb: formatMoney(tax),
    cashAfterCostsThb: formatMoney(after), feasible: after.gte(0), rows,
  };
}
