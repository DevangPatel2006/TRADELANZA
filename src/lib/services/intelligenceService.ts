import { emitAlert } from "@/lib/alerts/alertEngine";
import { generateGroundedMarketInterpretation, type LLMInterpretation } from "@/lib/ai/llmProvider";
import { getDb } from "@/lib/db";
import {
  fetchBinanceDerivatives,
  fetchCryptoGlobalStats,
  getMarketTicker,
  getOHLCV,
} from "@/lib/market/providers";
import { getUpcomingMacroEvents } from "@/lib/news/macroCalendar";
import { queryNewsArchive, refreshNewsArchive } from "@/lib/news/providers";
import { buildMarketBiasReport } from "@/lib/quant/biasEngine";
import { computeTechnicalSnapshot } from "@/lib/quant/indicators";
import { detectTradeSetup } from "@/lib/quant/setupDetector";
import { getUserSettings } from "@/lib/services/settingsService";
import type {
  CryptoIntelligenceReport,
  DataFreshnessStatus,
  GoldIntelligenceReport,
  MarketBiasReport,
  MarketTicker,
  NewsArticle,
  OHLCV,
  TechnicalSnapshot,
  Timeframe,
  TradeSetup,
} from "@/types/trading";

let lastNewsRefreshTs = 0;

export async function ensureFreshNews(force = false): Promise<NewsArticle[]> {
  const existing = queryNewsArchive({ limit: 80 });
  if (force || existing.length === 0 || Date.now() - lastNewsRefreshTs > 60_000) {
    try {
      await refreshNewsArchive();
      lastNewsRefreshTs = Date.now();
    } catch {
      // keep existing archive if offline
    }
  }
  const articles = queryNewsArchive({ limit: 80 });

  // Emit alert for breaking high-importance news
  for (const art of articles.slice(0, 5)) {
    if (art.isBreaking && art.importanceScore >= 78) {
      await emitAlert({
        dedupKey: `news_${art.id}`,
        type: "BREAKING_NEWS",
        severity: art.importanceScore >= 85 ? "CRITICAL" : "WARNING",
        symbol: art.tags.includes("BTC")
          ? "BTC/USDT"
          : art.tags.includes("GOLD")
            ? "XAU/USD"
            : null,
        title: `Breaking (${art.importanceScore}/100): ${art.title}`,
        message: `${art.source} · ${art.analysis.whyItMatters}`,
      });
    }
  }

  return articles;
}

export function filterNewsForSymbol(symbol: string, allNews: NewsArticle[]): NewsArticle[] {
  const s = symbol.toUpperCase();
  return allNews.filter((art) => {
    if (s.includes("BTC")) {
      return art.tags.includes("BTC") || art.tags.includes("ETF") || art.tags.includes("FED") || art.tags.includes("regulations");
    }
    if (s.includes("ETH")) {
      return art.tags.includes("ETH") || art.tags.includes("ETF") || art.tags.includes("FED") || art.tags.includes("regulations");
    }
    if (s.includes("XAU") || s.includes("GOLD")) {
      return (
        art.tags.includes("GOLD") ||
        art.tags.includes("FED") ||
        art.tags.includes("USD") ||
        art.tags.includes("inflation") ||
        art.tags.includes("interest rates") ||
        art.tags.includes("geopolitical")
      );
    }
    return art.tags.includes("BTC") || art.tags.includes("ETH") || art.tags.includes("regulations");
  });
}

export function getWatchlist(): { symbol: string; displayName: string; category: string }[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT symbol, display_name, category FROM watchlist ORDER BY created_at ASC")
    .all() as Array<{ symbol: string; display_name: string; category: string }>;
  return rows.map((r) => ({
    symbol: r.symbol,
    displayName: r.display_name,
    category: r.category,
  }));
}

