import 'reflect-metadata';
import { ArgumentMetadata, INestApplication, ValidationError, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { ApiException, ApiExceptionFilter } from './common/api-error';
import { config } from './config';
import { addResponseSchemas } from './openapi';
import { isLocalRequest } from './common/local-request';
import { LivePricesGateway } from './modules/live-prices/live-prices.gateway';

function validationMessages(errors: ValidationError[], prefix = ''): string[] {
  return errors.flatMap(error => {
    const path = prefix + error.property;
    return [
      ...Object.values(error.constraints ?? {}).map(message => prefix ? `${path}: ${message}` : message),
      ...validationMessages(error.children ?? [], `${path}.`),
    ];
  });
}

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
    exceptionFactory: errors => new ApiException(400, 'VALIDATION_ERROR', validationMessages(errors).join('; ')),
  }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!isLocalRequest(req.headers, config.port)) {
      res.status(403).json({ code: 'VALIDATION_ERROR', message: 'This personal API only accepts local, same-site requests.' });
      return;
    }
    next();
  });
  let investmentWindow = 0;
  let investmentRequests = 0;
  app.use('/api/investments', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    const now = Date.now();
    if (now >= investmentWindow) {
      investmentWindow = now + 60000;
      investmentRequests = 0;
    }
    if (++investmentRequests > 180) {
      const retryAfterSeconds = Math.ceil((investmentWindow - now) / 1000);
      res.setHeader('Retry-After', retryAfterSeconds);
      res.status(429).json({ code: 'VALIDATION_ERROR', message: 'Try again shortly.', retryAfterSeconds });
      return;
    }
    next();
  });
  app.get(LivePricesGateway).attach(app.getHttpServer());
  const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('TradePilot AI — Personal Edition')
    .setDescription('Local stock research, sourced fund data, DCA projections and personal transaction ledger. Optional Alpaca trades stream on /api/live-prices?symbol=AAPL over WebSocket. Decimal OHLCV values are strings.').setVersion('0.2.0').addCookieAuth('tradepilot_investment', { type: 'apiKey' }, 'investment').build());
  addResponseSchemas(document);
  SwaggerModule.setup('api/docs', app, document);
}
