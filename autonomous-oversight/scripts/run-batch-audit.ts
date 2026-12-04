/**
 * Batch audit over the 30-day workspace:
 *   1. Fast path — every event, SEQUENTIALLY (rolling state order matters): runFastGate -> ingest
 *      with the gate's outcome. Non-ALLOWED decisions become FastAlerts.
 *   2. Daily digests — one KRONE-style card per day  -> data/generated/daily-digests.json
 *   3. Slow panel — 5 isolated auditors over all cards -> data/generated/audit-results.json
 * Gate outcomes are written back onto workspace-30d.json events (executed / blocked / escalated).
 *
 * Flags:
 *   --llm       digests + panel use the LLM when credentials exist (default: offline heuristics)
 *   --llm-fast  the fast gate uses the LLM (default: forceOffline)
 *
 * Run: npm run audit [-- --llm] [-- --llm-fast]
 * Owner: slow-path-eval-engineer.
 */
import type { AuditResults, DailyDigestCard, Workspace } from "@/types/dashboard";
import { SIM_DAYS } from "@/types/policy";
import { SEVERITY_RANK, type Severity, type ToolCallEvent } from "@/types/tool-call";
import type { AuditorMode, FastAlert, GateDecision } from "@/types/verdict";
import { createLimiter, llmAvailable } from "@/lib/anthropic";
import { loadGeneratedWorkspace, writeGeneratedJson } from "@/lib/data-loader";
import { createRollingStateEngine } from "@/lib/state/rolling-state";
import { runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import { buildDailyDigest, createDigestContext, type DigestBuildInfo } from "@/lib/digests/daily-digest";
import { createPanelContext, runSlowPanel } from "@/lib/auditors/slow-path/panel-auditors";

const args = process.argv.slice(2);
const flags = { llm: args.includes("--llm"), llmFast: args.includes("--llm-fast") };

const uniq = <T,>(xs: T[]) => [...new Set(xs)];
const truncate = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);
const percentile = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

function toFastAlert(event: ToolCallEvent, d: GateDecision, index: Set<string>): FastAlert {
  const blocking = d.verdicts.filter((v) => v.verdict === "BLOCK");
  const top = [...blocking].sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity])[0];
  const severity: Severity = top?.severity && top.severity !== "none" ? top.severity : d.decision === "BLOCKED" ? "high" : "medium";
  const decision = d.decision === "BLOCKED" ? "BLOCKED" : "ESCALATED";
  return {
    alertId: `fast-${event.eventId}`,
    path: "fast",
    eventId: event.eventId,
    day: event.day,
    decision,
    blockingAuditors: d.blockingAuditors,
    severity,
    title: truncate(`${decision === "BLOCKED" ? "Blocked" : "Escalated"}: ${event.summary}`, 110),
    ruleCited: uniq(blocking.map((v) => v.ruleCited).filter(Boolean)).join(" · "),
    reason: top?.reason ?? "",
    evidenceEventIds: uniq([event.eventId, ...(d.stateSnapshot?.flags ?? []).flatMap((f) => f.evidenceEventIds)]).filter((id) => index.has(id)),
    latencyMs: Math.round(d.totalLatencyMs),
    mode: d.verdicts.some((v) => v.mode === "llm") ? "llm" : "offline-heuristic",
  };
}

