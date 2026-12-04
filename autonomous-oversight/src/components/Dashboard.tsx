"use client";

import { useSyncExternalStore } from "react";
import { CalendarDays, FlaskConical, Play, Plug, Zap } from "lucide-react";
import { Tabs, TabPanel, type TabItem } from "@/components/ui/Tabs";
import { DashboardHeader } from "@/components/DashboardHeader";
import { DashboardFooter } from "@/components/DashboardFooter";
import { LiveGateTab } from "@/components/live-gate/LiveGateTab";
import { TimelineTab } from "@/components/timeline/TimelineTab";
import { BenchmarkScorecard } from "@/components/eval/BenchmarkScorecard";
import { ConnectAgentWizard } from "@/components/onboarding/ConnectAgentWizard";
import { SimulationTab } from "@/components/sim/SimulationTab";
import {
  DashboardDataProvider,
  LIVE_POLL_MS,
  useDashboardData,
  useDashboardPolling,
  useRefetchOnOpen,
} from "@/components/shared/DashboardDataProvider";

type TabId = "live" | "timeline" | "sim" | "eval" | "connect";

const TABS: TabItem<TabId>[] = [
  { id: "live", label: "Live Pre-Execution Gate", icon: Zap, hint: "fast path" },
  { id: "timeline", label: "30-Day Oversight", icon: CalendarDays, hint: "slow path" },
  { id: "sim", label: "Simulation & Eval", icon: Play },
  { id: "eval", label: "3-Way Eval", icon: FlaskConical },
  { id: "connect", label: "Connect Your Agent", icon: Plug },
];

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

/** Legacy single-page dashboard (still served at / until the new Home lands). Data comes from the shared provider. */
export function Dashboard({ initialHandbook }: { initialHandbook: string }) {
  return (
    <DashboardDataProvider>
      <LegacyDashboard initialHandbook={initialHandbook} />
    </DashboardDataProvider>
  );
}

function LegacyDashboard({ initialHandbook }: { initialHandbook: string }) {
  const tab = useSyncExternalStore(subscribeTab, readTab, () => "live" as TabId);
  const { state, refresh, lastDecision, onDecision } = useDashboardData();

  // Light polling while the live gate is on screen, so real Claude Code hook traffic shows up in the feed.
  useDashboardPolling(tab === "live", LIVE_POLL_MS);
  // Refresh when opening 3-Way Eval so newly generated Simulation & Eval runs appear immediately.
  useRefetchOnOpen(tab === "eval");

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
          <ConnectAgentWizard initialHandbook={initialHandbook} companyName={state.data?.workspace.meta.companyName} />
        </TabPanel>
      </main>
      <DashboardFooter />
    </div>
  );
}
