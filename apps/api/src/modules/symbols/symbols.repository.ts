import { Injectable } from '@nestjs/common';
import type { FeaturedSymbol, SymbolInfo } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { Database } from '../../persistence/database';
import type { SymbolDocument } from '../../persistence/documents';
import { FEATURED_SYMBOLS } from './featured-symbols';

function symbolInfo({ _id, ...symbol }: SymbolDocument): SymbolInfo {
  return { symbol: _id, ...symbol };
}

@Injectable()
export class SymbolsRepository {
  constructor(private readonly db: Database) {}

  async featured(): Promise<FeaturedSymbol[]> {
    const rows = await this.db.mongo.collection<SymbolDocument>('symbols')
      .find({ active: true, _id: { $in: FEATURED_SYMBOLS.map(item => item.symbol) } }).toArray();
    const supported = new Map(rows.map(row => [row._id, symbolInfo(row)]));
    return FEATURED_SYMBOLS.flatMap(profile => {
      const symbol = supported.get(profile.symbol);
      return symbol ? [{ ...symbol, ...profile }] : [];
    });
  }

  async search(query: string): Promise<SymbolInfo[]> {
    const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(escaped, 'i');
    const rows = await this.db.mongo.collection<SymbolDocument>('symbols')
      .find({ active: true, $or: [{ _id: match }, { name: match }] }).sort({ _id: 1 }).limit(50).toArray();
    return rows.map(symbolInfo);
  }

  async get(symbol: string): Promise<SymbolInfo> {
    const row = await this.db.mongo.collection<SymbolDocument>('symbols').findOne({ _id: symbol, active: true });
    if (!row) throw new ApiException(404, 'SYMBOL_NOT_FOUND', `Symbol ${symbol} is not supported. Choose one from the symbol picker.`);
    return symbolInfo(row);
  }
}
