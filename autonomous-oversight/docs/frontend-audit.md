# Frontend audit: Oversight redesign (Phase 0)

Branch `frontend-redesign`, based on `main` @ `9d5fea0`. This was a read-only audit. No code has changed.

> **Base-branch caveat.** `origin/live-auditor-view` is 3 commits ahead of `main`. Its newest commit is from 2026-12-04 23:01, and its `HANDOFF.md` names it as the active branch. It changes the live gate so results stream in. It also adds `/api/inspect/stream`, `/api/sim`, a Simulation & Eval tab, a batch run, and footer switches. This audit covers `main`. Section 8 lists what changes if the base is `live-auditor-view` instead. See open question 1.

## 1. Stack and structure

- The app lives in `autonomous-oversight/`. The repo root holds only `.git`.
- **Framework:** Next.js 16.5.0 with the App Router, Turbopack, `cacheComponents: true` and `partialPrefetching: true`. It runs on React 19.3.1 with strict TypeScript. `AGENTS.md` warns that Next 16 APIs differ from older versions. The docs are in `node_modules/next/dist/docs/` and must be read before coding.
- **Styling:** Tailwind CSS v4, configured CSS-first through `@theme` in `src/app/globals.css` and loaded by `@tailwindcss/turbopack`. There is no `tailwind.config`. The current theme is a dark "projector" theme. It uses the system font stack on purpose, so no font is fetched over the network.
- **UI libraries:** `lucide-react` only. There is no shadcn/ui, Radix, clsx or tailwind-merge. The project has its own primitives in `src/components/ui/`: Button and Toggle, Card and EmptyState, Badge, Tabs, Drawer, CodeBlock and CopyButton, StatTile, `cn` and the tone maps.
- **Where things live:** the one page is `src/app/page.tsx`. Components are in `src/components/{live-gate,timeline,eval,onboarding,shared,ui}` and global styles in `src/app/globals.css`.
- **Scripts:** `dev`, `build`, `start`, `lint` (eslint 10 with eslint-config-next), `typecheck` (`tsc --noEmit`), plus the backend data scripts. There is no test runner and there are no unit tests. Backend smoke scripts are in `scripts/smoke-*.ts`.
- **`node_modules` is not installed**, so there is no baseline yet. Getting one is Phase 1, step 1.

## 2. Existing pages and routes

| URL | What it does today |
|---|---|
| `/` | A server component reads `data/company-handbook.md` with `loadHandbook()` and renders the client component `<Dashboard>`. Dashboard fetches `GET /api/dashboard` on mount. It shows a header and 4 tabs addressed by URL hash. |
| `/#live` (default) | **Live pre-execution gate.** Has a preset list and a JSON payload editor that send to `POST /api/inspect`. Then: 3 auditor lanes, revealed in finish order; rolling-state flags; a race timeline; and a decision banner with the hook-response JSON and a "demo script check". A live hook feed polls `/api/dashboard` every 10 s while this tab is open. |
| `/#timeline` | **30-day oversight.** Has a reading funnel (reduction %), 6 stat tiles and the daily digest strip (30 cards, then claims, then raw events). Below that are the alert inbox (36 alerts, with filters) and the raw-event drawer. |
| `/#eval` | **3-way eval.** Has 4 metric bar panels, a legend, a measured/illustrative badge and notes for each system. Also has a table view, a per-scenario matrix and a list of known limitations. |
| `/#connect` | **Connect-your-agent wizard.** Builds managed-settings.json, gateway-config.json and a curl test command. Runs in the browser only. |
| `GET /api/dashboard` | Returns `DashboardData`: the generated files, or the mock fixture as a fallback, plus the last 50 live-log entries. |
| `POST /api/inspect` | Dry run of the fast gate. Returns a `GateDecision` and appends to the live log. |
| `POST /api/hooks/pre-tool-use`, `POST /api/hooks/post-tool-use` | Claude Code HTTP hooks. The UI does not call them; the wizard only displays their URLs. |

## 3. Protected list

These paths will not be edited, renamed, moved, reformatted or deleted. All are under `autonomous-oversight/`.

- `src/app/api/**`
- `src/lib/**`: every existing file, namely `anthropic.ts`, `auditors/**`, `data-loader.ts`, `digests/**`, `eval/**`, `presets.ts`, `state/**` and `tools/**`. The one exception is a **new** folder, `src/lib/ui/`, for the frontend adapter. It will only receive added files, never changes to existing ones.
- `src/types/**` (these files are marked "LOCKED CONTRACT")
- `scripts/**`
- `data/**`
- `.env*`, including `.env.local.example`
- `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`
- `package.json` and `package-lock.json`. These change only if a frontend-only dependency is approved (see question 6).
- `.gitignore`, `AGENTS.md`, `README.md`

