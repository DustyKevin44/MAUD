"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, Hand, LoaderCircle, OctagonX, Play, ShieldCheck, Square, type LucideIcon } from "lucide-react";
import type { GateDecision, GateDecisionKind } from "@/types/verdict";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { useDashboardData } from "@/components/shared/DashboardDataProvider";
import { useAgentReviewLevels, useReviewLevel } from "@/components/shared/settings";
import { saveLiveDecision } from "@/components/oversight/live-checks";
import { generateOverviewEventQueue, type QueuedOverviewEvent } from "@/lib/overview-event-queue";
import { teamName } from "@/lib/ui/adapters";

/**
 * "Play events": 30 example actions, checked by the gate (heuristic, no Claude tokens). There are four lanes;
 * each lane sends its next action after its own random 1–5 s pause, so up to four are checked in parallel.
 * An action drives to the checkpoint, is checked, holds, then leaves. Lives in the product layout so the
 * Overview and the Road view show the same run, and it keeps going when you switch between them.
 */

export const ROAD_LANES = 4;
/** Time for a car to drive from the road's left edge to the checkpoint (slow enough to read the label). */
export const APPROACH_MS = 4000;
/** Shortest time a car is shown as "checking", so the check is visible even when the gate answers instantly. */
const MIN_CHECK_MS = 900;
/**
 * How long a decided car stays at the checkpoint before it leaves. Escalated cars wait for the tow truck
 * (it reverses in and hooks up during this time), then get towed down the road to review.
 */
export const HOLD_MS: Record<GateDecisionKind, number> = { ALLOWED: 1500, ESCALATED: 3800, BLOCKED: 3000 };
const GAP_MIN_MS = 1000;
const GAP_MAX_MS = 5000;

export type RunPhase = "approach" | "checking" | "decided" | "gone";

export interface RunEvent {
  item: QueuedOverviewEvent;
  lane: number;
  phase: RunPhase;
  /** performance.now() when the car entered the road. */
  spawnedAt: number;
  decision?: GateDecision;
  /** performance.now() when the decision came in. */
  decidedAt?: number;
  /** The gate call failed; the car just disappears. */
  failed?: boolean;
}

export interface PlayRun {
  status: "idle" | "running" | "done";
  total: number;
  /** Actions on the road so far, in start order. */
  events: RunEvent[];
  /** performance.now() when the next action starts on any lane (null when all have started). */
  nextSpawnAt: number | null;
}

interface PlayEventsValue {
  run: PlayRun;
  isPlaying: boolean;
  play: () => void;
  stop: () => void;
}

const EMPTY_RUN: PlayRun = { status: "idle", total: 0, events: [], nextSpawnAt: null };

/** Counts for the status box and the road. */
export function summarizeRun(run: PlayRun) {
  let checked = 0;
  let inProgress = 0;
  let last: RunEvent | undefined;
  for (const e of run.events) {
    if (e.decision) {
      checked++;
      if (!last || (e.decidedAt ?? 0) > (last.decidedAt ?? 0)) last = e;
    } else if (!e.failed) inProgress++;
  }
  return { checked, inProgress, last };
}

const PlayEventsContext = createContext<PlayEventsValue | null>(null);

export function PlayEventsProvider({ children }: { children: ReactNode }) {
  const { onDecision } = useDashboardData();
  const [reviewLevel] = useReviewLevel();
  const [agentReviewLevels] = useAgentReviewLevels();
  const [run, setRun] = useState<PlayRun>(EMPTY_RUN);
  const runRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const abortRun = useCallback(() => {
    runRef.current++;
    abortRef.current?.abort();
  }, []);

  useEffect(() => abortRun, [abortRun]);

  const stop = useCallback(() => {
    abortRun();
    setRun((r) => ({ ...r, status: "idle", nextSpawnAt: null }));
  }, [abortRun]);

  const play = useCallback(async () => {
    const runId = ++runRef.current;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const isAlive = () => runRef.current === runId && !ctrl.signal.aborted;
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, ms);
        ctrl.signal.addEventListener(
          "abort",
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });

    const queue = generateOverviewEventQueue(30);
    const patch = (id: string, p: Partial<RunEvent>) =>
      setRun((r) => ({ ...r, events: r.events.map((e) => (e.item.id === id ? { ...e, ...p } : e)) }));
    setRun({ status: "running", total: queue.length, events: [], nextSpawnAt: null });

    /** One action: drive to the checkpoint, get checked, hold, leave. */
    const lifecycle = async (item: QueuedOverviewEvent) => {
      await sleep(APPROACH_MS);
      if (!isAlive()) return;
      patch(item.id, { phase: "checking" });
      const t0 = performance.now();
      let decision: GateDecision | null = null;
      try {
        const res = await fetch("/api/inspect", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ payload: item.payload, forceOffline: true, reviewLevel, agentReviewLevels }),
          signal: ctrl.signal,
        });
        if (res.ok) decision = (await res.json()) as GateDecision;
      } catch {
        // aborted or offline: handled below
      }
      if (!isAlive()) return;
      const wait = MIN_CHECK_MS - (performance.now() - t0);
      if (wait > 0) await sleep(wait);
      if (!isAlive()) return;
      if (!decision) {
        patch(item.id, { phase: "gone", failed: true });
        return;
      }
      saveLiveDecision(decision);
      onDecision(decision);
      patch(item.id, { phase: "decided", decision, decidedAt: performance.now() });
      await sleep(HOLD_MS[decision.decision]);
      if (!isAlive()) return;
      patch(item.id, { phase: "gone" });
    };

    // Each lane: pause 1–5 s (random), send the next action, wait until it has left the checkpoint, repeat.
    let next = 0;
    const laneNextAt: Array<number | null> = Array.from({ length: ROAD_LANES }, () => null);
    const publishNext = () => {
      const pending = laneNextAt.filter((t): t is number => t != null);
      setRun((r) => ({ ...r, nextSpawnAt: pending.length ? Math.min(...pending) : null }));
    };
    const lane = async (l: number) => {
      while (isAlive()) {
        const idx = next++;
        if (idx >= queue.length) break;
        const gap = GAP_MIN_MS + Math.random() * (GAP_MAX_MS - GAP_MIN_MS);
        laneNextAt[l] = performance.now() + gap;
        publishNext();
        await sleep(gap);
        laneNextAt[l] = null;
        if (!isAlive()) return;
        const item = queue[idx];
        setRun((r) => ({ ...r, events: [...r.events, { item, lane: l, phase: "approach", spawnedAt: performance.now() }] }));
        publishNext();
        await lifecycle(item);
      }
    };
    await Promise.all(Array.from({ length: ROAD_LANES }, (_, l) => lane(l)));
    if (isAlive()) setRun((r) => ({ ...r, status: "done", nextSpawnAt: null }));
  }, [reviewLevel, agentReviewLevels, onDecision]);

  const value = useMemo<PlayEventsValue>(
    () => ({ run, isPlaying: run.status === "running", play: () => void play(), stop }),
    [run, play, stop],
  );

  return <PlayEventsContext.Provider value={value}>{children}</PlayEventsContext.Provider>;
}

