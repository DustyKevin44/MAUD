"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ServerCrash, Split } from "lucide-react";
import { PRESETS, getPreset } from "@/lib/presets";
import type { ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";
import type { FastAuditorId, GateDecision } from "@/types/verdict";
import { FAST_AUDITOR_IDS } from "@/types/verdict";
import { prettyJson } from "@/components/shared/format";
import type { DashboardLoadState } from "@/components/shared/load-state";
import { ToolCallInjector } from "./ToolCallInjector";
import { AuditorRaceTimeline, ParallelAuditorLane, type LaneState } from "./ParallelAuditorLane";
import { StateFlagsPanel } from "./StateFlagsPanel";
import { GateDecisionBanner } from "./GateDecisionBanner";
import { LiveFeed } from "./LiveFeed";

type Run =
  | { phase: "idle" }
  | { phase: "running"; presetId: string | null; edited: boolean }
  | { phase: "done"; presetId: string | null; edited: boolean; decision: GateDecision; roundTripMs: number }
  | { phase: "error"; presetId: string | null; edited: boolean; message: string };

/** Delay before the first lane reveals, then the gap between lanes (finish order). */
const REVEAL_LEAD_MS = 200;
const REVEAL_STEP_MS = 420;

const DEFAULT_PRESET = PRESETS.find((p) => p.presetId === "violation-salary-leak") ?? PRESETS[0];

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

function isGateDecision(x: unknown): x is GateDecision {
  if (!x || typeof x !== "object") return false;
  const d = x as Partial<GateDecision>;
  return (
    (d.decision === "BLOCKED" || d.decision === "ESCALATED" || d.decision === "ALLOWED") &&
    Array.isArray(d.verdicts) &&
    typeof d.hookResponse === "object" &&
    d.hookResponse !== null
  );
}

function describeInspectError(status: number, body: unknown, text: string): string {
  const detail =
    body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error) : text.slice(0, 240);
  if (status === 404) return "POST /api/inspect is not available yet (404) — the gateway route may still be under construction.";
  return `POST /api/inspect failed (${status})${detail ? `: ${detail}` : ""}`;
}

