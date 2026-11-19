import { Controller, Get, Module, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FeaturedSymbol, SymbolInfo } from '@tradepilot/shared-types';
import { SymbolSearchDto } from '../../common/request.dto';
import { SymbolsRepository } from './symbols.repository';

@ApiTags('symbols')
@Controller('symbols')
class SymbolsController {
  constructor(private readonly symbols: SymbolsRepository) {}
  @Get('featured')
  @ApiOperation({ summary: 'Beginner company profiles grouped by interest; not buy signals or market analysis' })
  featured(): Promise<FeaturedSymbol[]> { return this.symbols.featured(); }

  @Get()
  @ApiOperation({ summary: 'Search the supported MVP symbol master' })
  search(@Query() query: SymbolSearchDto): Promise<SymbolInfo[]> { return this.symbols.search(query.query || ''); }
}

@Module({ controllers: [SymbolsController], providers: [SymbolsRepository], exports: [SymbolsRepository] })
export class SymbolsModule {}
