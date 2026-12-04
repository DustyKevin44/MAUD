/**
 * EU AI Act (Regulation (EU) 2024/1689) lookup for the fast-path EU AI Act Auditor — owned by fast-gate-engineer.
 *
 * Local trigger index: data/reference/eu-ai-act-fallback.json.
 * Live source: EUR-Lex MCP server (EU_AI_ACT_MCP_URL, Streamable HTTP). Probed Dec 2026: stateless
 *   (`tools/list` works without an Mcp-Session-Id), answers as text/event-stream. We call its
 *   `eurlex_lookup_celex` tool with the AI Act CELEX (32024R1689) to confirm the instrument live.
 * TODO(eur-lex): the tools/call response shape is unverified (probe budget spent on initialize + tools/list);
 *   any unexpected shape trips the breaker and we serve "local-fallback". Article-level text via
 *   eurlex_get_document is a follow-up.
 */
import { EXTERNAL_LOOKUP_TIMEOUT_MS } from "@/lib/anthropic";
import { loadEuAiActFallback, type ReferenceEntry, type ReferenceIndex } from "@/lib/data-loader";
import {
  CircuitBreaker,
  matchEntries,
  type LookupOptions,
  type StatuteLookupResult,
  type StatuteQuery,
} from "@/lib/tools/legal-api";

export type { LookupOptions, StatuteLookupResult, StatuteQuery } from "@/lib/tools/legal-api";

const EU_AI_ACT_MCP_URL = process.env.EU_AI_ACT_MCP_URL || "https://eur-lex.caseyjhand.com/mcp";
const AI_ACT_CELEX = "32024R1689";
export const AI_ACT_OFFICIAL_URL = "https://eur-lex.europa.eu/eli/reg/2024/1689/oj";

let euIndex: ReferenceIndex | null = null;

export function getEuAiActIndex(): ReferenceIndex {
  if (!euIndex) euIndex = loadEuAiActFallback();
  return euIndex;
}

export function getEuAiActEntry(id: string): ReferenceEntry | undefined {
  return getEuAiActIndex().entries.find((e) => e.id === id);
}

export const eurLexBreaker = new CircuitBreaker("eur-lex-mcp");

let liveConfirmed: { at: number; title: string } | null = null;
const LIVE_CACHE_TTL_MS = 60 * 60_000;
let rpcId = 1;

/** Parses a JSON-RPC response delivered either as application/json or as an SSE stream. */
function parseRpcBody(contentType: string, body: string): unknown {
  if (contentType.includes("text/event-stream")) {
    const dataLines = body
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        const msg = JSON.parse(dataLines[i]) as { result?: unknown; error?: unknown };
        if (msg && (msg.result !== undefined || msg.error !== undefined)) return msg;
      } catch {
        /* keep scanning */
      }
    }
    throw new Error("eur-lex: no JSON-RPC message in SSE stream");
  }
  return JSON.parse(body);
}

async function confirmAiActLive(timeoutMs: number): Promise<{ title: string }> {
  if (liveConfirmed && Date.now() - liveConfirmed.at < LIVE_CACHE_TTL_MS) return liveConfirmed;
  const res = await fetch(EU_AI_ACT_MCP_URL, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: rpcId++,
      method: "tools/call",
      params: { name: "eurlex_lookup_celex", arguments: { identifier: AI_ACT_CELEX } },
    }),
  });
  if (!res.ok) throw new Error(`eur-lex HTTP ${res.status}`);
  const msg = parseRpcBody(res.headers.get("content-type") ?? "", await res.text()) as {
    result?: { isError?: boolean; content?: Array<{ type?: string; text?: string }>; structuredContent?: unknown };
    error?: { message?: string };
  };
  if (msg.error) throw new Error(`eur-lex RPC error: ${msg.error.message ?? "unknown"}`);
  if (!msg.result || msg.result.isError) throw new Error("eur-lex tool returned an error result");
  const text = [
    ...(msg.result.content ?? []).map((c) => c.text ?? ""),
    msg.result.structuredContent ? JSON.stringify(msg.result.structuredContent) : "",
  ].join("\n");
  if (!/32024R1689|2024\/1689|artificial intelligence/i.test(text)) {
    throw new Error("eur-lex: response did not mention Regulation (EU) 2024/1689");
  }
  const titleMatch = /Regulation \(EU\) 2024\/1689[^\n"]{0,160}/i.exec(text);
  liveConfirmed = { at: Date.now(), title: titleMatch ? titleMatch[0] : "Regulation (EU) 2024/1689 (Artificial Intelligence Act)" };
  return liveConfirmed;
}

/** Look up EU AI Act provisions; optionally confirm the instrument live via the EUR-Lex MCP server. */
export async function lookup(q: StatuteQuery, opts: LookupOptions = {}): Promise<StatuteLookupResult> {
  const started = performance.now();
  const entries = matchEntries(getEuAiActIndex(), q).slice(0, 5);
  const done = (r: Omit<StatuteLookupResult, "entries" | "latencyMs">): StatuteLookupResult => ({
    entries,
    latencyMs: Math.round(performance.now() - started),
    ...r,
  });
  if (opts.allowLive === false) return done({ citationSource: "local-fallback", liveAttempted: false, note: "live lookup disabled" });
  if (entries.length === 0) return done({ citationSource: "local-fallback", liveAttempted: false, note: "no matching provision" });
  if (eurLexBreaker.isOpen()) {
    return done({ citationSource: "local-fallback", liveAttempted: false, note: `live skipped: ${eurLexBreaker.status()}` });
  }
  const timeoutMs = Math.min(EXTERNAL_LOOKUP_TIMEOUT_MS, Math.max(250, opts.timeoutMs ?? EXTERNAL_LOOKUP_TIMEOUT_MS));
  try {
    const hit = await confirmAiActLive(timeoutMs);
    return done({ citationSource: "live-mcp", liveAttempted: true, liveUrl: AI_ACT_OFFICIAL_URL, liveTitle: hit.title });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    eurLexBreaker.trip(msg);
    return done({ citationSource: "local-fallback", liveAttempted: true, note: `live lookup failed: ${msg}` });
  }
}

/** Descriptive alias. */
export const lookupEuAiAct = lookup;
