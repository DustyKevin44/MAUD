import Link from "next/link";
import { cn } from "@/components/ui/cn";
import type { AlertVM } from "@/lib/ui/adapters";
import { Marker, STATUS_FILL, SeverityChip, StatusPill } from "./pills";
import { fmtDayRange } from "./time";

/** One alert in a list. A link (deep-linkable `?alert=`); status rail on the left, selected row in accent. */
export function AlertRow({ alert, href, selected }: { alert: AlertVM; href: string; selected: boolean }) {
  return (
    <li>
      <Link
        href={href}
        replace
        scroll={false}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "relative flex min-h-11 gap-3 overflow-hidden rounded-[10px] border py-3 pl-4 pr-3 transition-colors",
          selected ? "border-accent/70 bg-accent-wash" : "border-transparent hover:border-line hover:bg-panel-2",
        )}
      >
        <span aria-hidden className={cn("absolute inset-y-2 left-0 w-[3px] rounded-full", STATUS_FILL[alert.status], !selected && "opacity-80")} />
        <Marker kind={alert.marker} status={alert.status} className="mt-[6px]" />
        <span className="min-w-0 flex-1">
          <span className="flex items-start justify-between gap-3">
            <span className="line-clamp-2 font-semibold text-ink [overflow-wrap:anywhere]">{alert.title}</span>
            <span className="shrink-0 pt-0.5 text-[12px] tabular-nums text-ink-3">{fmtDayRange(alert.days)}</span>
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <StatusPill status={alert.status} size="sm" />
            {alert.humanReview ? (
              <span
                className={cn(
                  "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                  alert.humanReview.resolution === "approved"
                    ? "border-ok-line bg-ok-bg text-ok-ink"
                    : "border-block-line bg-block-bg text-block-ink",
                )}
              >
                {alert.humanReview.resolution === "approved" ? "Approved" : "Rejected"}
              </span>
            ) : null}
            <SeverityChip severity={alert.severity} />
            {alert.byLabel ? <span className="min-w-0 truncate text-[12px] text-ink-3">{alert.byLabel}</span> : null}
          </span>
        </span>
      </Link>
    </li>
  );
}
