"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { fmtInt } from "@/components/shared/format";
import { useOptionalDashboardData } from "@/components/shared/DashboardDataProvider";
import { TestResults } from "@/components/oversight/TestResults";
import { buildProof } from "@/lib/ui/adapters";

/** "Tested before you trust it": the evaluation in plain counts. Hidden when there is no evaluation. */
export function HomeProof() {
  const ctx = useOptionalDashboardData();
  const data = ctx?.state.data ?? null;
  const ev = data ? (data.eval ?? data.simRuns?.[0]?.eval ?? null) : null;

  if (!ev) {
    if (ctx?.state.loading) return <div aria-hidden className="h-[26rem] animate-pulse rounded-[20px] border border-line bg-panel" />;
    return null;
  }
  const proof = buildProof(ev);
  return (
    <section aria-labelledby="proof-title" className="rounded-[20px] border border-line bg-panel p-5 sm:p-8">
      <div className="mb-6 max-w-2xl">
        <p className="text-eyebrow uppercase text-accent">Tested</p>
        <h2 id="proof-title" className="mt-2 text-[28px] font-bold leading-tight tracking-tight text-ink sm:text-[36px]">
          It catches what the others miss
        </h2>
        <p className="mt-2 text-[16px] text-ink-2">
          We hid rule breaks, harmless look-alikes and trick attempts in {fmtInt(proof.rawEvents)} actions of a simulated company, then
          compared three ways to watch AI agents.
        </p>
      </div>
      <TestResults
        proof={proof}
        footer={
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-3">
            <span>
              {proof.illustrative
                ? "Illustrative example data."
                : proof.heuristic
                  ? "Scored with the built-in rule checks, the same for all three."
                  : "Scored on the same actions for all three."}
            </span>
            <Link href="/technical?tab=evaluation" className="inline-flex min-h-11 items-center gap-0.5 font-semibold text-accent hover:underline">
              Full test results
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </p>
        }
      />
    </section>
  );
}
