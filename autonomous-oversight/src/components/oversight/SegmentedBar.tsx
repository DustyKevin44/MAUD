import { cn } from "@/components/ui/cn";
import { fmtInt } from "@/components/shared/format";

export interface Segment {
  key: string;
  label: string;
  value: number;
  /** Fill class for the block (status colour). */
  fill: string;
}

const pct = (v: number, total: number) => (total ? (v / total) * 100 : 0);

/**
 * One whole split into parts (tall segmented bar): 28px, 2px surface gaps, 4px corners, the amount
 * printed inside each block when it fits (near-black on every status fill, >= 5:1), legend below.
 */
export function SegmentedBar({ segments, className, label }: { segments: Segment[]; className?: string; label: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  const parts = segments.filter((s) => s.value > 0);
  const summary = parts.map((s) => `${s.label} ${fmtInt(s.value)} (${Math.round(pct(s.value, total))}%)`).join(", ");
  return (
    <figure className={cn("flex flex-col gap-3", className)}>
      <div role="img" aria-label={`${label}: ${summary}`} className="flex h-7 w-full gap-[2px]">
        {parts.map((s) => {
          const share = pct(s.value, total);
          return (
            <div
              key={s.key}
              title={`${s.label}: ${fmtInt(s.value)} (${Math.round(share)}%)`}
              className={cn("flex h-full min-w-[6px] items-center rounded-[4px] px-2", s.fill)}
              style={{ flexGrow: s.value, flexBasis: 0 }}
            >
              {share >= 9 ? <span className="text-[13px] font-bold text-[#0a0d13]">{fmtInt(s.value)}</span> : null}
            </div>
          );
        })}
      </div>
      <figcaption>
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ink-2">
          {segments.map((s) => (
            <li key={s.key} className="inline-flex items-center gap-2">
              <span aria-hidden className={cn("size-2.5 rounded-[3px]", s.fill)} />
              <span>{s.label}</span>
              <span className="tabular-nums text-ink-3">{Math.round(pct(s.value, total))}%</span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
