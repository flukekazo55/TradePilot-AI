import { test, expect, type Page } from '@playwright/test';

function watchedItem(page: Page, symbol: string) {
  return page.getByRole('list', { name: 'Watched symbols', exact: true }).getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: symbol, exact: true }) });
}

async function addCompany(page: Page, symbol = 'AAPL') {
  await page.getByRole('button', { name: 'Add symbol', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search symbols' }).fill(symbol);
  await page.getByRole('button', { name: `Add ${symbol} and sync`, exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const item = watchedItem(page, symbol);
  await expect(item).toContainText('Up to date');
  return item;
}

test.beforeEach(async ({ request }) => {
  // These records live only in the uniquely owned E2E schema, never the app database.
  await Promise.all(['AAPL', 'NVDA', 'AMZN', 'KO', 'JPM'].map(symbol => request.delete(`/api/watchlist/${symbol}`)));
});

test('add and automatically sync, save notes, inspect the chart and retain history after removal', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/watchlist');
  await expect(page.getByRole('heading', { name: 'Watchlist', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Good research starts with a watchlist.' })).toBeVisible();
  const item = await addCompany(page);
  await expect(item).toContainText('Nov 19, 2026');
  await item.getByText('Notes & options', { exact: true }).click();
  await item.getByRole('textbox', { name: 'Notes for AAPL' }).fill('Watch the daily trend');
  await item.getByRole('button', { name: 'Save notes' }).click();
  await expect(page.getByText('Notes saved for AAPL.', { exact: true })).toBeVisible();
  await item.getByText('Notes & options', { exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('watchlist.png'), fullPage: true });
  await item.getByRole('link', { name: 'Open AAPL chart' }).click();
  await expect(page).toHaveURL(/\/symbols\/AAPL$/);
  const chart = page.getByRole('img', { name: 'Daily candlestick and volume chart for AAPL' });
  await expect(chart).toBeVisible();
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(page.getByLabel('Series provenance and freshness')).not.toBeVisible();
  await page.getByText('Data details', { exact: true }).click();
  await expect(page.getByLabel('Series provenance and freshness')).toContainText('fixture / synthetic');
  await expect(page.getByLabel('Series provenance and freshness')).toContainText('2026-11-19');
  await page.getByText('Data details', { exact: true }).click();
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  await page.getByLabel('From', { exact: true }).fill('2026-11-02');
  await page.getByLabel('To', { exact: true }).fill('2026-11-19');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByText('2026-11-02 to 2026-11-19', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  await page.getByRole('button', { name: 'Sync latest', exact: true }).first().click();
  await expect(page.getByText(/Updated \d+ completed daily sessions/)).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('symbol-detail.png'), fullPage: true });
  await page.getByText('Daily OHLCV data', { exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Volume' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Watchlist' }).click();
  await item.getByText('Notes & options', { exact: true }).click();
  await expect(item.getByRole('textbox', { name: 'Notes for AAPL' })).toHaveValue('Watch the daily trend');
  await item.getByRole('button', { name: 'Remove AAPL' }).click();
  await item.getByRole('button', { name: 'Confirm removal' }).click();
  await expect(item).toHaveCount(0);
  await page.goto('/symbols/AAPL');
  await expect(chart).toBeVisible();
  expect(errors).toEqual([]);
});

test('failed range sync keeps the chart and retries the same requested range', async ({ page, request }, testInfo) => {
  const symbol = testInfo.project.name === 'chromium' ? 'META' : 'AMD';
  await request.post(`/api/market-data/${symbol}/sync`, { data: {} });
  await page.goto(`/symbols/${symbol}`);
  const chart = page.getByRole('img', { name: `Daily candlestick and volume chart for ${symbol}` });
  await expect(chart).toBeVisible();
  await page.getByRole('button', { name: '6M', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Load this range', exact: true })).toBeVisible();
  const count = await chart.locator('.candle-body').count();
  const ranges: unknown[] = [];
  await page.route(`**/api/market-data/${symbol}/sync`, route => {
    ranges.push(route.request().postDataJSON());
    if (ranges.length > 1) return route.continue();
    return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'PROVIDER_UNAVAILABLE', message: 'Fixture provider failed for this test.' }) });
  });
  await page.getByRole('button', { name: 'Load this range', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('PROVIDER_UNAVAILABLE');
  await expect(chart).toBeVisible();
  await expect(chart.locator('.candle-body')).toHaveCount(count);
  await page.getByRole('button', { name: 'Retry sync', exact: true }).click();
  await expect(page.getByText(/Updated \d+ completed daily sessions/)).toBeVisible();
  expect(ranges).toHaveLength(2);
  expect(ranges[1]).toEqual(ranges[0]);
  expect(ranges[0]).toEqual({ from: '2026-05-23', to: '2026-11-19' });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '6M', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/missing completed sessions in this range/)).toHaveCount(0);
});

test('empty and failed loading states expose the next useful action', async ({ page }) => {
  await page.route('**/api/market-data/MSFT/bars**', route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable for this test.' }),
  }));
  await page.goto('/symbols/MSFT');
  await expect(page.getByRole('alert')).toContainText('DATABASE_UNAVAILABLE');
  await page.unroute('**/api/market-data/MSFT/bars**');
  await page.getByRole('button', { name: 'Retry loading' }).click();
  await expect(page.getByRole('heading', { name: 'No prices in this range' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load this range', exact: true })).toBeVisible();
  await expect(page.getByText(/missing completed sessions in this range/)).toBeVisible();
});

test('new searches keep loading when an earlier request is cancelled', async ({ page }) => {
  await page.goto('/watchlist');
  await page.getByRole('button', { name: 'Add symbol', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add MSFT and sync', exact: true })).toBeVisible();
  await page.route('**/api/symbols?query=*', async route => {
    await new Promise(resolve => setTimeout(resolve, 800));
    await route.continue();
  });
  const search = page.getByRole('searchbox', { name: 'Search symbols' });
  const first = page.waitForRequest(request => request.url().includes('/api/symbols?query=AAPL'));
  await search.fill('AAPL');
  await first;
  const second = page.waitForRequest(request => request.url().includes('/api/symbols?query=MSFT'));
  await search.fill('MSFT');
  await second;
  await expect(page.getByText('Searching symbols…', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add MSFT and sync', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add AAPL and sync', exact: true })).toHaveCount(0);
});

test('the symbol dialog focuses search, contains keyboard focus, and closes with Escape', async ({ page }) => {
  await page.goto('/watchlist');
  const trigger = page.getByRole('button', { name: 'Add symbol', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Add a company' });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search symbols' })).toBeFocused();
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('adding survives a sync failure and offers retry without a duplicate company', async ({ page }, testInfo) => {
  const symbol = testInfo.project.name === 'chromium' ? 'NVDA' : 'AMZN';
  await page.route(`**/api/market-data/${symbol}/sync`, route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'PROVIDER_UNAVAILABLE', message: 'Try syncing again.' }),
  }));
  await page.goto('/watchlist');
  await page.getByRole('button', { name: 'Add symbol', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search symbols' }).fill(symbol);
  await page.getByRole('button', { name: `Add ${symbol} and sync`, exact: true }).click();
  const item = watchedItem(page, symbol);
  await expect(item).toBeVisible();
  await expect(item.getByRole('alert')).toContainText('PROVIDER_UNAVAILABLE');
  await expect(item).toHaveCount(1);
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.unroute(`**/api/market-data/${symbol}/sync`);
  await item.getByRole('button', { name: 'Retry sync', exact: true }).click();
  await expect(item).toContainText('Up to date');
  await expect(item.getByRole('alert')).toHaveCount(0);
  await expect(item).toHaveCount(1);
});

test('unsaved notes survive refresh and a failed save retries saving the draft', async ({ page, request }) => {
  await page.goto('/watchlist');
  const item = await addCompany(page);
  await item.getByText('Notes & options', { exact: true }).click();
  const notes = item.getByRole('textbox', { name: 'Notes for AAPL' });
  await notes.fill('Keep this unsaved research note');
  const refreshed = page.waitForResponse(response => response.url().endsWith('/api/watchlist') && response.request().method() === 'GET');
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await refreshed;
  await expect(notes).toHaveValue('Keep this unsaved research note');
  await expect(item.getByText('Unsaved changes', { exact: true })).toBeVisible();
  await page.route('**/api/watchlist/AAPL', route => route.request().method() === 'PUT'
    ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'DATABASE_UNAVAILABLE', message: 'Notes could not be saved.' }) })
    : route.continue());
  await item.getByRole('button', { name: 'Save notes', exact: true }).click();
  await expect(item.getByRole('button', { name: 'Retry save', exact: true })).toBeVisible();
  await expect(notes).toHaveValue('Keep this unsaved research note');
  await page.unroute('**/api/watchlist/AAPL');
  await item.getByRole('button', { name: 'Retry save', exact: true }).click();
  await expect(page.getByText('Notes saved for AAPL.', { exact: true })).toBeVisible();
  await expect(item.getByText('Unsaved changes', { exact: true })).toHaveCount(0);
  const stored = await (await request.get('/api/watchlist')).json();
  expect(stored.find((row: { symbol: { symbol: string } }) => row.symbol.symbol === 'AAPL').notes).toBe('Keep this unsaved research note');
});

