import { AfterViewInit, Component, DestroyRef, ElementRef, Input, NgZone, OnChanges, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import type { DailyBar } from '@tradepilot/shared-types';
import { SessionDatePipe } from './session-date.pipe';

interface Candle {
  bar: DailyBar; x: number; highY: number; lowY: number; bodyY: number; height: number;
  volumeY: number; volumeHeight: number; rising: boolean;
}

@Component({
  selector: 'app-candle-chart', standalone: true, imports: [CommonModule, SessionDatePipe],
  template: `
    <div class="chart-readout" role="group" aria-label="Selected candle" aria-live="polite" aria-atomic="true">
      <div class="readout-date">
        <span>
          Session
        </span>
        <strong>
          {{ active?.sessionDate | sessionDate }}
        </strong>
      </div>
      <div>
        <span>
          Open
        </span>
        <strong>
          {{ active?.open | number:'1.2-4' }}
        </strong>
      </div>
      <div>
        <span>
          High
        </span>
        <strong>
          {{ active?.high | number:'1.2-4' }}
        </strong>
      </div>
      <div>
        <span>
          Low
        </span>
        <strong>
          {{ active?.low | number:'1.2-4' }}
        </strong>
      </div>
      <div>
        <span>
          Close
        </span>
        <strong>
          {{ active?.close | number:'1.2-4' }}
        </strong>
      </div>
      <div>
        <span>
          Volume
        </span>
        <strong>
          {{ active?.volume | number }}
        </strong>
      </div>
    </div>
    <div class="chart-surface" #chartSurface>
      <svg [attr.viewBox]="'0 0 ' + width + ' 350'" role="img" tabindex="0" (keydown)="onKeydown($event)" aria-labelledby="chart-title chart-description" class="candle-chart">
        <title id="chart-title">
          Daily candlestick and volume chart for {{ symbol }}
        </title>
        <desc id="chart-description">
          Completed sessions only. Filled candles close at or above open; outlined candles close below open. Read prices from each candle's front face; side faces are decorative depth. Hover or tap a candle, or use the left and right arrow keys, to inspect its OHLCV. A data table follows.
        </desc>
        @for (tick of ticks; track tick.y) {
          <line x1="10" [attr.x2]="width - 64" [attr.y1]="tick.y" [attr.y2]="tick.y" class="chart-grid" />
          <text [attr.x]="width - 54" [attr.y]="tick.y + 5" class="chart-label">
            {{ tick.price | number:'1.2-2' }}
          </text>
        }
        <line x1="10" [attr.x2]="width - 64" y1="258" y2="258" class="chart-grid" />
        <text [attr.x]="width - 54" y="285" class="chart-label">
          Vol
        </text>
        @for (point of candles; track point.bar.sessionDate) {
          <g (mouseenter)="active = point.bar" (click)="active = point.bar" [class.candle-up]="point.rising" [class.candle-down]="!point.rising">
            <rect [attr.x]="point.x - hitWidth / 2" y="10" [attr.width]="hitWidth" height="308" fill="transparent" />
            <line [attr.x1]="point.x" [attr.x2]="point.x" [attr.y1]="point.highY" [attr.y2]="point.lowY" class="wick" />
            @if (candleDepth > 0) {
              <path aria-hidden="true" class="candle-side"
                [attr.d]="'M' + (point.x + candleWidth / 2) + ' ' + point.bodyY + ' l' + candleDepth + ' ' + -candleDepth + ' v' + point.height + ' l' + -candleDepth + ' ' + candleDepth + ' Z'" />
              <path aria-hidden="true" class="candle-top"
                [attr.d]="'M' + (point.x - candleWidth / 2) + ' ' + point.bodyY + ' l' + candleDepth + ' ' + -candleDepth + ' h' + candleWidth + ' l' + -candleDepth + ' ' + candleDepth + ' Z'" />
            }
            <rect [attr.x]="point.x - candleWidth / 2" [attr.y]="point.bodyY" [attr.width]="candleWidth" [attr.height]="point.height" class="candle-body" />
            <rect [attr.x]="point.x - candleWidth / 2" [attr.y]="point.volumeY" [attr.width]="candleWidth" [attr.height]="point.volumeHeight" class="volume-bar" />
          </g>
        }
        @for (label of dateLabels; track label.x) {
          <text [attr.x]="label.x" y="341" [attr.text-anchor]="label.anchor" class="chart-label">
            {{ label.date | sessionDate:'MMM d' }}
          </text>
        }
      </svg>
    </div>
    <div class="chart-legend">
      <span class="legend-up">
        Filled: close ≥ open
      </span>
      <span class="legend-down">
        Outlined: close &lt; open
      </span>
      <span class="chart-hint">
        Hover, tap or use arrow keys to explore
      </span>
    </div>
  `,
})
export class CandleChartComponent implements OnChanges, AfterViewInit {
  private readonly zone = inject(NgZone);
  private readonly destroy = inject(DestroyRef);
  @ViewChild('chartSurface', { static: true }) private surface!: ElementRef<HTMLElement>;
  @Input({ required: true }) bars: DailyBar[] = [];
  @Input({ required: true }) symbol = '';
  width = 900;
  candles: Candle[] = [];
  ticks: { y: number; price: number }[] = [];
  dateLabels: { x: number; date: string; anchor: string }[] = [];
  active?: DailyBar;
  candleWidth = 5;
  candleDepth = 0;
  hitWidth = 10;

  ngOnChanges(): void {
    this.active = this.bars.at(-1);
    this.layout();
  }

  ngAfterViewInit(): void {
    const observer = new ResizeObserver(entries => {
      const width = Math.max(240, Math.floor(entries[0].contentRect.width));
      if (this.width === width) return;
      this.zone.run(() => { this.width = width; this.layout(); });
    });
    observer.observe(this.surface.nativeElement);
    this.destroy.onDestroy(() => observer.disconnect());
  }

  onKeydown(event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !this.bars.length) return;
    event.preventDefault();
    const current = this.bars.findIndex(bar => bar.sessionDate === this.active?.sessionDate);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? this.bars.length - 1 : current + (event.key === 'ArrowLeft' ? -1 : 1);
    this.active = this.bars[Math.max(0, Math.min(this.bars.length - 1, index))];
  }

  private layout(): void {
    if (!this.bars.length) { this.candles = []; this.ticks = []; this.dateLabels = []; return; }
    // Number conversion is only for chart coordinates; API prices remain exact strings.
    const low = Math.min(...this.bars.map(bar => Number(bar.low)));
    const high = Math.max(...this.bars.map(bar => Number(bar.high)));
    const padding = Math.max((high - low) * 0.08, 0.01);
    const min = low - padding;
    const max = high + padding;
    const priceY = (price: string): number => 18 + (max - Number(price)) / (max - min) * 215;
    const maxVolume = Math.max(1, ...this.bars.map(bar => Number(bar.volume)));
    const step = (this.width - 80) / this.bars.length;
    this.candleWidth = Math.max(1, Math.min(10, step * 0.55));
    // Fit decorative depth inside session spacing; dense charts retain their exact front faces.
    this.candleDepth = Math.max(0, Math.min(2.5, this.candleWidth * 0.3, (step - this.candleWidth) / 2));
    this.hitWidth = Math.max(1, step);
    this.candles = this.bars.map((bar, index) => {
      const openY = priceY(bar.open);
      const closeY = priceY(bar.close);
      const volumeHeight = Number(bar.volume) / maxVolume * 48;
      return {
        bar, x: 12 + step * (index + 0.5), highY: priceY(bar.high), lowY: priceY(bar.low),
        bodyY: Math.min(openY, closeY), height: Math.max(Math.abs(openY - closeY), 1),
        volumeY: 318 - volumeHeight, volumeHeight, rising: Number(bar.close) >= Number(bar.open),
      };
    });
    this.ticks = Array.from({ length: 4 }, (_, index) => ({ y: 18 + index * 215 / 3, price: max - index * (max - min) / 3 }));
    const indices = this.width < 500 ? [0, this.bars.length - 1] : [0, Math.floor((this.bars.length - 1) / 2), this.bars.length - 1];
    this.dateLabels = [...new Set(indices)].map((index, position, unique) => ({
      x: this.candles[index].x, date: this.bars[index].sessionDate,
      anchor: position === 0 ? 'start' : position === unique.length - 1 ? 'end' : 'middle',
    }));
  }
}
