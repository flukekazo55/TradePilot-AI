import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import type { FundamentalMetric, InvestmentAsset, MarketProxy, ResearchFactor, ResearchPrices, ResearchReport, TechnicalResearch } from '@tradepilot/shared-types';
import { errorMessage } from '../../services/api.service';
import { InvestmentsApi } from '../../services/investments.service';
import { InvestingUi } from './investing-ui';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './research.component.html',
})
export class ResearchComponent implements OnInit {
  readonly ui = inject(InvestingUi);
  private readonly api = inject(InvestmentsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  readonly assets = signal<InvestmentAsset[]>([]);
  readonly report = signal<ResearchReport | null>(null);
  readonly market = signal<MarketProxy[] | null>(null);
  readonly loading = signal(false);
  readonly marketLoading = signal(false);
  readonly error = signal('');
  readonly marketError = signal('');
  code = '';

  readonly technical: { id: keyof TechnicalResearch; name: string; type: 'money' | 'percent' | 'value' }[] = [
    { id: 'sma20', name: 'SMA 20', type: 'money' }, { id: 'sma50', name: 'SMA 50', type: 'money' },
    { id: 'sma200', name: 'SMA 200', type: 'money' }, { id: 'rsi14', name: 'RSI 14', type: 'value' },
    { id: 'support20', name: '20-session low', type: 'money' }, { id: 'resistance20', name: '20-session high', type: 'money' },
    { id: 'return20', name: '20-session return', type: 'percent' },
  ];

  readonly fundamentals: { id: FundamentalMetric; name: string; type?: 'percent' | 'money' }[] = [
    { id: 'grossMargin', name: 'Gross margin', type: 'percent' }, { id: 'operatingMargin', name: 'Operating margin', type: 'percent' },
    { id: 'netMargin', name: 'Net margin', type: 'percent' }, { id: 'roa', name: 'ROA', type: 'percent' },
    { id: 'roe', name: 'ROE', type: 'percent' }, { id: 'currentRatio', name: 'Current ratio' },
    { id: 'quickRatio', name: 'Quick ratio' }, { id: 'debtEquity', name: 'Debt / equity' },
    { id: 'freeCashFlowMillions', name: 'Free cash flow (million USD)', type: 'money' },
    { id: 'epsGrowth', name: 'Historical EPS growth', type: 'percent' }, { id: 'pe', name: 'P/E' },
    { id: 'pb', name: 'P/B' }, { id: 'ps', name: 'P/S' }, { id: 'historicalPeg', name: 'Historical PEG' },
    { id: 'dividendYield', name: 'Historical dividend yield', type: 'percent' },
  ];

  ngOnInit(): void { this.loadAssets(); }

  loadAssets(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.assets().pipe(finalize(() => {
      if (!this.assets().length) this.loading.set(false);
    }), takeUntilDestroyed(this.destroy)).subscribe({
      next: assets => {
        this.assets.set(assets);
        const requested = this.route.snapshot.queryParamMap.get('asset') ?? 'AAPL';
        const initial = assets.find(asset => asset.code === requested) ?? assets[0];
        this.loading.set(false);
        if (initial) this.load(initial.code);
      },
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }

  load(code = this.code): void {
    if (this.loading() || !code) return;
    this.code = code;
    this.error.set('');
    this.report.set(null);
    this.loading.set(true);
    this.api.research(code).pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      next: report => this.report.set(report),
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }

  loadMarket(): void {
    if (this.marketLoading()) return;
    this.marketError.set('');
    this.marketLoading.set(true);
    this.api.market().pipe(finalize(() => this.marketLoading.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      next: rows => this.market.set(rows),
      error: (error: unknown) => this.marketError.set(errorMessage(error)),
    });
  }

  format(value: string | null, type?: 'percent' | 'money' | 'value'): string {
    if (type === 'percent') return this.ui.percent(value);
    if (type === 'money') return this.ui.money(value, 'USD');
    return value ?? 'N/A';
  }

  priceStatus(prices: ResearchPrices): string {
    return this.ui.freshness(prices.status === 'CURRENT' ? 'RECENT' : prices.status);
  }

  source(prices: ResearchPrices): string {
    if (prices.source === 'ALPACA') return `Alpaca ${prices.feed?.toUpperCase()}`;
    if (prices.source === 'FUND_NAV') return 'Fund NAV';
    return this.ui.t('ราคาที่นำเข้าเอง', 'Manually imported closes');
  }

  conclusion(label: NonNullable<ResearchReport['conclusion']>['label']): string {
    return {
      POSITIVE: this.ui.t('หลักฐานเอนไปทางบวก', 'Positive evidence'),
      MIXED: this.ui.t('หลักฐานผสม', 'Mixed evidence'),
      NEGATIVE: this.ui.t('หลักฐานเอนไปทางลบ', 'Negative evidence'),
      INSUFFICIENT: this.ui.t('ข้อมูลยังไม่พอสรุป', 'Insufficient evidence'),
    }[label];
  }

  factor(id: ResearchFactor): string {
    return { TREND: this.ui.t('แนวโน้ม SMA 20 เทียบ 50', 'SMA 20 versus SMA 50'),
      NET_INCOME: this.ui.t('กำไรสุทธิ', 'Net earnings'), FREE_CASH_FLOW: this.ui.t('กระแสเงินสดอิสระ', 'Free cash flow') }[id];
  }

  marketName(code: string): string {
    return {
      IVV: this.ui.t('หุ้นใหญ่สหรัฐฯ (S&P 500)', 'US large-cap (S&P 500)'),
      XLK: this.ui.t('เทคโนโลยีสหรัฐฯ', 'US technology'),
      XLY: this.ui.t('สินค้าและบริการตามวัฏจักรผู้บริโภคสหรัฐฯ', 'US consumer discretionary'),
    }[code] ?? code;
  }
}
