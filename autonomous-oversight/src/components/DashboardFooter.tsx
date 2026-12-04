"use client";

import { Cpu, SlidersHorizontal, Sparkles } from "lucide-react";
import { Toggle } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { useSetting } from "@/components/shared/settings";

/** The live gate's switches (Heuristic model, Auto-send, Deep dive). Settings persist in localStorage. */
export function DashboardFooter({ className }: { className?: string }) {
  const [heuristicOnly, setHeuristicOnly] = useSetting("heuristicOnly");
  const [autoSend, setAutoSend] = useSetting("autoSend");
  const [deepDive, setDeepDive] = useSetting("deepDive");
  const EngineIcon = heuristicOnly ? Cpu : Sparkles;

  return (
    <section aria-labelledby="gate-settings-title" className={cn("rounded-[14px] border border-line bg-panel p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="gate-settings-title" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <SlidersHorizontal aria-hidden className="size-4 text-accent" />
          Gate settings
        </h2>
        <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
          <EngineIcon aria-hidden className="size-3.5" />
          Applies to runs from this site. Real Claude Code hook traffic always uses Claude when credentials work.
        </p>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <Toggle
          checked={heuristicOnly}
          onChange={setHeuristicOnly}
          label="Heuristic model"
          description={heuristicOnly ? "Deterministic rules only, no Claude calls" : "Off: Claude auditors (heuristic only if a call fails)"}
        />
        <Toggle
          checked={autoSend}
          onChange={setAutoSend}
          label="Auto-send presets"
          description={autoSend ? "Picking a preset sends it through the gate" : "Pick a preset, then press Send"}
        />
        <Toggle
          checked={deepDive}
          onChange={setDeepDive}
          label="Deep dive"
          description={deepDive ? "Reasoning and verdict JSON expanded" : "Reasoning and verdict JSON collapsed"}
        />
      </div>
    </section>
  );
}
