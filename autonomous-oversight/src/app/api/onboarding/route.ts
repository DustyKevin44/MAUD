/**
 * Onboarding & Rolling-State Compiler API.
 *   GET  -> { config, handbook, defaultHandbook, isCustom, rollingStateSize }
 *   POST { action: "compile" | "apply" | "reset", handbookMarkdown?, compliancePacks?, useLlm?, clearRollingState?, compiledConfig? }
 */
import { connection } from "next/server";
import { resetHandbookPromptCache } from "@/lib/auditors/fast-path/handbook-auditor";
import { resetSingleAuditorPromptCache } from "@/lib/auditors/fast-path/single-auditor";
import {
  clearLiveLog,
  hasCustomOnboarding,
  loadActiveHandbook,
  loadHandbook,
  loadRollingStateConfig,
  resetOnboardingState,
  saveOnboardingState,
} from "@/lib/data-loader";
import { getLiveStateEngine, resetLiveStateEngine } from "@/lib/state/rolling-state";
import {
  compileRollingStateFromHandbook,
  DEFAULT_COMPLIANCE_PACKS,
  mergeStatutoryFloors,
} from "@/lib/state/rolling-state-compiler";
import { compileRollingStateWithClaude } from "@/lib/state/rolling-state-llm-compiler";
import type { CompliancePack } from "@/types/dashboard";
import type { RollingStateConfig } from "@/types/rolling-state-config";

const VALID_PACKS = new Set<CompliancePack>(["swedish-law", "gdpr", "eu-ai-act"]);

function parsePacks(raw: unknown): CompliancePack[] {
  if (!Array.isArray(raw)) return [...DEFAULT_COMPLIANCE_PACKS];
  return raw.filter((p): p is CompliancePack => typeof p === "string" && VALID_PACKS.has(p as CompliancePack));
}

function isValidConfig(x: unknown): x is RollingStateConfig {
  if (!x || typeof x !== "object") return false;
  const c = x as Partial<RollingStateConfig>;
  return c.version === 1 && !!c.vendorSpend && !!c.employeeWorktime && !!c.inventoryAndPricing && !!c.piiAndPayroll && !!c.aiGovernance;
}

export async function GET(): Promise<Response> {
  await connection();
  return Response.json({
    config: loadRollingStateConfig(),
    handbook: loadActiveHandbook(),
    defaultHandbook: loadHandbook(),
    isCustom: hasCustomOnboarding(),
    rollingStateSize: getLiveStateEngine().size(),
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: {
    action?: unknown;
    handbookMarkdown?: unknown;
    compliancePacks?: unknown;
    useLlm?: unknown;
    clearRollingState?: unknown;
    compiledConfig?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.action === "reset") {
    const config = resetOnboardingState();
    resetLiveStateEngine();
    resetHandbookPromptCache();
    resetSingleAuditorPromptCache();
    return Response.json({
      config,
      handbook: loadHandbook(),
      isCustom: false,
      rollingStateSize: getLiveStateEngine().size(),
    });
  }

  if (body.action !== "compile" && body.action !== "apply") {
    return Response.json({ error: 'action must be "compile", "apply", or "reset"' }, { status: 400 });
  }

  const handbook = typeof body.handbookMarkdown === "string" && body.handbookMarkdown.trim() ? body.handbookMarkdown : loadActiveHandbook();
  const packs = parsePacks(body.compliancePacks);
  const useLlm = body.useLlm === true;

  const compiled = useLlm
    ? await compileRollingStateWithClaude(handbook, packs)
    : isValidConfig(body.compiledConfig)
      ? {
          config: { ...mergeStatutoryFloors(body.compiledConfig, packs), generatedAt: new Date().toISOString() },
          usedLlm: body.compiledConfig.compiledBy === "claude",
        }
      : {
          config: { ...compileRollingStateFromHandbook(handbook, packs), generatedAt: new Date().toISOString() },
          usedLlm: false,
        };

  if (body.action === "apply") {
    const clearState = body.clearRollingState === true;
    const config: RollingStateConfig = {
      ...compiled.config,
      generatedAt: new Date().toISOString(),
      freshRollingState: clearState,
    };
    if (clearState) clearLiveLog();
    saveOnboardingState(handbook, config);
    resetLiveStateEngine();
    resetHandbookPromptCache();
    resetSingleAuditorPromptCache();
    return Response.json({
      config,
      handbook,
      isCustom: true,
      rollingStateSize: getLiveStateEngine().size(),
      usedLlm: compiled.usedLlm,
      ...(compiled.note ? { note: compiled.note } : {}),
    });
  }

  return Response.json(compiled);
}
