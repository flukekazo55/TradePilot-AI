import { Injectable } from '@nestjs/common';
import type { ResearchPrices } from '@tradepilot/shared-types';
import { config } from '../../config';
import { CALENDAR_FROM, ExchangeCalendar, addDays } from '../market-data/exchange-calendar';
import type { AssetPrice } from './portfolio';
import { ManualFundDataProvider } from './manual-fund-data.provider';

export type ResearchPoint = { date: string; price: string };
const alpacaReference = 'https://docs.alpaca.markets/us/reference/stockbarsingle-1';

export function consecutiveCloses(expected: string[], points: ResearchPoint[]): ResearchPoint[] {
  const byDate = new Map(points.map(point => [point.date, point]));
  const tail: ResearchPoint[] = [];
  for (let index = expected.length - 1; index >= 0; index--) {
    const point = byDate.get(expected[index]);
    if (point) tail.push(point);
    else if (tail.length) break;
  }
  return tail.reverse();
}

export function weeklyCloses(points: ResearchPoint[], asOf: string): ResearchPoint[] {
  const weeks = new Map<string, ResearchPoint>();
  for (const point of points) {
    if (point.date > asOf) continue;
    const weekday = new Date(point.date).getUTCDay();
    const endOfWeek = addDays(point.date, (7 - weekday) % 7);
    if (endOfWeek <= asOf) weeks.set(endOfWeek, point);
  }
  const expected = [...weeks.keys()].sort();
  if (!expected.length) return [];
  const full = [];
  for (let day = expected[0]; day <= expected.at(-1)!; day = addDays(day, 7)) full.push(day);
  return consecutiveCloses(full, [...weeks].map(([date, price]) => ({ date, price: price.price })));
}

export async function fetchAlpacaCloses(code: string, range: { from: string; through: string }, calendar: ExchangeCalendar, feed: 'iex' | 'sip', key: string, secret: string, fetcher = fetch): Promise<ResearchPoint[]> {
  const url = new URL(`https://data.alpaca.markets/v2/stocks/${encodeURIComponent(code)}/bars`);
  url.search = new URLSearchParams({
    timeframe: '1Day', start: range.from, end: `${range.through}T23:59:59Z`, limit: '1000', adjustment: 'split', feed,
  }).toString();
  const response = await fetcher(url, {
    headers: { 'APCA-API-KEY-ID': key, 'APCA-API-SECRET-KEY': secret },
    signal: AbortSignal.timeout(4000), redirect: 'error',
  });
  if (!response.ok) throw new Error('Alpaca history unavailable');
  const payload: { bars?: unknown; next_page_token?: unknown } = await response.json();
  if (payload.next_page_token || !Array.isArray(payload.bars) || payload.bars.length > 366) throw new Error('Alpaca history incomplete');
  const dates = new Set<string>();
  return payload.bars.map((bar: { t: unknown; c: unknown }) => {
    if (!bar || typeof bar.t !== 'string' || typeof bar.c !== 'number' || !Number.isFinite(bar.c) || bar.c <= 0 || bar.c > 1e12
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(bar.t) || !Number.isFinite(Date.parse(bar.t))) {
      throw new Error('Invalid Alpaca bar');
    }
    const date = calendar.marketDate(new Date(bar.t));
    if (date < range.from || date > range.through || !calendar.isSession(date) || dates.has(date)) throw new Error('Invalid Alpaca session');
    dates.add(date);
    return { date, price: String(bar.c) };
  });
}

@Injectable()
export class ResearchStockPrices {
  private readonly calendar = new ExchangeCalendar();
  private readonly requests = new Map<string, { expires: number; result: Promise<ResearchPoint[] | null> }>();

  constructor(private readonly provider: ManualFundDataProvider) {}

  async get(code: string, now: Date): Promise<{ closes: number[]; status: ResearchPrices }> {
    const expectedThrough = this.calendar.latestCompleted(now) ?? CALENDAR_FROM;
    const from = [addDays(expectedThrough, -365), CALENDAR_FROM].sort().at(-1)!;
    const expected = this.calendar.sessions(from, expectedThrough, now);
    const { key, secret, feed } = config.livePrices;
    const [manual, upstream] = await Promise.all([
      this.provider.prices([code]),
      key && secret ? this.cached(code, expectedThrough, from, key, secret, feed) : Promise.resolve(null),
    ]);
    const manualTail = consecutiveCloses(expected, manual) as AssetPrice[];
    const upstreamTail = upstream ? consecutiveCloses(expected, upstream) : [];
    const manualLatest = manualTail.at(-1)?.date ?? '';
    const upstreamLatest = upstreamTail.at(-1)?.date ?? '';
    const useAlpaca = !!upstreamLatest && upstreamLatest >= manualLatest;
    const chosen = useAlpaca ? upstreamTail : manualTail;
    const last = chosen.at(-1);
    return {
      closes: chosen.map(point => Number(point.price)),
      status: {
        source: useAlpaca ? 'ALPACA' : 'MANUAL', feed: useAlpaca ? feed : null,
        status: !last ? 'MISSING' : last.date === expectedThrough ? 'CURRENT' : 'STALE',
        expectedThrough, asOf: last?.date ?? null, observations: chosen.length, latest: last?.price ?? null,
        sources: useAlpaca ? [alpacaReference] : [...new Set(manualTail.map(row => row.sourceUrl))].slice(-8),
        alpaca: !key || !secret ? 'DISABLED' : upstream ? 'AVAILABLE' : 'UNAVAILABLE',
      },
    };
  }

  private cached(code: string, through: string, from: string, key: string, secret: string, feed: 'iex' | 'sip') {
    const id = `${feed}:${code}:${through}`;
    const now = Date.now();
    for (const [name, entry] of this.requests) if (entry.expires < now) this.requests.delete(name);
    const existing = this.requests.get(id);
    if (existing) return existing.result;
    const entry = {
      expires: now + 300000,
      result: fetchAlpacaCloses(code, { from, through }, this.calendar, feed, key, secret).catch(() => {
        entry.expires = Date.now() + 30000;
        return null;
      }),
    };
    this.requests.set(id, entry);
    return entry.result;
  }
}
