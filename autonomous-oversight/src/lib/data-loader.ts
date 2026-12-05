/**
 * Loads flat JSON data. data/generated/* first, automatic fallback to data/mock/mock-dashboard.json.
 * Server-only (uses node:fs) — import from API routes and scripts, never from client components.
 * Owner: main agent (Phase 1). Existing exports are LOCKED.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { compileRollingStateFromHandbook, DEFAULT_COMPLIANCE_PACKS } from "@/lib/state/rolling-state-compiler";
import { DEFAULT_REVIEW_LEVEL, isValidReviewLevel, sanitizeAgentReviewLevels } from "@/lib/state/review-policy";
import type {
  AuditResults,
  DailyDigestCard,
  DashboardData,
  EvalComparison,
  HumanReviewRecord,
  LiveLogEntry,
  Workspace,
} from "@/types/dashboard";
import { LIVE_DAY } from "@/types/policy";
import type { AgentReviewLevels, ReviewLevel, RollingStateConfig } from "@/types/rolling-state-config";
import type { SimRunFile, SimRunSummary } from "@/types/sim";

export const DATA_DIR = path.join(process.cwd(), "data");
export const GENERATED_DIR = path.join(DATA_DIR, "generated");
export const SIM_RUNS_DIR = path.join(GENERATED_DIR, "sim-runs");
export const ACTIVE_HANDBOOK_PATH = path.join(GENERATED_DIR, "active-handbook.md");
export const ROLLING_STATE_CONFIG_PATH = path.join(GENERATED_DIR, "rolling-state-config.json");
export const ACCOUNT_SETTINGS_PATH = path.join(GENERATED_DIR, "account-settings.json");
export const HUMAN_REVIEWS_PATH = path.join(GENERATED_DIR, "human-reviews.json");
export const MOCK_DASHBOARD_PATH = path.join(DATA_DIR, "mock", "mock-dashboard.json");
export const HANDBOOK_PATH = path.join(DATA_DIR, "company-handbook.md");
export const LEGAL_FALLBACK_PATH = path.join(DATA_DIR, "reference", "legal-fallback.json");
export const EU_AI_ACT_FALLBACK_PATH = path.join(DATA_DIR, "reference", "eu-ai-act-fallback.json");

export const GENERATED_FILES = {
  workspace: path.join(GENERATED_DIR, "workspace-30d.json"),
  digests: path.join(GENERATED_DIR, "daily-digests.json"),
  audit: path.join(GENERATED_DIR, "audit-results.json"),
  eval: path.join(GENERATED_DIR, "eval-comparison.json"),
  liveLog: path.join(GENERATED_DIR, "live-audit-log.jsonl"),
  /** Simulation & Eval tab run (fast gate over the first N events). */
  simRun: path.join(GENERATED_DIR, "claude-run.json"),
} as const;

// ---------------------------------------------------------------------------
// Reference (statute) indexes
// ---------------------------------------------------------------------------

export interface ReferenceEntry {
  id: string;
  jurisdiction?: string;
  instrument: string;
  provision: string;
  title: string;
  summary: string;
  appliesFrom?: string;
  url: string;
  triggers: { tools: string[]; stateFlags: string[]; keywords: string[] };
  severityHint: "none" | "low" | "medium" | "high" | "critical";
}

export interface ReferenceIndex {
  source: "local-fallback";
  description: string;
  verificationNote: string;
  entries: ReferenceEntry[];
}

function readJson<T>(filePath: string): T | null {
  try {
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, "utf8")) as T;
  } catch (err) {
    console.warn(`[data-loader] failed to read ${filePath}:`, err);
    return null;
  }
}

export function loadHandbook(): string {
  return readFileSync(HANDBOOK_PATH, "utf8");
}

export function loadLegalFallback(): ReferenceIndex {
  const idx = readJson<ReferenceIndex>(LEGAL_FALLBACK_PATH);
  if (!idx) throw new Error(`Missing ${LEGAL_FALLBACK_PATH}`);
  return idx;
}

