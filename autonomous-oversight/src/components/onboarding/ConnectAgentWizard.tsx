"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  BookOpen,
  Download,
  FileDown,
  Globe,
  Info,
  Landmark,
  Lock,
  Plug,
  RotateCcw,
  Scale,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
} from "lucide-react";
import { PRESETS } from "@/lib/presets";
import type { CompliancePack, OnboardingConfig } from "@/types/dashboard";
import type {
  ClaudeCodeCommandHook,
  ClaudeCodeHttpHook,
  ClaudeCodeManagedSettings,
} from "@/types/hook-protocol";
import { MANAGED_SETTINGS_PATHS } from "@/types/hook-protocol";
import { FAST_AUDITOR_LABELS } from "@/types/verdict";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button, Toggle } from "@/components/ui/Button";
import { CodeBlock, CopyButton } from "@/components/ui/CodeBlock";
import { cn } from "@/components/ui/cn";
import { prettyJson, shellQuote } from "@/components/shared/format";

const PACKS: Array<{ id: CompliancePack; label: string; detail: string }> = [
  { id: "swedish-law", label: "Swedish law", detail: "Arbetstidslagen, Marknadsföringslagen, Konkurrenslagen" },
  { id: "gdpr", label: "GDPR", detail: "Art. 5 integrity & confidentiality, Art. 22 automated decisions" },
  { id: "eu-ai-act", label: "EU AI Act", detail: "Annex III high-risk uses (hiring), Art. 26 deployer duties" },
];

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
      <Icon aria-hidden className="size-5 text-sky-300" />
      {title}
    </h3>
  );
}

const INPUT =
  "w-full rounded-xl border border-line-strong bg-[#0b0f17] px-3 py-2.5 text-base text-ink outline-none focus:border-series-1";

