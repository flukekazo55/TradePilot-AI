export type InvestmentCurrency = 'THB' | 'USD';
export type AssetType = 'US_STOCK' | 'US_ETF' | 'THAI_FUND';
export type AssetCategory = 'STOCK' | 'ETF' | 'MONEY_MARKET' | 'FIXED_INCOME' | 'MIXED' | 'EQUITY' | 'INDEX' | 'GLOBAL_EQUITY';
export type InvestmentPlatform = 'SCB_EASY' | 'FUND_CLICK' | 'OTHER';
export interface InvestmentAsset {
  code: string;
  name: string;
  nameEn: string;
  type: AssetType;
  category: AssetCategory;
  market: 'TH' | 'NASDAQ' | 'NYSE' | 'NYSE_ARCA';
  currency: InvestmentCurrency;
  exposure: string[];
}
export interface FundFacts extends InvestmentAsset {
  type: 'THAI_FUND';
  market: 'TH';
  currency: 'THB';
  manager: string;
  policy: string;
  policyEn: string;
  risk: number;
  platforms: InvestmentPlatform[];
  initialMinimum: string | null;
  subsequentMinimum: string | null;
  settlementDays: number | null;
  benchmark: string | null;
  managementFee: string | null;
  expenseRatio: string | null;
  subscriptionFee: string | null;
  redemptionFee: string | null;
  transactionFee: string | null;
  currencyExposure: string;
  hedge: string;
  drawdown: string | null;
  returns: Partial<Record<'1M' | '3M' | '6M' | '1Y' | '3Y' | '5Y', string>>;
  factsheetUrl: string;
  sourceUrl: string;
  factsAsOf: string;
  checkedOn: string;
}
export interface PriceObservation {
  origin: 'SCBAM_SNAPSHOT' | 'MANUAL_IMPORT';
  date: string;
  price: string;
  sourceUrl: string;
  updatedAt: string;
}
export interface FundOverview extends FundFacts {
  nav: PriceObservation | null;
  navStatus: 'MISSING' | 'STALE' | 'RECENT';
}
export interface FundDetails extends FundOverview {
  history: PriceObservation[];
}
export type RiskProfile = 'Conservative' | 'Moderately Conservative' | 'Moderate' | 'Moderately Aggressive' | 'Aggressive';
export type InvestmentObjective = 'PRESERVE' | 'INCOME' | 'GROWTH';
export interface RiskAnswers {
  experience: number;
  objective: InvestmentObjective;
  monthly: string;
  horizon: number;
  emergency: number;
  liquidity: number;
  stability: number;
  maxLoss: number;
  reaction: number;
  obligations: number;
}
export interface RiskAssessment {
  answers: RiskAnswers;
  profile: RiskProfile;
  score: number;
  maxScore: number;
  suggestedFundRisk: number;
  reasons: string[];
}
export interface FundScreenRequest {
  initial: string;
  monthly: string;
  maxRisk: number;
  horizon: number;
  liquidity: number;
  objective: InvestmentObjective;
  platform: InvestmentPlatform | 'ANY';
}
export interface FundScreenResult {
  fund: FundOverview;
  eligible: boolean;
  reasons: string[];
  tradeoffs: string[];
}
export interface DcaRequest {
  initial: string;
  monthly: string;
  years: number;
  annualReturn: string;
  annualFee: string;
  inflation: string;
}
export interface DcaProjectionPoint {
  month: number;
  contribution: string;
  contributed: string;
  pessimistic: string;
  base: string;
  optimistic: string;
  baseReal: string;
}
export interface DcaProjection {
  assumptions: { pessimistic: string; base: string; optimistic: string };
  months: DcaProjectionPoint[];
  profit: string;
}
export type TransactionType = 'BUY' | 'SELL' | 'DIVIDEND' | 'DEPOSIT' | 'WITHDRAWAL' | 'FEE';
export interface TransactionInput {
  date: string;
  type: TransactionType;
  asset: string | null;
  currency: InvestmentCurrency;
  platform: InvestmentPlatform;
  amount: string;
  units: string | null;
  fx: string | null;
  funding: 'EXTERNAL' | 'CASH';
  reference?: string;
}
export interface InvestmentTransaction extends TransactionInput {
  id: string;
  recordedAt: string;
}
export interface PortfolioHolding {
  asset: InvestmentAsset;
  units: string;
  averageCost: string;
  costThb: string;
  mark: PriceObservation | null;
  markStatus: FundOverview['navStatus'];
  valueThb: string | null;
  unrealizedThb: string | null;
}
export interface PortfolioPoint {
  date: string;
  valueThb: string | null;
  netContributionsThb: string;
  performanceIndex: string | null;
}
export interface PortfolioSummary {
  transactions: InvestmentTransaction[];
  holdings: PortfolioHolding[];
  asOf: string;
  cash: Record<InvestmentCurrency, string>;
  currencyValueThb: Record<InvestmentCurrency, string | null>;
  totalContributedThb: string;
  netContributionsThb: string;
  currentValueThb: string | null;
  realizedThb: string;
  unrealizedThb: string | null;
  profitThb: string | null;
  xirrPercent: string | null;
  drawdownPercent: string | null;
  fx: PriceObservation | null;
  monthlyContributedThb: string;
  history: PortfolioPoint[];
  risk?: RiskStatistics;
}

