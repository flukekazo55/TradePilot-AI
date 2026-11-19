import { test, expect } from '@playwright/test';

test.beforeEach(async ({ request }) => {
  const state = await (await request.get('/api/learning/practice')).json();
  const reset = await request.post('/api/learning/practice/actions', { data: { action: 'RESET', expectedRevision: state.revision } });
  expect(reset.status()).toBe(200);
});

test('a beginner learns in Thai, experiences a loss, resumes and reflects without live-market claims', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/learn');
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole('heading', { name: 'ไม่รู้เรื่องหุ้น ก็เริ่มเข้าใจได้' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ตลาดจริงตอนนี้เป็นอย่างไร?' })).toBeVisible();
  await expect(page.getByText('ยังประเมินไม่ได้', { exact: true })).toBeVisible();
  await expect(page.getByText(/Up to date.*ไม่ใช่สัญญาณให้ซื้อ/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('learning-basics.png'), fullPage: true });
  await page.getByRole('button', { name: 'เริ่มฝึกด้วยเงินจำลอง', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ลองซื้อ–ขายหุ้นสมมติ 1 หุ้น' })).toBeFocused();
  await expect(page.getByTestId('practice-cash')).toHaveText('$1,000.00');
  await page.getByRole('button', { name: 'ซื้อหุ้นสมมติ 1 หุ้น', exact: true }).click();
  await expect(page.getByTestId('practice-cash')).toHaveText('$900.00');
  await expect(page.getByTestId('practice-position')).toHaveText('$100.00');
  await expect(page.getByTestId('practice-total-pnl')).toHaveText('$0.00');
  await page.getByRole('button', { name: 'ดูวันถัดไป', exact: true }).click();
  await expect(page.getByTestId('practice-position')).toHaveText('$95.00');
  await expect(page.getByTestId('practice-equity')).toHaveText('$995.00');
  await expect(page.getByTestId('practice-unrealized-pnl')).toHaveText('-$5.00');
  await expect(page.getByTestId('practice-realized-pnl')).toHaveText('$0.00');
  await page.screenshot({ path: testInfo.outputPath('learning-practice.png'), fullPage: true });
  await page.reload();
  await expect(page.getByTestId('practice-cash')).toHaveText('$900.00');
  await expect(page.getByTestId('practice-unrealized-pnl')).toHaveText('-$5.00');
  await page.getByRole('button', { name: 'ขายหุ้นสมมติ 1 หุ้น', exact: true }).click();
  await expect(page.getByTestId('practice-cash')).toHaveText('$995.00');
  await expect(page.getByTestId('practice-position')).toHaveText('$0.00');
  await expect(page.getByTestId('practice-realized-pnl')).toHaveText('-$5.00');
  await page.getByRole('button', { name: 'ทบทวนสิ่งที่ได้เรียน', exact: true }).last().click();
  await page.getByRole('button', { name: 'มั่นใจได้', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'ยังมั่นใจแบบนั้นไม่ได้' })).toBeVisible();
  await page.getByRole('button', { name: 'ยังสรุปแบบนั้นไม่ได้', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'ผลจากตัวอย่างสมมติไม่ยืนยันผลในตลาดจริง' })).toBeVisible();
  await page.getByRole('link', { name: 'สำรวจกราฟจำลอง', exact: true }).click();
  await expect(page).toHaveURL(/\/watchlist$/);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('a changed practice revision requires reload before another buy', async ({ page, request }) => {
  await page.goto('/learn');
  await page.getByRole('button', { name: 'เริ่มฝึกด้วยเงินจำลอง', exact: true }).click();
  await expect(page.getByTestId('practice-cash')).toBeVisible();
  const current = await (await request.get('/api/learning/practice')).json();
  await request.post('/api/learning/practice/actions', { data: { action: 'NEXT_DAY', expectedRevision: current.revision } });
  await page.getByRole('button', { name: 'ซื้อหุ้นสมมติ 1 หุ้น', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('สถานะฝึกเปลี่ยนไปจากอีกหน้าต่าง');
  await expect(page.getByRole('button', { name: 'ซื้อหุ้นสมมติ 1 หุ้น', exact: true })).toBeDisabled();
  await expect(page.getByTestId('practice-cash')).toHaveText('$1,000.00');
  await page.getByRole('button', { name: 'โหลดสถานะฝึกอีกครั้ง', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'ซื้อหุ้นสมมติ 1 หุ้น', exact: true }).click();
  await expect(page.getByTestId('practice-cash')).toHaveText('$905.00');
  const stored = await (await request.get('/api/learning/practice')).json();
  expect(stored.trades).toHaveLength(1);
});

test('reset is confirmed and clears only the lesson, preserving the watchlist', async ({ page, request }) => {
  await request.put('/api/watchlist/AAPL', { data: { notes: 'Preserve my research' } });
  await page.goto('/learn');
  await page.getByRole('button', { name: 'เริ่มฝึกด้วยเงินจำลอง', exact: true }).click();
  await page.getByRole('button', { name: 'ซื้อหุ้นสมมติ 1 หุ้น', exact: true }).click();
  await expect(page.getByTestId('practice-cash')).toHaveText('$900.00');
  await page.getByRole('button', { name: 'เริ่มตัวอย่างใหม่', exact: true }).click();
  await page.getByRole('button', { name: 'ยกเลิก', exact: true }).click();
  await expect(page.getByTestId('practice-cash')).toHaveText('$900.00');
  await page.getByRole('button', { name: 'เริ่มตัวอย่างใหม่', exact: true }).click();
  await page.getByRole('button', { name: 'ยืนยันเริ่มใหม่', exact: true }).click();
  await expect(page.getByTestId('practice-cash')).toHaveText('$1,000.00');
  await expect(page.getByTestId('practice-position')).toHaveText('$0.00');
  const stored = await (await request.get('/api/watchlist')).json();
  expect(stored.find((row: { symbol: { symbol: string } }) => row.symbol.symbol === 'AAPL').notes).toBe('Preserve my research');
});

test('lessons remain readable on an API failure and practice recovers without inventing a balance', async ({ page }) => {
  await page.route('**/api/learning/practice', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'DATABASE_UNAVAILABLE', message: 'Unavailable for test' }) }));
  await page.goto('/learn');
  await expect(page.getByRole('heading', { name: 'ซื้อหุ้น คือซื้ออะไร?' })).toBeVisible();
  await page.getByRole('button', { name: 'เริ่มฝึกด้วยเงินจำลอง', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('โหลดหรือบันทึกแบบฝึกไม่สำเร็จ');
  await expect(page.getByTestId('practice-cash')).toHaveCount(0);
  await page.unroute('**/api/learning/practice');
  await page.getByRole('button', { name: 'โหลดสถานะฝึกอีกครั้ง', exact: true }).click();
  await expect(page.getByTestId('practice-cash')).toHaveText('$1,000.00');
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('a slow saved-practice response does not override a lesson the learner already selected', async ({ page, request }) => {
  const current = await (await request.get('/api/learning/practice')).json();
  await request.post('/api/learning/practice/actions', { data: { action: 'BUY', expectedRevision: current.revision } });
  let releaseResponse!: () => void;
  const gate = new Promise<void>(resolve => { releaseResponse = resolve; });
  await page.route('**/api/learning/practice', async route => {
    await gate;
    await route.continue();
  });
  await page.goto('/learn');
  await page.getByRole('navigation', { name: 'ขั้นตอนการเรียนรู้' }).getByRole('button', { name: 'ทบทวนสิ่งที่ได้เรียน', exact: true }).click();
  const response = page.waitForResponse(result => result.url().endsWith('/api/learning/practice'));
  releaseResponse();
  await response;
  await expect(page.getByRole('heading', { name: 'ฝึกแล้ว เรามั่นใจเรื่องอะไรได้บ้าง?' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ลองซื้อ–ขายหุ้นสมมติ 1 หุ้น' })).toHaveCount(0);
});
