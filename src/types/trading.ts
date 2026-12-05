export type Timeframe = "1m" | "5m" | "15m" | "30m" | "1h" | "4h" | "1d";

export type AssetCategory = "CRYPTO" | "GOLD" | "MACRO";

export type DataFreshnessStatus = "LIVE" | "DELAYED" | "STALE" | "UNAVAILABLE";

export type MarketRegime =
  | "BULLISH"
  | "BEARISH"
  | "SIDEWAYS"
  | "HIGH_VOLATILITY"
  | "UNCERTAIN";

export type MarketSession =
  | "ASIA"
  | "LONDON"
  | "LONDON_NY_OVERLAP"
  | "NEW_YORK"
  | "AFTER_HOURS";

export type TradeDirection = "LONG" | "SHORT" | "NO_TRADE";

export type SetupStatus =
  | "WATCHING"
  | "DEVELOPING"
  | "AWAITING_CONFIRMATION"
  | "CONFIRMED"
  | "INVALIDATED"
  | "EXPIRED";

export type SentimentLabel = "BULLISH" | "BEARISH" | "NEUTRAL";

export interface OHLCV {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketTicker {
  symbol: string;
  displayName: string;
  category: AssetCategory;
  price: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  volatilityPct: number;
  session: MarketSession;
  source: string;
  freshness: DataFreshnessStatus;
  isLive: boolean;
  updatedAt: string;
}

export interface SupportResistanceLevel {
  price: number;
  type: "SUPPORT" | "RESISTANCE";
  strength: number; // touches / significance 1-5
  timeframe: Timeframe;
}

export interface SwingPoint {
  time: number;
  price: number;
  type: "HH" | "HL" | "LH" | "LL" | "H" | "L";
}

export interface StructureEvent {
  time: number;
  price: number;
  type: "BOS" | "CHOCH";
  direction: "BULLISH" | "BEARISH";
  description: string;
}

export interface TechnicalSnapshot {
  symbol: string;
  timeframe: Timeframe;
  lastClose: number;
  ema9: number | null;
  ema20: number | null;
  ema50: number | null;
  ema200: number | null;
  rsi14: number | null;
  macd: {
    macd: number;
    signal: number;
    histogram: number;
  } | null;
  atr14: number | null;
  atrPct: number | null;
  vwap: number | null;
  emaAlignment: "BULLISH" | "BEARISH" | "MIXED";
  trendStructure: "HIGHER_HIGHS" | "LOWER_LOWS" | "CONSOLIDATION";
  rsiCondition: "OVERBOUGHT" | "OVERSOLD" | "BULLISH_MOMENTUM" | "BEARISH_MOMENTUM" | "NEUTRAL";
  rsiDivergence: "BULLISH_DIV" | "BEARISH_DIV" | "NONE";
  volatilityRegime: "LOW" | "MODERATE" | "HIGH" | "EXTREME";
  volumeState: "INCREASING" | "DECREASING" | "AVERAGE";
  supportLevels: SupportResistanceLevel[];
  resistanceLevels: SupportResistanceLevel[];
  swings: SwingPoint[];
  structureEvents: StructureEvent[];
  breakoutState: "BREAKOUT_UP" | "BREAKDOWN_DOWN" | "RETEST_SUPPORT" | "RETEST_RESISTANCE" | "NONE";
  series: {
    time: number;
    ema9: number | null;
    ema20: number | null;
    ema50: number | null;
    ema200: number | null;
    vwap: number | null;
    rsi14: number | null;
    macd: number | null;
    macdSignal: number | null;
    macdHist: number | null;
    atr14: number | null;
  }[];
}

export interface TimeframeBias {
  timeframe: "15m" | "1h" | "4h" | "1d";
  bias: MarketRegime;
  confidence: number;
  trend: string;
  technicalStructure: string;
  volatility: string;
  summary: string;
}

export interface MarketBiasReport {
  symbol: string;
  displayName: string;
  overallBias: MarketRegime;
  confidence: number;
  trend: string;
  newsSentiment: SentimentLabel;
  technicalStructure: string;
  volatility: string;
  volumeLabel: string;
  keySupport: number[];
  keyResistance: number[];
  mainReasons: string[];
  supportingEvidence: string[];
  contradictingEvidence: string[];
  bullishScenario: string;
  bearishScenario: string;
  invalidationCondition: string;
  nextImportantEvent: string;
  mtfConflict: boolean;
  mtfConflictDetail: string | null;
  timeframes: TimeframeBias[];
  analyzedAt: string;
}

export type NewsTag =
  | "BTC"
  | "ETH"
  | "GOLD"
  | "FED"
  | "USD"
  | "inflation"
  | "interest rates"
  | "regulations"
  | "ETF"
  | "geopolitical";

export interface NewsAssetImpact {
  asset: string;
  impact: "BULLISH" | "BEARISH" | "NEUTRAL" | "MIXED";
  note: string;
}

export interface NewsAnalysis {
  headline: string;
  shortSummary: string;
  mainEvent: string;
  assetsAffected: string[];
  assetImpacts: NewsAssetImpact[];
  overallImpact: SentimentLabel;
  impactStrength: number; // 0-100
  expectedDuration: string;
  verificationStatus: "CONFIRMED" | "SPECULATION";
  whyItMatters: string;
  immediateReaction: string;
  longerTermEffect: string;
}

export interface NewsArticle {
  id: string;
  title: string;
  url: string;
  source: string;
  provider: string;
  publishedAt: string;
  summary: string;
  tags: NewsTag[];
  sentiment: SentimentLabel;
  importanceScore: number;
  isBreaking: boolean;
  analysis: NewsAnalysis;
}

export interface NewsTimelineEvent {
  articleId: string;
  title: string;
  source: string;
  publishedAt: string;
  importanceScore: number;
  tags: NewsTag[];
  sentiment: SentimentLabel;
  btcReaction: {
    priceAtEvent: number | null;
    change1hPct: number | null;
    change4hPct: number | null;
    change24hPct: number | null;
    sustained: string;
  };
  goldReaction: {
    priceAtEvent: number | null;
    change1hPct: number | null;
    change4hPct: number | null;
    change24hPct: number | null;
    sustained: string;
  };
  evidenceNote: string;
}

export interface DurationStats {
  target: "TP1" | "TP2" | "TP3" | "STOP_LOSS";
  sampleCount: number;
  hitPct: number;
  avgMinutes: number | null;
  medianMinutes: number | null;
  p25Minutes: number | null;
  p75Minutes: number | null;
}

export interface HistoricalValidationResult {
  totalOccurrences: number;
  inSampleOccurrences: number;
  outOfSampleOccurrences: number;
  wins: number;
  losses: number;
  breakevenOrOpen: number;
  winRatePct: number;
  outOfSampleWinRatePct: number | null;
  winRateCI95: [number, number]; // Wilson 95% interval
  tp1HitRatePct: number;
  tp2HitRatePct: number;
  tp3HitRatePct: number;
  slHitRatePct: number;
  avgProfitPct: number;
  avgLossPct: number;
  mfeAvgPct: number;
  maeAvgPct: number;
  maxDrawdownPct: number;
  expectancyR: number;
  profitFactor: number;
  avgRiskReward: number;
  feesPctPerSide: number;
  slippagePctPerSide: number;
  testingDateRange: {
    start: string;
    end: string;
    barsEvaluated: number;
  };
  lowSampleSize: boolean;
  sampleWarning: string | null;
  conditionBreakdown: {
    condition: string;
    occurrences: number;
    winRatePct: number;
    expectancyR: number;
  }[];
  durationDistribution: DurationStats[];
  evidenceDisclaimer: string;
}

export interface TradeValidationCheck {
  step: number;
  label: string;
  passed: boolean;
  detail: string;
}

export interface TradeSetup {
  id: string;
  symbol: string;
  displayName: string;
  direction: TradeDirection;
  status: SetupStatus;
  timeframe: Timeframe;
  setupType: string;
  entryMin: number | null;
  entryMax: number | null;
  stopLoss: number | null;
  tp1: number | null;
  tp2: number | null;
  tp3: number | null;
  riskReward: number | null;
  aiConfidence: number;
  marketBias: MarketRegime;
  technicalConfirmation: string;
  newsConfirmation: string;
  volatilityCondition: string;
  invalidationCondition: string;
  reasons: string[];
  validationChecklist: TradeValidationCheck[];
  historicalValidation: HistoricalValidationResult | null;
  detectedAt: string;
  expiresAt: string;
}

export interface GoldIntelligenceReport {
  ticker: MarketTicker;
  dxy: { price: number | null; change24hPct: number | null; trend: string; available: boolean };
  us10y: { yieldPct: number | null; change24hBps: number | null; available: boolean };
  correlations: {
    goldVsDxy30d: number | null;
    goldVsYield30d: number | null;
    interpretation: string;
  };
  bias: MarketBiasReport;
  upcomingMacroEvents: MacroEvent[];
  goldNews: NewsArticle[];
  rateEnvironment: string;
  usdStrength: string;
}

export interface MacroEvent {
  id: string;
  title: string;
  date: string;
  country: string;
  impact: "HIGH" | "MEDIUM" | "LOW";
  category:
    | "FED"
    | "CPI"
    | "PCE"
    | "NFP"
    | "UNEMPLOYMENT"
    | "GDP"
    | "CENTRAL_BANK"
    | "GEOPOLITICAL"
    | "CRYPTO";
  previous?: string;
  forecast?: string;
  actual?: string;
  notes: string;
}

export interface UserSettings {
  preferredAssets: string[];
  preferredTimeframes: Timeframe[];
  emaFast: number;
  emaSlow: number;
  emaTrend: number;
  minRiskReward: number;
  maxDailyTrades: number;
  minHistoricalSampleSize: number;
  minHistoricalWinRate: number;
  newsImportanceThreshold: number;
  theme: "dark" | "light";
  timezone: string;
  currency: "USD" | "EUR" | "GBP" | "INR";
  defaultStrategyTemplate: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actor: string;
  detail: string;
  createdAt: string;
}

export interface CryptoIntelligenceReport {
  globalStats: {
    totalMarketCapUsd: number | null;
    totalVolume24hUsd: number | null;
    btcDominancePct: number | null;
    ethDominancePct: number | null;
    marketCapChange24hPct: number | null;
    source: string;
    available: boolean;
  };
  derivatives: {
    symbol: string;
    fundingRatePct: number | null;
    openInterestUsd: number | null;
    markPrice: number | null;
    available: boolean;
    note: string;
  }[];
  btcBias: MarketBiasReport;
  ethBias: MarketBiasReport;
  altcoinTickers: MarketTicker[];
  cryptoNews: NewsArticle[];
}

export type AlertType =
  | "CONFIRMED_TRADE"
  | "DEVELOPING_TRADE"
  | "TRADE_INVALIDATED"
  | "SL_HIT"
  | "TP_HIT"
  | "BREAKING_NEWS"
  | "SENTIMENT_CHANGE"
  | "BIAS_REVERSAL"
  | "UPCOMING_MACRO_EVENT"
  | "ABNORMAL_VOLATILITY";

export interface AlertItem {
  id: string;
  dedupKey: string;
  type: AlertType;
  severity: "INFO" | "WARNING" | "CRITICAL";
  symbol: string | null;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  browserEnabled: boolean;
  telegramEnabled: boolean;
  emailEnabled: boolean;
  telegramChatId: string;
  emailAddress: string;
  enabledTypes: AlertType[];
}

export interface JournalEntry {
  id: string;
  setupId: string | null;
  symbol: string;
  direction: "LONG" | "SHORT";
  source: "AI_RECOMMENDED" | "MANUAL";
  status: "TAKEN" | "SKIPPED" | "CLOSED";
  timeframe: Timeframe;
  strategy: string;
  marketCondition: MarketRegime;
  entryPrice: number;
  exitPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  positionSizeUsd: number;
  pnlUsd: number | null;
  pnlPct: number | null;
  rMultiple: number | null;
  notes: string;
  screenshotDataUrl: string | null;
  openedAt: string;
  closedAt: string | null;
}

export interface JournalAnalytics {
  totalTrades: number;
  closedTrades: number;
  takenCount: number;
  skippedCount: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  netPnlUsd: number;
  avgRR: number;
  profitFactor: number;
  maxDrawdownUsd: number;
  bestAsset: string | null;
  bestTimeframe: string | null;
  byStrategy: { strategy: string; trades: number; winRatePct: number; netPnlUsd: number }[];
  byCondition: { condition: string; trades: number; winRatePct: number; netPnlUsd: number }[];
  aiVsManual: {
    aiTrades: number;
    aiWinRatePct: number;
    aiNetPnlUsd: number;
    manualTrades: number;
    manualWinRatePct: number;
    manualNetPnlUsd: number;
  };
}

export type BacktestStrategyId =
  | "EMA_PULLBACK"
  | "EMA_CROSSOVER"
  | "BREAKOUT_RETEST"
  | "RSI_DIVERGENCE"
  | "MTF_STRUCTURE";

export interface BacktestConfig {
  symbol: string;
  strategy: BacktestStrategyId;
  timeframe: Timeframe;
  startDate: string;
  endDate: string;
  emaFast: number;
  emaSlow: number;
  rsiPeriod: number;
  rsiOverbought: number;
  rsiOversold: number;
  stopLossAtrMult: number;
  takeProfitRR: number;
  feePctPerSide: number;
  slippagePctPerSide: number;
  initialCapital: number;
  inSampleSplitPct: number; // e.g., 70
}

export interface BacktestTrade {
  entryTime: number;
  exitTime: number;
  direction: "LONG" | "SHORT";
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  outcome: "WIN" | "LOSS";
  pnlUsd: number;
  pnlPct: number;
  rMultiple: number;
  barsHeld: number;
  sampleSplit: "IN_SAMPLE" | "OUT_OF_SAMPLE";
}

export interface BacktestResult {
  config: BacktestConfig;
  barsTested: number;
  actualDateRange: { start: string; end: string };
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  inSampleWinRatePct: number | null;
  outOfSampleWinRatePct: number | null;
  netProfitUsd: number;
  totalReturnPct: number;
  profitFactor: number;
  expectancyR: number;
  maxDrawdownPct: number;
  sharpeApprox: number;
  avgBarsHeld: number;
  avgHoldingMinutes: number;
  longStats: {
    trades: number;
    wins: number;
    winRatePct: number;
    netProfitUsd: number;
    avgR: number;
  };
  shortStats: {
    trades: number;
    wins: number;
    winRatePct: number;
    netProfitUsd: number;
    avgR: number;
  };
  monthlyPerformance: {
    month: string;
    trades: number;
    wins: number;
    winRatePct: number;
    netProfitUsd: number;
    returnPct: number;
  }[];
  equityCurve: { time: number; equity: number; drawdownPct: number }[];
  trades: BacktestTrade[];
  warning: string | null;
}
