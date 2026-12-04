"use client";

import { useState } from "react";
import { AlertRow } from "@/components/oversight/AlertRow";
import type { AlertVM } from "@/lib/ui/adapters";

const SHOWN = 5;

/** Live gate checks (Demo page + connected agents). Listed apart and not counted in the 30-day total. */
export function LiveChecks({ checks, selectedId, alertHref }: { checks: AlertVM[]; selectedId: string | null; alertHref: (id: string) => string }) {
  const [all, setAll] = useState(false);
  if (!checks.length) return null;
  const visible = all ? checks : checks.slice(0, SHOWN);
  return (
    <section aria-labelledby="live-title" className="rounded-[12px] border border-accent-line bg-panel">
      <div className="px-4 pt-4 sm:px-5">
        <h2 id="live-title" className="text-h2 text-ink">
          Live checks · {checks.length}
        </h2>
        <p className="mt-0.5 text-[13px] text-ink-3">From the Demo page and connected agents. Not counted in the 30-day total above.</p>
      </div>
      <ul className="flex flex-col gap-1 px-2 pb-3 pt-2 sm:px-3">
        {visible.map((a) => (
          <AlertRow key={a.id} alert={a} href={alertHref(a.id)} selected={a.id === selectedId} />
        ))}
      </ul>
      {checks.length > SHOWN ? (
        <div className="px-4 pb-3 sm:px-5">
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            className="inline-flex min-h-11 items-center rounded-[8px] px-1 text-[14px] font-semibold text-accent hover:underline"
          >
            {all ? "Show fewer" : `Show all ${checks.length}`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
