import { Component, DestroyRef, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, finalize } from 'rxjs';
import { environment } from '../environments/environment';
import { InvestmentAccessComponent } from './pages/investments/investment-shell.component';
import { errorMessage } from './services/api.service';
import { InvestmentsApi } from './services/investments.service';

@Component({
  selector: 'app-root', standalone: true, imports: [RouterLink, RouterLinkActive, RouterOutlet, InvestmentAccessComponent],
  template: `
    <a class="skip-link" href="#main-content">
      Skip to content
    </a>
    <header class="app-header">
      <div class="header-content">
        <a class="brand" routerLink="/home" aria-label="TradePilot AI home">
          <img class="brand-mark" src="assets/brand/tradepilot-mark.png" width="44" height="44" alt="">
          <img class="brand-wordmark" src="assets/brand/tradepilot-wordmark.png" width="148" height="24" alt="TradePilot AI">
        </a>
        @if (!hosted || api.unlocked()) {
        <nav aria-label="Main navigation">
          <a routerLink="/home" routerLinkActive="active" ariaCurrentWhenActive="page">
            หน้าแรก
          </a>
          <a routerLink="/investing" routerLinkActive="active" ariaCurrentWhenActive="page">
            การลงทุน
          </a>
          <a routerLink="/learn" routerLinkActive="active" ariaCurrentWhenActive="page">
            เรียนรู้
          </a>
          <a routerLink="/watchlist" routerLinkActive="active" ariaCurrentWhenActive="page">
            Watchlist
          </a>
        </nav>
        }
        @if (hosted && api.unlocked()) {
          <button type="button" (click)="lock()" [disabled]="locking()">
            ล็อกพื้นที่ส่วนตัว
          </button>
        }
        <span class="chip fixture"
          [title]="investing ? 'พื้นที่ลงทุนส่วนบุคคล' : 'Fixture data — ข้อมูลและราคาจำลองสำหรับฝึกเท่านั้น'">
          {{ investing ? 'ลงทุนส่วนตัว' : 'โหมดฝึก' }}
        </span>
      </div>
    </header>
    <main id="main-content" #mainContent tabindex="-1">
      @if (sessionError()) {
        <div class="alert error" role="alert">
          <p>
            {{ sessionError() }}
          </p>
          <button type="button" (click)="checkSession()" [disabled]="checking()">
            ตรวจสอบการเชื่อมต่ออีกครั้ง
          </button>
        </div>
      }
      @if (!hosted || api.unlocked()) {
        <router-outlet />
      } @else if (checking()) {
        <p class="invest-skeleton" role="status">
          กำลังตรวจสอบการเข้าถึงพื้นที่ส่วนตัว…
        </p>
      } @else {
        <app-investment-access />
      }
    </main>
    <footer class="app-footer">
      <span>
        Personal workspace
      </span>
      <span>
        Practice charts use synthetic prices
      </span>
    </footer>
  `,
})
export class AppComponent {
  @ViewChild('mainContent') private mainContent?: ElementRef<HTMLElement>;

  protected investing = false;
  protected readonly hosted = environment.hosted;
  protected readonly api = inject(InvestmentsApi);
  private readonly destroy = inject(DestroyRef);
  protected readonly checking = signal(this.hosted);
  protected readonly locking = signal(false);
  protected readonly sessionError = signal('');

  constructor() {
    if (this.hosted) this.checkSession();
    inject(Router).events.pipe(filter(event => event instanceof NavigationEnd), takeUntilDestroyed()).subscribe(event => {
      this.investing = /^\/investing(?:[/?#]|$)/.test(event.urlAfterRedirects);
      requestAnimationFrame(() => this.mainContent?.nativeElement.focus({ preventScroll: true }));
    });
  }

  protected checkSession(): void {
    this.sessionError.set('');
    this.checking.set(true);
    this.api.session().pipe(finalize(() => this.checking.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      error: (error: unknown) => this.sessionError.set(errorMessage(error)),
    });
  }

  protected lock(): void {
    if (this.locking()) return;
    this.sessionError.set('');
    this.locking.set(true);
    this.api.lock().pipe(finalize(() => this.locking.set(false)), takeUntilDestroyed(this.destroy)).subscribe({
      error: (error: unknown) => this.sessionError.set(errorMessage(error)),
    });
  }
}
