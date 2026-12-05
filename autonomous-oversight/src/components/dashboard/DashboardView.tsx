"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Hourglass, LoaderCircle, Plug, Radio, RotateCcw, SearchX, WifiOff } from "lucide-react";
import type { FastAuditorId } from "@/types/verdict";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Modal";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { fmtInt, shortDate } from "@/components/shared/format";
import { useDashboardData } from "@/components/shared/DashboardDataProvider";
import { AlertDetail } from "@/components/oversight/AlertDetail";
import { GateSettings } from "@/components/GateSettings";
import { SensitivitySettingsCard } from "@/components/onboarding/GuardrailsHandbookCard";
import { DayStrip } from "@/components/oversight/DayStrip";
import { DigestPanel } from "@/components/oversight/DigestPanel";
import { useLiveChecks } from "@/components/oversight/live-checks";
import {
  auditNotRun,
  buildAgents,
  buildAlerts,
  buildAuditorCards,
  buildDays,
  buildOutcomes,
  buildVerdict,
  indexEvents,
  type AlertVM,
} from "@/lib/ui/adapters";
import { NeedsAttention, DEFAULT_FILTERS, type AttentionFilters } from "./NeedsAttention";
import { LiveChecks } from "./LiveChecks";
import { AboutData, AgentTeam, AuditorStack, OutcomeCard, Panel, PanelHead, ReviewSummary, StartHere } from "./Overview";

type View = "overview" | "review" | "days" | "settings";
const VIEWS: readonly View[] = ["overview", "review", "days", "settings"];

export function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the dashboard" className="flex flex-col gap-6">
      <div className="h-16 w-72 animate-pulse rounded-[12px] bg-panel" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="h-80 animate-pulse rounded-[16px] border border-line bg-panel" />
        <div className="h-80 animate-pulse rounded-[16px] border border-line bg-panel" />
      </div>
      <div className="h-96 animate-pulse rounded-[16px] border border-line bg-panel" />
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

