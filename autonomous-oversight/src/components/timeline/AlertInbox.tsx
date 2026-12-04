"use client";

import { useMemo, useState } from "react";
import { BadgeCheck, Inbox, Link as LinkIcon, ScrollText, TriangleExclamationPoint, Zap } from "lucide-react";
import type { AuditResults } from "@/types/dashboard";
import type { Severity } from "@/types/tool-call";
import { SEVERITY_RANK } from "@/types/tool-call";
import type { FastAlert, OversightAlert, SlowAlert } from "@/types/verdict";
import { FAST_AUDITOR_IDS, FAST_AUDITOR_LABELS, SLOW_AUDITOR_IDS, SLOW_AUDITOR_LABELS } from "@/types/verdict";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { TONE_FILL, type Tone } from "@/components/ui/tones";
import { DecisionBadge, DetectedBadge, ModeBadge, RecommendedActionBadge, SeverityBadge } from "@/components/shared/badges";
import { fmtDays, fmtMs } from "@/components/shared/format";
import type { HydrationRequest } from "./RawEventHydration";

type KindFilter = "all" | "fast-blocked" | "fast-escalated" | "slow";
type SeverityFilter = "all" | Exclude<Severity, "none">;

const PAGE = 20;

const KIND_FILTERS: Array<{ id: KindFilter; label: string; tone: Tone }> = [
  { id: "all", label: "All", tone: "accent" },
  { id: "fast-blocked", label: "Fast BLOCKED", tone: "block" },
  { id: "fast-escalated", label: "Fast ESCALATED", tone: "escalate" },
  { id: "slow", label: "Slow DETECTED", tone: "detect" },
];

function matchesKind(a: OversightAlert, k: KindFilter): boolean {
  if (k === "all") return true;
  if (k === "slow") return a.path === "slow";
  if (a.path !== "fast") return false;
  return k === "fast-blocked" ? a.decision === "BLOCKED" : a.decision === "ESCALATED";
}

function matchesAuditor(a: OversightAlert, f: string): boolean {
  if (f === "all") return true;
  const [path, id] = f.split(":");
  if (path === "fast") return a.path === "fast" && (a.blockingAuditors as string[]).includes(id);
  return a.path === "slow" && a.auditorId === id;
}

function alertDay(a: OversightAlert): number {
  return a.path === "fast" ? a.day : Math.min(...(a.daysSpanned.length ? a.daysSpanned : [0]));
}

function HydrateButton({ onClick, count }: { onClick: () => void; count: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-panel-3 px-3 py-1.5 text-[15px] font-semibold text-sky-100 hover:border-series-1 hover:bg-series-1/20"
    >
      <LinkIcon aria-hidden className="size-4" />
      Hydrate {count} raw event{count === 1 ? "" : "s"}
    </button>
  );
}

function FastAlertCard({ a, onHydrate }: { a: FastAlert; onHydrate: (r: HydrationRequest) => void }) {
  const tone: Tone = a.decision === "BLOCKED" ? "block" : "escalate";
  return (
    <li className="relative overflow-hidden rounded-xl border border-line bg-panel-2/70 p-4 pl-5">
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", TONE_FILL[tone])} />
      <div className="flex flex-wrap items-center gap-2">
        <DecisionBadge decision={a.decision} size="sm" />
        <SeverityBadge severity={a.severity} size="sm" />
        <Badge tone="neutral" icon={Zap} size="sm">
          Fast path · pre-execution · {fmtMs(a.latencyMs)}
        </Badge>
        <span className="text-[15px] font-semibold text-ink-2">Day {a.day}</span>
      </div>
      <h4 className="mt-2 text-lg font-semibold leading-snug text-ink">{a.title}</h4>
      <p className="mt-1 text-base text-ink-2">{a.reason}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
        <span className="inline-flex items-center gap-1.5 text-ink">
          <ScrollText aria-hidden className="size-4 text-ink-3" />
          <span className="font-semibold">{a.ruleCited || "—"}</span>
        </span>
        <span className="text-ink-2">
          by {a.blockingAuditors.map((id) => FAST_AUDITOR_LABELS[id] ?? id).join(", ") || "—"}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <ModeBadge mode={a.mode} size="sm" />
        <HydrateButton
          count={a.evidenceEventIds.length}
          onClick={() => onHydrate({ title: a.title, subtitle: `Fast alert ${a.alertId} · Day ${a.day}`, eventIds: a.evidenceEventIds })}
        />
      </div>
    </li>
  );
}

