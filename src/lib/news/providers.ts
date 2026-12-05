import Parser from "rss-parser";
import { getDb } from "@/lib/db";
import { analyzeNewsArticle, canonicalizeTitle } from "@/lib/news/analyzer";
import type {
  NewsArticle,
  NewsTag,
  NewsTimelineEvent,
  OHLCV,
  SentimentLabel,
} from "@/types/trading";

export interface RawNewsItem {
  title: string;
  url: string;
  source: string;
  provider: string;
  publishedAt: string;
  summary: string;
}

export interface NewsProvider {
  name: string;
  fetchNews(): Promise<RawNewsItem[]>;
}

const rssParser = new Parser({
  timeout: 3500,
  headers: {
    "User-Agent": "TraderLanza-Intelligence-Terminal/1.0",
  },
});

const RSS_FEEDS: { url: string; source: string }[] = [
  { url: "https://decrypt.co/feed", source: "Decrypt" },
  { url: "https://cointelegraph.com/rss", source: "Cointelegraph" },
  { url: "https://bitcoinmagazine.com/feed", source: "Bitcoin Magazine" },
  { url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664", source: "CNBC Finance" },
  { url: "https://www.federalreserve.gov/feeds/press_all.xml", source: "Federal Reserve" },
  { url: "https://www.fxstreet.com/rss/news", source: "FXStreet" },
];

export class RssNewsProvider implements NewsProvider {
  name = "RSS Aggregator";

  async fetchNews(): Promise<RawNewsItem[]> {
    const results: RawNewsItem[] = [];
    const settled = await Promise.allSettled(
      RSS_FEEDS.map(async (feed) => {
        const parsed = await rssParser.parseURL(feed.url);
        return (parsed.items ?? []).slice(0, 12).map((item) => ({
          title: item.title?.trim() ?? "",
          url: item.link?.trim() ?? feed.url,
          source: feed.source,
          provider: this.name,
          publishedAt: item.isoDate || item.pubDate || new Date().toISOString(),
          summary: item.contentSnippet || item.content || item.title || "",
        }));
      })
    );
    for (const s of settled) {
      if (s.status === "fulfilled") {
        for (const item of s.value) {
          if (item.title.length > 8) results.push(item);
        }
      }
    }
    return results;
  }
}

export class GdeltNewsProvider implements NewsProvider {
  name = "GDELT Doc 2.0";

  async fetchNews(): Promise<RawNewsItem[]> {
    // Single combined query respects GDELT's 1-request-per-5-seconds limit
    const q =
      '((bitcoin OR ethereum OR "crypto ETF") OR ("gold price" OR "Federal Reserve" OR inflation)) sourcelang:english';
    const items: RawNewsItem[] = [];

    try {
      const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
        q
      )}&mode=ArtList&maxrecords=25&format=json&sort=DateDesc`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      clearTimeout(timer);
      if (!res.ok) return items;
      const json = (await res.json()) as {
        articles?: Array<{
          title?: string;
          url?: string;
          domain?: string;
          seendate?: string;
        }>;
      };
      for (const art of json.articles ?? []) {
        if (!art.title || !art.url) continue;
        let iso = new Date().toISOString();
        if (art.seendate && art.seendate.length >= 15) {
          const s = art.seendate;
          iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`;
        }
        items.push({
          title: art.title.trim(),
          url: art.url,
          source: art.domain || "GDELT",
          provider: this.name,
          publishedAt: iso,
          summary: art.title.trim(),
        });
      }
    } catch {
      // continue gracefully
    }
    return items;
  }
}

export class FinnhubNewsProvider implements NewsProvider {
  name = "Finnhub";
  constructor(private apiKey: string) {}

  async fetchNews(): Promise<RawNewsItem[]> {
    const categories = ["crypto", "forex", "general"];
    const items: RawNewsItem[] = [];
    for (const cat of categories) {
      try {
        const res = await fetch(
          `https://finnhub.io/api/v1/news?category=${cat}&token=${encodeURIComponent(this.apiKey)}`,
          { cache: "no-store" }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as Array<{
          headline?: string;
          url?: string;
          source?: string;
          datetime?: number;
          summary?: string;
        }>;
        for (const row of (json ?? []).slice(0, 15)) {
          if (!row.headline || !row.url) continue;
          items.push({
            title: row.headline,
            url: row.url,
            source: row.source || "Finnhub",
            provider: this.name,
            publishedAt: row.datetime
              ? new Date(row.datetime * 1000).toISOString()
              : new Date().toISOString(),
            summary: row.summary || row.headline,
          });
        }
      } catch {
        // skip
      }
    }
    return items;
  }
}

export class NewsDataProvider implements NewsProvider {
  name = "NewsData.io";
  constructor(private apiKey: string) {}

