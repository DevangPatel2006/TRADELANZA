"use client";

import React, { useEffect, useState } from "react";
import { Coins, ExternalLink } from "lucide-react";
import { MarketBiasCard } from "@/components/BiasAndSetupCards";
import type { CryptoIntelligenceReport } from "@/types/trading";

function formatUsdCompact(v: number | null): string {
  if (v === null) return "Unavailable";
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  return `$${v.toLocaleString()}`;
}

export default function CryptoIntelligencePage() {
  const [report, setReport] = useState<CryptoIntelligenceReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/crypto")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setReport(d))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-lg border border-[#1E2532] bg-[#0E1219] animate-pulse" />
        <div className="h-64 rounded-lg border border-[#1E2532] bg-[#0E1219] animate-pulse" />
      </div>
    );
  }

  if (!report) {
    return (
      <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-6 text-xs text-[#8B95A7]">
        Unable to load Crypto Intelligence report right now.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b border-[#1E2532] flex items-center gap-2">
        <Coins className="h-5 w-5 text-[#10B981]" />
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
            Crypto Intelligence Module
          </h1>
          <p className="text-xs text-[#8B95A7]">
            Global market cap, BTC dominance, perpetual funding & open interest (where exposed), separate BTC & ETH intelligence reports, and ETF/regulatory news.
          </p>
        </div>
      </div>

      {/* Global Crypto Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
          <div className="text-[11px] text-[#8B95A7]">Total Crypto Market Cap</div>
          <div className="text-lg font-mono font-semibold text-[#E6EBF2] mt-1 tabular-nums">
            {formatUsdCompact(report.globalStats.totalMarketCapUsd)}
          </div>
          <div className="text-[10px] font-mono text-[#8B95A7] mt-1">
            {report.globalStats.marketCapChange24hPct !== null
              ? `24h: ${report.globalStats.marketCapChange24hPct.toFixed(2)}%`
              : report.globalStats.source}
          </div>
        </div>

        <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
          <div className="text-[11px] text-[#8B95A7]">Global 24h Volume</div>
          <div className="text-lg font-mono font-semibold text-[#E6EBF2] mt-1 tabular-nums">
            {formatUsdCompact(report.globalStats.totalVolume24hUsd)}
          </div>
          <div className="text-[10px] text-[#8B95A7] mt-1">{report.globalStats.source}</div>
        </div>

        <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
          <div className="text-[11px] text-[#8B95A7]">BTC Dominance</div>
          <div className="text-lg font-mono font-semibold text-[#E6EBF2] mt-1 tabular-nums">
            {report.globalStats.btcDominancePct !== null
              ? `${report.globalStats.btcDominancePct.toFixed(2)}%`
              : "Unavailable"}
          </div>
          <div className="text-[10px] text-[#8B95A7] mt-1">
            ETH Dom:{" "}
            {report.globalStats.ethDominancePct !== null
              ? `${report.globalStats.ethDominancePct.toFixed(2)}%`
              : "N/A"}
          </div>
        </div>

        <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
          <div className="text-[11px] text-[#8B95A7]">Major Altcoins</div>
          <div className="space-y-1 mt-1 font-mono text-xs tabular-nums">
            {report.altcoinTickers.map((t) => (
              <div key={t.symbol} className="flex justify-between">
                <span className="text-[#CBD5E1]">{t.symbol.split("/")[0]}</span>
                <span className={t.change24hPct >= 0 ? "text-[#10B981]" : "text-[#EF4444]"}>
                  {t.price ? `$${t.price.toFixed(2)}` : "N/A"} ({t.change24hPct >= 0 ? "+" : ""}
                  {t.change24hPct}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Derivatives Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {report.derivatives.map((d) => (
          <div
            key={d.symbol}
            className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5 font-mono text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#E6EBF2]">{d.symbol} Perpetuals</span>
              <span className="text-[10px] text-[#8B95A7]">
                {d.available ? "Live" : "Unavailable"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-2 tabular-nums">
              <div>
                <div className="text-[10px] text-[#8B95A7]">Funding Rate</div>
                <div className="text-[#E6EBF2]">
                  {d.fundingRatePct !== null ? `${d.fundingRatePct}%` : "N/A"}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#8B95A7]">Open Interest</div>
                <div className="text-[#E6EBF2]">{formatUsdCompact(d.openInterestUsd)}</div>
              </div>
            </div>
            <div className="text-[10px] text-[#64748B] mt-1.5">{d.note}</div>
          </div>
        ))}
      </div>

      {/* Separate BTC & ETH Reports */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <MarketBiasCard report={report.btcBias} />
        <MarketBiasCard report={report.ethBias} />
      </div>

      {/* Crypto News */}
      <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-2.5">
        <div className="text-xs font-semibold text-[#E6EBF2]">
          Crypto, ETF & Regulatory News
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {report.cryptoNews.map((n) => (
            <div key={n.id} className="rounded border border-[#1E2532] bg-[#0B0E14] p-2.5 text-xs">
              <a
                href={n.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#E6EBF2] hover:text-[#38BDF8] inline-flex items-start gap-1"
              >
                <span>{n.title}</span>
                <ExternalLink className="h-3 w-3 shrink-0 mt-0.5" />
              </a>
              <div className="text-[10px] font-mono text-[#8B95A7] mt-1">
                {n.source} · {n.sentiment} ({n.importanceScore}/100)
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
