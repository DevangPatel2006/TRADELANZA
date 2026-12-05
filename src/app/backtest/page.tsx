"use client";

import React, { useEffect, useRef, useState } from "react";
import { ColorType, createChart, type Time } from "lightweight-charts";
import { FlaskConical, Play } from "lucide-react";
import type {
  BacktestConfig,
  BacktestResult,
  BacktestStrategyId,
  Timeframe,
} from "@/types/trading";

export default function BacktestingLabPage() {
  const today = new Date().toISOString().slice(0, 10);
  const sixMonthsAgo = new Date(Date.now() - 180 * 86400_000).toISOString().slice(0, 10);

  const [config, setConfig] = useState<BacktestConfig>({
    symbol: "BTC/USDT",
    strategy: "EMA_PULLBACK",
    timeframe: "1h",
    startDate: sixMonthsAgo,
    endDate: today,
    emaFast: 9,
    emaSlow: 20,
    rsiPeriod: 14,
    rsiOverbought: 70,
    rsiOversold: 30,
    stopLossAtrMult: 1.5,
    takeProfitRR: 3.0,
    feePctPerSide: 0.06,
    slippagePctPerSide: 0.03,
    initialCapital: 10000,
    inSampleSplitPct: 70,
  });

  const [result, setResult] = useState<BacktestResult | null>(null);
  const [source, setSource] = useState("");
  const [running, setRunning] = useState(false);
  const equityChartRef = useRef<HTMLDivElement | null>(null);

  const runSimulation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setRunning(true);
    try {
      const res = await fetch("/api/backtest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (res.ok) {
        const data = (await res.json()) as { result: BacktestResult; source: string };
        setResult(data.result);
        setSource(data.source);
      }
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    const el = equityChartRef.current;
    if (!el || !result || result.equityCurve.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 260,
      layout: {
        background: { type: ColorType.Solid, color: "#0B0E14" },
        textColor: "#8B95A7",
        fontFamily: "var(--font-mono), monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#151B26" },
        horzLines: { color: "#151B26" },
      },
    });

    const line = chart.addAreaSeries({
      lineColor: result.netProfitUsd >= 0 ? "#10B981" : "#EF4444",
      topColor:
        result.netProfitUsd >= 0
          ? "rgba(16, 185, 129, 0.25)"
          : "rgba(239, 68, 68, 0.25)",
      bottomColor: "rgba(9, 11, 15, 0)",
      lineWidth: 2,
    });

    line.setData(
      result.equityCurve.map((pt) => ({
        time: pt.time as Time,
        value: pt.equity,
      }))
    );
    chart.timeScale().fitContent();

    const onResize = () => {
      if (el) chart.applyOptions({ width: el.clientWidth });
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.remove();
    };
  }, [result]);

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b border-[#1E2532] flex items-center gap-2">
        <FlaskConical className="h-5 w-5 text-[#38BDF8]" />
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
            Quantitative Backtesting Lab
          </h1>
          <p className="text-xs text-[#8B95A7]">
            Test strategies on historical OHLCV with causal next-bar execution, realistic fees & slippage, and In-Sample vs Out-of-Sample validation.
          </p>
        </div>
      </div>

      {/* Config Form */}
      <form
        onSubmit={runSimulation}
        className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-3"
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
          <div>
            <label className="text-[10px] text-[#8B95A7]">Asset</label>
            <select
              value={config.symbol}
              onChange={(e) => setConfig({ ...config, symbol: e.target.value })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            >
              <option value="BTC/USDT">BTC/USDT</option>
              <option value="ETH/USDT">ETH/USDT</option>
              <option value="XAU/USD">XAU/USD</option>
              <option value="SOL/USDT">SOL/USDT</option>
              <option value="BNB/USDT">BNB/USDT</option>
            </select>
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">Strategy</label>
            <select
              value={config.strategy}
              onChange={(e) =>
                setConfig({ ...config, strategy: e.target.value as BacktestStrategyId })
              }
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            >
              <option value="EMA_PULLBACK">EMA Pullback</option>
              <option value="EMA_CROSSOVER">EMA Crossover</option>
              <option value="BREAKOUT_RETEST">Breakout &amp; Retest</option>
              <option value="RSI_DIVERGENCE">RSI Mean Reversion</option>
              <option value="MTF_STRUCTURE">Trend Structure</option>
            </select>
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">Timeframe</label>
            <select
              value={config.timeframe}
              onChange={(e) => setConfig({ ...config, timeframe: e.target.value as Timeframe })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            >
              {["15m", "30m", "1h", "4h", "1d"].map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">Start Date</label>
            <input
              type="date"
              value={config.startDate}
              onChange={(e) => setConfig({ ...config, startDate: e.target.value })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            />
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">End Date</label>
            <input
              type="date"
              value={config.endDate}
              onChange={(e) => setConfig({ ...config, endDate: e.target.value })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            />
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">Capital ($)</label>
            <input
              type="number"
              value={config.initialCapital}
              onChange={(e) => setConfig({ ...config, initialCapital: Number(e.target.value) })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            />
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">EMA Fast / Slow</label>
            <div className="flex gap-1 mt-1">
              <input
                type="number"
                value={config.emaFast}
                onChange={(e) => setConfig({ ...config, emaFast: Number(e.target.value) })}
                className="w-1/2 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
              />
              <input
                type="number"
                value={config.emaSlow}
                onChange={(e) => setConfig({ ...config, emaSlow: Number(e.target.value) })}
                className="w-1/2 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">Stop ATR Mult</label>
            <input
              type="number"
              step="0.1"
              value={config.stopLossAtrMult}
              onChange={(e) => setConfig({ ...config, stopLossAtrMult: Number(e.target.value) })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            />
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">Target R:R</label>
            <input
              type="number"
              step="0.1"
              value={config.takeProfitRR}
              onChange={(e) => setConfig({ ...config, takeProfitRR: Number(e.target.value) })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            />
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">Fee % / Side</label>
            <input
              type="number"
              step="0.01"
              value={config.feePctPerSide}
              onChange={(e) => setConfig({ ...config, feePctPerSide: Number(e.target.value) })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            />
          </div>

          <div>
            <label className="text-[10px] text-[#8B95A7]">Slippage % / Side</label>
            <input
              type="number"
              step="0.01"
              value={config.slippagePctPerSide}
              onChange={(e) => setConfig({ ...config, slippagePctPerSide: Number(e.target.value) })}
              className="w-full mt-1 px-2 py-2 rounded border border-[#1E2532] bg-[#0B0E14] text-[#E6EBF2]"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={running}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border border-[#10B981]/40 bg-[#10B981]/15 text-xs font-semibold text-[#10B981] min-h-[38px]"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? "Running..." : "Run Backtest"}
            </button>
          </div>
        </div>
      </form>

      {/* Results */}
      {result && (
        <div className="space-y-4">
          {result.warning && (
            <div className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3 text-xs text-[#FCD34D]">
              {result.warning}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 font-mono tabular-nums">
            <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
              <div className="text-[10px] text-[#8B95A7]">Net Profit / Return</div>
              <div
                className={`text-base font-semibold mt-1 ${
                  result.netProfitUsd >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                }`}
              >
                {result.netProfitUsd >= 0 ? "+" : ""}${result.netProfitUsd} ({result.totalReturnPct}%)
              </div>
            </div>
            <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
              <div className="text-[10px] text-[#8B95A7]">Win Rate (IS / OOS)</div>
              <div className="text-sm font-semibold text-[#E6EBF2] mt-1">
                {result.winRatePct}% ({result.inSampleWinRatePct ?? "N/A"}% /{" "}
                {result.outOfSampleWinRatePct ?? "N/A"}%)
              </div>
            </div>
            <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
              <div className="text-[10px] text-[#8B95A7]">Trades (W/L)</div>
              <div className="text-base font-semibold text-[#E6EBF2] mt-1">
                {result.totalTrades} ({result.wins}/{result.losses})
              </div>
            </div>
            <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
              <div className="text-[10px] text-[#8B95A7]">Profit Factor / Exp</div>
              <div className="text-base font-semibold text-[#E6EBF2] mt-1">
                {result.profitFactor} · {result.expectancyR}R
              </div>
            </div>
            <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
              <div className="text-[10px] text-[#8B95A7]">Max Drawdown</div>
              <div className="text-base font-semibold text-[#EF4444] mt-1">
                {result.maxDrawdownPct}%
              </div>
            </div>
            <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
              <div className="text-[10px] text-[#8B95A7]">Sharpe / Avg Hold</div>
              <div className="text-base font-semibold text-[#E6EBF2] mt-1">
                {result.sharpeApprox} · {Math.round(result.avgHoldingMinutes)}m
              </div>
            </div>
          </div>

          {/* Long vs Short Performance + Monthly Performance */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5 space-y-2.5 text-xs font-mono tabular-nums">
              <div className="font-sans font-semibold text-[#E6EBF2]">
                Long vs Short Performance
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded border border-[#10B981]/30 bg-[#10B981]/5 p-2.5">
                  <div className="text-[#10B981] font-semibold">LONG ({result.longStats.trades})</div>
                  <div className="text-[#E6EBF2] mt-1">Win Rate: {result.longStats.winRatePct}%</div>
                  <div className="text-[#8B95A7]">Net: ${result.longStats.netProfitUsd}</div>
                  <div className="text-[#8B95A7]">Avg R: {result.longStats.avgR}R</div>
                </div>
                <div className="rounded border border-[#EF4444]/30 bg-[#EF4444]/5 p-2.5">
                  <div className="text-[#EF4444] font-semibold">SHORT ({result.shortStats.trades})</div>
                  <div className="text-[#E6EBF2] mt-1">Win Rate: {result.shortStats.winRatePct}%</div>
                  <div className="text-[#8B95A7]">Net: ${result.shortStats.netProfitUsd}</div>
                  <div className="text-[#8B95A7]">Avg R: {result.shortStats.avgR}R</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5 space-y-2 text-xs font-mono tabular-nums">
              <div className="font-sans font-semibold text-[#E6EBF2]">Monthly Performance</div>
              {result.monthlyPerformance.length === 0 ? (
                <div className="text-[#64748B]">No closed monthly data.</div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {result.monthlyPerformance.map((m) => (
                    <div key={m.month} className="rounded border border-[#1E2532] bg-[#0B0E14] p-2">
                      <div className="text-[#8B95A7] text-[10px]">{m.month}</div>
                      <div
                        className={`font-semibold ${
                          m.netProfitUsd >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                        }`}
                      >
                        {m.netProfitUsd >= 0 ? "+" : ""}${m.netProfitUsd} ({m.returnPct}%)
                      </div>
                      <div className="text-[10px] text-[#64748B]">
                        {m.trades} trades · {m.winRatePct}% WR
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Equity Curve */}
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3">
            <div className="flex justify-between text-xs mb-2 text-[#8B95A7]">
              <span>Equity Curve ({source})</span>
              <span className="font-mono text-[11px]">
                {result.actualDateRange.start.slice(0, 10)} →{" "}
                {result.actualDateRange.end.slice(0, 10)}
              </span>
            </div>
            {result.equityCurve.length > 0 ? (
              <div ref={equityChartRef} className="w-full" />
            ) : (
              <div className="h-40 flex items-center justify-center text-xs text-[#64748B]">
                No executed trades in selected range.
              </div>
            )}
          </div>

          {/* Recent Simulated Trades */}
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] overflow-x-auto">
            <table className="w-full text-left text-xs font-mono tabular-nums">
              <thead className="border-b border-[#1E2532] bg-[#0B0E14] text-[10px] uppercase text-[#8B95A7]">
                <tr>
                  <th className="px-3 py-2">Entry Time</th>
                  <th className="px-3 py-2">Split</th>
                  <th className="px-3 py-2">Dir</th>
                  <th className="px-3 py-2">Entry → Exit</th>
                  <th className="px-3 py-2">P&amp;L ($)</th>
                  <th className="px-3 py-2">R</th>
                  <th className="px-3 py-2">Bars</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2532]">
                {result.trades.slice(-40).reverse().map((t, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 text-[#8B95A7]">
                      {new Date(t.entryTime * 1000).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-[10px]">{t.sampleSplit}</td>
                    <td
                      className={`px-3 py-2 ${
                        t.direction === "LONG" ? "text-[#10B981]" : "text-[#EF4444]"
                      }`}
                    >
                      {t.direction}
                    </td>
                    <td className="px-3 py-2">
                      {t.entryPrice} → {t.exitPrice}
                    </td>
                    <td
                      className={`px-3 py-2 ${
                        t.pnlUsd >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                      }`}
                    >
                      {t.pnlUsd >= 0 ? "+" : ""}${t.pnlUsd}
                    </td>
                    <td className="px-3 py-2">{t.rMultiple}R</td>
                    <td className="px-3 py-2">{t.barsHeld}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
