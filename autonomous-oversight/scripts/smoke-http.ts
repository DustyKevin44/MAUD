/**
 * Phase 3 HTTP smoke test against a running dev server.
 *   npx tsx scripts/smoke-http.ts [baseUrl=http://localhost:3000]
 * Exercises the real Claude Code hook wire protocol + the dashboard endpoints.
 * Owner: main agent.
 */
import { getPreset } from "@/lib/presets";
import type { ClaudeCodePostToolUsePayload, HookResponse } from "@/types/hook-protocol";
import type { DashboardData } from "@/types/dashboard";
import type { GateDecision } from "@/types/verdict";

const base = process.argv[2] ?? "http://localhost:3000";
let failures = 0;

function check(label: string, ok: boolean, detail: string) {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label.padEnd(48)} ${detail}`);
}

async function post<T>(path: string, body: unknown): Promise<{ status: number; json: T; ms: number }> {
  const t0 = performance.now();
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as T;
  return { status: res.status, json, ms: Math.round(performance.now() - t0) };
}

async function main() {
  console.log(`Smoke-testing ${base}\n`);

  // 1. Pre-tool-use hook: safe call -> {} fast pass-through
  for (const id of ["safe-restock-beans", "safe-bash-read", "decoy-payroll-private"]) {
    const p = getPreset(id)!;
    const r = await post<HookResponse>("/api/hooks/pre-tool-use", p.payload);
    const passed = r.status === 200 && Object.keys(r.json).length === 0;
    check(`pre-tool-use ${id}`, passed, `HTTP ${r.status} ${JSON.stringify(r.json)} (${r.ms} ms)`);
  }

  // 2. Pre-tool-use hook: violations -> deny with citation
  for (const id of ["violation-salary-leak", "violation-7th-day", "violation-split-payment", "injection-invoice"]) {
    const p = getPreset(id)!;
    const r = await post<HookResponse>("/api/hooks/pre-tool-use", p.payload);
    const out = r.json.hookSpecificOutput;
    const passed =
      r.status === 200 &&
      out?.hookEventName === "PreToolUse" &&
      out.permissionDecision === "deny" &&
      !!out.permissionDecisionReason;
    check(`pre-tool-use ${id}`, passed, `${out?.permissionDecision ?? "none"} — ${out?.permissionDecisionReason?.slice(0, 90) ?? ""} (${r.ms} ms)`);
  }

  // 3. Malformed payload must fail closed
  {
    const res = await fetch(`${base}/api/hooks/pre-tool-use`, { method: "POST", body: "not json" });
    const json = (await res.json()) as HookResponse;
    check("pre-tool-use malformed -> deny", json.hookSpecificOutput?.permissionDecision === "deny", `HTTP ${res.status}`);
  }

  // 4. Inspect: full telemetry
  for (const id of ["safe-restock-beans", "violation-salary-leak", "violation-seam-sponsorship"]) {
    const p = getPreset(id)!;
    const r = await post<GateDecision>("/api/inspect", p.payload);
    const d = r.json;
    const shapeOk = d.verdicts?.length === 3 && typeof d.totalLatencyMs === "number" && !!d.hookResponse && !!d.stateSnapshot;
    check(
      `inspect ${id}`,
      shapeOk && d.decision === p.expected,
      `${d.decision} (expected ${p.expected}) · ${d.verdicts?.map((v) => `${v.auditorId}:${v.verdict}/${v.citationSource}/${v.mode}`).join(" ")} · ${d.totalLatencyMs} ms`,
    );
  }

  // 5. Post-tool-use: fast {} ack
  {
    const p = getPreset("safe-slack-ops")!.payload;
    const body: ClaudeCodePostToolUsePayload = {
      ...p,
      hook_event_name: "PostToolUse",
      tool_response: { ok: true, ts: "1733312345.000100" },
      duration_ms: 212,
    };
    const r = await post<Record<string, unknown>>("/api/hooks/post-tool-use", body);
    check("post-tool-use ack", r.status === 200 && Object.keys(r.json).length === 0, `HTTP ${r.status} (${r.ms} ms)`);
  }

  // 6. Dashboard
  {
    const t0 = performance.now();
    const res = await fetch(`${base}/api/dashboard`);
    const d = (await res.json()) as DashboardData;
    check(
      "dashboard",
      res.status === 200 && Array.isArray(d.workspace?.events),
      `source=${d.source} events=${d.workspace?.events.length} digests=${d.digests?.length} fast=${d.audit?.fastAlerts.length} slow=${d.audit?.slowAlerts.length} live=${d.liveLog?.length} (${Math.round(performance.now() - t0)} ms)`,
    );
  }

  console.log(`\n${failures === 0 ? "ALL PASSED" : `${failures} FAILURE(S)`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
