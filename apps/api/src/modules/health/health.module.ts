import { Controller, Get, Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiException } from '../../common/api-error';
import { Database } from '../../persistence/database';

@ApiTags('health')
@Controller('health')
class HealthController {
  constructor(private readonly db: Database) {}
  @Get()
  @ApiOperation({ summary: 'Readiness including database connectivity and applied schema' })
  async readiness(): Promise<{ status: string; database: string }> {
    try {
      await this.db.pool.query('SELECT 1 FROM symbols, investment_prices, investment_stock_filings LIMIT 1');
      return { status: 'ok', database: 'ready' };
    } catch { throw new ApiException(503, 'DATABASE_UNAVAILABLE', 'Database is unavailable or migrations have not been applied.'); }
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
