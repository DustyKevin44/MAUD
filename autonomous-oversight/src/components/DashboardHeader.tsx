"use client";

import { Coffee, Database, FlaskConical, LoaderCircle, RotateCcw, ShieldCheck, WifiOff } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import type { AuditorMode, GateDecision } from "@/types/verdict";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ModeBadge } from "@/components/shared/badges";
import { fmtInt } from "@/components/shared/format";
import type { DashboardLoadState } from "@/components/shared/load-state";

function collapseModes(modes: AuditorMode[]): AuditorMode | "mixed" | null {
  if (!modes.length) return null;
  const set = new Set(modes);
  if (set.size > 1) return "mixed";
  return modes[0];
}

/** Auditor mode: the last live gate decision wins; otherwise derived from the stored alerts / digests. */
export function deriveAuditorMode(
  lastDecision: GateDecision | null,
  data: DashboardData | null,
): { mode: AuditorMode | "mixed"; model?: string; from: string } | null {
  if (lastDecision?.verdicts?.length) {
    const mode = collapseModes(lastDecision.verdicts.map((v) => v.mode));
    const model = lastDecision.verdicts.find((v) => v.mode === "llm" && v.model)?.model;
    if (mode) return { mode, model, from: "last gate decision" };
  }
  if (data) {
    const alertModes = [...data.audit.fastAlerts.map((a) => a.mode), ...data.audit.slowAlerts.map((a) => a.mode)];
    const mode = collapseModes(alertModes) ?? data.audit.mode;
    return { mode, from: "stored audit results" };
  }
  return null;
}

export function DashboardHeader({
  state,
  lastDecision,
  onRefresh,
}: {
  state: DashboardLoadState;
  lastDecision: GateDecision | null;
  onRefresh: () => void;
}) {
  const { data, error, loading, refreshing } = state;
  const auditor = deriveAuditorMode(lastDecision, data);
  const meta = data?.workspace.meta;

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-2xl border border-line bg-gradient-to-r from-panel via-panel to-[#14203a] px-6 py-5">
      <div className="flex min-w-0 items-center gap-4">
        <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-series-1/20 ring-1 ring-series-1/60">
          <ShieldCheck aria-hidden className="size-8 text-sky-300" />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-ink xl:text-3xl">
            Two-Speed AI Oversight Gateway
            <span className="ml-3 align-middle text-lg font-semibold text-sky-200 xl:text-xl">Human-in-Command</span>
          </h1>
          <p className="mt-1 flex items-center gap-2 text-base text-ink-2 xl:text-lg">
            <Coffee aria-hidden className="size-5 text-amber-300" />
            {meta?.companyName ?? "Andon Café Stockholm"}
            <span aria-hidden className="text-ink-3">·</span>
            autonomous AI agents run the café; humans and regulators stay in command
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {data ? (
          data.source === "generated" ? (
            <Badge tone="allow" icon={Database} size="lg" title={`Loaded from data/generated/* (${meta?.generatedAt ?? ""})`}>
              30-day simulation · {fmtInt(data.workspace.events.length)} events
            </Badge>
          ) : (
            <Badge tone="escalate" icon={FlaskConical} size="lg" title="data/generated/* not found — serving data/mock/mock-dashboard.json">
              Mock fixture · {meta?.days ?? data.digests.length} days · {fmtInt(data.workspace.events.length)} events
            </Badge>
          )
        ) : loading ? (
          <Badge tone="neutral" icon={LoaderCircle} size="lg">
            Loading data…
          </Badge>
        ) : (
          <Badge tone="escalate" icon={WifiOff} size="lg" title={error ?? undefined}>
            Data unavailable
          </Badge>
        )}

        {auditor ? (
          <span className="flex items-center gap-2" title={`Auditor mode from ${auditor.from}`}>
            <span className="text-base font-medium text-ink-2">Auditors</span>
            <ModeBadge mode={auditor.mode} model={auditor.model} />
          </span>
        ) : null}

        {data && error ? (
          <Badge tone="escalate" icon={WifiOff} title={error}>
            Refresh failed
          </Badge>
        ) : null}

        <Button
          variant="ghost"
          size="sm"
          icon={refreshing ? LoaderCircle : RotateCcw}
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Reload dashboard data"
          className={refreshing ? "[&>svg]:animate-spin" : undefined}
        >
          Reload
        </Button>
      </div>
    </header>
  );
}
