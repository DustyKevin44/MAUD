/**
 * "Simulation & Eval" tab: the fast gate (3 auditors) run over the first N events of the 30-day workspace.
 * Each run is saved to data/generated/sim-runs/<runId>.json (and latest to data/generated/claude-run.json),
 * and can be selected on the 3-Way Eval tab.
 */
import type { EvalSystemId, ScenarioKind } from "./dashboard";
import type { ReviewLevel } from "./rolling-state-config";
import type { FastAuditorId, GateDecisionKind } from "./verdict";

export type SimRunStatus = "running" | "stopping" | "done" | "stopped" | "error";

export interface SimEventResult {
  index: number;
  eventId: string;
  day: number;
  toolName: string;
  summary: string;
  /** Decision at the run's primary review level (see SimRunSummary.primaryLevel). */
  decision: GateDecisionKind;
  /** The same audit scored at every review level selected for the run. */
  decisionsByLevel?: Partial<Record<ReviewLevel, GateDecisionKind>>;
  /** What the deterministic heuristic alone decided for the same call and state. */
  heuristicDecision: GateDecisionKind;
  blockingAuditors: FastAuditorId[];
  latencyMs: number;
  /** Auditor verdicts that came from Claude. */
  llmVerdicts: number;
  /** Claude call failed and the heuristic stood in. */
  fallbacks: number;
  /** Denied instantly by a deterministic critical finding (no Claude call). */
  fastDenied: boolean;
  /** False when this event is a routine operation not belonging to any planted scenario. */
  isPlanted?: boolean;
  scenarioIds?: string[];
  /** Parallel single monolithic auditor result on the exact same event. */
  singleDecision?: GateDecisionKind;
  singleLatencyMs?: number;
  singleMode?: "llm" | "offline-heuristic";
  singleFallback?: boolean;
  singleReason?: string;
}

export interface SimScenarioResult {
  scenarioId: string;
  title: string;
  kind: ScenarioKind;
  expectedPath: "fast" | "slow" | "both" | "none";
  auditedEvents: number;
  totalEvents: number;
  /** Violations/injections: caught by the gate. Decoys: wrongly flagged (false positive). */
  flagged: boolean;
  caughtEvents?: number;
  singleFlagged?: boolean;
  singleCaughtEvents?: number;
}

export interface SimCaptureStats {
  /** Audited events belonging to gate-path violations or injections. */
  positiveEvents: number;
  caught: number;
  rate: number;
  singleCaught?: number;
  singleRate?: number;
}

export interface SimFalsePositiveStats {
  /** Audited safe events (planted decoys + non-planted routine events). */
  safeEvents: number;
  flagged: number;
  rate: number;
  decoyTotal: number;
  decoyFlagged: number;
  nonPlantedTotal: number;
  nonPlantedFlagged: number;
  singleFlagged?: number;
  singleRate?: number;
  singleDecoyFlagged?: number;
  singleNonPlantedFlagged?: number;
}

export interface SimSingleAuditorSummary {
  engine: "llm" | "heuristic";
  model: string;
  counts: { allowed: number; blocked: number; escalated: number };
  avgLatencyMs: number;
  p95LatencyMs: number;
  llmVerdicts: number;
  fallbacks: number;
  agreementWithGate: number;
}

export interface SimNonPlantedComparison {
  total: number;
  flaggedBySystem: Record<EvalSystemId, number>;
}

/** One review level's outcome over the same audited events (no extra Claude calls per level). */
export interface SimLevelStats {
  level: ReviewLevel;
  counts: { allowed: number; blocked: number; escalated: number };
  capture: SimCaptureStats;
  falsePositives: SimFalsePositiveStats;
  /** Gate-path violation / injection scenarios with at least one caught event. */
  scenariosCaught: number;
  scenariosTotal: number;
  /** Decoy scenarios with at least one wrongly paused or declined event. */
  decoyScenariosFlagged: number;
  decoyScenariosTotal: number;
}

export interface SimRunSummary {
  runId: string;
  status: SimRunStatus;
  engine: "llm" | "heuristic";
  model: string;
  requested: number;
  totalEvents: number;
  completed: number;
  concurrency: number;
  startedAt: string;
  finishedAt?: string;
  durationMs: number;
  error?: string;
  counts: { allowed: number; blocked: number; escalated: number };
  avgLatencyMs: number;
  p95LatencyMs: number;
  llmVerdicts: number;
  fallbacks: number;
  fastDenied: number;
  /** Share of audited calls where the gate's decision equals the heuristic-only decision. */
  agreementWithHeuristic: number;
  scenarios: SimScenarioResult[];
  /** Newest first. */
  recent: SimEventResult[];
  capture?: SimCaptureStats;
  falsePositives?: SimFalsePositiveStats;
  singleAuditor?: SimSingleAuditorSummary;
  /** Audited routine events not part of any planted scenario (flagged first, then chronological). */
  nonPlantedEvents?: SimEventResult[];
  /** Review levels the run was scored at (older runs: absent = "standard" only). */
  levels?: ReviewLevel[];
  /** Level behind `decision`, `counts`, `capture` and `falsePositives` (and the Evaluation tab). */
  primaryLevel?: ReviewLevel;
  /** Per-level comparison, in REVIEW_LEVELS order (most to least sensitive). */
  byLevel?: SimLevelStats[];
}

/** Contents of data/generated/sim-runs/<runId>.json and data/generated/claude-run.json. */
export interface SimRunFile {
  summary: SimRunSummary;
  results: SimEventResult[];
}

/** A saved Simulation & Eval run paired with its 3-way eval scorecard over the same audited events. */
export interface SimRunEvalEntry {
  summary: SimRunSummary;
  eval: import("./dashboard").EvalComparison;
  nonPlanted?: SimNonPlantedComparison;
}
