import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

let workspaceRoot = __dirname;
while (!existsSync(resolve(workspaceRoot, 'pnpm-workspace.yaml'))) {
  const parent = dirname(workspaceRoot);
  if (parent === workspaceRoot) throw new Error('Cannot locate the TradePilot workspace');
  workspaceRoot = parent;
}
loadEnv({ path: resolve(workspaceRoot, '.env') });

export const config = {
  databaseUrl: process.env.DATABASE_URL,
  port: Number(process.env.API_PORT || 3000),
  provider: process.env.MARKET_DATA_PROVIDER || 'fixture',
  fixtureMode: process.env.FIXTURE_MODE || 'none',
  fixtureNow: process.env.FIXTURE_NOW || undefined,
};

if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  throw new Error('API_PORT must be a valid port');
}
if (config.provider !== 'fixture') throw new Error('Only the fixture provider is enabled in Phase 1');
if (!['none', 'unavailable', 'rate-limited', 'invalid', 'gaps'].includes(config.fixtureMode)) {
  throw new Error('Unsupported FIXTURE_MODE');
}
if (config.fixtureNow && !Number.isFinite(Date.parse(config.fixtureNow))) {
  throw new Error('FIXTURE_NOW must be an ISO timestamp');
}