  async fetchNews(): Promise<RawNewsItem[]> {
    try {
      const url = `https://newsdata.io/api/1/latest?apikey=${encodeURIComponent(
        this.apiKey
      )}&q=bitcoin%20OR%20gold%20OR%20federal%20reserve&language=en`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        results?: Array<{
          title?: string;
          link?: string;
          source_name?: string;
          pubDate?: string;
          description?: string;
        }>;
      };
      return (json.results ?? [])
        .filter((r) => r.title && r.link)
        .map((r) => ({
          title: r.title!,
          url: r.link!,
          source: r.source_name || "NewsData",
          provider: this.name,
          publishedAt: r.pubDate ? new Date(r.pubDate).toISOString() : new Date().toISOString(),
          summary: r.description || r.title!,
        }));
    } catch {
      return [];
    }
  }
}

export class CryptoPanicProvider implements NewsProvider {
  name = "CryptoPanic v2";
  constructor(private apiKey: string) {}

  async fetchNews(): Promise<RawNewsItem[]> {
    try {
      const url = `https://cryptopanic.com/api/developer/v2/posts/?auth_token=${encodeURIComponent(
        this.apiKey
      )}&public=true`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        results?: Array<{
          title?: string;
          url?: string;
          source?: { title?: string };
          published_at?: string;
        }>;
      };
      return (json.results ?? [])
        .filter((r) => r.title && r.url)
        .map((r) => ({
          title: r.title!,
          url: r.url!,
          source: r.source?.title || "CryptoPanic",
          provider: this.name,
          publishedAt: r.published_at || new Date().toISOString(),
          summary: r.title!,
        }));
    } catch {
      return [];
    }
  }
}

export function getConfiguredNewsProviders(): NewsProvider[] {
  const providers: NewsProvider[] = [new RssNewsProvider(), new GdeltNewsProvider()];
  if (process.env.FINNHUB_API_KEY) {
    providers.push(new FinnhubNewsProvider(process.env.FINNHUB_API_KEY));
  }
  // NewsData.io free tier is 12h delayed and excluded from live-only feed
  if (process.env.CRYPTOPANIC_API_KEY) {
    providers.push(new CryptoPanicProvider(process.env.CRYPTOPANIC_API_KEY));
  }
  return providers;
}

export async function refreshNewsArchive(): Promise<{
  fetched: number;
  inserted: number;
  activeProviders: string[];
}> {
  const providers = getConfiguredNewsProviders();
  const db = getDb();

  const settled = await Promise.allSettled(providers.map((p) => p.fetchNews()));
  const rawItems: RawNewsItem[] = [];
  const activeProviders: string[] = [];

  settled.forEach((res, idx) => {
    if (res.status === "fulfilled" && res.value.length > 0) {
      activeProviders.push(providers[idx].name);
      rawItems.push(...res.value);
    }
  });

  // Deduplicate by canonical title & URL
  const seenTitles = new Set<string>();
  const seenUrls = new Set<string>();
  const analyzed: NewsArticle[] = [];

  for (const raw of rawItems) {
    const cTitle = canonicalizeTitle(raw.title);
    const cleanUrl = raw.url.split("?")[0].toLowerCase();
    if (!cTitle || seenTitles.has(cTitle) || seenUrls.has(cleanUrl)) continue;
    seenTitles.add(cTitle);
    seenUrls.add(cleanUrl);
    analyzed.push(analyzeNewsArticle(raw));
  }

  let inserted = 0;
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO news_articles
     (id, canonical_key, title, url, source, provider, published_at, published_ts, summary, tags_json, sentiment, importance_score, is_breaking, analysis_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const now = Date.now();
  const maxAgeMs = 14 * 86400_000;
  // Clean out any previously archived delayed NewsData.io, stale 2024 Investing rows, or MarketWatch lifestyle columns
  db.prepare("DELETE FROM news_articles WHERE provider = 'NewsData.io' OR source IN ('Investing Commodities', 'MarketWatch')").run();

  db.exec("BEGIN");
  try {
    for (const art of analyzed) {
      const ts = Number.isNaN(Date.parse(art.publishedAt))
        ? now
        : new Date(art.publishedAt).getTime();
      if (now - ts > maxAgeMs) continue;
      const res = stmt.run(
        art.id,
        canonicalizeTitle(art.title),
        art.title,
        art.url,
        art.source,
        art.provider,
        new Date(ts).toISOString(),
        ts,
        art.summary,
        JSON.stringify(art.tags),
        art.sentiment,
        art.importanceScore,
        art.isBreaking ? 1 : 0,
        JSON.stringify(art.analysis),
        now
      );
      if (res.changes > 0) inserted++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  return { fetched: analyzed.length, inserted, activeProviders };
}

export function queryNewsArchive(filters?: {
  search?: string;
  tag?: NewsTag | "ALL";
  sentiment?: SentimentLabel | "ALL";
  sort?: "newest" | "importance";
  limit?: number;
}): NewsArticle[] {
  const db = getDb();
  const limit = filters?.limit ?? 80;
  const orderBy =
    filters?.sort === "importance"
      ? "importance_score DESC, published_ts DESC"
      : "published_ts DESC";

  const rows = db
    .prepare(
      `SELECT id, title, url, source, provider, published_at, summary, tags_json, sentiment, importance_score, is_breaking, analysis_json
       FROM news_articles
       ORDER BY ${orderBy}
       LIMIT 300`
    )
    .all() as Array<{
    id: string;
    title: string;
    url: string;
    source: string;
    provider: string;
    published_at: string;
    summary: string;
    tags_json: string;
    sentiment: SentimentLabel;
    importance_score: number;
    is_breaking: number;
    analysis_json: string;
  }>;

  let articles: NewsArticle[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    url: r.url,
    source: r.source,
    provider: r.provider,
    publishedAt: r.published_at,
    summary: r.summary,
    tags: JSON.parse(r.tags_json) as NewsTag[],
    sentiment: r.sentiment,
    importanceScore: r.importance_score,
    isBreaking: Boolean(r.is_breaking),
    analysis: JSON.parse(r.analysis_json),
  }));

  if (filters?.tag && filters.tag !== "ALL") {
    articles = articles.filter((a) => a.tags.includes(filters.tag as NewsTag));
  }
  if (filters?.sentiment && filters.sentiment !== "ALL") {
    articles = articles.filter((a) => a.sentiment === filters.sentiment);
  }
  if (filters?.search && filters.search.trim().length > 0) {
    const q = filters.search.toLowerCase().trim();
    articles = articles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.source.toLowerCase().includes(q)
    );
  }

  return articles.slice(0, limit);
}

