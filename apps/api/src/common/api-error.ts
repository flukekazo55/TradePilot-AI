import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { ApiError, ErrorCode } from '@tradepilot/shared-types';
import type { Response } from 'express';

export class ApiException extends HttpException {
  constructor(status: number, code: ErrorCode, message: string, retryAfterSeconds?: number) {
    super({ code, message, ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) }, status);
  }
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 500;
    let body: ApiError;
    if (error instanceof ApiException) {
      body = error.getResponse() as ApiError;
    } else if (error instanceof HttpException) {
      body = { code: 'VALIDATION_ERROR', message: error.message };
    } else {
      this.logger.error('Unhandled request failure', error instanceof Error ? error.stack : undefined);
      body = { code: 'INTERNAL_ERROR', message: 'The request failed. Please try again.' };
    }
    if (body.retryAfterSeconds !== undefined) response.setHeader('Retry-After', body.retryAfterSeconds);
    response.status(status).json(body);
  }
}
