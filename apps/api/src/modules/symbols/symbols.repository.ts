import { Injectable } from '@nestjs/common';
import type { FeaturedSymbol, SymbolInfo } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { Database } from '../../persistence/database';
import { FEATURED_SYMBOLS } from './featured-symbols';

export interface StoredSymbol extends SymbolInfo { id: number }
export const SYMBOL_COLUMNS = 'id, ticker AS symbol, name, exchange, currency, active';

@Injectable()
export class SymbolsRepository {
  constructor(private readonly db: Database) {}

  async featured(): Promise<FeaturedSymbol[]> {
    const result = await this.db.pool.query<SymbolInfo>(`SELECT ticker AS symbol, name, exchange, currency, active
      FROM symbols WHERE active = TRUE AND ticker = ANY($1::text[])`, [FEATURED_SYMBOLS.map(item => item.symbol)]);
    const supported = new Map(result.rows.map(symbol => [symbol.symbol, symbol]));
    return FEATURED_SYMBOLS.flatMap(profile => {
      const symbol = supported.get(profile.symbol);
      return symbol ? [{ ...symbol, ...profile }] : [];
    });
  }

  async search(query: string): Promise<SymbolInfo[]> {
    const result = await this.db.pool.query<StoredSymbol>(`SELECT ${SYMBOL_COLUMNS} FROM symbols
      WHERE active = TRUE AND (strpos(lower(ticker), lower($1)) > 0 OR strpos(lower(name), lower($1)) > 0)
      ORDER BY ticker LIMIT 50`, [query.trim()]);
    return result.rows.map(({ id: _id, ...symbol }) => symbol);
  }

  async get(symbol: string): Promise<StoredSymbol> {
    const result = await this.db.pool.query<StoredSymbol>(`SELECT ${SYMBOL_COLUMNS} FROM symbols WHERE ticker = $1 AND active = TRUE`, [symbol]);
    if (!result.rows[0]) throw new ApiException(404, 'SYMBOL_NOT_FOUND', `Symbol ${symbol} is not supported. Choose one from the symbol picker.`);
    return result.rows[0];
  }
}
