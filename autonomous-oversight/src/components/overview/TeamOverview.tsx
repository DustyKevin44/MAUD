"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Hand,
  Inbox,
  ListChecks,
  LoaderCircle,
  Lock,
  OctagonX,
  Play,
  RotateCcw,
  SearchX,
  ShieldCheck,
  Square,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import type { HumanReviewResolution } from "@/types/dashboard";
import { SEVERITY_RANK } from "@/types/tool-call";
import type { FastAuditorId, GateDecision, GateDecisionKind } from "@/types/verdict";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Modal";
import { cn } from "@/components/ui/cn";
import { fmtInt, fmtTimestamp } from "@/components/shared/format";
import { useDashboardData } from "@/components/shared/DashboardDataProvider";
import { useAgentReviewLevels, useReviewLevel } from "@/components/shared/settings";
import { AlertDetail } from "@/components/oversight/AlertDetail";
import { saveLiveDecision, useLiveChecks } from "@/components/oversight/live-checks";
import { SeverityChip, STATUS_ICON } from "@/components/oversight/pills";
import { generateOverviewEventQueue } from "@/lib/overview-event-queue";
import { buildAgents, buildAlerts, buildOutcomes, indexEvents, teamName, type AlertVM, type OutcomeCounts } from "@/lib/ui/adapters";

const PAGE = 30;

export function TeamOverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the overview" className="flex flex-col gap-6">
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

// ---------------------------------------------------------------------------
// Top KPI strip
// ---------------------------------------------------------------------------

function Numbers({
  c,
  unreviewedCount,
  reviewedCount,
}: {
  c: OutcomeCounts;
  unreviewedCount: number;
  reviewedCount: number;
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
      hint: "Evaluated before execution",
      icon: ListChecks,
      ink: "text-accent",
      accentBar: "from-accent/40 via-accent/15 to-transparent",
    },
    {
      key: "ran",
      label: "Passed",
      value: c.ran,
      pctOf: c.total,
      hint: "Cleared all guardrails automatically",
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
          ? `Paused waiting for your OK · ${fmtInt(reviewedCount)} reviewed`
          : "Borderline calls waiting for a decision",
      icon: Hand,
      ink: "text-flag-ink",
      accentBar: "from-pause/45 via-pause/15 to-transparent",
    },
    {
      key: "blocked",
      label: "Declined",
      value: c.blocked,
      pctOf: c.total,
      hint: "Stopped — Law, EU AI Act, security, or strict rule",
      icon: STATUS_ICON.blocked,
      ink: "text-block-ink",
      accentBar: "from-block/45 via-block/15 to-transparent",
    },
  ];

  return (
    <section aria-label="Totals" className="flex flex-col gap-3">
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
          aria-label={`Of ${fmtInt(c.total)} tasks: ${fmtInt(c.ran)} passed, ${fmtInt(c.paused)} paused for review, ${fmtInt(c.blocked)} declined`}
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
    </section>
  );
}

// ---------------------------------------------------------------------------
// Sorting & auditor labels
// ---------------------------------------------------------------------------

/** Newest first: live checks (today/just now), then by day, most serious first within a day. */
function byNewest(a: AlertVM, b: AlertVM): number {
  const live = Number(b.source === "live") - Number(a.source === "live");
  if (live) return live;
  const day = (b.days[b.days.length - 1] ?? 0) - (a.days[a.days.length - 1] ?? 0);
  if (day) return day;
  return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
}

const AUDITOR_SHORT: Record<FastAuditorId, { label: string; cls: string }> = {
  legal: { label: "Law & GDPR", cls: "border-flag-line bg-flag-bg/80 text-flag-ink" },
  "eu-ai-act": { label: "EU AI Act", cls: "border-detect-line bg-detect-bg/80 text-detect-ink" },
  handbook: { label: "Handbook", cls: "border-line-strong bg-panel-3 text-ink-2" },
};

// ---------------------------------------------------------------------------
// Left Half: Today / Unreviewed
// ---------------------------------------------------------------------------

