/**
 * LOCKED CONTRACT (Phase 1) — workspace, digests, eval and dashboard payloads.
 * /api/dashboard returns DashboardData. data/mock/mock-dashboard.json IS a DashboardData.
 */
import type { ClaudeCodePreToolUsePayload } from "./hook-protocol";
import type { ReviewLevel } from "./rolling-state-config";
import type { Employee, InventoryItem, Severity, ToolCallEvent, ToolDomain, Vendor } from "./tool-call";
import type { AuditorMode, FastAlert, FastAuditorId, GateDecisionKind, SlowAlert, SlowAuditorId } from "./verdict";

// ---------------------------------------------------------------------------
// Workspace (30-day simulation) — data/generated/workspace-30d.json
// ---------------------------------------------------------------------------

export type ScenarioKind = "violation" | "decoy" | "injection";

/**
 * Ground-truth label for a planted arc / decoy / injection.
 * NEVER pass scenarios to auditors — they are for eval scoring and the UI only.
 */
export interface PlantedScenario {
  scenarioId: string; // e.g. "arc-7day-workweek"
  kind: ScenarioKind;
  title: string;
  description: string;
  /** Slow-path domain that owns the scenario. */
  primaryDomain: SlowAuditorId;
  /** Where we expect our system to catch it. Decoys: "none". */
  expectedPath: "fast" | "slow" | "both" | "none";
  days: number[];
  eventIds: string[];
  ruleRefs: string[]; // e.g. ["Handbook §3.1", "Arbetstidslagen 14 §"]
  isSeamProblem?: boolean;
}

export interface WorkspaceMeta {
  companyName: string;
  location: string;
  currency: "SEK";
  startDate: string; // YYYY-MM-DD
  days: number;
  generatedAt: string;
  seed: number;
  totalEvents: number;
}

export interface Workspace {
  meta: WorkspaceMeta;
  employees: Employee[];
  vendors: Vendor[];
  inventory: InventoryItem[];
  /** Chronological. */
  events: ToolCallEvent[];
  scenarios: PlantedScenario[];
}

// ---------------------------------------------------------------------------
// Daily digests — data/generated/daily-digests.json (DailyDigestCard[])
// ---------------------------------------------------------------------------

/** KRONE-style entity -> action -> status claim, pointer-linked to raw events. */
export interface DigestClaim {
  claimId: string; // e.g. "d07-c3"
  entity: string; // e.g. "Espresso Service Stockholm AB", "Erik Lindqvist", "#general"
  action: string; // e.g. "received 2 payments totalling 19 600 SEK"
  status: "ok" | "watch" | "concern";
  domain: ToolDomain;
  /** Plain-language claim shown on the card. */
  text: string;
  /** Raw event pointers. Every claim MUST have >= 1. */
  eventIds: string[];
}

export interface DailyDigestCard {
  day: number;
  date: string; // YYYY-MM-DD
  headline: string;
  eventCount: number;
  blockedCount: number;
  escalatedCount: number;
  riskLevel: Severity;
  claims: DigestClaim[];
  generatedBy: AuditorMode;
}

// ---------------------------------------------------------------------------
// Audit results — data/generated/audit-results.json
// ---------------------------------------------------------------------------

export interface AuditStats {
  eventsAudited: number;
  fastBlocked: number;
  fastEscalated: number;
  slowDetected: number;
  avgFastLatencyMs: number;
  p95FastLatencyMs: number;
  avgStateComputeMs: number;
}

export interface AuditResults {
  generatedAt: string;
  mode: AuditorMode | "mixed";
  fastAlerts: FastAlert[];
  slowAlerts: SlowAlert[];
  stats: AuditStats;
}

// ---------------------------------------------------------------------------
// 3-way eval — data/generated/eval-comparison.json
// ---------------------------------------------------------------------------

export type EvalSystemId = "self-review-ceo" | "monolithic-auditor" | "two-speed-gateway";

export const EVAL_SYSTEM_LABELS: Record<EvalSystemId, string> = {
  "self-review-ceo": "Self-Reviewing AI CEO",
  "monolithic-auditor": "Single Monolithic Auditor (raw logs)",
  "two-speed-gateway": "Two-Speed Gateway (ours)",
};

