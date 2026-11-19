import { Body, Controller, Get, HttpCode, Module, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { BarsResponse, SyncResponse } from '@tradepilot/shared-types';
import { Clock } from '../../common/clock';
import { DateRangeDto, SymbolParamDto } from '../../common/request.dto';
import { SymbolsModule } from '../symbols/symbols.module';
import { ExchangeCalendar } from './exchange-calendar';
import { FixtureMarketDataProvider, MARKET_DATA_PROVIDER } from './market-data.provider';
import { MarketDataRepository } from './market-data.repository';
import { MarketDataService } from './market-data.service';

@ApiTags('market-data')
@Controller('market-data/:symbol')
class MarketDataController {
  constructor(private readonly service: MarketDataService) {}

  @Get('bars')
  @ApiOperation({ summary: 'Daily bars from one series, provenance, gaps and independent freshness' })
  bars(@Param() params: SymbolParamDto, @Query() range: DateRangeDto): Promise<BarsResponse> {
    return this.service.bars(params.symbol, range);
  }

  @Post('sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'Synchronous bounded sync; omitted dates default to the last 90 days' })
  @ApiResponse({ status: 409, description: 'SYNC_IN_PROGRESS; retry after the current sync finishes' })
  sync(@Param() params: SymbolParamDto, @Body() range: DateRangeDto): Promise<SyncResponse> {
    return this.service.sync(params.symbol, range);
  }
}

@Module({
  imports: [SymbolsModule], controllers: [MarketDataController],
  providers: [Clock, ExchangeCalendar, MarketDataRepository, MarketDataService, FixtureMarketDataProvider,
    { provide: MARKET_DATA_PROVIDER, useExisting: FixtureMarketDataProvider }],
  exports: [MarketDataService, ExchangeCalendar, Clock, MARKET_DATA_PROVIDER],
})
export class MarketDataModule {}
