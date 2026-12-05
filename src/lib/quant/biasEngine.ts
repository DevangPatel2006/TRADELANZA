import type {
  MacroEvent,
  MarketBiasReport,
  MarketRegime,
  NewsArticle,
  SentimentLabel,
  TechnicalSnapshot,
  TimeframeBias,
} from "@/types/trading";

function scoreTimeframeSnapshot(snap: TechnicalSnapshot): {
  score: number; // -100 to +100
  bias: MarketRegime;
  confidence: number;
  trend: string;
  structure: string;
  volatility: string;
  summary: string;
} {
  let score = 0;

  if (snap.emaAlignment === "BULLISH") score += 30;
  else if (snap.emaAlignment === "BEARISH") score -= 30;

  if (snap.ema200 !== null) {
    score += snap.lastClose > snap.ema200 ? 15 : -15;
  }

  if (snap.trendStructure === "HIGHER_HIGHS") score += 25;
  else if (snap.trendStructure === "LOWER_LOWS") score -= 25;

  if (snap.rsi14 !== null) {
    if (snap.rsi14 >= 55 && snap.rsi14 < 75) score += 12;
    else if (snap.rsi14 <= 45 && snap.rsi14 > 25) score -= 12;
  }

  if (snap.macd) {
    score += snap.macd.histogram > 0 ? 10 : -10;
  }

  const lastStructure = snap.structureEvents[snap.structureEvents.length - 1];
  if (lastStructure) {
    score += lastStructure.direction === "BULLISH" ? 8 : -8;
  }

  let bias: MarketRegime = "SIDEWAYS";
  if (snap.volatilityRegime === "EXTREME" && Math.abs(score) < 35) {
    bias = "HIGH_VOLATILITY";
  } else if (score >= 28) {
    bias = "BULLISH";
  } else if (score <= -28) {
    bias = "BEARISH";
  } else if (Math.abs(score) < 15) {
    bias = "SIDEWAYS";
  } else {
    bias = "UNCERTAIN";
  }

  const confidence = Math.min(95, Math.max(35, Math.round(40 + Math.abs(score) * 0.55)));
  const trend =
    snap.emaAlignment === "BULLISH"
      ? "Uptrend"
      : snap.emaAlignment === "BEARISH"
        ? "Downtrend"
        : "Sideways / Mixed";

  const structure =
    snap.trendStructure === "HIGHER_HIGHS"
      ? "Higher Highs & Higher Lows"
      : snap.trendStructure === "LOWER_LOWS"
        ? "Lower Highs & Lower Lows"
        : "Range Consolidation";

  const volatility =
    snap.volatilityRegime.charAt(0) + snap.volatilityRegime.slice(1).toLowerCase();

  const rsiText = snap.rsi14 !== null ? `RSI ${snap.rsi14.toFixed(1)}` : "RSI N/A";
  const summary = `${trend} | ${structure} | ${rsiText} | ${volatility} volatility`;

  return { score, bias, confidence, trend, structure, volatility, summary };
}

