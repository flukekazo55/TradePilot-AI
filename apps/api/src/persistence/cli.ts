import { Pool } from 'pg';
import { config } from '../config';
import { migrate, seed } from './migrate';

async function main(): Promise<void> {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is required. Run corepack pnpm db:init for local setup.');
  const pool = new Pool({ connectionString: config.databaseUrl, connectionTimeoutMillis: 3000 });
  try {
    const command = process.argv[2];
    if (command === 'migrate') await migrate(pool);
    else if (command === 'seed') await seed(pool);
    else throw new Error('Expected migrate or seed');
    console.log(`${command} complete`);
  } finally { await pool.end(); }
}
void main().catch(error => { console.error(error instanceof Error ? error.message : 'Database command failed'); process.exitCode = 1; });
