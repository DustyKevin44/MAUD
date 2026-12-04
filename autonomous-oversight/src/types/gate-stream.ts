/**
 * Live trace of one gate run, streamed as NDJSON by POST /api/inspect/stream so the dashboard can show
 * the three auditors working in real time. Additive contract — the hook endpoints don't use it.
 */
import type { RollingStateSnapshot, ToolCallEvent } from "./tool-call";
import type { AuditorMode, AuditorVerdict, FastAuditorId, GateDecision } from "./verdict";

export type TraceTone = "info" | "ok" | "warn" | "block";

/** What one auditor is doing, in order. Deltas are appended by the client. */
export type AuditorTraceEvent =
  | { kind: "start"; mode: AuditorMode; model?: string; text: string }
  | { kind: "step"; text: string; tone?: TraceTone }
  /** Summarized thinking text (Claude only; may never arrive at low effort). */
  | { kind: "thinking"; delta: string }
  /** The JSON verdict as the model writes it. */
  | { kind: "output"; delta: string }
  | { kind: "tool"; name: string; input: unknown }
  | { kind: "verdict"; verdict: AuditorVerdict };

export type AuditorObserver = (event: AuditorTraceEvent) => void;

/** Emitted by runFastGate when an observer is passed. */
export type GateTraceEvent =
  | { type: "state"; stateSnapshot: RollingStateSnapshot; stateComputeMs: number }
  | { type: "auditor"; auditorId: FastAuditorId; event: AuditorTraceEvent };

export type GateObserver = (event: GateTraceEvent) => void;

export type GateStreamPayload =
  | { type: "start"; engine: "llm" | "heuristic"; model: string; toolCall: ToolCallEvent }
  | GateTraceEvent
  | { type: "decision"; decision: GateDecision }
  | { type: "error"; message: string };

/** One NDJSON line. `t` = ms since the server received the request. */
export type GateStreamMessage = GateStreamPayload & { t: number };
