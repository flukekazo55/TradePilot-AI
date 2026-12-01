import { test, expect, type WebSocketRoute } from '@playwright/test';

test('home opens a stock and its same-origin WebSocket reports the missing live feed', async ({ page, request }) => {
  // Other flows can follow the same ticker in the shared, isolated test schema.
  expect((await request.delete('/api/watchlist/AAPL')).status()).toBe(204);
  await page.goto('/');
  await page.getByRole('article', { name: /AAPL/ }).getByRole('link', { name: 'ดูราคาหุ้น →' }).click();
  const panel = page.getByRole('region', { name: 'ราคาซื้อขายล่าสุด' });
  await expect(panel).toContainText('ยังไม่เปิดใช้');
  await expect(panel).toContainText('IEX');
  await expect(panel.locator('.live-price-value')).toHaveCount(0);
  await expect(page.getByText(/กราฟนี้ใช้ราคาจำลอง/)).toBeVisible();
});

test('live price displays its source and timestamp and labels retained prices after a disconnect', async ({ page }) => {
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket('**/api/live-prices?symbol=AAPL', socket => {
    sockets.push(socket);
    socket.send(JSON.stringify({ type: 'status', feed: 'sip', status: 'WAITING' }));
  });
  await page.goto('/symbols/AAPL');
  const panel = page.getByRole('region', { name: 'ราคาซื้อขายล่าสุด' });
  await expect(panel).toContainText('รอรายการซื้อขาย');
  const trade = { type: 'trade', feed: 'sip', symbol: 'AAPL', price: '142.75' };
  sockets[0].send(JSON.stringify({ ...trade, marketTime: '2026-11-19T20:00:00Z' }));
  await expect(panel).toContainText('ยังไม่มีราคาใหม่');
  sockets[0].send(JSON.stringify({ ...trade, marketTime: new Date().toISOString() }));
  await expect(panel).toContainText('ได้รับราคาสด');
  await expect(panel).toContainText('142.75');
  await expect(panel).toContainText('SIP');
  await expect(panel).toContainText('เวลาไทย');
  await sockets[0].close({ code: 1011, reason: 'Transport interrupted' });
  await expect.poll(() => sockets.length).toBe(2);
  await expect(panel).toContainText('รอรายการซื้อขาย');
  await expect(panel).toContainText('142.75');
  await expect(panel).not.toContainText('ได้รับราคาสด');
  await page.getByRole('link', { name: 'TradePilot AI home' }).click();
  await expect(panel).toHaveCount(0);
});
