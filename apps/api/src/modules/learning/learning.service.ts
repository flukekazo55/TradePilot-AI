import { Injectable } from '@nestjs/common';
import type { PracticeRequest, PracticeResponse, PracticeTrade } from '@tradepilot/shared-types';
import type { PoolClient } from 'pg';
import Decimal from 'decimal.js';
import { ApiException } from '../../common/api-error';
import { Database } from '../../persistence/database';
import { advancePractice, PracticeAccount, practiceView } from './practice.engine';

const ACCOUNT_COLUMNS = 'revision, day_index AS "dayIndex", cash::text, entry_price::text AS "entryPrice", realized_pnl::text AS "realizedPnl"';

@Injectable()
export class LearningService {
  constructor(private readonly db: Database) {}

  private async read(client: PoolClient, account: PracticeAccount): Promise<PracticeResponse> {
    const rows = await client.query<PracticeTrade>(`SELECT id::text, action, day_index + 1 AS day, price::text, realized_pnl::text AS "realizedPnl"
      FROM learning_practice_trades WHERE account_id = 1 ORDER BY id DESC LIMIT 20`);
    const trades = rows.rows.map(trade => ({
      ...trade, price: new Decimal(trade.price).toFixed(2),
      realizedPnl: trade.realizedPnl === null ? null : new Decimal(trade.realizedPnl).toFixed(2),
    }));
    return practiceView(account, trades);
  }

  async get(): Promise<PracticeResponse> {
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const row = await client.query<PracticeAccount>(`SELECT ${ACCOUNT_COLUMNS} FROM learning_practice_accounts WHERE id = 1`);
      if (!row.rows[0]) throw new Error('Practice account is missing; apply migrations');
      const view = await this.read(client, row.rows[0]);
      await client.query('COMMIT');
      return view;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }

  async act(request: PracticeRequest): Promise<PracticeResponse> {
    const client = await this.db.pool.connect();
    try {
      await client.query('BEGIN');
      const row = await client.query<PracticeAccount>(`SELECT ${ACCOUNT_COLUMNS} FROM learning_practice_accounts WHERE id = 1 FOR UPDATE`);
      const current = row.rows[0];
      if (!current) throw new Error('Practice account is missing; apply migrations');
      if (current.revision !== request.expectedRevision) {
        throw new ApiException(409, 'PRACTICE_STATE_CHANGED', 'This practice changed in another tab. Reload it before choosing your next action.');
      }
      const result = advancePractice(current, request.action);
      const next = result.account;
      await client.query(`UPDATE learning_practice_accounts SET revision = $1, day_index = $2, cash = $3,
        entry_price = $4, realized_pnl = $5, updated_at = now() WHERE id = 1`,
      [next.revision, next.dayIndex, next.cash, next.entryPrice, next.realizedPnl]);
      if (request.action === 'RESET') await client.query('DELETE FROM learning_practice_trades WHERE account_id = 1');
      if (result.fill) {
        const fill = result.fill;
        await client.query(`INSERT INTO learning_practice_trades (account_id, action, day_index, price, realized_pnl)
          VALUES (1, $1, $2, $3, $4)`, [fill.action, fill.dayIndex, fill.price, fill.realizedPnl]);
      }
      const view = await this.read(client, next);
      await client.query('COMMIT');
      return view;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
}
