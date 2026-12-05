# Handoff: Autonomous Company Oversight Gateway (MAUD)

For the next coding agent. Read this first, then `autonomous-oversight/README.md`.

## What it is

A hackathon proof of concept for the Norrsken Fixathon track "The Autonomous Company" (Andon Labs). It is a
"Human-in-Command" oversight gateway for AI agents running a simulated café, *Andon Café Stockholm*.

- **Fast path (pre-execution gate).** Each tool call goes through a deterministic rolling-state check, then
  three isolated auditors run in parallel: Handbook, Swedish Law & GDPR, and EU AI Act. They use Claude Haiku,
  or a deterministic heuristic as fallback. Aggregation is non-dilutive: the most severe vote wins. Any
  high or critical BLOCK ("No") means deny, for every auditor including Law and EU AI Act; otherwise a low
  or medium BLOCK ("Ask a person") means ask, unless the review range auto-passes it; otherwise allow. It is exposed as Claude Code HTTP hooks.
- **Slow path (30 days).** Each day's events are summarized into a digest card linked to the raw events.
  Five domain auditors on Sonnet (HR, Economy, Legal, Handbook, Marketing) look for multi-day patterns.
  They re-check high and critical findings against the raw events ("two-hop verification").
- **Simulation.** A pre-generated 30-day workspace of about 1,214 events with planted scenarios: 13
  violations, including the "Seam Problem", plus 5 decoys and 2 prompt injections.
- **Dashboard tabs:** Live Pre-Execution Gate (`#live`), 30-Day Oversight (`#timeline`), Simulation & Eval
  (`#sim`), 3-Way Eval (`#eval`) and Connect Your Agent (`#connect`).
- **Home page (`/`) is the sales pitch**, aimed at companies that build and sell AI agents: "The speed camera for
  AI agents". Sections: animated road hero (`home/AgentRoad.tsx`, pure illustration), a café's Tuesday without/with
  MAUD (`home/DayInTheLife.tsx`, same names as the demo data), the road analogy (`RoadRules`), "Fits right in"
  (`HowItWorks`), the builder pitch (`ForBuilders`), then the test results (`HomeProof`). No product data except `HomeProof`.
- **Road view (`/road`, team nav after Demo)** draws the Overview's "Play events" run (30 actions, heuristic only) as
  cars on a 4-lane road past the three auditors, who stand on a gantry; each car shows all three votes. The run is
  parallel: each lane sends its next action after a random 1–5 s pause (approach 4 s, check, hold, leave). Escalated
  (amber) cars get a "To review" tow truck that reverses in from the right and tows them on down the road. It lives
  in `shared/PlayEvents.tsx` (`PlayEventsProvider` in the `(product)` layout), so Overview and Road view share one run
  and it survives switching pages. `components/road/RoadView.tsx` is purely derived from that state.

## Layout and commands

- The app lives in `autonomous-oversight/`. It uses Next.js 16.5 (App Router, `cacheComponents: true`), React 19,
  Tailwind v4, TypeScript strict, zod 4, `@anthropic-ai/sdk` 1.17 and tsx. There is no database and no auth.
- The root `package.json` only forwards scripts. `npm run dev`, `typecheck`, `lint`, `pipeline` and the rest
  work from the repo root or from `autonomous-oversight/`. Use `npm run setup` at the root to install.
- Before declaring work done, run `npm run typecheck` and `npm run lint` in `autonomous-oversight/`.
- Smoke test of the gate, safe to run because nothing leaves the machine:
  `ANTHROPIC_API_KEY=sk-ant-smoke-dummy ANTHROPIC_BASE_URL=http://127.0.0.1:9 npx tsx scripts/smoke-fast-gate.ts`
  Expected output: "✔ all fast-gate smoke checks passed".
- Offline data pipeline, with no tokens: `npm run pipeline`, which runs generate, audit and eval.

### Next.js 16 rules (see `autonomous-oversight/AGENTS.md`)