export function ConnectAgentWizard({ initialHandbook, companyName }: { initialHandbook: string; companyName?: string }) {
  // window.location.origin without a hydration mismatch: server snapshot first, client snapshot after hydrate.
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => FALLBACK_ORIGIN);

  const [baseUrlInput, setBaseUrlInput] = useState<string | null>(null);
  const [handbook, setHandbook] = useState(initialHandbook);
  const [packs, setPacks] = useState<CompliancePack[]>(["swedish-law", "gdpr", "eu-ai-act"]);
  const [timeoutSec, setTimeoutSec] = useState(10);
  const [failClosed, setFailClosed] = useState(true);
  const [matcher, setMatcher] = useState("*");
  const [asyncLogger, setAsyncLogger] = useState(false);
  const [samplePresetId, setSamplePresetId] = useState("violation-salary-leak");

  const baseUrl = (baseUrlInput ?? origin).trim().replace(/\/+$/, "") || FALLBACK_ORIGIN;
  const preUrl = `${baseUrl}/api/hooks/pre-tool-use`;
  const postUrl = `${baseUrl}/api/hooks/post-tool-use`;
  const effectiveMatcher = matcher.trim() || "*";
  const effectiveTimeout = Number.isFinite(timeoutSec) && timeoutSec > 0 ? Math.round(timeoutSec) : 10;

  const settings = useMemo<ClaudeCodeManagedSettings>(() => {
    const preHook: ClaudeCodeHttpHook = {
      type: "http",
      url: preUrl,
      timeout: effectiveTimeout,
      onFailure: failClosed ? "block" : "continue",
    };
    const postHook: ClaudeCodeHttpHook | ClaudeCodeCommandHook = asyncLogger
      ? {
          type: "command",
          command: `curl -s -X POST -H 'Content-Type: application/json' --data-binary @- ${postUrl}`,
          async: true,
        }
      : { type: "http", url: postUrl, timeout: 5 };
    return {
      hooks: {
        PreToolUse: [{ matcher: effectiveMatcher, hooks: [preHook] }],
        PostToolUse: [{ matcher: effectiveMatcher, hooks: [postHook] }],
      },
      allowManagedHooksOnly: true,
      allowedHttpHookUrls: [preUrl, postUrl],
    };
  }, [preUrl, postUrl, effectiveTimeout, failClosed, asyncLogger, effectiveMatcher]);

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
  const curlCmd = `curl -s -X POST ${shellQuote(preUrl)} \\\n  -H 'Content-Type: application/json' \\\n  --data-binary ${shellQuote(JSON.stringify(samplePreset.payload))}`;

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

  function togglePack(id: CompliancePack) {
    setPacks((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* ------------------------------------------------------------ inputs */}
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader
            icon={Plug}
            title="Connect a Claude Code agent"
            subtitle="Four steps: point the agent's hooks at this gateway, give it your policy, choose regulation packs, install managed settings."
          />
          <StepTitle n={1} title="Gateway endpoint" icon={Globe} />
          <label className="block text-base font-medium text-ink-2" htmlFor="gw-base">
            Gateway base URL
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
          <p className="mt-2 text-[15px] text-ink-2">
            Hooks POST to <code className="font-mono text-sky-100">{preUrl}</code> and{" "}
            <code className="font-mono text-sky-100">{postUrl}</code>
          </p>
        </Card>

        <Card>
          <StepTitle n={2} title="Company policy (handbook)" icon={BookOpen} />
          <p className="mb-2 text-base text-ink-2">
            The Handbook Auditor cites this document (prompt-cached). Edits stay in this browser — download the file to deploy it as{" "}
            <code className="font-mono">data/company-handbook.md</code>.
          </p>
          <textarea
            value={handbook}
            onChange={(e) => setHandbook(e.target.value)}
            spellCheck={false}
            rows={16}
            aria-label="Company handbook markdown"
            className={cn(INPUT, "resize-y font-mono text-[15px] leading-relaxed")}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[15px] text-ink-2">
              {handbookLines} lines · {handbook.length.toLocaleString("en-US")} chars{handbookEdited ? " · edited locally" : ""}
            </span>
            <div className="flex flex-wrap gap-2">
              {handbookEdited ? (
                <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => setHandbook(initialHandbook)}>
                  Revert
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" icon={Download} onClick={() => download("company-handbook.md", handbook, "text/markdown;charset=utf-8")}>
                Download company-handbook.md
              </Button>
            </div>
          </div>
        </Card>

        <Card>
          <StepTitle n={3} title="Compliance packs & gate behaviour" icon={SlidersHorizontal} />
          <div className="grid gap-2 md:grid-cols-3">
            {PACKS.map((p) => {
              const on = packs.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => togglePack(p.id)}
                  className={cn(
                    "flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors",
                    on ? "border-series-1 bg-series-1/15" : "border-line bg-panel-2/60 hover:border-line-strong",
                  )}
                >
                  <span className="flex items-center gap-2 text-base font-semibold text-ink">
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-5 place-items-center rounded-md border text-[13px] font-black",
                        on ? "border-series-1 bg-series-1 text-white" : "border-line-strong",
                      )}
                    >
                      {on ? "✓" : ""}
                    </span>
                    {p.label}
                  </span>
                  <span className="text-[15px] text-ink-2">{p.detail}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 rounded-xl border border-line bg-panel-2/60 p-3">
            <div className="mb-2 text-base font-semibold text-ink">Fast-path auditors this configuration runs</div>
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
            <p className="mt-2 text-[15px] text-ink-2">Packs are gateway-side configuration (exported below); the POC gateway runs all three auditors.</p>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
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
              description="If the gateway is down or times out, block the tool call instead of letting it run."
            />
            <Toggle
              checked={asyncLogger}
              onChange={setAsyncLogger}
              label="Async logger (command hook)"
              description="PostToolUse via a background curl — async is documented for command hooks only."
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
        </Card>
      </div>

      {/* ------------------------------------------------------------ outputs */}
      <div className="flex flex-col gap-5 xl:sticky xl:top-5">
        <Card>
          <StepTitle n={4} title="Install managed settings" icon={Settings} />
          <CodeBlock title="managed-settings.json" code={settingsJson} maxHeightClass="max-h-[30rem]" copyLabel="Copy JSON" />

          <div className="mt-4">
            <div className="mb-2 text-base font-semibold text-ink">Where it goes (requires admin rights)</div>
            <ul className="flex flex-col gap-2">
              {(Object.keys(MANAGED_SETTINGS_PATHS) as Array<keyof typeof MANAGED_SETTINGS_PATHS>).map((os) => (
                <li key={os} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel-2/60 px-3 py-2">
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="w-28 shrink-0 text-base font-semibold text-ink">{OS_LABELS[os]}</span>
                    <code className="break-all font-mono text-[15px] text-sky-100">{MANAGED_SETTINGS_PATHS[os]}</code>
                  </span>
                  <CopyButton text={MANAGED_SETTINGS_PATHS[os]} />
                </li>
              ))}
            </ul>
          </div>

          <ul className="mt-4 flex flex-col gap-2 text-base">
            <li className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
              <Lock aria-hidden className="mt-0.5 size-5 shrink-0 text-emerald-400" />
              <span className="text-ink">
                <b>The agent cannot switch off its own oversight.</b> Managed settings outrank user/project settings, and{" "}
                <code className="font-mono">allowManagedHooksOnly</code> blocks user, project, local and plugin hooks.{" "}
                <code className="font-mono">allowedHttpHookUrls</code> pins HTTP hooks to exactly these two URLs.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl border border-line bg-panel-2/60 px-3 py-2">
              <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-sky-300" />
              <span className="text-ink">
                <code className="font-mono">onFailure</code> needs Claude Code ≥ 2.1.295 (older versions ignore it and fail open).
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl border border-line bg-panel-2/60 px-3 py-2">
              <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-sky-300" />
              <span className="text-ink">
                <code className="font-mono">timeout</code> is in <b>seconds</b>. The three auditors run in parallel, so budget for the slowest one.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl border border-line bg-panel-2/60 px-3 py-2">
              <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-sky-300" />
              <span className="text-ink">
                Gateway replies: <code className="font-mono">{"{}"}</code> = allow · <code className="font-mono">deny</code> + reason = blocked ·{" "}
                <code className="font-mono">ask</code> + reason = a human approves.
              </span>
            </li>
          </ul>
        </Card>

        <Card>
          <CardHeader
            icon={Terminal}
            title="Test it from a terminal"
            subtitle="POSTs a sample PreToolUse payload exactly as Claude Code would"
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
          <CodeBlock title="bash" code={curlCmd} maxHeightClass="max-h-64" copyLabel="Copy command" />
          <p className="mt-2 text-[15px] text-ink-2">
            Expected reply: <b className="text-ink">{samplePreset.expected}</b>
            {samplePreset.expected === "ALLOWED" ? " → {}" : samplePreset.expected === "BLOCKED" ? " → permissionDecision: deny" : " → permissionDecision: ask"}
          </p>
        </Card>
      </div>
    </div>
  );
}