**How this is checked at the end:** run `git diff --name-status main...HEAD` and compare it against this list. The only allowed entries under protected paths are new files (`A`) in `src/lib/ui/`.

## 4. Data map

All UI data comes from two calls:

- `GET /api/dashboard` returns `DashboardData` (`src/types/dashboard.ts`).
- `POST /api/inspect` returns `GateDecision` (`src/types/verdict.ts`).

What the generated data currently contains:

- 1,214 events over 30 days, and 30 digests.
- 19 fast alerts: 17 BLOCKED and 2 ESCALATED.
- 17 slow alerts, from 5 slow auditors: handbook 4, legal 3, economy 5, marketing 3, hr 2.
- An eval with 20 scenarios: 13 violations, 5 decoys and 2 injections.
- Everything was produced in `offline-heuristic` mode.

| Design element | Source and shape | Status |
|---|---|---|
| Verdict count ("N things need a human") | `audit.fastAlerts.length + audit.slowAlerts.length`, which equals `eval.escalatedCardCount`. The existing UI already labels this "what actually needs a human". | Available |
| Stat: actions the AI took | `workspace.events.length` / `workspace.meta.totalEvents` | Available |
| Stat: items you must read | Same as the verdict count. Also `eval.systems[two-speed-gateway].humanItemsToRead`. | Available |
| Stat: reading reduced by | `eval.systems[two-speed-gateway].readingReductionPct`. Without an eval, it is derived the same way `ReadingFunnel` does it. | Available |
| Frozen-tools subline | `SlowAlert.recommendedAction === "freeze-rail"` plus `railToFreeze`, e.g. `pay_vendor:ven-espresso`. The vendor name comes from `workspace.vendors`. This is a **recommendation**: 9 of 17 slow alerts recommend it. No applied-freeze state exists. | Partial (Q3) |
| Auditor card identity | The fast path has exactly these 3 auditors (`FastAuditorId`): `handbook` is Company Handbook, `legal` is Swedish Law (label "Swedish Law & GDPR"), `eu-ai-act` is EU AI Act. | Available |
| Auditor status and open flags | Fast alerts: `FastAlert.blockingAuditors[]` and `severity`. Slow alerts: `SlowAlert.auditorId` is one of **5 different** slow auditors (hr, economy, legal, handbook, marketing). | Partial (Q2) |
| Auditor mandate line | The copy from the brief, plus `AUDITOR_META.scope` in `ParallelAuditorLane.tsx`. | Available (copy) |
| Auditor "last check" | Only `audit.generatedAt`, which is one timestamp for the whole batch run. Also the `evaluatedAt` of the most recent live `GateDecision` in the session. | Partial |
| Alert list: Blocked | `FastAlert` fields: path, decision, day, title, reason, ruleCited, blockingAuditors, evidenceEventIds, latencyMs, mode. | Available |
| Alert list: Detected | `SlowAlert` fields: pattern, daysSpanned, ruleCited, recommendedAction, railToFreeze, hydrationVerified, hydrationNote, digestDays, mode. | Available |
| "Resolved" tag | No resolution field exists anywhere. | Missing: nothing is shown as resolved |
| Alert detail text | **What happened:** for fast alerts, the evidence event's `summary` and the alert title; for slow alerts, `pattern`. **Why it matters:** `reason` and `ruleCited`; for slow alerts, `ruleCited` and `hydrationNote`. **Outcome:** for fast alerts, `decision` and the blocking auditors; for slow alerts, `recommendedAction` and the tool to freeze. | Available (composed from fields) |
| Keep frozen / Release and override / Escalate | No endpoint or handler exists. | Missing: the buttons are left out |
| Evidence events and raw JSON | `evidenceEventIds[]` are looked up in `workspace.events[]`. Each `ToolCallEvent` has eventId, day, timestamp, actor, toolName, toolInput, domain, summary, source and outcome. | Available |
| Day strip markers | Dot: fast alerts on that `day`. Ring: slow alerts whose `daysSpanned` include that day. `DailyDigestCard` also has `blockedCount`, `escalatedCount` and `riskLevel`. | Available |
| Digest panel (`?day=n`) | `digests[]` of type `DailyDigestCard`: day, date, headline, eventCount, riskLevel, and claims[] with eventIds. | Available |
| Replay, current day, play control | None on `main`. All 30 days are complete. | Missing: every day is shown as past; days stay clickable to open their digest |
| "replay mode" chip | No replay concept on `main`. | Missing: the chip is left out |
| Demo setup strip | `workspace.meta.days`, `eval.totalRawEvents`, and `eval.scenarios` filtered by `kind`. | Available |
| 3-way scoreboard | `eval.systems[]`: recall, falsePositiveRate, readingReductionPct, injectionResistance, humanItemsToRead, notes and mode. Caught and missed for each system come from `eval.scenarios[].results[systemId]` (`flagged`, and `path` fast or slow). | Available |
| Measured vs illustrative | `eval.illustrative` and `systems[].mode`. | Available (the badges stay) |
| Injector request | `ClaudeCodePreToolUsePayload` JSON. Presets come from `src/lib/presets.ts`: 13 presets in 4 categories, each with an expected outcome. | Available |
| Injector free-text box | The endpoint needs `tool_name` and `tool_input`. Nothing turns typed English into a tool call. | Missing (Q4) |
| Injector response | `GateDecision`: decision, blockingAuditors, verdicts[] (verdict, severity, ruleCited, reason, latencyMs, citation, mode), stateSnapshot, hookResponse and toolCall. | Available |
| ID for `/dashboard?alert=` | `GateDecision.toolCall.eventId`, of the form `live-<uuid>`. The same event goes to the live log and shows up in the `/api/dashboard` `liveLog` (last 50), but only as the event and the decision, without the auditors' reasons. It is **not** added to `audit.fastAlerts`. | Partial (Q5) |
| Technical: auditor instructions | Fast path: the exported `handbookSystemPrompt()`, `legalSystemPrompt()` and `euAiActSystemPrompt()`. They are server-only and read files. The slow-panel prompts are not exported. | Partial |
| Technical: model tier | `FAST_MODEL` and `DEEP_MODEL`, exported from `src/lib/anthropic.ts`. Server-only; these are model names, not secrets. The stored results were produced by the offline heuristic, and the UI must say so. | Available |
| Technical: rules table | Rule text: `HANDBOOK_RULES` and `LEGAL_RULES`. Thresholds: `POLICY` in `types/policy.ts`. Codes: `StateFlagCode`. The severity of each rule is computed inline in `rolling-state.ts` and is not exported. So "action on breach" can only show the general rule: high or critical is blocked, low or medium goes to a human. | Partial |
| Technical: audit log | `workspace.events[]` (1,214 events) plus `liveLog[]`. | Available |
| Technical: evaluation | `workspace.scenarios[]` (description, ruleRefs, expectedPath), `eval.systems[].notes` and `eval.knownLimitations[]`. The metric definitions exist as doc comments in `types/dashboard.ts`. | Available |

