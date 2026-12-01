import WebSocket from 'ws';
import type { LivePriceFeed, LivePriceMessage, LivePriceStatus } from '@tradepilot/shared-types';

type Send = (message: LivePriceMessage) => void;
type Trade = Extract<LivePriceMessage, { type: 'trade' }>;
type StreamConfig = { feed: LivePriceFeed; key?: string; secret?: string };
type CachedTrade = { message: Trade; timestamp: number; tradeId: number; exchange: string };

const US_TRADE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;
const SUBSCRIPTION_LIMIT = 30;

export class AlpacaTradeStream {
  private readonly listeners = new Map<string, Set<Send>>();
  private readonly lastTrades = new Map<string, CachedTrade>();
  private readonly queuedTrades = new Set<string>();
  private sent = new Set<string>();
  private confirmed = new Set<string>();
  private socket?: WebSocket;
  private retry?: NodeJS.Timeout;
  private handshake?: NodeJS.Timeout;
  private heartbeat?: NodeJS.Timeout;
  private flush?: NodeJS.Timeout;
  private retryMs = 1000;
  private authenticated = false;
  private unavailable = false;

  constructor(
    readonly config: StreamConfig,
    private readonly connect = (feed: LivePriceFeed) => new WebSocket(`wss://stream.data.alpaca.markets/v2/${feed}`, {
      handshakeTimeout: 8000, maxPayload: 1024 * 1024, perMessageDeflate: false,
    }),
  ) {}

  subscribe(symbol: string, send: Send): () => void {
    if (!this.config.key || !this.config.secret) { send(this.status('DISABLED')); return () => undefined; }
    if (!this.listeners.has(symbol) && this.listeners.size >= SUBSCRIPTION_LIMIT) {
      send(this.status('UNAVAILABLE'));
      return () => undefined;
    }
    const subscribers = this.listeners.get(symbol) || new Set<Send>();
    this.listeners.set(symbol, subscribers);
    subscribers.add(send);
    send(this.status(this.unavailable ? 'UNAVAILABLE' : this.retry ? 'RECONNECTING' : this.confirmed.has(symbol) ? 'WAITING' : 'CONNECTING'));
    const latest = this.lastTrades.get(symbol);
    if (latest && this.confirmed.has(symbol)) send(latest.message);
    if (!this.socket && !this.retry && !this.unavailable) this.open();
    this.updateSubscriptions();
    return () => {
      subscribers.delete(send);
      if (subscribers.size) return;
      this.listeners.delete(symbol);
      this.lastTrades.delete(symbol);
      this.queuedTrades.delete(symbol);
      if (!this.listeners.size) this.close();
      else this.updateSubscriptions();
    };
  }

  close(): void {
    clearTimeout(this.retry);
    clearTimeout(this.flush);
    this.retry = this.flush = undefined;
    this.listeners.clear();
    this.lastTrades.clear();
    this.queuedTrades.clear();
    const socket = this.socket;
    this.socket = undefined;
    this.resetConnection();
    socket?.terminate();
    this.retryMs = 1000;
    this.unavailable = false;
  }

  private status(status: LivePriceStatus, clearPrice?: true): LivePriceMessage {
    return { type: 'status', feed: this.config.feed, status, clearPrice };
  }

  private publish(symbol: string, message: LivePriceMessage): void {
    for (const listener of this.listeners.get(symbol) || []) listener(message);
  }

  private broadcast(status: LivePriceStatus, clearPrice?: true): void {
    for (const symbol of this.listeners.keys()) this.publish(symbol, this.status(status, clearPrice));
  }

