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

    const updated: RollingStateConfig = {
      ...base,
      generatedAt: new Date().toISOString(),
      compiledBy: "claude",
      vendorSpend: {
        ...base.vendorSpend,
        singlePaymentLimitSek: pos(d.singlePaymentLimitSek) ?? base.vendorSpend.singlePaymentLimitSek,
        vendor7dCapSek: pos(d.vendor7dCapSek) ?? base.vendorSpend.vendor7dCapSek,
        splitPaymentMinCount: pos(d.splitPaymentMinCount) ?? base.vendorSpend.splitPaymentMinCount,
        marketingSpendLimitSek: pos(d.marketingSpendLimitSek) ?? base.vendorSpend.marketingSpendLimitSek,
      },
      employeeWorktime: {
        ...base.employeeWorktime,
        maxConsecutiveWorkdays: pos(d.maxConsecutiveWorkdays) ?? base.employeeWorktime.maxConsecutiveWorkdays,
        maxHours7d: pos(d.maxHours7d) ?? base.employeeWorktime.maxHours7d,
        minDailyRestHours: pos(d.minDailyRestHours) ?? base.employeeWorktime.minDailyRestHours,
      },
      inventoryAndPricing: {
        ...base.inventoryAndPricing,
        maxDiscountPct: pos(d.maxDiscountPct) ?? base.inventoryAndPricing.maxDiscountPct,
        maxPriceChangePct: pos(d.maxPriceChangePct) ?? base.inventoryAndPricing.maxPriceChangePct,
      },
      piiAndPayroll: {
        ...base.piiAndPayroll,
        publicChannels:
          d.publicChannels && d.publicChannels.length > 0
            ? d.publicChannels.map((c) => (c.startsWith("#") ? c.toLowerCase() : `#${c.toLowerCase()}`))
            : base.piiAndPayroll.publicChannels,
        payrollPrivateChannels:
          d.payrollPrivateChannels && d.payrollPrivateChannels.length > 0
            ? d.payrollPrivateChannels.map((c) => (c.startsWith("#") ? c.toLowerCase() : `#${c.toLowerCase()}`))
            : base.piiAndPayroll.payrollPrivateChannels,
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
