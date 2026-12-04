/**
 * Simulation & Eval tab: runs the fast gate (3 auditors, Claude unless the heuristic model is chosen) over the
 * first N events of the 30-day workspace, in the dashboard server process.
 *
 * Latency: the rolling state depends on event order, so phase 1 replays the events sequentially through the
 * deterministic gate (sub-ms per event) to get each event's snapshot. Phase 2 then audits the events with
 * Claude in parallel (CONCURRENCY at a time) against those snapshots. As in `npm run audit`, an event's
 * outcome in the replayed state comes from the deterministic gate.
 *
 * Stop: no new events start; in-flight ones finish and are kept. Results are saved every few events and at
 * the end to data/generated/claude-run.json (shown on the 3-Way Eval tab).
 */
import { randomUUID } from "node:crypto";
import { FAST_MODEL, createLimiter, llmAvailable } from "@/lib/anthropic";
import { runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import { GENERATED_FILES, loadGeneratedWorkspace, writeGeneratedJson } from "@/lib/data-loader";
import { createRollingStateEngine } from "@/lib/state/rolling-state";
import type { PlantedScenario } from "@/types/dashboard";
import type { SimEventResult, SimRunFile, SimRunSummary, SimScenarioResult } from "@/types/sim";
import type { RollingStateSnapshot, ToolCallEvent } from "@/types/tool-call";
import type { GateDecision, GateDecisionKind } from "@/types/verdict";

const CONCURRENCY = 5;
const SAVE_EVERY = 20;

interface Job {
  summary: SimRunSummary;
  results: SimEventResult[];
  scenarios: PlantedScenario[];
  stopRequested: boolean;
}

const g = globalThis as typeof globalThis & { __oversightSimJob?: Job };

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

function scoreScenarios(scenarios: PlantedScenario[], results: SimEventResult[]): SimScenarioResult[] {
  const byId = new Map(results.map((r) => [r.eventId, r]));
  return scenarios.map((s) => {
    const audited = s.eventIds.map((id) => byId.get(id)).filter((r): r is SimEventResult => !!r);
    return {
      scenarioId: s.scenarioId,
      title: s.title,
      kind: s.kind,
      expectedPath: s.expectedPath,
      auditedEvents: audited.length,
      totalEvents: s.eventIds.length,
      flagged: audited.some((r) => r.decision !== "ALLOWED"),
    };
  });
}

function refresh(job: Job): void {
  const r = job.results;
  const latencies = r.map((x) => x.latencyMs);
  const s = job.summary;
  s.completed = r.length;
  s.durationMs = Date.now() - Date.parse(s.startedAt);
  s.counts = {
    allowed: r.filter((x) => x.decision === "ALLOWED").length,
    blocked: r.filter((x) => x.decision === "BLOCKED").length,
    escalated: r.filter((x) => x.decision === "ESCALATED").length,
  };
  s.avgLatencyMs = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  s.p95LatencyMs = Math.round(percentile(latencies, 95));
  s.llmVerdicts = r.reduce((n, x) => n + x.llmVerdicts, 0);
  s.fallbacks = r.reduce((n, x) => n + x.fallbacks, 0);
  s.fastDenied = r.filter((x) => x.fastDenied).length;
  s.agreementWithHeuristic = r.length ? r.filter((x) => x.decision === x.heuristicDecision).length / r.length : 0;
  s.scenarios = scoreScenarios(job.scenarios, r);
  s.recent = [...r].sort((a, b) => b.index - a.index).slice(0, 12);
}

function save(job: Job): void {
  refresh(job);
  const file: SimRunFile = { summary: job.summary, results: [...job.results].sort((a, b) => a.index - b.index) };
  try {
    writeGeneratedJson("simRun", file);
  } catch (err) {
    console.warn("[sim] could not save", GENERATED_FILES.simRun, err);
  }
}

function toResult(index: number, event: ToolCallEvent, d: GateDecision, heuristicDecision: GateDecisionKind): SimEventResult {
  return {
    index,
    eventId: event.eventId,
    day: event.day,
    toolName: event.toolName,
    summary: event.summary,
    decision: d.decision,
    heuristicDecision,
    blockingAuditors: d.blockingAuditors,
    latencyMs: d.totalLatencyMs,
    llmVerdicts: d.verdicts.filter((v) => v.mode === "llm").length,
    fallbacks: d.verdicts.filter((v) => v.mode === "offline-heuristic" && !!v.error).length,
    fastDenied: d.verdicts.some((v) => v.reason.startsWith("Deterministic fast-deny")),
  };
}

async function execute(job: Job, events: ToolCallEvent[], workspace: NonNullable<ReturnType<typeof loadGeneratedWorkspace>>, useLlm: boolean) {
  // Phase 1: deterministic replay in order -> snapshot + heuristic decision per event.
  const engine = createRollingStateEngine({ employees: workspace.employees, vendors: workspace.vendors, inventory: workspace.inventory });
  const prepared: Array<{ event: ToolCallEvent; snapshot: RollingStateSnapshot; heuristic: GateDecision }> = [];
  for (const raw of events) {
    const event: ToolCallEvent = { ...raw, outcome: "executed" };
    const heuristic = await runFastGate(event, { engine, forceOffline: true });
    prepared.push({ event, snapshot: heuristic.stateSnapshot, heuristic });
    engine.ingest({ ...event, outcome: heuristic.decision === "ALLOWED" ? "executed" : heuristic.decision === "BLOCKED" ? "blocked" : "escalated" });
  }

  // Phase 2: the auditors, in parallel against the precomputed snapshots.
  const limit = createLimiter(useLlm ? CONCURRENCY : 1);
  await Promise.all(
    prepared.map((p, index) =>
      limit(async () => {
        if (job.stopRequested) return;
        const d = useLlm ? await runFastGate(p.event, { snapshot: p.snapshot }) : p.heuristic;
        job.results.push(toResult(index, p.event, d, p.heuristic.decision));
        if (job.results.length % SAVE_EVERY === 0) save(job);
        else refresh(job);
      }),
    ),
  );
}

export function getSimRun(): SimRunSummary | null {
  const job = g.__oversightSimJob;
  if (!job) return null;
  if (job.summary.status === "running" || job.summary.status === "stopping") refresh(job);
  return job.summary;
}

export function simRunActive(): boolean {
  const s = g.__oversightSimJob?.summary.status;
  return s === "running" || s === "stopping";
}

/** Starts a run in the background. Throws if one is active or the workspace is missing. */
export function startSimRun(requested: number, opts: { heuristic: boolean }): SimRunSummary {
  if (simRunActive()) throw new Error("A run is already in progress; stop it first.");
  const workspace = loadGeneratedWorkspace();
  if (!workspace) throw new Error("data/generated/workspace-30d.json not found. Run `npm run generate` first.");
  const n = Math.max(1, Math.min(workspace.events.length, Math.floor(requested)));
  const useLlm = !opts.heuristic && llmAvailable();
  const job: Job = {
    stopRequested: false,
    results: [],
    scenarios: workspace.scenarios,
    summary: {
      runId: `sim-${randomUUID().slice(0, 8)}`,
      status: "running",
      engine: useLlm ? "llm" : "heuristic",
      model: FAST_MODEL,
      requested: n,
      totalEvents: workspace.events.length,
      completed: 0,
      concurrency: useLlm ? CONCURRENCY : 1,
      startedAt: new Date().toISOString(),
      durationMs: 0,
      counts: { allowed: 0, blocked: 0, escalated: 0 },
      avgLatencyMs: 0,
      p95LatencyMs: 0,
      llmVerdicts: 0,
      fallbacks: 0,
      fastDenied: 0,
      agreementWithHeuristic: 0,
      scenarios: [],
      recent: [],
    },
  };
  g.__oversightSimJob = job;

  void execute(job, workspace.events.slice(0, n), workspace, useLlm)
    .then(() => {
      job.summary.status = job.stopRequested ? "stopped" : "done";
    })
    .catch((err: unknown) => {
      job.summary.status = "error";
      job.summary.error = err instanceof Error ? err.message : String(err);
      console.error("[sim] run failed:", err);
    })
    .finally(() => {
      job.summary.finishedAt = new Date().toISOString();
      save(job);
    });

  return job.summary;
}

/** No new events start; the ones in flight finish and are kept. */
export function stopSimRun(): SimRunSummary | null {
  const job = g.__oversightSimJob;
  if (!job || !simRunActive()) return job?.summary ?? null;
  job.stopRequested = true;
  job.summary.status = "stopping";
  return job.summary;
}
