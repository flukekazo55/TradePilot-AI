import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, of, switchMap, tap } from 'rxjs';
import type { FeaturedSymbol, WatchlistItem } from '@tradepilot/shared-types';
import { ApiService, errorMessage } from '../../services/api.service';
import { SessionDatePipe } from '../../shared/session-date.pipe';

@Component({
  selector: 'app-home', standalone: true, imports: [CommonModule, RouterLink, SessionDatePipe],
  templateUrl: './home.component.html', styleUrl: './home.component.css', host: { lang: 'th' },
})
export class HomeComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly destroy = inject(DestroyRef);
  readonly categories = [
    { id: 'TECH', label: 'เทคโนโลยี (Tech)', description: 'เริ่มจากอุปกรณ์ ซอฟต์แวร์ และชิปที่คุณคุ้นเคย' },
    { id: 'AUTOMOTIVE', label: 'ยานยนต์ (Automotive)', description: 'รู้จักธุรกิจเบื้องหลังแบรนด์รถยนต์ ทั้งรถใช้น้ำมัน ไฮบริด และรถไฟฟ้า' },
  ] as const;
  category: FeaturedSymbol['category'] = 'TECH';
  symbols: FeaturedSymbol[] = [];
  watched: Record<string, WatchlistItem | undefined> = {};
  pending: Record<string, boolean | undefined> = {};
  cardErrors: Record<string, string | undefined> = {};
  loading = true;
  error = '';
  notice = '';

  get visibleSymbols(): FeaturedSymbol[] { return this.symbols.filter(item => item.category === this.category); }
  get categoryDescription(): string { return this.categories.find(item => item.id === this.category)!.description; }
  count(category: FeaturedSymbol['category']): number { return this.symbols.filter(item => item.category === category).length; }
  trackSymbol(_index: number, item: FeaturedSymbol): string { return item.symbol; }
  ngOnInit(): void { this.load(); }

  load(): void {
    if (Object.values(this.pending).some(Boolean)) return;
    this.loading = true;
    this.error = '';
    forkJoin({ symbols: this.api.featuredSymbols(), watchlist: this.api.watchlist() }).pipe(
      finalize(() => { this.loading = false; }), takeUntilDestroyed(this.destroy),
    ).subscribe({
      next: result => {
        this.symbols = result.symbols;
        this.watched = Object.fromEntries(result.watchlist.map(item => [item.symbol.symbol, item]));
      },
      error: error => { this.error = `โหลดรายชื่อหุ้นและรายการติดตามไม่สำเร็จ กรุณาลองอีกครั้ง · ${errorMessage(error)}`; },
    });
  }

  needsSync(symbol: string): boolean {
    const item = this.watched[symbol];
    return !item || item.freshness.status !== 'FRESH' || item.lastSync?.status === 'FAILED' || !!this.cardErrors[symbol];
  }

  followLabel(symbol: string): string {
    if (this.pending[symbol]) return 'กำลังโหลดกราฟ…';
    if (!this.watched[symbol]) return this.cardErrors[symbol] ? 'ลองติดตามอีกครั้ง' : 'ติดตามหุ้นนี้';
    return this.needsSync(symbol) ? 'โหลดกราฟจำลอง' : 'ติดตามแล้ว';
  }

  follow(symbol: string): void {
    if (this.loading || this.error || this.pending[symbol] || !this.needsSync(symbol)) return;
    this.pending[symbol] = true;
    delete this.cardErrors[symbol];
    const existing = this.watched[symbol];
    (existing ? of(existing) : this.api.put(symbol)).pipe(
      tap(item => { this.watched[symbol] = item; }),
      switchMap(() => this.api.sync(symbol)),
      finalize(() => { delete this.pending[symbol]; }), takeUntilDestroyed(this.destroy),
    ).subscribe({
      next: result => {
        this.watched[symbol] = { ...this.watched[symbol]!, series: result.series, freshness: result.freshness, lastSync: result.run };
        this.notice = `ติดตาม ${symbol} แล้ว เปิดดูกราฟจำลองได้เลย`;
      },
      error: error => {
        const context = this.watched[symbol] ? 'เพิ่มเข้า Watchlist แล้ว แต่ยังโหลดกราฟไม่สำเร็จ' : 'ยังเพิ่มเข้า Watchlist ไม่สำเร็จ';
        this.cardErrors[symbol] = `${context} · ${errorMessage(error)}`;
      },
    });
  }
}
