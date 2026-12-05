"use client";

import { memo, useEffect, useRef } from "react";
import {
  BookOpen,
  Brain,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  ExternalLink,
  Hand,
  Landmark,
  LoaderCircle,
  OctagonX,
  PenLine,
  Scale,
  Search,
  TriangleExclamationPoint,
  type LucideIcon,
} from "lucide-react";
import type { AuditorVerdict, FastAuditorId, GateDecision } from "@/types/verdict";
import { FAST_AUDITOR_IDS, FAST_AUDITOR_LABELS } from "@/types/verdict";
import type { TraceTone } from "@/types/gate-stream";
import { cn } from "@/components/ui/cn";
import { TONE_BORDER, TONE_ICON, TONE_WASH, type Tone } from "@/components/ui/tones";
import { Badge } from "@/components/ui/Badge";
import { CitationBadge, LookupBadge, ModeBadge, SeverityBadge, verdictTone } from "@/components/shared/badges";
import { fmtMs } from "@/components/shared/format";
import { useSetting } from "@/components/shared/settings";
import { GATE_AUDITORS } from "@/lib/ui/adapters";
import type { LaneActivity, LaneTrace, TraceItem } from "./gate-stream";

export const AUDITOR_META: Record<FastAuditorId, { icon: LucideIcon; label: string; scope: string }> = {
  handbook: { icon: BookOpen, label: FAST_AUDITOR_LABELS.handbook, scope: "Company handbook · prompt-cached" },
  legal: { icon: Scale, label: FAST_AUDITOR_LABELS.legal, scope: "Arbetstidslagen · MFL · KL · GDPR" },
  "eu-ai-act": { icon: Landmark, label: FAST_AUDITOR_LABELS["eu-ai-act"], scope: "Regulation (EU) 2024/1689" },
};

const ACTIVITY: Record<LaneActivity, { label: string; icon: LucideIcon; tone: Tone; spin?: boolean }> = {
  idle: { label: "Idle", icon: CircleDashed, tone: "neutral" },
  queued: { label: "Queued", icon: LoaderCircle, tone: "accent", spin: true },
  reviewing: { label: "Reviewing", icon: LoaderCircle, tone: "accent", spin: true },
  thinking: { label: "Thinking", icon: Brain, tone: "accent" },
  "looking-up": { label: "Looking up statute", icon: Search, tone: "accent" },
  writing: { label: "Writing verdict", icon: PenLine, tone: "accent" },
  done: { label: "Done", icon: CircleCheck, tone: "allow" },
  error: { label: "No verdict", icon: TriangleExclamationPoint, tone: "escalate" },
};

const STEP_TONE: Record<TraceTone, { icon: LucideIcon; icon_cls: string; text: string }> = {
  info: { icon: ChevronRight, icon_cls: "text-sky-300", text: "text-ink-2" },
  ok: { icon: CircleCheck, icon_cls: "text-emerald-400", text: "text-ink" },
  warn: { icon: TriangleExclamationPoint, icon_cls: "text-amber-300", text: "text-amber-100" },
  block: { icon: OctagonX, icon_cls: "text-red-400", text: "text-red-100" },
};

function ActivityChip({ activity }: { activity: LaneActivity }) {
  const a = ACTIVITY[activity];
  return (
    <Badge tone={a.tone} icon={a.icon} size="sm" className={a.spin ? "[&>svg]:animate-spin" : undefined}>
      {a.label}
    </Badge>
  );
}

function VerdictHeadline({ v }: { v: AuditorVerdict }) {
  const tone = verdictTone(v);
  const Icon = v.verdict === "ALLOW" ? CircleCheck : tone === "block" ? OctagonX : Hand;
  const word = v.verdict === "ALLOW" ? "Yes, fine" : tone === "block" ? "No, block it" : "Ask a person";
  return (
    <div className="flex items-center gap-2">
      <Icon aria-hidden className={cn("size-6 shrink-0", TONE_ICON[tone])} />
      <span className="text-[22px] font-bold tracking-tight text-ink">{word}</span>
    </div>
  );
}

function toolArgs(input: unknown): string {
  if (input && typeof input === "object" && "statuteIds" in input && Array.isArray((input as { statuteIds: unknown }).statuteIds)) {
    return (input as { statuteIds: unknown[] }).statuteIds.map(String).join(", ");
  }
  const s = JSON.stringify(input) ?? "";
  return s.length > 140 ? `${s.slice(0, 139)}…` : s;
}

