"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BrainCircuit, Send, Sparkles } from "lucide-react";
import type { Timeframe } from "@/types/trading";

const QUICK_PROMPTS = [
  "Full deep research brief: trend, news impact, levels & trade verdict",
  "What are the biggest macro/Fed risks and what invalidates the current bias?",
  "Compare higher timeframe (4H/1D) vs entry timeframe (15m/1H) alignment",
];

export default function DeepAIResearchPage() {
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<{
    provider: string;
    report: string;
    generatedAt: string;
    analysis: {
      ticker: { price: number; change24hPct: number; freshness: string; source: string };
      biasReport: {
        overallBias: string;
        confidence: number;
        keySupport: number[];
        keyResistance: number[];
        invalidationCondition: string;
        supportingEvidence: string[];
        contradictingEvidence: string[];
      };
      setup: {
        direction: string;
        status: string;
        setupType: string;
        entryMin: number | null;
        entryMax: number | null;
        stopLoss: number | null;
        tp1: number | null;
        tp2: number | null;
        historicalValidation: {
          totalOccurrences: number;
          winRatePct: number;
          expectancyR: number;
        } | null;
      };
    };
  } | null>(null);

  const runResearch = useCallback(
    async (customQuestion?: string) => {
      setLoading(true);
      try {
        const res = await fetch("/api/research", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            symbol,
            timeframe,
            question: customQuestion ?? question,
          }),
        });
        if (res.ok) setResult(await res.json());
      } finally {
        setLoading(false);
      }
    },
    [symbol, timeframe, question]
  );

  useEffect(() => {
    runResearch("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, timeframe]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runResearch(question);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-5 w-5 text-[#10B981]" />
            <h1 className="text-lg sm:text-xl font-semibold text-[#E6EBF2]">
              Deep Research AI
            </h1>
          </div>
          <p className="text-xs text-[#8B95A7] mt-0.5">
            Synthesizes live prices, multi-timeframe structure, live news, macro drivers, and historical setup stats. Zero fabricated numbers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="px-3.5 py-2 rounded-full border border-white/[0.08] bg-[#0E1219] text-xs font-mono text-[#E6EBF2]"
          >
            <option value="BTC/USDT">BTC/USDT</option>
            <option value="ETH/USDT">ETH/USDT</option>
            <option value="XAU/USD">XAU/USD (Gold)</option>
            <option value="SOL/USDT">SOL/USDT</option>
          </select>

          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value as Timeframe)}
            className="px-3.5 py-2 rounded-full border border-white/[0.08] bg-[#0E1219] text-xs font-mono text-[#E6EBF2]"
          >
            {["15m", "1h", "4h", "1d"].map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Prompt Input & Quick Deep-Dive Chips */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#0E1219] p-4 space-y-3">
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={`Ask Deep AI about ${symbol} (e.g., "Should I wait or take a setup right now?")`}
            className="flex-1 px-4 py-2.5 rounded-full border border-white/[0.08] bg-[#090B0F] text-xs sm:text-sm text-[#E6EBF2] placeholder-[#64748B]"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#10B981] text-[#052E16] font-semibold text-xs min-h-[40px] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{loading ? "Analyzing..." : "Research"}</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setQuestion(p);
                runResearch(p);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-white/[0.06] bg-[#090B0F] hover:border-white/[0.15] text-[11px] text-[#8B95A7] hover:text-[#E6EBF2]"
            >
              <Sparkles className="h-3 w-3 text-[#38BDF8]" />
              <span>{p}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Research Output */}
      {loading && !result ? (
        <div className="h-64 rounded-2xl border border-white/[0.06] bg-[#0E1219] animate-pulse" />
      ) : (
        result && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0E1219] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#10B981]">{result.provider}</span>
                <span className="font-mono text-[11px] text-[#8B95A7]">
                  {result.analysis.ticker.freshness} · {result.analysis.ticker.source} ·{" "}
                  {new Date(result.generatedAt).toLocaleTimeString()}
                </span>
              </div>

              <div className="text-sm text-[#E6EBF2] leading-relaxed whitespace-pre-line">
                {result.report}
              </div>
            </div>

            {/* Verified Supporting Data Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-4 space-y-2">
                <div className="font-semibold text-[#E6EBF2]">Verified Evidence</div>
                <ul className="space-y-1 text-[#8B95A7]">
                  {result.analysis.biasReport.supportingEvidence.map((e, i) => (
                    <li key={i}>• {e}</li>
                  ))}
                  {result.analysis.biasReport.contradictingEvidence.map((e, i) => (
                    <li key={`c_${i}`} className="text-[#F59E0B]">
                      • Risk: {e}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-4 space-y-2 font-mono">
                <div className="font-sans font-semibold text-[#E6EBF2]">
                  Verified Levels &amp; Historical Validation
                </div>
                <div className="text-[#8B95A7]">
                  Bias: <strong className="text-[#E6EBF2]">{result.analysis.biasReport.overallBias}</strong> ({result.analysis.biasReport.confidence}/100)
                </div>
                <div className="text-[#8B95A7]">
                  Support:{" "}
                  <span className="text-[#10B981]">
                    {result.analysis.biasReport.keySupport.slice(0, 2).join(", ") || "N/A"}
                  </span>{" "}
                  | Resistance:{" "}
                  <span className="text-[#EF4444]">
                    {result.analysis.biasReport.keyResistance.slice(0, 2).join(", ") || "N/A"}
                  </span>
                </div>
                <div className="text-[#8B95A7]">
                  Setup: {result.analysis.setup.direction} ({result.analysis.setup.status})
                  {result.analysis.setup.historicalValidation
                    ? ` · Hist Win ${result.analysis.setup.historicalValidation.winRatePct}% (n=${result.analysis.setup.historicalValidation.totalOccurrences}, ${result.analysis.setup.historicalValidation.expectancyR}R)`
                    : ""}
                </div>
                <div className="text-[11px] font-sans text-[#F59E0B] pt-1">
                  Invalidation: {result.analysis.biasReport.invalidationCondition}
                </div>
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
