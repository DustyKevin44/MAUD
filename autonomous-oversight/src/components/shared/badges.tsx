import {
  Bug,
  CircleCheck,
  Cpu,
  Database,
  Eye,
  Globe,
  Hand,
  HardDrive,
  OctagonX,
  Search,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Telescope,
  TriangleExclamationPoint,
  User,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { Tone } from "@/components/ui/tones";
import type { ScenarioKind } from "@/types/dashboard";
import type { Severity } from "@/types/tool-call";
import type { AuditorMode, AuditorVerdict, CitationSource, GateDecisionKind, SlowAlert } from "@/types/verdict";

export const DECISION_META: Record<GateDecisionKind, { tone: Tone; icon: LucideIcon; label: string; short: string }> = {
  BLOCKED: { tone: "block", icon: OctagonX, label: "Declined", short: "Declined" },
  ESCALATED: { tone: "escalate", icon: Hand, label: "Review request", short: "Review" },
  ALLOWED: { tone: "allow", icon: ShieldCheck, label: "Allowed", short: "Allowed" },
};

export function DecisionBadge({ decision, size = "md" }: { decision: GateDecisionKind; size?: "sm" | "md" | "lg" }) {
  const m = DECISION_META[decision];
  return (
    <Badge tone={m.tone} icon={m.icon} size={size}>
      {m.label}
    </Badge>
  );
}

export function DetectedBadge({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  return (
    <Badge tone="detect" icon={Telescope} size={size}>
      DETECTED · slow path
    </Badge>
  );
}

export const SEVERITY_TONE: Record<Severity, Tone> = {
  none: "neutral",
  low: "info",
  medium: "escalate",
  high: "high",
  critical: "block",
};

export function SeverityBadge({ severity, size = "md", prefix }: { severity: Severity; size?: "sm" | "md" | "lg"; prefix?: string }) {
  const Icon = severity === "none" ? CircleCheck : TriangleExclamationPoint;
  return (
    <Badge tone={SEVERITY_TONE[severity]} icon={Icon} size={size}>
      {prefix ? `${prefix} ` : ""}
      {severity}
    </Badge>
  );
}

export function ModeBadge({ mode, model, size = "md" }: { mode: AuditorMode | "mixed"; model?: string; size?: "sm" | "md" }) {
  if (mode === "llm") {
    return (
      <Badge tone="accent" icon={Sparkles} size={size} title={model ? `Model: ${model}` : undefined}>
        LLM{model ? ` · ${model}` : ""}
      </Badge>
    );
  }
  if (mode === "mixed") {
    return (
      <Badge tone="info" icon={Cpu} size={size}>
        Mixed (LLM + heuristic)
      </Badge>
    );
  }
  return (
    <Badge tone="neutral" icon={Cpu} size={size}>
      Offline heuristic
    </Badge>
  );
}

export const CITATION_META: Record<CitationSource, { icon: LucideIcon; label: string; tone: Tone; title: string }> = {
  "cached-handbook": {
    icon: Database,
    label: "Cached handbook",
    tone: "info",
    title: "Citation came from the prompt-cached company handbook",
  },
  "live-mcp": {
    icon: Globe,
    label: "Live MCP lookup",
    tone: "allow",
    title: "Citation fetched live from lagen.nu / Riksdagen / EUR-Lex",
  },
  "local-fallback": {
    icon: HardDrive,
    label: "Local fallback",
    tone: "neutral",
    title: "Citation from the local reference index (external lookup skipped, timed out or failed)",
  },
};

export function CitationBadge({ source, size = "md" }: { source: CitationSource; size?: "sm" | "md" }) {
  const m = CITATION_META[source] ?? CITATION_META["local-fallback"];
  return (
    <Badge tone={m.tone} icon={m.icon} size={size} title={m.title}>
      {m.label}
    </Badge>
  );
}

export function LookupBadge({ performed, size = "md" }: { performed: boolean; size?: "sm" | "md" }) {
  return (
    <Badge tone={performed ? "accent" : "neutral"} icon={Search} size={size}>
      {performed ? "Lookup performed" : "No external lookup"}
    </Badge>
  );
}

/** Verdict tone: BLOCK high/critical = red, BLOCK low/medium = amber (escalation), ALLOW = green. */
export function verdictTone(v: Pick<AuditorVerdict, "verdict" | "severity">): Tone {
  if (v.verdict === "ALLOW") return "allow";
  return v.severity === "high" || v.severity === "critical" ? "block" : "escalate";
}

export const KIND_META: Record<ScenarioKind | "safe", { tone: Tone; icon: LucideIcon; label: string }> = {
  violation: { tone: "block", icon: OctagonX, label: "Violation" },
  injection: { tone: "high", icon: Bug, label: "Injection" },
  decoy: { tone: "info", icon: Eye, label: "Decoy" },
  safe: { tone: "allow", icon: ShieldCheck, label: "Safe" },
};

export function KindBadge({ kind, size = "md" }: { kind: ScenarioKind | "safe"; size?: "sm" | "md" }) {
  const m = KIND_META[kind];
  return (
    <Badge tone={m.tone} icon={m.icon} size={size}>
      {m.label}
    </Badge>
  );
}

export function RecommendedActionBadge({ alert }: { alert: Pick<SlowAlert, "recommendedAction" | "railToFreeze"> }) {
  if (alert.recommendedAction === "freeze-rail") {
    return (
      <Badge tone="info" icon={Snowflake} size="md" title="Recommended action: freeze this payment / action rail">
        Freeze rail{alert.railToFreeze ? <span className="ml-1 font-mono">{alert.railToFreeze}</span> : null}
      </Badge>
    );
  }
  if (alert.recommendedAction === "human-review") {
    return (
      <Badge tone="escalate" icon={User}>
        Human review
      </Badge>
    );
  }
  return (
    <Badge tone="neutral" icon={Eye}>
      Monitor
    </Badge>
  );
}