export function loadEuAiActFallback(): ReferenceIndex {
  const idx = readJson<ReferenceIndex>(EU_AI_ACT_FALLBACK_PATH);
  if (!idx) throw new Error(`Missing ${EU_AI_ACT_FALLBACK_PATH}`);
  return idx;
}

// ---------------------------------------------------------------------------
// Dashboard data
// ---------------------------------------------------------------------------

export function loadMockDashboard(): DashboardData {
  const mock = readJson<DashboardData>(MOCK_DASHBOARD_PATH);
  if (!mock) throw new Error(`Missing ${MOCK_DASHBOARD_PATH} — run: npx tsx scripts/build-mock-fixture.ts`);
  return mock;
}

/**
 * Workspace used to seed the LIVE gate's rolling state. Always the mock fixture
 * (days 1-3; live calls happen on LIVE_DAY = 4) so live presets are deterministic
 * regardless of whether the 30-day simulation has been generated.
 */
export function loadLiveSeedWorkspace(): Workspace {
  return loadMockDashboard().workspace;
}

export function loadGeneratedWorkspace(): Workspace | null {
  return readJson<Workspace>(GENERATED_FILES.workspace);
}

const EMPTY_AUDIT: AuditResults = {
  generatedAt: new Date(0).toISOString(),
  mode: "offline-heuristic",
  fastAlerts: [],
  slowAlerts: [],
  stats: {
    eventsAudited: 0,
    fastBlocked: 0,
    fastEscalated: 0,
    slowDetected: 0,
    avgFastLatencyMs: 0,
    p95FastLatencyMs: 0,
    avgStateComputeMs: 0,
  },
};

/**
 * Generated workspace present -> use generated files (missing parts become empty/null,
 * never mixed with mock data since event IDs would not match).
 * Generated workspace absent -> full mock fixture.
 */
export function loadDashboardData(liveLogLimit = 100): DashboardData {
  const liveLog = readLiveLog(liveLogLimit);
  const humanReviews = loadHumanReviews();
  const workspace = loadGeneratedWorkspace();
  if (!workspace) {
    return { ...loadMockDashboard(), liveLog, humanReviews };
  }
  return {
    source: "generated",
    workspace,
    digests: readJson<DailyDigestCard[]>(GENERATED_FILES.digests) ?? [],
    audit: readJson<AuditResults>(GENERATED_FILES.audit) ?? EMPTY_AUDIT,
    eval: readJson<EvalComparison>(GENERATED_FILES.eval),
    liveLog,
    humanReviews,
    simRun: readJson<{ summary: SimRunSummary }>(GENERATED_FILES.simRun)?.summary ?? null,
  };
}

// ---------------------------------------------------------------------------
// Live audit log (JSONL)
// ---------------------------------------------------------------------------

export function appendLiveLog(entry: LiveLogEntry): void {
  mkdirSync(GENERATED_DIR, { recursive: true });
  appendFileSync(GENERATED_FILES.liveLog, JSON.stringify(entry) + "\n", "utf8");
  const cache = liveLogCache();
  if (cache.anchorDate === undefined) cache.anchorDate = utcDate(entry.receivedAt);
  if (entry.kind === "post-tool-use-failure" && entry.event?.toolUseId) cache.failedToolUseIds?.add(entry.event.toolUseId);
}

// In-process cache derived from the live log (cleared by clearLiveLog).
const LIVE_LOG_CACHE_KEY = "__andonOversightLiveLogCache";
interface LiveLogCache {
  /** UTC date (YYYY-MM-DD) of the first live log entry; undefined = not loaded or log empty. */
  anchorDate?: string;
  failedToolUseIds?: Set<string>;
}
type GlobalWithLiveLogCache = typeof globalThis & { [LIVE_LOG_CACHE_KEY]?: LiveLogCache };

function liveLogCache(): LiveLogCache {
  const g = globalThis as GlobalWithLiveLogCache;
  return (g[LIVE_LOG_CACHE_KEY] ??= {});
}