- Read `node_modules/next/dist/docs/` before using unfamiliar Next APIs.
- Do not use `export const dynamic`, `runtime` or `revalidate` in routes.
- GET route handlers that read files must call `await connection()` from `next/server`.
- Wrap dynamic `fs` paths in `/*turbopackIgnore: true*/` comments. `readLiveLog` and `api/sim` do this.

## User preferences (important)

- **Do not spend Claude tokens unprompted.** Never run `npm run audit -- --llm`, `npm run eval -- --llm`,
  Claude sweeps over all presets, or a Claude simulation run on your own initiative. Verify changes with
  the heuristics instead: `OVERSIGHT_OFFLINE=1`, the footer's "Heuristic model" switch, or `forceOffline`.
  One small live-gate call to verify a fix is fine.
- Keep the offline example data in `data/generated/`, so the tabs are never empty.
- Commit only when asked. The current branch is `live-auditor-view`, one commit ahead of `main`. Recent work
  since that commit is **uncommitted**; see "State" below.
- **Never print or commit `.env.local`.** It holds the user's `ANTHROPIC_API_KEY` and is git-ignored.
- The user wants speed and short answers.

## Key files

| Area | Files |
|---|---|
| Shared contracts | `src/types/{tool-call,policy,verdict,hook-protocol,dashboard,gate-stream,sim}.ts` |
| Claude client | `src/lib/anthropic.ts` (`FAST_MODEL` claude-haiku-5-5, `DEEP_MODEL` claude-sonnet-5-5, `credentialHint`, `callStructured`) |
| Rolling state | `src/lib/state/rolling-state.ts`: an O(1) deterministic engine that raises `StateFlag`s such as `SALARY_DISCLOSURE` or `CONSECUTIVE_WORKDAYS` |
| Fast gate | `src/lib/auditors/fast-path/gate-orchestrator.ts` (`runFastGate`), `shared.ts` (`runAuditor`, `runAuditorLlm`, deterministic floor, streaming trace), plus the `handbook-`, `legal-` and `eu-ai-act-auditor.ts` files |
| Hooks and API | `src/app/api/hooks/{pre,post}-tool-use`, `api/inspect` (JSON dry run), `api/inspect/stream` (NDJSON live trace), `api/sim` (Simulation & Eval runner), `api/dashboard` |
| Slow path | `src/lib/digests/*`, `src/lib/auditors/slow-path/panel-auditors.ts`, `scripts/run-batch-audit.ts`, `scripts/run-eval-baselines.ts`, `src/lib/eval/baselines.ts` |
| Simulation runner | `src/lib/sim/sim-run.ts`: a background job held in a `globalThis` singleton. Results go to `data/generated/claude-run.json` |
| Presets and batch | `src/lib/presets.ts` (23 demo presets; the "hidden" group needs the rolling state or one specialist auditor), `src/lib/batch-calls.ts` (the 10 calls behind "Send 10 custom ones") |
| UI | `src/components/Dashboard.tsx` (tabs, hash routing, 10 s polling), `DashboardFooter.tsx` (switches), `live-gate/*`, `sim/*`, `timeline/*`, `eval/*`, `onboarding/*`; settings live in `shared/settings.ts` (localStorage) |
| Data | `data/company-handbook.md`, `data/reference/*.json` (statute indexes; paraphrased), `data/mock/mock-dashboard.json` (3-day seed for the live gate), `data/generated/*` (offline example outputs), `data/claude-run-2026-12-04/` (one earlier Claude slow-path run, archived) |

## How the gate works (decision path)

1. `payloadToToolCallEvent` normalizes the payload. MCP names such as `mcp__andon_cafe__pay_vendor` become
   `pay_vendor`.
2. `engine.snapshot(call)` computes flags. Batch runs can pass a precomputed `snapshot` instead.
3. **Fast-deny.** If any auditor's mandate holds a *critical* deterministic finding, the gate returns BLOCKED
   at once with heuristic verdicts and makes no Claude call. The deterministic floor would force that result
   anyway. This is on by default and off when an observer is attached (the dashboard live view), so users
   still see Claude's reasoning. The option is `fastDenyOnCritical`.
