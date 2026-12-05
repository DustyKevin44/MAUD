/**
 * Streaming dry run of the fast gate, for the dashboard's live auditor view.
 * Same body and gate as POST /api/inspect, but the response is NDJSON — one GateStreamMessage per line:
 *   start → state → auditor events (start, steps, thinking, output, tool, verdict) ×3, interleaved → decision
 * An "error" line replaces "decision" if the gate itself fails. Closing the connection aborts the Claude calls.
 */
import { FAST_MODEL, llmAvailable } from "@/lib/anthropic";
import { payloadToToolCallEvent, runFastGate } from "@/lib/auditors/fast-path/gate-orchestrator";
import { logInspection, parseInspectBody } from "@/lib/inspect-request";
import type { GateStreamPayload } from "@/types/gate-stream";

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const req = parseInspectBody(body);
  if (!req.ok) return Response.json({ error: req.error }, { status: 400 });

  const started = performance.now();
  const call = payloadToToolCallEvent(req.payload, "dashboard-inspect");
  const abort = new AbortController();
  const encoder = new TextEncoder();
  let open = true;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (message: GateStreamPayload) => {
        if (!open) return;
        try {
          const line = JSON.stringify({ ...message, t: Math.round(performance.now() - started) });
          controller.enqueue(encoder.encode(`${line}\n`));
        } catch {
          open = false;
        }
      };

      // Not awaited: events are enqueued as they happen and flushed to the client immediately.
      void (async () => {
        send({
          type: "start",
          engine: !req.forceOffline && llmAvailable() ? "llm" : "heuristic",
          model: FAST_MODEL,
          toolCall: call,
        });
        try {
          const decision = await runFastGate(call, {
            forceOffline: req.forceOffline,
            observer: send,
            signal: abort.signal,
            ...(req.reviewLevel ? { reviewLevel: req.reviewLevel } : {}),
            ...(req.agentReviewLevels ? { agentReviewLevels: req.agentReviewLevels } : {}),
          });
          if (!abort.signal.aborted) logInspection(call, decision);
          send({ type: "decision", decision });
        } catch (err) {
          console.error("[inspect/stream] gate error:", err);
          send({ type: "error", message: `Gate error: ${err instanceof Error ? err.message : String(err)}` });
        } finally {
          if (open) {
            open = false;
            try {
              controller.close();
            } catch {
              /* already closed by the client */
            }
          }
        }
      })();
    },
    cancel() {
      open = false;
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      // no-transform keeps compression from buffering the stream; X-Accel-Buffering does the same for nginx.
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
