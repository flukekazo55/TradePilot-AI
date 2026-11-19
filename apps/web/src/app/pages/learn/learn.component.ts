import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import type { ApiError, PracticeAction, PracticeResponse } from '@tradepilot/shared-types';
import { ApiService } from '../../services/api.service';

type LessonStep = 'basics' | 'practice' | 'review';

@Component({
  selector: 'app-learn', standalone: true, imports: [CommonModule, RouterLink], host: { lang: 'th' },
  templateUrl: './learn.component.html',
})
export class LearnComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly destroy = inject(DestroyRef);
  private choseStep = false;
  @ViewChild('stepHeading') private stepHeading?: ElementRef<HTMLElement>;
  readonly steps: { key: LessonStep; label: string }[] = [
    { key: 'basics', label: 'เข้าใจพื้นฐาน' }, { key: 'practice', label: 'ลองซื้อ–ขาย' }, { key: 'review', label: 'ทบทวนสิ่งที่ได้เรียน' },
  ];
  step: LessonStep = 'basics';
  state?: PracticeResponse;
  loading = false;
  pending: PracticeAction | null = null;
  error = '';
  notice = '';
  confirmReset = false;
  quizAnswer: 'yes' | 'no' | null = null;

  get completed(): boolean { return !!this.state?.trades.some(trade => trade.action === 'SELL'); }

  ngOnInit(): void { this.load(true); }

  setStep(step: LessonStep): void {
    this.choseStep = true;
    this.step = step;
    this.notice = '';
    requestAnimationFrame(() => this.stepHeading?.nativeElement.focus());
  }

  load(resume = false): void {
    if (this.loading || this.pending) return;
    this.loading = true;
    this.error = '';
    this.api.practice().pipe(finalize(() => { this.loading = false; }), takeUntilDestroyed(this.destroy)).subscribe({
      next: state => {
        this.state = state;
        if (resume && !this.choseStep && (state.trades.length || state.scenario.day > 1)) this.step = 'practice';
      },
      error: error => { this.error = this.explainError(error); },
    });
  }

  can(action: PracticeAction): boolean {
    return !!this.state?.allowedActions.includes(action) && !this.loading && !this.pending && !this.error;
  }

  act(action: PracticeAction): void {
    if (!this.state || !this.can(action) || (action === 'RESET' && !this.confirmReset)) return;
    this.pending = action;
    this.error = '';
    this.notice = '';
    this.api.practiceAction({ action, expectedRevision: this.state.revision }).pipe(
      finalize(() => { this.pending = null; }), takeUntilDestroyed(this.destroy),
    ).subscribe({
      next: state => {
        this.state = state;
        this.confirmReset = false;
        this.notice = action === 'BUY' ? 'ซื้อหุ้นสมมติ 1 หุ้นแล้ว เงินสดลดลงและคุณมีหุ้นเพิ่มขึ้น'
          : action === 'SELL' ? 'ขายหุ้นสมมติแล้ว ผลต่างจากต้นทุนถูกบันทึกในกำไร/ขาดทุนที่ขายแล้ว'
          : action === 'NEXT_DAY' ? 'เลื่อนไปวันสมมติถัดไปแล้ว ลองเปรียบเทียบราคาและมูลค่าที่คุณถือ'
          : 'เริ่มตัวอย่างใหม่แล้ว ประวัติฝึกเดิมถูกล้าง โดยข้อมูล Watchlist ยังอยู่';
      },
      error: error => { this.error = this.explainError(error); },
    });
  }

  private explainError(error: unknown): string {
    const code = error instanceof HttpErrorResponse && error.error && typeof error.error === 'object'
      ? (error.error as Partial<ApiError>).code : undefined;
    if (code === 'PRACTICE_STATE_CHANGED') return 'สถานะฝึกเปลี่ยนไปจากอีกหน้าต่างหนึ่ง กรุณาโหลดสถานะล่าสุดก่อนเลือกทำรายการใหม่';
    if (code === 'PRACTICE_ACTION_UNAVAILABLE') return 'ยังทำรายการนี้ไม่ได้ ซื้อได้ครั้งละ 1 หุ้น และขายได้เฉพาะหุ้นสมมติที่ถืออยู่';
    return 'โหลดหรือบันทึกแบบฝึกไม่สำเร็จ กรุณาโหลดสถานะอีกครั้งก่อนลองใหม่';
  }
}
