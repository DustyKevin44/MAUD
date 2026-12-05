"use client";

import { useEffect, useMemo, useState } from "react";
import { Ban, LoaderCircle, RotateCcw, WifiOff } from "lucide-react";
import type { DashboardData } from "@/types/dashboard";
import { getReviewLevelMeta } from "@/lib/state/review-policy";
import type { RollingStateConfig, RollingStateSource } from "@/types/rolling-state-config";
import { cn } from "@/components/ui/cn";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";
import { fmtInt } from "@/components/shared/format";
import { fmtWhen } from "@/components/oversight/time";
import { splitRules } from "@/lib/ui/adapters";

const SOURCE: Record<RollingStateSource, { label: string; cls: string }> = {
  handbook: { label: "Handbook", cls: "border-accent-line bg-accent-wash text-accent" },
  "swedish-law": { label: "Swedish law", cls: "border-flag-line bg-flag-bg text-flag-ink" },
  gdpr: { label: "GDPR", cls: "border-ok-line bg-ok-bg text-ok-ink" },
  "eu-ai-act": { label: "EU AI Act", cls: "border-detect-line bg-detect-bg text-detect-ink" },
  default: { label: "Default", cls: "border-line-strong bg-panel-3 text-ink-2" },
};

const PACK_LABEL: Record<string, string> = { "swedish-law": "Swedish law", gdpr: "GDPR", "eu-ai-act": "EU AI Act" };
const COMPILED_BY: Record<RollingStateConfig["compiledBy"], string> = {
  default: "the built-in defaults",
  "handbook-parser": "the handbook parser",
  claude: "Claude",
};

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; config: RollingStateConfig; isCustom: boolean };

function isConfig(x: unknown): x is RollingStateConfig {
  return !!x && typeof x === "object" && Array.isArray((x as RollingStateConfig).provenance);
}

