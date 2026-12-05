"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Calendar, ChevronDown, ChevronUp, Clock, ExternalLink, RefreshCw, Search } from "lucide-react";
import type { MacroEvent, NewsArticle, NewsTag, SentimentLabel } from "@/types/trading";

const QUICK_FILTERS: { label: string; tag: NewsTag | "ALL"; sentiment?: SentimentLabel }[] = [
  { label: "All Live", tag: "ALL" },
  { label: "BTC", tag: "BTC" },
  { label: "ETH", tag: "ETH" },
  { label: "Gold", tag: "GOLD" },
  { label: "Fed & Rates", tag: "FED" },
  { label: "Inflation", tag: "inflation" },
  { label: "Geopolitical", tag: "geopolitical" },
];

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function LiveNewsPage() {
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [events, setEvents] = useState<MacroEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [tag, setTag] = useState<NewsTag | "ALL">("ALL");
  const [sentiment, setSentiment] = useState<SentimentLabel | "ALL">("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showCalendar, setShowCalendar] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadNews = useCallback(
    async (refresh = false) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          search: debounced,
          tag,
          sentiment,
          sort: "newest",
        });
        if (refresh) params.set("refresh", "true");
        const [nRes, cRes] = await Promise.all([
          fetch(`/api/news?${params.toString()}`),
          fetch("/api/calendar"),
        ]);
        if (nRes.ok) {
          const d = await nRes.json();
          setArticles(d.articles ?? []);
        }
        if (cRes.ok) {
          const c = await cRes.json();
          setEvents((c.events ?? []).filter((e: MacroEvent) => e.impact === "HIGH").slice(0, 6));
        }
      } finally {
        setLoading(false);
      }
    },
    [debounced, tag, sentiment]
  );

  useEffect(() => {
    loadNews(false);
    // Auto-refresh live news every 60s
    const interval = setInterval(() => loadNews(true), 60_000);
    return () => clearInterval(interval);
  }, [loadNews]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse" />
            <h1 className="text-lg sm:text-xl font-semibold text-[#E6EBF2]">Live Market News</h1>
          </div>
          <p className="text-xs text-[#8B95A7] mt-0.5">
            Real-time streams only (Finnhub, Decrypt, Cointelegraph, CNBC, MarketWatch, Federal Reserve, FXStreet). Delayed feeds excluded.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCalendar(!showCalendar)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-white/[0.08] bg-[#0E1219] text-xs text-[#E6EBF2] min-h-[38px]"
          >
            <Calendar className="h-3.5 w-3.5 text-[#F59E0B]" />
            Macro Events ({events.length})
          </button>

          <button
            type="button"
            onClick={() => loadNews(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/[0.08] bg-[#0E1219] text-xs text-[#E6EBF2] min-h-[38px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Collapsible Macro Calendar Strip */}
      {showCalendar && events.length > 0 && (
        <div className="rounded-2xl border border-white/[0.07] bg-[#0E1219] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {events.map((ev) => (
            <div key={ev.id} className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-3 text-xs">
              <div className="flex justify-between gap-2">
                <span className="font-medium text-[#E6EBF2]">{ev.title}</span>
                <span className="text-[10px] font-mono text-[#EF4444]">{ev.country}</span>
              </div>
              <div className="text-[11px] font-mono text-[#38BDF8] mt-1">
                {new Date(ev.date).toLocaleString()}
              </div>
              {(ev.forecast || ev.previous) && (
                <div className="text-[10px] font-mono text-[#8B95A7] mt-1">
                  Fcst: {ev.forecast || "—"} · Prev: {ev.previous || "—"}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Search + Clean Pills */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 text-[#64748B] absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search live news..."
              className="w-full pl-10 pr-4 py-2.5 rounded-full border border-white/[0.08] bg-[#0E1219] text-xs text-[#E6EBF2] placeholder-[#64748B]"
            />
          </div>

          <select
            value={sentiment}
            onChange={(e) => setSentiment(e.target.value as SentimentLabel | "ALL")}
            className="px-3.5 py-2.5 rounded-full border border-white/[0.08] bg-[#0E1219] text-xs text-[#E6EBF2]"
          >
            <option value="ALL">All Sentiment</option>
            <option value="BULLISH">Bullish</option>
            <option value="BEARISH">Bearish</option>
            <option value="NEUTRAL">Neutral</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => setTag(f.tag)}
              className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                tag === f.tag
                  ? "bg-[#1B2332] text-[#E6EBF2] border-white/[0.15]"
                  : "bg-[#0E1219] text-[#8B95A7] border-white/[0.06] hover:text-[#E6EBF2]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Minimalist News List */}
      <div className="space-y-2.5">
        {articles.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-10 text-center text-xs text-[#8B95A7]">
            {loading ? "Loading live news..." : "No live headlines match your filter."}
          </div>
        ) : (
          articles.map((art) => {
            const open = expandedId === art.id;
            return (
              <article
                key={art.id}
                className="rounded-2xl border border-white/[0.06] bg-[#0E1219] p-4 space-y-2.5 transition-colors hover:border-white/[0.12]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#8B95A7]">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] ${
                          art.sentiment === "BULLISH"
                            ? "bg-[#10B981]/15 text-[#10B981]"
                            : art.sentiment === "BEARISH"
                              ? "bg-[#EF4444]/15 text-[#EF4444]"
                              : "bg-white/[0.06] text-[#94A3B8]"
                        }`}
                      >
                        {art.sentiment} · {art.importanceScore}
                      </span>
                      <span className="text-[#CBD5E1]">{art.source}</span>
                      <span className="inline-flex items-center gap-1 text-[#10B981]">
                        <Clock className="h-3 w-3" />
                        {timeAgo(art.publishedAt)}
                      </span>
                    </div>

                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-sm sm:text-[15px] font-medium text-[#E6EBF2] hover:text-[#38BDF8] leading-snug"
                    >
                      {art.title} <ExternalLink className="inline h-3.5 w-3.5 opacity-50 ml-1" />
                    </a>
                    <p className="text-xs text-[#8B95A7]">{art.analysis.whyItMatters}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(open ? null : art.id)}
                    className="p-2 rounded-full border border-white/[0.06] text-[#8B95A7] hover:text-[#E6EBF2] shrink-0"
                    aria-label="Toggle AI impact"
                  >
                    {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                </div>

                {open && (
                  <div className="rounded-xl bg-[#090B0F] border border-white/[0.05] p-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {art.analysis.assetImpacts.map((imp) => (
                        <span
                          key={imp.asset}
                          className={`px-2 py-0.5 rounded-full font-mono text-[10px] border ${
                            imp.impact === "BULLISH"
                              ? "text-[#10B981] border-[#10B981]/30"
                              : imp.impact === "BEARISH"
                                ? "text-[#EF4444] border-[#EF4444]/30"
                                : "text-[#94A3B8] border-white/[0.1]"
                          }`}
                        >
                          {imp.asset}: {imp.impact}
                        </span>
                      ))}
                      <span className="px-2 py-0.5 rounded-full font-mono text-[10px] border border-white/[0.1] text-[#8B95A7]">
                        {art.analysis.verificationStatus} · {art.analysis.expectedDuration}
                      </span>
                    </div>
                    <div className="text-[#8B95A7]">
                      <strong className="text-[#E6EBF2]">Immediate:</strong>{" "}
                      {art.analysis.immediateReaction}
                    </div>
                    <div className="text-[#8B95A7]">
                      <strong className="text-[#E6EBF2]">Longer-term:</strong>{" "}
                      {art.analysis.longerTermEffect}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
