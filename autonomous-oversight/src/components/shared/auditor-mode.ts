import type { DashboardData } from "@/types/dashboard";
import type { AuditorMode, GateDecision } from "@/types/verdict";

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
