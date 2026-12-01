import { Component, ElementRef, ViewChild, inject } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';

@Component({
  selector: 'app-root', standalone: true, imports: [RouterLink, RouterLinkActive, RouterOutlet],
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
        <span class="chip fixture"
          [title]="investing ? 'พื้นที่ลงทุนส่วนบุคคล' : 'Fixture data — ข้อมูลและราคาจำลองสำหรับฝึกเท่านั้น'">
          {{ investing ? 'ลงทุนส่วนตัว' : 'โหมดฝึก' }}
        </span>
      </div>
    </header>
    <main id="main-content" #mainContent tabindex="-1">
      <router-outlet />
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

  constructor() {
    inject(Router).events.pipe(filter(event => event instanceof NavigationEnd), takeUntilDestroyed()).subscribe(event => {
      this.investing = /^\/investing(?:[/?#]|$)/.test(event.urlAfterRedirects);
      requestAnimationFrame(() => this.mainContent?.nativeElement.focus({ preventScroll: true }));
    });
  }
}
