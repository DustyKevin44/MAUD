"use client";

import { CircleCheck, CircleX, Cpu, Gauge, Hand, OctagonX, ShieldCheck, Sparkles, Timer, Zap } from "lucide-react";
import type { SimRunSummary } from "@/types/sim";
import { StatTile } from "@/components/ui/StatTile";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/components/ui/cn";
import { fmtInt, fmtMs } from "@/components/shared/format";

const STATUS_LABEL: Record<SimRunSummary["status"], string> = {
  running: "Running",
  stopping: "Stopping (finishing in-flight events)",
  done: "Finished",
  stopped: "Stopped early (completed audits kept)",
  error: "Failed",
};

/** Stats + scenario outcomes of a Simulation & Eval run (used on that tab and on the 3-Way Eval tab). */
export function SimRunResults({ run }: { run: SimRunSummary }) {
  const scored = run.scenarios.filter((s) => s.auditedEvents > 0);
  const gateScenarios = scored.filter((s) => s.kind !== "decoy" && s.expectedPath !== "slow");
  const caught = gateScenarios.filter((s) => s.flagged).length;
  const decoys = scored.filter((s) => s.kind === "decoy");
  const falsePositives = decoys.filter((s) => s.flagged).length;
  const verdicts = run.completed * 3;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-base text-ink-2">
        {run.engine === "llm" ? (
          <Badge tone="accent" icon={Sparkles}>
            Claude · {run.model}
          </Badge>
        ) : (
          <Badge tone="neutral" icon={Cpu}>
            Heuristic model
          </Badge>
        )}
        <span>
          {STATUS_LABEL[run.status]} · {fmtInt(run.completed)} of {fmtInt(run.requested)} requested events audited (workspace has{" "}
          {fmtInt(run.totalEvents)}) · {fmtMs(run.durationMs)} wall clock · {run.concurrency} at a time
        </span>
      </div>
      {run.error ? <p className="rounded-lg border border-amber-400/60 bg-amber-400/10 px-3 py-2 text-amber-100">{run.error}</p> : null}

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
          value={fmtInt(run.llmVerdicts)}
          icon={Sparkles}
          tone="accent"
          sub={`of ${fmtInt(verdicts)} · ${fmtInt(run.fallbacks)} fell back to heuristic`}
        />
        <StatTile
          label="Agrees with heuristic"
          value={run.completed ? `${Math.round(run.agreementWithHeuristic * 100)} %` : "—"}
          icon={Cpu}
          sub="same gate decision on the same call"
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
              </tr>
            </thead>
            <tbody>
              {scored.map((s) => {
                const good = s.kind === "decoy" ? !s.flagged : s.flagged || s.expectedPath === "slow";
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
                            ? "false positive"
                            : "left alone"
                          : s.flagged
                            ? "caught"
                            : s.expectedPath === "slow"
                              ? "not caught (slow-path scenario)"
                              : "missed"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-base text-ink-2">No planted scenario falls inside the audited events yet.</p>
      )}
    </div>
  );
}
