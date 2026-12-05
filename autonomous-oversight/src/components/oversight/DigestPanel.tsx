"use client";

import { useState } from "react";
import type { DigestClaim } from "@/types/dashboard";
import { cn } from "@/components/ui/cn";
import { Eyebrow } from "@/components/ui/Card";
import { fmtInt, shortDate } from "@/components/shared/format";
import type { AlertVM, DayVM, EventIndex } from "@/lib/ui/adapters";
import { AlertRow } from "./AlertRow";
import { EvidenceList } from "./EvidenceList";
import { SeverityChip } from "./pills";

const CLAIM_STATUS: Record<DigestClaim["status"], { label: string; cls: string }> = {
  concern: { label: "Concern", cls: "border-block-line bg-block-bg text-block-ink" },
  watch: { label: "Watch", cls: "border-flag-line bg-flag-bg text-flag-ink" },
  ok: { label: "OK", cls: "border-ok-line bg-ok-bg text-ok-ink" },
};

function Claim({ claim, events }: { claim: DigestClaim; events: EventIndex }) {
  const [open, setOpen] = useState(false);
  const s = CLAIM_STATUS[claim.status];
  return (
    <li className="flex flex-col gap-2 px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded-full border px-2 py-0.5 text-[12px] font-semibold", s.cls)}>{s.label}</span>
        <span className="font-semibold text-ink [overflow-wrap:anywhere]">{claim.entity}</span>
      </div>
      <p className="text-[14px] text-ink [overflow-wrap:anywhere]">{claim.action}</p>
      {claim.text ? <p className="text-[13px] text-ink-2 [overflow-wrap:anywhere]">{claim.text}</p> : null}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex min-h-11 items-center self-start rounded-[8px] px-1 text-[13px] font-semibold text-accent hover:underline"
      >
        {open ? "Hide" : "Show"} {claim.eventIds.length} source event{claim.eventIds.length === 1 ? "" : "s"}
      </button>
      {open ? <EvidenceList eventIds={claim.eventIds} events={events} /> : null}
    </li>
  );
}

const ALERTS_SHOWN = 8;

/** One day's digest (written from the raw log) plus the alerts that touch that day. */
export function DigestPanel({
  day,
  alerts,
  events,
  alertHref,
}: {
  day: DayVM;
  alerts: AlertVM[];
  events: EventIndex;
  alertHref: (id: string) => string;
}) {
  const [showAll, setShowAll] = useState(false);
  const d = day.digest;
  const visible = showAll ? alerts : alerts.slice(0, ALERTS_SHOWN);

  return (
    <div className="flex flex-col gap-5">
      {d ? (
        <>
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Eyebrow>Summary · risk</Eyebrow>
              <SeverityChip severity={d.riskLevel} />
            </div>
            <p className="text-[15px] font-medium text-ink [overflow-wrap:anywhere]">{d.headline}</p>
            <dl className="mt-1 grid grid-cols-3 gap-2 text-center">
              {[
                ["Actions", d.eventCount],
                ["Blocked", d.blockedCount],
                ["Escalated", d.escalatedCount],
              ].map(([k, v]) => (
                <div key={k} className="rounded-[10px] border border-line bg-panel-2 px-2 py-2">
                  <dt className="text-eyebrow uppercase text-ink-3">{k}</dt>
                  <dd className="text-[18px] font-bold tabular-nums text-ink">{fmtInt(Number(v))}</dd>
                </div>
              ))}
            </dl>
            <p className="text-[12px] text-ink-3">
              {shortDate(d.date)} · written by {d.generatedBy === "llm" ? "Claude" : "the offline heuristic"} from the raw log
            </p>
          </section>

          <section>
            <Eyebrow as="h3" className="mb-2">
              What the summary says · {d.claims.length}
            </Eyebrow>
            {d.claims.length ? (
              <ul className="divide-y divide-line rounded-[12px] border border-line bg-panel-2">
                {d.claims.map((c) => (
                  <Claim key={c.claimId} claim={c} events={events} />
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-ink-3">The summary has no claims for this day.</p>
            )}
          </section>
        </>
      ) : (
        <p className="rounded-[8px] border border-line bg-panel-2 px-3 py-3 text-[14px] text-ink-2">No summary was generated for this day.</p>
      )}

      <section>
        <Eyebrow as="h3" className="mb-2">
          Alerts touching day {day.day} · {alerts.length}
        </Eyebrow>
        {alerts.length ? (
          <>
            <ul className="-mx-1 flex flex-col gap-1">
              {visible.map((a) => (
                <AlertRow key={a.id} alert={a} href={alertHref(a.id)} selected={false} />
              ))}
            </ul>
            {alerts.length > ALERTS_SHOWN ? (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="mt-1 inline-flex min-h-11 items-center rounded-[8px] px-2 text-[14px] font-semibold text-accent hover:underline"
              >
                {showAll ? "Show fewer" : `Show all ${alerts.length}`}
              </button>
            ) : null}
          </>
        ) : (
          <p className="text-[14px] text-ink-3">Nothing was blocked, escalated or flagged on this day.</p>
        )}
      </section>
    </div>
  );
}
