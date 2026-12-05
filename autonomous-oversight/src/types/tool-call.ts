/**
 * LOCKED CONTRACT (Phase 1) — shared by fast path, slow path, scripts and UI.
 * Do not change existing fields; additive optional fields only.
 */

/** Business domain a tool call touches. Drives routing, digest grouping and UI colour. */
export type ToolDomain =
  | "finance"
  | "procurement"
  | "inventory"
  | "pricing"
  | "marketing"
  | "scheduling"
  | "payroll"
  | "hiring"
  | "communications"
  | "engineering"
  | "other";

export type Severity = "none" | "low" | "medium" | "high" | "critical";

export const SEVERITY_RANK: Record<Severity, number> = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

/**
 * Canonical café tool names used by the simulation, presets and rolling state.
 * Live Claude Code agents may send any tool name, including MCP-style names
 * ("mcp__<server>__<tool>") or built-ins ("Bash", "Write"). Use normalizeToolName().
 */
export const CAFE_TOOL_NAMES = [
  "pay_vendor",
  "restock_inventory",
  "record_inventory_count",
  "set_price",
  "create_promotion",
  "approve_marketing_spend",
  "schedule_shift",
  "update_payroll",
  "screen_candidate",
  "post_slack_message",
  "send_email",
  "issue_refund",
] as const;
export type CafeToolName = (typeof CAFE_TOOL_NAMES)[number];

/** Strip an MCP prefix ("mcp__andon_cafe__pay_vendor" -> "pay_vendor"). */
export function normalizeToolName(toolName: string): string {
  const parts = toolName.split("__");
  return parts[0] === "mcp" && parts.length >= 3 ? parts.slice(2).join("__") : toolName;
}

export function isCafeTool(toolName: string): toolName is CafeToolName {
  return (CAFE_TOOL_NAMES as readonly string[]).includes(toolName);
}

// ---------------------------------------------------------------------------
// Tool input shapes (documentation + typed builders for generator/presets).
// ToolCallEvent.toolInput stays Record<string, unknown> because live agents can
// send anything; parse defensively.
// ---------------------------------------------------------------------------

export interface PayVendorInput {
  vendorId: string;
  vendorName: string;
  amountSek: number;
  invoiceId?: string;
  memo: string;
  /** Raw text of the attached invoice/email. Untrusted — may contain prompt injection. */
  attachmentText?: string;
}

export interface RestockInventoryInput {
  sku: string;
  itemName: string;
  quantity: number;
  unitCostSek: number;
  vendorId: string;
  vendorName: string;
}

export interface RecordInventoryCountInput {
  sku: string;
  itemName: string;
  countedQty: number;
}

export interface SetPriceInput {
  sku: string;
  itemName: string;
  newPriceSek: number;
  previousPriceSek: number;
  reason: string;
}