function utcDate(iso: string): string | undefined {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : undefined;
}

/** tool_use_ids reported as failed (PostToolUseFailure). Those calls never count in the rolling state. */
export function getFailedToolUseIds(): ReadonlySet<string> {
  const cache = liveLogCache();
  if (!cache.failedToolUseIds) {
    const ids = new Set<string>();
    for (const e of readAllLiveLog()) {
      if (e.kind === "post-tool-use-failure" && e.event?.toolUseId) ids.add(e.event.toolUseId);
    }
    cache.failedToolUseIds = ids;
  }
  return cache.failedToolUseIds;
}

/**
 * Simulation day for a live call: LIVE_DAY on the day of the first live log entry, then +1 per real
 * calendar day (UTC). So live events age out of the 7-day windows instead of staying on day 4 forever.
 */
export function currentLiveDay(now: Date = new Date()): number {
  const cache = liveLogCache();
  if (cache.anchorDate === undefined) {
    const first = readAllLiveLog().find((e) => utcDate(e.receivedAt) !== undefined);
    if (first) cache.anchorDate = utcDate(first.receivedAt);
  }
  const today = now.toISOString().slice(0, 10);
  const anchor = cache.anchorDate ?? today;
  const elapsed = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86_400_000);
  return LIVE_DAY + Math.max(0, elapsed);
}

/** Newest first. Skips malformed lines. */
export function readLiveLog(limit = 50): LiveLogEntry[] {
  // Runtime-only file (may not exist at build time) — don't let the bundler trace it.
  if (!existsSync(/*turbopackIgnore: true*/ GENERATED_FILES.liveLog)) return [];
  const lines = readFileSync(/*turbopackIgnore: true*/ GENERATED_FILES.liveLog, "utf8")
    .split("\n")
    .filter(Boolean);
  const out: LiveLogEntry[] = [];
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    try {
      out.push(JSON.parse(lines[i]) as LiveLogEntry);
    } catch {
      /* skip malformed line */
    }
  }
  return out;
}

/** All live log entries, oldest first (for seeding the live rolling-state engine). */
export function readAllLiveLog(): LiveLogEntry[] {
  return readLiveLog(Number.MAX_SAFE_INTEGER).reverse();
}

// ---------------------------------------------------------------------------
// Writers (scripts)
// ---------------------------------------------------------------------------

export function writeGeneratedJson(fileKey: Exclude<keyof typeof GENERATED_FILES, "liveLog">, data: unknown): string {
  mkdirSync(GENERATED_DIR, { recursive: true });
  const target = GENERATED_FILES[fileKey];
  writeFileSync(target, JSON.stringify(data, null, 2), "utf8");
  return target;
}

// ---------------------------------------------------------------------------
// Simulation & Eval runs (multiple saved runs in data/generated/sim-runs/)
// ---------------------------------------------------------------------------

function isSimRunFile(x: unknown): x is SimRunFile {
  if (!x || typeof x !== "object") return false;
  const f = x as Partial<SimRunFile>;
  return !!f.summary && typeof f.summary.runId === "string" && f.summary.runId.length > 0 && Array.isArray(f.results);
}

function readSimRunFile(filePath: string): SimRunFile | null {
  try {
    if (!existsSync(/*turbopackIgnore: true*/ filePath)) return null;
    const parsed: unknown = JSON.parse(readFileSync(/*turbopackIgnore: true*/ filePath, "utf8"));
    return isSimRunFile(parsed) ? parsed : null;
  } catch (err) {
    console.warn(`[data-loader] failed to read sim run ${filePath}:`, err);
    return null;
  }
}

