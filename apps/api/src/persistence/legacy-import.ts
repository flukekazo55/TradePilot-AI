import Decimal from 'decimal.js';
import type { Pool, PoolClient } from 'pg';
import type { ApiError, PracticeTrade } from '@tradepilot/shared-types';
import type { Database } from './database';
import type {
  BarDocument, FilingDocument, FundWatchDocument, PracticeDocument, PriceDocument,
  ProfileDocument, RunDocument, SequenceDocument, SymbolDocument, TransactionDocument, WatchDocument,
} from './documents';

type LegacyBar = Omit<BarDocument, 'barTime' | 'ingestedAt'> & { barTime: Date; ingestedAt: Date };
type LegacyRun = Omit<RunDocument, 'startedAt' | 'completedAt' | 'dataTimestamp' | 'error'> & {
  startedAt: Date; completedAt: Date | null; dataTimestamp: Date | null;
  errorCode: ApiError['code'] | null; errorMessage: string | null; retryAfterSeconds: number | null;
};
type LegacyPrice = Omit<PriceDocument, 'updatedAt'> & { updatedAt: Date };
type LegacyTrade = Omit<TransactionDocument, 'sequence' | 'recordedAt'> & { recordedAt: Date };

const workspaceCollections = [
  'watchlist_items', 'ohlcv_bars', 'market_data_sync_runs', 'investment_fund_watchlist', 'investor_profile',
  'investment_prices', 'investment_stock_filings', 'investment_transactions', 'investment_audit', 'hosted_workspace_sessions',
];

async function snapshot(source: PoolClient) {
  const symbols = await source.query<SymbolDocument>('SELECT ticker AS "_id", name, exchange, currency, active FROM symbols');
  const watch = await source.query<WatchDocument>(`SELECT s.ticker AS "_id", w.notes, w.updated_at AS "updatedAt"
    FROM watchlist_items w JOIN symbols s ON s.id = w.symbol_id`);
  const bars = await source.query<LegacyBar>(`SELECT s.ticker AS symbol, b.timeframe, b.provider, b.feed, b.adjustment,
    b.session_date::text AS "sessionDate", b.bar_time AS "barTime", b.open::text, b.high::text, b.low::text,
    b.close::text, b.volume::text, b.ingested_at AS "ingestedAt" FROM ohlcv_bars b JOIN symbols s ON s.id = b.symbol_id`);
  const runs = await source.query<LegacyRun>(`SELECT r.id::text AS "_id", s.ticker AS symbol, r.timeframe, r.provider, r.feed, r.adjustment,
    r.from_date::text AS "from", r.to_date::text AS "to", r.status, r.bar_count AS "barCount",
    r.started_at AS "startedAt", r.completed_at AS "completedAt", r.data_timestamp AS "dataTimestamp",
    r.error_code AS "errorCode", r.error_message AS "errorMessage", r.retry_after_seconds AS "retryAfterSeconds"
    FROM market_data_sync_runs r JOIN symbols s ON s.id = r.symbol_id`);
  const lesson = await source.query<Omit<PracticeDocument, '_id' | 'trades'>>(`SELECT revision, day_index AS "dayIndex",
    cash::text, entry_price::text AS "entryPrice", realized_pnl::text AS "realizedPnl" FROM learning_practice_accounts WHERE id = 1`);
  const fills = await source.query<PracticeTrade>(`SELECT id::text, action, day_index + 1 AS day, price::text,
    realized_pnl::text AS "realizedPnl" FROM learning_practice_trades WHERE account_id = 1 ORDER BY id DESC LIMIT 20`);
  const funds = await source.query<FundWatchDocument>('SELECT code AS "_id" FROM investment_fund_watchlist');
  const profile = await source.query<ProfileDocument>(`SELECT 'workspace' AS "_id", answers FROM investor_profile WHERE singleton`);
  const prices = await source.query<LegacyPrice>(`SELECT code, observed_on::text AS date, price::text,
    source_url AS "sourceUrl", updated_at AS "updatedAt" FROM investment_prices`);
  const filings = await source.query<FilingDocument>(`SELECT code, period_end::text AS "periodEnd", filed_on::text AS "filedOn",
    source_url AS "sourceUrl", statement_values AS "values" FROM investment_stock_filings`);
  const trades = await source.query<LegacyTrade>(`SELECT fingerprint AS "_id", id::text, occurred_on::text AS date, kind AS type,
    asset, currency, platform, amount::text, units::text, thb_per_usd::text AS fx, funding, reference, recorded_at AS "recordedAt"
    FROM investment_transactions ORDER BY id`);
  const audit = await source.query<{ event: string; count: number; occurredAt: Date }>(
    'SELECT event, record_count AS count, occurred_at AS "occurredAt" FROM investment_audit ORDER BY id');
  return { symbols, watch, bars, runs, lesson, fills, funds, profile, prices, filings, trades, audit };
}

