"use client";

import { LoaderCircle, RotateCcw, WifiOff } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { Button } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Card";
import { fmtInt, fmtPct100 } from "@/components/shared/format";
import { deriveAuditorMode } from "@/components/DashboardHeader";
import type { AlertsVM, VerdictVM } from "@/lib/ui/adapters";
import { fmtWhen } from "@/components/oversight/time";

function plural(n: number, one: string, many: string) {
  return `${fmtInt(n)} ${n === 1 ? one : many}`;
}

function headline(n: number): string {
  if (n === 0) return "Nothing needs a human";
  return `${fmtInt(n)} ${n === 1 ? "thing needs" : "things need"} a human`;
}

const MODE_LABEL = { llm: "Claude", "offline-heuristic": "Heuristic", mixed: "Claude + heuristic" } as const;

/** The verdict: how many items need a person, out of how many actions, and how much reading that saves. */
export function VerdictHeader({
  data,
  verdict,
  alerts,
  lastDecision,
  error,
  refreshing,
  onRefresh,
}: {
  data: DashboardData;
  verdict: VerdictVM;
  alerts: AlertsVM;
  lastDecision: GateDecision | null;
  error: string | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const auditor = deriveAuditorMode(lastDecision, data);
  const c = alerts.counts;

  return (
    <section aria-labelledby="verdict-title" className="rounded-[12px] border border-line bg-panel p-5 sm:p-8">
      <Eyebrow>
        {data.workspace.meta.companyName} · {verdict.days} days run by AI agents
      </Eyebrow>
      <h1 id="verdict-title" className="mt-2 text-[28px] leading-[1.15] font-bold tracking-tight text-ink sm:text-[40px] sm:leading-[1.1]">
        {headline(verdict.needHuman)}
      </h1>
      <p className="mt-2 max-w-3xl text-[15px] text-ink-2">
        {plural(c.blocked, "action was", "actions were")} blocked and {plural(c.paused, "was", "were")} paused before they ran.
        The review panel found {plural(c.detected, "pattern", "patterns")} across days.
      </p>

      <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-line pt-5 sm:grid-cols-3">
        <div>
          <dt className="text-eyebrow uppercase text-ink-3">Actions checked</dt>
          <dd className="mt-1 text-[24px] font-bold tabular-nums text-ink">{fmtInt(verdict.actionsChecked)}</dd>
        </div>
        <div>
          <dt className="text-eyebrow uppercase text-ink-3">Items to read</dt>
          <dd className="mt-1 text-[24px] font-bold tabular-nums text-ink">{fmtInt(verdict.needHuman)}</dd>
        </div>
        {verdict.readingReductionPct != null ? (
          <div>
            <dt className="text-eyebrow uppercase text-ink-3">Less to read than the raw log</dt>
            <dd className="mt-1 text-[24px] font-bold tabular-nums text-ink">{fmtPct100(verdict.readingReductionPct)}</dd>
          </div>
        ) : null}
      </dl>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-[13px] text-ink-3">
          {data.source === "generated" ? "Simulation data" : "Mock fixture (generated data not found)"}
          <span aria-hidden> · </span>
          Auditors: {auditor ? MODE_LABEL[auditor.mode] : "—"}
          {auditor?.model ? ` (${auditor.model})` : ""}
          <span aria-hidden> · </span>
          Batch audit {fmtWhen(verdict.auditedAt)}
        </p>
        <div className="flex items-center gap-2">
          {error ? (
            <span role="status" title={error} className="inline-flex items-center gap-1.5 rounded-full border border-flag-line bg-flag-bg px-2.5 py-0.5 text-[13px] font-semibold text-flag-ink">
              <WifiOff aria-hidden className="size-3.5" />
              Refresh failed, showing the last data
            </span>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            icon={refreshing ? LoaderCircle : RotateCcw}
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Reload dashboard data"
            className={refreshing ? "[&>svg]:animate-spin" : undefined}
          >
            Reload
          </Button>
        </div>
      </div>
    </section>
  );
}
