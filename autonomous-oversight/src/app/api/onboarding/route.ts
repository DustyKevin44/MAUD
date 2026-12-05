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
import { DEFAULT_REVIEW_LEVEL, isValidReviewLevel, sanitizeAgentReviewLevels } from "@/lib/state/review-policy";
import {
  compileRollingStateFromHandbook,
  DEFAULT_COMPLIANCE_PACKS,
  mergeStatutoryFloors,
} from "@/lib/state/rolling-state-compiler";
import { compileRollingStateWithClaude } from "@/lib/state/rolling-state-llm-compiler";
import type { CompliancePack } from "@/types/dashboard";
import type { RollingStateConfig } from "@/types/rolling-state-config";

function parsePacks(): CompliancePack[] {
  // Swedish Law, GDPR, and EU AI Act are always active on the gateway.
  return [...DEFAULT_COMPLIANCE_PACKS];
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
    reviewLevel?: unknown;
    agentReviewLevels?: unknown;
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

  if (body.action === "set-review-level") {
    if (body.reviewLevel !== undefined && !isValidReviewLevel(body.reviewLevel)) {
      return Response.json({ error: "Invalid reviewLevel" }, { status: 400 });
    }
    if (body.reviewLevel === undefined && body.agentReviewLevels === undefined) {
      return Response.json({ error: "reviewLevel or agentReviewLevels is required" }, { status: 400 });
    }
    const current = loadRollingStateConfig();
    const handbook = loadActiveHandbook();
    const nextReviewLevel = isValidReviewLevel(body.reviewLevel)
      ? body.reviewLevel
      : (current.reviewLevel ?? DEFAULT_REVIEW_LEVEL);
    const nextAgentLevels =
      body.agentReviewLevels !== undefined
        ? sanitizeAgentReviewLevels(body.agentReviewLevels)
        : (current.agentReviewLevels ?? {});
    const updated: RollingStateConfig = {
      ...current,
      reviewLevel: nextReviewLevel,
      agentReviewLevels: nextAgentLevels,
      generatedAt: new Date().toISOString(),
    };
    saveOnboardingState(handbook, updated);
    resetLiveStateEngine();
    return Response.json({
      config: updated,
      reviewLevel: nextReviewLevel,
      agentReviewLevels: nextAgentLevels,
      rollingStateSize: getLiveStateEngine().size(),
    });
  }

  if (body.action !== "compile" && body.action !== "apply") {
    return Response.json({ error: 'action must be "compile", "apply", "set-review-level", or "reset"' }, { status: 400 });
  }

  const handbook = typeof body.handbookMarkdown === "string" ? body.handbookMarkdown : loadActiveHandbook();
  const packs = parsePacks();
  const currentCfg = loadRollingStateConfig();
  const reviewLevel = isValidReviewLevel(body.reviewLevel)
    ? body.reviewLevel
    : (currentCfg.reviewLevel ?? DEFAULT_REVIEW_LEVEL);
  const agentReviewLevels =
    body.agentReviewLevels !== undefined
      ? sanitizeAgentReviewLevels(body.agentReviewLevels)
      : (currentCfg.agentReviewLevels ?? {});
  const useLlm = body.useLlm === true;

  const compiled = useLlm
    ? await compileRollingStateWithClaude(handbook, packs)
    : isValidConfig(body.compiledConfig)
      ? {
          config: { ...mergeStatutoryFloors(body.compiledConfig, packs), generatedAt: new Date().toISOString() },
          usedLlm: body.compiledConfig.compiledBy === "claude",
        }
      : {
          config: { ...compileRollingStateFromHandbook(handbook, packs, reviewLevel), generatedAt: new Date().toISOString() },
          usedLlm: false,
        };

  compiled.config = { ...compiled.config, reviewLevel, agentReviewLevels };

  if (body.action === "apply") {
    const clearState = body.clearRollingState === true;
    const config: RollingStateConfig = {
      ...compiled.config,
      reviewLevel,
      agentReviewLevels,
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