export interface ResearchPrices {
  source: 'ALPACA' | 'MANUAL' | 'FUND_NAV';
  feed: LivePriceFeedForResearch | null;
  status: 'CURRENT' | 'STALE' | 'MISSING';
  asOf: string | null;
  expectedThrough: string;
  observations: number;
  sources: string[];
  alpaca: 'AVAILABLE' | 'DISABLED' | 'UNAVAILABLE' | null;
  latest: string | null;
}
type LivePriceFeedForResearch = 'iex' | 'sip';
export interface TechnicalResearch {
  sma20: string | null;
  sma50: string | null;
  sma200: string | null;
  rsi14: string | null;
  support20: string | null;
  resistance20: string | null;
  return20: string | null;
}
export interface RiskStatistics {
  frequency: 'DAILY' | 'WEEKLY';
  returnCount: number;
  annualVolatility: string | null;
  historicalVar95: string | null;
  sharpe: string | null;
  maxDrawdown: string | null;
}
export type FundamentalField = 'revenue' | 'grossProfit' | 'operatingIncome' | 'netIncome'
  | 'assets' | 'previousAssets' | 'equity' | 'previousEquity' | 'currentAssets' | 'currentLiabilities'
  | 'inventory' | 'debt' | 'operatingCashFlow' | 'capex' | 'dilutedEps' | 'previousEps'
  | 'shares' | 'dividendPerShare';
export interface FilingInput {
  code: string;
  periodEnd: string;
  filedOn: string;
  sourceUrl: string;
  values: Partial<Record<FundamentalField, string>>;
}
export type FundamentalMetric = 'grossMargin' | 'operatingMargin' | 'netMargin' | 'roa' | 'roe'
  | 'currentRatio' | 'quickRatio' | 'debtEquity' | 'freeCashFlowMillions' | 'epsGrowth'
  | 'pe' | 'pb' | 'ps' | 'historicalPeg' | 'dividendYield';
export interface FundamentalResearch {
  periodEnd: string;
  filedOn: string;
  sources: string[];
  origin: 'SEC_SNAPSHOT' | 'MANUAL_IMPORT';
  stale: boolean;
  metrics: Record<FundamentalMetric, string | null>;
}
export type ResearchFactor = 'TREND' | 'NET_INCOME' | 'FREE_CASH_FLOW';
export interface ResearchReport {
  asset: InvestmentAsset;
  prices: ResearchPrices;
  technical: TechnicalResearch | null;
  risk: RiskStatistics;
  fundamentals: FundamentalResearch | null;
  fund: FundOverview | null;
  conclusion: {
    label: 'POSITIVE' | 'MIXED' | 'NEGATIVE' | 'INSUFFICIENT';
    score: number | null;
    factors: Array<{ id: ResearchFactor; contribution: number }>;
  } | null;
}
export interface MarketProxy {
  code: string;
  source: ResearchPrices;
  return20: string | null;
  annualVolatility: string | null;
}
export interface RebalanceInput {
  targets: Array<{ code: string; weight: string }>;
  feePercent: string;
  taxReserveThb: string;
}
export interface RebalanceResult {
  asOf: string;
  estimatedFeeThb: string;
  taxReserveThb: string;
  cashAfterCostsThb: string;
  feasible: boolean;
  rows: Array<{ code: string; currentThb: string; targetThb: string; changeThb: string }>;
}
