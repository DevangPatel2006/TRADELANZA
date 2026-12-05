import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as getAlerts } from "@/app/api/alerts/route";
import { POST as postBacktest } from "@/app/api/backtest/route";
import { GET as getJournal, POST as postJournal } from "@/app/api/journal/route";
import { GET as getNews } from "@/app/api/news/route";
import { GET as getOverview } from "@/app/api/overview/route";
import { GET as getScanner } from "@/app/api/scanner/route";
import { GET as getTradeLive } from "@/app/api/trade-live/route";
import { initDbSchema, resetDbForTest } from "@/lib/db";

const originalFetch = globalThis.fetch;

beforeAll(() => {
  const db = new DatabaseSync(":memory:");
  initDbSchema(db);
  resetDbForTest(db);
  vi.stubGlobal("fetch", () => Promise.reject(new Error("Simulated offline test mode")));
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

describe("Next.js API Route Handlers Smoke Test", () => {
  it("GET /api/alerts returns valid JSON structure", async () => {
    const res = await getAlerts();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(Array.isArray(json.alerts)).toBe(true);
    expect(json.preferences).toBeDefined();
  });

  it("GET & POST /api/journal work end-to-end", async () => {
    const postReq = new Request("http://localhost/api/journal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol: "ETH/USDT",
        direction: "LONG",
        entryPrice: 3000,
        positionSizeUsd: 500,
      }),
    });
    const postRes = await postJournal(postReq);
    expect(postRes.status).toBe(200);

    const getRes = await getJournal();
    expect(getRes.status).toBe(200);
    const json = await getRes.json();
    expect(json.entries.length).toBeGreaterThanOrEqual(1);
    expect(json.analytics).toBeDefined();
  });

  it("POST /api/backtest returns valid BacktestResult", async () => {
    const req = new Request("http://localhost/api/backtest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol: "BTC/USDT",
        strategy: "EMA_PULLBACK",
        timeframe: "1h",
        startDate: "2024-01-01",
        endDate: "2026-12-31",
        emaFast: 9,
        emaSlow: 21,
        rsiPeriod: 14,
        rsiOverbought: 70,
        rsiOversold: 30,
        stopLossAtrMult: 1.5,
        takeProfitRR: 2.5,
        feePctPerSide: 0.06,
        slippagePctPerSide: 0.03,
        initialCapital: 10000,
        inSampleSplitPct: 70,
      }),
    });
    const res = await postBacktest(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.result).toBeDefined();
    expect(typeof json.result.barsTested).toBe("number");
  });

  it("GET /api/overview, /api/scanner, /api/trade-live, and /api/news degrade gracefully when offline", async () => {
    const [ov, sc, tl, nw] = await Promise.all([
      getOverview(new Request("http://localhost/api/overview")),
      getScanner(new Request("http://localhost/api/scanner?timeframe=15m")),
      getTradeLive(new Request("http://localhost/api/trade-live?timeframe=15m")),
      getNews(new Request("http://localhost/api/news")),
    ]);
    expect(ov.status).toBe(200);
    expect(sc.status).toBe(200);
    expect(tl.status).toBe(200);
    expect(nw.status).toBe(200);
  }, 25000);
});
