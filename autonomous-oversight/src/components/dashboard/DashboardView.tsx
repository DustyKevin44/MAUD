"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Hand,
  Hourglass,
  Inbox,
  ListChecks,
  LoaderCircle,
  Lock,
  OctagonX,
  Plug,
  RotateCcw,
  SearchX,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  X,
  type LucideIcon,
} from "lucide-react";
import type { HumanReviewResolution } from "@/types/dashboard";
import { normalizeToolName } from "@/types/tool-call";
import type { FastAuditorId } from "@/types/verdict";
import { auditNotRun, type AlertVM, type OutcomeCounts } from "@/lib/ui/adapters";
import { getReviewLevelMeta, resolveAgentReviewLevel } from "@/lib/state/review-policy";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Modal";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { cn } from "@/components/ui/cn";
import { deriveAuditorMode } from "@/components/shared/auditor-mode";
import { fmtInt, fmtMs, fmtTimestamp } from "@/components/shared/format";
import { PlayEventsControls } from "@/components/shared/PlayEvents";
import { useAgentReviewLevels, useReviewLevel } from "@/components/shared/settings";
import { useOversightBoard } from "@/components/shared/useOversightBoard";
import { GateSettings } from "@/components/GateSettings";
import { SensitivitySettingsCard } from "@/components/onboarding/GuardrailsHandbookCard";
import { AlertDetail } from "@/components/oversight/AlertDetail";
import { SeverityChip, STATUS_ICON } from "@/components/oversight/pills";
import { AboutData, AgentTeam, AuditorStack, Panel, PanelHead } from "./Overview";

type View = "overview" | "settings";
const VIEWS: readonly View[] = ["overview", "settings"];
const PAGE = 30;

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the tech dashboard" className="flex flex-col gap-6">
      <div className="h-20 w-80 max-w-full animate-pulse rounded-[12px] bg-panel" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-36 animate-pulse rounded-[16px] border border-line bg-panel" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="h-96 animate-pulse rounded-[16px] border border-line bg-panel" />
        <div className="h-96 animate-pulse rounded-[16px] border border-line bg-panel" />
      </div>
    </div>
  );
}

function NotFound({ id }: { id: string }) {
  return (
    <div className="flex flex-col items-start gap-2 py-4">
      <SearchX aria-hidden className="size-6 text-ink-4" />
      <p className="font-semibold text-ink">This item isn’t in the loaded data</p>
      <p className="text-[14px] text-ink-2 [overflow-wrap:anywhere]">
        Nothing has the ID <span className="font-mono">{id}</span>. It may come from an earlier run or another browser tab.
      </p>
    </div>
  );
}

const AUDITOR_SHORT: Record<FastAuditorId, { label: string; cls: string }> = {
  legal: { label: "Law & GDPR", cls: "border-flag-line bg-flag-bg/80 text-flag-ink" },
  "eu-ai-act": { label: "EU AI Act", cls: "border-detect-line bg-detect-bg/80 text-detect-ink" },
  handbook: { label: "Handbook", cls: "border-line-strong bg-panel-3 text-ink-2" },
};

function modeLabel(mode: AlertVM["mode"]): string | null {
  if (mode === "llm") return "Claude";
  if (mode === "offline-heuristic") return "Heuristic";
  if (mode === "mixed") return "Mixed";
  return null;
}

