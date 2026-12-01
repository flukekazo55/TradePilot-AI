import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FundOverview, InvestmentAsset, InvestmentTransaction, RiskAnswers } from '@tradepilot/shared-types';
import { scbamFunds, validateObservation } from '../src/modules/investments/fund-catalog';
import { Money, unsigned } from '../src/modules/investments/inputs';
import { assessRisk, projectDca, screenFunds } from '../src/modules/investments/investment-calculations';
import { priceStatus, summarizePortfolio, xirr } from '../src/modules/investments/portfolio';
import type { AssetPrice } from '../src/modules/investments/portfolio';
import { readTransactionCsv, writeTransactionCsv } from '../src/modules/investments/transaction-csv';

test('risk score requires complete answers and caps risk for liquidity and losses', () => {
  const answers: RiskAnswers = { monthly: '500', experience: 4, emergency: 4, horizon: 15, liquidity: 4,
    stability: 4, maxLoss: 4, reaction: 4, obligations: 4, objective: 'GROWTH' };
  assert.equal(assessRisk(answers).score, 36);
  assert.equal(assessRisk(answers).profile, 'Aggressive');
  assert.equal(assessRisk({ ...answers, maxLoss: 0 }).suggestedFundRisk, 2);
  assert.throws(() => assessRisk({ ...answers, emergency: undefined } as unknown as RiskAnswers), /Answer all/);
});

test('SCB EASY screening only qualifies verified minimums and separates missing marks from stale marks', () => {
  const input = { initial: '500', monthly: '500', maxRisk: 4, horizon: 5, liquidity: 4,
    objective: 'PRESERVE', platform: 'SCB_EASY' } as const;
  const funds: FundOverview[] = scbamFunds.map(fund => ({ ...fund, nav: null, navStatus: 'MISSING' }));
  const results = screenFunds(funds, input);
  assert.deepEqual(results.filter(row => row.eligible).map(row => row.fund.code), ['SCBFP']);
  assert.ok(results.find(row => row.fund.code === 'SCBS&P500E')?.reasons.includes('PLATFORM_NOT_VERIFIED'));
  assert.ok(results.find(row => row.fund.code === 'SCBMONEY(A)')?.reasons.includes('MONTHLY_BUDGET_TOO_LOW'));
  const first = results[0];
  assert.ok(first.tradeoffs.includes('NAV_MISSING'));
  assert.ok(screenFunds([{ ...first.fund, initialMinimum: null }], input)[0].reasons.includes('MINIMUM_UNKNOWN'));
  for (const value of ['-1', 'abc', '1.000000000', '1e2']) assert.throws(() => unsigned(value, 'Minimum'));
  assert.equal(priceStatus(null, '2026-12-01'), 'MISSING');
  assert.equal(priceStatus({ date: '2026-11-23', price: '7', sourceUrl: '', updatedAt: '', origin: 'MANUAL_IMPORT' }, '2026-12-01'), 'STALE');
  assert.throws(() => validateObservation({ code: 'SCBFP', date: '2026-01-01', price: '1', sourceUrl: 'https://www.scbam.com.invalid/' }), /HTTPS URL/);
});

test('DCA includes month zero, fees, negative outcomes and real purchasing power', () => {
  const flat = projectDca({ initial: '500', monthly: '500', years: 1, annualReturn: '0', annualFee: '0', inflation: '5' });
  assert.equal(flat.months.length, 13);
  assert.deepEqual(flat.months[0], { month: 0, contribution: '500.00', contributed: '500.00',
    pessimistic: '500.00', base: '500.00', optimistic: '500.00', baseReal: '500.00' });
  assert.equal(flat.months[12].base, '6500.00');
  assert.equal(flat.months[12].baseReal, '6190.48');
  const loss = projectDca({ initial: '500', monthly: '0', years: 1, annualReturn: '-10', annualFee: '2', inflation: '0' });
  assert.equal(loss.months[12].base, '441.00');
  assert.equal(loss.profit, '-59.00');
  assert.throws(() => projectDca({ initial: '500', monthly: '500', years: 31, annualReturn: '0', annualFee: '0', inflation: '0' }));
});

const asset: InvestmentAsset = { code: 'AAPL', name: 'Apple', nameEn: 'Apple', market: 'NASDAQ', currency: 'USD',
  type: 'US_STOCK', category: 'STOCK', exposure: ['AAPL'] };
const assets = new Map([[asset.code, asset]]);
const buy: InvestmentTransaction = { id: '1', date: '2026-11-15', recordedAt: '', type: 'BUY', asset: 'AAPL',
  platform: 'OTHER', currency: 'USD', amount: '100', units: '2', fx: '33', funding: 'EXTERNAL' };
const mark = (code: string, date: string, price: string): AssetPrice => ({
  code, date, price, sourceUrl: 'https://www.nasdaq.com', updatedAt: '', origin: 'MANUAL_IMPORT',
});

test('portfolio values USD positions with dated rates, preserves cost basis on partial sales and withholds stale valuation', () => {
  const sell: InvestmentTransaction = { ...buy, id: '2', date: '2026-11-20', type: 'SELL', amount: '60', units: '1', fx: '34' };
  const prices = [
    mark('AAPL', '2026-11-15', '50'), mark('USD/THB', '2026-11-15', '33'),
    mark('AAPL', '2026-11-20', '60'), mark('USD/THB', '2026-11-20', '34'),
  ];
  const result = summarizePortfolio([buy, sell], prices, assets, '2026-11-21');
  assert.equal(result.holdings[0].averageCost, '50.00000000');
  assert.equal(result.holdings[0].costThb, '1650.00');
  assert.equal(result.realizedThb, '390.00');
  assert.equal(result.unrealizedThb, '390.00');
  assert.equal(result.currentValueThb, '2040.00');
  assert.equal(result.profitThb, '780.00');
  assert.equal(summarizePortfolio([buy, sell], prices, assets, '2026-11-28').currentValueThb, null);
  assert.equal(summarizePortfolio([buy], [mark('AAPL', '2026-11-15', '50')], assets, '2026-11-15').currentValueThb, null);
  assert.equal(xirr([{ amount: new Money(100), date: '2025-01-01' }], new Money(110), '2026-01-01'), '10.00');
  assert.equal(xirr([{ amount: new Money(100), date: '2026-01-01' }], new Money(110), '2026-01-02'), null);
  assert.throws(() => summarizePortfolio([buy, { ...sell, units: '3' }], prices, assets, '2026-11-21'), /cannot exceed/);
});

test('CSV round-trips supported quantities and rejects spreadsheet formulas in free text', () => {
  const [row] = readTransactionCsv(writeTransactionCsv([buy]));
  assert.equal(row.units, '2');
  assert.equal(row.fx, '33');
  assert.throws(() => readTransactionCsv(writeTransactionCsv([{ ...buy, reference: '=formula' }])), /Invalid transaction/);
});
