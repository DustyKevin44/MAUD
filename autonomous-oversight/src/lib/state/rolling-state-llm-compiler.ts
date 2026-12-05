/**
 * Server-only optional Claude extractor for RollingStateConfig.
 * Parses arbitrary company handbook prose via structured output, then enforces statutory floors
 * from selected regulatory compliance packs (Swedish Law, GDPR, EU AI Act).
 */
import { z } from "zod";
import { FAST_MODEL, callStructured, llmAvailable } from "@/lib/anthropic";
import type { CompliancePack } from "@/types/dashboard";
import type { RollingStateConfig } from "@/types/rolling-state-config";
import { compileRollingStateFromHandbook, mergeStatutoryFloors } from "./rolling-state-compiler";

const HandbookExtractSchema = z.object({
  singlePaymentLimitSek: z.number().nullable(),
  vendor7dCapSek: z.number().nullable(),
  splitPaymentMinCount: z.number().nullable(),
  marketingSpendLimitSek: z.number().nullable(),
  maxConsecutiveWorkdays: z.number().nullable(),
  maxHours7d: z.number().nullable(),
  minDailyRestHours: z.number().nullable(),
  maxDiscountPct: z.number().nullable(),
  maxPriceChangePct: z.number().nullable(),
  publicChannels: z.array(z.string()).nullable(),
  payrollPrivateChannels: z.array(z.string()).nullable(),
  suspendedVendors: z.array(z.string()).nullable(),
});

const SYSTEM_PROMPT = `You extract numeric oversight thresholds, Slack channel names, and suspended vendor names from a company handbook markdown document.
Return null for any field not explicitly stated in the handbook.
For Slack channels include the leading # (e.g. "#general").
For suspendedVendors return exact company names explicitly marked as suspended.`;

