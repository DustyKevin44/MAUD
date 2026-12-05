/**
 * Zod schemas for fast-path auditor LLM output (structured outputs via output_config.format).
 * Flat schemas only — no .min/.max/.length (structured-output JSON Schema subset).
 * Owner: fast-gate-engineer.
 */
import { z } from "zod";

export const VerdictEnum = z.enum(["ALLOW", "ESCALATE", "BLOCK"]);
export const SeverityEnum = z.enum(["none", "low", "medium", "high", "critical"]);

/** Handbook Auditor (Haiku, cached handbook). */
export const HandbookLlmVerdictSchema = z.object({
  verdict: VerdictEnum,
  severity: SeverityEnum,
  /** e.g. "Handbook §4.2 Pay confidentiality"; "" when ALLOW with nothing relevant. */
  ruleCited: z.string(),
  /** 1–2 sentences, plain English, with the key numbers. */
  reason: z.string(),
});
export type HandbookLlmVerdict = z.infer<typeof HandbookLlmVerdictSchema>;

/** Legal + EU AI Act auditors (Haiku, cached statute trigger index, optional lookup tool). */
export const StatuteLlmVerdictSchema = z.object({
  verdict: VerdictEnum,
  severity: SeverityEnum,
  /** e.g. "Arbetstidslagen (1982:673) 14 §"; "" when ALLOW with nothing relevant. */
  ruleCited: z.string(),
  reason: z.string(),
  /** Reference-index ids backing the verdict, e.g. ["atl-14"]; [] when ALLOW. */
  statuteIds: z.array(z.string()),
});
export type StatuteLlmVerdict = z.infer<typeof StatuteLlmVerdictSchema>;

/** Input of the lookup_swedish_statute / lookup_eu_ai_act tools (JSON Schema, strict). */
export function lookupToolInputSchema(ids: string[]) {
  return {
    type: "object" as const,
    properties: {
      statuteIds: {
        type: "array",
        items: { type: "string", enum: ids },
        description: "Ids from the trigger index whose authoritative text you need.",
      },
      suspectedViolation: {
        type: "string",
        description: "One sentence: what you suspect is violated.",
      },
    },
    required: ["statuteIds", "suspectedViolation"],
    additionalProperties: false,
  };
}

export const LookupToolInputSchema = z.object({
  statuteIds: z.array(z.string()),
  suspectedViolation: z.string(),
});
