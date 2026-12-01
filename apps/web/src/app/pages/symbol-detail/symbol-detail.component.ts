import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, combineLatest, finalize, map, of, startWith, switchMap, tap } from 'rxjs';
import type { BarsResponse, DailyBar, DateRange } from '@tradepilot/shared-types';
import { ApiService, errorMessage } from '../../services/api.service';
import { FreshnessComponent } from '../../shared/freshness.component';
import { CandleChartComponent } from '../../shared/candle-chart.component';
import { SessionDatePipe } from '../../shared/session-date.pipe';
import { LivePriceComponent } from '../../shared/live-price.component';

@Component({
  selector: 'app-symbol-detail', standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, FreshnessComponent, CandleChartComponent, SessionDatePipe, LivePriceComponent],
  templateUrl: './symbol-detail.component.html',
})
export class SymbolDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ApiService);
  private readonly destroy = inject(DestroyRef);
  private readonly refresh = new Subject<void>();
  private range?: DateRange;
  private lastRequestedRange?: DateRange;
  readonly periods = [{ label: '1M', days: 30 }, { label: '3M', days: 90 }, { label: '6M', days: 180 }, { label: '1Y', days: 365 }];
  selectedPeriod: number | 'custom' = 90;
  customRangeOpen = false;
  symbol = '';
  data?: BarsResponse;
  from = '';
  to = '';
  loading = true;
  syncing = false;
  loadError = '';
  rangeError = '';
  syncError = '';
  notice = '';

  get lastBar(): DailyBar | undefined { return this.data?.bars.at(-1); }

  ngOnInit(): void {
    combineLatest([this.route.paramMap.pipe(map(params => params.get('symbol') || '')), this.refresh.pipe(startWith(undefined))]).pipe(
      tap(([symbol]) => {
        if (this.symbol !== symbol) {
          this.data = undefined;
          this.range = undefined;
          this.lastRequestedRange = undefined;
          this.selectedPeriod = 90;
          this.customRangeOpen = false;
          this.from = '';
          this.to = '';
          this.syncError = '';
          this.rangeError = '';
          this.notice = '';
        }
        this.symbol = symbol;
      }),
      switchMap(([symbol]) => {
        this.loading = true;
        this.loadError = '';
        return this.api.bars(symbol, this.range).pipe(
          catchError(error => { this.loadError = errorMessage(error); return of(null); }),
          finalize(() => { this.loading = false; }),
        );
      }), takeUntilDestroyed(this.destroy),
    ).subscribe(data => {
      if (data) { this.data = data; this.from = data.from; this.to = data.to; }
    });
  }

  reload(): void { this.refresh.next(); }

  setPeriod(days: number): void {
    if (!this.data || this.loading || this.syncing) return;
    this.to = this.data.freshness.marketDate;
    const from = new Date(Date.parse(this.to) - days * 86400000).toISOString().slice(0, 10);
    this.from = from < this.data.freshness.calendarFrom ? this.data.freshness.calendarFrom : from;
    this.selectedPeriod = days;
    this.customRangeOpen = false;
    this.rangeError = '';
    this.notice = '';
    this.range = { from: this.from, to: this.to };
    this.reload();
  }

  applyRange(): void {
    if (!this.data) return;
    if (!this.from || !this.to) { this.rangeError = 'Choose both a start and an end date.'; return; }
    if (this.from > this.to) { this.rangeError = 'The start date must be on or before the end date.'; return; }
    if (this.from < this.data.freshness.calendarFrom || this.to > this.data.freshness.marketDate) {
      this.rangeError = `Choose dates from ${this.data.freshness.calendarFrom} through ${this.data.freshness.marketDate}.`;
      return;
    }
    if (Date.parse(this.to) - Date.parse(this.from) > 365 * 86400000) {
      this.rangeError = 'Choose a range of no more than 366 days.';
      return;
    }
    this.rangeError = '';
    this.selectedPeriod = 'custom';
    this.notice = '';
    this.range = { from: this.from, to: this.to };
    this.reload();
  }

  sync(range?: DateRange): void {
    if (this.syncing || this.loading) return;
    this.lastRequestedRange = range;
    this.syncing = true;
    this.syncError = '';
    this.notice = '';
    this.api.sync(this.symbol, range).pipe(finalize(() => { this.syncing = false; }), takeUntilDestroyed(this.destroy)).subscribe({
      next: result => { this.notice = `Updated ${result.run.barCount} completed daily sessions.`; this.reload(); },
      error: error => { this.syncError = errorMessage(error); this.reload(); },
    });
  }

  retrySync(): void {
    const run = this.data?.lastSync;
    this.sync(this.syncError ? this.lastRequestedRange : run?.status === 'FAILED' ? { from: run.from, to: run.to } : undefined);
  }
}
