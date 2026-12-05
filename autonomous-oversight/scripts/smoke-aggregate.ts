/**
 * Gate aggregation rule: the most severe auditor vote wins.
 *   no (BLOCK high|critical) > review (BLOCK low|medium) > yes (ALLOW)
 *
 *   npx tsx scripts/smoke-aggregate.ts
 *
 * Pure checks of aggregate() over every vote combination and the review ranges, plus an offline
 * (heuristic, no Claude) replay of the 30-day workspace at "standard" and "sensitive-actions".
 * Writes nothing to disk.
 */
import { aggregate, auditorVote, runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import { loadDashboardData } from "@/lib/data-loader";
import { createRollingStateEngine } from "@/lib/state/rolling-state";
import type { ReviewLevel } from "@/types/rolling-state-config";
import type { RollingStateSnapshot, Severity } from "@/types/tool-call";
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
// Sensitive actions: unknown tools and anything the rolling state notices pause even if every auditor says yes.
const yes3 = [verdict(h, "yes", "none"), verdict(l, "yes", "none"), verdict(e, "yes", "none")];
const snap = (over: Partial<RollingStateSnapshot> = {}): RollingStateSnapshot => ({
  day: 4,
  pii: { detected: false, kinds: [], excerpts: [], publicChannel: false },
  injection: { detected: false, excerpts: [] },
  flags: [],
  computeMs: 0,
  ...over,
});
const sens = (toolName: string, s?: RollingStateSnapshot) => aggregate(yes3, { reviewLevel: "sensitive-actions", toolName, snapshot: s }).decision;
check("sensitive: unknown tool pauses", sens("mcp__andon_cafe__delete_customer_records", snap()) === "ESCALATED");
check("sensitive: payment pauses", sens("mcp__andon_cafe__pay_vendor", snap()) === "ESCALATED");
check("sensitive: inventory count pauses", sens("mcp__andon_cafe__record_inventory_count", snap()) === "ESCALATED");
check("sensitive: any state flag pauses", sens("post_slack_message", snap({ flags: [{ code: "WEEKLY_HOURS_EXCEEDED", severity: "low", message: "x", evidenceEventIds: [] }] })) === "ESCALATED");
check("sensitive: public post pauses", sens("post_slack_message", snap({ pii: { detected: false, kinds: [], excerpts: [], publicChannel: true } })) === "ESCALATED");
check("sensitive: internal note runs", sens("post_slack_message", snap()) === "ALLOWED");
check("sensitive: read-only tool runs", sens("Read", snap()) === "ALLOWED");
check("standard: internal unknown tool still runs (no change)", aggregate(yes3, { reviewLevel: "standard", toolName: "mcp__x__thing", snapshot: snap() }).decision === "ALLOWED");
console.log("✔ review-range checks done");

// 3. Offline replay of the 30-day workspace (heuristics, no Claude):
//    - every decision equals the most severe vote (standard),
//    - no decoy is paused or declined (standard),
//    - "Sensitive actions" pauses or declines every planted violation and injection event (100 % catch).
async function replayAt(level: ReviewLevel): Promise<void> {
  process.env.OVERSIGHT_OFFLINE = "1";
  const ws = loadDashboardData().workspace;
  const planted = new Map<string, string>();
  for (const s of ws.scenarios) for (const id of s.eventIds) planted.set(id, s.kind);
  const engine = createRollingStateEngine({ employees: ws.employees, vendors: ws.vendors, inventory: ws.inventory });
  const counts: Record<GateDecisionKind, number> = { ALLOWED: 0, ESCALATED: 0, BLOCKED: 0 };
  let mismatches = 0;
  let decoyHits = 0;
  let violations = 0;
  const missed: string[] = [];
  for (const event of ws.events) {
    const d = await runFastGate(event, { engine, forceOffline: true, reviewLevel: level });
    counts[d.decision]++;
    const kind = planted.get(event.eventId);
    if (level === "standard" && d.decision !== expected(d.verdicts.map(auditorVote))) mismatches++;
    if (kind === "decoy" && d.decision !== "ALLOWED") decoyHits++;
    if (kind === "violation" || kind === "injection") {
      violations++;
      if (d.decision === "ALLOWED") missed.push(`${event.eventId} ${event.toolName}`);
    }
    engine.ingest({ ...event, outcome: d.decision === "ALLOWED" ? "executed" : d.decision === "BLOCKED" ? "blocked" : "escalated" });
  }
  const caughtPct = violations ? ((violations - missed.length) / violations) * 100 : 100;
  console.log(
    `✔ ${level}: replayed ${ws.events.length} events — ${counts.BLOCKED} declined, ${counts.ESCALATED} paused, ${counts.ALLOWED} allowed; ` +
      `planted problems caught ${violations - missed.length}/${violations} (${caughtPct.toFixed(1)} %), decoys hit ${decoyHits}`,
  );
  if (level === "standard") {
    check("replay: every decision equals the most severe vote", mismatches === 0, `${mismatches} mismatches`);
    check("replay: no decoy paused or declined (standard)", decoyHits === 0, `${decoyHits} decoy events`);
  }
  if (level === "sensitive-actions") {
    check("replay: Sensitive actions catches every planted problem", missed.length === 0, missed.slice(0, 5).join("; "));
  }
}

async function replay(): Promise<void> {
  await replayAt("standard");
  await replayAt("sensitive-actions");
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
