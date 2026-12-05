import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/infra/resilience";
import { listAuditLogs, recordAuditLog, requireAuthIfEnabled } from "@/lib/infra/security";
import { getUserSettings, saveUserSettings } from "@/lib/services/settingsService";
import type { UserSettings } from "@/types/trading";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = getUserSettings();
    const auditLogs = listAuditLogs(30);
    const configuredKeys = {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      openai: Boolean(process.env.OPENAI_API_KEY),
      finnhub: Boolean(process.env.FINNHUB_API_KEY),
      newsdata: Boolean(process.env.NEWSDATA_API_KEY),
      cryptopanic: Boolean(process.env.CRYPTOPANIC_API_KEY),
      telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      smtpWebhook: Boolean(process.env.SMTP_WEBHOOK_URL),
    };
    return NextResponse.json({ settings, auditLogs, configuredKeys });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load settings" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const rl = checkRateLimit("settings_post", 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }
    const auth = requireAuthIfEnabled(req);
    if (!auth.authorized) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const patch = (await req.json()) as Partial<UserSettings>;
    const updated = saveUserSettings(patch);
    recordAuditLog(
      "SETTINGS_UPDATED",
      auth.actor,
      `Updated settings (EMA ${updated.emaFast}/${updated.emaSlow}, R:R 1:${updated.minRiskReward}, maxDaily=${updated.maxDailyTrades})`
    );
    return NextResponse.json({ settings: updated, auditLogs: listAuditLogs(30) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}
