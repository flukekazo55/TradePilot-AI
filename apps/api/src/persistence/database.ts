import { Global, Injectable, Module, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { config } from '../config';

@Injectable()
export class Database implements OnApplicationShutdown {
  readonly pool = new Pool({
    connectionString: config.databaseUrl,
    max: config.hostedOrigin ? 2 : 6,
    idleTimeoutMillis: config.hostedOrigin ? 5000 : 10000,
    connectionTimeoutMillis: 3000,
    statement_timeout: 10000,
    idle_in_transaction_session_timeout: 15000,
  });

  constructor() {
    this.pool.on('error', () => console.error('An idle database connection failed'));
  }

  async onApplicationShutdown(): Promise<void> { await this.pool.end(); }
}

@Global()
@Module({ providers: [Database], exports: [Database] })
export class PersistenceModule {}
