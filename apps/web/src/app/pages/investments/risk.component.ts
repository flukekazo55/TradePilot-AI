import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import type { RiskAnswers } from '@tradepilot/shared-types';
import { InvestmentsApi } from '../../services/investments.service';
import { errorMessage } from '../../services/api.service';
import { InvestmentAccessComponent } from './investment-shell.component';
import { InvestingUi } from './investing-ui';

type Rating = 'experience' | 'emergency' | 'liquidity' | 'stability' | 'maxLoss' | 'reaction' | 'obligations';

const questions: Array<{ field: Rating; label: [string, string]; th: string[]; en: string[] }> = [
  { field: 'experience', label: ['เคยลงทุนอะไรบ้าง?', 'What have you invested in?'],
    th: ['ยังไม่เคย', 'เงินฝากเท่านั้น', 'กองทุนความเสี่ยงต่ำ', 'เคยลงทุนหุ้นหรือกองทุนหุ้น', 'ลงทุนสินทรัพย์หลายประเภท'],
    en: ['None', 'Deposits only', 'Low-risk funds', 'Stocks or equity funds', 'Several asset types'] },
  { field: 'emergency', label: ['เงินสำรองครอบคลุมค่าใช้จ่ายกี่เดือน?', 'How many months of emergency savings do you have?'],
    th: ['ยังไม่มี', 'น้อยกว่า 1 เดือน', '1–2 เดือน', '3–5 เดือน', '6 เดือนขึ้นไป'],
    en: ['None', 'Under one month', '1–2 months', '3–5 months', '6 or more months'] },
  { field: 'liquidity', label: ['รอรับเงินหลังขายได้นานเท่าไร?', 'How long can you wait for redemption proceeds?'],
    th: ['ต้องใช้ทันที', '1 วันทำการ', '2 วันทำการ', '5 วันทำการ', '30 วันทำการ'],
    en: ['Need it immediately', '1 business day', '2 business days', '5 business days', '30 business days'] },
  { field: 'stability', label: ['รายได้สม่ำเสมอแค่ไหน?', 'How stable is your income?'],
    th: ['ไม่มีรายได้ประจำ', 'ผันผวนมาก', 'ผันผวนบ้าง', 'ค่อนข้างคงที่', 'คงที่และมีเงินเหลือสม่ำเสมอ'],
    en: ['No regular income', 'Highly variable', 'Some variation', 'Mostly stable', 'Stable with consistent surplus'] },
  { field: 'maxLoss', label: ['ยอมรับการขาดทุนชั่วคราวได้สูงสุดเท่าไร?', 'What temporary loss could you tolerate?'],
    th: ['รับไม่ได้', 'ไม่เกิน 5%', 'ไม่เกิน 10%', 'ไม่เกิน 20%', 'มากกว่า 20%'],
    en: ['None', 'Up to 5%', 'Up to 10%', 'Up to 20%', 'More than 20%'] },
  { field: 'reaction', label: ['ถ้าพอร์ตลดลง 20% คุณน่าจะทำอย่างไร?', 'How would you respond to a 20% decline?'],
    th: ['ขายทั้งหมดทันที', 'ขายส่วนใหญ่', 'ลดบางส่วน', 'ทบทวนแล้วอาจถือต่อ', 'ประเมินแผนและปรับสัดส่วน'],
    en: ['Sell immediately', 'Sell most', 'Reduce some', 'Review and consider holding', 'Review plan and rebalance'] },
  { field: 'obligations', label: ['ภาระผ่อนและรายจ่ายจำเป็นกระทบเงินลงทุนแค่ไหน?', 'How much do obligations limit what you can invest?'],
    th: ['แทบไม่มีเงินเหลือ', 'เหลือน้อยและไม่แน่นอน', 'มีเหลือเป็นบางเดือน', 'เหลือสม่ำเสมอ', 'ภาระต่ำและมีเงินเหลือมาก'],
    en: ['Almost no surplus', 'Little and uncertain', 'Surplus some months', 'Consistent surplus', 'Low obligations and ample surplus'] },
];

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, InvestmentAccessComponent],
  template: `
    <div class="invest-heading">
      <div>
        <h2>
          {{ ui.t('ประเมินความเสี่ยงของฉัน', 'Investor risk assessment') }}
        </h2>
        <p class="muted">
          {{ ui.t('ผลประเมินภายใน TradePilot เพื่อใช้คัดกรองกองทุน ระดับความเสี่ยงอย่างเป็นทางการของกองทุนดูได้จาก Factsheet', 'TradePilot uses this internal assessment to screen funds. Official fund risk is stated in each factsheet.') }}
        </p>
      </div>
    </div>
    <app-investment-access />
    @if (api.unlocked()) {
      @if (error()) {
        <p class="alert error" role="alert">
          {{ error() }}
        </p>
      }
      @if (api.profile(); as result) {
        <section class="invest-panel" aria-live="polite">
          <h3>
            {{ ui.profile(result.profile) }}
          </h3>
          <p>
            {{ ui.t('คะแนน', 'Score') }} {{ result.score }}/{{ result.maxScore }} ·
            {{ ui.t('เพดานกองทุนที่ใช้คัดกรอง', 'Suggested screening limit') }} {{ result.suggestedFundRisk }}/8
          </p>
          @if (result.reasons.length) {
            <ul>
              @for (reason of result.reasons; track reason) {
                <li>
                  {{ ui.reason(reason) }}
                </li>
              }
            </ul>
          }
          <a class="button" routerLink="/investing/funds">
            {{ ui.t('ไปคัดกรองกองทุน', 'Screen funds') }}
          </a>
        </section>
      }
      <form class="invest-panel" (ngSubmit)="submit()" #form="ngForm">
        <div class="invest-fields">
          <label>
            {{ ui.t('เป้าหมาย', 'Investment objective') }}
            <select name="objective" [(ngModel)]="input.objective" required>
              <option value="" disabled>
                {{ ui.t('เลือกคำตอบ', 'Select an answer') }}
              </option>
              <option value="PRESERVE">
                {{ ui.t('รักษาเงินต้น', 'Preserve capital') }}
              </option>
              <option value="INCOME">
                {{ ui.t('มีรายได้จากการลงทุน', 'Investment income') }}
              </option>
              <option value="GROWTH">
                {{ ui.t('เติบโตระยะยาว', 'Long-term growth') }}
              </option>
            </select>
          </label>
          <label>
            {{ ui.t('งบต่อเดือน (บาท)', 'Monthly budget (THB)') }}
            <input inputmode="decimal" maxlength="21" name="monthly" [(ngModel)]="input.monthly" required>
          </label>
          <label>
            {{ ui.t('ระยะลงทุน (ปี)', 'Investment horizon (years)') }}
            <input name="horizon" type="number" min="1" max="50" [(ngModel)]="input.horizon" required>
          </label>
          @for (question of questions; track question.field) {
            <label>
              {{ ui.t(question.label[0], question.label[1]) }}
              <select [name]="question.field" [(ngModel)]="input[question.field]" required>
                <option [ngValue]="undefined" disabled>
                  {{ ui.t('เลือกคำตอบ', 'Select an answer') }}
                </option>
                @for (option of question.th; track option; let index = $index) {
                  <option [ngValue]="index">
                    {{ ui.t(option, question.en[index]) }}
                  </option>
                }
              </select>
            </label>
          }
        </div>
        <button type="submit" class="primary" [disabled]="form.invalid || saving()">
          {{ ui.t('บันทึกผลประเมิน', 'Save assessment') }}
        </button>
        <details>
          <summary>
            {{ ui.t('วิธีคิดคะแนน', 'How scoring works') }}
          </summary>
          <p>
            {{ ui.t('คำตอบ 7 ข้อให้คะแนนข้อละ 0–4 ระยะลงทุนให้ 0–4 ตามช่วง 1, 2, 3–4, 5–9 หรือ 10 ปีขึ้นไป เป้าหมายให้ 0, 2 หรือ 4 คะแนน งบรายเดือนใช้คัดกรองขั้นต่ำ คะแนนทุกช่วง 8 คะแนนจะเลื่อนระดับขึ้น และลดเพดานลงเมื่อเงินสำรอง สภาพคล่อง หรือความสามารถรับขาดทุนมีข้อจำกัด', 'Seven answers score 0–4 each. Horizons of 1, 2, 3–4, 5–9 and 10+ years score 0–4. Objectives score 0, 2 or 4. Monthly budget checks fund minimums. Every 8 points increases the profile by one tier, with caps for limited capacity, liquidity or loss tolerance.') }}
          </p>
          <p>
            {{ ui.t('เพดานตามระดับจากต่ำสุดไปสูงสุดคือ 2, 4, 5, 6 และ 8 ผลนี้ใช้ภายใน TradePilot', 'From lowest to highest, the suggested fund risk caps are 2, 4, 5, 6 and 8. This is TradePilot’s internal assessment.') }}
          </p>
        </details>
      </form>
    }
  `,
})
export class RiskComponent {
  readonly ui = inject(InvestingUi);
  readonly api = inject(InvestmentsApi);
  private readonly destroy = inject(DestroyRef);
  readonly questions = questions;
  readonly saving = signal(false);
  readonly error = signal('');
  input: Partial<RiskAnswers> = { monthly: '500' };

  constructor() {
    effect(() => {
      if (!this.api.unlocked()) {
        this.input = { monthly: '500' };
        return;
      }
      this.api.getProfile().pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: profile => { if (profile) this.input = { ...profile.answers }; },
        error: (error: unknown) => this.error.set(errorMessage(error)),
      });
    });
  }

  submit(): void {
    if (this.saving()) return;
    this.error.set('');
    this.saving.set(true);
    this.api.saveProfile(this.input as RiskAnswers).pipe(finalize(() => this.saving.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      error: (error: unknown) => this.error.set(errorMessage(error)),
    });
  }
}
