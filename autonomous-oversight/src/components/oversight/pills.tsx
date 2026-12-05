import { CircleCheck, Hand, OctagonX, Telescope, type LucideIcon } from "lucide-react";
import type { Severity } from "@/types/tool-call";
import { SEVERITY_RANK } from "@/types/tool-call";
import { cn } from "@/components/ui/cn";
import { STATUS_LABEL, type AlertStatus, type Marker as MarkerKind } from "@/lib/ui/adapters";

const STATUS_CLASS: Record<AlertStatus, string> = {
  blocked: "border-block-line bg-block-bg text-block-ink",
  paused: "border-flag-line bg-flag-bg text-flag-ink",
  detected: "border-detect-line bg-detect-bg text-detect-ink",
  clear: "border-ok-line bg-ok-bg text-ok-ink",
};

export const STATUS_ICON: Record<AlertStatus, LucideIcon> = {
  blocked: OctagonX,
  paused: Hand,
  detected: Telescope,
  clear: CircleCheck,
};

/** Status mark colour (rails, dots, bars). */
export const STATUS_FILL: Record<AlertStatus, string> = {
  blocked: "bg-block",
  paused: "bg-pause",
  detected: "bg-detect",
  clear: "bg-clear",
};

/** Fully rounded status pill: icon + label, so meaning never rides on colour alone. */
export function StatusPill({ status, size = "md", className }: { status: AlertStatus; size?: "sm" | "md" | "lg"; className?: string }) {
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border font-semibold leading-tight",
        size === "sm" && "px-2 py-0.5 text-[12px]",
        size === "md" && "px-2.5 py-0.5 text-[13px]",
        size === "lg" && "gap-1.5 px-3 py-1 text-[15px]",
        STATUS_CLASS[status],
        className,
      )}
    >
      <Icon aria-hidden className={size === "lg" ? "size-4" : "size-3.5"} />
      {STATUS_LABEL[status]}
    </span>
  );
}

const SEVERITY_LABEL: Record<Exclude<Severity, "none">, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

/**
 * Severity as a 4-step meter + label. Kept monochrome on purpose: the status colours are reserved
 * for what happened (blocked / paused / detected / clear), severity is how bad it is.
 */
export function SeverityChip({ severity, className }: { severity: Severity; className?: string }) {
  if (severity === "none") return null;
  const rank = SEVERITY_RANK[severity];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-line-strong px-1.5 py-px text-[12px] font-semibold leading-tight",
        rank >= 4 ? "text-ink" : rank === 3 ? "text-ink-2" : "text-ink-3",
        className,
      )}
    >
      <span aria-hidden className="flex items-end gap-px">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={cn("w-[3px] rounded-[1px]", i <= rank ? (rank >= 4 ? "bg-ink" : "bg-ink-2") : "bg-line-strong")}
            style={{ height: 3 + i * 2 }}
          />
        ))}
      </span>
      {SEVERITY_LABEL[severity]}
    </span>
  );
}

export const MARKER_LABEL: Record<MarkerKind, string> = {
  dot: "Caught before it ran",
  ring: "Spotted in the daily review",
};

/** Filled dot = caught in real time; hollow ring = found across days. Shape carries the meaning; colour follows the status. */
export function Marker({
  kind,
  status,
  label = true,
  className,
}: {
  kind: MarkerKind;
  status?: AlertStatus;
  label?: boolean;
  className?: string;
}) {
  const tone = status === "blocked" ? "block" : status === "paused" ? "pause" : status === "clear" ? "clear" : kind === "ring" ? "detect" : "ink";
  return (
    <span className={cn("inline-flex shrink-0 items-center", className)}>
      <span
        aria-hidden
        className={cn(
          "inline-block size-2.5 rounded-full",
          kind === "dot"
            ? { block: "bg-block", pause: "bg-pause", clear: "bg-clear", detect: "bg-detect", ink: "bg-ink" }[tone]
            : { block: "border-block", pause: "border-pause", clear: "border-clear", detect: "border-detect", ink: "border-ink" }[tone] + " border-2",
        )}
      />
      {label ? <span className="sr-only">{MARKER_LABEL[kind]}</span> : null}
    </span>
  );
}

export function MarkerLegend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-3", className)}>
      <li className="inline-flex items-center gap-2">
        <span aria-hidden className="inline-block size-2.5 rounded-full bg-ink-2" />
        {MARKER_LABEL.dot}
      </li>
      <li className="inline-flex items-center gap-2">
        <span aria-hidden className="inline-block size-2.5 rounded-full border-2 border-detect" />
        {MARKER_LABEL.ring}
      </li>
    </ul>
  );
}
