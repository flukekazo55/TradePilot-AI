import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import type { DcaProjection, DcaRequest } from '@tradepilot/shared-types';
import { InvestmentsApi } from '../../services/investments.service';
import { errorMessage } from '../../services/api.service';
import { InvestingUi } from './investing-ui';

@Component({
  standalone: true,
  imports: [FormsModule],
  templateUrl: './dca.component.html',
})
export class DcaComponent implements OnInit {
  readonly ui = inject(InvestingUi);
  private readonly api = inject(InvestmentsApi);
  private readonly destroy = inject(DestroyRef);
  readonly input: DcaRequest = { initial: '500', monthly: '500', years: 10, annualReturn: '4', annualFee: '0.5', inflation: '0' };
  readonly projection = signal<DcaProjection | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly annual = computed(() => this.projection()?.months.filter(point => point.month > 0 && point.month % 12 === 0) ?? []);
  readonly final = computed(() => this.projection()?.months.at(-1));
  readonly years = computed(() => this.annual().map(row => row.month / 12));
  selectedYear = 1;

  get schedule() {
    return this.projection()?.months.filter(row => row.month <= this.selectedYear * 12 &&
      (row.month > (this.selectedYear - 1) * 12 || this.selectedYear === 1)) ?? [];
  }

  ngOnInit(): void { this.calculate(); }
  calculate(): void {
    if (this.loading()) return;
    this.error.set('');
    this.loading.set(true);
    this.projection.set(null);
    this.api.dca({ ...this.input }).pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      next: value => {
        this.selectedYear = 1;
        this.projection.set(value);
      },
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }
}
