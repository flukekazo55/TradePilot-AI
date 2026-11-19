import { Injectable } from '@nestjs/common';
import { config } from '../config';

@Injectable()
export class Clock {
  now(): Date { return new Date(config.fixtureNow || Date.now()); }
}
