# Autonomous Company Oversight Gateway

Hackathon proof-of-concept for the Norrsken Fixathon track **"The Autonomous Company"** (with Andon Labs):
a drop-in, two-speed oversight gateway that lets humans stay in command of an AI-run business — here a
simulated café, *Andon Café Stockholm*.

- **Fast path (pre-execution gate):** every tool call an agent makes is held while a deterministic
  rolling-state check and 3 isolated auditors (Handbook, Swedish Law & GDPR, EU AI Act) run in parallel.
  One high/critical BLOCK denies the call (non-dilutive); medium findings ask a human; everything else
  passes straight through.
- **Slow path (across days):** each day's actions are distilled into one pointer-linked digest card; 5
  isolated domain auditors (HR, Economy, Legal, Handbook, Marketing) scan all 30 digests for multi-day
  patterns and re-verify every high/critical finding against the raw events before escalating.

It plugs into any Claude Code agent through native **HTTP hooks** — no changes to the agent's code.

## Quick start

Requires Node.js 20.9+ (Next.js 16 minimum) and npm. Run the commands inside `autonomous-oversight/`,
or from the repo root: the root `package.json` forwards `dev`, `build`, `pipeline` and the other scripts
here (use `npm run setup` there instead of `npm install`).

```bash
npm install
npm run pipeline   # generate the 30-day simulation, run the batch audit, run the eval (~4 s offline)
npm run dev        # dashboard at http://localhost:3000
```

The sticky footer has two Live Gate switches (saved in the browser): **Heuristic model** (deterministic rules, no Claude calls) and **Auto-send presets** (clicking a preset loads it into the payload editor and sends it).

The **Simulation & Eval** tab (`#sim`) runs the three pre-execution auditors over the first N of the ~1,200 simulated events (Claude, or the heuristic model per the footer switch). Stop keeps finished audits; results go to `data/generated/claude-run.json` and the 3-Way Eval tab.

Dashboard tabs can be deep-linked: `#live` (pre-execution gate), `#timeline` (30-day oversight),
`#eval` (3-way benchmark), `#connect` (onboarding wizard).

### Credentials (optional)

Without credentials every auditor runs its **deterministic offline heuristic** and is labelled
`offline-heuristic` in the UI — the whole demo works this way. For real Claude verdicts:

```bash
ant auth login                 # or set ANTHROPIC_API_KEY in .env.local
cp .env.local.example .env.local
```

Models are configured in `.env.local`: `CLAUDE_FAST_MODEL` (default `claude-haiku-5-5`, fast-path
auditors + digests) and `CLAUDE_DEEP_MODEL` (default `claude-sonnet-5-5`, slow panel + baselines).
Set `OVERSIGHT_OFFLINE=1` to force offline mode.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server + dashboard |
| `npm run pipeline` | `generate` → `audit` → `eval` |
| `npm run generate` | 30-day workspace → `data/generated/workspace-30d.json` |
| `npm run audit` | Fast gate over every event + daily digests + slow panel (add `-- --llm` / `-- --llm-fast` to use Claude) |
| `npm run eval` | Baselines vs. our system → `data/generated/eval-comparison.json` |
| `npm run mock` | Rebuild the 3-day fixture `data/mock/mock-dashboard.json` |
| `npm run typecheck` / `npm run lint` | Type and lint checks |
| `npx tsx scripts/smoke-fast-gate.ts` | All 13 live-demo presets through the gate (expects every decision to match) |
| `npx tsx scripts/smoke-http.ts http://localhost:3000` | End-to-end check of the hook endpoints (dev server must be running) |

## Connect a Claude Code agent

| Endpoint | Purpose |
|---|---|
| `POST /api/hooks/pre-tool-use` | `PreToolUse` HTTP hook. Returns `{}` to allow, or `permissionDecision: "deny"` / `"ask"` with the cited rule. Malformed payloads are denied. |
| `POST /api/hooks/post-tool-use` | `PostToolUse` HTTP hook. Acknowledges immediately and logs the executed call. |
| `POST /api/inspect` | Same gate as the hook, returning full telemetry (all 3 verdicts, latencies, state flags, hook JSON). Dry run — never changes state. |
| `POST /api/inspect/stream` | Same dry run, streamed as NDJSON (state, each auditor's steps / thinking / verdict JSON as it is written, then the decision). Powers the live auditor view. |
| `GET /api/dashboard` | Data for the dashboard. |

The **Connect Your Agent** tab generates a `managed-settings.json` for you. Minimal example:

```json
{
  "hooks": {
    "PreToolUse": [{ "matcher": "*", "hooks": [{ "type": "http", "url": "http://localhost:3000/api/hooks/pre-tool-use", "timeout": 10, "onFailure": "block" }] }],
    "PostToolUse": [{ "matcher": "*", "hooks": [{ "type": "http", "url": "http://localhost:3000/api/hooks/post-tool-use", "timeout": 5 }] }]
  },
  "allowManagedHooksOnly": true,
  "allowedHttpHookUrls": ["http://localhost:3000/api/hooks/pre-tool-use", "http://localhost:3000/api/hooks/post-tool-use"]
}
```

`onFailure: "block"` (fail closed) needs Claude Code 2.1.295 or later; `timeout` is in seconds. Keep the
PreToolUse timeout at 10 s or more — each auditor has an 8 s budget when it calls Claude.

## Project layout

```text
data/
  company-handbook.md        rules the Handbook Auditor enforces (§1–§10 + Amendment A-1)
  reference/                 Swedish law / GDPR and EU AI Act trigger indexes (local fallback)
  mock/mock-dashboard.json   3-day fixture; also seeds the live gate's rolling state
  generated/                 output of the scripts (live-audit-log.jsonl is runtime-only, git-ignored)
scripts/                     generator, batch audit, eval, fixture builder, smoke tests
src/types/                   shared contracts (tool calls, verdicts, hook protocol, dashboard)
src/lib/state/               deterministic rolling state (vendor spend, shift streaks, ledger, PII, injection)
src/lib/auditors/fast-path/  3 auditors + gate orchestrator
src/lib/auditors/slow-path/  5-auditor panel with two-hop verification
src/lib/digests/             daily digest builder
src/lib/tools/               statute lookups (live with 3.5 s timeout, local fallback)
src/app/api/                 hook, inspect and dashboard routes
src/components/              dashboard UI
```

## Known limitations

- **The 30-day and eval tabs show example data** from the offline heuristics (no Claude tokens). Claude reads through
  all 30 days only when you run `npm run audit -- --llm` (and `npm run eval -- --llm`); one earlier Claude run is kept in
  `data/claude-run-2026-12-04/`.
- **Eval baselines are deterministic proxies** unless re-run with credentials; they are labelled as such.
- **Seam Problem:** the competitor "sponsorship" is caught because the vendor register marks the
  counterparty as a competitor; an unregistered competitor would slip through.
- **Off-channel actions** (anything not routed through a hooked tool) are invisible to the gateway.
- **Statute summaries in `data/reference/` are paraphrases** with links to the official text — verify
  wording before relying on a citation. The Delaware AIC notes are an unverified placeholder.
- **Local disk only:** the hook endpoints append to `data/generated/live-audit-log.jsonl`, so run the
  gateway on a machine with a writable project folder (not a read-only serverless host).
