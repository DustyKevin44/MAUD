"use client";

import { useMemo, useState, type Ref } from "react";
import { X } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { cn } from "@/components/ui/cn";
import { AlertRow } from "@/components/oversight/AlertRow";
import {
  GATE_AUDITORS,
  GATE_AUDITOR_ORDER,
  REVIEWERS,
  REVIEWER_ORDER,
  filterAlerts,
  type AlertView,
  type AlertsVM,
  type SeverityFilter,
  type WhoFilter,
} from "@/lib/ui/adapters";

const PAGE = 20;

const SEVERITIES: Array<{ id: SeverityFilter; label: string }> = [
  { id: "all", label: "Any severity" },
  { id: "critical", label: "Critical" },
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low" },
];

const SELECT =
  "min-h-11 w-full min-w-0 rounded-[8px] border border-line-strong bg-panel-2 px-3 text-[14px] text-ink hover:border-ink-4";

export interface AttentionFilters {
  view: AlertView;
  severity: SeverityFilter;
  who: WhoFilter;
  /** Exact cited rule (set from an auditor card). */
  rule: string | null;
}

export const DEFAULT_FILTERS: AttentionFilters = { view: "all", severity: "all", who: "all", rule: null };

/** The work queue: every alert, newest-most-severe first, filterable, 20 at a time. */
export function NeedsAttention({
  alerts,
  filters,
  onFiltersChange,
  selectedId,
  alertHref,
  ref,
}: {
  alerts: AlertsVM;
  filters: AttentionFilters;
  onFiltersChange: (f: AttentionFilters) => void;
  selectedId: string | null;
  alertHref: (id: string) => string;
  ref?: Ref<HTMLElement>;
}) {
  const [limit, setLimit] = useState(PAGE);
  const { view, severity, who, rule } = filters;

  const list = useMemo(() => filterAlerts(alerts.all, view, severity, who, rule), [alerts, view, severity, who, rule]);
  const visible = list.slice(0, limit);

  const whoCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of alerts.all) {
      for (const id of a.auditorIds) m.set(`gate:${id}`, (m.get(`gate:${id}`) ?? 0) + 1);
      if (a.reviewerId) m.set(`review:${a.reviewerId}`, (m.get(`review:${a.reviewerId}`) ?? 0) + 1);
    }
    return m;
  }, [alerts]);

  const tabs: TabItem<AlertView>[] = [
    { id: "all", label: "All", count: alerts.counts.all },
    { id: "blocked", label: "Blocked", count: alerts.counts.blocked },
    { id: "paused", label: "Paused", count: alerts.counts.paused },
    { id: "detected", label: "Detected", count: alerts.counts.detected },
  ];

  function update(next: Partial<AttentionFilters>) {
    setLimit(PAGE);
    onFiltersChange({ ...filters, ...next });
  }

  const filtered = severity !== "all" || who !== "all" || rule != null;

  return (
    <section ref={ref} aria-labelledby="attention-title" className="scroll-mt-20 rounded-[14px] border border-line bg-panel">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <h2 id="attention-title" className="text-h2 text-ink">
          Needs attention
        </h2>
        <p className="mt-0.5 text-[13px] text-ink-3">Most severe first, then the most recent day. Nothing here has been resolved yet.</p>
      </div>

      <Tabs items={tabs} value={view} onChange={(v) => update({ view: v })} idPrefix="alerts" ariaLabel="Alert type" fill className="mt-3 px-2 sm:px-3" />

      <div className="grid grid-cols-2 gap-2 px-4 pt-3 sm:px-5">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-eyebrow uppercase text-ink-3">Severity</span>
          <select className={SELECT} value={severity} onChange={(e) => update({ severity: e.target.value as SeverityFilter })}>
            {SEVERITIES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-eyebrow uppercase text-ink-3">Flagged by</span>
          <select className={SELECT} value={who} onChange={(e) => update({ who: e.target.value })}>
            <option value="all">Anyone</option>
            <optgroup label="Real-time auditors">
              {GATE_AUDITOR_ORDER.map((id) => (
                <option key={id} value={`gate:${id}`}>
                  {GATE_AUDITORS[id].name} ({whoCounts.get(`gate:${id}`) ?? 0})
                </option>
              ))}
            </optgroup>
            <optgroup label="Across-days reviewers">
              {REVIEWER_ORDER.map((id) => (
                <option key={id} value={`review:${id}`}>
                  {REVIEWERS[id].name} ({whoCounts.get(`review:${id}`) ?? 0})
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>

      {rule ? (
        <div className="px-4 pt-3 sm:px-5">
          <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-accent-line bg-accent-wash py-0.5 pl-3 pr-1 text-[13px] text-ink">
            <span className="min-w-0 truncate">
              <span className="text-ink-3">Rule: </span>
              {rule}
            </span>
            <button
              type="button"
              onClick={() => update({ rule: null })}
              aria-label="Clear the rule filter"
              className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-panel-3 hover:text-ink"
            >
              <X aria-hidden className="size-4" />
            </button>
          </span>
        </div>
      ) : null}

      <div role="tabpanel" id={`alerts-panel-${view}`} aria-labelledby={`alerts-tab-${view}`} className="px-2 pb-3 pt-2 sm:px-3">
        <p className="px-2 pb-1 text-[13px] text-ink-3" aria-live="polite">
          Showing {Math.min(limit, list.length).toLocaleString("en-US")} of {list.length.toLocaleString("en-US")}
          {filtered ? (
            <>
              {" · "}
              <button
                type="button"
                onClick={() => update({ severity: "all", who: "all", rule: null })}
                className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline sm:min-h-0"
              >
                Clear filters
              </button>
            </>
          ) : null}
        </p>
        {list.length ? (
          <ul className="flex flex-col gap-1">
            {visible.map((a) => (
              <AlertRow key={a.id} alert={a} href={alertHref(a.id)} selected={a.id === selectedId} />
            ))}
          </ul>
        ) : (
          <p className="mx-2 my-3 rounded-[10px] border border-dashed border-line-strong px-3 py-6 text-center text-[14px] text-ink-3">
            No alerts match these filters.
          </p>
        )}
        {list.length > limit ? (
          <button
            type="button"
            onClick={() => setLimit((l) => l + PAGE)}
            className={cn(
              "mx-2 mt-2 inline-flex min-h-11 w-[calc(100%-1rem)] items-center justify-center rounded-[8px] border border-line-strong bg-panel-2 text-[14px] font-semibold text-ink hover:bg-panel-3",
            )}
          >
            Show {Math.min(PAGE, list.length - limit)} more
          </button>
        ) : null}
      </div>
    </section>
  );
}
