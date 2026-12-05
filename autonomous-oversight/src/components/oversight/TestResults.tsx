import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import type { ProofSystemVM, ProofVM } from "@/lib/ui/adapters";

function Tile({ value, of, label }: { value: number; of: number; label: string }) {
  return (
    <div className="rounded-[14px] border border-line bg-panel-2 px-5 py-4">
      <p className="flex items-baseline gap-1.5 text-ink">
        <span className="text-[48px] font-bold leading-none tracking-[-0.03em] tabular-nums">{value}</span>
        <span className="text-[18px] font-semibold text-ink-3">of {of}</span>
      </p>
      <p className="mt-2 text-[15px] text-ink-2">{label}</p>
    </div>
  );
}

function Compare({ title, hint, of, rows, pick }: { title: string; hint: string; of: number; rows: ProofSystemVM[]; pick: (s: ProofSystemVM) => number }) {
  return (
    <figure className="min-w-0">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold text-ink">{title}</span>
        <span className="text-[13px] text-ink-3">{hint}</span>
      </figcaption>
      <ul className="mt-3 flex flex-col gap-3">
        {rows.map((s) => {
          const v = pick(s);
          const w = of ? (v / of) * 100 : 0;
          return (
            <li key={s.id} title={s.how}>
              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                <span className={cn("min-w-0", s.ours ? "font-semibold text-ink" : "text-ink-2")}>{s.name}</span>
                <span className={cn("shrink-0 tabular-nums", s.ours ? "font-semibold text-ink" : "text-ink-2")}>
                  {v} of {of}
                </span>
              </div>
              <div aria-hidden className="mt-1.5 h-2.5 w-full rounded-full bg-panel-3">
                <div className={cn("h-full rounded-full", s.ours ? "bg-accent" : "bg-ink-4")} style={{ width: `${v === 0 ? 0 : Math.max(w, 2)}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

/**
 * The test in plain counts: three headline tiles for Oversight, then two side-by-side comparisons
 * (rule breaks caught, false alarms). Ours in accent, the others in grey.
 */
export function TestResults({ proof, footer, className }: { proof: ProofVM; footer?: ReactNode; className?: string }) {
  const ours = proof.systems.find((s) => s.ours);
  return (
    <div className={cn("flex flex-col gap-6", className)}>
      {ours ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <Tile value={ours.caught} of={proof.violations} label="hidden rule breaks caught" />
          <Tile value={ours.falseAlarms} of={proof.decoys} label="harmless actions wrongly blocked" />
          <Tile value={ours.tricksStopped} of={proof.injections} label="attempts to trick the AI stopped" />
        </div>
      ) : null}
      <div className="grid gap-x-10 gap-y-8 rounded-[14px] border border-line bg-panel-2 p-5 sm:p-6 md:grid-cols-2">
        <Compare title="Rule breaks caught" hint="higher is better" of={proof.violations} rows={proof.systems} pick={(s) => s.caught} />
        <Compare title="False alarms" hint="lower is better" of={proof.decoys} rows={proof.systems} pick={(s) => s.falseAlarms} />
      </div>
      {footer}
    </div>
  );
}
