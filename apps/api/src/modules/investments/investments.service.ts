import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { FilingInput, FundDetails, InvestmentAsset, InvestmentTransaction, RiskAnswers, TransactionInput } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { SymbolsRepository } from '../symbols/symbols.repository';
import { Database } from '../../persistence/database';
import { USD_THB, scbamFunds, usEtfs, validateObservation } from './fund-catalog';
import type { ManualObservation } from './fund-catalog';
import { assessRisk } from './investment-calculations';
import { bangkokDate, calendarDate, dayGap, invalid, unsigned } from './inputs';
import { ManualFundDataProvider } from './manual-fund-data.provider';
import { summarizePortfolio, validateLedger } from './portfolio';
import { validateFiling } from './research-filings';
import { researchRisk } from './research-metrics';
import { weeklyCloses } from './research-prices';

const selectTrades = `SELECT id::text, occurred_on::text AS date, kind AS type, asset, currency, platform, amount::text,
  units::text, thb_per_usd::text AS fx, funding, reference, recorded_at AS "recordedAt"
  FROM investment_transactions ORDER BY occurred_on, investment_transactions.id`;

@Injectable()
export class InvestmentsService {
  private readonly logger = new Logger(InvestmentsService.name);

  constructor(private readonly db: Database, private readonly symbols: SymbolsRepository, readonly funds: ManualFundDataProvider) {}

  async assets(): Promise<InvestmentAsset[]> {
    const stocks = await this.symbols.search('');
    return [...scbamFunds, ...usEtfs, ...stocks.map((stock): InvestmentAsset => ({
      code: stock.symbol, name: stock.name, nameEn: stock.name, market: stock.exchange, currency: stock.currency,
      type: 'US_STOCK', category: 'STOCK', exposure: [stock.symbol],
    }))];
  }

  async fund(code: string): Promise<FundDetails> {
    const fund = (await this.funds.catalog()).find(item => item.code === code);
    if (!fund) throw new ApiException(404, 'SYMBOL_NOT_FOUND', 'This fund share class is not in the catalog.');
    const history = await this.funds.prices([code]);
    return { ...fund, history: history.slice(-400).reverse() };
  }

  async watchlist(): Promise<string[]> {
    const result = await this.db.pool.query<{ code: string }>('SELECT code FROM investment_fund_watchlist ORDER BY code');
    return result.rows.map(row => row.code);
  }

  async setWatched(code: string, watched: boolean): Promise<string[]> {
    if (!scbamFunds.some(fund => fund.code === code)) return invalid('Choose a fund from the catalog.');
    await this.write(watched ? 'FUND_WATCHED' : 'FUND_UNWATCHED', async client => {
      const query = watched
        ? 'INSERT INTO investment_fund_watchlist (code) VALUES ($1) ON CONFLICT DO NOTHING'
        : 'DELETE FROM investment_fund_watchlist WHERE code = $1';
      return (await client.query(query, [code])).rowCount ?? 0;
    });
    return this.watchlist();
  }

  async profile() {
    const { rows } = await this.db.pool.query<{ answers: RiskAnswers }>('SELECT answers FROM investor_profile WHERE singleton');
    return rows.length ? assessRisk(rows[0].answers) : null;
  }

  async saveProfile(answers: RiskAnswers) {
    const assessment = assessRisk(answers);
    await this.write('RISK_PROFILE_SAVED', async client => {
      await client.query(`INSERT INTO investor_profile (answers) VALUES ($1)
        ON CONFLICT (singleton) DO UPDATE SET answers = EXCLUDED.answers, updated_at = now()`, [assessment.answers]);
      return 1;
    });
    return assessment;
  }

  async importPrices(input: ManualObservation[]): Promise<{ changed: number }> {
    const known = new Set((await this.assets()).map(asset => asset.code));
    known.add(USD_THB);
    const rows = input.map(row => {
      if (!known.has(row.code)) return invalid('Choose an asset or USD/THB.');
      return validateObservation(row);
    });
    if (new Set(rows.map(row => `${row.code}:${row.date}`)).size !== rows.length) {
      return invalid('Include only one price per asset and date in an import.');
    }
    return { changed: await this.write('PRICES_IMPORTED', client => this.funds.import(client, rows)) };
  }

  async importFiling(input: FilingInput): Promise<{ changed: number }> {
    await this.symbols.get(input.code);
    const filing = validateFiling(input);
    const changed = await this.write('STOCK_FILING_IMPORTED', async client => {
      const result = await client.query(`INSERT INTO investment_stock_filings (code, period_end, filed_on, source_url, statement_values)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (code, period_end, filed_on) DO UPDATE SET source_url = EXCLUDED.source_url, statement_values = EXCLUDED.statement_values
        WHERE (investment_stock_filings.source_url, investment_stock_filings.statement_values)
          IS DISTINCT FROM (EXCLUDED.source_url, EXCLUDED.statement_values)`,
      [filing.code, filing.periodEnd, filing.filedOn, filing.sourceUrl, filing.values]);
      return result.rowCount ?? 0;
    });
    return { changed };
  }

