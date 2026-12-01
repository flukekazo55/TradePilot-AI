import { AsyncPipe, DatePipe, DecimalPipe } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { map, timer } from 'rxjs';
import type { Observable } from 'rxjs';
import { LivePricesService, type LivePriceView } from '../services/live-prices.service';

@Component({
  selector: 'app-live-price', standalone: true, imports: [AsyncPipe, DatePipe, DecimalPipe],
  host: { lang: 'th' },
  template: `
    @if (updates | async; as view) {
      @let currentTime = now | async;
      <section class="chart-panel live-price-panel" aria-label="ราคาซื้อขายล่าสุด">
        <div class="live-price-heading">
          <h2>
            ราคาซื้อขายล่าสุด
          </h2>
          <span class="chip" [class.positive]="isRecent(view, currentTime)" [class.warning]="view.status === 'RECONNECTING' || view.status === 'UNAVAILABLE'">
            {{ statusText(view, currentTime) }}
          </span>
        </div>
        @if (view.trade; as trade) {
          <p class="live-price-value">
            {{ trade.price | number:'1.2-6' }} <small>USD</small>
          </p>
          <p class="live-price-caption">
            เวลาเกิดรายการ {{ trade.marketTime | date:'dd/MM/yyyy HH:mm:ss':'+0700' }} (เวลาไทย)
          </p>
          <p class="live-price-caption">
            ราคาที่จับคู่ซื้อขายแล้ว ราคาเสนอซื้อและขาย ณ ตอนนี้อาจต่างกัน
          </p>
        } @else {
          <p class="live-price-caption">
            {{ detailText(view.status) }}
          </p>
        }
        @if (view.feed) {
          <p class="live-price-caption">
            <a href="https://docs.alpaca.markets/us/docs/market-data-faq" target="_blank" rel="noopener noreferrer">Alpaca Market Data</a>
            · {{ view.feed.toUpperCase() }} · {{ view.feed === 'iex' ? 'รายการซื้อขายจากตลาด IEX' : 'รายการซื้อขายรวมจากหลายตลาดสหรัฐฯ' }}
          </p>
        }
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .live-price-heading { display: flex; align-items: center; flex-wrap: wrap; gap: .6rem; }
    .live-price-value { color: var(--text); font-size: clamp(1.75rem, 4vw, 2.25rem); font-weight: 650; margin-top: .35rem; font-variant-numeric: tabular-nums; }
    .live-price-value small, .live-price-caption { color: var(--muted); font-size: .875rem; font-weight: 400; }
    .live-price-caption { margin-top: .45rem; line-height: 1.7; }
    .live-price-caption a { color: var(--primary); text-decoration: underline; text-underline-offset: .2em; }
  `,
})
export class LivePriceComponent {
  private readonly livePrices = inject(LivePricesService);
  readonly now = timer(0, 1000).pipe(map(() => Date.now()));
  updates?: Observable<LivePriceView>;

  @Input({ required: true }) set symbol(value: string) { this.updates = this.livePrices.watch(value); }

  isRecent(view: LivePriceView, now: number | null): boolean {
    return view.status === 'RECEIVING' && !!view.trade && (now ?? Date.now()) - Date.parse(view.trade.marketTime) <= 120000;
  }

  statusText(view: LivePriceView, now: number | null): string {
    if (this.isRecent(view, now)) return 'ได้รับราคาสด';
    if (view.trade && view.status === 'RECEIVING') return 'ยังไม่มีราคาใหม่';
    switch (view.status) {
      case 'DISABLED': return 'ยังไม่เปิดใช้';
      case 'WAITING': return 'รอรายการซื้อขาย';
      case 'RECONNECTING': return 'กำลังเชื่อมต่อใหม่';
      case 'UNSUPPORTED': return 'ไม่รองรับหุ้นนี้';
      case 'UNAVAILABLE': return 'แหล่งข้อมูลไม่พร้อม';
      default: return 'กำลังเชื่อมต่อ';
    }
  }

  detailText(status: LivePriceView['status']): string {
    switch (status) {
      case 'DISABLED': return 'ตั้งค่า Alpaca API key ที่เซิร์ฟเวอร์เพื่อรับราคาสด';
      case 'UNAVAILABLE': return 'ตรวจ API key และสิทธิ์ของ feed ที่เลือก';
      case 'UNSUPPORTED': return 'ตรวจชื่อย่อหุ้นในรายการที่รองรับ';
      case 'WAITING': return 'ราคาจะแสดงเมื่อมีรายการซื้อขายใหม่จาก feed นี้';
      default: return 'ราคาจะแสดงเมื่อเชื่อมต่อและได้รับรายการซื้อขาย';
    }
  }
}