function TechNumbers({
  c,
  unreviewedCount,
  reviewedCount,
  avgLatencyMs,
  activeLevelLabel,
  overrideCount,
}: {
  c: OutcomeCounts;
  unreviewedCount: number;
  reviewedCount: number;
  avgLatencyMs: number | null;
  activeLevelLabel: string;
  overrideCount: number;
}) {
  const pct = (v: number) => (c.total ? Math.round((v / c.total) * 100) : 0);
  const cards: Array<{
    key: string;
    label: string;
    value: number;
    pctOf?: number;
    hint: string;
    icon: LucideIcon;
    ink: string;
    accentBar: string;
  }> = [
    {
      key: "total",
      label: "Tasks checked",
      value: c.total,
      hint: "Synced total across 30d + live hook stream",
      icon: ListChecks,
      ink: "text-accent",
      accentBar: "from-accent/40 via-accent/15 to-transparent",
    },
    {
      key: "ran",
      label: "Passed",
      value: c.ran,
      pctOf: c.total,
      hint: "ALLOWED ({}) — cleared all 3 auditors",
      icon: STATUS_ICON.clear,
      ink: "text-ok-ink",
      accentBar: "from-clear/40 via-clear/15 to-transparent",
    },
    {
      key: "unreviewed",
      label: "Today / Unreviewed",
      value: unreviewedCount,
      pctOf: c.total,
      hint:
        reviewedCount > 0
          ? `ESCALATED (ask) pending · ${fmtInt(reviewedCount)} resolved`
          : "ESCALATED (ask) — waiting on human sign-off",
      icon: Hand,
      ink: "text-flag-ink",
      accentBar: "from-pause/45 via-pause/15 to-transparent",
    },
    {
      key: "blocked",
      label: "Declined",
      value: c.blocked,
      pctOf: c.total,
      hint: "BLOCKED (deny) — Law, EU AI Act, or critical rule",
      icon: STATUS_ICON.blocked,
      ink: "text-block-ink",
      accentBar: "from-block/45 via-block/15 to-transparent",
    },
  ];

  return (
    <section aria-label="Totals and gate telemetry" className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((t) => {
          const Icon = t.icon;
          return (
            <div
              key={t.key}
              className="relative flex flex-col overflow-hidden rounded-[16px] border border-line bg-panel p-4 transition-colors hover:border-line-strong sm:p-5"
            >
              <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r", t.accentBar)} />
              <dt className="flex items-center gap-2 text-[14px] font-semibold text-ink-2">
                <Icon aria-hidden className={cn("size-4 shrink-0", t.ink)} />
                {t.label}
              </dt>
              <dd className="mt-2 flex flex-wrap items-baseline gap-x-2">
                <span className="text-[38px] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums sm:text-[48px]">
                  {fmtInt(t.value)}
                </span>
                {t.pctOf ? <span className="text-[14px] font-semibold text-ink-3">{pct(t.value)}%</span> : null}
              </dd>
              <dd className="mt-2 text-[13px] text-ink-3">{t.hint}</dd>
            </div>
          );
        })}
      </dl>
      {c.total ? (
        <div
          role="img"
          aria-label={`Of ${fmtInt(c.total)} tasks: ${fmtInt(c.ran)} passed, ${fmtInt(c.paused)} escalated, ${fmtInt(c.blocked)} declined`}
          className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-panel-2 p-0.5"
        >
          {[
            { v: c.ran, fill: "bg-clear" },
            { v: c.paused, fill: "bg-pause" },
            { v: c.blocked, fill: "bg-block" },
            { v: c.unknown, fill: "bg-line-strong" },
          ]
            .filter((x) => x.v > 0)
            .map((x, i) => (
              <span key={i} className={cn("h-full min-w-[4px] rounded-full", x.fill)} style={{ flexGrow: x.v, flexBasis: 0 }} />
            ))}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <Activity aria-hidden className="size-3.5 text-accent" />
          Active policy: <strong className="font-semibold text-ink-2">{activeLevelLabel}</strong>
          {overrideCount > 0 ? ` (${overrideCount} dept ${overrideCount === 1 ? "override" : "overrides"})` : ""}
        </span>
        {avgLatencyMs !== null ? (
          <span>
            Mean gate latency: <strong className="font-mono font-semibold text-ink-2">{fmtMs(avgLatencyMs)}</strong>
          </span>
        ) : null}
      </div>
    </section>
  );
}

function TechUnreviewedColumn({
  unreviewed,
  reviewed,
  todayDay,
  alertHref,
  onQuickReview,
  busyId,
  reviewError,
}: {
  unreviewed: AlertVM[];
  reviewed: AlertVM[];
  todayDay: number;
  alertHref: (id: string) => string;
  onQuickReview: (alert: AlertVM, resolution: HumanReviewResolution) => void;
  busyId: string | null;
  reviewError: string | null;
}) {
  const [tab, setTab] = useState<"unreviewed" | "reviewed">("unreviewed");
  const [limit, setLimit] = useState(PAGE);

  const list = tab === "unreviewed" ? unreviewed : reviewed;
  const visible = list.slice(0, limit);

  return (
    <section
      aria-labelledby="tech-unreviewed-title"
      className="relative flex min-w-0 flex-col overflow-hidden rounded-[18px] border border-line bg-panel shadow-[0_12px_36px_-18px_rgba(245,158,11,0.22)]"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(28rem_11rem_at_0%_0%,rgb(245_158_11/0.12),transparent_70%)]"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className={cn(
              "mt-0.5 grid size-9 shrink-0 place-items-center rounded-[10px] border",
              unreviewed.length > 0 ? "border-flag-line bg-flag-bg text-flag-ink" : "border-ok-line bg-ok-bg text-ok-ink",
            )}
          >
            {unreviewed.length > 0 ? <Hand className="size-4" /> : <CheckCircle2 className="size-4" />}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="tech-unreviewed-title" className="text-[20px] font-semibold tracking-tight text-ink">
                Today / Unreviewed
              </h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold tabular-nums",
                  unreviewed.length > 0
                    ? "border-flag-line bg-flag-bg text-flag-ink"
                    : "border-ok-line bg-ok-bg text-ok-ink",
                )}
              >
                {unreviewed.length > 0 ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-pause" /> : null}
                {fmtInt(unreviewed.length)} pending
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-ink-3">
              Synced <code className="font-mono text-ink-2">ESCALATED</code> calls with tool, agent, latency, and rule telemetry.
            </p>
          </div>
        </div>

        <div role="group" aria-label="Review queue filter" className="inline-flex rounded-[10px] border border-line bg-panel-2 p-0.5">
          <button
            type="button"
            aria-pressed={tab === "unreviewed"}
            onClick={() => {
              setTab("unreviewed");
              setLimit(PAGE);
            }}
            className={cn(
              "inline-flex min-h-9 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold transition-colors",
              tab === "unreviewed" ? "bg-panel-3 text-ink" : "text-ink-3 hover:text-ink",
            )}
          >
            Unreviewed
            <span className="tabular-nums text-ink-3">{fmtInt(unreviewed.length)}</span>
          </button>
          <button
            type="button"
            aria-pressed={tab === "reviewed"}
            onClick={() => {
              setTab("reviewed");
              setLimit(PAGE);
            }}
            className={cn(
              "inline-flex min-h-9 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold transition-colors",
              tab === "reviewed" ? "bg-panel-3 text-ink" : "text-ink-3 hover:text-ink",
            )}
          >
            Reviewed
            <span className="tabular-nums text-ink-3">{fmtInt(reviewed.length)}</span>
          </button>
        </div>
      </div>

      {reviewError ? (
        <p role="alert" className="relative mx-4 mt-3 rounded-lg border border-block-line bg-block-bg px-3 py-2 text-[13px] text-block-ink">
          {reviewError}
        </p>
      ) : null}

      <div className="relative max-h-[42rem] overflow-y-auto overscroll-contain p-3 sm:p-4">
        {visible.length ? (
          <ul className="flex flex-col gap-2.5">
            {visible.map((a) => {
              const isLive = a.source === "live";
              const isTodayBatch = !isLive && a.days.includes(todayDay);
              const when = isLive
                ? a.checkedAt
                  ? `Today · ${fmtTimestamp(a.checkedAt)}`
                  : "Today · Live"
                : a.days.length
                  ? `Day ${a.days[a.days.length - 1]}`
                  : null;
              const isBusy = busyId === a.id;
              const isApproved = a.humanReview?.resolution === "approved";
              const tool = a.action ? normalizeToolName(a.action.toolName) : null;
              const mode = modeLabel(a.mode);

              return (
                <li
                  key={a.id}
                  className={cn(
                    "relative overflow-hidden rounded-[12px] border bg-panel-2/75 p-3.5 pl-4 transition-colors hover:border-line-strong hover:bg-panel-2",
                    a.humanReview ? "border-line" : "border-flag-line/50",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "absolute inset-y-2.5 left-0 w-[3px] rounded-full",
                      a.humanReview ? (isApproved ? "bg-clear" : "bg-block") : "bg-pause",
                    )}
                  />
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <Link
                      href={alertHref(a.id)}
                      replace
                      scroll={false}
                      className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-ink hover:text-accent [overflow-wrap:anywhere]"
                    >
                      {a.title}
                    </Link>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isLive ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-flag-line bg-flag-bg px-2 py-0.5 text-[11px] font-semibold text-flag-ink">
                          Today · Live
                        </span>
                      ) : isTodayBatch ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-flag-line bg-flag-bg px-2 py-0.5 text-[11px] font-semibold text-flag-ink">
                          Today · Day {todayDay}
                        </span>
                      ) : when ? (
                        <span className="text-[12px] tabular-nums text-ink-3">{when}</span>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <SeverityChip severity={a.severity} />
                    {tool ? (
                      <code className="rounded-md border border-accent-line/60 bg-accent-wash/60 px-2 py-0.5 font-mono text-[11.5px] font-semibold text-accent">
                        {tool}
                      </code>
                    ) : null}
                    {a.action?.actor ? (
                      <code className="rounded-md border border-line bg-panel px-2 py-0.5 font-mono text-[11.5px] text-ink-2">
                        {a.action.actor}
                      </code>
                    ) : null}
                    {mode ? (
                      <span className="rounded-md border border-line bg-panel px-2 py-0.5 text-[11px] font-medium text-ink-3">
                        {mode}
                        {a.latencyMs !== undefined ? ` · ${fmtMs(a.latencyMs)}` : ""}
                      </span>
                    ) : a.latencyMs !== undefined ? (
                      <span className="rounded-md border border-line bg-panel px-2 py-0.5 font-mono text-[11px] text-ink-3">
                        {fmtMs(a.latencyMs)}
                      </span>
                    ) : null}
                    {a.rules.slice(0, 2).map((r) => (
                      <span
                        key={r}
                        className="rounded-md border border-line-strong bg-panel px-2 py-0.5 font-mono text-[11.5px] text-ink-2 [overflow-wrap:anywhere]"
                      >
                        {r}
                      </span>
                    ))}
                  </div>

                  {a.explanation || a.escalationReason ? (
                    <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-ink-2">
                      {a.explanation || a.escalationReason}
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                    {a.humanReview ? (
                      <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold",
                            isApproved
                              ? "border-ok-line bg-ok-bg text-ok-ink"
                              : "border-block-line bg-block-bg text-block-ink",
                          )}
                        >
                          {isApproved ? "Approved & resumed" : "Declined by reviewer"}
                        </span>
                        <span className="text-ink-3">{fmtTimestamp(a.humanReview.reviewedAt)}</span>
                        {a.humanReview.note ? <span className="text-ink-2">· {a.humanReview.note}</span> : null}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => onQuickReview(a, "approved")}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-emerald-500/60 bg-emerald-600 px-3 py-1 text-[12.5px] font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isBusy ? <LoaderCircle aria-hidden className="size-3.5 animate-spin" /> : <CheckCircle2 aria-hidden className="size-3.5" />}
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => onQuickReview(a, "denied")}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-block-line bg-block-bg px-3 py-1 text-[12.5px] font-semibold text-block-ink transition-colors hover:bg-block/20 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <OctagonX aria-hidden className="size-3.5" />
                          Decline
                        </button>
                      </div>
                    )}

                    <Link
                      href={alertHref(a.id)}
                      replace
                      scroll={false}
                      className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent hover:underline"
                    >
                      Inspect JSON
                      <ArrowRight aria-hidden className="size-3.5" />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-2.5 rounded-[14px] border border-dashed border-ok-line/60 bg-ok-bg/20 px-5 py-12 text-center">
            <span className="grid size-11 place-items-center rounded-full border border-ok-line bg-ok-bg text-ok-ink">
              <ShieldCheck aria-hidden className="size-5" />
            </span>
            <p className="text-[16px] font-semibold text-ink">
              {tab === "unreviewed" ? "All caught up — nothing unreviewed" : "No reviewed items yet"}
            </p>
            <p className="max-w-sm text-[13.5px] text-ink-2">
              {tab === "unreviewed"
                ? "No agents are currently paused waiting for human review. Blocked calls appear on the right."
                : "Approve or decline paused items on the Unreviewed tab and they will stay logged here."}
            </p>
          </div>
        )}

        {list.length > limit ? (
          <button
            type="button"
            onClick={() => setLimit((l) => l + PAGE)}
            className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-[10px] border border-line-strong bg-panel-2 text-[14px] font-semibold text-ink hover:bg-panel-3"
          >
            Show {fmtInt(Math.min(PAGE, list.length - limit))} more
          </button>
        ) : null}
      </div>
    </section>
  );
}

