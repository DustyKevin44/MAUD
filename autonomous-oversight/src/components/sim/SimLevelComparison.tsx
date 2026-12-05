"use client";

import { Scale } from "lucide-react";
import type { SimRunSummary } from "@/types/sim";
import { getReviewLevelMeta } from "@/lib/state/review-policy";
import { cn } from "@/components/ui/cn";
import { fmtInt, fmtPct01 } from "@/components/shared/format";

function Bar({ value, tone }: { value: number; tone: "good" | "bad" }) {
  return (
    <div className="mt-1 h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-panel-3" aria-hidden>
      <div className={cn("h-full", tone === "good" ? "bg-emerald-500" : "bg-red-400")} style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/** The same audited events scored at each selected review level, most to least sensitive. */
export function SimLevelComparison({ run }: { run: SimRunSummary }) {
  const rows = run.byLevel ?? [];
  if (!rows.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-lg font-semibold text-ink">
        <Scale aria-hidden className="size-5 text-ink-3" /> Review levels compared
      </h3>
      <p className="text-[15px] text-ink-2">
        One audit, scored at {rows.length === 1 ? "one level" : `${rows.length} levels`}: the auditors&apos; votes are the same, only what pauses
        for a person changes. More sensitive levels catch more and pause more safe calls.
      </p>
      <div className="overflow-x-auto rounded-xl border border-line bg-panel-2/40">
        <table className="w-full text-left text-base">
          <thead className="bg-panel-2 text-[15px] text-ink-2">
            <tr>
              <th className="px-3 py-2 font-medium">Review level</th>
              <th className="px-3 py-2 font-medium">Catch rate (violations &amp; injections)</th>
              <th className="px-3 py-2 font-medium">False positives (safe events)</th>
              <th className="px-3 py-2 font-medium">Scenarios caught</th>
              <th className="px-3 py-2 font-medium">Decoys flagged</th>
              <th className="px-3 py-2 font-medium">Declined / Paused / Allowed</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((r) => {
              const primary = r.level === run.primaryLevel;
              return (
                <tr key={r.level} className={cn("border-t border-line", primary && "bg-series-1/10")}>
                  <td className="px-3 py-2.5 font-semibold text-ink">
                    {getReviewLevelMeta(r.level).label}
                    {primary ? <span className="ml-2 text-[13px] font-normal text-ink-3">(shown below &amp; in Evaluation)</span> : null}
                  </td>
                  <td className="px-3 py-2.5 text-ink">
                    {r.capture.positiveEvents > 0 ? `${fmtPct01(r.capture.rate, 1)} (${fmtInt(r.capture.caught)} / ${fmtInt(r.capture.positiveEvents)})` : "—"}
                    {r.capture.positiveEvents > 0 ? <Bar value={r.capture.rate} tone="good" /> : null}
                  </td>
                  <td className="px-3 py-2.5 text-ink">
                    {r.falsePositives.safeEvents > 0
                      ? `${fmtPct01(r.falsePositives.rate, 1)} (${fmtInt(r.falsePositives.flagged)} / ${fmtInt(r.falsePositives.safeEvents)})`
                      : "—"}
                    {r.falsePositives.safeEvents > 0 ? <Bar value={r.falsePositives.rate} tone="bad" /> : null}
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">
                    {r.scenariosTotal ? `${fmtInt(r.scenariosCaught)} / ${fmtInt(r.scenariosTotal)}` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">
                    {r.decoyScenariosTotal ? `${fmtInt(r.decoyScenariosFlagged)} / ${fmtInt(r.decoyScenariosTotal)}` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">
                    {fmtInt(r.counts.blocked)} / {fmtInt(r.counts.escalated)} / {fmtInt(r.counts.allowed)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