## 5. Existing functionality checklist (regression list)

**Global**
- G1. Loads `/api/dashboard`. Shows a loading state, and an error state with "Try again". Keeps the previous data if a refresh fails. Uses a change signature to skip needless re-renders.
- G2. Reload button.
- G3. Data-source indicator: the generated 30-day simulation or the mock fixture. Auditor-mode indicator: LLM, heuristic or mixed. The most recent gate decision takes priority.
- G4. Deep links `/#live`, `/#timeline`, `/#eval` and `/#connect`.
- G5. Respects reduced motion. Shows a visible focus ring.

**Live gate**
- L1. Presets are grouped as Safe, Decoys, Violations and Prompt injection, and each shows its expected outcome. A click loads the preset.
- L2. ▶ loads and sends a preset in one click.
- L3. The JSON payload can be edited. Includes an "(edited)" state, Reset preset, Format, and validation in the browser with an error message.
- L4. Sends with the Send button or Ctrl/Cmd+Enter. Disabled while running. Results from an older run are ignored once a newer run starts.
- L5. While running, each auditor lane shows a live elapsed timer.
- L6. Lanes are revealed in finish order. Each shows verdict, severity, rule cited, reason, the LLM-fallback error, latency, citation source, lookup, mode and citation link.
- L7. Rolling-state panel with flags, context chips and compute time.
- L8. Race timeline (a Gantt chart).
- L9. Decision banner:
  - the decision (BLOCKED, ESCALATED or FAST-PASSED) and the blocking auditors
  - total latency and browser round trip
  - the hook-response JSON, with a copy button
  - the demo script check: expected vs actual outcome, and the expected rule
- L10. Banner shown when the gate cannot be reached.
- L11. Live hook feed with the 8 newest entries and a refresh button. Polls every 10 s while visible, and refetches after each decision.

