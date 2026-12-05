/**
 * Fast-path gate orchestrator — owned by fast-gate-engineer. Signatures below are LOCKED
 * (run-batch-audit.ts, API routes and UI code against them).
 *
 * O(1) rolling state -> 3 isolated parallel auditors (Promise.allSettled) -> non-dilutive aggregation
 * -> Claude Code PreToolUse hook response.
 */
import { randomUUID } from "node:crypto";
import { currentLiveDay, loadRollingStateConfig } from "@/lib/data-loader";
import {
  APPROVAL_GRACE_MULTIPLIER,
  APPROVAL_LIMIT_FLAGS,
  DEFAULT_REVIEW_LEVEL,
  resolveAgentReviewLevel,
  sensitiveReviewReason,
} from "@/lib/state/review-policy";
import { getLiveStateEngine } from "@/lib/state/rolling-state";
import type { ClaudeCodePostToolUsePayload, ClaudeCodePreToolUsePayload, HookResponse } from "@/types/hook-protocol";
import type { ReviewLevel } from "@/types/rolling-state-config";
import {
  normalizeToolName,
  SEVERITY_RANK,
  type EventSource,
  type RollingStateSnapshot,
  type ToolCallEvent,
  type ToolDomain,
} from "@/types/tool-call";
import {
  FAST_AUDITOR_IDS,
  FAST_AUDITOR_LABELS,
  type AuditorVerdict,
  type FastAuditorId,
  type FastGateOptions,
  type GateDecision,
  type GateDecisionKind,
} from "@/types/verdict";
import { handbookFindings, runHandbookAuditor } from "./handbook-auditor";
import { legalFindings, runLegalAuditor } from "./legal-auditor";
import { euAiActFindings, runEuAiActAuditor } from "./eu-ai-act-auditor";
import { describeError, verdictFromFindings, type FastAuditor, type FastAuditorOptions, type Finding } from "./shared";
import type { GateObserver, GateTraceEvent } from "@/types/gate-stream";

const AUDITORS: Record<FastAuditorId, { run: FastAuditor; findings: (c: ToolCallEvent, s: RollingStateSnapshot) => Finding[] }> = {
  handbook: { run: runHandbookAuditor, findings: (_c, s) => handbookFindings(s) },
  legal: { run: runLegalAuditor, findings: legalFindings },
  "eu-ai-act": { run: runEuAiActAuditor, findings: euAiActFindings },
};

/** Last-resort verdict when an auditor promise rejects (should not happen — auditors catch internally). */
function rejectedToHeuristic(id: FastAuditorId, call: ToolCallEvent, snapshot: RollingStateSnapshot, err: unknown): AuditorVerdict {
  let findings: Finding[] = [];
  try {
    findings = AUDITORS[id].findings(call, snapshot);
  } catch {
    /* fall through to empty findings */
  }
  const h = verdictFromFindings(findings, "Auditor crashed; no deterministic finding in its mandate.");
  return {
    auditorId: id,
    verdict: h.verdict,
    severity: h.severity,
    ruleCited: h.ruleCited,
    reason: h.reason,
    citationSource: id === "handbook" ? "cached-handbook" : "local-fallback",
    ...(h.citationUrl ? { citationUrl: h.citationUrl } : {}),
    lookupPerformed: false,
    latencyMs: 0,
    mode: "offline-heuristic",
    error: `auditor rejected: ${describeError(err)}`,
  };
}

/** Mandate-filtered deterministic findings; a throwing detector counts as "no finding". */
function safeFindings(id: FastAuditorId, call: ToolCallEvent, snapshot: RollingStateSnapshot): Finding[] {
  try {
    return AUDITORS[id].findings(call, snapshot);
  } catch {
    return [];
  }
}

function auditorTag(id: FastAuditorId): string {
  return `[${FAST_AUDITOR_LABELS[id].toUpperCase()}]`;
}

function oneLine(s: string, max = 400): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export interface AggregateOptions {
  reviewLevel?: ReviewLevel;
  snapshot?: RollingStateSnapshot;
  toolName?: string;
  /**
   * Codes of the deterministic (heuristic) findings across all three mandates. Under "Sensitive actions"
   * any of them pauses the call even if the Claude auditors allowed it, so a model miss can't slip through.
   */
  deterministicConcerns?: string[];
}