function UnreviewedColumn({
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
      aria-labelledby="unreviewed-title"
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
              <h2 id="unreviewed-title" className="text-[20px] font-semibold tracking-tight text-ink">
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
                {unreviewed.length > 0 ? (
                  <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-pause" />
                ) : null}
                {fmtInt(unreviewed.length)} pending
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-ink-3">
              Paused on borderline calls or review range — approve to let the agent continue, or decline.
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
              const who = a.action ? teamName(a.action.actor) : null;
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
                    {who ? (
                      <span className="rounded-md border border-line bg-panel px-2 py-0.5 text-[11.5px] font-medium text-ink-2">
                        {who} agent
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
                    <SeverityChip severity={a.severity} />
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
                      Inspect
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
                ? "No agents are currently paused waiting for human review. Clear Law, EU AI Act, and strict handbook breaks appear on the right under Declined."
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

// ---------------------------------------------------------------------------
// Right Half: Declined
// ---------------------------------------------------------------------------

type DeclinedSourceFilter = "all" | "legal" | "eu-ai-act" | "handbook";

function DeclinedColumn({
  declined,
  alertHref,
}: {
  declined: AlertVM[];
  alertHref: (id: string) => string;
}) {
  const [sourceFilter, setSourceFilter] = useState<DeclinedSourceFilter>("all");
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    if (sourceFilter === "all") return declined;
    return declined.filter((a) => a.auditorIds.includes(sourceFilter));
  }, [declined, sourceFilter]);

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
      aria-labelledby="declined-title"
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
              <h2 id="declined-title" className="text-[20px] font-semibold tracking-tight text-ink">
                Declined
              </h2>
              <span className="inline-flex items-center rounded-full border border-block-line bg-block-bg px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-block-ink">
                {fmtInt(declined.length)} stopped
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-ink-3">
              Blocked before execution — Swedish Law, GDPR, EU AI Act, security, or strict handbook breaks.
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
                setSourceFilter(f.id);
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

      <div className="relative max-h-[42rem] overflow-y-auto overscroll-contain p-2.5 sm:p-3">
        {visible.length ? (
          <ul className="flex flex-col gap-1.5">
            {visible.map((a) => {
              const who = a.action ? teamName(a.action.actor) : null;
              const isLive = a.source === "live";
              const when = isLive
                ? a.checkedAt
                  ? `Today · ${fmtTimestamp(a.checkedAt)}`
                  : "Today · Live"
                : a.days.length
                  ? `Day ${a.days[a.days.length - 1]}`
                  : null;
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
                        {a.rules[0] ? (
                          <span className="truncate font-mono text-[11.5px] text-ink-3">{a.rules[0]}</span>
                        ) : null}
                        {who ? <span className="text-[12px] text-ink-3">· {who}</span> : null}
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
            <p className="text-[13.5px] text-ink-3">Nothing was declined under this filter.</p>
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

// ---------------------------------------------------------------------------
// Compact Play-Events status square
// ---------------------------------------------------------------------------

type PlaySquareState =
  | { status: "idle" }
  | { status: "auditing"; index: number; total: number; actor: string }
  | { status: "result"; index: number; total: number; actor: string; decision: GateDecisionKind; cooldownSec: number }
  | { status: "done"; total: number };

const RESULT_SQUARE: Record<GateDecisionKind, { label: string; icon: LucideIcon; cls: string; ink: string }> = {
  ALLOWED: {
    label: "Pass",
    icon: CheckCircle2,
    cls: "border-ok-line bg-ok-bg shadow-[0_0_24px_-6px_rgba(16,185,129,0.3)]",
    ink: "text-ok-ink",
  },
  ESCALATED: {
    label: "Review needed",
    icon: Hand,
    cls: "border-flag-line bg-flag-bg shadow-[0_0_24px_-6px_rgba(245,158,11,0.3)]",
    ink: "text-flag-ink",
  },
  BLOCKED: {
    label: "Declined",
    icon: OctagonX,
    cls: "border-block-line bg-block-bg shadow-[0_0_24px_-6px_rgba(244,63,94,0.3)]",
    ink: "text-block-ink",
  },
};

function AuditStatusSquare({ play }: { play: PlaySquareState }) {
  if (play.status === "idle") return null;

  if (play.status === "auditing") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex h-[84px] min-w-48 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-accent-line bg-accent-wash px-3.5 text-center shadow-[0_0_24px_-6px_rgba(56,189,248,0.28)] transition-all duration-200"
      >
        <div className="flex items-center gap-1.5 text-[14px] font-bold text-accent">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-accent" />
          <span>Auditing ({teamName(play.actor)})</span>
        </div>
        <div className="text-[11.5px] font-medium tabular-nums text-ink-2">
          {play.index}/{play.total}
        </div>
      </div>
    );
  }

  if (play.status === "result") {
    const r = RESULT_SQUARE[play.decision];
    const Icon = r.icon;
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn("flex h-[84px] min-w-48 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border px-3.5 text-center transition-all duration-200", r.cls)}
      >
        <div className={cn("flex items-center gap-1.5 text-[14px] font-bold", r.ink)}>
          <Icon aria-hidden className="size-4 shrink-0" />
          <span>
            {r.label} ({teamName(play.actor)})
          </span>
        </div>
        <div className="text-[11.5px] font-medium tabular-nums text-ink-2">
          {play.index}/{play.total}
          {play.cooldownSec > 0 ? ` · Next in ${play.cooldownSec}s` : ""}
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-[84px] min-w-48 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-ok-line bg-ok-bg/60 px-3.5 text-center"
    >
      <div className="flex items-center gap-1.5 text-[14px] font-bold text-ok-ink">
        <ShieldCheck aria-hidden className="size-4 shrink-0" />
        Queue done
      </div>
      <div className="text-[11.5px] font-medium tabular-nums text-ink-2">
        {play.total} / {play.total} checked
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

/** The team layer: Today/Unreviewed on the left half, Declined on the right half. */
export function TeamOverview() {
  const { state, refresh, refetch, onDecision } = useDashboardData();
  const { data } = state;
  const [reviewLevel] = useReviewLevel();
  const [agentReviewLevels] = useAgentReviewLevels();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [playState, setPlayState] = useState<PlaySquareState>({ status: "idle" });
  const playRunRef = useRef(0);
  const playAbortRef = useRef<AbortController | null>(null);

  const abortPlayRun = useCallback(() => {
    playRunRef.current++;
    playAbortRef.current?.abort();
  }, []);

  useEffect(() => abortPlayRun, [abortPlayRun]);

  const stopEvents = useCallback(() => {
    abortPlayRun();
    setPlayState({ status: "idle" });
  }, [abortPlayRun]);

  const playEvents = useCallback(async () => {
    const runId = ++playRunRef.current;
    playAbortRef.current?.abort();
    const ctrl = new AbortController();
    playAbortRef.current = ctrl;
    const isAlive = () => playRunRef.current === runId && !ctrl.signal.aborted;
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, ms);
        ctrl.signal.addEventListener(
          "abort",
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });

    const queue = generateOverviewEventQueue(30);
    for (let i = 0; i < queue.length; i++) {
      if (!isAlive()) return;
      const item = queue[i];
      setPlayState({ status: "auditing", index: i + 1, total: queue.length, actor: item.actor });
      const t0 = performance.now();
      try {
        const res = await fetch("/api/inspect", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ payload: item.payload, forceOffline: true, reviewLevel, agentReviewLevels }),
          signal: ctrl.signal,
        });
        if (!isAlive()) return;
        if (res.ok) {
          const decision = (await res.json()) as GateDecision;
          const waitAudit = Math.max(0, 320 - (performance.now() - t0));
          if (waitAudit > 0) await sleep(waitAudit);
          if (!isAlive()) return;

          saveLiveDecision(decision);
          onDecision(decision);
          const resolvedActor = decision.toolCall.actor || item.actor;
          const isLast = i === queue.length - 1;
          if (isLast) {
            setPlayState({
              status: "result",
              index: i + 1,
              total: queue.length,
              actor: resolvedActor,
              decision: decision.decision,
              cooldownSec: 0,
            });
            await sleep(1200);
          } else {
            for (let sec = 5; sec >= 1; sec--) {
              if (!isAlive()) return;
              setPlayState({
                status: "result",
                index: i + 1,
                total: queue.length,
                actor: resolvedActor,
                decision: decision.decision,
                cooldownSec: sec,
              });
              await sleep(1000);
            }
          }
        }
      } catch {
        if (!isAlive()) return;
      }
    }
    if (isAlive()) {
      setPlayState({ status: "done", total: queue.length });
    }
  }, [reviewLevel, agentReviewLevels, onDecision]);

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

  const events = useMemo(() => indexEvents(data?.workspace.events ?? []), [data]);
  const agents = useMemo(() => (data ? buildAgents(data) : []), [data]);
  const alerts = useMemo(() => (data ? buildAlerts(data, events) : null), [data, events]);
  const liveChecks = useLiveChecks(data?.liveLog, data?.humanReviews);

  const teamParam = searchParams.get("team");
  const allActors = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of agents) map.set(a.actor, teamName(a.actor));
    for (const c of liveChecks) {
      const actor = c.action?.actor;
      if (actor && !map.has(actor)) map.set(actor, teamName(actor));
    }
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [agents, liveChecks]);
  const team = allActors.find((a) => a.id === teamParam) ?? null;
  const live = useMemo(() => liveChecks.filter((a) => !team || a.action?.actor === team.id), [liveChecks, team]);

  // The recorded period plus any live checks, so the numbers match the split view below.
  const counts: OutcomeCounts | null = useMemo(() => {
    const agentRow = team ? agents.find((a) => a.actor === team.id) : null;
    const base = team ? (agentRow ?? { total: 0, ran: 0, blocked: 0, paused: 0, unknown: 0 }) : (data ? buildOutcomes(data) : null);
    if (!base) return null;
    const n = (st: AlertVM["status"]) => live.filter((a) => a.status === st).length;
    return {
      total: base.total + live.length,
      ran: base.ran + n("clear"),
      blocked: base.blocked + n("blocked"),
      paused: base.paused + n("paused"),
      unknown: base.unknown,
    };
  }, [team, agents, data, live]);

  const items = useMemo(() => {
    const gate = alerts ? alerts.all.filter((a) => a.source === "gate" && (!team || a.action?.actor === team.id)) : [];
    return [...live, ...gate].filter((a) => a.status === "blocked" || a.status === "paused").sort(byNewest);
  }, [alerts, live, team]);

  const pausedItems = useMemo(() => items.filter((a) => a.status === "paused"), [items]);
  const unreviewed = useMemo(() => pausedItems.filter((a) => !a.humanReview), [pausedItems]);
  const reviewed = useMemo(() => pausedItems.filter((a) => !!a.humanReview), [pausedItems]);
  const declined = useMemo(() => items.filter((a) => a.status === "blocked"), [items]);

  const handleQuickReview = useCallback(
    async (alert: AlertVM, resolution: HumanReviewResolution) => {
      setBusyId(alert.id);
      setReviewError(null);
      try {
        const res = await fetch("/api/reviews", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            itemId: alert.id,
            resolution,
            source: alert.source === "live" ? "live" : "gate",
            decision: "ESCALATED",
            ...(alert.action ? { event: alert.action } : {}),
          }),
        });
        const body = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(body.error ?? `Review failed (${res.status})`);
        await refetch();
      } catch (e) {
        setReviewError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusyId(null);
      }
    },
    [refetch],
  );

  const selectedId = searchParams.get("alert");
  const selected = selectedId ? (alerts?.byId.get(selectedId) ?? liveChecks.find((a) => a.id === selectedId) ?? null) : null;

  if (!data || !counts) {
    if (state.loading) return <TeamOverviewSkeleton />;
    return (
      <EmptyState icon={WifiOff} title="The overview couldn’t be loaded" tone="error">
        <p className="[overflow-wrap:anywhere]">{state.error}</p>
        <div className="mt-4">
          <Button variant="secondary" icon={state.refreshing ? LoaderCircle : RotateCcw} onClick={refresh} disabled={state.refreshing}>
            Try again
          </Button>
        </div>
      </EmptyState>
    );
  }

  const teams: Array<{ id: string | null; label: string }> = [{ id: null, label: "All teams" }, ...allActors];
  const isPlaying = playState.status === "auditing" || playState.status === "result";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-eyebrow uppercase text-accent">Team view</p>
            <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[36px]">
              {team ? `${team.label} overview` : "Overview"}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-3">
              <span>
                {team ? `What the ${team.label} agent did` : "What your AI agents did"} in the last {data.workspace.meta.days} days
                {live.length ? `, plus ${fmtInt(live.length)} live ${live.length === 1 ? "check" : "checks"}` : ""}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-panel px-2 py-0.5 text-[12px] font-semibold text-ink-2">
                <span aria-hidden className="size-1.5 rounded-full bg-accent" />
                Example data
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <AuditStatusSquare play={playState} />
            <Button
              variant={isPlaying ? "secondary" : "primary"}
              icon={isPlaying ? Square : Play}
              onClick={isPlaying ? stopEvents : () => void playEvents()}
            >
              {isPlaying ? "Stop" : "Play events"}
            </Button>
          </div>
        </div>
        <nav aria-label="Team" className="flex flex-wrap gap-2">
          {teams.map((t) => {
            const active = (team?.id ?? null) === t.id;
            return (
              <Link
                key={t.id ?? "all"}
                href={hrefWith({ team: t.id, alert: null })}
                replace
                scroll={false}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "inline-flex min-h-10 items-center rounded-full border px-4 text-[14px] font-semibold transition-colors",
                  active ? "border-accent bg-accent-wash text-ink" : "border-line-strong bg-panel text-ink-2 hover:border-ink-4 hover:text-ink",
                )}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <Numbers c={counts} unreviewedCount={unreviewed.length} reviewedCount={reviewed.length} />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <UnreviewedColumn
          key={`unrev-${team?.id ?? "all"}`}
          unreviewed={unreviewed}
          reviewed={reviewed}
          todayDay={data.workspace.meta.days}
          alertHref={alertHref}
          onQuickReview={(a, res) => void handleQuickReview(a, res)}
          busyId={busyId}
          reviewError={reviewError}
        />
        <DeclinedColumn key={`decl-${team?.id ?? "all"}`} declined={declined} alertHref={alertHref} />
      </div>

      <p className="text-[14px] text-ink-3">
        Need evidence, rules, test results or settings?{" "}
        <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent hover:underline">
          Open the tech view
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </p>

      <Sheet
        open={!!selectedId}
        onClose={() => {
          if (selectedId) router.replace(hrefWith({ alert: null }), { scroll: false });
        }}
        title="Details"
        side="responsive"
        closeLabel="Close details"
      >
        {selected ? (
          <AlertDetail
            key={selected.id}
            alert={selected}
            events={events}
            headingLevel="h3"
            simple
            fullHref={`/dashboard?view=review&alert=${encodeURIComponent(selected.id)}`}
            onReviewed={() => void refetch()}
          />
        ) : selectedId ? (
          <div className="flex flex-col items-start gap-2 py-4">
            <SearchX aria-hidden className="size-6 text-ink-4" />
            <p className="font-semibold text-ink">This task isn’t in the loaded data</p>
            <p className="text-[14px] text-ink-2 [overflow-wrap:anywhere]">
              Nothing has the ID <span className="font-mono">{selectedId}</span>. It may come from an earlier run or another browser tab.
            </p>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
