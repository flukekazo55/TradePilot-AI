import { test, expect } from '@playwright/test';

test('THB 500 fund screen, sources, channels and overlap are visible on both viewport sizes', async ({ page }) => {
  await page.goto('/home');
  await page.getByRole('link', { name: /สำรวจกองทุนไทยด้วยงบ 500 บาท/ }).click();
  await page.getByLabel('ภาษา').selectOption('en');
  await page.getByRole('link', { name: 'Thai funds', exact: true }).click();
  await expect(page.getByLabel('Initial budget (THB)')).toHaveValue('500');
  await page.getByLabel('Eligible only').check();
  await expect(page.getByRole('article')).toHaveCount(1);
  const scbfp = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'SCBFP', exact: true }) });
  await scbfp.getByRole('button', { name: 'Details and risks' }).click();
  await expect(scbfp.getByRole('link', { name: 'Factsheet' })).toHaveAttribute('href', /scbam\.com/);
  await expect(scbfp.getByText('NAV history')).toBeVisible();
  await page.getByRole('navigation', { name: 'Investment navigation' }).getByRole('link', { name: 'Compare' }).click();
  await page.getByRole('checkbox', { name: 'SCBS&P500A', exact: true }).check();
  await page.getByRole('checkbox', { name: 'SCBS&P500E', exact: true }).check();
  await expect(page.getByText(/Shared exposures.*S&P 500/)).toBeVisible();
  const comparison = page.getByRole('region', { name: 'Fund comparison table' });
  await expect(comparison.getByText('SCB EASY', { exact: true })).toBeVisible();
  await expect(comparison.getByText('SCBAM Fund Click', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('complete a local risk profile and record a manual SCB EASY transaction', async ({ page }, testInfo) => {
  await page.goto('/investing/risk');
  await page.getByLabel('ภาษา').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Unlock your workspace' })).toBeVisible();
  await page.getByLabel('Workspace key').fill(process.env.E2E_INVESTMENT_ACCESS_KEY!);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save assessment' })).toBeVisible();
  await page.getByLabel('Investment objective').selectOption('PRESERVE');
  await page.getByLabel('Investment horizon (years)').fill('5');
  await page.getByLabel('What have you invested in?').selectOption({ label: 'None' });
  await page.getByLabel('How many months of emergency savings do you have?').selectOption({ label: '1–2 months' });
  await page.getByLabel('How long can you wait for redemption proceeds?').selectOption({ label: '5 business days' });
  await page.getByLabel('How stable is your income?').selectOption({ label: 'Mostly stable' });
  await page.getByLabel('What temporary loss could you tolerate?').selectOption({ label: 'Up to 5%' });
  await page.getByLabel('How would you respond to a 20% decline?').selectOption({ label: 'Sell most' });
  await page.getByLabel('How much do obligations limit what you can invest?').selectOption({ label: 'Consistent surplus' });
  await page.getByRole('button', { name: 'Save assessment' }).click();
  await expect(page.getByText(/Suggested screening limit 5\/8/)).toBeVisible();
  await page.getByRole('link', { name: 'Portfolio', exact: true }).click();
  await page.getByRole('combobox', { name: /^Asset/ }).selectOption({ label: 'SCBFP · Fixed income' });
  await page.getByLabel('Net amount (THB)').fill('500');
  await page.getByLabel('Units', { exact: true }).fill('25');
  await page.getByLabel('Reference (optional)').fill(testInfo.project.name);
  await page.getByRole('button', { name: 'Save transaction' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved 1.' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Transactions table' }).getByText('SCB EASY').first()).toBeVisible();
  const origin = new URL(page.url()).origin;
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const marked = await page.request.post('/api/investments/prices', {
    headers: { Origin: origin },
    data: { rows: [{ code: 'SCBFP', date, price: '21', sourceUrl: 'https://www.scbam.com/fund?code=SCBFP' }] },
  });
  expect(marked.status()).toBe(201);
  await page.reload();
  await page.getByText('Simulate rebalancing', { exact: true }).click();
  await page.getByLabel('SCBFP (%)', { exact: true }).fill('80');
  await page.getByLabel('Cash (%)', { exact: true }).fill('20');
  await page.getByLabel('Transaction fee (%)').fill('1');
  await page.getByRole('button', { name: 'Simulate', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Rebalance plan' })).toBeVisible();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Lock workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Unlock your workspace' })).toBeVisible();
  expect((await page.request.get('/api/investments/portfolio')).status()).toBe(401);
});

test('DCA displays and explains a negative annual return', async ({ page }) => {
  await page.goto('/investing/dca');
  await page.getByLabel('ภาษา').selectOption('en');
  await expect(page.getByRole('heading', { name: 'End-of-plan projection' })).toBeVisible();
  await page.getByLabel('Years', { exact: true }).fill('1');
  await page.getByLabel('Monthly contribution (THB)').fill('0');
  await page.getByLabel('Assumed yearly return (%)').fill('-10');
  await page.getByLabel('Annual fee (%)').fill('0');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.getByText(/Loss -THB\s+50\.00/)).toBeVisible();
  await page.getByText('Monthly schedule', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Monthly contribution table' })).toBeVisible();
});

test('stock research exposes source gaps, links to filings, and compares market proxies', async ({ page }) => {
  await page.goto('/symbols/AAPL');
  await page.getByRole('link', { name: 'วิเคราะห์แนวโน้มและงบการเงิน' }).click();
  await page.getByLabel('ภาษา').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Insufficient evidence' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Filing source 1' })).toHaveAttribute('href', /www\.sec\.gov/);
  await expect(page.getByText(/Current prices are unavailable/)).toBeVisible();
  await page.getByRole('combobox', { name: /Choose stock, ETF or fund/ }).selectOption('SCBFP');
  await expect(page.getByRole('heading', { name: 'Fund facts' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Technical analysis' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Load market context' }).click();
  const market = page.getByRole('region', { name: 'Market proxies' });
  await expect(market.getByRole('rowheader', { name: /XLY/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
