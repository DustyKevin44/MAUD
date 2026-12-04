"use client";

import { Cpu, SlidersHorizontal, Sparkles } from "lucide-react";
import { Toggle } from "@/components/ui/Button";
import { useSetting } from "@/components/shared/settings";

/** Sticky footer with the live gate's toggles. Settings persist in localStorage. */
export function DashboardFooter() {
  const [heuristicOnly, setHeuristicOnly] = useSetting("heuristicOnly");
  const [autoSend, setAutoSend] = useSetting("autoSend");
  const [deepDive, setDeepDive] = useSetting("deepDive");
  const EngineIcon = heuristicOnly ? Cpu : Sparkles;

  return (
    <footer className="sticky bottom-3 z-30 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-line-strong bg-panel/95 px-5 py-2.5 shadow-[0_-8px_30px_rgba(0,0,0,0.45)] backdrop-blur">
      <span className="flex items-center gap-2 text-base font-semibold text-ink-2">
        <SlidersHorizontal aria-hidden className="size-5 text-sky-300" />
        Live gate
      </span>
      <Toggle
        checked={heuristicOnly}
        onChange={setHeuristicOnly}
        className="items-center rounded-xl px-2 py-1.5 hover:bg-panel-2"
        label="Heuristic model"
        description={heuristicOnly ? "Deterministic rules only, no Claude calls" : "Off: Claude auditors (heuristic only if a call fails)"}
      />
      <Toggle
        checked={autoSend}
        onChange={setAutoSend}
        className="items-center rounded-xl px-2 py-1.5 hover:bg-panel-2"
        label="Auto-send presets"
        description={autoSend ? "Loading a preset sends it through the gate" : "Load a preset, then press Send"}
      />
      <Toggle
        checked={deepDive}
        onChange={setDeepDive}
        className="items-center rounded-xl px-2 py-1.5 hover:bg-panel-2"
        label="Deep dive"
        description={deepDive ? "Reasoning and verdict JSON expanded" : "Reasoning and verdict JSON collapsed"}
      />
      <span className="ml-auto flex items-center gap-2 text-[15px] text-ink-3">
        <EngineIcon aria-hidden className="size-4" />
        Applies to dashboard runs; real Claude Code hook traffic always uses Claude when credentials work
      </span>
    </footer>
  );
}
