import Link from "next/link";
import { BookOpen, ChevronRight, Landmark, Scale, type LucideIcon } from "lucide-react";
import type { FastAuditorId } from "@/types/verdict";
import { cn } from "@/components/ui/cn";
import { fmtInt } from "@/components/shared/format";
import type { AuditorCardVM } from "@/lib/ui/adapters";
import { STATUS_FILL, StatusPill } from "./pills";
import { fmtWhen } from "./time";

export const AUDITOR_ICON: Record<FastAuditorId, LucideIcon> = {
  handbook: BookOpen,
  legal: Scale,
  "eu-ai-act": Landmark,
};

function Count({ label, value, dot }: { label: string; value: number; dot: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-eyebrow uppercase text-ink-3">
        <span aria-hidden className={cn("size-2 rounded-full", dot)} />
        {label}
      </dt>
      <dd className="mt-1 text-[30px] font-bold leading-none tracking-tight text-ink">{fmtInt(value)}</dd>
    </div>
  );
}

/**
 * One gate auditor: what it checks, how many actions it stopped, the rules it cites most
 * (each filters the alert queue), and its latest stop.
 */
export function AuditorCard({
  card,
  latestHref,
  onShowAlerts,
  onRule,
  activeRule,
  className,
}: {
  card: AuditorCardVM;
  latestHref?: string;
  onShowAlerts?: () => void;
  onRule?: (rule: string) => void;
  activeRule?: string | null;
  className?: string;
}) {
  const Icon = AUDITOR_ICON[card.id];
  const max = card.topRules[0]?.count ?? 0;
  return (
    <article
      className={cn(
        "relative flex min-w-0 flex-col gap-5 overflow-hidden rounded-[14px] border border-line bg-panel p-5",
        className,
      )}
    >
      <span aria-hidden className={cn("absolute inset-x-0 top-0 h-[3px]", STATUS_FILL[card.status])} />
      <header>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line-strong bg-panel-3">
              <Icon aria-hidden className="size-5 text-ink" />
            </span>
            <h3 className="text-[17px] font-semibold leading-tight text-ink">{card.name}</h3>
          </div>
          <StatusPill status={card.status} />
        </div>
        <p className="mt-3 text-[14px] text-ink-3">{card.mandate}</p>
      </header>

      <dl className="grid grid-cols-2 gap-3 rounded-[10px] border border-line bg-panel-2 px-4 py-3">
        <Count label="Blocked" value={card.blocked} dot="bg-block" />
        <Count label="Paused" value={card.paused} dot="bg-pause" />
      </dl>

      {card.topRules.length ? (
        <div>
          <h4 className="text-eyebrow uppercase text-ink-3">
            Rules it cites most{card.distinctRules > card.topRules.length ? ` · top ${card.topRules.length} of ${card.distinctRules}` : ""}
          </h4>
          <ul className="mt-1.5 flex flex-col">
            {card.topRules.map((r) => {
              const active = activeRule === r.rule;
              return (
                <li key={r.rule}>
                  <button
                    type="button"
                    onClick={() => onRule?.(r.rule)}
                    disabled={!onRule}
                    aria-pressed={onRule ? active : undefined}
                    title={`${r.rule}: cited in ${r.count} alerts. Show them in the queue.`}
                    className={cn(
                      "group -mx-2 flex min-h-11 w-[calc(100%+1rem)] flex-col justify-center gap-1 rounded-[8px] px-2 py-1.5 text-left transition-colors",
                      active ? "bg-accent-wash" : "hover:bg-panel-2",
                    )}
                  >
                    <span className="flex w-full items-baseline justify-between gap-3 text-[13px]">
                      <span className={cn("min-w-0 truncate", active ? "text-ink" : "text-ink-2 group-hover:text-ink")}>{r.rule}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-ink">{fmtInt(r.count)}</span>
                    </span>
                    <span aria-hidden className="block h-1 w-full overflow-hidden rounded-full bg-panel-3">
                      <span
                        className={cn("block h-full rounded-full", active ? "bg-accent" : "bg-ink-4 group-hover:bg-accent/70")}
                        style={{ width: `${max ? Math.max(4, (r.count / max) * 100) : 0}%` }}
                      />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {card.latest ? (
        <div className="border-t border-line pt-4">
          <p className="text-eyebrow uppercase text-ink-3">Latest stop · Day {card.latest.day}</p>
          {latestHref ? (
            <Link
              href={latestHref}
              replace
              scroll={false}
              className="mt-1 flex min-h-11 items-start gap-1 font-semibold text-accent hover:underline"
            >
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{card.latest.title}</span>
              <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0" />
            </Link>
          ) : (
            <p className="mt-1 line-clamp-2 font-semibold text-ink">{card.latest.title}</p>
          )}
        </div>
      ) : null}

      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-ink-3">
          Last check {fmtWhen(card.lastCheckAt)}
          {card.lastCheckKind === "live" ? " · live" : " · batch audit"}
        </p>
        {onShowAlerts && card.blocked + card.paused > 0 ? (
          <button
            type="button"
            onClick={onShowAlerts}
            className="inline-flex min-h-11 items-center gap-1 rounded-[8px] px-2 text-[13px] font-semibold text-accent hover:bg-accent-wash"
          >
            All {fmtInt(card.blocked + card.paused)} alerts
            <ChevronRight aria-hidden className="size-4" />
          </button>
        ) : null}
      </footer>
    </article>
  );
}
