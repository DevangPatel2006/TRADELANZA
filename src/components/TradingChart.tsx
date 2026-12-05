"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import type { OHLCV, TechnicalSnapshot, Timeframe, TradeSetup } from "@/types/trading";

const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "30m", "1h", "4h", "1d"];

interface TradingChartProps {
  symbol: string;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  candles: OHLCV[];
  snapshot: TechnicalSnapshot | null;
  setup: TradeSetup | null;
  source: string;
  isLive: boolean;
}

export function TradingChart({
  symbol,
  timeframe,
  onTimeframeChange,
  candles,
  snapshot,
  setup,
  source,
  isLive,
}: TradingChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const [showEma9, setShowEma9] = useState(true);
  const [showEma20, setShowEma20] = useState(true);
  const [showEma50, setShowEma50] = useState(true);
  const [showEma200, setShowEma200] = useState(false);
  const [showVwap, setShowVwap] = useState(false);
  const [showSR, setShowSR] = useState(true);
  const [showSetupLevels, setShowSetupLevels] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: window.innerWidth < 640 ? 320 : 420,
      layout: {
        background: { type: ColorType.Solid, color: "#0E1219" },
        textColor: "#8B95A7",
        fontFamily: "var(--font-mono), monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#151B26" },
        horzLines: { color: "#151B26" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
      },
      rightPriceScale: {
        borderColor: "#1E2532",
      },
      timeScale: {
        borderColor: "#1E2532",
        timeVisible: true,
        secondsVisible: false,
      },
    });
    chartRef.current = chart;

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#10B981",
      downColor: "#EF4444",
      borderUpColor: "#10B981",
      borderDownColor: "#EF4444",
      wickUpColor: "#10B981",
      wickDownColor: "#EF4444",
    });

    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    // Volume histogram at bottom 18%
    const volSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });
    volSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        value: c.volume,
        color: c.close >= c.open ? "rgba(16, 185, 129, 0.25)" : "rgba(239, 68, 68, 0.25)",
      }))
    );

    // Indicators
    if (snapshot) {
      const addOverlay = (
        key: "ema9" | "ema20" | "ema50" | "ema200" | "vwap",
        color: string,
        title: string,
        enabled: boolean,
        dashed = false
      ) => {
        if (!enabled) return;
        const line = chart.addLineSeries({
          color,
          lineWidth: 1,
          lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid,
          title,
          priceLineVisible: false,
          lastValueVisible: false,
        });
        const data = snapshot.series
          .filter((p) => p[key] !== null)
          .map((p) => ({ time: p.time as Time, value: p[key]! }));
        if (data.length > 0) line.setData(data);
      };

      addOverlay("ema9", "#38BDF8", "EMA9", showEma9);
      addOverlay("ema20", "#F59E0B", "EMA20", showEma20);
      addOverlay("ema50", "#A855F7", "EMA50", showEma50);
      addOverlay("ema200", "#E2E8F0", "EMA200", showEma200);
      addOverlay("vwap", "#06B6D4", "VWAP", showVwap, true);

      // Structure markers (BOS / CHOCH)
      const markers = snapshot.structureEvents
        .filter((ev) => candles.some((c) => c.time === ev.time))
        .map((ev) => ({
          time: ev.time as Time,
          position: (ev.direction === "BULLISH" ? "belowBar" : "aboveBar") as
            | "belowBar"
            | "aboveBar",
          color: ev.direction === "BULLISH" ? "#10B981" : "#EF4444",
          shape: (ev.direction === "BULLISH" ? "arrowUp" : "arrowDown") as
            | "arrowUp"
            | "arrowDown",
          text: ev.type,
        }));
      if (markers.length > 0) {
        candleSeries.setMarkers(markers);
      }

      // Support & Resistance price lines
      if (showSR) {
        for (const sup of snapshot.supportLevels.slice(0, 2)) {
          candleSeries.createPriceLine({
            price: sup.price,
            color: "rgba(16, 185, 129, 0.5)",
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: "SUP",
          });
        }
        for (const res of snapshot.resistanceLevels.slice(0, 2)) {
          candleSeries.createPriceLine({
            price: res.price,
            color: "rgba(239, 68, 68, 0.5)",
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: "RES",
          });
        }
      }
    }

    // Active trade setup Entry / SL / TP lines
    if (showSetupLevels && setup && setup.direction !== "NO_TRADE") {
      if (setup.stopLoss) {
        candleSeries.createPriceLine({
          price: setup.stopLoss,
          color: "#EF4444",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "SL",
        });
      }
      if (setup.tp1) {
        candleSeries.createPriceLine({
          price: setup.tp1,
          color: "#10B981",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "TP1",
        });
      }
      if (setup.tp2) {
        candleSeries.createPriceLine({
          price: setup.tp2,
          color: "#22C55E",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "TP2",
        });
      }
    }

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (el && chartRef.current) {
        chartRef.current.applyOptions({
          width: el.clientWidth,
          height: window.innerWidth < 640 ? 320 : 420,
        });
      }
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, [
    candles,
    snapshot,
    setup,
    showEma9,
    showEma20,
    showEma50,
    showEma200,
    showVwap,
    showSR,
    showSetupLevels,
  ]);

  return (
    <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] overflow-hidden">
      {/* Chart Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b border-[#1E2532]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[#E6EBF2]">{symbol}</span>
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono ${
              isLive
                ? "bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30"
                : "bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/30"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {source}
          </span>
        </div>

        {/* Timeframe Selector */}
        <div className="flex items-center gap-1 overflow-x-auto">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onTimeframeChange(tf)}
              className={`px-2 py-1 rounded text-[11px] font-mono transition-colors min-h-[32px] ${
                timeframe === tf
                  ? "bg-[#1E293B] text-[#E6EBF2] border border-[#334155]"
                  : "text-[#8B95A7] hover:text-[#E6EBF2]"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Indicator Toggles */}
      <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-[#1E2532] bg-[#0B0E14] text-[11px]">
        {[
          { label: "EMA 9", active: showEma9, toggle: () => setShowEma9(!showEma9), color: "#38BDF8" },
          { label: "EMA 20", active: showEma20, toggle: () => setShowEma20(!showEma20), color: "#F59E0B" },
          { label: "EMA 50", active: showEma50, toggle: () => setShowEma50(!showEma50), color: "#A855F7" },
          { label: "EMA 200", active: showEma200, toggle: () => setShowEma200(!showEma200), color: "#E2E8F0" },
          { label: "VWAP", active: showVwap, toggle: () => setShowVwap(!showVwap), color: "#06B6D4" },
          { label: "S/R", active: showSR, toggle: () => setShowSR(!showSR), color: "#10B981" },
          {
            label: "Setup Levels",
            active: showSetupLevels,
            toggle: () => setShowSetupLevels(!showSetupLevels),
            color: "#F59E0B",
          },
        ].map((ind) => (
          <button
            key={ind.label}
            type="button"
            onClick={ind.toggle}
            className={`px-2 py-1 rounded border font-mono text-[10px] transition-colors ${
              ind.active
                ? "border-[#2D3748] bg-[#141923] text-[#E6EBF2]"
                : "border-transparent text-[#64748B] hover:text-[#8B95A7]"
            }`}
          >
            <span
              className="inline-block h-1.5 w-1.5 rounded-full mr-1.5"
              style={{ backgroundColor: ind.active ? ind.color : "#475569" }}
            />
            {ind.label}
          </button>
        ))}

        {/* Live Oscillator Readout */}
        {snapshot && (
          <div className="ml-auto flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#8B95A7] tabular-nums">
            <span>
              RSI(14):{" "}
              <strong className="text-[#E6EBF2]">
                {snapshot.rsi14 !== null ? snapshot.rsi14.toFixed(1) : "N/A"}
              </strong>
            </span>
            <span>
              MACD:{" "}
              <strong
                className={
                  (snapshot.macd?.histogram ?? 0) >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                }
              >
                {snapshot.macd ? snapshot.macd.histogram.toFixed(2) : "N/A"}
              </strong>
            </span>
            <span>
              ATR(14):{" "}
              <strong className="text-[#E6EBF2]">
                {snapshot.atr14 !== null ? snapshot.atr14.toFixed(2) : "N/A"}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Chart Canvas */}
      {candles.length === 0 ? (
        <div className="h-[340px] flex items-center justify-center text-xs text-[#8B95A7] p-6 text-center">
          OHLCV data unavailable from live providers for {symbol} ({timeframe}). Verify network connectivity or switch symbol/timeframe.
        </div>
      ) : (
        <div ref={containerRef} className="w-full" />
      )}
    </div>
  );
}
