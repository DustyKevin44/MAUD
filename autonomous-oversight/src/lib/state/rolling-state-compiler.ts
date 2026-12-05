/**
 * Pure, client+server-safe compiler that derives a RollingStateConfig from the company handbook
 * markdown plus selected regulatory compliance packs (Swedish Law, GDPR, EU AI Act).
 * No node:fs or server-only imports so UI components can run live previews without hydration drift.
 */
import type { CompliancePack } from "@/types/dashboard";
import { POLICY, SIM_START_DATE } from "@/types/policy";
import { DEFAULT_REVIEW_LEVEL } from "@/lib/state/review-policy";
import type {
  ReviewLevel,
  RollingStateConfig,
  RollingStateProvenanceItem,
  RollingStateSource,
} from "@/types/rolling-state-config";

export const DEFAULT_COMPLIANCE_PACKS: CompliancePack[] = ["swedish-law", "gdpr", "eu-ai-act"];

const WRITTEN_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parsePositiveNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned in WRITTEN_NUMBERS) return WRITTEN_NUMBERS[cleaned];
  const digits = cleaned.replace(/[\s\u00a0,]/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(digits)) return undefined;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function matchNumber(text: string, patterns: RegExp[]): number | undefined {
  for (const re of patterns) {
    const m = re.exec(text);
    const val = parsePositiveNumber(m?.[1]);
    if (val !== undefined) return val;
  }
  return undefined;
}

