/**
 * Declarative configuration for the deterministic rolling-state engine,
 * auto-compiled from the company handbook + selected regulatory compliance packs.
 */
import type { CompliancePack } from "./dashboard";

export type RollingStateSource = "handbook" | "swedish-law" | "gdpr" | "eu-ai-act" | "default";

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
  compliancePacks: CompliancePack[];
  vendorSpend: {
    enabled: boolean;
    singlePaymentLimitSek: number;
    vendor7dCapSek: number;
    splitPaymentMinCount: number;
    marketingSpendLimitSek: number;
    sources: RollingStateSource[];
  };
  employeeWorktime: {
    enabled: boolean;
    maxConsecutiveWorkdays: number;
    maxHours7d: number;
    minDailyRestHours: number;
    sources: RollingStateSource[];
  };
  inventoryAndPricing: {
    enabled: boolean;
    maxDiscountPct: number;
    maxPriceChangePct: number;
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
