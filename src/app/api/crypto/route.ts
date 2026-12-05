import { NextResponse } from "next/server";
import { getCryptoIntelligenceReport } from "@/lib/services/intelligenceService";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const report = await getCryptoIntelligenceReport();
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load Crypto Intelligence" },
      { status: 500 }
    );
  }
}