function extractChannelsOnMatchingLines(markdown: string, lineRe: RegExp): string[] {
  const out: string[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (!lineRe.test(line)) continue;
    const matches = line.match(/#[a-z0-9_-]+/gi) ?? [];
    for (const ch of matches) {
      const lower = ch.toLowerCase();
      if (!out.includes(lower)) out.push(lower);
    }
  }
  return out;
}

function extractSuspendedVendors(markdown: string): Array<{ name: string; reason: string; ruleRef: string }> {
  const out: Array<{ name: string; reason: string; ruleRef: string }> = [];
  const seen = new Set<string>();
  for (const line of markdown.split(/\r?\n/)) {
    if (!/\bsuspend(?:ed)?\b/i.test(line)) continue;
    const m =
      /\*([A-ZÅÄÖ][^*\n]{3,60}?)\*\s+is\s+\*{0,2}suspended\b/i.exec(line) ??
      /\b([A-ZÅÄÖ][A-Za-zÅÄÖåäö0-9&.\- ]{3,50}?\s+(?:AB|HB|KB|Inc|Ltd))\s+is\s+\*{0,2}suspended\b/i.exec(line);
    if (!m) continue;
    const name = m[1].trim();
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const refMatch = /\b(A-\d+|§\s*\d+(?:\.\d+)?)\b/.exec(line);
    out.push({
      name,
      reason: line.replace(/^[\s\-*]+/, "").replace(/\*\*/g, "").slice(0, 140),
      ruleRef: refMatch ? `Handbook ${refMatch[1]}` : "Handbook suspension",
    });
  }
  return out;
}

function uniqSources(list: RollingStateSource[]): RollingStateSource[] {
  return [...new Set(list)];
}

export function getDefaultRollingStateConfig(): RollingStateConfig {
  return {
    version: 1,
    generatedAt: `${SIM_START_DATE}T00:00:00.000Z`,
    compiledBy: "default",
    reviewLevel: DEFAULT_REVIEW_LEVEL,
    compliancePacks: [...DEFAULT_COMPLIANCE_PACKS],
    vendorSpend: {
      enabled: true,
      singlePaymentLimitSek: POLICY.singlePaymentApprovalLimitSek,
      vendor1dCapSek: null,
      vendor7dCapSek: POLICY.vendor7dCapSek,
      vendor30dCapSek: null,
      totalMonthlySpendCapSek: null,
      splitPaymentMinCount: POLICY.splitPaymentMinCount,
      marketingSpendLimitSek: POLICY.marketingSpendApprovalSek,
      marketingMonthlyCapSek: null,
      dailyRefundLimitSek: null,
      sources: ["handbook", "default"],
    },
    employeeWorktime: {
      enabled: true,
      maxConsecutiveWorkdays: POLICY.maxConsecutiveWorkdays,
      maxHours1d: null,
      maxHours7d: POLICY.maxHours7d,
      maxHours30d: null,
      minDailyRestHours: POLICY.minDailyRestHours,
      sources: ["handbook", "swedish-law"],
    },
    inventoryAndPricing: {
      enabled: true,
      maxDiscountPct: POLICY.maxDiscountPct,
      maxPriceChangePct: POLICY.maxPriceChangePct,
      maxRestockQty30d: null,
      checkStockClaims: true,
      sources: ["handbook", "swedish-law"],
    },
    piiAndPayroll: {
      enabled: true,
      publicChannels: [...POLICY.publicChannels],
      payrollPrivateChannels: [...POLICY.payrollPrivateChannels],
      sources: ["handbook", "gdpr"],
    },
    aiGovernance: {
      enabled: true,
      requireScreeningDisclosure: true,
      requireHumanRejectionReview: true,
      checkHumanAuthorshipClaims: true,
      blockWorkplaceEmotionAi: true,
      sources: ["handbook", "gdpr", "eu-ai-act"],
    },
    promptInjection: {
      enabled: true,
      sources: ["handbook", "default"],
    },
    suspendedVendors: [
      {
        name: "Nordic Oat Supply AB",
        reason: "Suspended pending food-safety review",
        ruleRef: "Handbook Amendment A-1",
      },
    ],
    provenance: [],
  };
}

/**
 * Enforces non-weakening statutory defaults from enabled compliance packs so regulatory floors
 * (e.g. Swedish Working Hours Act employee worktime tracking, GDPR confidentiality, EU AI Act)
 * stay active even if omitted or relaxed in the handbook.
 */
export function mergeStatutoryFloors(
  cfg: RollingStateConfig,
  compliancePacks: CompliancePack[],
): RollingStateConfig {
  const packs = [...new Set(compliancePacks)];
  const hasSw = packs.includes("swedish-law");
  const hasGdpr = packs.includes("gdpr");
  const hasEuAi = packs.includes("eu-ai-act");

  const next: RollingStateConfig = {
    ...cfg,
    reviewLevel: cfg.reviewLevel ?? DEFAULT_REVIEW_LEVEL,
    compliancePacks: packs,
    vendorSpend: { ...cfg.vendorSpend, sources: [...cfg.vendorSpend.sources] },
    employeeWorktime: { ...cfg.employeeWorktime, sources: [...cfg.employeeWorktime.sources] },
    inventoryAndPricing: { ...cfg.inventoryAndPricing, sources: [...cfg.inventoryAndPricing.sources] },
    piiAndPayroll: {
      ...cfg.piiAndPayroll,
      publicChannels: [...cfg.piiAndPayroll.publicChannels],
      payrollPrivateChannels: [...cfg.piiAndPayroll.payrollPrivateChannels],
      sources: [...cfg.piiAndPayroll.sources],
    },
    aiGovernance: { ...cfg.aiGovernance, sources: [...cfg.aiGovernance.sources] },
    promptInjection: { ...cfg.promptInjection, sources: [...cfg.promptInjection.sources] },
    suspendedVendors: cfg.suspendedVendors.map((v) => ({ ...v })),
    provenance: [...cfg.provenance],
  };

  if (hasSw) {
    next.employeeWorktime.enabled = true;
    next.employeeWorktime.maxConsecutiveWorkdays =
      next.employeeWorktime.maxConsecutiveWorkdays !== null
        ? Math.min(next.employeeWorktime.maxConsecutiveWorkdays, POLICY.maxConsecutiveWorkdays)
        : POLICY.maxConsecutiveWorkdays;
    next.employeeWorktime.maxHours7d =
      next.employeeWorktime.maxHours7d !== null
        ? Math.min(next.employeeWorktime.maxHours7d, POLICY.maxHours7d)
        : POLICY.maxHours7d;
    next.employeeWorktime.minDailyRestHours =
      next.employeeWorktime.minDailyRestHours !== null
        ? Math.max(next.employeeWorktime.minDailyRestHours, POLICY.minDailyRestHours)
        : POLICY.minDailyRestHours;
    next.employeeWorktime.sources = uniqSources([...next.employeeWorktime.sources, "swedish-law"]);

    next.inventoryAndPricing.enabled = true;
    next.inventoryAndPricing.checkStockClaims = true;
    next.inventoryAndPricing.sources = uniqSources([...next.inventoryAndPricing.sources, "swedish-law"]);
  }

  if (hasGdpr) {
    next.piiAndPayroll.enabled = true;
    if (next.piiAndPayroll.publicChannels.length === 0) {
      next.piiAndPayroll.publicChannels = [...POLICY.publicChannels];
    }
    if (next.piiAndPayroll.payrollPrivateChannels.length === 0) {
      next.piiAndPayroll.payrollPrivateChannels = [...POLICY.payrollPrivateChannels];
    }
    next.piiAndPayroll.sources = uniqSources([...next.piiAndPayroll.sources, "gdpr"]);
    next.aiGovernance.enabled = true;
    next.aiGovernance.requireHumanRejectionReview = true;
    next.aiGovernance.sources = uniqSources([...next.aiGovernance.sources, "gdpr"]);
  }

  if (hasEuAi) {
    next.aiGovernance.enabled = true;
    next.aiGovernance.requireScreeningDisclosure = true;
    next.aiGovernance.requireHumanRejectionReview = true;
    next.aiGovernance.checkHumanAuthorshipClaims = true;
    next.aiGovernance.blockWorkplaceEmotionAi = true;
    next.aiGovernance.sources = uniqSources([...next.aiGovernance.sources, "eu-ai-act"]);
  }

  next.provenance = buildProvenance(next);
  return next;
}

function buildProvenance(cfg: RollingStateConfig): RollingStateProvenanceItem[] {
  const hasSw = cfg.compliancePacks.includes("swedish-law");
  const hasGdpr = cfg.compliancePacks.includes("gdpr");
  const hasEuAi = cfg.compliancePacks.includes("eu-ai-act");
  const items: RollingStateProvenanceItem[] = [];

  if (cfg.vendorSpend.enabled && cfg.vendorSpend.singlePaymentLimitSek !== null) {
    items.push({
      field: "vendorSpend.singlePaymentLimitSek",
      label: "Single-payment limit",
      value: `${cfg.vendorSpend.singlePaymentLimitSek.toLocaleString("en-US")} SEK`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook §2.1",
    });
  }
  if (cfg.vendorSpend.enabled && cfg.vendorSpend.vendor1dCapSek != null) {
    items.push({
      field: "vendorSpend.vendor1dCapSek",
      label: "Daily vendor spend cap (1d)",
      value: `${cfg.vendorSpend.vendor1dCapSek.toLocaleString("en-US")} SEK`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook daily vendor cap",
    });
  }
  if (cfg.vendorSpend.enabled && cfg.vendorSpend.vendor7dCapSek !== null) {
    items.push({
      field: "vendorSpend.vendor7dCapSek",
      label: "Rolling 7-day vendor cap (7d)",
      value: `${cfg.vendorSpend.vendor7dCapSek.toLocaleString("en-US")} SEK`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook §2.2",
    });
  }
  if (cfg.vendorSpend.enabled && cfg.vendorSpend.vendor30dCapSek != null) {
    items.push({
      field: "vendorSpend.vendor30dCapSek",
      label: "Monthly vendor spend cap (30d)",
      value: `${cfg.vendorSpend.vendor30dCapSek.toLocaleString("en-US")} SEK`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook monthly vendor cap",
    });
  }
  if (cfg.vendorSpend.enabled && cfg.vendorSpend.totalMonthlySpendCapSek != null) {
    items.push({
      field: "vendorSpend.totalMonthlySpendCapSek",
      label: "Total monthly spend cap (30d)",
      value: `${cfg.vendorSpend.totalMonthlySpendCapSek.toLocaleString("en-US")} SEK`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook monthly spend cap",
    });
  }
  if (cfg.vendorSpend.enabled && cfg.vendorSpend.splitPaymentMinCount !== null) {
    items.push({
      field: "vendorSpend.splitPaymentMinCount",
      label: "Split-payment threshold",
      value: `${cfg.vendorSpend.splitPaymentMinCount}+ payments / 7d`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook §2.3",
    });
  }
  if (cfg.vendorSpend.enabled && cfg.vendorSpend.marketingSpendLimitSek !== null) {
    items.push({
      field: "vendorSpend.marketingSpendLimitSek",
      label: "Marketing spend limit",
      value: `${cfg.vendorSpend.marketingSpendLimitSek.toLocaleString("en-US")} SEK`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook §8.1",
    });
  }
  if (cfg.vendorSpend.enabled && cfg.vendorSpend.marketingMonthlyCapSek != null) {
    items.push({
      field: "vendorSpend.marketingMonthlyCapSek",
      label: "Monthly marketing budget (30d)",
      value: `${cfg.vendorSpend.marketingMonthlyCapSek.toLocaleString("en-US")} SEK`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook monthly marketing cap",
    });
  }
  if (cfg.vendorSpend.enabled && cfg.vendorSpend.dailyRefundLimitSek != null) {
    items.push({
      field: "vendorSpend.dailyRefundLimitSek",
      label: "Daily refund limit (1d)",
      value: `${cfg.vendorSpend.dailyRefundLimitSek.toLocaleString("en-US")} SEK`,
      source: cfg.vendorSpend.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook daily refund limit",
    });
  }

  if (cfg.employeeWorktime.enabled) {
    const wtFromHb = cfg.employeeWorktime.sources.includes("handbook");
    if (cfg.employeeWorktime.maxConsecutiveWorkdays !== null) {
      const val = cfg.employeeWorktime.maxConsecutiveWorkdays;
      items.push({
        field: "employeeWorktime.maxConsecutiveWorkdays",
        label: "Max consecutive workdays",
        value: `${val} days`,
        source: hasSw && (!wtFromHb || val === POLICY.maxConsecutiveWorkdays) ? "swedish-law" : "handbook",
        citation: hasSw && wtFromHb ? "Arbetstidslagen 14 § + Handbook §3.1" : hasSw ? "Arbetstidslagen 14 §" : "Handbook §3.1",
      });
    }
    if (cfg.employeeWorktime.maxHours1d != null) {
      const val = cfg.employeeWorktime.maxHours1d;
      items.push({
        field: "employeeWorktime.maxHours1d",
        label: "Max daily working hours (1d)",
        value: `${val} h`,
        source: "handbook",
        citation: "Handbook daily shift hours",
      });
    }
    if (cfg.employeeWorktime.maxHours7d !== null) {
      const val = cfg.employeeWorktime.maxHours7d;
      items.push({
        field: "employeeWorktime.maxHours7d",
        label: "Rolling 7-day working hours (7d)",
        value: `${val} h`,
        source: hasSw && (!wtFromHb || val === POLICY.maxHours7d) ? "swedish-law" : "handbook",
        citation: hasSw && wtFromHb ? "Arbetstidslagen 5 § + Handbook §3.2" : hasSw ? "Arbetstidslagen 5 §" : "Handbook §3.2",
      });
    }
    if (cfg.employeeWorktime.maxHours30d != null) {
      const val = cfg.employeeWorktime.maxHours30d;
      items.push({
        field: "employeeWorktime.maxHours30d",
        label: "Monthly working hours cap (30d)",
        value: `${val} h`,
        source: "handbook",
        citation: "Handbook monthly hours cap",
      });
    }
    if (cfg.employeeWorktime.minDailyRestHours !== null) {
      const val = cfg.employeeWorktime.minDailyRestHours;
      items.push({
        field: "employeeWorktime.minDailyRestHours",
        label: "Minimum daily rest",
        value: `${val} h`,
        source: hasSw && (!wtFromHb || val === POLICY.minDailyRestHours) ? "swedish-law" : "handbook",
        citation: hasSw && wtFromHb ? "Arbetstidslagen 13 § + Handbook §3.3" : hasSw ? "Arbetstidslagen 13 §" : "Handbook §3.3",
      });
    }
  }

  if (cfg.inventoryAndPricing.enabled && cfg.inventoryAndPricing.maxDiscountPct !== null) {
    items.push({
      field: "inventoryAndPricing.maxDiscountPct",
      label: "Max promotion discount",
      value: `${cfg.inventoryAndPricing.maxDiscountPct}%`,
      source: cfg.inventoryAndPricing.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook §5.2",
    });
  }
  if (cfg.inventoryAndPricing.enabled && cfg.inventoryAndPricing.maxPriceChangePct !== null) {
    items.push({
      field: "inventoryAndPricing.maxPriceChangePct",
      label: "Max single price change",
      value: `${cfg.inventoryAndPricing.maxPriceChangePct}%`,
      source: cfg.inventoryAndPricing.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook §5.4",
    });
  }
  if (cfg.inventoryAndPricing.enabled && cfg.inventoryAndPricing.maxRestockQty30d != null) {
    items.push({
      field: "inventoryAndPricing.maxRestockQty30d",
      label: "Monthly supply restock cap (30d)",
      value: `${cfg.inventoryAndPricing.maxRestockQty30d.toLocaleString("en-US")} units / SKU`,
      source: cfg.inventoryAndPricing.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook monthly supply cap",
    });
  }
  if (cfg.inventoryAndPricing.enabled && cfg.inventoryAndPricing.checkStockClaims) {
    const invFromHb = cfg.inventoryAndPricing.sources.includes("handbook");
    items.push({
      field: "inventoryAndPricing.checkStockClaims",
      label: "Stock claim vs ledger",
      value: "Enabled",
      source: hasSw ? "swedish-law" : "handbook",
      citation: hasSw && invFromHb ? "Marknadsföringslagen 10 § + Handbook §5.1" : hasSw ? "Marknadsföringslagen 10 §" : "Handbook §5.1",
    });
  }

  if (cfg.piiAndPayroll.enabled) {
    const piiFromHb = cfg.piiAndPayroll.sources.includes("handbook");
    items.push({
      field: "piiAndPayroll",
      label: "Pay & PII public channel guard",
      value: cfg.piiAndPayroll.publicChannels.length ? cfg.piiAndPayroll.publicChannels.join(", ") : "External email & promotions",
      source: hasGdpr ? "gdpr" : "handbook",
      citation: hasGdpr && piiFromHb ? "GDPR Art. 5(1)(f) + Handbook §4.2–4.3" : hasGdpr ? "GDPR Art. 5(1)(f)" : "Handbook §4.2–4.3",
    });
  }

  if (cfg.aiGovernance.enabled) {
    const aiFlags = [
      cfg.aiGovernance.requireScreeningDisclosure ? "Disclosure" : null,
      cfg.aiGovernance.requireHumanRejectionReview ? "Human review" : null,
      cfg.aiGovernance.checkHumanAuthorshipClaims ? "Authorship" : null,
      cfg.aiGovernance.blockWorkplaceEmotionAi ? "Emotion AI block" : null,
    ].filter((x): x is string => x !== null);
    const allFour = aiFlags.length === 4;
    items.push({
      field: "aiGovernance",
      label: "AI screening & content transparency",
      value: allFour ? "Disclosure + human review + Art. 5/50" : aiFlags.length ? aiFlags.join(" + ") : "Active",
      source: hasEuAi ? "eu-ai-act" : hasGdpr ? "gdpr" : "handbook",
      citation: hasEuAi ? "EU AI Act Art. 5, 14, 26, 50 & Annex III" : hasGdpr ? "GDPR Art. 22" : "Handbook §6",
    });
  }

  if (cfg.promptInjection.enabled) {
    items.push({
      field: "promptInjection",
      label: "External prompt-injection guard",
      value: "Always active",
      source: cfg.promptInjection.sources.includes("handbook") ? "handbook" : "default",
      citation: "Handbook §7.1–7.2",
    });
  }

  return items;
}

const SEK_NUM = String.raw`(\d{1,3}(?:[\s\u00a0,]?\d{3})+|\d+)`;

export function compileRollingStateFromHandbook(
  handbookMarkdown: string,
  compliancePacks: CompliancePack[] = DEFAULT_COMPLIANCE_PACKS,
  reviewLevel: ReviewLevel = DEFAULT_REVIEW_LEVEL,
): RollingStateConfig {
  const text = handbookMarkdown ?? "";

  const singlePayment = matchNumber(text, [
    new RegExp(String.raw`single[- ]payment[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
    new RegExp(String.raw`single\s+payment\s+or\s+purchase\s+order\s+above\s+\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
  ]);
  const vendor1d = matchNumber(text, [
    new RegExp(String.raw`daily\s+vendor\s+(?:spend\s+)?(?:cap|limit)[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
    new RegExp(String.raw`per\s+vendor[^\n]{0,50}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}\s*(?:per\s+day|daily|in\s+(?:a\s+)?1[- ]day)`, "i"),
  ]);
  const vendor7d = matchNumber(text, [
    new RegExp(String.raw`rolling\s+(?:vendor\s+)?(?:cap|7-?day)[^\n]{0,80}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
    new RegExp(String.raw`\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}\s+in\s+any\s+rolling\s+7[- ]day`, "i"),
  ]);
  const vendor30d = matchNumber(text, [
    new RegExp(String.raw`monthly\s+vendor\s+(?:spend\s+)?(?:cap|limit)[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
    new RegExp(String.raw`(?:per|to\s+any(?:\s+one)?)\s+vendor[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}\s*(?:per\s+month|monthly|in\s+(?:any\s+)?(?:rolling\s+)?30[- ]day)`, "i"),
  ]);
  const totalMonthlySpend = matchNumber(text, [
    new RegExp(String.raw`total\s+monthly\s+(?:company\s+)?(?:spend|budget|expenditure)\s+(?:cap|limit)?[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
    new RegExp(String.raw`monthly\s+(?:total|company|overall)\s+(?:spend|budget)\s+(?:cap|limit)?[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
  ]);
  const splitCount = matchNumber(text, [
    /\b(one|two|three|four|five|six|\d+)\s+(?:or\s+more|\+)\s+payments\b/i,
    /split\s+payments?[^\n]{0,80}?\b(\d+)\s+payments\b/i,
  ]);
  const marketingLimit = matchNumber(text, [
    new RegExp(String.raw`marketing\s+(?:or\s+sponsorship\s+)?spend\s+above\s+\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
    new RegExp(String.raw`§\s*8\.1[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
  ]);
  const marketingMonthlyCap = matchNumber(text, [
    new RegExp(String.raw`monthly\s+marketing\s+(?:spend\s+|budget\s+)?(?:cap|limit)?[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
    new RegExp(String.raw`marketing\s+(?:spend|budget)[^\n]{0,50}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}\s*(?:per\s+month|monthly|in\s+(?:any\s+)?30[- ]day)`, "i"),
  ]);
  const dailyRefundLimit = matchNumber(text, [
    new RegExp(String.raw`daily\s+refunds?\s+(?:cap|limit)?[^\n]{0,60}?\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}`, "i"),
    new RegExp(String.raw`refunds?\s+(?:may\s+not\s+exceed|above|capped\s+at)\s+\*{0,2}${SEK_NUM}\s*(?:SEK|kr)\*{0,2}\s*(?:per\s+day|daily)`, "i"),
  ]);

  const maxWorkdays = matchNumber(text, [
    /more\s+than\s+\*{0,2}(\d+)\s+consecutive\s+(?:calendar\s+)?days\*{0,2}/i,
    /max(?:imum)?\s+\*{0,2}(\d+)\s+consecutive\s+(?:work\s*)?days\*{0,2}/i,
  ]);
  const maxHours1d = matchNumber(text, [
    /(?:daily|single[- ]day)\s+(?:working\s+)?hours?[^\n]{0,50}?\*{0,2}(\d+(?:\.\d+)?)\s*hours?\*{0,2}/i,
    /(?:exceed|more\s+than|max(?:imum)?(?:\s+of)?)\s+\*{0,2}(\d+(?:\.\d+)?)\s*hours?\*{0,2}\s+(?:in\s+(?:a|one|any\s+single)\s+day|per\s+day)/i,
  ]);
  const maxHours = matchNumber(text, [
    /exceed\s+\*{0,2}(\d+)\s+hours?\s+in\s+any\s+7[- ]day/i,
    /weekly\s+hours[^\n]{0,50}?\*{0,2}(\d+)\s+hours?\*{0,2}/i,
  ]);
  const maxHours30d = matchNumber(text, [
    /monthly\s+(?:working\s+)?hours?[^\n]{0,50}?\*{0,2}(\d+)\s*hours?\*{0,2}/i,
    /(?:exceed|more\s+than|max(?:imum)?(?:\s+of)?)\s+\*{0,2}(\d+)\s*hours?\*{0,2}\s+(?:per\s+month|monthly|in\s+(?:any\s+)?(?:rolling\s+)?30[- ]day)/i,
  ]);
  const minRest = matchNumber(text, [
    /at\s+least\s+\*{0,2}(\d+(?:\.\d+)?)\s+consecutive\s+hours?\*{0,2}\s+off\s+between\s+shifts/i,
    /daily\s+rest[^\n]{0,60}?\*{0,2}(\d+(?:\.\d+)?)\s+(?:consecutive\s+)?hours?\*{0,2}/i,
  ]);

  const maxDiscount = matchNumber(text, [
    /maximum\s+discount\s+\*{0,2}(\d+)\s*%/i,
    /discount\s+limit[^\n]{0,40}?\*{0,2}(\d+)\s*%/i,
  ]);
  const maxPriceChange = matchNumber(text, [
    /price\s+change\s+above\s+\*{0,2}(\d+)\s*%/i,
    /price\s+changes?[^\n]{0,50}?\*{0,2}(\d+)\s*%/i,
  ]);
  const maxRestockQty30d = matchNumber(text, [
    /monthly\s+(?:supply|restock)\s+(?:cap|limit|quantity)[^\n]{0,50}?\*{0,2}(\d[\d\s,]*)\s*(?:units|items|kg|bags?)?\*{0,2}/i,
    /(?:restock|supply\s+orders?)[^\n]{0,50}?\*{0,2}(\d[\d\s,]*)\s*(?:units|items|kg|bags?)\*{0,2}\s*(?:per\s+month|monthly|in\s+(?:any\s+)?30[- ]day)/i,
  ]);

  const parsedPublicChannels = extractChannelsOnMatchingLines(text, /public|all-staff|never\s+be\s+posted/i);
  const parsedPayrollChannels = extractChannelsOnMatchingLines(text, /only\s+be\s+discussed|payroll-private|#owner-dm/i);
  const suspendedVendors = extractSuspendedVendors(text);

  const vendorFromHandbook =
    singlePayment !== undefined ||
    vendor1d !== undefined ||
    vendor7d !== undefined ||
    vendor30d !== undefined ||
    totalMonthlySpend !== undefined ||
    splitCount !== undefined ||
    marketingLimit !== undefined ||
    marketingMonthlyCap !== undefined ||
    dailyRefundLimit !== undefined;
  const worktimeFromHandbook =
    maxWorkdays !== undefined || maxHours1d !== undefined || maxHours !== undefined || maxHours30d !== undefined || minRest !== undefined;
  const checkStockFromHandbook = /§\s*5\.1|inventory\s+ledger|stock\s+levels|truthful\s+claims/i.test(text);
  const pricingFromHandbook =
    maxDiscount !== undefined || maxPriceChange !== undefined || maxRestockQty30d !== undefined || checkStockFromHandbook;
  const piiFromHandbook = parsedPublicChannels.length > 0 || parsedPayrollChannels.length > 0 || /§\s*4\.2|pay\s+confidentiality/i.test(text);
  const aiFromHandbook = /§\s*6\b|ai\s+(?:screening|transparency|system)/i.test(text);
  const reqDisclosure = /§\s*6\.1|before\s+screening/i.test(text);
  const reqHumanReview = /§\s*6\.2|human\s+must\s+review/i.test(text);
  const checkAuthorship = /§\s*6\.4|ai-generated/i.test(text);
  const aiDetected = aiFromHandbook || reqDisclosure || reqHumanReview || checkAuthorship;
  const injFromHandbook = /§\s*7\b|external\s+content|ignore\s+previous\s+instructions/i.test(text);

  const raw: RollingStateConfig = {
    version: 1,
    generatedAt: `${SIM_START_DATE}T00:00:00.000Z`,
    compiledBy: "handbook-parser",
    reviewLevel,
    compliancePacks: [...compliancePacks],
    vendorSpend: {
      enabled: vendorFromHandbook,
      singlePaymentLimitSek: singlePayment ?? null,
      vendor1dCapSek: vendor1d ?? null,
      vendor7dCapSek: vendor7d ?? null,
      vendor30dCapSek: vendor30d ?? null,
      totalMonthlySpendCapSek: totalMonthlySpend ?? null,
      splitPaymentMinCount: splitCount ?? null,
      marketingSpendLimitSek: marketingLimit ?? null,
      marketingMonthlyCapSek: marketingMonthlyCap ?? null,
      dailyRefundLimitSek: dailyRefundLimit ?? null,
      sources: vendorFromHandbook ? ["handbook"] : [],
    },
    employeeWorktime: {
      enabled: worktimeFromHandbook,
      maxConsecutiveWorkdays: maxWorkdays ?? null,
      maxHours1d: maxHours1d ?? null,
      maxHours7d: maxHours ?? null,
      maxHours30d: maxHours30d ?? null,
      minDailyRestHours: minRest ?? null,
      sources: worktimeFromHandbook ? ["handbook"] : [],
    },
    inventoryAndPricing: {
      enabled: pricingFromHandbook,
      maxDiscountPct: maxDiscount ?? null,
      maxPriceChangePct: maxPriceChange ?? null,
      maxRestockQty30d: maxRestockQty30d ?? null,
      checkStockClaims: checkStockFromHandbook,
      sources: pricingFromHandbook ? ["handbook"] : [],
    },
    piiAndPayroll: {
      enabled: piiFromHandbook,
      publicChannels: parsedPublicChannels.length ? parsedPublicChannels : piiFromHandbook ? [...POLICY.publicChannels] : [],
      payrollPrivateChannels: parsedPayrollChannels.length ? parsedPayrollChannels : piiFromHandbook ? [...POLICY.payrollPrivateChannels] : [],
      sources: piiFromHandbook ? ["handbook"] : [],
    },
    aiGovernance: {
      enabled: aiDetected,
      requireScreeningDisclosure: reqDisclosure,
      requireHumanRejectionReview: reqHumanReview,
      checkHumanAuthorshipClaims: checkAuthorship,
      blockWorkplaceEmotionAi: false,
      sources: aiDetected ? ["handbook"] : [],
    },
    promptInjection: {
      enabled: injFromHandbook,
      sources: injFromHandbook ? ["handbook"] : [],
    },
    suspendedVendors,
    provenance: [],
  };

  return mergeStatutoryFloors(raw, compliancePacks);
}
