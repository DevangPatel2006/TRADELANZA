import crypto from "crypto";
import { getDb } from "@/lib/db";
import type { JournalAnalytics, JournalEntry } from "@/types/trading";

export function listJournalEntries(): JournalEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, setup_id, symbol, direction, source, status, timeframe, strategy, market_condition,
              entry_price, exit_price, stop_loss, take_profit, position_size_usd, pnl_usd, pnl_pct,
              r_multiple, notes, screenshot_data_url, opened_at, closed_at
       FROM journal_entries
       ORDER BY opened_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: r.id as string,
    setupId: (r.setup_id as string | null) ?? null,
    symbol: r.symbol as string,
    direction: r.direction as "LONG" | "SHORT",
    source: r.source as "AI_RECOMMENDED" | "MANUAL",
    status: r.status as "TAKEN" | "SKIPPED" | "CLOSED",
    timeframe: r.timeframe as JournalEntry["timeframe"],
    strategy: r.strategy as string,
    marketCondition: r.market_condition as JournalEntry["marketCondition"],
    entryPrice: Number(r.entry_price),
    exitPrice: r.exit_price !== null ? Number(r.exit_price) : null,
    stopLoss: r.stop_loss !== null ? Number(r.stop_loss) : null,
    takeProfit: r.take_profit !== null ? Number(r.take_profit) : null,
    positionSizeUsd: Number(r.position_size_usd),
    pnlUsd: r.pnl_usd !== null ? Number(r.pnl_usd) : null,
    pnlPct: r.pnl_pct !== null ? Number(r.pnl_pct) : null,
    rMultiple: r.r_multiple !== null ? Number(r.r_multiple) : null,
    notes: (r.notes as string) ?? "",
    screenshotDataUrl: (r.screenshot_data_url as string | null) ?? null,
    openedAt: r.opened_at as string,
    closedAt: (r.closed_at as string | null) ?? null,
  }));
}

