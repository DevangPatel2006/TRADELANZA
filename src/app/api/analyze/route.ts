import { NextResponse } from "next/server";
import { analyzeInstrument, getWatchlist } from "@/lib/services/intelligenceService";
import type { Timeframe } from "@/types/trading";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VALID_TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m", "30m", "1h", "4h", "1d"];

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const symbol = (searchParams.get("symbol") || "BTC/USDT").toUpperCase();
    const tfParam = (searchParams.get("timeframe") || "15m") as Timeframe;
    const timeframe: Timeframe = VALID_TIMEFRAMES.includes(tfParam) ? tfParam : "15m";
    const refresh = searchParams.get("refresh") === "true";

    const watch = getWatchlist().find((w) => w.symbol === symbol);
    const result = await analyzeInstrument(
      symbol,
      watch?.displayName ?? symbol,
      timeframe,
      refresh
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to analyze instrument" },
      { status: 500 }
    );
  }
}
