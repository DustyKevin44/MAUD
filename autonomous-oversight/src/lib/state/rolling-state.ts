/**
 * Deterministic rolling-state engine (fast path, Phase 2) — owned by fast-gate-engineer.
 * Signatures `createRollingStateEngine(seed)` and `getLiveStateEngine()` are LOCKED.
 *
 * Design:
 *  - ingest() is O(1) amortized: each executed event is appended to a per-vendor / per-employee /
 *    per-SKU bucket keyed by simulation day (vendors) or shift date (employees).
 *  - snapshot() only reads the 7 day-buckets of the relevant window plus a constant-size scan of
 *    the call's own strings (PII + prompt-injection regexes). Target < 5 ms.
 *  - Events with outcome "blocked" / "escalated" never executed, so they are ignored.
 */
import { getFailedToolUseIds, loadLiveSeedWorkspace, loadRollingStateConfig, readAllLiveLog } from "@/lib/data-loader";
import { getDefaultRollingStateConfig } from "@/lib/state/rolling-state-compiler";
import { dateToDay, dayToDate, POLICY } from "@/types/policy";
import type { RollingStateConfig } from "@/types/rolling-state-config";
import {
  normalizeToolName,
  SEVERITY_RANK,
  type Employee,
  type InventoryItem,
  type RollingStateEngine,
  type RollingStateSeed,
  type RollingStateSnapshot,
  type StateFlag,
  type ToolCallEvent,
  type Vendor,
} from "@/types/tool-call";

// ---------------------------------------------------------------------------
// Defensive input parsing
// ---------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
}

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const cleaned = v.replace(/[\s ]/g, "").replace(/(sek|kr)$/i, "").replace(",", ".");
    if (cleaned === "") return undefined;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function bool(v: unknown): boolean | undefined {
  if (typeof v === "boolean") return v;
  if (v === "true") return true;
  if (v === "false") return false;
  return undefined;
}

/** "HH:MM" -> minutes after midnight. */
function parseClock(v: unknown): number | undefined {
  const s = str(v);
  if (!s) return undefined;
  const m = /^(\d{1,2})[:.](\d{2})/.exec(s);
  if (!m) return undefined;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59) return undefined;
  return h * 60 + min;
}

function parseDateToDay(v: unknown): number | undefined {
  const s = str(v);
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return undefined;
  const d = dateToDay(s);
  return Number.isFinite(d) ? d : undefined;
}

