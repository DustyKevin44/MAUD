/**
 * Dashboard dry-run of the fast gate. Owner: fast-gate-engineer.
 * Body: a ClaudeCodePreToolUsePayload, or { payload, forceOffline? }. Returns the full GateDecision.
 * Never ingests into the rolling state (FastGateOptions.ingestAfter defaults to false).
 * The dashboard uses the streaming twin, POST /api/inspect/stream.
 */
import { payloadToToolCallEvent, runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import { logInspection, parseInspectBody } from "@/lib/inspect-request";

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const req = parseInspectBody(body);
  if (!req.ok) return Response.json({ error: req.error }, { status: 400 });

  try {
    const call = payloadToToolCallEvent(req.payload, "dashboard-inspect");
    const decision = await runFastGate(call, {
      forceOffline: req.forceOffline,
      ...(req.reviewLevel ? { reviewLevel: req.reviewLevel } : {}),
      ...(req.agentReviewLevels ? { agentReviewLevels: req.agentReviewLevels } : {}),
    });
    logInspection(call, decision);
    return Response.json(decision);
  } catch (err) {
    console.error("[inspect] gate error:", err);
    return Response.json({ error: `Gate error: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
  }
}
