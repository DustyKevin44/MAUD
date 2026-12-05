"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { HumanReviewRecord, LiveLogEntry } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { liveDecisionToVM, liveLogToVM, type AlertVM } from "@/lib/ui/adapters";

/**
 * Live gate decisions made in this browser tab (Demo page), handed to the dashboard via sessionStorage.
 * The server's live log keeps only the decision kind, so this is where the full reasons live.
 */
const KEY = "oversight:live-decisions";
const EVENT = "oversight-live-decisions";
const MAX = 60;
const EMPTY: GateDecision[] = [];

let cacheRaw: string | null = null;
let cacheVal: GateDecision[] = EMPTY;

function isDecision(x: unknown): x is GateDecision {
  if (!x || typeof x !== "object") return false;
  const d = x as Partial<GateDecision>;
  return typeof d.decision === "string" && Array.isArray(d.verdicts) && !!d.toolCall && typeof d.toolCall.eventId === "string" && !!d.stateSnapshot;
}

function read(): GateDecision[] {
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cacheRaw) return cacheVal;
  cacheRaw = raw;
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    cacheVal = Array.isArray(v) ? v.filter(isDecision) : EMPTY;
  } catch {
    cacheVal = EMPTY;
  }
  return cacheVal;
}

export function saveLiveDecision(d: GateDecision) {
  const next = [d, ...read().filter((x) => x.toolCall.eventId !== d.toolCall.eventId)].slice(0, MAX);
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: the dashboard falls back to the server's live log
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Newest first. Empty on the server and during hydration. */
export function useLiveDecisions(): GateDecision[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Live checks, newest first: full decisions from this tab, then the server's live log (decision only), without duplicates. */
export function useLiveChecks(
  liveLog: readonly LiveLogEntry[] | undefined,
  humanReviews?: Record<string, HumanReviewRecord>,
): AlertVM[] {
  const sessionDecisions = useLiveDecisions();
  return useMemo(() => {
    const out: AlertVM[] = sessionDecisions.map((d) => liveDecisionToVM(d, humanReviews));
    const seen = new Set(out.map((a) => a.id));
    for (const e of liveLog ?? []) {
      const vm = liveLogToVM(e, humanReviews);
      if (vm && !seen.has(vm.id)) {
        seen.add(vm.id);
        out.push(vm);
      }
    }
    return out;
  }, [sessionDecisions, liveLog, humanReviews]);
}
