"use client";

import { Activity, CircleX, LoaderCircle, Radio, RotateCcw } from "lucide-react";
import type { LiveLogEntry } from "@/types/dashboard";
import { normalizeToolName } from "@/types/tool-call";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DecisionBadge } from "@/components/shared/badges";
import { fmtClock, fmtMs } from "@/components/shared/format";

export function LiveFeed({
  entries,
  loading,
  refreshing,
  error,
  onRefresh,
}: {
  entries: LiveLogEntry[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const shown = entries.slice(0, 8);
  return (
    <Card>
      <CardHeader
        icon={Radio}
        title="Live hook feed"
        subtitle="Real Claude Code PreToolUse / PostToolUse traffic · auto-refresh 10 s"
        actions={
          <Button size="sm" variant="ghost" icon={refreshing ? LoaderCircle : RotateCcw} onClick={onRefresh} disabled={refreshing}>
            Refresh
          </Button>
        }
      />
      {loading ? (
        <p className="flex items-center gap-2 text-base text-ink-2">
          <LoaderCircle aria-hidden className="size-5 animate-spin" /> Loading…
        </p>
      ) : error && !entries.length ? (
        <p className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-base text-amber-100">{error}</p>
      ) : !shown.length ? (
        <p className="rounded-xl border border-dashed border-line-strong p-4 text-base text-ink-2">
          No live hook traffic yet. Connect a Claude Code agent (tab 4) — its gate decisions and executed tool calls stream in here.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((e, i) => (
            <li key={`${e.receivedAt}-${e.event?.eventId ?? i}`} className="rounded-xl border border-line bg-panel-2/70 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[15px] font-semibold tabular-nums text-ink-2">{fmtClock(e.receivedAt)}</span>
                {e.kind === "pre-tool-use-decision" && e.decision ? (
                  <DecisionBadge decision={e.decision} size="sm" />
                ) : e.kind === "post-tool-use-failure" ? (
                  <Badge size="sm" tone="neutral" icon={CircleX}>
                    PostToolUseFailure · failed
                  </Badge>
                ) : (
                  <Badge size="sm" tone="neutral" icon={Activity}>
                    PostToolUse · executed
                  </Badge>
                )}
                <code className="truncate font-mono text-[15px] font-semibold text-sky-100">
                  {normalizeToolName(e.event?.toolName ?? "unknown")}
                </code>
                {e.totalLatencyMs != null ? <span className="text-[15px] text-ink-2">{fmtMs(e.totalLatencyMs)}</span> : null}
              </div>
              <p className="mt-1 line-clamp-2 text-base text-ink">
                <span className="text-ink-2">{e.event?.actor ?? "agent"}:</span> {e.event?.summary ?? "—"}
                {e.error ? <span className="text-ink-2"> — {e.error}</span> : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
