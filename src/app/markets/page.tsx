"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { TradingChart } from "@/components/TradingChart";
import type {
  CryptoIntelligenceReport,
  DataFreshnessStatus,
  GoldIntelligenceReport,
  MarketTicker,
  OHLCV,
  TechnicalSnapshot,
  Timeframe,
  TradeSetup,
} from "@/types/trading";

const ASSETS = [
  { symbol: "BTC/USDT", label: "Bitcoin" },
  { symbol: "ETH/USDT", label: "Ethereum" },
  { symbol: "XAU/USD", label: "Gold (XAU)" },
  { symbol: "SOL/USDT", label: "Solana" },
];

export default function MarketsPage() {
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [data, setData] = useState<{
    ticker: MarketTicker;
    candles: OHLCV[];
    source: string;
    freshness: DataFreshnessStatus;
    entrySnapshot: TechnicalSnapshot;
    setup: TradeSetup;
  } | null>(null);
  const [goldMacro, setGoldMacro] = useState<GoldIntelligenceReport | null>(null);
  const [cryptoMacro, setCryptoMacro] = useState<CryptoIntelligenceReport | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMarket = useCallback(async (sym: string, tf: Timeframe, refresh = false) => {
    setLoading(true);
    try {
      const [anaRes, macroRes] = await Promise.all([
        fetch(
          `/api/analyze?symbol=${encodeURIComponent(sym)}&timeframe=${tf}${refresh ? "&refresh=true" : ""}`
        ),
        sym.includes("XAU") ? fetch("/api/gold") : fetch("/api/crypto"),
      ]);
      if (anaRes.ok) setData(await anaRes.json());
      if (macroRes.ok) {
        if (sym.includes("XAU")) {
          setGoldMacro(await macroRes.json());
          setCryptoMacro(null);
        } else {
          setCryptoMacro(await macroRes.json());
          setGoldMacro(null);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMarket(symbol, timeframe);
  }, [symbol, timeframe, loadMarket]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {ASSETS.map((a) => (
            <button
              key={a.symbol}
              type="button"
              onClick={() => setSymbol(a.symbol)}
              className={`px-3.5 py-2 rounded-full text-xs font-medium min-h-[38px] border transition-colors ${
                symbol === a.symbol
                  ? "bg-[#1B2332] text-[#E6EBF2] border-white/[0.15]"
                  : "bg-[#0E1219] text-[#8B95A7] border-white/[0.06] hover:text-[#E6EBF2]"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => loadMarket(symbol, timeframe, true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/[0.08] bg-[#0E1219] text-xs text-[#E6EBF2] min-h-[38px]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Compact Price & Technical Strip */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs tabular-nums">
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-3.5">
            <div className="text-[10px] text-[#64748B]">PRICE ({data.freshness})</div>
            <div className="text-lg font-semibold text-[#E6EBF2] mt-1">
              {data.ticker.price ? `$${data.ticker.price.toLocaleString()}` : "Unavailable"}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-3.5">
            <div className="text-[10px] text-[#64748B]">24H CHANGE</div>
            <div
              className={`text-lg font-semibold mt-1 ${
                data.ticker.change24hPct >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
              }`}
            >
              {data.ticker.change24hPct >= 0 ? "+" : ""}
              {data.ticker.change24hPct}%
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-3.5">
            <div className="text-[10px] text-[#64748B]">RSI(14) / TREND</div>
            <div className="text-sm font-semibold text-[#E6EBF2] mt-1.5">
              {data.entrySnapshot.rsi14?.toFixed(1) ?? "N/A"} · {data.entrySnapshot.emaAlignment}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-3.5">
            <div className="text-[10px] text-[#64748B]">VOLATILITY (ATR)</div>
            <div className="text-sm font-semibold text-[#E6EBF2] mt-1.5">
              {data.entrySnapshot.volatilityRegime} ({data.entrySnapshot.atrPct?.toFixed(2) ?? "N/A"}%)
            </div>
          </div>
        </div>
      )}

      {/* Full-Width TradingView Lightweight Chart */}
      <TradingChart
        symbol={symbol}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        candles={data?.candles ?? []}
        snapshot={data?.entrySnapshot ?? null}
        setup={data?.setup ?? null}
        source={data ? `${data.freshness} · ${data.source}` : "Loading"}
        isLive={data?.freshness === "LIVE"}
      />

      {/* Clean Context Drivers (Gold Macro vs Crypto Derivatives) */}
      {goldMacro && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-4">
            <div className="text-[10px] text-[#64748B]">US DOLLAR INDEX (DXY)</div>
            <div className="text-base font-semibold text-[#E6EBF2] mt-1">
              {goldMacro.dxy.price?.toFixed(2) ?? "Unavailable"}{" "}
              <span className="text-xs text-[#8B95A7]">({goldMacro.usdStrength})</span>
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-4">
            <div className="text-[10px] text-[#64748B]">US 10Y TREASURY YIELD</div>
            <div className="text-base font-semibold text-[#E6EBF2] mt-1">
              {goldMacro.us10y.yieldPct !== null ? `${goldMacro.us10y.yieldPct}%` : "Unavailable"}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-4">
            <div className="text-[10px] text-[#64748B]">30D GOLD/DXY CORRELATION</div>
            <div className="text-base font-semibold text-[#E6EBF2] mt-1">
              {goldMacro.correlations.goldVsDxy30d ?? "N/A"}
            </div>
          </div>
        </div>
      )}

      {cryptoMacro && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-4">
            <div className="text-[10px] text-[#64748B]">BTC DOMINANCE</div>
            <div className="text-base font-semibold text-[#E6EBF2] mt-1">
              {cryptoMacro.globalStats.btcDominancePct?.toFixed(2) ?? "N/A"}%
            </div>
          </div>
          {cryptoMacro.derivatives.slice(0, 2).map((d) => (
            <div key={d.symbol} className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-4">
              <div className="text-[10px] text-[#64748B]">{d.symbol} PERP FUNDING</div>
              <div className="text-base font-semibold text-[#E6EBF2] mt-1">
                {d.fundingRatePct !== null ? `${d.fundingRatePct}%` : "Unavailable"}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
