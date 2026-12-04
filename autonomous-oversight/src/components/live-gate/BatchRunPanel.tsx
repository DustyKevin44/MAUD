"use client";

import { Hand, ListChecks, LoaderCircle, Square, TriangleExclamationPoint } from "lucide-react";
import type { PresetScenario } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { BATCH_CALLS } from "@/lib/batch-calls";
import { Button } from "@/components/ui/Button";
import { DecisionBadge } from "@/components/shared/badges";
import { fmtMs } from "@/components/shared/format";
import { AUDITOR_META } from "./ParallelAuditorLane";

export interface BatchResult {
  call: PresetScenario;
  decision: GateDecision | null;
  error?: string;
}

export interface BatchState {
  status: "idle" | "running" | "done" | "stopped";
  /** Index into BATCH_CALLS of the call being audited (-1 when none). */
  currentIndex: number;
  results: BatchResult[];
}

export const IDLE_BATCH: BatchState = { status: "idle", currentIndex: -1, results: [] };

function ReviewRequested({ decision }: { decision: GateDecision }) {
  const who = decision.blockingAuditors.map((id) => AUDITOR_META[id]?.label ?? id).join(" · ");
  const rule = decision.verdicts.find((v) => v.verdict === "BLOCK" && v.ruleCited)?.ruleCited;
  return (
    <div className="ml-8 mt-1.5 flex items-start gap-2 rounded-lg border border-amber-400/60 bg-amber-400/10 px-2.5 py-1.5 text-[15px]">
      <Hand aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-300" />
      <span className="min-w-0 text-amber-50">
        <span className="font-semibold">Review requested</span>
        {who ? <span className="text-amber-100/90"> · {who}</span> : null}
        {rule ? <span className="block truncate text-amber-100/80">{rule}</span> : null}
      </span>
    </div>
  );
}

/** "Send 10 custom ones": audits a mixed batch one call at a time and logs each outcome. */
export function BatchRunPanel({ batch, onRun, onStop }: { batch: BatchState; onRun: () => void; onStop: () => void }) {
  const total = BATCH_CALLS.length;
  const running = batch.status === "running";
  const done = batch.results.filter((r) => r.decision);
  const passed = done.filter((r) => r.decision?.decision === "ALLOWED").length;
  const denied = done.filter((r) => r.decision?.decision === "BLOCKED").length;
  const escalated = done.filter((r) => r.decision?.decision === "ESCALATED").length;
  // Between calls the finished one is already in `results`; only show the in-flight row while it's pending.
  const current = running && batch.currentIndex >= batch.results.length ? BATCH_CALLS[batch.currentIndex] : null;

  return (
    <div className="mb-5 flex flex-col gap-3 border-b border-line pb-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          icon={running ? LoaderCircle : ListChecks}
          onClick={onRun}
          disabled={running}
          className={running ? "[&>svg]:animate-spin" : undefined}
        >
          {running ? `Auditing ${batch.currentIndex + 1} / ${total}…` : `Send ${total} custom ones`}
        </Button>
        {running ? (
          <Button variant="ghost" size="sm" icon={Square} onClick={onStop}>
            Stop
          </Button>
        ) : null}
        <span className="text-[15px] text-ink-2">
          {batch.status === "idle"
            ? "Mixed batch, one at a time; every auditor gets something to block"
            : `${batch.results.length}/${total} audited · ${passed} passed · ${denied} denied · ${escalated} escalated${batch.status === "stopped" ? " · stopped" : ""}`}
        </span>
      </div>

      {batch.results.length || current ? (
        <ol className="flex max-h-[26rem] flex-col gap-1.5 overflow-y-auto pr-1">
          {batch.results.map((r, i) => (
            <li key={r.call.presetId} className="rounded-xl border border-line bg-panel-2/70 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="w-6 shrink-0 text-right text-[15px] font-semibold tabular-nums text-ink-3">{i + 1}.</span>
                <span className="min-w-0 flex-1 truncate text-base text-ink" title={r.call.description}>
                  {r.call.label}
                </span>
                {r.decision ? (
                  <>
                    <span className="shrink-0 text-sm tabular-nums text-ink-3">{fmtMs(r.decision.totalLatencyMs)}</span>
                    <DecisionBadge decision={r.decision.decision} size="sm" />
                  </>
                ) : (
                  <span className="flex shrink-0 items-center gap-1 text-sm text-amber-200" title={r.error}>
                    <TriangleExclamationPoint aria-hidden className="size-4" /> failed
                  </span>
                )}
              </div>
              {r.decision && r.decision.decision !== "ALLOWED" ? <ReviewRequested decision={r.decision} /> : null}
            </li>
          ))}
          {current ? (
            <li className="flex items-center gap-2 rounded-xl border border-series-1/60 bg-series-1/10 px-3 py-2">
              <span className="w-6 shrink-0 text-right text-[15px] font-semibold tabular-nums text-ink-3">{batch.currentIndex + 1}.</span>
              <span className="min-w-0 flex-1 truncate text-base text-ink">{current.label}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-sky-200">
                <LoaderCircle aria-hidden className="size-4 animate-spin" /> auditing
              </span>
            </li>
          ) : null}
        </ol>
      ) : null}
    </div>
  );
}
