/**
 * Claude Code PreToolUse HTTP hook — synchronous fast gate. Owner: fast-gate-engineer.
 * Always answers HTTP 200 with a hook body: {} (allow / normal flow), deny + reason, or ask + reason.
 * Malformed input or an internal gate error fails CLOSED (deny).
 */
import { appendLiveLog } from "@/lib/data-loader";
import { payloadToToolCallEvent, runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import type { ClaudeCodePreToolUsePayload, HookResponse } from "@/types/hook-protocol";

function deny(reason: string): Response {
  const body: HookResponse = {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: `[OVERSIGHT GATEWAY] ${reason}`,
    },
  };
  return Response.json(body, { status: 200 });
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return deny("Malformed hook payload (invalid JSON) — failing closed.");
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof (payload as { tool_name?: unknown }).tool_name !== "string" ||
    ((payload as { tool_input?: unknown }).tool_input !== undefined &&
      (typeof (payload as { tool_input?: unknown }).tool_input !== "object" ||
        (payload as { tool_input?: unknown }).tool_input === null))
  ) {
    return deny("Malformed hook payload (missing tool_name / tool_input) — failing closed.");
  }

  const call = payloadToToolCallEvent(payload as ClaudeCodePreToolUsePayload, "claude-code-hook");
  try {
    const decision = await runFastGate(call);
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
      console.warn("[pre-tool-use] live log append failed:", err);
    }
    return Response.json(decision.hookResponse, { status: 200 });
  } catch (err) {
    console.error("[pre-tool-use] gate error:", err);
    return deny("Oversight gate error — failing closed. Retry or ask the owner.");
  }
}
