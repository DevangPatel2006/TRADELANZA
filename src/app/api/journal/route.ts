import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/infra/resilience";
import { recordAuditLog, requireAuthIfEnabled } from "@/lib/infra/security";
import {
  closeJournalEntry,
  computeJournalAnalytics,
  createJournalEntry,
  deleteJournalEntry,
  listJournalEntries,
} from "@/lib/services/journalService";
import type { JournalEntry } from "@/types/trading";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const entries = listJournalEntries();
    const analytics = computeJournalAnalytics(entries);
    return NextResponse.json({ entries, analytics });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load journal" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const rl = checkRateLimit("journal_mut", 40, 60_000);
    if (!rl.allowed) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    const auth = requireAuthIfEnabled(req);
    if (!auth.authorized) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = (await req.json()) as Partial<JournalEntry>;
    if (!body.symbol || !body.direction || !body.entryPrice) {
      return NextResponse.json(
        { error: "symbol, direction, and entryPrice are required" },
        { status: 400 }
      );
    }

    const entry = createJournalEntry({
      setupId: body.setupId ?? null,
      symbol: body.symbol.toUpperCase(),
      direction: body.direction,
      source: body.source ?? "MANUAL",
      status: body.status ?? "TAKEN",
      timeframe: body.timeframe ?? "15m",
      strategy: body.strategy ?? "Manual Discretionary",
      marketCondition: body.marketCondition ?? "UNCERTAIN",
      entryPrice: Number(body.entryPrice),
      exitPrice: body.exitPrice !== undefined && body.exitPrice !== null ? Number(body.exitPrice) : null,
      stopLoss: body.stopLoss !== undefined && body.stopLoss !== null ? Number(body.stopLoss) : null,
      takeProfit: body.takeProfit !== undefined && body.takeProfit !== null ? Number(body.takeProfit) : null,
      positionSizeUsd: Number(body.positionSizeUsd ?? 1000),
      notes: body.notes ?? "",
      screenshotDataUrl: body.screenshotDataUrl ?? null,
      closedAt: body.closedAt ?? null,
    });

    recordAuditLog("JOURNAL_CREATED", auth.actor, `${entry.symbol} ${entry.direction} (${entry.source})`);
    const entries = listJournalEntries();
    return NextResponse.json({ entry, entries, analytics: computeJournalAnalytics(entries) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save journal entry" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as { id?: string; exitPrice?: number; notes?: string };
    if (!body.id || body.exitPrice === undefined) {
      return NextResponse.json({ error: "id and exitPrice are required" }, { status: 400 });
    }
    const updated = closeJournalEntry(body.id, Number(body.exitPrice), body.notes);
    if (!updated) return NextResponse.json({ error: "Entry not found" }, { status: 404 });

    const entries = listJournalEntries();
    return NextResponse.json({ entry: updated, entries, analytics: computeJournalAnalytics(entries) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to close journal entry" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = requireAuthIfEnabled(req);
    if (!auth.authorized) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
    deleteJournalEntry(id);
    recordAuditLog("JOURNAL_DELETED", auth.actor, `Deleted journal entry ${id}`);
    const entries = listJournalEntries();
    return NextResponse.json({ entries, analytics: computeJournalAnalytics(entries) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete journal entry" },
      { status: 500 }
    );
  }
}
