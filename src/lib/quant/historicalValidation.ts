import {
  calculateATR,
  calculateEMA,
  calculateMACD,
  calculateRSI,
} from "@/lib/quant/indicators";
import { timeframeToSeconds } from "@/lib/market/sessions";
import type {
  DurationStats,
  HistoricalValidationResult,
  OHLCV,
  Timeframe,
  TradeDirection,
} from "@/types/trading";

export interface ValidationPatternParams {
  direction: Exclude<TradeDirection, "NO_TRADE">;
  setupType: string;
  timeframe: Timeframe;
  stopAtrMult: number;
  tp1RR: number;
  tp2RR: number;
  tp3RR: number;
  feesPctPerSide?: number;
  slippagePctPerSide?: number;
  maxHoldBars?: number;
}

interface SimulatedHistoricalTrade {
  entryIdx: number;
  entryTime: number;
  entryPrice: number;
  direction: "LONG" | "SHORT";
  hitTP1: boolean;
  hitTP2: boolean;
  hitTP3: boolean;
  hitSL: boolean;
  barsToTP1: number | null;
  barsToTP2: number | null;
  barsToTP3: number | null;
  barsToSL: number | null;
  mfePct: number;
  maePct: number;
  netReturnPct: number;
  rMultiple: number;
  regimeLabel: "TRENDING" | "RANGING" | "HIGH_VOL";
}

