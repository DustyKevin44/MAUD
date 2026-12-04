"use client";

import { useCallback, useSyncExternalStore } from "react";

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
