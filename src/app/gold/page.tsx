"use client";

import React, { useEffect, useState } from "react";
import { Calendar, ExternalLink, ShieldAlert } from "lucide-react";
import { MarketBiasCard } from "@/components/BiasAndSetupCards";
import type { GoldIntelligenceReport } from "@/types/trading";

export default function GoldIntelligencePage() {
  const [report, setReport] = useState<GoldIntelligenceReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/gold")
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
        Unable to load Gold Intelligence report right now.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b border-[#1E2532] flex items-center gap-2">
        <ShieldAlert className="h-5 w-5 text-[#F59E0B]" />
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
            Gold (XAU/USD) Macro & Intelligence Module
          </h1>
          <p className="text-xs text-[#8B95A7]">
            Live XAU/USD, US Dollar Index (DXY), Treasury yields, empirical 30-day correlations, FOMC/CPI/PCE/NFP calendar, and central bank & geopolitical catalysts.
          </p>
        </div>
      </div>

      {/* Macro Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
          <div className="text-[11px] text-[#8B95A7]">XAU/USD Gold</div>
          <div className="text-xl font-mono font-semibold text-[#E6EBF2] mt-1 tabular-nums">
            {report.ticker.price ? `$${report.ticker.price.toLocaleString()}` : "Unavailable"}
          </div>
          <div className="text-xs font-mono text-[#8B95A7] mt-1">
            24h: {report.ticker.change24hPct >= 0 ? "+" : ""}
            {report.ticker.change24hPct}% · Volat {report.ticker.volatilityPct}%
          </div>
        </div>

        <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
          <div className="text-[11px] text-[#8B95A7]">US Dollar Index (DXY)</div>
          <div className="text-xl font-mono font-semibold text-[#E6EBF2] mt-1 tabular-nums">
            {report.dxy.available && report.dxy.price ? report.dxy.price.toFixed(2) : "Unavailable"}
          </div>
          <div className="text-xs text-[#8B95A7] mt-1">
            Strength: <strong className="text-[#E6EBF2]">{report.usdStrength}</strong>
          </div>
        </div>

        <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
          <div className="text-[11px] text-[#8B95A7]">US 10Y Treasury Yield</div>
          <div className="text-xl font-mono font-semibold text-[#E6EBF2] mt-1 tabular-nums">
            {report.us10y.available && report.us10y.yieldPct !== null
              ? `${report.us10y.yieldPct}%`
              : "Unavailable"}
          </div>
          <div className="text-xs text-[#8B95A7] mt-1 truncate">{report.rateEnvironment}</div>
        </div>

        <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-3.5">
          <div className="text-[11px] text-[#8B95A7]">Observed 30d Correlations</div>
          <div className="text-sm font-mono font-semibold text-[#E6EBF2] mt-1 tabular-nums">
            Gold/DXY: {report.correlations.goldVsDxy30d ?? "N/A"} · Gold/10Y:{" "}
            {report.correlations.goldVsYield30d ?? "N/A"}
          </div>
          <div className="text-[11px] text-[#8B95A7] mt-1">
            {report.correlations.interpretation}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7">
          <MarketBiasCard report={report.bias} />
        </div>

        <div className="xl:col-span-5 space-y-4">
          {/* Upcoming High-Impact Macro Calendar */}
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#E6EBF2]">
              <Calendar className="h-4 w-4 text-[#F59E0B]" />
              Upcoming High-Impact Macro Events
            </div>
            <div className="space-y-2">
              {report.upcomingMacroEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded border border-[#1E2532] bg-[#0B0E14] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#E6EBF2]">{ev.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/30 text-[10px] font-mono">
                      {ev.impact}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-[#38BDF8]">
                    {new Date(ev.date).toUTCString()}
                  </div>
                  <p className="text-[11px] text-[#8B95A7]">{ev.notes}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Gold & Macro News */}
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-2.5">
            <div className="text-xs font-semibold text-[#E6EBF2]">
              Gold, Fed & Geopolitical News
            </div>
            {report.goldNews.length === 0 ? (
              <p className="text-xs text-[#8B95A7]">No Gold-specific news archived yet.</p>
            ) : (
              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {report.goldNews.map((n) => (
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
