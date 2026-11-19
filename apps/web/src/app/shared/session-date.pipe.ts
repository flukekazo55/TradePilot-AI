import { formatDate } from '@angular/common';
import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'sessionDate', standalone: true })
export class SessionDatePipe implements PipeTransform {
  transform(value: string | null | undefined, format = 'MMM d, y'): string {
    // A trading session is a calendar date; make UTC explicit before Angular parses it.
    return value ? formatDate(`${value}T00:00:00Z`, format, 'en-US', 'UTC') : '—';
  }
}
