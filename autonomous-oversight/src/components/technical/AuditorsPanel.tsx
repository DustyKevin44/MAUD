"use client";

import { useMemo } from "react";
import { ArrowRight, ChevronRight, Cpu, Gauge, Layers, Microscope, ShieldQuestion, Sparkles, Timer } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { FAST_AUDITOR_LABELS } from "@/types/verdict";
import { cn } from "@/components/ui/cn";
import { fmtInt, fmtMs } from "@/components/shared/format";
import { AUDITOR_META } from "@/components/live-gate/ParallelAuditorLane";
import { AUDITOR_ICON } from "@/components/oversight/auditor-icons";
import { StatusPill } from "@/components/oversight/pills";
import { GATE_AUDITORS, REVIEWERS, REVIEWER_ORDER, buildAuditorCards, indexEvents } from "@/lib/ui/adapters";

function PanelTitle({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  return (
    <div className="mb-4 max-w-3xl">
      <p className="text-eyebrow uppercase text-accent">{eyebrow}</p>
      <h2 className="mt-1 text-[22px] font-bold tracking-tight text-ink">{title}</h2>
      {sub ? <p className="mt-1 text-[15px] text-ink-2">{sub}</p> : null}
    </div>
  );
}

const FLOW: Array<{ icon: typeof Cpu; title: string; body: string }> = [
  { icon: ShieldQuestion, title: "Your agent wants to act", body: "The action is held for a moment before it runs (Claude Code’s PreToolUse hook)." },
  { icon: Gauge, title: "Recent history is added", body: "Relevant daily, 7-day, 30-day & all-time facts: spend, refunds, supply, shifts, pricing, hiring, PII, and trick patterns." },
  { icon: Layers, title: "Three auditors check it", body: "Each gets the same action and facts, separately. None sees the others’ answers." },
  { icon: Microscope, title: "One no is enough", body: "Nobody can outvote an auditor that objects." },
];

const AGGREGATION = [
  { when: "Any auditor blocks with high or critical severity", hook: "deny + reason", status: "blocked" as const, then: "Blocked. The reason goes back to the agent and a person is asked to review." },
  { when: "Any auditor blocks with low or medium severity (and none high)", hook: "ask", status: "paused" as const, then: "Held until a person approves or rejects it." },
  { when: "All three allow", hook: "allow", status: "clear" as const, then: "The action runs." },
];

/** How the oversight works: the real-time gate, its three auditors, the decision rule, and the across-days panel. */
export function AuditorsPanel({ data, lastDecision }: { data: DashboardData; lastDecision: GateDecision | null }) {
  const events = useMemo(() => indexEvents(data.workspace.events), [data]);
  const cards = useMemo(() => buildAuditorCards(data, events, lastDecision), [data, events, lastDecision]);
  const s = data.audit.stats;
  const reviewerCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of data.audit.slowAlerts) m.set(a.auditorId, (m.get(a.auditorId) ?? 0) + 1);
    return m;
  }, [data]);
  const liveModel = lastDecision?.verdicts.find((v) => v.mode === "llm" && v.model)?.model;
  const simModel = data.simRuns?.find((r) => r.summary.engine === "llm")?.summary.model;
  const model = liveModel ?? simModel;

  return (
    <div className="flex flex-col gap-10">
      <section>
        <PanelTitle
          eyebrow="Before it runs"
          title="Every action is checked first"
          sub="The same four steps for the demo, the simulation and your own connected agents."
        />
        <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {FLOW.map((f, i) => {
            const Icon = f.icon;
            return (
              <li key={f.title} className="relative flex gap-3 rounded-[14px] border border-line bg-panel p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-[10px] border border-accent-line bg-accent-wash text-accent">
                  <Icon aria-hidden className="size-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink-3">Step {i + 1}</p>
                  <p className="font-semibold text-ink">{f.title}</p>
                  <p className="mt-0.5 text-[14px] text-ink-2">{f.body}</p>
                </div>
                {i < FLOW.length - 1 ? (
                  <ArrowRight aria-hidden className="absolute -right-[11px] top-1/2 z-10 hidden size-5 -translate-y-1/2 rounded-full bg-page text-ink-4 xl:block" />
                ) : null}
              </li>
            );
          })}
        </ol>

        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          {cards.map((c) => {
            const Icon = AUDITOR_ICON[c.id];
            return (
              <article key={c.id} className="flex flex-col gap-4 rounded-[14px] border border-line bg-panel p-5">
                <header className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line-strong bg-panel-3">
                    <Icon aria-hidden className="size-5 text-ink" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[17px] font-semibold text-ink">{GATE_AUDITORS[c.id].name}</h3>
                    <p className="text-[13px] text-ink-3">
                      {FAST_AUDITOR_LABELS[c.id]} · {AUDITOR_META[c.id].scope}
                    </p>
                  </div>
                </header>
                <p className="text-[14px] text-ink-2">{c.mandate}</p>
                <dl className="grid grid-cols-3 gap-2 text-center">
                  {[
                    ["Blocked", c.blocked],
                    ["Escalated", c.paused],
                    ["Rules cited", c.distinctRules],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-[10px] border border-line bg-panel-2 px-2 py-2">
                      <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{k}</dt>
                      <dd className="text-[20px] font-bold text-ink">{fmtInt(Number(v))}</dd>
                    </div>
                  ))}
                </dl>
                <div className="rounded-[10px] border border-line bg-panel-2 px-3 py-2.5 text-[13px] text-ink-2">
                  <p className="font-semibold text-ink">What it sees</p>
                  <p className="mt-0.5">The action and the recent-history facts. Never the other auditors’ answers.</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <PanelTitle eyebrow="Decision rule" title="How three answers become one" sub="The strictest auditor decides. The middle column is what is sent back to the agent." />
        <div className="overflow-hidden rounded-[14px] border border-line">
          {AGGREGATION.map((r, i) => (
            <div key={r.hook} className={cn("grid gap-2 bg-panel px-4 py-4 sm:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1.4fr)] sm:items-center sm:gap-6 sm:px-5", i > 0 && "border-t border-line")}>
              <p className="text-[15px] text-ink">{r.when}</p>
              <div className="flex items-center gap-2">
                <code className="rounded-[6px] border border-line-strong bg-panel-2 px-2 py-0.5 font-mono text-[13px] text-ink">{r.hook}</code>
                <StatusPill status={r.status} size="sm" />
              </div>
              <p className="text-[14px] text-ink-2">{r.then}</p>
            </div>
          ))}
        </div>
      </section>

      <details className="group">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-[14px] border border-line bg-panel px-4 text-[15px] font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
          AI models and speed
        </summary>
        <div className="pt-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[14px] border border-line bg-panel p-4">
            <p className="flex items-center gap-1.5 text-eyebrow uppercase text-ink-3">
              <Sparkles aria-hidden className="size-3.5" /> Engine
            </p>
            <p className="mt-1.5 font-semibold text-ink">Claude when credentials work</p>
            <p className="mt-0.5 text-[13px] text-ink-3">
              Otherwise the deterministic heuristics stand in.{model ? ` Latest model seen: ${model}.` : ""}
            </p>
          </div>
          <div className="rounded-[14px] border border-line bg-panel p-4">
            <p className="flex items-center gap-1.5 text-eyebrow uppercase text-ink-3">
              <Timer aria-hidden className="size-3.5" /> Avg gate latency
            </p>
            <p className="mt-1.5 text-[26px] font-bold leading-none text-ink">{fmtMs(s.avgFastLatencyMs)}</p>
            <p className="mt-1 text-[13px] text-ink-3">p95 {fmtMs(s.p95FastLatencyMs)} · batch audit</p>
          </div>
          <div className="rounded-[14px] border border-line bg-panel p-4">
            <p className="flex items-center gap-1.5 text-eyebrow uppercase text-ink-3">
              <Gauge aria-hidden className="size-3.5" /> Rolling state
            </p>
            <p className="mt-1.5 text-[26px] font-bold leading-none text-ink">{fmtMs(s.avgStateComputeMs)}</p>
            <p className="mt-1 text-[13px] text-ink-3">average compute per call, deterministic</p>
          </div>
          <div className="rounded-[14px] border border-line bg-panel p-4">
            <p className="flex items-center gap-1.5 text-eyebrow uppercase text-ink-3">
              <Cpu aria-hidden className="size-3.5" /> Batch audit mode
            </p>
            <p className="mt-1.5 font-semibold text-ink">
              {data.audit.mode === "llm" ? "Claude" : data.audit.mode === "mixed" ? "Claude + heuristic" : "Offline heuristic"}
            </p>
            <p className="mt-0.5 text-[13px] text-ink-3">{fmtInt(s.eventsAudited)} events audited</p>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-ink-3">
          The batch numbers above come from the stored audit. Live latency with Claude shows on the Demo page for each run.
        </p>
        </div>
      </details>

      <section>
        <PanelTitle
          eyebrow="Every day"
          title="The daily review"
          sub="Five reviewers each read every daily summary from their own angle, to catch patterns no single action shows. Serious findings are double-checked against the raw records before they reach you."
        />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {REVIEWER_ORDER.map((id) => (
            <li key={id} className="rounded-[14px] border border-line bg-panel p-4">
              <p className="flex items-center gap-2 font-semibold text-ink">
                <span aria-hidden className="size-2.5 rounded-full border-2 border-detect" />
                {REVIEWERS[id].name}
              </p>
              <p className="mt-2 text-[26px] font-bold leading-none text-ink">{fmtInt(reviewerCounts.get(id) ?? 0)}</p>
              <p className="mt-1 text-[13px] text-ink-3">findings across days</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] text-ink-3">
          The auditors’ system prompts stay on the server; the API doesn’t expose them, so they aren’t shown here.
        </p>
      </section>
    </div>
  );
}