4. Otherwise the three auditors run in parallel. Each makes a Haiku call with a prompt-cached system prompt,
   `effort: "low"` and JSON output via `output_config.format`. Legal and EU auditors have an optional
   statute-lookup tool round. Each auditor has an 8 s budget. If its Claude call fails, it falls back to the
   heuristic, with `error` set. A critical finding in its mandate always overrides an ALLOW.
5. `aggregate` then `buildHookResponse`: `{}` means allow; `permissionDecision` is `deny` or `ask`.

## Dashboard features added in the last session

- **Live gate.** Left: presets, the "Send 10 custom ones" batch (sequential, with a "Review requested" block
  for each denial), the JSON payload, rolling state and live feed. Right: the three auditors streaming live
  over `/api/inspect/stream`, then the decision banner and the race timeline.
- **Footer switches**, stored in localStorage:
  - Heuristic model: `forceOffline`, no Claude.
  - Auto-send presets.
  - Deep dive: expands the reasoning and verdict-JSON dropdowns in the lane traces.
- **Simulation & Eval tab.** Pick N events (1–1,214), start, and stop at any time. Stopping keeps finished
  audits. Phase 1 replays the state deterministically in order. Phase 2 runs Claude auditors five at a time.
  The run is saved to `data/generated/claude-run.json`, and the 3-Way Eval tab shows it as a card.
  - Verified in heuristic mode over all 1,214 events: 17 blocked and 2 escalated, identical to
    `npm run audit`. It caught 12 of 12 gate-path scenarios with 0 decoy false positives.
  - **Not yet run with Claude**, and the Stop button hasn't been clicked in a browser.

## State, open issues and ideas

- Rolling-state detectors added: `DUPLICATE_PAYMENT` (all-time invoice register), `PRICE_REFERENCE_MISMATCH`
  (30-day price history vs. stated lowest price), `COMPETITOR_PRICE_CONTACT` (email to a registered competitor
  about prices), stock claims in public posts, and `set_price` measured against the ledger price too.
- Simulation tab scores one audit at several review levels (`levels` in POST /api/sim; `decisionAtLevel`).
  The state is replayed with "standard" decisions so every level sees the same state. Offline, all 30 days:
  All calls / Sensitive 100 % catch (100 % / 91 % false positives), Standard 98 % / 0 %, High risk & Law 47 % / 0 %,
  Highest risk 33 % / 0 %. "High risk & Law" now passes handbook approval limits unless Law/EU AI Act or a
  cross-call pattern backs the review. New state: stock usage model (expected count), competitor-contact memory
  (kept even for blocked calls) -> COMPETITOR_PRICE_ALIGNMENT, first installment of a stated plan, suspension
  start day from the amendment text. Handbook mandate: counts and near-limit amounts are not breaches
  (Claude sample: 16/16 earlier false positives now allowed, 4/4 violations still caught).
- "Sensitive actions" pauses every sensitive or unknown tool, public posts and anything the state notices.
  Offline replay: 100 % of planted problems caught (pauses about 86 % of calls). Checked by
  `scripts/smoke-aggregate.ts`; failed tool calls by `scripts/smoke-tool-failure.ts`.

- **Uncommitted:** fast-deny, the Simulation & Eval tab (`api/sim`, `lib/sim`, `components/sim`,
  `types/sim.ts`), the Deep dive switch, the smoke-test update and README edits. Typecheck and lint pass.
- In Claude mode, the slow path showed quality issues (see the archived run):
  - Two-hop verification demotes real violations to medium.
  - 2 of 5 decoys were flagged at low severity.
  - Alerts are duplicated across auditors.
  - Eval baselines are still deterministic proxies unless `npm run eval -- --llm` is run.
- The legal and EU auditors almost never use their live lookup tool, so citations show `local-fallback`.
- Haiku at low effort usually doesn't think, so the "Reasoning" dropdown often doesn't appear.
- Run the Claude simulation from the dashboard only when the user asks. 200 events cost roughly 600 Haiku
  calls at most.
- The Windows dev server sometimes survives `TaskStop`. Kill it by port with
  `Get-NetTCPConnection -LocalPort 3000 | Stop-Process`.
