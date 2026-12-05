/**
 * Failed tool calls must never count in the rolling state (spend caps, workdays, stock).
 * Shared by /api/hooks/post-tool-use and /api/hooks/post-tool-use-failure. Server-only.
 */
import { appendLiveLog, getFailedToolUseIds, readAllLiveLog } from "@/lib/data-loader";
import { resetLiveStateEngine } from "@/lib/state/rolling-state";
import type { ToolCallEvent } from "@/types/tool-call";

const MAX_ERROR_CHARS = 500;

/**
 * Error text if a PostToolUse `tool_response` reports failure, otherwise undefined.
 * Claude Code sends a failed call's tool_response as the error string. Success strings exist too
 * (the format depends on the tool), so only strings that read as an error count as failure.
 */
export function toolResponseError(resp: unknown): string | undefined {
  if (typeof resp === "string") {
    return /^\s*(?:<tool_use_error>|error\b|mcp error\b)/i.test(resp) ? clip(resp) : undefined;
  }
  if (!resp || typeof resp !== "object" || Array.isArray(resp)) return undefined;
  const r = resp as { is_error?: unknown; isError?: unknown; success?: unknown; error?: unknown };
  if (typeof r.error === "string" && r.error.length > 0) return clip(r.error);
  if (r.is_error === true || r.isError === true || r.success === false) return clip(errorText(resp));
  return undefined;
}

/** Text for a PostToolUseFailure `error` field. */
export function errorText(err: unknown): string {
  if (typeof err === "string") return clip(err || "Tool call failed");
  if (err === undefined || err === null) return "Tool call failed";
  try {
    return clip(JSON.stringify(err));
  } catch {
    return "Tool call failed";
  }
}

function clip(s: string): string {
  return s.length > MAX_ERROR_CHARS ? `${s.slice(0, MAX_ERROR_CHARS)}…` : s;
}

/** True if Claude Code already reported this tool_use_id as failed. */
export function isKnownFailure(toolUseId: string | undefined): boolean {
  return !!toolUseId && getFailedToolUseIds().has(toolUseId);
}

/**
 * Log a failed call. If the same tool_use_id was already counted as executed, drop the live engine
 * so it rebuilds from the log without that call (the replay skips failed tool_use_ids).
 */
export function recordToolFailure(call: ToolCallEvent, error: string): void {
  if (isKnownFailure(call.toolUseId)) return;
  const event: ToolCallEvent = { ...call };
  delete event.outcome;
  appendLiveLog({ receivedAt: new Date().toISOString(), kind: "post-tool-use-failure", event, error });
  if (
    call.toolUseId &&
    readAllLiveLog().some((e) => e.kind === "post-tool-use" && e.event?.toolUseId === call.toolUseId)
  ) {
    resetLiveStateEngine();
  }
}