function wilsonCI95(wins: number, total: number): [number, number] {
  if (total === 0) return [0, 0];
  const z = 1.96;
  const p = wins / total;
  const denom = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denom;
  const half =
    (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / denom;
  return [
    Number((Math.max(0, center - half) * 100).toFixed(1)),
    Number((Math.min(1, center + half) * 100).toFixed(1)),
  ];
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return Number(sorted[lo].toFixed(1));
  const val = sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  return Number(val.toFixed(1));
}

function buildDurationStats(
  target: DurationStats["target"],
  barsList: number[],
  totalTrades: number,
  tfSeconds: number
): DurationStats {
  const minutes = barsList.map((b) => (b * tfSeconds) / 60).sort((a, b) => a - b);
  const avg =
    minutes.length > 0
      ? Number((minutes.reduce((a, b) => a + b, 0) / minutes.length).toFixed(1))
      : null;
  return {
    target,
    sampleCount: minutes.length,
    hitPct: totalTrades > 0 ? Number(((minutes.length / totalTrades) * 100).toFixed(1)) : 0,
    avgMinutes: avg,
    medianMinutes: percentile(minutes, 0.5),
    p25Minutes: percentile(minutes, 0.25),
    p75Minutes: percentile(minutes, 0.75),
  };
}

function matchesPatternAtBar(
  idx: number,
  candles: OHLCV[],
  ema9: (number | null)[],
  ema20: (number | null)[],
  ema50: (number | null)[],
  rsi: (number | null)[],
  macdHist: (number | null)[],
  atr: (number | null)[],
  direction: "LONG" | "SHORT",
  setupType: string
): boolean {
  const e9 = ema9[idx];
  const e20 = ema20[idx];
  const e50 = ema50[idx];
  const prevE9 = ema9[idx - 1];
  const prevE20 = ema20[idx - 1];
  const r = rsi[idx];
  const mh = macdHist[idx];
  const prevMh = macdHist[idx - 1];
  const a = atr[idx];
  const c = candles[idx];
  const prevC = candles[idx - 1];

  if (
    e9 === null ||
    e20 === null ||
    e50 === null ||
    prevE9 === null ||
    prevE20 === null ||
    r === null ||
    mh === null ||
    prevMh === null ||
    a === null ||
    a <= 0
  ) {
    return false;
  }

  const normalizedType = setupType.toUpperCase();

  if (normalizedType.includes("CROSS")) {
    if (direction === "LONG") {
      return prevE9 <= prevE20 && e9 > e20 && c.close > e50 && r > 48 && r < 72;
    }
    return prevE9 >= prevE20 && e9 < e20 && c.close < e50 && r < 52 && r > 28;
  }

  if (normalizedType.includes("BREAKOUT") || normalizedType.includes("BREAKDOWN")) {
    const windowHigh = Math.max(...candles.slice(idx - 15, idx).map((x) => x.high));
    const windowLow = Math.min(...candles.slice(idx - 15, idx).map((x) => x.low));
    if (direction === "LONG") {
      return c.close > windowHigh && prevC.close <= windowHigh && e9 > e20 && r > 52 && r < 76;
    }
    return c.close < windowLow && prevC.close >= windowLow && e9 < e20 && r < 48 && r > 24;
  }

  if (normalizedType.includes("DIVERGENCE") || normalizedType.includes("REVERSAL")) {
    if (direction === "LONG") {
      return r < 38 && mh > prevMh && c.close > c.open;
    }
    return r > 62 && mh < prevMh && c.close < c.open;
  }

  if (normalizedType.includes("RETEST") || normalizedType.includes("PULLBACK")) {
    if (direction === "LONG") {
      const touchedEma20 = c.low <= e20 + a * 0.35 && c.close >= e20;
      return e9 > e20 && e20 > e50 && touchedEma20 && c.close > c.open && r >= 45 && r <= 68;
    }
    const touchedEma20 = c.high >= e20 - a * 0.35 && c.close <= e20;
    return e9 < e20 && e20 < e50 && touchedEma20 && c.close < c.open && r <= 55 && r >= 32;
  }

  // Default: Trend Continuation / Momentum Alignment
  if (direction === "LONG") {
    return e9 > e20 && e20 > e50 && c.close > e9 && mh > 0 && mh >= prevMh && r >= 50 && r <= 70;
  }
  return e9 < e20 && e20 < e50 && c.close < e9 && mh < 0 && mh <= prevMh && r <= 50 && r >= 30;
}

export function runHistoricalValidation(
  candles: OHLCV[],
  params: ValidationPatternParams
): HistoricalValidationResult {
  const feesPctPerSide = params.feesPctPerSide ?? 0.06;
  const slippagePctPerSide = params.slippagePctPerSide ?? 0.03;
  const maxHoldBars = params.maxHoldBars ?? 72;
  const tfSeconds = timeframeToSeconds(params.timeframe);

  const emptyResult = (reason: string): HistoricalValidationResult => ({
    totalOccurrences: 0,
    inSampleOccurrences: 0,
    outOfSampleOccurrences: 0,
    wins: 0,
    losses: 0,
    breakevenOrOpen: 0,
    winRatePct: 0,
    outOfSampleWinRatePct: null,
    winRateCI95: [0, 0],
    tp1HitRatePct: 0,
    tp2HitRatePct: 0,
    tp3HitRatePct: 0,
    slHitRatePct: 0,
    avgProfitPct: 0,
    avgLossPct: 0,
    mfeAvgPct: 0,
    maeAvgPct: 0,
    maxDrawdownPct: 0,
    expectancyR: 0,
    profitFactor: 0,
    avgRiskReward: params.tp2RR,
    feesPctPerSide,
    slippagePctPerSide,
    testingDateRange: {
      start: candles[0] ? new Date(candles[0].time * 1000).toISOString() : "",
      end: candles[candles.length - 1]
        ? new Date(candles[candles.length - 1].time * 1000).toISOString()
        : "",
      barsEvaluated: candles.length,
    },
    lowSampleSize: true,
    sampleWarning: reason,
    conditionBreakdown: [],
    durationDistribution: [
      buildDurationStats("TP1", [], 0, tfSeconds),
      buildDurationStats("TP2", [], 0, tfSeconds),
      buildDurationStats("TP3", [], 0, tfSeconds),
      buildDurationStats("STOP_LOSS", [], 0, tfSeconds),
    ],
    evidenceDisclaimer:
      "Historical performance is empirical evidence across past market regimes (not a probability guarantee for the next trade).",
  });

  if (candles.length < 100) {
    return emptyResult("LOW SAMPLE SIZE: Insufficient historical OHLCV bars (<100) for validation.");
  }

  const closes = candles.map((c) => c.close);
  const ema9 = calculateEMA(closes, 9);
  const ema20 = calculateEMA(closes, 20);
  const ema50 = calculateEMA(closes, 50);
  const rsi = calculateRSI(closes, 14);
  const { histogram: macdHist } = calculateMACD(closes, 12, 26, 9);
  const atr = calculateATR(candles, 14);

  const trades: SimulatedHistoricalTrade[] = [];
  let cooldownUntilIdx = 55;

  // Causal walk-forward loop: signal at idx, enter at idx + 1 open (zero look-ahead)
  for (let idx = 55; idx < candles.length - 6; idx++) {
    if (idx < cooldownUntilIdx) continue;
    if (
      !matchesPatternAtBar(
        idx,
        candles,
        ema9,
        ema20,
        ema50,
        rsi,
        macdHist,
        atr,
        params.direction,
        params.setupType
      )
    ) {
      continue;
    }

    const atrVal = atr[idx]!;
    const entryBar = candles[idx + 1];
    const slipFactor = slippagePctPerSide / 100;
    const rawEntry = entryBar.open;
    const entryPrice =
      params.direction === "LONG"
        ? rawEntry * (1 + slipFactor)
        : rawEntry * (1 - slipFactor);

    const stopDist = atrVal * params.stopAtrMult;
    if (stopDist <= 0 || entryPrice <= 0) continue;

    const sl =
      params.direction === "LONG" ? entryPrice - stopDist : entryPrice + stopDist;
    const tp1 =
      params.direction === "LONG"
        ? entryPrice + stopDist * params.tp1RR
        : entryPrice - stopDist * params.tp1RR;
    const tp2 =
      params.direction === "LONG"
        ? entryPrice + stopDist * params.tp2RR
        : entryPrice - stopDist * params.tp2RR;
    const tp3 =
      params.direction === "LONG"
        ? entryPrice + stopDist * params.tp3RR
        : entryPrice - stopDist * params.tp3RR;

    let hitTP1 = false;
    let hitTP2 = false;
    let hitTP3 = false;
    let hitSL = false;
    let barsToTP1: number | null = null;
    let barsToTP2: number | null = null;
    let barsToTP3: number | null = null;
    let barsToSL: number | null = null;
    let maxFav = 0;
    let maxAdv = 0;
    let exitBarIdx = Math.min(candles.length - 1, idx + 1 + maxHoldBars);

    for (let j = idx + 1; j <= Math.min(candles.length - 1, idx + maxHoldBars); j++) {
      const bar = candles[j];
      const barsHeld = j - (idx + 1) + 1;

      if (params.direction === "LONG") {
        maxFav = Math.max(maxFav, ((bar.high - entryPrice) / entryPrice) * 100);
        maxAdv = Math.max(maxAdv, ((entryPrice - bar.low) / entryPrice) * 100);

        // Conservative tie-breaker: check SL before TPs if same bar touches both
        if (bar.low <= sl) {
          hitSL = true;
          barsToSL = barsHeld;
          exitBarIdx = j;
          break;
        }
        if (!hitTP1 && bar.high >= tp1) {
          hitTP1 = true;
          barsToTP1 = barsHeld;
        }
        if (!hitTP2 && bar.high >= tp2) {
          hitTP2 = true;
          barsToTP2 = barsHeld;
        }
        if (!hitTP3 && bar.high >= tp3) {
          hitTP3 = true;
          barsToTP3 = barsHeld;
          exitBarIdx = j;
          break;
        }
      } else {
        maxFav = Math.max(maxFav, ((entryPrice - bar.low) / entryPrice) * 100);
        maxAdv = Math.max(maxAdv, ((bar.high - entryPrice) / entryPrice) * 100);

        if (bar.high >= sl) {
          hitSL = true;
          barsToSL = barsHeld;
          exitBarIdx = j;
          break;
        }
        if (!hitTP1 && bar.low <= tp1) {
          hitTP1 = true;
          barsToTP1 = barsHeld;
        }
        if (!hitTP2 && bar.low <= tp2) {
          hitTP2 = true;
          barsToTP2 = barsHeld;
        }
        if (!hitTP3 && bar.low <= tp3) {
          hitTP3 = true;
          barsToTP3 = barsHeld;
          exitBarIdx = j;
          break;
        }
      }
    }

    // Outcome calculation: scaled exit or TP1/SL resolution, subtracting round-trip fees + exit slippage
    const roundTripCostPct = feesPctPerSide * 2 + slippagePctPerSide;
    let grossReturnPct = 0;
    let rMult = 0;
    const riskPct = (stopDist / entryPrice) * 100;

    if (hitTP2 || hitTP1) {
      // Benchmark outcome at TP2 if reached, else TP1 if SL not hit before TP1
      const achievedR = hitTP3
        ? (params.tp1RR + params.tp2RR + params.tp3RR) / 3
        : hitTP2
          ? (params.tp1RR + params.tp2RR) / 2
          : params.tp1RR * 0.85;
      grossReturnPct = riskPct * achievedR;
      rMult = achievedR - roundTripCostPct / Math.max(0.05, riskPct);
    } else if (hitSL) {
      grossReturnPct = -riskPct;
      rMult = -1 - roundTripCostPct / Math.max(0.05, riskPct);
    } else {
      const closePrice = candles[exitBarIdx].close;
      grossReturnPct =
        params.direction === "LONG"
          ? ((closePrice - entryPrice) / entryPrice) * 100
          : ((entryPrice - closePrice) / entryPrice) * 100;
      rMult = (grossReturnPct - roundTripCostPct) / Math.max(0.05, riskPct);
    }

    const netReturnPct = grossReturnPct - roundTripCostPct;
    const atrPct = (atrVal / entryPrice) * 100;
    const e20 = ema20[idx]!;
    const e50 = ema50[idx]!;
    const trendSpreadPct = Math.abs(e20 - e50) / entryPrice;
    const regimeLabel: SimulatedHistoricalTrade["regimeLabel"] =
      atrPct > 1.5
        ? "HIGH_VOL"
        : trendSpreadPct > 0.008
          ? "TRENDING"
          : "RANGING";

    trades.push({
      entryIdx: idx + 1,
      entryTime: entryBar.time,
      entryPrice,
      direction: params.direction,
      hitTP1,
      hitTP2,
      hitTP3,
      hitSL,
      barsToTP1,
      barsToTP2,
      barsToTP3,
      barsToSL,
      mfePct: maxFav,
      maePct: maxAdv,
      netReturnPct,
      rMultiple: rMult,
      regimeLabel,
    });

    cooldownUntilIdx = idx + 4; // Avoid overlapping identical consecutive-bar signals
  }

  if (trades.length === 0) {
    return emptyResult("LOW SAMPLE SIZE: No matching historical setups found in retrieved OHLCV window.");
  }

  const total = trades.length;
  const splitPoint = Math.floor(total * 0.7);
  const inSampleTrades = trades.slice(0, splitPoint);
  const outSampleTrades = trades.slice(splitPoint);

  const winsArr = trades.filter((t) => t.netReturnPct > 0);
  const lossesArr = trades.filter((t) => t.netReturnPct <= 0);
  const wins = winsArr.length;
  const losses = lossesArr.length;

  const outWins = outSampleTrades.filter((t) => t.netReturnPct > 0).length;
  const outOfSampleWinRatePct =
    outSampleTrades.length >= 3
      ? Number(((outWins / outSampleTrades.length) * 100).toFixed(1))
      : null;

  const winRatePct = Number(((wins / total) * 100).toFixed(1));
  const tp1Hits = trades.filter((t) => t.hitTP1).length;
  const tp2Hits = trades.filter((t) => t.hitTP2).length;
  const tp3Hits = trades.filter((t) => t.hitTP3).length;
  const slHits = trades.filter((t) => t.hitSL && !t.hitTP1).length;

  const avgProfitPct =
    winsArr.length > 0
      ? Number((winsArr.reduce((a, t) => a + t.netReturnPct, 0) / winsArr.length).toFixed(2))
      : 0;
  const avgLossPct =
    lossesArr.length > 0
      ? Number(
          (
            Math.abs(lossesArr.reduce((a, t) => a + t.netReturnPct, 0)) / lossesArr.length
          ).toFixed(2)
        )
      : 0;

  const grossProfit = winsArr.reduce((a, t) => a + t.netReturnPct, 0);
  const grossLoss = Math.abs(lossesArr.reduce((a, t) => a + t.netReturnPct, 0));
  const profitFactor =
    grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 9.99 : 0;

  const expectancyR = Number(
    (trades.reduce((a, t) => a + t.rMultiple, 0) / total).toFixed(2)
  );

  // Compute simulated equity drawdown across matched setups (1% risk per trade)
  let equity = 100;
  let peak = 100;
  let maxDd = 0;
  for (const t of trades) {
    equity *= 1 + t.rMultiple * 0.01;
    if (equity > peak) peak = equity;
    const dd = ((peak - equity) / peak) * 100;
    if (dd > maxDd) maxDd = dd;
  }

  const regimes: SimulatedHistoricalTrade["regimeLabel"][] = ["TRENDING", "RANGING", "HIGH_VOL"];
  const conditionBreakdown = regimes
    .map((reg) => {
      const sub = trades.filter((t) => t.regimeLabel === reg);
      if (sub.length === 0) return null;
      const w = sub.filter((t) => t.netReturnPct > 0).length;
      return {
        condition:
          reg === "TRENDING"
            ? "Trending Regime"
            : reg === "RANGING"
              ? "Ranging / Sideways"
              : "High Volatility",
        occurrences: sub.length,
        winRatePct: Number(((w / sub.length) * 100).toFixed(1)),
        expectancyR: Number((sub.reduce((a, t) => a + t.rMultiple, 0) / sub.length).toFixed(2)),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const tp1Bars = trades.map((t) => t.barsToTP1).filter((v): v is number => v !== null);
  const tp2Bars = trades.map((t) => t.barsToTP2).filter((v): v is number => v !== null);
  const tp3Bars = trades.map((t) => t.barsToTP3).filter((v): v is number => v !== null);
  const slBars = trades
    .filter((t) => !t.hitTP1 && t.barsToSL !== null)
    .map((t) => t.barsToSL!);

  const lowSampleSize = total < 20;

  return {
    totalOccurrences: total,
    inSampleOccurrences: inSampleTrades.length,
    outOfSampleOccurrences: outSampleTrades.length,
    wins,
    losses,
    breakevenOrOpen: 0,
    winRatePct,
    outOfSampleWinRatePct,
    winRateCI95: wilsonCI95(wins, total),
    tp1HitRatePct: Number(((tp1Hits / total) * 100).toFixed(1)),
    tp2HitRatePct: Number(((tp2Hits / total) * 100).toFixed(1)),
    tp3HitRatePct: Number(((tp3Hits / total) * 100).toFixed(1)),
    slHitRatePct: Number(((slHits / total) * 100).toFixed(1)),
    avgProfitPct,
    avgLossPct,
    mfeAvgPct: Number((trades.reduce((a, t) => a + t.mfePct, 0) / total).toFixed(2)),
    maeAvgPct: Number((trades.reduce((a, t) => a + t.maePct, 0) / total).toFixed(2)),
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    expectancyR,
    profitFactor,
    avgRiskReward: params.tp2RR,
    feesPctPerSide,
    slippagePctPerSide,
    testingDateRange: {
      start: new Date(candles[0].time * 1000).toISOString(),
      end: new Date(candles[candles.length - 1].time * 1000).toISOString(),
      barsEvaluated: candles.length,
    },
    lowSampleSize,
    sampleWarning: lowSampleSize
      ? `LOW SAMPLE SIZE (${total} occurrences). Treat historical statistics with high uncertainty.`
      : null,
    conditionBreakdown,
    durationDistribution: [
      buildDurationStats("TP1", tp1Bars, total, tfSeconds),
      buildDurationStats("TP2", tp2Bars, total, tfSeconds),
      buildDurationStats("TP3", tp3Bars, total, tfSeconds),
      buildDurationStats("STOP_LOSS", slBars, total, tfSeconds),
    ],
    evidenceDisclaimer:
      "Historical performance is empirical evidence across past market regimes (including fees & slippage, zero look-ahead bias) and is NOT a probability guarantee for the next trade.",
  };
}
