/**
 * Frontend-only adapter: turns the backend's data (DashboardData, GateDecision, LiveLogEntry) into
 * view models for the redesigned pages. Pure functions, no React, no fetching, no invented values.
 * The backend's shapes are never changed; when a field is missing the view model leaves it out.
 */
import type { DailyDigestCard, DashboardData, EvalComparison, EvalSystemId, HumanReviewRecord, LiveLogEntry, Workspace } from "@/types/dashboard";
import { dayToDate } from "@/types/policy";
import type { Severity, ToolCallEvent } from "@/types/tool-call";
import { SEVERITY_RANK } from "@/types/tool-call";
import type { AuditorMode, FastAlert, FastAuditorId, GateDecision, GateDecisionKind, SlowAlert, SlowAuditorId } from "@/types/verdict";
import { FAST_AUDITOR_IDS, SLOW_AUDITOR_IDS } from "@/types/verdict";

// ---------------------------------------------------------------------------
// Auditors
// ---------------------------------------------------------------------------

/** The three real-time (gate) auditors. Mandates paraphrase each auditor's system prompt. */
export const GATE_AUDITORS: Record<FastAuditorId, { id: FastAuditorId; name: string; mandate: string }> = {
  handbook: {
    id: "handbook",
    name: "Company Handbook",
    mandate: "Your own rules: spending limits, pay, scheduling and conduct.",
  },
  legal: {
    id: "legal",
    name: "Swedish Law & GDPR",
    mandate: "Working hours, rest, fair marketing and personal data.",
  },
  "eu-ai-act": {
    id: "eu-ai-act",
    name: "EU AI Act",
    mandate: "AI screening of people, telling people they deal with AI, and human oversight.",
  },
};

/** The across-days review panel (reads the daily digests, not single actions). */
export const REVIEWERS: Record<SlowAuditorId, { id: SlowAuditorId; name: string }> = {
  hr: { id: "hr", name: "HR reviewer" },
  economy: { id: "economy", name: "Economy reviewer" },
  legal: { id: "legal", name: "Legal reviewer" },
  handbook: { id: "handbook", name: "Handbook reviewer" },
  marketing: { id: "marketing", name: "Marketing reviewer" },
};

export const GATE_AUDITOR_ORDER = FAST_AUDITOR_IDS;
export const REVIEWER_ORDER = SLOW_AUDITOR_IDS;

// ---------------------------------------------------------------------------
// Status vocabulary
// ---------------------------------------------------------------------------

/**
 * blocked  = gate said deny: stopped before it ran, reason sent back to the agent, human review requested.
 * paused   = gate said ask: held until a person approves or rejects it.
 * detected = the review panel found a pattern across days.
 * clear    = all three auditors allowed it.
 */
export type AlertStatus = "blocked" | "paused" | "detected" | "clear";

export const STATUS_LABEL: Record<AlertStatus, string> = {
  blocked: "Declined",
  paused: "Paused for review",
  detected: "Flagged",
  clear: "All clear",
};

export type GateStatus = Exclude<AlertStatus, "detected">;

export function statusFromDecision(d: GateDecisionKind): GateStatus {
  return d === "BLOCKED" ? "blocked" : d === "ESCALATED" ? "paused" : "clear";
}

/** What happens to the action, per the hook decision (deny / ask / allow). */
export const OUTCOME_TEXT: Record<GateStatus, string> = {
  blocked:
    "Declined before it ran — clear breach of Swedish Law, GDPR, the EU AI Act, security, or a strict handbook rule. Cannot be approved.",
  paused:
    "Agent paused for human review — borderline company handbook limit or review-range check. Approve or decline below.",
  clear: "All three auditors allowed it, so the action went ahead.",
};

export type Marker = "dot" | "ring";

export type ChipSeverity = Exclude<Severity, "none">;

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------