export async function analyzeInstrument(
  symbol: string,
  displayName: string,
  entryTimeframe: Timeframe = "15m",
  forceRefresh = false
): Promise<{
  ticker: MarketTicker;
  candles: OHLCV[];
  source: string;
  freshness: DataFreshnessStatus;
  isLive: boolean;
  entrySnapshot: TechnicalSnapshot;
  biasReport: MarketBiasReport;
  setup: TradeSetup;
  aiInterpretation: LLMInterpretation;
}> {
  const [ticker, entryRes, tf15Res, tf1hRes, tf4hRes, tf1dRes, allNews] = await Promise.all([
    getMarketTicker(symbol, displayName),
    getOHLCV(symbol, entryTimeframe, 2000, forceRefresh),
    entryTimeframe === "15m" ? Promise.resolve(null) : getOHLCV(symbol, "15m", 300, false),
    entryTimeframe === "1h" ? Promise.resolve(null) : getOHLCV(symbol, "1h", 300, false),
    entryTimeframe === "4h" ? Promise.resolve(null) : getOHLCV(symbol, "4h", 300, false),
    entryTimeframe === "1d" ? Promise.resolve(null) : getOHLCV(symbol, "1d", 260, false),
    ensureFreshNews(false),
  ]);

  const entrySnapshot = computeTechnicalSnapshot(symbol, entryTimeframe, entryRes.candles);
  const snap15m =
    entryTimeframe === "15m"
      ? entrySnapshot
      : computeTechnicalSnapshot(symbol, "15m", tf15Res?.candles ?? []);
  const snap1h =
    entryTimeframe === "1h"
      ? entrySnapshot
      : computeTechnicalSnapshot(symbol, "1h", tf1hRes?.candles ?? []);
  const snap4h =
    entryTimeframe === "4h"
      ? entrySnapshot
      : computeTechnicalSnapshot(symbol, "4h", tf4hRes?.candles ?? []);
  const snap1d =
    entryTimeframe === "1d"
      ? entrySnapshot
      : computeTechnicalSnapshot(symbol, "1d", tf1dRes?.candles ?? []);

  const relevantNews = filterNewsForSymbol(symbol, allNews);
  const upcomingMacro = getUpcomingMacroEvents();

  const biasReport = buildMarketBiasReport({
    symbol,
    displayName,
    snapshots: { "15m": snap15m, "1h": snap1h, "4h": snap4h, "1d": snap1d },
    relevantNews,
    upcomingMacro,
  });

  const higherTfSnapshot =
    entryTimeframe === "15m" || entryTimeframe === "5m" || entryTimeframe === "1m" || entryTimeframe === "30m"
      ? snap4h
      : snap1d;

  const settings = getUserSettings();
  const setup = detectTradeSetup({
    symbol,
    displayName,
    timeframe: entryTimeframe,
    candles: entryRes.candles,
    entrySnapshot,
    higherTfSnapshot,
    biasReport,
    relevantNews,
    upcomingMacro,
    isDataLive: entryRes.isLive,
    settings,
  });

  const aiInterpretation = await generateGroundedMarketInterpretation(biasReport, setup);

  // Trigger deduplicated alerts
  const hourBucket = new Date().toISOString().slice(0, 13);
  if (setup.status === "CONFIRMED" && setup.direction !== "NO_TRADE") {
    await emitAlert({
      dedupKey: `confirmed_${setup.symbol}_${setup.timeframe}_${setup.direction}_${hourBucket}`,
      type: "CONFIRMED_TRADE",
      severity: "CRITICAL",
      symbol: setup.symbol,
      title: `Confirmed ${setup.direction}: ${setup.symbol} (${setup.timeframe})`,
      message: `${setup.setupType} | Entry ${setup.entryMin}-${setup.entryMax} | SL ${setup.stopLoss} | TP1 ${setup.tp1} | Confidence ${setup.aiConfidence}/100`,
    });
  } else if (setup.status === "AWAITING_CONFIRMATION" && setup.direction !== "NO_TRADE") {
    await emitAlert({
      dedupKey: `developing_${setup.symbol}_${setup.timeframe}_${setup.direction}_${hourBucket}`,
      type: "DEVELOPING_TRADE",
      severity: "INFO",
      symbol: setup.symbol,
      title: `Developing ${setup.direction}: ${setup.symbol} (${setup.timeframe})`,
      message: `${setup.setupType} awaiting final confirmation (${setup.aiConfidence}/100).`,
    });
  }

  if (entrySnapshot.volatilityRegime === "EXTREME") {
    await emitAlert({
      dedupKey: `vol_${symbol}_${entryTimeframe}_${hourBucket}`,
      type: "ABNORMAL_VOLATILITY",
      severity: "WARNING",
      symbol,
      title: `Abnormal Volatility Alert: ${symbol}`,
      message: `ATR volatility reached ${entrySnapshot.atrPct?.toFixed(2)}% on ${entryTimeframe}. Exercise strict position sizing.`,
    });
  }

  return {
    ticker,
    candles: entryRes.candles,
    source: entryRes.source,
    freshness: entryRes.freshness,
    isLive: entryRes.isLive,
    entrySnapshot,
    biasReport,
    setup,
    aiInterpretation,
  };
}

function pearsonCorrelation(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 10) return null;
  const xa = a.slice(-n);
  const xb = b.slice(-n);
  const meanA = xa.reduce((s, v) => s + v, 0) / n;
  const meanB = xb.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = xa[i] - meanA;
    const db = xb[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  if (den === 0) return null;
  return Number((num / den).toFixed(2));
}

function computeDailyReturns(candles: OHLCV[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1].close;
    const curr = candles[i].close;
    if (prev > 0) {
      const day = new Date(candles[i].time * 1000).toISOString().slice(0, 10);
      map.set(day, (curr - prev) / prev);
    }
  }
  return map;
}

