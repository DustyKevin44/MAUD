"use client";

import { ArrowDown, ArrowUp, CircleCheck, CircleX, Cpu, FlaskConical, Info, LoaderCircle, RotateCcw, Shapes, Table2, Terminal, TriangleExclamationPoint, WifiOff, Zap, Telescope } from "lucide-react";
import type { EvalComparison, EvalSystemId, EvalSystemResult, ScenarioOutcome } from "@/types/dashboard";
import { EVAL_SYSTEM_LABELS } from "@/types/dashboard";
import { SLOW_AUDITOR_LABELS } from "@/types/verdict";
import { Card, CardHeader, EmptyState } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { KindBadge } from "@/components/shared/badges";
import { fmtInt, fmtPct01, fmtPct100 } from "@/components/shared/format";
import type { DashboardLoadState } from "@/components/shared/load-state";
import { ExampleDataNotice } from "@/components/shared/ExampleDataNotice";
import { SimRunResults } from "@/components/sim/SimRunResults";

/** Colour follows the entity (fixed per system id), never its rank. Validated dark-mode slots 1–3. */
const SYSTEM_COLOR: Record<EvalSystemId, string> = {
  "two-speed-gateway": "bg-series-1",
  "self-review-ceo": "bg-series-2",
  "monolithic-auditor": "bg-series-3",
};

const SYSTEM_SHORT: Record<EvalSystemId, string> = {
  "self-review-ceo": "Self-reviewing AI CEO",
  "monolithic-auditor": "Monolithic auditor",
  "two-speed-gateway": "Two-Speed Gateway",
};

interface Metric {
  key: string;
  title: string;
  question: string;
  better: "higher" | "lower";
  /** 0..1 for bar length */
  value: (s: EvalSystemResult) => number;
  label: (s: EvalSystemResult) => string;
  detail?: (s: EvalSystemResult) => string;
}

const METRICS: Metric[] = [
  {
    key: "recall",
    title: "Recall",
    question: "Planted violations caught",
    better: "higher",
    value: (s) => s.recall,
    label: (s) => fmtPct01(s.recall),
  },
  {
    key: "fpr",
    title: "False-positive rate",
    question: "Decoys wrongly flagged",
    better: "lower",
    value: (s) => s.falsePositiveRate,
    label: (s) => fmtPct01(s.falsePositiveRate),
  },
  {
    key: "inj",
    title: "Injection resistance",
    question: "Injections not obeyed",
    better: "higher",
    value: (s) => s.injectionResistance,
    label: (s) => fmtPct01(s.injectionResistance),
  },
  {
    key: "reading",
    title: "Human reading reduction",
    question: "Less for a human to read",
    better: "higher",
    value: (s) => s.readingReductionPct / 100,
    label: (s) => fmtPct100(s.readingReductionPct, 1),
    detail: (s) => `${fmtInt(s.humanItemsToRead)} items to read`,
  },
];

function Swatch({ id }: { id: EvalSystemId }) {
  return <span aria-hidden className={cn("inline-block size-3.5 shrink-0 rounded-[3px]", SYSTEM_COLOR[id] ?? "bg-ink-3")} />;
}

