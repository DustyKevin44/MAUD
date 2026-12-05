"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, LoaderCircle, Lock, Plug, RotateCcw, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { DEFAULT_COMPLIANCE_PACKS } from "@/lib/state/rolling-state-compiler";
import type { AgentReviewLevels, ReviewLevel, RollingStateConfig } from "@/types/rolling-state-config";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { AgentReviewLevelsDropdown, ReviewLevelSlider } from "@/components/shared/ReviewLevelSlider";
import {
  hydrateAccountSensitivity,
  persistAccountSensitivity,
  useAgentReviewLevels,
  useReviewLevel,
} from "@/components/shared/settings";

export const ALWAYS_ON_GUARDRAILS: Array<{ id: string; label: string; detail: string; mode: string }> = [
  {
    id: "handbook",
    label: "Company Handbook",
    detail: "Clear handbook breaks & injections decline; borderline limits pause for review",
    mode: "Always active",
  },
  {
    id: "swedish-law",
    label: "Swedish Law",
    detail: "Arbetstidslagen worktime & rest limits, Marknadsföringslagen, Konkurrenslagen",
    mode: "Always declines",
  },
  {
    id: "gdpr",
    label: "GDPR",
    detail: "Public-channel pay/PII protection + human review on rejections",
    mode: "Always declines",
  },
  {
    id: "eu-ai-act",
    label: "EU AI Act",
    detail: "AI screening disclosure, Art. 50 authorship, Art. 5 workplace emotion AI ban",
    mode: "Always declines",
  },
];

const TEXTAREA_INPUT =
  "w-full rounded-xl border border-line-strong bg-code-bg px-3 py-2.5 text-base text-ink outline-none focus:border-series-1";

export function downloadTextFile(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface GuardrailsHandbookCardProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  handbook: string;
  initialHandbook: string;
  onHandbookChange: (next: string) => void;
  reviewLevel: ReviewLevel;
  onReviewLevelChange: (next: ReviewLevel) => void;
  agentReviewLevels: AgentReviewLevels;
  onAgentReviewLevelsChange: (next: AgentReviewLevels) => void;
  onActivate: () => void;
  activating?: boolean;
  disabled?: boolean;
  statusNote?: string | null;
  errorMsg?: string | null;
  showStatusFeedback?: boolean;
}

/**
 * Shared guardrails, human-review sensitivity, and company handbook editor card.
 * Used both as Step 1 in ConnectAgentWizard and as "Sensitivity settings" on the Dashboard Settings tab.
 */
