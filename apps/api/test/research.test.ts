import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PortfolioSummary, ResearchPrices } from '@tradepilot/shared-types';
import { ExchangeCalendar } from '../src/modules/market-data/exchange-calendar';
import { appleFiling, validateFiling } from '../src/modules/investments/research-filings';
import { companyConclusion, companyRatios, researchRisk, technicalResearch } from '../src/modules/investments/research-metrics';
import { consecutiveCloses, fetchAlpacaCloses, weeklyCloses } from '../src/modules/investments/research-prices';
import { simulateRebalance } from '../src/modules/investments/rebalance';

test('technical and downside metrics treat flat prices and limited windows deliberately', () => {
  const rising = Array.from({ length: 200 }, (_, i) => 100 + i);
  const technical = technicalResearch(rising);
  assert.equal(technical.sma20, '289.50');
  assert.equal(technical.sma50, '274.50');
  assert.equal(technical.sma200, '199.50');
  assert.equal(technical.rsi14, '100.00');
  assert.equal(technical.support20, '280.00');
  assert.equal(technical.resistance20, '299.00');
  assert.equal(technicalResearch(Array(16).fill(100)).rsi14, '50.00');
  assert.equal(technicalResearch([100, 120, 90]).rsi14, null);
  const risk = researchRisk(Array(70).fill(100), 'DAILY');
  assert.equal(risk.historicalVar95, '0.00');
  assert.equal(risk.sharpe, null);
  assert.equal(researchRisk([100, 120, 90], 'DAILY').maxDrawdown, '-25.00');
  assert.equal(researchRisk([100, 120, 90], 'DAILY').annualVolatility, null);
  const losses = Array.from({ length: 65 }, (_, i) => 100 * 0.99 ** i);
  assert.equal(researchRisk(losses, 'DAILY').historicalVar95, '1.00');
});

test('stock and weekly fund price series never bridge a missing observation', () => {
  const points = ['2026-11-24', '2026-11-25', '2026-11-27'].map(date => ({ date, price: '10' }));
  const expected = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-27', '2026-11-30'];
  assert.equal(consecutiveCloses(expected, points).length, 3);
  assert.deepEqual(consecutiveCloses(expected, [points[0], points[2]]), [points[2]]);
  const weekly = ['2026-11-06', '2026-11-13', '2026-11-27', '2026-11-30'].map(date => ({ date, price: '10' }));
  assert.deepEqual(weeklyCloses(weekly, '2026-12-01'), [{ date: '2026-11-29', price: '10' }]);
});

test('company score uses accounted inputs and withholds stale or look-ahead valuations', () => {
  const today = '2026-12-01';
  const expectedThrough = '2026-11-30';
  const prices: ResearchPrices = {
    asOf: expectedThrough, expectedThrough, source: 'MANUAL', status: 'CURRENT', feed: null,
    alpaca: 'DISABLED', latest: '250', observations: 70, sources: [],
  };
  const technical = technicalResearch(Array.from({ length: 70 }, (_, index) => 180 + index));
  const fundamentals = companyRatios(appleFiling, '250', expectedThrough, today);
  assert.equal(fundamentals.metrics.pe, '27.8396');
  assert.equal(fundamentals.metrics.freeCashFlowMillions, '136056.00');
  assert.equal(companyConclusion(prices, technical, fundamentals).score, 4);
  assert.equal(companyConclusion({ ...prices, status: 'STALE' }, technical, fundamentals).score, null);
  assert.equal(companyConclusion(prices, technical, null).score, null);
  assert.equal(companyConclusion(prices, technical, { ...fundamentals, filedOn: '2026-12-01' }).score, null);
  assert.equal(companyRatios(appleFiling, '250', '2026-10-30', today).metrics.pe, null);
  assert.equal(companyRatios(appleFiling, '250', '2028-01-30', '2028-01-31').metrics.pb, null);
  assert.throws(() => validateFiling({ ...appleFiling, values: { revenue: '1e6' } }), /decimal strings/);
  assert.throws(() => validateFiling({ ...appleFiling, sourceUrl: 'https://www.sec.gov/disallowed' }), /filing URL/);
});

test('Alpaca history requests a split-adjusted feed and validates provider dates and partial payloads', async () => {
  const range = { from: '2026-11-25', through: '2026-11-27' };
  const calendar = new ExchangeCalendar();
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(input.toString());
    assert.equal(url.origin, 'https://data.alpaca.markets');
    assert.equal(url.pathname, '/v2/stocks/AAPL/bars');
    assert.equal(url.searchParams.get('feed'), 'iex');
    assert.equal(url.searchParams.get('adjustment'), 'split');
    assert.equal(init?.redirect, 'error');
    assert.ok(init?.signal);
    return Response.json({ bars: [{ t: '2026-11-27T05:00:00Z', c: 100 }], next_page_token: null });
  };
  assert.deepEqual(await fetchAlpacaCloses('AAPL', range, calendar, 'iex', 'demo', 'demo', fetcher),
    [{ price: '100', date: '2026-11-27' }]);
  await assert.rejects(fetchAlpacaCloses('AAPL', range, calendar, 'iex', 'demo', 'demo',
    async () => new Response(null, { status: 429 })), /unavailable/);
  await assert.rejects(fetchAlpacaCloses('AAPL', range, calendar, 'iex', 'demo', 'demo',
    async () => Response.json({ bars: [{ t: '2026-11-26T05:00:00Z', c: 100 }] })), /session/);
  await assert.rejects(fetchAlpacaCloses('AAPL', range, calendar, 'iex', 'demo', 'demo',
    async () => Response.json({ bars: [], next_page_token: 'next' })), /incomplete/);
});

test('rebalance computes target changes and cost reserves without mutating holdings', () => {
  const portfolio = {
    currentValueThb: '1000.00', asOf: '2026-12-01',
    holdings: [{ asset: { code: 'AAPL' }, valueThb: '800.00' }],
  } as PortfolioSummary;
  const input = { targets: [{ code: 'AAPL', weight: '60' }, { code: 'CASH', weight: '40' }], feePercent: '1', taxReserveThb: '20' };
  const result = simulateRebalance(portfolio, input);
  assert.equal(result.rows[0].changeThb, '-200.00');
  assert.equal(result.estimatedFeeThb, '2.00');
  assert.equal(result.cashAfterCostsThb, '378.00');
  assert.equal(portfolio.holdings[0].valueThb, '800.00');
  assert.equal(simulateRebalance(portfolio, { ...input, taxReserveThb: '400' }).feasible, false);
  assert.throws(() => simulateRebalance(portfolio, { ...input, targets: [{ code: 'CASH', weight: '100' }] }), /per holding/);
  assert.throws(() => simulateRebalance({ ...portfolio, currentValueThb: null }, input), /recent prices/);
});
