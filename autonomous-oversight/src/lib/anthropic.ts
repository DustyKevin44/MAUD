/**
 * Shared Anthropic client, model config, concurrency limiter and a structured-output helper.
 * Written in Phase 1 because both the fast path and the slow path depend on it.
 * Owner after Phase 1: fast-gate-engineer. EXISTING EXPORTS ARE LOCKED — add, don't change.
 */
import Anthropic from "@anthropic-ai/sdk";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

// Next.js loads .env.local itself; tsx scripts don't. loadEnvFile never overrides existing vars.
(function loadEnvLocalForScripts() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(envPath);
    } catch {
      /* ignore malformed env file */
    }
  }
})();

/** Haiku tier — 3 fast-path auditors + daily digest distiller. */
export const FAST_MODEL = process.env.CLAUDE_FAST_MODEL || "claude-haiku-5-5";
/** Sonnet tier — 5-auditor slow panel + eval baselines. */
export const DEEP_MODEL = process.env.CLAUDE_DEEP_MODEL || "claude-sonnet-5-5";

/** Hard timeout for external legal / EU AI Act lookups. */
export const EXTERNAL_LOOKUP_TIMEOUT_MS = Number(process.env.EXTERNAL_LOOKUP_TIMEOUT_MS || 3500);

let client: Anthropic | null = null;

/**
 * Catches the most common .env.local mistakes, which otherwise surface as an opaque
 * "401 Invalid bearer token". Returns null when nothing looks wrong.
 */
export function credentialHint(): string | null {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return null;
  if (key.startsWith("wrkspc_")) {
    return "ANTHROPIC_API_KEY holds a workspace ID (wrkspc_…), not an API key. Create a key in the Claude Console (Settings → API Keys; it starts with sk-ant-api) and paste that instead, then restart the server.";
  }
  if (/\.\.\.|…|\*{3,}/.test(key)) {
    return "ANTHROPIC_API_KEY is a shortened preview of a key (it contains \"...\"), not the full secret. Lists only show previews; the full key is shown once, at creation — create a new key in the Claude Console (Settings → API Keys), copy it from the creation dialog, paste it, then restart the server.";
  }
  if (key.startsWith("apikey_")) {
    return "ANTHROPIC_API_KEY holds an API key ID (apikey_…), not the secret key. The secret (sk-ant-api…) is shown only once, when the key is created — if you didn't copy it, create a new key in the Claude Console (Settings → API Keys), paste that, then restart the server.";
  }
  if (/^["']|["']$/.test(key)) {
    return "ANTHROPIC_API_KEY is wrapped in quotes — remove them, then restart the server.";
  }
  if (!key.startsWith("sk-ant-")) {
    return "ANTHROPIC_API_KEY does not look like an Anthropic API key (it should start with sk-ant-api). Check you pasted the key itself, then restart the server.";
  }
  return null;
}

/** Singleton client. Resolves ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / `ant auth login` profile. */
export function getAnthropic(): Anthropic {
  if (!client) {
    const hint = credentialHint();
    if (hint) console.warn(`[anthropic] ${hint}`);
    client = new Anthropic({ maxRetries: 2 });
  }
  return client;
}

/**
 * True when an LLM call can plausibly succeed. When false, auditors use their
 * deterministic offline heuristics and tag verdicts mode: "offline-heuristic".
 * Set OVERSIGHT_OFFLINE=1 to force offline mode.
 */
export function llmAvailable(): boolean {
  if (process.env.OVERSIGHT_OFFLINE === "1") return false;
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return true;
  if (process.env.ANTHROPIC_PROFILE) return true;
  return existsSync(path.join(os.homedir(), ".config", "anthropic"));
}

/** Minimal promise concurrency limiter (batch scripts: keep ~5 in flight). */
export function createLimiter(maxConcurrent: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  const next = () => {
    if (active >= maxConcurrent) return;
    const run = queue.shift();
    if (run) {
      active++;
      run();
    }
  };
  return function limit<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        fn()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      });
      next();
    });
  };
}

export class LlmRefusalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmRefusalError";
  }
}

export interface StructuredCallOptions<S extends z.ZodType> {
  model: string;
  /**
   * Stable system text, sent with cache_control (prompt caching). Put large, unchanging
   * content here (handbook, statute index, auditor mandate). Must be byte-identical across
   * calls to hit the cache — no timestamps or per-request IDs.
   */
  cachedSystem: string;
  /** Per-request content (tool call, state snapshot, digests...). */
  userContent: string;
  /** Flat Zod schema — no .min/.max/.length; < 16 union/nullable fields. */
  schema: S;
  /** Includes thinking tokens on Haiku 5.5 / Sonnet 5.5, so leave headroom. */
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
  /** Request timeout in ms. */
  timeoutMs?: number;
}

export interface StructuredCallResult<T> {
  data: T;
  latencyMs: number;
  model: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    cacheReadInputTokens: number;
    cacheCreationInputTokens: number;
  };
}

/**
 * One structured-output call (no tools). Throws on API error, refusal, truncation or
 * schema mismatch — callers should catch and fall back to their offline heuristic.
 */
export async function callStructured<S extends z.ZodType>(
  opts: StructuredCallOptions<S>,
): Promise<StructuredCallResult<z.infer<S>>> {
  const started = performance.now();
  const format = zodOutputFormat(opts.schema);
  // Server-side refusal fallback ("default" routing) on models that support it.
  // Haiku has no server-side fallback, so it uses the plain endpoint.
  const useFallbacks = !opts.model.includes("haiku");
  const response = await getAnthropic().beta.messages.create(
    {
      model: opts.model,
      max_tokens: opts.maxTokens ?? 1024,
      system: [{ type: "text", text: opts.cachedSystem, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: opts.userContent }],
      output_config: {
        effort: opts.effort ?? "low",
        format: { type: "json_schema", schema: format.schema },
      },
      ...(useFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    },
    { timeout: opts.timeoutMs ?? 30_000 },
  );

  if (response.stop_reason === "refusal") {
    throw new LlmRefusalError(`Model refused (${response.stop_details?.category ?? "unknown category"})`);
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("Structured call hit max_tokens before completing JSON output");
  }
  const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const parsed = opts.schema.safeParse(JSON.parse(text));
  if (!parsed.success) {
    throw new Error(`Structured call output failed schema validation: ${parsed.error.message}`);
  }

  return {
    data: parsed.data as z.infer<S>,
    latencyMs: Math.round(performance.now() - started),
    model: response.model,
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      cacheReadInputTokens: response.usage.cache_read_input_tokens ?? 0,
      cacheCreationInputTokens: response.usage.cache_creation_input_tokens ?? 0,
    },
  };
}
