"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  MarketBiasReport,
  MarketRegime,
  TradeSetup,
} from "@/types/trading";

export function regimeBadgeClass(regime: MarketRegime): string {
  switch (regime) {
    case "BULLISH":
      return "bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30";
    case "BEARISH":
      return "bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/30";
    case "HIGH_VOLATILITY":
      return "bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30";
    default:
      return "bg-[#64748B]/15 text-[#94A3B8] border-[#64748B]/30";
  }
}

export function formatMinutes(mins: number | null): string {
  if (mins === null) return "N/A";
  if (mins < 60) return `${Math.round(mins)}m`;
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function MarketBiasCard({ report }: { report: MarketBiasReport }) {
  const [expanded, setExpanded] = useState(true);

  return (
    <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#E6EBF2]">
              {report.symbol} Market Intelligence
            </h3>
            <span
              className={`px-2 py-0.5 text-[11px] font-mono font-semibold rounded border ${regimeBadgeClass(
                report.overallBias
              )}`}
            >
              {report.overallBias.replace("_", " ")}
            </span>
          </div>
          <p className="text-[11px] text-[#8B95A7] mt-0.5">
            Analyzed {new Date(report.analyzedAt).toLocaleTimeString()}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-[#8B95A7]">
              AI Confidence
            </div>
            <div className="text-base font-mono font-semibold text-[#E6EBF2] tabular-nums">
              {report.confidence}/100
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="p-1.5 rounded border border-[#1E2532] text-[#8B95A7] hover:text-[#E6EBF2]"
            aria-label="Toggle bias details"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Multi-timeframe Bias Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {report.timeframes.map((tf) => (
          <div
            key={tf.timeframe}
            className="rounded border border-[#1E2532] bg-[#0B0E14] px-2.5 py-2"
          >
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-[#8B95A7] uppercase">{tf.timeframe}</span>
              <span
                className={
                  tf.bias === "BULLISH"
                    ? "text-[#10B981] font-semibold"
                    : tf.bias === "BEARISH"
                      ? "text-[#EF4444] font-semibold"
                      : "text-[#F59E0B]"
                }
              >
                {tf.bias}
              </span>
            </div>
            <div className="text-[10px] text-[#64748B] mt-1 truncate" title={tf.summary}>
              Conf {tf.confidence}/100 · {tf.trend}
            </div>
          </div>
        ))}
      </div>

      {report.mtfConflict && report.mtfConflictDetail && (
        <div className="flex items-start gap-2 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-2.5 text-xs text-[#FCD34D]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#F59E0B]" />
          <span>{report.mtfConflictDetail}</span>
        </div>
      )}

      {expanded && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded bg-[#0B0E14] border border-[#1E2532] p-2">
              <div className="text-[10px] text-[#8B95A7]">Trend</div>
              <div className="font-medium mt-0.5">{report.trend}</div>
            </div>
            <div className="rounded bg-[#0B0E14] border border-[#1E2532] p-2">
              <div className="text-[10px] text-[#8B95A7]">News Sentiment</div>
              <div
                className={`font-medium mt-0.5 ${
                  report.newsSentiment === "BULLISH"
                    ? "text-[#10B981]"
                    : report.newsSentiment === "BEARISH"
                      ? "text-[#EF4444]"
                      : "text-[#94A3B8]"
                }`}
              >
                {report.newsSentiment}
              </div>
            </div>
            <div className="rounded bg-[#0B0E14] border border-[#1E2532] p-2">
              <div className="text-[10px] text-[#8B95A7]">Structure</div>
              <div className="font-medium mt-0.5 truncate">{report.technicalStructure}</div>
            </div>
            <div className="rounded bg-[#0B0E14] border border-[#1E2532] p-2">
              <div className="text-[10px] text-[#8B95A7]">Volatility</div>
              <div className="font-medium mt-0.5 truncate">{report.volatility}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#E6EBF2]">
                Supporting Evidence
              </div>
              <ul className="space-y-1 text-[#8B95A7]">
                {[...report.mainReasons, ...report.supportingEvidence].slice(0, 4).map((r, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <span className="text-[#10B981] mt-0.5">•</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#E6EBF2]">
                Contradicting / Risk Factors
              </div>
              {report.contradictingEvidence.length === 0 ? (
                <p className="text-[#64748B]">No major contradicting technical flags.</p>
              ) : (
                <ul className="space-y-1 text-[#8B95A7]">
                  {report.contradictingEvidence.map((r, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-[#F59E0B] mt-0.5">•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs border-t border-[#1E2532] pt-3">
            <div>
              <span className="text-[#10B981] font-medium">Bullish Scenario: </span>
              <span className="text-[#8B95A7]">{report.bullishScenario}</span>
            </div>
            <div>
              <span className="text-[#EF4444] font-medium">Bearish Scenario: </span>
              <span className="text-[#8B95A7]">{report.bearishScenario}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-t border-[#1E2532] pt-2.5 text-[#8B95A7]">
            <div>
              <span className="text-[#F59E0B] font-medium">Invalidation: </span>
              {report.invalidationCondition}
            </div>
            <div className="font-mono text-[10px]">
              S: {report.keySupport.slice(0, 2).join(", ") || "N/A"} | R:{" "}
              {report.keyResistance.slice(0, 2).join(", ") || "N/A"}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function TradeSetupCard({
  setup,
  onSaveToJournal,
}: {
  setup: TradeSetup;
  onSaveToJournal?: (setup: TradeSetup) => void;
}) {
  const [showChecklist, setShowChecklist] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  const handleSave = () => {
    if (onSaveToJournal) {
      onSaveToJournal(setup);
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2500);
    }
  };

  const hv = setup.historicalValidation;

  return (
    <div className="rounded-lg border border-[#1E2532] bg-[#0E1219] p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-[#E6EBF2]">
              {setup.symbol} ({setup.timeframe})
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                setup.direction === "LONG"
                  ? "bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30"
                  : setup.direction === "SHORT"
                    ? "bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/30"
                    : "bg-[#64748B]/15 text-[#94A3B8] border-[#64748B]/30"
              }`}
            >
              {setup.direction === "NO_TRADE" ? "NO TRADE" : setup.direction}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                setup.status === "CONFIRMED"
                  ? "bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30"
                  : setup.status === "INVALIDATED"
                    ? "bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/30"
                    : "bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30"
              }`}
            >
              {setup.status.replace("_", " ")}
            </span>
          </div>
          <div className="text-xs text-[#8B95A7] mt-1">{setup.setupType}</div>
        </div>

        <div className="flex items-center gap-2">
          {setup.direction !== "NO_TRADE" && onSaveToJournal && (
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#263042] bg-[#141923] hover:bg-[#1A2230] text-[11px] font-medium text-[#E6EBF2] min-h-[36px]"
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-[#10B981]" />
              {savedMsg ? "Saved" : "Save to Journal"}
            </button>
          )}
        </div>
      </div>

      {/* NO TRADE or Trade Levels */}
      {setup.direction === "NO_TRADE" ? (
        <div className="rounded border border-[#1E2532] bg-[#0B0E14] p-3 text-xs text-[#8B95A7] space-y-1.5">
          <div className="font-semibold text-[#E6EBF2]">
            Standing Aside — Unclear / Conflicting Conditions
          </div>
          {setup.reasons.map((r, i) => (
            <p key={i}>• {r}</p>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-xs tabular-nums">
          <div className="rounded border border-[#1E2532] bg-[#0B0E14] p-2.5">
            <div className="text-[10px] text-[#8B95A7]">Entry Zone</div>
            <div className="font-semibold text-[#E6EBF2] mt-0.5">
              {setup.entryMin} – {setup.entryMax}
            </div>
          </div>
          <div className="rounded border border-[#EF4444]/30 bg-[#EF4444]/5 p-2.5">
            <div className="text-[10px] text-[#EF4444]">Stop Loss</div>
            <div className="font-semibold text-[#EF4444] mt-0.5">{setup.stopLoss}</div>
          </div>
          <div className="rounded border border-[#1E2532] bg-[#0B0E14] p-2.5">
            <div className="text-[10px] text-[#8B95A7]">Risk : Reward / Conf</div>
            <div className="font-semibold text-[#E6EBF2] mt-0.5">
              1:{setup.riskReward} · {setup.aiConfidence}/100
            </div>
          </div>
          <div className="rounded border border-[#10B981]/25 bg-[#10B981]/5 p-2.5">
            <div className="text-[10px] text-[#10B981]">Take Profit 1</div>
            <div className="font-semibold text-[#10B981] mt-0.5">{setup.tp1}</div>
          </div>
          <div className="rounded border border-[#10B981]/25 bg-[#10B981]/5 p-2.5">
            <div className="text-[10px] text-[#10B981]">Take Profit 2</div>
            <div className="font-semibold text-[#10B981] mt-0.5">{setup.tp2}</div>
          </div>
          <div className="rounded border border-[#10B981]/25 bg-[#10B981]/5 p-2.5">
            <div className="text-[10px] text-[#10B981]">Take Profit 3</div>
            <div className="font-semibold text-[#10B981] mt-0.5">{setup.tp3}</div>
          </div>
        </div>
      )}

      {/* Historical Trade Validation Section */}
      {hv && (
        <div className="rounded border border-[#1E2532] bg-[#0B0E14] p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E6EBF2]">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              Historical Setup Validation
            </div>
            <div className="text-[10px] font-mono text-[#8B95A7]">
              n={hv.totalOccurrences} ({hv.inSampleOccurrences} IS / {hv.outOfSampleOccurrences} OOS)
            </div>
          </div>

          {hv.lowSampleSize && hv.sampleWarning && (
            <div className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2.5 py-1.5 text-[11px] text-[#FCD34D]">
              {hv.sampleWarning}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono tabular-nums">
            <div>
              <div className="text-[10px] text-[#8B95A7]">Win Rate (95% CI)</div>
              <div className="font-semibold text-[#E6EBF2]">
                {hv.winRatePct}%{" "}
                <span className="text-[10px] text-[#64748B]">
                  [{hv.winRateCI95[0]}–{hv.winRateCI95[1]}%]
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#8B95A7]">Expectancy / PF</div>
              <div
                className={`font-semibold ${
                  hv.expectancyR >= 0 ? "text-[#10B981]" : "text-[#EF4444]"
                }`}
              >
                {hv.expectancyR > 0 ? `+${hv.expectancyR}` : hv.expectancyR}R · PF {hv.profitFactor}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#8B95A7]">TP1 / TP2 / SL</div>
              <div className="font-semibold text-[#E6EBF2]">
                {hv.tp1HitRatePct}% / {hv.tp2HitRatePct}% / {hv.slHitRatePct}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-[#8B95A7]">MFE / MAE / MaxDD</div>
              <div className="font-semibold text-[#E6EBF2]">
                +{hv.mfeAvgPct}% / -{hv.maeAvgPct}% / {hv.maxDrawdownPct}%
              </div>
            </div>
          </div>

          {/* Expected Historical Duration Distribution */}
          <div className="border-t border-[#1E2532] pt-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#E6EBF2] mb-2">
              <Clock className="h-3.5 w-3.5 text-[#38BDF8]" />
              Historical Duration Distribution
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
              {hv.durationDistribution.map((d) => (
                <div key={d.target} className="rounded bg-[#0E1219] border border-[#1E2532] p-2">
                  <div className="text-[#8B95A7] text-[10px]">
                    {d.target.replace("_", " ")} ({d.hitPct}%)
                  </div>
                  <div className="text-[#E6EBF2] mt-0.5">
                    Med {formatMinutes(d.medianMinutes)} · Avg {formatMinutes(d.avgMinutes)}
                  </div>
                  <div className="text-[9px] text-[#64748B]">
                    IQR {formatMinutes(d.p25Minutes)}–{formatMinutes(d.p75Minutes)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="text-[10px] text-[#64748B] flex flex-wrap justify-between gap-2">
            <span>
              Range: {hv.testingDateRange.start.slice(0, 10)} →{" "}
              {hv.testingDateRange.end.slice(0, 10)} ({hv.testingDateRange.barsEvaluated} bars,{" "}
              {hv.feesPctPerSide}% fee + {hv.slippagePctPerSide}% slip/side)
            </span>
            {hv.outOfSampleWinRatePct !== null && (
              <span>Out-of-Sample Win Rate: {hv.outOfSampleWinRatePct}%</span>
            )}
          </div>
          <p className="text-[10px] text-[#64748B] italic">{hv.evidenceDisclaimer}</p>
        </div>
      )}

      {/* 12-Step Validation Checklist Toggle */}
      <div>
        <button
          type="button"
          onClick={() => setShowChecklist(!showChecklist)}
          className="text-[11px] font-mono text-[#8B95A7] hover:text-[#E6EBF2] flex items-center gap-1"
        >
          {showChecklist ? "Hide" : "Inspect"} 12-Step Validation Rules (
          {setup.validationChecklist.filter((c) => c.passed).length}/12 passed)
        </button>

        {showChecklist && (
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
            {setup.validationChecklist.map((c) => (
              <div
                key={c.step}
                className="flex items-start gap-2 rounded border border-[#1E2532] bg-[#0B0E14] p-2"
              >
                {c.passed ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-[#EF4444] shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-medium text-[#E6EBF2]">
                    {c.step}. {c.label}
                  </div>
                  <div className="text-[#8B95A7] text-[10px]">{c.detail}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
