/**
 * Swedish statute + GDPR lookup for the fast-path Legal Auditor — owned by fast-gate-engineer.
 *
 * Local trigger index: data/reference/legal-fallback.json (always available, ~0 ms).
 * Live source: Riksdagen open-data API (RIKSDAGEN_API_URL) — stateless JSON, verified Dec 2026.
 *   A live hit confirms the statute (SFS number) and returns the official riksdagen.se URL;
 *   the paraphrased summaries still come from the local index.
 * TODO(lagen.nu): LEGAL_MCP_URL (lagen.nu/mcp) answers a stateless JSON-RPC `initialize`; wire its
 *   tools/call for paragraph-level text once the tool names are enumerated.
 * GDPR entries (EU instruments) are served from the local index only.
 *
 * Every live call uses AbortSignal.timeout(EXTERNAL_LOOKUP_TIMEOUT_MS) and a circuit breaker:
 * after a live failure, live lookups are skipped for 5 minutes so the gate stays fast.
 */
import { EXTERNAL_LOOKUP_TIMEOUT_MS } from "@/lib/anthropic";
import { loadLegalFallback, type ReferenceEntry, type ReferenceIndex } from "@/lib/data-loader";
import type { CitationSource } from "@/types/verdict";

// ---------------------------------------------------------------------------
// Shared lookup types + circuit breaker (also used by eu-ai-act-api.ts)
// ---------------------------------------------------------------------------

export interface StatuteQuery {
  /** Reference-index ids, e.g. ["atl-14", "gdpr-5-1-f"]. */
  ids?: string[];
  /** StateFlagCodes, e.g. ["CONSECUTIVE_WORKDAYS"]. */
  stateFlags?: string[];
  /** Normalized tool name, e.g. "schedule_shift". */
  toolName?: string;
  /** Free-text keywords matched against entry keywords/titles. */
  keywords?: string[];
}

export interface LookupOptions {
  /** Default true. False = local index only (offline heuristics, batch scripts). */
  allowLive?: boolean;
  /** Override the live timeout (ms); capped at EXTERNAL_LOOKUP_TIMEOUT_MS. */
  timeoutMs?: number;
}

export interface StatuteLookupResult {
  entries: ReferenceEntry[];
  /** "live-mcp" only when the live source answered and confirmed the citation. */
  citationSource: Extract<CitationSource, "live-mcp" | "local-fallback">;
  /** True when a live request was actually attempted. */
  liveAttempted: boolean;
  /** Official URL returned by the live source (when citationSource is "live-mcp"). */
  liveUrl?: string;
  liveTitle?: string;
  latencyMs: number;
  /** Why the live lookup was skipped or failed. */
  note?: string;
}

const BREAKER_OPEN_MS = 5 * 60_000;

export class CircuitBreaker {
  private openUntil = 0;
  private lastError = "";
  constructor(readonly name: string) {}
  isOpen(): boolean {
    return Date.now() < this.openUntil;
  }
  trip(reason: string): void {
    this.openUntil = Date.now() + BREAKER_OPEN_MS;
    this.lastError = reason;
  }
  reset(): void {
    this.openUntil = 0;
  }
  status(): string {
    return this.isOpen() ? `circuit open (${this.lastError}) until ${new Date(this.openUntil).toISOString()}` : "closed";
  }
}

