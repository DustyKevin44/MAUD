"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DashboardData } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import type { DashboardLoadState } from "./load-state";

/**
 * One GET /api/dashboard shared by every product page. The fetch, validation, change-signature and
 * error handling below moved here unchanged from Dashboard.tsx so the pages can share them.
 */

export const LIVE_POLL_MS = 10_000;

/** Cheap change-signature so polling doesn't re-render 1,200 events for nothing. */
function signature(d: DashboardData): string {
  const ll = d.liveLog ?? [];
  const sr = d.simRuns ?? [];
  const hr = Object.values(d.humanReviews ?? {});
  const hrSig = hr.map((r) => `${r.itemId}:${r.resolution}:${r.reviewedAt}`).sort().join(",");
  return [
    d.source,
    d.workspace?.meta?.generatedAt,
    d.workspace?.events?.length,
    d.digests?.length,
    d.audit?.generatedAt,
    d.eval?.generatedAt ?? "no-eval",
    ll.length,
    ll[0]?.receivedAt ?? "",
    hr.length,
    hrSig,
    sr.length,
    sr.map((r) => `${r.summary.runId}:${r.summary.status}:${r.summary.completed}:${r.summary.finishedAt ?? ""}`).join(","),
  ].join("|");
}

function isDashboardData(x: unknown): x is DashboardData {
  if (!x || typeof x !== "object") return false;
  const d = x as Partial<DashboardData>;
  return (
    (d.source === "mock" || d.source === "generated") &&
    !!d.workspace &&
    Array.isArray(d.workspace.events) &&
    Array.isArray(d.digests) &&
    !!d.audit
  );
}

async function describeHttpError(res: Response): Promise<string> {
  let detail = "";
  try {
    const body: unknown = await res.json();
    if (body && typeof body === "object" && "error" in body) detail = String((body as { error: unknown }).error);
  } catch {
    // non-JSON error body
  }
  if (res.status === 404) return "GET /api/dashboard is not available yet (404). The API route may still be under construction.";
  return `GET /api/dashboard failed (${res.status}${res.statusText ? ` ${res.statusText}` : ""})${detail ? `: ${detail}` : ""}`;
}

type LoadResult = { ok: true; data: DashboardData } | { ok: false; error: string };

/** Pure fetch + validation; never touches React state. */
async function loadDashboard(): Promise<LoadResult> {
  try {
    const res = await fetch("/api/dashboard", { cache: "no-store", headers: { accept: "application/json" } });
    if (!res.ok) return { ok: false, error: await describeHttpError(res) };
    const body: unknown = await res.json();
    if (!isDashboardData(body)) return { ok: false, error: "GET /api/dashboard returned an unexpected payload shape." };
    return { ok: true, data: body };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof TypeError
          ? "Could not reach /api/dashboard — is the Next.js server running?"
          : `Failed to load /api/dashboard: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export interface DashboardDataContextValue {
  state: DashboardLoadState;
  /** User-visible reload (shows the refreshing state). */
  refresh: () => void;
  /** Silent refetch: polling, after a gate decision, when a view opens. */
  refetch: () => Promise<void>;
  /** Most recent live gate decision in this browser session (drives the auditor-mode indicator). */
  lastDecision: GateDecision | null;
  onDecision: (d: GateDecision) => void;
}

const DashboardDataContext = createContext<DashboardDataContextValue | null>(null);

export function DashboardDataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DashboardLoadState>({ data: null, error: null, loading: true, refreshing: false });
  const [lastDecision, setLastDecision] = useState<GateDecision | null>(null);
  const sigRef = useRef<string>("");

  // State updates live in a .then() callback (never synchronously inside an effect body).
  const applyResult = useCallback((r: LoadResult) => {
    if (!r.ok) {
      setState((s) => ({ ...s, error: r.error, loading: false, refreshing: false }));
      return;
    }
    const sig = signature(r.data);
    if (sig === sigRef.current) {
      setState((s) => (s.loading || s.refreshing || s.error ? { ...s, loading: false, refreshing: false, error: null } : s));
      return;
    }
    sigRef.current = sig;
    setState({ data: r.data, error: null, loading: false, refreshing: false });
  }, []);

  const fetchDashboard = useCallback(() => loadDashboard().then(applyResult), [applyResult]);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  const refresh = useCallback(() => {
    setState((s) => ({ ...s, refreshing: true }));
    void fetchDashboard();
  }, [fetchDashboard]);

  const onDecision = useCallback(
    (d: GateDecision) => {
      setLastDecision(d);
      // Pick up any live-log entry the gateway wrote for this inspection.
      void fetchDashboard();
    },
    [fetchDashboard],
  );

  const value = useMemo<DashboardDataContextValue>(
    () => ({ state, refresh, refetch: fetchDashboard, lastDecision, onDecision }),
    [state, refresh, fetchDashboard, lastDecision, onDecision],
  );

  return <DashboardDataContext.Provider value={value}>{children}</DashboardDataContext.Provider>;
}

export function useDashboardData(): DashboardDataContextValue {
  const v = useContext(DashboardDataContext);
  if (!v) throw new Error("useDashboardData() must be used inside <DashboardDataProvider>.");
  return v;
}

/** For components that also render outside the product pages (e.g. the top nav on Home). */
export function useOptionalDashboardData(): DashboardDataContextValue | null {
  return useContext(DashboardDataContext);
}

/** Light polling while a live view is on screen, so real Claude Code hook traffic shows up. */
export function useDashboardPolling(enabled: boolean, ms: number = LIVE_POLL_MS) {
  const { refetch } = useDashboardData();
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => void refetch(), ms);
    return () => window.clearInterval(id);
  }, [enabled, ms, refetch]);
}

/** Refetch once when a view opens (e.g. the eval, so newly saved Simulation & Eval runs appear). */
export function useRefetchOnOpen(open: boolean) {
  const { refetch } = useDashboardData();
  useEffect(() => {
    if (!open) return;
    void refetch();
  }, [open, refetch]);
}
