import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { IncomingHttpHeaders, Server } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import type { LivePriceMessage } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { isAppRequest } from '../../common/local-request';
import { config } from '../../config';
import { SymbolsRepository } from '../symbols/symbols.repository';
import { InvestmentAccess } from '../investments/investment-access';
import { AlpacaTradeStream } from './alpaca-trade-stream';

export function attachLivePrices(server: Server, stream: AlpacaTradeStream, symbols: Pick<SymbolsRepository, 'get'>, port: number,
  hosted?: { origin: string; signedIn: (headers: IncomingHttpHeaders) => Promise<boolean> }): () => void {
  const clients = new Map<WebSocket, { responsive: boolean; headers: IncomingHttpHeaders }>();
  const wss = new WebSocketServer({
    server, path: '/api/live-prices', maxPayload: 1024, perMessageDeflate: false,
    verifyClient: ({ req }, done) => {
      if (!isAppRequest(req.headers, port, true, hosted?.origin)) return done(false, 403, 'Trusted origin required');
      const accept = () => clients.size >= 32 ? done(false, 503, 'Too many connections') : done(true);
      if (!hosted) { accept(); return; }
      void hosted.signedIn(req.headers).then(unlocked => {
        if (unlocked) accept();
        else done(false, 401, 'Unlock the workspace first');
      }, () => done(false, 503, 'Workspace unavailable'));
    },
  });
  const timer = setInterval(() => {
    for (const [socket, client] of clients) {
      if (!client.responsive) { socket.terminate(); continue; }
      if (socket.readyState !== WebSocket.OPEN) continue;
      client.responsive = false;
      socket.ping();
      if (hosted) void hosted.signedIn(client.headers).then(unlocked => {
        if (!unlocked) socket.close(1008, 'Workspace locked');
      }, () => socket.close(1011, 'Workspace unavailable'));
    }
  }, 30000);
  timer.unref();
  wss.on('connection', async (socket, request) => {
    const client = { responsive: true, headers: request.headers };
    clients.set(socket, client);
    let unsubscribe: (() => void) | undefined;
    socket.on('close', () => { clients.delete(socket); unsubscribe?.(); });
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { client.responsive = true; });
    // Subscriptions are fixed by the URL. The browser only receives messages.
    socket.on('message', () => socket.close(1008, 'Read-only stream'));
    const send = (message: LivePriceMessage): void => {
      if (socket.readyState !== WebSocket.OPEN) return;
      if (socket.bufferedAmount > 65536) { socket.terminate(); return; }
      socket.send(JSON.stringify(message));
    };
    const symbol = new URL(request.url || '', 'http://localhost').searchParams.get('symbol') || '';
    try {
      if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)) throw new ApiException(404, 'SYMBOL_NOT_FOUND', 'Unsupported symbol');
      await symbols.get(symbol);
      if (socket.readyState === WebSocket.OPEN) unsubscribe = stream.subscribe(symbol, send);
    } catch (error) {
      send({ type: 'status', feed: stream.config.feed, status: error instanceof ApiException && error.getStatus() === 404 ? 'UNSUPPORTED' : 'UNAVAILABLE' });
    }
  });
  return () => {
    clearInterval(timer);
    for (const socket of clients.keys()) socket.terminate();
    wss.close();
    stream.close();
  };
}

@Injectable()
export class LivePricesGateway implements OnModuleDestroy {
  private close?: () => void;

  constructor(private readonly symbols: SymbolsRepository, private readonly access: InvestmentAccess) {}

  attach(server: Server): void {
    const hosted = config.hostedOrigin ? { origin: config.hostedOrigin, signedIn: this.access.signedIn.bind(this.access) } : undefined;
    this.close = attachLivePrices(server, new AlpacaTradeStream(config.livePrices), this.symbols, config.port, hosted);
  }

  onModuleDestroy(): void { this.close?.(); }
}
