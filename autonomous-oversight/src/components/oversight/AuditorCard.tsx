import Link from "next/link";
import { BookOpen, Landmark, Scale, type LucideIcon } from "lucide-react";
import type { FastAuditorId } from "@/types/verdict";
import { cn } from "@/components/ui/cn";
import { Eyebrow } from "@/components/ui/Card";
import { fmtInt } from "@/components/shared/format";
import type { AuditorCardVM } from "@/lib/ui/adapters";
import { StatusPill } from "./pills";
import { fmtWhen } from "./time";

export const AUDITOR_ICON: Record<FastAuditorId, LucideIcon> = {
  handbook: BookOpen,
  legal: Scale,
  "eu-ai-act": Landmark,
};

/**
 * One gate auditor: what it checks, its status, how many actions it stopped, and its latest stop.
 * A card whose auditor has blocked something gets the 2px ink border.
 */
export function AuditorCard({
  card,
  latestHref,
  onShowAlerts,
  className,
}: {
  card: AuditorCardVM;
  latestHref?: string;
  onShowAlerts?: () => void;
  className?: string;
}) {
  const Icon = AUDITOR_ICON[card.id];
  const blocked = card.status === "blocked";
  return (
    <article
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-[12px] border bg-panel p-4 sm:p-5",
        blocked ? "border-stop shadow-[inset_0_0_0_1px_var(--color-stop)]" : "border-line",
        className,
      )}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-panel-3">
            <Icon aria-hidden className="size-[18px] text-ink-2" />
          </span>
          <div className="min-w-0">
            <h3 className="text-h2 text-ink">{card.name}</h3>
            <p className="mt-0.5 text-[13px] text-ink-3">{card.mandate}</p>
          </div>
        </div>
        <StatusPill status={card.status} />
      </header>

      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-eyebrow uppercase text-ink-3">Blocked</dt>
          <dd className="mt-0.5 text-[24px] font-bold leading-none tabular-nums text-ink">{fmtInt(card.blocked)}</dd>
        </div>
        <div>
          <dt className="text-eyebrow uppercase text-ink-3">Paused</dt>
          <dd className="mt-0.5 text-[24px] font-bold leading-none tabular-nums text-ink">{fmtInt(card.paused)}</dd>
        </div>
      </dl>

      {card.latest ? (
        <div className="border-t border-line pt-3">
          <Eyebrow>Latest stop · Day {card.latest.day}</Eyebrow>
          {latestHref ? (
            <Link
              href={latestHref}
              replace
              scroll={false}
              className="mt-1 line-clamp-2 min-h-11 font-semibold text-accent [overflow-wrap:anywhere] hover:underline"
            >
              {card.latest.title}
            </Link>
          ) : (
            <p className="mt-1 line-clamp-2 font-semibold text-ink">{card.latest.title}</p>
          )}
        </div>
      ) : null}

      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-ink-3">
          Last check: {fmtWhen(card.lastCheckAt)}
          {card.lastCheckKind === "live" ? " (live)" : " (batch audit)"}
        </p>
        {onShowAlerts && card.blocked + card.paused > 0 ? (
          <button
            type="button"
            onClick={onShowAlerts}
            className="inline-flex min-h-11 items-center rounded-[8px] px-2 text-[13px] font-semibold text-accent hover:bg-accent-wash"
          >
            Show its alerts
          </button>
        ) : null}
      </footer>
    </article>
  );
}
