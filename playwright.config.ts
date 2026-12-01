import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';
import { config as appConfig } from './apps/api/src/config';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must identify a separate database ending in _test');
if (new URL(testUrl).pathname === new URL(appConfig.databaseUrl || testUrl).pathname) throw new Error('Test and application databases must differ');
const schema = `e2e_${process.pid}_${Date.now()}`;
const isolatedUrl = new URL(testUrl);
isolatedUrl.searchParams.set('options', `-c search_path=${schema}`);
const investmentKey = process.env.E2E_INVESTMENT_ACCESS_KEY || randomBytes(32).toString('hex');
process.env.E2E_INVESTMENT_ACCESS_KEY = investmentKey;
process.env.E2E_SCHEMA = schema;
process.env.E2E_DATABASE_URL = isolatedUrl.toString();
const webHost = process.env.E2E_WEB_IPV6 === '1' ? '::1' : '127.0.0.1';
const webUrl = webHost === '::1' ? 'http://[::1]:4200' : 'http://127.0.0.1:4200';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  globalSetup: './apps/api/test/e2e-setup.ts',
  reporter: 'list',
  use: { baseURL: webUrl, trace: 'retain-on-failure', timezoneId: 'Asia/Bangkok' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
  ],
  webServer: [
    {
      command: 'corepack pnpm --filter @tradepilot/api start',
      url: 'http://127.0.0.1:3100/api/docs-json',
      env: { DATABASE_URL: isolatedUrl.toString(), INVESTMENT_ACCESS_KEY: investmentKey, API_PORT: '3100', FIXTURE_NOW: '2026-11-19T22:00:00Z', FIXTURE_MODE: 'none', ALPACA_DATA_FEED: 'iex', ALPACA_API_KEY_ID: '', ALPACA_API_SECRET_KEY: '' },
      timeout: 30000,
      reuseExistingServer: false,
    },
    {
      command: `corepack pnpm --filter @tradepilot/web exec ng serve --host ${webHost}`,
      url: webUrl,
      env: { API_PORT: '3100', CI: 'true' },
      timeout: 60000,
      reuseExistingServer: false,
    },
  ],
});
