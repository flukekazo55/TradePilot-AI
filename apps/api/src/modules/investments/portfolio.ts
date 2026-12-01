import type Decimal from 'decimal.js';
import type { FundOverview, InvestmentAsset, InvestmentCurrency, InvestmentTransaction, PortfolioSummary, PriceObservation } from '@tradepilot/shared-types';
import { USD_THB } from './fund-catalog';
import { Money, dayGap, formatMoney, invalid } from './inputs';

type Cost = { units: Decimal; native: Decimal; thb: Decimal };
export type AssetPrice = PriceObservation & { code: string };
type Flow = { amount: Decimal; date: string };

export function priceStatus(price: PriceObservation | null, asOf: string): FundOverview['navStatus'] {
  if (!price || price.date > asOf) return 'MISSING';
  return dayGap(price.date, asOf) <= 7 ? 'RECENT' : 'STALE';
}

class Ledger {
  readonly held = new Map<string, Cost>();
  readonly cash = { THB: new Money(0), USD: new Money(0) };
  readonly cashBasis = { THB: new Money(0), USD: new Money(0) };
  realized = new Money(0);
  readonly flows: Flow[] = [];

  apply(row: InvestmentTransaction): void {
    const amount = new Money(row.amount);
    const fx = new Money(row.fx ?? 1);
    const thb = amount.times(fx);
    const units = new Money(row.units ?? 0);
    const old = row.asset ? this.held.get(row.asset) : undefined;

    if (row.type === 'BUY' && row.asset) {
      this.held.set(row.asset, { units: units.plus(old?.units ?? 0), native: amount.plus(old?.native ?? 0), thb: thb.plus(old?.thb ?? 0) });
    }
    if (row.type === 'SELL' && row.asset) {
      if (!old || old.units.lt(units)) return invalid('A sale cannot exceed the units held on its transaction date.');
      const ratio = units.div(old.units);
      const soldBasis = old.thb.times(ratio);
      this.realized = this.realized.plus(thb.minus(soldBasis));
      if (old.units.eq(units)) this.held.delete(row.asset);
      else this.held.set(row.asset, { units: old.units.minus(units), native: old.native.minus(old.native.times(ratio)), thb: old.thb.minus(soldBasis) });
    }

    if (row.type === 'DIVIDEND') this.realized = this.realized.plus(thb);
    if (row.type === 'FEE') this.realized = this.realized.minus(thb);

    const incoming = row.type === 'DEPOSIT' || row.type === 'DIVIDEND' || row.type === 'SELL';
    if (row.funding === 'EXTERNAL' || row.type === 'DEPOSIT' || row.type === 'WITHDRAWAL') {
      const contribution = row.type === 'DEPOSIT' || !incoming && row.type !== 'WITHDRAWAL';
      this.flows.push({ date: row.date, amount: contribution ? thb : thb.neg() });
    }
    if (row.funding === 'CASH') {
      const balance = this.cash[row.currency];
      if (incoming) {
        this.cash[row.currency] = balance.plus(amount);
        this.cashBasis[row.currency] = this.cashBasis[row.currency].plus(thb);
      } else {
        if (balance.lt(amount)) return invalid('Insufficient cash on the transaction date. Use external funding or record a deposit first.');
        const released = this.cashBasis[row.currency].times(amount.div(balance));
        this.cashBasis[row.currency] = this.cashBasis[row.currency].minus(released);
        this.cash[row.currency] = balance.minus(amount);
        this.realized = this.realized.plus(thb.minus(released));
      }
    }
  }
}

export function validateLedger(rows: InvestmentTransaction[]): void {
  const ledger = new Ledger();
  for (const row of rows) ledger.apply(row);
}

function valuation(ledger: Ledger, assets: Map<string, InvestmentAsset>, marks: Map<string, AssetPrice>, asOf: string) {
  const fx = marks.get(USD_THB) ?? null;
  const rate = priceStatus(fx, asOf) === 'RECENT' ? new Money(fx!.price) : null;
  const cashThb = { THB: ledger.cash.THB, USD: ledger.cash.USD.isZero() ? new Money(0) : rate?.times(ledger.cash.USD) ?? null };
  const byCurrency: Record<InvestmentCurrency, Decimal | null> = { ...cashThb };
  let unrealized = cashThb.USD?.minus(ledger.cashBasis.USD) ?? null;
  const holdings = [...ledger.held].map(([code, held]) => {
    const asset = assets.get(code)!;
    const mark = marks.get(code) ?? null;
    const markStatus = priceStatus(mark, asOf);
    const factor = asset.currency === 'USD' ? rate : new Money(1);
    const value = mark && markStatus === 'RECENT' && factor ? held.units.times(mark.price).times(factor) : null;
    const pnl = value?.minus(held.thb) ?? null;
    const prior = byCurrency[asset.currency];
    byCurrency[asset.currency] = prior && value ? prior.plus(value) : null;
    unrealized = unrealized && pnl ? unrealized.plus(pnl) : null;
    return { asset, units: held.units.toString(), averageCost: held.native.div(held.units).toFixed(8),
      costThb: formatMoney(held.thb), mark, markStatus, valueThb: value && formatMoney(value), unrealizedThb: pnl && formatMoney(pnl) };
  });
  return { holdings, byCurrency, unrealized, fx, total: byCurrency.THB && byCurrency.USD ? byCurrency.THB.plus(byCurrency.USD) : null };
}

