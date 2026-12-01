import Decimal from 'decimal.js';
import { ApiException } from '../../common/api-error';

export const Money = Decimal.clone({ precision: 48, rounding: Decimal.ROUND_HALF_UP });
export const formatMoney = (value: Decimal) => value.toFixed(2);
export const invalid = (message: string): never => { throw new ApiException(400, 'VALIDATION_ERROR', message); };

export function bangkokDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function calendarDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01') return invalid('Use a valid date in YYYY-MM-DD format.');
  const parsed = new Date(value);
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value || value > bangkokDate()) {
    return invalid('Use a valid date on or before today in Thailand.');
  }
  return value;
}

export function unsigned(value: string, field: string, zeroAllowed = false): Decimal {
  if (!/^\d{1,12}(\.\d{1,8})?$/.test(value)) return invalid(`${field} must be a decimal with up to 8 fractional digits.`);
  const result = new Money(value);
  if (!zeroAllowed && result.isZero()) return invalid(`${field} must be positive.`);
  return result;
}

const sources = new Set(['www.scbam.com', 'scbam.com', 'www.sec.or.th', 'www.sec.gov', 'market.sec.or.th',
  'secopendata.sec.or.th', 'www.bot.or.th', 'www.alpaca.markets', 'alpaca.markets',
  'www.nasdaq.com', 'www.nyse.com', 'www.ishares.com', 'investor.vanguard.com', 'www.ssga.com']);
export function sourceUrl(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { return invalid('Use an HTTPS URL from an approved financial source.'); }
  if (value.length > 2048 || url.protocol !== 'https:' || url.port || url.username || url.password || !sources.has(url.hostname)) {
    return invalid('Use an HTTPS URL from an approved financial source.');
  }
  return url.href;
}

export function dayGap(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86400000;
}
