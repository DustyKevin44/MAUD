"use client";

import { Cpu, SlidersHorizontal, Sparkles } from "lucide-react";
import { Toggle } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { useSetting } from "@/components/shared/settings";

/** The live gate's switches (fast mode, check on click, show reasoning). Settings persist in localStorage. */
export function GateSettings({ className }: { className?: string }) {
  const [heuristicOnly, setHeuristicOnly] = useSetting("heuristicOnly");
  const [autoSend, setAutoSend] = useSetting("autoSend");
  const [deepDive, setDeepDive] = useSetting("deepDive");
  const EngineIcon = heuristicOnly ? Cpu : Sparkles;

  return (
    <section aria-labelledby="gate-settings-title" className={cn("rounded-[14px] border border-line bg-panel p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="gate-settings-title" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <SlidersHorizontal aria-hidden className="size-4 text-accent" />
          Settings
        </h2>
        <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
          <EngineIcon aria-hidden className="size-3.5" />
          Only for checks started on this site. Connected agents always use Claude.
        </p>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <Toggle
          checked={heuristicOnly}
          onChange={setHeuristicOnly}
          label="Fast mode, no AI cost"
          description={heuristicOnly ? "Built-in rule checks only, no Claude calls" : "Off: real Claude auditors (built-in checks if a call fails)"}
        />
        <Toggle
          checked={autoSend}
          onChange={setAutoSend}
          label="Check on click"
          description={autoSend ? "Picking an action checks it straight away" : "Pick an action, then press ▶ to check it"}
        />
        <Toggle
          checked={deepDive}
          onChange={setDeepDive}
          label="Show how they decide"
          description={deepDive ? "Each auditor’s reasoning and sources are open" : "Reasoning folded away"}
        />
      </div>
    </section>
  );
}
