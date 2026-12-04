import Link from "next/link";
import { cn } from "@/components/ui/cn";
import { shortDate } from "@/components/shared/format";
import type { DayVM } from "@/lib/ui/adapters";
import { MarkerLegend } from "./pills";

function dayLabel(d: DayVM): string {
  const parts = [`Day ${d.day}${d.date ? `, ${shortDate(d.date)}` : ""}`];
  if (d.realtime) parts.push(`${d.realtime} blocked or paused in real time`);
  if (d.acrossDays) parts.push(`${d.acrossDays} found across days`);
  if (!d.realtime && !d.acrossDays) parts.push("nothing flagged");
  parts.push(d.digest ? "open the daily digest" : "no digest");
  return parts.join(". ");
}

/**
 * All simulated days, wrapping into rows (never horizontal scroll). Each day opens its digest via `?day=`.
 * Filled dot = something was blocked in real time that day; hollow ring = an across-days finding includes it.
 */
export function DayStrip({ days, selectedDay, hrefFor }: { days: DayVM[]; selectedDay: number | null; hrefFor: (day: number) => string }) {
  return (
    <div className="flex flex-col gap-3">
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5">
        {days.map((d) => {
          const selected = d.day === selectedDay;
          return (
            <li key={d.day}>
              <Link
                href={hrefFor(d.day)}
                replace
                scroll={false}
                aria-label={dayLabel(d)}
                aria-current={selected ? "true" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-1 rounded-[8px] border text-[13px] font-semibold tabular-nums transition-colors",
                  selected
                    ? "border-accent bg-accent-wash text-ink"
                    : d.realtime || d.acrossDays
                      ? "border-line-strong bg-panel text-ink hover:bg-panel-2"
                      : "border-line bg-panel text-ink-3 hover:bg-panel-2",
                )}
              >
                <span>{d.day}</span>
                <span aria-hidden className="flex h-2.5 items-center gap-1">
                  {d.realtime ? <span className="size-2 rounded-full bg-ink" /> : null}
                  {d.acrossDays ? <span className="size-2 rounded-full border-[1.5px] border-ink" /> : null}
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
