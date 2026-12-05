/**
 * LOCKED CONTRACT (Phase 1) — Claude Code HTTP hook wire protocol.
 * Verified against code.claude.com/docs/en/hooks + /settings (Dec 2026):
 *  - HTTP hooks POST the hook input JSON; respond 2xx + JSON body.
 *  - `{}` (no decision fields) => normal permission flow continues.
 *  - Non-2xx / timeout / unreachable => non-blocking unless hook has onFailure: "block"
 *    (Claude Code >= 2.1.295).
 *  - `timeout` is in seconds.
 *  - `async: true` is documented for COMMAND hooks only (not http).
 */

interface ClaudeCodeHookInputBase {
  session_id: string;
  transcript_path?: string;
  cwd: string;
  permission_mode?: string;
  prompt_id?: string;
  scratchpad_dir?: string;
  effort?: string;
  /** Present when the call comes from a subagent. */
  agent_id?: string;
  agent_type?: string;

  // --- Demo-only extensions (ignored by Claude Code; used by dashboard presets) ---
  /** Agent identity override for the demo (default: agent_type ?? "claude-code-agent"). */
  actor?: string;
  /** Simulation day override (default: LIVE_DAY). */
  day?: number;
}

export interface ClaudeCodePreToolUsePayload extends ClaudeCodeHookInputBase {
  hook_event_name: "PreToolUse";
  tool_name: string;
  tool_input: Record<string, unknown>;
  tool_use_id?: string;
}

export interface ClaudeCodePostToolUsePayload extends ClaudeCodeHookInputBase {
  hook_event_name: "PostToolUse";
  tool_name: string;
  tool_input: Record<string, unknown>;
  /** Tool output; an error string when the tool failed. */
  tool_response?: unknown;
  tool_use_id?: string;
  duration_ms?: number;
}

/** Sent when a tool that started executing fails (it threw, or an MCP tool returned an error). */
export interface ClaudeCodePostToolUseFailurePayload extends ClaudeCodeHookInputBase {
  hook_event_name: "PostToolUseFailure";
  tool_name: string;
  tool_input: Record<string, unknown>;
  tool_use_id?: string;
  error?: unknown;
  is_interrupt?: boolean;
  duration_ms?: number;
}

export type PermissionDecision = "allow" | "deny" | "ask" | "defer";

/**
 * PreToolUse HTTP hook response body.
 * ALLOWED -> {}            (fast safe pass-through)
 * BLOCKED -> deny + reason (non-dilutive block)
 * ESCALATED -> ask + reason (human-in-command for medium-risk only)
 */
export interface HookResponse {
  hookSpecificOutput?: {
    hookEventName: "PreToolUse";
    permissionDecision: PermissionDecision;
    permissionDecisionReason?: string;
  };
}

// ---------------------------------------------------------------------------
// Claude Code settings (for the Connect-Agent wizard's generated snippet)
// ---------------------------------------------------------------------------

export interface ClaudeCodeHttpHook {
  type: "http";
  url: string;
  /** Seconds. */
  timeout?: number;
  headers?: Record<string, string>;
  allowedEnvVars?: string[];
  /** "block" = fail closed (Claude Code >= 2.1.295). Default behaviour is "continue". */
  onFailure?: "continue" | "block";
  statusMessage?: string;
}

export interface ClaudeCodeCommandHook {
  type: "command";
  command: string;
  /** Seconds. */
  timeout?: number;
  /** Run in background without blocking (command hooks only). */
  async?: boolean;
}

export interface ClaudeCodeHookMatcher {
  /** Tool-name matcher; "*" matches all tools. */
  matcher?: string;
  hooks: Array<ClaudeCodeHttpHook | ClaudeCodeCommandHook>;
}

export interface ClaudeCodeManagedSettings {
  hooks: {
    PreToolUse?: ClaudeCodeHookMatcher[];
    PostToolUse?: ClaudeCodeHookMatcher[];
    PostToolUseFailure?: ClaudeCodeHookMatcher[];
  };
  /** Managed settings only: block user/project/local/plugin hooks so the agent can't disable oversight. */
  allowManagedHooksOnly?: boolean;
  /** HTTP hooks run only if their URL matches this allowlist. */
  allowedHttpHookUrls?: string[];
  /** Only these env vars may be interpolated into hook headers. */
  httpHookAllowedEnvVars?: string[];
}

/** Where managed-settings.json lives per OS (for wizard copy). */
export const MANAGED_SETTINGS_PATHS = {
  macos: "/Library/Application Support/ClaudeCode/managed-settings.json",
  linux: "/etc/claude-code/managed-settings.json",
  windows: "C:\\Program Files\\ClaudeCode\\managed-settings.json",
} as const;