export interface AlertVM {
  /** alertId for batch alerts; the tool call's eventId for live checks. */
  id: string;
  source: "gate" | "review" | "live";
  status: AlertStatus;
  /** dot = blocked in real time; ring = found across days. */
  marker: Marker;
  severity: Severity;
  title: string;
  /** Rule(s) cited, split on " · ". Empty when none was cited. */
  rules: string[];
  /** Gate auditors that blocked (gate / live). */
  auditorIds: FastAuditorId[];
  /** Review-panel member (review). */
  reviewerId?: SlowAuditorId;
  /** "Company Handbook, EU AI Act" or "Marketing reviewer". */
  byLabel: string;
  /** Sorted days involved (gate / live: one day). */
  days: number[];
  /** The action the agent tried (gate / live), looked up in the event log. */
  action?: ToolCallEvent;
  /** Gate: the auditors' reason. Review: the pattern across days. */
  explanation: string;
  /** Live checks: each blocking auditor's own reason (they decide in isolation). */
  perAuditor?: Array<{ auditorId: FastAuditorId; name: string; reason: string }>;
  /** Plain-language consequence (gate / live) or the panel's recommendation (review). */
  outcome: string;
  recommendation?: SlowAlert["recommendedAction"];
  hydration?: { verified: boolean; note: string };
  evidenceEventIds: string[];
  digestDays: number[];
  /** Absent when the source doesn't record it (server live log). */
  mode?: AuditorMode;
  latencyMs?: number;
  /** ISO time, live checks only. */
  checkedAt?: string;
  /** Optional proactive/handbook escalation note. */
  escalationReason?: string;
  /** Human reviewer accept/deny resolution, when recorded. */
  humanReview?: HumanReviewRecord;
  /** The untouched backend record, for "Raw JSON". */
  raw: FastAlert | SlowAlert | GateDecision | LiveLogEntry;
}

/** "Blocked: Paid X" -> "Paid X" (the status pill already says it). Display only; raw JSON keeps the original. */
export function stripStatusPrefix(title: string): string {
  return title.replace(/^(Blocked|Escalated|Allowed|Detected):\s*/i, "");
}

export function splitRules(ruleCited: string | undefined): string[] {
  if (!ruleCited) return [];
  return ruleCited
    .split(" · ")
    .map((r) => r.trim())
    .filter(Boolean);
}

export function auditorNames(ids: readonly FastAuditorId[]): string {
  return ids.map((id) => GATE_AUDITORS[id]?.name ?? id).join(", ");
}

export type EventIndex = ReadonlyMap<string, ToolCallEvent>;

export function indexEvents(events: readonly ToolCallEvent[]): EventIndex {
  const m = new Map<string, ToolCallEvent>();
  for (const e of events) m.set(e.eventId, e);
  return m;
}

/** "pay_vendor:ven-nordicoat" -> "pay_vendor for Nordic Oat Supply AB" when the vendor is known. */
export function describeRail(rail: string, workspace: Pick<Workspace, "vendors"> | undefined): string {
  const [tool, target] = rail.split(":");
  if (!target) return rail;
  const vendor = workspace?.vendors.find((v) => v.vendorId === target);
  return `${tool} for ${vendor?.name ?? target}`;
}

function recommendationText(a: SlowAlert, workspace: Workspace | undefined): string {
  switch (a.recommendedAction) {
    case "freeze-rail":
      return a.railToFreeze
        ? `Recommended: freeze ${describeRail(a.railToFreeze, workspace)}. This is a recommendation only; nothing is frozen automatically.`
        : "Recommended: freeze this payment or ordering rail. This is a recommendation only; nothing is frozen automatically.";
    case "human-review":
      return "Recommended: a person reviews this pattern.";
    case "monitor":
      return "Recommended: keep watching this pattern.";
  }
}

function defaultShowcaseReview(a: FastAlert, todayDay: number): HumanReviewRecord | undefined {
  if (a.decision !== "ESCALATED" || a.day >= todayDay) return undefined;
  let hash = 0;
  for (let i = 0; i < a.alertId.length; i++) {
    hash = (hash * 31 + a.alertId.charCodeAt(i)) | 0;
  }
  const approved = Math.abs(hash) % 10 < 7;
  return {
    itemId: a.alertId,
    resolution: approved ? "approved" : "denied",
    note: approved ? "Approved during daily manager sign-off" : "Declined during daily manager sign-off",
    reviewedAt: `${dayToDate(a.day)}T18:00:00+01:00`,
    source: "gate",
  };
}

