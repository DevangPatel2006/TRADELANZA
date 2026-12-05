import crypto from "crypto";
import { getDb } from "@/lib/db";
import type { AlertItem, AlertType, NotificationPreferences } from "@/types/trading";

export function getNotificationPreferences(): NotificationPreferences {
  const db = getDb();
  const row = db
    .prepare("SELECT value_json FROM app_settings WHERE key = ?")
    .get("notification_prefs") as { value_json: string } | undefined;

  if (!row) {
    return {
      inAppEnabled: true,
      browserEnabled: false,
      telegramEnabled: false,
      emailEnabled: false,
      telegramChatId: "",
      emailAddress: "",
      enabledTypes: [
        "CONFIRMED_TRADE",
        "DEVELOPING_TRADE",
        "TRADE_INVALIDATED",
        "SL_HIT",
        "TP_HIT",
        "BREAKING_NEWS",
        "SENTIMENT_CHANGE",
        "BIAS_REVERSAL",
        "UPCOMING_MACRO_EVENT",
        "ABNORMAL_VOLATILITY",
      ],
    };
  }
  return JSON.parse(row.value_json) as NotificationPreferences;
}

export function saveNotificationPreferences(prefs: NotificationPreferences): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run("notification_prefs", JSON.stringify(prefs), Date.now());
}

export async function emitAlert(params: {
  dedupKey: string;
  type: AlertType;
  severity: AlertItem["severity"];
  symbol: string | null;
  title: string;
  message: string;
}): Promise<{ created: boolean; alert?: AlertItem }> {
  const prefs = getNotificationPreferences();
  if (!prefs.enabledTypes.includes(params.type)) {
    return { created: false };
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const now = Date.now();
  const createdAt = new Date(now).toISOString();

  const res = db
    .prepare(
      `INSERT OR IGNORE INTO alerts (id, dedup_key, type, severity, symbol, title, message, created_at, created_ts, read)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      id,
      params.dedupKey,
      params.type,
      params.severity,
      params.symbol,
      params.title,
      params.message,
      createdAt,
      now
    );

  if (res.changes === 0) {
    return { created: false };
  }

  const alert: AlertItem = {
    id,
    dedupKey: params.dedupKey,
    type: params.type,
    severity: params.severity,
    symbol: params.symbol,
    title: params.title,
    message: params.message,
    createdAt,
    read: false,
  };

  // Optional external Telegram webhook
  if (
    prefs.telegramEnabled &&
    process.env.TELEGRAM_BOT_TOKEN &&
    (prefs.telegramChatId || process.env.TELEGRAM_CHAT_ID)
  ) {
    const chatId = prefs.telegramChatId || process.env.TELEGRAM_CHAT_ID!;
    try {
      await fetch(
        `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: `[TraderLanza ${params.severity}] ${params.title}\n${params.message}`,
          }),
        }
      );
    } catch {
      // Non-fatal
    }
  }

  // Optional SMTP webhook
  if (prefs.emailEnabled && process.env.SMTP_WEBHOOK_URL && prefs.emailAddress) {
    try {
      await fetch(process.env.SMTP_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: prefs.emailAddress,
          subject: `[TraderLanza] ${params.title}`,
          text: params.message,
        }),
      });
    } catch {
      // Non-fatal
    }
  }

  return { created: true, alert };
}

export function listAlerts(limit = 60): AlertItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, dedup_key, type, severity, symbol, title, message, created_at, read
       FROM alerts
       ORDER BY created_ts DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: string;
    dedup_key: string;
    type: AlertType;
    severity: AlertItem["severity"];
    symbol: string | null;
    title: string;
    message: string;
    created_at: string;
    read: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    dedupKey: r.dedup_key,
    type: r.type,
    severity: r.severity,
    symbol: r.symbol,
    title: r.title,
    message: r.message,
    createdAt: r.created_at,
    read: Boolean(r.read),
  }));
}

export function markAlertsRead(ids?: string[]): void {
  const db = getDb();
  if (!ids || ids.length === 0) {
    db.prepare("UPDATE alerts SET read = 1").run();
    return;
  }
  const stmt = db.prepare("UPDATE alerts SET read = 1 WHERE id = ?");
  for (const id of ids) stmt.run(id);
}
