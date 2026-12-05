import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as getCalendar } from "@/app/api/calendar/route";
import { GET as getSettingsRoute, POST as postSettingsRoute } from "@/app/api/settings/route";
import { initDbSchema, resetDbForTest } from "@/lib/db";
import { checkRateLimit } from "@/lib/infra/resilience";
import {
  authenticateUser,
  createSessionToken,
  hashPassword,
  registerUser,
  verifyPassword,
  verifySessionToken,
} from "@/lib/infra/security";
import { getUpcomingMacroEvents } from "@/lib/news/macroCalendar";
import { runBacktest } from "@/lib/quant/backtestEngine";
import { getUserSettings, saveUserSettings } from "@/lib/services/settingsService";
import type { OHLCV } from "@/types/trading";

beforeAll(() => {
  const db = new DatabaseSync(":memory:");
  initDbSchema(db);
  resetDbForTest(db);
});

describe("Security, Hashing, Sessions, & Rate Limiting", () => {
  it("hashes and verifies passwords with scrypt and signs session tokens", () => {
    const h = hashPassword("StrongPass123!");
    expect(verifyPassword("StrongPass123!", h)).toBe(true);
    expect(verifyPassword("WrongPass", h)).toBe(false);

    const token = createSessionToken("alice");
    expect(verifySessionToken(token)?.username).toBe("alice");
    expect(verifySessionToken(token + "tamper")).toBeNull();
  });

  it("registers and authenticates users in SQLite and enforces auth on settings", async () => {
    const reg = registerUser("trader1", "SecurePass99");
    expect(reg.ok).toBe(true);
    expect(authenticateUser("trader1", "SecurePass99")).toBe(true);
    expect(authenticateUser("trader1", "bad")).toBe(false);

    const unauthRes = await postSettingsRoute(
      new Request("http://localhost/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minRiskReward: 3.5 }),
      })
    );
    expect(unauthRes.status).toBe(401);

    const token = createSessionToken("trader1");
    const authRes = await postSettingsRoute(
      new Request("http://localhost/api/settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: `tl_session=${token}`,
        },
        body: JSON.stringify({ minRiskReward: 3.5, maxDailyTrades: 4 }),
      })
    );
    expect(authRes.status).toBe(200);
    const json = await authRes.json();
    expect(json.settings.minRiskReward).toBe(3.5);
    expect(json.settings.maxDailyTrades).toBe(4);
  });

  it("enforces sliding-window rate limits", () => {
    const key = "test_rl_" + Date.now();
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(false);
  });
});

describe("Settings, Economic Calendar, & Enhanced Backtesting", () => {
  it("loads default EMA 9/20 + 1:3 R:R settings and updates cleanly", () => {
    const defaults = getUserSettings();
    expect(defaults.emaFast).toBe(9);
    expect(defaults.emaSlow).toBe(20);
    const updated = saveUserSettings({ theme: "light", timezone: "UTC" });
    expect(updated.theme).toBe("light");
    expect(updated.timezone).toBe("UTC");
  });

  it("returns prioritized macro events and handles GET /api/calendar & /api/settings", async () => {
    const events = getUpcomingMacroEvents();
    expect(events.length).toBeGreaterThanOrEqual(5);
    expect(events.some((e) => e.category === "CPI")).toBe(true);
    expect(events.some((e) => e.category === "FED")).toBe(true);

    const calRes = await getCalendar();
    expect(calRes.status).toBe(200);
    const setRes = await getSettingsRoute();
    expect(setRes.status).toBe(200);
  });

  it("computes monthly performance, long/short breakdown, and holding duration in backtests", () => {
    const candles: OHLCV[] = [];
    let price = 30000;
    for (let i = 0; i < 420; i++) {
      const wave = Math.sin(i / 6) * 450;
      const open = price;
      const close = open + 60 + wave;
      candles.push({
        time: 1700000000 + i * 3600,
        open,
        high: Math.max(open, close) + 150,
        low: Math.min(open, close) - 150,
        close,
        volume: 1200,
      });
      price = close;
    }

    const res = runBacktest(candles, {
      symbol: "BTC/USDT",
      strategy: "EMA_CROSSOVER",
      timeframe: "1h",
      startDate: "2020-01-01",
      endDate: "2030-01-01",
      emaFast: 9,
      emaSlow: 20,
      rsiPeriod: 14,
      rsiOverbought: 75,
      rsiOversold: 25,
      stopLossAtrMult: 1.4,
      takeProfitRR: 3.0,
      feePctPerSide: 0.06,
      slippagePctPerSide: 0.03,
      initialCapital: 10000,
      inSampleSplitPct: 70,
    });

    expect(res.longStats.trades + res.shortStats.trades).toBe(res.totalTrades);
    expect(Array.isArray(res.monthlyPerformance)).toBe(true);
    expect(res.avgHoldingMinutes).toBeGreaterThanOrEqual(0);
  });
});
