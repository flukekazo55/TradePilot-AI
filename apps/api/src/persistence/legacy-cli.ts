import { Pool } from 'pg';
import { config } from '../config';
import { Database } from './database';
import { importPostgres } from './legacy-import';

async function main(): Promise<void> {
  const url = config.legacyPostgresUrl;
  if (!url || !/^postgres(?:ql)?:\/\//.test(url)) throw new Error('Set LEGACY_POSTGRES_URL to the previous PostgreSQL database.');
  const target = new Database();
  const source = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 5000 });
  try {
    await importPostgres(source, target);
    console.log('Copied the PostgreSQL workspace to MongoDB.');
  } finally {
    await Promise.all([source.end(), target.onApplicationShutdown()]);
  }
}

void main().catch(() => {
  console.error('Import failed. Check both connections and use a fresh MongoDB workspace with db:migrate applied.');
  process.exitCode = 1;
});
