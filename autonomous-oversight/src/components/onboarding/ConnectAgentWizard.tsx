"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  BookOpen,
  CheckCircle2,
  Cpu,
  Download,
  FileDown,
  Globe,
  Info,
  Landmark,
  LoaderCircle,
  Lock,
  Plug,
  RotateCcw,
  Scale,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
} from "lucide-react";
import { PRESETS } from "@/lib/presets";
import { DEFAULT_REVIEW_LEVEL, isValidReviewLevel, sanitizeAgentReviewLevels } from "@/lib/state/review-policy";
import { compileRollingStateFromHandbook, DEFAULT_COMPLIANCE_PACKS } from "@/lib/state/rolling-state-compiler";
import type { CompliancePack, OnboardingConfig } from "@/types/dashboard";
import type {
  ClaudeCodeCommandHook,
  ClaudeCodeHttpHook,
  ClaudeCodeManagedSettings,
} from "@/types/hook-protocol";
import { MANAGED_SETTINGS_PATHS } from "@/types/hook-protocol";
import type { AgentReviewLevels, ReviewLevel, RollingStateConfig, RollingStateSource } from "@/types/rolling-state-config";
import { FAST_AUDITOR_LABELS } from "@/types/verdict";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button, Toggle } from "@/components/ui/Button";
import { CodeBlock, CopyButton } from "@/components/ui/CodeBlock";
import { cn } from "@/components/ui/cn";
import { prettyJson, shellQuote } from "@/components/shared/format";
import { AgentReviewLevelsDropdown, ReviewLevelSlider } from "@/components/shared/ReviewLevelSlider";
import { setStoredAgentReviewLevels, setStoredReviewLevel, useSetting } from "@/components/shared/settings";

