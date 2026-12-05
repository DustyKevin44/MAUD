import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { shortDate, weekdayOf } from "@/components/shared/format";
import type { DayVM } from "@/lib/ui/adapters";
import { MarkerLegend } from "./pills";

function dayLabel(d: DayVM): string {
  const parts = [`Day ${d.day}${d.date ? `, ${shortDate(d.date)}` : ""}`];
  if (d.realtime) parts.push(`${d.realtime} caught in real time`);
  if (d.acrossDays) parts.push(`${d.acrossDays} found across days`);
  if (!d.realtime && !d.acrossDays) parts.push("nothing flagged");
  parts.push(d.digest ? "open the daily summary" : "no summary");
  return parts.join(". ");
}

/**
 * Every simulated day as a calendar tile (wraps into rows, never scrolls sideways). A tile opens its digest via `?day=`.
 * Filled dot = alerts caught in real time that day; hollow ring = across-days findings that include it.
 */
export function DayStrip({ days, selectedDay, hrefFor }: { days: DayVM[]; selectedDay: number | null; hrefFor: (day: number) => string }) {
  return (
    <div className="flex flex-col gap-3">
      <ol className="grid grid-cols-5 gap-1.5 min-[400px]:grid-cols-6 sm:grid-cols-10 xl:grid-cols-15">
        {days.map((d) => {
          const selected = d.day === selectedDay;
          const quiet = !d.realtime && !d.acrossDays;
          return (
            <li key={d.day}>
              <Link
                href={hrefFor(d.day)}
                replace
                scroll={false}
                aria-label={dayLabel(d)}
                aria-current={selected ? "true" : undefined}
                className={cn(
                  "flex min-h-[3.75rem] flex-col justify-between rounded-[10px] border px-2 py-1.5 transition-colors",
                  selected
                    ? "border-accent bg-accent-wash"
                    : quiet
                      ? "border-line bg-panel hover:border-line-strong"
                      : "border-line bg-panel-2 hover:border-line-strong hover:bg-panel-3",
                )}
              >
                <span className="flex items-baseline justify-between gap-1">
                  <span className={cn("text-[15px] font-semibold tabular-nums", quiet ? "text-ink-3" : "text-ink")}>{d.day}</span>
                  {d.date ? <span className="hidden text-[11px] text-ink-3 sm:inline">{weekdayOf(d.date)}</span> : null}
                </span>
                <span aria-hidden className="flex items-center gap-2 text-[11px] font-medium tabular-nums text-ink-2">
                  {d.realtime ? (
                    <span className="inline-flex items-center gap-0.5">
                      <span className="size-1.5 rounded-full bg-ink-2" />
                      <span className="hidden sm:inline">{d.realtime}</span>
                    </span>
                  ) : null}
                  {d.acrossDays ? (
                    <span className="inline-flex items-center gap-0.5">
                      <span className="size-1.5 rounded-full border border-detect" />
                      <span className="hidden sm:inline">{d.acrossDays}</span>
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      <MarkerLegend />
    </div>
  );
}