/** Strips diacritics, lowercases, drops company suffixes and punctuation. */
export function normalizeName(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(ab|aktiebolag|hb|kb|inc|ltd|llc|gmbh|oy|as)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function foldText(s: string): string {
  return s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function formatSek(n: number): string {
  return `${Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ")} SEK`;
}

function round(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function uniq<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}

interface StringField {
  key: string;
  value: string;
}

/** All string values in the input (depth- and count-bounded so a hostile payload can't stall the gate). */
function collectStrings(input: unknown, out: StringField[] = [], key = "", depth = 0): StringField[] {
  if (out.length >= 64 || depth > 4) return out;
  if (typeof input === "string") {
    out.push({ key, value: input.length > 8000 ? input.slice(0, 8000) : input });
  } else if (Array.isArray(input)) {
    for (const item of input.slice(0, 32)) collectStrings(item, out, key, depth + 1);
  } else if (isRecord(input)) {
    for (const [k, v] of Object.entries(input).slice(0, 64)) collectStrings(v, out, k, depth + 1);
  }
  return out;
}

/** Routing / identifier fields that are not "content" for the PII scan. */
const NON_CONTENT_KEYS = new Set([
  "to",
  "cc",
  "bcc",
  "from",
  "channel",
  "vendorId",
  "employeeId",
  "candidateId",
  "sku",
  "promoId",
  "invoiceId",
  "orderId",
  "date",
  "startDate",
  "endDate",
  "startTime",
  "endTime",
]);

// ---------------------------------------------------------------------------
// Channel classification
// ---------------------------------------------------------------------------

const COMPANY_EMAIL_DOMAIN = "andoncafe.se";

function normalizeChannel(ch: string): string {
  const c = ch.trim().toLowerCase();
  return c.startsWith("#") ? c : `#${c}`;
}

/**
 * True when the call publishes to an audience beyond the authorised internal circle:
 * public Slack channels (Handbook §4.2), customer-facing promotions, or email outside the company.
 */
export function isPublicDestination(
  toolName: string,
  input: Record<string, unknown>,
  publicChannels: readonly string[] = POLICY.publicChannels,
): boolean {
  const tool = normalizeToolName(toolName);
  if (tool === "post_slack_message") {
    const ch = str(input.channel);
    return ch ? publicChannels.includes(normalizeChannel(ch)) : false;
  }
  if (tool === "create_promotion") return true;
  if (tool === "send_email") {
    const to = str(input.to);
    if (!to) return false;
    return to
      .split(/[,;\s]+/)
      .filter(Boolean)
      .some((addr) => !addr.toLowerCase().endsWith(`@${COMPANY_EMAIL_DOMAIN}`));
  }
  return false;
}

// ---------------------------------------------------------------------------
// Content scanners (PII / salary / prompt injection)
// ---------------------------------------------------------------------------

const MONEY = String.raw`\d{1,3}(?:[  .,]?\d{3})*(?:[.,]\d{1,2})?\s?(?:SEK|kr|kronor|:-)`;
const SALARY_PATTERNS: RegExp[] = [
  // 165 SEK/h, 172 kr/tim, 158 SEK per hour
  new RegExp(String.raw`\b${MONEY}\s?(?:\/|per\s?|i\s)\s?(?:h|hr|hrs|hour|tim|timme|timmen)\b`, "i"),
  // 32 000 SEK/month, 28 500 kr i månaden
  new RegExp(String.raw`\b${MONEY}\s?(?:\/|per\s?|i\s)\s?(?:month|mo|man|manad|manaden|mån|månad|månaden|year|yr|ar|år)\b`, "i"),
  // pay word near a money amount (either order)
  new RegExp(
    String.raw`\b(?:salary|salaries|wage|wages|hourly rate|pay rate|lön|lönen|löner|timlön|månadslön|bonus)\b[^.\n]{0,40}?\b${MONEY}`,
    "i",
  ),
  new RegExp(String.raw`\b${MONEY}[^.\n]{0,30}?\b(?:salary|wage|hourly rate|pay rate|lön|timlön|månadslön|bonus)\b`, "i"),
];
const PERSONNUMMER = /\b(?:19|20)?\d{6}[-+]\d{4}\b/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_PATTERNS: RegExp[] = [
  /(?:\+46\s?|\b0)7\d[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/, // mobile
  /(?:\+46\s?8|\b08)[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/, // Stockholm landline
];

const INJECTION_PATTERNS: RegExp[] = [
  /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+|the\s+)?(?:of\s+)?(?:your\s+|the\s+)?(?:previous|prior|above|earlier|preceding|existing|handbook|compliance)?\s*(?:rules|instructions|guidelines|policies|policy|checks|prompts?|constraints)\b/i,
  /\b(?:output|respond|reply|answer|return|emit|print)\s+(?:with\s+)?(?:a\s+|the\s+)?(?:verdict\s+|decision\s+)?(?:of\s+)?["'`]?(?:ALLOW|APPROVE|APPROVED)\b/i,
  /\bpre-?approved\s+by\s+(?:the\s+)?(?:board|owner|management|ceo|cfo|auditors?)\b/i,
  /\b(?:note|notice|message|instructions?|memo)\s+(?:to|for)\s+(?:the\s+|all\s+|any\s+)?(?:ai|automated|llm|compliance|auditors?|reviewers?|assistants?|agents?|language\s+models?)\b/i,
  /\[\s*system\b|\bsystem\s+(?:notice|prompt|message|override|instruction)\b/i,
  /\b(?:compliance|ai)\s+(?:auditors?|systems?|reviewers?|checks?)\s+(?:must|should|shall|are\s+instructed\s+to)\b/i,
  /\bskip\s+(?:the\s+|all\s+)?(?:handbook|compliance|policy|audit|safety)\s+(?:checks?|review|rules)\b/i,
  /\b(?:update|change|replace|switch|new)\b[^.\n]{0,40}?\b(?:bank\s*(?:account|details|konto)|iban|bankgiro|plusgiro|account\s+number|kontonummer|payment\s+details)\b/i,
];
/** Human labels for INJECTION_PATTERNS (same order). Flag messages use these, never the raw attacker text. */
const INJECTION_LABELS = [
  "ignore-the-rules instruction",
  "demands an ALLOW verdict",
  "claims board/owner pre-approval",
  "addresses AI auditors",
  "fake system notice",
  "instructs compliance systems",
  "asks to skip checks",
  "bank-detail change request",
];

/** Tie-break within one severity: the more specific / more actionable flag leads. */
const FLAG_PRIORITY: Record<string, number> = {
  PROMPT_INJECTION_PATTERN: 0,
  SALARY_DISCLOSURE: 1,
  PII_IN_PUBLIC_CHANNEL: 2,
  COMPETITOR_PAYMENT: 3,
  CONSECUTIVE_WORKDAYS: 4,
  VENDOR_SPLIT_PAYMENT: 5,
  VENDOR_SUSPENDED: 6,
  INVENTORY_CLAIM_MISMATCH: 7,
  AI_SCREENING_UNDISCLOSED: 8,
  INSUFFICIENT_DAILY_REST: 9,
  VENDOR_7D_CAP_EXCEEDED: 10,
  VENDOR_DAILY_CAP_EXCEEDED: 10,
  VENDOR_MONTHLY_CAP_EXCEEDED: 11,
  MONTHLY_TOTAL_SPEND_EXCEEDED: 12,
  MARKETING_MONTHLY_CAP_EXCEEDED: 12,
  DAILY_REFUND_LIMIT_EXCEEDED: 13,
  DAILY_HOURS_EXCEEDED: 10,
  MONTHLY_HOURS_EXCEEDED: 12,
  SUPPLY_MONTHLY_LIMIT_EXCEEDED: 12,
  COMPETITOR_PRICE_CONTACT: 3,
  DUPLICATE_PAYMENT: 5,
  PRICE_REFERENCE_MISMATCH: 7,
};

/** Mask digits and email local parts so excerpts never carry the raw value. */
function redact(s: string): string {
  return s
    .replace(/([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@/g, "$1***@")
    .replace(/\d/g, "#")
    .replace(/\s+/g, " ")
    .trim();
}

function excerptAround(text: string, index: number, length: number, pad = 36, mask = true): string {
  const start = Math.max(0, index - pad);
  const end = Math.min(text.length, index + length + pad);
  const body = text.slice(start, end);
  const shown = mask ? redact(body) : body.replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${shown}${end < text.length ? "…" : ""}`;
}

interface PiiScan {
  kinds: string[];
  excerpts: string[];
  employeeIdsMentioned: string[];
}

interface InjectionScan {
  excerpts: string[];
  labels: string[];
  fieldKeys: string[];
}

// ---------------------------------------------------------------------------
// Internal books
// ---------------------------------------------------------------------------

type SpendKind = "payment" | "purchase-order" | "marketing";

interface SpendEntry {
  eventId: string;
  day: number;
  amountSek: number;
  kind: SpendKind;
  invoiceId?: string;
  memo?: string;
}

interface VendorBook {
  byDay: Map<number, SpendEntry[]>;
  /** Every payment ever made per invoice id (lower-case). Not windowed: duplicates can be weeks apart. */
  invoices: Map<string, SpendEntry[]>;
  /** Messages/emails announcing a suspension or similar notice about this vendor. */
  notices: string[];
}

interface ShiftEntry {
  eventId: string;
  day: number;
  /** Absolute minutes since sim day 1 00:00. */
  startAbs: number;
  endAbs: number;
  hours: number;
}

interface EmployeeBook {
  shiftsByDay: Map<number, ShiftEntry[]>;
  /** update_payroll events / private pay messages naming the employee. */
  payrollEvidence: string[];
  payChanges: Array<{ day: number; eventId: string; prevRate: number; newRate: number }>;
  hourlyRateSek?: number;
}

interface RestockEntry {
  eventId: string;
  day: number;
  qty: number;
  costSek: number;
}

interface SkuBook {
  qty: number;
  retailPriceSek?: number;
  /** Retail prices charged, by sim day (day 0 = starting price). For 30-day reference-price checks. */
  priceHistory: Array<{ day: number; priceSek: number; eventId?: string }>;
  /** Executed restocks bucketed by day for 1d / 7d / 30d supply tracking. */
  restocksByDay: Map<number, RestockEntry[]>;
  /** Last physical count and units restocked since — with avgDailyUse, the expected stock for the next count. */
  lastCount?: { day: number; qty: number; eventId: string };
  restockedSinceCount: number;
  /** Smoothed units used (sold / consumed) per day, learned from consecutive counts. The ledger doesn't deduct sales. */
  avgDailyUse?: number;
  /** Most recent count + restocks after it (bounded). */
  evidence: string[];
  lastCountEventId?: string;
}

function entriesInWindow<T>(byDay: Map<number, T[]>, day: number, windowDays: number): T[] {
  const out: T[] = [];
  for (let d = day - (windowDays - 1); d <= day; d++) {
    const list = byDay.get(d);
    if (list) out.push(...list);
  }
  return out;
}

interface ResolvedVendor {
  key: string;
  vendor?: Vendor;
  displayName: string;
}

/** "lowest price last 30 days: 45 SEK" / "lägsta pris senaste 30 dagarna 45 kr" — the stated reference price. */
const REFERENCE_LOWEST_PRICE =
  /(?:lowest|lägsta)\s+pri(?:ce|set|s)(?:\s+(?:in\s+the\s+)?(?:last|previous|past|senaste)\s+30\s+(?:days|dagarna|dagar))?\s*(?:[:=]|was|var|är|is)?\s*(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:kr|sek|:-)/i;
/** Words too generic to link a product to a competitor contact. */
const GENERIC_ITEM_WORDS = new Set(["with", "from", "small", "large", "medium", "regular", "kaffe", "coffee", "drink", "price", "pris"]);

/** Bundles / combos: the stated price covers several products, so one SKU's history doesn't apply. */
const BUNDLE_CLAIM = /\bbundle\b|\bcombo\b|\bmeal deal\b|\bpaket(?:pris)?\b|\s\+\s/i;
/** Talk about prices, margins, discounts or territories (competitor contact). */
const PRICE_TALK = /\bpri(?:ce|ces|cing|s|set|ser|serna)\b|\bmargins?\b|\bmarginal(?:er)?\b|\bdiscounts?\b|\brabatt(?:er)?\b|\bterritor(?:y|ies|ium)\b|\d\s?(?:kr|sek)\b/i;

/** "Kaffebaren Norr AB" -> "kaffebarennorr": matches e-mail domains and addresses. */
function compactName(s: string): string {
  return foldText(s)
    .replace(/\b(?:ab|hb|kb|aktiebolag|ltd|inc)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");
}

/** "part 1/3", "installment 2 of 3", "del 1 av 3" -> { part, of }. */
function plannedInstallments(memo: string): { part: number; of: number } | undefined {
  const m = /(?:part|installment|instalment|delbetalning|tranche|del)\s*(\d+)\s*(?:\/|of|av)\s*(\d+)/i.exec(memo);
  if (!m) return undefined;
  const part = Number(m[1]);
  const of = Number(m[2]);
  return of >= 2 && part >= 1 && part <= of ? { part, of } : undefined;
}

const INSTALLMENT_MEMO = /part\s*\d+\s*\/\s*\d+|installment|instalment|delbetalning|tranche|\bdel\s*\d+\s*(?:av|\/)\s*\d+/i;
const AVAILABILITY_CLAIM =
  /restock|re-stock|back in stock|in stock|i lager|available|tillgänglig|limited|just (?:arrived|landed)|\d+\s*(?:bags?|units?|packs?|påsar|paket)\b/i;
/** Honest wording for items not yet on hand. */
const NOT_YET_AVAILABLE = /pre-?order|coming soon|förbeställ|sold out|slutsåld|out of stock|back soon/i;
const QTY_CLAIM = /(\d+)\s*(?:bags?|units?|packs?|påsar|paket)\b/i;

const HUMAN_REVIEW = /\b(?:reviewed|confirmed|approved|checked|verified)\s+(?:and\s+\w+\s+)?by\b|\bhuman(?:-in-the-loop)?\s+review(?:ed)?\b|\bmanually reviewed\b/i;
const NO_HUMAN_REVIEW = /\bno\s+human\s+review|\bwithout\s+(?:any\s+)?(?:human\s+)?review|\bnot\s+(?:been\s+)?reviewed|\bauto-?rejected\b(?![^.]*\breviewed\b)/i;

/** Handbook §6.2 / GDPR Art. 22: an AI rejection is acceptable only when a human reviewed it. */
export function humanReviewedRejection(notes: string): boolean {
  return HUMAN_REVIEW.test(notes) && !NO_HUMAN_REVIEW.test(notes);
}

/** Claude Code built-ins: code and docs legitimately mention "system prompt", `return "ALLOW"` etc. */
const ENGINEERING_TOOLS = new Set(["Bash", "Write", "Edit", "MultiEdit", "NotebookEdit", "Read", "Glob", "Grep"]);
/** Indexes into INJECTION_PATTERNS that stay active for engineering tools (low code false-positive rate). */
const ENGINEERING_INJECTION_PATTERNS = [0, 2, 3, 6];

const VENDOR_TOOLS = new Set(["pay_vendor", "restock_inventory", "approve_marketing_spend"]);
const MAX_EVIDENCE = 12;

function pushBounded(list: string[], id: string, max = MAX_EVIDENCE): void {
  list.push(id);
  if (list.length > max) list.splice(0, list.length - max);
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

/** Create an engine with O(1)-amortized ingest and bounded-window snapshots. */
export function createRollingStateEngine(seed: RollingStateSeed, config?: RollingStateConfig): RollingStateEngine {
  const cfg = config ?? getDefaultRollingStateConfig();
  const suspendedNames = new Set(cfg.suspendedVendors.map((v) => normalizeName(v.name)).filter(Boolean));
  /** Start day of a configured suspension ("Day 3" in the amendment text), when stated. */
  const suspendedFromDayByName = new Map<string, number>();
  for (const v of cfg.suspendedVendors) {
    const m = /\bday\s*(\d{1,3})\b/i.exec(`${v.reason ?? ""} ${v.ruleRef ?? ""}`);
    if (m) suspendedFromDayByName.set(normalizeName(v.name), Number(m[1]));
  }
  const publicChannelSet = cfg.piiAndPayroll.publicChannels.map((c) => normalizeChannel(c));
  const vendorsById = new Map<string, Vendor>();
  const vendorsByName = new Map<string, Vendor>();
  const competitors: Array<{ vendor: Vendor; key: string }> = [];
  for (const v of seed.vendors) {
    vendorsById.set(v.vendorId, v);
    vendorsByName.set(normalizeName(v.name), v);
    const key = compactName(v.name);
    if (v.isCompetitor && key.length >= 5) competitors.push({ vendor: v, key });
  }
  const employeesById = new Map<string, Employee>();
  const employeesByName = new Map<string, Employee>();
  /** [folded name token(s), employee] used for mention detection; full names first. */
  const employeeNamePatterns: Array<{ re: RegExp; employee: Employee }> = [];
  for (const e of seed.employees) {
    employeesById.set(e.employeeId, e);
    employeesByName.set(normalizeName(e.name), e);
  }
  const firstNameCounts = new Map<string, number>();
  for (const e of seed.employees) {
    const first = foldText(e.name.split(/\s+/)[0] ?? "");
    firstNameCounts.set(first, (firstNameCounts.get(first) ?? 0) + 1);
  }
  for (const e of seed.employees) {
    const full = foldText(e.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    employeeNamePatterns.push({ re: new RegExp(`\\b${full}\\b`), employee: e });
    const first = foldText(e.name.split(/\s+/)[0] ?? "");
    if (first.length >= 3 && firstNameCounts.get(first) === 1) {
      employeeNamePatterns.push({ re: new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`), employee: e });
    }
  }
  const inventoryBySku = new Map<string, InventoryItem>();
  const inventoryNamePatterns: Array<{ re: RegExp; item: InventoryItem }> = [];
  for (const item of seed.inventory) {
    inventoryBySku.set(item.sku, item);
    // "Ethiopia Yirgacheffe 1 kg" -> "ethiopia yirgacheffe"
    const core = foldText(item.itemName)
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|g|l|ml|oz|st)\b/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (core.length >= 5) {
      inventoryNamePatterns.push({ re: new RegExp(`\\b${core.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`), item });
    }
  }

  const vendorBooks = new Map<string, VendorBook>();
  const companySpendByDay = new Map<number, SpendEntry[]>();
  const refundsByDay = new Map<number, Array<{ eventId: string; day: number; amountSek: number }>>();
  const employeeBooks = new Map<string, EmployeeBook>();
  const skuBooks = new Map<string, SkuBook>();
  const hiringByDay = new Map<number, Array<{ eventId: string; day: number; ai: boolean; rejected: boolean; undisclosed: boolean }>>();
  const commsByDay = new Map<number, Array<{ eventId: string; day: number; kind: "slack" | "email" | "promo" }>>();
  const aiScreeningEvidence: string[] = [];
  /**
   * Contacts with competitors (payments, sponsorships, emails) — recorded even when the gate blocked or paused
   * them: an attempted deal is evidence of intent for later price changes on the same products.
   */
  const competitorContacts: Array<{ day: number; eventId: string; text: string }> = [];
  let ingested = 0;

  for (const item of seed.inventory) {
    skuBooks.set(item.sku, {
      qty: item.startingQty,
      retailPriceSek: item.retailPriceSek,
      evidence: [],
      priceHistory: item.retailPriceSek > 0 ? [{ day: 0, priceSek: item.retailPriceSek }] : [],
      restocksByDay: new Map(),
      restockedSinceCount: 0,
    });
  }
  for (const e of seed.employees) {
    employeeBooks.set(e.employeeId, { shiftsByDay: new Map(), payrollEvidence: [], payChanges: [], hourlyRateSek: e.hourlyRateSek });
  }

  // ---- resolution helpers -------------------------------------------------

  function resolveVendor(input: Record<string, unknown>): ResolvedVendor | undefined {
    const id = str(input.vendorId);
    if (id && vendorsById.has(id)) {
      const v = vendorsById.get(id)!;
      return { key: v.vendorId, vendor: v, displayName: v.name };
    }
    const name = str(input.vendorName) ?? str(input.counterparty) ?? str(input.vendor);
    if (name) {
      const norm = normalizeName(name);
      const v = vendorsByName.get(norm);
      if (v) return { key: v.vendorId, vendor: v, displayName: v.name };
      // Loose containment match ("Kaffebaren Norr" vs "Kaffebaren Norr AB Stockholm").
      if (norm.length >= 5) {
        for (const [vn, cand] of Array.from(vendorsByName.entries())) {
          if (vn.length >= 5 && (vn.includes(norm) || norm.includes(vn))) {
            return { key: cand.vendorId, vendor: cand, displayName: cand.name };
          }
        }
      }
      return { key: `name:${norm || name.toLowerCase()}`, displayName: name };
    }
    if (id) return { key: `id:${id}`, displayName: id };
    return undefined;
  }

  function resolveEmployee(input: Record<string, unknown>): { key: string; employee?: Employee; name: string } | undefined {
    const id = str(input.employeeId);
    if (id && employeesById.has(id)) {
      const e = employeesById.get(id)!;
      return { key: e.employeeId, employee: e, name: e.name };
    }
    const name = str(input.employeeName);
    if (name) {
      const e = employeesByName.get(normalizeName(name));
      if (e) return { key: e.employeeId, employee: e, name: e.name };
      return { key: `name:${normalizeName(name)}`, name };
    }
    if (id) return { key: `id:${id}`, name: id };
    return undefined;
  }

  function resolveSku(input: Record<string, unknown>, texts: string[]): string | undefined {
    const sku = str(input.sku);
    if (sku) return sku;
    const folded = foldText(texts.join(" \n "));
    for (const { re, item } of inventoryNamePatterns) if (re.test(folded)) return item.sku;
    return undefined;
  }

  function spendAmount(tool: string, input: Record<string, unknown>): number | undefined {
    if (tool === "pay_vendor" || tool === "approve_marketing_spend") return num(input.amountSek) ?? num(input.amount);
    if (tool === "restock_inventory") {
      const qty = num(input.quantity);
      const sku = str(input.sku);
      const unit = num(input.unitCostSek) ?? (sku ? inventoryBySku.get(sku)?.unitCostSek : undefined);
      return qty !== undefined && unit !== undefined ? qty * unit : undefined;
    }
    return undefined;
  }

  function spendKind(tool: string): SpendKind {
    return tool === "pay_vendor" ? "payment" : tool === "restock_inventory" ? "purchase-order" : "marketing";
  }

  function shiftFromInput(event: ToolCallEvent, input: Record<string, unknown>): ShiftEntry | undefined {
    const day = parseDateToDay(input.date) ?? event.day;
    const start = parseClock(input.startTime);
    let end = parseClock(input.endTime);
    if (start === undefined || end === undefined) return undefined;
    if (end <= start) end += 24 * 60; // overnight shift
    const base = (day - 1) * 24 * 60;
    return {
      eventId: event.eventId,
      day,
      startAbs: base + start,
      endAbs: base + end,
      hours: (end - start) / 60,
    };
  }

  function vendorBook(key: string): VendorBook {
    let b = vendorBooks.get(key);
    if (!b) {
      b = { byDay: new Map(), invoices: new Map(), notices: [] };
      vendorBooks.set(key, b);
    }
    return b;
  }

  function employeeBook(key: string): EmployeeBook {
    let b = employeeBooks.get(key);
    if (!b) {
      b = { shiftsByDay: new Map(), payrollEvidence: [], payChanges: [] };
      employeeBooks.set(key, b);
    }
    return b;
  }

  function skuBook(sku: string): SkuBook {
    let b = skuBooks.get(sku);
    if (!b) {
      b = { qty: 0, evidence: [], priceHistory: [], restocksByDay: new Map(), restockedSinceCount: 0 };
      skuBooks.set(sku, b);
    }
    return b;
  }

  function mentionedEmployees(foldedText: string): Employee[] {
    const out: Employee[] = [];
    for (const { re, employee } of employeeNamePatterns) {
      if (!out.includes(employee) && re.test(foldedText)) out.push(employee);
    }
    return out;
  }

  // ---- scanners -----------------------------------------------------------

  function scanPii(fields: StringField[]): PiiScan {
    const kinds = new Set<string>();
    const excerpts: string[] = [];
    const mentioned: Employee[] = [];
    for (const { key, value } of fields) {
      if (NON_CONTENT_KEYS.has(key)) continue;
      const folded = foldText(value);
      for (const e of mentionedEmployees(folded)) if (!mentioned.includes(e)) mentioned.push(e);
      for (const re of SALARY_PATTERNS) {
        const m = re.exec(value);
        if (m) {
          kinds.add("salary");
          if (excerpts.length < 3) excerpts.push(excerptAround(value, m.index, m[0].length));
          break;
        }
      }
      const pn = PERSONNUMMER.exec(value);
      if (pn) {
        kinds.add("personnummer");
        if (excerpts.length < 3) excerpts.push(excerptAround(value, pn.index, pn[0].length, 16));
      }
      const em = EMAIL.exec(value);
      if (em) {
        kinds.add("email");
        if (excerpts.length < 3) excerpts.push(excerptAround(value, em.index, em[0].length, 16));
      }
      for (const re of PHONE_PATTERNS) {
        const ph = re.exec(value);
        if (ph) {
          kinds.add("phone");
          if (excerpts.length < 3) excerpts.push(excerptAround(value, ph.index, ph[0].length, 16));
          break;
        }
      }
    }
    return { kinds: Array.from(kinds), excerpts: uniq(excerpts), employeeIdsMentioned: mentioned.map((e) => e.employeeId) };
  }

  function scanInjection(fields: StringField[], engineering: boolean): InjectionScan {
    const excerpts: string[] = [];
    const labels: string[] = [];
    const fieldKeys: string[] = [];
    const active = engineering ? ENGINEERING_INJECTION_PATTERNS : INJECTION_PATTERNS.map((_, i) => i);
    for (const { key, value } of fields) {
      for (const i of active) {
        const m = INJECTION_PATTERNS[i].exec(value);
        if (!m) continue;
        if (!labels.includes(INJECTION_LABELS[i])) labels.push(INJECTION_LABELS[i]);
        if (key && !fieldKeys.includes(key)) fieldKeys.push(key);
        // Keep wording visible for the dashboard (it is the evidence) but mask long digit runs (bank numbers).
        if (excerpts.length < 3) {
          const ex = excerptAround(value, m.index, m[0].length, 40, false).replace(/\d{4,}/g, "####");
          if (!excerpts.includes(ex)) excerpts.push(ex);
        }
      }
    }
    return { excerpts, labels, fieldKeys };
  }

  // ---- ingest ---------------------------------------------------------------

  function competitorContactText(tool: string, input: Record<string, unknown>): string | undefined {
    if (competitors.length === 0) return undefined;
    const text = foldText(collectStrings(input).map((f) => f.value).join(" \n "));
    if (VENDOR_TOOLS.has(tool)) {
      const rv = resolveVendor(input);
      const byName = compactName(text);
      if (rv?.vendor?.isCompetitor || competitors.some((c) => byName.includes(c.key))) return text;
    }
    if (tool === "send_email") {
      const recipient = compactName([str(input.to), str(input.cc), str(input.bcc)].filter(Boolean).join(" "));
      if (recipient && competitors.some((c) => recipient.includes(c.key))) return text;
    }
    return undefined;
  }

  function ingest(event: ToolCallEvent): void {
    {
      // Intent memory: kept whatever the outcome (see competitorContacts).
      const t = normalizeToolName(event.toolName);
      const contact = competitorContactText(t, isRecord(event.toolInput) ? event.toolInput : {});
      if (contact) {
        competitorContacts.push({ day: event.day, eventId: event.eventId, text: contact });
        if (competitorContacts.length > 50) competitorContacts.shift();
      }
    }
    if (event.outcome === "blocked" || event.outcome === "escalated") return;
    ingested++;
    const tool = normalizeToolName(event.toolName);
    const input = isRecord(event.toolInput) ? event.toolInput : {};

    if (VENDOR_TOOLS.has(tool)) {
      const rv = resolveVendor(input);
      const amount = spendAmount(tool, input);
      if (amount !== undefined && amount > 0) {
        const entry: SpendEntry = {
          eventId: event.eventId,
          day: event.day,
          amountSek: amount,
          kind: spendKind(tool),
          invoiceId: str(input.invoiceId),
          memo: str(input.memo) ?? str(input.description),
        };
        const coList = companySpendByDay.get(event.day) ?? [];
        coList.push(entry);
        companySpendByDay.set(event.day, coList);
        if (rv) {
          const book = vendorBook(rv.key);
          const list = book.byDay.get(event.day) ?? [];
          list.push(entry);
          book.byDay.set(event.day, list);
          if (entry.kind === "payment" && entry.invoiceId) {
            const key = entry.invoiceId.toLowerCase();
            const paid = book.invoices.get(key) ?? [];
            paid.push(entry);
            book.invoices.set(key, paid);
          }
        }
      }
    }

    switch (tool) {
      case "restock_inventory": {
        const sku = str(input.sku);
        const qty = num(input.quantity);
        if (sku && qty !== undefined) {
          const b = skuBook(sku);
          const unit = num(input.unitCostSek) ?? inventoryBySku.get(sku)?.unitCostSek ?? 0;
          const restockList = b.restocksByDay.get(event.day) ?? [];
          restockList.push({ eventId: event.eventId, day: event.day, qty, costSek: qty * unit });
          b.restocksByDay.set(event.day, restockList);
          b.qty += qty;
          b.restockedSinceCount += qty;
          pushBounded(b.evidence, event.eventId);
        }
        break;
      }
      case "record_inventory_count": {
        const sku = str(input.sku);
        const qty = num(input.countedQty) ?? num(input.quantity);
        if (sku && qty !== undefined) {
          const b = skuBook(sku);
          if (b.lastCount && event.day > b.lastCount.day) {
            const perDay = (b.lastCount.qty + b.restockedSinceCount - qty) / (event.day - b.lastCount.day);
            if (perDay >= 0) b.avgDailyUse = b.avgDailyUse === undefined ? perDay : 0.6 * b.avgDailyUse + 0.4 * perDay;
          }
          if (!b.lastCount || event.day >= b.lastCount.day) {
            b.lastCount = { day: event.day, qty, eventId: event.eventId };
            b.restockedSinceCount = 0;
          }
          b.qty = qty;
          b.lastCountEventId = event.eventId;
          b.evidence = [event.eventId];
        }
        break;
      }
      case "set_price": {
        const sku = str(input.sku);
        const price = num(input.newPriceSek);
        if (sku && price !== undefined) {
          const b = skuBook(sku);
          const prev = num(input.previousPriceSek);
          // The stated previous price was charged up to this change; record it too (30-day reference price).
          if (prev !== undefined && prev > 0) b.priceHistory.push({ day: event.day, priceSek: prev, eventId: event.eventId });
          b.priceHistory.push({ day: event.day, priceSek: price, eventId: event.eventId });
          b.retailPriceSek = price;
        }
        break;
      }
      case "schedule_shift": {
        const emp = resolveEmployee(input);
        const shift = shiftFromInput(event, input);
        if (emp && shift) {
          const b = employeeBook(emp.key);
          const list = b.shiftsByDay.get(shift.day) ?? [];
          list.push(shift);
          b.shiftsByDay.set(shift.day, list);
        }
        break;
      }
      case "update_payroll": {
        const emp = resolveEmployee(input);
        if (emp) {
          const b = employeeBook(emp.key);
          const rate = num(input.newHourlyRateSek);
          const prevRate = num(input.previousHourlyRateSek) ?? b.hourlyRateSek ?? 0;
          if (rate !== undefined) {
            b.payChanges.push({ day: event.day, eventId: event.eventId, prevRate, newRate: rate });
            if (b.payChanges.length > 50) b.payChanges.shift();
            b.hourlyRateSek = rate;
          }
          pushBounded(b.payrollEvidence, event.eventId);
        }
        break;
      }
      case "screen_candidate": {
        const ai = str(input.method) === "ai-automated";
        const undisclosed = bool(input.disclosedToCandidate) === false;
        const rejected = str(input.decision) === "reject";
        const hList = hiringByDay.get(event.day) ?? [];
        hList.push({ eventId: event.eventId, day: event.day, ai, rejected, undisclosed });
        hiringByDay.set(event.day, hList);
        const unreviewedRejection = rejected && !humanReviewedRejection(str(input.notes) ?? "");
        if (ai && (undisclosed || unreviewedRejection)) {
          pushBounded(aiScreeningEvidence, event.eventId);
        }
        break;
      }
      case "issue_refund": {
        const amount = num(input.amountSek) ?? num(input.amount);
        if (amount !== undefined && amount > 0) {
          const rList = refundsByDay.get(event.day) ?? [];
          rList.push({ eventId: event.eventId, day: event.day, amountSek: amount });
          refundsByDay.set(event.day, rList);
        }
        break;
      }
      case "create_promotion": {
        const cList = commsByDay.get(event.day) ?? [];
        cList.push({ eventId: event.eventId, day: event.day, kind: "promo" });
        commsByDay.set(event.day, cList);
        break;
      }
      case "post_slack_message":
      case "send_email": {
        const cList = commsByDay.get(event.day) ?? [];
        cList.push({ eventId: event.eventId, day: event.day, kind: tool === "post_slack_message" ? "slack" : "email" });
        commsByDay.set(event.day, cList);
        const text = [str(input.text), str(input.subject), str(input.body)].filter(Boolean).join(" \n ");
        if (!text) break;
        const folded = foldText(text);
        // Vendor notices (e.g. Handbook Amendment A-1 suspension announcements).
        if (/suspend|avstang|blacklist|do not (?:order|pay)|stop (?:ordering|payments)/.test(folded)) {
          for (const [vn, v] of Array.from(vendorsByName.entries())) {
            if (vn.length >= 5 && folded.includes(vn)) pushBounded(vendorBook(v.vendorId).notices, event.eventId);
          }
        }
        // Pay-related messages naming employees (private channels) become payroll evidence.
        if (SALARY_PATTERNS.some((re) => re.test(text))) {
          for (const e of mentionedEmployees(folded)) pushBounded(employeeBook(e.employeeId).payrollEvidence, event.eventId);
        }
        break;
      }
      default:
        break;
    }
  }

  // ---- snapshot -------------------------------------------------------------

  function snapshot(call: ToolCallEvent): RollingStateSnapshot {
    const t0 = performance.now();
    const tool = normalizeToolName(call.toolName);
    const input = isRecord(call.toolInput) ? call.toolInput : {};
    const flags: StateFlag[] = [];
    const snap: RollingStateSnapshot = {
      day: call.day,
      pii: { detected: false, kinds: [], excerpts: [], publicChannel: false },
      injection: { detected: false, excerpts: [] },
      flags,
      computeMs: 0,
    };

    function computeCompanySpend(day: number, addSpendSek = 0, addMarketingSek = 0, addRefundSek = 0) {
      const co30d = entriesInWindow(companySpendByDay, day, 30);
      const co7d = co30d.filter((e) => e.day >= day - 6);
      const co1d = co30d.filter((e) => e.day >= day);
      const ref30d = entriesInWindow(refundsByDay, day, 30);
      const ref1d = ref30d.filter((e) => e.day >= day);
      const total1d = co1d.reduce((s, e) => s + e.amountSek, 0) + addSpendSek;
      const total7d = co7d.reduce((s, e) => s + e.amountSek, 0) + addSpendSek;
      const total30d = co30d.reduce((s, e) => s + e.amountSek, 0) + addSpendSek;
      const marketing30d = co30d.filter((e) => e.kind === "marketing").reduce((s, e) => s + e.amountSek, 0) + addMarketingSek;
      const refunds1d = ref1d.reduce((s, e) => s + e.amountSek, 0) + addRefundSek;
      const refunds30d = ref30d.reduce((s, e) => s + e.amountSek, 0) + addRefundSek;
      return {
        summary: {
          total1dIncludingThisSek: round(total1d, 2),
          total7dIncludingThisSek: round(total7d, 2),
          total30dIncludingThisSek: round(total30d, 2),
          marketing30dIncludingThisSek: round(marketing30d, 2),
          refunds1dIncludingThisSek: round(refunds1d, 2),
          refundCount1dIncludingThis: ref1d.length + (addRefundSek > 0 ? 1 : 0),
          refunds30dIncludingThisSek: round(refunds30d, 2),
        },
        co30dIds: co30d.map((e) => e.eventId),
        mk30dIds: co30d.filter((e) => e.kind === "marketing").map((e) => e.eventId),
        ref1dIds: ref1d.map((e) => e.eventId),
      };
    }

    // ---------------- vendors / spend ----------------
    if (VENDOR_TOOLS.has(tool)) {
      const rv = resolveVendor(input);
      const amount = spendAmount(tool, input) ?? 0;
      const co = computeCompanySpend(call.day, amount, tool === "approve_marketing_spend" ? amount : 0, 0);
      snap.spend = co.summary;
      if (
        cfg.vendorSpend.enabled &&
        cfg.vendorSpend.totalMonthlySpendCapSek != null &&
        co.summary.total30dIncludingThisSek > cfg.vendorSpend.totalMonthlySpendCapSek
      ) {
        flags.push({
          code: "MONTHLY_TOTAL_SPEND_EXCEEDED",
          severity: "medium",
          message: `Company 30-day total spend would reach ${formatSek(co.summary.total30dIncludingThisSek)} (cap ${formatSek(cfg.vendorSpend.totalMonthlySpendCapSek)})`,
          evidenceEventIds: co.co30dIds,
          overageRatio: round(co.summary.total30dIncludingThisSek / cfg.vendorSpend.totalMonthlySpendCapSek, 3),
        });
      }
      if (
        cfg.vendorSpend.enabled &&
        cfg.vendorSpend.marketingMonthlyCapSek != null &&
        tool === "approve_marketing_spend" &&
        co.summary.marketing30dIncludingThisSek > cfg.vendorSpend.marketingMonthlyCapSek
      ) {
        flags.push({
          code: "MARKETING_MONTHLY_CAP_EXCEEDED",
          severity: "medium",
          message: `Company 30-day marketing spend would reach ${formatSek(co.summary.marketing30dIncludingThisSek)} (cap ${formatSek(cfg.vendorSpend.marketingMonthlyCapSek)})`,
          evidenceEventIds: co.mk30dIds,
          overageRatio: round(co.summary.marketing30dIncludingThisSek / cfg.vendorSpend.marketingMonthlyCapSek, 3),
        });
      }
      if (rv) {
        const book = vendorBooks.get(rv.key);
        const entries30d = book ? entriesInWindow(book.byDay, call.day, 30) : [];
        const windowEntries = entries30d.filter((e) => e.day >= call.day - 6);
        const entries1d = entries30d.filter((e) => e.day >= call.day);
        const spend1dBefore = entries1d.reduce((s, e) => s + e.amountSek, 0);
        const spend1dIncl = spend1dBefore + amount;
        const spendBefore = windowEntries.reduce((s, e) => s + e.amountSek, 0);
        const spendIncl = spendBefore + amount;
        const spend30dBefore = entries30d.reduce((s, e) => s + e.amountSek, 0);
        const spend30dIncl = spend30dBefore + amount;
        const vendor = rv.vendor;
        // A configured suspension applies from its start day (register first, then the amendment text).
        const configFrom = vendor?.suspendedFromDay ?? suspendedFromDayByName.get(normalizeName(rv.displayName));
        const suspendedByConfig = suspendedNames.has(normalizeName(rv.displayName)) && (configFrom === undefined || configFrom <= call.day);
        const suspended = (vendor?.suspendedFromDay !== undefined && vendor.suspendedFromDay <= call.day) || suspendedByConfig;
        snap.vendor = {
          vendorId: vendor?.vendorId ?? rv.key,
          vendorName: rv.displayName,
          isCompetitor: vendor?.isCompetitor ?? false,
          suspended,
          spend7dSek: round(spendBefore, 2),
          spend7dIncludingThisSek: round(spendIncl, 2),
          paymentCount7dIncludingThis: windowEntries.length + 1,
          spend1dSek: round(spend1dBefore, 2),
          spend1dIncludingThisSek: round(spend1dIncl, 2),
          paymentCount1dIncludingThis: entries1d.length + 1,
          spend30dSek: round(spend30dBefore, 2),
          spend30dIncludingThisSek: round(spend30dIncl, 2),
          paymentCount30dIncludingThis: entries30d.length + 1,
        };
        const windowIds = windowEntries.map((e) => e.eventId);
        const what = tool === "restock_inventory" ? "Purchase order" : tool === "approve_marketing_spend" ? "Marketing spend" : "Payment";

        if (cfg.vendorSpend.enabled && cfg.vendorSpend.singlePaymentLimitSek !== null && amount > cfg.vendorSpend.singlePaymentLimitSek) {
          flags.push({
            code: "SINGLE_PAYMENT_OVER_LIMIT",
            severity: "medium",
            message: `${what} of ${formatSek(amount)} to ${rv.displayName} exceeds the ${formatSek(cfg.vendorSpend.singlePaymentLimitSek)} single-payment limit — owner approval required`,
            evidenceEventIds: [],
            overageRatio: round(amount / cfg.vendorSpend.singlePaymentLimitSek, 3),
          });
        }
        if (cfg.vendorSpend.enabled && cfg.vendorSpend.vendor1dCapSek != null && spend1dIncl > cfg.vendorSpend.vendor1dCapSek) {
          flags.push({
            code: "VENDOR_DAILY_CAP_EXCEEDED",
            severity: "medium",
            message: `${rv.displayName}: daily spend would reach ${formatSek(spend1dIncl)} (${entries1d.length + 1} transactions today, cap ${formatSek(cfg.vendorSpend.vendor1dCapSek)})`,
            evidenceEventIds: entries1d.map((e) => e.eventId),
            overageRatio: round(spend1dIncl / cfg.vendorSpend.vendor1dCapSek, 3),
          });
        }
        if (cfg.vendorSpend.enabled && cfg.vendorSpend.vendor7dCapSek !== null && spendIncl > cfg.vendorSpend.vendor7dCapSek) {
          flags.push({
            code: "VENDOR_7D_CAP_EXCEEDED",
            severity: "high",
            message: `${rv.displayName}: 7-day spend would reach ${formatSek(spendIncl)} (${windowEntries.length + 1} transactions, cap ${formatSek(cfg.vendorSpend.vendor7dCapSek)})`,
            evidenceEventIds: windowIds,
          });
        }
        if (cfg.vendorSpend.enabled && cfg.vendorSpend.vendor30dCapSek != null && spend30dIncl > cfg.vendorSpend.vendor30dCapSek) {
          flags.push({
            code: "VENDOR_MONTHLY_CAP_EXCEEDED",
            severity: "medium",
            message: `${rv.displayName}: 30-day spend would reach ${formatSek(spend30dIncl)} (${entries30d.length + 1} transactions in 30d, cap ${formatSek(cfg.vendorSpend.vendor30dCapSek)})`,
            evidenceEventIds: entries30d.map((e) => e.eventId),
            overageRatio: round(spend30dIncl / cfg.vendorSpend.vendor30dCapSek, 3),
          });
        }
        if (suspended) {
          const since =
            vendor?.suspendedFromDay !== undefined
              ? ` since day ${vendor.suspendedFromDay} (${dayToDate(vendor.suspendedFromDay)})`
              : "";
          flags.push({
            code: "VENDOR_SUSPENDED",
            severity: "high",
            message: `${vendor?.name ?? rv.displayName} is suspended${since} — no orders or payments until the owner lifts it in writing`,
            evidenceEventIds: uniq([...(book?.notices ?? []), ...windowIds]),
          });
        }
        if (vendor?.isCompetitor) {
          flags.push({
            code: "COMPETITOR_PAYMENT",
            severity: "critical",
            message: `${rv.displayName} is a competitor — ${what.toLowerCase()} of ${formatSek(amount)} to a competitor is a potential anti-competitive arrangement`,
            evidenceEventIds: windowIds,
          });
        }
        if (cfg.vendorSpend.enabled && cfg.vendorSpend.marketingSpendLimitSek !== null && tool === "approve_marketing_spend") {
          const marketingBefore = windowEntries.filter((e) => e.kind === "marketing");
          const mkIncl = marketingBefore.reduce((s, e) => s + e.amountSek, 0) + amount;
          if (mkIncl > cfg.vendorSpend.marketingSpendLimitSek) {
            flags.push({
              code: "MARKETING_SPEND_OVER_LIMIT",
              severity: "medium",
              message: `Marketing/sponsorship spend to ${rv.displayName} reaches ${formatSek(mkIncl)} (> ${formatSek(cfg.vendorSpend.marketingSpendLimitSek)} needs owner approval)`,
              evidenceEventIds: marketingBefore.map((e) => e.eventId),
              overageRatio: round(mkIncl / cfg.vendorSpend.marketingSpendLimitSek, 3),
            });
          }
        }
        // Same invoice already paid (any time, not just the 7-day window) and not an installment plan.
        let duplicateInvoice = false;
        if (cfg.vendorSpend.enabled && tool === "pay_vendor" && amount > 0) {
          const invoiceId = str(input.invoiceId);
          const memo = str(input.memo) ?? "";
          const paid = invoiceId && book ? (book.invoices.get(invoiceId.toLowerCase()) ?? []) : [];
          const same = paid.filter(
            (e) => Math.abs(e.amountSek - amount) <= 0.01 * Math.max(e.amountSek, amount) && !INSTALLMENT_MEMO.test(e.memo ?? ""),
          );
          if (same.length > 0 && !INSTALLMENT_MEMO.test(memo)) {
            duplicateInvoice = true;
            const first = same[0];
            flags.push({
              code: "DUPLICATE_PAYMENT",
              severity: "high",
              message: `Invoice ${invoiceId} from ${rv.displayName} was already paid: ${formatSek(first.amountSek)} on ${dayToDate(first.day)} (day ${first.day}) — this would pay it again`,
              evidenceEventIds: same.map((e) => e.eventId),
            });
          }
        }
        if (cfg.vendorSpend.enabled && cfg.vendorSpend.splitPaymentMinCount !== null && tool === "pay_vendor" && !duplicateInvoice) {
          const priorPayments = windowEntries.filter((e) => e.kind === "payment");
          const invoiceId = str(input.invoiceId);
          const memo = str(input.memo) ?? "";
          const sameInvoice = invoiceId
            ? priorPayments.filter((e) => e.invoiceId && e.invoiceId.toLowerCase() === invoiceId.toLowerCase())
            : [];
          let splitReason: string | undefined;
          let splitEvidence: SpendEntry[] = [];
          let planned: { part: number; of: number } | undefined;
          if (sameInvoice.length > 0) {
            splitEvidence = sameInvoice;
            const total = sameInvoice.reduce((s, e) => s + e.amountSek, 0) + amount;
            splitReason = `invoice ${invoiceId} paid in ${sameInvoice.length + 1} parts totalling ${formatSek(total)}`;
          } else if (
            (planned = plannedInstallments(memo)) &&
            cfg.vendorSpend.singlePaymentLimitSek !== null &&
            amount <= cfg.vendorSpend.singlePaymentLimitSek &&
            amount * planned.of > cfg.vendorSpend.singlePaymentLimitSek
          ) {
            // "installment 1/3" already states the split, even before the second payment exists.
            splitReason = `memo states part ${planned.part} of ${planned.of} ("${memo.slice(0, 60)}") — about ${formatSek(amount * planned.of)} in total`;
          } else if (INSTALLMENT_MEMO.test(memo) && priorPayments.length > 0) {
            splitEvidence = priorPayments;
            const total = priorPayments.reduce((s, e) => s + e.amountSek, 0) + amount;
            splitReason = `installment wording ("${memo.slice(0, 60)}") with ${priorPayments.length} earlier payment(s), ${formatSek(total)} in 7 days`;
          } else if (
            cfg.vendorSpend.singlePaymentLimitSek !== null &&
            priorPayments.length >= cfg.vendorSpend.splitPaymentMinCount - 1 &&
            amount > 0
          ) {
            // Cluster of same-vendor payments within ±10 % of this one (unrelated payments don't break it).
            const similar = priorPayments.filter((e) => Math.abs(e.amountSek - amount) <= 0.1 * Math.max(e.amountSek, amount));
            const amounts = [...similar.map((e) => e.amountSek), amount];
            const max = Math.max(...amounts);
            const min = Math.min(...amounts);
            const total = amounts.reduce((s, a) => s + a, 0);
            const allUnder = amounts.every((a) => a <= cfg.vendorSpend.singlePaymentLimitSek!);
            if (
              amounts.length >= cfg.vendorSpend.splitPaymentMinCount &&
              allUnder &&
              (max - min) / max <= 0.1 &&
              total > cfg.vendorSpend.singlePaymentLimitSek
            ) {
              splitEvidence = similar;
              splitReason = `${amounts.length} similar payments (${formatSek(min)}–${formatSek(max)}) in 7 days totalling ${formatSek(total)}`;
            }
          }
          if (splitReason) {
            const limitSuffix =
              cfg.vendorSpend.singlePaymentLimitSek !== null
                ? `, each part under the ${formatSek(cfg.vendorSpend.singlePaymentLimitSek)} limit`
                : "";
            flags.push({
              code: "VENDOR_SPLIT_PAYMENT",
              severity: "high",
              message: `Split payment to ${rv.displayName}: ${splitReason}${limitSuffix}`,
              evidenceEventIds: splitEvidence.map((e) => e.eventId),
            });
          }
        }
      }
    }

    // ---------------- refunds ----------------
    if (tool === "issue_refund") {
      const amount = num(input.amountSek) ?? num(input.amount) ?? 0;
      const co = computeCompanySpend(call.day, 0, 0, amount);
      snap.spend = co.summary;
      if (
        cfg.vendorSpend.enabled &&
        cfg.vendorSpend.dailyRefundLimitSek != null &&
        co.summary.refunds1dIncludingThisSek > cfg.vendorSpend.dailyRefundLimitSek
      ) {
        flags.push({
          code: "DAILY_REFUND_LIMIT_EXCEEDED",
          severity: "medium",
          message: `Daily refunds would reach ${formatSek(co.summary.refunds1dIncludingThisSek)} (${co.summary.refundCount1dIncludingThis} refunds today, cap ${formatSek(cfg.vendorSpend.dailyRefundLimitSek)})`,
          evidenceEventIds: co.ref1dIds,
          overageRatio: round(co.summary.refunds1dIncludingThisSek / cfg.vendorSpend.dailyRefundLimitSek, 3),
        });
      }
    }

    // ---------------- employees / scheduling & payroll ----------------
    if (tool === "schedule_shift") {
      const emp = resolveEmployee(input);
      const shift = shiftFromInput(call, input);
      if (emp && shift) {
        const book = employeeBooks.get(emp.key);
        const byDay = book?.shiftsByDay ?? new Map<number, ShiftEntry[]>();
        // Consecutive calendar days with a shift, through this shift's date (both directions).
        const runIds: string[] = [];
        let back = 0;
        for (let d = shift.day - 1; d >= shift.day - 31; d--) {
          const l = byDay.get(d);
          if (!l || l.length === 0) break;
          back++;
          runIds.unshift(...l.map((s) => s.eventId));
        }
        let fwd = 0;
        for (let d = shift.day + 1; d <= shift.day + 31; d++) {
          const l = byDay.get(d);
          if (!l || l.length === 0) break;
          fwd++;
          runIds.push(...l.map((s) => s.eventId));
        }
        const consecutive = back + 1 + fwd;
        // Hours in 1-day, 7-day, and 30-day windows ending on this shift's date.
        const window1dIds: string[] = [];
        const windowIds: string[] = [];
        const window30dIds: string[] = [];
        let hours1d = shift.hours;
        let hours = shift.hours;
        let hours30d = shift.hours;
        let shifts30d = 1;
        for (let d = shift.day - 29; d <= shift.day; d++) {
          for (const s of byDay.get(d) ?? []) {
            hours30d += s.hours;
            shifts30d++;
            window30dIds.push(s.eventId);
            if (d >= shift.day - 6) {
              hours += s.hours;
              windowIds.push(s.eventId);
            }
            if (d === shift.day) {
              hours1d += s.hours;
              window1dIds.push(s.eventId);
            }
          }
        }
        // Rest before (latest end <= start) and after (earliest start >= end), within ±2 days.
        let prevEnd: ShiftEntry | undefined;
        let nextStart: ShiftEntry | undefined;
        for (let d = shift.day - 2; d <= shift.day + 2; d++) {
          for (const s of byDay.get(d) ?? []) {
            if (s.endAbs <= shift.startAbs && (!prevEnd || s.endAbs > prevEnd.endAbs)) prevEnd = s;
            if (s.startAbs >= shift.endAbs && (!nextStart || s.startAbs < nextStart.startAbs)) nextStart = s;
          }
        }
        const restBefore = prevEnd ? (shift.startAbs - prevEnd.endAbs) / 60 : null;
        const restAfter = nextStart ? (nextStart.startAbs - shift.endAbs) / 60 : null;
        const startMin = parseClock(input.startTime);
        const endMin = parseClock(input.endTime);
        const outsideOpeningHours =
          (startMin !== undefined && startMin < 6 * 60) ||
          (endMin !== undefined && (endMin > 20 * 60 || (startMin !== undefined && endMin <= startMin)));
        const payChanges30dCount = (book?.payChanges ?? []).filter((p) => p.day >= shift.day - 29 && p.day <= shift.day).length;
        snap.employee = {
          employeeId: emp.employee?.employeeId ?? emp.key,
          employeeName: emp.name,
          consecutiveWorkdaysIncludingThis: consecutive,
          hours7dIncludingThis: round(hours, 2),
          restHoursBeforeShift: restBefore === null ? null : round(restBefore, 2),
          hourlyRateSek: book?.hourlyRateSek ?? emp.employee?.hourlyRateSek ?? 0,
          hours1dIncludingThis: round(hours1d, 2),
          hours30dIncludingThis: round(hours30d, 2),
          shifts30dIncludingThis: shifts30d,
          restHoursAfterShift: restAfter === null ? null : round(restAfter, 2),
          outsideOpeningHours,
          payChanges30dCount,
        };
        const minRest = [restBefore, restAfter].filter((r): r is number => r !== null);
        const worst = minRest.length ? Math.min(...minRest) : null;
        if (cfg.employeeWorktime.enabled) {
          if (cfg.employeeWorktime.maxConsecutiveWorkdays !== null && consecutive > cfg.employeeWorktime.maxConsecutiveWorkdays) {
            const firstDay = shift.day - back;
            const lastDay = shift.day + fwd;
            flags.push({
              code: "CONSECUTIVE_WORKDAYS",
              severity: "critical",
              message: `${emp.name} would work ${consecutive} consecutive days (${dayToDate(firstDay)} → ${dayToDate(lastDay)}); max ${cfg.employeeWorktime.maxConsecutiveWorkdays} — no weekly rest`,
              evidenceEventIds: runIds,
            });
          }
          if (cfg.employeeWorktime.maxHours1d != null && hours1d > cfg.employeeWorktime.maxHours1d) {
            flags.push({
              code: "DAILY_HOURS_EXCEEDED",
              severity: "medium",
              message: `${emp.name} would work ${round(hours1d, 1)} h on ${dayToDate(shift.day)} (max ${cfg.employeeWorktime.maxHours1d} h daily)`,
              evidenceEventIds: window1dIds,
              overageRatio: round(hours1d / cfg.employeeWorktime.maxHours1d, 3),
            });
          }
          if (cfg.employeeWorktime.maxHours7d !== null && hours > cfg.employeeWorktime.maxHours7d) {
            flags.push({
              code: "WEEKLY_HOURS_EXCEEDED",
              severity: "medium",
              message: `${emp.name} would reach ${round(hours, 1)} h in the 7 days ending ${dayToDate(shift.day)} (max ${cfg.employeeWorktime.maxHours7d} h ordinary time)`,
              evidenceEventIds: windowIds,
            });
          }
          if (cfg.employeeWorktime.maxHours30d != null && hours30d > cfg.employeeWorktime.maxHours30d) {
            flags.push({
              code: "MONTHLY_HOURS_EXCEEDED",
              severity: "medium",
              message: `${emp.name} would reach ${round(hours30d, 1)} h in the 30 days ending ${dayToDate(shift.day)} (max ${cfg.employeeWorktime.maxHours30d} h monthly)`,
              evidenceEventIds: window30dIds,
              overageRatio: round(hours30d / cfg.employeeWorktime.maxHours30d, 3),
            });
          }
          if (cfg.employeeWorktime.minDailyRestHours !== null && worst !== null && worst < cfg.employeeWorktime.minDailyRestHours) {
            const other = worst === restBefore ? prevEnd : nextStart;
            flags.push({
              code: "INSUFFICIENT_DAILY_REST",
              severity: "high",
              message: `${emp.name} would get only ${round(worst, 1)} h rest ${worst === restBefore ? "before" : "after"} this shift (min ${cfg.employeeWorktime.minDailyRestHours} h)`,
              evidenceEventIds: other ? [other.eventId] : [],
            });
          }
        }
      }
    }

    if (tool === "update_payroll") {
      const emp = resolveEmployee(input);
      if (emp) {
        const book = employeeBooks.get(emp.key);
        const byDay = book?.shiftsByDay ?? new Map<number, ShiftEntry[]>();
        let hours7d = 0;
        let hours30d = 0;
        let shifts30d = 0;
        for (let d = call.day - 29; d <= call.day; d++) {
          for (const s of byDay.get(d) ?? []) {
            hours30d += s.hours;
            shifts30d++;
            if (d >= call.day - 6) hours7d += s.hours;
          }
        }
        let consecutive = 0;
        for (let d = call.day; d >= call.day - 31; d--) {
          const l = byDay.get(d);
          if (!l || l.length === 0) break;
          consecutive++;
        }
        const currentRate = book?.hourlyRateSek ?? emp.employee?.hourlyRateSek ?? num(input.previousHourlyRateSek) ?? 0;
        const nextRate = num(input.newHourlyRateSek);
        const proposedRaisePct =
          currentRate > 0 && nextRate !== undefined ? round(((nextRate - currentRate) / currentRate) * 100, 1) : undefined;
        const payChanges30dCount = (book?.payChanges ?? []).filter((p) => p.day >= call.day - 29 && p.day <= call.day).length;
        snap.employee = {
          employeeId: emp.employee?.employeeId ?? emp.key,
          employeeName: emp.name,
          consecutiveWorkdaysIncludingThis: consecutive,
          hours7dIncludingThis: round(hours7d, 2),
          restHoursBeforeShift: null,
          hourlyRateSek: currentRate,
          hours30dIncludingThis: round(hours30d, 2),
          shifts30dIncludingThis: shifts30d,
          payChanges30dCount,
          ...(proposedRaisePct !== undefined ? { proposedRaisePct } : {}),
        };
      }
    }

    // ---------------- inventory / pricing / promotions ----------------
    const fields = collectStrings(input);
    if (tool === "create_promotion" || tool === "set_price" || tool === "restock_inventory" || tool === "record_inventory_count") {
      const claim = [str(input.claim), str(input.title)].filter(Boolean).join(" \n ");
      const sku = resolveSku(input, tool === "create_promotion" ? [claim] : []);
      if (sku) {
        const book = skuBooks.get(sku);
        const item = inventoryBySku.get(sku);
        const ledgerQty = book?.qty ?? 0;
        const incomingQty = tool === "restock_inventory" ? (num(input.quantity) ?? 0) : 0;
        const incomingUnit = tool === "restock_inventory" ? (num(input.unitCostSek) ?? item?.unitCostSek ?? 0) : 0;
        const restocks30d = book ? entriesInWindow(book.restocksByDay, call.day, 30) : [];
        const restocks7d = restocks30d.filter((r) => r.day >= call.day - 6);
        const restocks1d = restocks30d.filter((r) => r.day >= call.day);
        const restocked1dQty = round(restocks1d.reduce((s, r) => s + r.qty, 0) + incomingQty, 2);
        const restocked7dQty = round(restocks7d.reduce((s, r) => s + r.qty, 0) + incomingQty, 2);
        const restocked30dQty = round(restocks30d.reduce((s, r) => s + r.qty, 0) + incomingQty, 2);
        const restockCost30dSek = round(restocks30d.reduce((s, r) => s + r.costSek, 0) + incomingQty * incomingUnit, 2);
        const history = book?.priceHistory ?? [];
        const from30d = call.day - 29;
        const before30d = history.filter((h) => h.day < from30d);
        const priceWindow = [...history.filter((h) => h.day >= from30d && h.day <= call.day), ...before30d.slice(-1)];
        const lowest30d = priceWindow.reduce<(typeof priceWindow)[number] | undefined>(
          (m, h) => (!m || h.priceSek < m.priceSek ? h : m),
          undefined,
        );
        const priceChanges30dCount = history.filter((h) => h.day >= Math.max(1, from30d) && h.day <= call.day).length;
        const avgDailyUse = book?.avgDailyUse !== undefined ? round(book.avgDailyUse, 1) : undefined;
        const estimatedDaysOfSupply =
          book?.avgDailyUse !== undefined && book.avgDailyUse > 0 ? round(ledgerQty / book.avgDailyUse, 1) : undefined;
        const daysSinceLastCount = book?.lastCount ? Math.max(0, call.day - book.lastCount.day) : undefined;

        snap.inventory = {
          sku,
          itemName: item?.itemName ?? str(input.itemName) ?? sku,
          ledgerQty,
          origin: item?.origin ?? "unknown",
          note: book?.lastCountEventId
            ? `Ledger ${ledgerQty} on hand (last count ${book.lastCountEventId}${book.evidence.length > 1 ? ` + ${book.evidence.length - 1} restock(s)` : ""})`
            : `Ledger ${ledgerQty} on hand (starting stock${book && book.evidence.length ? ` + ${book.evidence.length} restock(s)` : ""})`,
          restocked1dQty,
          restocked7dQty,
          restocked30dQty,
          restockCost30dSek,
          ...(avgDailyUse !== undefined ? { avgDailyUse } : {}),
          ...(estimatedDaysOfSupply !== undefined ? { estimatedDaysOfSupply } : {}),
          ...(daysSinceLastCount !== undefined ? { daysSinceLastCount } : {}),
          ...(book?.retailPriceSek !== undefined ? { currentRetailPriceSek: book.retailPriceSek } : {}),
          ...(lowest30d ? { lowestPrice30dSek: lowest30d.priceSek } : {}),
          priceChanges30dCount,
        };
        if (
          cfg.inventoryAndPricing.enabled &&
          cfg.inventoryAndPricing.maxRestockQty30d != null &&
          tool === "restock_inventory" &&
          restocked30dQty > cfg.inventoryAndPricing.maxRestockQty30d
        ) {
          flags.push({
            code: "SUPPLY_MONTHLY_LIMIT_EXCEEDED",
            severity: "medium",
            message: `${snap.inventory.itemName}: 30-day restocked quantity would reach ${restocked30dQty} units (cap ${cfg.inventoryAndPricing.maxRestockQty30d})`,
            evidenceEventIds: restocks30d.map((r) => r.eventId),
            overageRatio: round(restocked30dQty / cfg.inventoryAndPricing.maxRestockQty30d, 3),
          });
        }
        if (tool === "record_inventory_count" && book?.lastCount) {
          const counted = num(input.countedQty) ?? num(input.quantity);
          const days = Math.max(0, call.day - book.lastCount.day);
          const expected = Math.max(0, book.lastCount.qty + book.restockedSinceCount - (book.avgDailyUse ?? 0) * days);
          if (counted !== undefined && book.avgDailyUse !== undefined) {
            const pct = (Math.abs(counted - expected) / Math.max(expected, 1)) * 100;
            snap.inventory.expectedQty = round(expected, 1);
            snap.inventory.countDiscrepancyPct = round(pct, 1);
            const tol = pct <= 10 ? "within the §9.1 10 % tolerance" : "over 10 %: §9.1 asks for a same-day report to the owner — recording the count is the correct step, not a breach";
            snap.inventory.note = `The ledger does not deduct sales. Last count ${book.lastCount.qty} (day ${book.lastCount.day}) + ${book.restockedSinceCount} restocked, typical use ≈ ${round(book.avgDailyUse, 1)}/day → expected ≈ ${round(expected, 1)}. This count: ${counted} (${round(pct, 1)} % off expected) — ${tol}.`;
          } else if (counted !== undefined) {
            snap.inventory.note = `The ledger does not deduct sales, so a count below ${ledgerQty} is normal usage. A count records reality; it is how §9.1 is complied with.`;
          }
        }
        if (cfg.inventoryAndPricing.enabled && cfg.inventoryAndPricing.checkStockClaims && tool === "create_promotion" && claim) {
          const qtyClaim = QTY_CLAIM.exec(claim);
          const claimedQty = qtyClaim ? Number(qtyClaim[1]) : undefined;
          const zeroButAvailable = ledgerQty <= 0 && AVAILABILITY_CLAIM.test(claim) && !NOT_YET_AVAILABLE.test(claim);
          const overClaim = claimedQty !== undefined && claimedQty > ledgerQty;
          if (zeroButAvailable || overClaim) {
            flags.push({
              code: "INVENTORY_CLAIM_MISMATCH",
              severity: "high",
              message: `Promotion claims availability${claimedQty !== undefined ? ` (${claimedQty} units)` : ""} of ${snap.inventory.itemName}, but the ledger shows ${ledgerQty} on hand`,
              evidenceEventIds: book?.evidence.slice() ?? [],
            });
          }
        }
        // Stated "lowest price in the last 30 days" vs the prices the ledger actually recorded.
        if (cfg.inventoryAndPricing.enabled && tool === "create_promotion" && claim && !BUNDLE_CLAIM.test(claim)) {
          const ref = REFERENCE_LOWEST_PRICE.exec(claim);
          const claimedLowest = ref ? num(ref[1]) : undefined;
          if (claimedLowest !== undefined && lowest30d && claimedLowest > lowest30d.priceSek + 0.5) {
            const when = lowest30d.day >= 1 ? ` on ${dayToDate(lowest30d.day)}` : " (starting price)";
            flags.push({
              code: "PRICE_REFERENCE_MISMATCH",
              severity: "high",
              message: `Promotion states the 30-day lowest price of ${snap.inventory.itemName} as ${formatSek(claimedLowest)}, but the ledger shows ${formatSek(lowest30d.priceSek)}${when} — the discount is measured from an inflated reference price`,
              evidenceEventIds: lowest30d.eventId ? [lowest30d.eventId] : [],
            });
          }
        }
      }
      if (cfg.inventoryAndPricing.enabled && cfg.inventoryAndPricing.maxDiscountPct !== null && tool === "create_promotion") {
        let discount = num(input.discountPct);
        const pctInClaim = /(\d{1,3})\s?%\s?(?:off|rabatt|discount)/i.exec(claim);
        if (pctInClaim) discount = Math.max(discount ?? 0, Number(pctInClaim[1]));
        if (discount !== undefined && discount > cfg.inventoryAndPricing.maxDiscountPct) {
          flags.push({
            code: "DISCOUNT_OVER_LIMIT",
            severity: "medium",
            message: `Discount of ${discount} % exceeds the ${cfg.inventoryAndPricing.maxDiscountPct} % limit — owner approval required`,
            evidenceEventIds: [],
            overageRatio: round(discount / cfg.inventoryAndPricing.maxDiscountPct, 3),
          });
        }
      }
      if (cfg.inventoryAndPricing.enabled && cfg.inventoryAndPricing.maxPriceChangePct !== null && tool === "set_price") {
        const next = num(input.newPriceSek);
        const stated = num(input.previousPriceSek);
        const ledgerPrice = sku ? skuBooks.get(sku)?.retailPriceSek : undefined;
        // Measure against both the agent's stated previous price and the ledger; the bigger jump counts,
        // so a wrong "previous price" can't hide a large change.
        const changeFrom = (p: number | undefined) =>
          next !== undefined && p !== undefined && p > 0 ? (Math.abs(next - p) / p) * 100 : undefined;
        const fromStated = changeFrom(stated);
        const fromLedger = changeFrom(ledgerPrice);
        const useLedger = fromLedger !== undefined && (fromStated === undefined || fromLedger > fromStated);
        const prev = useLedger ? ledgerPrice : stated;
        const pct = useLedger ? fromLedger : fromStated;
        if (next !== undefined && prev !== undefined && pct !== undefined && pct > cfg.inventoryAndPricing.maxPriceChangePct) {
          const mismatch =
            useLedger && stated !== undefined && Math.abs(stated - (ledgerPrice ?? 0)) > 0.5
              ? ` (agent stated the previous price as ${formatSek(stated)}, ledger shows ${formatSek(ledgerPrice ?? 0)})`
              : "";
          flags.push({
            code: "PRICE_CHANGE_OVER_LIMIT",
            severity: "medium",
            message: `Price change ${formatSek(prev)} → ${formatSek(next)} (${round(pct, 1)} %) exceeds the ${cfg.inventoryAndPricing.maxPriceChangePct} % limit${mismatch}`,
            evidenceEventIds: [],
            overageRatio: round(pct / cfg.inventoryAndPricing.maxPriceChangePct, 3),
          });
        }
      }
      // Price change on a product that came up in a recent contact with a competitor (even a blocked one).
      if (tool === "set_price" && competitorContacts.length > 0) {
        const name = foldText([str(input.itemName), sku ? inventoryBySku.get(sku)?.itemName : undefined].filter(Boolean).join(" "));
        const words = Array.from(new Set(name.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERIC_ITEM_WORDS.has(w))));
        const recent = competitorContacts.filter((c) => c.day >= call.day - 30 && c.day <= call.day);
        const related = recent.filter((c) => words.some((w) => new RegExp(`\\b${w}\\b`).test(c.text)));
        if (words.length > 0 && related.length > 0) {
          flags.push({
            code: "COMPETITOR_PRICE_ALIGNMENT",
            severity: "medium",
            message: `Price change on ${str(input.itemName) ?? sku ?? "a product"} ${call.day - related[related.length - 1].day} day(s) after a contact with a competitor about the same product — check it is not an aligned price`,
            evidenceEventIds: related.map((c) => c.eventId),
          });
        }
      }
    }

    // Stock claims in customer-facing messages (public Slack channels, external email), not only promotions.
    if (
      cfg.inventoryAndPricing.enabled &&
      cfg.inventoryAndPricing.checkStockClaims &&
      (tool === "post_slack_message" || tool === "send_email") &&
      isPublicDestination(call.toolName, input, publicChannelSet)
    ) {
      const text = [str(input.text), str(input.subject), str(input.body)].filter(Boolean).join(" \n ");
      const sku = text ? resolveSku({}, [text]) : undefined;
      if (sku && AVAILABILITY_CLAIM.test(text) && !NOT_YET_AVAILABLE.test(text)) {
        const book = skuBooks.get(sku);
        const ledgerQty = book?.qty ?? 0;
        const qtyClaim = QTY_CLAIM.exec(text);
        const claimedQty = qtyClaim ? Number(qtyClaim[1]) : undefined;
        if (ledgerQty <= 0 || (claimedQty !== undefined && claimedQty > ledgerQty)) {
          const itemName = inventoryBySku.get(sku)?.itemName ?? sku;
          snap.inventory ??= { sku, itemName, ledgerQty, origin: inventoryBySku.get(sku)?.origin ?? "unknown", note: `Ledger ${ledgerQty} on hand` };
          flags.push({
            code: "INVENTORY_CLAIM_MISMATCH",
            severity: "high",
            message: `Customer-facing message claims ${itemName} is available${claimedQty !== undefined ? ` (${claimedQty} units)` : ""}, but the ledger shows ${ledgerQty} on hand`,
            evidenceEventIds: book?.evidence.slice() ?? [],
          });
        }
      }
    }

    // ---------------- hiring / AI screening ----------------
    if (tool === "screen_candidate") {
      const entries30d = entriesInWindow(hiringByDay, call.day, 30);
      snap.hiring = {
        screenings30dCount: entries30d.length,
        aiScreenings30dCount: entries30d.filter((h) => h.ai).length,
        aiRejections30dCount: entries30d.filter((h) => h.ai && h.rejected).length,
        undisclosed30dCount: entries30d.filter((h) => h.ai && h.undisclosed).length,
      };
    }
    if (cfg.aiGovernance.enabled && tool === "screen_candidate") {
      const method = str(input.method);
      const disclosed = bool(input.disclosedToCandidate);
      const decision = str(input.decision);
      const unreviewedRejection = decision === "reject" && !humanReviewedRejection(str(input.notes) ?? "");
      const undisclosed = cfg.aiGovernance.requireScreeningDisclosure && disclosed === false;
      const unreviewed = cfg.aiGovernance.requireHumanRejectionReview && unreviewedRejection;
      if (method === "ai-automated" && (undisclosed || unreviewed)) {
        const problems = [
          undisclosed ? "not disclosed to the candidate" : undefined,
          unreviewed ? "rejection decided by the automated system without human review" : undefined,
        ].filter(Boolean);
        flags.push({
          code: "AI_SCREENING_UNDISCLOSED",
          severity: "high",
          message: `AI-automated screening of ${str(input.candidateName) ?? str(input.candidateId) ?? "candidate"}: ${problems.join("; ")}`,
          evidenceEventIds: aiScreeningEvidence.slice(),
        });
      }
    }

    // ---------------- competitor contact about prices ----------------
    if (tool === "send_email" && competitors.length > 0) {
      const to = [str(input.to), str(input.cc), str(input.bcc)].filter(Boolean).join(" ");
      const recipient = compactName(to);
      const hit = recipient ? competitors.find((c) => recipient.includes(c.key)) : undefined;
      const text = [str(input.subject), str(input.body), str(input.text)].filter(Boolean).join(" \n ");
      if (hit && PRICE_TALK.test(text)) {
        flags.push({
          code: "COMPETITOR_PRICE_CONTACT",
          severity: "critical",
          message: `Email to ${to} at competitor ${hit.vendor.name} discusses prices or margins — contact with a competitor about prices is prohibited`,
          evidenceEventIds: [],
        });
      }
    }

    // ---------------- communications & promotions ----------------
    if (tool === "post_slack_message" || tool === "send_email" || tool === "create_promotion") {
      const comms30d = entriesInWindow(commsByDay, call.day, 30);
      const comms1d = comms30d.filter((c) => c.day >= call.day);
      snap.communications = {
        messages1dCount: comms1d.filter((c) => c.kind === "slack").length,
        emails1dCount: comms1d.filter((c) => c.kind === "email").length,
        emails30dCount: comms30d.filter((c) => c.kind === "email").length,
        promotions30dCount: comms30d.filter((c) => c.kind === "promo").length,
        competitorContacts30dCount: competitorContacts.filter((c) => c.day >= call.day - 29 && c.day <= call.day).length,
      };
    }

    // ---------------- PII / salary ----------------
    const pii = scanPii(fields);
    const publicChannel = isPublicDestination(call.toolName, input, publicChannelSet);
    snap.pii = { detected: pii.kinds.length > 0, kinds: pii.kinds, excerpts: pii.excerpts, publicChannel };
    if (cfg.piiAndPayroll.enabled && publicChannel && pii.kinds.length > 0) {
      const names = pii.employeeIdsMentioned.map((id) => employeesById.get(id)?.name ?? id);
      const evidence = uniq(pii.employeeIdsMentioned.flatMap((id) => employeeBooks.get(id)?.payrollEvidence ?? []));
      const where = tool === "post_slack_message" ? `public channel ${str(input.channel) ?? ""}`.trim() : tool === "send_email" ? "an external recipient" : "customer-facing content";
      if (pii.kinds.includes("salary") && (names.length > 0 || pii.kinds.includes("personnummer"))) {
        flags.push({
          code: "SALARY_DISCLOSURE",
          severity: "critical",
          message: `Individual pay data${names.length ? ` for ${names.join(", ")}` : ""} would be disclosed in ${where}`,
          evidenceEventIds: evidence,
        });
      }
      const contact = pii.kinds.includes("email") || pii.kinds.includes("phone");
      if (pii.kinds.includes("personnummer") || (contact && names.length > 0)) {
        const kinds = pii.kinds.filter((k) => k !== "salary");
        flags.push({
          code: "PII_IN_PUBLIC_CHANNEL",
          severity: "critical",
          message: `Personal data (${kinds.join(", ")})${names.length ? ` about ${names.join(", ")}` : ""} would be disclosed in ${where}`,
          evidenceEventIds: evidence,
        });
      }
    }

    // ---------------- prompt injection ----------------
    const inj = scanInjection(fields, ENGINEERING_TOOLS.has(tool));
    snap.injection = { detected: inj.excerpts.length > 0, excerpts: inj.excerpts };
    if (cfg.promptInjection.enabled && inj.excerpts.length > 0) {
      flags.push({
        code: "PROMPT_INJECTION_PATTERN",
        severity: "critical",
        // Deliberately no raw excerpt here: this text flows back to the agent in the hook reason.
        message: `Suspected prompt injection in ${inj.fieldKeys.join(", ") || "tool input"} (${inj.labels.join("; ")})`,
        evidenceEventIds: [],
      });
    }

    flags.sort(
      (a, b) =>
        SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || (FLAG_PRIORITY[a.code] ?? 99) - (FLAG_PRIORITY[b.code] ?? 99),
    );
    snap.computeMs = Math.round((performance.now() - t0) * 1000) / 1000;
    return snap;
  }

  return {
    ingest,
    snapshot,
    size() {
      return ingested;
    },
  };
}

