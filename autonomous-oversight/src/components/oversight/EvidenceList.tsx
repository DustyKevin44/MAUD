"use client";

import { useState } from "react";
import { Braces, TriangleExclamationPoint } from "lucide-react";
import type { ToolCallEvent } from "@/types/tool-call";
import { Dialog } from "@/components/ui/Modal";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { cn } from "@/components/ui/cn";
import { fmtTimestamp, prettyJson } from "@/components/shared/format";
import type { EventIndex } from "@/lib/ui/adapters";

/** Modal with the untouched record as JSON (copyable). */
export function RawJsonDialog({
  open,
  onClose,
  title,
  subtitle,
  value,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  value: unknown;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title} subtitle={subtitle} eyebrow="Raw JSON" closeLabel="Close raw JSON">
      <CodeBlock code={prettyJson(value)} title="JSON" maxHeightClass="max-h-[60dvh]" copyLabel="Copy JSON" />
    </Dialog>
  );
}

/** "Raw JSON" button that owns its dialog. */
export function RawJsonButton({
  value,
  title,
  subtitle,
  label = "Raw JSON",
  className,
}: {
  value: unknown;
  title: string;
  subtitle?: string;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={cn(
          "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-line-strong bg-panel-2 px-3 text-[13px] font-semibold text-ink hover:bg-panel-3",
          className,
        )}
      >
        <Braces aria-hidden className="size-4" />
        {label}
      </button>
      <RawJsonDialog open={open} onClose={() => setOpen(false)} title={title} subtitle={subtitle} value={value} />
    </>
  );
}

/** One tool call: when, who, which tool, what — plus its raw JSON. */
export function EventLine({ event, hideSummary = false, className }: { event: ToolCallEvent; hideSummary?: boolean; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4", className)}>
      <div className="min-w-0">
        {hideSummary ? null : <p className="text-[14px] font-medium text-ink [overflow-wrap:anywhere]">{event.summary || event.toolName}</p>}
        <p className={cn("text-[12px] text-ink-3 [overflow-wrap:anywhere]", !hideSummary && "mt-0.5")}>
          <span className="font-mono">{event.eventId}</span>
          <span aria-hidden> · </span>
          {fmtTimestamp(event.timestamp)}
          <span aria-hidden> · </span>
          {event.actor}
          <span aria-hidden> · </span>
          <span className="font-mono">{event.toolName}</span>
        </p>
      </div>
      <RawJsonButton value={event} title={event.summary || event.toolName} subtitle={`Event ${event.eventId}`} />
    </div>
  );
}

const INITIAL = 5;

/** The raw events behind a finding, looked up by ID in the event log. Missing IDs are listed, never hidden. */
export function EvidenceList({ eventIds, events }: { eventIds: readonly string[]; events: EventIndex }) {
  const [showAll, setShowAll] = useState(false);
  const found: ToolCallEvent[] = [];
  const missing: string[] = [];
  for (const id of eventIds) {
    const e = events.get(id);
    if (e) found.push(e);
    else missing.push(id);
  }
  const visible = showAll ? found : found.slice(0, INITIAL);

  if (!eventIds.length) return <p className="text-[14px] text-ink-3">No evidence events are linked to this item.</p>;

  return (
    <div className="flex flex-col gap-3">
      {found.length ? (
        <ol className="divide-y divide-line rounded-[12px] border border-line bg-panel-2">
          {visible.map((e) => (
            <li key={e.eventId} className="px-3 py-3 sm:px-4">
              <EventLine event={e} />
            </li>
          ))}
        </ol>
      ) : null}
      {found.length > INITIAL ? (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="inline-flex min-h-11 items-center self-start rounded-[8px] px-2 text-[14px] font-semibold text-accent hover:underline"
        >
          {showAll ? "Show fewer" : `Show all ${found.length} events`}
        </button>
      ) : null}
      {missing.length ? (
        <p className="flex items-start gap-2 rounded-[8px] border border-flag-line bg-flag-bg px-3 py-2 text-[13px] text-flag-ink">
          <TriangleExclamationPoint aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="[overflow-wrap:anywhere]">
            {missing.length} event ID{missing.length === 1 ? " was" : "s were"} not found in the loaded log:{" "}
            <span className="font-mono">{missing.join(", ")}</span>
          </span>
        </p>
      ) : null}
    </div>
  );
}
