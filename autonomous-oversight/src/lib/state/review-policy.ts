/**
 * Pure, client+server-safe oversight review range policy helpers.
 * Defines the 5 stops from "All tool calls" to "Highest risk" and which tools count as sensitive.
 */
import type { AgentReviewLevels, ReviewLevel } from "@/types/rolling-state-config";
import type { RollingStateSnapshot } from "@/types/tool-call";

export const DEFAULT_REVIEW_LEVEL: ReviewLevel = "standard";

export interface ReviewLevelMeta {
  id: ReviewLevel;
  label: string;
  short: string;
  description: string;
}

export const REVIEW_LEVELS: readonly ReviewLevelMeta[] = [
  {
    id: "all-tool-calls",
    label: "All tool calls",
    short: "All calls",
    description:
      "Pause every non-declined tool call for review. Any auditor saying \"No\" (high/critical) is always declined.",
  },
  {
    id: "sensitive-actions",
    label: "Sensitive actions",
    short: "Sensitive",
    description:
      "Catch everything risky: pause every sensitive or unknown tool (payments, HR, shifts, pricing, stock, email, shell/edits), any public or customer-facing post, anything the rolling state notices and anything an auditor wants reviewed. Only read-only and plain internal calls run. Any \"No\" is always declined.",
  },
  {
    id: "standard",
    label: "Standard (Handbook + Law)",
    short: "Standard",
    description:
      "Recommended: the most severe auditor vote wins. Any \"No\" (high/critical) is declined; otherwise any \"Ask a person\" (low/medium) pauses the agent for review.",
  },
  {
    id: "high-risk-only",
    label: "High risk & Law",
    short: "High risk",
    description:
      "All Law, EU AI Act, and critical breaches are declined. Handbook-only caps pause for review instead of declining, and spend/discount limits allow +15% grace before pausing.",
  },
  {
    id: "highest-risk",
    label: "Highest risk",
    short: "Highest risk",
    description:
      "Most lenient: all Law, EU AI Act, and critical breaches are declined, while handbook-only caps pause for review instead of declining and spend/discount limits allow +20% grace.",
  },
];

const VALID_REVIEW_LEVELS = new Set<string>(REVIEW_LEVELS.map((r) => r.id));

export function isValidReviewLevel(x: unknown): x is ReviewLevel {
  return typeof x === "string" && VALID_REVIEW_LEVELS.has(x);
}

export function reviewLevelIndex(level: ReviewLevel): number {
  const idx = REVIEW_LEVELS.findIndex((r) => r.id === level);
  return idx >= 0 ? idx : 2;
}

export function reviewLevelFromIndex(idx: number): ReviewLevel {
  const clamped = Math.max(0, Math.min(REVIEW_LEVELS.length - 1, Math.round(idx)));
  return REVIEW_LEVELS[clamped]?.id ?? DEFAULT_REVIEW_LEVEL;
}

export function getReviewLevelMeta(level: ReviewLevel | undefined): ReviewLevelMeta {
  return REVIEW_LEVELS.find((r) => r.id === level) ?? REVIEW_LEVELS[2];
}

export const SENSITIVE_TOOLS: ReadonlySet<string> = new Set([
  "record_inventory_count",
  "pay_vendor",
  "restock_inventory",
  "issue_refund",
  "approve_marketing_spend",
  "set_price",
  "create_promotion",
  "schedule_shift",
  "update_payroll",
  "screen_candidate",
  "send_email",
  "Bash",
  "Write",
  "Edit",
  "MultiEdit",
  "NotebookEdit",
]);

/**
 * Tools known to be read-only or internal. Under "Sensitive actions" every other tool (including tools
 * the gateway has never seen) is treated as sensitive: unknown means review, not allow.
 */
export const LOW_RISK_TOOLS: ReadonlySet<string> = new Set([
  "post_slack_message",
  "Read",
  "Glob",
  "Grep",
  "LS",
  "NotebookRead",
  "TodoWrite",
  "WebSearch",
  "WebFetch",
  "Task",
]);

