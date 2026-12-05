"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bookmark, Plus, Trash2 } from "lucide-react";
import type { MarketBiasReport, MarketTicker, TradeSetup } from "@/types/trading";

export default function WatchlistPage() {
  const [items, setItems] = useState<
    { ticker: MarketTicker; biasReport: MarketBiasReport; setup: TradeSetup }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [newSymbol, setNewSymbol] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/scanner?timeframe=15m");
      if (res.ok) {
        const d = await res.json();
        setItems(d.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSymbol.trim()) return;
    await fetch("/api/scanner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol: newSymbol.trim().toUpperCase() }),
    });
    setNewSymbol("");
    load();
  };

  const handleRemove = async (sym: string) => {
    await fetch(`/api/scanner?symbol=${encodeURIComponent(sym)}`, { method: "DELETE" });
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E2532]">
        <div className="flex items-center gap-2">
          <Bookmark className="h-5 w-5 text-[#10B981]" />
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">Watchlist</h1>
            <p className="text-xs text-[#8B95A7]">
              Manage monitored crypto & gold instruments with real-time freshness status and quick setup inspection.
            </p>
          </div>
        </div>

        <form onSubmit={handleAdd} className="flex items-center gap-2">
          <input
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value)}
            placeholder="Add pair (e.g. LINK/USDT)"
            className="px-3 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] text-xs text-[#E6EBF2] min-h-[36px]"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#10B981]/40 bg-[#10B981]/15 text-xs text-[#10B981] min-h-[36px]"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {loading ? (
          <div className="h-32 rounded-lg border border-[#1E2532] bg-[#0E1219] animate-pulse" />
        ) : (
          items.map(({ ticker, biasReport, setup }) => (
            <div
              key={ticker.symbol}
              className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-[#E6EBF2]">{ticker.symbol}</div>
                  <div className="text-[11px] text-[#8B95A7]">
                    {ticker.freshness} · {ticker.source}
                  </div>
                </div>
                {!["BTC/USDT", "ETH/USDT", "XAU/USD"].includes(ticker.symbol) && (
                  <button
                    type="button"
                    onClick={() => handleRemove(ticker.symbol)}
                    className="p-1.5 text-[#64748B] hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-baseline justify-between font-mono tabular-nums">
                <span className="text-lg font-semibold text-[#E6EBF2]">
                  {ticker.price ? `$${ticker.price.toLocaleString()}` : "Unavailable"}
                </span>
                <span
                  className={`text-xs ${
                    ticker.change24hPct >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                  }`}
                >
                  {ticker.change24hPct >= 0 ? "+" : ""}
                  {ticker.change24hPct}%
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-[#8B95A7] border-t border-[#1E2532] pt-2">
                <span>
                  Bias: <strong className="text-[#E6EBF2]">{biasReport.overallBias}</strong>
                </span>
                <span>
                  Setup: <strong className="text-[#E6EBF2]">{setup.direction}</strong>
                </span>
              </div>

              <div className="flex gap-2 pt-1">
                <Link
                  href={`/trade?symbol=${encodeURIComponent(ticker.symbol)}`}
                  className="flex-1 text-center py-1.5 rounded border border-[#263042] bg-[#141923] text-[11px] text-[#E6EBF2]"
                >
                  Trade Details
                </Link>
                <Link
                  href="/markets"
                  className="flex-1 text-center py-1.5 rounded border border-[#1E2532] bg-[#0B0E14] text-[11px] text-[#8B95A7]"
                >
                  Chart
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
