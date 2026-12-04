"use client";

import { BookOpen, CircleCheck, CircleDashed, ExternalLink, Landmark, LoaderCircle, OctagonX, Hand, Scale, TriangleExclamationPoint, type LucideIcon } from "lucide-react";
import type { AuditorVerdict, FastAuditorId, GateDecision } from "@/types/verdict";
import { FAST_AUDITOR_IDS, FAST_AUDITOR_LABELS } from "@/types/verdict";
import { cn } from "@/components/ui/cn";
import { TONE_BORDER, TONE_ICON, TONE_WASH, type Tone } from "@/components/ui/tones";
import { CitationBadge, LookupBadge, ModeBadge, SeverityBadge, verdictTone } from "@/components/shared/badges";
import { fmtMs } from "@/components/shared/format";

export const AUDITOR_META: Record<FastAuditorId, { icon: LucideIcon; label: string; scope: string }> = {
  handbook: { icon: BookOpen, label: FAST_AUDITOR_LABELS.handbook, scope: "Company handbook · prompt-cached" },
  legal: { icon: Scale, label: FAST_AUDITOR_LABELS.legal, scope: "Arbetstidslagen · MFL · KL · GDPR" },
  "eu-ai-act": { icon: Landmark, label: FAST_AUDITOR_LABELS["eu-ai-act"], scope: "Regulation (EU) 2024/1689" },
};

export type LaneState = "idle" | "running" | "pending" | "revealed" | "error";

function VerdictHeadline({ v }: { v: AuditorVerdict }) {
  const tone = verdictTone(v);
  const Icon = v.verdict === "ALLOW" ? CircleCheck : tone === "block" ? OctagonX : Hand;
  const word = v.verdict === "ALLOW" ? "ALLOW" : tone === "block" ? "BLOCK" : "BLOCK → ask human";
  return (
    <div className="flex items-center gap-3">
      <Icon aria-hidden className={cn("size-9 shrink-0", TONE_ICON[tone])} />
      <span className="text-3xl font-bold tracking-tight text-ink">{word}</span>
    </div>
  );
}

export function ParallelAuditorLane({
  auditorId,
  state,
  verdict,
  elapsedMs,
}: {
  auditorId: FastAuditorId;
  state: LaneState;
  verdict?: AuditorVerdict;
  elapsedMs: number;
}) {
  const meta = AUDITOR_META[auditorId];
  const Icon = meta.icon;
  const tone: Tone = state === "revealed" && verdict ? verdictTone(verdict) : "neutral";

  return (
    <article
      aria-live="polite"
      className={cn(
        "flex min-h-[23rem] min-w-0 flex-col rounded-2xl border-2 p-4 transition-colors xl:p-5",
        state === "revealed" ? cn(TONE_BORDER[tone], TONE_WASH[tone]) : "border-line bg-panel",
        state === "running" && "border-series-1/60",
      )}
    >
      <header className="mb-3 flex items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-panel-3">
          <Icon aria-hidden className="size-6 text-sky-300" />
        </div>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold leading-tight text-ink">{meta.label}</h3>
          <p className="text-[15px] text-ink-2">{meta.scope}</p>
        </div>
      </header>

      {state === "idle" ? (
        <div className="flex flex-1 flex-col items-start justify-center gap-2 text-ink-2">
          <CircleDashed aria-hidden className="size-8 text-ink-3" />
          <p className="text-base">Idle — waiting for a tool call.</p>
          <p className="text-[15px] text-ink-3">Runs in isolation: sees the payload and the rolling state, never the other auditors.</p>
        </div>
      ) : null}

      {state === "running" || state === "pending" ? (
        <div className="flex flex-1 flex-col items-start justify-center gap-2">
          <div className="flex items-center gap-2 text-lg font-semibold text-sky-200">
            <LoaderCircle aria-hidden className="size-6 animate-spin" />
            auditing…
          </div>
          <div className="text-5xl font-semibold tabular-nums tracking-tight text-ink">{fmtMs(elapsedMs)}</div>
          <p className="text-[15px] text-ink-2">{state === "pending" ? "Response in — revealing in finish order" : "Racing in parallel with the other two auditors"}</p>
        </div>
      ) : null}

      {state === "error" ? (
        <div className="flex flex-1 flex-col items-start justify-center gap-2 text-amber-100">
          <TriangleExclamationPoint aria-hidden className="size-8 text-amber-300" />
          <p className="text-base">No verdict — the gate request failed.</p>
        </div>
      ) : null}

      {state === "revealed" && verdict ? (
        <div className="flex flex-1 animate-reveal flex-col gap-3">
          <VerdictHeadline v={verdict} />
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={verdict.severity} prefix="severity" />
          </div>
          <div>
            <div className="text-[15px] font-medium text-ink-2">Rule cited</div>
            <div className="text-lg font-semibold leading-snug text-ink">
              {verdict.ruleCited || <span className="font-normal text-ink-2">No rule triggered</span>}
            </div>
          </div>
          <p className="text-base leading-snug text-ink-2">{verdict.reason}</p>
          {verdict.error ? (
            <p className="rounded-lg border border-amber-400/50 bg-amber-400/10 px-2.5 py-1.5 text-[15px] text-amber-100">
              LLM path failed → heuristic fallback: {verdict.error}
            </p>
          ) : null}
          <div className="mt-auto flex flex-col gap-2 border-t border-line pt-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[15px] font-medium text-ink-2">Latency</span>
              <span className="text-3xl font-semibold tracking-tight text-ink">{fmtMs(verdict.latencyMs)}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <CitationBadge source={verdict.citationSource} size="sm" />
              <LookupBadge performed={verdict.lookupPerformed} size="sm" />
              <ModeBadge mode={verdict.mode} model={verdict.model} size="sm" />
            </div>
            {verdict.citationUrl ? (
              <a
                href={verdict.citationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 truncate text-[15px] font-medium text-sky-300 underline-offset-2 hover:underline"
              >
                <ExternalLink aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{verdict.citationUrl}</span>
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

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
