/**
 * Human review resolution endpoint for escalated tool calls.
 *   GET    -> { reviews }
 *   POST   { itemId, resolution: "approved" | "denied", note?, source?, decision?, event? }
 *   DELETE -> clears persisted human reviews
 *
 * Statutory/security denials (BLOCKED) return 403 and can never be approved.
 */
import { connection } from "next/server";
import {
  appendLiveLog,
  clearHumanReviews,
  loadDashboardData,
  loadHumanReviews,
  readAllLiveLog,
  saveHumanReview,
} from "@/lib/data-loader";
import { getLiveStateEngine } from "@/lib/state/rolling-state";
import type { HumanReviewRecord, HumanReviewResolution } from "@/types/dashboard";
import type { ToolCallEvent } from "@/types/tool-call";

function isToolCallEvent(x: unknown): x is ToolCallEvent {
  if (!x || typeof x !== "object") return false;
  const e = x as Partial<ToolCallEvent>;
  return typeof e.eventId === "string" && typeof e.toolName === "string" && typeof e.day === "number";
}

export async function GET(): Promise<Response> {
  await connection();
  return Response.json({ reviews: loadHumanReviews() });
}

export async function POST(request: Request): Promise<Response> {
  let body: {
    itemId?: unknown;
    resolution?: unknown;
    note?: unknown;
    source?: unknown;
    decision?: unknown;
    event?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const itemId = typeof body.itemId === "string" ? body.itemId.trim() : "";
  const resolution = body.resolution === "approved" || body.resolution === "denied" ? (body.resolution as HumanReviewResolution) : null;
  if (!itemId || !resolution) {
    return Response.json({ error: 'itemId (string) and resolution ("approved" | "denied") are required.' }, { status: 400 });
  }

  const liveEntries = readAllLiveLog();
  const matchingLive = liveEntries.find((e) => e.kind === "pre-tool-use-decision" && e.event.eventId === itemId);
  const matchingFastAlert = loadDashboardData().audit.fastAlerts.find((a) => a.alertId === itemId);

  const isBlocked =
    body.decision === "BLOCKED" ||
    matchingLive?.decision === "BLOCKED" ||
    matchingFastAlert?.decision === "BLOCKED";

  if (resolution === "approved" && isBlocked) {
    return Response.json(
      { error: "Denied actions (Swedish Law, GDPR, EU AI Act, or security blocks) cannot be approved." },
      { status: 403 },
    );
  }

  const existingReviews = loadHumanReviews();
  const previous = existingReviews[itemId];
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : undefined;
  const source: "live" | "gate" = body.source === "gate" && !matchingLive ? "gate" : "live";
  const event: ToolCallEvent | undefined = isToolCallEvent(body.event) ? body.event : matchingLive?.event;

  const record: HumanReviewRecord = {
    itemId,
    resolution,
    ...(note ? { note } : {}),
    reviewedAt: new Date().toISOString(),
    source,
    ...(event ? { event } : {}),
  };

  const reviews = saveHumanReview(record);

  // Approving an escalated live call ingests it into rolling state + live audit log (once).
  const alreadyIngested =
    previous?.resolution === "approved" ||
    liveEntries.some((e) => e.kind === "post-tool-use" && e.event.eventId === itemId);

  if (resolution === "approved" && source === "live" && event && !alreadyIngested) {
    const executed: ToolCallEvent = { ...event, outcome: "executed" };
    appendLiveLog({
      receivedAt: record.reviewedAt,
      kind: "post-tool-use",
      event: executed,
    });
    getLiveStateEngine().ingest(executed);
  }

  return Response.json({
    review: record,
    reviews,
    rollingStateSize: getLiveStateEngine().size(),
  });
}

export async function DELETE(): Promise<Response> {
  clearHumanReviews();
  return Response.json({ ok: true });
}
