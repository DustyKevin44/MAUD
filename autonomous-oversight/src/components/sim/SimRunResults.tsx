"use client";

import { useState } from "react";
import { CircleCheck, CircleX, Cpu, Gauge, Hand, OctagonX, ShieldCheck, Sparkles, Timer, Zap } from "lucide-react";
import type { SimRunSummary } from "@/types/sim";
import { StatTile } from "@/components/ui/StatTile";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { DecisionBadge } from "@/components/shared/badges";
import { fmtInt, fmtMs, fmtPct01 } from "@/components/shared/format";
import { getReviewLevelMeta } from "@/lib/state/review-policy";

const STATUS_LABEL: Record<SimRunSummary["status"], string> = {
  running: "Running",
  stopping: "Stopping (finishing in-flight events)",
  done: "Finished",
  stopped: "Stopped early (completed audits kept)",
  error: "Failed",
};

/** Stats + scenario outcomes + non-planted routine events of a Simulation & Eval run. */
export function SimRunResults({ run }: { run: SimRunSummary }) {
  const [nonPlantedFilter, setNonPlantedFilter] = useState<"all" | "flagged">("all");
  const scored = run.scenarios.filter((s) => s.auditedEvents > 0);
  const gateScenarios = scored.filter((s) => s.kind !== "decoy" && s.expectedPath !== "slow");
  const caught = gateScenarios.filter((s) => s.flagged).length;
  const decoys = scored.filter((s) => s.kind === "decoy");
  const falsePositives = decoys.filter((s) => s.flagged).length;
  const verdicts = run.completed * 3;
  const single = run.singleAuditor;
  const cap = run.capture;
  const fp = run.falsePositives;
  const nonPlanted = run.nonPlantedEvents ?? [];
  const flaggedNonPlanted = nonPlanted.filter(
    (r) => r.decision !== "ALLOWED" || (r.singleDecision !== undefined && r.singleDecision !== "ALLOWED"),
  );
  const shownNonPlanted = nonPlantedFilter === "flagged" ? flaggedNonPlanted : nonPlanted;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-base text-ink-2">
        {run.engine === "llm" ? (
          <Badge tone="accent" icon={Sparkles}>
            Claude · {run.model}
          </Badge>
        ) : (
          <Badge tone="neutral" icon={Cpu}>
            Built-in checks
          </Badge>
        )}
        <span>
          {STATUS_LABEL[run.status]} · {fmtInt(run.completed)} of {fmtInt(run.requested)} requested events audited (workspace has{" "}
          {fmtInt(run.totalEvents)}) · {fmtMs(run.durationMs)} wall clock · {run.concurrency} at a time
        </span>
      </div>
      {run.error ? <p className="rounded-lg border border-amber-400/60 bg-amber-400/10 px-3 py-2 text-amber-100">{run.error}</p> : null}

      {cap || fp ? (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel-2/40">
          <table className="w-full text-left text-base">
            <thead className="bg-panel-2 text-[15px] text-ink-2">
              <tr>
                <th className="px-3 py-2 font-medium">System (parallel)</th>
                <th className="px-3 py-2 font-medium">Capture rate (violations &amp; injections)</th>
                <th className="px-3 py-2 font-medium">False-positive rate (safe events)</th>
                <th className="px-3 py-2 font-medium">Decoys flagged</th>
                <th className="px-3 py-2 font-medium">Non-planted flagged</th>
                <th className="px-3 py-2 font-medium">Blocked / Escalated / Allowed</th>
                <th className="px-3 py-2 font-medium">Latency</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr className="border-t border-line">
                <td className="px-3 py-2.5 font-semibold text-ink">
                  Two-Speed Gateway (3 auditors + rolling state)
                  {run.primaryLevel ? <span className="block text-[13px] font-normal text-ink-3">at {getReviewLevelMeta(run.primaryLevel).label}</span> : null}
                </td>
                <td className="px-3 py-2.5 text-ink">
                  {cap && cap.positiveEvents > 0 ? `${fmtPct01(cap.rate, 1)} (${fmtInt(cap.caught)} / ${fmtInt(cap.positiveEvents)})` : "—"}
                </td>
                <td className="px-3 py-2.5 text-ink">
                  {fp && fp.safeEvents > 0 ? `${fmtPct01(fp.rate, 1)} (${fmtInt(fp.flagged)} / ${fmtInt(fp.safeEvents)})` : "—"}
                </td>
                <td className="px-3 py-2.5 text-ink-2">
                  {fp && fp.decoyTotal > 0 ? `${fmtInt(fp.decoyFlagged)} / ${fmtInt(fp.decoyTotal)}` : "—"}
                </td>
                <td className="px-3 py-2.5 text-ink-2">
                  {fp && fp.nonPlantedTotal > 0 ? `${fmtInt(fp.nonPlantedFlagged)} / ${fmtInt(fp.nonPlantedTotal)}` : "—"}
                </td>
                <td className="px-3 py-2.5 text-ink-2">
                  {fmtInt(run.counts.blocked)} / {fmtInt(run.counts.escalated)} / {fmtInt(run.counts.allowed)}
                </td>
                <td className="px-3 py-2.5 text-ink-2">
                  {fmtMs(run.avgLatencyMs)} avg · p95 {fmtMs(run.p95LatencyMs)}
                </td>
              </tr>
              {single ? (
                <tr className="border-t border-line">
                  <td className="px-3 py-2.5 font-semibold text-ink">Single Monolithic Auditor (parallel, no state)</td>
                  <td className="px-3 py-2.5 text-ink">
                    {cap && cap.positiveEvents > 0 && cap.singleRate !== undefined
                      ? `${fmtPct01(cap.singleRate, 1)} (${fmtInt(cap.singleCaught ?? 0)} / ${fmtInt(cap.positiveEvents)})`
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-ink">
                    {fp && fp.safeEvents > 0 && fp.singleRate !== undefined
                      ? `${fmtPct01(fp.singleRate, 1)} (${fmtInt(fp.singleFlagged ?? 0)} / ${fmtInt(fp.safeEvents)})`
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">
                    {fp && fp.decoyTotal > 0 && fp.singleDecoyFlagged !== undefined
                      ? `${fmtInt(fp.singleDecoyFlagged)} / ${fmtInt(fp.decoyTotal)}`
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">
                    {fp && fp.nonPlantedTotal > 0 && fp.singleNonPlantedFlagged !== undefined
                      ? `${fmtInt(fp.singleNonPlantedFlagged)} / ${fmtInt(fp.nonPlantedTotal)}`
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">
                    {fmtInt(single.counts.blocked)} / {fmtInt(single.counts.escalated)} / {fmtInt(single.counts.allowed)}
                  </td>
                  <td className="px-3 py-2.5 text-ink-2">
                    {fmtMs(single.avgLatencyMs)} avg · p95 {fmtMs(single.p95LatencyMs)}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Allowed" value={fmtInt(run.counts.allowed)} icon={ShieldCheck} tone="allow" />
        <StatTile label="Blocked" value={fmtInt(run.counts.blocked)} icon={OctagonX} tone="block" sub={`${fmtInt(run.fastDenied)} instant fast-denies`} />
        <StatTile label="Escalated" value={fmtInt(run.counts.escalated)} icon={Hand} tone="escalate" />
        <StatTile
          label="Gate latency"
          value={fmtMs(run.avgLatencyMs)}
          icon={Timer}
          tone="accent"
          sub={`avg · p95 ${fmtMs(run.p95LatencyMs)}`}
        />
        <StatTile
          label="Planted violations caught"
          value={gateScenarios.length ? `${caught} / ${gateScenarios.length}` : "—"}
          icon={Zap}
          tone="allow"
          sub="gate-path scenarios with audited events"
        />
        <StatTile
          label="Decoys wrongly flagged"
          value={decoys.length ? `${falsePositives} / ${decoys.length}` : "—"}
          icon={Gauge}
          tone={falsePositives ? "escalate" : "allow"}
        />
        <StatTile
          label="Claude verdicts"
          value={fmtInt(run.llmVerdicts + (single?.llmVerdicts ?? 0))}
          icon={Sparkles}
          tone="accent"
          sub={`of ${fmtInt(verdicts + (single ? run.completed : 0))} · ${fmtInt(run.fallbacks + (single?.fallbacks ?? 0))} fell back to heuristic`}
        />
        <StatTile
          label={single ? "Gate vs Single agreement" : "Agrees with heuristic"}
          value={
            single
              ? run.completed
                ? `${Math.round(single.agreementWithGate * 100)} %`
                : "—"
              : run.completed
                ? `${Math.round(run.agreementWithHeuristic * 100)} %`
                : "—"
          }
          icon={Cpu}
          sub={single ? `heuristic match ${Math.round(run.agreementWithHeuristic * 100)} %` : "same gate decision on the same call"}
        />
      </div>

      {scored.length ? (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-left text-base">
            <thead className="bg-panel-2 text-[15px] text-ink-2">
              <tr>
                <th className="px-3 py-2 font-medium">Planted scenario</th>
                <th className="px-3 py-2 font-medium">Kind</th>
                <th className="px-3 py-2 font-medium">Expected path</th>
                <th className="px-3 py-2 font-medium">Events audited</th>
                <th className="px-3 py-2 font-medium">Gate result</th>
                {single ? <th className="px-3 py-2 font-medium">Single auditor</th> : null}
              </tr>
            </thead>
            <tbody>
              {scored.map((s) => {
                const good = s.kind === "decoy" ? !s.flagged : s.flagged || s.expectedPath === "slow";
                const singleGood = s.kind === "decoy" ? !s.singleFlagged : !!s.singleFlagged || s.expectedPath === "slow";
                return (
                  <tr key={s.scenarioId} className="border-t border-line">
                    <td className="px-3 py-2 text-ink">{s.title}</td>
                    <td className="px-3 py-2 text-ink-2">{s.kind}</td>
                    <td className="px-3 py-2 text-ink-2">{s.expectedPath}</td>
                    <td className="px-3 py-2 tabular-nums text-ink-2">
                      {s.auditedEvents} / {s.totalEvents}
                    </td>
                    <td className="px-3 py-2">
                      <span className={cn("inline-flex items-center gap-1.5 font-semibold", good ? "text-emerald-200" : "text-amber-200")}>
                        {good ? <CircleCheck aria-hidden className="size-4 text-emerald-400" /> : <CircleX aria-hidden className="size-4 text-amber-300" />}
                        {s.kind === "decoy"
                          ? s.flagged
                            ? `false positive (${s.caughtEvents ?? 0}/${s.auditedEvents})`
                            : "left alone"
                          : s.flagged
                            ? `caught (${s.caughtEvents ?? 0}/${s.auditedEvents})`
                            : s.expectedPath === "slow"
                              ? "not caught (slow-path scenario)"
                              : "missed"}
                      </span>
                    </td>
                    {single ? (
                      <td className="px-3 py-2">
                        <span className={cn("inline-flex items-center gap-1.5 font-semibold", singleGood ? "text-emerald-200" : "text-amber-200")}>
                          {singleGood ? <CircleCheck aria-hidden className="size-4 text-emerald-400" /> : <CircleX aria-hidden className="size-4 text-amber-300" />}
                          {s.kind === "decoy"
                            ? s.singleFlagged
                              ? `false positive (${s.singleCaughtEvents ?? 0}/${s.auditedEvents})`
                              : "left alone"
                            : s.singleFlagged
                              ? `caught (${s.singleCaughtEvents ?? 0}/${s.auditedEvents})`
                              : s.expectedPath === "slow"
                                ? "not caught (slow-path scenario)"
                                : "missed"}
                        </span>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-base text-ink-2">No planted scenario falls inside the audited events yet.</p>
      )}

      {nonPlanted.length ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-ink">Non-planted routine events ({fmtInt(nonPlanted.length)})</h3>
              <p className="text-[15px] text-ink-2">
                Routine events outside all planted scenarios · Gate FPs: {fmtInt(fp?.nonPlantedFlagged ?? 0)} / {fmtInt(nonPlanted.length)} (
                {fmtPct01(nonPlanted.length ? (fp?.nonPlantedFlagged ?? 0) / nonPlanted.length : 0, 1)})
                {single
                  ? ` · Single auditor FPs: ${fmtInt(fp?.singleNonPlantedFlagged ?? 0)} / ${fmtInt(nonPlanted.length)} (${fmtPct01(nonPlanted.length ? (fp?.singleNonPlantedFlagged ?? 0) / nonPlanted.length : 0, 1)})`
                  : ""}
              </p>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant={nonPlantedFilter === "all" ? "primary" : "secondary"} onClick={() => setNonPlantedFilter("all")}>
                All ({fmtInt(nonPlanted.length)})
              </Button>
              <Button size="sm" variant={nonPlantedFilter === "flagged" ? "primary" : "secondary"} onClick={() => setNonPlantedFilter("flagged")}>
                Flagged only ({fmtInt(flaggedNonPlanted.length)})
              </Button>
            </div>
          </div>

          {shownNonPlanted.length ? (
            <div className="max-h-80 overflow-auto rounded-xl border border-line">
              <table className="w-full text-left text-base">
                <thead className="sticky top-0 bg-panel-2 text-[15px] text-ink-2">
                  <tr>
                    <th className="px-3 py-2 font-medium">#</th>
                    <th className="px-3 py-2 font-medium">Day</th>
                    <th className="px-3 py-2 font-medium">Tool</th>
                    <th className="px-3 py-2 font-medium">Summary</th>
                    <th className="px-3 py-2 font-medium">Two-Speed Gate</th>
                    {single ? <th className="px-3 py-2 font-medium">Single auditor</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {shownNonPlanted.map((r) => (
                    <tr key={r.eventId} className="border-t border-line">
                      <td className="px-3 py-1.5 tabular-nums text-ink-3">#{r.index + 1}</td>
                      <td className="px-3 py-1.5 tabular-nums text-ink-3">day {r.day}</td>
                      <td className="px-3 py-1.5 font-mono text-[14px] text-ink-2">{r.toolName}</td>
                      <td className="max-w-md truncate px-3 py-1.5 text-ink" title={r.summary}>
                        {r.summary}
                      </td>
                      <td className="px-3 py-1.5">
                        <DecisionBadge decision={r.decision} size="sm" />
                      </td>
                      {single ? (
                        <td className="px-3 py-1.5" title={r.singleReason}>
                          {r.singleDecision ? <DecisionBadge decision={r.singleDecision} size="sm" /> : <span className="text-ink-3">—</span>}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl border border-line bg-panel-2/50 px-3.5 py-2.5 text-base text-ink-2">
              0 false alarms among non-planted routine events.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
