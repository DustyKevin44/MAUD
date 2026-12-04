import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";
import { TONE_ICON, type Tone } from "./tones";

/**
 * Stat tile (dataviz contract): label (sentence case) · value (semibold, proportional figures) · optional sub-line.
 * The icon carries the status hue; the value stays in the primary ink.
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
    <div className={cn("rounded-2xl border border-line bg-panel p-4 xl:p-5", className)}>
      <div className="flex items-center gap-2 text-base font-medium text-ink-2">
        {Icon ? <Icon aria-hidden className={cn("size-5 shrink-0", TONE_ICON[tone])} /> : null}
        <span>{label}</span>
      </div>
      <div className="mt-2 text-4xl font-semibold tracking-tight text-ink">{value}</div>
      {sub ? <div className="mt-1 text-[15px] text-ink-2">{sub}</div> : null}
    </div>
  );
}
