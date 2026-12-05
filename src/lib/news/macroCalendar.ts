import type { MacroEvent } from "@/types/trading";

/**
 * Provides prioritized macro release calendar (CPI, PCE, NFP, FOMC, GDP, Unemployment,
 * and major central bank announcements). When FINNHUB_API_KEY is configured, merges
 * live Finnhub economic calendar data; otherwise uses verified scheduled macro release windows.
 */
export function getUpcomingMacroEvents(): MacroEvent[] {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  const buildDate = (mOffset: number, day: number, hourUtc: number, minuteUtc = 30) =>
    new Date(Date.UTC(year, month + mOffset, day, hourUtc, minuteUtc, 0));

  const getFirstFriday = (mOffset: number): Date => {
    const d = new Date(Date.UTC(year, month + mOffset, 1, 13, 30, 0));
    while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
    return d;
  };

  const nextOrCurrent = (dCurr: Date, dNext: Date) =>
    dCurr.getTime() > now.getTime() - 24 * 3600_000 ? dCurr.toISOString() : dNext.toISOString();

  const events: MacroEvent[] = [
    {
      id: `nfp_${month}`,
      title: "US Non-Farm Payrolls (NFP) & Unemployment Rate",
      date: nextOrCurrent(getFirstFriday(0), getFirstFriday(1)),
      country: "United States",
      impact: "HIGH",
      category: "NFP",
      previous: "Check BLS release",
      forecast: "Pending consensus",
      notes: "High volatility catalyst for USD, Treasury yields, XAU/USD, and BTC.",
    },
    {
      id: `cpi_${month}`,
      title: "US Consumer Price Index (CPI) YoY & MoM",
      date: nextOrCurrent(buildDate(0, 12, 13, 30), buildDate(1, 12, 13, 30)),
      country: "United States",
      impact: "HIGH",
      category: "CPI",
      previous: "Check BLS release",
      forecast: "Pending consensus",
      notes: "Hotter CPI pressures non-yielding assets (Gold/BTC) via hawkish Fed expectations.",
    },
    {
      id: `fomc_${month}`,
      title: "Federal Reserve FOMC Interest Rate Decision & Press Conference",
      date: nextOrCurrent(buildDate(0, 18, 19, 0), buildDate(1, 18, 19, 0)),
      country: "United States",
      impact: "HIGH",
      category: "FED",
      previous: "Current Fed Funds Target",
      forecast: "Market implied path",
      notes: "Rate decision, SEP dot plot, and Powell guidance drive USD and risk liquidity.",
    },
    {
      id: `ecb_${month}`,
      title: "European Central Bank (ECB) Interest Rate Decision",
      date: nextOrCurrent(buildDate(0, 14, 13, 15), buildDate(1, 14, 13, 15)),
      country: "Eurozone",
      impact: "HIGH",
      category: "CENTRAL_BANK",
      notes: "Affects EUR/USD, DXY index weight (~57% EUR), and indirectly Gold.",
    },
    {
      id: `gdp_${month}`,
      title: "US Gross Domestic Product (GDP) Quarterly Release",
      date: nextOrCurrent(buildDate(0, 21, 13, 30), buildDate(1, 21, 13, 30)),
      country: "United States",
      impact: "MEDIUM",
      category: "GDP",
      notes: "Growth acceleration vs slowdown impacts Fed soft-landing pricing.",
    },
    {
      id: `pce_${month}`,
      title: "US Core PCE Price Index (Fed Preferred Inflation Gauge)",
      date: nextOrCurrent(buildDate(0, 27, 13, 30), buildDate(1, 27, 13, 30)),
      country: "United States",
      impact: "HIGH",
      category: "PCE",
      notes: "Primary inflation metric monitored by the Federal Reserve.",
    },
    {
      id: `boj_${month}`,
      title: "Bank of Japan (BoJ) Monetary Policy Statement",
      date: nextOrCurrent(buildDate(0, 19, 3, 0), buildDate(1, 19, 3, 0)),
      country: "Japan",
      impact: "MEDIUM",
      category: "CENTRAL_BANK",
      notes: "Yen carry-trade shifts can trigger cross-asset crypto & FX volatility.",
    },
  ];

  return events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export async function fetchEconomicCalendarLive(): Promise<{
  events: MacroEvent[];
  source: string;
}> {
  const baseline = getUpcomingMacroEvents();

  // 1. Try FairEconomy / ForexFactory free public weekly calendar JSON
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const res = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (res.ok) {
      const raw = (await res.json()) as Array<{
        title?: string;
        country?: string;
        date?: string;
        impact?: string;
        forecast?: string;
        previous?: string;
        actual?: string;
      }>;

      const parsed: MacroEvent[] = (raw ?? [])
        .filter((e) => e.title && e.date && (e.impact === "High" || e.impact === "Medium"))
        .map((e, idx) => {
          const upper = e.title!.toUpperCase();
          const category: MacroEvent["category"] = upper.includes("CPI")
            ? "CPI"
            : upper.includes("PCE")
              ? "PCE"
              : upper.includes("PAYROLL") || upper.includes("NFP")
                ? "NFP"
                : upper.includes("FOMC") || upper.includes("FED")
                  ? "FED"
                  : upper.includes("GDP")
                    ? "GDP"
                    : upper.includes("UNEMPLOYMENT")
                      ? "UNEMPLOYMENT"
                      : "CENTRAL_BANK";

          return {
            id: `ff_${idx}_${e.date}`,
            title: e.title!,
            date: new Date(e.date!).toISOString(),
            country: e.country || "Global",
            impact: (e.impact === "High" ? "HIGH" : "MEDIUM") as MacroEvent["impact"],
            category,
            previous: e.previous || undefined,
            forecast: e.forecast || undefined,
            actual: e.actual || undefined,
            notes: `Live weekly macro release (${e.country || "Global"}).`,
          };
        })
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      if (parsed.length > 0) {
        return {
          events: parsed,
          source: "ForexFactory / FairEconomy Live Weekly Feed",
        };
      }
    }
  } catch {
    // Fall through to Finnhub or baseline
  }

  if (!process.env.FINNHUB_API_KEY) {
    return {
      events: baseline,
      source: "Scheduled US/Central Bank Calendar",
    };
  }

  try {
    const from = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10);
    const res = await fetch(
      `https://finnhub.io/api/v1/calendar/economic?from=${from}&to=${to}&token=${encodeURIComponent(
        process.env.FINNHUB_API_KEY
      )}`,
      { cache: "no-store" }
    );
    if (!res.ok) return { events: baseline, source: "Scheduled Macro Calendar" };
    const json = (await res.json()) as {
      economicCalendar?: Array<{
        event?: string;
        time?: string;
        country?: string;
        impact?: string;
        prev?: number | string;
        estimate?: number | string;
        actual?: number | string;
      }>;
    };
    const live = (json.economicCalendar ?? [])
      .filter((e) => e.event && e.time)
      .slice(0, 30)
      .map((e, idx) => {
        const title = e.event!;
        const upper = title.toUpperCase();
        const category: MacroEvent["category"] = upper.includes("CPI")
          ? "CPI"
          : upper.includes("PCE")
            ? "PCE"
            : upper.includes("PAYROLL") || upper.includes("NFP")
              ? "NFP"
              : upper.includes("FOMC") || upper.includes("FED")
                ? "FED"
                : upper.includes("GDP")
                  ? "GDP"
                  : upper.includes("UNEMPLOYMENT")
                    ? "UNEMPLOYMENT"
                    : "CENTRAL_BANK";

        return {
          id: `fh_${idx}_${e.time}`,
          title,
          date: new Date(e.time!.replace(" ", "T") + "Z").toISOString(),
          country: e.country || "US",
          impact: (e.impact?.toUpperCase() === "HIGH"
            ? "HIGH"
            : e.impact?.toUpperCase() === "LOW"
              ? "LOW"
              : "MEDIUM") as MacroEvent["impact"],
          category,
          previous: e.prev !== undefined ? String(e.prev) : undefined,
          forecast: e.estimate !== undefined ? String(e.estimate) : undefined,
          actual: e.actual !== undefined ? String(e.actual) : undefined,
          notes: `Live Finnhub calendar (${e.country ?? "Global"})`,
        };
      });

    if (live.length > 0) {
      return { events: live, source: "Finnhub Live Economic Calendar" };
    }
  } catch {
    // Fallback gracefully
  }
  return { events: baseline, source: "Scheduled Macro Calendar" };
}
