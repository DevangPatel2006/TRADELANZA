import type {
  OHLCV,
  StructureEvent,
  SupportResistanceLevel,
  SwingPoint,
  TechnicalSnapshot,
  Timeframe,
} from "@/types/trading";

export function calculateEMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period || period <= 0) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  result[period - 1] = ema;

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = ema;
  }
  return result;
}

export function calculateRSI(closes: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const rs0 = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + rs0);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    if (avgLoss === 0) {
      result[i] = 100;
    } else {
      const rs = avgGain / avgLoss;
      result[i] = 100 - 100 / (1 + rs);
    }
  }
  return result;
}

export function calculateMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): {
  macd: (number | null)[];
  signal: (number | null)[];
  histogram: (number | null)[];
} {
  const emaFast = calculateEMA(closes, fastPeriod);
  const emaSlow = calculateEMA(closes, slowPeriod);
  const macdLine: (number | null)[] = closes.map((_, i) =>
    emaFast[i] !== null && emaSlow[i] !== null ? emaFast[i]! - emaSlow[i]! : null
  );

  const validStart = macdLine.findIndex((v) => v !== null);
  const signalLine: (number | null)[] = new Array(closes.length).fill(null);
  const histogram: (number | null)[] = new Array(closes.length).fill(null);

  if (validStart !== -1) {
    const validMacd = macdLine.slice(validStart) as number[];
    const sigSub = calculateEMA(validMacd, signalPeriod);
    for (let i = 0; i < sigSub.length; i++) {
      const idx = validStart + i;
      signalLine[idx] = sigSub[i];
      if (macdLine[idx] !== null && sigSub[i] !== null) {
        histogram[idx] = macdLine[idx]! - sigSub[i]!;
      }
    }
  }

  return { macd: macdLine, signal: signalLine, histogram };
}

export function calculateATR(candles: OHLCV[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period) return result;

  const tr: number[] = new Array(candles.length).fill(0);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].close;
    tr[i] = Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose)
    );
  }

  let sum = 0;
  for (let i = 1; i <= period; i++) sum += tr[i];
  let atr = sum / period;
  result[period] = atr;

  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    result[i] = atr;
  }
  return result;
}

export function calculateVWAP(candles: OHLCV[]): (number | null)[] {
  const result: (number | null)[] = new Array(candles.length).fill(null);
  let cumPV = 0;
  let cumVol = 0;
  let currentDay = "";

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const dayKey = new Date(c.time * 1000).toISOString().slice(0, 10);
    if (dayKey !== currentDay) {
      currentDay = dayKey;
      cumPV = 0;
      cumVol = 0;
    }
    const typical = (c.high + c.low + c.close) / 3;
    const vol = c.volume > 0 ? c.volume : 1;
    cumPV += typical * vol;
    cumVol += vol;
    result[i] = cumVol > 0 ? cumPV / cumVol : typical;
  }
  return result;
}

