"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, Lock, Save, Settings as SettingsIcon, Shield } from "lucide-react";
import type { AuditLogEntry, Timeframe, UserSettings } from "@/types/trading";

export default function SettingsPage() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [configuredKeys, setConfiguredKeys] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState(false);

  // Optional local security account
  const [authState, setAuthState] = useState<{
    authEnabled: boolean;
    authenticated: boolean;
    username: string | null;
  } | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authMsg, setAuthMsg] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setSettings(d.settings);
          setAuditLogs(d.auditLogs ?? []);
          setConfiguredKeys(d.configuredKeys ?? {});
        }
      });
    fetch("/api/auth")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAuthState(d));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      const d = await res.json();
      setSettings(d.settings);
      setAuditLogs(d.auditLogs ?? []);
      if (d.settings.theme === "light") {
        document.documentElement.classList.remove("dark");
        document.documentElement.classList.add("light");
      } else {
        document.documentElement.classList.add("dark");
        document.documentElement.classList.remove("light");
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    }
  };

  const handleAuth = async (action: "register" | "login" | "logout") => {
    setAuthMsg("");
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, username, password }),
    });
    const json = await res.json();
    if (!res.ok) {
      setAuthMsg(json.error || "Authentication failed");
      return;
    }
    const status = await fetch("/api/auth").then((r) => r.json());
    setAuthState(status);
    setPassword("");
    setAuthMsg(action === "logout" ? "Signed out." : `Signed in as ${status.username}`);
  };

  const toggleTf = (tf: Timeframe) => {
    if (!settings) return;
    const exists = settings.preferredTimeframes.includes(tf);
    setSettings({
      ...settings,
      preferredTimeframes: exists
        ? settings.preferredTimeframes.filter((t) => t !== tf)
        : [...settings.preferredTimeframes, tf],
    });
  };

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b border-[#1E2532] flex items-center gap-2">
        <SettingsIcon className="h-5 w-5 text-[#10B981]" />
        <div>
          <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
            Terminal Settings, Strategy Template &amp; Security
          </h1>
          <p className="text-xs text-[#8B95A7]">
            Configure EMA parameters, R:R rules, overtrading guards, timezone, theme, API providers, and authentication.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Strategy & Preferences Form */}
        {settings && (
          <form
            onSubmit={handleSave}
            className="xl:col-span-7 rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-4 text-xs"
          >
            <div className="font-semibold text-[#E6EBF2]">
              Strategy Rules &amp; Display Customization
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[10px] text-[#8B95A7]">Default Strategy Template</label>
                <input
                  value={settings.defaultStrategyTemplate}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultStrategyTemplate: e.target.value })
                  }
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B95A7]">Fast EMA</label>
                <input
                  type="number"
                  value={settings.emaFast}
                  onChange={(e) => setSettings({ ...settings, emaFast: Number(e.target.value) })}
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B95A7]">Slow EMA</label>
                <input
                  type="number"
                  value={settings.emaSlow}
                  onChange={(e) => setSettings({ ...settings, emaSlow: Number(e.target.value) })}
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                />
              </div>

              <div>
                <label className="text-[10px] text-[#8B95A7]">Min Risk-to-Reward (1:X)</label>
                <input
                  type="number"
                  step="0.1"
                  value={settings.minRiskReward}
                  onChange={(e) =>
                    setSettings({ ...settings, minRiskReward: Number(e.target.value) })
                  }
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B95A7]">Max Daily Trade Count</label>
                <input
                  type="number"
                  value={settings.maxDailyTrades}
                  onChange={(e) =>
                    setSettings({ ...settings, maxDailyTrades: Number(e.target.value) })
                  }
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B95A7]">Min Historical Sample Size</label>
                <input
                  type="number"
                  value={settings.minHistoricalSampleSize}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      minHistoricalSampleSize: Number(e.target.value),
                    })
                  }
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                />
              </div>

              <div>
                <label className="text-[10px] text-[#8B95A7]">Min Historical Win Rate (%)</label>
                <input
                  type="number"
                  value={settings.minHistoricalWinRate}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      minHistoricalWinRate: Number(e.target.value),
                    })
                  }
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B95A7]">News Importance Threshold</label>
                <input
                  type="number"
                  value={settings.newsImportanceThreshold}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      newsImportanceThreshold: Number(e.target.value),
                    })
                  }
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B95A7]">Theme Mode</label>
                <select
                  value={settings.theme}
                  onChange={(e) =>
                    setSettings({ ...settings, theme: e.target.value as "dark" | "light" })
                  }
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                >
                  <option value="dark">Dark Terminal (Default)</option>
                  <option value="light">Light High-Contrast</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-[#8B95A7]">Timezone</label>
                <select
                  value={settings.timezone}
                  onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                >
                  <option value="local">Browser Local Timezone</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">New York (ET)</option>
                  <option value="Europe/London">London (GMT/BST)</option>
                  <option value="Asia/Kolkata">India (IST)</option>
                  <option value="Asia/Tokyo">Tokyo (JST)</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-[#8B95A7]">Currency Display</label>
                <select
                  value={settings.currency}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      currency: e.target.value as UserSettings["currency"],
                    })
                  }
                  className="w-full mt-1 px-2.5 py-2 rounded border border-[#1E2532] bg-[#0B0E14]"
                >
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="INR">INR (₹)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="text-[10px] text-[#8B95A7] mb-1.5">Preferred Timeframes</div>
              <div className="flex flex-wrap gap-1.5">
                {(["1m", "5m", "15m", "30m", "1h", "4h", "1d"] as Timeframe[]).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => toggleTf(tf)}
                    className={`px-2.5 py-1 rounded font-mono text-[11px] border ${
                      settings.preferredTimeframes.includes(tf)
                        ? "bg-[#1E293B] border-[#334155] text-[#E6EBF2]"
                        : "bg-[#0B0E14] border-[#1E2532] text-[#64748B]"
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981] font-medium"
            >
              <Save className="h-3.5 w-3.5" />
              {saved ? "Settings Saved" : "Save Settings"}
            </button>
          </form>
        )}

        {/* Right Column: Security, API Keys, Audit Logs */}
        <div className="xl:col-span-5 space-y-4 text-xs">
          {/* Authentication */}
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-[#E6EBF2]">
              <Lock className="h-4 w-4 text-[#F59E0B]" />
              Terminal Access Protection (Optional)
            </div>
            <p className="text-[11px] text-[#8B95A7]">
              {authState?.authEnabled
                ? authState.authenticated
                  ? `Signed in as ${authState.username}. Mutation endpoints require your signed session cookie.`
                  : "Account protection is enabled. Sign in to modify settings or journal."
                : "Running in zero-friction local mode. Register an account below to require login for mutations."}
            </p>

            {authState?.authenticated ? (
              <button
                type="button"
                onClick={() => handleAuth("logout")}
                className="px-3 py-1.5 rounded border border-[#EF4444]/40 bg-[#EF4444]/10 text-[#EF4444]"
              >
                Sign Out
              </button>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Username"
                    className="px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14]"
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (8+ chars)"
                    className="px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0B0E14]"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleAuth("login")}
                    className="px-3 py-1.5 rounded border border-[#263042] bg-[#141923]"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAuth("register")}
                    className="px-3 py-1.5 rounded border border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981]"
                  >
                    Register Account
                  </button>
                </div>
              </div>
            )}
            {authMsg && <div className="text-[11px] text-[#38BDF8]">{authMsg}</div>}
          </div>

          {/* API Key Status (Never exposes actual key values) */}
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-[#E6EBF2]">
              <KeyRound className="h-4 w-4 text-[#38BDF8]" />
              External Provider Configuration (.env.local)
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              {Object.entries(configuredKeys).map(([k, ok]) => (
                <div
                  key={k}
                  className="flex items-center justify-between rounded border border-[#1E2532] bg-[#0B0E14] px-2.5 py-1.5"
                >
                  <span className="uppercase">{k}</span>
                  <span className={ok ? "text-[#10B981]" : "text-[#64748B]"}>
                    {ok ? "CONFIGURED" : "FREE / OFF"}
                  </span>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-[#64748B]">
              Keys live strictly in server environment variables (.env.local) and are never exposed to browser JavaScript.
            </p>
          </div>

          {/* Audit Logs */}
          <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-[#E6EBF2]">
              <Shield className="h-4 w-4 text-[#10B981]" />
              Recent Audit Log
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto font-mono text-[10px]">
              {auditLogs.length === 0 ? (
                <p className="text-[#64748B]">No audit events recorded yet.</p>
              ) : (
                auditLogs.map((a) => (
                  <div key={a.id} className="rounded border border-[#1E2532] bg-[#0B0E14] p-2">
                    <div className="flex justify-between text-[#CBD5E1]">
                      <span>{a.action}</span>
                      <span className="text-[#64748B]">
                        {new Date(a.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="text-[#8B95A7] mt-0.5">
                      {a.actor}: {a.detail}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