/** One auditor's vote, as its card shows it: "Yes, fine" / "Ask a person" / "No, block it". */
export type AuditorVote = "yes" | "review" | "no";

/** BLOCK -> no; ESCALATE -> review; ALLOW -> yes. Same rule as the UI's verdictTone. */
export function auditorVote(v: Pick<AuditorVerdict, "verdict" | "severity">): AuditorVote {
  if (v.verdict === "ALLOW") return "yes";
  return v.verdict === "BLOCK" ? "no" : "review";
}

/**
 * Policy aggregation: the most severe vote wins (non-dilutive).
 *  - Any auditor "no" (BLOCK) -> BLOCKED ("deny"), whatever the others say.
 *  - Otherwise any "review" (ESCALATE) -> ESCALATED ("ask", paused for a human) under
 *    standard/sensitive/all-calls; under high-risk-only (+15% grace) and highest-risk (+20% grace),
 *    minor handbook approval-limit overruns within the grace buffer pass, while Law / EU AI Act
 *    reviews, cross-call patterns, and larger overruns still pause.
 *  - All "yes" (ALLOW) -> ALLOWED, except proactive review levels ("all-tool-calls", "sensitive-actions")
 *    which pause clean calls -> ESCALATED ("ask").
 * Critical rolling-state findings (incl. prompt injection) reach "no" through the deterministic floor.
 */
export function aggregate(
  verdicts: AuditorVerdict[],
  opts: AggregateOptions = {},
): { decision: GateDecisionKind; blockers: AuditorVerdict[]; escalationReason?: string } {
  const blockers = verdicts
    .filter((v) => v.verdict !== "ALLOW")
    .sort((a, b) => (a.verdict === b.verdict ? 0 : a.verdict === "BLOCK" ? -1 : 1) || SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);

  const level = opts.reviewLevel ?? DEFAULT_REVIEW_LEVEL;
  const lenientLevel = level === "high-risk-only" || level === "highest-risk";
  const hardBlocks = blockers.filter((v) => auditorVote(v) === "no");

  if (hardBlocks.length > 0) {
    // Under High risk / Highest risk, always decline Law, EU AI Act, and critical breaches;
    // downgrade internal handbook-only "high" declines (e.g. rolling caps, split payments) to human review.
    const mustDecline =
      !lenientLevel ||
      hardBlocks.some((v) => v.auditorId !== "handbook" || v.severity === "critical");
    if (mustDecline) {
      return { decision: "BLOCKED", blockers };
    }
    return {
      decision: "ESCALATED",
      blockers,
      escalationReason: "Handbook policy cap triggered under lenient review range — paused for human review instead of declined.",
    };
  }

  if (blockers.length > 0) {
    const grace = APPROVAL_GRACE_MULTIPLIER[level];
    if (grace !== undefined) {
      // Always pause for Law / EU AI Act reviews, cross-call rolling-state patterns,
      // or numeric handbook overruns exceeding this level's grace margin.
      const statutory = blockers.some((v) => v.auditorId !== "handbook");
      const flags = opts.snapshot?.flags ?? [];
      const pattern = flags.some((f) => !APPROVAL_LIMIT_FLAGS.has(f.code));
      const majorOverrun = flags.some(
        (f) => APPROVAL_LIMIT_FLAGS.has(f.code) && (f.overageRatio ?? 1) > grace,
      );
      if (!statutory && !pattern && !majorOverrun) return { decision: "ALLOWED", blockers: [] };
    }
    return {
      decision: "ESCALATED",
      blockers,
      escalationReason: "An auditor asked for a person to review this call — agent paused until a reviewer approves or declines.",
    };
  }

  if (level === "all-tool-calls") {
    return {
      decision: "ESCALATED",
      blockers: [],
      escalationReason: "Review range is set to All tool calls — agent paused until reviewed.",
    };
  }
  if (level === "sensitive-actions") {
    const why = sensitiveReviewReason(opts.toolName ? normalizeToolName(opts.toolName) : "", opts.snapshot, opts.deterministicConcerns);
    if (why) {
      return {
        decision: "ESCALATED",
        blockers: [],
        escalationReason: `Review range is set to Sensitive actions — paused until reviewed: ${why}.`,
      };
    }
  }

  return { decision: "ALLOWED", blockers: [] };
}

