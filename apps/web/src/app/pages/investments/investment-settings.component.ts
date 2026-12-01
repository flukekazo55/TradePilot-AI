import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Observable } from 'rxjs';
import type { FilingInput, InvestmentAsset } from '@tradepilot/shared-types';
import { InvestmentsApi } from '../../services/investments.service';
import { errorMessage } from '../../services/api.service';
import { InvestmentAccessComponent } from './investment-shell.component';
import { InvestingUi, today } from './investing-ui';

@Component({
  standalone: true,
  imports: [FormsModule, InvestmentAccessComponent],
  template: `
    <div class="invest-heading">
      <div>
        <h2>
          {{ ui.t('ตั้งค่าและข้อมูลราคา', 'Settings and price data') }}
        </h2>
        <p class="muted">
          {{ ui.t('นำเข้า NAV ราคาหุ้นหรือ ETF และอัตรา USD/THB จากแหล่งที่ตรวจสอบได้', 'Import NAV, stock or ETF prices, and USD/THB observations from a documented source.') }}
        </p>
      </div>
      @if (api.unlocked()) {
        <button type="button" (click)="lock()" [disabled]="saving()">
          {{ ui.t('ล็อกพื้นที่ส่วนตัว', 'Lock workspace') }}
        </button>
      }
    </div>
    <app-investment-access />
    @if (error()) {
      <p class="alert error" role="alert">
        {{ error() }}
      </p>
    }
    @if (api.unlocked()) {
      @if (notice()) {
        <p class="notice has-message" role="status">
          {{ notice() }}
        </p>
      }
      <form class="invest-panel" (ngSubmit)="record()" #form="ngForm">
        <h3>
          {{ ui.t('เพิ่มข้อมูลราคา', 'Add a price observation') }}
        </h3>
        <p class="muted">
          {{ ui.t('ใช้วันที่ประเมินจริง อัตรา USD/THB กรอกเป็นจำนวนบาทต่อ 1 ดอลลาร์ ข้อมูลกองทุนที่เพิ่มจะแสดงพร้อมลิงก์ที่มา', 'Use the observation date. Enter USD/THB as baht per US dollar. Fund prices appear with their source links.') }}
        </p>
        <div class="invest-fields">
          <label>
            {{ ui.t('สินทรัพย์หรืออัตราแลกเปลี่ยน', 'Asset or exchange rate') }}
            <select name="code" [(ngModel)]="input.code" required>
              <option value="">
                {{ ui.t('เลือก', 'Choose') }}
              </option>
              <option value="USD/THB">
                USD/THB
              </option>
              @for (asset of assets(); track asset.code) {
                <option [value]="asset.code">
                  {{ asset.code }} · {{ asset.currency }}
                </option>
              }
            </select>
          </label>
          <label>
            {{ ui.t('วันที่ข้อมูล', 'Observation date') }}
            <input name="date" type="date" [(ngModel)]="input.date" required>
          </label>
          <label>
            {{ ui.t('ราคาต่อหน่วยหรืออัตรา', 'Price per unit or FX rate') }}
            <input name="price" inputmode="decimal" maxlength="21" [(ngModel)]="input.price" required>
          </label>
          <label>
            {{ ui.t('ลิงก์ข้อมูลอ้างอิง (HTTPS)', 'Source URL (HTTPS)') }}
            <input name="sourceUrl" type="url" maxlength="2048" [(ngModel)]="input.sourceUrl" required>
          </label>
        </div>
        <button type="submit" class="primary" [disabled]="form.invalid || saving()">
          {{ ui.t('บันทึกข้อมูลราคา', 'Save price') }}
        </button>
      </form>
      <section class="invest-panel">
        <details>
          <summary>
            {{ ui.t('นำเข้าประวัติหลายวัน (JSON)', 'Import multiple observations (JSON)') }}
          </summary>
          <p>
            {{ ui.t('ใช้อาร์เรย์ไม่เกิน 200 รายการ แต่ละรายการมี code, date, price และ sourceUrl รูปแบบราคาเป็นข้อความ', 'Use an array of up to 200 items. Each item has code, date, price and sourceUrl. Enter price as a string.') }}
          </p>
          <label class="invest-inline-field">
            {{ ui.t('เลือกไฟล์ราคา', 'Choose price file') }}
            <input type="file" accept=".json,application/json" [disabled]="saving()" (change)="importPrices($event)">
          </label>
        </details>
      </section>
      <form class="invest-panel" (ngSubmit)="importFiling()">
        <h3>
          {{ ui.t('นำเข้างบการเงินหุ้นสหรัฐฯ', 'Import a US stock filing') }}
        </h3>
        <p class="muted">
          {{ ui.t('ใช้งบเต็มปีจาก SEC EDGAR เป็น JSON ระบุ code, periodEnd, filedOn, sourceUrl และ values ตัวเลขเป็นข้อความหน่วยล้าน USD ยกเว้นรายการต่อหุ้น จำนวนหุ้นระบุเป็นล้านหุ้น', 'Paste annual SEC EDGAR data with code, periodEnd, filedOn, sourceUrl and values. Use decimal strings in millions of USD, millions of shares, or USD per share.') }}
        </p>
        <label class="invest-grow">
          {{ ui.t('งบการเงิน JSON', 'Filing JSON') }}
          <textarea name="filing" [(ngModel)]="filingText" rows="5" maxlength="16000" spellcheck="false"></textarea>
        </label>
        <button type="submit" class="primary" [disabled]="!filingText.trim() || saving()">
          {{ ui.t('บันทึกงบการเงิน', 'Save filing') }}
        </button>
      </form>
    }
  `,
})
export class InvestmentSettingsComponent {
  readonly api = inject(InvestmentsApi);
  readonly ui = inject(InvestingUi);
  private readonly destroy = inject(DestroyRef);
  readonly assets = signal<InvestmentAsset[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  filingText = '';
  readonly input = { code: '', date: today(), price: '', sourceUrl: '' };

  constructor() {
    effect(() => {
      if (!this.api.unlocked()) return;
      this.api.assets().pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: assets => this.assets.set(assets),
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
    });
  }

  lock(): void {
    this.save(this.api.lock(), () => {
      this.input.price = '';
      this.input.sourceUrl = '';
      this.filingText = '';
    });
  }

  record(): void {
    this.save(this.api.importPrices([{ ...this.input }]), result => {
      this.input.price = '';
      this.showImport(result.changed);
    });
  }

  async importPrices(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.saving()) return;
    try {
      if (file.size > 90000) throw new Error('File too large');
      const rows = JSON.parse(await file.text());
      if (!Array.isArray(rows)) throw new Error('Expected an array');
      this.save(this.api.importPrices(rows), result => this.showImport(result.changed));
    } catch {
      this.error.set(this.ui.t('ใช้ไฟล์ JSON ขนาดไม่เกิน 90 KB', 'Choose a JSON array file under 90 KB.'));
    }
  }

  importFiling(): void {
    let filing: FilingInput;
    try {
      const parsed: unknown = JSON.parse(this.filingText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Expected a filing object');
      filing = parsed as FilingInput;
    } catch {
      this.error.set(this.ui.t('ตรวจรูปแบบ JSON ของงบการเงิน', 'Check the filing JSON format.'));
      return;
    }
    this.save(this.api.importFiling(filing), result => {
      this.filingText = '';
      this.notice.set(this.ui.t(`บันทึกงบการเงิน ${result.changed} รายการ`, `Updated ${result.changed} filing(s).`));
    });
  }

  private showImport(count: number): void {
    this.notice.set(this.ui.t(`อัปเดตข้อมูลราคา ${count} รายการ`, `Updated ${count} price observation(s).`));
  }

  private save<T>(request: Observable<T>, onSuccess: (value: T) => void): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    request.pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      next: onSuccess,
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }
}