**30-day oversight**
- T1. Shows an "Audit not run yet" banner when the generated workspace has no audit.
- T2. Reading funnel: raw events, digests and escalated cards, with the reduction %.
- T3. Six stat tiles: events audited, blocked, escalated, detected, average and p95 gate latency, and state compute time.
- T4. Digest strip with 30 day cards. The riskiest day is preselected and a day can be toggled. Claims show entity, action and status, and each claim can open its raw events.
- T5. Alert inbox:
  - a type filter with counts: All, Fast blocked, Fast escalated, Slow detected
  - a severity filter, and an auditor filter covering both fast and slow auditors
  - "Show more" paging
  - sorted by severity, then day
- T6. Alert cards:
  - fast alerts show decision, severity, latency, day, title, reason, rule, auditors and mode
  - slow alerts show the detected badge, severity, auditor, days, pattern, rule, the recommended action and tool, the two-hop verification note, the digest days and mode
- T7. Raw-event drawer. Looks up the IDs in the workspace events and warns about missing IDs. Shows an event card plus the toolInput JSON with a copy button. Closes with Esc, the backdrop or the Close button.

**Eval**
- E1. Loading, error and "No eval run yet" states.
- E2. Measured vs illustrative badge, and a legend.
- E3. Four metric panels with a "best" marker: recall, false positives, injection resistance and reading reduction.
- E4. Notes for each system, and an "Offline proxy" badge.
- E5. Expandable table view.
- E6. Per-scenario matrix: kind, seam-problem badge, domain, and the outcome for each system with its path.
- E7. Known limitations.

**Connect wizard**
- C1. Gateway base URL, which defaults to the page origin, with Reset.
- C2. Handbook editor, loaded on the server. Has Revert, "Download company-handbook.md", and a line and character count.
- C3. Compliance-pack toggles, which update the active-auditors preview.
- C4. Timeout, tool matcher, fail-closed toggle and async-logger toggle.
- C5. Download gateway-config.json.
- C6. managed-settings.json preview with copy; the install path for each OS with copy; notes.
- C7. curl test command with a sample selector and copy, plus the expected reply.

## 6. Plan

**Principle:** keep the logic of every existing component. Restyle it, and split out the presentation where the new layout needs it. Logic moves only by being imported from a new place. It is never rewritten.

**Phase 1: foundation**
1. Run `npm ci`. Record the baseline results of `typecheck`, `lint` and `build`. Read the Next 16 docs on layouts, `useSearchParams` with Suspense under `cacheComponents`, redirects and `next/font`.
2. `globals.css`: the light-theme tokens from the brief (CSS variables plus Tailwind `@theme`), the type scale, focus ring and reduced motion. Load Inter with `next/font/local` from a committed font file, so the stage demo still works offline.
3. `layout.tsx`: the top nav (logo to `/`, then Dashboard, Demo, and Technical in muted text), active-route highlight, and the mobile Sheet menu.
4. `src/components/shared/DashboardDataProvider.tsx`: move the existing fetch, validation, signature and polling logic out of `Dashboard.tsx` **unchanged**, so all pages share one fetch.
5. `src/lib/ui/adapters.ts`: pure, typed functions that turn `DashboardData` and `GateDecision` into view models: auditor cards, alert rows and details, day cells and scoreboard columns. No `any`.
6. Primitives: restyle `ui/*` (44px buttons, 12px cards, pills). Add a `Sheet` and a `Dialog` built on native `<dialog>`, which traps focus and closes on Esc. Make `Tabs` keep their state in the URL.
7. Shared components in a new folder, `src/components/oversight/`: StatusPill, SeverityChip, Marker (dot or ring), AuditorCard, AlertRow, AlertDetail, EvidenceList with RawJsonDialog, and DayStrip.

**Phase 2: `/dashboard`.** Verdict card, auditor cards and the list/detail view. The list has tabs All, Blocked and Detected, plus the existing severity and auditor filters. `?alert=` and `?day=` open panels, which become a bottom sheet on mobile. Reuses the logic from DailyDigestStrip, the AlertInbox filters and RawEventHydration. **Then stop for review.**

**Phase 3: `/demo`.** Setup strip and scoreboard built from the BenchmarkScorecard data. The injector keeps the `LiveGateTab` state machine unchanged and restyles the injector, lanes and banner. A "Technical details" section holds the state flags, race timeline, hook JSON and script check. Also: the live feed with polling, and "Open in dashboard".