export function detectSwingsAndStructure(
  candles: OHLCV[],
  pivotLeftRight = 3
): {
  swings: SwingPoint[];
  structureEvents: StructureEvent[];
  trendStructure: "HIGHER_HIGHS" | "LOWER_LOWS" | "CONSOLIDATION";
} {
  const swings: SwingPoint[] = [];
  const structureEvents: StructureEvent[] = [];

  if (candles.length < pivotLeftRight * 2 + 5) {
    return { swings, structureEvents, trendStructure: "CONSOLIDATION" };
  }

  let lastHigh: number | null = null;
  let lastLow: number | null = null;
  let lastSwingHighPoint: SwingPoint | null = null;
  let lastSwingLowPoint: SwingPoint | null = null;
  let currentBias: "BULLISH" | "BEARISH" | null = null;

  for (let i = pivotLeftRight; i < candles.length - pivotLeftRight; i++) {
    const curr = candles[i];
    let isHigh = true;
    let isLow = true;

    for (let j = i - pivotLeftRight; j <= i + pivotLeftRight; j++) {
      if (j === i) continue;
      if (candles[j].high >= curr.high) isHigh = false;
      if (candles[j].low <= curr.low) isLow = false;
    }

    if (isHigh) {
      const type: SwingPoint["type"] =
        lastHigh === null ? "H" : curr.high > lastHigh ? "HH" : "LH";
      const sp: SwingPoint = { time: curr.time, price: curr.high, type };
      swings.push(sp);
      lastHigh = curr.high;
      lastSwingHighPoint = sp;
    }

    if (isLow) {
      const type: SwingPoint["type"] =
        lastLow === null ? "L" : curr.low > lastLow ? "HL" : "LL";
      const sp: SwingPoint = { time: curr.time, price: curr.low, type };
      swings.push(sp);
      lastLow = curr.low;
      lastSwingLowPoint = sp;
    }

    // Check Break of Structure (BOS) or Change of Character (CHOCH) at i + pivotLeftRight
    const checkCandle = candles[i + pivotLeftRight];
    if (lastSwingHighPoint && checkCandle.close > lastSwingHighPoint.price) {
      const evType = currentBias === "BEARISH" ? "CHOCH" : "BOS";
      const lastEv = structureEvents[structureEvents.length - 1];
      if (!lastEv || lastEv.time !== checkCandle.time) {
        structureEvents.push({
          time: checkCandle.time,
          price: lastSwingHighPoint.price,
          type: evType,
          direction: "BULLISH",
          description:
            evType === "CHOCH"
              ? `Bullish CHOCH above swing high ${lastSwingHighPoint.price.toFixed(2)}`
              : `Bullish BOS above swing high ${lastSwingHighPoint.price.toFixed(2)}`,
        });
      }
      currentBias = "BULLISH";
    } else if (lastSwingLowPoint && checkCandle.close < lastSwingLowPoint.price) {
      const evType = currentBias === "BULLISH" ? "CHOCH" : "BOS";
      const lastEv = structureEvents[structureEvents.length - 1];
      if (!lastEv || lastEv.time !== checkCandle.time) {
        structureEvents.push({
          time: checkCandle.time,
          price: lastSwingLowPoint.price,
          type: evType,
          direction: "BEARISH",
          description:
            evType === "CHOCH"
              ? `Bearish CHOCH below swing low ${lastSwingLowPoint.price.toFixed(2)}`
              : `Bearish BOS below swing low ${lastSwingLowPoint.price.toFixed(2)}`,
        });
      }
      currentBias = "BEARISH";
    }
  }

  const recentSwings = swings.slice(-6);
  const hhCount = recentSwings.filter((s) => s.type === "HH" || s.type === "HL").length;
  const llCount = recentSwings.filter((s) => s.type === "LL" || s.type === "LH").length;

  let trendStructure: "HIGHER_HIGHS" | "LOWER_LOWS" | "CONSOLIDATION" = "CONSOLIDATION";
  if (hhCount >= 3 && hhCount > llCount) trendStructure = "HIGHER_HIGHS";
  else if (llCount >= 3 && llCount > hhCount) trendStructure = "LOWER_LOWS";

  return {
    swings: swings.slice(-30),
    structureEvents: structureEvents.slice(-15),
    trendStructure,
  };
}

export function detectSupportResistance(
  candles: OHLCV[],
  swings: SwingPoint[],
  timeframe: Timeframe,
  lastPrice: number
): { supportLevels: SupportResistanceLevel[]; resistanceLevels: SupportResistanceLevel[] } {
  if (candles.length === 0 || lastPrice <= 0) {
    return { supportLevels: [], resistanceLevels: [] };
  }

  const tolerance = lastPrice * 0.004; // 0.4% clustering band
  const clusters: { center: number; count: number }[] = [];

  for (const s of swings) {
    const match = clusters.find((c) => Math.abs(c.center - s.price) <= tolerance);
    if (match) {
      match.center = (match.center * match.count + s.price) / (match.count + 1);
      match.count += 1;
    } else {
      clusters.push({ center: s.price, count: 1 });
    }
  }

  const supportLevels: SupportResistanceLevel[] = clusters
    .filter((c) => c.center < lastPrice)
    .sort((a, b) => b.center - a.center)
    .slice(0, 4)
    .map((c) => ({
      price: Number(c.center.toFixed(2)),
      type: "SUPPORT",
      strength: Math.min(5, c.count),
      timeframe,
    }));

  const resistanceLevels: SupportResistanceLevel[] = clusters
    .filter((c) => c.center > lastPrice)
    .sort((a, b) => a.center - b.center)
    .slice(0, 4)
    .map((c) => ({
      price: Number(c.center.toFixed(2)),
      type: "RESISTANCE",
      strength: Math.min(5, c.count),
      timeframe,
    }));

  return { supportLevels, resistanceLevels };
}

