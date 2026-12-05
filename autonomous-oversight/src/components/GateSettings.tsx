"use client";

import { useEffect, useState } from "react";
import { Cpu, SlidersHorizontal, Sparkles } from "lucide-react";
import type { AgentReviewLevels, ReviewLevel } from "@/types/rolling-state-config";
import { Toggle } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { AgentReviewLevelsDropdown, ReviewLevelSlider } from "@/components/shared/ReviewLevelSlider";
import { hydrateAccountSensitivity, persistAccountSensitivity, useAgentReviewLevels, useReviewLevel, useSetting } from "@/components/shared/settings";

/** The live gate's switches (fast mode, check on click, show reasoning, review frequency). */
export function GateSettings({ className }: { className?: string }) {
  const [heuristicOnly, setHeuristicOnly] = useSetting("heuristicOnly");
  const [autoSend, setAutoSend] = useSetting("autoSend");
  const [deepDive, setDeepDive] = useSetting("deepDive");
  const [reviewLevel] = useReviewLevel();
  const [agentReviewLevels] = useAgentReviewLevels();
  const [savingLevel, setSavingLevel] = useState(false);
  const EngineIcon = heuristicOnly ? Cpu : Sparkles;

  useEffect(() => {
    let active = true;
    fetch("/api/onboarding", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ config?: { reviewLevel?: unknown; agentReviewLevels?: unknown } }>) : null))
      .then((data) => {
        if (!active || !data?.config) return;
        hydrateAccountSensitivity(data.config);
      })
      .catch(() => {
        /* ignore offline error */
      });
    return () => {
      active = false;
    };
  }, []);

  async function onReviewLevelChange(next: ReviewLevel) {
    setSavingLevel(true);
    try {
      await persistAccountSensitivity(next, agentReviewLevels);
    } finally {
      setSavingLevel(false);
    }
  }

  async function onAgentLevelsChange(next: AgentReviewLevels) {
    setSavingLevel(true);
    try {
      await persistAccountSensitivity(reviewLevel, next);
    } finally {
      setSavingLevel(false);
    }
  }

  return (
    <section aria-labelledby="gate-settings-title" className={cn("rounded-[14px] border border-line bg-panel p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="gate-settings-title" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <SlidersHorizontal aria-hidden className="size-4 text-accent" />
          Settings
        </h2>
        <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
          <EngineIcon aria-hidden className="size-3.5" />
          Review range also applies to connected agents. Mode toggles apply to checks on this site.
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
      <div className="mt-3 flex flex-col gap-3">
        <ReviewLevelSlider value={reviewLevel} onChange={(next) => void onReviewLevelChange(next)} saving={savingLevel} compact />
        <AgentReviewLevelsDropdown
          defaultLevel={reviewLevel}
          value={agentReviewLevels}
          onChange={(next) => void onAgentLevelsChange(next)}
          saving={savingLevel}
        />
      </div>
    </section>
  );
}
