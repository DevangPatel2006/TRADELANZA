import { getDb } from "@/lib/db";
import { coalesceRequest, withExponentialBackoff } from "@/lib/infra/resilience";
import { getMarketSession, timeframeToSeconds } from "@/lib/market/sessions";
import type {
  AssetCategory,
  DataFreshnessStatus,
  MarketTicker,
  OHLCV,
  Timeframe,
} from "@/types/trading";

const USER_AGENT = "TraderLanza-Intelligence-Terminal/1.0";

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

export function getCategoryForSymbol(symbol: string): AssetCategory {
  const s = normalizeSymbol(symbol);
  if (s === "XAU/USD" || s === "GOLD" || s === "PAXG/USDT") return "GOLD";
  if (s === "DXY" || s === "US10Y") return "MACRO";
  return "CRYPTO";
}

function toBinanceSymbol(symbol: string): string | null {
  const s = normalizeSymbol(symbol);
  if (s === "XAU/USD" || s === "GOLD") return "PAXGUSDT";
  const cleaned = s.replace("/", "");
  if (cleaned.endsWith("USD") && !cleaned.endsWith("USDT")) {
    return `${cleaned}T`;
  }
  return cleaned;
}

function toCoinbaseProduct(symbol: string): string | null {
  const s = normalizeSymbol(symbol);
  if (s === "XAU/USD" || s === "GOLD") return null;
  const base = s.split("/")[0];
  return `${base}-USD`;
}

function toYahooTicker(symbol: string): string | null {
  const s = normalizeSymbol(symbol);
  if (s === "XAU/USD" || s === "GOLD") return "GC=F";
  if (s === "DXY") return "DX-Y.NYB";
  if (s === "US10Y") return "^TNX";
  if (s.includes("/")) {
    const base = s.split("/")[0];
    return `${base}-USD`;
  }
  return s;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 7500): Promise<unknown> {
  return withExponentialBackoff(
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} from ${url}`);
        }
        return await res.json();
      } finally {
        clearTimeout(timer);
      }
    },
    { retries: 1, baseDelayMs: 250, label: url.split("?")[0] }
  );
}

function recordProviderHealth(provider: string, ok: boolean, errMsg?: string): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO provider_health (provider, status, last_success_at, last_error)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(provider) DO UPDATE SET
         status = excluded.status,
         last_success_at = COALESCE(excluded.last_success_at, provider_health.last_success_at),
         last_error = excluded.last_error`
    ).run(provider, ok ? "OK" : "ERROR", ok ? Date.now() : null, ok ? null : errMsg ?? "Unknown error");
  } catch {
    // Non-fatal telemetry failure
  }
}

async function fetchBinanceKlines(
  binanceSymbol: string,
  timeframe: Timeframe,
  limit: number,
  endTimeMs?: number
): Promise<{ candles: OHLCV[]; source: string } | null> {
  const hosts = [
    "https://data-api.binance.vision",
    "https://api.binance.com",
  ];
  for (const host of hosts) {
    try {
      const params = new URLSearchParams({
        symbol: binanceSymbol,
        interval: timeframe,
        limit: String(Math.min(limit, 1000)),
      });
      if (endTimeMs) params.set("endTime", String(endTimeMs));
      const raw = (await fetchJsonWithTimeout(`${host}/api/v3/klines?${params.toString()}`)) as unknown[][];
      if (!Array.isArray(raw) || raw.length === 0) continue;

      const candles: OHLCV[] = raw
        .map((row) => ({
          time: Math.floor(Number(row[0]) / 1000),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
        }))
        .filter((c) => Number.isFinite(c.close) && c.close > 0);

      recordProviderHealth("binance", true);
      return { candles, source: host.includes("vision") ? "Binance Vision" : "Binance Spot" };
    } catch (err) {
      recordProviderHealth("binance", false, err instanceof Error ? err.message : String(err));
    }
  }
  return null;
}

