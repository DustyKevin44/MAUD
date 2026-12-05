import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";
import { TONE_ICON, type Tone } from "./tones";

/**
 * Stat tile: label (sentence case) · value (semibold, proportional figures) · optional sub-line.
 * The icon may carry the status hue; the value stays in the primary ink.
 */
export function StatTile({
  label,
  value,
  sub,
  icon: Icon,
  tone = "neutral",
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div className={cn("rounded-[12px] border border-line bg-panel p-4", className)}>
      <div className="flex items-center gap-2 text-[13px] font-medium text-ink-3">
        {Icon ? <Icon aria-hidden className={cn("size-4 shrink-0", TONE_ICON[tone])} /> : null}
        <span>{label}</span>
      </div>
      <div className="mt-1.5 text-[26px] font-semibold leading-tight tracking-tight text-ink">{value}</div>
      {sub ? <div className="mt-1 text-[13px] text-ink-3">{sub}</div> : null}
    </div>
  );
}