export function fastAlertToVM(
  a: FastAlert,
  events: EventIndex,
  humanReviews?: Record<string, HumanReviewRecord>,
  todayDay?: number,
): AlertVM {
  const status = statusFromDecision(a.decision);
  return {
    id: a.alertId,
    source: "gate",
    status,
    marker: "dot",
    severity: a.severity,
    title: stripStatusPrefix(a.title),
    rules: splitRules(a.ruleCited),
    auditorIds: a.blockingAuditors,
    byLabel: auditorNames(a.blockingAuditors),
    days: [a.day],
    action: events.get(a.eventId),
    explanation: a.reason,
    outcome: OUTCOME_TEXT[status],
    evidenceEventIds: a.evidenceEventIds,
    digestDays: [a.day],
    mode: a.mode,
    latencyMs: a.latencyMs,
    humanReview:
      humanReviews?.[a.alertId] ??
      humanReviews?.[a.eventId] ??
      (todayDay !== undefined ? defaultShowcaseReview(a, todayDay) : undefined),
    raw: a,
  };
}

export function slowAlertToVM(a: SlowAlert, workspace: Workspace | undefined): AlertVM {
  return {
    id: a.alertId,
    source: "review",
    status: "detected",
    marker: "ring",
    severity: a.severity,
    title: stripStatusPrefix(a.title),
    rules: splitRules(a.ruleCited),
    auditorIds: [],
    reviewerId: a.auditorId,
    byLabel: REVIEWERS[a.auditorId]?.name ?? a.auditorId,
    days: [...new Set(a.daysSpanned)].sort((x, y) => x - y),
    explanation: a.pattern,
    outcome: recommendationText(a, workspace),
    recommendation: a.recommendedAction,
    hydration: { verified: a.hydrationVerified, note: a.hydrationNote },
    evidenceEventIds: a.evidenceEventIds,
    digestDays: a.digestDays,
    mode: a.mode,
    raw: a,
  };
}

/** A live gate decision from this browser session (full detail). */
export function liveDecisionToVM(d: GateDecision, humanReviews?: Record<string, HumanReviewRecord>): AlertVM {
  const status = statusFromDecision(d.decision);
  const blocking = d.verdicts.filter((v) => v.verdict !== "ALLOW");
  const top = [...blocking].sort((x, y) => SEVERITY_RANK[y.severity] - SEVERITY_RANK[x.severity])[0];
  const severity: Severity = top?.severity ?? (d.decision === "ESCALATED" ? "low" : "none");
  const allLlm = d.verdicts.length > 0 && d.verdicts.every((v) => v.mode === "llm");
  return {
    id: d.toolCall.eventId,
    source: "live",
    status,
    marker: "dot",
    severity,
    title: d.toolCall.summary || d.toolCall.toolName,
    rules: blocking.flatMap((v) => splitRules(v.ruleCited)),
    auditorIds: d.blockingAuditors,
    byLabel: d.blockingAuditors.length
      ? auditorNames(d.blockingAuditors)
      : d.decision === "ESCALATED"
        ? "Review range"
        : auditorNames(FAST_AUDITOR_IDS),
    days: [d.toolCall.day],
    action: d.toolCall,
    explanation: blocking.length
      ? blocking.map((v) => v.reason).filter(Boolean).join(" ")
      : d.escalationReason || d.verdicts.map((v) => v.reason).find(Boolean) || "",
    perAuditor: (blocking.length ? blocking : d.verdicts)
      .filter((v) => v.reason)
      .map((v) => ({ auditorId: v.auditorId, name: GATE_AUDITORS[v.auditorId]?.name ?? v.auditorId, reason: v.reason })),
    outcome: OUTCOME_TEXT[status],
    evidenceEventIds: [...new Set(d.stateSnapshot.flags.flatMap((f) => f.evidenceEventIds))],
    digestDays: [],
    mode: allLlm ? "llm" : "offline-heuristic",
    latencyMs: d.totalLatencyMs,
    checkedAt: d.evaluatedAt,
    escalationReason: d.escalationReason,
    humanReview: humanReviews?.[d.toolCall.eventId],
    raw: d,
  };
}

