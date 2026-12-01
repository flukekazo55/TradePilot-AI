import { Injectable } from '@nestjs/common';
import type { FundOverview, PriceObservation } from '@tradepilot/shared-types';
import type { PoolClient } from 'pg';
import { Database } from '../../persistence/database';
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
    const { rows } = await this.db.pool.query<AssetPrice>(`SELECT code, observed_on::text AS date, price::text,
      source_url AS "sourceUrl", updated_at AS "updatedAt", 'MANUAL_IMPORT' AS origin
      FROM investment_prices WHERE code = ANY($1::text[])`, [codes]);
    const unique = new Map<string, AssetPrice>();
    for (const row of [...this.seed.filter(row => codes.includes(row.code)), ...rows]) unique.set(`${row.code}:${row.date}`, row);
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

  async import(client: PoolClient, rows: ManualObservation[]): Promise<number> {
    let changed = 0;
    for (const row of rows) {
      const result = await client.query(`INSERT INTO investment_prices (code, observed_on, price, source_url)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (code, observed_on) DO UPDATE SET price = EXCLUDED.price, source_url = EXCLUDED.source_url, updated_at = now()
        WHERE (investment_prices.price, investment_prices.source_url) IS DISTINCT FROM (EXCLUDED.price, EXCLUDED.source_url)`,
      [row.code, row.date, row.price, row.sourceUrl]);
      changed += result.rowCount ?? 0;
    }
    return changed;
  }
}
