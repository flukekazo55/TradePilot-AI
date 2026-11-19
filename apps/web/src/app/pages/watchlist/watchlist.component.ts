import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, finalize, of, startWith, switchMap, tap } from 'rxjs';
import type { SymbolInfo, WatchlistItem } from '@tradepilot/shared-types';
import { ApiService, errorMessage } from '../../services/api.service';
import { FreshnessComponent } from '../../shared/freshness.component';
import { SessionDatePipe } from '../../shared/session-date.pipe';

type PendingAction = 'adding' | 'saving' | 'syncing' | 'removing';
interface ItemError { message: string; retry: 'sync' | 'save' | 'remove' }

@Component({
  selector: 'app-watchlist', standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, FreshnessComponent, SessionDatePipe],
  templateUrl: './watchlist.component.html',
})
export class WatchlistComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly destroy = inject(DestroyRef);
  private readonly refresh = new Subject<void>();
  @ViewChild('symbolDialog') private symbolDialog!: ElementRef<HTMLDialogElement>;
  readonly search = new FormControl('', { nonNullable: true });
  items: WatchlistItem[] = [];
  matches: SymbolInfo[] = [];
  loading = true;
  searching = true;
  searchError = '';
  addError = '';
  error = '';
  notice = '';
  pending: Record<string, PendingAction | undefined> = {};
  notesDrafts: Record<string, string> = {};
  rowErrors: Record<string, ItemError | undefined> = {};
  confirming: string | null = null;

  get freshCount(): number { return this.items.filter(item => item.freshness.status === 'FRESH').length; }
  get adding(): boolean { return Object.values(this.pending).includes('adding'); }
  watched(symbol: string): boolean { return this.items.some(item => item.symbol.symbol === symbol); }

  ngOnInit(): void {
    this.refresh.pipe(
      startWith(undefined),
      switchMap(() => {
        this.loading = true;
        this.error = '';
        return this.api.watchlist().pipe(
          catchError(error => { this.error = errorMessage(error); return of(null); }),
          finalize(() => { this.loading = false; }),
        );
      }), takeUntilDestroyed(this.destroy),
    ).subscribe(items => {
      if (!items) return;
      this.items = items;
      for (const item of items) this.notesDrafts[item.symbol.symbol] ??= item.notes;
    });
    this.search.valueChanges.pipe(
      startWith(''), debounceTime(200), distinctUntilChanged(),
      switchMap(query => {
        this.searching = true;
        this.searchError = '';
        return this.api.symbols(query).pipe(
          catchError(error => { this.searchError = errorMessage(error); return of([]); }),
          finalize(() => { this.searching = false; }),
        );
      }), takeUntilDestroyed(this.destroy),
    ).subscribe(matches => { this.matches = matches; });
  }

  openPicker(): void {
    this.addError = '';
    this.search.setValue('');
    this.symbolDialog.nativeElement.showModal();
  }

  closePicker(): void { this.symbolDialog.nativeElement.close(); }

  keepDialogFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = this.symbolDialog.nativeElement;
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'))
      .filter(control => control.getClientRects().length > 0);
    const first = controls[0];
    const last = controls.at(-1);
    const active = dialog.ownerDocument.activeElement;
    if (event.shiftKey && active === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first?.focus(); }
  }

  reload(): void { this.refresh.next(); }

  retrySearch(): void {
    this.searching = true;
    this.api.symbols(this.search.value).pipe(finalize(() => { this.searching = false; }), takeUntilDestroyed(this.destroy))
      .subscribe({ next: matches => { this.matches = matches; this.searchError = ''; }, error: error => { this.searchError = errorMessage(error); } });
  }

  add(symbol: string): void {
    if (this.pending[symbol] || this.watched(symbol)) return;
    this.pending[symbol] = 'adding';
    this.addError = '';
    let added = false;
    this.api.put(symbol).pipe(
      tap(item => {
        added = true;
        this.items = [...this.items.filter(existing => existing.symbol.symbol !== symbol), item].sort((a, b) => a.symbol.symbol.localeCompare(b.symbol.symbol));
        this.notesDrafts[symbol] = item.notes;
        this.closePicker();
        this.notice = `${symbol} added. Loading its daily prices…`;
        this.pending[symbol] = 'syncing';
      }),
      switchMap(() => this.api.sync(symbol)),
      finalize(() => { delete this.pending[symbol]; }), takeUntilDestroyed(this.destroy),
    ).subscribe({
      next: result => { this.notice = `${symbol} is ready. ${result.run.barCount} daily sessions updated.`; this.reload(); },
      error: error => {
        if (added) {
          this.rowErrors[symbol] = { message: errorMessage(error), retry: 'sync' };
          this.notice = `${symbol} is on your watchlist. Retry to load its prices.`;
          this.reload();
        } else this.addError = errorMessage(error);
      },
    });
  }

  save(item: WatchlistItem): void {
    const symbol = item.symbol.symbol;
    if (this.pending[symbol]) return;
    const notes = this.notesDrafts[symbol] ?? item.notes;
    this.pending[symbol] = 'saving';
    delete this.rowErrors[symbol];
    this.api.put(symbol, notes).pipe(finalize(() => { delete this.pending[symbol]; }), takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        const current = this.items.find(existing => existing.symbol.symbol === symbol);
        if (current) current.notes = notes;
        this.notice = `Notes saved for ${symbol}.`;
      },
      error: error => { this.rowErrors[symbol] = { message: errorMessage(error), retry: 'save' }; },
    });
  }

  sync(symbol: string): void {
    if (this.pending[symbol]) return;
    this.pending[symbol] = 'syncing';
    delete this.rowErrors[symbol];
    this.api.sync(symbol).pipe(finalize(() => { delete this.pending[symbol]; }), takeUntilDestroyed(this.destroy)).subscribe({
      next: result => { this.notice = `${symbol} is ready. ${result.run.barCount} daily sessions updated.`; this.reload(); },
      error: error => {
        this.rowErrors[symbol] = { message: errorMessage(error), retry: 'sync' };
        this.notice = `${symbol} is on your watchlist. Retry to load its prices.`;
        this.reload();
      },
    });
  }

  remove(symbol: string): void {
    if (this.pending[symbol]) return;
    this.pending[symbol] = 'removing';
    delete this.rowErrors[symbol];
    this.api.remove(symbol).pipe(finalize(() => { delete this.pending[symbol]; }), takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        this.confirming = null;
        delete this.notesDrafts[symbol];
        delete this.rowErrors[symbol];
        this.notice = `${symbol} removed. Its price history is still available.`;
        this.reload();
      },
      error: error => { this.rowErrors[symbol] = { message: errorMessage(error), retry: 'remove' }; },
    });
  }

  retry(item: WatchlistItem): void {
    const action = this.rowErrors[item.symbol.symbol]?.retry;
    if (action === 'save') this.save(item);
    else if (action === 'remove') this.remove(item.symbol.symbol);
    else this.sync(item.symbol.symbol);
  }
}
