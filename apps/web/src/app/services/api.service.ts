import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import type { Observable } from 'rxjs';
import type { ApiError, BarsResponse, DateRange, FeaturedSymbol, PracticeRequest, PracticeResponse, SymbolInfo, SyncResponse, WatchlistItem } from '@tradepilot/shared-types';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;
  symbols(query: string): Observable<SymbolInfo[]> { return this.http.get<SymbolInfo[]>(`${this.base}/symbols`, { params: { query } }); }
  featuredSymbols(): Observable<FeaturedSymbol[]> { return this.http.get<FeaturedSymbol[]>(`${this.base}/symbols/featured`); }
  watchlist(): Observable<WatchlistItem[]> { return this.http.get<WatchlistItem[]>(`${this.base}/watchlist`); }
  put(symbol: string, notes?: string): Observable<WatchlistItem> { return this.http.put<WatchlistItem>(`${this.base}/watchlist/${encodeURIComponent(symbol)}`, notes === undefined ? {} : { notes }); }
  remove(symbol: string): Observable<void> { return this.http.delete<void>(`${this.base}/watchlist/${encodeURIComponent(symbol)}`); }
  bars(symbol: string, range?: DateRange): Observable<BarsResponse> {
    const params = range ? new HttpParams().set('from', range.from).set('to', range.to) : undefined;
    return this.http.get<BarsResponse>(`${this.base}/market-data/${encodeURIComponent(symbol)}/bars`, { params });
  }
  sync(symbol: string, range?: DateRange): Observable<SyncResponse> { return this.http.post<SyncResponse>(`${this.base}/market-data/${encodeURIComponent(symbol)}/sync`, range || {}); }
  practice(): Observable<PracticeResponse> { return this.http.get<PracticeResponse>(`${this.base}/learning/practice`); }
  practiceAction(request: PracticeRequest): Observable<PracticeResponse> { return this.http.post<PracticeResponse>(`${this.base}/learning/practice/actions`, request); }
}

export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as Partial<ApiError> | null;
    if (body && typeof body.code === 'string' && typeof body.message === 'string') {
      return `${body.message}${body.retryAfterSeconds ? ` Retry after ${body.retryAfterSeconds} seconds.` : ''} (${body.code})`;
    }
    if (error.status === 0 || error.status >= 500) return 'The API is unavailable. Check that the API and database are running, then retry.';
  }
  return 'The request failed. Please retry.';
}
