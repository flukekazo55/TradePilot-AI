import type { DailyBar, FilingInput, InvestmentTransaction, PracticeTrade, RiskAnswers, SeriesInfo, SymbolInfo, SyncRun } from '@tradepilot/shared-types';
import type { PracticeAccount } from '../modules/learning/practice.engine';
import type { ManualObservation } from '../modules/investments/fund-catalog';

export type SymbolDocument = Omit<SymbolInfo, 'symbol'> & { _id: string };
export interface WatchDocument { _id: string; notes: string; updatedAt: Date }
export type SeriesKey = Pick<SeriesInfo, 'timeframe' | 'provider' | 'feed' | 'adjustment'> & { symbol: string };
export type BarDocument = SeriesKey & DailyBar;
export type RunDocument = SeriesKey & Omit<SyncRun, 'id'> & { _id: string };
export interface SyncLease { _id: string; owner: string; expiresAt: Date }
export type PracticeDocument = PracticeAccount & { _id: string; trades: PracticeTrade[] };
export type PriceDocument = ManualObservation & { updatedAt: string };
export type FilingDocument = FilingInput;
export interface FundWatchDocument { _id: string }
export interface ProfileDocument { _id: string; answers: RiskAnswers }
export type TransactionDocument = InvestmentTransaction & { _id: string; sequence: number };
export interface SequenceDocument { _id: string; next: number; revision: number }
export interface SessionDocument { _id: string; expiresAt: Date }
