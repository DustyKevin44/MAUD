"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { DashboardData, LiveLogEntry } from "@/types/dashboard";
import type { ToolCallEvent } from "@/types/tool-call";
import { cn } from "@/components/ui/cn";
import { fmtInt, fmtMs, fmtTimestamp } from "@/components/shared/format";
import { RawJsonButton } from "@/components/oversight/EvidenceList";
import { StatusPill } from "@/components/oversight/pills";
import { statusFromDecision, type AlertStatus } from "@/lib/ui/adapters";

const PAGE = 50;
type Source = "simulation" | "live";
type OutcomeFilter = "all" | "executed" | "blocked" | "escalated" | "none";

interface Row {
  key: string;
  event: ToolCallEvent;
  status: AlertStatus | null;
  /** "Ran" for executed calls, which have no gate status pill. */
  ran: boolean;
  latencyMs?: number;
  kind?: LiveLogEntry["kind"];
  raw: unknown;
}

function outcomeOf(e: ToolCallEvent): OutcomeFilter {
  return e.outcome ?? "none";
}

const SELECT =
  "min-h-11 w-full min-w-0 rounded-[8px] border border-line-strong bg-panel-2 px-3 text-[14px] text-ink hover:border-ink-4";

/** Every tool call: the 30-day simulation log or the live hook log. Searchable, filterable, raw JSON per row. */
export function AuditLogPanel({ data }: { data: DashboardData }) {
  const [source, setSource] = useState<Source>("simulation");
  const [query, setQuery] = useState("");
  const [day, setDay] = useState("all");
  const [outcome, setOutcome] = useState<OutcomeFilter>("all");
  const [domain, setDomain] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const q = useDeferredValue(query.trim().toLowerCase());

  const rows: Row[] = useMemo(() => {
    if (source === "simulation") {
      return data.workspace.events.map((e) => ({
        key: e.eventId,
        event: e,
        status: e.outcome === "blocked" ? "blocked" : e.outcome === "escalated" ? "paused" : null,
        ran: e.outcome === "executed",
        raw: e,
      }));
    }
    return data.liveLog.map((l, i) => ({
      key: `${l.receivedAt}-${l.event.eventId}-${i}`,
      event: l.event,
      status: l.decision ? statusFromDecision(l.decision) : null,
      ran: l.kind === "post-tool-use",
      latencyMs: l.totalLatencyMs,
      kind: l.kind,
      raw: l,
    }));
  }, [data, source]);

  const days = useMemo(() => [...new Set(rows.map((r) => r.event.day))].sort((a, b) => a - b), [rows]);
  const domains = useMemo(() => [...new Set(rows.map((r) => r.event.domain))].sort(), [rows]);

  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        const e = r.event;
        if (day !== "all" && String(e.day) !== day) return false;
        if (domain !== "all" && e.domain !== domain) return false;
        if (source === "simulation" && outcome !== "all" && outcomeOf(e) !== outcome) return false;
        if (q) {
          const hay = `${e.eventId} ${e.toolName} ${e.actor} ${e.summary}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }),
    [rows, day, domain, outcome, q, source],
  );
  const visible = filtered.slice(0, limit);

  function reset<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setLimit(PAGE);
    };
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-3xl">
        <p className="text-eyebrow uppercase text-accent">Everything the agents did</p>
        <h2 className="mt-1 text-[22px] font-bold tracking-tight text-ink">Audit log</h2>
        <p className="mt-1 text-[15px] text-ink-2">
          Every tool call, as recorded. The {data.workspace.meta.days}-day simulation log, or the live hook log from the Demo page and connected agents.
        </p>
      </div>

      <div role="radiogroup" aria-label="Log" className="inline-flex w-full rounded-[10px] border border-line bg-panel p-1 sm:w-auto">
        {(
          [
            ["simulation", `${data.workspace.meta.days}-day simulation · ${fmtInt(data.workspace.events.length)}`],
            ["live", `Live hook log · ${fmtInt(data.liveLog.length)}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={source === id}
            onClick={() => {
              setSource(id);
              setDay("all");
              setDomain("all");
              setOutcome("all");
              setLimit(PAGE);
            }}
            className={cn(
              "min-h-11 flex-1 rounded-[8px] px-3 text-[14px] font-semibold transition-colors sm:flex-none",
              source === id ? "bg-panel-3 text-ink" : "text-ink-3 hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <label className="relative flex min-w-0 flex-col gap-1 sm:col-span-2 lg:col-span-1">
          <span className="text-eyebrow uppercase text-ink-3">Search</span>
          <Search aria-hidden className="pointer-events-none absolute bottom-3.5 left-3 size-4 text-ink-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="Summary, tool, agent or event ID"
            className={cn(SELECT, "pl-9 placeholder:text-ink-4")}
          />
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-eyebrow uppercase text-ink-3">Day</span>
          <select className={SELECT} value={day} onChange={(e) => reset(setDay)(e.target.value)}>
            <option value="all">All days</option>
            {days.map((d) => (
              <option key={d} value={String(d)}>
                Day {d}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-eyebrow uppercase text-ink-3">Area</span>
          <select className={SELECT} value={domain} onChange={(e) => reset(setDomain)(e.target.value)}>
            <option value="all">All areas</option>
            {domains.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        {source === "simulation" ? (
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-eyebrow uppercase text-ink-3">Outcome</span>
            <select className={SELECT} value={outcome} onChange={(e) => reset(setOutcome)(e.target.value as OutcomeFilter)}>
              <option value="all">Any outcome</option>
              <option value="executed">Ran</option>
              <option value="blocked">Blocked</option>
              <option value="escalated">Escalated</option>
              <option value="none">Not recorded</option>
            </select>
          </label>
        ) : null}
      </div>

      <p className="text-[13px] text-ink-3" aria-live="polite">
        Showing {fmtInt(visible.length)} of {fmtInt(filtered.length)}
        {filtered.length !== rows.length ? ` (${fmtInt(rows.length)} in this log)` : ""}
      </p>

      {visible.length ? (
        <ol className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-panel">
          {visible.map((r) => (
            <li key={r.key} className="grid gap-2 px-4 py-3 md:grid-cols-[9.5rem_minmax(0,1fr)_auto] md:items-center md:gap-4">
              <div className="flex items-center gap-2 text-[12px] text-ink-3 md:flex-col md:items-start md:gap-0.5">
                <span className="font-mono">{fmtTimestamp(r.event.timestamp)}</span>
                <span>
                  Day {r.event.day} · {r.event.domain}
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-[14px] text-ink [overflow-wrap:anywhere]">{r.event.summary || r.event.toolName}</p>
                <p className="mt-0.5 text-[12px] text-ink-3 [overflow-wrap:anywhere]">
                  <span className="font-mono">{r.event.toolName}</span> · {r.event.actor} · <span className="font-mono">{r.event.eventId}</span>
                  {r.latencyMs != null ? ` · ${fmtMs(r.latencyMs)}` : ""}
                  {r.kind === "post-tool-use" ? " · executed (PostToolUse)" : ""}
                  {r.kind === "post-tool-use-failure" ? " · failed, not counted (PostToolUseFailure)" : ""}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 md:justify-end">
                {r.status ? (
                  <StatusPill status={r.status} size="sm" />
                ) : r.ran ? (
                  <span className="rounded-full border border-line-strong px-2 py-0.5 text-[12px] font-semibold text-ink-2">Ran</span>
                ) : (
                  <span className="text-[12px] text-ink-4">—</span>
                )}
                <RawJsonButton value={r.raw} title={r.event.summary || r.event.toolName} subtitle={`Event ${r.event.eventId}`} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-[14px] border border-dashed border-line-strong px-4 py-8 text-center text-[14px] text-ink-3">
          {rows.length ? "Nothing matches these filters." : source === "live" ? "No live hook traffic yet. Send an action from the Demo page." : "The log is empty."}
        </p>
      )}

      {filtered.length > limit ? (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="inline-flex min-h-11 items-center justify-center rounded-[8px] border border-line-strong bg-panel-2 text-[14px] font-semibold text-ink hover:bg-panel-3"
        >
          Show {fmtInt(Math.min(PAGE, filtered.length - limit))} more
        </button>
      ) : null}
    </div>
  );
}