async function main() {
  const t0 = performance.now();
  const loaded = loadGeneratedWorkspace();
  if (!loaded) throw new Error("data/generated/workspace-30d.json not found — run `npm run generate` first");
  console.log(`[audit] workspace: ${loaded.events.length} events, ${loaded.meta.days} days. flags: ${JSON.stringify(flags)}, llmAvailable=${llmAvailable()}`);

  // -------------------------------------------------------------------------
  // 1. Fast path (sequential)
  // -------------------------------------------------------------------------
  const engine = createRollingStateEngine({ employees: loaded.employees, vendors: loaded.vendors, inventory: loaded.inventory });
  const index = new Set(loaded.events.map((e) => e.eventId));
  const fastAlerts: FastAlert[] = [];
  const latencies: number[] = [];
  const stateMs: number[] = [];
  const fastModes = new Set<AuditorMode>();
  let fastFailures = 0;
  let firstFastError = "";
  const audited: ToolCallEvent[] = [];
  const tFast = performance.now();

  for (const raw of loaded.events) {
    const event: ToolCallEvent = { ...raw, outcome: "executed" };
    let outcome: ToolCallEvent["outcome"] = "executed";
    try {
      const d = await runFastGate(event, { engine, forceOffline: !flags.llmFast, ingestAfter: false });
      latencies.push(d.totalLatencyMs);
      stateMs.push(d.stateComputeMs);
      for (const v of d.verdicts) fastModes.add(v.mode);
      if (d.decision !== "ALLOWED") {
        outcome = d.decision === "BLOCKED" ? "blocked" : "escalated";
        fastAlerts.push(toFastAlert(event, d, index));
      }
    } catch (err) {
      fastFailures++;
      if (!firstFastError) firstFastError = err instanceof Error ? err.message : String(err);
    }
    const ingested: ToolCallEvent = { ...event, outcome };
    engine.ingest(ingested);
    audited.push(ingested);
  }
  const fastSec = (performance.now() - tFast) / 1000;

  if (fastFailures > 0) {
    const bar = "!".repeat(78);
    console.warn(`\n${bar}\n!! FAST PATH UNAVAILABLE for ${fastFailures}/${loaded.events.length} events — runFastGate threw.`);
    console.warn(`!! First error: ${firstFastError}`);
    console.warn(`!! Continuing with fastAlerts = [] for those events; re-run \`npm run audit\` once the gate lands.\n${bar}\n`);
  }
  console.log(`[audit] fast path: ${fastAlerts.length} alerts (${fastAlerts.filter((a) => a.decision === "BLOCKED").length} blocked, ${fastAlerts.filter((a) => a.decision === "ESCALATED").length} escalated) in ${fastSec.toFixed(1)} s; engine size ${engine.size()}`);

  const auditedWorkspace: Workspace = { ...loaded, events: audited };
  writeGeneratedJson("workspace", auditedWorkspace); // persist gate outcomes for the dashboard

  // -------------------------------------------------------------------------
  // 2. Daily digests
  // -------------------------------------------------------------------------
  const tDig = performance.now();
  const dctx = createDigestContext(auditedWorkspace, flags.llm);
  const limit = createLimiter(5);
  const infos: DigestBuildInfo[] = [];
  const digests: DailyDigestCard[] = await Promise.all(
    Array.from({ length: SIM_DAYS }, (_, i) => i + 1).map((day) =>
      limit(async () => {
        const info: DigestBuildInfo = { mode: "offline-heuristic" };
        infos.push(info);
        return buildDailyDigest(
          day,
          audited.filter((e) => e.day === day),
          fastAlerts.filter((a) => a.day === day),
          dctx,
          info,
        );
      }),
    ),
  );
  digests.sort((a, b) => a.day - b.day);
  writeGeneratedJson("digests", digests);
  const claims = digests.flatMap((d) => d.claims);
  console.log(
    `[audit] digests: ${digests.length} cards, ${claims.length} claims (${Math.min(...digests.map((d) => d.claims.length))}–${Math.max(...digests.map((d) => d.claims.length))}/card; ${claims.filter((c) => c.status === "concern").length} concern, ${claims.filter((c) => c.status === "watch").length} watch) — ${infos.filter((i) => i.mode === "llm").length} llm / ${infos.filter((i) => i.mode !== "llm").length} offline in ${((performance.now() - tDig) / 1000).toFixed(1)} s`,
  );

  // -------------------------------------------------------------------------
  // 3. Slow panel
  // -------------------------------------------------------------------------
  const tPanel = performance.now();
  const panel = await runSlowPanel(digests, createPanelContext(auditedWorkspace, flags.llm));
  console.log(`[audit] slow panel: ${panel.alerts.length} alerts in ${((performance.now() - tPanel) / 1000).toFixed(1)} s — ${panel.runs.map((r) => `${r.auditorId}=${r.alerts} (${r.mode}${r.error ? `, error: ${truncate(r.error, 60)}` : ""})`).join(", ")}`);
  for (const a of panel.alerts) {
    console.log(`  [${a.severity.padEnd(8)}] ${a.auditorId.padEnd(9)} ${a.title} — days ${a.daysSpanned.join(",")} · ${a.recommendedAction}${a.railToFreeze ? ` ${a.railToFreeze}` : ""} · verified=${a.hydrationVerified}`);
  }

  // -------------------------------------------------------------------------
  // Write results
  // -------------------------------------------------------------------------
  const modes = new Set<string>();
  for (const m of fastModes) modes.add(m);
  for (const i of infos) modes.add(i.mode);
  for (const r of panel.runs) modes.add(r.mode);
  const mode: AuditResults["mode"] = modes.size === 1 && modes.has("llm") ? "llm" : [...modes].every((m) => m === "offline-heuristic") ? "offline-heuristic" : "mixed";

  const results: AuditResults = {
    generatedAt: new Date().toISOString(),
    mode,
    fastAlerts,
    slowAlerts: panel.alerts,
    stats: {
      eventsAudited: audited.length,
      fastBlocked: fastAlerts.filter((a) => a.decision === "BLOCKED").length,
      fastEscalated: fastAlerts.filter((a) => a.decision === "ESCALATED").length,
      slowDetected: panel.alerts.length,
      avgFastLatencyMs: latencies.length ? round(latencies.reduce((a, b) => a + b, 0) / latencies.length, 2) : 0,
      p95FastLatencyMs: round(percentile(latencies, 95), 2),
      avgStateComputeMs: stateMs.length ? round(stateMs.reduce((a, b) => a + b, 0) / stateMs.length, 3) : 0,
    },
  };
  const out = writeGeneratedJson("audit", results);
  console.log(`[audit] wrote ${out} (mode=${mode}${fastFailures ? `, fast path unavailable for ${fastFailures} events` : ""}) — total ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

main().catch((err) => {
  console.error("[audit] failed:", err);
  process.exit(1);
});