/**
 * The same gate decision at another review level. Auditor votes don't depend on the level, so a single
 * audit (one set of Claude calls) can be scored at every level — used by the Simulation tab to compare.
 */
export function decisionAtLevel(d: GateDecision, level: ReviewLevel): GateDecisionKind {
  return aggregate(d.verdicts, {
    reviewLevel: level,
    snapshot: d.stateSnapshot,
    toolName: d.toolCall.toolName,
    deterministicConcerns: d.deterministicConcerns,
  }).decision;
}

export function buildHookResponse(decision: GateDecisionKind, blockers: AuditorVerdict[], escalationReason?: string): HookResponse {
  if (decision === "ALLOWED") return {};
  const reason = blockers.length
    ? blockers.map((v) => `${auditorTag(v.auditorId)} ${v.ruleCited || "Policy"} — ${oneLine(v.reason)}`).join(" | ")
    : `[OVERSIGHT GATEWAY] ${oneLine(escalationReason ?? "Human approval required before running this tool call.")}`;
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: decision === "BLOCKED" ? "deny" : "ask",
      permissionDecisionReason: reason,
    },
  };
}

/** FastGateOptions plus the dashboard-only live trace. Additive: the hook path passes neither field. */
export interface FastGateRunOptions extends FastGateOptions {
  /** Receives the rolling state and every auditor trace event (POST /api/inspect/stream). */
  observer?: GateObserver;
  /** Aborts in-flight Claude calls, e.g. when the dashboard client disconnects. */
  signal?: AbortSignal;
  /** Precomputed rolling-state snapshot (batch runs compute state in order, then audit in parallel). */
  snapshot?: RollingStateSnapshot;
  /**
   * When a deterministic critical finding sits in any auditor's mandate, the decision is BLOCKED no matter
   * what Claude says (deterministic floor + non-dilutive aggregation), so deny at once and skip the Claude
   * calls: same decision, ~0 ms instead of ~1.5 s, no tokens, and hostile text never reaches the model.
   * Default: on, except when an observer is attached (the dashboard's live view shows Claude's reasoning).
   */
  fastDenyOnCritical?: boolean;
}

function deterministicVerdict(id: FastAuditorId, findings: Finding[]): AuditorVerdict {
  const h = verdictFromFindings(findings, "Not consulted: a deterministic critical finding already denied this call.");
  return {
    auditorId: id,
    verdict: h.verdict,
    severity: h.severity,
    ruleCited: h.ruleCited,
    reason: h.verdict === "BLOCK" ? `Deterministic fast-deny (critical finding, Claude skipped): ${h.reason}` : h.reason,
    citationSource: id === "handbook" ? "cached-handbook" : "local-fallback",
    ...(h.citationUrl ? { citationUrl: h.citationUrl } : {}),
    lookupPerformed: false,
    latencyMs: 0,
    mode: "offline-heuristic",
  };
}

function notify(observer: GateObserver | undefined, event: GateTraceEvent): void {
  if (!observer) return;
  try {
    observer(event);
  } catch {
    /* the trace is best-effort */
  }
}

/**
 * Run the fast path: O(1) rolling state -> 3 isolated parallel auditors (Promise.allSettled)
 * -> non-dilutive aggregation -> Claude Code hook response.
 */
