import { Injectable } from '@nestjs/common';
import type { DailyBar, DateRange, SeriesInfo, SyncRun } from '@tradepilot/shared-types';
import type { PoolClient } from 'pg';
import { Database } from '../../persistence/database';
import type { ProviderBar } from './market-data.provider';

@Injectable()
export class MarketDataRepository {
  constructor(private readonly db: Database) {}

  seriesParams(symbolId: number, series: SeriesInfo): unknown[] {
    return [symbolId, series.timeframe, series.provider, series.feed, series.adjustment];
  }

  async bars(symbolId: number, series: SeriesInfo, range: DateRange): Promise<DailyBar[]> {
    const result = await this.db.pool.query<DailyBar>(`SELECT session_date::text AS "sessionDate", to_char(bar_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "barTime",
      open::text, high::text, low::text, close::text, volume::text,
      to_char(ingested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "ingestedAt"
      FROM ohlcv_bars WHERE symbol_id = $1 AND timeframe = $2 AND provider = $3 AND feed = $4 AND adjustment = $5
      AND session_date BETWEEN $6::date AND $7::date ORDER BY session_date`, [...this.seriesParams(symbolId, series), range.from, range.to]);
    return result.rows;
  }

  async summary(symbolId: number, series: SeriesInfo): Promise<{ latest: string | null; ingestedAt: string | null }> {
    const result = await this.db.pool.query<{ latest: string | null; ingestedAt: Date | null }>(`SELECT MAX(session_date)::text AS latest, MAX(ingested_at) AS "ingestedAt"
      FROM ohlcv_bars WHERE symbol_id = $1 AND timeframe = $2 AND provider = $3 AND feed = $4 AND adjustment = $5`, this.seriesParams(symbolId, series));
    return { latest: result.rows[0].latest, ingestedAt: result.rows[0].ingestedAt?.toISOString() || null };
  }

  async lastSync(symbolId: number, series: SeriesInfo): Promise<SyncRun | null> {
    const result = await this.db.pool.query<{ run: SyncRun }>(`SELECT json_build_object(
      'id', id::text, 'from', from_date::text, 'to', to_date::text, 'status', status, 'barCount', bar_count,
      'startedAt', to_char(started_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'completedAt', to_char(completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'dataTimestamp', to_char(data_timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'error', CASE WHEN error_code IS NULL THEN NULL ELSE json_strip_nulls(json_build_object(
        'code', error_code, 'message', error_message, 'retryAfterSeconds', retry_after_seconds)) END) AS run
      FROM market_data_sync_runs WHERE symbol_id = $1 AND timeframe = $2 AND provider = $3 AND feed = $4 AND adjustment = $5
      ORDER BY started_at DESC, id DESC LIMIT 1`, this.seriesParams(symbolId, series));
    return result.rows[0]?.run || null;
  }

  async upsert(client: PoolClient, symbolId: number, series: SeriesInfo, bars: ProviderBar[], now: Date): Promise<void> {
    for (const bar of bars) {
      await client.query(`INSERT INTO ohlcv_bars
        (symbol_id, timeframe, provider, feed, adjustment, session_date, bar_time, open, high, low, close, volume, ingested_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (symbol_id, timeframe, session_date, provider, feed, adjustment)
        DO UPDATE SET bar_time = EXCLUDED.bar_time, open = EXCLUDED.open, high = EXCLUDED.high,
        low = EXCLUDED.low, close = EXCLUDED.close, volume = EXCLUDED.volume, ingested_at = EXCLUDED.ingested_at`,
      [...this.seriesParams(symbolId, series), bar.sessionDate, bar.barTime, bar.open, bar.high, bar.low, bar.close, bar.volume, now]);
    }
  }
}
