import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { resetDbForTest } from "@/lib/db";
import { analyzeNewsArticle, canonicalizeTitle } from "@/lib/news/analyzer";
import { runBacktest } from "@/lib/quant/backtestEngine";
import { buildMarketBiasReport } from "@/lib/quant/biasEngine";
import { runHistoricalValidation } from "@/lib/quant/historicalValidation";
import {
  calculateATR,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  computeTechnicalSnapshot,
} from "@/lib/quant/indicators";
import { detectTradeSetup } from "@/lib/quant/setupDetector";
import {
  closeJournalEntry,
  computeJournalAnalytics,
  createJournalEntry,
  listJournalEntries,
} from "@/lib/services/journalService";
import type { OHLCV } from "@/types/trading";

function makeTrendingCandles(
  count: number,
  direction: "UP" | "DOWN" | "CHOP",
  startPrice = 50000
): OHLCV[] {
  const candles: OHLCV[] = [];
  let price = startPrice;
  const startTime = 1700000000;

  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i / 4) * (startPrice * 0.004);
    const drift =
      direction === "UP"
        ? startPrice * 0.0012
        : direction === "DOWN"
          ? -startPrice * 0.0012
          : 0;
    const open = price;
    const close = Math.max(10, open + drift + wave);
    const high = Math.max(open, close) + startPrice * 0.0025;
    const low = Math.min(open, close) - startPrice * 0.0025;
    candles.push({
      time: startTime + i * 900,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: 1000 + (i % 7) * 150,
    });
    price = close;
  }
  return candles;
}

describe("Quantitative Technical Indicators", () => {
  it("computes EMA, RSI, MACD, and ATR deterministically from OHLCV", () => {
    const candles = makeTrendingCandles(260, "UP", 60000);
    const closes = candles.map((c) => c.close);

    const ema9 = calculateEMA(closes, 9);
    const ema50 = calculateEMA(closes, 50);
    const rsi = calculateRSI(closes, 14);
    const macd = calculateMACD(closes, 12, 26, 9);
    const atr = calculateATR(candles, 14);

    expect(ema9[259]).not.toBeNull();
    expect(ema50[259]).not.toBeNull();
    expect(ema9[259]!).toBeGreaterThan(ema50[259]!);
    expect(rsi[259]!).toBeGreaterThan(50);
    expect(rsi[259]!).toBeLessThanOrEqual(100);
    expect(macd.macd[259]).not.toBeNull();
    expect(atr[259]!).toBeGreaterThan(0);

    const snap = computeTechnicalSnapshot("BTC/USDT", "15m", candles);
    expect(snap.emaAlignment).toBe("BULLISH");
    expect(snap.series.length).toBe(candles.length);
  });
});

describe("Market Bias & Multi-Timeframe Conflict Detection", () => {
  it("flags MTF conflict when 4h is BEARISH and 15m is BULLISH", () => {
    const upCandles = makeTrendingCandles(240, "UP", 50000);
    const downCandles = makeTrendingCandles(240, "DOWN", 60000);

    const snap15m = computeTechnicalSnapshot("BTC/USDT", "15m", upCandles);
    const snap4h = computeTechnicalSnapshot("BTC/USDT", "4h", downCandles);

    const report = buildMarketBiasReport({
      symbol: "BTC/USDT",
      displayName: "Bitcoin",
      snapshots: { "15m": snap15m, "4h": snap4h },
      relevantNews: [],
      upcomingMacro: [],
    });

    expect(report.mtfConflict).toBe(true);
    expect(report.mtfConflictDetail).toContain("4H");
    expect(report.mtfConflictDetail).toContain("15m");
  });

  it("enforces NO_TRADE when market conditions conflict", () => {
    const upCandles = makeTrendingCandles(240, "UP", 50000);
    const downCandles = makeTrendingCandles(240, "DOWN", 60000);

    const snap15m = computeTechnicalSnapshot("BTC/USDT", "15m", upCandles);
    const snap4h = computeTechnicalSnapshot("BTC/USDT", "4h", downCandles);

    const biasReport = buildMarketBiasReport({
      symbol: "BTC/USDT",
      displayName: "Bitcoin",
      snapshots: { "15m": snap15m, "4h": snap4h },
      relevantNews: [],
      upcomingMacro: [],
    });

    const setup = detectTradeSetup({
      symbol: "BTC/USDT",
      displayName: "Bitcoin",
      timeframe: "15m",
      candles: upCandles,
      entrySnapshot: snap15m,
      higherTfSnapshot: snap4h,
      biasReport,
      relevantNews: [],
      upcomingMacro: [],
      isDataLive: true,
    });

    expect(setup.direction).toBe("NO_TRADE");
  });
});

