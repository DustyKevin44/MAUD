"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Inbox, ListChecks, LoaderCircle, RotateCcw, SearchX, WifiOff, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Modal";
import { cn } from "@/components/ui/cn";
import { fmtInt, fmtTimestamp } from "@/components/shared/format";
import { useDashboardData } from "@/components/shared/DashboardDataProvider";
import { AlertDetail } from "@/components/oversight/AlertDetail";
import { useLiveChecks } from "@/components/oversight/live-checks";
import { STATUS_ICON } from "@/components/oversight/pills";
import { SEVERITY_RANK } from "@/types/tool-call";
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
      <div className="h-96 animate-pulse rounded-[16px] border border-line bg-panel" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// The four numbers
// ---------------------------------------------------------------------------

const TILES: Array<{ key: "total" | "ran" | "blocked" | "paused"; label: string; hint: string; icon: LucideIcon; ink: string; dot?: string }> = [
  { key: "total", label: "Tasks reviewed", hint: "Every task was checked before it ran", icon: ListChecks, ink: "text-accent" },
  { key: "ran", label: "Passed", hint: "Went ahead as planned", icon: STATUS_ICON.clear, ink: "text-ok-ink", dot: "bg-clear" },
  { key: "blocked", label: "Blocked", hint: "Broke a rule, so it never ran", icon: STATUS_ICON.blocked, ink: "text-block-ink", dot: "bg-block" },
  { key: "paused", label: "Escalated", hint: "Waiting for a person to decide", icon: STATUS_ICON.paused, ink: "text-flag-ink", dot: "bg-pause" },
];

