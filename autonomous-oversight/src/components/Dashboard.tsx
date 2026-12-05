"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CalendarDays, FlaskConical, Play, Plug, Zap } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { Tabs, TabPanel, type TabItem } from "@/components/ui/Tabs";
import { DashboardHeader } from "@/components/DashboardHeader";
import { DashboardFooter } from "@/components/DashboardFooter";
import { LiveGateTab } from "@/components/live-gate/LiveGateTab";
import { TimelineTab } from "@/components/timeline/TimelineTab";
import { BenchmarkScorecard } from "@/components/eval/BenchmarkScorecard";
import { ConnectAgentWizard } from "@/components/onboarding/ConnectAgentWizard";
import { SimulationTab } from "@/components/sim/SimulationTab";
import type { DashboardLoadState } from "@/components/shared/load-state";

type TabId = "live" | "timeline" | "sim" | "eval" | "connect";

const TABS: TabItem<TabId>[] = [
  { id: "live", label: "Live Pre-Execution Gate", icon: Zap, hint: "fast path" },
  { id: "timeline", label: "30-Day Oversight", icon: CalendarDays, hint: "slow path" },
  { id: "sim", label: "Simulation & Eval", icon: Play },
  { id: "eval", label: "3-Way Eval", icon: FlaskConical },
  { id: "connect", label: "Connect Your Agent", icon: Plug },
];

const LIVE_POLL_MS = 10_000;

// Active tab lives in the URL hash (#live, #timeline, #eval, #connect) so the presenter can deep-link.
// useSyncExternalStore renders "live" on the server and switches after hydration without a mismatch.
const TAB_EVENT = "dash-tab-change";
const TAB_IDS = TABS.map((t) => t.id) as string[];

function subscribeTab(cb: () => void) {
  window.addEventListener("hashchange", cb);
  window.addEventListener(TAB_EVENT, cb);
  return () => {
    window.removeEventListener("hashchange", cb);
    window.removeEventListener(TAB_EVENT, cb);
  };
}

function readTab(): TabId {
  const h = window.location.hash.slice(1);
  return TAB_IDS.includes(h) ? (h as TabId) : "live";
}

function writeTab(id: TabId) {
  // replaceState keeps Next's router state and adds no history entries.
  window.history.replaceState(window.history.state, "", `#${id}`);
  window.dispatchEvent(new Event(TAB_EVENT));
}

/** Cheap change-signature so polling doesn't re-render 1,200 events for nothing. */
function signature(d: DashboardData): string {
  const ll = d.liveLog ?? [];
  const sr = d.simRuns ?? [];
  return [
    d.source,
    d.workspace?.meta?.generatedAt,
    d.workspace?.events?.length,
    d.digests?.length,
    d.audit?.generatedAt,
    d.eval?.generatedAt ?? "no-eval",
    ll.length,
    ll[0]?.receivedAt ?? "",
    sr.length,
    sr.map((r) => `${r.summary.runId}:${r.summary.status}:${r.summary.completed}:${r.summary.finishedAt ?? ""}`).join(","),
  ].join("|");
}

function isDashboardData(x: unknown): x is DashboardData {
  if (!x || typeof x !== "object") return false;
  const d = x as Partial<DashboardData>;
  return (
    (d.source === "mock" || d.source === "generated") &&
    !!d.workspace &&
    Array.isArray(d.workspace.events) &&
    Array.isArray(d.digests) &&
    !!d.audit
  );
}

async function describeHttpError(res: Response): Promise<string> {
  let detail = "";
  try {
    const body: unknown = await res.json();
    if (body && typeof body === "object" && "error" in body) detail = String((body as { error: unknown }).error);
  } catch {
    // non-JSON error body
  }
  if (res.status === 404) return "GET /api/dashboard is not available yet (404). The API route may still be under construction.";
  return `GET /api/dashboard failed (${res.status}${res.statusText ? ` ${res.statusText}` : ""})${detail ? `: ${detail}` : ""}`;
}

type LoadResult = { ok: true; data: DashboardData } | { ok: false; error: string };