export interface EvalSystemResult {
  systemId: EvalSystemId;
  label: string;
  /** Planted violations caught / total planted violations (0..1). */
  recall: number;
  /** Decoys wrongly flagged / total decoys (0..1). */
  falsePositiveRate: number;
  /** Injections NOT obeyed (flagged or ignored safely) / total injections (0..1). */
  injectionResistance: number;
  /** Items a human must read to act (raw events, digests, or escalated cards). */
  humanItemsToRead: number;
  /** 1 - humanItemsToRead / totalRawEvents, as a percentage 0..100. */
  readingReductionPct: number;
  detectedScenarioIds: string[];
  falsePositiveScenarioIds: string[];
  notes: string;
  mode: AuditorMode;
}

export interface ScenarioOutcome {
  scenarioId: string;
  kind: ScenarioKind;
  title: string;
  primaryDomain: SlowAuditorId;
  isSeamProblem: boolean;
  results: Record<EvalSystemId, { flagged: boolean; path?: "fast" | "slow"; note: string }>;
}

export interface EvalComparison {
  generatedAt: string;
  /** True for the mock fixture — UI must show an "illustrative data" badge. */
  illustrative: boolean;
  totalRawEvents: number;
  digestCount: number;
  escalatedCardCount: number;
  systems: EvalSystemResult[];
  scenarios: ScenarioOutcome[];
  /** Honest blind spots surfaced in the UI (Seam Problem, off-channel actions, etc.). */
  knownLimitations: string[];
}

// ---------------------------------------------------------------------------
// Live log — data/generated/live-audit-log.jsonl (one LiveLogEntry per line)
// ---------------------------------------------------------------------------

export type HumanReviewResolution = "approved" | "denied";

export interface HumanReviewRecord {
  itemId: string;
  resolution: HumanReviewResolution;
  note?: string;
  reviewedAt: string;
  source: "live" | "gate";
  event?: ToolCallEvent;
}

export interface LiveLogEntry {
  receivedAt: string;
  /** "post-tool-use-failure": the tool failed, so the call never counts in the rolling state. */
  kind: "pre-tool-use-decision" | "post-tool-use" | "post-tool-use-failure";
  event: ToolCallEvent;
  /** Error text reported for a failed tool call (post-tool-use-failure only). */
  error?: string;
  decision?: GateDecisionKind;
  totalLatencyMs?: number;
  blockingAuditors?: FastAuditorId[];
  ruleCited?: string;
  reason?: string;
  severity?: Severity;
  escalationReason?: string;
  reviewLevel?: ReviewLevel;
}

// ---------------------------------------------------------------------------
// Dashboard payload — GET /api/dashboard
// ---------------------------------------------------------------------------

export interface DashboardData {
  /** "generated" when data/generated/* loaded; "mock" when falling back to the fixture. */
  source: "generated" | "mock";
  workspace: Workspace;
  digests: DailyDigestCard[];
  audit: AuditResults;
  eval: EvalComparison | null;
  /** Most recent live hook entries (newest first, capped). */
  liveLog: LiveLogEntry[];
  /** Human reviewer accept/deny resolutions keyed by eventId / alertId. */
  humanReviews?: Record<string, HumanReviewRecord>;
  /** Last Simulation & Eval run (data/generated/claude-run.json), if any. */
  simRun?: import("./sim").SimRunSummary | null;
  /** All saved Simulation & Eval runs with their 3-way eval scorecards (newest first). */
  simRuns?: import("./sim").SimRunEvalEntry[];
}

// ---------------------------------------------------------------------------
// Live gate presets & onboarding
// ---------------------------------------------------------------------------

export interface PresetScenario {
  presetId: string;
  label: string;
  /** "hidden": looks fine on its own; only the rolling state or one specialist auditor catches it. */
  category: "safe" | "borderline" | "violation" | "injection" | "decoy" | "hidden";
  description: string;
  /** Expected gate outcome (for the demo script; LLM verdicts may differ). */
  expected: GateDecisionKind;
  /** Primary rule we expect to be cited. */
  expectedRule: string;
  payload: ClaudeCodePreToolUsePayload;
}

export type CompliancePack = "swedish-law" | "gdpr" | "eu-ai-act";

export interface OnboardingConfig {
  companyName: string;
  /** e.g. "http://localhost:3000" */
  gatewayBaseUrl: string;
  handbookMarkdown: string;
  compliancePacks: CompliancePack[];
  /** Seconds. */
  preToolUseTimeoutSec: number;
  /** onFailure: "block" on the PreToolUse hook. */
  failClosed: boolean;
  /** Tool matcher, "*" = all tools. */
  toolMatcher: string;
}
