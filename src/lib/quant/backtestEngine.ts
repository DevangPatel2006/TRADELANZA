import { timeframeToSeconds } from "@/lib/market/sessions";
import { calculateATR, calculateEMA, calculateRSI } from "@/lib/quant/indicators";
import type {
  BacktestConfig,
  BacktestResult,
  BacktestTrade,
  OHLCV,
} from "@/types/trading";

function summarizeDirectionStats(trades: BacktestTrade[]) {
  if (trades.length === 0) {
    return { trades: 0, wins: 0, winRatePct: 0, netProfitUsd: 0, avgR: 0 };
  }
  const wins = trades.filter((t) => t.outcome === "WIN").length;
  const netProfitUsd = Number(trades.reduce((a, t) => a + t.pnlUsd, 0).toFixed(2));
  const avgR = Number((trades.reduce((a, t) => a + t.rMultiple, 0) / trades.length).toFixed(2));
  return {
    trades: trades.length,
    wins,
    winRatePct: Number(((wins / trades.length) * 100).toFixed(1)),
    netProfitUsd,
    avgR,
  };
}

export function runBacktest(rawCandles: OHLCV[], config: BacktestConfig): BacktestResult {
  const startSec = config.startDate ? Math.floor(new Date(config.startDate).getTime() / 1000) : 0;
  const endSec = config.endDate
    ? Math.floor(new Date(config.endDate).getTime() / 1000) + 86400
    : Number.MAX_SAFE_INTEGER;

  const candles = rawCandles.filter((c) => c.time >= startSec && c.time <= endSec);
  const warmup = Math.max(config.emaSlow + 5, config.rsiPeriod + 5, 30);

  if (candles.length < warmup + 10) {
    return {
      config,
      barsTested: candles.length,
      actualDateRange: {
        start: candles[0] ? new Date(candles[0].time * 1000).toISOString() : "",
        end: candles[candles.length - 1]
          ? new Date(candles[candles.length - 1].time * 1000).toISOString()
          : "",
      },
      totalTrades: 0,
      wins: 0,
      losses: 0,
      winRatePct: 0,
      inSampleWinRatePct: null,
      outOfSampleWinRatePct: null,
      netProfitUsd: 0,
      totalReturnPct: 0,
      profitFactor: 0,
      expectancyR: 0,
      maxDrawdownPct: 0,
      sharpeApprox: 0,
      avgBarsHeld: 0,
      avgHoldingMinutes: 0,
      longStats: { trades: 0, wins: 0, winRatePct: 0, netProfitUsd: 0, avgR: 0 },
      shortStats: { trades: 0, wins: 0, winRatePct: 0, netProfitUsd: 0, avgR: 0 },
      monthlyPerformance: [],
      equityCurve: [],
      trades: [],
      warning: `Insufficient OHLCV bars in selected range (${candles.length} bars; need at least ${warmup + 10}).`,
    };
  }

  const closes = candles.map((c) => c.close);
  const emaFast = calculateEMA(closes, config.emaFast);
  const emaSlow = calculateEMA(closes, config.emaSlow);
  const rsi = calculateRSI(closes, config.rsiPeriod);
  const atr = calculateATR(candles, 14);

  const splitBarIdx = Math.floor(
    warmup + ((candles.length - warmup) * config.inSampleSplitPct) / 100
  );

  let equity = config.initialCapital;
  let peakEquity = equity;
  let maxDrawdownPct = 0;

  const trades: BacktestTrade[] = [];
  const equityCurve: { time: number; equity: number; drawdownPct: number }[] = [];

  let activeTrade: {
    entryIdx: number;
    entryTime: number;
    entryPrice: number;
    direction: "LONG" | "SHORT";
    sl: number;
    tp: number;
    riskUsd: number;
    sampleSplit: "IN_SAMPLE" | "OUT_OF_SAMPLE";
  } | null = null;

  const slipFactor = config.slippagePctPerSide / 100;
  const feeFactor = config.feePctPerSide / 100;

  for (let i = warmup; i < candles.length - 1; i++) {
    const bar = candles[i];

    // Check active trade exit
    if (activeTrade) {
      let exited = false;
      let exitPrice = bar.close;
      let outcome: "WIN" | "LOSS" = "LOSS";

      if (activeTrade.direction === "LONG") {
        if (bar.low <= activeTrade.sl) {
          exitPrice = activeTrade.sl * (1 - slipFactor);
          outcome = "LOSS";
          exited = true;
        } else if (bar.high >= activeTrade.tp) {
          exitPrice = activeTrade.tp * (1 - slipFactor);
          outcome = "WIN";
          exited = true;
        }
      } else {
        if (bar.high >= activeTrade.sl) {
          exitPrice = activeTrade.sl * (1 + slipFactor);
          outcome = "LOSS";
          exited = true;
        } else if (bar.low <= activeTrade.tp) {
          exitPrice = activeTrade.tp * (1 + slipFactor);
          outcome = "WIN";
          exited = true;
        }
      }

      if (exited || i === candles.length - 2) {
        if (!exited) {
          exitPrice =
            activeTrade.direction === "LONG"
              ? bar.close * (1 - slipFactor)
              : bar.close * (1 + slipFactor);
        }

        const rawMovePct =
          activeTrade.direction === "LONG"
            ? (exitPrice - activeTrade.entryPrice) / activeTrade.entryPrice
            : (activeTrade.entryPrice - exitPrice) / activeTrade.entryPrice;

        const stopDistPct =
          Math.abs(activeTrade.entryPrice - activeTrade.sl) / activeTrade.entryPrice;
        const positionNotional = stopDistPct > 0 ? activeTrade.riskUsd / stopDistPct : equity;
        const feesUsd = positionNotional * feeFactor * 2;
        const pnlUsd = positionNotional * rawMovePct - feesUsd;
        const pnlPct = (pnlUsd / equity) * 100;
        const rMult = activeTrade.riskUsd > 0 ? pnlUsd / activeTrade.riskUsd : 0;
        outcome = pnlUsd > 0 ? "WIN" : "LOSS";

        equity += pnlUsd;
        if (equity > peakEquity) peakEquity = equity;
        const dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
        if (dd > maxDrawdownPct) maxDrawdownPct = dd;

        trades.push({
          entryTime: activeTrade.entryTime,
          exitTime: bar.time,
          direction: activeTrade.direction,
          entryPrice: Number(activeTrade.entryPrice.toFixed(4)),
          exitPrice: Number(exitPrice.toFixed(4)),
          stopLoss: Number(activeTrade.sl.toFixed(4)),
          takeProfit: Number(activeTrade.tp.toFixed(4)),
          outcome,
          pnlUsd: Number(pnlUsd.toFixed(2)),
          pnlPct: Number(pnlPct.toFixed(2)),
          rMultiple: Number(rMult.toFixed(2)),
          barsHeld: i - activeTrade.entryIdx + 1,
          sampleSplit: activeTrade.sampleSplit,
        });

        equityCurve.push({
          time: bar.time,
          equity: Number(equity.toFixed(2)),
          drawdownPct: Number(dd.toFixed(2)),
        });

        activeTrade = null;
      }
      continue;
    }

    // Evaluate entry signal at bar i -> enter at bar i+1 open (no look-ahead)
    const f = emaFast[i];
    const s = emaSlow[i];
    const pf = emaFast[i - 1];
    const ps = emaSlow[i - 1];
    const r = rsi[i];
    const a = atr[i];

    if (f === null || s === null || pf === null || ps === null || r === null || a === null || a <= 0) {
      continue;
    }

    let signal: "LONG" | "SHORT" | null = null;
    if (config.strategy === "EMA_CROSSOVER") {
      if (pf <= ps && f > s && r < config.rsiOverbought) signal = "LONG";
      else if (pf >= ps && f < s && r > config.rsiOversold) signal = "SHORT";
    } else if (config.strategy === "EMA_PULLBACK") {
      if (f > s && bar.low <= f && bar.close > f && r >= 45 && r <= config.rsiOverbought) {
        signal = "LONG";
      } else if (f < s && bar.high >= f && bar.close < f && r <= 55 && r >= config.rsiOversold) {
        signal = "SHORT";
      }
    } else if (config.strategy === "BREAKOUT_RETEST") {
      const hi = Math.max(...candles.slice(i - 15, i).map((x) => x.high));
      const lo = Math.min(...candles.slice(i - 15, i).map((x) => x.low));
      if (bar.close > hi && f > s) signal = "LONG";
      else if (bar.close < lo && f < s) signal = "SHORT";
    } else if (config.strategy === "RSI_DIVERGENCE") {
      if (r <= config.rsiOversold && bar.close > bar.open) signal = "LONG";
      else if (r >= config.rsiOverbought && bar.close < bar.open) signal = "SHORT";
    } else {
      // MTF_STRUCTURE
      if (f > s && bar.close > f && r > 52 && r < config.rsiOverbought) signal = "LONG";
      else if (f < s && bar.close < f && r < 48 && r > config.rsiOversold) signal = "SHORT";
    }

    if (signal) {
      const nextBar = candles[i + 1];
      const entryPrice =
        signal === "LONG" ? nextBar.open * (1 + slipFactor) : nextBar.open * (1 - slipFactor);
      const stopDist = a * config.stopLossAtrMult;
      const sl = signal === "LONG" ? entryPrice - stopDist : entryPrice + stopDist;
      const tp =
        signal === "LONG"
          ? entryPrice + stopDist * config.takeProfitRR
          : entryPrice - stopDist * config.takeProfitRR;

      activeTrade = {
        entryIdx: i + 1,
        entryTime: nextBar.time,
        entryPrice,
        direction: signal,
        sl,
        tp,
        riskUsd: equity * 0.01, // 1% risk per trade
        sampleSplit: i < splitBarIdx ? "IN_SAMPLE" : "OUT_OF_SAMPLE",
      };
    }
  }

  const wins = trades.filter((t) => t.outcome === "WIN").length;
  const losses = trades.length - wins;
  const winRatePct = trades.length > 0 ? Number(((wins / trades.length) * 100).toFixed(1)) : 0;

  const isTrades = trades.filter((t) => t.sampleSplit === "IN_SAMPLE");
  const oosTrades = trades.filter((t) => t.sampleSplit === "OUT_OF_SAMPLE");
  const inSampleWinRatePct =
    isTrades.length > 0
      ? Number(
          ((isTrades.filter((t) => t.outcome === "WIN").length / isTrades.length) * 100).toFixed(1)
        )
      : null;
  const outOfSampleWinRatePct =
    oosTrades.length > 0
      ? Number(
          ((oosTrades.filter((t) => t.outcome === "WIN").length / oosTrades.length) * 100).toFixed(1)
        )
      : null;

  const grossProfit = trades.filter((t) => t.pnlUsd > 0).reduce((a, t) => a + t.pnlUsd, 0);
  const grossLoss = Math.abs(trades.filter((t) => t.pnlUsd <= 0).reduce((a, t) => a + t.pnlUsd, 0));
  const profitFactor =
    grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 9.99 : 0;

  const expectancyR =
    trades.length > 0
      ? Number((trades.reduce((a, t) => a + t.rMultiple, 0) / trades.length).toFixed(2))
      : 0;

  const returns = trades.map((t) => t.pnlPct);
  const avgRet = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const stdRet =
    returns.length > 1
      ? Math.sqrt(returns.reduce((a, r) => a + (r - avgRet) ** 2, 0) / (returns.length - 1))
      : 0;
  const sharpeApprox = stdRet > 0 ? Number(((avgRet / stdRet) * Math.sqrt(trades.length)).toFixed(2)) : 0;

  const avgBarsHeld =
    trades.length > 0
      ? Number((trades.reduce((a, t) => a + t.barsHeld, 0) / trades.length).toFixed(1))
      : 0;
  const avgHoldingMinutes = Number(
    ((avgBarsHeld * timeframeToSeconds(config.timeframe)) / 60).toFixed(1)
  );

  const longStats = summarizeDirectionStats(trades.filter((t) => t.direction === "LONG"));
  const shortStats = summarizeDirectionStats(trades.filter((t) => t.direction === "SHORT"));

  const monthMap = new Map<string, BacktestTrade[]>();
  for (const t of trades) {
    const monthKey = new Date(t.exitTime * 1000).toISOString().slice(0, 7);
    const arr = monthMap.get(monthKey) ?? [];
    arr.push(t);
    monthMap.set(monthKey, arr);
  }
  const monthlyPerformance = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, mTrades]) => {
      const mWins = mTrades.filter((t) => t.outcome === "WIN").length;
      const mPnl = Number(mTrades.reduce((a, t) => a + t.pnlUsd, 0).toFixed(2));
      return {
        month,
        trades: mTrades.length,
        wins: mWins,
        winRatePct: Number(((mWins / mTrades.length) * 100).toFixed(1)),
        netProfitUsd: mPnl,
        returnPct: Number(((mPnl / config.initialCapital) * 100).toFixed(2)),
      };
    });

  const netProfitUsd = Number((equity - config.initialCapital).toFixed(2));
  const totalReturnPct = Number(
    (((equity - config.initialCapital) / config.initialCapital) * 100).toFixed(2)
  );

  return {
    config,
    barsTested: candles.length,
    actualDateRange: {
      start: new Date(candles[0].time * 1000).toISOString(),
      end: new Date(candles[candles.length - 1].time * 1000).toISOString(),
    },
    totalTrades: trades.length,
    wins,
    losses,
    winRatePct,
    inSampleWinRatePct,
    outOfSampleWinRatePct,
    netProfitUsd,
    totalReturnPct,
    profitFactor,
    expectancyR,
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    sharpeApprox,
    avgBarsHeld,
    avgHoldingMinutes,
    longStats,
    shortStats,
    monthlyPerformance,
    equityCurve,
    trades,
    warning:
      trades.length < 15
        ? `Low trade count (${trades.length}). Results may not be statistically robust.`
        : null,
  };
}
