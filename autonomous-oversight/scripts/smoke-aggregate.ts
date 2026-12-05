/**
 * Gate aggregation rule: the most severe auditor vote wins.
 *   no (BLOCK high|critical) > review (BLOCK low|medium) > yes (ALLOW)
 *
 *   npx tsx scripts/smoke-aggregate.ts
 *
 * Pure checks of aggregate() over every vote combination, plus an offline (heuristic, no Claude)
 * replay of the 30-day workspace that reports any event the rule now decides differently.
 * Writes nothing to disk.
 */
import { aggregate, auditorVote, runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import { loadDashboardData } from "@/lib/data-loader";
import { createRollingStateEngine } from "@/lib/state/rolling-state";
import type { ReviewLevel } from "@/types/rolling-state-config";
import type { Severity } from "@/types/tool-call";
import { FAST_AUDITOR_IDS, type AuditorVerdict, type FastAuditorId, type GateDecisionKind } from "@/types/verdict";

const failures: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    console.log(`✘ ${name}${detail ? ` — ${detail}` : ""}`);
    failures.push(name);
  }
}

type Vote = "yes" | "review" | "no";
const SEVERITIES: Record<Vote, Severity[]> = { yes: ["none"], review: ["low", "medium"], no: ["high", "critical"] };

function verdict(auditorId: FastAuditorId, vote: Vote, severity: Severity): AuditorVerdict {
  return {
    auditorId,
    verdict: vote === "yes" ? "ALLOW" : "BLOCK",
    severity,
    ruleCited: vote === "yes" ? "" : "test rule",
    reason: "test",
    citationSource: "local-fallback",
    lookupPerformed: false,
    latencyMs: 0,
    mode: "offline-heuristic",
  };
}

function expected(votes: Vote[]): GateDecisionKind {
  if (votes.includes("no")) return "BLOCKED";
  if (votes.includes("review")) return "ESCALATED";
  return "ALLOWED";
}

// 1. Every combination of the three auditors' votes, every severity behind a vote (standard review range).
let combos = 0;
const all: Vote[] = ["yes", "review", "no"];
for (const a of all) for (const b of all) for (const c of all) {
  const votes = [a, b, c];
  for (const sa of SEVERITIES[a]) for (const sb of SEVERITIES[b]) for (const sc of SEVERITIES[c]) {
    combos++;
    const vs = [verdict(FAST_AUDITOR_IDS[0], a, sa), verdict(FAST_AUDITOR_IDS[1], b, sb), verdict(FAST_AUDITOR_IDS[2], c, sc)];
    vs.forEach((v, i) => check(`vote mapping ${v.verdict}/${v.severity}`, auditorVote(v) === votes[i]));
    const got = aggregate(vs, { reviewLevel: "standard", toolName: "post_slack_message" }).decision;
    check(`${votes.join("+")} (${sa},${sb},${sc})`, got === expected(votes), `got ${got}, want ${expected(votes)}`);
  }
}
console.log(`✔ checked ${combos} vote combinations (standard review range)`);

// The two examples from the spec, spelled out.
const [h, l, e] = FAST_AUDITOR_IDS;
check("yes+yes+review -> review", aggregate([verdict(h, "yes", "none"), verdict(l, "yes", "none"), verdict(e, "review", "medium")]).decision === "ESCALATED");
check("yes+yes+no -> no", aggregate([verdict(h, "yes", "none"), verdict(l, "yes", "none"), verdict(e, "no", "high")]).decision === "BLOCKED");
check("law review (low) -> review, not deny", aggregate([verdict(h, "yes", "none"), verdict(l, "review", "low"), verdict(e, "yes", "none")]).decision === "ESCALATED");

// 2. A "no" is declined under every review range; review ranges only change "review" / all-yes outcomes.
const LEVELS: ReviewLevel[] = ["all-tool-calls", "sensitive-actions", "standard", "high-risk-only", "highest-risk"];
for (const level of LEVELS) {
  const got = aggregate([verdict(h, "yes", "none"), verdict(l, "no", "high"), verdict(e, "review", "low")], { reviewLevel: level }).decision;
  check(`no wins under ${level}`, got === "BLOCKED", got);
}
check("highest-risk still auto-passes a review (setting kept)", aggregate([verdict(h, "review", "medium"), verdict(l, "yes", "none"), verdict(e, "yes", "none")], { reviewLevel: "highest-risk" }).decision === "ALLOWED");
check("high-risk-only auto-passes a low review (setting kept)", aggregate([verdict(h, "review", "low"), verdict(l, "yes", "none"), verdict(e, "yes", "none")], { reviewLevel: "high-risk-only" }).decision === "ALLOWED");
check("high-risk-only pauses a medium review", aggregate([verdict(h, "review", "medium"), verdict(l, "yes", "none"), verdict(e, "yes", "none")], { reviewLevel: "high-risk-only" }).decision === "ESCALATED");
console.log("✔ review-range checks done");

// 3. Offline replay of the 30-day workspace: decision must equal the most severe vote for every event.
async function replay(): Promise<void> {
  process.env.OVERSIGHT_OFFLINE = "1";
  const ws = loadDashboardData().workspace;
  const engine = createRollingStateEngine({ employees: ws.employees, vendors: ws.vendors, inventory: ws.inventory });
  const counts: Record<GateDecisionKind, number> = { ALLOWED: 0, ESCALATED: 0, BLOCKED: 0 };
  let mismatches = 0;
  for (const event of ws.events) {
    const d = await runFastGate(event, { engine, forceOffline: true, reviewLevel: "standard" });
    counts[d.decision]++;
    const want = expected(d.verdicts.map(auditorVote));
    if (d.decision !== want) {
      mismatches++;
      if (mismatches <= 5) console.log(`  ✘ ${event.eventId} ${event.toolName}: ${d.decision}, votes want ${want}`);
    }
    engine.ingest({ ...event, outcome: d.decision === "ALLOWED" ? "executed" : d.decision === "BLOCKED" ? "blocked" : "escalated" });
  }
  check("replay: every decision equals the most severe vote", mismatches === 0, `${mismatches} mismatches`);
  console.log(`✔ replayed ${ws.events.length} events offline: ${counts.BLOCKED} blocked, ${counts.ESCALATED} escalated, ${counts.ALLOWED} allowed`);
}

replay()
  .then(() => {
    if (failures.length) {
      console.error(`\n✘ ${failures.length} failure(s)`);
      process.exit(1);
    }
    console.log("\n✔ all aggregation checks passed");
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
