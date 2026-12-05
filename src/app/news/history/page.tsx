"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Archive, ExternalLink } from "lucide-react";
import type { NewsArticle } from "@/types/trading";

const PAGE_SIZE = 15;

export default function NewsHistoryPage() {
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/news?search=${encodeURIComponent(debouncedQuery)}&sort=newest`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setArticles(d?.articles ?? []))
      .finally(() => setLoading(false));
  }, [debouncedQuery]);

  const totalPages = Math.max(1, Math.ceil(articles.length / PAGE_SIZE));
  const pageItems = useMemo(
    () => articles.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [articles, page]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E2532]">
        <div className="flex items-center gap-2">
          <Archive className="h-5 w-5 text-[#38BDF8]" />
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
              Historical News Archive
            </h1>
            <p className="text-xs text-[#8B95A7]">
              Paginated SQLite archive of deduplicated crypto, gold, and macroeconomic news with AI impact tags.
            </p>
          </div>
        </div>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search archive..."
          className="px-3 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] text-xs text-[#E6EBF2] min-h-[36px] w-64"
        />
      </div>

      <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] divide-y divide-[#1E2532]">
        {loading ? (
          <div className="p-6 text-center text-xs text-[#8B95A7]">Loading news archive...</div>
        ) : pageItems.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#8B95A7]">No archived articles found.</div>
        ) : (
          pageItems.map((a) => (
            <div key={a.id} className="p-3.5 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <a
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs sm:text-sm font-medium text-[#E6EBF2] hover:text-[#38BDF8] inline-flex items-center gap-1"
                >
                  <span>{a.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                </a>
                <span className="font-mono text-[10px] text-[#8B95A7]">
                  {a.sentiment} · {a.importanceScore}/100
                </span>
              </div>
              <div className="text-[11px] font-mono text-[#64748B]">
                {new Date(a.publishedAt).toLocaleString()} · {a.source} · {a.tags.join(", ")}
              </div>
            </div>
          ))
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs font-mono text-[#8B95A7]">
          <span>
            Page {page} of {totalPages} ({articles.length} articles)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