describe("Historical Trade Validation & Duration Prediction", () => {
  it("runs causal historical simulation with fees, slippage, CI95, and duration IQR", () => {
    // Construct realistic uptrend with periodic pullbacks to EMA20
    const candles: OHLCV[] = [];
    let price = 40000;
    for (let i = 0; i < 650; i++) {
      const phase = i % 16;
      const move = phase >= 10 && phase <= 13 ? -180 : 125;
      const open = price;
      const close = open + move;
      const low = Math.min(open, close) - (phase === 14 ? 420 : 80);
      const high = Math.max(open, close) + 80;
      candles.push({
        time: 1700000000 + i * 900,
        open,
        high,
        low,
        close,
        volume: 1500,
      });
      price = close;
    }

    const res = runHistoricalValidation(candles, {
      direction: "LONG",
      setupType: "EMA Retest + Bullish Structure",
      timeframe: "15m",
      stopAtrMult: 1.4,
      tp1RR: 1.5,
      tp2RR: 2.5,
      tp3RR: 3.5,
      feesPctPerSide: 0.06,
      slippagePctPerSide: 0.03,
    });

    expect(res.testingDateRange.barsEvaluated).toBe(650);
    expect(res.totalOccurrences).toBeGreaterThan(0);
    expect(res.inSampleOccurrences + res.outOfSampleOccurrences).toBe(res.totalOccurrences);
    expect(res.winRateCI95[0]).toBeLessThanOrEqual(res.winRateCI95[1]);
    expect(res.durationDistribution.length).toBe(4);
    expect(res.evidenceDisclaimer.toLowerCase()).toContain("not a probability guarantee");
  });

  it("flags LOW SAMPLE SIZE when fewer than 100 bars are provided", () => {
    const shortCandles = makeTrendingCandles(40, "UP", 3000);
    const res = runHistoricalValidation(shortCandles, {
      direction: "LONG",
      setupType: "Trend Continuation",
      timeframe: "1h",
      stopAtrMult: 1.4,
      tp1RR: 1.5,
      tp2RR: 2.5,
      tp3RR: 3.5,
    });
    expect(res.lowSampleSize).toBe(true);
    expect(res.sampleWarning).toContain("LOW SAMPLE SIZE");
  });
});

describe("Backtesting Lab Engine", () => {
  it("executes configurable backtest with IS/OOS split and equity curve", () => {
    const candles = makeTrendingCandles(350, "UP", 2500);
    const res = runBacktest(candles, {
      symbol: "ETH/USDT",
      strategy: "EMA_CROSSOVER",
      timeframe: "1h",
      startDate: "2020-01-01",
      endDate: "2030-01-01",
      emaFast: 9,
      emaSlow: 21,
      rsiPeriod: 14,
      rsiOverbought: 75,
      rsiOversold: 25,
      stopLossAtrMult: 1.5,
      takeProfitRR: 2.0,
      feePctPerSide: 0.06,
      slippagePctPerSide: 0.03,
      initialCapital: 10000,
      inSampleSplitPct: 70,
    });

    expect(res.barsTested).toBe(350);
    expect(res.actualDateRange.start).not.toBe("");
  });
});

