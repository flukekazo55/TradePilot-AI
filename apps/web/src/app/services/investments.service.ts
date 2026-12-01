import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { catchError, tap, throwError } from 'rxjs';
import type { Observable } from 'rxjs';
import type {
  DcaProjection, DcaRequest, FilingInput, MarketProxy, RebalanceInput, RebalanceResult, ResearchReport, FundDetails, FundOverview, FundScreenRequest, FundScreenResult, InvestmentAsset,
  PortfolioSummary, RiskAnswers, RiskAssessment, TransactionInput,
} from '@tradepilot/shared-types';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class InvestmentsApi {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/investments`;
  readonly unlocked = signal(false);
  readonly comparison = signal<string[]>([]);
  readonly profile = signal<RiskAssessment | null>(null);
  readonly watched = signal<string[]>([]);

  session() {
    return this.http.get<{ unlocked: boolean }>(`${this.base}/session`).pipe(tap(result => {
      this.unlocked.set(result.unlocked);
      if (!result.unlocked) this.clearPrivate();
    }));
  }

  unlock(key: string) {
    return this.http.post<void>(`${this.base}/session`, { key }).pipe(tap(() => this.unlocked.set(true)));
  }

  lock() { return this.privateRequest(this.http.delete<void>(`${this.base}/session`)).pipe(tap(() => this.clearPrivate())); }
  assets() { return this.http.get<InvestmentAsset[]>(`${this.base}/assets`); }
  funds() { return this.http.get<FundOverview[]>(`${this.base}/funds`); }
  fund(code: string) { return this.http.get<FundDetails>(`${this.base}/funds/${encodeURIComponent(code)}`); }
  screen(input: FundScreenRequest) { return this.http.post<FundScreenResult[]>(`${this.base}/screen`, input); }
  dca(input: DcaRequest) { return this.http.post<DcaProjection>(`${this.base}/dca`, input); }
  research(code: string) { return this.http.get<ResearchReport>(`${this.base}/research/${encodeURIComponent(code)}`); }
  market() { return this.http.get<MarketProxy[]>(`${this.base}/research/market`); }
  importFiling(filing: FilingInput) {
    return this.privateRequest(this.http.post<{ changed: number }>(`${this.base}/research/filings`, filing));
  }
  rebalance(input: RebalanceInput) {
    return this.privateRequest(this.http.post<RebalanceResult>(`${this.base}/portfolio/rebalance`, input));
  }
  getProfile() {
    return this.privateRequest(this.http.get<RiskAssessment | null>(`${this.base}/profile`))
      .pipe(tap(result => this.profile.set(result)));
  }
  saveProfile(input: RiskAnswers) {
    return this.privateRequest(this.http.put<RiskAssessment>(`${this.base}/profile`, input))
      .pipe(tap(result => this.profile.set(result)));
  }
  getWatchlist() {
    return this.privateRequest(this.http.get<string[]>(`${this.base}/watchlist`)).pipe(tap(result => this.watched.set(result)));
  }
  watch(code: string) {
    const url = `${this.base}/watchlist/${encodeURIComponent(code)}`;
    const request = this.watched().includes(code) ? this.http.delete<string[]>(url) : this.http.put<string[]>(url, {});
    return this.privateRequest(request).pipe(tap(result => this.watched.set(result)));
  }
  portfolio() { return this.privateRequest(this.http.get<PortfolioSummary>(`${this.base}/portfolio`)); }
  record(input: TransactionInput) {
    return this.privateRequest(this.http.post<{ inserted: number; duplicates: number }>(`${this.base}/transactions`, input));
  }
  importTransactions(csv: string) {
    return this.privateRequest(this.http.post<{ inserted: number; duplicates: number }>(`${this.base}/transactions/import`, { csv }));
  }
  exportTransactions() { return this.privateRequest(this.http.get(`${this.base}/transactions/export`, { responseType: 'blob' })); }
  importPrices(rows: Array<{ code: string; date: string; price: string; sourceUrl: string }>) {
    return this.privateRequest(this.http.post<{ changed: number }>(`${this.base}/prices`, { rows }));
  }

  private privateRequest<T>(request: Observable<T>): Observable<T> {
    return request.pipe(catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) this.clearPrivate();
      return throwError(() => error);
    }));
  }
  private clearPrivate(): void {
    this.unlocked.set(false);
    this.profile.set(null);
    this.watched.set([]);
  }
}
