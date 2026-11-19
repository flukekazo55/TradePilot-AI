import { Injectable } from '@nestjs/common';
import type { DailyBar, DateRange, ErrorCode, SeriesInfo, SymbolInfo } from '@tradepilot/shared-types';
import Decimal from 'decimal.js';
import { ApiException } from '../../common/api-error';
import { config } from '../../config';
import { ExchangeCalendar } from './exchange-calendar';

export type ProviderBar = Omit<DailyBar, 'ingestedAt'>;
export interface ProviderBatch extends DateRange {
  series: SeriesInfo;
  bars: ProviderBar[];
  missingSessions: string[];
}
export interface MarketDataProvider {
  readonly series: SeriesInfo;
  fetch(symbol: SymbolInfo, range: DateRange, now: Date, signal: AbortSignal): Promise<ProviderBatch>;
}
export const MARKET_DATA_PROVIDER = Symbol('MARKET_DATA_PROVIDER');

export class ProviderFailure extends Error {
  constructor(
    readonly code: Extract<ErrorCode, 'PROVIDER_UNAVAILABLE' | 'PROVIDER_RATE_LIMITED'>,
    readonly transient: boolean,
    readonly retryAfterSeconds?: number,
  ) { super(code === 'PROVIDER_RATE_LIMITED' ? 'Provider rate limited. Please retry later.' : 'The market-data provider is unavailable. Please retry.'); }
}

@Injectable()
export class FixtureMarketDataProvider implements MarketDataProvider {
  readonly series: SeriesInfo = { timeframe: '1d', provider: 'fixture', feed: 'synthetic', adjustment: 'unadjusted', fixture: true };
  constructor(private readonly calendar: ExchangeCalendar) {}

  async fetch(symbol: SymbolInfo, range: DateRange, now: Date, signal: AbortSignal): Promise<ProviderBatch> {
    signal.throwIfAborted();
    if (config.fixtureMode === 'unavailable') throw new ProviderFailure('PROVIDER_UNAVAILABLE', true);
    if (config.fixtureMode === 'rate-limited') throw new ProviderFailure('PROVIDER_RATE_LIMITED', true, 2);
    const seed = [...symbol.symbol].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7) >>> 0;
    const missingSessions: string[] = [];
    const bars: ProviderBar[] = [];
    for (const date of this.calendar.sessions(range.from, range.to, now)) {
      const day = Math.floor(Date.parse(date) / 86400000);
      if (config.fixtureMode === 'gaps' && day % 11 === 0) { missingSessions.push(date); continue; }
      // Integer cents make overlapping requests produce exactly the same fixture values.
      const base = 5000 + seed % 25000 + Math.round(Math.sin(day / 7 + seed) * 700) + day % 100 * 3;
      const close = base + Math.round(Math.cos(day + seed) * 180);
      bars.push({
        sessionDate: date, barTime: this.calendar.close(date).toISOString(),
        open: (base / 100).toFixed(2), close: (close / 100).toFixed(2),
        high: ((Math.max(base, close) + 90) / 100).toFixed(2),
        low: ((Math.min(base, close) - 85) / 100).toFixed(2),
        volume: String(1000000 + (seed + day * 7919) % 12000000),
      });
    }
    if (config.fixtureMode === 'invalid' && bars[0]) bars[0].high = '0.01';
    return { ...range, series: this.series, bars, missingSessions };
  }
}

export function validateBatch(
  batch: ProviderBatch, series: SeriesInfo, range: DateRange, calendar: ExchangeCalendar, now: Date,
): void {
  const invalid = (): never => { throw new ApiException(502, 'INVALID_PROVIDER_DATA', 'Provider returned invalid or incomplete daily bars. Existing data was preserved.'); };
  if (!batch || batch.from !== range.from || batch.to !== range.to || !batch.series ||
    Object.keys(series).some(key => batch.series[key as keyof SeriesInfo] !== series[key as keyof SeriesInfo]) ||
    !Array.isArray(batch.bars) || !Array.isArray(batch.missingSessions)) invalid();
  const expected = new Set(calendar.sessions(range.from, range.to, now));
  const seen = new Set<string>();
  for (const bar of batch.bars) {
    if (!bar || !expected.has(bar.sessionDate) || seen.has(bar.sessionDate) || bar.barTime !== calendar.close(bar.sessionDate).toISOString()) invalid();
    seen.add(bar.sessionDate);
    const prices = [bar.open, bar.high, bar.low, bar.close];
    if (prices.some(value => typeof value !== 'string' || !/^\d{1,12}(\.\d{1,8})?$/.test(value) || new Decimal(value).lte(0))) invalid();
    if (new Decimal(bar.low).gt(bar.high) || new Decimal(bar.low).gt(bar.open) || new Decimal(bar.low).gt(bar.close) ||
      new Decimal(bar.high).lt(bar.open) || new Decimal(bar.high).lt(bar.close)) invalid();
    if (typeof bar.volume !== 'string' || !/^\d{1,19}$/.test(bar.volume) || BigInt(bar.volume) > 9223372036854775807n) invalid();
  }
  for (const date of batch.missingSessions) {
    if (!expected.has(date) || seen.has(date)) invalid();
    seen.add(date);
  }
  if (seen.size !== expected.size) invalid();
}

export async function fetchWithRetry(
  provider: MarketDataProvider, symbol: SymbolInfo, range: DateRange, now: Date,
  sleep: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<ProviderBatch> {
  const signal = AbortSignal.timeout(10000);
  let waited = 0;
  for (let attempt = 0; ; attempt++) {
    try { return await provider.fetch(symbol, range, now, signal); }
    catch (error) {
      if (!(error instanceof ProviderFailure)) throw error;
      const delay = error.retryAfterSeconds === undefined ? 250 * 2 ** attempt : error.retryAfterSeconds * 1000;
      if (!error.transient || attempt >= 2 || waited + delay > 5000 || signal.aborted) {
        throw new ApiException(error.code === 'PROVIDER_RATE_LIMITED' ? 429 : 503, error.code, error.message, error.retryAfterSeconds);
      }
      waited += delay;
      await sleep(delay);
    }
  }
}
