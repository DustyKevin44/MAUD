"use client";

import { useState } from "react";
import { CheckCircle2, LoaderCircle, Lock, OctagonX } from "lucide-react";
import type { HumanReviewRecord, HumanReviewResolution } from "@/types/dashboard";
import type { ToolCallEvent } from "@/types/tool-call";
import type { GateDecisionKind } from "@/types/verdict";
import { Button } from "@/components/ui/Button";
import { fmtTimestamp } from "@/components/shared/format";

/**
 * Shared human review bar for both Live Gate decisions and AlertDetail drawers:
 *  - BLOCKED (Swedish Law / GDPR / EU AI Act / security): non-overridable locked notice.
 *  - ESCALATED (Company Handbook / proactive review range): interactive Accept & approve / Deny buttons.
 */
export function EscalationReviewBox({
  itemId,
  decision,
  source,
  event,
  existingReview,
  onReviewed,
}: {
  itemId: string;
  decision: Exclude<GateDecisionKind, "ALLOWED">;
  source: "live" | "gate";
  event?: ToolCallEvent;
  existingReview?: HumanReviewRecord;
  onReviewed?: (review: HumanReviewRecord) => void;
}) {
  const [localReview, setLocalReview] = useState<HumanReviewRecord | undefined>(undefined);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<HumanReviewResolution | null>(null);
  const [error, setError] = useState<string | null>(null);

  const review = existingReview ?? localReview;

  if (decision === "BLOCKED") {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-block-line bg-block-bg/70 px-3.5 py-2.5 text-[14px] text-block-ink">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          <span className="font-semibold">Declined (Law, EU AI Act, security, or clear handbook break):</span> cannot be approved by a reviewer.
        </span>
      </div>
    );
  }

  async function submit(resolution: HumanReviewResolution) {
    setBusy(resolution);
    setError(null);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          itemId,
          resolution,
          note: note.trim() || undefined,
          source,
          decision,
          ...(event ? { event } : {}),
        }),
      });
      const body = (await res.json()) as { review?: HumanReviewRecord; error?: string };
      if (!res.ok || !body.review) {
        throw new Error(body.error ?? `Review failed (${res.status})`);
      }
      setLocalReview(body.review);
      setNote("");
      onReviewed?.(body.review);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  if (review) {
    const approved = review.resolution === "approved";
    return (
      <div
        className={
          approved
            ? "flex flex-col gap-1 rounded-xl border border-ok-line bg-ok-bg/70 px-3.5 py-2.5 text-[14px] text-ok-ink"
            : "flex flex-col gap-1 rounded-xl border border-block-line bg-block-bg/70 px-3.5 py-2.5 text-[14px] text-block-ink"
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            {approved ? <CheckCircle2 aria-hidden className="size-4 shrink-0" /> : <OctagonX aria-hidden className="size-4 shrink-0" />}
            {approved ? "Approved by reviewer — resumed" : "Declined by reviewer"}
          </span>
          <span className="text-[12px] opacity-80">{fmtTimestamp(review.reviewedAt)}</span>
        </div>
        {review.note ? <p className="text-[13px] text-ink">Note: {review.note}</p> : null}
        {approved && review.source === "live" ? (
          <p className="text-[12px] opacity-90">Ingested into live rolling state.</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-flag-line bg-flag-bg/60 p-3.5">
      <div className="text-[14px] font-semibold text-flag-ink">Agent paused — human review required</div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={busy !== null}
          placeholder="Optional reviewer note (e.g. Approved by owner)"
          aria-label="Reviewer note"
          className="min-w-0 flex-1 rounded-lg border border-line-strong bg-panel px-3 py-2 text-[14px] text-ink outline-none placeholder:text-ink-3 focus:border-series-1"
        />
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            size="sm"
            variant="primary"
            icon={busy === "approved" ? LoaderCircle : CheckCircle2}
            disabled={busy !== null}
            onClick={() => void submit("approved")}
            className="border-emerald-500/60 bg-emerald-600 text-white hover:bg-emerald-500"
          >
            {busy === "approved" ? "Approving…" : "Approve & resume"}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon={busy === "denied" ? LoaderCircle : OctagonX}
            disabled={busy !== null}
            onClick={() => void submit("denied")}
            className="border-block-line bg-block-bg text-block-ink hover:bg-block/20"
          >
            {busy === "denied" ? "Declining…" : "Decline"}
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-[13px] text-block-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
