/**
 * Shared by POST /api/inspect and POST /api/inspect/stream (dashboard dry runs of the fast gate).
 * Body: a ClaudeCodePreToolUsePayload, or { payload, forceOffline? }.
 */
import { appendLiveLog } from "@/lib/data-loader";
import { isValidReviewLevel, sanitizeAgentReviewLevels } from "@/lib/state/review-policy";
import type { ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";
import type { AgentReviewLevels, ReviewLevel } from "@/types/rolling-state-config";
import { SEVERITY_RANK, type Severity, type ToolCallEvent } from "@/types/tool-call";
import type { GateDecision } from "@/types/verdict";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export type InspectRequest =
  | {
      ok: true;
      payload: ClaudeCodePreToolUsePayload;
      forceOffline: boolean;
      reviewLevel?: ReviewLevel;
      agentReviewLevels?: AgentReviewLevels;
    }
  | { ok: false; error: string };

export function parseInspectBody(body: unknown): InspectRequest {
  if (!isRecord(body)) return { ok: false, error: "Body must be a JSON object" };
  const wrapped = isRecord(body.payload);
  const payload = (wrapped ? body.payload : body) as Record<string, unknown>;
  if (typeof payload.tool_name !== "string" || (payload.tool_input !== undefined && !isRecord(payload.tool_input))) {
    return { ok: false, error: "payload.tool_name (string) and payload.tool_input (object) are required" };
  }
  const reviewLevel = wrapped && isValidReviewLevel(body.reviewLevel) ? body.reviewLevel : undefined;
  const agentReviewLevels =
    wrapped && isRecord(body.agentReviewLevels) ? sanitizeAgentReviewLevels(body.agentReviewLevels) : undefined;
  return {
    ok: true,
    payload: payload as unknown as ClaudeCodePreToolUsePayload,
    forceOffline: wrapped && body.forceOffline === true,
    ...(reviewLevel ? { reviewLevel } : {}),
    ...(agentReviewLevels ? { agentReviewLevels } : {}),
  };
}

/** Shared live-log metadata builder for both /api/inspect and /api/hooks/pre-tool-use. */
export function buildLiveLogDecisionEntry(call: ToolCallEvent, decision: GateDecision) {
  const blockers = decision.verdicts.filter((v) => v.verdict !== "ALLOW");
  const topSeverity = blockers.reduce<Severity>(
    (best, v) => (SEVERITY_RANK[v.severity] > SEVERITY_RANK[best] ? v.severity : best),
    "none",
  );
  const rules = [...new Set(blockers.map((v) => v.ruleCited).filter(Boolean))];
  const reason = blockers.map((v) => v.reason).filter(Boolean).join(" ") || decision.escalationReason;
  const severity: Severity =
    topSeverity !== "none" ? topSeverity : decision.decision === "ESCALATED" ? "low" : "none";
  return {
    receivedAt: new Date().toISOString(),
    kind: "pre-tool-use-decision" as const,
    event: {
      ...call,
      ...(decision.decision === "BLOCKED" ? { outcome: "blocked" as const } : {}),
      ...(decision.decision === "ESCALATED" ? { outcome: "escalated" as const } : {}),
    },
    decision: decision.decision,
    totalLatencyMs: decision.totalLatencyMs,
    blockingAuditors: decision.blockingAuditors,
    ...(rules.length ? { ruleCited: rules.join(" · ") } : {}),
    ...(reason ? { reason } : {}),
    severity,
    ...(decision.escalationReason ? { escalationReason: decision.escalationReason } : {}),
    ...(decision.reviewLevel ? { reviewLevel: decision.reviewLevel } : {}),
  };
}

/** Records the inspection in the live feed. Never throws. */
export function logInspection(call: ToolCallEvent, decision: GateDecision): void {
  try {
    appendLiveLog(buildLiveLogDecisionEntry(call, decision));
  } catch (err) {
    console.warn("[inspect] live log append failed:", err);
  }
}