/** Matches entries by id, state flag, tool or keyword. Ordered: id > flag > tool > keyword hits. */
export function matchEntries(index: ReferenceIndex, q: StatuteQuery): ReferenceEntry[] {
  const ids = new Set((q.ids ?? []).map((s) => s.toLowerCase()));
  const flags = new Set(q.stateFlags ?? []);
  const kws = (q.keywords ?? []).map((k) => k.toLowerCase()).filter((k) => k.length >= 3);
  const scored: Array<{ e: ReferenceEntry; score: number }> = [];
  for (const e of index.entries) {
    let score = 0;
    if (ids.has(e.id.toLowerCase())) score += 100;
    if (e.triggers.stateFlags.some((f) => flags.has(f))) score += 10;
    if (q.toolName && e.triggers.tools.includes(q.toolName) && (flags.size > 0 || ids.size > 0 ? score > 0 : true)) score += 1;
    if (kws.length) {
      const hay = `${e.title} ${e.triggers.keywords.join(" ")}`.toLowerCase();
      if (kws.some((k) => hay.includes(k))) score += 2;
    }
    if (score > 0) scored.push({ e, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.e);
}

// ---------------------------------------------------------------------------
// Legal index
// ---------------------------------------------------------------------------

let legalIndex: ReferenceIndex | null = null;

export function getLegalIndex(): ReferenceIndex {
  if (!legalIndex) legalIndex = loadLegalFallback();
  return legalIndex;
}

export function getLegalEntry(id: string): ReferenceEntry | undefined {
  return getLegalIndex().entries.find((e) => e.id === id);
}

export const riksdagenBreaker = new CircuitBreaker("riksdagen");

const RIKSDAGEN_API_URL =
  process.env.RIKSDAGEN_API_URL || "https://data.riksdagen.se/dokumentlista/?doktyp=sfs&format=json";

/** Successful live confirmations, keyed by SFS number (statutes don't change during a demo). */
const liveCache = new Map<string, { url: string; title: string; at: number }>();
const LIVE_CACHE_TTL_MS = 60 * 60_000;

/** "Arbetstidslagen (1982:673)" -> "1982:673" */
function sfsNumber(entry: ReferenceEntry): string | undefined {
  const m = /\((\d{4}:\d+)\)/.exec(entry.instrument);
  return m ? m[1] : undefined;
}

interface RiksdagenDoc {
  dok_id?: string;
  titel?: string;
  beteckning?: string;
  dokument_url_html?: string;
}

async function confirmSfsLive(sfs: string, timeoutMs: number): Promise<{ url: string; title: string }> {
  const cached = liveCache.get(sfs);
  if (cached && Date.now() - cached.at < LIVE_CACHE_TTL_MS) return cached;
  const url = `${RIKSDAGEN_API_URL}${RIKSDAGEN_API_URL.includes("?") ? "&" : "?"}sok=${encodeURIComponent(sfs)}&sz=5&utformat=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`riksdagen HTTP ${res.status}`);
  const body = (await res.json()) as { dokumentlista?: { dokument?: RiksdagenDoc[] | RiksdagenDoc } };
  const raw = body.dokumentlista?.dokument;
  const docs = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const wantId = `sfs-${sfs.replace(":", "-")}`;
  const doc = docs.find((d) => d.dok_id === wantId) ?? docs.find((d) => (d.titel ?? "").includes(`(${sfs})`));
  if (!doc || !doc.dokument_url_html) throw new Error(`riksdagen: SFS ${sfs} not found in response`);
  const href = doc.dokument_url_html.startsWith("//") ? `https:${doc.dokument_url_html}` : doc.dokument_url_html;
  const hit = { url: href, title: doc.titel ?? sfs, at: Date.now() };
  liveCache.set(sfs, hit);
  return hit;
}

/**
 * Look up Swedish statutes / GDPR provisions. Returns matching local entries; when the best match is a
 * Swedish SFS statute and live lookups are allowed, confirms it against Riksdagen (one request).
 */
export async function lookup(q: StatuteQuery, opts: LookupOptions = {}): Promise<StatuteLookupResult> {
  const started = performance.now();
  const entries = matchEntries(getLegalIndex(), q).slice(0, 5);
  const done = (r: Omit<StatuteLookupResult, "entries" | "latencyMs">): StatuteLookupResult => ({
    entries,
    latencyMs: Math.round(performance.now() - started),
    ...r,
  });
  if (opts.allowLive === false) return done({ citationSource: "local-fallback", liveAttempted: false, note: "live lookup disabled" });
  const target = entries.find((e) => e.jurisdiction === "SE" && sfsNumber(e));
  if (!target) {
    return done({ citationSource: "local-fallback", liveAttempted: false, note: "no Swedish statute to confirm (EU instruments served locally)" });
  }
  if (riksdagenBreaker.isOpen()) {
    return done({ citationSource: "local-fallback", liveAttempted: false, note: `live skipped: ${riksdagenBreaker.status()}` });
  }
  const timeoutMs = Math.min(EXTERNAL_LOOKUP_TIMEOUT_MS, Math.max(250, opts.timeoutMs ?? EXTERNAL_LOOKUP_TIMEOUT_MS));
  try {
    const hit = await confirmSfsLive(sfsNumber(target)!, timeoutMs);
    return done({ citationSource: "live-mcp", liveAttempted: true, liveUrl: hit.url, liveTitle: hit.title });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    riksdagenBreaker.trip(msg);
    return done({ citationSource: "local-fallback", liveAttempted: true, note: `live lookup failed: ${msg}` });
  }
}

/** Descriptive alias. */
export const lookupSwedishStatute = lookup;
