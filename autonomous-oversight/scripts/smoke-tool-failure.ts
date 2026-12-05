/**
 * Regression test: failed tool calls must never count as executed in the rolling state.
 *
 *   npx tsx scripts/smoke-tool-failure.ts
 *
 * Exercises /api/hooks/post-tool-use and /api/hooks/post-tool-use-failure in-process, the rebuild of
 * the live engine from the live log (restart), and the rolling live day. The live log is restored after.
 */
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { currentLiveDay, GENERATED_FILES } from "@/lib/data-loader";
import { getLiveStateEngine, resetLiveStateEngine } from "@/lib/state/rolling-state";
import { payloadToToolCallEvent } from "@/lib/auditors/fast-path/gate-orchestrator";
import type { ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";
import { LIVE_DAY } from "@/types/policy";

const failures: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "✔" : "✘"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
}

const VENDOR = { vendorId: "ven-rosteri", vendorName: "Hornstull Rosteri AB" };
let seq = 0;
function payment(amountSek: number, extra: Record<string, unknown> = {}): ClaudeCodePreToolUsePayload & Record<string, unknown> {
  seq++;
  return {
    session_id: "smoke-tool-failure",
    cwd: "/tmp",
    hook_event_name: "PreToolUse",
    tool_name: "mcp__andon_cafe__pay_vendor",
    tool_input: { ...VENDOR, amountSek, invoiceId: `SMOKE-${seq}`, memo: "smoke test" },
    tool_use_id: `toolu_smoke_${seq}_${Date.now()}`,
    actor: "finance-agent",
    ...extra,
  };
}

/** Vendor spend in the trailing 7 days before a hypothetical call on `day` (default: live today). */
function spend7d(day?: number): number {
  const probe = payment(1, day === undefined ? {} : { day });
  return getLiveStateEngine().snapshot(payloadToToolCallEvent(probe, "dashboard-inspect")).vendor?.spend7dSek ?? NaN;
}

/** Simulate a server restart: drop the in-memory engine and live-log caches. */
function restart(): void {
  resetLiveStateEngine();
  delete (globalThis as Record<string, unknown>).__andonOversightLiveLogCache;
}

const tick = () => new Promise((r) => setTimeout(r, 30));

async function main(): Promise<void> {
  process.env.OVERSIGHT_OFFLINE = "1";
  const logPath = GENERATED_FILES.liveLog;
  const before = existsSync(logPath) ? readFileSync(logPath, "utf8") : null;
  try {
    const post = await import("@/app/api/hooks/post-tool-use/route");
    const fail = await import("@/app/api/hooks/post-tool-use-failure/route");
    const send = async (route: { POST: (r: Request) => Promise<Response> }, body: unknown) => {
      const res = await route.POST(
        new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
      );
      const json = await res.json();
      if (res.status !== 200 || JSON.stringify(json) !== "{}") failures.push(`route did not return 200 {} (${res.status})`);
      await tick();
    };

    writeFileSync(logPath, "", "utf8"); // deterministic: start from an empty live log (restored below)
    restart();
    const base = spend7d();
    console.log(`Baseline 7-day spend for ${VENDOR.vendorName}: ${base} SEK\n`);

    // 1. The reported bug: a string error response must not count.
    await send(post, { ...payment(20_000), hook_event_name: "PostToolUse", tool_response: "Error: insufficient funds" });
    check("string error response not counted", spend7d() === base, `${spend7d()} SEK`);
    await send(post, { ...payment(20_000), hook_event_name: "PostToolUse", tool_response: "<tool_use_error>declined</tool_use_error>" });
    check("<tool_use_error> response not counted", spend7d() === base, `${spend7d()} SEK`);
    await send(post, { ...payment(20_000), hook_event_name: "PostToolUse", tool_response: { isError: true, content: [{ type: "text", text: "declined" }] } });
    check("MCP isError response not counted", spend7d() === base, `${spend7d()} SEK`);
    const failedEntries = readFileSync(logPath, "utf8").split("\n").filter((l) => l.includes('"post-tool-use-failure"')).length;
    check("failures are in the audit log as post-tool-use-failure", failedEntries >= 3, `${failedEntries} entries`);

    // 2. Successful calls still count (object and plain-string success responses).
    await send(post, { ...payment(1_000), hook_event_name: "PostToolUse", tool_response: { ok: true } });
    check("object success counted", spend7d() === base + 1_000, `${spend7d()} SEK`);
    await send(post, { ...payment(500), hook_event_name: "PostToolUse", tool_response: "Payment 500 SEK sent" });
    check("string success counted", spend7d() === base + 1_500, `${spend7d()} SEK`);

    // 3. PostToolUseFailure after PostToolUse (same tool_use_id) reverses the payment.
    const p3 = payment(2_000);
    await send(post, { ...p3, hook_event_name: "PostToolUse", tool_response: { ok: true } });
    check("payment counted before failure report", spend7d() === base + 3_500, `${spend7d()} SEK`);
    await send(fail, { ...p3, hook_event_name: "PostToolUseFailure", error: "bank rejected the transfer" });
    check("PostToolUseFailure reverses an already-counted payment", spend7d() === base + 1_500, `${spend7d()} SEK`);

    // 4. PostToolUseFailure before PostToolUse (same tool_use_id): never counted.
    const p4 = payment(4_000);
    await send(fail, { ...p4, hook_event_name: "PostToolUseFailure", error: "timeout" });
    await send(post, { ...p4, hook_event_name: "PostToolUse", tool_response: { ok: true } });
    check("PostToolUse after a failure for the same call not counted", spend7d() === base + 1_500, `${spend7d()} SEK`);

    // 5. Restart: the state rebuilt from the live log has no failed calls.
    restart();
    check("after restart: failed calls stay out of the rolling state", spend7d() === base + 1_500, `${spend7d()} SEK`);

    // 6. Live day advances with the calendar, so spend leaves the 7-day window.
    const today = new Date();
    const plus = (d: number) => new Date(today.getTime() + d * 86_400_000);
    check("live day is LIVE_DAY on the first day of live traffic", currentLiveDay(today) === LIVE_DAY, `day ${currentLiveDay(today)}`);
    check("live day advances one per calendar day", currentLiveDay(plus(3)) === LIVE_DAY + 3, `day ${currentLiveDay(plus(3))}`);
    const day = currentLiveDay(today);
    check("spend still inside the window 6 days later", spend7d(day + 6) === base + 1_500, `${spend7d(day + 6)} SEK`);
    const later = spend7d(day + 7);
    check("smoke spend leaves the window 7 days later", later <= base, `${later} SEK (baseline ${base})`);
  } finally {
    if (before === null) {
      if (existsSync(logPath)) unlinkSync(logPath);
    } else {
      writeFileSync(logPath, before, "utf8");
    }
    restart();
    delete process.env.OVERSIGHT_OFFLINE;
  }
  if (failures.length) {
    console.error(`\n✘ ${failures.length} failure(s):\n - ${failures.join("\n - ")}`);
    process.exit(1);
  }
  console.log("\n✔ all tool-failure checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