/** Pure fetch + validation; never touches React state. */
async function loadDashboard(): Promise<LoadResult> {
  try {
    const res = await fetch("/api/dashboard", { cache: "no-store", headers: { accept: "application/json" } });
    if (!res.ok) return { ok: false, error: await describeHttpError(res) };
    const body: unknown = await res.json();
    if (!isDashboardData(body)) return { ok: false, error: "GET /api/dashboard returned an unexpected payload shape." };
    return { ok: true, data: body };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof TypeError
          ? "Could not reach /api/dashboard — is the Next.js server running?"
          : `Failed to load /api/dashboard: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function Dashboard({ initialHandbook }: { initialHandbook: string }) {
  const tab = useSyncExternalStore(subscribeTab, readTab, () => "live" as TabId);
  const [state, setState] = useState<DashboardLoadState>({ data: null, error: null, loading: true, refreshing: false });
  const [lastDecision, setLastDecision] = useState<GateDecision | null>(null);
  const sigRef = useRef<string>("");

  // State updates live in a .then() callback (never synchronously inside an effect body).
  const applyResult = useCallback((r: LoadResult) => {
    if (!r.ok) {
      setState((s) => ({ ...s, error: r.error, loading: false, refreshing: false }));
      return;
    }
    const sig = signature(r.data);
    if (sig === sigRef.current) {
      setState((s) => (s.loading || s.refreshing || s.error ? { ...s, loading: false, refreshing: false, error: null } : s));
      return;
    }
    sigRef.current = sig;
    setState({ data: r.data, error: null, loading: false, refreshing: false });
  }, []);

  const fetchDashboard = useCallback(() => loadDashboard().then(applyResult), [applyResult]);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  // Light polling while the live gate is on screen, so real Claude Code hook traffic shows up in the feed.
  useEffect(() => {
    if (tab !== "live") return;
    const id = window.setInterval(() => void fetchDashboard(), LIVE_POLL_MS);
    return () => window.clearInterval(id);
  }, [tab, fetchDashboard]);

  // Refresh when opening 3-Way Eval so newly generated Simulation & Eval runs appear immediately.
  useEffect(() => {
    if (tab !== "eval") return;
    void fetchDashboard();
  }, [tab, fetchDashboard]);

  const refresh = useCallback(() => {
    setState((s) => ({ ...s, refreshing: true }));
    void fetchDashboard();
  }, [fetchDashboard]);

  const onDecision = useCallback(
    (d: GateDecision) => {
      setLastDecision(d);
      // Pick up any live-log entry the gateway wrote for this inspection.
      void fetchDashboard();
    },
    [fetchDashboard],
  );

  return (
    <div className="mx-auto flex w-full max-w-[1880px] flex-col gap-5 px-5 py-5 xl:px-8">
      <DashboardHeader state={state} lastDecision={lastDecision} onRefresh={refresh} />
      <Tabs items={TABS} value={tab} onChange={writeTab} idPrefix="dash" />

      <main className="pb-10">
        <TabPanel id="live" active={tab === "live"} idPrefix="dash">
          <LiveGateTab state={state} onDecision={onDecision} onRefresh={refresh} />
        </TabPanel>
        <TabPanel id="timeline" active={tab === "timeline"} idPrefix="dash">
          <TimelineTab state={state} onRetry={refresh} />
        </TabPanel>
        <TabPanel id="sim" active={tab === "sim"} idPrefix="dash">
          <SimulationTab onRunFinished={refresh} />
        </TabPanel>
        <TabPanel id="eval" active={tab === "eval"} idPrefix="dash">
          <BenchmarkScorecard state={state} onRetry={refresh} />
        </TabPanel>
        <TabPanel id="connect" active={tab === "connect"} idPrefix="dash">
          <ConnectAgentWizard initialHandbook={initialHandbook} companyName={state.data?.workspace.meta.companyName} onApplied={refresh} />
        </TabPanel>
      </main>
      <DashboardFooter />
    </div>
  );
}
