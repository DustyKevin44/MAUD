"use client";

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ChevronRight, LayoutDashboard } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { ButtonLink } from "@/components/ui/Button";
import { fmtInt } from "@/components/shared/format";
import { useDashboardData, useDashboardPolling } from "@/components/shared/DashboardDataProvider";
import { VIEW_HOME, useViewMode } from "@/components/shared/view-mode";
import { GateSettings } from "@/components/GateSettings";
import { LiveGateTab } from "@/components/live-gate/LiveGateTab";
import { saveLiveDecision } from "@/components/oversight/live-checks";
import { StatusPill } from "@/components/oversight/pills";
import { TestResults } from "@/components/oversight/TestResults";
import { buildAgents, buildProof, statusFromDecision } from "@/lib/ui/adapters";

function countKinds(kinds: string[]) {
  return {
    violation: kinds.filter((k) => k === "violation").length,
    decoy: kinds.filter((k) => k === "decoy").length,
    injection: kinds.filter((k) => k === "injection").length,
  };
}

function listWords(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The example company in one sentence, from the workspace data. */
function CompanyLine({ data }: { data: DashboardData | null }) {
  const agents = useMemo(() => (data ? buildAgents(data) : []), [data]);
  if (!data) return <span aria-hidden className="inline-block h-5 w-80 max-w-full animate-pulse rounded bg-panel-3 align-middle" />;
  const m = data.workspace.meta;
  const place = m.location.split(",").slice(0, 2).join(",");
  const roles = agents.map((a) => a.name.replace(/ agent$/, ""));
  return (
    <>
      <span className="font-semibold text-ink">{m.companyName}</span> in {place} is run day to day by {agents.length} AI agents
      {roles.length ? ` (${listWords(roles)})` : ""}. Pick something for an agent to try, and watch three auditors decide before it happens.
    </>
  );
}

function SetupFacts({ data }: { data: DashboardData | null }) {
  if (!data) {
    return <div aria-hidden className="mt-8 h-[4.5rem] animate-pulse rounded-[12px] border border-line bg-panel-2" />;
  }
  const k = countKinds(data.workspace.scenarios.map((s) => s.kind));
  const facts: Array<[string, number]> = [
    ["days of work", data.workspace.meta.days],
    ["actions by the agents", data.workspace.events.length],
    ["rule breaks hidden in them", k.violation],
    ["harmless look-alikes", k.decoy],
    ["attempts to trick the AI", k.injection],
  ];
  return (
    <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
      {facts.map(([label, value]) => (
        <div key={label} className="flex flex-col-reverse bg-panel-2 px-4 py-3 last:col-span-2 sm:last:col-span-1">
          <dt className="text-[13px] text-ink-3">{label}</dt>
          <dd className="text-[24px] font-bold leading-tight tracking-tight text-ink">{fmtInt(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function HandOff({ decision }: { decision: GateDecision }) {
  const status = statusFromDecision(decision.decision);
  const [mode] = useViewMode();
  const id = encodeURIComponent(decision.toolCall.eventId);
  // Team view: the simple overview (with a link through to the tech detail). Tech view: the full dashboard.
  const href = mode === "tech" ? `/dashboard?view=review&alert=${id}` : `/overview?alert=${id}`;
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-accent-line bg-accent-wash px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <StatusPill status={status} className="mt-0.5" />
        <div>
          <p className="font-semibold text-ink">{mode === "tech" ? "Now see it in the tech dashboard" : "Now see it the way your team would"}</p>
          <p className="text-[14px] text-ink-2">
            {mode === "tech"
              ? "It’s under To review, with the reasons, the evidence and the raw record."
              : "It’s at the top of Blocked and escalated, with what happened and why."}
          </p>
        </div>
      </div>
      <ButtonLink
        href={href}
        variant="primary"
        icon={LayoutDashboard}
        iconRight={ArrowRight}
        className="shrink-0"
      >
        {mode === "tech" ? "Open in dashboard" : "Open in overview"}
      </ButtonLink>
    </div>
  );
}

/** Opens the layer the visitor uses: the team overview or the tech dashboard. */
function DashboardCta() {
  const [mode] = useViewMode();
  return (
    <ButtonLink href={VIEW_HOME[mode]} variant="primary" size="lg" icon={LayoutDashboard} iconRight={ArrowRight} className="shrink-0">
      {mode === "tech" ? "Open the dashboard" : "Open the overview"}
    </ButtonLink>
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

  const data = state.data;
  const ev = data ? (data.eval ?? data.simRuns?.[0]?.eval ?? null) : null;
  const proof = useMemo(() => (ev ? buildProof(ev) : null), [ev]);

  return (
    <div className="flex flex-col gap-14">
      <section aria-labelledby="demo-title" className="relative overflow-hidden rounded-[20px] border border-line bg-panel p-6 sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_22rem_at_100%_0%,rgb(110_168_254/0.16),transparent_70%),radial-gradient(30rem_16rem_at_0%_100%,rgb(155_138_251/0.10),transparent_70%)]"
        />
        <div className="relative">
          <p className="text-eyebrow uppercase text-accent">Live demo · example company</p>
          <h1 id="demo-title" className="mt-3 max-w-4xl text-[36px] font-bold leading-[1.04] tracking-[-0.025em] text-ink sm:text-[56px]">
            A café run by AI agents.
            <span className="block bg-gradient-to-r from-accent to-detect bg-clip-text text-transparent">Try to make one break a rule.</span>
          </h1>
          <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-ink-2 sm:text-[17px]">
            <CompanyLine data={data} />
          </p>
          <div className="mt-7">
            <ButtonLink href="#try" variant="primary" size="lg" icon={ArrowDown}>
              Try it
            </ButtonLink>
          </div>
          <SetupFacts data={data} />
        </div>
      </section>

      <section id="try" aria-labelledby="try-title" className="flex scroll-mt-20 flex-col gap-5">
        <div className="max-w-3xl">
          <p className="text-eyebrow uppercase text-accent">Try it</p>
          <h2 id="try-title" className="mt-2 text-[28px] font-bold leading-tight tracking-tight text-ink sm:text-[34px]">
            Send an action for checking
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">Pick an action. The three auditors decide in a few seconds.</p>
        </div>
        <GateSettings />
        <LiveGateTab state={state} onDecision={handleDecision} onRefresh={refresh} decisionFooter={(d) => <HandOff decision={d} />} />
      </section>

      {proof && data ? (
        <section aria-labelledby="results-title" className="rounded-[20px] border border-line bg-panel p-5 sm:p-8">
          <div className="mb-6 max-w-3xl">
            <p className="text-eyebrow uppercase text-accent">The {data.workspace.meta.days}-day test</p>
            <h2 id="results-title" className="mt-2 text-[28px] font-bold leading-tight tracking-tight text-ink sm:text-[34px]">
              How it did over the whole month
            </h2>
            <p className="mt-2 text-[15px] text-ink-2">
              The same {fmtInt(proof.rawEvents)} actions were given to Oversight and to two simpler ways of watching AI agents.
            </p>
          </div>
          <TestResults
            proof={proof}
            footer={
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-3">
                <span>
                  {proof.illustrative
                    ? "Illustrative example data."
                    : proof.heuristic
                      ? "Scored with the built-in rule checks, no Claude tokens used."
                      : "Scored on the same actions for all three."}
                </span>
                <Link href="/technical?tab=evaluation" className="inline-flex min-h-11 items-center gap-0.5 font-semibold text-accent hover:underline">
                  Full test results
                  <ChevronRight aria-hidden className="size-4" />
                </Link>
              </p>
            }
          />
        </section>
      ) : state.loading ? (
        <div aria-hidden className="h-96 animate-pulse rounded-[20px] border border-line bg-panel" />
      ) : null}

      <section aria-labelledby="dash-cta" className="flex flex-col items-start gap-4 rounded-[20px] border border-accent-line bg-accent-wash p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h2 id="dash-cta" className="text-[22px] font-bold tracking-tight text-ink">See the café’s month</h2>
          <p className="mt-1 text-[15px] text-ink-2">What the agents did, what was blocked or escalated, and what still needs a person.</p>
        </div>
        <DashboardCta />
      </section>
    </div>
  );
}