export function GuardrailsHandbookCard({
  title,
  subtitle = "Company Handbook, Swedish Law, GDPR, and the EU AI Act are always active. Edit your handbook rules and review range below.",
  icon = Plug,
  handbook,
  initialHandbook,
  onHandbookChange,
  reviewLevel,
  onReviewLevelChange,
  agentReviewLevels,
  onAgentReviewLevelsChange,
  onActivate,
  activating = false,
  disabled = false,
  statusNote,
  errorMsg,
  showStatusFeedback = false,
}: GuardrailsHandbookCardProps) {
  const handbookEdited = handbook !== initialHandbook;
  const handbookLines = handbook.split("\n").length;

  return (
    <Card>
      <CardHeader icon={icon} title={title} subtitle={subtitle} />

      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        {ALWAYS_ON_GUARDRAILS.map((g) => (
          <div
            key={g.id}
            className="flex flex-col gap-1 rounded-xl border border-ok-line bg-ok-bg/60 p-3 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                <span
                  aria-hidden
                  className="grid size-5 place-items-center rounded-md border border-ok-line bg-ok-bg text-[12px] font-black text-ok-ink"
                >
                  ✓
                </span>
                {g.label}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-ok-line bg-ok-bg px-2 py-0.5 text-[11px] font-semibold text-ok-ink">
                <Lock aria-hidden className="size-3" />
                {g.mode}
              </span>
            </div>
            <span className="text-[13px] leading-snug text-ink-2">{g.detail}</span>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-col gap-3">
        <ReviewLevelSlider value={reviewLevel} onChange={onReviewLevelChange} compact />
        <AgentReviewLevelsDropdown
          defaultLevel={reviewLevel}
          value={agentReviewLevels}
          onChange={onAgentReviewLevelsChange}
        />
      </div>

      <textarea
        value={handbook}
        onChange={(e) => onHandbookChange(e.target.value)}
        spellCheck={false}
        rows={14}
        aria-label="Company handbook markdown"
        className={cn(TEXTAREA_INPUT, "resize-y font-mono text-[14px] leading-relaxed")}
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[15px] text-ink-2">
          {handbookLines} lines · {handbook.length.toLocaleString("en-US")} chars{handbookEdited ? " · edited" : ""}
        </span>
        <div className="flex flex-wrap gap-2">
          {handbookEdited ? (
            <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onHandbookChange(initialHandbook)}>
              Revert text
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            icon={Download}
            onClick={() => downloadTextFile("company-handbook.md", handbook, "text/markdown;charset=utf-8")}
          >
            Download .md
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={activating ? LoaderCircle : CheckCircle2}
            disabled={disabled || activating}
            onClick={onActivate}
          >
            {activating ? "Activating…" : "Activate handbook & clear rolling state"}
          </Button>
        </div>
      </div>

      {showStatusFeedback && statusNote ? (
        <p className="mt-3 rounded-lg border border-ok-line bg-ok-bg px-3 py-2 text-[15px] text-ok-ink">
          {statusNote}
        </p>
      ) : null}
      {showStatusFeedback && errorMsg ? (
        <p role="alert" className="mt-3 rounded-lg border border-flag-line bg-flag-bg px-3 py-2 text-[15px] text-flag-ink">
          {errorMsg}
        </p>
      ) : null}
    </Card>
  );
}

type OnboardingResponse = {
  config?: RollingStateConfig;
  handbook?: string;
  defaultHandbook?: string;
  note?: string;
  error?: string;
};

/**
 * Standalone Dashboard Settings card: duplicates "1. Always-on guardrails & handbook"
 * under the "Sensitivity settings" heading and syncs with /api/onboarding + account sensitivity stores.
 */
export function SensitivitySettingsCard({
  initialHandbook = "",
  onApplied,
}: {
  initialHandbook?: string;
  onApplied?: () => void;
}) {
  const [handbook, setHandbook] = useState(initialHandbook);
  const [baselineHandbook, setBaselineHandbook] = useState(initialHandbook);
  const [reviewLevel] = useReviewLevel();
  const [agentReviewLevels] = useAgentReviewLevels();
  const [activating, setActivating] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/onboarding", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<OnboardingResponse>) : null))
      .then((data) => {
        if (!active || !data) return;
        if (typeof data.handbook === "string") setHandbook(data.handbook);
        if (typeof data.defaultHandbook === "string") setBaselineHandbook(data.defaultHandbook);
        if (data.config) hydrateAccountSensitivity(data.config);
      })
      .catch(() => {
        /* stay on initialHandbook if offline */
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleActivate() {
    setActivating(true);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "apply",
          handbookMarkdown: handbook,
          compliancePacks: [...DEFAULT_COMPLIANCE_PACKS],
          reviewLevel,
          agentReviewLevels,
          clearRollingState: true,
        }),
      });
      const body = (await res.json()) as OnboardingResponse;
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      setStatusNote(body.note ?? "Activated handbook & cleared all previous rolling state (0 prior events on live gateway).");
      onApplied?.();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setActivating(false);
    }
  }

  return (
    <GuardrailsHandbookCard
      title="Sensitivity settings"
      icon={SlidersHorizontal}
      handbook={handbook}
      initialHandbook={baselineHandbook}
      onHandbookChange={(next) => {
        setHandbook(next);
        setStatusNote(null);
      }}
      reviewLevel={reviewLevel}
      onReviewLevelChange={(next) => {
        void persistAccountSensitivity(next, agentReviewLevels);
        setStatusNote(null);
      }}
      agentReviewLevels={agentReviewLevels}
      onAgentReviewLevelsChange={(next) => {
        void persistAccountSensitivity(reviewLevel, next);
        setStatusNote(null);
      }}
      onActivate={() => void handleActivate()}
      activating={activating}
      statusNote={statusNote}
      errorMsg={errorMsg}
      showStatusFeedback
    />
  );
}
