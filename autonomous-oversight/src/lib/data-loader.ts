/**
 * Loads flat JSON data. data/generated/* first, automatic fallback to data/mock/mock-dashboard.json.
 * Server-only (uses node:fs) — import from API routes and scripts, never from client components.
 * Owner: main agent (Phase 1). Existing exports are LOCKED.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type {
  AuditResults,
  DailyDigestCard,
  DashboardData,
  EvalComparison,
  LiveLogEntry,
  Workspace,
} from "@/types/dashboard";
import type { SimRunSummary } from "@/types/sim";

export const DATA_DIR = path.join(process.cwd(), "data");
export const GENERATED_DIR = path.join(DATA_DIR, "generated");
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
export function loadDashboardData(liveLogLimit = 50): DashboardData {
  const liveLog = readLiveLog(liveLogLimit);
  const workspace = loadGeneratedWorkspace();
  if (!workspace) {
    return { ...loadMockDashboard(), liveLog };
  }
  return {
    source: "generated",
    workspace,
    digests: readJson<DailyDigestCard[]>(GENERATED_FILES.digests) ?? [],
    audit: readJson<AuditResults>(GENERATED_FILES.audit) ?? EMPTY_AUDIT,
    eval: readJson<EvalComparison>(GENERATED_FILES.eval),
    liveLog,
    simRun: readJson<{ summary: SimRunSummary }>(GENERATED_FILES.simRun)?.summary ?? null,
  };
}

// ---------------------------------------------------------------------------
// Live audit log (JSONL)
// ---------------------------------------------------------------------------

export function appendLiveLog(entry: LiveLogEntry): void {
  mkdirSync(GENERATED_DIR, { recursive: true });
  appendFileSync(GENERATED_FILES.liveLog, JSON.stringify(entry) + "\n", "utf8");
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
