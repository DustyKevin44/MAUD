/**
 * Client side of POST /api/inspect/stream: NDJSON reader + per-auditor trace reducer.
 */
import type { AuditorTraceEvent, GateStreamMessage, TraceTone } from "@/types/gate-stream";
import { FAST_AUDITOR_IDS, type AuditorMode, type AuditorVerdict, type FastAuditorId } from "@/types/verdict";

/** `t` = ms since the server received the request. */
export type TraceItem =
  | { kind: "step"; text: string; tone: TraceTone; t: number }
  | { kind: "thinking"; text: string; t: number }
  | { kind: "output"; text: string; t: number }
  | { kind: "tool"; name: string; input: unknown; t: number };

export type LaneActivity = "idle" | "queued" | "reviewing" | "thinking" | "looking-up" | "writing" | "done" | "error";

export interface LaneTrace {
  activity: LaneActivity;
  mode?: AuditorMode;
  model?: string;
  items: TraceItem[];
  verdict?: AuditorVerdict;
}

export type Lanes = Record<FastAuditorId, LaneTrace>;

export function makeLanes(activity: LaneActivity): Lanes {
  return Object.fromEntries(FAST_AUDITOR_IDS.map((id) => [id, { activity, items: [] }])) as unknown as Lanes;
}

/** Consecutive deltas of the same kind grow one item instead of adding new ones. */
function appendDelta(items: TraceItem[], kind: "thinking" | "output", delta: string, t: number): TraceItem[] {
  const last = items[items.length - 1];
  if (last && last.kind === kind) return [...items.slice(0, -1), { ...last, text: last.text + delta }];
  return [...items, { kind, text: delta, t }];
}

export function applyAuditorEvent(lane: LaneTrace, e: AuditorTraceEvent, t: number): LaneTrace {
  switch (e.kind) {
    case "start":
      return { ...lane, activity: "reviewing", mode: e.mode, model: e.model, items: [...lane.items, { kind: "step", text: e.text, tone: "info", t }] };
    case "step":
      return {
        ...lane,
        activity: lane.activity === "looking-up" ? "reviewing" : lane.activity,
        items: [...lane.items, { kind: "step", text: e.text, tone: e.tone ?? "info", t }],
      };
    case "thinking":
      return { ...lane, activity: "thinking", items: appendDelta(lane.items, "thinking", e.delta, t) };
    case "output":
      return { ...lane, activity: "writing", items: appendDelta(lane.items, "output", e.delta, t) };
    case "tool":
      return { ...lane, activity: "looking-up", items: [...lane.items, { kind: "tool", name: e.name, input: e.input, t }] };
    case "verdict":
      return { ...lane, activity: "done", verdict: e.verdict, mode: e.verdict.mode, model: e.verdict.model ?? lane.model };
  }
}

/** Reads the NDJSON body line by line, calling onMessage as each line arrives. */
export async function readGateStream(res: Response, onMessage: (m: GateStreamMessage) => void): Promise<void> {
  if (!res.body) throw new Error("The streaming response has no body.");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let nl = buffer.indexOf("\n");
    while (nl >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) onMessage(JSON.parse(line) as GateStreamMessage);
      nl = buffer.indexOf("\n");
    }
  }
  if (buffer.trim()) onMessage(JSON.parse(buffer) as GateStreamMessage);
}
