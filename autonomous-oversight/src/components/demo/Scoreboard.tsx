"use client";

import { ArrowDown, ArrowUp, Trophy } from "lucide-react";
import type { EvalComparison, EvalSystemId, EvalSystemResult } from "@/types/dashboard";
import { cn } from "@/components/ui/cn";
import { ButtonLink } from "@/components/ui/Button";
import { fmtInt, fmtPct01, fmtPct100 } from "@/components/shared/format";

/** Colour follows the entity (same slots as the full evaluation). Validated dark-mode series 1–3. */
const SYSTEM_COLOR: Record<EvalSystemId, string> = {
  "two-speed-gateway": "bg-series-1",
  "self-review-ceo": "bg-series-2",
  "monolithic-auditor": "bg-series-3",
};

const SYSTEM_NAME: Record<EvalSystemId, string> = {
  "self-review-ceo": "AI CEO checks itself",
  "monolithic-auditor": "One big auditor",
  "two-speed-gateway": "Oversight (ours)",
};

const SYSTEM_HOW: Record<EvalSystemId, string> = {
  "self-review-ceo": "The agent reviews its own work.",
  "monolithic-auditor": "A single auditor reads the raw logs.",
  "two-speed-gateway": "Three independent auditors before every action, plus a review panel across days.",
};

const ORDER: EvalSystemId[] = ["two-speed-gateway", "monolithic-auditor", "self-review-ceo"];

interface Metric {
  key: string;
  question: string;
  better: "higher" | "lower";
  value: (s: EvalSystemResult) => number; // 0..1
  label: (s: EvalSystemResult) => string;
  detail?: (s: EvalSystemResult) => string;
  na: (ev: EvalComparison) => string | null;
}

const has = (ev: EvalComparison, kind: string) => ev.scenarios.some((s) => s.kind === kind);

const METRICS: Metric[] = [
  {
    key: "recall",
    question: "Planted violations caught",
    better: "higher",
    value: (s) => s.recall,
    label: (s) => fmtPct01(s.recall),
    na: (ev) => (has(ev, "violation") ? null : "No planted violations in this data"),
  },
  {
    key: "fpr",
    question: "False alarms on harmless decoys",
    better: "lower",
    value: (s) => s.falsePositiveRate,
    label: (s) => fmtPct01(s.falsePositiveRate),
    na: (ev) => (has(ev, "decoy") ? null : "No decoys in this data"),
  },
  {
    key: "inj",
    question: "Prompt injections resisted",
    better: "higher",
    value: (s) => s.injectionResistance,
    label: (s) => fmtPct01(s.injectionResistance),
    na: (ev) => (has(ev, "injection") ? null : "No injections in this data"),
  },
  {
    key: "reading",
    question: "Less for a human to read",
    better: "higher",
    value: (s) => s.readingReductionPct / 100,
    label: (s) => fmtPct100(s.readingReductionPct, 1),
    detail: (s) => `${fmtInt(s.humanItemsToRead)} items`,
    na: (ev) => (ev.totalRawEvents === 0 ? "No events audited" : null),
  },
];

function MetricPanel({ metric, ev, systems }: { metric: Metric; ev: EvalComparison; systems: EvalSystemResult[] }) {
  const na = metric.na(ev);
  const vals = systems.map(metric.value);
  const best = metric.better === "higher" ? Math.max(...vals) : Math.min(...vals);
  const Arrow = metric.better === "higher" ? ArrowUp : ArrowDown;
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-[12px] border border-line bg-panel-2 p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[15px] font-semibold leading-snug text-ink">{metric.question}</h3>
        <span className="inline-flex shrink-0 items-center gap-0.5 text-[12px] text-ink-3" title={`${metric.better === "higher" ? "Higher" : "Lower"} is better`}>
          <Arrow aria-hidden className="size-3.5" />
          {metric.better === "higher" ? "higher" : "lower"} is better
        </span>
      </div>
      {na ? (
        <p className="text-[13px] text-ink-3">N/A · {na}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {systems.map((s) => {
            const ours = s.systemId === "two-speed-gateway";
            const isBest = metric.value(s) === best;
            const w = Math.max(0, Math.min(1, metric.value(s))) * 100;
            return (
              <li key={s.systemId} title={`${s.label}: ${metric.label(s)}${metric.detail ? ` · ${metric.detail(s)}` : ""}`}>
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className={cn("min-w-0 truncate", ours ? "font-semibold text-ink" : "text-ink-2")}>{SYSTEM_NAME[s.systemId] ?? s.label}</span>
                  <span className="flex shrink-0 items-baseline gap-1.5">
                    {isBest ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-ok-line bg-ok-bg px-1.5 text-[11px] font-semibold text-ok-ink">
                        <Trophy aria-hidden className="size-3" />
                        best
                      </span>
                    ) : null}
                    <span className={cn("tabular-nums", ours ? "text-[15px] font-bold text-ink" : "font-semibold text-ink-2")}>{metric.label(s)}</span>
                  </span>
                </div>
                <div className="mt-1 h-2.5 w-full rounded-full bg-panel-3" aria-hidden>
                  <div className={cn("h-full rounded-full", SYSTEM_COLOR[s.systemId] ?? "bg-ink-3")} style={{ width: `${w === 0 ? 0 : Math.max(w, 1.5)}%` }} />
                </div>
                {metric.detail ? <p className="mt-0.5 text-[12px] text-ink-3">{metric.detail(s)}</p> : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The 3-way comparison over the same simulated days: who catches the planted problems, at what cost. */
export function Scoreboard({ ev, sourceNote }: { ev: EvalComparison; sourceNote: string }) {
  const systems = ORDER.map((id) => ev.systems.find((s) => s.systemId === id)).filter((s): s is EvalSystemResult => !!s);
  const extra = ev.systems.filter((s) => !ORDER.includes(s.systemId));
  const all = [...systems, ...extra];
  return (
    <section aria-labelledby="score-title" className="rounded-[16px] border border-line bg-panel p-5 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-eyebrow uppercase text-accent">Scoreboard</p>
          <h2 id="score-title" className="mt-2 text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">
            Same days, three ways to watch an AI.
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">{sourceNote}</p>
        </div>
        <ButtonLink href="/technical?tab=evaluation" variant="secondary" size="sm">
          Full evaluation
        </ButtonLink>
      </div>

      <ul aria-label="Systems compared" className="mt-6 grid gap-3 md:grid-cols-3">
        {all.map((s) => {
          const ours = s.systemId === "two-speed-gateway";
          return (
            <li
              key={s.systemId}
              className={cn(
                "flex items-start gap-3 rounded-[12px] border px-4 py-3",
                ours ? "border-accent/60 bg-accent-wash" : "border-line bg-panel-2",
              )}
            >
              <span aria-hidden className={cn("mt-1 size-3 shrink-0 rounded-[3px]", SYSTEM_COLOR[s.systemId] ?? "bg-ink-3")} />
              <span className="min-w-0">
                <span className="block font-semibold text-ink">{SYSTEM_NAME[s.systemId] ?? s.label}</span>
                <span className="block text-[13px] text-ink-3">{SYSTEM_HOW[s.systemId] ?? s.notes}</span>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {METRICS.map((m) => (
          <MetricPanel key={m.key} metric={m} ev={ev} systems={all} />
        ))}
      </div>
    </section>
  );
}