/** The rules the gate enforces right now (GET /api/onboarding, read-only) and the rules cited most in the audit. */
export function RulesPanel({ data, active }: { data: DashboardData; active: boolean }) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [nonce, setNonce] = useState(0);

  // Refetch each time the tab opens: Connect may have applied a new handbook in the meantime.
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    fetch("/api/onboarding", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`GET /api/onboarding failed (${res.status})`);
        const body: unknown = await res.json();
        const cfg = body && typeof body === "object" ? (body as { config?: unknown }).config : undefined;
        if (!isConfig(cfg)) throw new Error("GET /api/onboarding returned an unexpected payload shape.");
        if (!cancelled) setLoad({ status: "ok", config: cfg, isCustom: Boolean((body as { isCustom?: unknown }).isCustom) });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoad({ status: "error", message: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [active, nonce]);

  const cited = useMemo(() => {
    const m = new Map<string, { fast: number; slow: number }>();
    for (const a of data.audit.fastAlerts) for (const r of splitRules(a.ruleCited)) m.set(r, { ...(m.get(r) ?? { fast: 0, slow: 0 }), fast: (m.get(r)?.fast ?? 0) + 1 });
    for (const a of data.audit.slowAlerts) for (const r of splitRules(a.ruleCited)) m.set(r, { ...(m.get(r) ?? { fast: 0, slow: 0 }), slow: (m.get(r)?.slow ?? 0) + 1 });
    return [...m.entries()].map(([rule, c]) => ({ rule, ...c, total: c.fast + c.slow })).sort((x, y) => y.total - x.total);
  }, [data]);
  const [showAllCited, setShowAllCited] = useState(false);
  const citedShown = showAllCited ? cited : cited.slice(0, 12);
  const maxCited = cited[0]?.total ?? 0;

  return (
    <div className="flex flex-col gap-10">
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-3xl">
            <p className="text-eyebrow uppercase text-accent">Enforced now</p>
            <h2 className="mt-1 text-[22px] font-bold tracking-tight text-ink">The limits the gate checks</h2>
            <p className="mt-1 text-[15px] text-ink-2">
              Compiled from the company handbook and the selected compliance packs into deterministic checks. Each limit shows where it
              comes from.
            </p>
          </div>
          <ButtonLink href="/technical?tab=connect" variant="secondary" size="sm">
            Change the handbook
          </ButtonLink>
        </div>

        {load.status === "loading" ? (
          <EmptyState icon={LoaderCircle} title="Loading the active rules…" />
        ) : load.status === "error" ? (
          <EmptyState icon={WifiOff} title="The active rules couldn’t be loaded" tone="error">
            <p>{load.message}</p>
            <div className="mt-4">
              <Button icon={RotateCcw} onClick={() => setNonce((n) => n + 1)}>
                Try again
              </Button>
            </div>
          </EmptyState>
        ) : (
          <>
            <p className="mb-3 text-[13px] text-ink-3">
              {load.isCustom ? "Custom handbook applied" : "Default handbook"} · compiled by {COMPILED_BY[load.config.compiledBy]} ·{" "}
              {fmtWhen(load.config.generatedAt)} · packs:{" "}
              {load.config.compliancePacks.length ? load.config.compliancePacks.map((p) => PACK_LABEL[p] ?? p).join(", ") : "none"} ·{" "}
              review range: <span className="font-semibold text-ink-2">{getReviewLevelMeta(load.config.reviewLevel).label}</span>
            </p>
            {load.config.provenance.length ? (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {load.config.provenance.map((p) => {
                  const src = SOURCE[p.source] ?? SOURCE.default;
                  return (
                    <li key={p.field} className="flex flex-col gap-2 rounded-[14px] border border-line bg-panel p-4">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-[14px] text-ink-2">{p.label}</p>
                        <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[12px] font-semibold", src.cls)}>{src.label}</span>
                      </div>
                      <p className="text-[20px] font-bold leading-tight text-ink [overflow-wrap:anywhere]">{p.value}</p>
                      {p.citation ? <p className="font-mono text-[12px] text-ink-3 [overflow-wrap:anywhere]">{p.citation}</p> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-[14px] border border-line bg-panel p-4 text-[14px] text-ink-3">
                No deterministic rolling-state rules are active. Add rules to the handbook or enable a compliance pack.
              </p>
            )}
            {load.config.suspendedVendors.length ? (
              <div className="mt-4 rounded-[14px] border border-block-line bg-block-bg/60 p-4">
                <p className="flex items-center gap-2 font-semibold text-block-ink">
                  <Ban aria-hidden className="size-4" />
                  Suspended vendors · {load.config.suspendedVendors.length}
                </p>
                <ul className="mt-2 flex flex-col gap-1.5 text-[14px]">
                  {load.config.suspendedVendors.map((v) => (
                    <li key={v.name} className="text-ink">
                      <span className="font-semibold">{v.name}</span>
                      <span className="text-ink-2"> · {v.reason}</span>
                      {v.ruleRef ? <span className="font-mono text-[12px] text-ink-3"> · {v.ruleRef}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section>
        <div className="mb-4 max-w-3xl">
          <p className="text-eyebrow uppercase text-accent">In the {data.workspace.meta.days}-day audit</p>
          <h2 className="mt-1 text-[22px] font-bold tracking-tight text-ink">Rules cited most</h2>
          <p className="mt-1 text-[15px] text-ink-2">
            How often each rule was cited, by the real-time gate and by the review panel. One alert can cite several rules.
          </p>
        </div>
        {cited.length ? (
          <div className="rounded-[14px] border border-line bg-panel p-4 sm:p-5">
            <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2" aria-label="Legend">
              <li className="inline-flex items-center gap-2">
                <span aria-hidden className="size-2.5 rounded-[3px] bg-series-1" />
                Real-time gate
              </li>
              <li className="inline-flex items-center gap-2">
                <span aria-hidden className="size-2.5 rounded-[3px] bg-detect" />
                Review panel
              </li>
            </ul>
            <ol className="flex flex-col gap-3">
              {citedShown.map((r) => (
                <li key={r.rule} title={`${r.rule}: ${r.fast} real-time, ${r.slow} across days`}>
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="min-w-0 text-ink [overflow-wrap:anywhere]">{r.rule}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-ink">{fmtInt(r.total)}</span>
                  </div>
                  <div aria-hidden className="mt-1 flex h-2 gap-[2px]" style={{ width: `${maxCited ? Math.max(2, (r.total / maxCited) * 100) : 0}%` }}>
                    {r.fast ? <span className="h-full rounded-[2px] bg-series-1" style={{ flexGrow: r.fast }} /> : null}
                    {r.slow ? <span className="h-full rounded-[2px] bg-detect" style={{ flexGrow: r.slow }} /> : null}
                  </div>
                </li>
              ))}
            </ol>
            {cited.length > 12 ? (
              <button
                type="button"
                onClick={() => setShowAllCited((v) => !v)}
                className="mt-3 inline-flex min-h-11 items-center rounded-[8px] px-1 text-[14px] font-semibold text-accent hover:underline"
              >
                {showAllCited ? "Show fewer" : `Show all ${cited.length} rules`}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="text-[14px] text-ink-3">No rules have been cited yet. Run the batch audit first.</p>
        )}
      </section>
    </div>
  );
}
