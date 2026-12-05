import { NextResponse } from "next/server";
import { listAlerts } from "@/lib/alerts/alertEngine";
import { formatSessionLabel, getMarketSession } from "@/lib/market/sessions";
import { getUpcomingMacroEvents } from "@/lib/news/macroCalendar";
import { analyzeInstrument, ensureFreshNews } from "@/lib/services/intelligenceService";
import { getUserSettings } from "@/lib/services/settingsService";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const force = searchParams.get("refresh") === "true";

    const [btc, eth, gold, news] = await Promise.all([
      analyzeInstrument("BTC/USDT", "Bitcoin", "15m", force),
      analyzeInstrument("ETH/USDT", "Ethereum", "15m", force),
      analyzeInstrument("XAU/USD", "Gold Spot", "1h", force),
      ensureFreshNews(force),
    ]);

    const session = getMarketSession();
    const alerts = listAlerts(15);
    const settings = getUserSettings();
    const upcomingEvents = getUpcomingMacroEvents().slice(0, 4);

    return NextResponse.json({
      session,
      sessionLabel: formatSessionLabel(session),
      updatedAt: new Date().toISOString(),
      tickers: [btc.ticker, eth.ticker, gold.ticker],
      biases: [btc.biasReport, eth.biasReport, gold.biasReport],
      setups: [btc.setup, eth.setup, gold.setup],
      breakingNews: news.filter((n) => n.importanceScore >= settings.newsImportanceThreshold || news.indexOf(n) < 6).slice(0, 8),
      upcomingEvents,
      unreadAlertsCount: alerts.filter((a) => !a.read).length,
      settings,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load market overview" },
      { status: 500 }
    );
  }
}
