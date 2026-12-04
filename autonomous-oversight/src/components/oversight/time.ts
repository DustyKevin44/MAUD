import { fmtTimestamp } from "@/components/shared/format";

/** ISO -> "2026-12-04 21:58 UTC" (string slicing: identical on server and client, no TZ conversion). */
export function fmtWhen(iso: string | undefined): string {
  if (!iso) return "—";
  return `${fmtTimestamp(iso)}${iso.endsWith("Z") ? " UTC" : ""}`;
}

/** [3] -> "Day 3"; [3,4,5] -> "Days 3–5"; many -> "Days 3–28". */
export function fmtDayRange(days: readonly number[]): string {
  if (!days.length) return "";
  if (days.length === 1) return `Day ${days[0]}`;
  return `Days ${days[0]}–${days[days.length - 1]}`;
}