export function buildMarketBiasReport(params: {
  symbol: string;
  displayName: string;
  snapshots: Partial<Record<"15m" | "1h" | "4h" | "1d", TechnicalSnapshot>>;
  relevantNews: NewsArticle[];
  upcomingMacro: MacroEvent[];
}): MarketBiasReport {
  const { symbol, displayName, snapshots, relevantNews, upcomingMacro } = params;
  const tfOrder: ("15m" | "1h" | "4h" | "1d")[] = ["15m", "1h", "4h", "1d"];
  const weights: Record<"15m" | "1h" | "4h" | "1d", number> = {
    "15m": 0.15,
    "1h": 0.25,
    "4h": 0.35,
    "1d": 0.25,
  };

  const timeframes: TimeframeBias[] = [];
  let weightedScore = 0;
  let weightSum = 0;

  for (const tf of tfOrder) {
    const snap = snapshots[tf];
    if (!snap || snap.lastClose === 0) continue;
    const scored = scoreTimeframeSnapshot(snap);
    weightedScore += scored.score * weights[tf];
    weightSum += weights[tf];
    timeframes.push({
      timeframe: tf,
      bias: scored.bias,
      confidence: scored.confidence,
      trend: scored.trend,
      technicalStructure: scored.structure,
      volatility: scored.volatility,
      summary: scored.summary,
    });
  }

  const primarySnap = snapshots["1h"] ?? snapshots["4h"] ?? snapshots["15m"] ?? snapshots["1d"];

  // Compute deterministic news sentiment score from actual articles
  let newsScore = 0;
  let bullNews = 0;
  let bearNews = 0;
  for (const art of relevantNews.slice(0, 15)) {
    const weight = Math.max(0.2, art.importanceScore / 100);
    if (art.sentiment === "BULLISH") {
      newsScore += 25 * weight;
      bullNews++;
    } else if (art.sentiment === "BEARISH") {
      newsScore -= 25 * weight;
      bearNews++;
    }
  }
  const newsSentiment: SentimentLabel =
    newsScore >= 18 ? "BULLISH" : newsScore <= -18 ? "BEARISH" : "NEUTRAL";

  const techScore = weightSum > 0 ? weightedScore / weightSum : 0;
  const combinedScore = techScore * 0.8 + Math.max(-25, Math.min(25, newsScore)) * 0.2;

  // Detect MTF conflict (e.g., 4h vs 15m or 1h vs 4h opposing)
  const tf15 = timeframes.find((t) => t.timeframe === "15m");
  const tf1h = timeframes.find((t) => t.timeframe === "1h");
  const tf4h = timeframes.find((t) => t.timeframe === "4h");

  let mtfConflict = false;
  let mtfConflictDetail: string | null = null;
  if (
    tf4h &&
    tf15 &&
    ((tf4h.bias === "BULLISH" && tf15.bias === "BEARISH") ||
      (tf4h.bias === "BEARISH" && tf15.bias === "BULLISH"))
  ) {
    mtfConflict = true;
    mtfConflictDetail = `4H timeframe is ${tf4h.bias} while 15m timeframe is ${tf15.bias}. Avoid forcing counter-trend entries until alignment returns.`;
  } else if (
    tf4h &&
    tf1h &&
    ((tf4h.bias === "BULLISH" && tf1h.bias === "BEARISH") ||
      (tf4h.bias === "BEARISH" && tf1h.bias === "BULLISH"))
  ) {
    mtfConflict = true;
    mtfConflictDetail = `4H structure (${tf4h.bias}) conflicts with 1H momentum (${tf1h.bias}).`;
  }

  let overallBias: MarketRegime = "UNCERTAIN";
  if (!primarySnap || primarySnap.lastClose === 0) {
    overallBias = "UNCERTAIN";
  } else if (primarySnap.volatilityRegime === "EXTREME" && Math.abs(combinedScore) < 35) {
    overallBias = "HIGH_VOLATILITY";
  } else if (mtfConflict && Math.abs(combinedScore) < 30) {
    overallBias = "UNCERTAIN";
  } else if (combinedScore >= 25) {
    overallBias = "BULLISH";
  } else if (combinedScore <= -25) {
    overallBias = "BEARISH";
  } else if (Math.abs(combinedScore) < 15) {
    overallBias = "SIDEWAYS";
  } else {
    overallBias = "UNCERTAIN";
  }

  let confidence = Math.round(42 + Math.abs(combinedScore) * 0.55);
  if (mtfConflict) confidence -= 15;
  if (!primarySnap || primarySnap.lastClose === 0) confidence = 0;
  confidence = Math.max(0, Math.min(95, confidence));

  const mainReasons: string[] = [];
  const supportingEvidence: string[] = [];
  const contradictingEvidence: string[] = [];

  if (primarySnap && primarySnap.lastClose > 0) {
    if (primarySnap.emaAlignment === "BULLISH") {
      mainReasons.push(
        `Bullish EMA alignment (EMA 9 ${primarySnap.ema9?.toFixed(2)} > EMA 20 ${primarySnap.ema20?.toFixed(2)} > EMA 50 ${primarySnap.ema50?.toFixed(2)}).`
      );
    } else if (primarySnap.emaAlignment === "BEARISH") {
      mainReasons.push(
        `Bearish EMA alignment (EMA 9 ${primarySnap.ema9?.toFixed(2)} < EMA 20 ${primarySnap.ema20?.toFixed(2)} < EMA 50 ${primarySnap.ema50?.toFixed(2)}).`
      );
    } else {
      mainReasons.push("EMAs are intertwined, indicating non-trending / transitional price action.");
    }

    if (primarySnap.trendStructure === "HIGHER_HIGHS") {
      supportingEvidence.push("Market structure printing Higher Highs and Higher Lows.");
    } else if (primarySnap.trendStructure === "LOWER_LOWS") {
      supportingEvidence.push("Market structure printing Lower Highs and Lower Lows.");
    } else {
      contradictingEvidence.push("Recent swing structure is range-bound without clean directional expansion.");
    }

    if (primarySnap.rsi14 !== null) {
      if (primarySnap.rsi14 >= 70) {
        contradictingEvidence.push(`RSI (${primarySnap.rsi14.toFixed(1)}) is overbought; pullback risk elevated.`);
      } else if (primarySnap.rsi14 <= 30) {
        contradictingEvidence.push(`RSI (${primarySnap.rsi14.toFixed(1)}) is oversold; mean-reversion bounce risk.`);
      } else {
        supportingEvidence.push(`RSI (14) at ${primarySnap.rsi14.toFixed(1)} (${primarySnap.rsiCondition.replace("_", " ").toLowerCase()}).`);
      }
    }

    if (primarySnap.volumeState === "INCREASING") {
      supportingEvidence.push("Recent 5-bar volume is >25% above 20-bar average, confirming participation.");
    } else if (primarySnap.volumeState === "DECREASING") {
      contradictingEvidence.push("Volume is declining (<75% of 20-bar average), reducing breakout reliability.");
    }
  } else {
    mainReasons.push("Live market OHLCV data is currently unavailable for this symbol.");
  }

  if (relevantNews.length > 0) {
    mainReasons.push(
      `News flow (${relevantNews.length} recent items): ${bullNews} bullish vs ${bearNews} bearish headlines (${newsSentiment}).`
    );
  }
  if (mtfConflictDetail) {
    contradictingEvidence.push(mtfConflictDetail);
  }

  const keySupport = primarySnap?.supportLevels.map((s) => s.price) ?? [];
  const keyResistance = primarySnap?.resistanceLevels.map((r) => r.price) ?? [];

  const nearestSup = keySupport[0];
  const nearestRes = keyResistance[0];

  const bullishScenario = nearestRes
    ? `Reclaim and hold above resistance at ${nearestRes.toLocaleString()} with bullish EMA9 > EMA20 cross and expanding volume.`
    : "Establish Higher Highs & Higher Lows above EMA 20 and EMA 50 with positive news catalyst.";

  const bearishScenario = nearestSup
    ? `Breakdown and close below support at ${nearestSup.toLocaleString()} with bearish MACD expansion and lower-low continuation.`
    : "Break below EMA 50 and prior swing low with increasing sell volume.";

  const invalidationCondition =
    overallBias === "BULLISH" && nearestSup
      ? `4H close below key support ${nearestSup.toLocaleString()} or bearish CHOCH invalidates bullish thesis.`
      : overallBias === "BEARISH" && nearestRes
        ? `4H close above key resistance ${nearestRes.toLocaleString()} or bullish CHOCH invalidates bearish thesis.`
        : "Confirmed Break of Structure (BOS) outside the current consolidation range with >1.25x average volume.";

  const nextEvent = upcomingMacro[0]
    ? `${upcomingMacro[0].title} (${new Date(upcomingMacro[0].date).toUTCString().slice(0, 22)})`
    : "No major scheduled macro release in immediate window";

  return {
    symbol,
    displayName,
    overallBias,
    confidence,
    trend:
      primarySnap?.emaAlignment === "BULLISH"
        ? "Uptrend"
        : primarySnap?.emaAlignment === "BEARISH"
          ? "Downtrend"
          : "Sideways / Choppy",
    newsSentiment,
    technicalStructure:
      primarySnap?.trendStructure === "HIGHER_HIGHS"
        ? "Higher Highs / Higher Lows"
        : primarySnap?.trendStructure === "LOWER_LOWS"
          ? "Lower Highs / Lower Lows"
          : "Consolidation",
    volatility: primarySnap
      ? `${primarySnap.volatilityRegime} (${primarySnap.atrPct?.toFixed(2) ?? "N/A"}% ATR)`
      : "Unknown",
    volumeLabel: primarySnap?.volumeState ?? "AVERAGE",
    keySupport,
    keyResistance,
    mainReasons,
    supportingEvidence,
    contradictingEvidence,
    bullishScenario,
    bearishScenario,
    invalidationCondition,
    nextImportantEvent: nextEvent,
    mtfConflict,
    mtfConflictDetail,
    timeframes,
    analyzedAt: new Date().toISOString(),
  };
}