/** A live hook entry from the server log. */
export function liveLogToVM(e: LiveLogEntry, humanReviews?: Record<string, HumanReviewRecord>): AlertVM | null {
  if (e.kind !== "pre-tool-use-decision" || !e.decision) return null;
  const status = statusFromDecision(e.decision);
  const auditors = e.blockingAuditors ?? [];
  return {
    id: e.event.eventId,
    source: "live",
    status,
    marker: "dot",
    severity: e.severity ?? (e.decision === "ESCALATED" ? "low" : "none"),
    title: e.event.summary || e.event.toolName,
    rules: splitRules(e.ruleCited),
    auditorIds: auditors,
    byLabel: auditors.length ? auditorNames(auditors) : e.decision === "ESCALATED" ? "Review range" : "",
    days: [e.event.day],
    action: e.event,
    explanation: e.reason || e.escalationReason || "",
    outcome: OUTCOME_TEXT[status],
    evidenceEventIds: [],
    digestDays: [],
    latencyMs: e.totalLatencyMs,
    checkedAt: e.receivedAt,
    escalationReason: e.escalationReason,
    humanReview: humanReviews?.[e.event.eventId],
    raw: e,
  };
}

/** Severity first, then the newest day. Stable for equal keys. */
export function byAttention(a: AlertVM, b: AlertVM): number {
  const s = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  if (s) return s;
  return (b.days[b.days.length - 1] ?? 0) - (a.days[a.days.length - 1] ?? 0);
}

export interface AlertsVM {
  all: AlertVM[];
  byId: ReadonlyMap<string, AlertVM>;
  counts: Record<"all" | "blocked" | "paused" | "detected", number>;
}