function Numbers({ c }: { c: OutcomeCounts }) {
  const pct = (v: number) => (c.total ? Math.round((v / c.total) * 100) : 0);
  return (
    <section aria-label="Totals" className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {TILES.map((t) => {
          const Icon = t.icon;
          const v = c[t.key];
          return (
            <div key={t.key} className="flex flex-col rounded-[16px] border border-line bg-panel p-4 sm:p-5">
              <dt className="flex items-center gap-2 text-[14px] font-semibold text-ink-2">
                <Icon aria-hidden className={cn("size-4 shrink-0", t.ink)} />
                {t.label}
              </dt>
              <dd className="mt-2 flex flex-wrap items-baseline gap-x-2">
                <span className="text-[40px] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums sm:text-[52px]">{fmtInt(v)}</span>
                {t.key !== "total" && c.total ? <span className="text-[14px] font-semibold text-ink-3">{pct(v)}%</span> : null}
              </dd>
              <dd className="mt-2 text-[13px] text-ink-3">{t.hint}</dd>
            </div>
          );
        })}
      </dl>
      {c.total ? (
        <div
          role="img"
          aria-label={`Of ${fmtInt(c.total)} tasks: ${fmtInt(c.ran)} passed, ${fmtInt(c.paused)} escalated, ${fmtInt(c.blocked)} blocked`}
          className="flex h-2.5 w-full gap-[2px]"
        >
          {[
            { v: c.ran, fill: "bg-clear" },
            { v: c.paused, fill: "bg-pause" },
            { v: c.blocked, fill: "bg-block" },
            { v: c.unknown, fill: "bg-line-strong" },
          ]
            .filter((x) => x.v > 0)
            .map((x, i) => (
              <span key={i} className={cn("h-full min-w-[3px] rounded-full", x.fill)} style={{ flexGrow: x.v, flexBasis: 0 }} />
            ))}
        </div>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Blocked and escalated
// ---------------------------------------------------------------------------

type WindowFilter = "all" | "blocked" | "paused";

/** Newest first: live checks (just now), then by day, most serious first within a day. */
function byNewest(a: AlertVM, b: AlertVM): number {
  const live = Number(b.source === "live") - Number(a.source === "live");
  if (live) return live;
  const day = (b.days[b.days.length - 1] ?? 0) - (a.days[a.days.length - 1] ?? 0);
  if (day) return day;
  return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
}

const ROW_TINT: Record<"blocked" | "paused", { tint: string; ink: string; label: string }> = {
  blocked: { tint: "border-block-line bg-block-bg", ink: "text-block-ink", label: "Blocked" },
  paused: { tint: "border-flag-line bg-flag-bg", ink: "text-flag-ink", label: "Escalated" },
};

function WindowRow({ a, href }: { a: AlertVM; href: string }) {
  const st = a.status === "blocked" ? "blocked" : "paused";
  const Icon = STATUS_ICON[st];
  const t = ROW_TINT[st];
  const who = a.action ? teamName(a.action.actor) : null;
  const when =
    a.source === "live" ? (a.checkedAt ? `Live check · ${fmtTimestamp(a.checkedAt)}` : "Live check") : a.days.length ? `Day ${a.days[a.days.length - 1]}` : null;
  return (
    <li>
      <Link href={href} replace scroll={false} className="group flex min-h-14 items-center gap-3 rounded-[10px] px-3 py-2.5 transition-colors hover:bg-panel-2">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-[9px] border", t.tint)}>
          <Icon aria-hidden className={cn("size-4", t.ink)} />
          <span className="sr-only">{t.label}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{a.title}</span>
          <span className="mt-0.5 block text-[13px] text-ink-3">
            <span className={cn("font-semibold", t.ink)}>{t.label}</span>
            {who ? ` · ${who}` : ""}
            {when ? ` · ${when}` : ""}
          </span>
        </span>
        <ArrowRight aria-hidden className="size-4 shrink-0 text-ink-4 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-2" />
      </Link>
    </li>
  );
}

function BlockedAndEscalated({ items, alertHref }: { items: AlertVM[]; alertHref: (id: string) => string }) {
  const [filter, setFilter] = useState<WindowFilter>("all");
  const [limit, setLimit] = useState(PAGE);
  const counts = { all: items.length, blocked: items.filter((a) => a.status === "blocked").length, paused: items.filter((a) => a.status === "paused").length };
  const list = filter === "all" ? items : items.filter((a) => a.status === filter);
  const visible = list.slice(0, limit);
  const chips: Array<{ id: WindowFilter; label: string }> = [
    { id: "all", label: "All" },
    { id: "blocked", label: "Blocked" },
    { id: "paused", label: "Escalated" },
  ];

  return (
    <section aria-labelledby="be-title" className="flex min-w-0 flex-col rounded-[16px] border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <div>
          <h2 id="be-title" className="text-[20px] font-semibold tracking-tight text-ink">
            Blocked and escalated
          </h2>
          <p className="text-[13px] text-ink-3">Newest first. Open one to see what happened and why.</p>
        </div>
        <div role="group" aria-label="Show" className="inline-flex rounded-[10px] border border-line bg-panel-2 p-0.5">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={filter === c.id}
              onClick={() => {
                setFilter(c.id);
                setLimit(PAGE);
              }}
              className={cn(
                "inline-flex min-h-10 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold transition-colors",
                filter === c.id ? "bg-panel-3 text-ink" : "text-ink-3 hover:text-ink",
              )}
            >
              {c.label}
              <span className="tabular-nums text-ink-3">{fmtInt(counts[c.id])}</span>
            </button>
          ))}
        </div>
      </div>

      {visible.length ? (
        <div className="max-h-[32rem] overflow-y-auto overscroll-contain px-1.5 py-1.5 sm:px-2">
          <ul className="flex flex-col">
            {visible.map((a) => (
              <WindowRow key={a.id} a={a} href={alertHref(a.id)} />
            ))}
          </ul>
          {list.length > limit ? (
            <button
              type="button"
              onClick={() => setLimit((l) => l + PAGE)}
              className="m-2 inline-flex min-h-11 w-[calc(100%-1rem)] items-center justify-center rounded-[8px] border border-line-strong bg-panel-2 text-[14px] font-semibold text-ink hover:bg-panel-3"
            >
              Show {fmtInt(Math.min(PAGE, list.length - limit))} more
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
          <Inbox aria-hidden className="size-6 text-ink-4" />
          <p className="font-semibold text-ink">Nothing here</p>
          <p className="text-[14px] text-ink-3">No tasks were {filter === "paused" ? "escalated" : filter === "blocked" ? "blocked" : "blocked or escalated"}.</p>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

/** The team layer: a few numbers and the blocked / escalated tasks. Everything else lives in the tech view. */
export function TeamOverview() {
  const { state, refresh } = useDashboardData();
  const { data } = state;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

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
  const liveChecks = useLiveChecks(data?.liveLog);

  const teamParam = searchParams.get("team");
  const team = agents.find((a) => a.actor === teamParam) ?? null;
  const live = useMemo(() => liveChecks.filter((a) => !team || a.action?.actor === team.actor), [liveChecks, team]);

  // The recorded period plus any live checks, so the numbers always match the window below.
  const counts: OutcomeCounts | null = useMemo(() => {
    const base = team ?? (data ? buildOutcomes(data) : null);
    if (!base) return null;
    const n = (st: AlertVM["status"]) => live.filter((a) => a.status === st).length;
    return {
      total: base.total + live.length,
      ran: base.ran + n("clear"),
      blocked: base.blocked + n("blocked"),
      paused: base.paused + n("paused"),
      unknown: base.unknown,
    };
  }, [team, data, live]);

  const items = useMemo(() => {
    const gate = alerts ? alerts.all.filter((a) => a.source === "gate" && (!team || a.action?.actor === team.actor)) : [];
    return [...live, ...gate].filter((a) => a.status === "blocked" || a.status === "paused").sort(byNewest);
  }, [alerts, live, team]);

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

  const teams: Array<{ id: string | null; label: string }> = [{ id: null, label: "All teams" }, ...agents.map((a) => ({ id: a.actor, label: teamName(a.actor) }))];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div>
          <p className="text-eyebrow uppercase text-accent">Team view</p>
          <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[36px]">
            {team ? `${teamName(team.actor)} overview` : "Overview"}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-3">
            <span>
              {team ? `What the ${team.name} did` : "What your AI agents did"} in the last {data.workspace.meta.days} days
              {live.length ? `, plus ${fmtInt(live.length)} live ${live.length === 1 ? "check" : "checks"}` : ""}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-panel px-2 py-0.5 text-[12px] font-semibold text-ink-2">
              <span aria-hidden className="size-1.5 rounded-full bg-accent" />
              Example data
            </span>
          </p>
        </div>
        <nav aria-label="Team" className="flex flex-wrap gap-2">
          {teams.map((t) => {
            const active = (team?.actor ?? null) === t.id;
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

      <Numbers c={counts} />

      <BlockedAndEscalated key={team?.actor ?? "all"} items={items} alertHref={alertHref} />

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
