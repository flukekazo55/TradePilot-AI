import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import type { LivePriceFeed, LivePriceMessage, LivePriceStatus } from '@tradepilot/shared-types';
import { environment } from '../../environments/environment';

export interface LivePriceView {
  status: LivePriceStatus | 'RECEIVING';
  feed?: LivePriceFeed;
  trade?: Extract<LivePriceMessage, { type: 'trade' }>;
}

@Injectable({ providedIn: 'root' })
export class LivePricesService {
  watch(symbol: string): Observable<LivePriceView> {
    return new Observable(subscriber => {
      const url = new URL(`${environment.apiUrl}/live-prices`, window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('symbol', symbol);
      let current: LivePriceView = { status: 'CONNECTING' };
      let retry: ReturnType<typeof setTimeout> | undefined;
      let retryMs = 1000;
      let socket: WebSocket;
      const publish = (view: LivePriceView): void => { current = view; subscriber.next(view); };
      const connect = (): void => {
        socket = new WebSocket(url);
        socket.onmessage = event => {
          if (typeof event.data !== 'string') return;
          let message: LivePriceMessage;
          try { message = JSON.parse(event.data); } catch { return; }
          if (message?.feed !== 'iex' && message?.feed !== 'sip') return;
          retryMs = 1000;
          if (message.type === 'trade' && message.symbol === symbol) {
            publish({ status: 'RECEIVING', feed: message.feed, trade: message });
          } else if (message.type === 'status') {
            publish({ status: message.status, feed: message.feed, trade: message.clearPrice ? undefined : current.trade });
          }
        };
        socket.onclose = () => {
          publish({ ...current, status: 'RECONNECTING' });
          retry = setTimeout(connect, retryMs);
          retryMs = Math.min(30000, retryMs * 2);
        };
      };
      publish(current);
      connect();
      return () => {
        clearTimeout(retry);
        socket.onmessage = socket.onclose = null;
        socket.close();
      };
    });
  }
}