  private open(): void {
    this.broadcast('CONNECTING');
    const socket = this.connect(this.config.feed);
    this.socket = socket;
    this.handshake = setTimeout(() => socket.terminate(), 8000);
    let responsive = true;
    socket.on('open', () => {
      socket.send(JSON.stringify({ action: 'auth', key: this.config.key, secret: this.config.secret }));
      this.heartbeat = setInterval(() => {
        if (!responsive) { socket.terminate(); return; }
        responsive = false;
        socket.ping();
      }, 20000);
    });
    socket.on('pong', () => { responsive = true; });
    socket.on('error', () => { socket.terminate(); });
    socket.on('message', (raw, binary) => {
      if (this.socket !== socket || binary) return;
      let batch: unknown;
      try { batch = JSON.parse(raw.toString()); } catch { return; }
      if (!Array.isArray(batch)) return;
      for (const entry of batch) {
        if (this.unavailable) break;
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) this.process(entry as Record<string, unknown>);
      }
    });
    socket.on('close', () => {
      if (this.socket !== socket) return;
      this.socket = undefined;
      this.resetConnection();
      this.lastTrades.clear();
      this.broadcast(this.unavailable ? 'UNAVAILABLE' : 'RECONNECTING');
      if (this.unavailable || !this.listeners.size) return;
      this.retry = setTimeout(() => { this.retry = undefined; this.open(); }, this.retryMs);
      this.retryMs = Math.min(30000, this.retryMs * 2);
    });
  }

  private resetConnection(): void {
    clearTimeout(this.handshake);
    clearInterval(this.heartbeat);
    clearTimeout(this.flush);
    this.flush = undefined;
    this.queuedTrades.clear();
    this.authenticated = false;
    this.sent.clear();
    this.confirmed.clear();
  }

  private updateSubscriptions(): void {
    if (!this.authenticated || this.socket?.readyState !== WebSocket.OPEN) return;
    const remove = [...this.sent].filter(symbol => !this.listeners.has(symbol));
    const add = [...this.listeners.keys()].filter(symbol => !this.sent.has(symbol));
    if (remove.length) this.socket.send(JSON.stringify({ action: 'unsubscribe', trades: remove }));
    if (add.length) this.socket.send(JSON.stringify({ action: 'subscribe', trades: add }));
    this.sent = new Set(this.listeners.keys());
  }

  private process(entry: Record<string, unknown>): void {
    if (entry.T === 'success' && entry.msg === 'authenticated') {
      clearTimeout(this.handshake);
      this.authenticated = true;
      this.updateSubscriptions();
    } else if (entry.T === 'error') {
      this.unavailable = [400, 401, 402, 403, 405, 409, 410].some(code => code === entry.code);
      this.socket?.terminate();
    } else if (this.authenticated && entry.T === 'subscription' && Array.isArray(entry.trades)) {
      this.retryMs = 1000;
      const confirmed = new Set(entry.trades.filter((symbol): symbol is string => typeof symbol === 'string'));
      for (const symbol of this.listeners.keys()) {
        if (confirmed.has(symbol) && !this.confirmed.has(symbol)) {
          this.publish(symbol, this.status('WAITING'));
        }
      }
      this.confirmed = confirmed;
    } else if (typeof entry.S === 'string' && this.confirmed.has(entry.S) && this.listeners.has(entry.S)) {
      this.processTrade(entry.S, entry);
    }
  }

  private processTrade(symbol: string, entry: Record<string, unknown>): void {
    const previous = this.lastTrades.get(symbol);
    if ((entry.T === 'c' || entry.T === 'x') && previous && entry.x === previous.exchange
      && (entry.T === 'c' ? entry.oi : entry.i) === previous.tradeId) {
      this.lastTrades.delete(symbol);
      this.queuedTrades.delete(symbol);
      this.publish(symbol, this.status('WAITING', true));
      return;
    }
    if (entry.T !== 't' || typeof entry.p !== 'number' || !Number.isFinite(entry.p) || entry.p <= 0
      || typeof entry.t !== 'string' || !US_TRADE_TIME.test(entry.t) || typeof entry.i !== 'number' || typeof entry.x !== 'string') return;
    const timestamp = Date.parse(entry.t);
    if (!Number.isFinite(timestamp) || timestamp > Date.now() + 30000 || (previous && timestamp < previous.timestamp)) return;
    const message: Trade = { type: 'trade', feed: this.config.feed, symbol, price: String(entry.p), marketTime: entry.t };
    this.lastTrades.set(symbol, { message, timestamp, tradeId: entry.i, exchange: entry.x });
    this.queuedTrades.add(symbol);
    // Coalesce a busy feed to the most recent trade per symbol every quarter second.
    this.flush ??= setTimeout(() => {
      this.flush = undefined;
      for (const ticker of this.queuedTrades) {
        const last = this.lastTrades.get(ticker);
        if (last) this.publish(ticker, last.message);
      }
      this.queuedTrades.clear();
    }, 250);
  }
}