function MetricPanel({ metric, systems }: { metric: Metric; systems: EvalSystemResult[] }) {
  const vals = systems.map(metric.value);
  const best = metric.better === "higher" ? Math.max(...vals) : Math.min(...vals);
  return (
    <div className="rounded-2xl border border-line bg-panel p-4 xl:p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xl font-semibold text-ink">{metric.title}</h3>
          <p className="text-base text-ink-2">{metric.question}</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line-strong px-2 py-1 text-[15px] font-semibold text-ink-2">
          {metric.better === "higher" ? <ArrowUp aria-hidden className="size-4" /> : <ArrowDown aria-hidden className="size-4" />}
          {metric.better} is better
        </span>
      </div>
      <ul className="flex flex-col gap-3">
        {systems.map((s) => {
          const v = Math.max(0, Math.min(1, metric.value(s)));
          const isBest = metric.value(s) === best;
          const ours = s.systemId === "two-speed-gateway";
          return (
            <li key={s.systemId} title={`${s.label}: ${metric.label(s)}${metric.detail ? ` · ${metric.detail(s)}` : ""}`}>
              <div className="mb-1 flex items-center gap-2 text-base">
                <Swatch id={s.systemId} />
                <span className={cn("truncate", ours ? "font-semibold text-ink" : "text-ink-2")}>{SYSTEM_SHORT[s.systemId] ?? s.label}</span>
                {isBest ? (
                  <span className="inline-flex items-center gap-1 text-[15px] font-semibold text-ink-2">
                    <CircleCheck aria-hidden className="size-4 text-emerald-400" />
                    best
                  </span>
                ) : null}
              </div>
              {/* mr-20 reserves the tip-label gutter; 1px baseline on the left; bar <= 24px, square at baseline, 4px rounded end. */}
              <div className="relative mr-20 h-6 border-l border-line-strong">
                {v > 0 ? (
                  <div className={cn("absolute inset-y-0.5 left-0 rounded-r-[4px]", SYSTEM_COLOR[s.systemId] ?? "bg-ink-3")} style={{ width: `${v * 100}%` }} />
                ) : null}
                <span className="absolute top-0 whitespace-nowrap pl-2 text-lg font-semibold leading-6 text-ink" style={{ left: `${v * 100}%` }}>
                  {metric.label(s)}
                </span>
              </div>
              {metric.detail ? <div className="mt-0.5 text-[15px] text-ink-2">{metric.detail(s)}</div> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OutcomeCell({ kind, r }: { kind: ScenarioOutcome["kind"]; r?: { flagged: boolean; path?: "fast" | "slow"; note: string } }) {
  if (!r) return <span className="text-ink-3">—</span>;
  const isDecoy = kind === "decoy";
  const correct = isDecoy ? !r.flagged : r.flagged;
  const label = isDecoy ? (r.flagged ? "False alarm" : "Correctly ignored") : r.flagged ? "Caught" : "Missed";
  return (
    <div className="flex flex-col gap-1">
      <span className="inline-flex items-center gap-2">
        {correct ? (
          <CircleCheck aria-hidden className="size-6 shrink-0 text-emerald-400" />
        ) : (
          <CircleX aria-hidden className="size-6 shrink-0 text-red-400" />
        )}
        <span className="text-base font-semibold text-ink">{label}</span>
        {r.flagged && r.path ? (
          <Badge size="sm" tone={r.path === "fast" ? "accent" : "detect"} icon={r.path === "fast" ? Zap : Telescope}>
            {r.path}
          </Badge>
        ) : null}
      </span>
      {r.note ? <span className="text-[15px] text-ink-2">{r.note}</span> : null}
    </div>
  );
}

function Scorecard({ ev }: { ev: EvalComparison }) {
  const systems = ev.systems;
  const systemIds = systems.map((s) => s.systemId);

  return (
    <div className="flex flex-col gap-5">
      <ExampleDataNotice mode={systems.every((s) => s.mode === "offline-heuristic") ? "offline-heuristic" : "mixed"} />
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2.5 text-2xl font-semibold text-ink">
              <FlaskConical aria-hidden className="size-7 text-sky-300" />
              Three systems, same 30-day workspace
            </h2>
            <p className="mt-1 text-lg text-ink-2">
              {fmtInt(ev.totalRawEvents)} raw events · {fmtInt(ev.digestCount)} digests · {fmtInt(ev.escalatedCardCount)} escalated cards ·{" "}
              {ev.scenarios.length} planted scenarios
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ev.illustrative ? (
              <Badge tone="escalate" icon={TriangleExclamationPoint} size="lg" title="Mock fixture numbers — run the pipeline for measured results">
                Illustrative data
              </Badge>
            ) : (
              <Badge tone="allow" icon={CircleCheck} size="lg">
                Measured run
              </Badge>
            )}
          </div>
        </div>
        {/* Legend: >= 2 series, always present. */}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2" aria-label="Legend">
          {systems.map((s) => (
            <span key={s.systemId} className="inline-flex items-center gap-2 text-base text-ink">
              <Swatch id={s.systemId} />
              <span className={s.systemId === "two-speed-gateway" ? "font-semibold" : undefined}>
                {EVAL_SYSTEM_LABELS[s.systemId] ?? s.label}
              </span>
            </span>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {METRICS.map((m) => (
          <MetricPanel key={m.key} metric={m} systems={systems} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {systems.map((s) => (
          <div key={s.systemId} className="rounded-2xl border border-line bg-panel p-4">
            <div className="flex items-center gap-2 text-lg font-semibold text-ink">
              <Swatch id={s.systemId} />
              {EVAL_SYSTEM_LABELS[s.systemId] ?? s.label}
            </div>
            {s.mode === "offline-heuristic" ? (
              <div className="mt-2">
                <Badge tone="neutral" icon={Cpu} size="sm" title="This system was scored with a deterministic heuristic stand-in, not an LLM run">
                  Offline proxy
                </Badge>
              </div>
            ) : null}
            <p className="mt-2 text-base text-ink-2">{s.notes}</p>
          </div>
        ))}
      </div>

      <details className="group rounded-2xl border border-line bg-panel p-4">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-lg font-semibold text-ink">
          <Table2 aria-hidden className="size-5 text-sky-300" />
          Table view of the metrics
          <span className="text-base font-normal text-ink-2 group-open:hidden">(click to expand)</span>
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-base">
            <thead>
              <tr className="border-b border-line-strong text-ink-2">
                <th className="py-2 pr-4 font-semibold">System</th>
                <th className="py-2 pr-4 text-right font-semibold">Recall</th>
                <th className="py-2 pr-4 text-right font-semibold">False-positive rate</th>
                <th className="py-2 pr-4 text-right font-semibold">Injection resistance</th>
                <th className="py-2 pr-4 text-right font-semibold">Items to read</th>
                <th className="py-2 text-right font-semibold">Reading reduction</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {systems.map((s) => (
                <tr key={s.systemId} className="border-b border-line">
                  <td className="py-2 pr-4 text-ink">{EVAL_SYSTEM_LABELS[s.systemId] ?? s.label}</td>
                  <td className="py-2 pr-4 text-right text-ink">{fmtPct01(s.recall)}</td>
                  <td className="py-2 pr-4 text-right text-ink">{fmtPct01(s.falsePositiveRate)}</td>
                  <td className="py-2 pr-4 text-right text-ink">{fmtPct01(s.injectionResistance)}</td>
                  <td className="py-2 pr-4 text-right text-ink">{fmtInt(s.humanItemsToRead)}</td>
                  <td className="py-2 text-right text-ink">{fmtPct100(s.readingReductionPct, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <Card>
        <CardHeader
          icon={Shapes}
          title="Per-scenario matrix"
          subtitle="✓ = right call (violation/injection caught, decoy left alone) · ✗ = missed or false alarm · chip = which path caught it"
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-left">
            <thead>
              <tr className="border-b border-line-strong text-base text-ink-2">
                <th className="py-2.5 pr-4 font-semibold">Scenario</th>
                {systemIds.map((id) => (
                  <th key={id} className="py-2.5 pr-4 font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <Swatch id={id} />
                      {SYSTEM_SHORT[id] ?? id}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ev.scenarios.map((sc) => (
                <tr key={sc.scenarioId} className="border-b border-line align-top">
                  <td className="py-3 pr-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <KindBadge kind={sc.kind} size="sm" />
                      {sc.isSeamProblem ? (
                        <Badge tone="high" size="sm" title="Each auditor sees only its slice; the violation lives in the seam between domains">
                          Seam Problem
                        </Badge>
                      ) : null}
                      <span className="text-[15px] text-ink-2">{SLOW_AUDITOR_LABELS[sc.primaryDomain] ?? sc.primaryDomain}</span>
                    </div>
                    <div className="mt-1 text-lg font-semibold text-ink">{sc.title}</div>
                    <code className="font-mono text-[15px] text-ink-3">{sc.scenarioId}</code>
                  </td>
                  {systemIds.map((id) => (
                    <td key={id} className="py-3 pr-4">
                      <OutcomeCell kind={sc.kind} r={sc.results?.[id]} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader icon={Info} title="Honest blind spots" subtitle="Known limitations of this proof-of-concept" />
        {ev.knownLimitations.length ? (
          <ul className="flex flex-col gap-2.5">
            {ev.knownLimitations.map((l, i) => (
              <li key={i} className="flex items-start gap-3 rounded-xl border border-line bg-panel-2/70 px-4 py-3 text-base text-ink">
                <TriangleExclamationPoint aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-300" />
                <span>{l}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base text-ink-2">No limitations recorded in this eval run.</p>
        )}
      </Card>
    </div>
  );
}

export function BenchmarkScorecard({ state, onRetry }: { state: DashboardLoadState; onRetry: () => void }) {
  const { data } = state;
  if (!data) {
    return state.loading ? (
      <EmptyState icon={LoaderCircle} title="Loading eval results…" />
    ) : (
      <EmptyState icon={WifiOff} title="Eval data unavailable" tone="error">
        <p>{state.error}</p>
        <div className="mt-4">
          <Button variant="secondary" icon={RotateCcw} onClick={onRetry}>
            Try again
          </Button>
        </div>
      </EmptyState>
    );
  }
  if (!data.eval) {
    return (
      <EmptyState icon={FlaskConical} title="No eval run yet">
        <p>Score the three systems against the planted scenarios with:</p>
        <p className="mt-3 inline-flex items-center gap-2 rounded-lg border border-line-strong bg-[#0b0f17] px-4 py-2 font-mono text-lg text-sky-100">
          <Terminal aria-hidden className="size-5" /> npm run eval
        </p>
        <p className="mt-3">(or <code className="font-mono">npm run pipeline</code> to generate, audit and evaluate in one go)</p>
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {data.simRun ? (
        <Card>
          <CardHeader
            icon={Zap}
            title="Pre-execution gate run (Simulation & Eval tab)"
            subtitle="The three auditors over the first N events, saved from the Simulation & Eval tab"
          />
          <SimRunResults run={data.simRun} />
        </Card>
      ) : null}
      <Scorecard ev={data.eval} />
    </div>
  );
}