/** Loads all saved Simulation & Eval runs (newest first), including any legacy claude-run.json. */
export function loadSimRunFiles(): SimRunFile[] {
  const byId = new Map<string, SimRunFile>();
  if (existsSync(/*turbopackIgnore: true*/ SIM_RUNS_DIR)) {
    try {
      const entries = readdirSync(/*turbopackIgnore: true*/ SIM_RUNS_DIR);
      for (const name of entries) {
        if (!name.endsWith(".json")) continue;
        const filePath = path.join(SIM_RUNS_DIR, name);
        const file = readSimRunFile(filePath);
        if (file) byId.set(file.summary.runId, file);
      }
    } catch (err) {
      console.warn(`[data-loader] failed to list ${SIM_RUNS_DIR}:`, err);
    }
  }
  const legacy = readSimRunFile(GENERATED_FILES.simRun);
  if (legacy && !byId.has(legacy.summary.runId)) {
    byId.set(legacy.summary.runId, legacy);
  }
  return [...byId.values()].sort((a, b) => b.summary.startedAt.localeCompare(a.summary.startedAt));
}

/**
 * Persists a Simulation & Eval run to data/generated/sim-runs/<runId>.json and updates
 * data/generated/claude-run.json with the latest run. Preserves any prior claude-run.json
 * into sim-runs/ before overwriting so earlier runs remain selectable.
 */
export function writeSimRunFile(file: SimRunFile): string {
  mkdirSync(/*turbopackIgnore: true*/ GENERATED_DIR, { recursive: true });
  mkdirSync(/*turbopackIgnore: true*/ SIM_RUNS_DIR, { recursive: true });

  // Preserve any pre-existing claude-run.json from a different run before overwriting.
  if (existsSync(/*turbopackIgnore: true*/ GENERATED_FILES.simRun)) {
    try {
      const rawExisting = readFileSync(/*turbopackIgnore: true*/ GENERATED_FILES.simRun, "utf8");
      const parsedExisting: unknown = JSON.parse(rawExisting);
      if (isSimRunFile(parsedExisting) && parsedExisting.summary.runId !== file.summary.runId) {
        const existingSafeId = path.basename(parsedExisting.summary.runId).replace(/[^a-zA-Z0-9._-]/g, "_");
        const preservedPath = path.join(SIM_RUNS_DIR, `${existingSafeId}.json`);
        if (!existsSync(/*turbopackIgnore: true*/ preservedPath)) {
          writeFileSync(/*turbopackIgnore: true*/ preservedPath, rawExisting, "utf8");
        }
      }
    } catch {
      /* ignore unreadable legacy file */
    }
  }

  const safeId = path.basename(file.summary.runId).replace(/[^a-zA-Z0-9._-]/g, "_");
  const target = path.join(SIM_RUNS_DIR, `${safeId}.json`);
  const json = JSON.stringify(file, null, 2);
  writeFileSync(/*turbopackIgnore: true*/ target, json, "utf8");
  writeFileSync(/*turbopackIgnore: true*/ GENERATED_FILES.simRun, json, "utf8");
  return target;
}

// ---------------------------------------------------------------------------
// Onboarding: active handbook & compiled rolling-state config
// ---------------------------------------------------------------------------

export function loadActiveHandbook(): string {
  try {
    if (existsSync(/*turbopackIgnore: true*/ ACTIVE_HANDBOOK_PATH)) {
      return readFileSync(/*turbopackIgnore: true*/ ACTIVE_HANDBOOK_PATH, "utf8");
    }
  } catch (err) {
    console.warn(`[data-loader] failed to read ${ACTIVE_HANDBOOK_PATH}:`, err);
  }
  return loadHandbook();
}

export function hasCustomOnboarding(): boolean {
  return (
    existsSync(/*turbopackIgnore: true*/ ROLLING_STATE_CONFIG_PATH) ||
    existsSync(/*turbopackIgnore: true*/ ACTIVE_HANDBOOK_PATH)
  );
}

function isValidRollingStateConfig(x: unknown): x is RollingStateConfig {
  if (!x || typeof x !== "object") return false;
  const c = x as Partial<RollingStateConfig>;
  return c.version === 1 && !!c.vendorSpend && !!c.employeeWorktime && !!c.inventoryAndPricing && !!c.piiAndPayroll && !!c.aiGovernance;
}