export function DashboardView({ initialHandbook = "" }: { initialHandbook?: string }) {
  const { state, refresh, refetch, lastDecision } = useDashboardData();
  const { data } = state;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<AttentionFilters>(DEFAULT_FILTERS);

  const viewParam = searchParams.get("view");
  const view: View = VIEWS.includes(viewParam as View) ? (viewParam as View) : "overview";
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
  const setView = useCallback(
    (v: View) => {
      router.replace(hrefWith({ view: v === "overview" ? null : v, alert: null, day: null }), { scroll: false });
      window.scrollTo({ top: 0 });
    },
    [router, hrefWith],
  );

  const events = useMemo(() => indexEvents(data?.workspace.events ?? []), [data]);
  const alerts = useMemo(() => (data ? buildAlerts(data, events) : null), [data, events]);
  const verdict = useMemo(() => (data ? buildVerdict(data) : null), [data]);
  const cards = useMemo(() => (data ? buildAuditorCards(data, events, lastDecision) : []), [data, events, lastDecision]);
  const days = useMemo(() => (data ? buildDays(data) : []), [data]);
  const outcomes = useMemo(() => (data ? buildOutcomes(data) : null), [data]);
  const agents = useMemo(() => (data ? buildAgents(data) : []), [data]);

  // Live checks: full decisions from this tab first, then the server's live log.
  const liveChecks = useLiveChecks(data?.liveLog, data?.humanReviews);

  const selected: AlertVM | null = selectedId ? (alerts?.byId.get(selectedId) ?? liveChecks.find((a) => a.id === selectedId) ?? null) : null;
  const dayVM = selectedDay != null ? (days.find((d) => d.day === selectedDay) ?? null) : null;
  const dayAlerts = useMemo(() => (dayVM && alerts ? alerts.all.filter((a) => a.days.includes(dayVM.day)) : []), [dayVM, alerts]);

  /** Open the review list with these filters (from the overview's cards). */
  const openReview = useCallback(
    (patch: Partial<AttentionFilters>) => {
      setFilters({ ...DEFAULT_FILTERS, ...patch });
      setView("review");
    },
    [setView],
  );
  const showAuditorAlerts = useCallback((id: FastAuditorId) => openReview({ who: `gate:${id}` }), [openReview]);
  const showRule = useCallback((id: FastAuditorId, rule: string) => openReview({ who: `gate:${id}`, rule }), [openReview]);

  if (!data || !alerts || !verdict || !outcomes) {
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
  const tabs: TabItem<View>[] = [
    { id: "overview", label: "Overview" },
    { id: "review", label: "To review", count: alerts.counts.all },
    { id: "days", label: "Day by day", count: days.length },
    { id: "settings", label: "Settings" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-eyebrow uppercase text-accent">Tech view</p>
          <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[36px]">Your AI agents</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-3">
            <span>Last {verdict.days} days</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-panel px-2 py-0.5 text-[12px] font-semibold text-ink-2">
              <span aria-hidden className="size-1.5 rounded-full bg-accent" />
              Example data
            </span>
          </p>
        </div>
        <ButtonLink href="/technical?tab=connect" variant="secondary" size="sm" icon={Plug}>
          Connect your agents
        </ButtonLink>
      </header>

      <Tabs items={tabs} value={view} onChange={setView} idPrefix="dash" ariaLabel="Dashboard views" fill className="sm:max-w-2xl" />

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
            {liveChecks.length ? (
              <Link
                href={hrefWith({ view: "review", alert: null, day: null })}
                replace
                scroll={false}
                className="group flex min-h-12 items-center gap-3 rounded-[12px] border border-accent-line bg-accent-wash px-4 py-2.5 text-[14px] text-ink hover:border-accent"
              >
                <Radio aria-hidden className="size-4 shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{fmtInt(liveChecks.length)} live {liveChecks.length === 1 ? "check" : "checks"}</span>
                  <span className="text-ink-2"> from the demo or connected agents</span>
                </span>
                <ArrowRight aria-hidden className="size-4 shrink-0 text-accent transition-transform group-hover:translate-x-0.5" />
              </Link>
            ) : null}
            <GateSettings />
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              <OutcomeCard outcomes={outcomes} agents={agents.length} days={verdict.days} />
              <ReviewSummary alerts={alerts} onOpen={openReview} />
            </div>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              <StartHere alerts={alerts} alertHref={alertHref} onSeeAll={() => openReview({})} />
              <AgentTeam agents={agents} />
            </div>
            <AuditorStack cards={cards} onShowAlerts={showAuditorAlerts} onRule={showRule} />
            <AboutData
              data={data}
              verdict={verdict}
              lastDecision={lastDecision}
              refreshing={state.refreshing}
              error={state.error}
              onRefresh={refresh}
            />
          </>
        ) : view === "review" ? (
          <>
            <LiveChecks checks={liveChecks} selectedId={selectedId} alertHref={alertHref} />
            <NeedsAttention alerts={alerts} filters={filters} onFiltersChange={setFilters} selectedId={selectedId} alertHref={alertHref} />
          </>
        ) : view === "days" ? (
          <Panel labelledBy="days-title">
            <PanelHead id="days-title" title={`${days.length} days`} sub="Pick a day to read its summary and the items from that day." />
            <DayStrip days={days} selectedDay={selectedDay} hrefFor={dayHref} />
          </Panel>
        ) : (
          <SensitivitySettingsCard initialHandbook={initialHandbook} onApplied={refresh} />
        )}
      </div>

      <Sheet
        open={!!selectedId}
        onClose={() => {
          if (selectedId) clearParam("alert");
        }}
        title="Details"
        side="responsive"
        closeLabel="Close details"
      >
        {selected ? (
          <AlertDetail key={selected.id} alert={selected} events={events} dayHref={dayHref} headingLevel="h3" onReviewed={() => void refetch()} />
        ) : selectedId ? (
          <NotFound id={selectedId} />
        ) : null}
      </Sheet>

      <Sheet
        open={!!dayVM}
        onClose={() => {
          if (selectedDay != null) clearParam("day");
        }}
        eyebrow="Daily summary"
        title={dayVM ? `Day ${dayVM.day}${dayVM.date ? ` · ${shortDate(dayVM.date)}` : ""}` : "Day"}
        side="responsive"
        closeLabel="Close daily summary"
      >
        {dayVM ? <DigestPanel key={dayVM.day} day={dayVM} alerts={dayAlerts} events={events} alertHref={alertHref} /> : null}
      </Sheet>
    </div>
  );
}
