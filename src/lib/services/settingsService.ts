import { getDb } from "@/lib/db";
import type { UserSettings } from "@/types/trading";

export const DEFAULT_USER_SETTINGS: UserSettings = {
  preferredAssets: ["BTC/USDT", "ETH/USDT", "XAU/USD", "SOL/USDT", "BNB/USDT", "XRP/USDT"],
  preferredTimeframes: ["15m", "1h", "4h", "1d"],
  emaFast: 9,
  emaSlow: 20,
  emaTrend: 50,
  minRiskReward: 3.0, // Default 1:3 R:R template (user-configurable)
  maxDailyTrades: 3, // Anti-overtrading guard
  minHistoricalSampleSize: 20,
  minHistoricalWinRate: 45,
  newsImportanceThreshold: 65,
  theme: "dark",
  timezone: "local",
  currency: "USD",
  defaultStrategyTemplate: "EMA 9/20 Trend + Retest Confirmation (1:3 R:R)",
};

export function getUserSettings(): UserSettings {
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT value_json FROM app_settings WHERE key = ?")
      .get("user_settings") as { value_json: string } | undefined;
    if (!row) return DEFAULT_USER_SETTINGS;
    return { ...DEFAULT_USER_SETTINGS, ...(JSON.parse(row.value_json) as Partial<UserSettings>) };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

export function saveUserSettings(patch: Partial<UserSettings>): UserSettings {
  const current = getUserSettings();
  const next: UserSettings = {
    ...current,
    ...patch,
    emaFast: Math.max(2, Math.min(100, Number(patch.emaFast ?? current.emaFast))),
    emaSlow: Math.max(5, Math.min(200, Number(patch.emaSlow ?? current.emaSlow))),
    emaTrend: Math.max(20, Math.min(400, Number(patch.emaTrend ?? current.emaTrend))),
    minRiskReward: Math.max(1, Math.min(10, Number(patch.minRiskReward ?? current.minRiskReward))),
    maxDailyTrades: Math.max(1, Math.min(50, Number(patch.maxDailyTrades ?? current.maxDailyTrades))),
    minHistoricalSampleSize: Math.max(
      5,
      Math.min(500, Number(patch.minHistoricalSampleSize ?? current.minHistoricalSampleSize))
    ),
    minHistoricalWinRate: Math.max(
      10,
      Math.min(90, Number(patch.minHistoricalWinRate ?? current.minHistoricalWinRate))
    ),
    newsImportanceThreshold: Math.max(
      0,
      Math.min(100, Number(patch.newsImportanceThreshold ?? current.newsImportanceThreshold))
    ),
  };

  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run("user_settings", JSON.stringify(next), Date.now());
  return next;
}
