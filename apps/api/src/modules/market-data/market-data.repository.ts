import { Injectable } from '@nestjs/common';
import type { ApiError, DailyBar, DateRange, SeriesInfo, SyncRun } from '@tradepilot/shared-types';
import Decimal from 'decimal.js';
import { MongoServerError, ObjectId } from 'mongodb';
import type { ClientSession } from 'mongodb';
import { ApiException } from '../../common/api-error';
import { Database } from '../../persistence/database';
import type { BarDocument, RunDocument, SeriesKey, SyncLease } from '../../persistence/documents';
import type { ProviderBar } from './market-data.provider';

const leaseDuration = 90000;

function key(symbol: string, { timeframe, provider, feed, adjustment }: SeriesInfo): SeriesKey {
  return { symbol, timeframe, provider, feed, adjustment };
}

function syncInProgress(): ApiException {
  return new ApiException(409, 'SYNC_IN_PROGRESS', 'A sync is already running for this symbol. Retry when it finishes.', 2);
}

function runView({ _id, symbol: _symbol, timeframe: _timeframe, provider: _provider, feed: _feed, adjustment: _adjustment, ...run }: RunDocument): SyncRun {
  return { ...run, id: _id };
}

@Injectable()
export class MarketDataRepository {
  constructor(private readonly db: Database) {}

  private get daily() { return this.db.mongo.collection<BarDocument>('ohlcv_bars'); }
  private get runs() { return this.db.mongo.collection<RunDocument>('market_data_sync_runs'); }
  private get leases() { return this.db.mongo.collection<SyncLease>('market_data_sync_leases'); }

  async bars(symbol: string, series: SeriesInfo, range: DateRange): Promise<DailyBar[]> {
    const rows = await this.daily.find({ ...key(symbol, series), sessionDate: { $gte: range.from, $lte: range.to } })
      .sort({ sessionDate: 1 }).toArray();
    return rows.map(({ _id, symbol: _symbol, timeframe: _timeframe, provider: _provider, feed: _feed, adjustment: _adjustment, ...bar }) => bar);
  }

  async summary(symbol: string, series: SeriesInfo): Promise<{ latest: string | null; ingestedAt: string | null }> {
    const [summary] = await this.daily.aggregate<{ latest: string; ingestedAt: string }>([
      { $match: key(symbol, series) },
      { $group: { _id: null, latest: { $max: '$sessionDate' }, ingestedAt: { $max: '$ingestedAt' } } },
    ]).toArray();
    return summary ?? { latest: null, ingestedAt: null };
  }

  async lastSync(symbol: string, series: SeriesInfo): Promise<SyncRun | null> {
    const run = await this.runs.findOne(key(symbol, series), { sort: { startedAt: -1, _id: -1 } });
    return run ? runView(run) : null;
  }

  async acquire(symbol: string): Promise<string> {
    const owner = new ObjectId().toHexString();
    const now = Date.now();
    try {
      await this.leases.updateOne({ _id: symbol, expiresAt: { $lte: new Date(now) } },
        { $set: { owner, expiresAt: new Date(now + leaseDuration) } }, { upsert: true });
    } catch (error) {
      // An unexpired lease cannot match the update. The attempted insert collides with its key.
      if (error instanceof MongoServerError && error.code === 11000) throw syncInProgress();
      throw error;
    }
    return owner;
  }

  async release(symbol: string, owner: string): Promise<void> {
    await this.leases.deleteOne({ _id: symbol, owner });
  }

  private async renew(symbol: string, owner: string, session: ClientSession): Promise<void> {
    const now = Date.now();
    const result = await this.leases.updateOne({ _id: symbol, owner, expiresAt: { $gt: new Date(now) } },
      { $set: { expiresAt: new Date(now + leaseDuration) } }, { session });
    if (!result.matchedCount) throw syncInProgress();
  }

  async start(symbol: string, series: SeriesInfo, range: DateRange, owner: string): Promise<void> {
    await this.db.transaction(async session => {
      await this.renew(symbol, owner, session);
      const startedAt = new Date().toISOString();
      await this.runs.updateMany({ symbol, status: 'RUNNING' }, { $set: {
        status: 'FAILED', completedAt: startedAt,
        error: { code: 'PROVIDER_UNAVAILABLE', message: 'Previous sync was interrupted. Retry the sync.' },
      } }, { session });
      await this.runs.insertOne({
        _id: owner, ...key(symbol, series), ...range, status: 'RUNNING', barCount: 0,
        startedAt, completedAt: null, dataTimestamp: null, error: null,
      }, { session });
    });
  }

  async finish(symbol: string, series: SeriesInfo, owner: string, bars: ProviderBar[], now: Date, dataTimestamp: string | null): Promise<SyncRun> {
    return this.db.transaction(async session => {
      // Mutating the lease in this transaction fences out a worker whose lease expired.
      await this.renew(symbol, owner, session);
      await this.upsert(session, symbol, series, bars, now);
      const run = await this.runs.findOneAndUpdate({ _id: owner, status: 'RUNNING' }, { $set: {
        status: 'SUCCEEDED', barCount: bars.length, completedAt: new Date().toISOString(), dataTimestamp,
      } }, { session, returnDocument: 'after' });
      if (!run) throw new Error('Sync run is missing');
      return runView(run);
    });
  }

  async fail(owner: string, error: ApiError): Promise<void> {
    await this.runs.updateOne({ _id: owner, status: 'RUNNING' }, {
      $set: { status: 'FAILED', completedAt: new Date().toISOString(), error },
    });
  }

  async upsert(session: ClientSession, symbol: string, series: SeriesInfo, bars: ProviderBar[], now: Date): Promise<void> {
    if (!bars.length) return;
    const identity = key(symbol, series);
    const ingestedAt = now.toISOString();
    await this.daily.bulkWrite(bars.map(bar => ({ updateOne: {
      filter: { ...identity, sessionDate: bar.sessionDate },
      update: { $set: {
        ...bar, barTime: new Date(bar.barTime).toISOString(), ingestedAt,
        open: new Decimal(bar.open).toFixed(8), high: new Decimal(bar.high).toFixed(8),
        low: new Decimal(bar.low).toFixed(8), close: new Decimal(bar.close).toFixed(8),
      } },
      upsert: true,
    } })), { session });
  }
}
