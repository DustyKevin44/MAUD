import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";
import { TONE_CHIP, type Tone } from "./tones";

/** Fully rounded pill. Always carries a text label (never colour alone). */
export function Badge({
  tone = "neutral",
  icon: Icon,
  children,
  size = "md",
  className,
  title,
  mono = false,
}: {
  tone?: Tone;
  icon?: LucideIcon;
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
  title?: string;
  mono?: boolean;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border font-semibold leading-tight",
        size === "lg" && "px-3 py-1 text-[14px]",
        size === "md" && "px-2.5 py-0.5 text-[13px]",
        size === "sm" && "px-2 py-0.5 text-[12px]",
        mono && "font-mono",
        TONE_CHIP[tone],
        className,
      )}
    >
      {Icon ? <Icon aria-hidden className={cn("shrink-0", size === "lg" ? "size-4" : "size-3.5")} /> : null}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
