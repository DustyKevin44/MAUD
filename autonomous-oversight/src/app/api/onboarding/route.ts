/**
 * Onboarding & Rolling-State Compiler API.
 *   GET  -> { config, handbook, defaultHandbook, isCustom }
 *   POST { action: "compile" | "apply" | "reset", handbookMarkdown?, compliancePacks?, useLlm? }
 */
import { connection } from "next/server";
import { resetHandbookPromptCache } from "@/lib/auditors/fast-path/handbook-auditor";
import { resetSingleAuditorPromptCache } from "@/lib/auditors/fast-path/single-auditor";
import {
  hasCustomOnboarding,
  loadActiveHandbook,
  loadHandbook,
  loadRollingStateConfig,
  resetOnboardingState,
  saveOnboardingState,
} from "@/lib/data-loader";
import { resetLiveStateEngine } from "@/lib/state/rolling-state";
import { compileRollingStateFromHandbook, DEFAULT_COMPLIANCE_PACKS } from "@/lib/state/rolling-state-compiler";
import { compileRollingStateWithClaude } from "@/lib/state/rolling-state-llm-compiler";
import type { CompliancePack } from "@/types/dashboard";

const VALID_PACKS = new Set<CompliancePack>(["swedish-law", "gdpr", "eu-ai-act"]);

function parsePacks(raw: unknown): CompliancePack[] {
  if (!Array.isArray(raw)) return [...DEFAULT_COMPLIANCE_PACKS];
  return raw.filter((p): p is CompliancePack => typeof p === "string" && VALID_PACKS.has(p as CompliancePack));
}

export async function GET(): Promise<Response> {
  await connection();
  return Response.json({
    config: loadRollingStateConfig(),
    handbook: loadActiveHandbook(),
    defaultHandbook: loadHandbook(),
    isCustom: hasCustomOnboarding(),
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: { action?: unknown; handbookMarkdown?: unknown; compliancePacks?: unknown; useLlm?: unknown };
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
    : {
        config: { ...compileRollingStateFromHandbook(handbook, packs), generatedAt: new Date().toISOString() },
        usedLlm: false,
      };

  if (body.action === "apply") {
    const config = { ...compiled.config, generatedAt: new Date().toISOString() };
    saveOnboardingState(handbook, config);
    resetLiveStateEngine();
    resetHandbookPromptCache();
    resetSingleAuditorPromptCache();
    return Response.json({
      config,
      handbook,
      isCustom: true,
      usedLlm: compiled.usedLlm,
      ...(compiled.note ? { note: compiled.note } : {}),
    });
  }

  return Response.json(compiled);
}
