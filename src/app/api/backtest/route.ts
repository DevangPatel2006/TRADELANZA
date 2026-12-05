import { NextResponse } from "next/server";
import { getOHLCV } from "@/lib/market/providers";
import { runBacktest } from "@/lib/quant/backtestEngine";
import type { BacktestConfig } from "@/types/trading";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const config = (await req.json()) as BacktestConfig;
    const { candles, source, isLive } = await getOHLCV(
      config.symbol || "BTC/USDT",
      config.timeframe || "1h",
      1500,
      false
    );

    const result = runBacktest(candles, config);
    return NextResponse.json({ result, source, isLive });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Backtest failed" },
      { status: 500 }
    );
  }
}
