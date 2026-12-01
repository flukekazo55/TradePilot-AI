import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin, of } from 'rxjs';
import type { FundOverview, InvestmentAsset, InvestmentPlatform, PortfolioSummary, TransactionInput, TransactionType } from '@tradepilot/shared-types';
import { InvestmentsApi } from '../../services/investments.service';
import { errorMessage } from '../../services/api.service';
import { InvestmentAccessComponent } from './investment-shell.component';
import { RebalanceComponent } from './rebalance.component';
import { InvestingUi, scbEasyGuide, today } from './investing-ui';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, InvestmentAccessComponent, RebalanceComponent],
  templateUrl: './portfolio.component.html',
})
export class PortfolioComponent {
  readonly ui = inject(InvestingUi);
  readonly api = inject(InvestmentsApi);
  private readonly destroy = inject(DestroyRef);
  readonly dashboard = inject(ActivatedRoute).snapshot.data['dashboard'] === true;
  readonly guide = scbEasyGuide;
  readonly data = signal<PortfolioSummary | null>(null);
  readonly pending = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly assets = signal<InvestmentAsset[]>([]);
  readonly funds = signal<FundOverview[]>([]);
  readonly watched = computed(() => this.funds().filter(fund => this.api.watched().includes(fund.code)));
  readonly types: TransactionType[] = ['BUY', 'SELL', 'DIVIDEND', 'DEPOSIT', 'WITHDRAWAL', 'FEE'];
  readonly platforms: InvestmentPlatform[] = ['SCB_EASY', 'FUND_CLICK', 'OTHER'];
  readonly points = computed(() => this.data()?.history.slice(-30) ?? []);
  readonly maxPoint = computed(() => Math.max(1, ...this.points().map(point => Number(point.valueThb ?? 0))));
  readonly sharedExposure = computed(() => {
    const counts = new Map<string, number>();
    for (const holding of this.data()?.holdings ?? []) {
      for (const label of holding.asset.exposure) counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts].filter(([, count]) => count > 1).map(([label]) => label);
  });
  readonly allocation = computed(() => {
    const data = this.data();
    if (!data || data.currentValueThb == null || Number(data.currentValueThb) === 0) return [];
    const holdings = data.holdings.reduce((sum, holding) => sum + Number(holding.valueThb ?? 0), 0);
    const total = Number(data.currentValueThb);
    return [
      ...data.holdings.map(holding => ({ label: holding.asset.code, value: Number(holding.valueThb) / total * 100 })),
      { label: this.ui.t('เงินสด', 'Cash'), value: Math.max(0, (total - holdings) / total * 100) },
    ];
  });
  readonly monthBudget = computed(() => Number(this.api.profile()?.answers.monthly ?? 0));
  readonly form: TransactionInput = {
    date: today(), type: 'BUY', asset: null, currency: 'THB', platform: 'SCB_EASY',
    amount: '', units: null, fx: null, funding: 'EXTERNAL', reference: '',
  };

  constructor() {
    effect(() => {
      if (this.api.unlocked()) this.load();
      else {
        this.data.set(null);
        this.form.amount = '';
        this.form.units = null;
        this.form.fx = null;
        this.form.reference = '';
        this.notice.set('');
      }
    }, { allowSignalWrites: true });
  }

  get needsAsset(): boolean { return ['BUY', 'SELL', 'DIVIDEND'].includes(this.form.type); }
  get needsUnits(): boolean { return ['BUY', 'SELL'].includes(this.form.type); }
  get cashFlow(): boolean { return ['DEPOSIT', 'WITHDRAWAL'].includes(this.form.type); }

  selectAsset(code: string | null): void {
    this.form.asset = code;
    const asset = this.assets().find(item => item.code === code);
    if (asset) {
      this.form.currency = asset.currency;
      if (asset.currency === 'USD') this.form.platform = 'OTHER';
    }
  }

  load(): void {
    this.error.set('');
    this.loading.set(true);
    const request = forkJoin({
      data: this.api.portfolio(),
      funds: this.dashboard ? this.api.funds() : of([]),
      profile: this.dashboard ? this.api.getProfile() : of(null),
      watchlist: this.dashboard ? this.api.getWatchlist() : of([]),
      assets: this.dashboard ? of([]) : this.api.assets(),
    });
    request.pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      next: result => {
        if (!this.api.unlocked()) return;
        this.data.set(result.data);
        this.funds.set(result.funds);
        this.assets.set(result.assets);
      },
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }

  record(): void {
    const row = { ...this.form,
      asset: this.needsAsset ? this.form.asset : null,
      units: this.needsUnits ? this.form.units : null,
      fx: this.form.currency === 'USD' ? this.form.fx : null,
      funding: this.cashFlow ? 'CASH' as const : this.form.funding,
      reference: this.form.reference || undefined,
    };
    this.save(this.api.record(row), () => {
      this.form.amount = '';
      this.form.units = null;
      this.form.reference = '';
    });
  }

  async importCsv(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.pending()) return;
    if (file.size > 90000) {
      this.error.set(this.ui.t('ใช้ไฟล์ CSV ขนาดไม่เกิน 90 KB', 'Choose a CSV file under 90 KB.'));
      return;
    }
    try {
      this.save(this.api.importTransactions(await file.text()));
    } catch {
      this.error.set(this.ui.t('อ่านไฟล์ CSV ไม่สำเร็จ', 'Could not read the CSV file.'));
    }
  }

  exportCsv(): void {
    if (this.pending()) return;
    this.api.exportTransactions().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'tradepilot-transactions.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }

  private save(request: ReturnType<InvestmentsApi['record']>, afterInsert?: () => void): void {
    if (this.pending()) return;
    this.pending.set(true);
    this.notice.set('');
    this.error.set('');
    request.pipe(finalize(() => this.pending.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      next: value => {
        if (value.inserted) afterInsert?.();
        this.notice.set(this.ui.t(`บันทึก ${value.inserted} รายการ ข้ามรายการซ้ำ ${value.duplicates}`,
          `Saved ${value.inserted}. Skipped ${value.duplicates} duplicate(s).`));
        this.load();
      },
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }
}