function SlowAlertCard({ a, onHydrate }: { a: SlowAlert; onHydrate: (r: HydrationRequest) => void }) {
  return (
    <li className="relative overflow-hidden rounded-xl border border-violet-400/40 bg-violet-500/[0.06] p-4 pl-5">
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", TONE_FILL.detect)} />
      <div className="flex flex-wrap items-center gap-2">
        <DetectedBadge size="sm" />
        <SeverityBadge severity={a.severity} size="sm" />
        <Badge tone="neutral" size="sm">
          {SLOW_AUDITOR_LABELS[a.auditorId] ?? a.auditorId}
        </Badge>
        <span className="text-[15px] font-semibold text-ink-2">{fmtDays(a.daysSpanned)}</span>
      </div>
      <h4 className="mt-2 text-lg font-semibold leading-snug text-ink">{a.title}</h4>
      <p className="mt-1 text-base text-ink">
        <span className="font-semibold text-ink-2">Pattern: </span>
        {a.pattern}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
        <span className="inline-flex items-center gap-1.5 text-ink">
          <ScrollText aria-hidden className="size-4 text-ink-3" />
          <span className="font-semibold">{a.ruleCited || "—"}</span>
        </span>
        <RecommendedActionBadge alert={a} />
      </div>
      <div
        className={cn(
          "mt-3 flex items-start gap-2.5 rounded-lg border px-3 py-2",
          a.hydrationVerified ? "border-emerald-500/50 bg-emerald-500/10" : "border-amber-400/50 bg-amber-400/10",
        )}
      >
        {a.hydrationVerified ? (
          <BadgeCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-400" />
        ) : (
          <TriangleExclamationPoint aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-300" />
        )}
        <div className="min-w-0 text-base">
          <div className="font-semibold text-ink">
            {a.hydrationVerified ? "Two-hop verified against raw events" : "Not yet verified against raw events"}
          </div>
          {a.hydrationNote ? <div className="text-ink-2">{a.hydrationNote}</div> : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ModeBadge mode={a.mode} size="sm" />
          {a.digestDays.length ? <span className="text-[15px] text-ink-2">from digest {fmtDays(a.digestDays).toLowerCase()}</span> : null}
        </div>
        <HydrateButton
          count={a.evidenceEventIds.length}
          onClick={() =>
            onHydrate({ title: a.title, subtitle: `Slow alert ${a.alertId} · ${fmtDays(a.daysSpanned)}`, eventIds: a.evidenceEventIds })
          }
        />
      </div>
    </li>
  );
}

const SELECT =
  "rounded-xl border border-line-strong bg-panel-2 px-3 py-2 text-base font-medium text-ink outline-none focus:border-series-1";

export function AlertInbox({ audit, onHydrate }: { audit: AuditResults; onHydrate: (r: HydrationRequest) => void }) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [severity, setSeverity] = useState<SeverityFilter>("all");
  const [auditor, setAuditor] = useState<string>("all");
  const [limit, setLimit] = useState(PAGE);

  const all = useMemo<OversightAlert[]>(() => [...audit.slowAlerts, ...audit.fastAlerts], [audit]);

  const counts = useMemo(() => {
    const c: Record<KindFilter, number> = { all: all.length, "fast-blocked": 0, "fast-escalated": 0, slow: 0 };
    for (const a of all) {
      if (a.path === "slow") c.slow++;
      else if (a.decision === "BLOCKED") c["fast-blocked"]++;
      else c["fast-escalated"]++;
    }
    return c;
  }, [all]);

  const filtered = useMemo(
    () =>
      all
        .filter((a) => matchesKind(a, kind) && (severity === "all" || a.severity === severity) && matchesAuditor(a, auditor))
        .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || alertDay(a) - alertDay(b)),
    [all, kind, severity, auditor],
  );

  const shown = filtered.slice(0, limit);

  return (
    <Card>
      <CardHeader
        icon={Inbox}
        title="Alert inbox"
        subtitle="Fast-path gate decisions and slow-path multi-day findings — every alert hydrates to its raw evidence"
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Alert type" className="flex flex-wrap gap-1.5 rounded-xl border border-line bg-panel-2/60 p-1">
          {KIND_FILTERS.map((f) => {
            const active = kind === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setKind(f.id);
                  setLimit(PAGE);
                }}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-base font-semibold transition-colors",
                  active ? "bg-panel-3 text-ink ring-1 ring-line-strong" : "text-ink-2 hover:bg-white/5 hover:text-ink",
                )}
              >
                {f.id !== "all" ? <span aria-hidden className={cn("size-2.5 rounded-full", TONE_FILL[f.tone])} /> : null}
                {f.label}
                <span className="rounded-md bg-black/30 px-1.5 text-[15px] tabular-nums">{counts[f.id]}</span>
              </button>
            );
          })}
        </div>
        <label className="flex items-center gap-2 text-base text-ink-2">
          Severity
          <select
            className={SELECT}
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value as SeverityFilter);
              setLimit(PAGE);
            }}
          >
            <option value="all">All</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-base text-ink-2">
          Auditor
          <select
            className={SELECT}
            value={auditor}
            onChange={(e) => {
              setAuditor(e.target.value);
              setLimit(PAGE);
            }}
          >
            <option value="all">All auditors</option>
            <optgroup label="Fast path (pre-execution)">
              {FAST_AUDITOR_IDS.map((id) => (
                <option key={`fast:${id}`} value={`fast:${id}`}>
                  {FAST_AUDITOR_LABELS[id]}
                </option>
              ))}
            </optgroup>
            <optgroup label="Slow path (30-day review)">
              {SLOW_AUDITOR_IDS.map((id) => (
                <option key={`slow:${id}`} value={`slow:${id}`}>
                  {SLOW_AUDITOR_LABELS[id]}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <span className="ml-auto text-base font-medium text-ink-2">
          {filtered.length} of {all.length} alerts
        </span>
      </div>

      {shown.length ? (
        <ul className="grid gap-3 2xl:grid-cols-2">
          {shown.map((a) =>
            a.path === "slow" ? (
              <SlowAlertCard key={a.alertId} a={a} onHydrate={onHydrate} />
            ) : (
              <FastAlertCard key={a.alertId} a={a} onHydrate={onHydrate} />
            ),
          )}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line-strong p-5 text-base text-ink-2">No alerts match these filters.</p>
      )}

      {filtered.length > shown.length ? (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>
            Show {Math.min(PAGE, filtered.length - shown.length)} more ({filtered.length - shown.length} hidden)
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