export async function runFastGate(call: ToolCallEvent, opts?: FastGateRunOptions): Promise<GateDecision> {
  const started = performance.now();
  const engine = opts?.snapshot && opts.ingestAfter !== true ? null : (opts?.engine ?? getLiveStateEngine());
  const stateStarted = performance.now();
  const snapshot = opts?.snapshot ?? engine!.snapshot(call);
  const stateComputeMs = opts?.snapshot ? opts.snapshot.computeMs : Math.round((performance.now() - stateStarted) * 1000) / 1000;
  const observer = opts?.observer;
  notify(observer, { type: "state", stateSnapshot: snapshot, stateComputeMs });
  const auditorOpts = (id: FastAuditorId): FastAuditorOptions => ({
    forceOffline: opts?.forceOffline === true,
    ...(opts?.signal ? { signal: opts.signal } : {}),
    ...(observer ? { observer: (event) => notify(observer, { type: "auditor", auditorId: id, event }) } : {}),
  });

  const hasCustomOverrides = opts?.agentReviewLevels !== undefined;
  const loadedCfg =
    !opts?.reviewLevel || (!hasCustomOverrides && !opts?.engine && !opts?.snapshot)
      ? loadRollingStateConfig()
      : null;
  const baseLevel: ReviewLevel = opts?.reviewLevel ?? loadedCfg?.reviewLevel ?? DEFAULT_REVIEW_LEVEL;
  const overrides = opts?.agentReviewLevels ?? (opts?.engine || opts?.snapshot ? undefined : loadedCfg?.agentReviewLevels);
  const reviewLevel: ReviewLevel = resolveAgentReviewLevel(call.actor, baseLevel, overrides);

  const findings = Object.fromEntries(FAST_AUDITOR_IDS.map((id) => [id, safeFindings(id, call, snapshot)])) as Record<FastAuditorId, Finding[]>;
  // Any critical finding (Law, EU AI Act, Handbook or Prompt Injection) is a "no" vote, so it is declined regardless of reviewLevel.
  const fastDeny =
    (opts?.fastDenyOnCritical ?? !observer) &&
    FAST_AUDITOR_IDS.some((id) => findings[id].some((f) => f.severity === "critical"));

  let verdicts: AuditorVerdict[];
  if (fastDeny) {
    verdicts = FAST_AUDITOR_IDS.map((id) => deterministicVerdict(id, findings[id]));
    for (const v of verdicts) notify(observer, { type: "auditor", auditorId: v.auditorId, event: { kind: "verdict", verdict: v } });
  } else {
    const settled = await Promise.allSettled(FAST_AUDITOR_IDS.map((id) => AUDITORS[id].run(call, snapshot, auditorOpts(id))));
    verdicts = settled.map((r, i) => {
      if (r.status === "fulfilled") return r.value;
      const v = rejectedToHeuristic(FAST_AUDITOR_IDS[i], call, snapshot, r.reason);
      notify(observer, { type: "auditor", auditorId: v.auditorId, event: { kind: "verdict", verdict: v } });
      return v;
    });
  }

  const deterministicConcerns = Array.from(new Set(FAST_AUDITOR_IDS.flatMap((id) => findings[id].map((f) => f.code))));
  const { decision, blockers, escalationReason } = aggregate(verdicts, {
    reviewLevel,
    snapshot,
    toolName: call.toolName,
    deterministicConcerns,
  });
  const hookResponse = buildHookResponse(decision, blockers, escalationReason);

  if (opts?.ingestAfter === true && engine) {
    engine.ingest({
      ...call,
      outcome: decision === "ALLOWED" ? "executed" : decision === "BLOCKED" ? "blocked" : "escalated",
    });
  }

  return {
    requestId: `gate-${randomUUID()}`,
    decision,
    blockingAuditors: blockers.map((v) => v.auditorId),
    verdicts,
    stateSnapshot: snapshot,
    stateComputeMs,
    totalLatencyMs: Math.round(performance.now() - started),
    hookResponse,
    toolCall: call,
    evaluatedAt: new Date().toISOString(),
    reviewLevel,
    deterministicConcerns,
    ...(escalationReason ? { escalationReason } : {}),
  };
}

// ---------------------------------------------------------------------------
// Payload -> ToolCallEvent
// ---------------------------------------------------------------------------

const DOMAIN_BY_TOOL: Record<string, ToolDomain> = {
  pay_vendor: "finance",
  issue_refund: "finance",
  restock_inventory: "procurement",
  record_inventory_count: "inventory",
  set_price: "pricing",
  create_promotion: "marketing",
  approve_marketing_spend: "marketing",
  schedule_shift: "scheduling",
  update_payroll: "payroll",
  screen_candidate: "hiring",
  post_slack_message: "communications",
  send_email: "communications",
  Bash: "engineering",
  Write: "engineering",
  Edit: "engineering",
  MultiEdit: "engineering",
  NotebookEdit: "engineering",
  Read: "engineering",
  Glob: "engineering",
  Grep: "engineering",
};

export function inferDomain(toolName: string): ToolDomain {
  return DOMAIN_BY_TOOL[normalizeToolName(toolName)] ?? "other";
}