async function fetchCoinbaseCandles(
  product: string,
  timeframe: Timeframe
): Promise<{ candles: OHLCV[]; source: string } | null> {
  const granularityMap: Record<Timeframe, number> = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "30m": 3600,
    "1h": 3600,
    "4h": 21600,
    "1d": 86400,
  };
  try {
    const gran = granularityMap[timeframe];
    const raw = (await fetchJsonWithTimeout(
      `https://api.exchange.coinbase.com/products/${product}/candles?granularity=${gran}`
    )) as number[][];
    if (!Array.isArray(raw) || raw.length === 0) return null;
    const candles: OHLCV[] = raw
      .map((r) => ({
        time: Number(r[0]),
        low: Number(r[1]),
        high: Number(r[2]),
        open: Number(r[3]),
        close: Number(r[4]),
        volume: Number(r[5]),
      }))
      .sort((a, b) => a.time - b.time);
    recordProviderHealth("coinbase", true);
    return { candles, source: "Coinbase Exchange" };
  } catch (err) {
    recordProviderHealth("coinbase", false, err instanceof Error ? err.message : String(err));
    return null;
  }
}

function aggregateCandles(candles: OHLCV[], targetSeconds: number): OHLCV[] {
  if (candles.length === 0) return [];
  const buckets = new Map<number, OHLCV>();
  for (const c of candles) {
    const bucketTime = Math.floor(c.time / targetSeconds) * targetSeconds;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, { ...c, time: bucketTime });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function fetchYahooCandles(
  yahooTicker: string,
  timeframe: Timeframe
): Promise<{ candles: OHLCV[]; source: string } | null> {
  const intervalMap: Record<Timeframe, { interval: string; range: string; aggregate4h?: boolean }> = {
    "1m": { interval: "1m", range: "5d" },
    "5m": { interval: "5m", range: "30d" },
    "15m": { interval: "15m", range: "60d" },
    "30m": { interval: "30m", range: "60d" },
    "1h": { interval: "60m", range: "730d" },
    "4h": { interval: "60m", range: "730d", aggregate4h: true },
    "1d": { interval: "1d", range: "5y" },
  };
  const cfg = intervalMap[timeframe];
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      yahooTicker
    )}?interval=${cfg.interval}&range=${cfg.range}`;
    const json = (await fetchJsonWithTimeout(url)) as {
      chart?: {
        result?: Array<{
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: (number | null)[];
              high?: (number | null)[];
              low?: (number | null)[];
              close?: (number | null)[];
              volume?: (number | null)[];
            }>;
          };
        }>;
      };
    };
    const result = json?.chart?.result?.[0];
    const ts = result?.timestamp;
    const q = result?.indicators?.quote?.[0];
    if (!ts || !q || !q.close) return null;

    let candles: OHLCV[] = [];
    for (let i = 0; i < ts.length; i++) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      const v = q.volume?.[i] ?? 0;
      if (o == null || h == null || l == null || c == null) continue;
      candles.push({
        time: ts[i],
        open: Number(o),
        high: Number(h),
        low: Number(l),
        close: Number(c),
        volume: Number(v || 0),
      });
    }
    if (cfg.aggregate4h) {
      candles = aggregateCandles(candles, 14400);
    }
    if (candles.length === 0) return null;
    recordProviderHealth("yahoo_finance", true);
    return { candles, source: `Yahoo Finance (${yahooTicker})` };
  } catch (err) {
    recordProviderHealth("yahoo_finance", false, err instanceof Error ? err.message : String(err));
    return null;
  }
}

function saveOhlcvToCache(symbol: string, timeframe: Timeframe, candles: OHLCV[], source: string): void {
  if (candles.length === 0) return;
  const db = getDb();
  const now = Date.now();
  const stmt = db.prepare(
    `INSERT INTO ohlcv_cache (symbol, timeframe, time, open, high, low, close, volume, source, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(symbol, timeframe, time) DO UPDATE SET
       open = excluded.open,
       high = excluded.high,
       low = excluded.low,
       close = excluded.close,
       volume = excluded.volume,
       source = excluded.source,
       fetched_at = excluded.fetched_at`
  );
  db.exec("BEGIN");
  try {
    for (const c of candles) {
      stmt.run(symbol, timeframe, c.time, c.open, c.high, c.low, c.close, c.volume, source, now);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function loadOhlcvFromCache(
  symbol: string,
  timeframe: Timeframe,
  limit = 1000
): { candles: OHLCV[]; source: string; fetchedAt: number | null } {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT time, open, high, low, close, volume, source, fetched_at
       FROM ohlcv_cache
       WHERE symbol = ? AND timeframe = ?
       ORDER BY time DESC
       LIMIT ?`
    )
    .all(normalizeSymbol(symbol), timeframe, limit) as Array<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    source: string;
    fetched_at: number;
  }>;

  if (rows.length === 0) {
    return { candles: [], source: "UNAVAILABLE", fetchedAt: null };
  }

  const ordered = rows.reverse();
  return {
    candles: ordered.map((r) => ({
      time: r.time,
      open: r.open,
      high: r.high,
      low: r.low,
      close: r.close,
      volume: r.volume,
    })),
    source: ordered[ordered.length - 1].source,
    fetchedAt: ordered[ordered.length - 1].fetched_at,
  };
}

