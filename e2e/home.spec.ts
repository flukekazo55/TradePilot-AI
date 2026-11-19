import { test, expect, type Page } from '@playwright/test';

const company = (page: Page, symbol: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name: symbol, exact: true }) });
const chooseCars = (page: Page) => page.getByRole('button', { name: /ยานยนต์ \(Automotive\)/ }).click();

test.beforeEach(async ({ request }) => {
  // Only the uniquely owned test schema is used by these API requests.
  for (const symbol of ['F', 'TM']) await request.delete(`/api/watchlist/${symbol}`);
});
test.afterEach(async ({ request }) => {
  for (const symbol of ['F', 'TM']) await request.delete(`/api/watchlist/${symbol}`);
});

test('home introduces familiar tech and automotive companies with sources and a beginner route', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page).toHaveTitle('หน้าแรก · TradePilot AI');
  await expect(page.getByRole('heading', { name: 'รู้จักหุ้น ผ่านบริษัทที่คุ้นเคย' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(4);
  for (const symbol of ['AAPL', 'MSFT', 'NVDA', 'AMD']) await expect(company(page, symbol)).toBeVisible();
  await expect(company(page, 'AAPL')).toContainText('iPhone');
  await expect(company(page, 'AAPL')).toContainText('ตรวจข้อมูล 19/11/2026');
  await expect(page.getByText(/กราฟในแอปยังใช้ราคาจำลอง/)).toBeVisible();
  await expect(company(page, 'NVDA').getByRole('link', { name: /ข้อมูลจากบริษัท/ })).toHaveAttribute('href', 'https://investor.nvidia.com/');
  await page.screenshot({ path: testInfo.outputPath('home-tech.png'), fullPage: true });
  await chooseCars(page);
  for (const symbol of ['TSLA', 'F', 'GM', 'TM']) await expect(company(page, symbol)).toBeVisible();
  await expect(company(page, 'TM')).toContainText('ADR');
  await expect(company(page, 'TM')).toContainText('7203');
  await expect(company(page, 'GM')).toContainText('NASDAQ');
  await page.screenshot({ path: testInfo.outputPath('home-automotive.png'), fullPage: true });
  await page.setViewportSize({ width: 320, height: 760 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'หน้าแรก', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'เริ่มเรียนและฝึกเทรด →' }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole('heading', { name: 'ไม่รู้เรื่องหุ้น ก็เริ่มเข้าใจได้' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('following an automotive company loads a saved fixture chart without symbol search', async ({ page, request }) => {
  await page.goto('/home');
  await chooseCars(page);
  const ford = company(page, 'F');
  await ford.getByRole('button', { name: 'ติดตามหุ้นนี้ F', exact: true }).click();
  await expect(ford.getByRole('button', { name: 'ติดตามแล้ว F', exact: true })).toHaveAttribute('aria-disabled', 'true');
  const items = await (await request.get('/api/watchlist')).json();
  expect(items.find((item: { symbol: { symbol: string } }) => item.symbol.symbol === 'F').freshness.status).toBe('FRESH');
  await page.reload();
  await chooseCars(page);
  await expect(ford.getByRole('button', { name: 'ติดตามแล้ว F', exact: true })).toBeVisible();
  await ford.getByRole('link', { name: 'ดูกราฟจำลอง →' }).click();
  await expect(page).toHaveURL(/\/symbols\/F$/);
  await expect(page.getByRole('heading', { name: 'F', exact: true })).toBeVisible();
  await expect(page.locator('.candle-body').first()).toBeVisible();
  await page.getByRole('link', { name: 'TradePilot AI home', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test('a failed automatic sync keeps the followed company and retries without overwriting notes', async ({ page, request }) => {
  let putCount = 0;
  let syncCount = 0;
  await page.route('**/api/watchlist/F', route => {
    if (route.request().method() === 'PUT') putCount++;
    return route.continue();
  });
  await page.route('**/api/market-data/F/sync', route => {
    if (++syncCount > 1) return route.continue();
    return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'PROVIDER_UNAVAILABLE', message: 'Fixture provider failed for this test.' }) });
  });
  await page.goto('/home');
  await chooseCars(page);
  const ford = company(page, 'F');
  await ford.getByRole('button', { name: 'ติดตามหุ้นนี้ F', exact: true }).click();
  await expect(ford.getByRole('alert')).toContainText('เพิ่มเข้า Watchlist แล้ว');
  await request.put('/api/watchlist/F', { data: { notes: 'Keep my Ford research' } });
  await ford.getByRole('button', { name: 'โหลดกราฟจำลอง F', exact: true }).click();
  await expect(ford.getByRole('button', { name: 'ติดตามแล้ว F', exact: true })).toBeVisible();
  expect(putCount).toBe(1);
  expect(syncCount).toBe(2);
  const items = await (await request.get('/api/watchlist')).json();
  expect(items.find((item: { symbol: { symbol: string } }) => item.symbol.symbol === 'F').notes).toBe('Keep my Ford research');
});

test('loading and API failures recover without fabricated company cards or follow state', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/symbols/featured', async route => {
    await gate;
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable for this test.' }) });
  });
  await page.goto('/home', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('status').filter({ hasText: 'กำลังโหลดบริษัท' })).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toContainText('DATABASE_UNAVAILABLE');
  await expect(page.getByRole('article')).toHaveCount(0);
  await page.unroute('**/api/symbols/featured');
  await page.getByRole('button', { name: 'ลองโหลดรายชื่ออีกครั้ง' }).click();
  await expect(page.getByRole('article')).toHaveCount(4);
  await page.route('**/api/watchlist', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'DATABASE_UNAVAILABLE', message: 'Watchlist unavailable for this test.' }) }));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('DATABASE_UNAVAILABLE');
  await expect(page.getByRole('article')).toHaveCount(0);
  await page.unroute('**/api/watchlist');
  await page.getByRole('button', { name: 'ลองโหลดรายชื่ออีกครั้ง' }).click();
  await expect(page.getByRole('article')).toHaveCount(4);
});
