import { NextResponse } from "next/server";
import { fetchEconomicCalendarLive } from "@/lib/news/macroCalendar";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await fetchEconomicCalendarLive();
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load economic calendar" },
      { status: 500 }
    );
  }
}
