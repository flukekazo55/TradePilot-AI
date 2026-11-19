import { Component, Input } from '@angular/core';
import type { Freshness } from '@tradepilot/shared-types';

@Component({
  selector: 'app-freshness', standalone: true,
  template: `
    <span class="chip" [class.positive]="freshness.status === 'FRESH'" [class.warning]="freshness.status === 'STALE'">
      {{ freshness.status === 'FRESH' ? 'Up to date' : freshness.status === 'STALE' ? 'Stale data' : 'Not synced' }}
    </span>
  `,
})
export class FreshnessComponent {
  @Input({ required: true }) freshness!: Freshness;
}
