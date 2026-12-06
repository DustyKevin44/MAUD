"use client";

import { useCallback, useMemo, useState } from "react";
import type { HumanReviewResolution } from "@/types/dashboard";
import { SEVERITY_RANK } from "@/types/tool-call";
import { useDashboardData } from "@/components/shared/DashboardDataProvider";
import { useLiveChecks } from "@/components/oversight/live-checks";
import {
  agentName,
  buildAgents,
  buildAlerts,
  buildAuditorCards,
  buildOutcomes,
  buildVerdict,
  indexEvents,
  teamName,
  type AgentVM,
  type AlertVM,
  type OutcomeCounts,
} from "@/lib/ui/adapters";

/** Newest first: live checks (today/just now), then by day, most serious first within a day. */
export function byNewest(a: AlertVM, b: AlertVM): number {
  const live = Number(b.source === "live") - Number(a.source === "live");
  if (live) return live;
  const day = (b.days[b.days.length - 1] ?? 0) - (a.days[a.days.length - 1] ?? 0);
  if (day) return day;
  return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
}

/**
 * Shared oversight board model used by both Team Overview (`/overview`) and Tech Dashboard (`/dashboard`)
 * so totals, unreviewed/reviewed queues, declined items, team filters, and approve/decline actions stay synced.
 */
export function useOversightBoard(teamParam: string | null) {
  const { state, refresh, refetch, lastDecision } = useDashboardData();
  const { data } = state;
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const events = useMemo(() => indexEvents(data?.workspace.events ?? []), [data]);
  const agents = useMemo(() => (data ? buildAgents(data) : []), [data]);
  const alerts = useMemo(() => (data ? buildAlerts(data, events) : null), [data, events]);
  const verdict = useMemo(() => (data ? buildVerdict(data) : null), [data]);
  const auditorCards = useMemo(
    () => (data ? buildAuditorCards(data, events, lastDecision) : []),
    [data, events, lastDecision],
  );
  const liveChecks = useLiveChecks(data?.liveLog, data?.humanReviews);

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
  const live = useMemo(
    () => liveChecks.filter((a) => !team || a.action?.actor === team.id),
    [liveChecks, team],
  );

  // Merge live checks into per-agent rows so Tech agent bars match synced OutcomeCounts.
  const agentsWithLive: AgentVM[] = useMemo(() => {
    const map = new Map<string, AgentVM>();
    for (const a of agents) map.set(a.actor, { ...a });
    for (const c of liveChecks) {
      const actor = c.action?.actor;
      if (!actor) continue;
      const cur = map.get(actor) ?? {
        actor,
        name: agentName(actor),
        total: 0,
        ran: 0,
        blocked: 0,
        paused: 0,
        unknown: 0,
      };
      cur.total += 1;
      if (c.status === "clear") cur.ran += 1;
      else if (c.status === "blocked") cur.blocked += 1;
      else if (c.status === "paused") cur.paused += 1;
      else cur.unknown += 1;
      map.set(actor, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [agents, liveChecks]);

  // The recorded period plus any live checks, so the KPI strip matches both Team and Tech boards.
  const counts: OutcomeCounts | null = useMemo(() => {
    const agentRow = team ? agents.find((a) => a.actor === team.id) : null;
    const base = team
      ? (agentRow ?? { total: 0, ran: 0, blocked: 0, paused: 0, unknown: 0 })
      : data
        ? buildOutcomes(data)
        : null;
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
    const gate = alerts
      ? alerts.all.filter((a) => a.source === "gate" && (!team || a.action?.actor === team.id))
      : [];
    return [...live, ...gate].filter((a) => a.status === "blocked" || a.status === "paused").sort(byNewest);
  }, [alerts, live, team]);

  const pausedItems = useMemo(() => items.filter((a) => a.status === "paused"), [items]);
  const unreviewed = useMemo(() => pausedItems.filter((a) => !a.humanReview), [pausedItems]);
  const reviewed = useMemo(() => pausedItems.filter((a) => !!a.humanReview), [pausedItems]);
  const declined = useMemo(() => items.filter((a) => a.status === "blocked"), [items]);

  const crossDayAlerts = useMemo(() => {
    if (!alerts) return [];
    const slow = alerts.all.filter((a) => a.source === "review");
    if (!team) return slow;
    return slow.filter((a) =>
      a.evidenceEventIds.some((id) => events.get(id)?.actor === team.id),
    );
  }, [alerts, team, events]);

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

  const findAlert = useCallback(
    (selectedId: string | null): AlertVM | null => {
      if (!selectedId) return null;
      return alerts?.byId.get(selectedId) ?? liveChecks.find((a) => a.id === selectedId) ?? null;
    },
    [alerts, liveChecks],
  );

  return {
    state,
    data,
    refresh,
    refetch,
    lastDecision,
    events,
    agents,
    agentsWithLive,
    alerts,
    verdict,
    auditorCards,
    liveChecks,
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
  };
}