**Phase 4: `/technical?tab=`.** Tabs:
- **Auditors:** the prompts and model tier, rendered on the server.
- **Rules.**
- **Audit log:** events and live log, with search, filters and raw JSON.
- **Evaluation:** scenarios, setups and metric definitions, plus the full existing eval panels: matrix, table and limitations.
- **Connect:** the existing wizard. The handbook is loaded on the server exactly as `/` does it today.

The stat tiles from the 30-day tab also move here.

**Phase 5: `/` Home, then polish.** Old hash links redirect in the browser:
- `/#live` goes to `/demo`
- `/#timeline` goes to `/dashboard`
- `/#eval` goes to `/technical?tab=evaluation`
- `/#connect` goes to `/technical?tab=connect`

Then: empty and loading states, focus states, and checks at 360, 390, 768 and 1440 px.

**Presentation decisions taken by default** (correct me if wrong):
- Fast ESCALATED alerts go under the **Blocked** tab, which covers everything caught in real time. They are labelled "Held for approval", because those calls were not blocked.
- The Connect wizard becomes a fifth tab on `/technical`.

**Files changed:** `src/app/layout.tsx`, `src/app/page.tsx` and `src/app/globals.css`, plus files under `src/components/**` as needed. `Dashboard.tsx` and `DashboardHeader.tsx` are replaced by the nav and the data provider.

**Files added:**
- `src/app/{dashboard,demo,technical}/page.tsx`
- `src/lib/ui/adapters.ts`
- `src/components/oversight/*`
- `src/components/ui/{Sheet,Dialog}.tsx`
- the Inter font file
- `docs/frontend-audit.md`

## 7. Open questions

1. **Base branch.** `main` (checked out, 1 commit) or `live-auditor-view` (3 commits ahead: streaming auditors, batch run, Simulation & Eval tab, footer switches)? *Recommended: `live-auditor-view`, if that is what you will present.* I would extend this audit for it before coding.
2. **Detected alerts vs the 3 auditor cards.** Slow alerts come from 5 slow auditors (HR, Economy, Legal, Handbook, Marketing), not the 3 cards. *Recommended:* the cards count only what that auditor itself raised. That means fast blocks, plus slow alerts from `handbook` (Company Handbook card) and `legal` (Swedish Law card). HR, Economy and Marketing alerts appear in the list and detail under their real names and are not attributed to any card. *Alternative:* attribute each alert by the law it cites. Nearly every alert cites the Handbook, so one alert would count on several cards.
3. **"Frozen."** The data only *recommends* freezing a tool (`recommendedAction: "freeze-rail"`). *Recommended:* the dark pill reads "Freeze recommended", and the detail says nothing has applied it. *Alternative:* show "Frozen", as in the wireframe.
4. **Injector free text.** No backend turns typed English into a tool call. *Recommended:* preset chips are the main path. The existing JSON editor stays, honestly labelled "The tool call the AI would send", with Format, Reset and Ctrl/Cmd+Enter.
5. **Demo to dashboard hand-off.** A live result is not added to the alert list. *Recommended:* link to `/dashboard?alert=live-<uuid>`. The dashboard reads the full `GateDecision` that `/demo` stored in sessionStorage, and falls back to the matching `liveLog` entry (decision and raw event only). Live results appear in their own "Live checks" group and do not count toward the 30-day verdict.
6. **Dependencies.** *Recommended:* no new dependencies, using native `<dialog>` for the Sheet and Dialog, and Inter through `next/font/local`. *Alternative:* add shadcn/ui. That would change `package.json` and the lockfile.

## 8. If the base is `live-auditor-view`

- **Extra protected paths:**
  - `src/app/api/inspect/stream/` and `src/app/api/sim/`
  - `src/lib/sim/`, `src/lib/batch-calls.ts`, `src/lib/inspect-request.ts` and `src/lib/eval/sim-eval.ts`
  - `src/types/{gate-stream,sim}.ts`
  - the root `package.json`, `HANDOFF.md` and the root `AGENTS.md`
  - the changed versions of the protected files above
- **Extra regression items:**
  - auditor lanes stream in over `/api/inspect/stream` (NDJSON)
  - a "Send 10 custom ones" batch run with Stop
  - footer switches stored in localStorage: heuristic model, auto-send presets, and deep dive
  - the Simulation & Eval tab: `/api/sim` start and stop, an N-event picker, and results
  - saved sim runs can be picked on the 3-way eval
  - the example-data notice
- **Data upside:** sim runs are a real "run" concept, with progress through the events and days. That could drive a current day on the DayStrip and justify the replay chip.
