import { NextResponse } from "next/server";
import { getUpcomingMacroEvents } from "@/lib/news/macroCalendar";
import {
  analyzeInstrument,
  ensureFreshNews,
  getCryptoIntelligenceReport,
  getGoldIntelligenceReport,
} from "@/lib/services/intelligenceService";
import type { Timeframe } from "@/types/trading";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function runGeminiDeepResearch(prompt: string): Promise<{
  provider: string;
  report: string;
} | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  const candidates = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
  for (const model of candidates) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        process.env.GEMINI_API_KEY
      )}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
        }),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return { provider: `Gemini (${model})`, report: text };
    } catch {
      // try next model
    }
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      symbol?: string;
      timeframe?: Timeframe;
      question?: string;
    };
    const symbol = (body.symbol || "BTC/USDT").toUpperCase();
    const timeframe = body.timeframe || "1h";
    const question = (body.question || "").trim();

    const [analysis, allNews, goldIntel, cryptoIntel] = await Promise.all([
      analyzeInstrument(symbol, symbol, timeframe, false),
      ensureFreshNews(false),
      symbol.includes("XAU") ? getGoldIntelligenceReport() : Promise.resolve(null),
      !symbol.includes("XAU") ? getCryptoIntelligenceReport() : Promise.resolve(null),
    ]);

    const topHeadlines = allNews
      .slice(0, 10)
      .map(
        (n) =>
          `- [${n.sentiment} | ${n.importanceScore}/100 | ${n.source} | ${n.publishedAt}] ${n.title}`
      )
      .join("\n");

    const macroList = getUpcomingMacroEvents()
      .slice(0, 4)
      .map((m) => `- ${m.title} (${m.date}, ${m.impact})`)
      .join("\n");

    const b = analysis.biasReport;
    const s = analysis.setup;
    const hv = s.historicalValidation;

    const contextBlock = [
      `ASSET: ${symbol} | TIMEFRAME: ${timeframe} | SOURCE: ${analysis.source} (${analysis.freshness})`,
      `PRICE: ${analysis.ticker.price} | 24H CHANGE: ${analysis.ticker.change24hPct}% | VOLATILITY: ${analysis.ticker.volatilityPct}%`,
      `OVERALL BIAS: ${b.overallBias} (${b.confidence}/100) | MTF CONFLICT: ${b.mtfConflict}`,
      `TIMEFRAME BIASES: ${b.timeframes.map((t) => `${t.timeframe}=${t.bias}(${t.confidence})`).join(", ")}`,
      `KEY SUPPORT: ${b.keySupport.join(", ") || "N/A"} | KEY RESISTANCE: ${b.keyResistance.join(", ") || "N/A"}`,
      `TECHNICALS: RSI14=${analysis.entrySnapshot.rsi14?.toFixed(1) ?? "N/A"}, EMA9=${analysis.entrySnapshot.ema9?.toFixed(2) ?? "N/A"}, EMA20=${analysis.entrySnapshot.ema20?.toFixed(2) ?? "N/A"}, EMA50=${analysis.entrySnapshot.ema50?.toFixed(2) ?? "N/A"}, Structure=${analysis.entrySnapshot.trendStructure}`,
      `SETUP: ${s.direction} (${s.status}) - ${s.setupType} | Entry ${s.entryMin ?? "N/A"}-${s.entryMax ?? "N/A"} | SL ${s.stopLoss ?? "N/A"} | TP1 ${s.tp1 ?? "N/A"} | TP2 ${s.tp2 ?? "N/A"}`,
      hv
        ? `HISTORICAL VALIDATION: n=${hv.totalOccurrences} (IS=${hv.inSampleOccurrences}, OOS=${hv.outOfSampleOccurrences}), WinRate=${hv.winRatePct}%, Expectancy=${hv.expectancyR}R, PF=${hv.profitFactor}`
        : `HISTORICAL VALIDATION: None`,
      goldIntel
        ? `MACRO DRIVERS: DXY=${goldIntel.dxy.price ?? "N/A"} (${goldIntel.dxy.change24hPct ?? 0}%), US10Y=${goldIntel.us10y.yieldPct ?? "N/A"}%, Gold/DXY 30d corr=${goldIntel.correlations.goldVsDxy30d ?? "N/A"}`
        : cryptoIntel
          ? `CRYPTO DRIVERS: BTC Dom=${cryptoIntel.globalStats.btcDominancePct?.toFixed(2) ?? "N/A"}%, Funding=${cryptoIntel.derivatives.map((d) => `${d.symbol}:${d.fundingRatePct ?? "N/A"}%`).join(", ")}`
          : "",
      `LIVE NEWS:\n${topHeadlines || "None"}`,
      `UPCOMING MACRO:\n${macroList}`,
    ].join("\n");

    const prompt = [
      "You are an institutional market strategist writing a concise, ultra-clear Deep Research brief for a real-money trader.",
      "STRICT RULES: Use ONLY the verified numbers, headlines, and statistics below. NEVER invent prices, news, or probabilities. Explicitly state uncertainty or NO TRADE if signals conflict.",
      question ? `USER QUESTION: ${question}` : "Provide a structured research brief covering: 1) Market Thesis, 2) Technical & Multi-Timeframe Picture, 3) News & Macro Drivers, 4) Actionable Verdict & Invalidation.",
      "\nVERIFIED MARKET DATA:\n" + contextBlock,
    ].join("\n\n");

    const llm = await runGeminiDeepResearch(prompt);

    const fallbackReport = [
      `Market Thesis: ${symbol} is ${b.overallBias} (${b.confidence}/100) on ${timeframe} with ${b.technicalStructure} structure and ${b.newsSentiment} news sentiment.`,
      `Technical Picture: Price ${analysis.ticker.price} (${analysis.freshness}). ${b.mainReasons.join(" ")}`,
      b.mtfConflict && b.mtfConflictDetail ? `Conflict Warning: ${b.mtfConflictDetail}` : "",
      `Trade Verdict: ${s.direction} (${s.status}) — ${s.setupType}. ${
        hv ? `Historical sample n=${hv.totalOccurrences}, win rate ${hv.winRatePct}%, expectancy ${hv.expectancyR}R.` : ""
      }`,
      `Invalidation: ${b.invalidationCondition}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    return NextResponse.json({
      symbol,
      timeframe,
      provider: llm?.provider ?? "Deterministic Quant Research Engine",
      report: llm?.report ?? fallbackReport,
      analysis,
      goldIntel,
      cryptoIntel,
      newsHeadlines: allNews.slice(0, 8),
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Deep research failed" },
      { status: 500 }
    );
  }
}