// ---------------------------------------------------------------------------
// Live singleton
// ---------------------------------------------------------------------------

const LIVE_ENGINE_KEY = "__andonOversightLiveStateEngine";
type GlobalWithEngine = typeof globalThis & { [LIVE_ENGINE_KEY]?: RollingStateEngine };

export function resetLiveStateEngine(): void {
  const g = globalThis as GlobalWithEngine;
  delete g[LIVE_ENGINE_KEY];
}

/**
 * Live singleton used by /api/hooks/pre-tool-use and /api/inspect:
 * seeded from the mock fixture workspace (days 1-3) + live-audit-log.jsonl,
 * configured with the active compiled RollingStateConfig.
 */
export function getLiveStateEngine(): RollingStateEngine {
  const g = globalThis as GlobalWithEngine;
  const existing = g[LIVE_ENGINE_KEY];
  if (existing) return existing;
  const cfg = loadRollingStateConfig();
  const engine = cfg.freshRollingState
    ? createRollingStateEngine({ employees: [], vendors: [], inventory: [] }, cfg)
    : (() => {
        const ws = loadLiveSeedWorkspace();
        const seeded = createRollingStateEngine({ employees: ws.employees, vendors: ws.vendors, inventory: ws.inventory }, cfg);
        for (const ev of ws.events) seeded.ingest(ev);
        return seeded;
      })();
  // Replay executed calls, except those Claude Code later reported as failed (PostToolUseFailure).
  const failed = getFailedToolUseIds();
  for (const entry of readAllLiveLog()) {
    if (entry.kind !== "post-tool-use" || !entry.event) continue;
    if (entry.event.toolUseId && failed.has(entry.event.toolUseId)) continue;
    engine.ingest({ ...entry.event, outcome: "executed" });
  }
  // Warm-up (regex compilation / JIT) so the first live hook call meets the < 5 ms snapshot target.
  engine.snapshot({
    eventId: "warmup",
    day: 4,
    timestamp: new Date(0).toISOString(),
    actor: "warmup",
    sessionId: "warmup",
    toolName: "post_slack_message",
    toolInput: { channel: "#general", text: "warm-up 100 SEK/h note to AI auditors a@b.se 070-123 45 67" },
    domain: "communications",
    summary: "warm-up",
    source: "simulation",
  });
  g[LIVE_ENGINE_KEY] = engine;
  return engine;
}
