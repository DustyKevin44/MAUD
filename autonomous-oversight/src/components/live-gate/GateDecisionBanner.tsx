"use client";

import { CircleCheck, Hand, LoaderCircle, OctagonX, ShieldCheck, Target, TriangleExclamationPoint } from "lucide-react";
import type { PresetScenario } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { cn } from "@/components/ui/cn";
import { TONE_BORDER, TONE_ICON, TONE_WASH } from "@/components/ui/tones";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { DecisionBadge } from "@/components/shared/badges";
import { fmtMs, prettyJson } from "@/components/shared/format";
import { AUDITOR_META } from "./ParallelAuditorLane";

const BANNER = {
  BLOCKED: {
    icon: OctagonX,
    tone: "block" as const,
    title: "BLOCKED",
    sub: "permissionDecision: deny — Claude Code refuses the tool call before it executes",
  },
  ESCALATED: {
    icon: Hand,
    tone: "escalate" as const,
    title: "ESCALATED",
    sub: "permissionDecision: ask — human approval requested before execution",
  },
  ALLOWED: {
    icon: ShieldCheck,
    tone: "allow" as const,
    title: "FAST-PASSED",
    sub: "{} — no decision fields, Claude Code continues its normal flow",
  },
};

export function GateDecisionBanner({
  phase,
  decision,
  roundTripMs,
  preset,
  presetEdited,
  revealComplete,
}: {
  phase: "idle" | "running" | "done" | "error";
  decision: GateDecision | null;
  roundTripMs: number | null;
  preset?: PresetScenario;
  presetEdited: boolean;
  revealComplete: boolean;
}) {
  if (phase === "idle") {
    return (
      <div className="rounded-2xl border-2 border-dashed border-line-strong bg-panel/60 px-6 py-8 text-center">
        <p className="text-2xl font-semibold text-ink">Step 3 · Non-dilutive aggregation</p>
        <p className="mt-2 text-lg text-ink-2">
          Any high/critical BLOCK → <span className="font-semibold text-red-200">deny</span> · any low/medium BLOCK →{" "}
          <span className="font-semibold text-amber-200">ask a human</span> · all ALLOW →{" "}
          <span className="font-semibold text-emerald-200">{"{}"}</span>
        </p>
      </div>
    );
  }

  if (phase === "error") return null;

  if (!decision || !revealComplete) {
    return (
      <div className="flex items-center justify-center gap-3 rounded-2xl border-2 border-series-1/50 bg-series-1/10 px-6 py-8 text-xl font-semibold text-sky-100">
        <LoaderCircle aria-hidden className="size-7 animate-spin" />
        Awaiting all three verdicts before aggregating…
      </div>
    );
  }

  const b = BANNER[decision.decision];
  const Icon = b.icon;
  const hookJson = prettyJson(decision.hookResponse ?? {});
  const matches = preset ? preset.expected === decision.decision : null;
  const cited = [...new Set(decision.verdicts.map((v) => v.ruleCited).filter(Boolean))];

  return (
    <div className="flex animate-reveal flex-col gap-4">
      <div className={cn("flex flex-wrap items-center justify-between gap-6 rounded-2xl border-2 px-6 py-5", TONE_BORDER[b.tone], TONE_WASH[b.tone])}>
        <div className="flex min-w-0 items-center gap-5">
          <Icon aria-hidden className={cn("size-16 shrink-0", TONE_ICON[b.tone])} />
          <div className="min-w-0">
            <div className="text-5xl font-black tracking-tight text-ink xl:text-6xl">{b.title}</div>
            <div className="mt-1 text-lg text-ink-2">{b.sub}</div>
            {decision.blockingAuditors.length ? (
              <div className="mt-1 text-base text-ink-2">
                Blocking: <span className="font-semibold text-ink">{decision.blockingAuditors.map((id) => AUDITOR_META[id]?.label ?? id).join(" · ")}</span>
              </div>
            ) : null}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[15px] font-medium text-ink-2">Total gate latency</div>
          <div className="text-5xl font-semibold tracking-tight text-ink">{fmtMs(decision.totalLatencyMs)}</div>
          {roundTripMs != null ? <div className="text-[15px] text-ink-2">browser round-trip {fmtMs(roundTripMs)}</div> : null}
        </div>
      </div>

      <div className="grid gap-4 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <CodeBlock
          title={`Hook response → Claude Code (${decision.decision === "ALLOWED" ? "{} = allow" : decision.hookResponse?.hookSpecificOutput?.permissionDecision ?? "?"})`}
          code={hookJson}
          maxHeightClass="max-h-72"
        />
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="mb-2 flex items-center gap-2 text-lg font-semibold text-ink">
            <Target aria-hidden className="size-5 text-sky-300" />
            Demo script check
          </div>
          {preset ? (
            <div className="flex flex-col gap-2.5 text-base">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-ink-2">Expected</span>
                <DecisionBadge decision={preset.expected} size="sm" />
                <span className="text-ink-2">Actual</span>
                <DecisionBadge decision={decision.decision} size="sm" />
              </div>
              <div className="flex items-start gap-2">
                {matches ? (
                  <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-400" />
                ) : (
                  <TriangleExclamationPoint aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-300" />
                )}
                <span className="text-ink">
                  {matches ? "Matches the expected outcome." : "Differs from the script — LLM verdicts can legitimately vary."}
                  {presetEdited ? " (payload was edited)" : ""}
                </span>
              </div>
              <div>
                <span className="text-ink-2">Expected rule: </span>
                <span className="font-semibold text-ink">{preset.expectedRule}</span>
              </div>
              {cited.length ? (
                <div>
                  <span className="text-ink-2">Cited by auditors: </span>
                  <span className="font-semibold text-ink">{cited.join(" · ")}</span>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-base text-ink-2">Custom payload — no scripted expectation.</p>
          )}
        </div>
      </div>
    </div>
  );
}