export async function importPostgres(pool: Pool, target: Database): Promise<void> {
  const source = await pool.connect();
  const legacy = await (async () => {
    try {
      await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const data = await snapshot(source);
      await source.query('COMMIT');
      return data;
    } catch (error) {
      await source.query('ROLLBACK');
      throw error;
    } finally {
      source.release();
    }
  })();

  const importedAt = new Date().toISOString();
  const runs: RunDocument[] = legacy.runs.rows.map(({ startedAt, completedAt, dataTimestamp, errorCode, errorMessage, retryAfterSeconds, ...run }) => {
    const abandoned = run.status === 'RUNNING';
    return {
      ...run, status: abandoned ? 'FAILED' : run.status, startedAt: startedAt.toISOString(),
      completedAt: abandoned ? importedAt : completedAt?.toISOString() ?? null,
      dataTimestamp: dataTimestamp?.toISOString() ?? null,
      error: abandoned ? { code: 'PROVIDER_UNAVAILABLE', message: 'Previous sync was interrupted during the database move. Retry the sync.' } :
        errorCode && errorMessage ? { code: errorCode, message: errorMessage, ...(retryAfterSeconds === null ? {} : { retryAfterSeconds }) } : null,
    };
  });
  const trades: TransactionDocument[] = legacy.trades.rows.map(({ recordedAt, ...row }) => {
    const sequence = Number(row.id);
    if (!Number.isSafeInteger(sequence + 1)) throw new Error('Legacy transaction IDs exceed the supported range.');
    return { ...row, recordedAt: recordedAt.toISOString(), sequence };
  });

  await target.transaction(async session => {
    const db = target.mongo;
    const state = db.collection<SequenceDocument>('sequences');
    const lock = await state.updateOne({ _id: 'ledger', next: 1, revision: 0 },
      { $inc: { revision: 1 } }, { session });
    if (!lock.matchedCount) throw new Error('Import requires a fresh MongoDB database with db:migrate applied.');
    for (const collection of workspaceCollections) {
      if (await db.collection(collection).findOne({}, { session, projection: { _id: 1 } })) {
        throw new Error('Import requires a fresh MongoDB workspace. Existing data was preserved.');
      }
    }
    const practice = db.collection<PracticeDocument>('learning_practice');
    const lesson = await practice.findOne({ _id: 'first-share-v1', revision: 0 }, { session });
    if (!lesson) throw new Error('Import requires a fresh practice account.');

    async function insert<T extends object>(name: string, rows: T[]) {
      if (rows.length) await db.collection(name).insertMany(rows, { session });
    }

    const symbols = db.collection<SymbolDocument>('symbols');
    if (legacy.symbols.rows.length) await symbols.bulkWrite(legacy.symbols.rows.map(({ _id, ...row }) => ({
      updateOne: { filter: { _id }, update: { $set: row }, upsert: true },
    })), { session });
    await insert('watchlist_items', legacy.watch.rows);
    await insert('ohlcv_bars', legacy.bars.rows.map(row => ({ ...row, barTime: row.barTime.toISOString(), ingestedAt: row.ingestedAt.toISOString() })));
    await insert('market_data_sync_runs', runs);
    await insert('investment_fund_watchlist', legacy.funds.rows);
    await insert('investor_profile', legacy.profile.rows);
    await insert('investment_prices', legacy.prices.rows.map(row => ({ ...row, updatedAt: row.updatedAt.toISOString() })));
    await insert('investment_stock_filings', legacy.filings.rows);
    await insert('investment_transactions', trades);
    await insert('investment_audit', legacy.audit.rows);
    await state.updateOne({ _id: 'ledger' }, { $set: { next: (trades.at(-1)?.sequence ?? 0) + 1 } }, { session });
    await practice.updateOne({ _id: lesson._id }, { $set: {
      ...legacy.lesson.rows[0],
      trades: legacy.fills.rows.map(row => ({
        ...row, id: `legacy-${row.id}`, price: new Decimal(row.price).toFixed(2),
        realizedPnl: row.realizedPnl === null ? null : new Decimal(row.realizedPnl).toFixed(2),
      })),
    } }, { session });
  });
}