test('quick periods, custom validation, keyboard inspection and a complete chart at phone width', async ({ page, request }) => {
  await request.post('/api/market-data/AAPL/sync', { data: {} });
  await page.goto('/symbols/AAPL');
  await page.getByRole('button', { name: '1M', exact: true }).click();
  await expect(page.getByText('2026-10-20 to 2026-11-19', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: '1M', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  await page.getByLabel('From', { exact: true }).fill('2026-11-19');
  await page.getByLabel('To', { exact: true }).fill('2026-11-02');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByRole('alert')).toContainText('start date must be on or before');
  await expect(page.getByText('2026-10-20 to 2026-11-19', { exact: false })).toBeVisible();
  await page.getByLabel('From', { exact: true }).fill('2026-11-02');
  await page.getByLabel('To', { exact: true }).fill('2026-11-19');
  await page.getByRole('button', { name: 'Apply range' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  const chart = page.getByRole('img', { name: 'Daily candlestick and volume chart for AAPL' });
  await chart.focus();
  await chart.press('Home');
  await expect(page.getByRole('group', { name: 'Selected candle' })).toContainText('Nov 2, 2026');
  await chart.press('End');
  await expect(page.getByRole('group', { name: 'Selected candle' })).toContainText('Nov 19, 2026');
  await chart.press('ArrowLeft');
  await expect(page.getByRole('group', { name: 'Selected candle' })).toContainText('Nov 18, 2026');
  await page.setViewportSize({ width: 320, height: 800 });
  await expect.poll(async () => chart.evaluate(element => Math.abs(element.getBoundingClientRect().width - (element as SVGSVGElement).viewBox.baseVal.width))).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const bounds = await chart.boundingBox();
  const lastCandle = await chart.locator('.candle-body').last().boundingBox();
  expect(bounds).not.toBeNull();
  expect(lastCandle!.x + lastCandle!.width).toBeLessThanOrEqual(bounds!.x + bounds!.width);
});

test('stale data explains the next step and syncing latest restores freshness', async ({ page, request }, testInfo) => {
  const symbol = testInfo.project.name === 'chromium' ? 'KO' : 'JPM';
  await request.post(`/api/market-data/${symbol}/sync`, { data: { from: '2026-11-16', to: '2026-11-18' } });
  await page.goto(`/symbols/${symbol}`);
  await expect(page.getByText('Stale data', { exact: true })).toBeVisible();
  await expect(page.getByText('A newer session is available', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sync latest', exact: true }).first().click();
  await expect(page.getByText('Up to date', { exact: true })).toBeVisible();
  await expect(page.getByText('A newer session is available', { exact: true })).toHaveCount(0);
});
