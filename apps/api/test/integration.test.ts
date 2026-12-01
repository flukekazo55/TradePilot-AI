import 'reflect-metadata';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import type { BarsResponse, FeaturedSymbol } from '@tradepilot/shared-types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { Clock } from '../src/common/clock';
import { config } from '../src/config';
import { FixtureMarketDataProvider, ProviderFailure } from '../src/modules/market-data/market-data.provider';
import { MarketDataRepository } from '../src/modules/market-data/market-data.repository';
import { Database } from '../src/persistence/database';
import type { RunDocument, SymbolDocument, SyncLease } from '../src/persistence/documents';
import { migrate, seed } from '../src/persistence/migrate';
import { testDatabase } from './mongo-test-database';

test('MongoDB initialization and real HTTP API', async t => {
  const test = testDatabase();
  config.mongoUri = test.uri;
  config.mongoDatabase = test.name;
  config.investmentAccessKey = randomBytes(32).toString('hex');
  config.livePrices.key = undefined;
  config.livePrices.secret = undefined;
  const app = await NestFactory.create(AppModule, { logger: false });
  const database = app.get(Database);
  const db = database.mongo;
  const clock = app.get(Clock);
  clock.now = () => new Date('2026-11-19T22:00:00Z');
  const provider = app.get(FixtureMarketDataProvider);
  const originalFetch = provider.fetch.bind(provider);
  const range = { from: '2026-11-02', to: '2026-11-19' };
  configureApp(app);
  const http = request(app.getHttpServer());
  try {
    await t.test('readiness fails before migrations; migration and seed can run twice', async () => {
      await app.init();
      await http.get('/api/health').set('Host', '127.0.0.1').expect(503);
      await migrate(db);
      await migrate(db);
      await seed(db);
      await seed(db);
      assert.equal(await db.collection('schema_version').countDocuments(), 1);
      assert.equal(await db.collection('symbols').countDocuments(), 15);
      await http.get('/api/health').expect(200, { status: 'ok', database: 'ready' });
    });

    await t.test('symbol search, body/ticker/date validation, local origin protection and OpenAPI', async () => {
      const symbols = await http.get('/api/symbols?query=AAP').expect(200);
      assert.equal(symbols.body[0].symbol, 'AAPL');
      await http.put('/api/watchlist/UNKNOWN').send({}).expect(404).expect(res => assert.equal(res.body.code, 'SYMBOL_NOT_FOUND'));
      await http.put('/api/watchlist/aapl').send({}).expect(400);
      await http.put('/api/watchlist/AAPL').send({ notes: 7 }).expect(400);
      await http.put('/api/watchlist/AAPL').send({ notes: null }).expect(400);
      await http.put('/api/watchlist/AAPL').send({ unexpected: true }).expect(400);
      await http.put('/api/watchlist/AAPL').send([]).expect(400);
      await http.post('/api/market-data/AAPL/sync').send([]).expect(400);
      await http.post('/api/market-data/AAPL/sync').send({ from: '2026-02-30', to: '2026-03-02' }).expect(400);
      await http.post('/api/market-data/AAPL/sync').send({ from: range.from }).expect(400);
      await http.post('/api/market-data/AAPL/sync').send({ from: '2026-11-20', to: '2026-11-20' }).expect(400);
      await http.put('/api/watchlist/AAPL').set('Origin', 'https://attacker.example').send({}).expect(403);
      await http.get('/api/health').set('Host', 'attacker.example').expect(403);
      const openapi = await http.get('/api/docs-json').expect(200);
      assert.ok(openapi.body.paths['/api/market-data/{symbol}/sync']);
      assert.equal(openapi.body.components.schemas.DailyBar.properties.open.type, 'string');
      assert.equal(openapi.body.paths['/api/symbols/featured'].get.responses['200'].content['application/json'].schema.items.$ref, '#/components/schemas/FeaturedSymbol');
    });

    await t.test('fund evidence, cookie authorization, decimal portfolio and duplicate CSV imports', async () => {
      const investment = '/api/investments';
      const origin = 'http://127.0.0.1:4200';
      const funds = await http.get(`${investment}/funds`).expect(200);
      assert.equal(funds.body.length, 7);
      const fund = await http.get(`${investment}/funds/SCBS%26P500E`).expect(200);
      assert.deepEqual(fund.body.platforms, ['FUND_CLICK']);
      assert.equal(fund.body.history[0].origin, 'SCBAM_SNAPSHOT');
      await http.get(`${investment}/portfolio`).expect(401);
      await http.get(`${investment}/profile`).expect(401);
      await http.post(`${investment}/session`).send({ key: config.investmentAccessKey }).expect(403);
      const session = await http.post(`${investment}/session`).set('Origin', origin).send({ key: config.investmentAccessKey }).expect(204);
      const cookie = String(session.headers['set-cookie'][0]).split(';')[0];
      assert.match(String(session.headers['set-cookie'][0]), /HttpOnly; SameSite=Strict/);
      const headers = { Origin: origin, Cookie: cookie };
      await http.get(`${investment}/session`).set(headers).expect(200, { unlocked: true });
      await http.put(`${investment}/profile`).set(headers).send({ monthly: '500' }).expect(400);
      await http.put(`${investment}/profile`).set(headers).send({ monthly: '500', experience: 0, emergency: 2, horizon: 5,
        liquidity: 3, stability: 3, maxLoss: 1, reaction: 1, obligations: 3, objective: 'PRESERVE' }).expect(200);
      await http.put(`${investment}/watchlist/SCBFP`).set(headers).send({}).expect(200, ['SCBFP']);

      const { bangkokDate } = await import('../src/modules/investments/inputs');
      const date = bangkokDate();
      const buy = { date, type: 'BUY', asset: 'SCBFP', currency: 'THB', platform: 'SCB_EASY',
        amount: '500.00', units: '25', fx: null, funding: 'EXTERNAL', reference: 'test-1' };
      await http.post(`${investment}/transactions`).set('Cookie', cookie).send(buy).expect(403);
      await http.post(`${investment}/transactions`).set(headers).send(buy).expect(201, { inserted: 1, duplicates: 0 });
      await http.post(`${investment}/transactions`).set(headers).send({ ...buy, amount: '500', units: '25.00' })
        .expect(201, { inserted: 0, duplicates: 1 });
      const csv = await http.get(`${investment}/transactions/export`).set(headers).expect(200);
      await http.post(`${investment}/transactions/import`).set(headers).send({ csv: csv.text })
        .expect(201, { inserted: 0, duplicates: 1 });
      const header = csv.text.split('\r\n')[0];
      const invalidBatch = [header, `${date},BUY,SCBFP,THB,SCB_EASY,20,1,,EXTERNAL,test-2`,
        `${date},SELL,SCBFP,THB,SCB_EASY,8000,400,,EXTERNAL,test-3`].join('\r\n');
      await http.post(`${investment}/transactions/import`).set(headers).send({ csv: invalidBatch }).expect(400);
      const old = await http.get(`${investment}/portfolio`).set(headers).expect(200);
      assert.equal(old.body.currentValueThb, null);
      assert.equal(old.body.transactions.length, 1);
      await http.post(`${investment}/prices`).set(headers).send({
        rows: [{ code: 'SCBFP', date, price: '-21', sourceUrl: 'https://www.scbam.com/fund?code=SCBFP' }],
      }).expect(400);
      const prices = { rows: [{ code: 'SCBFP', date, price: '21', sourceUrl: 'https://www.scbam.com/fund?code=SCBFP' }] };
      await http.post(`${investment}/prices`).set(headers).send(prices).expect(201, { changed: 1 });
      await http.post(`${investment}/prices`).set(headers).send(prices).expect(201, { changed: 0 });
      const updated = await http.get(`${investment}/portfolio`).set(headers).expect(200);
      assert.equal(updated.body.currentValueThb, '525.00');
      assert.equal(updated.body.profitThb, '25.00');
      assert.equal(updated.body.holdings[0].mark.origin, 'MANUAL_IMPORT');
      assert.equal(await db.collection('investment_audit').countDocuments(), 4);
      await http.delete(`${investment}/session`).set(headers).expect(204);
      await http.get(`${investment}/portfolio`).set(headers).expect(401);
    });

    await t.test('sourced research and authenticated allocation planning', async () => {
      const base = '/api/investments';
      const origin = 'http://127.0.0.1:4200';
      const stock = await http.get(`${base}/research/AAPL`).expect(200);
      assert.equal(stock.body.prices.status, 'MISSING');
      assert.equal(stock.body.conclusion.label, 'INSUFFICIENT');
      assert.equal(stock.body.fundamentals.origin, 'SEC_SNAPSHOT');
      assert.equal(stock.body.fundamentals.metrics.pe, null);
      const fund = await http.get(`${base}/research/SCBS%26P500E`).expect(200);
      assert.equal(fund.body.prices.source, 'FUND_NAV');
      assert.equal(fund.body.technical, null);
      assert.equal(fund.body.risk.frequency, 'WEEKLY');
      assert.equal(fund.body.risk.annualVolatility, null);
      const market = await http.get(`${base}/research/market`).expect(200);
      assert.deepEqual(market.body.map((row: { code: string }) => row.code), ['IVV', 'XLK', 'XLY']);
      await http.get(`${base}/research/UNKNOWN`).expect(404);
      await http.post(`${base}/research/filings`).send({}).expect(401);
      await http.post(`${base}/portfolio/rebalance`).send({}).expect(401);
      const session = await http.post(`${base}/session`).set('Origin', origin).send({ key: config.investmentAccessKey }).expect(204);
      const headers = { Origin: origin, Cookie: String(session.headers['set-cookie'][0]).split(';')[0] };
      const before = await http.get(`${base}/portfolio`).set(headers).expect(200);
      const proposal = await http.post(`${base}/portfolio/rebalance`).set(headers).send({
        targets: [{ code: 'SCBFP', weight: '80' }, { code: 'CASH', weight: '20' }],
        feePercent: '1', taxReserveThb: '5',
      }).expect(200);
      assert.equal(proposal.body.cashAfterCostsThb, '98.95');
      const after = await http.get(`${base}/portfolio`).set(headers).expect(200);
      assert.deepEqual(after.body, before.body);
      const filing = { code: 'AAPL', periodEnd: '2026-09-26', filedOn: '2026-11-03',
        sourceUrl: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm',
        values: { revenue: '478834', netIncome: '132175' } };
      await http.post(`${base}/research/filings`).set(headers).send({ ...filing, values: { 'madeUp': '10' } }).expect(400);
      await http.post(`${base}/research/filings`).set(headers).send(filing).expect(201, { changed: 1 });
      await http.post(`${base}/research/filings`).set(headers).send(filing).expect(201, { changed: 0 });
      const imported = await http.get(`${base}/research/AAPL`).expect(200);
      assert.equal(imported.body.fundamentals.origin, 'MANUAL_IMPORT');
    });

    await t.test('featured companies are supported, active, sourced and grouped by interest', async () => {
      const response = await http.get('/api/symbols/featured').expect(200);
      const featured = response.body as FeaturedSymbol[];
      assert.deepEqual(featured.filter(item => item.category === 'TECH').map(item => item.symbol), ['AAPL', 'MSFT', 'NVDA', 'AMD']);
      assert.deepEqual(featured.filter(item => item.category === 'AUTOMOTIVE').map(item => item.symbol), ['TSLA', 'F', 'GM', 'TM']);
      for (const item of featured) {
        assert.equal(item.active, true);
        assert.equal(item.currency, 'USD');
        assert.equal(new URL(item.sourceUrl).protocol, 'https:');
        assert.match(item.verifiedOn, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(item.familiarFor.length > 20 && item.studyFocus.length > 20);
        assert.equal('id' in item, false);
        const supported = await http.get('/api/symbols').query({ query: item.symbol }).expect(200);
        assert.ok(supported.body.some((symbol: { symbol: string }) => symbol.symbol === item.symbol));
      }
      assert.equal(featured.find(item => item.symbol === 'GM')?.exchange, 'NASDAQ');
      assert.equal(featured.find(item => item.symbol === 'F')?.exchange, 'NYSE');
      assert.match(featured.find(item => item.symbol === 'TM')!.familiarFor, /ADR/);
      await db.collection<SymbolDocument>('symbols').updateOne({ _id: 'AMD' }, { $set: { active: false } });
      try {
        const active = await http.get('/api/symbols/featured').expect(200);
        assert.equal(active.body.length, 7);
        assert.equal(active.body.some((item: FeaturedSymbol) => item.symbol === 'AMD'), false);
      } finally { await db.collection<SymbolDocument>('symbols').updateOne({ _id: 'AMD' }, { $set: { active: true } }); }
    });

    await t.test('new automotive symbols can be followed and synced without changing saved notes', async () => {
      for (const symbol of ['F', 'GM', 'TM']) {
        try {
          await http.put(`/api/watchlist/${symbol}`).send({ notes: 'My company research' }).expect(200);
          await http.put(`/api/watchlist/${symbol}`).send({}).expect(200);
          const synced = await http.post(`/api/market-data/${symbol}/sync`).send(range).expect(200);
          assert.equal(synced.body.series.fixture, true);
          assert.ok(synced.body.run.barCount > 0);
          const list = await http.get('/api/watchlist').expect(200);
          assert.equal(list.body.find((item: { symbol: { symbol: string } }) => item.symbol.symbol === symbol).notes, 'My company research');
        } finally { await http.delete(`/api/watchlist/${symbol}`).expect(204); }
      }
    });

    await t.test('watchlist idempotency preserves notes on omitted field', async () => {
      await http.put('/api/watchlist/AAPL').send({ notes: 'Research earnings' }).expect(200);
      await http.put('/api/watchlist/AAPL').send({}).expect(200);
      const list = await http.get('/api/watchlist').expect(200);
      assert.equal(list.body.length, 1);
      assert.equal(list.body[0].notes, 'Research earnings');
      assert.equal(list.body[0].freshness.status, 'EMPTY');
    });

    await t.test('sync/upsert returns decimal strings, a single series and stable unique counts', async () => {
      const synced = await http.post('/api/market-data/AAPL/sync').send(range).expect(200);
      assert.ok(synced.body.run.barCount > 0);
      assert.equal(synced.body.run.status, 'SUCCEEDED');
      const count = await db.collection('ohlcv_bars').countDocuments();
      await http.post('/api/market-data/AAPL/sync').send(range).expect(200);
      assert.equal(await db.collection('ohlcv_bars').countDocuments(), count);
      const result = await http.get('/api/market-data/AAPL/bars').query(range).expect(200);
      const bars = result.body as BarsResponse;
      assert.equal(bars.freshness.status, 'FRESH');
      assert.deepEqual(bars.gaps, []);
      assert.equal(bars.series.fixture, true);
      assert.equal(typeof bars.bars[0].open, 'string');
      assert.equal(typeof bars.bars[0].volume, 'string');
      assert.equal(bars.bars[0].barTime, '2026-11-02T21:00:00.000Z');
      assert.deepEqual(bars.bars.map(bar => bar.sessionDate), bars.bars.map(bar => bar.sessionDate).sort());
    });

    await t.test('an active sync lease returns 409 across database clients', async () => {
      const other = new Database(test.uri, test.name);
      const lease = other.mongo.collection<SyncLease>('market_data_sync_leases');
      try {
        await lease.insertOne({ _id: 'AAPL', owner: 'other-worker', expiresAt: new Date(Date.now() + 60000) });
        const result = await http.post('/api/market-data/AAPL/sync').send(range).expect(409);
        assert.equal(result.body.code, 'SYNC_IN_PROGRESS');
        assert.equal(result.headers['retry-after'], '2');
      } finally {
        await lease.deleteOne({ _id: 'AAPL', owner: 'other-worker' });
        await other.onApplicationShutdown();
      }
    });

    await t.test('provider failure and invalid batch preserve bars and persist failure outside rollback', async () => {
      const before = (await http.get('/api/market-data/AAPL/bars').query(range)).body;
      provider.fetch = async () => { throw new ProviderFailure('PROVIDER_UNAVAILABLE', false); };
      await http.post('/api/market-data/AAPL/sync').send(range).expect(503);
      let after = (await http.get('/api/market-data/AAPL/bars').query(range)).body;
      assert.deepEqual(after.bars, before.bars);
      assert.equal(after.lastSync.status, 'FAILED');
      assert.equal(after.freshness.status, 'FRESH');
      provider.fetch = async (...args) => { const batch = await originalFetch(...args); batch.bars.pop(); return batch; };
      await http.post('/api/market-data/AAPL/sync').send(range).expect(502);
      after = (await http.get('/api/market-data/AAPL/bars').query(range)).body;
      assert.deepEqual(after.bars, before.bars);
      assert.equal(after.lastSync.error.code, 'INVALID_PROVIDER_DATA');
      provider.fetch = originalFetch;
    });

    await t.test('partial transaction writes roll back together and the sync failure remains visible', async () => {
      const repo = app.get(MarketDataRepository);
      const upsert = repo.upsert.bind(repo);
      const before = (await http.get('/api/market-data/AAPL/bars').query(range)).body;
      repo.upsert = async (client, symbolId, series, bars, now) => {
        await upsert(client, symbolId, series, [{ ...bars[0], open: '99.00000000', high: '100000.00000000', low: '0.01000000' }], now);
        throw new Error('Simulated mid-transaction failure');
      };
      await http.post('/api/market-data/AAPL/sync').send(range).expect(503);
      repo.upsert = upsert;
      const after = (await http.get('/api/market-data/AAPL/bars').query(range)).body;
      assert.deepEqual(after.bars, before.bars);
      assert.equal(after.lastSync.status, 'FAILED');
    });

    await t.test('expired sync leases recover without committing writes from the old owner', async () => {
      const repository = app.get(MarketDataRepository);
      const owner = await repository.acquire('AAPL');
      const series = provider.series;
      await repository.start('AAPL', series, range, owner);
      await db.collection<SyncLease>('market_data_sync_leases').updateOne({ _id: 'AAPL', owner }, { $set: { expiresAt: new Date(0) } });
      await assert.rejects(repository.finish('AAPL', series, owner, [], clock.now(), null));
      await http.post('/api/market-data/AAPL/sync').send(range).expect(200);
      const runs = db.collection<RunDocument>('market_data_sync_runs');
      assert.equal(await runs.countDocuments({ status: 'RUNNING' }), 0);
      const abandoned = await runs.findOne({ _id: owner });
      assert.equal(abandoned?.status, 'FAILED');
      assert.match(abandoned?.error?.message ?? '', /^Previous sync/);
    });

    await t.test('declared data gaps are exposed; historic range does not change global freshness', async () => {
      provider.fetch = async (...args) => {
        const batch = await originalFetch(...args);
        const missing = batch.bars.splice(2, 1)[0];
        batch.missingSessions.push(missing.sessionDate);
        return batch;
      };
      await http.post('/api/market-data/MSFT/sync').send(range).expect(200);
      const result = await http.get('/api/market-data/MSFT/bars').query(range).expect(200);
      assert.equal(result.body.gaps.length, 1);
      const historical = await http.get('/api/market-data/AAPL/bars').query({ from: range.from, to: '2026-11-04' });
      assert.equal(historical.body.freshness.latestAvailableSession, range.to);
      provider.fetch = originalFetch;
    });

    await t.test('watchlist deletion is idempotent and retains historical bars', async () => {
      await http.delete('/api/watchlist/AAPL').expect(204);
      await http.delete('/api/watchlist/AAPL').expect(204);
      const list = await http.get('/api/watchlist').expect(200);
      assert.equal(list.body.length, 0);
      const result = await http.get('/api/market-data/AAPL/bars').query(range).expect(200);
      assert.ok(result.body.bars.length > 0);
    });

    await t.test('fictional practice persists, calculates P&L and rejects duplicate concurrent actions', async () => {
      const before = await http.get('/api/learning/practice').expect(200);
      assert.equal(before.body.liveMarketAssessment, 'UNAVAILABLE');
      assert.equal(before.body.scenario.fictional, true);
      assert.equal(before.body.scenario.observedPrices.length, 1);
      await http.post('/api/learning/practice/actions').send({ action: 'BUY', expectedRevision: 0, price: '1.00' }).expect(400);
      await http.post('/api/learning/practice/actions').send({ action: 'BUY', expectedRevision: '0' }).expect(400);
      await http.post('/api/learning/practice/actions').send({ action: 'SHORT', expectedRevision: 0 }).expect(400);
      const bought = await http.post('/api/learning/practice/actions').send({ action: 'BUY', expectedRevision: 0 }).expect(200);
      assert.equal(bought.body.account.cash, '900.00');
      const requests = await Promise.all([1, 2].map(() => http.post('/api/learning/practice/actions').send({ action: 'NEXT_DAY', expectedRevision: 1 })));
      assert.deepEqual(requests.map(result => result.status).sort(), [200, 409]);
      assert.equal(requests.find(result => result.status === 409)?.body.code, 'PRACTICE_STATE_CHANGED');
      const held = await http.get('/api/learning/practice').expect(200);
      assert.equal(held.body.scenario.day, 2);
      assert.equal(held.body.account.unrealizedPnl, '-5.00');
      const sold = await http.post('/api/learning/practice/actions').send({ action: 'SELL', expectedRevision: 2 }).expect(200);
      assert.equal(sold.body.account.cash, '995.00');
      assert.equal(sold.body.account.realizedPnl, '-5.00');
      assert.equal(sold.body.trades.length, 2);
      const restored = await http.get('/api/learning/practice').expect(200);
      assert.deepEqual(restored.body, sold.body);
      const barCount = await db.collection('ohlcv_bars').countDocuments();
      await http.put('/api/watchlist/KO').send({ notes: 'Keep this research' }).expect(200);
      const reset = await http.post('/api/learning/practice/actions').send({ action: 'RESET', expectedRevision: 3 }).expect(200);
      assert.equal(reset.body.account.equity, '1000.00');
      assert.equal(reset.body.scenario.day, 1);
      assert.deepEqual(reset.body.trades, []);
      assert.equal(await db.collection('ohlcv_bars').countDocuments(), barCount);
      const watchlist = await http.get('/api/watchlist').expect(200);
      assert.equal(watchlist.body[0].notes, 'Keep this research');
      await http.post('/api/learning/practice/actions').send({ action: 'BUY', expectedRevision: 0 }).expect(409);
    });

    await t.test('a rejected practice document preserves both balances and trade history', async () => {
      const before = await http.get('/api/learning/practice').expect(200);
      await db.command({ collMod: 'learning_practice', validator: { 'trades.0': { $exists: false } } });
      try {
        await http.post('/api/learning/practice/actions').send({ action: 'BUY', expectedRevision: before.body.revision }).expect(500);
        const after = await http.get('/api/learning/practice').expect(200);
        assert.deepEqual(after.body, before.body);
      } finally { await db.command({ collMod: 'learning_practice', validator: {} }); }
    });

    await t.test('concurrent ledger sales cannot both spend the same holding', async () => {
      const origin = 'http://127.0.0.1:4200';
      const login = await http.post('/api/investments/session').set('Origin', origin).send({ key: config.investmentAccessKey }).expect(204);
      const headers = { Origin: origin, Cookie: String(login.headers['set-cookie'][0]).split(';')[0] };
      const { bangkokDate } = await import('../src/modules/investments/inputs');
      const sell = { date: bangkokDate(), type: 'SELL', asset: 'SCBFP', currency: 'THB', platform: 'SCB_EASY',
        amount: '320', units: '16', fx: null, funding: 'EXTERNAL' };
      const results = await Promise.all(['sell-1', 'sell-2'].map(reference =>
        http.post('/api/investments/transactions').set(headers).send({ ...sell, reference })));
      assert.deepEqual(results.map(result => result.status).sort(), [201, 400]);
      const portfolio = await http.get('/api/investments/portfolio').set(headers).expect(200);
      assert.equal(Number(portfolio.body.holdings[0].units), 9);
      assert.equal(portfolio.body.transactions.filter((trade: { type: string }) => trade.type === 'SELL').length, 1);
    });

    await t.test('hosted builds protect every API and share revocable sessions across instances', async () => {
      const origin = 'https://tradepilot.example';
      const host = new URL(origin).host;
      const prefix = '/api/investments/session';
      config.hostedOrigin = origin;
      const first = await NestFactory.create(AppModule, { logger: false });
      const second = await NestFactory.create(AppModule, { logger: false });
      try {
        configureApp(first);
        configureApp(second);
        await first.init();
        await second.listen(0, '127.0.0.1');
        const a = request(first.getHttpServer());
        const b = request(second.getHttpServer());
        await a.get(prefix).set({ Host: host, 'Sec-Fetch-Site': 'cross-site' }).expect(403);
        await a.get(prefix).set('Host', host).expect(200, { unlocked: false });
        // The web project proxies /api, so the backend sees its own Host with the app Origin.
        await a.post(prefix).set({ Host: 'tradepilot-api.example', Origin: 'https://untrusted.example' })
          .send({ key: config.investmentAccessKey }).expect(403);
        await a.get('/api/watchlist').set('Host', host).expect(401);
        await a.get('/api/docs').set('Host', host).expect(401);
        await a.get('/api/learning/practice').set('Host', host).expect(401);
        await a.post(prefix).set('Host', host).send({ key: config.investmentAccessKey }).expect(403);
        const response = await a.post(prefix).set({ Host: host, Origin: origin })
          .send({ key: config.investmentAccessKey }).expect(204);
        const setCookie = String(response.headers['set-cookie'][0]);
        assert.match(setCookie, /Path=\/api;/);
        assert.match(setCookie, /HttpOnly; Secure; SameSite=Strict/);
        const cookie = setCookie.split(';')[0];
        const headers = { Host: host, Origin: origin, Cookie: cookie };
        await b.get(prefix).set(headers).expect(200, { unlocked: true });
        await b.get('/api/watchlist').set(headers).expect('Cache-Control', 'private, no-store').expect(200);
        await b.get('/api/investments/portfolio').set(headers).expect(200);
        await b.put('/api/watchlist/KO').set({ Host: host, Cookie: cookie }).send({}).expect(403);
        await b.get('/api/watchlist').set({ ...headers, Origin: 'https://untrusted.example' }).expect(403);

        const port = (second.getHttpServer().address() as AddressInfo).port;
        const wsUrl = `ws://127.0.0.1:${port}/api/live-prices?symbol=AAPL`;
        await new Promise<void>((resolve, reject) => {
          const socket = new WebSocket(wsUrl, { headers: { Host: host, Origin: origin }, handshakeTimeout: 3000 });
          socket.on('error', error => {
            try { assert.match(error.message, /401/); resolve(); } catch (failure) { reject(failure); }
          });
          socket.on('open', () => { socket.close(); reject(new Error('Unauthenticated upgrade was accepted')); });
        });
        await new Promise<void>((resolve, reject) => {
          const socket = new WebSocket(wsUrl, { headers, handshakeTimeout: 3000 });
          socket.on('error', reject);
          socket.once('message', data => {
            try { assert.equal(JSON.parse(data.toString()).status, 'DISABLED'); }
            catch (error) { reject(error); }
            socket.close();
          });
          socket.once('close', () => resolve());
        });

        await b.delete(prefix).set(headers).expect(204);
        await a.get('/api/watchlist').set(headers).expect(401);
      } finally {
        await Promise.all([first.close(), second.close()]);
        config.hostedOrigin = undefined;
      }
    });
  } finally {
    try { await db.dropDatabase(); }
    finally { await app.close(); }
  }
});
