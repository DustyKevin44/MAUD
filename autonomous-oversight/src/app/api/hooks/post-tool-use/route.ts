/**
 * Claude Code PostToolUse HTTP hook — records what actually executed. Owner: fast-gate-engineer.
 * Failed calls (error responses, or a PostToolUseFailure for the same tool_use_id) are logged as
 * failures and never ingested into the rolling state.
 * Returns {} immediately; the live-log append and rolling-state ingest run after the response
 * (next/server `after`), so this endpoint never slows the agent down.
 */
import { after } from "next/server";
import { appendLiveLog } from "@/lib/data-loader";
import { payloadToToolCallEvent, resolveHookAgent } from "@/lib/auditors/fast-path/gate-orchestrator";
import { getLiveStateEngine } from "@/lib/state/rolling-state";
import { isKnownFailure, recordToolFailure, toolResponseError } from "@/lib/state/tool-failures";
import type { ClaudeCodePostToolUsePayload, ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";

function record(payload: ClaudeCodePostToolUsePayload, agentHint?: string): void {
  try {
    if (typeof payload.tool_name !== "string") return;
    const call = payloadToToolCallEvent(payload as unknown as ClaudeCodePreToolUsePayload, "claude-code-hook", agentHint);
    // Managed-settings hooks also fire after some failed calls; tool_response is then the error text.
    const error = toolResponseError(payload.tool_response);
    if (error !== undefined) {
      recordToolFailure(call, error);
      return;
    }
    // PostToolUseFailure already arrived for this call: it did not execute.
    if (isKnownFailure(call.toolUseId)) return;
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
