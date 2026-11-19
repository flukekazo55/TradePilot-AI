import 'reflect-metadata';
import { ArgumentMetadata, INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { ApiException, ApiExceptionFilter } from './common/api-error';
import { config } from './config';
import { addResponseSchemas } from './openapi';

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalPipes({
    transform(value: unknown, metadata: ArgumentMetadata): unknown {
      if (metadata.type === 'body' && value !== undefined && (value === null || typeof value !== 'object' || Array.isArray(value))) {
        throw new ApiException(400, 'VALIDATION_ERROR', 'Request body must be a JSON object.');
      }
      return value;
    },
  }, new ValidationPipe({
    transform: true, whitelist: true, forbidNonWhitelisted: true,
    exceptionFactory: errors => new ApiException(400, 'VALIDATION_ERROR', errors.flatMap(error => Object.values(error.constraints || {})).join('; ')),
  }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    const local = (hostname: string): boolean => ['127.0.0.1', 'localhost', '[::1]'].includes(hostname);
    try {
      if (!local(new URL(`http://${req.headers.host}`).hostname)) throw new Error('Non-local host');
      if (req.headers.origin) {
        const origin = new URL(req.headers.origin);
        if (!local(origin.hostname) || !['4200', String(config.port)].includes(origin.port)) throw new Error('Non-local origin');
      }
      if (req.headers['sec-fetch-site'] === 'cross-site') throw new Error('Cross-site request');
    } catch { res.status(403).json({ code: 'VALIDATION_ERROR', message: 'This personal API only accepts local, same-site requests.' }); return; }
    next();
  });
  const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('TradePilot AI — Phase 1')
    .setDescription('Local-only fixture market-data API. Decimal OHLCV values are strings; all timestamps are UTC.').setVersion('0.1.0').build());
  addResponseSchemas(document);
  SwaggerModule.setup('api/docs', app, document);
}
