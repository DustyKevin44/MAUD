import { Info } from "lucide-react";
import type { AuditResults } from "@/types/dashboard";

/** Labels precomputed heuristic data as example info; Claude reads all 30 days only on request. */
export function ExampleDataNotice({ mode }: { mode: AuditResults["mode"] }) {
  if (mode !== "offline-heuristic") return null;
  return (
    <div role="note" className="flex items-start gap-3 rounded-[12px] border border-line bg-panel px-4 py-3 text-[14px]">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
      <p className="text-ink-2">
        <span className="font-semibold text-ink">Example info:</span> precomputed with the deterministic heuristics, no Claude tokens
        used. Claude audits events only when you ask: the <span className="font-semibold text-ink">Simulation</span> tab (pre-execution gate)
        or <code className="whitespace-nowrap rounded bg-panel-3 px-1.5 font-mono text-ink">npm run audit -- --llm</code> (30-day digests + panel)
      </p>
    </div>
  );
}
