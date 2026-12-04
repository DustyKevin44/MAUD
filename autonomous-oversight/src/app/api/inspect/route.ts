/**
 * Dashboard dry-run of the fast gate. Owner: fast-gate-engineer.
 * Body: a ClaudeCodePreToolUsePayload, or { payload, forceOffline? }. Returns the full GateDecision.
 * Never ingests into the rolling state (FastGateOptions.ingestAfter defaults to false).
 */
import { appendLiveLog } from "@/lib/data-loader";
import { payloadToToolCallEvent, runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import type { ClaudeCodePreToolUsePayload } from "@/types/hook-protocol";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!isRecord(body)) return Response.json({ error: "Body must be a JSON object" }, { status: 400 });

  const wrapped = isRecord(body.payload);
  const payload = (wrapped ? body.payload : body) as Record<string, unknown>;
  const forceOffline = wrapped && body.forceOffline === true;
  if (typeof payload.tool_name !== "string" || (payload.tool_input !== undefined && !isRecord(payload.tool_input))) {
    return Response.json({ error: "payload.tool_name (string) and payload.tool_input (object) are required" }, { status: 400 });
  }

  try {
    const call = payloadToToolCallEvent(payload as unknown as ClaudeCodePreToolUsePayload, "dashboard-inspect");
    const decision = await runFastGate(call, { forceOffline });
    try {
      appendLiveLog({
        receivedAt: new Date().toISOString(),
        kind: "pre-tool-use-decision",
        event: {
          ...call,
          ...(decision.decision === "BLOCKED" ? { outcome: "blocked" as const } : {}),
          ...(decision.decision === "ESCALATED" ? { outcome: "escalated" as const } : {}),
        },
        decision: decision.decision,
        totalLatencyMs: decision.totalLatencyMs,
      });
    } catch (err) {
      console.warn("[inspect] live log append failed:", err);
    }
    return Response.json(decision);
  } catch (err) {
    console.error("[inspect] gate error:", err);
    return Response.json({ error: `Gate error: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
  }
}
