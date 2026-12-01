import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { Server } from 'node:http';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { config } from './config';

export async function createHostedServer(): Promise<Server> {
  if (!config.hostedOrigin || !config.databaseUrl || !config.investmentAccessKey) {
    throw new Error('Set TRADEPILOT_ORIGIN, DATABASE_URL and INVESTMENT_ACCESS_KEY for the hosted app.');
  }
  const app = await NestFactory.create(AppModule, { abortOnError: false });
  configureApp(app);
  await app.init();
  return app.getHttpServer();
}
