import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import type { AssetCategory, FundDetails, FundOverview, FundScreenRequest, FundScreenResult } from '@tradepilot/shared-types';
import { InvestmentsApi } from '../../services/investments.service';
import { errorMessage } from '../../services/api.service';
import { InvestingUi, scbEasyGuide } from './investing-ui';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './funds.component.html',
})
export class FundsComponent implements OnInit {
  readonly ui = inject(InvestingUi);
  readonly api = inject(InvestmentsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  readonly compare = this.route.snapshot.data['compare'] === true;
  readonly guide = scbEasyGuide;
  readonly platformOptions = ['SCB_EASY', 'FUND_CLICK', 'ANY'] as const;
  readonly filters: FundScreenRequest = { initial: '500', monthly: '500', maxRisk: 4, horizon: 5,
    liquidity: 4, objective: 'PRESERVE', platform: 'SCB_EASY' };
  readonly data = signal<FundScreenResult[] | null>(null);
  readonly selected = computed(() => (this.data() ?? []).filter(row => this.api.comparison().includes(row.fund.code)).map(row => row.fund));
  readonly loading = signal(false);
  readonly error = signal('');
  readonly details = signal<FundDetails | null>(null);
  readonly detailCode = signal('');
  readonly pendingWatch = signal(false);
  readonly detailLoading = signal(false);
  readonly detailsError = signal('');
  query = '';
  category: AssetCategory | '' = '';
  eligibleOnly = false;
  watchedOnly = false;
  sort = 'risk';

  constructor() {
    effect(() => {
      if (!this.api.unlocked()) return;
      this.api.getProfile().pipe(takeUntilDestroyed(this.destroy)).subscribe({
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
      this.api.getWatchlist().pipe(takeUntilDestroyed(this.destroy)).subscribe({
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
    });
  }

  ngOnInit(): void { this.screen(); }

  screen(): void {
    if (this.loading()) return;
    this.error.set('');
    this.loading.set(true);
    this.api.screen({ ...this.filters }).pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      next: data => this.data.set(data),
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }

  applyProfile(): void {
    const profile = this.api.profile();
    if (!profile) return;
    this.filters.maxRisk = profile.suggestedFundRisk;
    this.filters.monthly = profile.answers.monthly;
    this.filters.horizon = profile.answers.horizon;
    this.filters.objective = profile.answers.objective;
    this.filters.liquidity = [0, 1, 2, 5, 30][profile.answers.liquidity];
    this.screen();
  }

  get categories(): AssetCategory[] { return [...new Set((this.data() ?? []).map(row => row.fund.category))]; }

  get visible(): FundScreenResult[] {
    const query = this.query.trim().toLowerCase();
    const rows = (this.data() ?? []).filter(({ fund, eligible }) =>
      [fund.code, fund.name, fund.nameEn].some(name => name.toLowerCase().includes(query)) &&
      (!this.category || fund.category === this.category) && (!this.eligibleOnly || eligible) &&
      (!this.watchedOnly || this.api.watched().includes(fund.code)));
    if (this.sort === 'fee') rows.sort((a, b) => this.fee(a.fund) - this.fee(b.fund) || a.fund.code.localeCompare(b.fund.code));
    if (this.sort === 'code') rows.sort((a, b) => a.fund.code.localeCompare(b.fund.code));
    return rows;
  }

  private fee(fund: FundOverview): number { return Number(fund.expenseRatio ?? Infinity); }

  toggleCompare(code: string): void {
    this.api.comparison.update(selected => selected.includes(code) ? selected.filter(item => item !== code) : [...selected, code].slice(0, 3));
  }

  watch(code: string): void {
    if (!this.api.unlocked() || this.pendingWatch()) return;
    this.error.set('');
    this.pendingWatch.set(true);
    this.api.watch(code).pipe(finalize(() => this.pendingWatch.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }

  showDetails(code: string): void {
    if (this.detailLoading()) return;
    if (this.detailCode() === code && !this.detailsError()) {
      this.detailCode.set('');
      this.details.set(null);
      return;
    }
    this.detailCode.set(code);
    this.details.set(null);
    this.detailsError.set('');
    this.detailLoading.set(true);
    this.api.fund(code).pipe(finalize(() => this.detailLoading.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      next: fund => this.details.set(fund),
      error: (error: unknown) => this.detailsError.set(errorMessage(error)),
    });
  }

  get sharedExposure(): string[] {
    const counts = new Map<string, number>();
    for (const fund of this.selected()) {
      for (const label of fund.exposure) counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts].filter(([, count]) => count > 1).map(([label]) => label);
  }

  get metricNames(): string[] {
    const t = this.ui.t.bind(this.ui);
    return [t('ประเภทกองทุน', 'Fund category'), t('บลจ.', 'Fund manager'), t('นโยบาย', 'Investment policy'),
      t('ระดับความเสี่ยงกองทุน', 'Official fund risk'), t('ซื้อครั้งแรกขั้นต่ำ', 'Initial minimum'),
      t('ซื้อครั้งถัดไปขั้นต่ำ', 'Subsequent minimum'), t('ช่องทางตามเอกสาร', 'Documented platforms'), 'NAV',
      t('วันที่ NAV / สถานะ', 'NAV date and status'), t('รับเงินขายคืน', 'Redemption settlement'),
      t('จัดการ / ปี', 'Management fee / year'), t('ค่าใช้จ่ายรวม / ปี', 'Total expense ratio / year'),
      t('ค่าซื้อ', 'Subscription fee'), t('ค่าขายคืน', 'Redemption fee'), t('ค่าใช้จ่ายซื้อขายหลักทรัพย์', 'Transaction expense'),
      t('ดัชนีชี้วัด', 'Benchmark'), t('สกุลเงินสินทรัพย์', 'Currency exposure'), t('ป้องกันค่าเงิน', 'FX hedging'),
      'Maximum drawdown', '1M', '3M', '6M', '1Y', '3Y', '5Y', t('ข้อมูล Factsheet ณ', 'Factsheet as of'),
      t('วันที่ตรวจสอบเอกสาร', 'Source checked on')];
  }

  metrics(fund: FundOverview): string[] {
    const ui = this.ui;
    return [ui.category(fund.category), fund.manager, ui.policy(fund), `${fund.risk}/8`, ui.money(fund.initialMinimum),
      ui.money(fund.subsequentMinimum), fund.platforms.map(platform => ui.platform(platform)).join(', '),
      ui.money(fund.nav?.price, 'THB', 8),
      fund.nav ? `${fund.nav.date} · ${ui.freshness(fund.navStatus)}` : 'N/A',
      fund.settlementDays === null ? 'N/A' : `T+${fund.settlementDays} ${ui.t('วันทำการ', 'business days')}`,
      ui.percent(fund.managementFee), ui.percent(fund.expenseRatio), ui.percent(fund.subscriptionFee),
      ui.percent(fund.redemptionFee), ui.percent(fund.transactionFee), fund.benchmark ?? 'N/A', fund.currencyExposure,
      fund.hedge, ui.percent(fund.drawdown), ui.percent(fund.returns['1M']), ui.percent(fund.returns['3M']),
      ui.percent(fund.returns['6M']), ui.percent(fund.returns['1Y']), ui.percent(fund.returns['3Y']), ui.percent(fund.returns['5Y']),
      fund.factsAsOf, fund.checkedOn];
  }
}
