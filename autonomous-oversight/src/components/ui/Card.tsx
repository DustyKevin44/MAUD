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
  return <Tag className={cn("rounded-2xl border border-line bg-panel p-5 xl:p-6", className)}>{children}</Tag>;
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
        <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-ink">
          {Icon ? <Icon aria-hidden className="size-6 shrink-0 text-sky-300" /> : null}
          <span>{title}</span>
        </h2>
        {subtitle ? <p className="mt-1 text-base text-ink-2">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Friendly empty / error state block. */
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
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center",
        tone === "error" ? "border-amber-400/60 bg-amber-400/5" : "border-line-strong bg-panel-2/60",
      )}
    >
      <Icon aria-hidden className={cn("size-10", tone === "error" ? "text-amber-300" : "text-ink-3")} />
      <p className="text-lg font-semibold text-ink">{title}</p>
      {children ? <div className="max-w-2xl text-base text-ink-2">{children}</div> : null}
    </div>
  );
}
