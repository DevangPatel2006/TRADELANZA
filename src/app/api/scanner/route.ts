import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCategoryForSymbol } from "@/lib/market/providers";
import { analyzeInstrument, getWatchlist } from "@/lib/services/intelligenceService";
import type { Timeframe } from "@/types/trading";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const timeframe = (searchParams.get("timeframe") || "15m") as Timeframe;
    const refresh = searchParams.get("refresh") === "true";

    const watchlist = getWatchlist();
    const results = await Promise.all(
      watchlist.map((w) => analyzeInstrument(w.symbol, w.displayName, timeframe, refresh))
    );

    return NextResponse.json({
      watchlist,
      timeframe,
      scannedAt: new Date().toISOString(),
      items: results.map((r) => ({
        ticker: r.ticker,
        biasReport: r.biasReport,
        setup: r.setup,
        technicals: {
          rsi14: r.entrySnapshot.rsi14,
          emaAlignment: r.entrySnapshot.emaAlignment,
          trendStructure: r.entrySnapshot.trendStructure,
          breakoutState: r.entrySnapshot.breakoutState,
          rsiDivergence: r.entrySnapshot.rsiDivergence,
          volatilityRegime: r.entrySnapshot.volatilityRegime,
        },
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Scanner failed" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { symbol?: string; displayName?: string };
    const symbol = (body.symbol || "").trim().toUpperCase();
    if (!symbol || symbol.length < 3 || symbol.length > 18) {
      return NextResponse.json({ error: "Invalid symbol (e.g. AVAX/USDT)" }, { status: 400 });
    }
    const db = getDb();
    const category = getCategoryForSymbol(symbol);
    const displayName = (body.displayName || symbol.split("/")[0]).trim();
    db.prepare(
      "INSERT OR IGNORE INTO watchlist (symbol, display_name, category, created_at) VALUES (?, ?, ?, ?)"
    ).run(symbol, displayName, category, Date.now());
    return NextResponse.json({ ok: true, watchlist: getWatchlist() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add watchlist instrument" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const symbol = (searchParams.get("symbol") || "").trim().toUpperCase();
    if (!symbol) return NextResponse.json({ error: "Symbol required" }, { status: 400 });
    const db = getDb();
    db.prepare("DELETE FROM watchlist WHERE symbol = ?").run(symbol);
    return NextResponse.json({ ok: true, watchlist: getWatchlist() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove watchlist instrument" },
      { status: 500 }
    );
  }
}
