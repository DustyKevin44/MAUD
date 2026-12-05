import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANT: Record<Variant, string> = {
  primary: "border-transparent bg-accent-strong text-white shadow-[0_0_0_1px_rgb(110_168_254/0.25),0_8px_24px_-8px_rgb(47_111_219/0.7)] hover:bg-accent-hover",
  secondary: "border-line-strong bg-panel-2 text-ink hover:bg-panel-3 hover:border-ink-4",
  ghost: "border-transparent bg-transparent text-ink-2 hover:bg-panel-3 hover:text-ink",
  danger: "border-block-line bg-block-bg text-block-ink hover:bg-block/20",
};

/** Every size keeps a 44px minimum touch target; sm only tightens padding and type. */
const SIZE: Record<Size, string> = {
  sm: "min-h-11 px-3 text-[13px] gap-1.5",
  md: "min-h-11 px-4 text-[14px] gap-2",
  lg: "min-h-12 px-5 text-[15px] gap-2",
};

const BASE =
  "inline-flex items-center justify-center rounded-[8px] border font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-50";

function iconClass(size: Size) {
  return size === "lg" ? "size-5 shrink-0" : "size-4 shrink-0";
}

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
    <button type={type} className={cn(BASE, VARIANT[variant], SIZE[size], className)} {...rest}>
      {Icon ? <Icon aria-hidden className={iconClass(size)} /> : null}
      {children}
      {IconRight ? <IconRight aria-hidden className={iconClass(size)} /> : null}
    </button>
  );
}

/** A link styled as a button (navigation, never an action). */
export function ButtonLink({
  href,
  variant = "secondary",
  size = "md",
  icon: Icon,
  iconRight: IconRight,
  children,
  className,
  prefetch,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  children: ReactNode;
  className?: string;
  prefetch?: boolean;
}) {
  return (
    <Link href={href} prefetch={prefetch} className={cn(BASE, VARIANT[variant], SIZE[size], className)}>
      {Icon ? <Icon aria-hidden className={iconClass(size)} /> : null}
      {children}
      {IconRight ? <IconRight aria-hidden className={iconClass(size)} /> : null}
    </Link>
  );
}

/** Accessible on/off switch with a visible label. */
export function Toggle({
  checked,
  onChange,
  label,
  description,
  className = "rounded-[12px] border border-line bg-panel-2 p-3 hover:border-line-strong",
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  /** Container styling (replaces the default bordered card look). */
  className?: string;
}) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3", className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
          checked ? "border-accent-strong bg-accent-strong" : "border-line-strong bg-panel-3",
        )}
      >
        <span
          aria-hidden
          className={cn("inline-block size-[18px] rounded-full bg-ink shadow-sm transition-transform", checked ? "translate-x-[22px]" : "translate-x-[2px]")}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold text-ink">{label}</span>
        {description ? <span className="mt-0.5 block text-[13px] text-ink-3">{description}</span> : null}
      </span>
    </label>
  );
}
