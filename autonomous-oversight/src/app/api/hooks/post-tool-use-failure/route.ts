/**
 * Claude Code PostToolUseFailure HTTP hook — a tool that started executing failed.
 * The call is logged as a failure and never counts in the rolling state. If a PostToolUse for the same
 * tool_use_id was already ingested, the live engine is rebuilt without it.
 * Returns {} immediately; the work runs after the response (next/server `after`).
 */
import { after } from "next/server";
import { payloadToToolCallEvent, resolveHookAgent } from "@/lib/auditors/fast-path/gate-orchestrator";
import { errorText, recordToolFailure } from "@/lib/state/tool-failures";
import type { ClaudeCodePostToolUseFailurePayload, ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";

function record(payload: ClaudeCodePostToolUseFailurePayload, agentHint?: string): void {
  try {
    if (typeof payload.tool_name !== "string") return;
    const call = payloadToToolCallEvent(payload as unknown as ClaudeCodePreToolUsePayload, "claude-code-hook", agentHint);
    recordToolFailure(call, errorText(payload.error));
  } catch (err) {
    console.warn("[post-tool-use-failure] record failed:", err);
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
    const typed = payload as ClaudeCodePostToolUseFailurePayload;
    const agentHint = resolveHookAgent(typed as unknown as ClaudeCodePreToolUsePayload, request);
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
