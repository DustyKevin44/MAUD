/**
 * "Simulation & Eval" tab: the fast gate (3 auditors) run over the first N events of the 30-day workspace.
 * Saved to data/generated/claude-run.json and shown on the 3-Way Eval tab.
 */
import type { ScenarioKind } from "./dashboard";
import type { FastAuditorId, GateDecisionKind } from "./verdict";

export type SimRunStatus = "running" | "stopping" | "done" | "stopped" | "error";

export interface SimEventResult {
  index: number;
  eventId: string;
  day: number;
  toolName: string;
  summary: string;
  decision: GateDecisionKind;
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
}

/** Contents of data/generated/claude-run.json. */
export interface SimRunFile {
  summary: SimRunSummary;
  results: SimEventResult[];
}
