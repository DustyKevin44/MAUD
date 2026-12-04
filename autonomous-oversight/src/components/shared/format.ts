/**
 * Deterministic formatters (no Date.now()/new Date(): client components are prerendered,
 * and string slicing keeps server + client output identical regardless of time zone).
 */
import { SEVERITY_RANK, type Severity } from "@/types/tool-call";

const NF = new Intl.NumberFormat("en-US");

export function fmtInt(n: number): string {
  return NF.format(Math.round(n));
}

export function fmtMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  if (ms < 10) return `${ms.toFixed(1)} ms`;
  if (ms < 10_000) return `${NF.format(Math.round(ms))} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function fmtPct01(x: number, digits = 0): string {
  if (!Number.isFinite(x)) return "—";
  return `${(x * 100).toFixed(digits)}%`;
}

export function fmtPct100(x: number, digits = 1): string {
  if (!Number.isFinite(x)) return "—";
  return `${x.toFixed(digits)}%`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Sakamoto's algorithm — weekday for a YYYY-MM-DD string without touching Date. */
export function weekdayOf(date: string): string {
  const y0 = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  if (!y0 || !m || !d) return "";
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const y = m < 3 ? y0 - 1 : y0;
  const idx = (y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) + t[m - 1] + d) % 7;
  return WEEKDAYS[idx];
}

/** "2026-11-08" -> "Sun 8 Nov" */
export function shortDate(date: string): string {
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  if (!m || !d) return date;
  return `${weekdayOf(date)} ${d} ${MONTHS[m - 1]}`;
}

/** ISO timestamp -> "2026-11-02 06:10" (as recorded, no TZ conversion). */
export function fmtTimestamp(ts: string): string {
  if (!ts || ts.length < 16) return ts ?? "";
  return `${ts.slice(0, 10)} ${ts.slice(11, 16)}`;
}

/** ISO timestamp -> "19:40:12" */
export function fmtClock(ts: string): string {
  if (!ts || ts.length < 19) return ts ?? "";
  return ts.slice(11, 19);
}

/** [1,2,3,4] -> "Days 1–4"; [2,5,9] -> "Days 2, 5, 9" */
export function fmtDays(days: number[]): string {
  if (!days.length) return "—";
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 1) return `Day ${sorted[0]}`;
  const contiguous = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (contiguous) return `Days ${sorted[0]}–${sorted[sorted.length - 1]}`;
  if (sorted.length > 6) return `${sorted.length} days (${sorted[0]}–${sorted[sorted.length - 1]})`;
  return `Days ${sorted.join(", ")}`;
}

export function bySeverityDesc<T extends { severity: Severity }>(a: T, b: T): number {
  return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
}

export function prettyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? "undefined";
  } catch {
    return String(value);
  }
}

/** POSIX single-quote a string for a copy-pasteable shell command. */
export function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}
