# autonomous-oversight

Next.js 16 application for **MAUD — Autonomous Agent Oversight Gateway**. See the [root README](../README.md) for architecture, measured benchmarks, and engineering highlights.

## Quick start

Requires Node.js 20.9+ and npm. Commands can be run here or from the repo root (`npm run setup`, `npm run dev`, `npm run pipeline`).

```bash
npm install
npm run pipeline   # generate 30-day workspace, run offline batch audit, run eval (~4 s)
npm run dev        # http://localhost:3000
```

### Credentials (optional)

Without credentials every auditor runs its deterministic offline heuristic (`offline-heuristic`). For real Claude verdicts:

```bash
ant auth login                 # or set ANTHROPIC_API_KEY in .env.local
cp .env.local.example .env.local
```

Configure `CLAUDE_FAST_MODEL` (default `claude-haiku-5-5`) and `CLAUDE_DEEP_MODEL` (default `claude-sonnet-5-5`) in `.env.local`. Set `OVERSIGHT_OFFLINE=1` to force offline mode.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server + dashboard (`http://localhost:3000`) |
| `npm run build` / `npm run start` | Production build and server |
| `npm run pipeline` | `generate` -> `audit` -> `eval` |
| `npm run generate` | 30-day workspace -> `data/generated/workspace-30d.json` |
| `npm run audit` | Fast gate + daily digests + slow panel (add `-- --llm` / `-- --llm-fast` for Claude) |
| `npm run eval` | 3-way eval -> `data/generated/eval-comparison.json` |
| `npm run mock` | Rebuild the 3-day fixture `data/mock/mock-dashboard.json` |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint checks |
| `npx tsx scripts/smoke-fast-gate.ts` | 23 live-demo presets through the fast gate |
| `npx tsx scripts/smoke-aggregate.ts` | Non-dilutive aggregation & 1,277-event sensitivity sweep |
| `npx tsx scripts/smoke-tool-failure.ts` | `PostToolUseFailure` rollback & live-day windowing checks |
| `npx tsx scripts/smoke-http.ts http://localhost:3000` | End-to-end hook endpoint check (dev server must be running) |

## Connect a Claude Code agent

| Endpoint | Purpose |
|---|---|
| `POST /api/hooks/pre-tool-use` | `PreToolUse` HTTP hook. Returns `{}` to allow, or `permissionDecision: "deny"` / `"ask"`. Fails closed on invalid payloads. |
| `POST /api/hooks/post-tool-use` | `PostToolUse` HTTP hook. Acknowledges immediately and updates rolling state asynchronously. |
| `POST /api/hooks/post-tool-use-failure` | `PostToolUseFailure` HTTP hook. Rolls back failed calls from rolling state. |
| `POST /api/inspect` | Dry-run fast-gate telemetry (no state mutation). |
| `POST /api/inspect/stream` | Streaming NDJSON dry run powering `/demo`. |
| `GET /api/dashboard` | Dashboard payload (`workspace`, `digests`, `audit`, `eval`, `liveLog`, `humanReviews`, `simRuns`). |

The **Onboarding** panel on `/dashboard` generates a `managed-settings.json`. Minimal example:

```json
{
  "hooks": {
    "PreToolUse": [{ "matcher": "*", "hooks": [{ "type": "http", "url": "http://localhost:3000/api/hooks/pre-tool-use", "timeout": 10, "onFailure": "block" }] }],
    "PostToolUse": [{ "matcher": "*", "hooks": [{ "type": "http", "url": "http://localhost:3000/api/hooks/post-tool-use", "timeout": 5 }] }],
    "PostToolUseFailure": [{ "matcher": "*", "hooks": [{ "type": "http", "url": "http://localhost:3000/api/hooks/post-tool-use-failure", "timeout": 5 }] }]
  },
  "allowManagedHooksOnly": true,
  "allowedHttpHookUrls": [
    "http://localhost:3000/api/hooks/pre-tool-use",
    "http://localhost:3000/api/hooks/post-tool-use",
    "http://localhost:3000/api/hooks/post-tool-use-failure"
  ]
}
```
