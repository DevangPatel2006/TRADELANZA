import { logEvent } from "@/lib/infra/resilience";
import type { MarketBiasReport, TradeSetup } from "@/types/trading";

export interface LLMInterpretation {
  provider: "Gemini API" | "OpenAI API" | "Deterministic Quant Engine";
  narrative: string;
  riskNote: string;
  generatedAt: string;
}

const interpretationCache = new Map<string, { value: LLMInterpretation; expiresAt: number }>();

/**
 * Interchangeable AI explanation layer (Gemini API / OpenAI API / Deterministic fallback).
 * Strictly receives computed indicators, bias, and historical stats — NEVER invents prices or numbers.
 */
export async function generateGroundedMarketInterpretation(
  bias: MarketBiasReport,
  setup: TradeSetup
): Promise<LLMInterpretation> {
  const cacheKey = `${bias.symbol}_${bias.overallBias}_${bias.confidence}_${setup.status}`;
  const cached = interpretationCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  const prompt = [
    `You are an institutional quantitative trading analyst. Summarize ONLY the verified data below in 3 concise sentences plus 1 risk sentence.`,
    `Do NOT invent any prices, indicators, news, or statistics not listed here.`,
    `Asset: ${bias.symbol} | Overall Bias: ${bias.overallBias} (${bias.confidence}/100) | MTF Conflict: ${bias.mtfConflict}`,
    `Trend: ${bias.trend} | Structure: ${bias.technicalStructure} | News: ${bias.newsSentiment} | Volatility: ${bias.volatility}`,
    `Support: ${bias.keySupport.join(", ") || "N/A"} | Resistance: ${bias.keyResistance.join(", ") || "N/A"}`,
    `Setup: ${setup.direction} (${setup.status}) - ${setup.setupType}`,
    setup.historicalValidation
      ? `Historical Validation: n=${setup.historicalValidation.totalOccurrences}, WinRate=${setup.historicalValidation.winRatePct}%, Expectancy=${setup.historicalValidation.expectancyR}R`
      : `Historical Validation: N/A`,
  ].join("\n");

  // 1. Gemini API (free-tier compatible via GEMINI_API_KEY)
  if (process.env.GEMINI_API_KEY) {
    const candidates = [
      process.env.GEMINI_MODEL && process.env.GEMINI_MODEL !== "gemini-2.0-flash"
        ? process.env.GEMINI_MODEL
        : "gemini-3.8-flash",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
    ];
    for (const model of Array.from(new Set(candidates))) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          process.env.GEMINI_API_KEY
        )}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 240 },
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            const out: LLMInterpretation = {
              provider: `Gemini API (${model})` as LLMInterpretation["provider"],
              narrative: text,
              riskNote: bias.invalidationCondition,
              generatedAt: new Date().toISOString(),
            };
            interpretationCache.set(cacheKey, { value: out, expiresAt: Date.now() + 180_000 });
            return out;
          }
        }
      } catch (err) {
        logEvent("WARN", "llmProvider", `Gemini API (${model}) call failed`, {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // 2. OpenAI API fallback if configured
  if (process.env.OPENAI_API_KEY) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }],
          temperature: 0.2,
          max_tokens: 240,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.message?.content?.trim();
        if (text) {
          const out: LLMInterpretation = {
            provider: "OpenAI API",
            narrative: text,
            riskNote: bias.invalidationCondition,
            generatedAt: new Date().toISOString(),
          };
          interpretationCache.set(cacheKey, { value: out, expiresAt: Date.now() + 180_000 });
          return out;
        }
      }
    } catch (err) {
      logEvent("WARN", "llmProvider", "OpenAI API call failed; falling back", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 3. Deterministic data-grounded explanation (zero API key required)
  const histPart = setup.historicalValidation
    ? `Historically, ${setup.historicalValidation.totalOccurrences} matching setups occurred (${setup.historicalValidation.winRatePct}% win rate, ${setup.historicalValidation.expectancyR}R expectancy after fees/slippage).`
    : "No active trade setup is validated under current rules.";

  const out: LLMInterpretation = {
    provider: "Deterministic Quant Engine",
    narrative: `${bias.symbol} currently shows a ${bias.overallBias} regime (${bias.confidence}/100 confidence) driven by ${bias.trend.toLowerCase()} structure (${bias.technicalStructure}) and ${bias.newsSentiment.toLowerCase()} news flow. ${
      bias.mtfConflict && bias.mtfConflictDetail ? bias.mtfConflictDetail + " " : ""
    }${histPart}`,
    riskNote: bias.invalidationCondition,
    generatedAt: new Date().toISOString(),
  };

  interpretationCache.set(cacheKey, { value: out, expiresAt: Date.now() + 60_000 });
  return out;
}
