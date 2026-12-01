import { Component, DestroyRef, Input, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import type { PortfolioSummary, RebalanceResult } from '@tradepilot/shared-types';
import { errorMessage } from '../../services/api.service';
import { InvestmentsApi } from '../../services/investments.service';
import { InvestingUi } from './investing-ui';

@Component({
  standalone: true,
  selector: 'app-rebalance',
  imports: [FormsModule],
  template: `
    <section class="invest-panel">
      <details>
        <summary>
          {{ ui.t('จำลองปรับสัดส่วนพอร์ต', 'Simulate rebalancing') }}
        </summary>
        @if (!available) {
          <p class="muted">
            {{ ui.t('ต้องมีมูลค่าพอร์ตเป็นบวกและมีราคากับอัตราแลกเปลี่ยนล่าสุดครบ', 'A positive portfolio value and recent prices and exchange rates are required.') }}
          </p>
        } @else {
          <p>
            {{ ui.t('กำหนดสัดส่วนรวม 100% รวมเงินสด ระบบจะแสดงยอดที่ต้องเพิ่มหรือลดเพื่อวางแผน', 'Set target weights totaling 100% including cash. The result shows planned position changes.') }}
          </p>
          <form (ngSubmit)="simulate()">
            <div class="invest-fields">
              @for (target of targets; track target.code) {
                <label>
                  {{ target.code === 'CASH' ? ui.t('เงินสด', 'Cash') : target.code }} (%)
                  <input [name]="target.code" inputmode="decimal" maxlength="12" [(ngModel)]="target.weight" required>
                </label>
              }
              <label>
                {{ ui.t('ค่าธรรมเนียมต่อยอดซื้อขาย (%)', 'Transaction fee (%)') }}
                <input name="fee" inputmode="decimal" maxlength="12" [(ngModel)]="feePercent" required>
              </label>
              <label>
                {{ ui.t('เงินสำรองภาษีที่ประมาณเอง (บาท)', 'Estimated tax reserve (THB)') }}
                <input name="tax" inputmode="decimal" maxlength="21" [(ngModel)]="taxReserveThb" required>
              </label>
            </div>
            <button type="submit" class="primary" [disabled]="loading()">
              {{ ui.t('จำลอง', 'Simulate') }}
            </button>
          </form>
        }
        @if (error()) {
          <p class="alert error" role="alert">
            {{ error() }}
          </p>
        }
        @if (result(); as plan) {
          <div aria-live="polite">
            <dl class="invest-metrics">
              <div>
                <dt>{{ ui.t('ค่าธรรมเนียมประมาณการ', 'Estimated fees') }}</dt>
                <dd>{{ ui.money(plan.estimatedFeeThb) }}</dd>
              </div>
              <div>
                <dt>{{ ui.t('เงินสดหลังค่าธรรมเนียมและสำรองภาษี', 'Cash after fees and tax reserve') }}</dt>
                <dd>{{ ui.money(plan.cashAfterCostsThb) }}</dd>
              </div>
            </dl>
            @if (!plan.feasible) {
              <p class="alert warning">
                {{ ui.t('เงินสดไม่พอครอบคลุมค่าใช้จ่าย เพิ่มสัดส่วนเป้าหมายเงินสด', 'Target cash does not cover costs. Increase the cash target.') }}
              </p>
            }
            <div class="invest-scroll" tabindex="0" role="region" [attr.aria-label]="ui.t('ผลจำลองปรับพอร์ต', 'Rebalance plan')">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{{ ui.t('สินทรัพย์', 'Asset') }}</th>
                    <th scope="col">{{ ui.t('ปัจจุบัน', 'Current') }}</th>
                    <th scope="col">{{ ui.t('เป้าหมายก่อนค่าใช้จ่าย', 'Target before costs') }}</th>
                    <th scope="col">{{ ui.t('จำนวนที่เพิ่มหรือลด', 'Change') }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (row of plan.rows; track row.code) {
                    <tr>
                      <th scope="row">{{ row.code === 'CASH' ? ui.t('เงินสด', 'Cash') : row.code }}</th>
                      <td>{{ ui.money(row.currentThb) }}</td>
                      <td>{{ ui.money(row.targetThb) }}</td>
                      <td>{{ +row.changeThb > 0 ? '+' : '' }}{{ ui.money(row.changeThb) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="muted">
              {{ ui.t('จำลองจากราคาที่บันทึกไว้ ณ', 'Simulated against stored valuation as of') }} {{ plan.asOf }}
            </p>
          </div>
        }
      </details>
    </section>
  `,
})
export class RebalanceComponent {
  readonly ui = inject(InvestingUi);
  private readonly api = inject(InvestmentsApi);
  private readonly destroy = inject(DestroyRef);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly result = signal<RebalanceResult | null>(null);
  targets: Array<{ code: string; weight: string }> = [];
  feePercent = '0';
  taxReserveThb = '0';
  available = false;

  @Input({ required: true }) set portfolio(portfolio: PortfolioSummary) {
    const total = Number(portfolio.currentValueThb);
    this.available = total > 0 && portfolio.holdings.length > 0;
    this.result.set(null);
    this.error.set('');
    this.targets = portfolio.holdings.map(row => ({
      code: row.asset.code,
      weight: total > 0 ? (Math.floor(Number(row.valueThb) / total * 10000) / 100).toFixed(2) : '0',
    }));
    const allocated = this.targets.reduce((sum, row) => sum + Number(row.weight), 0);
    this.targets.push({ code: 'CASH', weight: Math.max(0, 100 - allocated).toFixed(2) });
  }

  simulate(): void {
    if (!this.available || this.loading()) return;
    this.error.set('');
    this.result.set(null);
    this.loading.set(true);
    this.api.rebalance({ targets: this.targets, feePercent: this.feePercent, taxReserveThb: this.taxReserveThb })
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
        next: result => this.result.set(result),
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
  }
}
