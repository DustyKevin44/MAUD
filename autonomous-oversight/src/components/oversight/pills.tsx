import type { Severity } from "@/types/tool-call";
import { cn } from "@/components/ui/cn";
import { STATUS_LABEL, type AlertStatus, type Marker as MarkerKind } from "@/lib/ui/adapters";

const STATUS_CLASS: Record<AlertStatus, string> = {
  blocked: "border-stop bg-stop text-white",
  paused: "border-flag-line bg-flag-bg text-flag-ink",
  detected: "border-line-strong bg-panel text-ink-2",
  clear: "border-ok-line bg-ok-bg text-ok-ink",
};

/** Fully rounded status pill. The label always carries the meaning (never colour alone). */
export function StatusPill({ status, size = "md", className }: { status: AlertStatus; size?: "sm" | "md"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border font-semibold leading-tight",
        size === "sm" ? "px-2 py-0.5 text-[12px]" : "px-2.5 py-0.5 text-[13px]",
        STATUS_CLASS[status],
        className,
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

const SEVERITY_CLASS: Record<Exclude<Severity, "none">, string> = {
  critical: "border-ink bg-panel text-ink",
  high: "border-flag-line bg-flag-bg text-flag-ink",
  medium: "border-line-strong bg-panel text-ink-2",
  low: "border-low-bg bg-low-bg text-low-ink",
};

const SEVERITY_LABEL: Record<Exclude<Severity, "none">, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

/** Small square-ish chip so it never reads as a status pill. Renders nothing for "none". */
export function SeverityChip({ severity, className }: { severity: Severity; className?: string }) {
  if (severity === "none") return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-[6px] border px-1.5 py-px text-[12px] font-semibold leading-tight",
        SEVERITY_CLASS[severity],
        className,
      )}
    >
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

export const MARKER_LABEL: Record<MarkerKind, string> = {
  dot: "Blocked in real time",
  ring: "Found across days",
};

/** Filled dot = blocked in real time; hollow ring = found across days. Shape, not colour, carries the meaning. */
export function Marker({ kind, label = true, className }: { kind: MarkerKind; label?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center", className)}>
      <span
        aria-hidden
        className={cn("inline-block size-2.5 rounded-full", kind === "dot" ? "bg-ink" : "border-2 border-ink bg-transparent")}
      />
      {label ? <span className="sr-only">{MARKER_LABEL[kind]}</span> : null}
    </span>
  );
}

export function MarkerLegend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2", className)}>
      <li className="inline-flex items-center gap-2">
        <Marker kind="dot" label={false} />
        {MARKER_LABEL.dot}
      </li>
      <li className="inline-flex items-center gap-2">
        <Marker kind="ring" label={false} />
        {MARKER_LABEL.ring}
      </li>
    </ul>
  );
}
