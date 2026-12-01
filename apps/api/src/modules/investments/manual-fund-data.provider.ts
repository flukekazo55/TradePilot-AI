import { Injectable } from '@nestjs/common';
import type { FundOverview, PriceObservation } from '@tradepilot/shared-types';
import Decimal from 'decimal.js';
import type { ClientSession } from 'mongodb';
import { Database } from '../../persistence/database';
import type { PriceDocument } from '../../persistence/documents';
import { catalogSnapshots, scbamFunds, validateObservation } from './fund-catalog';
import type { ManualObservation } from './fund-catalog';
import { bangkokDate } from './inputs';
import { priceStatus } from './portfolio';
import type { AssetPrice } from './portfolio';

export interface MutualFundDataProvider {
  catalog(): Promise<FundOverview[]>;
  prices(codes: string[]): Promise<AssetPrice[]>;
}

@Injectable()
export class ManualFundDataProvider implements MutualFundDataProvider {
  private readonly seed = catalogSnapshots.map(row => ({ ...validateObservation(row), updatedAt: '2026-12-01T02:37:44.000Z', origin: 'SCBAM_SNAPSHOT' as const }));

  constructor(private readonly db: Database) {}

  async prices(codes: string[]): Promise<AssetPrice[]> {
    const rows = await this.db.mongo.collection<PriceDocument>('investment_prices').find({ code: { $in: codes } }).toArray();
    const unique = new Map<string, AssetPrice>();
    for (const row of this.seed.filter(row => codes.includes(row.code))) unique.set(`${row.code}:${row.date}`, row);
    for (const { _id, ...row } of rows) unique.set(`${row.code}:${row.date}`, { ...row, origin: 'MANUAL_IMPORT' });
    return [...unique.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  async catalog(): Promise<FundOverview[]> {
    const prices = await this.prices(scbamFunds.map(fund => fund.code));
    const today = bangkokDate();
    const latest = new Map<string, PriceObservation>(prices.map(row => [row.code, row]));
    return scbamFunds.map(fund => {
      const nav = latest.get(fund.code) ?? null;
      return { ...fund, nav, navStatus: priceStatus(nav, today) };
    });
  }

  async import(session: ClientSession, rows: ManualObservation[]): Promise<number> {
    let changed = 0;
    const collection = this.db.mongo.collection<PriceDocument>('investment_prices');
    const updatedAt = new Date().toISOString();
    for (const row of rows) {
      const key = { code: row.code, date: row.date };
      const price = new Decimal(row.price).toFixed(8);
      const previous = await collection.findOne(key, { session });
      if (previous?.price === price && previous.sourceUrl === row.sourceUrl) continue;
      await collection.updateOne(key, { $set: { price, sourceUrl: row.sourceUrl, updatedAt } }, { session, upsert: true });
      changed++;
    }
    return changed;
  }
}
