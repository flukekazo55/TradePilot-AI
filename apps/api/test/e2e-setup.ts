import assert from 'node:assert/strict';
import { Database } from '../src/persistence/database';
import { migrate, seed } from '../src/persistence/migrate';
import { config } from '../src/config';

export default async function setup() {
  const uri = config.testMongoUri;
  const name = process.env.E2E_MONGODB_DATABASE;
  assert.ok(uri && name && /^tradepilot_test_[0-9a-f]{24}$/.test(name) && name !== config.mongoDatabase);
  const db = new Database(uri, name);
  async function cleanup() {
    try { await db.mongo.dropDatabase(); }
    finally { await db.onApplicationShutdown(); }
  }
  try {
    await migrate(db.mongo);
    await seed(db.mongo);
  } catch (error) {
    await cleanup();
    throw error;
  }
  return cleanup;
}
