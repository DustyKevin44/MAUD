"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Hourglass, Info, LoaderCircle, MousePointerClick, RotateCcw, SearchX, WifiOff } from "lucide-react";
import type { FastAuditorId } from "@/types/verdict";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Modal";
import { fmtInt, shortDate } from "@/components/shared/format";
import { useDashboardData } from "@/components/shared/DashboardDataProvider";
import { AlertDetail } from "@/components/oversight/AlertDetail";
import { AuditorCard } from "@/components/oversight/AuditorCard";
import { DayStrip } from "@/components/oversight/DayStrip";
import { DigestPanel } from "@/components/oversight/DigestPanel";
import { useLiveDecisions } from "@/components/oversight/live-checks";
import { prefersReducedMotion, useMediaQuery } from "@/components/oversight/use-media-query";
import {
  auditNotRun,
  buildAlerts,
  buildAuditorCards,
  buildDays,
  buildVerdict,
  indexEvents,
  liveDecisionToVM,
  liveLogToVM,
  type AlertVM,
} from "@/lib/ui/adapters";
import { VerdictHeader } from "./VerdictHeader";
import { NeedsAttention, DEFAULT_FILTERS, type AttentionFilters } from "./NeedsAttention";
import { LiveChecks } from "./LiveChecks";

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the dashboard" className="flex flex-col gap-6">
      <div className="h-72 animate-pulse rounded-[16px] border border-line bg-panel" />
      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-96 animate-pulse rounded-[14px] border border-line bg-panel" />
        ))}
      </div>
      <div className="h-96 animate-pulse rounded-[14px] border border-line bg-panel" />
    </div>
  );
}

function SectionTitle({ id, title, sub }: { id: string; title: string; sub?: string }) {
  return (
    <div className="mb-3">
      <h2 id={id} className="text-[18px] font-semibold tracking-tight text-ink">
        {title}
      </h2>
      {sub ? <p className="mt-0.5 text-[14px] text-ink-3">{sub}</p> : null}
    </div>
  );
}

function NotFound({ id }: { id: string }) {
  return (
    <div className="flex flex-col items-start gap-2 py-4">
      <SearchX aria-hidden className="size-6 text-ink-4" />
      <p className="font-semibold text-ink">This alert isn’t in the loaded data</p>
      <p className="text-[14px] text-ink-2 [overflow-wrap:anywhere]">
        No alert or live check has the ID <span className="font-mono">{id}</span>. It may come from an earlier run or another browser tab.
      </p>
    </div>
  );
}

