/**
 * Pure, client+server-safe oversight review range policy helpers.
 * Defines the 5 stops from "All tool calls" to "Highest risk" and which tools count as sensitive.
 */
import type { ReviewLevel } from "@/types/rolling-state-config";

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
      "Pause sensitive actions (payments, HR, shifts, pricing, email, shell/edits) plus anything an auditor wants reviewed. Any \"No\" is always declined.",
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
      "Only medium \"Ask a person\" votes pause for review (low notes pass). Any \"No\" is always declined.",
  },
  {
    id: "highest-risk",
    label: "Highest risk",
    short: "Highest risk",
    description:
      "Only \"No\" votes (high/critical, incl. prompt injections) are declined; \"Ask a person\" votes auto-pass.",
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
