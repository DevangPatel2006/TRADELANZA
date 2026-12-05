"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, Plus, Trash2 } from "lucide-react";
import type { JournalAnalytics, JournalEntry, MarketRegime, Timeframe } from "@/types/trading";

export default function TradingJournalPage() {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [analytics, setAnalytics] = useState<JournalAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [closePrice, setClosePrice] = useState("");

  // Form state
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [direction, setDirection] = useState<"LONG" | "SHORT">("LONG");
  const [timeframe, setTimeframe] = useState<Timeframe>("15m");
  const [strategy, setStrategy] = useState("EMA Retest");
  const [marketCondition, setMarketCondition] = useState<MarketRegime>("BULLISH");
  const [entryPrice, setEntryPrice] = useState("");
  const [exitPrice, setExitPrice] = useState("");
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [positionSizeUsd, setPositionSizeUsd] = useState("1000");
  const [notes, setNotes] = useState("");
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);

  const loadJournal = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/journal");
      if (res.ok) {
        const data = (await res.json()) as {
          entries: JournalEntry[];
          analytics: JournalAnalytics;
        };
        setEntries(data.entries);
        setAnalytics(data.analytics);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadJournal();
  }, [loadJournal]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || file.size > 1_500_000) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setScreenshotDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryPrice) return;
    const isClosed = exitPrice.trim().length > 0;
    const res = await fetch("/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol,
        direction,
        source: "MANUAL",
        status: isClosed ? "CLOSED" : "TAKEN",
        timeframe,
        strategy,
        marketCondition,
        entryPrice: Number(entryPrice),
        exitPrice: isClosed ? Number(exitPrice) : null,
        stopLoss: stopLoss ? Number(stopLoss) : null,
        takeProfit: takeProfit ? Number(takeProfit) : null,
        positionSizeUsd: Number(positionSizeUsd || 1000),
        notes,
        screenshotDataUrl,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        entries: JournalEntry[];
        analytics: JournalAnalytics;
      };
      setEntries(data.entries);
      setAnalytics(data.analytics);
      setEntryPrice("");
      setExitPrice("");
      setStopLoss("");
      setTakeProfit("");
      setNotes("");
      setScreenshotDataUrl(null);
    }
  };

  const handleCloseTrade = async (id: string) => {
    if (!closePrice) return;
    const res = await fetch("/api/journal", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, exitPrice: Number(closePrice) }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        entries: JournalEntry[];
        analytics: JournalAnalytics;
      };
      setEntries(data.entries);
      setAnalytics(data.analytics);
      setClosingId(null);
      setClosePrice("");
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/journal?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as {
        entries: JournalEntry[];
        analytics: JournalAnalytics;
      };
      setEntries(data.entries);
      setAnalytics(data.analytics);
    }
  };

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b border-[#1E2532] flex items-center gap-2">
        <BookOpen className="h-5 w-5 text-[#10B981]" />
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
            Personal Trading Journal & AI Attribution
          </h1>
          <p className="text-xs text-[#8B95A7]">
            Log manual trades or save AI recommendations, track R-multiples, drawdown, and compare AI signals vs discretionary execution.
          </p>
        </div>
      </div>

      {/* Analytics Overview */}
      {analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 font-mono tabular-nums">
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
            <div className="text-[10px] text-[#8B95A7]">Total / Closed</div>
            <div className="text-base font-semibold text-[#E6EBF2] mt-1">
              {analytics.totalTrades} / {analytics.closedTrades}
            </div>
          </div>
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
            <div className="text-[10px] text-[#8B95A7]">Win Rate</div>
            <div className="text-base font-semibold text-[#E6EBF2] mt-1">
              {analytics.winRatePct}% ({analytics.winningTrades}W/{analytics.losingTrades}L)
            </div>
          </div>
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
            <div className="text-[10px] text-[#8B95A7]">Net P&amp;L</div>
            <div
              className={`text-base font-semibold mt-1 ${
                analytics.netPnlUsd >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
              }`}
            >
              {analytics.netPnlUsd >= 0 ? "+" : ""}${analytics.netPnlUsd.toFixed(2)}
            </div>
          </div>
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
            <div className="text-[10px] text-[#8B95A7]">Avg R / PF</div>
            <div className="text-base font-semibold text-[#E6EBF2] mt-1">
              {analytics.avgRR}R · {analytics.profitFactor}
            </div>
          </div>
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
            <div className="text-[10px] text-[#8B95A7]">Max Drawdown</div>
            <div className="text-base font-semibold text-[#EF4444] mt-1">
              -${analytics.maxDrawdownUsd.toFixed(2)}
            </div>
          </div>
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
            <div className="text-[10px] text-[#8B95A7]">Best Asset / TF</div>
            <div className="text-xs font-semibold text-[#E6EBF2] mt-1 truncate">
              {analytics.bestAsset ?? "N/A"} · {analytics.bestTimeframe ?? "N/A"}
            </div>
          </div>
        </div>
      )}

      {/* AI vs Manual Comparison */}
      {analytics && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
            <div className="text-[#8B95A7] text-[11px]">AI-Recommended Setups Performance</div>
            <div className="text-sm text-[#E6EBF2] mt-1">
              {analytics.aiVsManual.aiTrades} closed · Win Rate {analytics.aiVsManual.aiWinRatePct}% · Net{" "}
              <span
                className={
                  analytics.aiVsManual.aiNetPnlUsd >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                }
              >
                ${analytics.aiVsManual.aiNetPnlUsd}
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
            <div className="text-[#8B95A7] text-[11px]">Manual Trades Performance</div>
            <div className="text-sm text-[#E6EBF2] mt-1">
              {analytics.aiVsManual.manualTrades} closed · Win Rate{" "}
              {analytics.aiVsManual.manualWinRatePct}% · Net{" "}
              <span
                className={
                  analytics.aiVsManual.manualNetPnlUsd >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                }
              >
                ${analytics.aiVsManual.manualNetPnlUsd}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Record New Trade Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-3"
      >
        <div className="text-xs font-semibold text-[#E6EBF2]">Record Trade</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="Symbol"
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            required
          />
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as "LONG" | "SHORT")}
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          >
            <option value="LONG">LONG</option>
            <option value="SHORT">SHORT</option>
          </select>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value as Timeframe)}
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          >
            {["1m", "5m", "15m", "30m", "1h", "4h", "1d"].map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>
          <input
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            placeholder="Strategy"
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          />
          <select
            value={marketCondition}
            onChange={(e) => setMarketCondition(e.target.value as MarketRegime)}
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          >
            <option value="BULLISH">BULLISH</option>
            <option value="BEARISH">BEARISH</option>
            <option value="SIDEWAYS">SIDEWAYS</option>
            <option value="HIGH_VOLATILITY">HIGH VOLATILITY</option>
            <option value="UNCERTAIN">UNCERTAIN</option>
          </select>
          <input
            type="number"
            step="any"
            value={positionSizeUsd}
            onChange={(e) => setPositionSizeUsd(e.target.value)}
            placeholder="Size ($)"
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          />
          <input
            type="number"
            step="any"
            value={entryPrice}
            onChange={(e) => setEntryPrice(e.target.value)}
            placeholder="Entry Price *"
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            required
          />
          <input
            type="number"
            step="any"
            value={exitPrice}
            onChange={(e) => setExitPrice(e.target.value)}
            placeholder="Exit Price (optional)"
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          />
          <input
            type="number"
            step="any"
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            placeholder="Stop Loss"
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          />
          <input
            type="number"
            step="any"
            value={takeProfit}
            onChange={(e) => setTakeProfit(e.target.value)}
            placeholder="Take Profit"
            className="px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          />
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Trade notes..."
            className="col-span-2 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-[11px] text-[#8B95A7] cursor-pointer">
            Screenshot (optional, &lt;1.5MB):{" "}
            <input type="file" accept="image/*" onChange={handleFileUpload} className="ml-2 text-xs" />
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#10B981]/40 bg-[#10B981]/15 text-xs font-medium text-[#10B981] min-h-[38px]"
          >
            <Plus className="h-3.5 w-3.5" /> Log Trade
          </button>
        </div>
      </form>

      {/* Trade History List */}
      <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] overflow-x-auto">
        <table className="w-full text-left text-xs font-mono tabular-nums">
          <thead className="border-b border-[#1E2532] bg-[#0B0E14] text-[10px] uppercase text-[#8B95A7]">
            <tr>
              <th className="px-3 py-2.5">Asset / Dir</th>
              <th className="px-3 py-2.5">Source</th>
              <th className="px-3 py-2.5">Entry → Exit</th>
              <th className="px-3 py-2.5">Size</th>
              <th className="px-3 py-2.5">P&amp;L / R</th>
              <th className="px-3 py-2.5">Notes</th>
              <th className="px-3 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2532]">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-[#8B95A7]">
                  Loading trading journal...
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-[#8B95A7]">
                  No trades logged yet. Record a manual trade above or save an AI setup from the Dashboard/Scanner.
                </td>
              </tr>
            ) : (
              entries.map((e) => (
                <tr key={e.id} className="hover:bg-[#141923]">
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-[#E6EBF2]">{e.symbol}</span>{" "}
                    <span
                      className={e.direction === "LONG" ? "text-[#10B981]" : "text-[#EF4444]"}
                    >
                      {e.direction}
                    </span>
                    <div className="text-[10px] text-[#64748B]">
                      {e.timeframe} · {e.strategy}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-[#8B95A7]">
                    {e.source === "AI_RECOMMENDED" ? "AI Setup" : "Manual"}
                    <div className="text-[10px]">{e.status}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    {e.entryPrice} → {e.exitPrice ?? "OPEN"}
                  </td>
                  <td className="px-3 py-2.5">${e.positionSizeUsd}</td>
                  <td className="px-3 py-2.5">
                    {e.pnlUsd !== null ? (
                      <span className={e.pnlUsd >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}>
                        {e.pnlUsd >= 0 ? "+" : ""}${e.pnlUsd} ({e.pnlPct}%)
                        {e.rMultiple !== null ? ` · ${e.rMultiple}R` : ""}
                      </span>
                    ) : (
                      <span className="text-[#F59E0B]">Open</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-[#8B95A7] max-w-[220px] truncate">{e.notes}</td>
                  <td className="px-3 py-2.5 text-right space-x-2">
                    {e.status !== "CLOSED" &&
                      (closingId === e.id ? (
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            step="any"
                            value={closePrice}
                            onChange={(ev) => setClosePrice(ev.target.value)}
                            placeholder="Exit $"
                            className="w-20 px-1.5 py-1 rounded border border-[#1E2532] bg-[#0B0E14] text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleCloseTrade(e.id)}
                            className="px-2 py-1 rounded bg-[#10B981]/20 text-[#10B981] text-[10px]"
                          >
                            Save
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setClosingId(e.id)}
                          className="px-2 py-1 rounded border border-[#263042] text-[10px] text-[#E6EBF2]"
                        >
                          Close
                        </button>
                      ))}
                    <button
                      type="button"
                      onClick={() => handleDelete(e.id)}
                      className="p-1 text-[#64748B] hover:text-[#EF4444]"
                      aria-label="Delete journal entry"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
