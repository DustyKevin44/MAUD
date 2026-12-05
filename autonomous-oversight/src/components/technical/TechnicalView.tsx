"use client";

import { useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FlaskConical, ListTree, LoaderCircle, Play, Plug, RotateCcw, ScrollText, ShieldCheck, WifiOff } from "lucide-react";
import { Tabs, TabPanel, type TabItem } from "@/components/ui/Tabs";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { useDashboardData, useRefetchOnOpen } from "@/components/shared/DashboardDataProvider";
import { GateSettings } from "@/components/GateSettings";
import { BenchmarkScorecard } from "@/components/eval/BenchmarkScorecard";
import { SimulationTab } from "@/components/sim/SimulationTab";
import { ConnectAgentWizard } from "@/components/onboarding/ConnectAgentWizard";
import { AuditorsPanel } from "./AuditorsPanel";
import { RulesPanel } from "./RulesPanel";
import { AuditLogPanel } from "./AuditLogPanel";

export type TechTab = "auditors" | "rules" | "log" | "evaluation" | "simulation" | "connect";

const TABS: TabItem<TechTab>[] = [
  { id: "auditors", label: "The auditors", icon: ShieldCheck },
  { id: "rules", label: "Rules", icon: ScrollText },
  { id: "log", label: "Activity log", icon: ListTree },
  { id: "evaluation", label: "Test results", icon: FlaskConical },
  { id: "simulation", label: "Simulation", icon: Play },
  { id: "connect", label: "Connect", icon: Plug },
];
const TAB_IDS = TABS.map((t) => t.id) as string[];

export function TechnicalSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <div className="h-24 animate-pulse rounded-[14px] border border-line bg-panel" />
      <div className="h-[32rem] animate-pulse rounded-[14px] border border-line bg-panel" />
    </div>
  );
}

export function TechnicalView({ initialHandbook }: { initialHandbook: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const raw = searchParams.get("tab");
  const tab: TechTab = raw && TAB_IDS.includes(raw) ? (raw as TechTab) : "auditors";
  const { state, refresh, lastDecision } = useDashboardData();
  const { data } = state;

  // Mount a panel the first time it is opened, then keep it (runs and edits survive tab switches).
  const [visited, setVisited] = useState<ReadonlySet<TechTab>>(() => new Set([tab]));
  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));

  // Refresh when opening the evaluation so newly saved Simulation runs appear.
  useRefetchOnOpen(tab === "evaluation");

  const needsData = (node: (d: NonNullable<typeof data>) => ReactNode) =>
    data ? (
      node(data)
    ) : state.loading ? (
      <EmptyState icon={LoaderCircle} title="Loading…" />
    ) : (
      <EmptyState icon={WifiOff} title="The data couldn’t be loaded" tone="error">
        <p>{state.error}</p>
        <div className="mt-4">
          <Button icon={RotateCcw} onClick={refresh}>
            Try again
          </Button>
        </div>
      </EmptyState>
    );

  const panel = (id: TechTab, node: ReactNode) => (
    <TabPanel id={id} active={tab === id} idPrefix="tech">
      {visited.has(id) || tab === id ? node : null}
    </TabPanel>
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="max-w-3xl">
        <p className="text-eyebrow uppercase text-accent">How it works</p>
        <h1 className="mt-2 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[40px]">The detail behind the dashboard</h1>
        <p className="mt-2 text-[15px] text-ink-2">
          For when you want to dig deeper: how the auditors decide, the rules they check, every logged action, the test results, and how
          to connect your agents.
        </p>
      </header>

      <Tabs
        items={TABS}
        value={tab}
        onChange={(id) => router.replace(`/technical?tab=${id}`, { scroll: false })}
        idPrefix="tech"
        ariaLabel="How it works sections"
        className="sticky top-16 z-20 -mx-4 bg-page/95 px-2 backdrop-blur sm:-mx-6 sm:px-4"
      />

      <div className="pb-6">
        {panel("auditors", needsData((d) => <AuditorsPanel data={d} lastDecision={lastDecision} />))}
        {panel("rules", needsData((d) => <RulesPanel data={d} active={tab === "rules"} />))}
        {panel("log", needsData((d) => <AuditLogPanel data={d} />))}
        {panel("evaluation", <BenchmarkScorecard state={state} onRetry={refresh} />)}
        {panel(
          "simulation",
          <div className="flex flex-col gap-5">
            <GateSettings />
            <SimulationTab onRunFinished={refresh} />
          </div>,
        )}
        {panel(
          "connect",
          <div className="flex flex-col gap-5">
            <GateSettings />
            <ConnectAgentWizard initialHandbook={initialHandbook} companyName={data?.workspace.meta.companyName} onApplied={refresh} />
          </div>,
        )}
      </div>
    </div>
  );
}