export function createJournalEntry(
  input: Omit<JournalEntry, "id" | "pnlUsd" | "pnlPct" | "rMultiple" | "openedAt"> & {
    openedAt?: string;
  }
): JournalEntry {
  const db = getDb();
  const id = crypto.randomUUID();
  const openedAt = input.openedAt ?? new Date().toISOString();

  let pnlUsd: number | null = null;
  let pnlPct: number | null = null;
  let rMultiple: number | null = null;

  if (input.status === "CLOSED" && input.exitPrice !== null && input.entryPrice > 0) {
    const movePct =
      input.direction === "LONG"
        ? (input.exitPrice - input.entryPrice) / input.entryPrice
        : (input.entryPrice - input.exitPrice) / input.entryPrice;
    pnlPct = Number((movePct * 100).toFixed(2));
    pnlUsd = Number((input.positionSizeUsd * movePct).toFixed(2));

    if (input.stopLoss && Math.abs(input.entryPrice - input.stopLoss) > 0) {
      const riskMove = Math.abs(input.entryPrice - input.stopLoss) / input.entryPrice;
      rMultiple = Number((movePct / riskMove).toFixed(2));
    }
  }

  db.prepare(
    `INSERT INTO journal_entries
     (id, setup_id, symbol, direction, source, status, timeframe, strategy, market_condition,
      entry_price, exit_price, stop_loss, take_profit, position_size_usd, pnl_usd, pnl_pct,
      r_multiple, notes, screenshot_data_url, opened_at, closed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.setupId,
    input.symbol,
    input.direction,
    input.source,
    input.status,
    input.timeframe,
    input.strategy,
    input.marketCondition,
    input.entryPrice,
    input.exitPrice,
    input.stopLoss,
    input.takeProfit,
    input.positionSizeUsd,
    pnlUsd,
    pnlPct,
    rMultiple,
    input.notes,
    input.screenshotDataUrl,
    openedAt,
    input.status === "CLOSED" ? input.closedAt ?? new Date().toISOString() : null
  );

  return {
    ...input,
    id,
    pnlUsd,
    pnlPct,
    rMultiple,
    openedAt,
  };
}

export function closeJournalEntry(id: string, exitPrice: number, notes?: string): JournalEntry | null {
  const db = getDb();
  const existing = listJournalEntries().find((e) => e.id === id);
  if (!existing) return null;

  const movePct =
    existing.direction === "LONG"
      ? (exitPrice - existing.entryPrice) / existing.entryPrice
      : (existing.entryPrice - exitPrice) / existing.entryPrice;
  const pnlPct = Number((movePct * 100).toFixed(2));
  const pnlUsd = Number((existing.positionSizeUsd * movePct).toFixed(2));
  let rMultiple: number | null = null;
  if (existing.stopLoss && Math.abs(existing.entryPrice - existing.stopLoss) > 0) {
    const riskMove = Math.abs(existing.entryPrice - existing.stopLoss) / existing.entryPrice;
    rMultiple = Number((movePct / riskMove).toFixed(2));
  }
  const closedAt = new Date().toISOString();
  const nextNotes = notes !== undefined ? notes : existing.notes;

  db.prepare(
    `UPDATE journal_entries
     SET status = 'CLOSED', exit_price = ?, pnl_usd = ?, pnl_pct = ?, r_multiple = ?, notes = ?, closed_at = ?
     WHERE id = ?`
  ).run(exitPrice, pnlUsd, pnlPct, rMultiple, nextNotes, closedAt, id);

  return {
    ...existing,
    status: "CLOSED",
    exitPrice,
    pnlUsd,
    pnlPct,
    rMultiple,
    notes: nextNotes,
    closedAt,
  };
}

export function deleteJournalEntry(id: string): void {
  const db = getDb();
  db.prepare("DELETE FROM journal_entries WHERE id = ?").run(id);
}

export function computeJournalAnalytics(entries: JournalEntry[]): JournalAnalytics {
  const closed = entries.filter((e) => e.status === "CLOSED" && e.pnlUsd !== null);
  const wins = closed.filter((e) => (e.pnlUsd ?? 0) > 0);
  const losses = closed.filter((e) => (e.pnlUsd ?? 0) <= 0);

  const netPnlUsd = Number(closed.reduce((a, e) => a + (e.pnlUsd ?? 0), 0).toFixed(2));
  const grossWin = wins.reduce((a, e) => a + (e.pnlUsd ?? 0), 0);
  const grossLoss = Math.abs(losses.reduce((a, e) => a + (e.pnlUsd ?? 0), 0));
  const profitFactor =
    grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? 9.99 : 0;

  const rList = closed.map((e) => e.rMultiple).filter((r): r is number => r !== null);
  const avgRR =
    rList.length > 0 ? Number((rList.reduce((a, b) => a + b, 0) / rList.length).toFixed(2)) : 0;

  // Max drawdown on cumulative PnL
  let cum = 0;
  let peak = 0;
  let maxDd = 0;
  for (const t of [...closed].reverse()) {
    cum += t.pnlUsd ?? 0;
    if (cum > peak) peak = cum;
    if (peak - cum > maxDd) maxDd = peak - cum;
  }

  const groupMetrics = (keyFn: (e: JournalEntry) => string) => {
    const map = new Map<string, JournalEntry[]>();
    for (const e of closed) {
      const k = keyFn(e);
      const arr = map.get(k) ?? [];
      arr.push(e);
      map.set(k, arr);
    }
    return Array.from(map.entries()).map(([k, list]) => {
      const w = list.filter((x) => (x.pnlUsd ?? 0) > 0).length;
      const pnl = Number(list.reduce((a, x) => a + (x.pnlUsd ?? 0), 0).toFixed(2));
      return {
        key: k,
        trades: list.length,
        winRatePct: Number(((w / list.length) * 100).toFixed(1)),
        netPnlUsd: pnl,
      };
    });
  };

  const byAsset = groupMetrics((e) => e.symbol).sort((a, b) => b.netPnlUsd - a.netPnlUsd);
  const byTf = groupMetrics((e) => e.timeframe).sort((a, b) => b.netPnlUsd - a.netPnlUsd);
  const byStrategy = groupMetrics((e) => e.strategy).map((x) => ({
    strategy: x.key,
    trades: x.trades,
    winRatePct: x.winRatePct,
    netPnlUsd: x.netPnlUsd,
  }));
  const byCondition = groupMetrics((e) => e.marketCondition).map((x) => ({
    condition: x.key,
    trades: x.trades,
    winRatePct: x.winRatePct,
    netPnlUsd: x.netPnlUsd,
  }));

  const aiClosed = closed.filter((e) => e.source === "AI_RECOMMENDED");
  const manualClosed = closed.filter((e) => e.source === "MANUAL");

  return {
    totalTrades: entries.length,
    closedTrades: closed.length,
    takenCount: entries.filter((e) => e.status === "TAKEN" || e.status === "CLOSED").length,
    skippedCount: entries.filter((e) => e.status === "SKIPPED").length,
    winningTrades: wins.length,
    losingTrades: losses.length,
    winRatePct:
      closed.length > 0 ? Number(((wins.length / closed.length) * 100).toFixed(1)) : 0,
    netPnlUsd,
    avgRR,
    profitFactor,
    maxDrawdownUsd: Number(maxDd.toFixed(2)),
    bestAsset: byAsset[0]?.key ?? null,
    bestTimeframe: byTf[0]?.key ?? null,
    byStrategy,
    byCondition,
    aiVsManual: {
      aiTrades: aiClosed.length,
      aiWinRatePct:
        aiClosed.length > 0
          ? Number(
              (
                (aiClosed.filter((e) => (e.pnlUsd ?? 0) > 0).length / aiClosed.length) *
                100
              ).toFixed(1)
            )
          : 0,
      aiNetPnlUsd: Number(aiClosed.reduce((a, e) => a + (e.pnlUsd ?? 0), 0).toFixed(2)),
      manualTrades: manualClosed.length,
      manualWinRatePct:
        manualClosed.length > 0
          ? Number(
              (
                (manualClosed.filter((e) => (e.pnlUsd ?? 0) > 0).length / manualClosed.length) *
                100
              ).toFixed(1)
            )
          : 0,
      manualNetPnlUsd: Number(manualClosed.reduce((a, e) => a + (e.pnlUsd ?? 0), 0).toFixed(2)),
    },
  };
}
