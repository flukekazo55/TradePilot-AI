import { Injectable } from '@nestjs/common';
import type { WatchlistItem } from '@tradepilot/shared-types';
import { Database } from '../../persistence/database';
import { MarketDataService } from '../market-data/market-data.service';
import { StoredSymbol, SymbolsRepository } from '../symbols/symbols.repository';

@Injectable()
export class WatchlistService {
  constructor(private readonly db: Database, private readonly symbols: SymbolsRepository, private readonly marketData: MarketDataService) {}

  async list(): Promise<WatchlistItem[]> {
    const result = await this.db.pool.query<StoredSymbol & { notes: string }>(`SELECT s.id, s.ticker AS symbol, s.name, s.exchange, s.currency, s.active, w.notes
      FROM watchlist_items w JOIN symbols s ON s.id = w.symbol_id ORDER BY s.ticker`);
    return Promise.all(result.rows.map(({ notes, ...symbol }) => this.marketData.watchlistItem(symbol, notes)));
  }

  async put(ticker: string, notes?: string): Promise<WatchlistItem> {
    const symbol = await this.symbols.get(ticker);
    const result = await this.db.pool.query<{ notes: string }>(`INSERT INTO watchlist_items (symbol_id, notes) VALUES ($1, COALESCE($2, ''))
      ON CONFLICT (symbol_id) DO UPDATE SET notes = COALESCE($2, watchlist_items.notes), updated_at = now() RETURNING notes`, [symbol.id, notes ?? null]);
    return this.marketData.watchlistItem(symbol, result.rows[0].notes);
  }

  async remove(ticker: string): Promise<void> {
    const symbol = await this.symbols.get(ticker);
    await this.db.pool.query('DELETE FROM watchlist_items WHERE symbol_id = $1', [symbol.id]);
  }
}
