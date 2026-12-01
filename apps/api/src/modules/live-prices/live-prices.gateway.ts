import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Server } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import type { LivePriceMessage } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { isLocalRequest } from '../../common/local-request';
import { config } from '../../config';
import { SymbolsRepository } from '../symbols/symbols.repository';
import { AlpacaTradeStream } from './alpaca-trade-stream';

export function attachLivePrices(server: Server, stream: AlpacaTradeStream, symbols: Pick<SymbolsRepository, 'get'>, port: number): () => void {
  const clients = new Map<WebSocket, boolean>();
  const wss = new WebSocketServer({
    server, path: '/api/live-prices', maxPayload: 1024, perMessageDeflate: false,
    verifyClient: ({ req }, done) => {
      if (!isLocalRequest(req.headers, port, true)) return done(false, 403, 'Local origin required');
      if (clients.size >= 32) return done(false, 503, 'Too many local connections');
      done(true);
    },
  });
  const timer = setInterval(() => {
    for (const [socket, responsive] of clients) {
      if (!responsive) { socket.terminate(); continue; }
      if (socket.readyState !== WebSocket.OPEN) continue;
      clients.set(socket, false);
      socket.ping();
    }
  }, 30000);
  wss.on('connection', async (socket, request) => {
    clients.set(socket, true);
    let unsubscribe: (() => void) | undefined;
    socket.on('close', () => { clients.delete(socket); unsubscribe?.(); });
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => clients.set(socket, true));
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

  constructor(private readonly symbols: SymbolsRepository) {}

  attach(server: Server): void {
    this.close = attachLivePrices(server, new AlpacaTradeStream(config.livePrices), this.symbols, config.port);
  }

  onModuleDestroy(): void { this.close?.(); }
}
