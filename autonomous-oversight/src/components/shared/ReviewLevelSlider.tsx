"use client";

import { useId } from "react";
import { LoaderCircle, ShieldAlert } from "lucide-react";
import { getReviewLevelMeta, REVIEW_LEVELS, reviewLevelFromIndex, reviewLevelIndex } from "@/lib/state/review-policy";
import type { ReviewLevel } from "@/types/rolling-state-config";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/components/ui/cn";

/**
 * 5-step oversight review-frequency slider from "All tool calls" to "Highest risk".
 * Clarifies the boundary between human-reviewable Escalations vs non-overridable Legal/EU AI Act Denials.
 */
export function ReviewLevelSlider({
  value,
  onChange,
  disabled = false,
  saving = false,
  compact = false,
}: {
  value: ReviewLevel;
  onChange: (next: ReviewLevel) => void;
  disabled?: boolean;
  saving?: boolean;
  compact?: boolean;
}) {
  const inputId = useId();
  const idx = reviewLevelIndex(value);
  const meta = getReviewLevelMeta(value);

  return (
    <div className={cn("rounded-xl border border-line bg-panel-2/60", compact ? "p-3" : "p-3.5")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="flex items-center gap-2 text-[14px] font-semibold text-ink">
          <ShieldAlert aria-hidden className="size-4 text-accent" />
          Human review frequency
        </label>
        <div className="flex items-center gap-2">
          {saving ? <LoaderCircle aria-hidden className="size-3.5 animate-spin text-accent" /> : null}
          <Badge tone={idx <= 1 ? "escalate" : idx === 2 ? "accent" : "neutral"} size="sm">
            {meta.label}
          </Badge>
        </div>
      </div>

      <div className="mt-3">
        <input
          id={inputId}
          type="range"
          min={0}
          max={REVIEW_LEVELS.length - 1}
          step={1}
          value={idx}
          disabled={disabled}
          aria-valuetext={meta.label}
          onChange={(e) => onChange(reviewLevelFromIndex(e.target.valueAsNumber))}
          className="h-2 w-full cursor-pointer appearance-none rounded-full bg-panel-3 accent-series-1 disabled:cursor-not-allowed disabled:opacity-60"
        />
        <div className="mt-2 grid grid-cols-5 gap-1">
          {REVIEW_LEVELS.map((step, i) => {
            const active = i === idx;
            return (
              <button
                key={step.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange(step.id)}
                className={cn(
                  "rounded-lg px-1 py-1 text-center text-[11.5px] leading-tight transition-colors",
                  active
                    ? "bg-series-1/20 font-semibold text-ink"
                    : "text-ink-3 hover:bg-panel-3 hover:text-ink-2",
                )}
              >
                {step.short}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-2.5 text-[13px] leading-snug text-ink-2">{meta.description}</p>
    </div>
  );
}
