"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  DataFreshnessStatus,
  MacroEvent,
  MarketBiasReport,
  MarketTicker,
  Timeframe,
  TradeSetup,
} from "@/types/trading";

interface LiveTradeRow {
  ticker: MarketTicker;
  freshness: DataFreshnessStatus;
  source: string;
  biasReport: MarketBiasReport;
  setup: TradeSetup;
}

function formatDuration(mins: number | null): string {
  if (mins === null) return "N/A";
  if (mins < 60) return `${Math.round(mins)}m`;
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export default function LiveTradePage() {
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [rows, setRows] = useState<LiveTradeRow[]>([]);
  const [imminentMacro, setImminentMacro] = useState<MacroEvent | null>(null);
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedAudit, setExpandedAudit] = useState<string | null>(null);
  const [onlyActionable, setOnlyActionable] = useState(false);

  const loadTrades = useCallback(async (tf: Timeframe, refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch(
        `/api/trade-live?timeframe=${tf}${refresh ? "&refresh=true" : ""}`
      );
      if (res.ok) {
        const d = await res.json();
        setRows(d.trades ?? []);
        setImminentMacro(d.imminentMacro ?? null);
        setScannedAt(d.scannedAt ?? null);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTrades(timeframe, false);
    const timer = setInterval(() => loadTrades(timeframe, true), 30_000);
    return () => clearInterval(timer);
  }, [timeframe, loadTrades]);

  const confirmedCount = rows.filter((r) => r.setup.status === "CONFIRMED").length;
  const awaitingCount = rows.filter((r) => r.setup.status === "AWAITING_CONFIRMATION").length;
  const developingCount = rows.filter((r) => r.setup.status === "DEVELOPING").length;
  const noTradeCount = rows.filter((r) => r.setup.direction === "NO_TRADE").length;

  const visibleRows = onlyActionable
    ? rows.filter((r) => r.setup.direction !== "NO_TRADE")
    : rows;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#E6EBF2]">
            Live Trade Setups &amp; Past Accuracy
          </h1>
          <p className="text-xs text-[#8B95A7] mt-0.5">
            100% live exchange candles &amp; causal historical validation (up to 2,000 real bars). Zero dummy signals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#0E1219] p-1">
            {(["5m", "15m", "30m", "1h", "4h"] as Timeframe[]).map((tf) => (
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

          <button
            type="button"
            onClick={() => loadTrades(timeframe, true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/[0.08] bg-[#0E1219] hover:bg-[#151B26] text-xs text-[#E6EBF2] min-h-[38px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Live Scan</span>
          </button>
        </div>
      </div>

      {/* Macro Risk Banner if <24h */}
      {imminentMacro && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3.5 text-xs text-[#FCD34D]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#F59E0B]" />
          <div>
            <strong>Upcoming High-Impact Macro Risk:</strong> {imminentMacro.title} at{" "}
            {new Date(imminentMacro.date).toLocaleString()}. Confirm stops and spread before entering.
          </div>
        </div>
      )}

      {/* Status Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#0E1219] px-4 py-3 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-[#10B981]">
            Confirmed: <strong>{confirmedCount}</strong>
          </span>
          <span className="text-[#F59E0B]">
            Awaiting Confirm: <strong>{awaitingCount}</strong>
          </span>
          <span className="text-[#38BDF8]">
            Developing: <strong>{developingCount}</strong>
          </span>
          <span className="text-[#8B95A7]">
            No Trade: <strong>{noTradeCount}</strong>
          </span>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#CBD5E1] cursor-pointer">
            <input
              type="checkbox"
              checked={onlyActionable}
              onChange={(e) => setOnlyActionable(e.target.checked)}
            />
            <span>Hide NO TRADE</span>
          </label>
          {scannedAt && (
            <span className="text-[10px] text-[#64748B]">
              {new Date(scannedAt).toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {/* Trade Cards */}
      {loading && rows.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-72 rounded-2xl border border-white/[0.06] bg-[#0E1219] animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleRows.map(({ ticker, freshness, source, setup }) => {
            const hv = setup.historicalValidation;
            const tp1Dur = hv?.durationDistribution.find((d) => d.target === "TP1");
            const slDur = hv?.durationDistribution.find((d) => d.target === "STOP_LOSS");
            const isOpen = expandedAudit === setup.id;

            return (
              <div
                key={ticker.symbol}
                className="rounded-2xl border border-white/[0.07] bg-[#0E1219] p-4 sm:p-5 space-y-4"
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-[#E6EBF2]">
                        {ticker.symbol}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold ${
                          setup.direction === "LONG"
                            ? "bg-[#10B981]/15 text-[#10B981]"
                            : setup.direction === "SHORT"
                              ? "bg-[#EF4444]/15 text-[#EF4444]"
                              : "bg-white/[0.06] text-[#94A3B8]"
                        }`}
                      >
                        {setup.direction === "NO_TRADE" ? "NO TRADE" : setup.direction}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                          setup.status === "CONFIRMED"
                            ? "bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30"
                            : setup.status === "AWAITING_CONFIRMATION"
                              ? "bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/30"
                              : "bg-white/[0.04] text-[#8B95A7] border border-white/[0.06]"
                        }`}
                      >
                        {setup.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="text-xs text-[#8B95A7] mt-1">
                      {setup.setupType} · {source} ({freshness})
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums">
                    <div className="text-base font-semibold text-[#E6EBF2]">
                      {ticker.price ? `$${ticker.price.toLocaleString()}` : "Unavailable"}
                    </div>
                    <div
                      className={`text-[11px] ${
                        ticker.change24hPct >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                      }`}
                    >
                      {ticker.change24hPct >= 0 ? "+" : ""}
                      {ticker.change24hPct}% (24h)
                    </div>
                  </div>
                </div>

                {/* Live Entry / SL / TP Levels OR NO TRADE Reason */}
                {setup.direction === "NO_TRADE" ? (
                  <div className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-3 text-xs text-[#8B95A7] space-y-1">
                    <div className="font-medium text-[#E6EBF2]">
                      Standing Aside — Market Unclear or Conflicting
                    </div>
                    {setup.reasons.slice(0, 2).map((r, i) => (
                      <p key={i}>• {r}</p>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                    <div className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-2.5">
                      <div className="text-[10px] text-[#64748B]">ENTRY ZONE</div>
                      <div className="text-[#E6EBF2] font-semibold mt-0.5">
                        {setup.entryMin}–{setup.entryMax}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#EF4444]/5 border border-[#EF4444]/25 p-2.5">
                      <div className="text-[10px] text-[#EF4444]">STOP LOSS</div>
                      <div className="text-[#EF4444] font-semibold mt-0.5">
                        {setup.stopLoss}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-2.5">
                      <div className="text-[10px] text-[#64748B]">R:R / CONF</div>
                      <div className="text-[#E6EBF2] font-semibold mt-0.5">
                        1:{setup.riskReward} · {setup.aiConfidence}/100
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#10B981]/5 border border-[#10B981]/20 p-2.5">
                      <div className="text-[10px] text-[#10B981]">TP 1</div>
                      <div className="text-[#10B981] font-semibold mt-0.5">{setup.tp1}</div>
                    </div>
                    <div className="rounded-xl bg-[#10B981]/5 border border-[#10B981]/20 p-2.5">
                      <div className="text-[10px] text-[#10B981]">TP 2</div>
                      <div className="text-[#10B981] font-semibold mt-0.5">{setup.tp2}</div>
                    </div>
                    <div className="rounded-xl bg-[#10B981]/5 border border-[#10B981]/20 p-2.5">
                      <div className="text-[10px] text-[#10B981]">TP 3</div>
                      <div className="text-[#10B981] font-semibold mt-0.5">{setup.tp3}</div>
                    </div>
                  </div>
                )}

                {/* Past Trades Accuracy & Profitability Block */}
                {hv && (
                  <div className="rounded-xl bg-[#090B0F] border border-white/[0.06] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E6EBF2]">
                        <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                        <span>Past Trades Accuracy &amp; Profitability</span>
                      </div>
                      <span className="font-mono text-[11px] text-[#38BDF8]">
                        Tested {hv.totalOccurrences}x ({hv.inSampleOccurrences} IS /{" "}
                        {hv.outOfSampleOccurrences} OOS)
                      </span>
                    </div>

                    {hv.lowSampleSize && (
                      <div className="rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2.5 py-1.5 text-[11px] text-[#FCD34D]">
                        Low sample size (n={hv.totalOccurrences} &lt; 20). Treat accuracy as noisy evidence.
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs tabular-nums">
                      <div>
                        <div className="text-[10px] text-[#64748B]">PROFITABILITY</div>
                        <div
                          className={`text-sm font-semibold mt-0.5 ${
                            hv.winRatePct >= 50 ? "text-[#10B981]" : "text-[#F59E0B]"
                          }`}
                        >
                          {hv.winRatePct}%{" "}
                          <span className="text-[10px] text-[#64748B]">
                            ({hv.wins}W/{hv.losses}L)
                          </span>
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] text-[#64748B]">OOS ACCURACY</div>
                        <div className="text-sm font-semibold text-[#E6EBF2] mt-0.5">
                          {hv.outOfSampleWinRatePct !== null
                            ? `${hv.outOfSampleWinRatePct}%`
                            : "N/A"}
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] text-[#64748B]">EXPECTANCY / PF</div>
                        <div
                          className={`text-sm font-semibold mt-0.5 ${
                            hv.expectancyR > 0 ? "text-[#10B981]" : "text-[#EF4444]"
                          }`}
                        >
                          {hv.expectancyR > 0 ? `+${hv.expectancyR}` : hv.expectancyR}R ·{" "}
                          {hv.profitFactor}
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] text-[#64748B]">TP1 / TP2 / SL</div>
                        <div className="text-xs font-semibold text-[#E6EBF2] mt-1">
                          {hv.tp1HitRatePct}% / {hv.tp2HitRatePct}% / {hv.slHitRatePct}%
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#64748B] border-t border-white/[0.05] pt-2">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#38BDF8]" />
                        Med TP1: {formatDuration(tp1Dur?.medianMinutes ?? null)} · Med SL:{" "}
                        {formatDuration(slDur?.medianMinutes ?? null)}
                      </span>
                      <span>
                        {hv.testingDateRange.start.slice(0, 10)} →{" "}
                        {hv.testingDateRange.end.slice(0, 10)} ({hv.testingDateRange.barsEvaluated}{" "}
                        bars)
                      </span>
                    </div>
                  </div>
                )}

                {/* Collapsible 12-Step Rule Audit */}
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedAudit(isOpen ? null : setup.id)}
                    className="w-full flex items-center justify-between text-[11px] font-mono text-[#8B95A7] hover:text-[#E6EBF2] pt-1"
                  >
                    <span>
                      Rule Verification ({setup.validationChecklist.filter((c) => c.passed).length}/12
                      passed)
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                      {setup.validationChecklist.map((c) => (
                        <div
                          key={c.step}
                          className="flex items-start gap-2 rounded-lg bg-[#090B0F] border border-white/[0.05] p-2"
                        >
                          {c.passed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-[#EF4444] shrink-0 mt-0.5" />
                          )}
                          <div>
                            <div className="font-medium text-[#E6EBF2]">
                              {c.step}. {c.label}
                            </div>
                            <div className="text-[10px] text-[#8B95A7]">{c.detail}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Real-Money Risk Disclaimer */}
      <p className="text-[11px] text-[#64748B] text-center pt-2">
        All historical profitability &amp; accuracy figures are computed causally from real exchange OHLCV bars (including 0.06% fee + 0.03% slippage per side, zero look-ahead). Past accuracy is empirical evidence, not a guarantee of future trade results. Always verify live price and spread on your broker before placing real-money orders.
      </p>
    </div>
  );
}
