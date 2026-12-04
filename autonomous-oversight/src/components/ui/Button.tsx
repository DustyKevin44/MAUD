import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary: "bg-series-1 text-white hover:bg-sky-500 border-transparent shadow-lg shadow-sky-950/40",
  secondary: "bg-panel-2 text-ink hover:bg-panel-3 border-line-strong",
  ghost: "bg-transparent text-ink-2 hover:bg-white/5 hover:text-ink border-transparent",
  danger: "bg-red-600 text-white hover:bg-red-500 border-transparent",
};

const SIZE: Record<Size, string> = {
  sm: "px-3 py-1.5 text-[15px] gap-1.5",
  md: "px-4 py-2 text-base gap-2",
  lg: "px-5 py-3 text-lg gap-2.5",
};

export function Button({
  variant = "secondary",
  size = "md",
  icon: Icon,
  iconRight: IconRight,
  children,
  className,
  type = "button",
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex items-center justify-center rounded-xl border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    >
      {Icon ? <Icon aria-hidden className={size === "lg" ? "size-5" : "size-4"} /> : null}
      {children}
      {IconRight ? <IconRight aria-hidden className={size === "lg" ? "size-5" : "size-4"} /> : null}
    </button>
  );
}

/** Accessible on/off switch with a visible label. */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  className = "rounded-xl border border-line bg-panel-2/60 p-3 hover:border-line-strong",
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  /** Container styling (replaces the default bordered card look). */
  className?: string;
}) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3", className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors",
          checked ? "border-series-1 bg-series-1" : "border-line-strong bg-panel-3",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "inline-block size-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-6" : "translate-x-1",
          )}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-base font-semibold text-ink">{label}</span>
        {description ? <span className="mt-0.5 block text-[15px] text-ink-2">{description}</span> : null}
      </span>
    </label>
  );
}
