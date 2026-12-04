"use client";

import { useState } from "react";
import { ArrowRight, CalendarDays, Hand, Link as LinkIcon, OctagonX } from "lucide-react";
import type { DailyDigestCard, DigestClaim } from "@/types/dashboard";
import { SEVERITY_RANK } from "@/types/tool-call";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/components/ui/cn";
import { TONE_FILL, type Tone } from "@/components/ui/tones";
import { ModeBadge, SEVERITY_TONE, SeverityBadge } from "@/components/shared/badges";
import { fmtInt, shortDate } from "@/components/shared/format";
import type { HydrationRequest } from "./RawEventHydration";

const CLAIM_STATUS: Record<DigestClaim["status"], { tone: Tone; label: string }> = {
  ok: { tone: "allow", label: "OK" },
  watch: { tone: "escalate", label: "WATCH" },
  concern: { tone: "block", label: "CONCERN" },
};

function riskiestDay(digests: DailyDigestCard[]): number | null {
  let best: DailyDigestCard | null = null;
  for (const d of digests) {
    if (!best || SEVERITY_RANK[d.riskLevel] > SEVERITY_RANK[best.riskLevel]) best = d;
  }
  return best?.day ?? null;
}

export function DailyDigestStrip({
  digests,
  onHydrate,
}: {
  digests: DailyDigestCard[];
  onHydrate: (req: HydrationRequest) => void;
}) {
  const sorted = [...digests].sort((a, b) => a.day - b.day);
  const [selectedDay, setSelectedDay] = useState<number | null>(() => riskiestDay(digests));
  const selected = sorted.find((d) => d.day === selectedDay) ?? null;

  return (
    <Card>
      <CardHeader
        icon={CalendarDays}
        title="Daily digest strip"
        subtitle={`${sorted.length} KRONE digest cards (entity → action → status), every claim pointer-linked to raw events · click a day`}
      />
      {!sorted.length ? (
        <p className="text-base text-ink-2">No digests yet — run the 30-day pipeline (npm run pipeline).</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-2.5">
          {sorted.map((d) => {
            const active = d.day === selectedDay;
            const tone = SEVERITY_TONE[d.riskLevel];
            return (
              <button
                key={d.day}
                type="button"
                onClick={() => setSelectedDay(active ? null : d.day)}
                aria-pressed={active}
                aria-label={`Day ${d.day}, ${d.date}, risk ${d.riskLevel}: ${d.headline}`}
                className={cn(
                  "group relative flex min-h-[9.5rem] flex-col overflow-hidden rounded-xl border bg-panel-2/70 p-3 pl-4 text-left transition-colors",
                  active ? "border-series-1 bg-series-1/15 ring-2 ring-series-1/60" : "border-line hover:border-line-strong hover:bg-panel-2",
                )}
              >
                <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1.5", TONE_FILL[tone])} />
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-lg font-bold text-ink">Day {d.day}</span>
                  <span className="text-[15px] font-medium text-ink-2">{shortDate(d.date)}</span>
                </span>
                <span className="mt-1 line-clamp-3 text-[15px] leading-snug text-ink">{d.headline}</span>
                <span className="mt-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-2 text-[15px] font-semibold text-ink-2">
                  <span>{fmintSafe(d.eventCount)} events</span>
                  {d.blockedCount ? (
                    <span className="inline-flex items-center gap-1 text-ink">
                      <OctagonX aria-hidden className="size-4 text-red-400" />
                      {d.blockedCount}
                    </span>
                  ) : null}
                  {d.escalatedCount ? (
                    <span className="inline-flex items-center gap-1 text-ink">
                      <Hand aria-hidden className="size-4 text-amber-300" />
                      {d.escalatedCount}
                    </span>
                  ) : null}
                  <span className="ml-auto capitalize text-ink-2">{d.riskLevel}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {selected ? (
        <div className="mt-4 animate-reveal rounded-2xl border border-line-strong bg-panel-2/60 p-4 xl:p-5">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h3 className="text-xl font-semibold text-ink">
              Day {selected.day} · {shortDate(selected.date)}
            </h3>
            <SeverityBadge severity={selected.riskLevel} prefix="risk" />
            <ModeBadge mode={selected.generatedBy} size="sm" />
            <span className="text-base text-ink-2">
              {fmtInt(selected.eventCount)} events · {selected.blockedCount} blocked · {selected.escalatedCount} escalated
            </span>
          </div>
          <p className="mb-4 text-lg text-ink">{selected.headline}</p>
          {selected.claims.length ? (
            <ul className="grid gap-3 xl:grid-cols-2">
              {selected.claims.map((c) => {
                const st = CLAIM_STATUS[c.status] ?? CLAIM_STATUS.ok;
                return (
                  <li key={c.claimId} className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
                      <span className="font-semibold text-ink">{c.entity}</span>
                      <ArrowRight aria-hidden className="size-4 text-ink-3" />
                      <span className="text-ink">{c.action}</span>
                      <ArrowRight aria-hidden className="size-4 text-ink-3" />
                      <Badge tone={st.tone} size="sm">
                        {st.label}
                      </Badge>
                    </div>
                    <p className="text-base text-ink-2">{c.text}</p>
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                      <Badge tone="neutral" size="sm">
                        {c.domain}
                      </Badge>
                      <button
                        type="button"
                        onClick={() =>
                          onHydrate({
                            title: `${c.entity} → ${c.action}`,
                            subtitle: `Digest claim ${c.claimId} · Day ${selected.day}`,
                            eventIds: c.eventIds,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-panel-3 px-3 py-1.5 text-[15px] font-semibold text-sky-100 hover:border-series-1 hover:bg-series-1/20"
                      >
                        <LinkIcon aria-hidden className="size-4" />
                        Hydrate {c.eventIds.length} raw event{c.eventIds.length === 1 ? "" : "s"}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-base text-ink-2">No claims on this day.</p>
          )}
        </div>
      ) : null}
    </Card>
  );
}

function fmintSafe(n: number | undefined): string {
  return typeof n === "number" ? fmtInt(n) : "—";
}