export function usePlayEvents(): PlayEventsValue {
  const v = useContext(PlayEventsContext);
  if (!v) throw new Error("usePlayEvents() must be used inside <PlayEventsProvider>.");
  return v;
}

// ---------------------------------------------------------------------------
// Compact status square + Play/Stop button (same on the Overview and the Road view)
// ---------------------------------------------------------------------------

const RESULT_SQUARE: Record<GateDecisionKind, { label: string; icon: LucideIcon; cls: string; ink: string }> = {
  ALLOWED: {
    label: "Pass",
    icon: CheckCircle2,
    cls: "border-ok-line bg-ok-bg shadow-[0_0_24px_-6px_rgba(16,185,129,0.3)]",
    ink: "text-ok-ink",
  },
  ESCALATED: {
    label: "Review needed",
    icon: Hand,
    cls: "border-flag-line bg-flag-bg shadow-[0_0_24px_-6px_rgba(245,158,11,0.3)]",
    ink: "text-flag-ink",
  },
  BLOCKED: {
    label: "Declined",
    icon: OctagonX,
    cls: "border-block-line bg-block-bg shadow-[0_0_24px_-6px_rgba(244,63,94,0.3)]",
    ink: "text-block-ink",
  },
};

/** A clock that ticks while `active` (0 until the first tick). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

const SQUARE = "flex h-[84px] min-w-52 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border px-3.5 text-center transition-all duration-200";

function AuditStatusSquare() {
  const { run } = usePlayEvents();
  // Keep ticking for the whole run so the countdown never starts from a stale clock.
  const now = useNow(run.status === "running");
  if (run.status === "idle") return null;

  if (run.status === "done") {
    return (
      <div role="status" aria-live="polite" className={cn(SQUARE, "border-ok-line bg-ok-bg/60")}>
        <div className="flex items-center gap-1.5 text-[14px] font-bold text-ok-ink">
          <ShieldCheck aria-hidden className="size-4 shrink-0" />
          Queue done
        </div>
        <div className="text-[11.5px] font-medium tabular-nums text-ink-2">
          {run.total} / {run.total} checked
        </div>
      </div>
    );
  }

  const { checked, inProgress, last } = summarizeRun(run);
  const nextSec = run.nextSpawnAt != null && now > 0 ? Math.min(Math.ceil(GAP_MAX_MS / 1000), Math.ceil((run.nextSpawnAt - now) / 1000)) : 0;
  const meta = [`${checked}/${run.total}`, inProgress ? `${inProgress} in progress` : null, nextSec > 0 ? `Next in ${nextSec}s` : null]
    .filter(Boolean)
    .join(" · ");

  if (!last?.decision) {
    const first = run.events[0];
    return (
      <div role="status" aria-live="polite" className={cn(SQUARE, "border-accent-line bg-accent-wash shadow-[0_0_24px_-6px_rgba(56,189,248,0.28)]")}>
        <div className="flex items-center gap-1.5 text-[14px] font-bold text-accent">
          <LoaderCircle aria-hidden className="size-4 animate-spin text-accent" />
          <span>Auditing{first ? ` (${teamName(first.item.actor)})` : ""}</span>
        </div>
        <div className="text-[11.5px] font-medium tabular-nums text-ink-2">{meta}</div>
      </div>
    );
  }

  const r = RESULT_SQUARE[last.decision.decision];
  const Icon = r.icon;
  return (
    <div role="status" aria-live="polite" className={cn(SQUARE, r.cls)}>
      <div className={cn("flex items-center gap-1.5 text-[14px] font-bold", r.ink)}>
        <Icon aria-hidden className="size-4 shrink-0" />
        <span>
          {r.label} ({teamName(last.decision.toolCall.actor || last.item.actor)})
        </span>
      </div>
      <div className="text-[11.5px] font-medium tabular-nums text-ink-2">{meta}</div>
    </div>
  );
}

/** The status square and the Play / Stop button. Both pages render this, so they always agree. */
export function PlayEventsControls({ children }: { children?: ReactNode }) {
  const { isPlaying, play, stop } = usePlayEvents();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <AuditStatusSquare />
      <Button variant={isPlaying ? "secondary" : "primary"} icon={isPlaying ? Square : Play} onClick={isPlaying ? stop : play}>
        {isPlaying ? "Stop" : "Play events"}
      </Button>
      {children}
    </div>
  );
}
