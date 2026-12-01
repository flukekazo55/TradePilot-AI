import { Module } from '@nestjs/common';
import { HealthModule } from './modules/health/health.module';
import { MarketDataModule } from './modules/market-data/market-data.module';
import { SymbolsModule } from './modules/symbols/symbols.module';
import { WatchlistModule } from './modules/watchlist/watchlist.module';
import { PersistenceModule } from './persistence/database';
import { LearningModule } from './modules/learning/learning.module';
import { InvestmentsModule } from './modules/investments/investments.module';
import { LivePricesGateway } from './modules/live-prices/live-prices.gateway';

@Module({ imports: [PersistenceModule, HealthModule, SymbolsModule, WatchlistModule, MarketDataModule, LearningModule, InvestmentsModule], providers: [LivePricesGateway] })
export class AppModule {}