export function detectRSIDivergence(
  candles: OHLCV[],
  rsiSeries: (number | null)[]
): "BULLISH_DIV" | "BEARISH_DIV" | "NONE" {
  if (candles.length < 40) return "NONE";
  const recentCandles = candles.slice(-30);
  const recentRsi = rsiSeries.slice(-30);

  let min1Idx = -1;
  let min2Idx = -1;
  let max1Idx = -1;
  let max2Idx = -1;

  for (let i = 2; i < recentCandles.length - 2; i++) {
    if (recentRsi[i] === null) continue;
    const isLocalLow =
      recentCandles[i].low < recentCandles[i - 1].low &&
      recentCandles[i].low < recentCandles[i + 1].low;
    const isLocalHigh =
      recentCandles[i].high > recentCandles[i - 1].high &&
      recentCandles[i].high > recentCandles[i + 1].high;

    if (isLocalLow) {
      if (min1Idx === -1) min1Idx = i;
      else min2Idx = i;
    }
    if (isLocalHigh) {
      if (max1Idx === -1) max1Idx = i;
      else max2Idx = i;
    }
  }

  if (min1Idx !== -1 && min2Idx !== -1 && min2Idx - min1Idx >= 4) {
    const p1 = recentCandles[min1Idx].low;
    const p2 = recentCandles[min2Idx].low;
    const r1 = recentRsi[min1Idx]!;
    const r2 = recentRsi[min2Idx]!;
    if (p2 < p1 && r2 > r1 + 2) return "BULLISH_DIV";
  }

  if (max1Idx !== -1 && max2Idx !== -1 && max2Idx - max1Idx >= 4) {
    const p1 = recentCandles[max1Idx].high;
    const p2 = recentCandles[max2Idx].high;
    const r1 = recentRsi[max1Idx]!;
    const r2 = recentRsi[max2Idx]!;
    if (p2 > p1 && r2 < r1 - 2) return "BEARISH_DIV";
  }

  return "NONE";
}

