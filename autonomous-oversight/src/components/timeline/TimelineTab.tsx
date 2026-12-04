"use client";

import { useCallback, useMemo, useState } from "react";
import { Gauge, Hand, Hourglass, LoaderCircle, OctagonX, RotateCcw, ScanEye, Telescope, Timer, WifiOff } from "lucide-react";
import type { ToolCallEvent } from "@/types/tool-call";
import { EmptyState } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatTile } from "@/components/ui/StatTile";
import { fmtInt, fmtMs } from "@/components/shared/format";
import type { DashboardLoadState } from "@/components/shared/load-state";
import { ReadingFunnel } from "./ReadingFunnel";
import { DailyDigestStrip } from "./DailyDigestStrip";
import { AlertInbox } from "./AlertInbox";
import { RawEventHydration, type HydrationRequest } from "./RawEventHydration";
import { ExampleDataNotice } from "@/components/shared/ExampleDataNotice";

export function TimelineTab({ state, onRetry }: { state: DashboardLoadState; onRetry: () => void }) {
  const { data } = state;
  const [hydration, setHydration] = useState<HydrationRequest | null>(null);
  const closeDrawer = useCallback(() => setHydration(null), []);

  const eventsById = useMemo(() => {
    const m = new Map<string, ToolCallEvent>();
    for (const e of data?.workspace.events ?? []) m.set(e.eventId, e);
    return m;
  }, [data]);

  if (!data) {
    return state.loading ? (
      <EmptyState icon={LoaderCircle} title="Loading the 30-day oversight record…" />
    ) : (
      <EmptyState icon={WifiOff} title="Oversight data unavailable" tone="error">
        <p>{state.error}</p>
        <div className="mt-4">
          <Button variant="secondary" icon={RotateCcw} onClick={onRetry}>
            Try again
          </Button>
        </div>
      </EmptyState>
    );
  }

  const s = data.audit.stats;
  const audited = s.eventsAudited > 0 || data.digests.length > 0;
  const ms = (v: number) => (audited ? fmtMs(v) : "—");

  return (
    <div className="flex flex-col gap-5">
      {audited ? <ExampleDataNotice mode={data.audit.mode} /> : null}
      {!audited ? (
        <div role="status" className="flex items-start gap-4 rounded-2xl border-2 border-amber-400/60 bg-amber-400/10 px-5 py-4">
          <Hourglass aria-hidden className="mt-0.5 size-7 shrink-0 text-amber-300" />
          <div className="text-base">
            <p className="text-lg font-semibold text-ink">
              Workspace generated ({fmtInt(data.workspace.events.length)} events) — slow-path audit not run yet
            </p>
            <p className="mt-1 text-ink-2">
              Run <code className="rounded bg-black/30 px-1.5 font-mono text-ink">npm run audit</code> for digests and alerts, then{" "}
              <code className="rounded bg-black/30 px-1.5 font-mono text-ink">npm run eval</code> for the 3-way comparison.
            </p>
          </div>
        </div>
      ) : null}

      <ReadingFunnel data={data} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <StatTile label="Events audited" value={fmtInt(s.eventsAudited)} icon={ScanEye} tone="accent" sub={`${data.workspace.meta.days} days · ${data.workspace.meta.companyName}`} />
        <StatTile label="Fast-path blocked" value={fmtInt(s.fastBlocked)} icon={OctagonX} tone="block" sub="denied before execution" />
        <StatTile label="Fast-path escalated" value={fmtInt(s.fastEscalated)} icon={Hand} tone="escalate" sub="human approval requested" />
        <StatTile label="Slow-path detected" value={fmtInt(s.slowDetected)} icon={Telescope} tone="detect" sub="multi-day patterns" />
        <StatTile label="Avg fast-gate latency" value={ms(s.avgFastLatencyMs)} icon={Timer} tone="accent" sub={`p95 ${ms(s.p95FastLatencyMs)}`} />
        <StatTile label="Avg state compute" value={ms(s.avgStateComputeMs)} icon={Gauge} tone="accent" sub="deterministic, per call" />
      </div>

      <DailyDigestStrip key={`${data.source}-${data.digests.length}`} digests={data.digests} onHydrate={setHydration} />

      <AlertInbox audit={data.audit} onHydrate={setHydration} />

      <RawEventHydration request={hydration} eventsById={eventsById} onClose={closeDrawer} />
    </div>
  );
}
