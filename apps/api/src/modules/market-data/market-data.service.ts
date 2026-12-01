import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ApiError, BarsResponse, Freshness, SyncResponse, SymbolInfo, WatchlistItem } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { Clock } from '../../common/clock';
import type { DateRangeDto } from '../../common/request.dto';
import { SymbolsRepository } from '../symbols/symbols.repository';
import { ExchangeCalendar } from './exchange-calendar';
import { fetchWithRetry, MARKET_DATA_PROVIDER, MarketDataProvider, validateBatch } from './market-data.provider';
import { MarketDataRepository } from './market-data.repository';

@Injectable()
export class MarketDataService {
  private readonly logger = new Logger(MarketDataService.name);
  constructor(
    private readonly symbols: SymbolsRepository,
    private readonly repository: MarketDataRepository,
    private readonly calendar: ExchangeCalendar,
    private readonly clock: Clock,
    @Inject(MARKET_DATA_PROVIDER) private readonly provider: MarketDataProvider,
  ) {}

  async freshness(ticker: string, now = this.clock.now()): Promise<Freshness> {
    const summary = await this.repository.summary(ticker, this.provider.series);
    return this.calendar.freshness(summary.latest, summary.ingestedAt, now);
  }

  async watchlistItem(symbol: SymbolInfo, notes: string): Promise<WatchlistItem> {
    const [freshness, lastSync] = await Promise.all([this.freshness(symbol.symbol), this.repository.lastSync(symbol.symbol, this.provider.series)]);
    return { symbol, notes, series: this.provider.series, freshness, lastSync };
  }

  async bars(ticker: string, input: DateRangeDto): Promise<BarsResponse> {
    const now = this.clock.now();
    const range = this.calendar.range(input, now);
    const symbol = await this.symbols.get(ticker);
    const [bars, freshness, lastSync] = await Promise.all([
      this.repository.bars(symbol.symbol, this.provider.series, range), this.freshness(symbol.symbol, now),
      this.repository.lastSync(symbol.symbol, this.provider.series),
    ]);
    const dates = new Set(bars.map(bar => bar.sessionDate));
    const gaps = this.calendar.sessions(range.from, range.to, now).filter(date => !dates.has(date));
    return { ...range, symbol, series: this.provider.series, bars, gaps, freshness, lastSync };
  }

  async sync(ticker: string, input: DateRangeDto): Promise<SyncResponse> {
    const now = this.clock.now();
    const range = this.calendar.range(input, now);
    const symbol = await this.symbols.get(ticker);
    const series = this.provider.series;
    const owner = await this.repository.acquire(ticker);
    try {
      await this.repository.start(ticker, series, range, owner);
      const batch = await fetchWithRetry(this.provider, symbol, range, now);
      validateBatch(batch, series, range, this.calendar, now);
      const dataTimestamp = batch.bars.reduce<string | null>((latest, bar) => !latest || bar.barTime > latest ? bar.barTime : latest, null);
      const run = await this.repository.finish(ticker, series, owner, batch.bars, this.clock.now(), dataTimestamp);
      return { symbol: ticker, series, run, freshness: await this.freshness(ticker) };
    } catch (error) {
      const body: ApiError = error instanceof ApiException ? error.getResponse() as ApiError :
        { code: 'PROVIDER_UNAVAILABLE', message: 'Sync failed. Existing bars were preserved. Retry the sync.' };
      await this.repository.fail(owner, body);
      if (error instanceof ApiException) throw error;
      this.logger.error('Sync failed');
      throw new ApiException(503, body.code, body.message);
    } finally {
      try { await this.repository.release(ticker, owner); }
      catch { this.logger.warn('Could not release the sync lease. It will expire automatically.'); }
    }
  }
}
