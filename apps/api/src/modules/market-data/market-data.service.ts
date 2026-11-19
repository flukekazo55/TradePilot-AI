import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ApiError, BarsResponse, Freshness, SyncResponse, WatchlistItem } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { Clock } from '../../common/clock';
import type { DateRangeDto } from '../../common/request.dto';
import { Database } from '../../persistence/database';
import { SymbolsRepository, StoredSymbol } from '../symbols/symbols.repository';
import { ExchangeCalendar } from './exchange-calendar';
import { fetchWithRetry, MARKET_DATA_PROVIDER, MarketDataProvider, validateBatch } from './market-data.provider';
import { MarketDataRepository } from './market-data.repository';

@Injectable()
export class MarketDataService {
  private readonly logger = new Logger(MarketDataService.name);
  constructor(
    private readonly db: Database,
    private readonly symbols: SymbolsRepository,
    private readonly repository: MarketDataRepository,
    private readonly calendar: ExchangeCalendar,
    private readonly clock: Clock,
    @Inject(MARKET_DATA_PROVIDER) private readonly provider: MarketDataProvider,
  ) {}

  async freshness(symbolId: number, now = this.clock.now()): Promise<Freshness> {
    const summary = await this.repository.summary(symbolId, this.provider.series);
    return this.calendar.freshness(summary.latest, summary.ingestedAt, now);
  }

  async watchlistItem(symbol: StoredSymbol, notes: string): Promise<WatchlistItem> {
    const [freshness, lastSync] = await Promise.all([this.freshness(symbol.id), this.repository.lastSync(symbol.id, this.provider.series)]);
    const { id: _id, ...info } = symbol;
    return { symbol: info, notes, series: this.provider.series, freshness, lastSync };
  }

  async bars(ticker: string, input: DateRangeDto): Promise<BarsResponse> {
    const now = this.clock.now();
    const range = this.calendar.range(input, now);
    const symbol = await this.symbols.get(ticker);
    const [bars, freshness, lastSync] = await Promise.all([
      this.repository.bars(symbol.id, this.provider.series, range), this.freshness(symbol.id, now),
      this.repository.lastSync(symbol.id, this.provider.series),
    ]);
    const dates = new Set(bars.map(bar => bar.sessionDate));
    const gaps = this.calendar.sessions(range.from, range.to, now).filter(date => !dates.has(date));
    const { id: _id, ...info } = symbol;
    return { ...range, symbol: info, series: this.provider.series, bars, gaps, freshness, lastSync };
  }

  async sync(ticker: string, input: DateRangeDto): Promise<SyncResponse> {
    const now = this.clock.now();
    const range = this.calendar.range(input, now);
    const symbol = await this.symbols.get(ticker);
    const series = this.provider.series;
    const params = this.repository.seriesParams(symbol.id, series);
    const client = await this.db.pool.connect();
    let locked = false;
    let runId: string | undefined;
    try {
      // Session lock survives transactions and automatically releases on connection/process death.
      const lock = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock(73182, $1) AS locked', [symbol.id]);
      locked = lock.rows[0].locked;
      if (!locked) throw new ApiException(409, 'SYNC_IN_PROGRESS', 'A sync is already running for this symbol. Retry when it finishes.', 2);
      // Owning the lock proves any remaining RUNNING row was abandoned by a dead connection.
      await client.query(`UPDATE market_data_sync_runs SET status = 'FAILED', completed_at = now(),
        error_code = 'PROVIDER_UNAVAILABLE', error_message = 'Previous sync was interrupted. Retry the sync.'
        WHERE symbol_id = $1 AND status = 'RUNNING'`, [symbol.id]);
      const created = await client.query<{ id: string }>(`INSERT INTO market_data_sync_runs
        (symbol_id, timeframe, provider, feed, adjustment, from_date, to_date, status) VALUES ($1,$2,$3,$4,$5,$6,$7,'RUNNING') RETURNING id::text`, [...params, range.from, range.to]);
      runId = created.rows[0].id;
      const batch = await fetchWithRetry(this.provider, symbol, range, now);
      validateBatch(batch, series, range, this.calendar, now);
      const dataTimestamp = batch.bars.reduce<string | null>((latest, bar) => !latest || bar.barTime > latest ? bar.barTime : latest, null);
      await client.query('BEGIN');
      await this.repository.upsert(client, symbol.id, series, batch.bars, this.clock.now());
      await client.query(`UPDATE market_data_sync_runs SET status = 'SUCCEEDED', bar_count = $2,
        completed_at = now(), data_timestamp = $3 WHERE id = $1`, [runId, batch.bars.length, dataTimestamp]);
      await client.query('COMMIT');
      const run = await this.repository.lastSync(symbol.id, series);
      if (!run) throw new Error('Sync run disappeared');
      return { symbol: ticker, series, run, freshness: await this.freshness(symbol.id) };
    } catch (error) {
      if (runId) {
        // Rollback can have no active transaction when fetching/validation failed. The run is durable.
        await client.query('ROLLBACK');
        const body: ApiError = error instanceof ApiException ? error.getResponse() as ApiError : { code: 'PROVIDER_UNAVAILABLE', message: 'Sync failed. Existing bars were preserved. Retry the sync.' };
        await client.query(`UPDATE market_data_sync_runs SET status = 'FAILED', completed_at = now(),
          error_code = $2, error_message = $3, retry_after_seconds = $4 WHERE id = $1 AND status = 'RUNNING'`,
        [runId, body.code, body.message, body.retryAfterSeconds ?? null]);
        if (!(error instanceof ApiException)) {
          this.logger.error('Sync failed', error instanceof Error ? error.stack : undefined);
          throw new ApiException(503, body.code, body.message);
        }
      }
      throw error;
    } finally {
      try { if (locked) await client.query('SELECT pg_advisory_unlock(73182, $1)', [symbol.id]); }
      finally { client.release(); }
    }
  }
}
