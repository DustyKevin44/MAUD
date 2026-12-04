import { ArrowRight, CalendarDays, Hand, Layers } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import { fmtInt, fmtPct100 } from "@/components/shared/format";

/**
 * Human reading funnel: raw events -> digest cards -> escalated cards.
 * Magnitudes differ by ~100x, so the form is numbers (stat blocks), not proportional bars.
 * The reduction % is this view's single hero figure.
 */
export function ReadingFunnel({ data }: { data: DashboardData }) {
  const ev = data.eval;
  const raw = ev?.totalRawEvents ?? data.workspace.events.length;
  const digests = ev?.digestCount ?? data.digests.length;
  const escalated = ev?.escalatedCardCount ?? data.audit.fastAlerts.length + data.audit.slowAlerts.length;
  // A generated-but-not-yet-audited workspace has 0 digests and 0 alerts: that is "pending", not "100% less to read".
  const audited = !!ev || data.digests.length > 0 || data.audit.stats.eventsAudited > 0;
  const reduction = audited && raw > 0 ? (1 - escalated / raw) * 100 : null;

  const stages = [
    { icon: Layers, label: "Raw tool-call events", value: raw, note: "what a human would have to read today" },
    { icon: CalendarDays, label: "Daily digest cards", value: digests, note: "KRONE claims, pointer-linked" },
    { icon: Hand, label: "Escalated cards", value: escalated, note: "what actually needs a human" },
  ];

  return (
    <section
      aria-label="Human reading funnel"
      className="rounded-2xl border border-line bg-gradient-to-br from-panel to-[#131c30] p-5 xl:p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 className="text-xl font-semibold text-ink">Human reading funnel</h2>
          <p className="mt-1 text-base text-ink-2">
            {ev ? "From the eval run" : "Derived from workspace, digests and alerts"} · {data.workspace.meta.days} simulated days
          </p>
        </div>
        <div className="text-right">
          <div className="text-6xl font-bold tracking-tight text-ink xl:text-7xl">{reduction == null ? "—" : fmtPct100(reduction, 1)}</div>
          <div className="text-lg font-medium text-ink-2">
            {reduction == null ? "pending the audit run" : "less for a human to read"}
          </div>
        </div>
      </div>

      <ol className="mt-5 grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr_auto_1fr]">
        {stages.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.label} className="contents">
              {i > 0 ? (
                <span aria-hidden className="hidden items-center justify-center lg:flex">
                  <ArrowRight className="size-8 text-ink-3" />
                </span>
              ) : null}
              <div className="rounded-xl border border-line bg-panel-2/70 p-4">
                <div className="flex items-center gap-2 text-base font-medium text-ink-2">
                  <Icon aria-hidden className="size-5 text-sky-300" />
                  {s.label}
                </div>
                <div className="mt-1 text-4xl font-semibold tracking-tight text-ink">{fmtInt(s.value)}</div>
                <div className="text-[15px] text-ink-2">{s.note}</div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