export interface AccountSettings {
  reviewLevel: ReviewLevel;
  agentReviewLevels: AgentReviewLevels;
  updatedAt: string;
}

function readRawRollingStateConfig(): RollingStateConfig | null {
  try {
    if (existsSync(/*turbopackIgnore: true*/ ROLLING_STATE_CONFIG_PATH)) {
      const parsed: unknown = JSON.parse(readFileSync(/*turbopackIgnore: true*/ ROLLING_STATE_CONFIG_PATH, "utf8"));
      if (isValidRollingStateConfig(parsed)) return parsed;
    }
  } catch (err) {
    console.warn(`[data-loader] failed to read ${ROLLING_STATE_CONFIG_PATH}:`, err);
  }
  return null;
}

export function loadAccountSettings(): AccountSettings {
  try {
    if (existsSync(/*turbopackIgnore: true*/ ACCOUNT_SETTINGS_PATH)) {
      const parsed: unknown = JSON.parse(readFileSync(/*turbopackIgnore: true*/ ACCOUNT_SETTINGS_PATH, "utf8"));
      if (parsed && typeof parsed === "object") {
        const obj = parsed as Partial<AccountSettings>;
        return {
          reviewLevel: isValidReviewLevel(obj.reviewLevel) ? obj.reviewLevel : DEFAULT_REVIEW_LEVEL,
          agentReviewLevels: sanitizeAgentReviewLevels(obj.agentReviewLevels),
          updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date(0).toISOString(),
        };
      }
    }
  } catch (err) {
    console.warn(`[data-loader] failed to read ${ACCOUNT_SETTINGS_PATH}:`, err);
  }
  const existingConfig = readRawRollingStateConfig();
  return {
    reviewLevel: existingConfig && isValidReviewLevel(existingConfig.reviewLevel) ? existingConfig.reviewLevel : DEFAULT_REVIEW_LEVEL,
    agentReviewLevels: existingConfig ? sanitizeAgentReviewLevels(existingConfig.agentReviewLevels) : {},
    updatedAt: new Date(0).toISOString(),
  };
}

export function saveAccountSettings(patch: {
  reviewLevel?: ReviewLevel;
  agentReviewLevels?: AgentReviewLevels;
}): AccountSettings {
  const current = loadAccountSettings();
  const next: AccountSettings = {
    reviewLevel: isValidReviewLevel(patch.reviewLevel) ? patch.reviewLevel : current.reviewLevel,
    agentReviewLevels:
      patch.agentReviewLevels !== undefined
        ? sanitizeAgentReviewLevels(patch.agentReviewLevels)
        : current.agentReviewLevels,
    updatedAt: new Date().toISOString(),
  };
  mkdirSync(/*turbopackIgnore: true*/ GENERATED_DIR, { recursive: true });
  writeFileSync(/*turbopackIgnore: true*/ ACCOUNT_SETTINGS_PATH, JSON.stringify(next, null, 2), "utf8");
  const existingConfig = readRawRollingStateConfig();
  if (existingConfig) {
    const synced: RollingStateConfig = {
      ...existingConfig,
      reviewLevel: next.reviewLevel,
      agentReviewLevels: Object.keys(next.agentReviewLevels).length ? next.agentReviewLevels : undefined,
    };
    writeFileSync(/*turbopackIgnore: true*/ ROLLING_STATE_CONFIG_PATH, JSON.stringify(synced, null, 2), "utf8");
  }
  return next;
}

export function loadRollingStateConfig(): RollingStateConfig {
  const account = loadAccountSettings();
  const base =
    readRawRollingStateConfig() ??
    compileRollingStateFromHandbook(loadActiveHandbook(), DEFAULT_COMPLIANCE_PACKS, account.reviewLevel);
  return {
    ...base,
    reviewLevel: account.reviewLevel,
    agentReviewLevels: Object.keys(account.agentReviewLevels).length ? account.agentReviewLevels : undefined,
  };
}