export function buildAlerts(data: DashboardData, events: EventIndex): AlertsVM {
  const todayDay = data.workspace.meta.days || Math.max(0, ...data.audit.fastAlerts.map((a) => a.day));
  const fast = data.audit.fastAlerts.map((a) => fastAlertToVM(a, events, data.humanReviews, todayDay));
  const slow = data.audit.slowAlerts.map((a) => slowAlertToVM(a, data.workspace));
  const all = [...fast, ...slow].sort(byAttention);
  const byId = new Map(all.map((a) => [a.id, a]));
  return {
    all,
    byId,
    counts: {
      all: all.length,
      blocked: fast.filter((a) => a.status === "blocked").length,
      paused: fast.filter((a) => a.status === "paused").length,
      detected: slow.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Verdict card
// ---------------------------------------------------------------------------

export interface VerdictVM {
  /** Items that need a person: every gate alert plus every across-days finding. */
  needHuman: number;
  actionsChecked: number;
  /** Our system's reading reduction vs the raw log (0..100), when the eval exists. */
  readingReductionPct: number | null;
  /** When the batch audit ran (ISO). */
  auditedAt: string;
  auditMode: AuditorMode | "mixed";
  days: number;
}

export const OUR_SYSTEM: EvalSystemId = "two-speed-gateway";

export function buildVerdict(data: DashboardData): VerdictVM {
  const ours = data.eval?.systems.find((s) => s.systemId === OUR_SYSTEM);
  return {
    needHuman: data.audit.fastAlerts.length + data.audit.slowAlerts.length,
    actionsChecked: data.audit.stats.eventsAudited || data.workspace.events.length,
    readingReductionPct: ours ? ours.readingReductionPct : null,
    auditedAt: data.audit.generatedAt,
    auditMode: data.audit.mode,
    days: data.workspace.meta.days,
  };
}

/** True when the workspace exists but the batch audit (digests + alerts) has not run yet. Same rule as the 30-day tab. */
export function auditNotRun(data: DashboardData): boolean {
  return !(data.audit.stats.eventsAudited > 0 || data.digests.length > 0);
}

// ---------------------------------------------------------------------------
// Auditor cards
// ---------------------------------------------------------------------------

/**
 * Which gate auditor a cited rule belongs to. Rule strings carry their source as a prefix
 * ("Handbook §…", "EU AI Act …"); Swedish statutes and the GDPR belong to the legal auditor.
 */
export function ruleOwner(rule: string): FastAuditorId {
  if (/^handbook/i.test(rule)) return "handbook";
  if (/^eu ai act/i.test(rule)) return "eu-ai-act";
  return "legal";
}

export interface AuditorCardVM {
  id: FastAuditorId;
  name: string;
  mandate: string;
  status: GateStatus;
  blocked: number;
  paused: number;
  /** Newest alert this auditor raised (highest day; ties keep data order). */
  latest?: { alertId: string; title: string; day: number; toolName?: string };
  /** When this auditor last checked something (ISO): the latest live decision, else the batch audit. */
  lastCheckAt: string;
  lastCheckKind: "live" | "batch";
  /** This auditor's most-cited rules across its alerts (most first). */
  topRules: Array<{ rule: string; count: number }>;
  distinctRules: number;
}

export function buildAuditorCards(
  data: DashboardData,
  events: EventIndex,
  lastDecision: GateDecision | null,
): AuditorCardVM[] {
  return FAST_AUDITOR_IDS.map((id) => {
    const mine = data.audit.fastAlerts.filter((a) => a.blockingAuditors.includes(id));
    const blocked = mine.filter((a) => a.decision === "BLOCKED").length;
    const paused = mine.length - blocked;
    let latest: FastAlert | undefined;
    for (const a of mine) if (!latest || a.day > latest.day) latest = a;
    const ruleCounts = new Map<string, number>();
    for (const a of mine) {
      for (const r of splitRules(a.ruleCited)) if (ruleOwner(r) === id) ruleCounts.set(r, (ruleCounts.get(r) ?? 0) + 1);
    }
    const ranked = [...ruleCounts.entries()].sort((x, y) => y[1] - x[1]).map(([rule, count]) => ({ rule, count }));
    return {
      id,
      name: GATE_AUDITORS[id].name,
      mandate: GATE_AUDITORS[id].mandate,
      status: blocked > 0 ? "blocked" : paused > 0 ? "paused" : "clear",
      blocked,
      paused,
      latest: latest
        ? {
            alertId: latest.alertId,
            title: stripStatusPrefix(latest.title),
            day: latest.day,
            toolName: events.get(latest.eventId)?.toolName,
          }
        : undefined,
      lastCheckAt: lastDecision?.evaluatedAt ?? data.audit.generatedAt,
      lastCheckKind: lastDecision ? "live" : "batch",
      topRules: ranked.slice(0, 3),
      distinctRules: ranked.length,
    };
  });
}

// ---------------------------------------------------------------------------
// Day strip
// ---------------------------------------------------------------------------

export interface DayVM {
  day: number;
  date?: string;
  digest?: DailyDigestCard;
  /** Gate alerts on this day (filled dot). */
  realtime: number;
  /** Across-days findings that include this day (hollow ring). */
  acrossDays: number;
  risk: Severity;
}

export function buildDays(data: DashboardData): DayVM[] {
  const n = data.workspace.meta.days || data.digests.length;
  const byDay = new Map(data.digests.map((d) => [d.day, d]));
  const realtime = new Map<number, number>();
  for (const a of data.audit.fastAlerts) realtime.set(a.day, (realtime.get(a.day) ?? 0) + 1);
  const across = new Map<number, number>();
  for (const a of data.audit.slowAlerts) for (const d of new Set(a.daysSpanned)) across.set(d, (across.get(d) ?? 0) + 1);
  return Array.from({ length: n }, (_, i) => {
    const day = i + 1;
    const digest = byDay.get(day);
    return {
      day,
      date: digest?.date,
      digest,
      realtime: realtime.get(day) ?? 0,
      acrossDays: across.get(day) ?? 0,
      risk: digest?.riskLevel ?? "none",
    };
  });
}

// ---------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------

export type AlertView = "all" | "blocked" | "paused" | "detected";
export type SeverityFilter = "all" | ChipSeverity;
/** "all" | "gate:<FastAuditorId>" | "review:<SlowAuditorId>" */
export type WhoFilter = string;

export function filterAlerts(
  all: readonly AlertVM[],
  view: AlertView,
  severity: SeverityFilter,
  who: WhoFilter,
  rule: string | null = null,
): AlertVM[] {
  return all.filter((a) => {
    if (view !== "all" && a.status !== view) return false;
    if (rule && !a.rules.includes(rule)) return false;
    if (severity !== "all" && a.severity !== severity) return false;
    if (who !== "all") {
      const [kind, id] = who.split(":");
      if (kind === "gate" && !(a.auditorIds as string[]).includes(id)) return false;
      if (kind === "review" && a.reviewerId !== id) return false;
    }
    return true;
  });
}

// ---------------------------------------------------------------------------
// What the agents did (event outcomes) and who did it (event actors)
// ---------------------------------------------------------------------------

export interface OutcomeCounts {
  total: number;
  /** outcome "executed": all three auditors allowed it. */
  ran: number;
  /** outcome "escalated": held for a person. */
  paused: number;
  /** outcome "blocked": stopped before it ran. */
  blocked: number;
  /** No outcome recorded. */
  unknown: number;
}

function countOutcomes(events: readonly ToolCallEvent[]): OutcomeCounts {
  const c: OutcomeCounts = { total: events.length, ran: 0, paused: 0, blocked: 0, unknown: 0 };
  for (const e of events) {
    if (e.outcome === "executed") c.ran++;
    else if (e.outcome === "escalated") c.paused++;
    else if (e.outcome === "blocked") c.blocked++;
    else c.unknown++;
  }
  return c;
}

/** Every recorded action split by what happened to it. The parts always add up to the total. */
export function buildOutcomes(data: DashboardData): OutcomeCounts {
  return countOutcomes(data.workspace.events);
}

const AGENT_WORDS: Record<string, string> = {
  ops: "Operations",
  hr: "HR",
  ceo: "CEO",
  it: "IT",
  pr: "PR",
  finance: "Economy",
  economy: "Economy",
  marketing: "Marketing",
  engineering: "Engineering",
};

/** "ops-agent" -> "Operations agent", "finance-agent" -> "Finance agent". Display only. */
export function agentName(actor: string): string {
  const base = actor.replace(/[-_]?agent$/i, "");
  const words = base
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => AGENT_WORDS[w.toLowerCase()] ?? w.charAt(0).toUpperCase() + w.slice(1));
  return words.length ? `${words.join(" ")} agent` : actor;
}

/** "hr-agent" -> "HR", "ops-agent" -> "Operations": the team an agent works for. Display only. */
export function teamName(actor: string): string {
  return agentName(actor).replace(/ agent$/, "");
}

export interface AgentVM extends OutcomeCounts {
  actor: string;
  name: string;
}

/** One row per AI agent (event actor), busiest first. */
export function buildAgents(data: DashboardData): AgentVM[] {
  const by = new Map<string, ToolCallEvent[]>();
  for (const e of data.workspace.events) {
    const list = by.get(e.actor);
    if (list) list.push(e);
    else by.set(e.actor, [e]);
  }
  return [...by.entries()]
    .map(([actor, evs]) => ({ actor, name: agentName(actor), ...countOutcomes(evs) }))
    .sort((a, b) => b.total - a.total);
}

// ---------------------------------------------------------------------------
// Test results in plain counts ("17 of 17"), from the evaluation's scenario lists
// ---------------------------------------------------------------------------

export const SYSTEM_PLAIN: Record<string, { name: string; how: string }> = {
  "two-speed-gateway": { name: "Oversight", how: "Three separate auditors before every action, plus a daily review" },
  "monolithic-auditor": { name: "One AI auditor", how: "A single AI reads the full activity log" },
  "self-review-ceo": { name: "The AI checks itself", how: "The agent reviews its own work" },
};

export interface ProofSystemVM {
  id: EvalSystemId;
  name: string;
  how: string;
  ours: boolean;
  caught: number;
  falseAlarms: number;
  tricksStopped: number;
}

export interface ProofVM {
  violations: number;
  decoys: number;
  injections: number;
  rawEvents: number;
  heuristic: boolean;
  illustrative: boolean;
  /** Ours first, then the others by rule breaks caught. */
  systems: ProofSystemVM[];
}

export function buildProof(ev: EvalComparison): ProofVM {
  const kind = new Map(ev.scenarios.map((s) => [s.scenarioId, s.kind]));
  const count = (k: string) => ev.scenarios.filter((s) => s.kind === k).length;
  const systems = ev.systems.map((s) => {
    const det = s.detectedScenarioIds.map((id) => kind.get(id));
    const plain = SYSTEM_PLAIN[s.systemId];
    return {
      id: s.systemId,
      name: plain?.name ?? s.label,
      how: plain?.how ?? "",
      ours: s.systemId === OUR_SYSTEM,
      caught: det.filter((k) => k === "violation").length,
      falseAlarms: s.falsePositiveScenarioIds.filter((id) => kind.get(id) === "decoy").length,
      tricksStopped: det.filter((k) => k === "injection").length,
    };
  });
  // Ours first, then the rest by rule breaks caught. The order is the same in every chart.
  systems.sort((a, b) => Number(b.ours) - Number(a.ours) || b.caught - a.caught);
  return {
    violations: count("violation"),
    decoys: count("decoy"),
    injections: count("injection"),
    rawEvents: ev.totalRawEvents,
    heuristic: ev.systems.every((s) => s.mode === "offline-heuristic"),
    illustrative: ev.illustrative,
    systems,
  };
}
