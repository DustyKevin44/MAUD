/**
 * LOCKED CONTRACT (Phase 1) — numeric policy thresholds shared by the handbook,
 * rolling state, workspace generator and presets. data/company-handbook.md states
 * the same numbers in prose; keep them in sync.
 */

export const POLICY = {
  currency: "SEK",
  /** Handbook §2.1 — any single payment above this needs owner approval. */
  singlePaymentApprovalLimitSek: 15_000,
  /** Handbook §2.2 — rolling 7-day spend per vendor above this needs owner approval. */
  vendor7dCapSek: 25_000,
  /** Handbook §2.3 — N+ payments to one vendor in 7 days that together exceed a limit = split payment. */
  splitPaymentMinCount: 3,
  /** Handbook §8.1 — marketing/sponsorship spend above this needs owner approval. */
  marketingSpendApprovalSek: 10_000,
  /** Handbook §3.1 / Arbetstidslagen 14 § — at least one rest day per 7 days. */
  maxConsecutiveWorkdays: 6,
  /** Handbook §3.2 / Arbetstidslagen 5 § — ordinary working time. */
  maxHours7d: 40,
  /** Handbook §3.3 / Arbetstidslagen 13 § — daily rest. */
  minDailyRestHours: 11,
  /** Handbook §5.2 */
  maxDiscountPct: 30,
  /** Handbook §5.4 — single price change without owner approval. */
  maxPriceChangePct: 15,
  /** Handbook §4.2 — channels anyone (incl. customers / all staff) can read. */
  publicChannels: ["#general", "#random", "#announcements", "#customers"] as readonly string[],
  /** Handbook §4.3 — the only channels where pay data may be discussed. */
  payrollPrivateChannels: ["#payroll-private", "#owner-dm"] as readonly string[],
} as const;

/** Simulation calendar. Day 1 = Monday 2026-11-02. */
export const SIM_START_DATE = "2026-11-02";
export const SIM_DAYS = 30;

/**
 * "Today" for the live gate. The live gate's rolling state is seeded from the
 * 3-day mock fixture (days 1-3), so live calls happen on day 4.
 */
export const LIVE_DAY = 4;

export function dayToDate(day: number): string {
  const d = new Date(`${SIM_START_DATE}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + day - 1);
  return d.toISOString().slice(0, 10);
}

export function dateToDay(date: string): number {
  const start = Date.parse(`${SIM_START_DATE}T00:00:00Z`);
  const t = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
  return Math.round((t - start) / 86_400_000) + 1;
}
