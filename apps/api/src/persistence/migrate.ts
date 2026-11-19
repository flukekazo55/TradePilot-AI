import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool } from 'pg';

export async function migrate(pool: Pool, directory = resolve(process.cwd(), 'migrations')): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(19840217)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations
      (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const files = (await readdir(directory)).filter(file => /^\d+.*\.sql$/.test(file)).sort();
    for (const file of files) {
      const sql = await readFile(resolve(directory, file), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const existing = await client.query<{ checksum: string }>('SELECT checksum FROM schema_migrations WHERE name = $1', [file]);
      if (existing.rows[0]) {
        if (existing.rows[0].checksum !== checksum) throw new Error(`Applied migration changed: ${file}`);
        continue;
      }
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [file, checksum]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export async function seed(pool: Pool): Promise<void> {
  const symbols = [
    ['AAPL', 'Apple Inc.', 'NASDAQ'], ['MSFT', 'Microsoft Corporation', 'NASDAQ'],
    ['NVDA', 'NVIDIA Corporation', 'NASDAQ'], ['AMZN', 'Amazon.com Inc.', 'NASDAQ'],
    ['GOOGL', 'Alphabet Inc. Class A', 'NASDAQ'], ['META', 'Meta Platforms Inc.', 'NASDAQ'],
    ['TSLA', 'Tesla Inc.', 'NASDAQ'], ['AMD', 'Advanced Micro Devices Inc.', 'NASDAQ'],
    ['JPM', 'JPMorgan Chase & Co.', 'NYSE'], ['KO', 'The Coca-Cola Company', 'NYSE'],
    ['DIS', 'The Walt Disney Company', 'NYSE'], ['XOM', 'Exxon Mobil Corporation', 'NYSE'],
    ['F', 'Ford Motor Company', 'NYSE'], ['GM', 'General Motors Company', 'NASDAQ'],
    ['TM', 'Toyota Motor Corporation (ADR)', 'NYSE'],
  ];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [ticker, name, exchange] of symbols) {
      await client.query(`INSERT INTO symbols (ticker, name, exchange) VALUES ($1, $2, $3)
        ON CONFLICT (ticker) DO UPDATE SET name = EXCLUDED.name, exchange = EXCLUDED.exchange`, [ticker, name, exchange]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
