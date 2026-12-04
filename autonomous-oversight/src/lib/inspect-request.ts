/**
 * Shared by POST /api/inspect and POST /api/inspect/stream (dashboard dry runs of the fast gate).
 * Body: a ClaudeCodePreToolUsePayload, or { payload, forceOffline? }.
 */
import { appendLiveLog } from "@/lib/data-loader";
import type { ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";
import type { ToolCallEvent } from "@/types/tool-call";
import type { GateDecision } from "@/types/verdict";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export type InspectRequest =
  | { ok: true; payload: ClaudeCodePreToolUsePayload; forceOffline: boolean }
  | { ok: false; error: string };

export function parseInspectBody(body: unknown): InspectRequest {
  if (!isRecord(body)) return { ok: false, error: "Body must be a JSON object" };
  const wrapped = isRecord(body.payload);
  const payload = (wrapped ? body.payload : body) as Record<string, unknown>;
  if (typeof payload.tool_name !== "string" || (payload.tool_input !== undefined && !isRecord(payload.tool_input))) {
    return { ok: false, error: "payload.tool_name (string) and payload.tool_input (object) are required" };
  }
  return {
    ok: true,
    payload: payload as unknown as ClaudeCodePreToolUsePayload,
    forceOffline: wrapped && body.forceOffline === true,
  };
}

/** Records the inspection in the live feed. Never throws. */
export function logInspection(call: ToolCallEvent, decision: GateDecision): void {
  try {
    appendLiveLog({
      receivedAt: new Date().toISOString(),
      kind: "pre-tool-use-decision",
      event: {
        ...call,
        ...(decision.decision === "BLOCKED" ? { outcome: "blocked" as const } : {}),
        ...(decision.decision === "ESCALATED" ? { outcome: "escalated" as const } : {}),
      },
      decision: decision.decision,
      totalLatencyMs: decision.totalLatencyMs,
    });
  } catch (err) {
    console.warn("[inspect] live log append failed:", err);
  }
}