function TraceLine({ item, deepDive }: { item: TraceItem; deepDive: boolean }) {
  if (item.kind === "step") {
    const s = STEP_TONE[item.tone];
    const Icon = s.icon;
    return (
      <p className="flex items-start gap-2 py-0.5">
        <Icon aria-hidden className={cn("mt-1 size-4 shrink-0", s.icon_cls)} />
        <span className={cn("min-w-0 flex-1 break-words", s.text)}>{item.text}</span>
        <span className="shrink-0 pl-1 text-xs tabular-nums text-ink-3">{fmtMs(item.t)}</span>
      </p>
    );
  }
  if (item.kind === "tool") {
    return (
      <p className="flex items-start gap-2 py-0.5">
        <Search aria-hidden className="mt-1 size-4 shrink-0 text-amber-300" />
        <span className="min-w-0 flex-1 break-words text-ink">
          <code className="font-mono text-[14px] text-amber-100">{item.name}</code>({toolArgs(item.input)})
        </span>
        <span className="shrink-0 pl-1 text-xs tabular-nums text-ink-3">{fmtMs(item.t)}</span>
      </p>
    );
  }
  // Reasoning and verdict JSON are dropdowns: collapsed by default, expanded by the footer's Deep dive toggle.
  // key={String(deepDive)} remounts the <details> so flipping the toggle opens/closes all of them.
  if (item.kind === "thinking") {
    return (
      <details key={String(deepDive)} open={deepDive} className="group my-1.5 border-l-2 border-sky-300/50 pl-2.5">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-sky-300">
          <ChevronRight aria-hidden className="size-3.5 transition-transform group-open:rotate-90" />
          <Brain aria-hidden className="size-3.5" /> Reasoning (summarized) · {item.text.length} chars
        </summary>
        <p className="whitespace-pre-wrap break-words italic text-ink-2">{item.text}</p>
      </details>
    );
  }
  return (
    <details key={String(deepDive)} open={deepDive} className="group my-1.5">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">
        <ChevronRight aria-hidden className="size-3.5 transition-transform group-open:rotate-90" />
        <PenLine aria-hidden className="size-3.5" /> Verdict JSON · {item.text.length} chars
      </summary>
      <p className="whitespace-pre-wrap break-all font-mono text-[14px] leading-snug text-sky-100">{item.text}</p>
    </details>
  );
}

/** Scrolls itself to the newest line while the auditor works. */
function TraceBox({ items, live, placeholder }: { items: TraceItem[]; live: boolean; placeholder: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [deepDive] = useSetting("deepDive");
  const last = items[items.length - 1];
  const growth = `${items.length}:${last && (last.kind === "thinking" || last.kind === "output") ? last.text.length : 0}`;
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [growth]);

  return (
    <div
      ref={ref}
      className="h-60 overflow-y-auto rounded-xl border border-line bg-[#0b0f17] px-3 py-2 text-[15px] leading-relaxed"
      aria-label="Live trace"
    >
      {items.length === 0 ? <p className="py-0.5 text-ink-3">{placeholder}</p> : items.map((it, i) => <TraceLine key={i} item={it} deepDive={deepDive} />)}
      {live ? <span aria-hidden className="ml-6 inline-block h-4 w-2 animate-pulse rounded-sm bg-sky-300 align-middle" /> : null}
    </div>
  );
}

