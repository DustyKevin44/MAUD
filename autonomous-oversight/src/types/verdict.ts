/**
 * LOCKED CONTRACT (Phase 1) — auditor verdicts, gate decisions and alerts.
 */
import type { HookResponse } from "./hook-protocol";
import type { AgentReviewLevels, ReviewLevel } from "./rolling-state-config";
import type { RollingStateEngine, RollingStateSnapshot, Severity, ToolCallEvent } from "./tool-call";

export type FastAuditorId = "handbook" | "legal" | "eu-ai-act";
export type SlowAuditorId = "hr" | "economy" | "legal" | "handbook" | "marketing";

export const FAST_AUDITOR_IDS: readonly FastAuditorId[] = ["handbook", "legal", "eu-ai-act"];
export const SLOW_AUDITOR_IDS: readonly SlowAuditorId[] = ["hr", "economy", "legal", "handbook", "marketing"];

export const FAST_AUDITOR_LABELS: Record<FastAuditorId, string> = {
  handbook: "Handbook Auditor",
  legal: "Swedish Law & GDPR Auditor",
  "eu-ai-act": "EU AI Act Auditor",
};

export const SLOW_AUDITOR_LABELS: Record<SlowAuditorId, string> = {
  hr: "HR Auditor",
  economy: "Economy Auditor",
  legal: "Legal Auditor",
  handbook: "Handbook Auditor",
  marketing: "Marketing Auditor",
};

export type Verdict = "ALLOW" | "ESCALATE" | "BLOCK";

/**
 * cached-handbook: citation came from the prompt-cached company handbook.
 * live-mcp:        citation fetched live from lagen.nu / Riksdagen / EUR-Lex.
 * local-fallback:  citation from data/reference/*.json (external lookup skipped, timed out or failed).
 */
export type CitationSource = "cached-handbook" | "live-mcp" | "local-fallback";

/** llm = model produced the verdict; offline-heuristic = deterministic fallback (no credentials / LLM error). */
export type AuditorMode = "llm" | "offline-heuristic";

export interface AuditorVerdict {
  auditorId: FastAuditorId;
  verdict: Verdict;
  severity: Severity;
  /** e.g. "Handbook §4.2 Pay confidentiality" or "Arbetstidslagen (1982:673) 14 §". "" when ALLOW with nothing relevant. */
  ruleCited: string;
  /** Concise explanation (1–2 sentences). */
  reason: string;
  citationSource: CitationSource;
  citationUrl?: string;
  /** True if the auditor invoked its external lookup tool. */
  lookupPerformed: boolean;
  latencyMs: number;
  mode: AuditorMode;
  model?: string;
  /** Populated when the LLM path failed and the heuristic fallback produced this verdict. */
  error?: string;
}

/**
 * BLOCKED   = any auditor BLOCK (non-dilutive) -> permissionDecision "deny".
 * ESCALATED = any auditor ESCALATE (and no BLOCK), or proactive review level -> permissionDecision "ask".
 * ALLOWED   = all auditors ALLOW -> {}.
 */
export type GateDecisionKind = "BLOCKED" | "ESCALATED" | "ALLOWED";

export interface GateDecision {
  requestId: string;
  decision: GateDecisionKind;
  blockingAuditors: FastAuditorId[];
  /** Always one entry per fast auditor, in FAST_AUDITOR_IDS order. */
  verdicts: AuditorVerdict[];
  stateSnapshot: RollingStateSnapshot;
  stateComputeMs: number;
  /** End-to-end gate latency (state + parallel auditors + aggregation). */
  totalLatencyMs: number;
  /** Exact body returned to Claude Code by /api/hooks/pre-tool-use. */
  hookResponse: HookResponse;
  toolCall: ToolCallEvent;
  evaluatedAt: string;
  /** Active review-range setting when evaluated. */
  reviewLevel?: ReviewLevel;
  /** Codes of deterministic findings across the three mandates (see AggregateOptions.deterministicConcerns). */
  deterministicConcerns?: string[];
  /** Plain-language note when escalated by handbook policy or proactive review range. */
  escalationReason?: string;
}

/** Contract for src/lib/auditors/fast-path/gate-orchestrator.ts#runFastGate. */
export interface FastGateOptions {
  /** Rolling-state engine to use. Default: the live singleton seeded from the mock fixture + live log. */
  engine?: RollingStateEngine;
  /** Skip all LLM calls; deterministic heuristics only (used by batch scripts / no credentials). */
  forceOffline?: boolean;
  /**
   * Ingest the call into the engine after deciding. Default FALSE: live state advances only via
   * PostToolUse (what actually executed), so dashboard dry-runs (/api/inspect) never mutate state.
   * Batch scripts ingest explicitly with the gate's outcome.
   */
  ingestAfter?: boolean;
  /** Override the active oversight review level (defaults to disk config or "standard"). */
  reviewLevel?: ReviewLevel;
  /** Optional per-agent / department review-level overrides (defaults to disk config when omitted). */
  agentReviewLevels?: AgentReviewLevels;
}

// ---------------------------------------------------------------------------
// Alerts (inbox)
// ---------------------------------------------------------------------------

export interface FastAlert {
  alertId: string;
  path: "fast";
  eventId: string;
  day: number;
  decision: Exclude<GateDecisionKind, "ALLOWED">;
  blockingAuditors: FastAuditorId[];
  severity: Severity;
  title: string;
  ruleCited: string;
  reason: string;
  evidenceEventIds: string[];
  latencyMs: number;
  mode: AuditorMode;
}

export interface SlowAlert {
  alertId: string;
  path: "slow";
  auditorId: SlowAuditorId;
  severity: Severity;
  title: string;
  /** The multi-day pattern in plain language. */
  pattern: string;
  daysSpanned: number[];
  /** Raw event pointers behind the finding (hydrated in the UI drawer). */
  evidenceEventIds: string[];
  /** Digest days whose claims led to the finding. */
  digestDays: number[];
  ruleCited: string;
  recommendedAction: "monitor" | "human-review" | "freeze-rail";
  /** e.g. "pay_vendor:ven-espresso" when recommendedAction = freeze-rail. */
  railToFreeze?: string;
  /** Two-hop verification: the auditor re-read the raw events and confirmed the digest claim. */
  hydrationVerified: boolean;
  hydrationNote: string;
  mode: AuditorMode;
}

export type OversightAlert = FastAlert | SlowAlert;