export type DeclinedSourceFilter = "all" | "legal" | "eu-ai-act" | "handbook";

function TechDeclinedColumn({
  declined,
  alertHref,
  sourceFilter,
  onSourceFilterChange,
  ruleFilter,
  onClearRuleFilter,
}: {
  declined: AlertVM[];
  alertHref: (id: string) => string;
  sourceFilter: DeclinedSourceFilter;
  onSourceFilterChange: (next: DeclinedSourceFilter) => void;
  ruleFilter: string | null;
  onClearRuleFilter: () => void;
}) {
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    return declined.filter((a) => {
      if (sourceFilter !== "all" && !a.auditorIds.includes(sourceFilter)) return false;
      if (ruleFilter && !a.rules.includes(ruleFilter)) return false;
      return true;
    });
  }, [declined, sourceFilter, ruleFilter]);

  const counts = useMemo(
    () => ({
      all: declined.length,
      legal: declined.filter((a) => a.auditorIds.includes("legal")).length,
      "eu-ai-act": declined.filter((a) => a.auditorIds.includes("eu-ai-act")).length,
      handbook: declined.filter((a) => a.auditorIds.includes("handbook")).length,
    }),
    [declined],
  );

  const visible = filtered.slice(0, limit);
  const filters: Array<{ id: DeclinedSourceFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "legal", label: "Law & GDPR" },
    { id: "eu-ai-act", label: "EU AI Act" },
    { id: "handbook", label: "Handbook" },
  ];

  return (
    <section
      id="tech-declined-queue"
      aria-labelledby="tech-declined-title"
      className="relative flex min-w-0 flex-col overflow-hidden rounded-[18px] border border-line bg-panel shadow-[0_12px_36px_-18px_rgba(244,63,94,0.22)]"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(28rem_11rem_at_100%_0%,rgb(244_63_94/0.12),transparent_70%)]"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div className="flex items-start gap-3">
          <span aria-hidden className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-[10px] border border-block-line bg-block-bg text-block-ink">
            <Lock className="size-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="tech-declined-title" className="text-[20px] font-semibold tracking-tight text-ink">
                Declined
              </h2>
              <span className="inline-flex items-center rounded-full border border-block-line bg-block-bg px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-block-ink">
                {fmtInt(declined.length)} stopped
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-ink-3">
              Synced <code className="font-mono text-ink-2">BLOCKED</code> calls with blocking auditor, tool, and cited rule.
            </p>
          </div>
        </div>

        <div role="group" aria-label="Filter declined by guardrail" className="inline-flex flex-wrap rounded-[10px] border border-line bg-panel-2 p-0.5">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={sourceFilter === f.id}
              onClick={() => {
                onSourceFilterChange(f.id);
                setLimit(PAGE);
              }}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-[8px] px-2.5 text-[12.5px] font-semibold transition-colors",
                sourceFilter === f.id ? "bg-panel-3 text-ink" : "text-ink-3 hover:text-ink",
              )}
            >
              {f.label}
              <span className="tabular-nums text-ink-3">{fmtInt(counts[f.id])}</span>
            </button>
          ))}
        </div>
      </div>

      {ruleFilter ? (
        <div className="relative flex items-center justify-between gap-2 border-b border-line bg-panel-2/60 px-4 py-2 text-[12.5px]">
          <span className="truncate text-ink-2">
            Rule filter: <code className="font-mono font-semibold text-ink">{ruleFilter}</code>
          </span>
          <button
            type="button"
            onClick={onClearRuleFilter}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-semibold text-accent hover:bg-accent-wash"
          >
            <X aria-hidden className="size-3.5" />
            Clear
          </button>
        </div>
      ) : null}

      <div className="relative max-h-[42rem] overflow-y-auto overscroll-contain p-2.5 sm:p-3">
        {visible.length ? (
          <ul className="flex flex-col gap-1.5">
            {visible.map((a) => {
              const isLive = a.source === "live";
              const when = isLive
                ? a.checkedAt
                  ? `Today · ${fmtTimestamp(a.checkedAt)}`
                  : "Today · Live"
                : a.days.length
                  ? `Day ${a.days[a.days.length - 1]}`
                  : null;
              const tool = a.action ? normalizeToolName(a.action.toolName) : null;
              const mode = modeLabel(a.mode);

              return (
                <li key={a.id}>
                  <Link
                    href={alertHref(a.id)}
                    replace
                    scroll={false}
                    className="group relative flex min-h-14 items-start gap-3 overflow-hidden rounded-[12px] border border-transparent py-3 pl-4 pr-3 transition-colors hover:border-line hover:bg-panel-2"
                  >
                    <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-block opacity-85" />
                    <span aria-hidden className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-[8px] border border-block-line bg-block-bg text-block-ink">
                      <OctagonX className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="line-clamp-2 text-[14.5px] font-semibold text-ink [overflow-wrap:anywhere]">{a.title}</span>
                        {when ? <span className="shrink-0 pt-0.5 text-[12px] tabular-nums text-ink-3">{when}</span> : null}
                      </span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <SeverityChip severity={a.severity} />
                        {tool ? (
                          <code className="rounded border border-line-strong bg-panel-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                            {tool}
                          </code>
                        ) : null}
                        {a.action?.actor ? (
                          <code className="rounded border border-line bg-panel px-1.5 py-0.5 font-mono text-[11px] text-ink-3">
                            {a.action.actor}
                          </code>
                        ) : null}
                        {a.auditorIds.map((id) => {
                          const tag = AUDITOR_SHORT[id];
                          return (
                            <span
                              key={id}
                              className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold", tag.cls)}
                            >
                              {tag.label}
                            </span>
                          );
                        })}
                        {mode ? (
                          <span className="text-[11px] text-ink-3">
                            {mode}
                            {a.latencyMs !== undefined ? ` · ${fmtMs(a.latencyMs)}` : ""}
                          </span>
                        ) : null}
                        {a.rules[0] ? (
                          <span className="truncate font-mono text-[11.5px] text-ink-2">{a.rules[0]}</span>
                        ) : null}
                      </span>
                    </span>
                    <ArrowRight aria-hidden className="mt-2 size-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-2" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <Inbox aria-hidden className="size-6 text-ink-4" />
            <p className="font-semibold text-ink">No declined tasks</p>
            <p className="text-[13.5px] text-ink-3">Nothing matched this guardrail filter.</p>
          </div>
        )}

        {filtered.length > limit ? (
          <button
            type="button"
            onClick={() => setLimit((l) => l + PAGE)}
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-[10px] border border-line-strong bg-panel-2 text-[14px] font-semibold text-ink hover:bg-panel-3"
          >
            Show {fmtInt(Math.min(PAGE, filtered.length - limit))} more
          </button>
        ) : null}
      </div>
    </section>
  );
}

function CrossDayDriftPanel({
  alerts,
  alertHref,
}: {
  alerts: AlertVM[];
  alertHref: (id: string) => string;
}) {
  if (!alerts.length) return null;
  return (
    <Panel labelledBy="drift-title">
      <PanelHead
        id="drift-title"
        eyebrow="Slow path · 5-auditor panel"
        title="Cross-day pattern detections"
        sub={`${fmtInt(alerts.length)} multi-day ${alerts.length === 1 ? "finding" : "findings"} distilled from daily digests and checked with two-hop verification.`}
      />
      <ul className="grid gap-2.5 md:grid-cols-2">
        {alerts.map((a) => (
          <li key={a.id}>
            <Link
              href={alertHref(a.id)}
              replace
              scroll={false}
              className="group flex h-full flex-col gap-2 rounded-[12px] border border-line bg-panel-2/70 p-3.5 transition-colors hover:border-line-strong hover:bg-panel-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="min-w-0 flex-1 text-[14.5px] font-semibold text-ink group-hover:text-accent [overflow-wrap:anywhere]">
                  {a.title}
                </span>
                <SeverityChip severity={a.severity} />
              </div>
              <p className="line-clamp-2 text-[13px] leading-snug text-ink-2">{a.explanation}</p>
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1 text-[11.5px] text-ink-3">
                <span className="rounded border border-detect-line bg-detect-bg px-2 py-0.5 font-medium text-detect-ink">
                  {a.byLabel}
                </span>
                <span className="font-mono">
                  {a.days.length ? `Days ${a.days[0]}–${a.days[a.days.length - 1]}` : "Multi-day"}
                </span>
                <span>{fmtInt(a.evidenceEventIds.length)} evidence events</span>
                {a.hydration ? (
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-semibold",
                      a.hydration.verified
                        ? "border-ok-line bg-ok-bg text-ok-ink"
                        : "border-flag-line bg-flag-bg text-flag-ink",
                    )}
                  >
                    {a.hydration.verified ? "2-hop verified" : "Unverified"}
                  </span>
                ) : null}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function DashboardView({ initialHandbook = "" }: { initialHandbook?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const teamParam = searchParams.get("team");
  const {
    state,
    data,
    refresh,
    refetch,
    lastDecision,
    events,
    agentsWithLive,
    verdict,
    auditorCards,
    allActors,
    team,
    live,
    counts,
    unreviewed,
    reviewed,
    declined,
    crossDayAlerts,
    busyId,
    reviewError,
    handleQuickReview,
    findAlert,
  } = useOversightBoard(teamParam);

  const [reviewLevel] = useReviewLevel();
  const [agentReviewLevels] = useAgentReviewLevels();
  const [declinedSource, setDeclinedSource] = useState<DeclinedSourceFilter>("all");
  const [declinedRule, setDeclinedRule] = useState<string | null>(null);

  const viewParam = searchParams.get("view");
  const view: View = VIEWS.includes(viewParam as View) ? (viewParam as View) : "overview";
  const selectedId = searchParams.get("alert");
  const selected = findAlert(selectedId);

  const hrefWith = useCallback(
    (patch: Record<string, string | null>) => {
      const p = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null) p.delete(k);
        else p.set(k, v);
      }
      const q = p.toString();
      return q ? `${pathname}?${q}` : pathname;
    },
    [searchParams, pathname],
  );
  const alertHref = useCallback((id: string) => hrefWith({ alert: id }), [hrefWith]);
  const clearAlert = useCallback(() => router.replace(hrefWith({ alert: null }), { scroll: false }), [router, hrefWith]);
  const setView = useCallback(
    (v: View) => {
      router.replace(hrefWith({ view: v === "overview" ? null : v, alert: null }), { scroll: false });
      window.scrollTo({ top: 0 });
    },
    [router, hrefWith],
  );

  const avgLatencyMs = useMemo(() => {
    const measured = [...unreviewed, ...reviewed, ...declined]
      .map((a) => a.latencyMs)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    if (!measured.length) return null;
    return Math.round(measured.reduce((s, n) => s + n, 0) / measured.length);
  }, [unreviewed, reviewed, declined]);

  const activeOverrideCount = useMemo(
    () =>
      Object.entries(agentReviewLevels).filter(([, lv]) => lv && lv !== reviewLevel).length,
    [agentReviewLevels, reviewLevel],
  );

  const filterDeclinedBy = useCallback((id: FastAuditorId, rule: string | null) => {
    setDeclinedSource(id);
    setDeclinedRule(rule);
    document.getElementById("tech-declined-queue")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  if (!data || !counts || !verdict) {
    if (state.loading) return <DashboardSkeleton />;
    return (
      <EmptyState icon={WifiOff} title="The tech dashboard couldn’t be loaded" tone="error">
        <p className="[overflow-wrap:anywhere]">{state.error}</p>
        <div className="mt-4">
          <Button variant="secondary" icon={state.refreshing ? LoaderCircle : RotateCcw} onClick={refresh} disabled={state.refreshing}>
            Try again
          </Button>
        </div>
      </EmptyState>
    );
  }

  const notRun = auditNotRun(data);
  const auditorMeta = deriveAuditorMode(lastDecision, data);
  const tabs: TabItem<View>[] = [
    { id: "overview", label: "Overview" },
    { id: "settings", label: "Settings" },
  ];
  const teams: Array<{ id: string | null; label: string }> = [{ id: null, label: "All teams" }, ...allActors];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-eyebrow uppercase text-accent">Tech view</p>
            <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[36px]">
              {team ? `${team.label} · Tech dashboard` : "Tech dashboard"}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-3">
              <span>
                {team ? `What ${team.id} did` : "Synced with Team overview"} over {verdict.days} days
                {live.length ? ` + ${fmtInt(live.length)} live ${live.length === 1 ? "check" : "checks"}` : ""}
              </span>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-panel px-2 py-0.5 text-[12px] font-semibold text-ink-2">
                <span aria-hidden className="size-1.5 rounded-full bg-accent" />
                Example data
              </span>
              {auditorMeta ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2 py-0.5 font-mono text-[11.5px] text-ink-3">
                  {auditorMeta.mode === "llm" ? auditorMeta.model || "Claude" : "offline-heuristic"}
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PlayEventsControls />
            <ButtonLink href="/technical?tab=connect" variant="secondary" size="sm" icon={Plug}>
              Connect your agents
            </ButtonLink>
          </div>
        </div>

        <nav aria-label="Department filter" className="flex flex-wrap gap-2">
          {teams.map((t) => {
            const active = (team?.id ?? null) === t.id;
            const deptLevel = t.id ? resolveAgentReviewLevel(t.id, reviewLevel, agentReviewLevels) : null;
            const hasOverride = t.id !== null && deptLevel !== null && deptLevel !== reviewLevel;
            return (
              <Link
                key={t.id ?? "all"}
                href={hrefWith({ team: t.id, alert: null })}
                replace
                scroll={false}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold transition-colors",
                  active ? "border-accent bg-accent-wash text-ink" : "border-line-strong bg-panel text-ink-2 hover:border-ink-4 hover:text-ink",
                )}
              >
                {t.label}
                {t.id ? (
                  <span className="font-mono text-[11px] text-ink-3">{t.id.replace(/-agent$/, "")}</span>
                ) : null}
                {hasOverride ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-accent-line bg-accent-wash px-1.5 py-0.5 text-[10.5px] font-semibold text-accent"
                    title={`Override: ${getReviewLevelMeta(deptLevel).label}`}
                  >
                    <ShieldAlert aria-hidden className="size-2.5" />
                    {getReviewLevelMeta(deptLevel).short}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </header>

      <Tabs items={tabs} value={view} onChange={setView} idPrefix="dash" ariaLabel="Tech dashboard views" fill className="sm:max-w-sm" />

      {notRun ? (
        <div role="status" className="flex items-start gap-3 rounded-[12px] border border-flag-line bg-flag-bg px-4 py-3 text-flag-ink">
          <Hourglass aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p className="text-[14px]">
            <span className="font-semibold">The {data.workspace.meta.days}-day audit hasn’t run yet.</span> The workspace has{" "}
            {fmtInt(data.workspace.events.length)} events. Run <code className="whitespace-nowrap rounded bg-panel px-1 font-mono">npm run audit</code> for
            digests and alerts, then <code className="whitespace-nowrap rounded bg-panel px-1 font-mono">npm run eval</code> for the comparison.
          </p>
        </div>
      ) : null}

      <div role="tabpanel" id={`dash-panel-${view}`} aria-labelledby={`dash-tab-${view}`} className="flex flex-col gap-5">
        {view === "overview" ? (
          <>
            <TechNumbers
              c={counts}
              unreviewedCount={unreviewed.length}
              reviewedCount={reviewed.length}
              avgLatencyMs={avgLatencyMs}
              activeLevelLabel={getReviewLevelMeta(reviewLevel).label}
              overrideCount={activeOverrideCount}
            />

            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
              <TechUnreviewedColumn
                key={`tech-unrev-${team?.id ?? "all"}`}
                unreviewed={unreviewed}
                reviewed={reviewed}
                todayDay={data.workspace.meta.days}
                alertHref={alertHref}
                onQuickReview={(a, res) => void handleQuickReview(a, res)}
                busyId={busyId}
                reviewError={reviewError}
              />
              <TechDeclinedColumn
                key={`tech-decl-${team?.id ?? "all"}`}
                declined={declined}
                alertHref={alertHref}
                sourceFilter={declinedSource}
                onSourceFilterChange={(next) => {
                  setDeclinedSource(next);
                  setDeclinedRule(null);
                }}
                ruleFilter={declinedRule}
                onClearRuleFilter={() => setDeclinedRule(null)}
              />
            </div>

            <CrossDayDriftPanel alerts={crossDayAlerts} alertHref={alertHref} />

            <div className="grid gap-5 lg:grid-cols-2">
              <AgentTeam
                agents={agentsWithLive}
                defaultReviewLevel={reviewLevel}
                agentReviewLevels={agentReviewLevels}
                activeActor={team?.id ?? null}
                teamHrefFor={(actor) => hrefWith({ team: team?.id === actor ? null : actor, alert: null })}
              />
              <AuditorStack
                cards={auditorCards}
                onShowAlerts={(id) => filterDeclinedBy(id, null)}
                onRule={(id, rule) => filterDeclinedBy(id, rule)}
              />
            </div>

            <GateSettings />

            <AboutData
              data={data}
              verdict={verdict}
              lastDecision={lastDecision}
              refreshing={state.refreshing}
              error={state.error}
              onRefresh={refresh}
            />
          </>
        ) : (
          <SensitivitySettingsCard initialHandbook={initialHandbook} onApplied={refresh} />
        )}
      </div>

      <Sheet
        open={!!selectedId}
        onClose={() => {
          if (selectedId) clearAlert();
        }}
        title="Technical inspection"
        side="responsive"
        closeLabel="Close details"
      >
        {selected ? (
          <AlertDetail key={selected.id} alert={selected} events={events} headingLevel="h3" onReviewed={() => void refetch()} />
        ) : selectedId ? (
          <NotFound id={selectedId} />
        ) : null}
      </Sheet>
    </div>
  );
}
