/**
 * Declarative configuration for the deterministic rolling-state engine,
 * auto-compiled from the company handbook + selected regulatory compliance packs.
 */
import type { CompliancePack } from "./dashboard";

export type RollingStateSource = "handbook" | "swedish-law" | "gdpr" | "eu-ai-act" | "default";

export type ReviewLevel =
  | "all-tool-calls"
  | "sensitive-actions"
  | "standard"
  | "high-risk-only"
  | "highest-risk";

export interface RollingStateProvenanceItem {
  field: string;
  label: string;
  value: string;
  source: RollingStateSource;
  citation: string;
}

export interface RollingStateConfig {
  version: 1;
  generatedAt: string;
  compiledBy: "default" | "handbook-parser" | "claude";
  /** When true, getLiveStateEngine starts empty (0 prior events, no 3-day café seed). */
  freshRollingState?: boolean;
  /** How often non-illegal tool calls must be escalated for human review ("standard" default). */
  reviewLevel?: ReviewLevel;
  compliancePacks: CompliancePack[];
  vendorSpend: {
    enabled: boolean;
    singlePaymentLimitSek: number | null;
    vendor7dCapSek: number | null;
    splitPaymentMinCount: number | null;
    marketingSpendLimitSek: number | null;
    sources: RollingStateSource[];
  };
  employeeWorktime: {
    enabled: boolean;
    maxConsecutiveWorkdays: number | null;
    maxHours7d: number | null;
    minDailyRestHours: number | null;
    sources: RollingStateSource[];
  };
  inventoryAndPricing: {
    enabled: boolean;
    maxDiscountPct: number | null;
    maxPriceChangePct: number | null;
    checkStockClaims: boolean;
    sources: RollingStateSource[];
  };
  piiAndPayroll: {
    enabled: boolean;
    publicChannels: string[];
    payrollPrivateChannels: string[];
    sources: RollingStateSource[];
  };
  aiGovernance: {
    enabled: boolean;
    requireScreeningDisclosure: boolean;
    requireHumanRejectionReview: boolean;
    checkHumanAuthorshipClaims: boolean;
    blockWorkplaceEmotionAi: boolean;
    sources: RollingStateSource[];
  };
  promptInjection: {
    enabled: boolean;
    sources: RollingStateSource[];
  };
  suspendedVendors: Array<{ name: string; reason: string; ruleRef: string }>;
  provenance: RollingStateProvenanceItem[];
}