describe("AI News Analyzer & Deduplication", () => {
  it("extracts nuanced Fed hawkish impact on BTC, Gold, and USD", () => {
    const analyzed = analyzeNewsArticle({
      title: "Federal Reserve signals fewer interest rate cuts amid sticky inflation",
      summary: "Fed officials warn higher for longer interest rates could weigh on risk assets.",
      source: "Federal Reserve",
      provider: "RSS",
      url: "https://example.com/fed",
      publishedAt: new Date().toISOString(),
    });

    expect(analyzed.tags).toContain("FED");
    expect(analyzed.tags).toContain("interest rates");
    expect(analyzed.sentiment).toBe("BEARISH");
    expect(analyzed.importanceScore).toBeGreaterThanOrEqual(75);
    const btcImp = analyzed.analysis.assetImpacts.find((a) => a.asset === "BTC");
    const goldImp = analyzed.analysis.assetImpacts.find((a) => a.asset === "GOLD");
    const usdImp = analyzed.analysis.assetImpacts.find((a) => a.asset === "USD");
    expect(btcImp?.impact).toBe("BEARISH");
    expect(goldImp?.impact).toBe("BEARISH");
    expect(usdImp?.impact).toBe("BULLISH");
  });

  it("canonicalizes duplicate titles consistently", () => {
    const k1 = canonicalizeTitle("Bitcoin Surges Past Resistance! https://t.co/abc");
    const k2 = canonicalizeTitle("bitcoin surges past resistance");
    expect(k1).toBe(k2);
  });
});

describe("Trading Journal Service (SQLite)", () => {
  it("records, closes, and computes AI vs Manual analytics", () => {
    const memDb = new DatabaseSync(":memory:");
    memDb.exec(`
      CREATE TABLE journal_entries (
        id TEXT PRIMARY KEY,
        setup_id TEXT,
        symbol TEXT NOT NULL,
        direction TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        strategy TEXT NOT NULL,
        market_condition TEXT NOT NULL,
        entry_price REAL NOT NULL,
        exit_price REAL,
        stop_loss REAL,
        take_profit REAL,
        position_size_usd REAL NOT NULL,
        pnl_usd REAL,
        pnl_pct REAL,
        r_multiple REAL,
        notes TEXT NOT NULL,
        screenshot_data_url TEXT,
        opened_at TEXT NOT NULL,
        closed_at TEXT
      );
    `);
    resetDbForTest(memDb);

    const t1 = createJournalEntry({
      setupId: "setup_1",
      symbol: "BTC/USDT",
      direction: "LONG",
      source: "AI_RECOMMENDED",
      status: "TAKEN",
      timeframe: "15m",
      strategy: "EMA Retest",
      marketCondition: "BULLISH",
      entryPrice: 50000,
      exitPrice: null,
      stopLoss: 49500,
      takeProfit: 51500,
      positionSizeUsd: 1000,
      notes: "Test AI trade",
      screenshotDataUrl: null,
      closedAt: null,
    });

    closeJournalEntry(t1.id, 51000);

    createJournalEntry({
      setupId: null,
      symbol: "XAU/USD",
      direction: "SHORT",
      source: "MANUAL",
      status: "CLOSED",
      timeframe: "1h",
      strategy: "Discretionary",
      marketCondition: "BEARISH",
      entryPrice: 2500,
      exitPrice: 2525,
      stopLoss: 2525,
      takeProfit: 2450,
      positionSizeUsd: 1000,
      notes: "Stopped out",
      screenshotDataUrl: null,
      closedAt: new Date().toISOString(),
    });

    const entries = listJournalEntries();
    const analytics = computeJournalAnalytics(entries);

    expect(entries.length).toBe(2);
    expect(analytics.closedTrades).toBe(2);
    expect(analytics.winningTrades).toBe(1);
    expect(analytics.losingTrades).toBe(1);
    expect(analytics.winRatePct).toBe(50);
    expect(analytics.netPnlUsd).toBe(10); // +20 on BTC, -10 on Gold
    expect(analytics.aiVsManual.aiNetPnlUsd).toBe(20);
    expect(analytics.aiVsManual.manualNetPnlUsd).toBe(-10);
  });
});
