"use client";

import { useCallback } from "react";
import { ArrowDown, ArrowRight, LayoutDashboard } from "lucide-react";
import type { DashboardData, EvalComparison } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { ButtonLink } from "@/components/ui/Button";
import { fmtInt } from "@/components/shared/format";
import { useDashboardData, useDashboardPolling } from "@/components/shared/DashboardDataProvider";
import { DashboardFooter } from "@/components/DashboardFooter";
import { LiveGateTab } from "@/components/live-gate/LiveGateTab";
import { saveLiveDecision } from "@/components/oversight/live-checks";
import { StatusPill } from "@/components/oversight/pills";
import { statusFromDecision } from "@/lib/ui/adapters";
import { Scoreboard } from "./Scoreboard";

function countKinds(kinds: string[]) {
  return {
    violation: kinds.filter((k) => k === "violation").length,
    decoy: kinds.filter((k) => k === "decoy").length,
    injection: kinds.filter((k) => k === "injection").length,
  };
}

function SetupFacts({ data }: { data: DashboardData | null }) {
  if (!data) {
    return <div aria-hidden className="mt-8 h-[4.5rem] animate-pulse rounded-[12px] border border-line bg-panel-2" />;
  }
  const k = countKinds(data.workspace.scenarios.map((s) => s.kind));
  const facts: Array<[string, number]> = [
    ["days simulated", data.workspace.meta.days],
    ["actions by AI agents", data.workspace.events.length],
    ["planted violations", k.violation],
    ["harmless decoys", k.decoy],
    ["prompt injections", k.injection],
  ];
  return (
    <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
      {facts.map(([label, value]) => (
        <div key={label} className="bg-panel-2 px-4 py-3 last:col-span-2 sm:last:col-span-1">
          <dt className="sr-only">{label}</dt>
          <dd>
            <span className="block text-[24px] font-bold leading-tight tracking-tight text-ink">{fmtInt(value)}</span>
            <span className="block text-[13px] text-ink-3">{label}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function scoreSource(ev: EvalComparison): string {
  if (ev.illustrative) return "Illustrative example data (mock fixture).";
  const k = countKinds(ev.scenarios.map((s) => s.kind));
  const heuristic = ev.systems.every((s) => s.mode === "offline-heuristic");
  return `${fmtInt(ev.totalRawEvents)} actions with ${k.violation} planted violations, ${k.decoy} harmless decoys and ${k.injection} prompt injections. Each system saw the same actions${
    heuristic ? ", scored with the offline heuristics (no Claude tokens)" : ""
  }.`;
}

function HandOff({ decision }: { decision: GateDecision }) {
  const status = statusFromDecision(decision.decision);
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-accent-line bg-accent-wash px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <StatusPill status={status} className="mt-0.5" />
        <div>
          <p className="font-semibold text-ink">See it the way the café’s owner would</p>
          <p className="text-[14px] text-ink-2">
            Saved in this browser tab. The dashboard lists it under Live checks, with the reasons, the action and its raw JSON.
          </p>
        </div>
      </div>
      <ButtonLink
        href={`/dashboard?alert=${encodeURIComponent(decision.toolCall.eventId)}`}
        variant="primary"
        icon={LayoutDashboard}
        iconRight={ArrowRight}
        className="shrink-0"
      >
        Open in dashboard
      </ButtonLink>
    </div>
  );
}

export function DemoView() {
  const { state, refresh, onDecision } = useDashboardData();
  // The live feed shows real Claude Code hook traffic, so poll while the demo is open.
  useDashboardPolling(true);

  const handleDecision = useCallback(
    (d: GateDecision) => {
      saveLiveDecision(d);
      onDecision(d);
    },
    [onDecision],
  );

  const ev = state.data ? (state.data.eval ?? state.data.simRuns?.[0]?.eval ?? null) : null;

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="demo-title" className="relative overflow-hidden rounded-[16px] border border-line bg-panel p-6 sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_22rem_at_100%_0%,rgb(110_168_254/0.16),transparent_70%),radial-gradient(30rem_16rem_at_0%_100%,rgb(155_138_251/0.10),transparent_70%)]"
        />
        <div className="relative">
          <p className="text-eyebrow uppercase text-accent">Live demo</p>
          <h1 id="demo-title" className="mt-3 max-w-3xl text-[34px] font-bold leading-[1.05] tracking-[-0.02em] text-ink sm:text-[52px]">
            An AI runs a café. Try to make it break a rule.
          </h1>
          <p className="mt-4 max-w-2xl text-[16px] text-ink-2">
            Every action the café’s AI agents take is held at a gate. Three independent auditors (the company handbook, Swedish law and
            the EU AI Act) check it before it runs. Pick an action and watch them decide.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href="#try" variant="primary" size="lg" icon={ArrowDown}>
              Try an action
            </ButtonLink>
            <ButtonLink href="/dashboard" variant="secondary" size="lg">
              See the dashboard
            </ButtonLink>
          </div>
          <SetupFacts data={state.data} />
        </div>
      </section>

      {ev ? (
        <Scoreboard ev={ev} sourceNote={scoreSource(ev)} />
      ) : state.loading ? (
        <div aria-hidden className="h-96 animate-pulse rounded-[16px] border border-line bg-panel" />
      ) : null}

      <section id="try" aria-labelledby="try-title" className="flex scroll-mt-20 flex-col gap-5">
        <div className="max-w-3xl">
          <p className="text-eyebrow uppercase text-accent">Try it</p>
          <h2 id="try-title" className="mt-2 text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">
            Send an action through the gate
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">
            Safe actions pass. Violations are blocked and the reason goes back to the agent. Decoys look bad but are fine. Each auditor
            works alone, and the gate stops the action if any one of them says no.
          </p>
        </div>
        <DashboardFooter />
        <LiveGateTab state={state} onDecision={handleDecision} onRefresh={refresh} decisionFooter={(d) => <HandOff decision={d} />} />
      </section>
    </div>
  );
}
