import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { InvestmentsApi } from '../../services/investments.service';
import { errorMessage } from '../../services/api.service';
import { InvestingUi } from './investing-ui';

@Component({
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, FormsModule],
  template: `
    <div class="investment-workspace" [attr.lang]="ui.language()">
      <div class="invest-header">
        <h1>
          {{ ui.t('การลงทุนของฉัน', 'Personal investing') }}
        </h1>
        <label class="invest-language">
          {{ ui.t('ภาษา', 'Language') }}
          <select [ngModel]="ui.language()" (ngModelChange)="ui.setLanguage($event)">
            <option value="th">
              ไทย
            </option>
            <option value="en">
              English
            </option>
          </select>
        </label>
      </div>
      <nav class="invest-nav" [attr.aria-label]="ui.t('เมนูการลงทุน', 'Investment navigation')">
        @for (link of links; track link.path) {
          <a [routerLink]="link.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" ariaCurrentWhenActive="page">
            {{ ui.t(link.th, link.en) }}
          </a>
        }
      </nav>
      @if (statusError()) {
        <div role="alert" class="alert error">
          <p>
            {{ statusError() }}
          </p>
          <button type="button" (click)="checkSession()">
            {{ ui.t('ลองอีกครั้ง', 'Retry') }}
          </button>
        </div>
      }
      <router-outlet />
    </div>
  `,
})
export class InvestmentShellComponent implements OnInit {
  readonly ui = inject(InvestingUi);
  private readonly api = inject(InvestmentsApi);
  private readonly destroy = inject(DestroyRef);
  readonly statusError = signal('');
  readonly links = [
    { path: '/investing', th: 'ภาพรวม', en: 'Dashboard' },
    { path: '/home', th: 'หุ้นสหรัฐฯ', en: 'US stocks' },
    { path: '/investing/funds', th: 'กองทุนไทย', en: 'Thai funds' },
    { path: '/investing/compare', th: 'เปรียบเทียบ', en: 'Compare' },
    { path: '/investing/risk', th: 'ประเมินความเสี่ยง', en: 'Risk assessment' },
    { path: '/investing/dca', th: 'วางแผน DCA', en: 'DCA planner' },
    { path: '/investing/research', th: 'วิเคราะห์', en: 'Research' },
    { path: '/investing/portfolio', th: 'พอร์ต', en: 'Portfolio' },
    { path: '/investing/settings', th: 'ตั้งค่า', en: 'Settings' },
  ];

  ngOnInit(): void { this.checkSession(); }
  checkSession(): void {
    this.statusError.set('');
    this.api.session().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      error: (error: unknown) => this.statusError.set(errorMessage(error)),
    });
  }
}

@Component({
  selector: 'app-investment-access',
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (!api.unlocked()) {
      <section class="invest-panel">
        <h2>
          {{ ui.t('ปลดล็อกพื้นที่ส่วนตัว', 'Unlock your workspace') }}
        </h2>
        <p>
          {{ hosted ? ui.t('ใช้คีย์พื้นที่ส่วนตัวที่ตั้งไว้สำหรับเว็บไซต์นี้', 'Enter the workspace key configured for this deployment.')
            : ui.t('ใช้คีย์ INVESTMENT_ACCESS_KEY จากไฟล์ apps/api/.env บนเครื่องนี้', 'Use INVESTMENT_ACCESS_KEY from the local apps/api/.env file.') }}
        </p>
        <form class="invest-actions" (ngSubmit)="unlock()">
          <label class="invest-grow">
            {{ ui.t('คีย์พื้นที่ส่วนตัว', 'Workspace key') }}
            <input name="key" type="password" maxlength="64" autocomplete="current-password" [(ngModel)]="key" required>
          </label>
          <button type="submit" class="primary" [disabled]="pending() || key.length !== 64">
            {{ ui.t('ปลดล็อก', 'Unlock') }}
          </button>
        </form>
      </section>
    }
    @if (error()) {
      <p role="alert" class="alert error">
        {{ error() }}
      </p>
    }
  `,
})
export class InvestmentAccessComponent {
  readonly hosted = environment.hosted;
  readonly api = inject(InvestmentsApi);
  readonly ui = inject(InvestingUi);
  private readonly destroy = inject(DestroyRef);
  pending = signal(false);
  error = signal('');
  key = '';

  unlock(): void {
    if (this.pending()) return;
    this.error.set('');
    this.pending.set(true);
    const key = this.key;
    this.key = '';
    this.api.unlock(key).pipe(finalize(() => this.pending.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }
}
