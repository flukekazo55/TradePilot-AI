import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { config } from './config';

async function main(): Promise<void> {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is required. Run corepack pnpm db:init for local setup.');
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(config.port, '127.0.0.1');
  console.log(`TradePilot API: http://127.0.0.1:${config.port}/api/docs (fixture data)`);
}
void main().catch(error => { console.error(error instanceof Error ? error.message : 'Startup failed'); process.exitCode = 1; });