export function computeTechnicalSnapshot(
  symbol: string,
  timeframe: Timeframe,
  candles: OHLCV[]
): TechnicalSnapshot {
  const closes = candles.map((c) => c.close);
  const ema9Arr = calculateEMA(closes, 9);
  const ema20Arr = calculateEMA(closes, 20);
  const ema50Arr = calculateEMA(closes, 50);
  const ema200Arr = calculateEMA(closes, 200);
  const rsiArr = calculateRSI(closes, 14);
  const macdObj = calculateMACD(closes, 12, 26, 9);
  const atrArr = calculateATR(candles, 14);
  const vwapArr = calculateVWAP(candles);

  const lastIdx = candles.length - 1;
  const lastClose = lastIdx >= 0 ? candles[lastIdx].close : 0;
  const ema9 = lastIdx >= 0 ? ema9Arr[lastIdx] : null;
  const ema20 = lastIdx >= 0 ? ema20Arr[lastIdx] : null;
  const ema50 = lastIdx >= 0 ? ema50Arr[lastIdx] : null;
  const ema200 = lastIdx >= 0 ? ema200Arr[lastIdx] : null;
  const rsi14 = lastIdx >= 0 ? rsiArr[lastIdx] : null;
  const atr14 = lastIdx >= 0 ? atrArr[lastIdx] : null;
  const vwap = lastIdx >= 0 ? vwapArr[lastIdx] : null;

  const macd =
    lastIdx >= 0 &&
    macdObj.macd[lastIdx] !== null &&
    macdObj.signal[lastIdx] !== null &&
    macdObj.histogram[lastIdx] !== null
      ? {
          macd: macdObj.macd[lastIdx]!,
          signal: macdObj.signal[lastIdx]!,
          histogram: macdObj.histogram[lastIdx]!,
        }
      : null;

  let emaAlignment: TechnicalSnapshot["emaAlignment"] = "MIXED";
  if (ema9 !== null && ema20 !== null && ema50 !== null) {
    if (ema9 > ema20 && ema20 > ema50 && (ema200 === null || ema50 > ema200 || lastClose > ema200)) {
      emaAlignment = "BULLISH";
    } else if (ema9 < ema20 && ema20 < ema50 && (ema200 === null || ema50 < ema200 || lastClose < ema200)) {
      emaAlignment = "BEARISH";
    }
  }

  let rsiCondition: TechnicalSnapshot["rsiCondition"] = "NEUTRAL";
  if (rsi14 !== null) {
    if (rsi14 >= 70) rsiCondition = "OVERBOUGHT";
    else if (rsi14 <= 30) rsiCondition = "OVERSOLD";
    else if (rsi14 >= 55) rsiCondition = "BULLISH_MOMENTUM";
    else if (rsi14 <= 45) rsiCondition = "BEARISH_MOMENTUM";
  }

  const atrPct = atr14 !== null && lastClose > 0 ? (atr14 / lastClose) * 100 : null;
  let volatilityRegime: TechnicalSnapshot["volatilityRegime"] = "MODERATE";
  if (atrPct !== null) {
    const highThresh = symbol.includes("XAU") ? 0.65 : 1.8;
    const extremeThresh = symbol.includes("XAU") ? 1.15 : 3.2;
    const lowThresh = symbol.includes("XAU") ? 0.2 : 0.45;
    if (atrPct >= extremeThresh) volatilityRegime = "EXTREME";
    else if (atrPct >= highThresh) volatilityRegime = "HIGH";
    else if (atrPct <= lowThresh) volatilityRegime = "LOW";
  }

  let volumeState: TechnicalSnapshot["volumeState"] = "AVERAGE";
  if (candles.length >= 25) {
    const recentVol = candles.slice(-5).reduce((a, c) => a + c.volume, 0) / 5;
    const baseVol = candles.slice(-25, -5).reduce((a, c) => a + c.volume, 0) / 20;
    if (baseVol > 0) {
      if (recentVol > baseVol * 1.25) volumeState = "INCREASING";
      else if (recentVol < baseVol * 0.75) volumeState = "DECREASING";
    }
  }

  const { swings, structureEvents, trendStructure } = detectSwingsAndStructure(candles, 3);
  const { supportLevels, resistanceLevels } = detectSupportResistance(
    candles,
    swings,
    timeframe,
    lastClose
  );
  const rsiDivergence = detectRSIDivergence(candles, rsiArr);

  // Breakout / Retest detection
  let breakoutState: TechnicalSnapshot["breakoutState"] = "NONE";
  if (candles.length >= 22 && lastClose > 0) {
    const prev20High = Math.max(...candles.slice(-22, -2).map((c) => c.high));
    const prev20Low = Math.min(...candles.slice(-22, -2).map((c) => c.low));
    const nearestSup = supportLevels[0]?.price;
    const nearestRes = resistanceLevels[0]?.price;

    if (lastClose > prev20High) breakoutState = "BREAKOUT_UP";
    else if (lastClose < prev20Low) breakoutState = "BREAKDOWN_DOWN";
    else if (nearestSup && Math.abs(lastClose - nearestSup) / lastClose <= 0.004) {
      breakoutState = "RETEST_SUPPORT";
    } else if (nearestRes && Math.abs(lastClose - nearestRes) / lastClose <= 0.004) {
      breakoutState = "RETEST_RESISTANCE";
    }
  }

  const series = candles.map((c, idx) => ({
    time: c.time,
    ema9: ema9Arr[idx],
    ema20: ema20Arr[idx],
    ema50: ema50Arr[idx],
    ema200: ema200Arr[idx],
    vwap: vwapArr[idx],
    rsi14: rsiArr[idx],
    macd: macdObj.macd[idx],
    macdSignal: macdObj.signal[idx],
    macdHist: macdObj.histogram[idx],
    atr14: atrArr[idx],
  }));

  return {
    symbol,
    timeframe,
    lastClose,
    ema9,
    ema20,
    ema50,
    ema200,
    rsi14,
    macd,
    atr14,
    atrPct,
    vwap,
    emaAlignment,
    trendStructure,
    rsiCondition,
    rsiDivergence,
    volatilityRegime,
    volumeState,
    supportLevels,
    resistanceLevels,
    swings,
    structureEvents,
    breakoutState,
    series,
  };
}
