import { Controller, Get, Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiException } from '../../common/api-error';
import { Database } from '../../persistence/database';
import { mongoSchemaVersion } from '../../persistence/migrate';

@ApiTags('health')
@Controller('health')
class HealthController {
  constructor(private readonly db: Database) {}
  @Get()
  @ApiOperation({ summary: 'Readiness including database connectivity and applied schema' })
  async readiness(): Promise<{ status: string; database: string }> {
    try {
      const version = await this.db.mongo.collection<{ _id: string; version: number }>('schema_version').findOne({ _id: 'workspace' });
      if (version?.version !== mongoSchemaVersion) throw new Error('Database setup required');
      return { status: 'ok', database: 'ready' };
    } catch { throw new ApiException(503, 'DATABASE_UNAVAILABLE', 'Database is unavailable or migrations have not been applied.'); }
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
