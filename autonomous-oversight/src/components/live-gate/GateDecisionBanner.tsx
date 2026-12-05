"use client";

import type { ReactNode } from "react";
import { ChevronRight, CircleCheck, Hand, LoaderCircle, OctagonX, ShieldCheck, Target, TriangleExclamationPoint } from "lucide-react";
import type { HumanReviewRecord, PresetScenario } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";
import { cn } from "@/components/ui/cn";
import { TONE_BORDER, TONE_ICON, TONE_WASH } from "@/components/ui/tones";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { EscalationReviewBox } from "@/components/oversight/EscalationReviewBox";
import { DecisionBadge } from "@/components/shared/badges";
import { fmtMs, prettyJson } from "@/components/shared/format";
import { GATE_AUDITORS } from "@/lib/ui/adapters";

const BANNER = {
  BLOCKED: {
    icon: OctagonX,
    tone: "block" as const,
    title: "Declined",
    sub: "Stopped before it ran — clear breach of Swedish Law, GDPR, the EU AI Act, security, or handbook prohibition. Cannot be approved.",
  },
  ESCALATED: {
    icon: Hand,
    tone: "escalate" as const,
    title: "Paused for review",
    sub: "Borderline handbook limit or review-range check — agent is paused until you approve or decline below.",
  },
  ALLOWED: {
    icon: ShieldCheck,
    tone: "allow" as const,
    title: "All clear",
    sub: "All three auditors said yes, so the action went ahead.",
  },
};

export function GateDecisionBanner({
  phase,
  decision,
  roundTripMs,
  preset,
  presetEdited,
  revealComplete,
  technical,
  existingReview,
  onReviewed,
}: {
  phase: "idle" | "running" | "done" | "error";
  decision: GateDecision | null;
  roundTripMs: number | null;
  preset?: PresetScenario;
  presetEdited: boolean;
  revealComplete: boolean;
  /** Extra technical content folded into the banner's "Technical details" (e.g. the timing chart). */
  technical?: ReactNode;
  existingReview?: HumanReviewRecord;
  onReviewed?: (review: HumanReviewRecord) => void;
}) {
  if (phase === "idle") {
    return (
      <div className="rounded-[14px] border border-dashed border-line-strong bg-panel/60 px-5 py-6">
        <p className="text-[16px] font-semibold text-ink">The decision shows up here</p>
        <ul className="mt-3 grid gap-2 text-[14px] text-ink-2 sm:grid-cols-3">
          <li className="flex items-start gap-2">
            <OctagonX aria-hidden className="mt-0.5 size-4 shrink-0 text-block" />
            <span>
              Clear law, EU AI Act, or handbook break: <span className="font-semibold text-ink">declined</span>
            </span>
          </li>
          <li className="flex items-start gap-2">
            <Hand aria-hidden className="mt-0.5 size-4 shrink-0 text-pause" />
            <span>
              Borderline (&ldquo;barely a break&rdquo;): <span className="font-semibold text-ink">paused for review</span>
            </span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-clear" />
            <span>
              Cleared by all three: it <span className="font-semibold text-ink">goes ahead</span>
            </span>
          </li>
        </ul>
      </div>
    );
  }

  if (phase === "error") return null;

  if (!decision || !revealComplete) {
    return (
      <div className="flex items-center justify-center gap-3 rounded-[14px] border border-accent-line bg-accent-wash px-5 py-6 text-[17px] font-semibold text-ink">
        <LoaderCircle aria-hidden className="size-6 animate-spin text-accent" />
        Waiting for all three auditors…
      </div>
    );
  }

  const b = BANNER[decision.decision];
  const Icon = b.icon;
  const hookJson = prettyJson(decision.hookResponse ?? {});
  const matches = preset ? preset.expected === decision.decision : null;
  const cited = [...new Set(decision.verdicts.map((v) => v.ruleCited).filter(Boolean))];
  const blockers = decision.blockingAuditors.map((id) => GATE_AUDITORS[id]?.name ?? id);

  return (
    <div className="flex animate-reveal flex-col gap-3">
      <div className={cn("flex flex-col gap-4 rounded-[16px] border-2 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6", TONE_BORDER[b.tone], TONE_WASH[b.tone])}>
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <Icon aria-hidden className={cn("size-12 shrink-0 sm:size-14", TONE_ICON[b.tone])} />
          <div className="min-w-0">
            <div className="text-[36px] font-bold leading-none tracking-tight text-ink sm:text-[44px]">{b.title}</div>
            <p className="mt-2 text-[15px] text-ink-2">
              {decision.decision === "ESCALATED" && decision.escalationReason ? decision.escalationReason : b.sub}
            </p>
            {blockers.length ? (
              <p className="mt-1 text-[14px] text-ink-2">
                Raised by <span className="font-semibold text-ink">{blockers.join(", ")}</span>
                {cited.length ? <span className="text-ink-3"> · {cited.join(" · ")}</span> : null}
              </p>
            ) : null}
          </div>
        </div>
        <div className="shrink-0 sm:text-right">
          <div className="text-[13px] text-ink-3">Decided in</div>
          <div className="text-[28px] font-semibold leading-tight tracking-tight text-ink">{fmtMs(decision.totalLatencyMs)}</div>
        </div>
      </div>

      {decision.decision !== "ALLOWED" ? (
        <EscalationReviewBox
          key={decision.toolCall.eventId}
          itemId={decision.toolCall.eventId}
          decision={decision.decision}
          source="live"
          event={decision.toolCall}
          existingReview={existingReview}
          onReviewed={onReviewed}
        />
      ) : null}

      <details className="group rounded-[12px] border border-line bg-panel">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-[14px] font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
          Technical details
          <span className="hidden font-normal text-ink-3 sm:inline">· what was sent back to the agent, timing, expected result</span>
        </summary>
        <div className="flex flex-col gap-4 border-t border-line p-4">
          <div className="grid gap-4 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <CodeBlock
              title={`Hook response → Claude Code (${decision.decision === "ALLOWED" ? "{} = allow" : decision.hookResponse?.hookSpecificOutput?.permissionDecision ?? "?"})`}
              code={hookJson}
              maxHeightClass="max-h-72"
            />
            <div className="rounded-xl border border-line bg-panel-2 p-4">
              <div className="mb-2 flex items-center gap-2 font-semibold text-ink">
                <Target aria-hidden className="size-4 text-accent" />
                Expected result
              </div>
              {preset ? (
                <div className="flex flex-col gap-2.5 text-[14px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-ink-2">Expected</span>
                    <DecisionBadge decision={preset.expected} size="sm" />
                    <span className="text-ink-2">Actual</span>
                    <DecisionBadge decision={decision.decision} size="sm" />
                  </div>
                  <div className="flex items-start gap-2">
                    {matches ? (
                      <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-clear" />
                    ) : (
                      <TriangleExclamationPoint aria-hidden className="mt-0.5 size-4 shrink-0 text-pause" />
                    )}
                    <span className="text-ink">
                      {matches ? "Matches the expected outcome." : "Differs from the script. AI verdicts can legitimately vary."}
                      {presetEdited ? " (request was edited)" : ""}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-2">Expected rule: </span>
                    <span className="font-semibold text-ink">{preset.expectedRule}</span>
                  </div>
                </div>
              ) : (
                <p className="text-[14px] text-ink-2">Custom request, no scripted expectation.</p>
              )}
              {roundTripMs != null ? <p className="mt-3 text-[13px] text-ink-3">Browser round-trip {fmtMs(roundTripMs)}</p> : null}
            </div>
          </div>
          {technical}
        </div>
      </details>
    </div>
  );
}