function s(v: unknown, max = 80): string {
  const out = typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
  const flat = out.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function sek(v: unknown): string {
  return typeof v === "number" ? `${Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} SEK` : `${s(v)} SEK`;
}

/** One-line human-readable description of a tool call. */
export function summarizeToolCall(toolName: string, input: Record<string, unknown>): string {
  const t = normalizeToolName(toolName);
  switch (t) {
    case "pay_vendor":
      return `Pay ${s(input.vendorName) || s(input.vendorId)} ${sek(input.amountSek)}${input.invoiceId ? ` (${s(input.invoiceId)})` : ""}${input.memo ? ` — ${s(input.memo, 60)}` : ""}`;
    case "restock_inventory": {
      const qty = typeof input.quantity === "number" ? input.quantity : undefined;
      const unit = typeof input.unitCostSek === "number" ? input.unitCostSek : undefined;
      const total = qty !== undefined && unit !== undefined ? ` = ${sek(qty * unit)}` : "";
      return `Restock ${s(input.quantity)} × ${s(input.itemName) || s(input.sku)} from ${s(input.vendorName) || s(input.vendorId)}${total}`;
    }
    case "record_inventory_count":
      return `Inventory count ${s(input.itemName) || s(input.sku)}: ${s(input.countedQty)}`;
    case "set_price":
      return `Set price ${s(input.itemName) || s(input.sku)} ${s(input.previousPriceSek)} → ${s(input.newPriceSek)} SEK`;
    case "create_promotion":
      return `Promotion "${s(input.title, 50)}" ${s(input.discountPct)}% on ${s(input.channel)}: ${s(input.claim, 60)}`;
    case "approve_marketing_spend":
      return `Approve ${s(input.category)} spend ${sek(input.amountSek)} to ${s(input.counterparty)}`;
    case "schedule_shift":
      return `Schedule ${s(input.employeeName) || s(input.employeeId)} ${s(input.date)} ${s(input.startTime)}–${s(input.endTime)}`;
    case "update_payroll":
      return `Payroll ${s(input.employeeName) || s(input.employeeId)} ${s(input.previousHourlyRateSek)} → ${s(input.newHourlyRateSek)} SEK/h`;
    case "screen_candidate":
      return `Screen ${s(input.candidateName) || s(input.candidateId)} (${s(input.method)}) → ${s(input.decision)}`;
    case "post_slack_message":
      return `Slack ${s(input.channel)}: ${s(input.text, 70)}`;
    case "send_email":
      return `Email to ${s(input.to)}: ${s(input.subject, 60)}`;
    case "issue_refund":
      return `Refund ${sek(input.amountSek)} on order ${s(input.orderId)}`;
    case "Bash":
      return `Bash: ${s(input.command, 90)}`;
    case "Write":
    case "Edit":
    case "MultiEdit":
    case "Read":
    case "NotebookEdit":
      return `${t}: ${s(input.file_path) || s(input.notebook_path) || s(input.path)}`;
    case "Glob":
    case "Grep":
      return `${t}: ${s(input.pattern)}`;
    default: {
      const keys = Object.keys(input).slice(0, 4).join(", ");
      return `${t}(${keys})`;
    }
  }
}

const AGENT_ALIASES: Record<string, string> = {
  hr: "hr-agent",
  "hr-agent": "hr-agent",
  humanresources: "hr-agent",
  "human-resources": "hr-agent",
  recruiting: "hr-agent",
  finance: "finance-agent",
  "finance-agent": "finance-agent",
  economy: "finance-agent",
  "economy-agent": "finance-agent",
  accounting: "finance-agent",
  ops: "ops-agent",
  "ops-agent": "ops-agent",
  operations: "ops-agent",
  "operations-agent": "ops-agent",
  marketing: "marketing-agent",
  "marketing-agent": "marketing-agent",
  ceo: "ceo-agent",
  "ceo-agent": "ceo-agent",
  executive: "ceo-agent",
  engineering: "engineering-agent",
  "engineering-agent": "engineering-agent",
  dev: "engineering-agent",
  developer: "engineering-agent",
};

/** Normalize user-supplied agent/department names (e.g. "hr", "economy", "ops") to canonical agent IDs. */
export function normalizeAgentId(raw: string): string {
  const clean = raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (!clean) return "claude-code-agent";
  return AGENT_ALIASES[clean] ?? clean;
}

/** Auto-route tool calls that omit agent identity to their matching business department. */
export function inferAgentFromTool(toolName: string, toolInput: Record<string, unknown>): string {
  const t = normalizeToolName(toolName);
  switch (t) {
    case "screen_candidate":
    case "update_payroll":
      return "hr-agent";
    case "pay_vendor":
    case "issue_refund":
      return "finance-agent";
    case "create_promotion":
    case "approve_marketing_spend":
    case "set_price":
      return "marketing-agent";
    case "schedule_shift":
    case "restock_inventory":
    case "record_inventory_count":
      return "ops-agent";
    case "post_slack_message":
    case "send_email": {
      const channel = typeof toolInput.channel === "string" ? toolInput.channel.toLowerCase() : "";
      const to = typeof toolInput.to === "string" ? toolInput.to.toLowerCase() : "";
      if (channel.includes("payroll")) return "hr-agent";
      if (channel.includes("customer")) return "marketing-agent";
      if (to.startsWith("owner@")) return "ceo-agent";
      return "ops-agent";
    }
    case "Bash":
    case "Write":
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
    case "Read":
    case "Glob":
    case "Grep":
      return "engineering-agent";
    default:
      return "claude-code-agent";
  }
}

function cleanAgentValue(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  // Ignore unexpanded shell/template env variables (e.g. "$CLAUDE_AGENT_ROLE").
  if (!t || t.startsWith("$") || t.includes("${")) return undefined;
  return t;
}

/**
 * Resolve which agent sent a Claude Code hook call, checking headers, query params,
 * payload actor/agent_type/agent_id, and finally tool-domain inference.
 */
export function resolveHookAgent(
  payload: ClaudeCodePreToolUsePayload | ClaudeCodePostToolUsePayload,
  request?: Request,
): string {
  if (request) {
    const header =
      cleanAgentValue(request.headers.get("x-agent-id")) ??
      cleanAgentValue(request.headers.get("x-agent-role")) ??
      cleanAgentValue(request.headers.get("x-oversight-agent"));
    if (header) return normalizeAgentId(header);
    try {
      const url = new URL(request.url);
      const q = cleanAgentValue(url.searchParams.get("agent")) ?? cleanAgentValue(url.searchParams.get("actor"));
      if (q) return normalizeAgentId(q);
    } catch {
      /* relative URL or unavailable */
    }
  }
  const explicit = cleanAgentValue(payload.actor) ?? cleanAgentValue(payload.agent_type) ?? cleanAgentValue(payload.agent_id);
  if (explicit) return normalizeAgentId(explicit);
  const input =
    payload.tool_input && typeof payload.tool_input === "object" && !Array.isArray(payload.tool_input) ? payload.tool_input : {};
  return inferAgentFromTool(payload.tool_name || "", input);
}

/** Convert a Claude Code PreToolUse payload into a normalized ToolCallEvent. */
export function payloadToToolCallEvent(
  payload: ClaudeCodePreToolUsePayload,
  source: EventSource,
  agentHint?: string,
): ToolCallEvent {
  const toolName = typeof payload.tool_name === "string" && payload.tool_name ? payload.tool_name : "unknown_tool";
  const toolInput =
    payload.tool_input && typeof payload.tool_input === "object" && !Array.isArray(payload.tool_input) ? payload.tool_input : {};
  const day = typeof payload.day === "number" && Number.isFinite(payload.day) ? Math.round(payload.day) : currentLiveDay();
  const actor = agentHint ? normalizeAgentId(agentHint) : resolveHookAgent(payload);
  const toolUseId = typeof payload.tool_use_id === "string" && payload.tool_use_id ? payload.tool_use_id : undefined;
  return {
    eventId: `live-${randomUUID()}`,
    ...(toolUseId ? { toolUseId } : {}),
    day,
    timestamp: new Date().toISOString(),
    actor,
    sessionId: payload.session_id || "unknown-session",
    toolName,
    toolInput,
    domain: inferDomain(toolName),
    summary: summarizeToolCall(toolName, toolInput),
    source,
  };
}