export function LiveGateTab({
  state,
  onDecision,
  onRefresh,
}: {
  state: DashboardLoadState;
  onDecision: (d: GateDecision) => void;
  onRefresh: () => void;
}) {
  const [presetId, setPresetId] = useState<string | null>(DEFAULT_PRESET.presetId);
  const [payloadText, setPayloadText] = useState<string>(() => prettyJson(DEFAULT_PRESET.payload));
  const [edited, setEdited] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [run, setRun] = useState<Run>({ phase: "idle" });
  const [elapsedMs, setElapsedMs] = useState(0);
  const [revealed, setRevealed] = useState<FastAuditorId[]>([]);

  const tickRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const runIdRef = useRef(0);

  const stopTick = useCallback(() => {
    if (tickRef.current != null) window.clearInterval(tickRef.current);
    tickRef.current = null;
  }, []);

  const clearTimers = useCallback(() => {
    stopTick();
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
  }, [stopTick]);

  useEffect(() => clearTimers, [clearTimers]);

  const loadPreset = useCallback((id: string) => {
    const p = getPreset(id);
    if (!p) return null;
    setPresetId(id);
    setPayloadText(prettyJson(p.payload));
    setEdited(false);
    setParseError(null);
    return p;
  }, []);

  const send = useCallback(
    async (payload: ClaudeCodePreToolUsePayload, forPresetId: string | null, wasEdited: boolean) => {
      clearTimers();
      const runId = ++runIdRef.current;
      setRevealed([]);
      setElapsedMs(0);
      setRun({ phase: "running", presetId: forPresetId, edited: wasEdited });

      const t0 = performance.now();
      tickRef.current = window.setInterval(() => setElapsedMs(performance.now() - t0), 41);

      try {
        const res = await fetch("/api/inspect", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify(payload),
        });
        const text = await res.text();
        let body: unknown = null;
        try {
          body = text ? JSON.parse(text) : null;
        } catch {
          body = null;
        }
        if (runId !== runIdRef.current) return; // superseded by a newer run
        const roundTripMs = performance.now() - t0;
        stopTick();
        setElapsedMs(roundTripMs);
        if (!res.ok) throw new Error(describeInspectError(res.status, body, text));
        if (!isGateDecision(body)) throw new Error("POST /api/inspect returned an unexpected payload (not a GateDecision).");
        const decision = body;

        setRun({ phase: "done", presetId: forPresetId, edited: wasEdited, decision, roundTripMs });
        // Reveal lanes in finish order (fastest first) to show they raced in parallel.
        const order = [...decision.verdicts].sort((a, b) => a.latencyMs - b.latencyMs).map((v) => v.auditorId);
        order.forEach((id, i) => {
          const t = window.setTimeout(() => setRevealed((prev) => (prev.includes(id) ? prev : [...prev, id])), REVEAL_LEAD_MS + i * REVEAL_STEP_MS);
          timersRef.current.push(t);
        });
        onDecision(decision);
      } catch (err) {
        if (runId !== runIdRef.current) return;
        stopTick();
        const message =
          err instanceof TypeError
            ? "Could not reach /api/inspect — is the Next.js server running?"
            : err instanceof Error
              ? err.message
              : String(err);
        setRun({ phase: "error", presetId: forPresetId, edited: wasEdited, message });
      }
    },
    [clearTimers, stopTick, onDecision],
  );

  const onSubmit = useCallback(() => {
    const parsed = parsePayload(payloadText);
    if (!parsed.ok) {
      setParseError(parsed.error);
      return;
    }
    setParseError(null);
    void send(parsed.payload, presetId, edited);
  }, [payloadText, presetId, edited, send]);

  const onRunPreset = useCallback(
    (id: string) => {
      const p = loadPreset(id);
      if (p) void send(p.payload, id, false);
    },
    [loadPreset, send],
  );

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
  const revealComplete = !!decision && FAST_AUDITOR_IDS.every((id) => revealed.includes(id) || !decision.verdicts.some((v) => v.auditorId === id));
  const runPreset = run.phase === "idle" ? undefined : run.presetId ? getPreset(run.presetId) : undefined;

  function laneState(id: FastAuditorId): LaneState {
    if (run.phase === "idle") return "idle";
    if (run.phase === "running") return "running";
    if (run.phase === "error") return "error";
    if (revealed.includes(id)) return "revealed";
    return "pending";
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(22rem,26rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        <ToolCallInjector
          selectedPresetId={presetId}
          payloadText={payloadText}
          edited={edited}
          parseError={parseError}
          running={run.phase === "running"}
          onLoadPreset={(id) => void loadPreset(id)}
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

      <div className="flex min-w-0 flex-col gap-5">
        <StateFlagsPanel
          snapshot={decision?.stateSnapshot ?? null}
          stateComputeMs={decision ? (decision.stateComputeMs ?? decision.stateSnapshot?.computeMs ?? null) : null}
          running={run.phase === "running"}
        />

        <section aria-label="Parallel auditors">
          <h3 className="mb-3 flex items-center gap-2.5 text-lg font-semibold text-ink">
            <Split aria-hidden className="size-6 text-sky-300" />
            Step 2 · Three auditors race in parallel
            <span className="font-normal text-ink-2">— isolated context, revealed in finish order</span>
          </h3>
          <div className="grid gap-4 lg:grid-cols-3">
            {FAST_AUDITOR_IDS.map((id) => (
              <ParallelAuditorLane
                key={id}
                auditorId={id}
                state={laneState(id)}
                verdict={decision?.verdicts.find((v) => v.auditorId === id)}
                elapsedMs={elapsedMs}
              />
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

        {decision && revealComplete ? <AuditorRaceTimeline decision={decision} /> : null}

        <GateDecisionBanner
          phase={run.phase}
          decision={decision}
          roundTripMs={run.phase === "done" ? run.roundTripMs : null}
          preset={runPreset}
          presetEdited={run.phase !== "idle" ? run.edited : false}
          revealComplete={revealComplete}
        />
      </div>
    </div>
  );
}
