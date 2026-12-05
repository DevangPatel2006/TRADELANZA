"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Radar, RefreshCw, Trash2 } from "lucide-react";
import { TradeSetupCard } from "@/components/BiasAndSetupCards";
import type {
  MarketBiasReport,
  MarketTicker,
  Timeframe,
  TradeSetup,
} from "@/types/trading";

interface ScannerItem {
  ticker: MarketTicker;
  biasReport: MarketBiasReport;
  setup: TradeSetup;
  technicals: {
    rsi14: number | null;
    emaAlignment: string;
    trendStructure: string;
    breakoutState: string;
    rsiDivergence: string;
    volatilityRegime: string;
  };
}

export default function ScannerPage() {
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [items, setItems] = useState<ScannerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [newSymbol, setNewSymbol] = useState("");
  const [directionFilter, setDirectionFilter] = useState<"ALL" | "LONG" | "SHORT">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "CONFIRMED" | "DEVELOPING">("ALL");
  const [highExpectancyOnly, setHighExpectancyOnly] = useState(false);
  const [minRR, setMinRR] = useState(0);

  const loadScanner = useCallback(async (tf: Timeframe, refresh = false) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/scanner?timeframe=${tf}${refresh ? "&refresh=true" : ""}`);
      if (res.ok) {
        const data = (await res.json()) as { items: ScannerItem[] };
        setItems(data.items);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadScanner(timeframe);
  }, [timeframe, loadScanner]);

  const handleAddWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSymbol.trim()) return;
    await fetch("/api/scanner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol: newSymbol.trim().toUpperCase() }),
    });
    setNewSymbol("");
    loadScanner(timeframe, true);
  };

  const handleRemove = async (sym: string) => {
    await fetch(`/api/scanner?symbol=${encodeURIComponent(sym)}`, { method: "DELETE" });
    loadScanner(timeframe);
  };

  const handleSaveToJournal = async (setup: TradeSetup) => {
    if (setup.direction === "NO_TRADE" || !setup.entryMin) return;
    await fetch("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setupId: setup.id,
        symbol: setup.symbol,
        direction: setup.direction,
        source: "AI_RECOMMENDED",
        status: "TAKEN",
        timeframe: setup.timeframe,
        strategy: setup.setupType,
        marketCondition: setup.marketBias,
        entryPrice: Number((((setup.entryMin ?? 0) + (setup.entryMax ?? 0)) / 2).toFixed(2)),
        stopLoss: setup.stopLoss,
        takeProfit: setup.tp2,
        positionSizeUsd: 1000,
        notes: `Scanner setup (${setup.status}). Confidence ${setup.aiConfidence}/100.`,
      }),
    });
  };

  const filtered = useMemo(() => {
    return items.filter((it) => {
      const s = it.setup;
      if (directionFilter !== "ALL" && s.direction !== directionFilter) return false;
      if (statusFilter === "CONFIRMED" && s.status !== "CONFIRMED") return false;
      if (
        statusFilter === "DEVELOPING" &&
        s.status !== "DEVELOPING" &&
        s.status !== "AWAITING_CONFIRMATION"
      ) {
        return false;
      }
      if (highExpectancyOnly && (s.historicalValidation?.expectancyR ?? 0) <= 0) return false;
      if (minRR > 0 && (s.riskReward ?? 0) < minRR) return false;
      return true;
    });
  }, [items, directionFilter, statusFilter, highExpectancyOnly, minRR]);

  const confirmedSetups = filtered.filter((i) => i.setup.status === "CONFIRMED");
  const developingSetups = filtered.filter(
    (i) => i.setup.status === "DEVELOPING" || i.setup.status === "AWAITING_CONFIRMATION"
  );
  const watchingSetups = filtered.filter(
    (i) => i.setup.status === "WATCHING" || i.setup.status === "INVALIDATED"
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E2532]">
        <div className="flex items-center gap-2">
          <Radar className="h-5 w-5 text-[#10B981]" />
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
              Opportunity & Setup Scanner
            </h1>
            <p className="text-xs text-[#8B95A7]">
              Continuously evaluates EMA alignment, structure, RSI divergence, breakouts, and historical expectancy.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleAddWatchlist} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newSymbol}
              onChange={(e) => setNewSymbol(e.target.value)}
              placeholder="Add symbol (e.g. AVAX/USDT)"
              className="px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] text-xs text-[#E6EBF2] placeholder-[#64748B] min-h-[36px] w-44"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#263042] bg-[#141923] text-xs text-[#E6EBF2] min-h-[36px]"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>

          <button
            type="button"
            onClick={() => loadScanner(timeframe, true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] text-xs text-[#E6EBF2] min-h-[36px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Scan
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#1E2532] bg-[#0E1219] p-3 text-xs">
        <select
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value as Timeframe)}
          className="px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2] min-h-[36px]"
        >
          {["5m", "15m", "30m", "1h", "4h", "1d"].map((tf) => (
            <option key={tf} value={tf}>
              TF: {tf}
            </option>
          ))}
        </select>

        <select
          value={directionFilter}
          onChange={(e) => setDirectionFilter(e.target.value as "ALL" | "LONG" | "SHORT")}
          className="px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2] min-h-[36px]"
        >
          <option value="ALL">Direction: All</option>
          <option value="LONG">LONG Only</option>
          <option value="SHORT">SHORT Only</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as "ALL" | "CONFIRMED" | "DEVELOPING")}
          className="px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2] min-h-[36px]"
        >
          <option value="ALL">Status: All</option>
          <option value="CONFIRMED">Confirmed Only</option>
          <option value="DEVELOPING">Developing / Awaiting</option>
        </select>

        <select
          value={minRR}
          onChange={(e) => setMinRR(Number(e.target.value))}
          className="px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2] min-h-[36px]"
        >
          <option value={0}>Min R:R: Any</option>
          <option value={1.5}>Min R:R 1:1.5</option>
          <option value={2}>Min R:R 1:2</option>
          <option value={2.5}>Min R:R 1:2.5</option>
        </select>

        <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14] cursor-pointer min-h-[36px]">
          <input
            type="checkbox"
            checked={highExpectancyOnly}
            onChange={(e) => setHighExpectancyOnly(e.target.checked)}
          />
          <span>Positive Historical Expectancy Only</span>
        </label>
      </div>

      {/* Scanner Matrix Table */}
      <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] overflow-x-auto">
        <table className="w-full text-left text-xs font-mono tabular-nums">
          <thead className="border-b border-[#1E2532] bg-[#0B0E14] text-[#8B95A7] text-[10px] uppercase">
            <tr>
              <th className="px-3 py-2.5">Instrument</th>
              <th className="px-3 py-2.5">Price</th>
              <th className="px-3 py-2.5">Bias</th>
              <th className="px-3 py-2.5">Signal / Status</th>
              <th className="px-3 py-2.5">Setup Pattern</th>
              <th className="px-3 py-2.5">RSI / Structure</th>
              <th className="px-3 py-2.5">Hist. Win / Exp</th>
              <th className="px-3 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2532]">
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-[#8B95A7]">
                  Scanning watchlist instruments...
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr key={row.ticker.symbol} className="hover:bg-[#141923]">
                  <td className="px-3 py-2.5 font-semibold text-[#E6EBF2]">
                    {row.ticker.symbol}
                  </td>
                  <td className="px-3 py-2.5">
                    {row.ticker.price ? `$${row.ticker.price.toLocaleString()}` : "N/A"}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={
                        row.biasReport.overallBias === "BULLISH"
                          ? "text-[#10B981]"
                          : row.biasReport.overallBias === "BEARISH"
                            ? "text-[#EF4444]"
                            : "text-[#F59E0B]"
                      }
                    >
                      {row.biasReport.overallBias} ({row.biasReport.confidence})
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] border ${
                        row.setup.status === "CONFIRMED"
                          ? "bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30"
                          : row.setup.direction === "NO_TRADE"
                            ? "bg-[#64748B]/15 text-[#94A3B8] border-[#64748B]/30"
                            : "bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30"
                      }`}
                    >
                      {row.setup.direction} · {row.setup.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-[#CBD5E1]">{row.setup.setupType}</td>
                  <td className="px-3 py-2.5 text-[#8B95A7]">
                    RSI {row.technicals.rsi14?.toFixed(1) ?? "N/A"} · {row.technicals.breakoutState}
                  </td>
                  <td className="px-3 py-2.5">
                    {row.setup.historicalValidation ? (
                      <span>
                        {row.setup.historicalValidation.winRatePct}% (
                        {row.setup.historicalValidation.expectancyR > 0 ? "+" : ""}
                        {row.setup.historicalValidation.expectancyR}R, n=
                        {row.setup.historicalValidation.totalOccurrences})
                      </span>
                    ) : (
                      <span className="text-[#64748B]">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {!["BTC/USDT", "ETH/USDT", "XAU/USD"].includes(row.ticker.symbol) && (
                      <button
                        type="button"
                        onClick={() => handleRemove(row.ticker.symbol)}
                        className="p-1 text-[#64748B] hover:text-[#EF4444]"
                        aria-label={`Remove ${row.ticker.symbol}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Confirmed Setups Section */}
      <div className="rounded-lg border border-[#1E2532] bg-[#0B0E14] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <span>
          Discipline Gate: <strong className="text-[#E6EBF2]">{items.length}</strong> scanned ·{" "}
          <strong className="text-[#10B981]">{confirmedSetups.length}</strong> passed all 12 rules ·{" "}
          <strong className="text-[#F59E0B]">{developingSetups.length}</strong> developing ·{" "}
          <strong className="text-[#8B95A7]">{watchingSetups.length}</strong> NO TRADE
        </span>
        <span className="text-[#8B95A7]">Quality over quantity enforced</span>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#10B981]">
          Confirmed Setups ({confirmedSetups.length})
        </h2>
        {confirmedSetups.length === 0 ? (
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 text-xs text-[#8B95A7]">
            No setups currently pass all 12 confirmation gates. Quality is prioritized over quantity.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {confirmedSetups.map((item) => (
              <TradeSetupCard
                key={item.setup.id}
                setup={item.setup}
                onSaveToJournal={handleSaveToJournal}
              />
            ))}
          </div>
        )}
      </section>

      {/* Developing Setups Section */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#F59E0B]">
          Developing / Awaiting Confirmation ({developingSetups.length})
        </h2>
        {developingSetups.length === 0 ? (
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 text-xs text-[#8B95A7]">
            No developing setups matching current filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {developingSetups.map((item) => (
              <TradeSetupCard
                key={item.setup.id}
                setup={item.setup}
                onSaveToJournal={handleSaveToJournal}
              />
            ))}
          </div>
        )}
      </section>

      {/* Watching / Stand Aside */}
      {watchingSetups.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-[#8B95A7]">
            Watching / NO TRADE ({watchingSetups.length})
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {watchingSetups.map((item) => (
              <TradeSetupCard key={item.setup.id} setup={item.setup} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