export function xirr(flows: Flow[], terminal: Decimal, asOf: string): string | null {
  const byDate = new Map<string, Decimal>();
  for (const { date, amount } of flows) byDate.set(date, (byDate.get(date) ?? new Money(0)).minus(amount));
  byDate.set(asOf, (byDate.get(asOf) ?? new Money(0)).plus(terminal));
  const dated = [...byDate].filter(([, amount]) => !amount.isZero()).sort(([a], [b]) => a.localeCompare(b));
  if (dated.length < 2 || dayGap(dated[0][0], dated.at(-1)![0]) < 30 || !dated[0][1].isNegative()) return null;
  const signs = dated.slice(1).filter(([, amount], index) => amount.isNegative() !== dated[index][1].isNegative());
  if (signs.length !== 1) return null;
  const scale = Money.max(...dated.map(([, amount]) => amount.abs()));
  const data = dated.map(([date, amount]) => ({ years: dayGap(dated[0][0], date) / 365, amount: amount.div(scale).toNumber() }));
  const npv = (logRate: number) => data.reduce((sum, flow) => sum + flow.amount * Math.exp(-logRate * flow.years), 0);
  let low = Math.log(0.000001);
  let high = Math.log(10001);
  if (!(npv(low) > 0) || !(npv(high) < 0)) return null;
  for (let step = 0; step < 80; step++) {
    const mid = (low + high) / 2;
    if (npv(mid) > 0) low = mid;
    else high = mid;
  }
  return (Math.expm1((low + high) / 2) * 100).toFixed(2);
}

export function summarizePortfolio(rows: InvestmentTransaction[], prices: AssetPrice[], assets: Map<string, InvestmentAsset>, asOf: string): PortfolioSummary {
  const ledger = new Ledger();
  const marks = new Map<string, AssetPrice>();
  const dates = [...new Set([...rows.map(row => row.date), ...prices.map(price => price.date), asOf])]
    .filter(date => date <= asOf && date >= (rows[0]?.date ?? asOf)).sort();
  let rowIndex = 0;
  let markIndex = 0;
  let gross = new Money(0);
  let net = new Money(0);
  let monthly = new Money(0);
  let prior: Decimal | null = null;
  let index = new Money(100);
  let peak = index;
  let drawdown = new Money(0);
  let returnCount = 0;
  let gapAfterStart = false;

  const history = dates.map((date, dateIndex) => {
    let flow = new Money(0);
    while (rowIndex < rows.length && rows[rowIndex].date === date) {
      const count = ledger.flows.length;
      ledger.apply(rows[rowIndex++]);
      const addition = ledger.flows[count]?.amount;
      if (addition) {
        flow = flow.plus(addition);
        net = net.plus(addition);
        if (addition.gt(0)) {
          gross = gross.plus(addition);
          if (date.slice(0, 7) === asOf.slice(0, 7)) monthly = monthly.plus(addition);
        }
      }
    }
    while (markIndex < prices.length && prices[markIndex].date <= date) {
      const mark = prices[markIndex++];
      marks.set(mark.code, mark);
    }
    const { total } = valuation(ledger, assets, marks, date);
    if (prior?.gt(0)) {
      if (!total || dayGap(dates[dateIndex - 1], date) > 7 || total.lt(flow)) gapAfterStart = true;
      else if (!gapAfterStart) {
        index = index.times(total.minus(flow).div(prior));
        peak = Money.max(peak, index);
        drawdown = Money.min(drawdown, index.div(peak).minus(1).times(100));
        returnCount++;
      }
    }
    if (!prior && returnCount > 0 && !total) gapAfterStart = true;
    prior = total;
    return { date, valueThb: total && formatMoney(total), netContributionsThb: formatMoney(net),
      performanceIndex: total && !gapAfterStart ? formatMoney(index) : null };
  });
  const { holdings, total, unrealized, byCurrency, fx } = valuation(ledger, assets, marks, asOf);
  return {
    transactions: rows, holdings, asOf, cash: { THB: ledger.cash.THB.toString(), USD: ledger.cash.USD.toString() },
    currencyValueThb: { THB: byCurrency.THB && formatMoney(byCurrency.THB), USD: byCurrency.USD && formatMoney(byCurrency.USD) },
    totalContributedThb: formatMoney(gross), netContributionsThb: formatMoney(net), currentValueThb: total && formatMoney(total),
    realizedThb: formatMoney(ledger.realized), unrealizedThb: unrealized && formatMoney(unrealized),
    profitThb: total && formatMoney(total.minus(net)), xirrPercent: total ? xirr(ledger.flows, total, asOf) : null,
    drawdownPercent: returnCount > 0 && !gapAfterStart ? formatMoney(drawdown) : null,
    fx, monthlyContributedThb: formatMoney(monthly), history: history.slice(-400),
  };
}