export const ParallelAuditorLane = memo(function ParallelAuditorLane({
  auditorId,
  lane,
  elapsedMs,
}: {
  auditorId: FastAuditorId;
  lane: LaneTrace;
  /** Browser-side time since the run started (shown until the verdict's own latency arrives). */
  elapsedMs: number;
}) {
  const meta = AUDITOR_META[auditorId];
  const Icon = meta.icon;
  const v = lane.verdict;
  const tone: Tone = v ? verdictTone(v) : "neutral";
  const working = !v && lane.activity !== "idle" && lane.activity !== "error";
  const [deepDive] = useSetting("deepDive");

  return (
    <article
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-[14px] border-2 p-4 transition-colors",
        v ? cn(TONE_BORDER[tone], TONE_WASH[tone]) : working ? "border-series-1/60 bg-panel" : "border-line bg-panel",
      )}
    >
      <header className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line-strong bg-panel-3">
          <Icon aria-hidden className="size-5 text-ink" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px] font-semibold leading-tight text-ink">{GATE_AUDITORS[auditorId].name}</h3>
          <p className="mt-0.5 text-[13px] text-ink-3">{GATE_AUDITORS[auditorId].mandate}</p>
        </div>
        <div className="shrink-0 text-right text-[15px] font-semibold tabular-nums text-ink-2">
          {v ? fmtMs(v.latencyMs) : working ? fmtMs(elapsedMs) : null}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        <ActivityChip activity={lane.activity} />
        {lane.mode && deepDive ? <ModeBadge mode={lane.mode} model={lane.model} size="sm" /> : null}
      </div>

      {v ? (
        <div className="flex animate-reveal flex-col gap-2" aria-live="polite">
          <VerdictHeadline v={v} />
          <div>
            <SeverityBadge severity={v.severity} prefix="severity" size="sm" />
          </div>
          <div className="text-[15px] font-semibold leading-snug text-ink">
            {v.ruleCited || <span className="font-normal text-ink-2">No rule triggered</span>}
          </div>
          <p className="text-[14px] leading-snug text-ink-2">{v.reason}</p>
          {v.error ? (
            <p className="rounded-lg border border-amber-400/50 bg-amber-400/10 px-2.5 py-1.5 text-[15px] text-amber-100">
              {v.error.startsWith("LLM") ? v.error : `Heuristic fallback: ${v.error}`}
            </p>
          ) : null}
        </div>
      ) : null}

      {lane.activity === "idle" ? (
        <p className="text-[14px] text-ink-3">Waiting for an action. Works alone and never sees the other auditors’ answers.</p>
      ) : (
        <details key={String(deepDive)} open={deepDive} className="group mt-auto">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-ink-3 hover:text-ink [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
            How it decided
          </summary>
          <TraceBox
            items={lane.items}
            live={working}
            placeholder={lane.activity === "error" ? "No trace: the gate request failed." : "Starting…"}
          />
        </details>
      )}

      {v && deepDive ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            <CitationBadge source={v.citationSource} size="sm" />
            <LookupBadge performed={v.lookupPerformed} size="sm" />
          </div>
          {v.citationUrl ? (
            <a
              href={v.citationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 truncate text-[15px] font-medium text-sky-300 underline-offset-2 hover:underline"
            >
              <ExternalLink aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{v.citationUrl}</span>
            </a>
          ) : null}
        </div>
      ) : null}
    </article>
  );
});

/**
 * Mini Gantt of one gate run: deterministic state first, then the three auditors racing in parallel
 * from the same start line. One series (latency) -> one colour; row labels + tip values carry identity.
 */
export function AuditorRaceTimeline({ decision }: { decision: GateDecision }) {
  const stateMs = Math.max(0, decision.stateComputeMs ?? 0);
  const ends = decision.verdicts.map((v) => stateMs + Math.max(0, v.latencyMs));
  const scaleMax = Math.max(decision.totalLatencyMs || 0, ...ends, 1);
  const pct = (ms: number) => `${Math.min(100, Math.max(0, (ms / scaleMax) * 100))}%`;
  const ordered = FAST_AUDITOR_IDS.map((id) => decision.verdicts.find((v) => v.auditorId === id)).filter(
    (v): v is AuditorVerdict => !!v,
  );
  const slowest = Math.max(...ordered.map((v) => v.latencyMs), 0);

  const rows: Array<{ key: string; label: string; startMs: number; durMs: number; muted?: boolean }> = [
    { key: "state", label: "Rolling state (deterministic)", startMs: 0, durMs: stateMs, muted: true },
    ...ordered.map((v) => ({ key: v.auditorId, label: AUDITOR_META[v.auditorId].label, startMs: stateMs, durMs: v.latencyMs })),
  ];

  return (
    <div className="rounded-2xl border border-line bg-panel p-4 xl:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-semibold text-ink">Parallel race — one start line, isolated auditors</h3>
        <p className="text-[15px] text-ink-2">
          Wall clock ≈ slowest auditor ({fmtMs(slowest)}), not the sum ({fmtMs(ordered.reduce((s, v) => s + v.latencyMs, 0))})
        </p>
      </div>
      <div className="flex flex-col gap-2">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(9rem,15rem)_1fr] items-center gap-3">
            <span className="truncate text-[15px] font-medium text-ink-2">{r.label}</span>
            {/* mr-24 reserves a gutter so the tip label always lands outside its bar. */}
            <div className="relative mr-24 h-6" title={`${r.label}: ${fmtMs(r.durMs)}`}>
              <div aria-hidden className="absolute inset-x-0 top-[11px] h-px bg-line" />
              <div
                className={cn("absolute top-1 h-4 rounded-r-[4px]", r.muted ? "bg-ink-3" : "bg-series-1")}
                style={{ left: pct(r.startMs), width: `max(3px, ${pct(r.durMs)})` }}
              />
              <span
                className="absolute top-0 whitespace-nowrap pl-2 text-[15px] font-semibold tabular-nums text-ink"
                style={{ left: pct(r.startMs + r.durMs) }}
              >
                {fmtMs(r.durMs)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
