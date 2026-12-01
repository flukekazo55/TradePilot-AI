import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type { Request, Response } from 'express';
import { ApiException } from '../../common/api-error';
import { isAppRequest } from '../../common/local-request';
import { config } from '../../config';
import { Database } from '../../persistence/database';
import type { SessionDocument } from '../../persistence/documents';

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

  constructor(private readonly db: Database) {}

  private get hostedSessions() { return this.db.mongo.collection<SessionDocument>('hosted_workspace_sessions'); }

  async signedIn(headers: IncomingHttpHeaders): Promise<boolean> {
    const token = this.token(headers);
    if (!token) return false;
    if (!config.hostedOrigin) return (this.sessions.get(token) ?? 0) > Date.now();
    if (!config.investmentAccessKey) return false;
    return !!await this.hostedSessions.findOne({ _id: this.hash(token), expiresAt: { $gt: new Date() } });
  }

  async unlock(key: string, request: Request, response: Response): Promise<void> {
    if (!isAppRequest(request.headers, config.port, true, config.hostedOrigin)) {
      throw new ApiException(403, 'VALIDATION_ERROR', 'A trusted browser origin is required.');
    }
    if (!config.investmentAccessKey) throw new ApiException(503, 'VALIDATION_ERROR', 'Set INVESTMENT_ACCESS_KEY and restart the API.');
    const now = Date.now();
    this.failures = this.failures.filter(time => now - time < 60000);
    if (this.failures.length >= 5) throw new ApiException(429, 'VALIDATION_ERROR', 'Too many unlock attempts. Try again in one minute.', 60);
    if (!equal(config.investmentAccessKey, key)) {
      this.failures.push(now);
      throw new ApiException(401, 'VALIDATION_ERROR', 'The workspace key is incorrect.');
    }
    this.failures = [];
    const oldToken = this.token(request.headers);
    const token = randomBytes(32).toString('hex');
    if (config.hostedOrigin) {
      // Use a shared store because Vercel can route the next request to a different instance.
      await this.db.transaction(async session => {
        if (oldToken) await this.hostedSessions.deleteOne({ _id: this.hash(oldToken) }, { session });
        await this.hostedSessions.insertOne({ _id: this.hash(token), expiresAt: new Date(now + lifetime) }, { session });
      });
    } else {
      for (const [existing, expiry] of this.sessions) {
        if (expiry <= now || existing === oldToken) this.sessions.delete(existing);
      }
      if (this.sessions.size >= 8) this.sessions.delete(this.sessions.keys().next().value!);
      this.sessions.set(token, now + lifetime);
    }
    response.cookie(this.cookieName, token, { ...this.cookieOptions, maxAge: lifetime });
  }

  async lock(request: Request, response: Response): Promise<void> {
    const token = this.token(request.headers);
    if (token) {
      if (config.hostedOrigin) {
        await this.hostedSessions.deleteOne({ _id: this.hash(token) });
      } else {
        this.sessions.delete(token);
      }
    }
    response.clearCookie(this.cookieName, this.cookieOptions);
  }

  private get cookieName(): string { return config.hostedOrigin ? 'tradepilot_hosted' : 'tradepilot_investment'; }
  private get cookieOptions() {
    return { httpOnly: true, sameSite: 'strict', secure: !!config.hostedOrigin, path: config.hostedOrigin ? '/api' : '/api/investments' } as const;
  }
  private hash(token: string): string {
    return createHmac('sha256', config.investmentAccessKey!).update(token).digest('hex');
  }
  private token(headers: IncomingHttpHeaders): string | undefined {
    const prefix = `${this.cookieName}=`;
    const token = headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(prefix))?.slice(prefix.length);
    return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
  }
}

@Injectable()
export class InvestmentAccessGuard implements CanActivate {
  constructor(private readonly access: InvestmentAccess) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (!await this.access.signedIn(request.headers)) throw new ApiException(401, 'VALIDATION_ERROR', 'Unlock the personal investment workspace first.');
    if (!['GET', 'HEAD'].includes(request.method) && !isAppRequest(request.headers, config.port, true, config.hostedOrigin)) {
      throw new ApiException(403, 'VALIDATION_ERROR', 'A trusted browser origin is required.');
    }
    return true;
  }
}
