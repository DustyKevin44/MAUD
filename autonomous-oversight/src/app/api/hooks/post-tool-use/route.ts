/**
 * Claude Code PostToolUse HTTP hook — records what actually executed. Owner: fast-gate-engineer.
 * Returns {} immediately; the live-log append and rolling-state ingest run after the response
 * (next/server `after`), so this endpoint never slows the agent down.
 */
import { after } from "next/server";
import { appendLiveLog } from "@/lib/data-loader";
import { payloadToToolCallEvent, resolveHookAgent } from "@/lib/auditors/fast-path/gate-orchestrator";
import { getLiveStateEngine } from "@/lib/state/rolling-state";
import type { ClaudeCodePostToolUsePayload, ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";

/** Tool responses that clearly report failure mean the call did not execute. */
function toolFailed(resp: unknown): boolean {
  if (!resp || typeof resp !== "object") return false;
  const r = resp as { is_error?: unknown; success?: unknown; error?: unknown };
  return r.is_error === true || r.success === false || (typeof r.error === "string" && r.error.length > 0);
}

function record(payload: ClaudeCodePostToolUsePayload, agentHint?: string): void {
  try {
    if (typeof payload.tool_name !== "string" || toolFailed(payload.tool_response)) return;
    const call = payloadToToolCallEvent(payload as unknown as ClaudeCodePreToolUsePayload, "claude-code-hook", agentHint);
    const executed = { ...call, outcome: "executed" as const };
    appendLiveLog({ receivedAt: new Date().toISOString(), kind: "post-tool-use", event: executed });
    getLiveStateEngine().ingest(executed);
  } catch (err) {
    console.warn("[post-tool-use] record failed:", err);
  }
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({});
  }
  if (payload && typeof payload === "object") {
    const typed = payload as ClaudeCodePostToolUsePayload;
    const agentHint = resolveHookAgent(typed, request);
    const task = () => record(typed, agentHint);
    try {
      after(task);
    } catch {
      // Outside a Next request scope (e.g. tsx smoke test): defer to the next macrotask instead.
      setTimeout(task, 0);
    }
  }
  return Response.json({});
}
