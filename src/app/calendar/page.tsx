"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Calendar, Globe } from "lucide-react";
import type { MacroEvent } from "@/types/trading";

export default function EconomicCalendarPage() {
  const [events, setEvents] = useState<MacroEvent[]>([]);
  const [source, setSource] = useState("");
  const [timezone, setTimezone] = useState("local");
  const [impactFilter, setImpactFilter] = useState<"ALL" | "HIGH" | "MEDIUM">("ALL");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/calendar").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/settings").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([cal, setData]) => {
        if (cal) {
          setEvents(cal.events ?? []);
          setSource(cal.source ?? "");
        }
        if (setData?.settings?.timezone) {
          setTimezone(setData.settings.timezone);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const formatLocalTime = (iso: string) => {
    const d = new Date(iso);
    if (timezone === "local") return d.toLocaleString();
    try {
      return d.toLocaleString(undefined, { timeZone: timezone });
    } catch {
      return d.toLocaleString();
    }
  };

  const filtered = useMemo(
    () =>
      events.filter((e) =>
        impactFilter === "ALL" ? true : e.impact === impactFilter
      ),
    [events, impactFilter]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E2532]">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-[#F59E0B]" />
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-[#E6EBF2]">
              Economic & Macro Calendar
            </h1>
            <p className="text-xs text-[#8B95A7]">
              CPI, PCE, NFP, FOMC, GDP, Unemployment & Central Bank announcements converted to your timezone.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] text-[#8B95A7]">
            <Globe className="h-3.5 w-3.5 text-[#38BDF8]" />
            TZ: {timezone === "local" ? Intl.DateTimeFormat().resolvedOptions().timeZone : timezone}
          </span>
          <select
            value={impactFilter}
            onChange={(e) => setImpactFilter(e.target.value as "ALL" | "HIGH" | "MEDIUM")}
            className="px-2.5 py-1.5 rounded border border-[#1E2532] bg-[#0E1219] text-[#E6EBF2] min-h-[36px]"
          >
            <option value="ALL">Impact: All</option>
            <option value="HIGH">HIGH Only</option>
            <option value="MEDIUM">MEDIUM Only</option>
          </select>
        </div>
      </div>

      {source && (
        <div className="text-[11px] font-mono text-[#8B95A7]">Source: {source}</div>
      )}

      <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] overflow-x-auto">
        <table className="w-full text-left text-xs font-mono tabular-nums">
          <thead className="border-b border-[#1E2532] bg-[#0B0E14] text-[10px] uppercase text-[#8B95A7]">
            <tr>
              <th className="px-3 py-2.5">Date &amp; Time</th>
              <th className="px-3 py-2.5">Country</th>
              <th className="px-3 py-2.5">Event</th>
              <th className="px-3 py-2.5">Impact</th>
              <th className="px-3 py-2.5">Forecast</th>
              <th className="px-3 py-2.5">Previous</th>
              <th className="px-3 py-2.5">Actual</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2532]">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-[#8B95A7]">
                  Loading economic calendar...
                </td>
              </tr>
            ) : (
              filtered.map((ev) => (
                <tr key={ev.id} className="hover:bg-[#141923]">
                  <td className="px-3 py-2.5 text-[#38BDF8] whitespace-nowrap">
                    {formatLocalTime(ev.date)}
                  </td>
                  <td className="px-3 py-2.5 text-[#CBD5E1]">{ev.country}</td>
                  <td className="px-3 py-2.5 font-sans">
                    <div className="font-semibold text-[#E6EBF2]">{ev.title}</div>
                    <div className="text-[11px] text-[#8B95A7]">{ev.notes}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] border ${
                        ev.impact === "HIGH"
                          ? "bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/30"
                          : "bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30"
                      }`}
                    >
                      {ev.impact}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-[#CBD5E1]">{ev.forecast ?? "—"}</td>
                  <td className="px-3 py-2.5 text-[#8B95A7]">{ev.previous ?? "—"}</td>
                  <td className="px-3 py-2.5 text-[#10B981]">{ev.actual ?? "Pending"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