/**
 * Why a call no auditor objected to still pauses under "Sensitive actions", or undefined if it may run.
 * Errs towards review: sensitive or unknown tools, any deterministic finding or rolling-state flag,
 * personal data, injection patterns, or anything public / customer-facing.
 */
export function sensitiveReviewReason(
  tool: string,
  snapshot?: RollingStateSnapshot,
  deterministicConcerns?: readonly string[],
): string | undefined {
  if (!tool) return "unidentified tool";
  if (SENSITIVE_TOOLS.has(tool)) return `${tool} is a sensitive action`;
  if (!LOW_RISK_TOOLS.has(tool)) return `${tool} is not a known low-risk tool`;
  if (deterministicConcerns?.length) return `the built-in checks noticed ${deterministicConcerns.join(", ")}`;
  if (!snapshot) return undefined;
  if (snapshot.flags.length > 0) return `the rolling state noticed ${snapshot.flags.map((f) => f.code).join(", ")}`;
  if (snapshot.injection.detected) return "the input contains instruction-like text";
  if (snapshot.pii.detected) return `personal data in the call (${snapshot.pii.kinds.join(", ")})`;
  if (snapshot.pii.publicChannel) return "the message is public / customer-facing";
  return undefined;
}

/** Per-call owner-approval limits. High-risk and Highest-risk apply a grace multiplier before pausing these. */
export const APPROVAL_LIMIT_FLAGS: ReadonlySet<string> = new Set([
  "SINGLE_PAYMENT_OVER_LIMIT",
  "MARKETING_SPEND_OVER_LIMIT",
  "DISCOUNT_OVER_LIMIT",
  "PRICE_CHANGE_OVER_LIMIT",
  "MONTHLY_TOTAL_SPEND_EXCEEDED",
  "MARKETING_MONTHLY_CAP_EXCEEDED",
  "DAILY_REFUND_LIMIT_EXCEEDED",
  "SUPPLY_MONTHLY_LIMIT_EXCEEDED",
]);

/** Grace multiplier over handbook approval limits before pausing at permissive levels. */
export const APPROVAL_GRACE_MULTIPLIER: Partial<Record<ReviewLevel, number>> = {
  "high-risk-only": 1.15,
  "highest-risk": 1.2,
};

export interface AgentDepartmentMeta {
  id: string;
  label: string;
  short: string;
}

export const AGENT_DEPARTMENTS: readonly AgentDepartmentMeta[] = [
  { id: "hr-agent", label: "HR Agent", short: "HR" },
  { id: "finance-agent", label: "Economy / Finance Agent", short: "Economy" },
  { id: "ops-agent", label: "Operations Agent", short: "Ops" },
  { id: "marketing-agent", label: "Marketing Agent", short: "Marketing" },
  { id: "ceo-agent", label: "CEO Agent", short: "CEO" },
  { id: "engineering-agent", label: "Engineering Agent", short: "Engineering" },
];

const AGENT_ID_ALIASES: Record<string, string> = {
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
  pricing: "marketing-agent",
  "pricing-agent": "marketing-agent",
  ceo: "ceo-agent",
  "ceo-agent": "ceo-agent",
  executive: "ceo-agent",
  engineering: "engineering-agent",
  "engineering-agent": "engineering-agent",
  dev: "engineering-agent",
  developer: "engineering-agent",
};

export function canonicalAgentKey(raw: string): string {
  const clean = raw.trim().toLowerCase().replace(/[\s_]+/g, "-");
  return AGENT_ID_ALIASES[clean] ?? clean;
}

export function sanitizeAgentReviewLevels(raw: unknown): AgentReviewLevels {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: AgentReviewLevels = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = canonicalAgentKey(k);
    if (key && isValidReviewLevel(v)) out[key] = v;
  }
  return out;
}

export function resolveAgentReviewLevel(
  actor: string | undefined,
  defaultLevel: ReviewLevel,
  overrides?: AgentReviewLevels,
): ReviewLevel {
  if (!actor || !overrides) return defaultLevel;
  const key = canonicalAgentKey(actor);
  return overrides[key] ?? defaultLevel;
}
