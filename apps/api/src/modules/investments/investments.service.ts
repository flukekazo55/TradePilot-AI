import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import Decimal from 'decimal.js';
import type { ClientSession } from 'mongodb';
import type { FilingInput, FundDetails, InvestmentAsset, InvestmentTransaction, RiskAnswers, TransactionInput } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { SymbolsRepository } from '../symbols/symbols.repository';
import { Database } from '../../persistence/database';
import type { FilingDocument, FundWatchDocument, ProfileDocument, SequenceDocument, SymbolDocument, TransactionDocument } from '../../persistence/documents';
import { USD_THB, scbamFunds, usEtfs, validateObservation } from './fund-catalog';
import type { ManualObservation } from './fund-catalog';
import { assessRisk } from './investment-calculations';
import { bangkokDate, calendarDate, dayGap, invalid, unsigned } from './inputs';
import { ManualFundDataProvider } from './manual-fund-data.provider';
import { summarizePortfolio, validateLedger } from './portfolio';
import { validateFiling } from './research-filings';
import { researchRisk } from './research-metrics';
import { weeklyCloses } from './research-prices';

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
    const rows = await this.db.mongo.collection<FundWatchDocument>('investment_fund_watchlist').find().sort({ _id: 1 }).toArray();
    return rows.map(row => row._id);
  }

  async setWatched(code: string, watched: boolean): Promise<string[]> {
    if (!scbamFunds.some(fund => fund.code === code)) return invalid('Choose a fund from the catalog.');
    const collection = this.db.mongo.collection<FundWatchDocument>('investment_fund_watchlist');
    await this.write(watched ? 'FUND_WATCHED' : 'FUND_UNWATCHED', async session => {
      if (!watched) return (await collection.deleteOne({ _id: code }, { session })).deletedCount;
      const result = await collection.updateOne({ _id: code }, { $setOnInsert: { _id: code } }, { upsert: true, session });
      return result.upsertedCount;
    });
    return this.watchlist();
  }

  async profile() {
    const row = await this.db.mongo.collection<ProfileDocument>('investor_profile').findOne({ _id: 'workspace' });
    return row ? assessRisk(row.answers) : null;
  }

  async saveProfile(answers: RiskAnswers) {
    const assessment = assessRisk(answers);
    await this.write('RISK_PROFILE_SAVED', async session => {
      await this.db.mongo.collection<ProfileDocument>('investor_profile').updateOne(
        { _id: 'workspace' }, { $set: { answers: assessment.answers } }, { upsert: true, session });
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
    const changed = await this.write('STOCK_FILING_IMPORTED', async session => {
      const collection = this.db.mongo.collection<FilingDocument>('investment_stock_filings');
      const { code, periodEnd, filedOn } = filing;
      const key = { code, periodEnd, filedOn };
      const previous = await collection.findOne(key, { session });
      if (previous?.sourceUrl === filing.sourceUrl && isDeepStrictEqual(previous.values, filing.values)) return 0;
      await collection.updateOne(key, { $set: filing }, { session, upsert: true });
      return 1;
    });
    return { changed };
  }

  async transactions(session?: ClientSession): Promise<InvestmentTransaction[]> {
    const rows = await this.db.mongo.collection<TransactionDocument>('investment_transactions').find({}, { session })
      .sort({ date: 1, sequence: 1 }).toArray();
    return rows.map(({ _id, sequence: _sequence, ...trade }) => trade);
  }

  async portfolio() {
    const [assets, rows] = await Promise.all([this.assets(), this.transactions()]);
    const byCode = new Map(assets.map(asset => [asset.code, asset]));
    // Retain valuation support for a previously tracked US equity if it is deactivated in the explorer.
    for (const row of rows) {
      if (row.asset && !byCode.has(row.asset)) {
        const stored = await this.db.mongo.collection<SymbolDocument>('symbols').findOne({ _id: row.asset });
        byCode.set(row.asset, { code: row.asset, name: stored?.name ?? row.asset, nameEn: stored?.name ?? row.asset,
          type: 'US_STOCK', category: 'STOCK', market: stored?.exchange ?? 'NYSE', currency: row.currency, exposure: [row.asset] });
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
    const inserted = await this.write('TRANSACTIONS_RECORDED', async session => {
      const reservation = await this.db.mongo.collection<SequenceDocument>('sequences').findOneAndUpdate(
        { _id: 'ledger' }, { $inc: { next: rows.length } }, { session, returnDocument: 'before' });
      if (!reservation) throw new Error('Ledger sequence is missing. Run db:migrate.');
      const collection = this.db.mongo.collection<TransactionDocument>('investment_transactions');
      const recordedAt = new Date().toISOString();
      const result = await collection.bulkWrite(rows.map((row, offset) => {
        const fingerprint = createHash('sha256').update(JSON.stringify(row)).digest('hex');
        const sequence = reservation.next + offset;
        const trade = {
          ...row, sequence, id: String(sequence), recordedAt,
          amount: new Decimal(row.amount).toFixed(8),
          units: row.units === null ? null : new Decimal(row.units).toFixed(8),
          fx: row.fx === null ? null : new Decimal(row.fx).toFixed(8),
        };
        return { updateOne: { filter: { _id: fingerprint }, update: { $setOnInsert: trade }, upsert: true } };
      }), { session });
      validateLedger(await this.transactions(session));
      return result.upsertedCount;
    });
    return { inserted, duplicates: input.length - inserted };
  }

  private async write(event: string, operation: (session: ClientSession) => Promise<number>): Promise<number> {
    const count = await this.db.transaction(async session => {
      // Serialize workspace writes so validation and duplicate detection see committed data.
      const lock = await this.db.mongo.collection<SequenceDocument>('sequences').updateOne({ _id: 'ledger' }, { $inc: { revision: 1 } }, { session });
      if (!lock.matchedCount) throw new Error('Investment sequence is missing. Run db:migrate.');
      const changed = await operation(session);
      if (changed) await this.db.mongo.collection('investment_audit').insertOne({
        event, count: changed, occurredAt: new Date(),
      }, { session });
      return changed;
    });
    if (count) this.logger.log({ event, count });
    return count;
  }
}
