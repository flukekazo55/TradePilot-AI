import { Body, Controller, Delete, Get, HttpCode, Module, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { WatchlistItem } from '@tradepilot/shared-types';
import { SymbolParamDto, WatchlistBodyDto } from '../../common/request.dto';
import { MarketDataModule } from '../market-data/market-data.module';
import { SymbolsModule } from '../symbols/symbols.module';
import { WatchlistService } from './watchlist.service';

@ApiTags('watchlist')
@Controller('watchlist')
class WatchlistController {
  constructor(private readonly service: WatchlistService) {}
  @Get()
  @ApiOperation({ summary: 'List watched symbols with notes, freshness and latest sync' })
  list(): Promise<WatchlistItem[]> { return this.service.list(); }
  @Put(':symbol')
  @ApiOperation({ summary: 'Idempotently add a symbol or update its notes' })
  put(@Param() params: SymbolParamDto, @Body() body: WatchlistBodyDto): Promise<WatchlistItem> { return this.service.put(params.symbol, body.notes); }
  @Delete(':symbol')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a watchlist item while preserving market data' })
  remove(@Param() params: SymbolParamDto): Promise<void> { return this.service.remove(params.symbol); }
}

@Module({ imports: [SymbolsModule, MarketDataModule], controllers: [WatchlistController], providers: [WatchlistService] })
export class WatchlistModule {}
