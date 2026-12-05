"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FlaskConical, LoaderCircle, Play, Square, TriangleExclamationPoint } from "lucide-react";
import type { SimRunSummary } from "@/types/sim";
import type { ReviewLevel } from "@/types/rolling-state-config";
import { getReviewLevelMeta, REVIEW_LEVELS } from "@/lib/state/review-policy";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { DecisionBadge } from "@/components/shared/badges";
import { fmtInt, fmtMs } from "@/components/shared/format";
import { useAgentReviewLevels, useReviewLevel, useSetting } from "@/components/shared/settings";
import { SimRunResults } from "./SimRunResults";
import { SimLevelComparison } from "./SimLevelComparison";

const POLL_MS = 1000;
const QUICK_COUNTS = [20, 50, 200, 500];

type SimResponse = { run: SimRunSummary | null; totalEvents?: number; error?: string };

async function callSim(init?: RequestInit): Promise<SimResponse> {
  const res = await fetch("/api/sim", { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => ({}))) as SimResponse;
  if (!res.ok) throw new Error(body.error ?? `/api/sim failed (${res.status})`);
  return body;
}

const isActive = (r: SimRunSummary | null) => r?.status === "running" || r?.status === "stopping";

export function SimulationTab({ onRunFinished }: { onRunFinished: () => void }) {
  const [heuristicOnly] = useSetting("heuristicOnly");
  const [reviewLevel] = useReviewLevel();
  const [agentReviewLevels] = useAgentReviewLevels();
  const [run, setRun] = useState<SimRunSummary | null>(null);
  const [totalEvents, setTotalEvents] = useState(0);
  const [count, setCount] = useState(200);
  const [levels, setLevels] = useState<ReviewLevel[]>(() => REVIEW_LEVELS.map((r) => r.id));
  const toggleLevel = (id: ReviewLevel) => {
    if (id === reviewLevel) return;
    setLevels((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  const activeLevels = REVIEW_LEVELS.map((r) => r.id).filter((id) => id === reviewLevel || levels.includes(id));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wasActive = useRef(false);

  const apply = useCallback(
    (body: SimResponse) => {
      if (typeof body.totalEvents === "number") setTotalEvents(body.totalEvents);
      setRun(body.run);
      const active = isActive(body.run);
      if (wasActive.current && !active) onRunFinished(); // results were just saved: refresh the 3-Way Eval tab
      wasActive.current = active;
    },
    [onRunFinished],
  );

  const load = useCallback(
    () =>
      callSim()
        .then(apply)
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))),
    [apply],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const active = isActive(run);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(id);
  }, [active, load]);

  const act = useCallback(
    async (body: object) => {
      setBusy(true);
      setError(null);
      try {
        apply(await callSim({ method: "POST", body: JSON.stringify(body) }));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [apply],
  );

  const max = totalEvents || 1214;
  const n = Math.max(1, Math.min(max, Math.round(count) || 1));
  const pct = run && run.requested ? Math.round((run.completed / run.requested) * 100) : 0;
  const estimate = heuristicOnly ? "well under a second" : `≈ ${fmtMs((n / 5) * 1800)} and ${fmtInt(n * 4)} Haiku calls at most (3 gate auditors + 1 parallel single auditor; critical fast-denies skip the 3 gate calls)`;

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader
          icon={FlaskConical}
          title="Simulation"
          subtitle="Runs the same active handbook, gate settings, and 3-auditor pre-execution gate used in Demo and Dashboard (in parallel with the Single Monolithic Auditor) over the first N actions. Stop at any time: finished audits are kept and saved for Test results."
        />
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-base font-medium text-ink-2">Events to audit</span>
              <input
                type="number"
                min={1}
                max={max}
                value={count}
                disabled={active}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-32 rounded-xl border border-line-strong bg-panel-2 px-3 py-2 text-lg tabular-nums text-ink outline-none focus:border-series-1"
              />
            </label>
            <input
              type="range"
              min={1}
              max={max}
              value={n}
              disabled={active}
              onChange={(e) => setCount(Number(e.target.value))}
              aria-label="Events to audit"
              className="mb-3 min-w-48 flex-1 accent-[var(--color-series-1)]"
            />
            <div className="flex flex-wrap gap-1.5 pb-1">
              {QUICK_COUNTS.filter((c) => c < max).map((c) => (
                <Button key={c} size="sm" variant="ghost" disabled={active} onClick={() => setCount(c)}>
                  {c}
                </Button>
              ))}
              <Button size="sm" variant="ghost" disabled={active} onClick={() => setCount(max)}>
                All {fmtInt(max)}
              </Button>
            </div>
          </div>

          <fieldset className="flex flex-col gap-2" disabled={active}>
            <legend className="text-base font-medium text-ink-2">
              Review levels to compare{" "}
              <span className="font-normal text-ink-3">
                · uses {getReviewLevelMeta(reviewLevel).label} from Settings above as the primary level; pick extra levels to compare (no extra Claude calls)
              </span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {REVIEW_LEVELS.map((r) => {
                const isPrimary = r.id === reviewLevel;
                const on = activeLevels.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={on}
                    title={isPrimary ? `${r.description} (active in Settings)` : r.description}
                    onClick={() => toggleLevel(r.id)}
                    className={
                      on
                        ? "rounded-full border border-series-1 bg-series-1/20 px-3 py-1.5 text-[15px] font-semibold text-ink disabled:opacity-60"
                        : "rounded-full border border-line-strong bg-panel-2 px-3 py-1.5 text-[15px] text-ink-2 hover:text-ink disabled:opacity-60"
                    }
                  >
                    {on ? "✓ " : ""}
                    {r.label}
                    {isPrimary ? " (active)" : ""}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            {active ? (
              <Button variant="secondary" icon={Square} onClick={() => void act({ action: "stop" })} disabled={busy || run?.status === "stopping"}>
                {run?.status === "stopping" ? "Stopping…" : "Stop (keep finished audits)"}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                icon={Play}
                onClick={() => void act({ action: "start", count: n, heuristic: heuristicOnly, reviewLevel, agentReviewLevels, levels: activeLevels })}
                disabled={busy}
              >
                Audit {fmtInt(n)} events at {getReviewLevelMeta(reviewLevel).short} ({heuristicOnly ? "heuristic model" : "Claude"})
              </Button>
            )}
            <span className="text-[15px] text-ink-2">
              {active ? `${fmtInt(run?.completed ?? 0)} / ${fmtInt(run?.requested ?? 0)} audited` : `Estimate: ${estimate}. Uses Claude unless “Fast mode, no AI cost” is on in Settings.`}
            </span>
          </div>

          {run ? (
            <div className="h-3 overflow-hidden rounded-full bg-panel-3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={active ? "h-full bg-series-1 transition-[width]" : "h-full bg-emerald-500"} style={{ width: `${pct}%` }} />
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="flex items-center gap-2 rounded-lg border border-flag-line bg-flag-bg px-3 py-2 text-flag-ink">
              <TriangleExclamationPoint aria-hidden className="size-5 shrink-0" /> {error}
            </p>
          ) : null}
        </div>
      </Card>

      {run ? (
        <Card>
          <CardHeader
            icon={active ? LoaderCircle : FlaskConical}
            className={active ? "[&_h2>svg]:animate-spin" : undefined}
            title={active ? "Live results" : "Last run"}
            subtitle={`Saved as data/generated/sim-runs/${run.runId}.json · started ${new Date(run.startedAt).toLocaleTimeString()} · selectable in Evaluation`}
          />
          <div className="mb-5">
            <SimLevelComparison run={run} />
          </div>
          <SimRunResults run={run} />
          {run.recent.length ? (
            <div className="mt-5">
              <h3 className="mb-2 text-lg font-semibold text-ink">Most recent audits</h3>
              <ul className="flex flex-col gap-1.5">
                {run.recent.map((r) => (
                  <li key={r.eventId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-line bg-panel-2/70 px-3 py-2">
                    <span className="w-14 shrink-0 text-[15px] tabular-nums text-ink-3">#{r.index + 1}</span>
                    <span className="w-14 shrink-0 text-[15px] text-ink-3">day {r.day}</span>
                    <span className="min-w-[12rem] flex-1 truncate text-base text-ink" title={r.summary}>
                      {r.summary}
                    </span>
                    <span className="shrink-0 text-sm tabular-nums text-ink-3">{r.fastDenied ? "fast-deny" : fmtMs(r.latencyMs)}</span>
                    {r.singleDecision ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-ink-3" title={r.singleReason ?? "Single Monolithic Auditor"}>
                        <span>Single:</span>
                        <DecisionBadge decision={r.singleDecision} size="sm" />
                      </span>
                    ) : null}
                    <DecisionBadge decision={r.decision} size="sm" />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
