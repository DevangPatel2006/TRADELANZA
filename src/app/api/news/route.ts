import { NextResponse } from "next/server";
import { getOHLCV } from "@/lib/market/providers";
import { buildNewsTimeline, queryNewsArchive } from "@/lib/news/providers";
import { ensureFreshNews } from "@/lib/services/intelligenceService";
import type { NewsTag, SentimentLabel } from "@/types/trading";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const refresh = searchParams.get("refresh") === "true";
    const search = searchParams.get("search") || "";
    const tag = (searchParams.get("tag") || "ALL") as NewsTag | "ALL";
    const sentiment = (searchParams.get("sentiment") || "ALL") as SentimentLabel | "ALL";
    const sort = (searchParams.get("sort") === "importance" ? "importance" : "newest") as
      | "newest"
      | "importance";
    const includeTimeline = searchParams.get("timeline") === "true";

    await ensureFreshNews(refresh);
    const articles = queryNewsArchive({ search, tag, sentiment, sort, limit: 100 });

    let timeline = undefined;
    if (includeTimeline) {
      const [btc1h, gold1h] = await Promise.all([
        getOHLCV("BTC/USDT", "1h", 300, false),
        getOHLCV("XAU/USD", "1h", 300, false),
      ]);
      timeline = buildNewsTimeline(articles, btc1h.candles, gold1h.candles);
    }

    return NextResponse.json({
      articles,
      timeline,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch news" },
      { status: 500 }
    );
  }
}
