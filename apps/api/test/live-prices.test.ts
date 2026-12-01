import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { on, once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import WebSocket, { WebSocketServer } from 'ws';
import type { LivePriceMessage } from '@tradepilot/shared-types';
import { ApiException } from '../src/common/api-error';
import { AlpacaTradeStream } from '../src/modules/live-prices/alpaca-trade-stream';
import { attachLivePrices } from '../src/modules/live-prices/live-prices.gateway';

const localOrigin = 'http://127.0.0.1:4200';

async function nextMessage(socket: WebSocket, predicate: (message: LivePriceMessage) => boolean): Promise<LivePriceMessage> {
  for await (const [data] of on(socket, 'message', { signal: AbortSignal.timeout(3000) })) {
    const message = JSON.parse(data.toString()) as LivePriceMessage;
    if (predicate(message)) return message;
  }
  throw new Error('Socket closed before the expected message');
}

const status = (expected: string) => (message: LivePriceMessage): boolean => message.type === 'status' && message.status === expected;

async function localGateway(stream: AlpacaTradeStream) {
  const server = createServer();
  const detach = attachLivePrices(server, stream, {
    async get(symbol) {
      if (symbol !== 'AAPL' && symbol !== 'MSFT') throw new ApiException(404, 'SYMBOL_NOT_FOUND', 'Not supported');
      return { id: 1, symbol, name: symbol, exchange: 'NASDAQ', currency: 'USD', active: true };
    },
  }, 3000);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/api/live-prices`;
  return {
    open: (symbol: string, origin?: string) => new WebSocket(`${url}?symbol=${symbol}`, { origin }),
    close: () => { detach(); server.close(); },
  };
}

test('gateway accepts local browser origins and never invents a price without credentials', { timeout: 5000 }, async t => {
  const gateway = await localGateway(new AlpacaTradeStream({ feed: 'iex' }, () => { throw new Error('Disabled stream opened upstream'); }));
  t.after(gateway.close);
  const client = gateway.open('AAPL', localOrigin);
  assert.deepEqual(await nextMessage(client, status('DISABLED')), { type: 'status', status: 'DISABLED', feed: 'iex' });
  const unknown = gateway.open('UNKNOWN', localOrigin);
  assert.equal((await nextMessage(unknown, status('UNSUPPORTED'))).type, 'status');
  for (const origin of [undefined, 'https://example.invalid', 'http://127.0.0.1:9999']) {
    const rejected = gateway.open('AAPL', origin);
    const [, response] = await once(rejected, 'unexpected-response');
    assert.equal(response.statusCode, 403);
    response.resume();
    rejected.on('error', () => undefined);
    rejected.terminate();
  }
});

test('shared Alpaca socket validates trades, clears cancellations and reconnects with active symbols', { timeout: 10000 }, async t => {
  const key = randomUUID();
  const secret = randomUUID();
  const upstream = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await once(upstream, 'listening');
  const url = `ws://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  let connections = 0;
  let session: WebSocket;
  let removed: string[] = [];
  upstream.on('connection', socket => {
    connections++;
    session = socket;
    const active = new Set<string>();
    socket.on('message', data => {
      const message = JSON.parse(data.toString());
      if (message.action === 'auth') {
        if (message.key !== key || message.secret !== secret) { socket.send(JSON.stringify([{ T: 'error', code: 402 }])); return; }
        socket.send(JSON.stringify([{ T: 'success', msg: 'authenticated' }]));
        return;
      }
      if (message.action === 'subscribe') for (const symbol of message.trades) active.add(symbol);
      if (message.action === 'unsubscribe') {
        removed = message.trades;
        for (const symbol of message.trades) active.delete(symbol);
      }
      socket.send(JSON.stringify([{ T: 'subscription', trades: [...active] }]));
    });
  });
  const gateway = await localGateway(new AlpacaTradeStream({ feed: 'sip', key, secret }, () => new WebSocket(url)));
  t.after(() => { gateway.close(); for (const socket of upstream.clients) socket.terminate(); upstream.close(); });
  const apple = gateway.open('AAPL', localOrigin);
  const microsoft = gateway.open('MSFT', localOrigin);
  await Promise.all([nextMessage(apple, status('WAITING')), nextMessage(microsoft, status('WAITING'))]);
  assert.equal(connections, 1);

  const marketTime = new Date().toISOString();
  const trade = { T: 't', S: 'AAPL', i: 1, x: 'V', p: 141.12, t: marketTime };
  const firstTrade = nextMessage(apple, message => message.type === 'trade');
  session!.send(JSON.stringify([trade, { ...trade, p: -1 }, { ...trade, t: '2020-01-01T00:00:00Z', p: 5 }, { ...trade, p: 6, S: 'UNKNOWN' }]));
  assert.deepEqual(await firstTrade, { type: 'trade', feed: 'sip', symbol: 'AAPL', price: '141.12', marketTime });
  const revoked = nextMessage(apple, message => message.type === 'status' && !!message.clearPrice);
  session!.send(JSON.stringify([{ T: 'x', S: 'AAPL', i: 1, x: 'V' }]));
  assert.equal((await revoked).type, 'status');

  const unsubscribe = once(session!, 'message');
  microsoft.close();
  await unsubscribe;
  assert.deepEqual(removed, ['MSFT']);
  const reconnectStatus = nextMessage(apple, status('RECONNECTING'));
  session!.terminate();
  await reconnectStatus;
  await nextMessage(apple, status('WAITING'));
  assert.equal(connections, 2);
  const resumedTrade = nextMessage(apple, message => message.type === 'trade');
  session!.send(JSON.stringify([{ ...trade, i: 2, p: 142 }]));
  assert.equal((await resumedTrade as { price: string }).price, '142');
  const blocked = nextMessage(apple, status('UNAVAILABLE'));
  session!.send(JSON.stringify([{ T: 'error', code: 409, msg: 'Provider entitlement message' }]));
  assert.deepEqual(await blocked, { type: 'status', status: 'UNAVAILABLE', feed: 'sip' });
});
