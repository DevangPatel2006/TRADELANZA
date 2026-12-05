"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BrainCircuit,
  Clock,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import type {
  MarketBiasReport,
  MarketTicker,
  NewsArticle,
  Timeframe,
  TradeSetup,
} from "@/types/trading";

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function formatPrice(val: number): string {
  if (!val) return "Unavailable";
  return `$${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function PulseDashboardPage() {
  const [selectedSymbol, setSelectedSymbol] = useState("BTC/USDT");
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [tickers, setTickers] = useState<MarketTicker[]>([]);
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [analysis, setAnalysis] = useState<{
    biasReport: MarketBiasReport;
    setup: TradeSetup;
    aiInterpretation?: { provider: string; narrative: string; riskNote: string };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadPulse = useCallback(async (force = false) => {
    try {
      const res = await fetch(`/api/overview${force ? "?refresh=true" : ""}`);
      if (res.ok) {
        const d = await res.json();
        setTickers(d.tickers ?? []);
        setNews(d.breakingNews ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSelected = useCallback(async (sym: string, tf: Timeframe, force = false) => {
    try {
      const res = await fetch(
        `/api/analyze?symbol=${encodeURIComponent(sym)}&timeframe=${tf}${force ? "&refresh=true" : ""}`
      );
      if (res.ok) setAnalysis(await res.json());
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadPulse(false);
  }, [loadPulse]);

  useEffect(() => {
    loadSelected(selectedSymbol, timeframe, false);
  }, [selectedSymbol, timeframe, loadSelected]);

  // Live SSE price stream
  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;
    let retry = 2000;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      es = new EventSource("/api/stream");
      es.onmessage = (evt) => {
        retry = 2000;
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === "TICKER_UPDATE" && msg.tickers) {
            setTickers(msg.tickers);
          }
        } catch {
          // ignore
        }
      };
      es.onerror = () => {
        es?.close();
        if (!closed) {
          timer = setTimeout(connect, retry);
          retry = Math.min(30_000, retry * 2);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (timer) clearTimeout(timer);
      es?.close();
    };
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadPulse(true), loadSelected(selectedSymbol, timeframe, true)]);
    setRefreshing(false);
  };

  const bias = analysis?.biasReport;
  const setup = analysis?.setup;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#E6EBF2]">
            Market Pulse
          </h1>
          <p className="text-xs text-[#8B95A7] mt-0.5">
            Live prices, AI market verdict, and real-time breaking news.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/[0.08] bg-[#0E1219] hover:bg-[#151B26] text-xs font-medium text-[#E6EBF2] min-h-[40px]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* 3 Clean Asset Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {loading && tickers.length === 0
          ? [1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 rounded-2xl border border-white/[0.06] bg-[#0E1219] animate-pulse"
              />
            ))
          : tickers.map((t) => {
              const active = selectedSymbol === t.symbol;
              const up = t.change24hPct >= 0;
              return (
                <button
                  key={t.symbol}
                  type="button"
                  onClick={() => setSelectedSymbol(t.symbol)}
                  className={`text-left rounded-2xl border p-4 transition-all ${
                    active
                      ? "border-[#10B981]/50 bg-[#111722]"
                      : "border-white/[0.06] bg-[#0E1219] hover:border-white/[0.14]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#8B95A7]">
                      {t.displayName} <span className="font-mono text-[#64748B]">{t.symbol}</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                        t.freshness === "LIVE"
                          ? "bg-[#10B981]/15 text-[#10B981]"
                          : "bg-[#F59E0B]/15 text-[#F59E0B]"
                      }`}
                    >
                      {t.freshness}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between mt-3">
                    <span className="text-2xl font-mono font-semibold text-[#E6EBF2] tabular-nums">
                      {formatPrice(t.price)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 text-xs font-mono font-medium tabular-nums ${
                        up ? "text-[#10B981]" : "text-[#EF4444]"
                      }`}
                    >
                      {up ? (
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDownRight className="h-3.5 w-3.5" />
                      )}
                      {up ? "+" : ""}
                      {t.change24hPct.toFixed(2)}%
                    </span>
                  </div>
                </button>
              );
            })}
      </section>

      {/* Main Clean 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Minimalist AI Verdict */}
        <section className="lg:col-span-6 rounded-2xl border border-white/[0.07] bg-[#0E1219] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs text-[#8B95A7] font-mono">{selectedSymbol} AI Verdict</div>
              <div className="flex items-center gap-2.5 mt-1">
                <span
                  className={`text-xl font-semibold tracking-tight ${
                    bias?.overallBias === "BULLISH"
                      ? "text-[#10B981]"
                      : bias?.overallBias === "BEARISH"
                        ? "text-[#EF4444]"
                        : "text-[#F59E0B]"
                  }`}
                >
                  {bias ? bias.overallBias.replace("_", " ") : "Analyzing..."}
                </span>
                {bias && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white/[0.05] text-xs font-mono text-[#E6EBF2]">
                    {bias.confidence}/100
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-full border border-white/[0.07] bg-[#090B0F] p-1">
              {(["15m", "1h", "4h", "1d"] as Timeframe[]).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono min-h-[30px] ${
                    timeframe === tf ? "bg-[#1B2332] text-[#E6EBF2]" : "text-[#8B95A7]"
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          {/* Multi-Timeframe Pills */}
          {bias && (
            <div className="grid grid-cols-4 gap-2">
              {bias.timeframes.map((tf) => (
                <div
                  key={tf.timeframe}
                  className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-2.5 text-center"
                >
                  <div className="text-[10px] font-mono text-[#64748B] uppercase">
                    {tf.timeframe}
                  </div>
                  <div
                    className={`text-xs font-mono font-semibold mt-0.5 ${
                      tf.bias === "BULLISH"
                        ? "text-[#10B981]"
                        : tf.bias === "BEARISH"
                          ? "text-[#EF4444]"
                          : "text-[#F59E0B]"
                    }`}
                  >
                    {tf.bias === "HIGH_VOLATILITY" ? "VOLATILE" : tf.bias}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Gemini / Quant Narrative */}
          {analysis?.aiInterpretation && (
            <div className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#38BDF8]">
                <BrainCircuit className="h-3.5 w-3.5" />
                <span>{analysis.aiInterpretation.provider}</span>
              </div>
              <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">
                {analysis.aiInterpretation.narrative}
              </p>
            </div>
          )}

          {/* Key Levels & Setup Snapshot */}
          {bias && (
            <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
              <div className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-3">
                <div className="text-[10px] text-[#64748B]">KEY SUPPORT</div>
                <div className="text-[#10B981] font-semibold mt-1">
                  {bias.keySupport.slice(0, 2).map((p) => `$${p.toLocaleString()}`).join(" · ") || "—"}
                </div>
              </div>
              <div className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-3">
                <div className="text-[10px] text-[#64748B]">KEY RESISTANCE</div>
                <div className="text-[#EF4444] font-semibold mt-1">
                  {bias.keyResistance.slice(0, 2).map((p) => `$${p.toLocaleString()}`).join(" · ") || "—"}
                </div>
              </div>
            </div>
          )}

          {setup && (
            <div className="rounded-xl bg-[#090B0F] border border-white/[0.06] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#E6EBF2]">
                  Setup: {setup.direction === "NO_TRADE" ? "NO TRADE (Stand Aside)" : `${setup.direction} · ${setup.setupType}`}
                </span>
                <span className="font-mono text-[11px] text-[#8B95A7]">
                  {setup.status.replace("_", " ")}
                </span>
              </div>
              {setup.direction !== "NO_TRADE" && (
                <div className="flex flex-wrap gap-3 text-xs font-mono text-[#CBD5E1] tabular-nums">
                  <span>Entry: {setup.entryMin}–{setup.entryMax}</span>
                  <span className="text-[#EF4444]">SL: {setup.stopLoss}</span>
                  <span className="text-[#10B981]">TP1: {setup.tp1}</span>
                  {setup.historicalValidation && (
                    <span className="text-[#38BDF8]">
                      Hist: {setup.historicalValidation.winRatePct}% (n={setup.historicalValidation.totalOccurrences})
                    </span>
                  )}
                </div>
              )}
              <div className="pt-1 flex items-center justify-between text-[11px]">
                <Link
                  href="/markets"
                  className="text-[#8B95A7] hover:text-[#E6EBF2] inline-flex items-center gap-1"
                >
                  Open Chart <ArrowRight className="h-3 w-3" />
                </Link>
                <Link
                  href="/intelligence"
                  className="text-[#10B981] hover:underline inline-flex items-center gap-1"
                >
                  Run Deep AI Research <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* Right: Clean Live News Stream */}
        <section className="lg:col-span-6 rounded-2xl border border-white/[0.07] bg-[#0E1219] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse" />
              <h2 className="text-sm font-semibold text-[#E6EBF2]">Live Market News</h2>
            </div>
            <Link href="/news" className="text-xs text-[#38BDF8] hover:underline">
              All Live News →
            </Link>
          </div>

          <div className="divide-y divide-white/[0.06] max-h-[520px] overflow-y-auto pr-1">
            {news.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#8B95A7]">
                Fetching live market headlines...
              </div>
            ) : (
              news.map((art) => (
                <div key={art.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#8B95A7]">
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          art.sentiment === "BULLISH"
                            ? "bg-[#10B981]"
                            : art.sentiment === "BEARISH"
                              ? "bg-[#EF4444]"
                              : "bg-[#64748B]"
                        }`}
                      />
                      <span className="text-[#CBD5E1]">{art.source}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-[#10B981]">
                        <Clock className="h-3 w-3" />
                        {timeAgo(art.publishedAt)}
                      </span>
                    </span>
                    <span>{art.tags.slice(0, 2).join(" · ")}</span>
                  </div>

                  <a
                    href={art.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-sm font-medium text-[#E6EBF2] hover:text-[#38BDF8] leading-snug"
                  >
                    {art.title}{" "}
                    <ExternalLink className="inline h-3 w-3 opacity-50 ml-0.5" />
                  </a>

                  <p className="text-xs text-[#8B95A7] leading-relaxed">
                    {art.analysis.whyItMatters}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
