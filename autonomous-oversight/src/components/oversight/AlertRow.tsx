import Link from "next/link";
import { cn } from "@/components/ui/cn";
import type { AlertVM } from "@/lib/ui/adapters";
import { Marker, SeverityChip, StatusPill } from "./pills";
import { fmtDayRange } from "./time";

/** One alert in a list. A link (deep-linkable `?alert=`), with the selected row in accent. */
export function AlertRow({ alert, href, selected }: { alert: AlertVM; href: string; selected: boolean }) {
  return (
    <li>
      <Link
        href={href}
        replace
        scroll={false}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "flex min-h-11 gap-3 rounded-[8px] border px-3 py-3 transition-colors",
          selected ? "border-accent bg-accent-wash" : "border-transparent hover:border-line hover:bg-panel-2",
        )}
      >
        <Marker kind={alert.marker} className="mt-[5px]" />
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-3">
            <span className="line-clamp-2 font-semibold text-ink [overflow-wrap:anywhere]">{alert.title}</span>
            <span className="shrink-0 pt-px text-[12px] tabular-nums text-ink-3">{fmtDayRange(alert.days)}</span>
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StatusPill status={alert.status} size="sm" />
            <SeverityChip severity={alert.severity} />
            {alert.byLabel ? <span className="min-w-0 truncate text-[12px] text-ink-3">{alert.byLabel}</span> : null}
          </span>
        </span>
      </Link>
    </li>
  );
}
