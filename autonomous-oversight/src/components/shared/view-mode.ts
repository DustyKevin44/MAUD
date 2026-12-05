"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Two layers, one account (for now): the "team" view is the simple overview for HR, marketing and
 * other non-technical teams; the "tech" view is the full dashboard with every detail.
 * Remembered in localStorage. Team is the default: ease of use first.
 */
export type ViewMode = "team" | "tech";

export const DEFAULT_VIEW_MODE: ViewMode = "team";

/** Where each layer lives. */
export const VIEW_HOME: Record<ViewMode, string> = { team: "/overview", tech: "/dashboard" };

const KEY = "oversight.viewMode";
const CHANGE_EVENT = "oversight-view-mode-change";
let memory: ViewMode | null = null;

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(CHANGE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(CHANGE_EVENT, cb);
  };
}

function read(): ViewMode {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === "team" || v === "tech") return v;
  } catch {
    /* fall through */
  }
  return memory ?? DEFAULT_VIEW_MODE;
}

export function useViewMode(): [ViewMode, (next: ViewMode) => void] {
  const mode = useSyncExternalStore(subscribe, read, () => DEFAULT_VIEW_MODE);
  const set = useCallback((next: ViewMode) => {
    if (read() === next) return;
    memory = next;
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* not persisted; `memory` keeps it for this page view */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [mode, set];
}

/** The layer a path belongs to, when it belongs to one. */
export function modeForPath(pathname: string): ViewMode | null {
  if (pathname === "/overview" || pathname.startsWith("/overview/") || pathname === "/road" || pathname.startsWith("/road/")) return "team";
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/") || pathname === "/technical" || pathname.startsWith("/technical/")) return "tech";
  return null;
}
