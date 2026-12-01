import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { LivePriceFeed } from '@tradepilot/shared-types';

function readBackendEnv(): NodeJS.ProcessEnv {
  if (process.env.TRADEPILOT_ORIGIN || process.env.VERCEL === '1') return {};
  let workspaceRoot = __dirname;
  while (!existsSync(resolve(workspaceRoot, 'pnpm-workspace.yaml'))) {
    const parent = dirname(workspaceRoot);
    if (parent === workspaceRoot) throw new Error('Cannot locate the TradePilot workspace');
    workspaceRoot = parent;
  }
  return loadEnv({ path: resolve(workspaceRoot, 'apps/api/.env'), processEnv: {} }).parsed ?? {};
}

const env = { ...readBackendEnv(), ...process.env };
const livePriceFeed = env.ALPACA_DATA_FEED || 'iex';
if (livePriceFeed !== 'iex' && livePriceFeed !== 'sip') throw new Error('ALPACA_DATA_FEED must be iex or sip');

const hostedOrigin = env.TRADEPILOT_ORIGIN || undefined;
if (hostedOrigin) {
  try {
    if (new URL(hostedOrigin).origin !== hostedOrigin || !hostedOrigin.startsWith('https://')) throw new Error();
  } catch {
    throw new Error('TRADEPILOT_ORIGIN must be an HTTPS origin without a path or trailing slash');
  }
}

export const config = {
  mongoUri: env.MONGODB_URI || undefined,
  mongoDatabase: env.MONGODB_DATABASE || 'tradepilot',
  testMongoUri: env.TEST_MONGODB_URI || undefined,
  legacyPostgresUrl: env.LEGACY_POSTGRES_URL || undefined,
  hostedOrigin,
  investmentAccessKey: env.INVESTMENT_ACCESS_KEY || undefined,
  port: Number(env.API_PORT || 3000),
  provider: env.MARKET_DATA_PROVIDER || 'fixture',
  fixtureMode: env.FIXTURE_MODE || 'none',
  fixtureNow: env.FIXTURE_NOW || undefined,
  livePrices: {
    feed: livePriceFeed as LivePriceFeed,
    key: env.ALPACA_API_KEY_ID,
    secret: env.ALPACA_API_SECRET_KEY,
  },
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

if (config.investmentAccessKey && !/^[a-f0-9]{64}$/.test(config.investmentAccessKey)) {
  throw new Error('INVESTMENT_ACCESS_KEY must be a 64-character lowercase hex key');
}