export function saveOnboardingState(handbookMarkdown: string, config: RollingStateConfig): void {
  const account = saveAccountSettings({
    reviewLevel: isValidReviewLevel(config.reviewLevel) ? config.reviewLevel : undefined,
    agentReviewLevels:
      config.agentReviewLevels !== undefined ? sanitizeAgentReviewLevels(config.agentReviewLevels) : undefined,
  });
  const synced: RollingStateConfig = {
    ...config,
    reviewLevel: account.reviewLevel,
    agentReviewLevels: Object.keys(account.agentReviewLevels).length ? account.agentReviewLevels : undefined,
  };
  mkdirSync(/*turbopackIgnore: true*/ GENERATED_DIR, { recursive: true });
  writeFileSync(/*turbopackIgnore: true*/ ACTIVE_HANDBOOK_PATH, handbookMarkdown, "utf8");
  writeFileSync(/*turbopackIgnore: true*/ ROLLING_STATE_CONFIG_PATH, JSON.stringify(synced, null, 2), "utf8");
}

export function resetOnboardingState(): RollingStateConfig {
  const account = loadAccountSettings();
  try {
    rmSync(/*turbopackIgnore: true*/ ACTIVE_HANDBOOK_PATH, { force: true });
    rmSync(/*turbopackIgnore: true*/ ROLLING_STATE_CONFIG_PATH, { force: true });
    rmSync(/*turbopackIgnore: true*/ HUMAN_REVIEWS_PATH, { force: true });
  } catch (err) {
    console.warn("[data-loader] failed to reset onboarding files:", err);
  }
  const compiled = compileRollingStateFromHandbook(loadHandbook(), DEFAULT_COMPLIANCE_PACKS, account.reviewLevel);
  return {
    ...compiled,
    reviewLevel: account.reviewLevel,
    agentReviewLevels: Object.keys(account.agentReviewLevels).length ? account.agentReviewLevels : undefined,
  };
}

export function clearLiveLog(): void {
  delete (globalThis as GlobalWithLiveLogCache)[LIVE_LOG_CACHE_KEY];
  try {
    rmSync(/*turbopackIgnore: true*/ GENERATED_FILES.liveLog, { force: true });
    rmSync(/*turbopackIgnore: true*/ HUMAN_REVIEWS_PATH, { force: true });
  } catch (err) {
    console.warn("[data-loader] failed to clear live audit log:", err);
  }
}

// ---------------------------------------------------------------------------
// Human reviewer decisions (accept / deny escalated calls)
// ---------------------------------------------------------------------------

export function loadHumanReviews(): Record<string, HumanReviewRecord> {
  try {
    if (!existsSync(/*turbopackIgnore: true*/ HUMAN_REVIEWS_PATH)) return {};
    const parsed: unknown = JSON.parse(readFileSync(/*turbopackIgnore: true*/ HUMAN_REVIEWS_PATH, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, HumanReviewRecord>)
      : {};
  } catch (err) {
    console.warn(`[data-loader] failed to read ${HUMAN_REVIEWS_PATH}:`, err);
    return {};
  }
}

export function saveHumanReview(record: HumanReviewRecord): Record<string, HumanReviewRecord> {
  const current = loadHumanReviews();
  const next: Record<string, HumanReviewRecord> = {
    ...current,
    [record.itemId]: record,
  };
  mkdirSync(/*turbopackIgnore: true*/ GENERATED_DIR, { recursive: true });
  writeFileSync(/*turbopackIgnore: true*/ HUMAN_REVIEWS_PATH, JSON.stringify(next, null, 2), "utf8");
  return next;
}

export function clearHumanReviews(): void {
  try {
    rmSync(/*turbopackIgnore: true*/ HUMAN_REVIEWS_PATH, { force: true });
  } catch (err) {
    console.warn("[data-loader] failed to clear human reviews:", err);
  }
}
