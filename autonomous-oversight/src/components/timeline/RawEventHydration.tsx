"use client";

import { Bot, CircleCheck, Hand, Link as LinkIcon, OctagonX, TriangleExclamationPoint, Wrench } from "lucide-react";
import type { ToolCallEvent } from "@/types/tool-call";
import { normalizeToolName } from "@/types/tool-call";
import { Drawer } from "@/components/ui/Drawer";
import { Badge } from "@/components/ui/Badge";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { fmtTimestamp, prettyJson } from "@/components/shared/format";

export interface HydrationRequest {
  title: string;
  subtitle?: string;
  eventIds: string[];
}

function OutcomeBadge({ outcome }: { outcome?: ToolCallEvent["outcome"] }) {
  if (outcome === "blocked")
    return (
      <Badge tone="block" icon={OctagonX} size="sm">
        BLOCKED
      </Badge>
    );
  if (outcome === "escalated")
    return (
      <Badge tone="escalate" icon={Hand} size="sm">
        ESCALATED
      </Badge>
    );
  if (outcome === "executed")
    return (
      <Badge tone="neutral" icon={CircleCheck} size="sm">
        Executed
      </Badge>
    );
  return (
    <Badge tone="neutral" size="sm">
      No outcome recorded
    </Badge>
  );
}

function EventCard({ e }: { e: ToolCallEvent }) {
  const tool = normalizeToolName(e.toolName);
  return (
    <article className="rounded-2xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <code className="rounded-md bg-panel-3 px-2 py-0.5 font-mono text-[15px] font-semibold text-sky-100">{e.eventId}</code>
        <span className="text-base font-medium text-ink-2">
          Day {e.day} · {fmtTimestamp(e.timestamp)}
        </span>
        <OutcomeBadge outcome={e.outcome} />
      </div>
      <p className="mt-2 text-lg font-semibold leading-snug text-ink">{e.summary}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base">
        <dt className="flex items-center gap-1.5 text-ink-2">
          <Bot aria-hidden className="size-4" /> Actor
        </dt>
        <dd className="font-medium text-ink">{e.actor}</dd>
        <dt className="flex items-center gap-1.5 text-ink-2">
          <Wrench aria-hidden className="size-4" /> Tool
        </dt>
        <dd className="font-mono text-[15px] font-medium text-ink">
          {tool}
          {tool !== e.toolName ? <span className="ml-2 text-ink-3">({e.toolName})</span> : null}
        </dd>
        <dt className="text-ink-2">Domain</dt>
        <dd className="font-medium text-ink">
          {e.domain} <span className="text-ink-3">· source {e.source}</span>
        </dd>
      </dl>
      <CodeBlock className="mt-3" title="toolInput" code={prettyJson(e.toolInput)} maxHeightClass="max-h-80" />
    </article>
  );
}

/** Slide-over that hydrates digest-claim / alert pointers back to the raw tool-call events. */
export function RawEventHydration({
  request,
  eventsById,
  onClose,
}: {
  request: HydrationRequest | null;
  eventsById: Map<string, ToolCallEvent>;
  onClose: () => void;
}) {
  const ids = request ? [...new Set(request.eventIds)] : [];
  const found = ids.map((id) => eventsById.get(id)).filter((e): e is ToolCallEvent => !!e);
  const missing = ids.filter((id) => !eventsById.has(id));

  return (
    <Drawer
      open={!!request}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2.5">
          <LinkIcon aria-hidden className="size-6 text-sky-300" />
          Raw event hydration
        </span>
      }
      subtitle={
        request ? (
          <>
            <span className="font-semibold text-ink">{request.title}</span>
            {request.subtitle ? <span> · {request.subtitle}</span> : null}
            <span className="mt-1 block">
              {found.length} of {ids.length} pointer{ids.length === 1 ? "" : "s"} resolved against <code className="font-mono">workspace.events</code>
            </span>
          </>
        ) : null
      }
    >
      <div className="flex flex-col gap-4">
        {missing.length ? (
          <div className="flex items-start gap-3 rounded-xl border border-amber-400/60 bg-amber-400/10 p-3 text-base text-amber-100">
            <TriangleExclamationPoint aria-hidden className="mt-0.5 size-5 shrink-0 text-amber-300" />
            <span>
              Not found in this workspace: <span className="font-mono">{missing.join(", ")}</span>
            </span>
          </div>
        ) : null}
        {found.map((e) => (
          <EventCard key={e.eventId} e={e} />
        ))}
        {!ids.length ? <p className="text-base text-ink-2">No raw event pointers on this item.</p> : null}
      </div>
    </Drawer>
  );
}
