import { Injectable } from '@nestjs/common';
import type { WatchlistItem } from '@tradepilot/shared-types';
import { Database } from '../../persistence/database';
import type { SymbolDocument, WatchDocument } from '../../persistence/documents';
import { MarketDataService } from '../market-data/market-data.service';
import { SymbolsRepository } from '../symbols/symbols.repository';

@Injectable()
export class WatchlistService {
  constructor(private readonly db: Database, private readonly symbols: SymbolsRepository, private readonly marketData: MarketDataService) {}

  async list(): Promise<WatchlistItem[]> {
    const watched = await this.db.mongo.collection<WatchDocument>('watchlist_items').find().sort({ _id: 1 }).toArray();
    const symbols = await this.db.mongo.collection<SymbolDocument>('symbols').find({ _id: { $in: watched.map(row => row._id) } }).toArray();
    const byTicker = new Map(symbols.map(({ _id, ...fields }) => [_id, { symbol: _id, ...fields }]));
    return Promise.all(watched.flatMap(item => {
      const symbol = byTicker.get(item._id);
      return symbol ? [this.marketData.watchlistItem(symbol, item.notes)] : [];
    }));
  }

  async put(ticker: string, notes?: string): Promise<WatchlistItem> {
    const symbol = await this.symbols.get(ticker);
    const collection = this.db.mongo.collection<WatchDocument>('watchlist_items');
    const updatedAt = new Date();
    const update = notes === undefined ? { $set: { updatedAt }, $setOnInsert: { notes: '' } } : { $set: { updatedAt, notes } };
    const item = await collection.findOneAndUpdate({ _id: ticker }, update, { upsert: true, returnDocument: 'after' });
    if (!item) throw new Error('Watchlist item is missing after update');
    return this.marketData.watchlistItem(symbol, item.notes);
  }

  async remove(ticker: string): Promise<void> {
    await this.symbols.get(ticker);
    await this.db.mongo.collection<WatchDocument>('watchlist_items').deleteOne({ _id: ticker });
  }
}
