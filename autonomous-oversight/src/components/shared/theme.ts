"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

export type ThemeMode = "dark" | "light";

export const DEFAULT_THEME: ThemeMode = "dark";

const KEY = "oversight.theme";
const CHANGE_EVENT = "oversight-theme-change";
let memory: ThemeMode | null = null;

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(CHANGE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(CHANGE_EVENT, cb);
  };
}

function read(): ThemeMode {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === "dark" || v === "light") return v;
  } catch {
    /* fall through */
  }
  if (typeof document !== "undefined") {
    const attr = document.documentElement.dataset.theme;
    if (attr === "dark" || attr === "light") return attr;
  }
  return memory ?? DEFAULT_THEME;
}

export function useTheme(): [ThemeMode, (next: ThemeMode) => void, () => void] {
  const theme = useSyncExternalStore(subscribe, read, () => DEFAULT_THEME);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const set = useCallback((next: ThemeMode) => {
    if (read() === next && document.documentElement.dataset.theme === next) return;
    memory = next;
    applyTheme(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* not persisted; `memory` keeps it for this page view */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  const toggle = useCallback(() => {
    set(read() === "dark" ? "light" : "dark");
  }, [set]);

  return [theme, set, toggle];
}
