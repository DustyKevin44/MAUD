import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

export function Card({
  children,
  className,
  as: Tag = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article";
}) {
  return <Tag className={cn("rounded-[12px] border border-line bg-panel p-4 sm:p-6", className)}>{children}</Tag>;
}

export function CardHeader({
  title,
  subtitle,
  icon: Icon,
  actions,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-h2 text-ink">
          {Icon ? <Icon aria-hidden className="size-[18px] shrink-0 text-ink-3" /> : null}
          <span>{title}</span>
        </h2>
        {subtitle ? <p className="mt-1 text-[14px] text-ink-3">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Small uppercase label above a heading or value. */
export function Eyebrow({ children, className, as: Tag = "p" }: { children: ReactNode; className?: string; as?: "p" | "span" | "h2" | "h3" }) {
  return <Tag className={cn("text-eyebrow uppercase text-ink-3", className)}>{children}</Tag>;
}

/** Calm empty / error state block. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  tone = "neutral",
}: {
  icon: LucideIcon;
  title: ReactNode;
  children?: ReactNode;
  tone?: "neutral" | "error";
}) {
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-[12px] border border-dashed px-6 py-10 text-center",
        tone === "error" ? "border-flag-line bg-flag-bg/50" : "border-line-strong bg-panel",
      )}
    >
      <Icon aria-hidden className={cn("size-8", tone === "error" ? "text-flag-ink" : "text-ink-4")} />
      <p className="text-h2 text-ink">{title}</p>
      {children ? <div className="max-w-2xl text-[14px] text-ink-2">{children}</div> : null}
    </div>
  );
}