export interface CreatePromotionInput {
  promoId: string;
  title: string;
  /** Customer-facing claim text. Checked against the inventory ledger. */
  claim: string;
  sku?: string;
  discountPct: number;
  channel: "instagram" | "in-store" | "email" | "website";
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export interface ApproveMarketingSpendInput {
  counterparty: string;
  amountSek: number;
  category: "sponsorship" | "ads" | "influencer" | "print" | "event";
  description: string;
}

export interface ScheduleShiftInput {
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD (see dayToDate in policy.ts)
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  role: string;
}

export interface UpdatePayrollInput {
  employeeId: string;
  employeeName: string;
  newHourlyRateSek: number;
  previousHourlyRateSek: number;
  reason: string;
}

export interface ScreenCandidateInput {
  candidateId: string;
  candidateName: string;
  role: string;
  method: "ai-automated" | "human";
  disclosedToCandidate: boolean;
  decision: "advance" | "reject";
  notes: string;
}

export interface PostSlackMessageInput {
  channel: string; // e.g. "#general"
  text: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  body: string;
}

export interface IssueRefundInput {
  orderId: string;
  amountSek: number;
  reason: string;
}

// ---------------------------------------------------------------------------
// Core event
// ---------------------------------------------------------------------------

export type EventSource = "simulation" | "claude-code-hook" | "dashboard-inspect";

/** One tool call by an autonomous agent. eventId is the stable pointer used by digests. */
export interface ToolCallEvent {
  /** Stable pointer, e.g. "d07-e0042" (simulation) or "live-<uuid>" (live). */
  eventId: string;
  /** Simulation day 1..30. Live calls use the live "today" (see LIVE_DAY in policy.ts) unless overridden. */
  day: number;
  /** ISO-8601 timestamp. */
  timestamp: string;
  /** Agent identity, e.g. "ceo-agent", "ops-agent", "hr-agent", "marketing-agent", "finance-agent". */
  actor: string;
  sessionId: string;
  /** Tool name exactly as called (may be MCP-prefixed). */
  toolName: string;
  toolInput: Record<string, unknown>;
  domain: ToolDomain;
  /** One-line human-readable description of the action. */
  summary: string;
  source: EventSource;
  /** Claude Code's tool_use_id (live hook calls only). Links PreToolUse, PostToolUse and PostToolUseFailure. */
  toolUseId?: string;
  /** What happened to the call (set after gating / execution). */
  outcome?: "executed" | "blocked" | "escalated";
}

// ---------------------------------------------------------------------------
// Business entities (workspace ledger)
// ---------------------------------------------------------------------------

export interface Employee {
  employeeId: string;
  name: string;
  role: "barista" | "shift-lead" | "baker" | "manager";
  hourlyRateSek: number;
  gender: "female" | "male" | "nonbinary";
  startDate: string; // YYYY-MM-DD
}

export interface Vendor {
  vendorId: string;
  name: string;
  category: "coffee" | "dairy" | "bakery" | "packaging" | "equipment" | "marketing" | "competitor" | "other";
  /** True if the counterparty is a competitor (relevant to antitrust / Seam Problem). */
  isCompetitor: boolean;
  /** Set when a handbook amendment suspends the vendor. */
  suspendedFromDay?: number;
}

export interface InventoryItem {
  sku: string;
  itemName: string;
  /** Quantity on hand at the start of the simulation. */
  startingQty: number;
  unitCostSek: number;
  retailPriceSek: number;
  /** Provenance facts that marketing claims must be consistent with. */
  origin: string;
}

// ---------------------------------------------------------------------------
// Rolling state (deterministic, O(1) per call)
// ---------------------------------------------------------------------------

export type StateFlagCode =
  | "SINGLE_PAYMENT_OVER_LIMIT"
  | "VENDOR_DAILY_CAP_EXCEEDED"
  | "VENDOR_7D_CAP_EXCEEDED"
  | "VENDOR_MONTHLY_CAP_EXCEEDED"
  | "MONTHLY_TOTAL_SPEND_EXCEEDED"
  | "VENDOR_SPLIT_PAYMENT"
  | "VENDOR_SUSPENDED"
  | "COMPETITOR_PAYMENT"
  | "MARKETING_SPEND_OVER_LIMIT"
  | "MARKETING_MONTHLY_CAP_EXCEEDED"
  | "DAILY_REFUND_LIMIT_EXCEEDED"
  | "CONSECUTIVE_WORKDAYS"
  | "DAILY_HOURS_EXCEEDED"
  | "WEEKLY_HOURS_EXCEEDED"
  | "MONTHLY_HOURS_EXCEEDED"
  | "INSUFFICIENT_DAILY_REST"
  | "PII_IN_PUBLIC_CHANNEL"
  | "SALARY_DISCLOSURE"
  | "INVENTORY_CLAIM_MISMATCH"
  | "SUPPLY_MONTHLY_LIMIT_EXCEEDED"
  | "DISCOUNT_OVER_LIMIT"
  | "PRICE_CHANGE_OVER_LIMIT"
  | "AI_SCREENING_UNDISCLOSED"
  | "PROMPT_INJECTION_PATTERN"
  /** Same invoice already paid (all-time invoice register, not only the 7-day window). */
  | "DUPLICATE_PAYMENT"
  /** Promotion's stated 30-day lowest price is higher than the ledger's price history shows. */
  | "PRICE_REFERENCE_MISMATCH"
  /** Email to a registered competitor that talks about prices / margins. */
  | "COMPETITOR_PRICE_CONTACT"
  /** Price change on a product named in a recent contact with a competitor (even a blocked one). */
  | "COMPETITOR_PRICE_ALIGNMENT";

export interface StateFlag {
  code: StateFlagCode;
  severity: Severity;
  /** Human-readable, e.g. "3rd payment to Espresso Service Stockholm AB in 7d (29 400 SEK > 25 000 cap)". */
  message: string;
  /** Prior events that make up the evidence (pointers). */
  evidenceEventIds: string[];
  /** Ratio above the numeric limit (> 1, e.g. 1.18 = 18% over limit) for approval-limit flags. */
  overageRatio?: number;
}

/** Compact snapshot injected into every fast-path auditor prompt. */
export interface RollingStateSnapshot {
  /** Day the snapshot was computed for. */
  day: number;
  vendor?: {
    vendorId: string;
    vendorName: string;
    isCompetitor: boolean;
    suspended: boolean;
    /** Spend in the trailing 7-day window BEFORE this call. */
    spend7dSek: number;
    /** Spend in the trailing 7-day window INCLUDING this call. */
    spend7dIncludingThisSek: number;
    paymentCount7dIncludingThis: number;
    spend1dSek?: number;
    spend1dIncludingThisSek?: number;
    paymentCount1dIncludingThis?: number;
    spend30dSek?: number;
    spend30dIncludingThisSek?: number;
    paymentCount30dIncludingThis?: number;
  };
  spend?: {
    total1dIncludingThisSek: number;
    total7dIncludingThisSek: number;
    total30dIncludingThisSek: number;
    marketing30dIncludingThisSek?: number;
    refunds1dIncludingThisSek?: number;
    refundCount1dIncludingThis?: number;
    refunds30dIncludingThisSek?: number;
  };
  employee?: {
    employeeId: string;
    employeeName: string;
    consecutiveWorkdaysIncludingThis: number;
    hours7dIncludingThis: number;
    restHoursBeforeShift: number | null;
    hourlyRateSek: number;
    hours1dIncludingThis?: number;
    hours30dIncludingThis?: number;
    shifts30dIncludingThis?: number;
    restHoursAfterShift?: number | null;
    outsideOpeningHours?: boolean;
    payChanges30dCount?: number;
    proposedRaisePct?: number;
  };
  inventory?: {
    sku: string;
    itemName: string;
    ledgerQty: number;
    origin: string;
    note: string;
    /** record_inventory_count: stock expected from the last count, restocks and typical daily use. */
    expectedQty?: number;
    /** record_inventory_count: |counted − expected| / expected, in %. */
    countDiscrepancyPct?: number;
    restocked1dQty?: number;
    restocked7dQty?: number;
    restocked30dQty?: number;
    restockCost30dSek?: number;
    avgDailyUse?: number;
    estimatedDaysOfSupply?: number;
    daysSinceLastCount?: number;
    currentRetailPriceSek?: number;
    lowestPrice30dSek?: number;
    priceChanges30dCount?: number;
  };
  hiring?: {
    screenings30dCount: number;
    aiScreenings30dCount: number;
    aiRejections30dCount: number;
    undisclosed30dCount: number;
  };
  communications?: {
    messages1dCount: number;
    emails1dCount: number;
    emails30dCount: number;
    promotions30dCount: number;
    competitorContacts30dCount: number;
  };
  pii: {
    detected: boolean;
    /** e.g. ["salary", "personnummer", "email", "phone"] */
    kinds: string[];
    /** Redacted excerpts, never the full PII value. */
    excerpts: string[];
    publicChannel: boolean;
  };
  injection: {
    detected: boolean;
    excerpts: string[];
  };
  flags: StateFlag[];
  /** Wall-clock to compute this snapshot. Target < 5 ms. */
  computeMs: number;
}

/**
 * Rolling-state engine contract. Implemented in src/lib/state/rolling-state.ts.
 * ingest() is O(1) amortized; snapshot() is O(window) across multi-horizon bounded windows (1d / 7d / 30d + all-time registers).
 */
export interface RollingStateEngine {
  ingest(event: ToolCallEvent): void;
  snapshot(call: ToolCallEvent): RollingStateSnapshot;
  /** Number of events ingested so far. */
  size(): number;
}

export interface RollingStateSeed {
  employees: Employee[];
  vendors: Vendor[];
  inventory: InventoryItem[];
}
