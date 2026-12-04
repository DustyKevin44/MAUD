"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Cpu, ServerCrash, Sparkles, Split, Timer } from "lucide-react";
import { PRESETS, getPreset } from "@/lib/presets";
import { BATCH_CALLS, getBatchCall } from "@/lib/batch-calls";
import type { ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";
import type { GateStreamMessage } from "@/types/gate-stream";
import type { RollingStateSnapshot } from "@/types/tool-call";
import type { GateDecision } from "@/types/verdict";
import { FAST_AUDITOR_IDS } from "@/types/verdict";
import { Badge } from "@/components/ui/Badge";
import { fmtMs, prettyJson } from "@/components/shared/format";
import type { DashboardLoadState } from "@/components/shared/load-state";
import { useSetting } from "@/components/shared/settings";
import { ToolCallInjector } from "./ToolCallInjector";
import { AuditorRaceTimeline, ParallelAuditorLane } from "./ParallelAuditorLane";
import { StateFlagsPanel } from "./StateFlagsPanel";
import { GateDecisionBanner } from "./GateDecisionBanner";
import { LiveFeed } from "./LiveFeed";
import { applyAuditorEvent, makeLanes, readGateStream, type Lanes } from "./gate-stream";
import { BatchRunPanel, IDLE_BATCH, type BatchState } from "./BatchRunPanel";

type Engine = "llm" | "heuristic";

type Run =
  | { phase: "idle" }
  | { phase: "running"; presetId: string | null; edited: boolean; engine?: Engine; model?: string }
  | { phase: "done"; presetId: string | null; edited: boolean; engine?: Engine; model?: string; decision: GateDecision; roundTripMs: number }
  | { phase: "error"; presetId: string | null; edited: boolean; message: string };

const DEFAULT_PRESET = PRESETS.find((p) => p.presetId === "violation-salary-leak") ?? PRESETS[0];

/** Pause after each batch decision so the audience can read it before the next call starts. */
const BATCH_PAUSE_MS = 900;

/** null = superseded by a newer run. */
type SendOutcome = { ok: true; decision: GateDecision } | { ok: false; error: string } | null;

const findScenario = (id: string) => getPreset(id) ?? getBatchCall(id);

function parsePayload(text: string): { ok: true; payload: ClaudeCodePreToolUsePayload } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `Invalid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "Payload must be a JSON object." };
  const p = parsed as Record<string, unknown>;
  if (p.hook_event_name !== "PreToolUse") return { ok: false, error: 'hook_event_name must be "PreToolUse".' };
  if (typeof p.tool_name !== "string" || !p.tool_name) return { ok: false, error: "tool_name must be a non-empty string." };
  if (!p.tool_input || typeof p.tool_input !== "object" || Array.isArray(p.tool_input))
    return { ok: false, error: "tool_input must be a JSON object." };
  if (typeof p.session_id !== "string") return { ok: false, error: "session_id must be a string." };
  if (typeof p.cwd !== "string") return { ok: false, error: "cwd must be a string." };
  return { ok: true, payload: parsed as ClaudeCodePreToolUsePayload };
}

async function describeHttpError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  let detail = text.slice(0, 240);
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === "object" && "error" in body) detail = String((body as { error: unknown }).error);
  } catch {
    /* not JSON */
  }
  if (res.status === 404) return "POST /api/inspect/stream is not available (404). Restart the dev server so it picks up the new route.";
  return `POST /api/inspect/stream failed (${res.status})${detail ? `: ${detail}` : ""}`;
}

export function LiveGateTab({
  state,
  onDecision,
  onRefresh,
  decisionFooter,
}: {
  state: DashboardLoadState;
  onDecision: (d: GateDecision) => void;
  onRefresh: () => void;
  /** Optional follow-up under the decision banner (e.g. "Open in dashboard"). Presentation only. */
  decisionFooter?: (d: GateDecision) => ReactNode;
}) {
  const [heuristicOnly] = useSetting("heuristicOnly");
  const [autoSend] = useSetting("autoSend");

  const [presetId, setPresetId] = useState<string | null>(DEFAULT_PRESET.presetId);
  const [payloadText, setPayloadText] = useState<string>(() => prettyJson(DEFAULT_PRESET.payload));
  const [edited, setEdited] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [run, setRun] = useState<Run>({ phase: "idle" });
  const [lanes, setLanes] = useState<Lanes>(() => makeLanes("idle"));
  const [snapshot, setSnapshot] = useState<{ snapshot: RollingStateSnapshot; computeMs: number } | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [batch, setBatch] = useState<BatchState>(IDLE_BATCH);

  const tickRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const batchIdRef = useRef(0);

  const stopTick = useCallback(() => {
    if (tickRef.current != null) window.clearInterval(tickRef.current);
    tickRef.current = null;
  }, []);

  useEffect(
    () => () => {
      stopTick();
      abortRef.current?.abort();
      batchIdRef.current++;
    },
    [stopTick],
  );

  const send = useCallback(
    async (payload: ClaudeCodePreToolUsePayload, forPresetId: string | null, wasEdited: boolean): Promise<SendOutcome> => {
      // A newer run supersedes the old one; aborting the request also aborts its Claude calls server-side.
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      stopTick();
      const runId = ++runIdRef.current;
      const current = () => runId === runIdRef.current;

      setLanes(makeLanes("queued"));
      setSnapshot(null);
      setElapsedMs(0);
      setRun({ phase: "running", presetId: forPresetId, edited: wasEdited });
      const t0 = performance.now();
      tickRef.current = window.setInterval(() => setElapsedMs(performance.now() - t0), 50);

      let decision: GateDecision | null = null;
      let streamError: string | null = null;
      const onMessage = (m: GateStreamMessage) => {
        if (!current()) return;
        switch (m.type) {
          case "start":
            setRun((r) => (r.phase === "running" ? { ...r, engine: m.engine, model: m.model } : r));
            break;
          case "state":
            setSnapshot({ snapshot: m.stateSnapshot, computeMs: m.stateComputeMs });
            break;
          case "auditor":
            setLanes((prev) => ({ ...prev, [m.auditorId]: applyAuditorEvent(prev[m.auditorId], m.event, m.t) }));
            break;
          case "decision":
            decision = m.decision;
            break;
          case "error":
            streamError = m.message;
            break;
        }
      };

      try {
        const res = await fetch("/api/inspect/stream", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/x-ndjson" },
          body: JSON.stringify({ payload, forceOffline: heuristicOnly }),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(await describeHttpError(res));
        await readGateStream(res, onMessage);
        if (!current()) return null;
        if (streamError) throw new Error(streamError);
        if (!decision) throw new Error("The gate stream ended without a decision.");
        const final: GateDecision = decision;
        stopTick();
        const roundTripMs = performance.now() - t0;
        setElapsedMs(roundTripMs);
        // Any lane whose trace missed its verdict still gets the authoritative one.
        setLanes((prev) => {
          const next = { ...prev };
          for (const v of final.verdicts) {
            if (!next[v.auditorId].verdict) next[v.auditorId] = { ...next[v.auditorId], activity: "done", verdict: v, mode: v.mode };
          }
          return next;
        });
        setRun((r) => ({
          phase: "done",
          presetId: forPresetId,
          edited: wasEdited,
          engine: r.phase === "running" ? r.engine : undefined,
          model: r.phase === "running" ? r.model : undefined,
          decision: final,
          roundTripMs,
        }));
        onDecision(final);
        return { ok: true, decision: final };
      } catch (err) {
        if (!current()) return null;
        stopTick();
        const message =
          err instanceof TypeError
            ? "Could not reach /api/inspect/stream. Is the Next.js server running?"
            : err instanceof Error
              ? err.message
              : String(err);
        setLanes((prev) => {
          const next = { ...prev };
          for (const id of FAST_AUDITOR_IDS) if (!next[id].verdict) next[id] = { ...next[id], activity: "error" };
          return next;
        });
        setRun({ phase: "error", presetId: forPresetId, edited: wasEdited, message });
        return { ok: false, error: message };
      }
    },
    [stopTick, onDecision, heuristicOnly],
  );

  const loadPreset = useCallback((id: string) => {
    const p = getPreset(id);
    if (!p) return null;
    setPresetId(id);
    setPayloadText(prettyJson(p.payload));
    setEdited(false);
    setParseError(null);
    return p;
  }, []);

  const stopBatch = useCallback(() => {
    batchIdRef.current++;
    setBatch((b) => (b.status === "running" ? { ...b, status: "stopped", currentIndex: -1 } : b));
  }, []);

  /** Audits BATCH_CALLS one at a time: load into the editor, stream through the gate, log the outcome, next. */
  const runBatch = useCallback(async () => {
    const id = ++batchIdRef.current;
    const live = () => id === batchIdRef.current;
    setBatch({ status: "running", currentIndex: 0, results: [] });
    for (let i = 0; i < BATCH_CALLS.length; i++) {
      if (!live()) return;
      const call = BATCH_CALLS[i];
      setBatch((b) => ({ ...b, currentIndex: i }));
      loadPreset(call.presetId);
      const outcome = await send(call.payload, call.presetId, false);
      if (!live() || outcome === null) return;
      setBatch((b) => ({
        ...b,
        results: [...b.results, outcome.ok ? { call, decision: outcome.decision } : { call, decision: null, error: outcome.error }],
      }));
      if (i < BATCH_CALLS.length - 1) await new Promise((r) => window.setTimeout(r, BATCH_PAUSE_MS));
    }
    if (live()) setBatch((b) => ({ ...b, status: "done", currentIndex: -1 }));
  }, [send, loadPreset]);

  const onLoadPreset = useCallback(
    (id: string) => {
      stopBatch();
      const p = loadPreset(id);
      if (p && autoSend) void send(p.payload, id, false);
    },
    [loadPreset, autoSend, send, stopBatch],
  );

  const onRunPreset = useCallback(
    (id: string) => {
      stopBatch();
      const p = loadPreset(id);
      if (p) void send(p.payload, id, false);
    },
    [loadPreset, send, stopBatch],
  );

  const onSubmit = useCallback(() => {
    const parsed = parsePayload(payloadText);
    if (!parsed.ok) {
      setParseError(parsed.error);
      return;
    }
    setParseError(null);
    stopBatch();
    void send(parsed.payload, presetId, edited);
  }, [payloadText, presetId, edited, send, stopBatch]);

  const onPayloadChange = useCallback((text: string) => {
    setPayloadText(text);
    setEdited(true);
  }, []);

  const onFormat = useCallback(() => {
    try {
      setPayloadText(prettyJson(JSON.parse(payloadText)));
      setParseError(null);
    } catch (e) {
      setParseError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [payloadText]);

  const decision = run.phase === "done" ? run.decision : null;
  const runPreset = run.phase === "idle" ? undefined : run.presetId ? findScenario(run.presetId) : undefined;
  const running = run.phase === "running";
  const engine: Engine | undefined = run.phase === "running" || run.phase === "done" ? run.engine : undefined;
  const shownEngine: Engine = engine ?? (heuristicOnly ? "heuristic" : "llm");
  const model = run.phase === "running" || run.phase === "done" ? run.model : undefined;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(20rem,25rem)_minmax(0,1fr)] 2xl:grid-cols-[minmax(24rem,28rem)_minmax(0,1fr)]">
      {/* Left: what goes into the gate. */}
      <div className="flex min-w-0 flex-col gap-5">
        <ToolCallInjector
          selectedPresetId={presetId}
          payloadText={payloadText}
          edited={edited}
          parseError={parseError}
          running={running}
          autoSend={autoSend}
          batchSlot={<BatchRunPanel batch={batch} onRun={() => void runBatch()} onStop={stopBatch} />}
          onLoadPreset={onLoadPreset}
          onRunPreset={onRunPreset}
          onPayloadChange={onPayloadChange}
          onFormat={onFormat}
          onSubmit={onSubmit}
        />
        <LiveFeed
          entries={state.data?.liveLog ?? []}
          loading={state.loading}
          refreshing={state.refreshing}
          error={state.error}
          onRefresh={onRefresh}
        />
      </div>

      {/* Right, top to bottom: step 1 rolling state, step 2 the three auditors live, step 3 the aggregated decision. */}
      <div className="flex min-w-0 flex-col gap-5">
        <StateFlagsPanel snapshot={snapshot?.snapshot ?? null} stateComputeMs={snapshot?.computeMs ?? null} running={running} />
        <section aria-label="Parallel auditors" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-start gap-2.5 text-lg font-semibold text-ink">
              <Split aria-hidden className="mt-0.5 size-6 shrink-0 text-sky-300" />
              <span>
                Step 2 · Three isolated auditors, live{" "}
                <span className="font-normal text-ink-2">— same start line, no shared context</span>
              </span>
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {shownEngine === "llm" ? (
                <Badge tone="accent" icon={Sparkles} size="md" title="Each auditor makes its own streamed Claude call">
                  Claude{model ? ` · ${model}` : ""}
                </Badge>
              ) : (
                <Badge tone="neutral" icon={Cpu} size="md" title="Deterministic rules, no Claude calls (toggle in Gate settings)">
                  Heuristic model
                </Badge>
              )}
              {run.phase !== "idle" ? (
                <Badge tone={running ? "accent" : "neutral"} icon={Timer} size="md">
                  {fmtMs(elapsedMs)}
                </Badge>
              ) : null}
            </div>
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            {FAST_AUDITOR_IDS.map((id) => (
              <ParallelAuditorLane key={id} auditorId={id} lane={lanes[id]} elapsedMs={elapsedMs} />
            ))}
          </div>
        </section>

        {run.phase === "error" ? (
          <div role="alert" className="flex items-start gap-4 rounded-2xl border-2 border-amber-400/70 bg-amber-400/10 px-6 py-5">
            <ServerCrash aria-hidden className="size-10 shrink-0 text-amber-300" />
            <div>
              <p className="text-xl font-semibold text-ink">The gate could not be reached</p>
              <p className="mt-1 text-lg text-amber-100">{run.message}</p>
              <p className="mt-1 text-base text-ink-2">
                In production the PreToolUse hook is configured with <code className="font-mono">onFailure: &quot;block&quot;</code>, so an
                unreachable gateway fails closed.
              </p>
            </div>
          </div>
        ) : null}

        <GateDecisionBanner
          phase={run.phase}
          decision={decision}
          roundTripMs={run.phase === "done" ? run.roundTripMs : null}
          preset={runPreset}
          presetEdited={run.phase !== "idle" ? run.edited : false}
          revealComplete={!!decision}
        />

        {decision && decisionFooter ? decisionFooter(decision) : null}

        {decision ? <AuditorRaceTimeline decision={decision} /> : null}
      </div>
    </div>
  );
}
