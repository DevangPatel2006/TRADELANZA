"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Save } from "lucide-react";
import type { AlertItem, AlertType, NotificationPreferences } from "@/types/trading";

const ALL_ALERT_TYPES: { type: AlertType; label: string }[] = [
  { type: "CONFIRMED_TRADE", label: "New Confirmed Trade" },
  { type: "DEVELOPING_TRADE", label: "Developing Trade" },
  { type: "TRADE_INVALIDATED", label: "Trade Invalidation" },
  { type: "SL_HIT", label: "Stop-Loss Hit" },
  { type: "TP_HIT", label: "Take-Profit Hit" },
  { type: "BREAKING_NEWS", label: "Breaking News" },
  { type: "SENTIMENT_CHANGE", label: "Major Sentiment Change" },
  { type: "BIAS_REVERSAL", label: "Market Bias Reversal" },
  { type: "UPCOMING_MACRO_EVENT", label: "Upcoming High-Impact Macro Event" },
  { type: "ABNORMAL_VOLATILITY", label: "Abnormal Volatility Spike" },
];

export default function AlertsAndSettingsPage() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [providers, setProviders] = useState<
    { provider: string; status: string; last_success_at: number | null; last_error: string | null }[]
  >([]);
  const [savedNotice, setSavedNotice] = useState(false);

  const loadAlerts = useCallback(async () => {
    const res = await fetch("/api/alerts");
    if (res.ok) {
      const data = (await res.json()) as {
        alerts: AlertItem[];
        preferences: NotificationPreferences;
        providerHealth: typeof providers;
      };
      setAlerts(data.alerts);
      setPrefs(data.preferences);
      setProviders(data.providerHealth ?? []);
    }
  }, []);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleMarkAllRead = async () => {
    await fetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read" }),
    });
    loadAlerts();
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    await fetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_preferences", preferences: prefs }),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const enableBrowserNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    if (perm === "granted" && prefs) {
      setPrefs({ ...prefs, browserEnabled: true });
    }
  };

  const toggleAlertType = (type: AlertType) => {
    if (!prefs) return;
    const exists = prefs.enabledTypes.includes(type);
    setPrefs({
      ...prefs,
      enabledTypes: exists
        ? prefs.enabledTypes.filter((t) => t !== type)
        : [...prefs.enabledTypes, type],
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#1E2532]">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-[#F59E0B]" />
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
              Live Alerts & Notification Center
            </h1>
            <p className="text-xs text-[#8B95A7]">
              Deduplicated trade, macro, news, and volatility alerts with browser, Telegram, and email webhook channels.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleMarkAllRead}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] text-xs text-[#E6EBF2] min-h-[36px]"
        >
          <CheckCheck className="h-3.5 w-3.5 text-[#10B981]" /> Mark All Read
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Alert Feed */}
        <div className="xl:col-span-7 space-y-2.5">
          <div className="text-xs font-semibold text-[#E6EBF2]">
            Recent Alerts ({alerts.length})
          </div>
          {alerts.length === 0 ? (
            <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-6 text-center text-xs text-[#8B95A7]">
              No alerts recorded yet. Alerts are emitted automatically when setups confirm, breaking news arrives, or abnormal volatility triggers.
            </div>
          ) : (
            alerts.map((a) => (
              <div
                key={a.id}
                className={`rounded-lg border p-3 text-xs space-y-1 ${
                  a.read
                    ? "border-[#1E2532] bg-[#0B0E14] opacity-75"
                    : "border-[#2D3748] bg-[#0E1219]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                        a.severity === "CRITICAL"
                          ? "bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/30"
                          : a.severity === "WARNING"
                            ? "bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30"
                            : "bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/30"
                      }`}
                    >
                      {a.type}
                    </span>
                    {a.symbol && (
                      <span className="font-mono font-semibold text-[#E6EBF2]">{a.symbol}</span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-[#64748B]">
                    {new Date(a.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="font-semibold text-[#E6EBF2]">{a.title}</div>
                <div className="text-[#8B95A7]">{a.message}</div>
              </div>
            ))
          )}
        </div>

        {/* Preferences & Provider Health */}
        <div className="xl:col-span-5 space-y-4">
          {prefs && (
            <form
              onSubmit={handleSavePrefs}
              className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-3 text-xs"
            >
              <div className="font-semibold text-[#E6EBF2]">Notification Preferences</div>

              <div className="space-y-2">
                <label className="flex items-center justify-between">
                  <span>In-App Alerts</span>
                  <input
                    type="checkbox"
                    checked={prefs.inAppEnabled}
                    onChange={(e) => setPrefs({ ...prefs, inAppEnabled: e.target.checked })}
                  />
                </label>

                <div className="flex items-center justify-between">
                  <span>Browser Push Notifications</span>
                  <button
                    type="button"
                    onClick={enableBrowserNotifications}
                    className="px-2 py-1 rounded border border-[#263042] bg-[#141923] text-[11px]"
                  >
                    {prefs.browserEnabled ? "Enabled" : "Request Permission"}
                  </button>
                </div>

                <label className="flex items-center justify-between">
                  <span>Telegram Bot Alerts (uses TELEGRAM_BOT_TOKEN)</span>
                  <input
                    type="checkbox"
                    checked={prefs.telegramEnabled}
                    onChange={(e) => setPrefs({ ...prefs, telegramEnabled: e.target.checked })}
                  />
                </label>
                {prefs.telegramEnabled && (
                  <input
                    value={prefs.telegramChatId}
                    onChange={(e) => setPrefs({ ...prefs, telegramChatId: e.target.value })}
                    placeholder="Telegram Chat ID"
                    className="w-full px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14]"
                  />
                )}

                <label className="flex items-center justify-between">
                  <span>Email Webhook Alerts (uses SMTP_WEBHOOK_URL)</span>
                  <input
                    type="checkbox"
                    checked={prefs.emailEnabled}
                    onChange={(e) => setPrefs({ ...prefs, emailEnabled: e.target.checked })}
                  />
                </label>
                {prefs.emailEnabled && (
                  <input
                    type="email"
                    value={prefs.emailAddress}
                    onChange={(e) => setPrefs({ ...prefs, emailAddress: e.target.value })}
                    placeholder="trader@example.com"
                    className="w-full px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14]"
                  />
                )}
              </div>

              <div className="border-t border-[#1E2532] pt-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-[#E6EBF2]">Enabled Alert Triggers</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ALL_ALERT_TYPES.map((item) => (
                    <label key={item.type} className="flex items-center gap-2 text-[11px] text-[#8B95A7]">
                      <input
                        type="checkbox"
                        checked={prefs.enabledTypes.includes(item.type)}
                        onChange={() => toggleAlertType(item.type)}
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981] font-medium"
              >
                <Save className="h-3.5 w-3.5" />
                {savedNotice ? "Preferences Saved" : "Save Preferences"}
              </button>
            </form>
          )}

          {/* Data Provider Health */}
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-2 text-xs">
            <div className="font-semibold text-[#E6EBF2]">Data Provider Telemetry</div>
            {providers.length === 0 ? (
              <p className="text-[#8B95A7]">No provider calls logged yet.</p>
            ) : (
              <div className="space-y-1.5 font-mono text-[11px]">
                {providers.map((p) => (
                  <div
                    key={p.provider}
                    className="flex items-center justify-between rounded border border-[#1E2532] bg-[#0B0E14] px-2.5 py-1.5"
                  >
                    <span>{p.provider}</span>
                    <span className={p.status === "OK" ? "text-[#10B981]" : "text-[#EF4444]"}>
                      {p.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
