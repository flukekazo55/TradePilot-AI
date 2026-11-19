import { Module } from '@nestjs/common';
import { HealthModule } from './modules/health/health.module';
import { MarketDataModule } from './modules/market-data/market-data.module';
import { SymbolsModule } from './modules/symbols/symbols.module';
import { WatchlistModule } from './modules/watchlist/watchlist.module';
import { PersistenceModule } from './persistence/database';
import { LearningModule } from './modules/learning/learning.module';

@Module({ imports: [PersistenceModule, HealthModule, SymbolsModule, WatchlistModule, MarketDataModule, LearningModule] })
export class AppModule {}
