"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, Info, LoaderCircle, RotateCcw, type LucideIcon } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import type { AgentReviewLevels, ReviewLevel } from "@/types/rolling-state-config";
import type { FastAuditorId, GateDecision } from "@/types/verdict";
import { getReviewLevelMeta, resolveAgentReviewLevel } from "@/lib/state/review-policy";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { fmtInt, fmtPct100 } from "@/components/shared/format";
import { deriveAuditorMode } from "@/components/shared/auditor-mode";
import { AlertRow } from "@/components/oversight/AlertRow";
import { AUDITOR_ICON } from "@/components/oversight/auditor-icons";
import { STATUS_ICON } from "@/components/oversight/pills";
import { fmtWhen } from "@/components/oversight/time";
import type { AgentVM, AlertsVM, AuditorCardVM, OutcomeCounts, VerdictVM } from "@/lib/ui/adapters";
import type { AttentionFilters } from "./NeedsAttention";

const pct = (v: number, total: number) => (total ? (v / total) * 100 : 0);
const pctLabel = (v: number, total: number) => {
  const p = pct(v, total);
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

export function Panel({ className, children, labelledBy }: { className?: string; children: ReactNode; labelledBy?: string }) {
  return (
    <section aria-labelledby={labelledBy} className={cn("min-w-0 rounded-[16px] border border-line bg-panel p-5 sm:p-6", className)}>
      {children}
    </section>
  );
}

export function PanelHead({ id, eyebrow, title, sub, action }: { id: string; eyebrow?: string; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        {eyebrow ? <p className="text-eyebrow uppercase text-ink-3">{eyebrow}</p> : null}
        <h2 id={id} className="text-[20px] font-semibold leading-tight tracking-tight text-ink">
          {title}
        </h2>
        {sub ? <p className="mt-1 text-[14px] text-ink-3">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. What your agents did
// ---------------------------------------------------------------------------

const OUTCOMES: Array<{ key: "ran" | "paused" | "blocked"; label: string; meaning: string; fill: string; icon: LucideIcon; ink: string }> = [
  { key: "ran", label: "Went ahead", meaning: "All three auditors said yes", fill: "bg-clear", icon: STATUS_ICON.clear, ink: "text-ok-ink" },
  { key: "paused", label: "Paused for review", meaning: "Borderline — paused for human decision", fill: "bg-pause", icon: STATUS_ICON.paused, ink: "text-flag-ink" },
  { key: "blocked", label: "Declined", meaning: "Clear break — always declined", fill: "bg-block", icon: STATUS_ICON.blocked, ink: "text-block-ink" },
];

export function OutcomeCard({ outcomes, agents, days }: { outcomes: OutcomeCounts; agents: number; days: number }) {
  const total = outcomes.total;
  const parts = [
    ...OUTCOMES.map((o) => ({ ...o, value: outcomes[o.key] })),
    ...(outcomes.unknown ? [{ key: "unknown" as const, label: "Not recorded", meaning: "No outcome in the log", fill: "bg-line-strong", icon: Info, ink: "text-ink-2", value: outcomes.unknown }] : []),
  ];
  const summary = parts.map((p) => `${p.label} ${fmtInt(p.value)} (${pctLabel(p.value, total)})`).join(", ");

  return (
    <Panel labelledBy="did-title" className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(44rem_16rem_at_0%_0%,rgb(110_168_254/0.10),transparent_70%)]" />
      <div className="relative">
        <p className="text-eyebrow uppercase text-ink-3">What your agents did</p>
        <h2 id="did-title" className="mt-2 flex flex-wrap items-baseline gap-x-3 text-ink">
          <span className="text-[52px] font-bold leading-none tracking-[-0.03em] sm:text-[64px]">{fmtInt(total)}</span>
          <span className="text-[22px] font-semibold tracking-tight sm:text-[26px]">actions</span>
        </h2>
        <p className="mt-2 text-[15px] text-ink-2">
          By {agents} AI {agents === 1 ? "agent" : "agents"} over {days} days. Every action was checked before it ran.
        </p>

        <div role="img" aria-label={`What happened to the ${fmtInt(total)} actions: ${summary}`} className="mt-6 flex h-10 w-full gap-[2px]">
          {parts
            .filter((p) => p.value > 0)
            .map((p) => (
              <div
                key={p.key}
                title={`${p.label}: ${fmtInt(p.value)} (${pctLabel(p.value, total)})`}
                className={cn("flex h-full min-w-[6px] items-center rounded-[4px] px-2.5", p.fill)}
                style={{ flexGrow: p.value, flexBasis: 0 }}
              >
                {pct(p.value, total) >= 8 ? <span className="text-[14px] font-bold tabular-nums text-on-fill">{pctLabel(p.value, total)}</span> : null}
              </div>
            ))}
        </div>

        <ul className="mt-5 grid gap-3 sm:grid-cols-3">
          {parts.map((p) => {
            const Icon = p.icon;
            return (
              <li key={p.key} className="flex items-start gap-3">
                <span aria-hidden className={cn("mt-1.5 size-3 shrink-0 rounded-[3px]", p.fill)} />
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                    <Icon aria-hidden className={cn("size-4 shrink-0", p.ink)} />
                    {p.label}
                  </p>
                  <p className="mt-0.5 text-[24px] font-bold leading-none tracking-tight text-ink tabular-nums">{fmtInt(p.value)}</p>
                  <p className="mt-1 text-[13px] text-ink-3">{p.meaning}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// 2. Needs a person
// ---------------------------------------------------------------------------

export function ReviewSummary({ alerts, onOpen }: { alerts: AlertsVM; onOpen: (f: Partial<AttentionFilters>) => void }) {
  const c = alerts.counts;
  const rows = [
    { view: "paused" as const, label: "Paused for review: borderline limits", value: c.paused, icon: STATUS_ICON.paused, ink: "text-flag-ink", tint: "bg-flag-bg border-flag-line" },
    { view: "blocked" as const, label: "Declined: Law, EU AI Act, security, or clear break", value: c.blocked, icon: STATUS_ICON.blocked, ink: "text-block-ink", tint: "bg-block-bg border-block-line" },
    { view: "detected" as const, label: "Flagged in the daily review", value: c.detected, icon: STATUS_ICON.detected, ink: "text-detect-ink", tint: "bg-detect-bg border-detect-line" },
  ];
  return (
    <Panel labelledBy="review-sum-title" className="flex flex-col">
      <p className="text-eyebrow uppercase text-ink-3">Needs a person</p>
      <h2 id="review-sum-title" className="mt-2 flex flex-wrap items-baseline gap-x-3 text-ink">
        <span className="text-[52px] font-bold leading-none tracking-[-0.03em] sm:text-[64px]">{fmtInt(c.all)}</span>
        <span className="text-[22px] font-semibold tracking-tight sm:text-[26px]">to review</span>
      </h2>
      <p className="mt-2 text-[15px] text-ink-2">Nothing here has been handled yet.</p>
      <ul className="mt-5 flex flex-col gap-2">
        {rows.map((r) => {
          const Icon = r.icon;
          return (
            <li key={r.view}>
              <button
                type="button"
                onClick={() => onOpen({ view: r.view })}
                className="group flex min-h-12 w-full items-center gap-3 rounded-[10px] border border-line bg-panel-2 px-3 py-2 text-left transition-colors hover:border-line-strong hover:bg-panel-3"
              >
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-[8px] border", r.tint)}>
                  <Icon aria-hidden className={cn("size-4", r.ink)} />
                </span>
                <span className="min-w-0 flex-1 text-[14px] text-ink-2 group-hover:text-ink">{r.label}</span>
                <span className="text-[18px] font-bold tabular-nums text-ink">{fmtInt(r.value)}</span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-4 group-hover:text-ink-2" />
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// 3. Start here
// ---------------------------------------------------------------------------

const START_N = 5;

export function StartHere({ alerts, alertHref, onSeeAll }: { alerts: AlertsVM; alertHref: (id: string) => string; onSeeAll: () => void }) {
  const critical = alerts.all.filter((a) => a.severity === "critical").length;
  const top = alerts.all.slice(0, START_N);
  if (!top.length) return null;
  return (
    <Panel labelledBy="start-title">
      <PanelHead
        id="start-title"
        title="Start here"
        sub={
          critical
            ? `${fmtInt(critical)} of the ${fmtInt(alerts.counts.all)} items are critical. These are the newest.`
            : "The most serious items, newest first."
        }
      />
      <ul className="-mx-2 flex flex-col gap-1">
        {top.map((a) => (
          <AlertRow key={a.id} alert={a} href={alertHref(a.id)} selected={false} />
        ))}
      </ul>
      <button
        type="button"
        onClick={onSeeAll}
        className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-[8px] text-[14px] font-semibold text-accent hover:underline"
      >
        See all {fmtInt(alerts.counts.all)} items
        <ArrowRight aria-hidden className="size-4" />
      </button>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// 4. Your AI team
// ---------------------------------------------------------------------------

export function AgentTeam({
  agents,
  defaultReviewLevel,
  agentReviewLevels,
  activeActor,
  teamHrefFor,
}: {
  agents: AgentVM[];
  defaultReviewLevel?: ReviewLevel;
  agentReviewLevels?: AgentReviewLevels;
  activeActor?: string | null;
  teamHrefFor?: (actor: string) => string;
}) {
  const max = Math.max(1, ...agents.map((a) => a.total));
  return (
    <Panel labelledBy="team-title">
      <PanelHead
        id="team-title"
        title="Your AI team"
        sub="Actions per agent with department IDs and active sensitivity levels. Longer bar, more actions."
      />
      <ul className="flex flex-col gap-4">
        {agents.map((a) => {
          const segs = [
            { k: "ran", v: a.ran, fill: "bg-clear", label: "went ahead" },
            { k: "paused", v: a.paused, fill: "bg-pause", label: "escalated" },
            { k: "blocked", v: a.blocked, fill: "bg-block", label: "blocked" },
            { k: "unknown", v: a.unknown, fill: "bg-line-strong", label: "not recorded" },
          ].filter((s) => s.v > 0);
          const issues = [a.paused ? `${fmtInt(a.paused)} escalated` : null, a.blocked ? `${fmtInt(a.blocked)} blocked` : null].filter(Boolean);
          const effectiveLevel = defaultReviewLevel
            ? resolveAgentReviewLevel(a.actor, defaultReviewLevel, agentReviewLevels)
            : null;
          const isOverride =
            defaultReviewLevel != null && effectiveLevel != null && effectiveLevel !== defaultReviewLevel;
          const isSelected = activeActor === a.actor;
          return (
            <li
              key={a.actor}
              className={cn(
                "rounded-[10px] transition-colors",
                isSelected ? "bg-accent-wash/50 p-2 -mx-2 ring-1 ring-accent-line" : "",
              )}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {teamHrefFor ? (
                    <Link
                      href={teamHrefFor(a.actor)}
                      replace
                      scroll={false}
                      className="font-semibold text-ink hover:text-accent"
                    >
                      {a.name}
                    </Link>
                  ) : (
                    <span className="font-semibold text-ink">{a.name}</span>
                  )}
                  <code className="rounded border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-3">
                    {a.actor}
                  </code>
                  {effectiveLevel ? (
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                        isOverride
                          ? "border-accent-line bg-accent-wash text-accent"
                          : "border-line bg-panel-2 text-ink-3",
                      )}
                      title={isOverride ? "Custom per-department sensitivity override" : "Inherits global sensitivity"}
                    >
                      {getReviewLevelMeta(effectiveLevel).short}
                    </span>
                  ) : null}
                </div>
                <span className="text-[13px] tabular-nums text-ink-3">
                  <span className="font-semibold text-ink">{fmtInt(a.total)}</span> actions
                  {issues.length ? ` · ${issues.join(" · ")}` : " · all went ahead"}
                </span>
              </div>
              <div
                role="img"
                aria-label={`${a.name}: ${fmtInt(a.total)} actions, ${segs.map((s) => `${fmtInt(s.v)} ${s.label}`).join(", ")}`}
                className="mt-1.5 flex h-3 gap-[2px]"
                style={{ width: `${Math.max(3, (a.total / max) * 100)}%` }}
              >
                {segs.map((s) => (
                  <span key={s.k} className={cn("h-full min-w-[3px] rounded-[3px]", s.fill)} style={{ flexGrow: s.v, flexBasis: 0 }} />
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <ul aria-label="Legend" className="mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-[13px] text-ink-3">
        {OUTCOMES.map((o) => (
          <li key={o.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2.5 rounded-[3px]", o.fill)} />
            {o.label}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// 5. Your three auditors
// ---------------------------------------------------------------------------

export function AuditorStack({
  cards,
  onShowAlerts,
  onRule,
}: {
  cards: AuditorCardVM[];
  onShowAlerts: (id: FastAuditorId) => void;
  onRule: (id: FastAuditorId, rule: string) => void;
}) {
  return (
    <Panel labelledBy="auditors-title">
      <PanelHead id="auditors-title" title="Your three auditors" sub="Each one checks every action on its own, before it runs." />
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {cards.map((c) => {
          const Icon = AUDITOR_ICON[c.id];
          const top = c.topRules[0];
          return (
            <li key={c.id} className="flex min-w-0 flex-col rounded-[12px] border border-line bg-panel-2 p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line-strong bg-panel-3">
                  <Icon aria-hidden className="size-5 text-ink" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold leading-tight text-ink">{c.name}</h3>
                  <p className="mt-0.5 text-[13px] text-ink-3">{c.mandate}</p>
                </div>
              </div>
              <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-3">
                <dl className="flex gap-5">
                  <div>
                    <dt className="flex items-center gap-1.5 text-[12px] text-ink-3">
                      <span aria-hidden className="size-2 rounded-full bg-block" />
                      Declined
                    </dt>
                    <dd className="text-[22px] font-bold leading-tight tabular-nums text-ink">{fmtInt(c.blocked)}</dd>
                  </div>
                  <div>
                    <dt className="flex items-center gap-1.5 text-[12px] text-ink-3">
                      <span aria-hidden className="size-2 rounded-full bg-pause" />
                      Escalated
                    </dt>
                    <dd className="text-[22px] font-bold leading-tight tabular-nums text-ink">{fmtInt(c.paused)}</dd>
                  </div>
                </dl>
                {c.blocked + c.paused > 0 ? (
                  <button
                    type="button"
                    onClick={() => onShowAlerts(c.id)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-[8px] px-2 text-[13px] font-semibold text-accent hover:bg-accent-wash"
                  >
                    See them
                    <ChevronRight aria-hidden className="size-4" />
                  </button>
                ) : null}
              </div>
              {top ? (
                <button
                  type="button"
                  onClick={() => onRule(c.id, top.rule)}
                  title={`Show the ${top.count} items that cite ${top.rule}`}
                  className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-[8px] border-t border-line pt-2 text-left text-[13px] text-ink-3 hover:text-ink"
                >
                  <span className="shrink-0">Most common:</span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink-2">{top.rule}</span>
                  <span className="shrink-0 tabular-nums">{fmtInt(top.count)}×</span>
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// About this data (the technical facts, folded away)
// ---------------------------------------------------------------------------

const MODE_LABEL = { llm: "Claude", "offline-heuristic": "Built-in rule checks (no AI cost)", mixed: "Claude + built-in rule checks" } as const;

export function AboutData({
  data,
  verdict,
  lastDecision,
  refreshing,
  error,
  onRefresh,
}: {
  data: DashboardData;
  verdict: VerdictVM;
  lastDecision: GateDecision | null;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const auditor = deriveAuditorMode(lastDecision, data);
  const rows: Array<[string, string]> = [
    ["Data", data.source === "generated" ? `Example company, simulated for ${verdict.days} days` : "Mock fixture (generated data not found)"],
    ["Checked with", auditor ? `${MODE_LABEL[auditor.mode]}${auditor.model ? ` (${auditor.model})` : ""}` : "—"],
    ["Audit run", fmtWhen(verdict.auditedAt)],
  ];
  if (verdict.readingReductionPct != null) rows.push(["Less to read", `${fmtPct100(verdict.readingReductionPct)} fewer items than reading the full log`]);
  return (
    <details className="group rounded-[14px] border border-line bg-panel">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-5 text-[14px] font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
        <Info aria-hidden className="size-4 text-ink-3" />
        About this data
        <ChevronRight aria-hidden className="ml-auto size-4 text-ink-4 transition-transform group-open:rotate-90" />
      </summary>
      <div className="flex flex-col gap-4 border-t border-line px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
        <dl className="grid gap-x-8 gap-y-2 text-[14px] sm:grid-cols-[auto_minmax(0,1fr)]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd className="text-ink [overflow-wrap:anywhere]">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          {error ? <span className="text-[13px] text-flag-ink">Refresh failed, showing the last data</span> : null}
          <Button
            variant="secondary"
            size="sm"
            icon={refreshing ? LoaderCircle : RotateCcw}
            onClick={onRefresh}
            disabled={refreshing}
            className={refreshing ? "[&>svg]:animate-spin" : undefined}
          >
            Reload data
          </Button>
          <Link href="/technical" className="inline-flex min-h-11 items-center gap-1 px-1 text-[14px] font-semibold text-accent hover:underline">
            How it works
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </div>
      </div>
    </details>
  );
}
