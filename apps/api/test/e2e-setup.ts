import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { migrate, seed } from '../src/persistence/migrate';

export default async function setup(): Promise<() => Promise<void>> {
  const schema = process.env.E2E_SCHEMA;
  const databaseUrl = process.env.E2E_DATABASE_URL;
  assert.ok(schema && /^e2e_\d+_\d+$/.test(schema));
  assert.ok(databaseUrl && new URL(databaseUrl).pathname.endsWith('_test'));
  const adminUrl = new URL(databaseUrl);
  adminUrl.searchParams.delete('options');
  const admin = new Pool({ connectionString: adminUrl.toString() });
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await migrate(pool, resolve(__dirname, '../migrations'));
    await seed(pool);
  } catch (error) {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
    throw error;
  } finally { await pool.end(); }
  return async () => {
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  };
}
