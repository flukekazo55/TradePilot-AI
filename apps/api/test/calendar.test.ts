import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExchangeCalendar } from '../src/modules/market-data/exchange-calendar';

const calendar = new ExchangeCalendar();

test('holiday, weekend and exceptional closure sessions are excluded', () => {
  for (const date of ['2025-01-09', '2026-04-03', '2026-06-19', '2026-07-03', '2026-11-26', '2026-11-22', '2027-12-24']) {
    assert.equal(calendar.isSession(date), false, date);
  }
  assert.equal(calendar.isSession('2027-12-31'), true, 'NYSE does not observe Saturday New Year on Friday');
  assert.deepEqual(calendar.sessions('2026-11-25', '2026-11-30'), ['2026-11-25', '2026-11-27', '2026-11-30']);
});

test('session close follows DST changes in both directions', () => {
  assert.equal(calendar.close('2026-03-06').toISOString(), '2026-03-06T21:00:00.000Z');
  assert.equal(calendar.close('2026-03-09').toISOString(), '2026-03-09T20:00:00.000Z');
  assert.equal(calendar.close('2026-10-30').toISOString(), '2026-10-30T20:00:00.000Z');
  assert.equal(calendar.close('2026-11-02').toISOString(), '2026-11-02T21:00:00.000Z');
});

test('early close changes freshness at exactly 13:00 New York', () => {
  assert.equal(calendar.close('2026-11-27').toISOString(), '2026-11-27T18:00:00.000Z');
  assert.equal(calendar.close('2025-07-03').toISOString(), '2025-07-03T17:00:00.000Z');
  assert.equal(calendar.latestCompleted(new Date('2026-11-27T17:59:59Z')), '2026-11-25');
  assert.equal(calendar.latestCompleted(new Date('2026-11-27T18:00:00Z')), '2026-11-27');
});

test('freshness is independent of ingestion time and handles a holiday weekend', () => {
  const friday = calendar.freshness('2026-07-02', '2026-07-05T10:00:00Z', new Date('2026-07-05T22:00:00Z'));
  assert.equal(friday.status, 'FRESH');
  assert.equal(friday.latestCompletedSession, '2026-07-02');
  assert.equal(friday.sessionStatus, 'NON_TRADING_DAY');
  assert.equal(calendar.freshness('2026-07-01', '2026-07-05T10:00:00Z', new Date('2026-07-05T22:00:00Z')).status, 'STALE');
  assert.equal(calendar.freshness(null, null, new Date('2026-07-05T22:00:00Z')).status, 'EMPTY');
});

test('incomplete sessions excluded before open and during market; close is inclusive', () => {
  for (const [time, status] of [['2026-03-09T13:29:59Z', 'BEFORE_OPEN'], ['2026-03-09T13:30:00Z', 'IN_PROGRESS'], ['2026-03-09T19:59:59Z', 'IN_PROGRESS'], ['2026-03-09T20:00:00Z', 'CLOSED']]) {
    const freshness = calendar.freshness('2026-03-06', null, new Date(time));
    assert.equal(freshness.sessionStatus, status, time);
    assert.equal(freshness.latestCompletedSession, status === 'CLOSED' ? '2026-03-09' : '2026-03-06', time);
  }
  assert.equal(calendar.freshness('2026-11-25', null, new Date('2026-11-27T14:30:00Z')).sessionStatus, 'IN_PROGRESS');
  assert.deepEqual(calendar.sessions('2026-03-06', '2026-03-09', new Date('2026-03-09T18:00:00Z')), ['2026-03-06']);
});

test('New York date is independent of UTC day; invalid and unbounded ranges rejected', () => {
  const now = new Date('2026-11-20T01:00:00Z');
  assert.equal(calendar.marketDate(now), '2026-11-19');
  assert.equal(calendar.range({}, now).to, '2026-11-19');
  for (const range of [{ from: '2026-01-01' }, { from: '2026-11-20', to: '2026-11-21' },
    { from: '2025-01-01', to: '2026-11-19' }, { from: '2026-11-19', to: '2026-11-18' }]) {
    assert.throws(() => calendar.range(range, now));
  }
  assert.throws(() => calendar.range({}, new Date('2029-01-02T21:00:00Z')));
  assert.equal(calendar.latestCompleted(new Date('2025-01-01T22:00:00Z')), null);
});