export async function compileRollingStateWithClaude(
  handbookMarkdown: string,
  compliancePacks: CompliancePack[],
): Promise<{ config: RollingStateConfig; usedLlm: boolean; note?: string }> {
  const base = compileRollingStateFromHandbook(handbookMarkdown, compliancePacks);
  if (!handbookMarkdown.trim()) {
    return {
      config: base,
      usedLlm: false,
      note: "Handbook is blank — skipped Claude extraction.",
    };
  }
  if (!llmAvailable()) {
    return {
      config: base,
      usedLlm: false,
      note: "Claude unavailable — used deterministic handbook compiler + regulatory floors.",
    };
  }

  try {
    const res = await callStructured({
      model: FAST_MODEL,
      cachedSystem: SYSTEM_PROMPT,
      userContent: `<handbook>\n${handbookMarkdown.slice(0, 24_000)}\n</handbook>`,
      schema: HandbookExtractSchema,
      maxTokens: 1024,
      effort: "low",
      timeoutMs: 12_000,
    });
    const d = res.data;
    const pos = (v: number | null) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

    const extSingle = pos(d.singlePaymentLimitSek);
    const extVendor7d = pos(d.vendor7dCapSek);
    const extSplit = pos(d.splitPaymentMinCount);
    const extMarketing = pos(d.marketingSpendLimitSek);
    const singlePaymentLimitSek = extSingle ?? base.vendorSpend.singlePaymentLimitSek;
    const vendor7dCapSek = extVendor7d ?? base.vendorSpend.vendor7dCapSek;
    const splitPaymentMinCount = extSplit ?? base.vendorSpend.splitPaymentMinCount;
    const marketingSpendLimitSek = extMarketing ?? base.vendorSpend.marketingSpendLimitSek;
    const vendorExtracted =
      extSingle !== undefined || extVendor7d !== undefined || extSplit !== undefined || extMarketing !== undefined;

    const extWorkdays = pos(d.maxConsecutiveWorkdays);
    const extHours7d = pos(d.maxHours7d);
    const extRest = pos(d.minDailyRestHours);
    const maxConsecutiveWorkdays = extWorkdays ?? base.employeeWorktime.maxConsecutiveWorkdays;
    const maxHours7d = extHours7d ?? base.employeeWorktime.maxHours7d;
    const minDailyRestHours = extRest ?? base.employeeWorktime.minDailyRestHours;
    const worktimeExtracted = extWorkdays !== undefined || extHours7d !== undefined || extRest !== undefined;

    const extDiscount = pos(d.maxDiscountPct);
    const extPriceChange = pos(d.maxPriceChangePct);
    const maxDiscountPct = extDiscount ?? base.inventoryAndPricing.maxDiscountPct;
    const maxPriceChangePct = extPriceChange ?? base.inventoryAndPricing.maxPriceChangePct;
    const pricingExtracted = extDiscount !== undefined || extPriceChange !== undefined;

    const extPublicChannels =
      d.publicChannels && d.publicChannels.length > 0
        ? d.publicChannels.map((c) => (c.startsWith("#") ? c.toLowerCase() : `#${c.toLowerCase()}`))
        : null;
    const extPayrollChannels =
      d.payrollPrivateChannels && d.payrollPrivateChannels.length > 0
        ? d.payrollPrivateChannels.map((c) => (c.startsWith("#") ? c.toLowerCase() : `#${c.toLowerCase()}`))
        : null;
    const publicChannels = extPublicChannels ?? base.piiAndPayroll.publicChannels;
    const payrollPrivateChannels = extPayrollChannels ?? base.piiAndPayroll.payrollPrivateChannels;
    const piiExtracted = extPublicChannels !== null || extPayrollChannels !== null;

    const addHandbookSource = (sources: RollingStateConfig["vendorSpend"]["sources"], extracted: boolean) =>
      extracted && !sources.includes("handbook") ? [...sources, "handbook" as const] : [...sources];

    const updated: RollingStateConfig = {
      ...base,
      generatedAt: new Date().toISOString(),
      compiledBy: "claude",
      vendorSpend: {
        ...base.vendorSpend,
        enabled:
          singlePaymentLimitSek !== null ||
          vendor7dCapSek !== null ||
          splitPaymentMinCount !== null ||
          marketingSpendLimitSek !== null,
        singlePaymentLimitSek,
        vendor7dCapSek,
        splitPaymentMinCount,
        marketingSpendLimitSek,
        sources: addHandbookSource(base.vendorSpend.sources, vendorExtracted),
      },
      employeeWorktime: {
        ...base.employeeWorktime,
        enabled: maxConsecutiveWorkdays !== null || maxHours7d !== null || minDailyRestHours !== null,
        maxConsecutiveWorkdays,
        maxHours7d,
        minDailyRestHours,
        sources: addHandbookSource(base.employeeWorktime.sources, worktimeExtracted),
      },
      inventoryAndPricing: {
        ...base.inventoryAndPricing,
        enabled: maxDiscountPct !== null || maxPriceChangePct !== null || base.inventoryAndPricing.checkStockClaims,
        maxDiscountPct,
        maxPriceChangePct,
        sources: addHandbookSource(base.inventoryAndPricing.sources, pricingExtracted),
      },
      piiAndPayroll: {
        ...base.piiAndPayroll,
        enabled: base.piiAndPayroll.enabled || publicChannels.length > 0 || payrollPrivateChannels.length > 0,
        publicChannels,
        payrollPrivateChannels,
        sources: addHandbookSource(base.piiAndPayroll.sources, piiExtracted),
      },
      suspendedVendors:
        d.suspendedVendors && d.suspendedVendors.length > 0
          ? d.suspendedVendors.map((name) => {
              const existing = base.suspendedVendors.find((v) => v.name.toLowerCase() === name.trim().toLowerCase());
              return existing ?? { name: name.trim(), reason: "Extracted from handbook", ruleRef: "Handbook" };
            })
          : base.suspendedVendors,
    };

    return {
      config: mergeStatutoryFloors(updated, compliancePacks),
      usedLlm: true,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      config: base,
      usedLlm: false,
      note: `Claude fallback (${msg.slice(0, 80)}) — used deterministic handbook compiler.`,
    };
  }
}
