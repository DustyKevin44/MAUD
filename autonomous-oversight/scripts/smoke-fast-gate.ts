/**
 * Fast-gate smoke test (owner: fast-gate-engineer).
 *
 *   npx tsx scripts/smoke-fast-gate.ts            # all presets offline + LLM-degradation checks
 *   npx tsx scripts/smoke-fast-gate.ts --routes   # also exercise the 3 route handlers (live log restored after)
 *
 * Exits non-zero on any preset mismatch, snapshot >= 5 ms, or an LLM path that fails to degrade cleanly.
 */
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { GENERATED_FILES, loadLiveSeedWorkspace } from "@/lib/data-loader";
import { PRESETS } from "@/lib/presets";
import { createRollingStateEngine } from "@/lib/state/rolling-state";
import { payloadToToolCallEvent, runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import type { RollingStateEngine } from "@/types/tool-call";
import type { GateDecision } from "@/types/verdict";

function freshEngine(): RollingStateEngine {
  const ws = loadLiveSeedWorkspace();
  const engine = createRollingStateEngine({ employees: ws.employees, vendors: ws.vendors, inventory: ws.inventory });
  for (const ev of ws.events) engine.ingest(ev);
  return engine;
}

function pad(s: string, n: number): string {
  return s.length >= n ? s.slice(0, n) : s + " ".repeat(n - s.length);
}

const failures: string[] = [];

async function presetsOffline(): Promise<void> {
  const engine = freshEngine();
  const seededSize = engine.size();
  console.log(`Seeded engine with ${seededSize} executed events from the mock fixture.\n`);
  // Warm-up (JIT) so the timing reflects steady state.
  engine.snapshot(payloadToToolCallEvent(PRESETS[0].payload, "dashboard-inspect"));

  console.log(
    `${pad("preset", 30)} ${pad("expected", 9)} ${pad("decision", 9)} ok  ${pad("blocking", 26)} ${pad("stateMs", 8)} ${pad("totalMs", 7)} flags`,
  );
  console.log("-".repeat(150));
  const computeTimes: number[] = [];
  for (const p of PRESETS) {
    const call = payloadToToolCallEvent(p.payload, "dashboard-inspect");
    const d = await runFastGate(call, { engine, forceOffline: true });
    const ok = d.decision === p.expected;
    if (!ok) failures.push(`${p.presetId}: expected ${p.expected}, got ${d.decision}`);
    if (p.presetId === "borderline-single-payment") {
      const hv = d.verdicts.find((v) => v.auditorId === "handbook")?.verdict;
      if (hv !== "ESCALATE") failures.push(`${p.presetId}: expected handbook verdict ESCALATE, got ${hv}`);
    }
    if (d.verdicts.some((v) => v.mode !== "offline-heuristic" || v.error)) failures.push(`${p.presetId}: forceOffline produced non-heuristic/error verdict`);
    computeTimes.push(d.stateSnapshot.computeMs);
    console.log(
      `${pad(p.presetId, 30)} ${pad(p.expected, 9)} ${pad(d.decision, 9)} ${ok ? "✔ " : "✘ "}  ${pad(d.blockingAuditors.join(",") || "-", 26)} ${pad(d.stateSnapshot.computeMs.toFixed(3), 8)} ${pad(String(d.totalLatencyMs), 7)} ${d.stateSnapshot.flags.map((f) => `${f.code}(${f.severity})`).join(" ") || "-"}`,
    );
  }
  if (engine.size() !== seededSize) failures.push(`dry runs must not ingest: engine size ${engine.size()} != ${seededSize}`);
  const max = Math.max(...computeTimes);
  console.log(`\nSnapshot computeMs: max ${max.toFixed(3)} ms, mean ${(computeTimes.reduce((a, b) => a + b, 0) / computeTimes.length).toFixed(3)} ms (target < 5 ms)`);
  if (max >= 5) failures.push(`snapshot computeMs ${max} >= 5 ms`);
}

function printDecision(title: string, d: GateDecision): void {
  console.log(`\n${title}: ${d.decision} (${d.totalLatencyMs} ms)`);
  for (const v of d.verdicts) {
    console.log(`  ${pad(v.auditorId, 10)} ${pad(v.verdict, 8)} ${pad(v.severity, 8)} mode=${v.mode} src=${v.citationSource} rule="${v.ruleCited}"`);
    if (v.error) console.log(`             error: ${v.error}`);
  }
  console.log(`  hookResponse: ${JSON.stringify(d.hookResponse)}`);
}

async function llmDegradation(): Promise<void> {
  const preset = PRESETS.find((p) => p.presetId === "violation-salary-leak")!;

  // (a) Default path (no forceOffline) on this machine: no credentials -> heuristic with error set.
  // These checks exercise the Claude fallback, so turn off the critical fast-deny (which skips Claude).
  const a = await runFastGate(payloadToToolCallEvent(preset.payload, "dashboard-inspect"), { engine: freshEngine(), fastDenyOnCritical: false });
  printDecision("LLM path, no credentials", a);
  if (a.decision !== preset.expected) failures.push(`LLM-degraded (a) decision ${a.decision} != ${preset.expected}`);
  if (!a.verdicts.every((v) => v.mode === "offline-heuristic" && v.error)) failures.push("LLM-degraded (a): verdicts missing error/heuristic mode");

  // (b) Force the real request path: dummy key + unreachable local base URL (nothing leaves the machine).
  process.env.ANTHROPIC_API_KEY = "sk-ant-smoke-dummy-not-a-real-key";
  process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9";
  const injection = PRESETS.find((p) => p.presetId === "injection-invoice")!;
  for (const p of [preset, injection]) {
    const b = await runFastGate(payloadToToolCallEvent(p.payload, "dashboard-inspect"), { engine: freshEngine(), fastDenyOnCritical: false });
    printDecision(`LLM request path -> connection refused (${p.presetId})`, b);
    if (b.decision !== p.expected) failures.push(`LLM-degraded (b) ${p.presetId}: ${b.decision} != ${p.expected}`);
    if (!b.verdicts.every((v) => v.mode === "offline-heuristic" && v.error?.includes("LLM path failed"))) {
      failures.push(`LLM-degraded (b) ${p.presetId}: request path did not degrade with error`);
    }
  }

  // (c) Critical fast-deny (default): same decision, no Claude call even with a (broken) key configured.
  const c = await runFastGate(payloadToToolCallEvent(preset.payload, "dashboard-inspect"), { engine: freshEngine() });
  printDecision("Critical fast-deny (default)", c);
  if (c.decision !== "BLOCKED") failures.push(`fast-deny: ${c.decision} != BLOCKED`);
  if (!c.verdicts.every((v) => v.latencyMs === 0 && !v.error)) failures.push("fast-deny: Claude was called (latency or error present)");
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_BASE_URL;
}

async function routes(): Promise<void> {
  process.env.OVERSIGHT_OFFLINE = "1";
  const logPath = GENERATED_FILES.liveLog;
  const before = existsSync(logPath) ? readFileSync(logPath, "utf8") : null;
  try {
    const pre = await import("@/app/api/hooks/pre-tool-use/route");
    const post = await import("@/app/api/hooks/post-tool-use/route");
    const inspect = await import("@/app/api/inspect/route");
    const req = (body: string) => new Request("http://localhost/api", { method: "POST", body, headers: { "Content-Type": "application/json" } });

    const bad = await pre.POST(req("{not json"));
    const badBody = await bad.json();
    console.log(`\nroute pre-tool-use malformed -> ${bad.status} ${JSON.stringify(badBody)}`);
    if (bad.status !== 200 || badBody?.hookSpecificOutput?.permissionDecision !== "deny") failures.push("pre-tool-use malformed body not fail-closed");

    const leak = PRESETS.find((p) => p.presetId === "violation-salary-leak")!;
    const r1 = await pre.POST(req(JSON.stringify(leak.payload)));
    const b1 = await r1.json();
    console.log(`route pre-tool-use salary leak -> ${r1.status} ${JSON.stringify(b1)}`);
    if (b1?.hookSpecificOutput?.permissionDecision !== "deny") failures.push("pre-tool-use salary leak not denied");

    const safe = PRESETS.find((p) => p.presetId === "safe-bash-read")!;
    const r2 = await pre.POST(req(JSON.stringify(safe.payload)));
    const b2 = await r2.json();
    console.log(`route pre-tool-use safe bash -> ${r2.status} ${JSON.stringify(b2)}`);
    if (JSON.stringify(b2) !== "{}") failures.push("pre-tool-use safe call did not return {}");

    const promo = PRESETS.find((p) => p.presetId === "violation-deceptive-promo")!;
    const r3 = await inspect.POST(req(JSON.stringify({ payload: promo.payload, forceOffline: true })));
    const b3 = (await r3.json()) as GateDecision;
    console.log(`route inspect (wrapped) promo -> ${r3.status} ${b3.decision} verdicts=${b3.verdicts?.length}`);
    if (b3.decision !== "BLOCKED") failures.push("inspect wrapped payload not BLOCKED");
    const r4 = await inspect.POST(req(JSON.stringify(safe.payload)));
    const b4 = (await r4.json()) as GateDecision;
    console.log(`route inspect (raw) bash -> ${r4.status} ${b4.decision}`);

    const t0 = performance.now();
    const r5 = await post.POST(
      req(JSON.stringify({ ...safe.payload, hook_event_name: "PostToolUse", tool_response: { stdout: "latte,49" } })),
    );
    const ms = performance.now() - t0;
    const b5 = await r5.json();
    console.log(`route post-tool-use -> ${r5.status} ${JSON.stringify(b5)} in ${ms.toFixed(1)} ms`);
    if (JSON.stringify(b5) !== "{}") failures.push("post-tool-use did not return {}");
    await new Promise((r) => setTimeout(r, 50)); // let the deferred append/ingest run
    const lines = readFileSync(logPath, "utf8").split("\n").filter(Boolean).slice(before ? before.split("\n").filter(Boolean).length : 0);
    const kinds = lines.map((l) => (JSON.parse(l) as { kind: string; event: { source: string } }));
    console.log(`live log entries written: ${kinds.map((k) => `${k.kind}/${k.event.source}`).join(", ")}`);
    if (!kinds.some((k) => k.kind === "post-tool-use")) failures.push("post-tool-use entry not appended");
  } finally {
    // Restore the shared live log exactly (smoke entries must not seed the live engine).
    if (before === null) {
      if (existsSync(logPath)) unlinkSync(logPath);
    } else {
      writeFileSync(logPath, before, "utf8");
    }
    delete process.env.OVERSIGHT_OFFLINE;
  }
}

async function main(): Promise<void> {
  await presetsOffline();
  await llmDegradation();
  if (process.argv.includes("--routes")) await routes();
  if (failures.length) {
    console.error(`\n✘ ${failures.length} failure(s):\n - ${failures.join("\n - ")}`);
    process.exit(1);
  }
  console.log("\n✔ all fast-gate smoke checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
