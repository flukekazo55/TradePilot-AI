import type { Db } from 'mongodb';
import { STARTING_CASH } from '../modules/learning/practice.engine';
import type { PracticeDocument, SequenceDocument, SymbolDocument } from './documents';

export const mongoSchemaVersion = 1;

export async function migrate(db: Db): Promise<void> {
  await db.collection('ohlcv_bars').createIndex({ symbol: 1, timeframe: 1, provider: 1, feed: 1, adjustment: 1, sessionDate: 1 }, { unique: true });
  await db.collection('market_data_sync_runs').createIndex({ symbol: 1, timeframe: 1, provider: 1, feed: 1, adjustment: 1, startedAt: -1, _id: -1 });
  await db.collection('market_data_sync_runs').createIndex({ symbol: 1, status: 1 });
  await db.collection('market_data_sync_leases').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection('investment_prices').createIndex({ code: 1, date: 1 }, { unique: true });
  await db.collection('investment_stock_filings').createIndex({ code: 1, periodEnd: -1, filedOn: -1 }, { unique: true });
  await db.collection('investment_transactions').createIndex({ date: 1, sequence: 1 });
  await db.collection('hosted_workspace_sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection<PracticeDocument>('learning_practice').updateOne({ _id: 'first-share-v1' }, {
    $setOnInsert: { revision: 0, dayIndex: 0, cash: STARTING_CASH, entryPrice: null, realizedPnl: '0.00', trades: [] },
  }, { upsert: true });
  await db.collection<SequenceDocument>('sequences').updateOne({ _id: 'ledger' }, {
    $setOnInsert: { next: 1, revision: 0 },
  }, { upsert: true });
  await db.collection<{ _id: string; version: number }>('schema_version').updateOne({ _id: 'workspace' }, {
    $set: { version: mongoSchemaVersion },
  }, { upsert: true });
}

export async function seed(db: Db): Promise<void> {
  const symbols = [
    ['AAPL', 'Apple Inc.', 'NASDAQ'], ['MSFT', 'Microsoft Corporation', 'NASDAQ'],
    ['NVDA', 'NVIDIA Corporation', 'NASDAQ'], ['AMZN', 'Amazon.com Inc.', 'NASDAQ'],
    ['GOOGL', 'Alphabet Inc. Class A', 'NASDAQ'], ['META', 'Meta Platforms Inc.', 'NASDAQ'],
    ['TSLA', 'Tesla Inc.', 'NASDAQ'], ['AMD', 'Advanced Micro Devices Inc.', 'NASDAQ'],
    ['JPM', 'JPMorgan Chase & Co.', 'NYSE'], ['KO', 'The Coca-Cola Company', 'NYSE'],
    ['DIS', 'The Walt Disney Company', 'NYSE'], ['XOM', 'Exxon Mobil Corporation', 'NYSE'],
    ['F', 'Ford Motor Company', 'NYSE'], ['GM', 'General Motors Company', 'NASDAQ'],
    ['TM', 'Toyota Motor Corporation (ADR)', 'NYSE'],
  ] as const;
  const collection = db.collection<SymbolDocument>('symbols');
  await collection.bulkWrite(symbols.map(([ticker, name, exchange]) => ({ updateOne: {
    filter: { _id: ticker }, update: { $set: { name, exchange }, $setOnInsert: { currency: 'USD', active: true } }, upsert: true,
  } })));
}
