"use client";

import { useId } from "react";
import { ChevronRight, LoaderCircle, RotateCcw, ShieldAlert, UsersRound } from "lucide-react";
import { AGENT_DEPARTMENTS, getReviewLevelMeta, REVIEW_LEVELS, reviewLevelFromIndex, reviewLevelIndex } from "@/lib/state/review-policy";
import type { AgentReviewLevels, ReviewLevel } from "@/types/rolling-state-config";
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

/**
 * Collapsible per-agent / department sensitivity dropdown selector.
 * Lets users assign custom review frequencies (e.g. HR on "All tool calls") while other departments use defaultLevel.
 */
export function AgentReviewLevelsDropdown({
  defaultLevel,
  value,
  onChange,
  disabled = false,
  saving = false,
}: {
  defaultLevel: ReviewLevel;
  value: AgentReviewLevels;
  onChange: (next: AgentReviewLevels) => void;
  disabled?: boolean;
  saving?: boolean;
}) {
  const defaultMeta = getReviewLevelMeta(defaultLevel);
  const overrides = AGENT_DEPARTMENTS.filter((dept) => value[dept.id] && value[dept.id] !== defaultLevel);

  function setDepartment(id: string, nextVal: string) {
    const next: AgentReviewLevels = { ...value };
    if (!nextVal || nextVal === "default") {
      delete next[id];
    } else {
      next[id] = nextVal as ReviewLevel;
    }
    onChange(next);
  }

  return (
    <details className="group rounded-xl border border-line bg-panel-2/60">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 px-3.5 py-2 text-[14px] font-semibold text-ink hover:text-accent [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform group-open:rotate-90" />
        <UsersRound aria-hidden className="size-4 shrink-0 text-accent" />
        <span>Per-agent / department sensitivity</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {saving ? <LoaderCircle aria-hidden className="size-3.5 animate-spin text-accent" /> : null}
          {overrides.length > 0 ? (
            overrides.map((dept) => (
              <Badge key={dept.id} tone="accent" size="sm">
                {dept.short}: {getReviewLevelMeta(value[dept.id]).short}
              </Badge>
            ))
          ) : (
            <Badge tone="neutral" size="sm">
              All use {defaultMeta.short}
            </Badge>
          )}
        </div>
      </summary>
      <div className="border-t border-line px-3.5 py-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-ink-2">
            Override sensitivity for specific agents or departments (e.g. pause every HR call while keeping others on {defaultMeta.short}).
          </p>
          {Object.keys(value).length > 0 ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange({})}
              className="inline-flex items-center gap-1 rounded-lg border border-line-strong bg-panel px-2.5 py-1 text-[12px] font-semibold text-ink-2 transition-colors hover:text-ink disabled:opacity-50"
            >
              <RotateCcw aria-hidden className="size-3" />
              Reset all
            </button>
          ) : null}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {AGENT_DEPARTMENTS.map((dept) => {
            const current = value[dept.id] ?? "default";
            return (
              <label key={dept.id} className="flex flex-col gap-1 rounded-lg border border-line bg-panel px-3 py-2">
                <span className="text-[12.5px] font-semibold text-ink">{dept.label}</span>
                <select
                  value={current}
                  disabled={disabled}
                  onChange={(e) => setDepartment(dept.id, e.target.value)}
                  className="min-h-9 w-full rounded-lg border border-line-strong bg-panel-2 px-2.5 text-[13px] text-ink outline-none focus:border-accent disabled:opacity-60"
                >
                  <option value="default">Default ({defaultMeta.short})</option>
                  {REVIEW_LEVELS.map((lv) => (
                    <option key={lv.id} value={lv.id}>
                      {lv.label}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      </div>
    </details>
  );
}
