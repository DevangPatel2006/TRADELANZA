import { NextResponse } from "next/server";
import {
  getNotificationPreferences,
  listAlerts,
  markAlertsRead,
  saveNotificationPreferences,
} from "@/lib/alerts/alertEngine";
import { getDb } from "@/lib/db";
import type { NotificationPreferences } from "@/types/trading";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const alerts = listAlerts(80);
    const preferences = getNotificationPreferences();
    const db = getDb();
    const providers = db
      .prepare("SELECT provider, status, last_success_at, last_error FROM provider_health")
      .all();

    return NextResponse.json({
      alerts,
      unreadCount: alerts.filter((a) => !a.read).length,
      preferences,
      providerHealth: providers,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load alerts" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "mark_read" | "update_preferences";
      ids?: string[];
      preferences?: NotificationPreferences;
    };

    if (body.action === "mark_read") {
      markAlertsRead(body.ids);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "update_preferences" && body.preferences) {
      saveNotificationPreferences(body.preferences);
      return NextResponse.json({ ok: true, preferences: body.preferences });
    }
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update alerts" },
      { status: 500 }
    );
  }
}
