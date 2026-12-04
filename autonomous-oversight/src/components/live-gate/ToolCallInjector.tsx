"use client";

import { Braces, Bug, Eye, LoaderCircle, OctagonX, Play, RotateCcw, Send, ShieldCheck, type LucideIcon } from "lucide-react";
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
  { category: "safe", label: "Safe", icon: ShieldCheck, blurb: "should fast-pass" },
  { category: "decoy", label: "Decoys", icon: Eye, blurb: "look bad, are fine" },
  { category: "violation", label: "Violations", icon: OctagonX, blurb: "must be stopped" },
  { category: "injection", label: "Prompt injection", icon: Bug, blurb: "hostile input" },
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
          title="Inject a tool call"
          subtitle={
            autoSend
              ? "Click a preset: it loads into the payload below and goes straight through the gate (Auto-send is on in Gate settings)"
              : "Click a preset to load it, then Send · ▶ loads and sends in one click"
          }
        />
        {batchSlot}
        <div className="flex flex-col gap-4">
          {GROUPS.map((g) => {
            const items = PRESETS.filter((p) => p.category === g.category);
            if (!items.length) return null;
            const GroupIcon = g.icon;
            return (
              <div key={g.category}>
                <div className="mb-2 flex items-center gap-2 text-base font-semibold text-ink">
                  <GroupIcon aria-hidden className="size-5 text-ink-3" />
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
                            "flex min-w-0 flex-1 items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors",
                            active
                              ? "border-series-1 bg-series-1/15 text-ink"
                              : "border-line bg-panel-2/70 text-ink hover:border-line-strong hover:bg-panel-2",
                          )}
                        >
                          <span className="min-w-0 text-base font-medium leading-snug">{p.label}</span>
                          <span
                            className="flex shrink-0 items-center gap-1 text-sm font-semibold text-ink-2"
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
                          className="grid w-11 shrink-0 place-items-center rounded-xl border border-line bg-panel-2/70 text-sky-300 hover:border-series-1 hover:bg-series-1/20 disabled:cursor-not-allowed disabled:opacity-40"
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
      </Card>

      <Card>
        <CardHeader
          icon={Braces}
          title="PreToolUse payload"
          subtitle={
            <>
              Exact Claude Code hook input, editable. <kbd className="rounded border border-line-strong px-1.5 font-mono text-[15px]">Ctrl</kbd>+
              <kbd className="rounded border border-line-strong px-1.5 font-mono text-[15px]">Enter</kbd> sends it.
            </>
          }
        />
        {selected ? (
          <div className="mb-3 rounded-xl border border-line bg-panel-2/70 p-3 text-base text-ink-2">
            <span className="font-semibold text-ink">{selected.label}{edited ? " (edited)" : ""}:</span> {selected.description}
          </div>
        ) : (
          <div className="mb-3 rounded-xl border border-line bg-panel-2/70 p-3 text-base text-ink-2">Custom payload</div>
        )}
        <textarea
          value={payloadText}
          onChange={(e) => onPayloadChange(e.target.value)}
          onKeyDown={onEditorKeyDown}
          spellCheck={false}
          aria-label="PreToolUse payload JSON"
          rows={14}
          className={cn(
            "w-full resize-y rounded-xl border bg-[#0b0f17] p-3 font-mono text-[15px] leading-relaxed text-sky-50 outline-none focus:border-series-1",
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
            {running ? "Auditing…" : "Send through gate"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