export async function getOHLCV(
  symbol: string,
  timeframe: Timeframe,
  limit = 600,
  forceRefresh = false
): Promise<{
  candles: OHLCV[];
  source: string;
  isLive: boolean;
  freshness: DataFreshnessStatus;
}> {
  const sym = normalizeSymbol(symbol);
  return coalesceRequest(`ohlcv:${sym}:${timeframe}:${limit}:${forceRefresh}`, async () => {
    const cached = loadOhlcvFromCache(sym, timeframe, limit);

    const freshnessMs = Math.min(Math.max(timeframeToSeconds(timeframe) * 500, 30_000), 300_000);
    if (
      !forceRefresh &&
      cached.candles.length >= Math.min(limit, 120) &&
      cached.fetchedAt &&
      Date.now() - cached.fetchedAt < freshnessMs
    ) {
      const isDelayedSrc =
        cached.source.includes("Yahoo") || cached.source.includes("proxy");
      return {
        candles: cached.candles,
        source: cached.source,
        isLive: !isDelayedSrc,
        freshness: isDelayedSrc ? "DELAYED" : "LIVE",
      };
    }

    const category = getCategoryForSymbol(sym);

    if (category === "GOLD" || category === "MACRO") {
      const yahooTicker = toYahooTicker(sym);
      if (yahooTicker) {
        const yahooRes = await fetchYahooCandles(yahooTicker, timeframe);
        if (yahooRes && yahooRes.candles.length > 0) {
          saveOhlcvToCache(sym, timeframe, yahooRes.candles, yahooRes.source);
          return {
            candles: yahooRes.candles.slice(-limit),
            source: yahooRes.source,
            isLive: true,
            freshness: "DELAYED", // Yahoo Finance public feed is typically ~10-15m delayed for futures/indices
          };
        }
      }
      if (sym === "XAU/USD" || sym === "GOLD") {
        const paxgRes = await fetchBinanceKlines("PAXGUSDT", timeframe, Math.min(limit, 1000));
        if (paxgRes && paxgRes.candles.length > 0) {
          const src = `${paxgRes.source} (PAXG proxy)`;
          saveOhlcvToCache(sym, timeframe, paxgRes.candles, src);
          return {
            candles: paxgRes.candles.slice(-limit),
            source: src,
            isLive: true,
            freshness: "LIVE",
          };
        }
      }
    } else {
      const binanceSym = toBinanceSymbol(sym);
      if (binanceSym) {
        const pages = limit > 1000 ? 2 : 1;
        let allCandles: OHLCV[] = [];
        let endTimeMs: number | undefined = undefined;
        let source = "Binance";
        for (let p = 0; p < pages; p++) {
          const res = await fetchBinanceKlines(
            binanceSym,
            timeframe,
            Math.min(limit - allCandles.length, 1000),
            endTimeMs
          );
          if (!res || res.candles.length === 0) break;
          source = res.source;
          allCandles = [...res.candles, ...allCandles];
          endTimeMs = res.candles[0].time * 1000 - 1;
          if (res.candles.length < 1000) break;
        }
        if (allCandles.length > 0) {
          const uniqueMap = new Map<number, OHLCV>();
          for (const c of allCandles) uniqueMap.set(c.time, c);
          const deduped = Array.from(uniqueMap.values()).sort((a, b) => a.time - b.time);
          saveOhlcvToCache(sym, timeframe, deduped, source);
          return {
            candles: deduped.slice(-limit),
            source,
            isLive: true,
            freshness: "LIVE",
          };
        }
      }

      const coinbaseProd = toCoinbaseProduct(sym);
      if (coinbaseProd) {
        const cbRes = await fetchCoinbaseCandles(coinbaseProd, timeframe);
        if (cbRes && cbRes.candles.length > 0) {
          saveOhlcvToCache(sym, timeframe, cbRes.candles, cbRes.source);
          return {
            candles: cbRes.candles.slice(-limit),
            source: cbRes.source,
            isLive: true,
            freshness: "LIVE",
          };
        }
      }

      const yahooTicker = toYahooTicker(sym);
      if (yahooTicker) {
        const yRes = await fetchYahooCandles(yahooTicker, timeframe);
        if (yRes && yRes.candles.length > 0) {
          saveOhlcvToCache(sym, timeframe, yRes.candles, yRes.source);
          return {
            candles: yRes.candles.slice(-limit),
            source: yRes.source,
            isLive: false,
            freshness: "DELAYED",
          };
        }
      }
    }

    if (cached.candles.length > 0) {
      return {
        candles: cached.candles,
        source: `${cached.source} (Cached)`,
        isLive: false,
        freshness: "STALE",
      };
    }
    return {
      candles: [],
      source: "UNAVAILABLE",
      isLive: false,
      freshness: "UNAVAILABLE",
    };
  });
}

