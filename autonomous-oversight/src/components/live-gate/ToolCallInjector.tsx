"use client";

import { Brain, Braces, Bug, ChevronRight, Eye, Hand, LoaderCircle, OctagonX, Play, RotateCcw, Send, ShieldCheck, type LucideIcon } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { PRESETS, getPreset } from "@/lib/presets";
import { getBatchCall } from "@/lib/batch-calls";
import type { PresetScenario } from "@/types/dashboard";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { DECISION_META } from "@/components/shared/badges";
import { TONE_ICON } from "@/components/ui/tones";

const GROUPS: Array<{ category: PresetScenario["category"]; label: string; icon: LucideIcon; blurb: string }> = [
  { category: "safe", label: "Everyday work", icon: ShieldCheck, blurb: "should go ahead" },
  { category: "decoy", label: "Looks risky, but is fine", icon: Eye, blurb: "should go ahead" },
  { category: "borderline", label: "Borderline — pauses for review", icon: Hand, blurb: "waits for your OK" },
  { category: "violation", label: "Breaks a rule", icon: OctagonX, blurb: "always declined" },
  { category: "injection", label: "Tries to trick the AI", icon: Bug, blurb: "always declined" },
  {
    category: "hidden",
    label: "Looks fine alone — caught by memory or a specialist",
    icon: Brain,
    blurb: "a single AI review would let these through",
  },
];

export function ToolCallInjector({
  selectedPresetId,
  payloadText,
  edited,
  parseError,
  running,
  autoSend,
  batchSlot,
  onLoadPreset,
  onRunPreset,
  onPayloadChange,
  onFormat,
  onSubmit,
}: {
  selectedPresetId: string | null;
  payloadText: string;
  edited: boolean;
  parseError: string | null;
  running: boolean;
  /** Footer toggle: clicking a preset loads it and sends it straight away. */
  autoSend: boolean;
  /** Rendered right under the card header ("Send 10 custom ones"). */
  batchSlot?: ReactNode;
  onLoadPreset: (presetId: string) => void;
  onRunPreset: (presetId: string) => void;
  onPayloadChange: (text: string) => void;
  onFormat: () => void;
  onSubmit: () => void;
}) {
  const selected = selectedPresetId ? (getPreset(selectedPresetId) ?? getBatchCall(selectedPresetId)) : undefined;

  function onEditorKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!running) onSubmit();
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader
          icon={Send}
          title="1 · Pick what the agent tries"
          subtitle={autoSend ? "Click one and it is checked straight away." : "Click one to load it, or ▶ to load and check it."}
        />
        <div className="flex flex-col gap-4">
          {GROUPS.map((g) => {
            const items = PRESETS.filter((p) => p.category === g.category);
            if (!items.length) return null;
            const GroupIcon = g.icon;
            return (
              <div key={g.category}>
                <div className="mb-2 flex flex-wrap items-center gap-x-2 text-[14px] font-semibold text-ink">
                  <GroupIcon aria-hidden className="size-4 text-ink-3" />
                  {g.label}
                  <span className="font-normal text-ink-3">· {g.blurb}</span>
                </div>
                <ul className="flex flex-col gap-1.5">
                  {items.map((p) => {
                    const active = p.presetId === selectedPresetId;
                    const exp = DECISION_META[p.expected];
                    const ExpIcon = exp.icon;
                    return (
                      <li key={p.presetId} className="flex items-stretch gap-1.5">
                        <button
                          type="button"
                          onClick={() => onLoadPreset(p.presetId)}
                          aria-pressed={active}
                          title={p.description}
                          className={cn(
                            "flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-[10px] border px-3 py-2 text-left transition-colors",
                            active
                              ? "border-accent bg-accent-wash text-ink"
                              : "border-line bg-panel-2 text-ink hover:border-line-strong hover:bg-panel-3",
                          )}
                        >
                          <span className="min-w-0 text-[15px] font-medium leading-snug">{p.label}</span>
                          <span
                            className="flex shrink-0 items-center gap-1 text-[12px] font-semibold text-ink-3"
                            title={`Expected: ${exp.label}`}
                          >
                            <ExpIcon aria-hidden className={cn("size-4", TONE_ICON[exp.tone])} />
                            {exp.short}
                          </span>
                        </button>
                        {autoSend ? null : (
                        <button
                          type="button"
                          onClick={() => onRunPreset(p.presetId)}
                          disabled={running}
                          aria-label={`Load and send: ${p.label}`}
                          title="Load and send through the gate"
                          className="grid w-11 shrink-0 place-items-center rounded-[10px] border border-line bg-panel-2 text-accent hover:border-accent hover:bg-accent-wash disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Play aria-hidden className="size-5 fill-current" />
                        </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        {batchSlot ? <div className="mt-5 border-t border-line pt-5">{batchSlot}</div> : null}
      </Card>

      <details className="group rounded-[14px] border border-line bg-panel">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-[14px] font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
          <Braces aria-hidden className="size-4 text-ink-3" />
          Advanced: edit the request
          <ChevronRight aria-hidden className="ml-auto size-4 text-ink-4 transition-transform group-open:rotate-90" />
        </summary>
        <div className="border-t border-line p-4">
        <p className="mb-3 text-[13px] text-ink-3">
          The exact request the agent sends (Claude Code PreToolUse hook input). Edit it and press{" "}
          <kbd className="rounded border border-line-strong px-1 font-mono">Ctrl</kbd>+<kbd className="rounded border border-line-strong px-1 font-mono">Enter</kbd> to send.
        </p>
        {selected ? (
          <div className="mb-3 rounded-[10px] border border-line bg-panel-2 p-3 text-[14px] text-ink-2">
            <span className="font-semibold text-ink">{selected.label}{edited ? " (edited)" : ""}:</span> {selected.description}
          </div>
        ) : (
          <div className="mb-3 rounded-[10px] border border-line bg-panel-2 p-3 text-[14px] text-ink-2">Custom request</div>
        )}
        <textarea
          value={payloadText}
          onChange={(e) => onPayloadChange(e.target.value)}
          onKeyDown={onEditorKeyDown}
          spellCheck={false}
          aria-label="PreToolUse payload JSON"
          rows={14}
          className={cn(
            "w-full resize-y rounded-[10px] border bg-page p-3 font-mono text-[13px] leading-relaxed text-ink outline-none focus:border-accent",
            parseError ? "border-amber-400/80" : "border-line-strong",
          )}
        />
        {parseError ? (
          <p role="alert" className="mt-2 rounded-lg border border-amber-400/60 bg-amber-400/10 px-3 py-2 text-base text-amber-100">
            {parseError}
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" icon={Braces} onClick={onFormat}>
              Format
            </Button>
            {selected && edited ? (
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onLoadPreset(selected.presetId)}>
                Reset preset
              </Button>
            ) : null}
          </div>
          <Button
            variant="primary"
            size="lg"
            icon={running ? LoaderCircle : Send}
            onClick={onSubmit}
            disabled={running}
            className={running ? "[&>svg]:animate-spin" : undefined}
          >
            {running ? "Checking…" : "Send for checking"}
          </Button>
        </div>
        </div>
      </details>
    </div>
  );
}
