export type ErrorCode =
  | 'VALIDATION_ERROR' | 'SYMBOL_NOT_FOUND' | 'SYNC_IN_PROGRESS'
  | 'PROVIDER_UNAVAILABLE' | 'PROVIDER_RATE_LIMITED' | 'INVALID_PROVIDER_DATA'
  | 'CALENDAR_OUT_OF_RANGE' | 'DATABASE_UNAVAILABLE' | 'INTERNAL_ERROR'
  | 'PRACTICE_STATE_CHANGED' | 'PRACTICE_ACTION_UNAVAILABLE';

export interface ApiError {
  code: ErrorCode;
  message: string;
  retryAfterSeconds?: number;
}

export interface SymbolInfo {
  symbol: string;
  name: string;
  exchange: 'NASDAQ' | 'NYSE';
  currency: 'USD';
  active: boolean;
}

export interface FeaturedSymbol extends SymbolInfo {
  category: 'TECH' | 'AUTOMOTIVE';
  familiarFor: string;
  studyFocus: string;
  sourceUrl: string;
  verifiedOn: string;
}

export interface DateRange { from: string; to: string }

export type LivePriceFeed = 'iex' | 'sip';
export type LivePriceStatus = 'DISABLED' | 'CONNECTING' | 'WAITING' | 'RECONNECTING' | 'UNAVAILABLE' | 'UNSUPPORTED';
export type LivePriceMessage =
  | { type: 'status'; feed: LivePriceFeed; status: LivePriceStatus; clearPrice?: true }
  | { type: 'trade'; feed: LivePriceFeed; symbol: string; price: string; marketTime: string };

export interface SeriesInfo {
  timeframe: '1d';
  provider: string;
  feed: string;
  adjustment: 'unadjusted';
  fixture: boolean;
}

export interface DailyBar {
  sessionDate: string;
  barTime: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
  ingestedAt: string;
}

export interface Freshness {
  status: 'EMPTY' | 'FRESH' | 'STALE';
  latestAvailableSession: string | null;
  latestCompletedSession: string | null;
  lastIngestedAt: string | null;
  marketDate: string;
  sessionStatus: 'NON_TRADING_DAY' | 'BEFORE_OPEN' | 'IN_PROGRESS' | 'CLOSED';
  calendarFrom: string;
  calendarTo: string;
  asOf: string;
}

export interface SyncRun extends DateRange {
  id: string;
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  barCount: number;
  startedAt: string;
  completedAt: string | null;
  dataTimestamp: string | null;
  error: ApiError | null;
}

export interface WatchlistItem {
  symbol: SymbolInfo;
  notes: string;
  series: SeriesInfo;
  freshness: Freshness;
  lastSync: SyncRun | null;
}

export interface BarsResponse extends DateRange {
  symbol: SymbolInfo;
  series: SeriesInfo;
  bars: DailyBar[];
  gaps: string[];
  freshness: Freshness;
  lastSync: SyncRun | null;
}

export interface SyncResponse {
  symbol: string;
  series: SeriesInfo;
  run: SyncRun;
  freshness: Freshness;
}

export type PracticeAction = 'BUY' | 'SELL' | 'NEXT_DAY' | 'RESET';

export interface PracticeRequest {
  action: PracticeAction;
  expectedRevision: number;
}

export interface PracticeTrade {
  id: string;
  action: 'BUY' | 'SELL';
  day: number;
  price: string;
  realizedPnl: string | null;
}

export interface PracticeResponse {
  revision: number;
  scenario: {
    id: 'first-share-v1';
    symbol: 'DEMO';
    currency: 'USD';
    fictional: true;
    day: number;
    totalDays: number;
    price: string;
    observedPrices: { day: number; price: string }[];
    assumptions: { fees: '0.00'; slippage: '0.00'; taxesIncluded: false; fxIncluded: false };
  };
  account: {
    startingCash: string;
    cash: string;
    shares: 0 | 1;
    entryPrice: string | null;
    positionValue: string;
    unrealizedPnl: string;
    realizedPnl: string;
    equity: string;
    totalPnl: string;
  };
  trades: PracticeTrade[];
  allowedActions: PracticeAction[];
  liveMarketAssessment: 'UNAVAILABLE';
}

export * from './investments';
