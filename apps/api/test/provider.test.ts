import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SymbolInfo } from '@tradepilot/shared-types';
import { config } from '../src/config';
import { ExchangeCalendar } from '../src/modules/market-data/exchange-calendar';
import { fetchWithRetry, FixtureMarketDataProvider, MarketDataProvider, ProviderFailure, validateBatch } from '../src/modules/market-data/market-data.provider';

const calendar = new ExchangeCalendar();
const provider = new FixtureMarketDataProvider(calendar);
const symbol: SymbolInfo = { symbol: 'AAPL', name: 'Apple', exchange: 'NASDAQ', currency: 'USD', active: true };
const range = { from: '2026-03-02', to: '2026-03-10' };
const now = new Date('2026-03-10T22:00:00Z');

test('fixtures are deterministic across overlapping ranges and contain completed sessions only', async () => {
  const batch = await provider.fetch(symbol, range, now, AbortSignal.timeout(1000));
  validateBatch(batch, provider.series, range, calendar, now);
  const overlap = await provider.fetch(symbol, { from: '2026-03-06', to: range.to }, now, AbortSignal.timeout(1000));
  assert.deepEqual(batch.bars.filter(bar => bar.sessionDate >= '2026-03-06'), overlap.bars);
  assert.equal(batch.bars.find(bar => bar.sessionDate === '2026-03-09')?.barTime, '2026-03-09T20:00:00.000Z');
});

test('OHLCV, precision, duplicates, future sessions and missing manifest entries are rejected', async () => {
  const batch = await provider.fetch(symbol, range, now, AbortSignal.timeout(1000));
  const mutations = [
    (copy: typeof batch) => { copy.bars[0].high = '0.01'; },
    (copy: typeof batch) => { copy.bars[0].close = 'NaN'; },
    (copy: typeof batch) => { copy.bars[0].open = '1.123456789'; },
    (copy: typeof batch) => { copy.bars[0].volume = '-1'; },
    (copy: typeof batch) => { copy.bars[0].volume = '9223372036854775808'; },
    (copy: typeof batch) => { copy.bars.push(copy.bars[0]); },
    (copy: typeof batch) => { copy.bars.pop(); },
    (copy: typeof batch) => { copy.bars[0].sessionDate = '2026-03-11'; },
    (copy: typeof batch) => { copy.bars[0].barTime = '2026-03-02T20:00:00.000Z'; },
    (copy: typeof batch) => { copy.series.feed = 'another-feed'; },
    (copy: typeof batch) => { copy.missingSessions.push(copy.bars[0].sessionDate); },
  ];
  for (const mutate of mutations) {
    const copy = structuredClone(batch);
    mutate(copy);
    assert.throws(() => validateBatch(copy, provider.series, range, calendar, now));
  }
});

test('provider-declared gaps are accepted and never replaced with fabricated candles', async () => {
  const previous = config.fixtureMode;
  try {
    config.fixtureMode = 'gaps';
    const batch = await provider.fetch(symbol, { from: '2026-02-01', to: range.to }, now, AbortSignal.timeout(1000));
    assert.ok(batch.missingSessions.length > 0);
    validateBatch(batch, provider.series, { from: '2026-02-01', to: range.to }, calendar, now);
  } finally { config.fixtureMode = previous; }
});

test('retry is bounded and respects Retry-After, including delays beyond the sync budget', async () => {
  let calls = 0;
  const delays: number[] = [];
  const failing: MarketDataProvider = { series: provider.series, fetch: async () => { calls++; throw new ProviderFailure('PROVIDER_RATE_LIMITED', true, 2); } };
  await assert.rejects(fetchWithRetry(failing, symbol, range, now, async ms => { delays.push(ms); }), error => {
    assert.equal((error as { getStatus(): number }).getStatus(), 429);
    return true;
  });
  assert.equal(calls, 3);
  assert.deepEqual(delays, [2000, 2000]);
  calls = 0;
  failing.fetch = async () => { calls++; throw new ProviderFailure('PROVIDER_RATE_LIMITED', true, 30); };
  await assert.rejects(fetchWithRetry(failing, symbol, range, now, async () => assert.fail('must not shorten Retry-After')));
  assert.equal(calls, 1);
});

test('transient failures recover; permanent failures are not retried', async () => {
  const batch = await provider.fetch(symbol, range, now, AbortSignal.timeout(1000));
  let calls = 0;
  const flaky: MarketDataProvider = { series: provider.series, fetch: async () => { if (++calls < 2) throw new ProviderFailure('PROVIDER_UNAVAILABLE', true); return batch; } };
  assert.deepEqual(await fetchWithRetry(flaky, symbol, range, now, async () => {}), batch);
  assert.equal(calls, 2);
  calls = 0;
  flaky.fetch = async () => { calls++; throw new ProviderFailure('PROVIDER_UNAVAILABLE', false); };
  await assert.rejects(fetchWithRetry(flaky, symbol, range, now));
  assert.equal(calls, 1);
});
