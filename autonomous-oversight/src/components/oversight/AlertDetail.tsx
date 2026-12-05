import type { ReactNode } from "react";
import Link from "next/link";
import { BadgeCheck, CircleAlert } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Eyebrow } from "@/components/ui/Card";
import { fmtDays, fmtMs } from "@/components/shared/format";
import type { AlertVM, EventIndex } from "@/lib/ui/adapters";
import { EventLine, EvidenceList, RawJsonButton } from "./EvidenceList";
import { MARKER_LABEL, Marker, SeverityChip, StatusPill } from "./pills";
import { fmtWhen } from "./time";

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("border-t border-line pt-4", className)}>
      <Eyebrow as="h3" className="mb-2">
        {title}
      </Eyebrow>
      {children}
    </section>
  );
}

const SOURCE_LABEL: Record<AlertVM["source"], string> = {
  gate: "Real-time check",
  review: "Across-days review",
  live: "Live check (this session)",
};

/**
 * Full alert: what happened, why it was flagged, what happens now, and the evidence.
 * `dayHref` links a day to its digest (dashboard only).
 */
export function AlertDetail({
  alert,
  events,
  dayHref,
  headingLevel = "h2",
}: {
  alert: AlertVM;
  events: EventIndex;
  dayHref?: (day: number) => string;
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  // The action itself is shown under "What happened"; evidence lists the other events behind the decision.
  const actionId = alert.action?.eventId;
  const evidenceIds = actionId ? alert.evidenceEventIds.filter((id) => id !== actionId) : alert.evidenceEventIds;

  return (
    <article className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill status={alert.status} size="lg" />
          <SeverityChip severity={alert.severity} />
          <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-2">
            <Marker kind={alert.marker} status={alert.status} label={false} />
            {alert.source === "live" ? SOURCE_LABEL.live : MARKER_LABEL[alert.marker]}
          </span>
        </div>
        <Heading className="text-title text-ink [overflow-wrap:anywhere]">{alert.title}</Heading>
        <p className="text-[13px] text-ink-3">
          {alert.days.length ? fmtDays(alert.days) : null}
          {alert.byLabel ? (
            <>
              {alert.days.length ? <span aria-hidden> · </span> : null}
              {alert.source === "review" ? "Found by the " : "Flagged by "}
              <span className="font-semibold text-ink-2">{alert.byLabel}</span>
            </>
          ) : null}
          {alert.checkedAt ? (
            <>
              <span aria-hidden> · </span>
              {fmtWhen(alert.checkedAt)}
            </>
          ) : null}
        </p>
      </header>

      <Section title="What happened">
        {alert.action ? (
          <EventLine event={alert.action} hideSummary={alert.action.summary === alert.title} />
        ) : (
          <p className="text-[14px] text-ink [overflow-wrap:anywhere]">{alert.explanation}</p>
        )}
      </Section>

      {alert.action && alert.explanation ? (
        <Section title={alert.status === "clear" ? "What the auditors said" : "Why it was flagged"}>
          {alert.perAuditor && alert.perAuditor.length > 1 ? (
            <ul className="flex flex-col gap-3">
              {alert.perAuditor.map((r) => (
                <li key={r.auditorId}>
                  <p className="text-[13px] font-semibold text-ink-2">{r.name}</p>
                  <p className="text-[14px] text-ink [overflow-wrap:anywhere]">{r.reason}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-ink [overflow-wrap:anywhere]">{alert.explanation}</p>
          )}
        </Section>
      ) : null}

      {alert.rules.length ? (
        <Section title={alert.rules.length === 1 ? "Rule" : "Rules"}>
          <ul className="flex flex-wrap gap-1.5">
            {alert.rules.map((r) => (
              <li key={r} className="rounded-[8px] border border-line-strong bg-panel-2 px-2.5 py-1 font-mono text-[12.5px] text-ink [overflow-wrap:anywhere]">
                {r}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title={alert.source === "review" ? "Recommendation" : "What happens now"}>
        <p className="text-[14px] text-ink">{alert.outcome}</p>
        {alert.hydration ? (
          <p className="mt-2 flex items-start gap-2 text-[13px] text-ink-2">
            {alert.hydration.verified ? (
              <BadgeCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-ok-ink" />
            ) : (
              <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-flag-ink" />
            )}
            <span className="[overflow-wrap:anywhere]">
              <span className="font-semibold text-ink">
                {alert.hydration.verified ? "Checked against the raw events." : "Not yet checked against the raw events."}
              </span>{" "}
              {alert.hydration.note}
            </span>
          </p>
        ) : null}
      </Section>

      <Section
        title={`${actionId ? "Earlier events used as evidence" : "Evidence"}${evidenceIds.length ? ` · ${evidenceIds.length}` : ""}`}
      >
        {actionId && !evidenceIds.length ? (
          <p className="text-[14px] text-ink-3">
            {alert.source === "live" && alert.raw && "kind" in alert.raw
              ? "The server log keeps the decision only, so no earlier events are linked."
              : "None needed: the action above is the evidence. Open its raw JSON to see exactly what the agent sent."}
          </p>
        ) : (
          <EvidenceList eventIds={evidenceIds} events={events} />
        )}
        {dayHref && alert.digestDays.length ? (
          <p className="mt-3 text-[13px] text-ink-2">
            Daily summar{alert.digestDays.length === 1 ? "y" : "ies"}:{" "}
            {alert.digestDays.slice(0, 12).map((d, i) => (
              <span key={d}>
                {i ? ", " : ""}
                <Link href={dayHref(d)} replace scroll={false} className="inline-flex min-h-11 items-center px-0.5 font-semibold text-accent hover:underline sm:min-h-0">
                  Day {d}
                </Link>
              </span>
            ))}
            {alert.digestDays.length > 12 ? ` and ${alert.digestDays.length - 12} more` : ""}
          </p>
        ) : null}
      </Section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-[12px] text-ink-3">
        <span>
          {SOURCE_LABEL[alert.source]}
          {alert.mode ? ` · ${alert.mode === "llm" ? "Claude" : "Heuristic"}` : ""}
          {alert.latencyMs != null ? ` · ${fmtMs(alert.latencyMs)}` : ""}
          <span aria-hidden> · </span>
          <span className="font-mono">{alert.id}</span>
        </span>
        <RawJsonButton
          value={alert.raw}
          title={alert.title}
          subtitle={alert.source === "live" ? "Gate decision record" : "Alert record"}
          label={alert.source === "live" ? "Decision JSON" : "Alert JSON"}
        />
      </footer>
    </article>
  );
}