function measureReaction(candles: OHLCV[], eventUnixSec: number) {
  if (candles.length === 0) {
    return {
      priceAtEvent: null,
      change1hPct: null,
      change4hPct: null,
      change24hPct: null,
      sustained: "Insufficient OHLCV overlap",
    };
  }

  // Find closest candle at or before event time
  let baseIdx = -1;
  for (let i = 0; i < candles.length; i++) {
    if (candles[i].time <= eventUnixSec) baseIdx = i;
    else break;
  }
  if (baseIdx === -1 || candles[baseIdx].time < eventUnixSec - 86400) {
    return {
      priceAtEvent: null,
      change1hPct: null,
      change4hPct: null,
      change24hPct: null,
      sustained: "Event outside retrieved candle window",
    };
  }

  const basePrice = candles[baseIdx].close;
  const findPctAtOffset = (offsetSec: number): number | null => {
    const targetSec = candles[baseIdx].time + offsetSec;
    const match = candles.find((c) => c.time >= targetSec);
    if (!match || basePrice <= 0) return null;
    return Number((((match.close - basePrice) / basePrice) * 100).toFixed(2));
  };

  const c1 = findPctAtOffset(3600);
  const c4 = findPctAtOffset(14400);
  const c24 = findPctAtOffset(86400);

  let sustained = "Pending 24h follow-through";
  if (c1 !== null && c24 !== null) {
    if (Math.sign(c1) === Math.sign(c24) && Math.abs(c24) >= Math.abs(c1) * 0.6) {
      sustained = "Initial move sustained over 24h";
    } else if (Math.sign(c1) !== Math.sign(c24)) {
      sustained = "Initial reaction faded / reversed";
    } else {
      sustained = "Partially faded";
    }
  }

  return {
    priceAtEvent: Number(basePrice.toFixed(2)),
    change1hPct: c1,
    change4hPct: c4,
    change24hPct: c24,
    sustained,
  };
}

export function buildNewsTimeline(
  articles: NewsArticle[],
  btcCandles1h: OHLCV[],
  goldCandles1h: OHLCV[]
): NewsTimelineEvent[] {
  const highImpact = articles
    .filter((a) => a.importanceScore >= 60)
    .slice(0, 15);

  return highImpact.map((art) => {
    const eventSec = Math.floor(new Date(art.publishedAt).getTime() / 1000);
    return {
      articleId: art.id,
      title: art.title,
      source: art.source,
      publishedAt: art.publishedAt,
      importanceScore: art.importanceScore,
      tags: art.tags,
      sentiment: art.sentiment,
      btcReaction: measureReaction(btcCandles1h, eventSec),
      goldReaction: measureReaction(goldCandles1h, eventSec),
      evidenceNote:
        "Observed price changes around publication timestamp; market moves reflect multiple concurrent factors and do not prove single-article causation.",
    };
  });
}