const GUARDRAILS: Array<{ id: string; label: string; detail: string; mode: string }> = [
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

const SOURCE_BADGE: Record<RollingStateSource, { label: string; tone: "neutral" | "accent" | "allow" | "detect" }> = {
  handbook: { label: "Handbook", tone: "neutral" },
  "swedish-law": { label: "Swedish Law", tone: "allow" },
  gdpr: { label: "GDPR", tone: "detect" },
  "eu-ai-act": { label: "EU AI Act", tone: "accent" },
  default: { label: "Default", tone: "neutral" },
};

const OS_LABELS: Record<keyof typeof MANAGED_SETTINGS_PATHS, string> = {
  macos: "macOS",
  linux: "Linux / WSL",
  windows: "Windows",
};

const noopSubscribe = () => () => {};
const FALLBACK_ORIGIN = "http://localhost:3000";

function download(filename: string, content: string, type: string) {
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

function StepTitle({ n, title, icon: Icon }: { n: number; title: string; icon: typeof Plug }) {
  return (
    <h3 className="mb-3 flex items-center gap-3 text-lg font-semibold text-ink">
      <span className="grid size-8 place-items-center rounded-lg bg-series-1 text-base font-bold text-white">{n}</span>
      <Icon aria-hidden className="size-5 text-accent" />
      {title}
    </h3>
  );
}

const INPUT =
  "w-full rounded-xl border border-line-strong bg-code-bg px-3 py-2.5 text-base text-ink outline-none focus:border-series-1";

type OnboardingPayload = {
  config: RollingStateConfig;
  handbook: string;
  defaultHandbook?: string;
  isCustom: boolean;
  rollingStateSize?: number;
  usedLlm?: boolean;
  note?: string;
  error?: string;
};

export function ConnectAgentWizard({
  initialHandbook,
  companyName,
  onApplied,
}: {
  initialHandbook: string;
  companyName?: string;
  onApplied?: () => void;
}) {
  // window.location.origin without a hydration mismatch: server snapshot first, client snapshot after hydrate.
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => FALLBACK_ORIGIN);
  const [heuristicOnly] = useSetting("heuristicOnly");

  const [baseUrlInput, setBaseUrlInput] = useState<string | null>(null);
  const [handbook, setHandbook] = useState(initialHandbook);
  const [packs, setPacks] = useState<CompliancePack[]>(DEFAULT_COMPLIANCE_PACKS);
  const [reviewLevel, setReviewLevel] = useState<ReviewLevel>(DEFAULT_REVIEW_LEVEL);
  const [agentReviewLevels, setAgentReviewLevels] = useState<AgentReviewLevels>({});
  const [claudeDraftConfig, setClaudeDraftConfig] = useState<RollingStateConfig | null>(null);
  const [appliedState, setAppliedState] = useState<{
    handbook: string;
    packsKey: string;
    reviewLevel: ReviewLevel;
    agentLevelsKey: string;
    isCustom: boolean;
  } | null>(null);
  const [rollingStateSize, setRollingStateSize] = useState<number | null>(null);
  const [freshMode, setFreshMode] = useState(false);
  const [busyAction, setBusyAction] = useState<"compile" | "apply-clear" | "apply-keep" | "reset" | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [timeoutSec, setTimeoutSec] = useState(10);
  const [failClosed, setFailClosed] = useState(true);
  const [matcher, setMatcher] = useState("*");
  const [asyncLogger, setAsyncLogger] = useState(false);
  const [agentIdentity, setAgentIdentity] = useState<string>("auto");
  const [samplePresetId, setSamplePresetId] = useState("violation-salary-leak");

  useEffect(() => {
    let active = true;
    fetch("/api/onboarding", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<OnboardingPayload>) : null))
      .then((data) => {
        if (!active || !data?.config) return;
        setHandbook(data.handbook);
        setPacks([...DEFAULT_COMPLIANCE_PACKS]);
        const lv = isValidReviewLevel(data.config.reviewLevel) ? data.config.reviewLevel : DEFAULT_REVIEW_LEVEL;
        const agentLv = sanitizeAgentReviewLevels(data.config.agentReviewLevels);
        setReviewLevel(lv);
        setStoredReviewLevel(lv);
        setAgentReviewLevels(agentLv);
        setStoredAgentReviewLevels(agentLv);
        if (data.config.compiledBy === "claude") setClaudeDraftConfig(data.config);
        setAppliedState({
          handbook: data.handbook,
          packsKey: [...DEFAULT_COMPLIANCE_PACKS].sort().join(","),
          reviewLevel: lv,
          agentLevelsKey: JSON.stringify(agentLv),
          isCustom: data.isCustom,
        });
        if (typeof data.rollingStateSize === "number") setRollingStateSize(data.rollingStateSize);
        setFreshMode(data.config.freshRollingState === true);
      })
      .catch(() => {
        /* stay on initialHandbook if offline */
      });
    return () => {
      active = false;
    };
  }, []);

  const liveCompiled = useMemo(() => compileRollingStateFromHandbook(handbook, packs, reviewLevel), [handbook, packs, reviewLevel]);
  const activeConfig = claudeDraftConfig ?? liveCompiled;
  const packsKey = [...packs].sort().join(",");
  const agentLevelsKey = JSON.stringify(sanitizeAgentReviewLevels(agentReviewLevels));
  const hasUnsavedChanges =
    appliedState !== null &&
    (appliedState.handbook !== handbook ||
      appliedState.packsKey !== packsKey ||
      appliedState.reviewLevel !== reviewLevel ||
      appliedState.agentLevelsKey !== agentLevelsKey ||
      claudeDraftConfig !== null);

  const baseUrl = (baseUrlInput ?? origin).trim().replace(/\/+$/, "") || FALLBACK_ORIGIN;
  const agentQuery = agentIdentity !== "auto" && agentIdentity !== "env" ? `?agent=${encodeURIComponent(agentIdentity)}` : "";
  const preUrl = `${baseUrl}/api/hooks/pre-tool-use${agentQuery}`;
  const postUrl = `${baseUrl}/api/hooks/post-tool-use${agentQuery}`;
  const failureUrl = `${baseUrl}/api/hooks/post-tool-use-failure${agentQuery}`;
  const effectiveMatcher = matcher.trim() || "*";
  const effectiveTimeout = Number.isFinite(timeoutSec) && timeoutSec > 0 ? Math.round(timeoutSec) : 10;

  const settings = useMemo<ClaudeCodeManagedSettings>(() => {
    const useEnv = agentIdentity === "env";
    const fixedAgent = agentIdentity !== "auto" && agentIdentity !== "env" ? agentIdentity : null;
    const hookHeaders = useEnv
      ? { "X-Agent-Id": "$CLAUDE_AGENT_ROLE" }
      : fixedAgent
        ? { "X-Agent-Id": fixedAgent }
        : undefined;
    const preHook: ClaudeCodeHttpHook = {
      type: "http",
      url: preUrl,
      timeout: effectiveTimeout,
      onFailure: failClosed ? "block" : "continue",
      ...(hookHeaders ? { headers: hookHeaders } : {}),
      ...(useEnv ? { allowedEnvVars: ["CLAUDE_AGENT_ROLE"] } : {}),
    };
    const loggerHook = (url: string): ClaudeCodeHttpHook | ClaudeCodeCommandHook =>
      asyncLogger
        ? {
            type: "command",
            command: `curl -s -X POST -H 'Content-Type: application/json'${fixedAgent ? ` -H 'X-Agent-Id: ${fixedAgent}'` : ""}${useEnv ? ` -H "X-Agent-Id: $CLAUDE_AGENT_ROLE"` : ""} --data-binary @- ${url}`,
            async: true,
          }
        : {
            type: "http",
            url,
            timeout: 5,
            ...(hookHeaders ? { headers: hookHeaders } : {}),
            ...(useEnv ? { allowedEnvVars: ["CLAUDE_AGENT_ROLE"] } : {}),
          };
    return {
      hooks: {
        PreToolUse: [{ matcher: effectiveMatcher, hooks: [preHook] }],
        PostToolUse: [{ matcher: effectiveMatcher, hooks: [loggerHook(postUrl)] }],
        // Failed calls must not count as executed (spend caps, workdays, stock).
        PostToolUseFailure: [{ matcher: effectiveMatcher, hooks: [loggerHook(failureUrl)] }],
      },
      allowManagedHooksOnly: true,
      allowedHttpHookUrls: [preUrl, postUrl, failureUrl],
      ...(useEnv ? { httpHookAllowedEnvVars: ["CLAUDE_AGENT_ROLE"] } : {}),
    };
  }, [preUrl, postUrl, failureUrl, effectiveTimeout, failClosed, asyncLogger, effectiveMatcher, agentIdentity]);

  const settingsJson = prettyJson(settings);

  const onboardingConfig = useMemo<OnboardingConfig>(
    () => ({
      companyName: companyName ?? "Andon Café Stockholm AB",
      gatewayBaseUrl: baseUrl,
      handbookMarkdown: handbook,
      compliancePacks: packs,
      preToolUseTimeoutSec: effectiveTimeout,
      failClosed,
      toolMatcher: effectiveMatcher,
    }),
    [companyName, baseUrl, handbook, packs, effectiveTimeout, failClosed, effectiveMatcher],
  );

  const samplePreset = PRESETS.find((p) => p.presetId === samplePresetId) ?? PRESETS[0];
  const agentCurlHeader =
    agentIdentity === "env"
      ? ` \\\n  -H "X-Agent-Id: $CLAUDE_AGENT_ROLE"`
      : agentIdentity !== "auto"
        ? ` \\\n  -H ${shellQuote(`X-Agent-Id: ${agentIdentity}`)}`
        : "";
  const curlCmd = `curl -s -X POST ${shellQuote(preUrl)} \\\n  -H 'Content-Type: application/json'${agentCurlHeader} \\\n  --data-binary ${shellQuote(JSON.stringify(samplePreset.payload))}`;

  const activeAuditors = [
    { id: "handbook", label: FAST_AUDITOR_LABELS.handbook, icon: BookOpen, on: true, why: "always on — your handbook" },
    {
      id: "legal",
      label: FAST_AUDITOR_LABELS.legal,
      icon: Scale,
      on: packs.includes("swedish-law") || packs.includes("gdpr"),
      why: "Swedish law and/or GDPR pack",
    },
    { id: "eu-ai-act", label: FAST_AUDITOR_LABELS["eu-ai-act"], icon: Landmark, on: packs.includes("eu-ai-act"), why: "EU AI Act pack" },
  ];

  const handbookEdited = handbook !== initialHandbook;
  const handbookLines = handbook.split("\n").length;

  function onHandbookChange(next: string) {
    setHandbook(next);
    setClaudeDraftConfig(null);
    setStatusNote(null);
  }

  async function callOnboarding(
    action: "compile" | "apply" | "reset",
    opts: { useLlm?: boolean; clearRollingState?: boolean } = {},
  ) {
    const busyKey = action === "apply" ? (opts.clearRollingState ? "apply-clear" : "apply-keep") : action;
    setBusyAction(busyKey);
    setErrorMsg(null);
    setStatusNote(null);
    try {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          handbookMarkdown: handbook,
          compliancePacks: packs,
          reviewLevel,
          agentReviewLevels,
          useLlm: opts.useLlm === true,
          clearRollingState: opts.clearRollingState === true,
          compiledConfig: action === "apply" && claudeDraftConfig ? claudeDraftConfig : undefined,
        }),
      });
      const body = (await res.json()) as OnboardingPayload;
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      if (typeof body.rollingStateSize === "number") setRollingStateSize(body.rollingStateSize);
      if (action === "reset") {
        setHandbook(body.handbook);
        setPacks([...DEFAULT_COMPLIANCE_PACKS]);
        const resetLv = isValidReviewLevel(body.config.reviewLevel) ? body.config.reviewLevel : DEFAULT_REVIEW_LEVEL;
        const resetAgentLv = sanitizeAgentReviewLevels(body.config.agentReviewLevels);
        setReviewLevel(resetLv);
        setStoredReviewLevel(resetLv);
        setAgentReviewLevels(resetAgentLv);
        setStoredAgentReviewLevels(resetAgentLv);
        setClaudeDraftConfig(null);
        setFreshMode(false);
        setAppliedState({
          handbook: body.handbook,
          packsKey: [...DEFAULT_COMPLIANCE_PACKS].sort().join(","),
          reviewLevel: resetLv,
          agentLevelsKey: JSON.stringify(resetAgentLv),
          isCustom: false,
        });
        setStatusNote("Reset to default handbook, regulatory packs, and 3-day demo rolling state.");
        onApplied?.();
      } else if (action === "compile") {
        setClaudeDraftConfig(body.config);
        setStatusNote(
          body.note ?? (body.usedLlm ? "Compiled rolling-state thresholds with Claude — activate below to apply on the live gateway." : "Compiled from handbook."),
        );
      } else {
        const cleared = opts.clearRollingState === true;
        const appliedLv = isValidReviewLevel(body.config.reviewLevel) ? body.config.reviewLevel : reviewLevel;
        const appliedAgentLv = sanitizeAgentReviewLevels(body.config.agentReviewLevels);
        setStoredReviewLevel(appliedLv);
        setAgentReviewLevels(appliedAgentLv);
        setStoredAgentReviewLevels(appliedAgentLv);
        setFreshMode(cleared);
        setAppliedState({
          handbook,
          packsKey: [...body.config.compliancePacks].sort().join(","),
          reviewLevel: appliedLv,
          agentLevelsKey: JSON.stringify(appliedAgentLv),
          isCustom: true,
        });
        setStatusNote(
          body.note ??
            (cleared
              ? "Activated handbook & cleared all previous rolling state (0 prior events on live gateway)."
              : "Applied handbook & compiled rolling state (existing rolling state kept)."),
        );
        onApplied?.();
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* ------------------------------------------------------------ left: Policy & Auto-generated Rolling State */}
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader
            icon={Plug}
            title="1. Always-on guardrails & handbook"
            subtitle="Company Handbook, Swedish Law, GDPR, and the EU AI Act are always active. Edit your handbook rules and review range below."
          />

          <div className="mb-4 grid gap-2 sm:grid-cols-2">
            {GUARDRAILS.map((g) => (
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
            <ReviewLevelSlider
              value={reviewLevel}
              onChange={(next) => {
                setReviewLevel(next);
                setStatusNote(null);
              }}
              compact
            />
            <AgentReviewLevelsDropdown
              defaultLevel={reviewLevel}
              value={agentReviewLevels}
              onChange={(next) => {
                setAgentReviewLevels(next);
                setStatusNote(null);
              }}
            />
          </div>

          <textarea
            value={handbook}
            onChange={(e) => onHandbookChange(e.target.value)}
            spellCheck={false}
            rows={14}
            aria-label="Company handbook markdown"
            className={cn(INPUT, "resize-y font-mono text-[14px] leading-relaxed")}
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
              <Button size="sm" variant="secondary" icon={Download} onClick={() => download("company-handbook.md", handbook, "text/markdown;charset=utf-8")}>
                Download .md
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={busyAction === "apply-clear" ? LoaderCircle : CheckCircle2}
                disabled={busyAction !== null}
                onClick={() => void callOnboarding("apply", { clearRollingState: true })}
              >
                {busyAction === "apply-clear" ? "Activating…" : "Activate handbook & clear rolling state"}
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={Cpu}
            title="2. Auto-generated Rolling State"
            subtitle="Compiled from the handbook + enabled statutory floors (always keeps employee worktime & legal minimums active)"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {rollingStateSize !== null ? (
                  <Badge tone={freshMode && rollingStateSize === 0 ? "accent" : "neutral"} size="sm">
                    Rolling state: {rollingStateSize} events{freshMode ? " (fresh)" : ""}
                  </Badge>
                ) : null}
                {hasUnsavedChanges ? (
                  <Badge tone="escalate" size="sm">
                    Unsaved changes
                  </Badge>
                ) : (
                  <Badge tone="allow" icon={CheckCircle2} size="sm">
                    Active on gateway
                  </Badge>
                )}
              </div>
            }
          />

          {activeConfig.provenance.length > 0 ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {activeConfig.provenance.map((item) => {
                const badge = SOURCE_BADGE[item.source];
                return (
                  <div key={item.field} className="flex flex-col gap-1 rounded-xl border border-line bg-panel-2/60 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-medium text-ink-2">{item.label}</span>
                      <Badge tone={badge.tone} size="sm">
                        {badge.label}
                      </Badge>
                    </div>
                    <div className="text-base font-semibold text-ink">{item.value}</div>
                    <div className="text-[13px] text-ink-3">{item.citation}</div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="rounded-xl border border-line bg-panel-2/40 px-3.5 py-3 text-[15px] text-ink-2">
              No rolling-state rules active. Add policies to the handbook or enable a regulatory pack above.
            </p>
          )}

          {activeConfig.suspendedVendors.length > 0 ? (
            <div className="mt-3 rounded-xl border border-flag-line bg-flag-bg px-3.5 py-2.5 text-[15px]">
              <span className="font-semibold text-flag-ink">Suspended vendors in rolling state: </span>
              <span className="text-ink">
                {activeConfig.suspendedVendors.map((v) => `${v.name} (${v.ruleRef})`).join(", ")}
              </span>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              icon={busyAction === "apply-clear" ? LoaderCircle : CheckCircle2}
              disabled={busyAction !== null}
              onClick={() => void callOnboarding("apply", { clearRollingState: true })}
            >
              {busyAction === "apply-clear" ? "Activating…" : "Activate handbook & clear rolling state"}
            </Button>
            <Button
              variant="secondary"
              icon={busyAction === "apply-keep" ? LoaderCircle : CheckCircle2}
              disabled={busyAction !== null}
              onClick={() => void callOnboarding("apply", { clearRollingState: false })}
            >
              {busyAction === "apply-keep" ? "Applying…" : "Apply (keep existing rolling state)"}
            </Button>
            <Button
              variant="secondary"
              icon={busyAction === "compile" ? LoaderCircle : Sparkles}
              disabled={busyAction !== null || heuristicOnly}
              title={heuristicOnly ? "Turn off “Fast mode, no AI cost” in Settings to extract with Claude" : "Use Claude to extract rules from free-form handbook prose"}
              onClick={() => void callOnboarding("compile", { useLlm: true })}
            >
              {busyAction === "compile" ? "Extracting…" : "Extract with Claude"}
            </Button>
            {appliedState?.isCustom || handbookEdited ? (
              <Button
                variant="ghost"
                icon={RotateCcw}
                disabled={busyAction !== null}
                onClick={() => void callOnboarding("reset")}
              >
                Reset to default
              </Button>
            ) : null}
          </div>

          {statusNote ? (
            <p className="mt-3 rounded-lg border border-ok-line bg-ok-bg px-3 py-2 text-[15px] text-ok-ink">
              {statusNote}
            </p>
          ) : null}
          {errorMsg ? (
            <p role="alert" className="mt-3 rounded-lg border border-flag-line bg-flag-bg px-3 py-2 text-[15px] text-flag-ink">
              {errorMsg}
            </p>
          ) : null}

          <details className="mt-4 rounded-xl border border-line bg-panel-2/40 p-3">
            <summary className="flex cursor-pointer items-center justify-between text-base font-medium text-ink-2">
              <span>Inspect compiled rolling-state-config.json</span>
              <Button
                size="sm"
                variant="ghost"
                icon={FileDown}
                onClick={(e) => {
                  e.preventDefault();
                  download("rolling-state-config.json", prettyJson(activeConfig), "application/json");
                }}
              >
                Download JSON
              </Button>
            </summary>
            <div className="mt-3">
              <CodeBlock title="rolling-state-config.json" code={prettyJson(activeConfig)} maxHeightClass="max-h-72" copyLabel="Copy config" />
            </div>
          </details>
        </Card>
      </div>

      {/* ------------------------------------------------------------ right: Connect & Test */}
      <div className="flex flex-col gap-5 xl:sticky xl:top-5">
        <Card>
          <StepTitle n={3} title="Connect & install managed settings" icon={Settings} />

          <div className="mb-4">
            <label className="block text-base font-medium text-ink-2" htmlFor="gw-base">
              <span className="inline-flex items-center gap-1.5">
                <Globe aria-hidden className="size-4 text-accent" />
                Gateway base URL
              </span>
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="gw-base"
                className={cn(INPUT, "font-mono")}
                value={baseUrlInput ?? origin}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                spellCheck={false}
                inputMode="url"
              />
              {baseUrlInput !== null ? (
                <Button variant="ghost" icon={RotateCcw} onClick={() => setBaseUrlInput(null)} aria-label="Reset to this page's origin">
                  Reset
                </Button>
              ) : null}
            </div>
            <p className="mt-1.5 text-[14px] text-ink-2">
              Hooks POST to <code className="font-mono text-ink">{preUrl}</code>,{" "}
              <code className="font-mono text-ink">{postUrl}</code> and{" "}
              <code className="font-mono text-ink">{failureUrl}</code>
            </p>
          </div>

          <div className="mb-4">
            <label className="block text-base font-medium text-ink-2" htmlFor="agent-identity">
              Agent identity / department (Overview team routing)
            </label>
            <select
              id="agent-identity"
              className={cn(INPUT, "mt-1.5")}
              value={agentIdentity}
              onChange={(e) => setAgentIdentity(e.target.value)}
            >
              <option value="auto">Auto-route by tool (HR, Economy, Marketing, Ops, Engineering)</option>
              <option value="env">Shared config via $CLAUDE_AGENT_ROLE env var (recommended for 5+ agents)</option>
              <option value="hr-agent">HR Agent (hr-agent)</option>
              <option value="finance-agent">Economy / Finance Agent (finance-agent)</option>
              <option value="ops-agent">Operations Agent (ops-agent)</option>
              <option value="marketing-agent">Marketing Agent (marketing-agent)</option>
              <option value="ceo-agent">CEO Agent (ceo-agent)</option>
              <option value="engineering-agent">Engineering Agent (engineering-agent)</option>
            </select>
            <p className="mt-1.5 text-[13px] text-ink-3">
              Sends <code className="font-mono text-ink-2">X-Agent-Id</code> / <code className="font-mono text-ink-2">?agent=</code> on every hook so calls from multiple agents route to their team filter in Overview.
            </p>
          </div>

          <div className="mb-4 rounded-xl border border-line bg-panel-2/60 p-3">
            <div className="mb-2 text-[15px] font-semibold text-ink">Active gate auditors</div>
            <ul className="flex flex-wrap gap-2">
              {activeAuditors.map((a) => (
                <li key={a.id}>
                  <Badge tone={a.on ? "allow" : "neutral"} icon={a.icon} title={a.why}>
                    {a.label}
                    {a.on ? "" : " (off)"}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>

          <details className="mb-4 rounded-xl border border-line bg-panel-2/40 p-3">
            <summary className="flex cursor-pointer items-center justify-between text-base font-medium text-ink-2">
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal aria-hidden className="size-4 text-accent" />
                Hook options (timeout {effectiveTimeout}s · {failClosed ? "fail closed" : "fail open"} · matcher {effectiveMatcher})
              </span>
            </summary>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <label className="block">
                <span className="text-base font-medium text-ink-2">PreToolUse timeout (seconds)</span>
                <input
                  type="number"
                  min={1}
                  max={600}
                  className={cn(INPUT, "mt-1.5")}
                  value={Number.isFinite(timeoutSec) ? timeoutSec : ""}
                  onChange={(e) => setTimeoutSec(e.target.valueAsNumber)}
                />
              </label>
              <label className="block">
                <span className="text-base font-medium text-ink-2">Tool matcher</span>
                <input
                  className={cn(INPUT, "mt-1.5 font-mono")}
                  value={matcher}
                  onChange={(e) => setMatcher(e.target.value)}
                  spellCheck={false}
                  placeholder="*"
                />
              </label>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <Toggle
                checked={failClosed}
                onChange={setFailClosed}
                label={failClosed ? "Fail closed (onFailure: block)" : "Fail open (onFailure: continue)"}
                description="Block tool calls if the gateway is unreachable or times out."
              />
              <Toggle
                checked={asyncLogger}
                onChange={setAsyncLogger}
                label="Async logger (command hook)"
                description="PostToolUse and PostToolUseFailure via a background curl."
              />
            </div>
            <div className="mt-3 flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                icon={FileDown}
                onClick={() => download("gateway-config.json", prettyJson(onboardingConfig), "application/json")}
              >
                Download gateway-config.json
              </Button>
            </div>
          </details>

          <CodeBlock title="managed-settings.json" code={settingsJson} maxHeightClass="max-h-80" copyLabel="Copy JSON" />

          <div className="mt-4">
            <div className="mb-2 text-base font-semibold text-ink">Where it goes (requires admin rights)</div>
            <ul className="flex flex-col gap-2">
              {(Object.keys(MANAGED_SETTINGS_PATHS) as Array<keyof typeof MANAGED_SETTINGS_PATHS>).map((os) => (
                <li key={os} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel-2/60 px-3 py-2">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="w-28 shrink-0 text-base font-semibold text-ink">{OS_LABELS[os]}</span>
                    <code className="break-all font-mono text-[15px] text-ink">{MANAGED_SETTINGS_PATHS[os]}</code>
                  </span>
                  <CopyButton text={MANAGED_SETTINGS_PATHS[os]} />
                </li>
              ))}
            </ul>
          </div>

          <ul className="mt-4 flex flex-col gap-2 text-[15px]">
            <li className="flex items-start gap-2.5 rounded-xl border border-ok-line bg-ok-bg px-3 py-2">
              <Lock aria-hidden className="mt-0.5 size-5 shrink-0 text-clear" />
              <span className="text-ink">
                <b>The agent cannot switch off its own oversight.</b> <code className="font-mono">allowManagedHooksOnly</code> blocks user/project
                hooks and <code className="font-mono">allowedHttpHookUrls</code> pins HTTP hooks to this gateway.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl border border-line bg-panel-2/60 px-3 py-2">
              <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
              <span className="text-ink">
                <code className="font-mono">onFailure</code> needs Claude Code ≥ 2.1.295; <code className="font-mono">timeout</code> is in seconds.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl border border-line bg-panel-2/60 px-3 py-2">
              <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
              <span className="text-ink">
                Gateway replies: <code className="font-mono">{"{}"}</code> = allow · <code className="font-mono">deny</code> = blocked ·{" "}
                <code className="font-mono">ask</code> = human approval.
              </span>
            </li>
          </ul>
        </Card>

        <Card>
          <CardHeader
            icon={Terminal}
            title="Test it from a terminal"
            subtitle="POSTs a sample PreToolUse payload against your active rolling state"
            actions={
              <label className="flex items-center gap-2 text-base text-ink-2">
                Sample
                <select
                  value={samplePresetId}
                  onChange={(e) => setSamplePresetId(e.target.value)}
                  className="max-w-[16rem] rounded-xl border border-line-strong bg-panel-2 px-3 py-2 text-base text-ink outline-none focus:border-series-1"
                >
                  {PRESETS.map((p) => (
                    <option key={p.presetId} value={p.presetId}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            }
          />
          <CodeBlock title="bash" code={curlCmd} maxHeightClass="max-h-56" copyLabel="Copy command" />
          <p className="mt-2 text-[15px] text-ink-2">
            Default expected reply: <b className="text-ink">{samplePreset.expected}</b>
            {samplePreset.expected === "ALLOWED" ? " → {}" : samplePreset.expected === "BLOCKED" ? " → permissionDecision: deny" : " → permissionDecision: ask"}
          </p>
        </Card>
      </div>
    </div>
  );
}
