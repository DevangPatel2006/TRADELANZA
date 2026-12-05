import { NextResponse } from "next/server";
import { getUpcomingMacroEvents } from "@/lib/news/macroCalendar";
import { analyzeInstrument } from "@/lib/services/intelligenceService";
import type { Timeframe } from "@/types/trading";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TRADE_INSTRUMENTS = [
  { symbol: "BTC/USDT", displayName: "Bitcoin" },
  { symbol: "ETH/USDT", displayName: "Ethereum" },
  { symbol: "XAU/USD", displayName: "Gold (XAU/USD)" },
  { symbol: "SOL/USDT", displayName: "Solana" },
  { symbol: "BNB/USDT", displayName: "BNB" },
  { symbol: "XRP/USDT", displayName: "XRP" },
];

const STATUS_RANK: Record<string, number> = {
  CONFIRMED: 0,
  AWAITING_CONFIRMATION: 1,
  DEVELOPING: 2,
  WATCHING: 3,
  INVALIDATED: 4,
  EXPIRED: 5,
};

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const tfParam = (searchParams.get("timeframe") || "15m") as Timeframe;
    const timeframe: Timeframe = ["5m", "15m", "30m", "1h", "4h"].includes(tfParam)
      ? tfParam
      : "15m";
    const refresh = searchParams.get("refresh") === "true";

    const results = await Promise.all(
      TRADE_INSTRUMENTS.map((inst) =>
        analyzeInstrument(inst.symbol, inst.displayName, timeframe, refresh)
      )
    );

    const sorted = results
      .map((r) => ({
        ticker: r.ticker,
        freshness: r.freshness,
        source: r.source,
        biasReport: r.biasReport,
        setup: r.setup,
      }))
      .sort((a, b) => {
        const rankDiff =
          (STATUS_RANK[a.setup.status] ?? 9) - (STATUS_RANK[b.setup.status] ?? 9);
        if (rankDiff !== 0) return rankDiff;
        return b.setup.aiConfidence - a.setup.aiConfidence;
      });

    const imminentMacro = getUpcomingMacroEvents().find((ev) => {
      const diff = new Date(ev.date).getTime() - Date.now();
      return ev.impact === "HIGH" && diff > 0 && diff < 24 * 3600_000;
    });

    return NextResponse.json({
      timeframe,
      scannedAt: new Date().toISOString(),
      imminentMacro: imminentMacro ?? null,
      trades: sorted,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load live trades" },
      { status: 500 }
    );
  }
}
