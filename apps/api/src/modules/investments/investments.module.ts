import { Body, Controller, Delete, Get, HttpCode, Module, Param, Post, Put, Req, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { SymbolsModule } from '../symbols/symbols.module';
import { InvestmentAccess, InvestmentAccessGuard } from './investment-access';
import { projectDca, screenFunds } from './investment-calculations';
import { CsvDto, DcaDto, FilingDto, FundScreenDto, PriceBatchDto, RebalanceDto, RiskAnswersDto, TransactionDto, UnlockDto } from './investment.dto';
import { InvestmentsService } from './investments.service';
import { ManualFundDataProvider } from './manual-fund-data.provider';
import { InvestmentResearchService } from './research.service';
import { ResearchStockPrices } from './research-prices';
import { simulateRebalance } from './rebalance';
import { readTransactionCsv, writeTransactionCsv } from './transaction-csv';

@ApiTags('investments')
@Controller('investments')
class InvestmentsController {
  constructor(private readonly service: InvestmentsService, private readonly access: InvestmentAccess, private readonly research: InvestmentResearchService) {}

  @Get('assets')
  @ApiOperation({ summary: 'Investment assets including the existing US stock catalog' })
  assets() { return this.service.assets(); }

  @Get('funds')
  @ApiOperation({ summary: 'Sourced mutual fund share classes and most recent available NAV' })
  funds() { return this.service.funds.catalog(); }

  @Get('funds/:code')
  @ApiOperation({ summary: 'Fund factsheet metrics and historical daily NAV observations' })
  fund(@Param('code') code: string) { return this.service.fund(code); }

  @Post('screen')
  @HttpCode(200)
  @ApiOperation({ summary: 'Filter funds by minimums, channel, liquidity, time horizon and risk' })
  async screen(@Body() params: FundScreenDto) { return screenFunds(await this.service.funds.catalog(), params); }

  @Post('dca')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hypothetical monthly DCA schedule with fees and inflation' })
  dca(@Body() input: DcaDto) { return projectDca(input); }

  @Get('research/market')
  @ApiOperation({ summary: 'Evidence and 20-session performance of US market and sector ETF proxies' })
  market() { return this.research.market(); }

  @Get('research/:code')
  @ApiOperation({ summary: 'Source-tagged stock, ETF or fund analysis using available non-fixture evidence' })
  report(@Param('code') code: string) { return this.research.report(code); }

  @Get('session')
  @ApiOperation({ summary: 'Check whether the private workspace is unlocked' })
  async session(@Req() request: Request) { return { unlocked: await this.access.signedIn(request.headers) }; }

  @Post('session')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unlock the local workspace with an HttpOnly session cookie' })
  unlock(@Body() input: UnlockDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.access.unlock(input.key, request, response);
  }

  @Delete('session')
  @HttpCode(204)
  @UseGuards(InvestmentAccessGuard)
  @ApiCookieAuth('investment')
  lock(@Req() request: Request, @Res({ passthrough: true }) response: Response) { return this.access.lock(request, response); }
}

@ApiTags('investments')
@ApiCookieAuth('investment')
@UseGuards(InvestmentAccessGuard)
@Controller('investments')
class PersonalLedgerController {
  constructor(private readonly service: InvestmentsService) {}

  @Get('watchlist')
  watchlist() { return this.service.watchlist(); }

  @Put('watchlist/:code')
  watch(@Param('code') code: string) { return this.service.setWatched(code, true); }

  @Delete('watchlist/:code')
  unwatch(@Param('code') code: string) { return this.service.setWatched(code, false); }

  @Get('profile')
  @ApiOperation({ summary: 'Read the saved internal risk assessment if completed' })
  profile() { return this.service.profile(); }

  @Put('profile')
  @ApiOperation({ summary: 'Compute and save the internal risk assessment' })
  saveProfile(@Body() input: RiskAnswersDto) { return this.service.saveProfile(input); }

  @Post('prices')
  @ApiOperation({ summary: 'Import dated, source-linked NAV, USD prices or USD/THB rates' })
  prices(@Body() input: PriceBatchDto) { return this.service.importPrices(input.rows); }

  @Get('portfolio')
  @ApiOperation({ summary: 'Calculate a portfolio valuation and performance using sourced price records' })
  portfolio() { return this.service.portfolio(); }

  @Post('research/filings')
  @ApiOperation({ summary: 'Import sourced annual US stock financial statements' })
  filing(@Body() input: FilingDto) { return this.service.importFiling(input); }

  @Post('portfolio/rebalance')
  @HttpCode(200)
  @ApiOperation({ summary: 'Simulate target allocations, fees and a tax reserve without modifying the ledger' })
  async rebalance(@Body() input: RebalanceDto) { return simulateRebalance(await this.service.portfolio(), input); }

  @Post('transactions')
  @ApiOperation({ summary: 'Record a completed investment transaction manually' })
  transaction(@Body() input: TransactionDto) { return this.service.record([input]); }

  @Post('transactions/import')
  @ApiOperation({ summary: 'Import up to 200 CSV rows atomically and skip duplicates' })
  importTransactions(@Body() input: CsvDto) { return this.service.record(readTransactionCsv(input.csv)); }

  @Get('transactions/export')
  @ApiOperation({ summary: 'Export the portfolio ledger in an importable CSV format' })
  async exportTransactions(@Res() response: Response) {
    response.type('text/csv').attachment('tradepilot-transactions.csv').send(writeTransactionCsv(await this.service.transactions()));
  }
}

@Module({
  imports: [SymbolsModule],
  controllers: [InvestmentsController, PersonalLedgerController],
  exports: [InvestmentAccess],
  providers: [ManualFundDataProvider, InvestmentsService, InvestmentAccess, ResearchStockPrices, InvestmentResearchService],
})
export class InvestmentsModule {}