export async function getGoldIntelligenceReport(): Promise<GoldIntelligenceReport> {
  const [goldAnalysis, dxyTicker, dxyDaily, yieldTicker, yieldDaily, goldDaily, allNews] =
    await Promise.all([
      analyzeInstrument("XAU/USD", "Gold Spot", "1h", false),
      getMarketTicker("DXY", "US Dollar Index"),
      getOHLCV("DXY", "1d", 60, false),
      getMarketTicker("US10Y", "US 10Y Yield"),
      getOHLCV("US10Y", "1d", 60, false),
      getOHLCV("XAU/USD", "1d", 60, false),
      ensureFreshNews(false),
    ]);

  // Empirical aligned daily return correlations
  const goldRet = computeDailyReturns(goldDaily.candles);
  const dxyRet = computeDailyReturns(dxyDaily.candles);
  const yldRet = computeDailyReturns(yieldDaily.candles);

  const gDxyA: number[] = [];
  const gDxyB: number[] = [];
  for (const [day, r] of goldRet.entries()) {
    const dr = dxyRet.get(day);
    if (dr !== undefined) {
      gDxyA.push(r);
      gDxyB.push(dr);
    }
  }

  const gYldA: number[] = [];
  const gYldB: number[] = [];
  for (const [day, r] of goldRet.entries()) {
    const yr = yldRet.get(day);
    if (yr !== undefined) {
      gYldA.push(r);
      gYldB.push(yr);
    }
  }

  const goldVsDxy30d = pearsonCorrelation(gDxyA, gDxyB);
  const goldVsYield30d = pearsonCorrelation(gYldA, gYldB);

  const interpretationParts: string[] = [];
  if (goldVsDxy30d !== null) {
    interpretationParts.push(
      `Observed Gold/DXY 30d return correlation is ${goldVsDxy30d} (${
        goldVsDxy30d < -0.3
          ? "classic inverse relationship active"
          : goldVsDxy30d > 0.2
            ? "unusual positive co-movement — safe-haven demand overriding USD strength"
            : "weak/decoupled correlation"
      }).`
    );
  } else {
    interpretationParts.push("DXY historical overlap unavailable for correlation computation.");
  }

  if (goldVsYield30d !== null) {
    interpretationParts.push(
      `Observed Gold/US10Y correlation is ${goldVsYield30d}.`
    );
  }

  const dxyTrend = !dxyTicker.isLive
    ? "Unavailable"
    : dxyTicker.change24hPct > 0.25
      ? "Strengthening"
      : dxyTicker.change24hPct < -0.25
        ? "Weakening"
        : "Flat / Consolidating";

  const yieldVal = yieldTicker.isLive
    ? Number((yieldTicker.price > 15 ? yieldTicker.price / 10 : yieldTicker.price).toFixed(2))
    : null;
  const rateEnvironment =
    yieldVal !== null
      ? `US 10Y Treasury Yield ~${yieldVal}% (${
          yieldTicker.change24hPct >= 0 ? "rising" : "easing"
        } today)`
      : "Treasury yield feed unavailable; monitor FOMC/CPI expectations.";

  return {
    ticker: goldAnalysis.ticker,
    dxy: {
      price: dxyTicker.isLive ? dxyTicker.price : null,
      change24hPct: dxyTicker.isLive ? dxyTicker.change24hPct : null,
      trend: dxyTrend,
      available: dxyTicker.isLive,
    },
    us10y: {
      yieldPct: yieldVal,
      change24hBps: yieldTicker.isLive ? Number((yieldTicker.change24hPct * 0.4).toFixed(1)) : null,
      available: yieldTicker.isLive,
    },
    correlations: {
      goldVsDxy30d,
      goldVsYield30d,
      interpretation: interpretationParts.join(" "),
    },
    bias: goldAnalysis.biasReport,
    upcomingMacroEvents: getUpcomingMacroEvents(),
    goldNews: filterNewsForSymbol("XAU/USD", allNews).slice(0, 20),
    rateEnvironment,
    usdStrength: dxyTrend,
  };
}

export async function getCryptoIntelligenceReport(): Promise<CryptoIntelligenceReport> {
  const [globalStats, btcDeriv, ethDeriv, solDeriv, btcAna, ethAna, solTicker, bnbTicker, xrpTicker, allNews] =
    await Promise.all([
      fetchCryptoGlobalStats(),
      fetchBinanceDerivatives("BTC/USDT"),
      fetchBinanceDerivatives("ETH/USDT"),
      fetchBinanceDerivatives("SOL/USDT"),
      analyzeInstrument("BTC/USDT", "Bitcoin", "1h", false),
      analyzeInstrument("ETH/USDT", "Ethereum", "1h", false),
      getMarketTicker("SOL/USDT", "Solana"),
      getMarketTicker("BNB/USDT", "BNB"),
      getMarketTicker("XRP/USDT", "XRP"),
      ensureFreshNews(false),
    ]);

  return {
    globalStats,
    derivatives: [btcDeriv, ethDeriv, solDeriv],
    btcBias: btcAna.biasReport,
    ethBias: ethAna.biasReport,
    altcoinTickers: [solTicker, bnbTicker, xrpTicker],
    cryptoNews: allNews
      .filter(
        (n) =>
          n.tags.includes("BTC") ||
          n.tags.includes("ETH") ||
          n.tags.includes("ETF") ||
          n.tags.includes("regulations")
      )
      .slice(0, 20),
  };
}
