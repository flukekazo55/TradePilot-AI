import { Global, Injectable, Module, OnApplicationShutdown } from '@nestjs/common';
import { MongoClient } from 'mongodb';
import type { ClientSession } from 'mongodb';
import { config } from '../config';

@Injectable()
export class Database implements OnApplicationShutdown {
  readonly client: MongoClient;
  readonly mongo;

  constructor(uri = config.mongoUri, database = config.mongoDatabase) {
    if (!uri) throw new Error('MONGODB_URI is required.');
    this.client = new MongoClient(uri, {
      maxPoolSize: config.hostedOrigin ? 4 : 10,
      maxIdleTimeMS: 10000,
      serverSelectionTimeoutMS: 5000,
      waitQueueTimeoutMS: 5000,
      socketTimeoutMS: 10000,
    });
    this.mongo = this.client.db(database);
  }

  transaction<T>(operation: (session: ClientSession) => Promise<T>): Promise<T> {
    return this.client.withSession(session => session.withTransaction(() => operation(session), {
      readConcern: { level: 'snapshot' },
      readPreference: 'primary',
    }));
  }

  async onApplicationShutdown(): Promise<void> { await this.client.close(); }
}

@Global()
@Module({ providers: [{ provide: Database, useFactory: () => new Database() }], exports: [Database] })
export class PersistenceModule {}
