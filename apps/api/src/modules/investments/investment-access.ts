import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { ApiException } from '../../common/api-error';
import { isLocalRequest } from '../../common/local-request';
import { config } from '../../config';

const cookie = 'tradepilot_investment';
const cookieOptions = { httpOnly: true, sameSite: 'strict', path: '/api/investments' } as const;
const lifetime = 8 * 60 * 60 * 1000;

function equal(a: string, b: string): boolean {
  const expected = Buffer.from(a);
  const actual = Buffer.from(b);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

@Injectable()
export class InvestmentAccess {
  private failures: number[] = [];
  private readonly sessions = new Map<string, number>();

  signedIn(request: Request): boolean {
    const token = this.token(request);
    return !!token && (this.sessions.get(token) ?? 0) > Date.now();
  }

  unlock(key: string, request: Request, response: Response): void {
    if (!isLocalRequest(request.headers, config.port, true)) throw new ApiException(403, 'VALIDATION_ERROR', 'A local browser origin is required.');
    if (!config.investmentAccessKey) throw new ApiException(503, 'VALIDATION_ERROR', 'Set INVESTMENT_ACCESS_KEY in .env and restart the API.');
    const now = Date.now();
    this.failures = this.failures.filter(time => now - time < 60000);
    if (this.failures.length >= 5) throw new ApiException(429, 'VALIDATION_ERROR', 'Too many unlock attempts. Try again in one minute.', 60);
    if (!equal(config.investmentAccessKey, key)) {
      this.failures.push(now);
      throw new ApiException(401, 'VALIDATION_ERROR', 'The workspace key is incorrect.');
    }
    this.failures = [];
    for (const [token, expiry] of this.sessions) {
      if (expiry <= now || token === this.token(request)) this.sessions.delete(token);
    }
    if (this.sessions.size >= 8) this.sessions.delete(this.sessions.keys().next().value!);
    const token = randomBytes(32).toString('hex');
    this.sessions.set(token, now + lifetime);
    response.cookie(cookie, token, { ...cookieOptions, maxAge: lifetime });
  }

  lock(request: Request, response: Response): void {
    const token = this.token(request);
    if (token) this.sessions.delete(token);
    response.clearCookie(cookie, cookieOptions);
  }

  private token(request: Request): string | undefined {
    const token = request.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(`${cookie}=`))?.slice(cookie.length + 1);
    return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
  }
}

@Injectable()
export class InvestmentAccessGuard implements CanActivate {
  constructor(private readonly access: InvestmentAccess) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!this.access.signedIn(request)) throw new ApiException(401, 'VALIDATION_ERROR', 'Unlock the personal investment workspace first.');
    if (!['GET', 'HEAD'].includes(request.method) && !isLocalRequest(request.headers, config.port, true)) {
      throw new ApiException(403, 'VALIDATION_ERROR', 'A local browser origin is required.');
    }
    return true;
  }
}