export function DashboardView() {
  const { state, refresh, lastDecision } = useDashboardData();
  const { data } = state;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const sessionDecisions = useLiveDecisions();
  const listRef = useRef<HTMLElement>(null);
  const [filters, setFilters] = useState<AttentionFilters>(DEFAULT_FILTERS);

  const selectedId = searchParams.get("alert");
  const dayParam = searchParams.get("day");
  const selectedDay = dayParam && /^\d+$/.test(dayParam) ? Number(dayParam) : null;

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
  const alertHref = useCallback((id: string) => hrefWith({ alert: id, day: null }), [hrefWith]);
  const dayHref = useCallback((d: number) => hrefWith({ day: String(d) }), [hrefWith]);
  const clearParam = useCallback((k: "alert" | "day") => router.replace(hrefWith({ [k]: null }), { scroll: false }), [router, hrefWith]);

  const events = useMemo(() => indexEvents(data?.workspace.events ?? []), [data]);
  const alerts = useMemo(() => (data ? buildAlerts(data, events) : null), [data, events]);
  const verdict = useMemo(() => (data ? buildVerdict(data) : null), [data]);
  const cards = useMemo(() => (data ? buildAuditorCards(data, events, lastDecision) : []), [data, events, lastDecision]);
  const days = useMemo(() => (data ? buildDays(data) : []), [data]);

  // Live checks: full decisions from this tab first, then the server's live log (decision only).
  const liveChecks = useMemo(() => {
    const out: AlertVM[] = sessionDecisions.map(liveDecisionToVM);
    const seen = new Set(out.map((a) => a.id));
    for (const e of data?.liveLog ?? []) {
      const vm = liveLogToVM(e);
      if (vm && !seen.has(vm.id)) {
        seen.add(vm.id);
        out.push(vm);
      }
    }
    return out;
  }, [sessionDecisions, data]);

  const selected: AlertVM | null = selectedId ? (alerts?.byId.get(selectedId) ?? liveChecks.find((a) => a.id === selectedId) ?? null) : null;
  const dayVM = selectedDay != null ? (days.find((d) => d.day === selectedDay) ?? null) : null;
  const dayAlerts = useMemo(
    () => (dayVM && alerts ? alerts.all.filter((a) => a.days.includes(dayVM.day)) : []),
    [dayVM, alerts],
  );

  const focusQueue = useCallback((next: AttentionFilters) => {
    setFilters(next);
    listRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }, []);
  const showAuditorAlerts = useCallback(
    (id: FastAuditorId) => focusQueue({ view: "all", severity: "all", who: `gate:${id}`, rule: null }),
    [focusQueue],
  );
  const showRule = useCallback(
    (id: FastAuditorId, rule: string) => focusQueue({ view: "all", severity: "all", who: `gate:${id}`, rule }),
    [focusQueue],
  );

  if (!data || !alerts || !verdict) {
    if (state.loading) return <DashboardSkeleton />;
    return (
      <EmptyState icon={WifiOff} title="The dashboard data couldn’t be loaded" tone="error">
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

  return (
    <div className="flex flex-col gap-8">
      <VerdictHeader
        data={data}
        verdict={verdict}
        alerts={alerts}
        lastDecision={lastDecision}
        error={state.error}
        refreshing={state.refreshing}
        onRefresh={refresh}
      />

      {notRun ? (
        <div role="status" className="flex items-start gap-3 rounded-[12px] border border-flag-line bg-flag-bg px-4 py-3 text-flag-ink">
          <Hourglass aria-hidden className="mt-0.5 size-5 shrink-0" />
          <p className="text-[14px]">
            <span className="font-semibold">The {data.workspace.meta.days}-day audit hasn’t run yet.</span> The workspace has {fmtInt(data.workspace.events.length)}{" "}
            events. Run <code className="whitespace-nowrap rounded bg-panel px-1 font-mono">npm run audit</code> for digests and alerts, then{" "}
            <code className="whitespace-nowrap rounded bg-panel px-1 font-mono">npm run eval</code> for the comparison.
          </p>
        </div>
      ) : data.audit.mode === "offline-heuristic" ? (
        <div role="note" className="flex items-start gap-3 rounded-[12px] border border-line bg-panel px-4 py-3">
          <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
          <p className="text-[14px] text-ink-2">
            <span className="font-semibold text-ink">Example data:</span> these {data.workspace.meta.days} days were checked with the deterministic heuristics, no
            Claude tokens used. Claude checks actions only when you ask, on the Demo page or with{" "}
            <code className="whitespace-nowrap rounded bg-panel-3 px-1 font-mono text-ink">npm run audit -- --llm</code>.
          </p>
        </div>
      ) : null}

      <section aria-labelledby="auditors-title">
        <SectionTitle id="auditors-title" title="Your 3 auditors" sub="Independent. They never see each other’s verdicts. Each one checks every action before it runs." />
        <div className="grid gap-4 lg:grid-cols-3">
          {cards.map((c) => (
            <AuditorCard
              key={c.id}
              card={c}
              latestHref={c.latest ? alertHref(c.latest.alertId) : undefined}
              onShowAlerts={() => showAuditorAlerts(c.id)}
              onRule={(r) => showRule(c.id, r)}
              activeRule={filters.who === `gate:${c.id}` ? filters.rule : null}
            />
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <LiveChecks checks={liveChecks} selectedId={selectedId} alertHref={alertHref} />
          <NeedsAttention ref={listRef} alerts={alerts} filters={filters} onFiltersChange={setFilters} selectedId={selectedId} alertHref={alertHref} />
        </div>

        {/* Inline detail from lg; below lg the same detail opens in a bottom sheet. */}
        <aside aria-label="Alert details" className="hidden min-w-0 lg:sticky lg:top-20 lg:block">
          <div className="max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-[14px] border border-line bg-panel p-6">
            {selected ? (
              <AlertDetail key={selected.id} alert={selected} events={events} dayHref={dayHref} />
            ) : selectedId ? (
              <NotFound id={selectedId} />
            ) : (
              <div className="flex flex-col items-start gap-2 py-6">
                <MousePointerClick aria-hidden className="size-6 text-ink-4" />
                <p className="font-semibold text-ink">Select an alert</p>
                <p className="text-[14px] text-ink-2">See what the agent tried to do, why it was stopped, what happens now, and the evidence.</p>
              </div>
            )}
          </div>
        </aside>
      </div>

      <section aria-labelledby="days-title" className="rounded-[14px] border border-line bg-panel p-4 sm:p-5">
        <SectionTitle
          id="days-title"
          title={`${days.length} days at a glance`}
          sub="Open a day to read its digest and the alerts that touch it."
        />
        <DayStrip days={days} selectedDay={selectedDay} hrefFor={dayHref} />
      </section>

      <Sheet
        open={isDesktop === false && !!selectedId}
        onClose={() => {
          if (isDesktop === false && selectedId) clearParam("alert");
        }}
        title="Alert details"
        side="bottom"
        closeLabel="Close alert details"
      >
        {selected ? (
          <AlertDetail key={selected.id} alert={selected} events={events} dayHref={dayHref} headingLevel="h3" />
        ) : selectedId ? (
          <NotFound id={selectedId} />
        ) : null}
      </Sheet>

      <Sheet
        open={!!dayVM}
        onClose={() => {
          if (selectedDay != null) clearParam("day");
        }}
        eyebrow="Daily digest"
        title={dayVM ? `Day ${dayVM.day}${dayVM.date ? ` · ${shortDate(dayVM.date)}` : ""}` : "Day"}
        side="responsive"
        closeLabel="Close daily digest"
      >
        {dayVM ? <DigestPanel key={dayVM.day} day={dayVM} alerts={dayAlerts} events={events} alertHref={alertHref} /> : null}
      </Sheet>
    </div>
  );
}
