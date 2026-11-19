import { Injectable } from '@nestjs/common';
import type { DateRange, Freshness } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import type { DateRangeDto } from '../../common/request.dto';

// Published NYSE core equity calendars; Nasdaq uses these sessions for the MVP symbols.
// Sources and the exceptional 2025-01-09 closure are recorded in docs/calendar.md.
const holidays = new Set([
  '2025-01-01', '2025-01-09', '2025-01-20', '2025-02-17', '2025-04-18', '2025-05-26',
  '2025-06-19', '2025-07-04', '2025-09-01', '2025-11-27', '2025-12-25',
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
  '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31',
  '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
  '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19',
  '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25',
]);
const earlyCloses = new Set([
  '2025-07-03', '2025-11-28', '2025-12-24', '2026-11-27', '2026-12-24',
  '2027-11-26', '2028-07-03', '2028-11-24',
]);
export const CALENDAR_FROM = '2025-01-01';
export const CALENDAR_TO = '2028-12-31';
const marketDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
const marketHourFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23',
});

export function addDays(date: string, count: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
}

@Injectable()
export class ExchangeCalendar {
  marketDate(now: Date): string {
    const parts = marketDateFormat.formatToParts(now);
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-');
  }

  assertSupported(date: string): void {
    if (date < CALENDAR_FROM || date > CALENDAR_TO) {
      throw new ApiException(400, 'CALENDAR_OUT_OF_RANGE', `The bundled calendar covers ${CALENDAR_FROM} through ${CALENDAR_TO}. Update it before using other dates.`);
    }
  }

  isSession(date: string): boolean {
    this.assertSupported(date);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    return weekday !== 0 && weekday !== 6 && !holidays.has(date);
  }

  close(date: string): Date {
    // Noon UTC is always on this New York date; Intl supplies the actual DST offset.
    const probe = new Date(`${date}T12:00:00Z`);
    const offsetHours = Number(marketHourFormat.format(probe)) - 12;
    return new Date(`${date}T${String((earlyCloses.has(date) ? 13 : 16) - offsetHours).padStart(2, '0')}:00:00Z`);
  }

  sessions(from: string, to: string, now?: Date): string[] {
    this.assertSupported(from);
    this.assertSupported(to);
    const result: string[] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      if (this.isSession(day) && (!now || this.close(day) <= now)) result.push(day);
    }
    return result;
  }

  latestCompleted(now: Date): string | null {
    let date = this.marketDate(now);
    this.assertSupported(date);
    for (; date >= CALENDAR_FROM; date = addDays(date, -1)) {
      if (this.isSession(date) && this.close(date) <= now) return date;
    }
    return null;
  }

  range(input: DateRangeDto, now: Date): DateRange {
    const today = this.marketDate(now);
    this.assertSupported(today);
    if ((input.from === undefined) !== (input.to === undefined)) {
      throw new ApiException(400, 'VALIDATION_ERROR', 'Supply both from and to, or neither.');
    }
    const range = { from: input.from ?? (addDays(today, -90) < CALENDAR_FROM ? CALENDAR_FROM : addDays(today, -90)), to: input.to ?? today };
    this.assertSupported(range.from);
    this.assertSupported(range.to);
    if (range.from > range.to || range.to > today || Date.parse(range.to) - Date.parse(range.from) > 365 * 86400000) {
      throw new ApiException(400, 'VALIDATION_ERROR', 'Use an ordered range of at most 366 calendar days ending no later than today in New York.');
    }
    return range;
  }

  freshness(latest: string | null, ingestedAt: string | null, now: Date): Freshness {
    const marketDate = this.marketDate(now);
    const latestCompletedSession = this.latestCompleted(now);
    let sessionStatus: Freshness['sessionStatus'] = 'NON_TRADING_DAY';
    if (this.isSession(marketDate)) {
      const open = new Date(this.close(marketDate));
      open.setUTCHours(open.getUTCHours() - (earlyCloses.has(marketDate) ? 4 : 7), 30, 0, 0);
      sessionStatus = now < open ? 'BEFORE_OPEN' : now < this.close(marketDate) ? 'IN_PROGRESS' : 'CLOSED';
    }
    return {
      status: !latest ? 'EMPTY' : latest === latestCompletedSession ? 'FRESH' : 'STALE',
      latestAvailableSession: latest, latestCompletedSession, lastIngestedAt: ingestedAt,
      marketDate, sessionStatus, calendarFrom: CALENDAR_FROM, calendarTo: CALENDAR_TO, asOf: now.toISOString(),
    };
  }
}