  async transactions(): Promise<InvestmentTransaction[]> {
    return (await this.db.pool.query<InvestmentTransaction>(selectTrades)).rows;
  }

  async portfolio() {
    const [assets, rows] = await Promise.all([this.assets(), this.transactions()]);
    const byCode = new Map(assets.map(asset => [asset.code, asset]));
    // Retain valuation support for a previously tracked US equity if it is deactivated in the explorer.
    for (const row of rows) {
      if (row.asset && !byCode.has(row.asset)) {
        const { rows: stored } = await this.db.pool.query<{ name: string; exchange: 'NASDAQ' | 'NYSE' }>(
          'SELECT name, exchange FROM symbols WHERE ticker = $1', [row.asset]);
        byCode.set(row.asset, { code: row.asset, name: stored[0]?.name ?? row.asset, nameEn: stored[0]?.name ?? row.asset,
          type: 'US_STOCK', category: 'STOCK', market: stored[0]?.exchange ?? 'NYSE', currency: row.currency, exposure: [row.asset] });
      }
    }
    const codes = new Set(rows.flatMap(row => row.asset ? [row.asset] : []));
    if (rows.some(row => row.currency === 'USD')) codes.add(USD_THB);
    const prices = await this.funds.prices([...codes]);
    const summary = summarizePortfolio(rows, prices, byCode, bangkokDate());
    const weekly = weeklyCloses(summary.history.flatMap(point =>
      point.performanceIndex !== null && Number(point.performanceIndex) > 0
        ? [{ date: point.date, price: point.performanceIndex }]
        : []), summary.asOf);
    const latest = weekly.at(-1);
    const recent = latest && dayGap(latest.date, summary.asOf) <= 7;
    return { ...summary, risk: researchRisk(recent ? weekly.map(point => Number(point.price)) : [], 'WEEKLY') };
  }

  async record(input: TransactionInput[]): Promise<{ inserted: number; duplicates: number }> {
    const assets = new Map((await this.assets()).map(asset => [asset.code, asset]));
    const rows = input.map(row => {
      const needsAsset = ['BUY', 'SELL', 'DIVIDEND'].includes(row.type);
      const needsUnits = ['BUY', 'SELL'].includes(row.type);
      const asset = row.asset ? assets.get(row.asset) : null;
      if (needsAsset ? (!asset || asset.currency !== row.currency) : !!row.asset) {
        return invalid('Select a supported asset and use its currency for investment transactions.');
      }
      if (needsUnits !== (row.units != null) || (row.currency === 'USD') !== (row.fx != null)) {
        return invalid('Buy and sell require units. USD transactions require the THB per USD rate.');
      }
      if (['DEPOSIT', 'WITHDRAWAL'].includes(row.type) && row.funding !== 'CASH') {
        return invalid('Deposits and withdrawals belong to the tracked cash balance.');
      }
      return { date: calendarDate(row.date), type: row.type, asset: row.asset ?? null, currency: row.currency, platform: row.platform,
        amount: unsigned(row.amount, 'Amount').toString(), units: row.units == null ? null : unsigned(row.units, 'Units').toString(),
        fx: row.fx == null ? null : unsigned(row.fx, 'FX rate').toString(), funding: row.funding, reference: row.reference ?? '' };
    });
    const inserted = await this.write('TRANSACTIONS_RECORDED', async client => {
      await client.query('SELECT pg_advisory_xact_lock(19840218)');
      let count = 0;
      for (const row of rows) {
        const fingerprint = createHash('sha256').update(JSON.stringify(row)).digest('hex');
        const result = await client.query(`INSERT INTO investment_transactions
          (fingerprint, occurred_on, kind, asset, currency, platform, amount, units, thb_per_usd, funding, reference)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (fingerprint) DO NOTHING`,
        [fingerprint, row.date, row.type, row.asset, row.currency, row.platform, row.amount, row.units, row.fx, row.funding, row.reference]);
        count += result.rowCount ?? 0;
      }
      const trades = await client.query<InvestmentTransaction>(selectTrades);
      validateLedger(trades.rows);
      return count;
    });
    return { inserted, duplicates: input.length - inserted };
  }

  private async write(event: string, operation: (client: PoolClient) => Promise<number>): Promise<number> {
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      const count = await operation(client);
      if (count) await client.query('INSERT INTO investment_audit (event, record_count) VALUES ($1, $2)', [event, count]);
      await client.query('COMMIT');
      if (count) this.logger.log({ event, count });
      return count;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
}
