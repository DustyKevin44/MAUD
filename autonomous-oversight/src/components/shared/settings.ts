"use client";

import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_REVIEW_LEVEL, isValidReviewLevel, sanitizeAgentReviewLevels } from "@/lib/state/review-policy";
import type { AgentReviewLevels, ReviewLevel } from "@/types/rolling-state-config";

/**
 * Dashboard settings persisted in localStorage and shared across components (footer toggles, live gate).
 * useSyncExternalStore renders the default on the server and the stored value after hydration.
 */
export type SettingKey = "heuristicOnly" | "autoSend" | "deepDive";

const DEFAULTS: Record<SettingKey, boolean> = {
  /** Off = Claude auditors (with automatic heuristic fallback on errors); on = heuristic model only. */
  heuristicOnly: false,
  /** Loading a preset into the payload editor sends it through the gate immediately. */
  autoSend: true,
  /** Expand each auditor's reasoning and verdict JSON in the live trace (collapsed by default). */
  deepDive: false,
};

const CHANGE_EVENT = "oversight-settings-change";
const storageKey = (k: SettingKey) => `oversight.${k}`;

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(CHANGE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(CHANGE_EVENT, cb);
  };
}

/** Fallback when localStorage is unavailable (private mode): the toggle works but doesn't persist. */
const memory = new Map<SettingKey, boolean>();

function read(k: SettingKey): boolean {
  try {
    const v = window.localStorage.getItem(storageKey(k));
    if (v !== null) return v === "1";
  } catch {
    /* fall through */
  }
  return memory.get(k) ?? DEFAULTS[k];
}

export function useSetting(k: SettingKey): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(k),
    () => DEFAULTS[k],
  );
  const set = useCallback(
    (next: boolean) => {
      memory.set(k, next);
      try {
        window.localStorage.setItem(storageKey(k), next ? "1" : "0");
      } catch {
        /* not persisted; `memory` keeps it for this page view */
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [k],
  );
  return [value, set];
}

const REVIEW_LEVEL_KEY = "oversight.reviewLevel";
const REVIEW_LEVEL_EVENT = "oversight-review-level-change";
let reviewLevelMem: ReviewLevel = DEFAULT_REVIEW_LEVEL;

function subscribeReviewLevel(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(REVIEW_LEVEL_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(REVIEW_LEVEL_EVENT, cb);
  };
}

function readReviewLevel(): ReviewLevel {
  try {
    const v = window.localStorage.getItem(REVIEW_LEVEL_KEY);
    if (isValidReviewLevel(v)) return v;
  } catch {
    /* fall through */
  }
  return reviewLevelMem;
}

export function setStoredReviewLevel(next: ReviewLevel): void {
  reviewLevelMem = next;
  try {
    window.localStorage.setItem(REVIEW_LEVEL_KEY, next);
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REVIEW_LEVEL_EVENT));
}

export function useReviewLevel(): [ReviewLevel, (next: ReviewLevel) => void] {
  const value = useSyncExternalStore(
    subscribeReviewLevel,
    readReviewLevel,
    () => DEFAULT_REVIEW_LEVEL,
  );
  const set = useCallback((next: ReviewLevel) => {
    setStoredReviewLevel(next);
  }, []);
  return [value, set];
}

const AGENT_LEVELS_KEY = "oversight.agentReviewLevels";
const AGENT_LEVELS_EVENT = "oversight-agent-review-levels-change";
const EMPTY_AGENT_LEVELS: AgentReviewLevels = {};
let agentLevelsMemRaw = "{}";
let agentLevelsMemObj: AgentReviewLevels = EMPTY_AGENT_LEVELS;

function subscribeAgentReviewLevels(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(AGENT_LEVELS_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(AGENT_LEVELS_EVENT, cb);
  };
}

function readAgentReviewLevels(): AgentReviewLevels {
  try {
    const raw = window.localStorage.getItem(AGENT_LEVELS_KEY);
    if (raw) {
      if (raw === agentLevelsMemRaw) return agentLevelsMemObj;
      const sanitized = sanitizeAgentReviewLevels(JSON.parse(raw));
      agentLevelsMemRaw = raw;
      agentLevelsMemObj = Object.keys(sanitized).length ? sanitized : EMPTY_AGENT_LEVELS;
      return agentLevelsMemObj;
    }
  } catch {
    /* fall through */
  }
  return agentLevelsMemObj;
}

export function setStoredAgentReviewLevels(next: AgentReviewLevels): void {
  const sanitized = sanitizeAgentReviewLevels(next);
  const serialized = JSON.stringify(sanitized);
  agentLevelsMemRaw = serialized;
  agentLevelsMemObj = Object.keys(sanitized).length ? sanitized : EMPTY_AGENT_LEVELS;
  try {
    window.localStorage.setItem(AGENT_LEVELS_KEY, serialized);
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AGENT_LEVELS_EVENT));
}

let lastLocalSensitivityWriteMs = 0;

/**
 * Apply server-side account sensitivity settings to client stores unless the user
 * just changed them locally within the last 3 seconds (guards against in-flight GET races).
 */
export function hydrateAccountSensitivity(config?: {
  reviewLevel?: unknown;
  agentReviewLevels?: unknown;
}): void {
  if (Date.now() - lastLocalSensitivityWriteMs < 3000) return;
  if (isValidReviewLevel(config?.reviewLevel)) {
    setStoredReviewLevel(config.reviewLevel);
  }
  if (config && "agentReviewLevels" in config) {
    setStoredAgentReviewLevels(sanitizeAgentReviewLevels(config.agentReviewLevels));
  }
}

/**
 * Update client stores immediately and persist global + per-agent sensitivity
 * at the account level with `keepalive: true` so fast navigation doesn't drop it.
 */
export async function persistAccountSensitivity(
  reviewLevel: ReviewLevel,
  agentReviewLevels: AgentReviewLevels,
): Promise<void> {
  lastLocalSensitivityWriteMs = Date.now();
  setStoredReviewLevel(reviewLevel);
  setStoredAgentReviewLevels(agentReviewLevels);
  try {
    await fetch("/api/onboarding", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        action: "set-review-level",
        reviewLevel,
        agentReviewLevels,
      }),
    });
  } catch {
    /* keep optimistic client state if offline */
  }
}

export function useAgentReviewLevels(): [AgentReviewLevels, (next: AgentReviewLevels) => void] {
  const value = useSyncExternalStore(
    subscribeAgentReviewLevels,
    readAgentReviewLevels,
    () => EMPTY_AGENT_LEVELS,
  );
  const set = useCallback((next: AgentReviewLevels) => {
    setStoredAgentReviewLevels(next);
  }, []);
  return [value, set];
}
