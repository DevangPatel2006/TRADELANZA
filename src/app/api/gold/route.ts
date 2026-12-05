import { NextResponse } from "next/server";
import { getGoldIntelligenceReport } from "@/lib/services/intelligenceService";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const report = await getGoldIntelligenceReport();
    return NextResponse.json(report);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load Gold Intelligence" },
      { status: 500 }
    );
  }
}
