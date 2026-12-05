import { runHistoricalValidation } from "@/lib/quant/historicalValidation";
import { timeframeToSeconds } from "@/lib/market/sessions";
import type {
  MacroEvent,
  MarketBiasReport,
  NewsArticle,
  OHLCV,
  SetupStatus,
  TechnicalSnapshot,
  Timeframe,
  TradeDirection,
  TradeSetup,
  TradeValidationCheck,
  UserSettings,
} from "@/types/trading";

function roundPrice(price: number): number {
  if (price >= 1000) return Number(price.toFixed(2));
  if (price >= 10) return Number(price.toFixed(2));
  return Number(price.toFixed(4));
}

export function detectTradeSetup(params: {
  symbol: string;
  displayName: string;
  timeframe: Timeframe;
  candles: OHLCV[];
  entrySnapshot: TechnicalSnapshot;
  higherTfSnapshot: TechnicalSnapshot | null;
  biasReport: MarketBiasReport;
  relevantNews: NewsArticle[];
  upcomingMacro: MacroEvent[];
  isDataLive: boolean;
  settings?: UserSettings;
}): TradeSetup {
  const {
    symbol,
    displayName,
    timeframe,
    candles,
    entrySnapshot,
    higherTfSnapshot,
    biasReport,
    relevantNews,
    upcomingMacro,
    isDataLive,
  } = params;

  const nowIso = new Date().toISOString();
  const expiresAt = new Date(
    Date.now() + Math.max(timeframeToSeconds(timeframe) * 6000, 3600_000)
  ).toISOString();

  const price = entrySnapshot.lastClose;
  const atr = entrySnapshot.atr14 ?? price * 0.01;
  const ema9 = entrySnapshot.ema9;
  const ema20 = entrySnapshot.ema20;
  const ema50 = entrySnapshot.ema50;
  const rsi = entrySnapshot.rsi14;
  const macd = entrySnapshot.macd;

  // Determine candidate direction & setup type from actual price + technicals
  let candidateDirection: TradeDirection = "NO_TRADE";
  let setupType = "No Clear Setup";
  const reasons: string[] = [];

  const htfBull = higherTfSnapshot
    ? higherTfSnapshot.emaAlignment === "BULLISH" ||
      higherTfSnapshot.trendStructure === "HIGHER_HIGHS"
    : biasReport.overallBias === "BULLISH";
  const htfBear = higherTfSnapshot
    ? higherTfSnapshot.emaAlignment === "BEARISH" ||
      higherTfSnapshot.trendStructure === "LOWER_LOWS"
    : biasReport.overallBias === "BEARISH";

  if (price > 0 && ema9 !== null && ema20 !== null && ema50 !== null) {
    if (
      entrySnapshot.breakoutState === "RETEST_SUPPORT" ||
      (entrySnapshot.emaAlignment === "BULLISH" &&
        Math.abs(price - ema20) <= atr * 0.7 &&
        price >= ema20 * 0.996)
    ) {
      candidateDirection = "LONG";
      setupType = "EMA Retest + Bullish Structure";
      reasons.push(`Price (${roundPrice(price)}) holding/retesting EMA 20 (${roundPrice(ema20)}) with bullish EMA stack.`);
    } else if (
      entrySnapshot.breakoutState === "RETEST_RESISTANCE" ||
      (entrySnapshot.emaAlignment === "BEARISH" &&
        Math.abs(price - ema20) <= atr * 0.7 &&
        price <= ema20 * 1.004)
    ) {
      candidateDirection = "SHORT";
      setupType = "EMA Retest + Bearish Structure";
      reasons.push(`Price (${roundPrice(price)}) rejecting below EMA 20 (${roundPrice(ema20)}) with bearish EMA stack.`);
    } else if (entrySnapshot.breakoutState === "BREAKOUT_UP" && ema9 > ema20) {
      candidateDirection = "LONG";
      setupType = "Momentum Breakout";
      reasons.push("Price broke above recent 20-bar range high with EMA 9 > EMA 20.");
    } else if (entrySnapshot.breakoutState === "BREAKDOWN_DOWN" && ema9 < ema20) {
      candidateDirection = "SHORT";
      setupType = "Momentum Breakdown";
      reasons.push("Price broke below recent 20-bar range low with EMA 9 < EMA 20.");
    } else if (entrySnapshot.rsiDivergence === "BULLISH_DIV") {
      candidateDirection = "LONG";
      setupType = "Bullish RSI Divergence Reversal";
      reasons.push("Bullish RSI divergence detected near recent swing low.");
    } else if (entrySnapshot.rsiDivergence === "BEARISH_DIV") {
      candidateDirection = "SHORT";
      setupType = "Bearish RSI Divergence Reversal";
      reasons.push("Bearish RSI divergence detected near recent swing high.");
    } else if (entrySnapshot.emaAlignment === "BULLISH" && htfBull) {
      candidateDirection = "LONG";
      setupType = "Trend Continuation";
      reasons.push("Aligned bullish EMAs across entry and higher timeframes.");
    } else if (entrySnapshot.emaAlignment === "BEARISH" && htfBear) {
      candidateDirection = "SHORT";
      setupType = "Trend Continuation";
      reasons.push("Aligned bearish EMAs across entry and higher timeframes.");
    }
  }

  // Check if market conditions are unclear / sideways / conflicting -> force NO_TRADE
  const isUnclear =
    biasReport.overallBias === "SIDEWAYS" ||
    biasReport.overallBias === "UNCERTAIN" ||
    biasReport.mtfConflict ||
    candidateDirection === "NO_TRADE";

  // Check immediate macro event risk (< 90 mins away)
  const imminentMacro = upcomingMacro.find((ev) => {
    const diffMs = new Date(ev.date).getTime() - Date.now();
    return ev.impact === "HIGH" && diffMs > 0 && diffMs < 90 * 60_000;
  });

  // Calculate levels & R:R using configurable strategy target (default 1:3 R:R template)
  const targetRR = params.settings?.minRiskReward ?? 3.0;
  const minSample = params.settings?.minHistoricalSampleSize ?? 10;
  const minWinRate = params.settings?.minHistoricalWinRate ?? 40;
  const stopAtrMult = 1.4;
  const tp1RR = Math.max(1.2, Number((targetRR * 0.5).toFixed(1)));
  const tp2RR = targetRR;
  const tp3RR = Number((targetRR * 1.35).toFixed(1));

  let entryMin: number | null = null;
  let entryMax: number | null = null;
  let stopLoss: number | null = null;
  let tp1: number | null = null;
  let tp2: number | null = null;
  let tp3: number | null = null;
  let riskReward: number | null = null;

  if (candidateDirection !== "NO_TRADE" && price > 0) {
    const riskDist = atr * stopAtrMult;
    if (candidateDirection === "LONG") {
      entryMin = roundPrice(price - atr * 0.25);
      entryMax = roundPrice(price + atr * 0.1);
      stopLoss = roundPrice(price - riskDist);
      tp1 = roundPrice(price + riskDist * tp1RR);
      tp2 = roundPrice(price + riskDist * tp2RR);
      tp3 = roundPrice(price + riskDist * tp3RR);
    } else {
      entryMin = roundPrice(price - atr * 0.1);
      entryMax = roundPrice(price + atr * 0.25);
      stopLoss = roundPrice(price + riskDist);
      tp1 = roundPrice(price - riskDist * tp1RR);
      tp2 = roundPrice(price - riskDist * tp2RR);
      tp3 = roundPrice(price - riskDist * tp3RR);
    }
    riskReward = tp2RR;
  }

  // Run quantitative Historical Validation if we have a candidate direction
  const historicalValidation =
    candidateDirection !== "NO_TRADE" && candles.length >= 100
      ? runHistoricalValidation(candles, {
          direction: candidateDirection,
          setupType,
          timeframe,
          stopAtrMult,
          tp1RR,
          tp2RR,
          tp3RR,
        })
      : null;

  // Execute the 12-Step Validation Rules
  const step1 = isDataLive && candles.length >= 60;
  const step2 =
    biasReport.overallBias === "BULLISH" || biasReport.overallBias === "BEARISH";
  const step3 =
    candidateDirection === "LONG"
      ? htfBull && !biasReport.mtfConflict
      : candidateDirection === "SHORT"
        ? htfBear && !biasReport.mtfConflict
        : false;
  const step4 = candidateDirection !== "NO_TRADE";
  const step5 =
    candidateDirection === "LONG"
      ? entrySnapshot.emaAlignment === "BULLISH"
      : candidateDirection === "SHORT"
        ? entrySnapshot.emaAlignment === "BEARISH"
        : false;
  const step6 =
    candidateDirection === "LONG"
      ? (macd?.histogram ?? 0) >= 0 && (rsi ?? 50) >= 45 && (rsi ?? 50) <= 72
      : candidateDirection === "SHORT"
        ? (macd?.histogram ?? 0) <= 0 && (rsi ?? 50) <= 55 && (rsi ?? 50) >= 28
        : false;
  const step7 = entrySnapshot.volatilityRegime !== "EXTREME";
  const step8 =
    !imminentMacro &&
    !(
      (candidateDirection === "LONG" && biasReport.newsSentiment === "BEARISH") ||
      (candidateDirection === "SHORT" && biasReport.newsSentiment === "BULLISH")
    );
  const step9 = stopLoss !== null && tp1 !== null && tp2 !== null;
  const step10 = (riskReward ?? 0) >= targetRR;
  const step11 =
    historicalValidation !== null &&
    historicalValidation.totalOccurrences >= minSample &&
    historicalValidation.winRatePct >= minWinRate &&
    historicalValidation.expectancyR > 0;
  const step12 = !isUnclear;

  const validationChecklist: TradeValidationCheck[] = [
    {
      step: 1,
      label: "Market Data Currency",
      passed: step1,
      detail: step1
        ? `Verified ${candles.length} live/recent ${timeframe} bars.`
        : "Market feed stale or insufficient candle history.",
    },
    {
      step: 2,
      label: "Overall Market Bias",
      passed: step2,
      detail: `Overall bias is ${biasReport.overallBias} (${biasReport.confidence}/100).`,
    },
    {
      step: 3,
      label: "Higher Timeframe Alignment",
      passed: step3,
      detail: biasReport.mtfConflict
        ? biasReport.mtfConflictDetail ?? "Multi-timeframe conflict detected."
        : step3
          ? "Higher timeframe trend confirms trade direction."
          : "Higher timeframe not aligned with candidate direction.",
    },
    {
      step: 4,
      label: "Entry Timeframe Setup",
      passed: step4,
      detail: step4 ? `${setupType} detected on ${timeframe}.` : "No actionable setup pattern on entry timeframe.",
    },
    {
      step: 5,
      label: "EMA Alignment",
      passed: step5,
      detail: `Entry EMA alignment: ${entrySnapshot.emaAlignment}.`,
    },
    {
      step: 6,
      label: "Momentum & Price Action Confirmation",
      passed: step6,
      detail: `RSI ${rsi?.toFixed(1) ?? "N/A"}, MACD hist ${macd?.histogram.toFixed(2) ?? "N/A"}.`,
    },
    {
      step: 7,
      label: "Volatility Filter",
      passed: step7,
      detail: `Volatility regime: ${entrySnapshot.volatilityRegime} (${entrySnapshot.atrPct?.toFixed(2) ?? "N/A"}% ATR).`,
    },
    {
      step: 8,
      label: "News & Macro Event Check",
      passed: step8,
      detail: imminentMacro
        ? `High-impact event imminent: ${imminentMacro.title}.`
        : `News sentiment ${biasReport.newsSentiment} (${relevantNews.length} recent items).`,
    },
    {
      step: 9,
      label: "SL / TP Calculation",
      passed: step9,
      detail: step9
        ? `SL ${stopLoss} | TP1 ${tp1} | TP2 ${tp2} | TP3 ${tp3}.`
        : "Unable to calculate risk levels.",
    },
    {
      step: 10,
      label: "Risk-to-Reward Minimum (>= 1:1.5)",
      passed: step10,
      detail: riskReward ? `Target R:R 1:${riskReward}.` : "N/A.",
    },
    {
      step: 11,
      label: "Historical Validation",
      passed: step11,
      detail: historicalValidation
        ? `${historicalValidation.totalOccurrences} historical occurrences, ${historicalValidation.winRatePct}% win rate, ${historicalValidation.expectancyR}R expectancy.`
        : "Not evaluated.",
    },
    {
      step: 12,
      label: "Clarity & Conflict Gate",
      passed: step12,
      detail: step12
        ? "No structural conflict; setup remains valid."
        : "Unclear/sideways or conflicting market regime — NO TRADE enforced.",
    },
  ];

  const passedCount = validationChecklist.filter((c) => c.passed).length;

  let status: SetupStatus = "WATCHING";
  let finalDirection: TradeDirection = candidateDirection;

  if (!step1 || !step4 || !step12 || !step7) {
    finalDirection = "NO_TRADE";
    status = biasReport.mtfConflict ? "INVALIDATED" : "WATCHING";
    if (biasReport.mtfConflict && biasReport.mtfConflictDetail) {
      reasons.push(biasReport.mtfConflictDetail);
    } else if (reasons.length === 0) {
      reasons.push("Market conditions lack directional edge. Standing aside (NO TRADE).");
    }
  } else if (
    step1 &&
    step2 &&
    step3 &&
    step4 &&
    step5 &&
    step6 &&
    step7 &&
    step8 &&
    step9 &&
    step10 &&
    step11 &&
    step12
  ) {
    status = "CONFIRMED";
    reasons.push(
      `All 12 validation gates passed (${historicalValidation?.winRatePct}% historical win rate across ${historicalValidation?.totalOccurrences} setups).`
    );
  } else if (passedCount >= 8 && step3 && step9) {
    status = "AWAITING_CONFIRMATION";
    reasons.push(`Developing setup (${passedCount}/12 checks passed); awaiting final confirmation.`);
  } else {
    status = "DEVELOPING";
    reasons.push(`Early developing structure (${passedCount}/12 checks passed); monitor before entry.`);
  }

  const aiConfidence =
    finalDirection === "NO_TRADE"
      ? 0
      : Math.min(
          94,
          Math.max(
            35,
            Math.round(
              (passedCount / 12) * 55 +
                biasReport.confidence * 0.3 +
                (historicalValidation && !historicalValidation.lowSampleSize
                  ? Math.min(15, Math.max(-10, historicalValidation.expectancyR * 15))
                  : 0)
            )
          )
        );

  return {
    id: `${symbol.replace("/", "-")}_${timeframe}_${finalDirection}`,
    symbol,
    displayName,
    direction: finalDirection,
    status,
    timeframe,
    setupType: finalDirection === "NO_TRADE" ? "No Trade / Stand Aside" : setupType,
    entryMin: finalDirection === "NO_TRADE" ? null : entryMin,
    entryMax: finalDirection === "NO_TRADE" ? null : entryMax,
    stopLoss: finalDirection === "NO_TRADE" ? null : stopLoss,
    tp1: finalDirection === "NO_TRADE" ? null : tp1,
    tp2: finalDirection === "NO_TRADE" ? null : tp2,
    tp3: finalDirection === "NO_TRADE" ? null : tp3,
    riskReward: finalDirection === "NO_TRADE" ? null : riskReward,
    aiConfidence,
    marketBias: biasReport.overallBias,
    technicalConfirmation: `EMA: ${entrySnapshot.emaAlignment} | Structure: ${entrySnapshot.trendStructure} | RSI: ${rsi?.toFixed(1) ?? "N/A"}`,
    newsConfirmation: `News: ${biasReport.newsSentiment} (${relevantNews.length} tracked)`,
    volatilityCondition: `${entrySnapshot.volatilityRegime} (${entrySnapshot.atrPct?.toFixed(2) ?? "N/A"}% ATR)`,
    invalidationCondition:
      finalDirection === "LONG" && stopLoss
        ? `Candle close below stop loss ${stopLoss} or bearish CHOCH.`
        : finalDirection === "SHORT" && stopLoss
          ? `Candle close above stop loss ${stopLoss} or bullish CHOCH.`
          : biasReport.invalidationCondition,
    reasons,
    validationChecklist,
    historicalValidation,
    detectedAt: nowIso,
    expiresAt,
  };
}
