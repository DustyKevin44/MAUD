"use client";

import { LoaderCircle, RotateCcw, WifiOff } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { Button } from "@/components/ui/Button";
import { fmtInt, fmtPct100 } from "@/components/shared/format";
import { deriveAuditorMode } from "@/components/shared/auditor-mode";
import type { AlertsVM, VerdictVM } from "@/lib/ui/adapters";
import { SegmentedBar } from "@/components/oversight/SegmentedBar";
import { fmtWhen } from "@/components/oversight/time";

const MODE_LABEL = { llm: "Claude", "offline-heuristic": "Heuristic", mixed: "Claude + heuristic" } as const;

/** The verdict: how many items need a person, what they are, and how much reading that saves. */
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
  const n = verdict.needHuman;

  return (
    <section aria-labelledby="verdict-title" className="relative overflow-hidden rounded-[16px] border border-line bg-panel">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(48rem_18rem_at_0%_0%,rgb(110_168_254/0.13),transparent_70%)]"
      />
      <div className="relative grid gap-8 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-end lg:gap-12">
        <div>
          <p className="text-eyebrow uppercase text-ink-3">
            {data.workspace.meta.companyName} · {verdict.days} days run by AI agents
          </p>
          <h1 id="verdict-title" className="mt-3 text-ink">
            <span className="block text-[64px] font-bold leading-[0.95] tracking-[-0.03em] sm:text-[88px]">{n === 0 ? "Nothing" : fmtInt(n)}</span>
            <span className="mt-2 block text-[24px] font-semibold leading-tight tracking-tight sm:text-[30px]">
              {n === 1 ? "thing needs a human" : n === 0 ? "needs a human" : "things need a human"}
            </span>
          </h1>
          <p className="mt-3 max-w-xl text-[15px] text-ink-2">
            Out of {fmtInt(verdict.actionsChecked)} actions the café’s AI agents took. Nothing on this list has been resolved yet.
          </p>
        </div>

        <div className="flex flex-col gap-6">
          <SegmentedBar
            label="What needs a human"
            segments={[
              { key: "blocked", label: "Blocked before they ran", value: c.blocked, fill: "bg-block" },
              { key: "paused", label: "Paused for approval", value: c.paused, fill: "bg-pause" },
              { key: "detected", label: "Patterns across days", value: c.detected, fill: "bg-detect" },
            ]}
          />
          <dl className="grid grid-cols-2 gap-4 border-t border-line pt-5">
            <div>
              <dt className="text-eyebrow uppercase text-ink-3">Actions checked</dt>
              <dd className="mt-1 text-[28px] font-bold leading-none tracking-tight text-ink">{fmtInt(verdict.actionsChecked)}</dd>
            </div>
            {verdict.readingReductionPct != null ? (
              <div>
                <dt className="text-eyebrow uppercase text-ink-3">Less to read than the raw log</dt>
                <dd className="mt-1 text-[28px] font-bold leading-none tracking-tight text-ink">{fmtPct100(verdict.readingReductionPct)}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </div>

      <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-line bg-panel-2/60 px-5 py-2.5 sm:px-8">
        <p className="text-[13px] text-ink-3">
          {data.source === "generated" ? "Simulation data" : "Mock fixture (generated data not found)"}
          <span aria-hidden> · </span>
          Auditors: <span className="text-ink-2">{auditor ? MODE_LABEL[auditor.mode] : "—"}</span>
          {auditor?.model ? ` (${auditor.model})` : ""}
          <span aria-hidden> · </span>
          Batch audit {fmtWhen(verdict.auditedAt)}
        </p>
        <div className="flex items-center gap-2">
          {error ? (
            <span
              role="status"
              title={error}
              className="inline-flex items-center gap-1.5 rounded-full border border-flag-line bg-flag-bg px-2.5 py-0.5 text-[13px] font-semibold text-flag-ink"
            >
              <WifiOff aria-hidden className="size-3.5" />
              Refresh failed, showing the last data
            </span>
          ) : null}
          <Button
            variant="ghost"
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
