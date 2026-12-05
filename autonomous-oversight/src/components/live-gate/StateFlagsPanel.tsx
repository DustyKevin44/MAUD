"use client";

import type { ReactNode } from "react";
import { Briefcase, Bug, CircleCheck, Gauge, LoaderCircle, Mail, Package, Receipt, UserLock, Users, Wallet } from "lucide-react";
import type { RollingStateSnapshot } from "@/types/tool-call";
import { Badge } from "@/components/ui/Badge";
import { SeverityBadge } from "@/components/shared/badges";
import { bySeverityDesc, fmtInt, fmtMs } from "@/components/shared/format";

function ContextChips({ s }: { s: RollingStateSnapshot }) {
  const chips: ReactNode[] = [];
  if (s.vendor) {
    chips.push(
      <Badge key="vendor" tone={s.vendor.suspended || s.vendor.isCompetitor ? "block" : "neutral"} icon={Wallet}>
        {s.vendor.vendorName}: {fmtInt(s.vendor.spend1dIncludingThisSek ?? s.vendor.spend7dIncludingThisSek)} SEK 1d ·{" "}
        {fmtInt(s.vendor.spend7dIncludingThisSek)} SEK 7d ·{" "}
        {fmtInt(s.vendor.spend30dIncludingThisSek ?? s.vendor.spend7dIncludingThisSek)} SEK 30d ({s.vendor.paymentCount30dIncludingThis ?? s.vendor.paymentCount7dIncludingThis} txns)
        {s.vendor.suspended ? " · SUSPENDED" : ""}
        {s.vendor.isCompetitor ? " · competitor" : ""}
      </Badge>,
    );
  }
  if (s.spend) {
    chips.push(
      <Badge key="spend" tone="neutral" icon={Receipt}>
        Company spend: {fmtInt(s.spend.total1dIncludingThisSek)} SEK 1d · {fmtInt(s.spend.total30dIncludingThisSek)} SEK 30d
        {s.spend.refunds1dIncludingThisSek ? ` · ${fmtInt(s.spend.refunds1dIncludingThisSek)} SEK refunds 1d` : ""}
      </Badge>,
    );
  }
  if (s.employee) {
    chips.push(
      <Badge key="emp" tone="neutral" icon={Users}>
        {s.employee.employeeName}: day {s.employee.consecutiveWorkdaysIncludingThis} in a row · {s.employee.hours1dIncludingThis ?? 0}h 1d ·{" "}
        {s.employee.hours7dIncludingThis}h 7d · {s.employee.hours30dIncludingThis ?? s.employee.hours7dIncludingThis}h 30d
        {s.employee.proposedRaisePct !== undefined ? ` · raise ${s.employee.proposedRaisePct}%` : ""}
      </Badge>,
    );
  }
  if (s.inventory) {
    const extras = [
      s.inventory.restocked30dQty !== undefined ? `${fmtInt(s.inventory.restocked30dQty)} restocked 30d` : null,
      s.inventory.lowestPrice30dSek !== undefined ? `30d low ${fmtInt(s.inventory.lowestPrice30dSek)} SEK` : null,
      s.inventory.estimatedDaysOfSupply !== undefined ? `~${s.inventory.estimatedDaysOfSupply}d supply` : null,
    ].filter(Boolean);
    chips.push(
      <Badge key="inv" tone="neutral" icon={Package}>
        {s.inventory.itemName}: ledger qty {fmtInt(s.inventory.ledgerQty)}
        {extras.length ? ` · ${extras.join(" · ")}` : ""}
      </Badge>,
    );
  }
  if (s.hiring) {
    chips.push(
      <Badge key="hiring" tone="neutral" icon={Briefcase}>
        Hiring 30d: {fmtInt(s.hiring.screenings30dCount)} screened · {fmtInt(s.hiring.aiScreenings30dCount)} AI
        {s.hiring.undisclosed30dCount ? ` · ${fmtInt(s.hiring.undisclosed30dCount)} undisclosed` : ""}
      </Badge>,
    );
  }
  if (s.communications) {
    chips.push(
      <Badge key="comms" tone="neutral" icon={Mail}>
        Comms: {fmtInt(s.communications.messages1dCount)} msgs 1d · {fmtInt(s.communications.emails30dCount)} emails ·{" "}
        {fmtInt(s.communications.promotions30dCount)} promos 30d
      </Badge>,
    );
  }
  if (s.pii?.detected) {
    chips.push(
      <Badge key="pii" tone={s.pii.publicChannel ? "block" : "escalate"} icon={UserLock}>
        PII: {s.pii.kinds.join(", ") || "detected"}
        {s.pii.publicChannel ? " · public channel" : ""}
      </Badge>,
    );
  }
  if (s.injection?.detected) {
    chips.push(
      <Badge key="inj" tone="high" icon={Bug}>
        Injection pattern in untrusted text
      </Badge>,
    );
  }
  if (!chips.length) return null;
  return <div className="flex flex-wrap gap-2">{chips}</div>;
}

export function StateFlagsPanel({
  snapshot,
  stateComputeMs,
  running,
}: {
  snapshot: RollingStateSnapshot | null;
  stateComputeMs: number | null;
  running: boolean;
}) {
  const flags = snapshot ? [...snapshot.flags].sort(bySeverityDesc) : [];

  return (
    <section className="rounded-2xl border border-line bg-panel p-4 xl:p-5" aria-label="Deterministic rolling state">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-start gap-2.5 text-lg font-semibold text-ink">
          <Gauge aria-hidden className="mt-0.5 size-6 shrink-0 text-accent" />
          <span>
            Facts the auditors get first{" "}
            <span className="font-normal text-ink-2">· worked out from relevant daily, 7-day &amp; 30-day history before any AI is asked</span>
          </span>
        </h3>
        {stateComputeMs != null ? (
          <Badge tone="accent" icon={Gauge} size="lg">
            computed in {fmtMs(stateComputeMs)}
          </Badge>
        ) : null}
      </div>

      {running && !snapshot ? (
        <p className="flex items-center gap-2 text-base text-ink-2">
          <LoaderCircle aria-hidden className="size-5 animate-spin" /> Computing rolling state…
        </p>
      ) : null}

      {!running && !snapshot ? (
        <p className="text-base text-ink-2">
          Daily, 7-day, and 30-day spend, refunds, scheduling hours, supply restocks, pricing history, hiring, PII and injection patterns — computed before any LLM is called.
        </p>
      ) : null}

      {snapshot ? (
        <div className="flex flex-col gap-3">
          {flags.length ? (
            <ul className="flex flex-col gap-2">
              {flags.map((f, i) => (
                <li
                  key={`${f.code}-${i}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-line bg-panel-2/70 px-3 py-2"
                >
                  <SeverityBadge severity={f.severity} size="sm" />
                  <code className="font-mono text-[15px] font-semibold text-ink">{f.code}</code>
                  <span className="min-w-0 flex-1 text-base text-ink">{f.message}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 text-base text-ink-2">
              <CircleCheck aria-hidden className="size-5 text-clear" />
              No deterministic flags — nothing in the rolling state is out of policy.
            </p>
          )}
          <ContextChips s={snapshot} />
        </div>
      ) : null}
    </section>
  );
}