export async function getMarketTicker(
  symbol: string,
  displayName?: string
): Promise<MarketTicker> {
  const sym = normalizeSymbol(symbol);
  const category = getCategoryForSymbol(sym);
  const session = getMarketSession();

  // Compute ticker from latest 1h / 1d candles for consistency & reliability across crypto + gold
  const { candles, source, isLive, freshness } = await getOHLCV(sym, "1h", 48, false);
  if (candles.length >= 2) {
    const latest = candles[candles.length - 1];
    const slice24 = candles.slice(-24);
    const ref24 = slice24[0];
    const high24h = Math.max(...slice24.map((c) => c.high));
    const low24h = Math.min(...slice24.map((c) => c.low));
    const volume24h = slice24.reduce((acc, c) => acc + c.volume, 0);
    const change24hPct = ref24.open > 0 ? ((latest.close - ref24.open) / ref24.open) * 100 : 0;

    // 24h realized volatility (std dev of hourly returns * sqrt(24) %)
    const returns: number[] = [];
    for (let i = 1; i < slice24.length; i++) {
      if (slice24[i - 1].close > 0) {
        returns.push((slice24[i].close - slice24[i - 1].close) / slice24[i - 1].close);
      }
    }
    const mean = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
    const variance =
      returns.length > 1
        ? returns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (returns.length - 1)
        : 0;
    const volatilityPct = Math.sqrt(variance) * Math.sqrt(24) * 100;

    const ticker: MarketTicker = {
      symbol: sym,
      displayName: displayName ?? sym,
      category,
      price: latest.close,
      change24hPct: Number(change24hPct.toFixed(2)),
      high24h,
      low24h,
      volume24h,
      volatilityPct: Number(volatilityPct.toFixed(2)),
      session,
      source,
      freshness,
      isLive,
      updatedAt: new Date(latest.time * 1000).toISOString(),
    };

    try {
      const db = getDb();
      db.prepare(
        `INSERT INTO ticker_cache (symbol, payload_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(symbol) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`
      ).run(sym, JSON.stringify(ticker), Date.now());
    } catch {
      // ignore
    }

    return ticker;
  }

  return {
    symbol: sym,
    displayName: displayName ?? sym,
    category,
    price: 0,
    change24hPct: 0,
    high24h: 0,
    low24h: 0,
    volume24h: 0,
    volatilityPct: 0,
    session,
    source: "UNAVAILABLE",
    freshness: "UNAVAILABLE",
    isLive: false,
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchCryptoGlobalStats() {
  try {
    const json = (await fetchJsonWithTimeout("https://api.coingecko.com/api/v3/global")) as {
      data?: {
        total_market_cap?: { usd?: number };
        total_volume?: { usd?: number };
        market_cap_percentage?: { btc?: number; eth?: number };
        market_cap_change_percentage_24h_usd?: number;
      };
    };
    const d = json?.data;
    if (!d) throw new Error("Empty CoinGecko payload");
    recordProviderHealth("coingecko", true);
    return {
      totalMarketCapUsd: d.total_market_cap?.usd ?? null,
      totalVolume24hUsd: d.total_volume?.usd ?? null,
      btcDominancePct: d.market_cap_percentage?.btc ?? null,
      ethDominancePct: d.market_cap_percentage?.eth ?? null,
      marketCapChange24hPct: d.market_cap_change_percentage_24h_usd ?? null,
      source: "CoinGecko Global",
      available: true,
    };
  } catch (err) {
    recordProviderHealth("coingecko", false, err instanceof Error ? err.message : String(err));
    return {
      totalMarketCapUsd: null,
      totalVolume24hUsd: null,
      btcDominancePct: null,
      ethDominancePct: null,
      marketCapChange24hPct: null,
      source: "Unavailable (CoinGecko rate-limited or offline)",
      available: false,
    };
  }
}

export async function fetchBinanceDerivatives(symbol: string) {
  const binanceSym = toBinanceSymbol(symbol);
  if (!binanceSym) {
    return {
      symbol,
      fundingRatePct: null,
      openInterestUsd: null,
      markPrice: null,
      available: false,
      note: "Derivatives metrics not applicable for this symbol.",
    };
  }
  try {
    const [premium, oi] = await Promise.all([
      fetchJsonWithTimeout(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${binanceSym}`) as Promise<{
        lastFundingRate?: string;
        markPrice?: string;
      }>,
      fetchJsonWithTimeout(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${binanceSym}`) as Promise<{
        openInterest?: string;
      }>,
    ]);
    const mark = Number(premium.markPrice ?? 0);
    const funding = Number(premium.lastFundingRate ?? 0) * 100;
    const oiContracts = Number(oi.openInterest ?? 0);
    return {
      symbol,
      fundingRatePct: Number.isFinite(funding) ? Number(funding.toFixed(4)) : null,
      openInterestUsd: Number.isFinite(oiContracts * mark) && mark > 0 ? oiContracts * mark : null,
      markPrice: Number.isFinite(mark) && mark > 0 ? mark : null,
      available: true,
      note: "Live Binance Perpetual Futures",
    };
  } catch {
    return {
      symbol,
      fundingRatePct: null,
      openInterestUsd: null,
      markPrice: null,
      available: false,
      note: "Binance Futures public endpoint unavailable from current network.",
    };
  }
}
