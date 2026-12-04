# Frontend audit: Oversight redesign

This audit covers `main` @ `9a52848`, the base you chose. The redesign happens on branch `frontend-redesign`. The audit itself was read-only.

## 0. Decisions from review (2026-12-04)

1. **Base branch:** `main`.
2. **Auditors:** the 3 auditor cards are the 3 *gate* auditors: Handbook, Swedish Law & GDPR, and EU AI Act. They count only real-time (gate) results. Across-days findings come from the separate 5-domain review panel (HR, Economy, Legal, Handbook, Marketing) and are shown under that reviewer's name. They are not merged into the cards.
3. **No "Frozen" state.** The outcome follows the hook decision.
   - **BLOCKED** (`deny` + reason): the action is stopped, the auditors' answer is sent back to the agent, and a human review is requested.
   - **ESCALATED** (`ask`): the agent pauses until a human approves.
   - A setting to choose "send back to agent" vs "review and pause" is planned by the team. It does not exist in the code yet, so no switch is shown until it does.
4. **Earlier questions 4–6** were re-checked against the new code (see sections 4 and 7).

## 1. Stack and structure

- **Location:** the app lives in `autonomous-oversight/`. The repo root has a `package.json` that only forwards scripts, plus `HANDOFF.md` and `AGENTS.md`.
- **Framework:** Next.js 16.5.0 with the App Router, Turbopack, `cacheComponents: true` and `partialPrefetching: true`. It runs on React 19.3.1 with strict TypeScript.
- **Styling:** Tailwind v4, configured CSS-first in `src/app/globals.css`. The theme is a dark "projector" look using the system font stack.
- **UI libraries:** `lucide-react` only. The project has its own primitives in `src/components/ui/`.
- **Where things live:** the one page is `src/app/page.tsx`. Components are in `src/components/{live-gate,timeline,sim,eval,onboarding,shared,ui}`.
- **Tests:** there are none. Backend smoke scripts are in `scripts/`.
- **Baseline before any change** (after `npm ci`):
  - `npm run build`: passes. Routes are `/` (static) and 7 dynamic API routes.
  - `npm run lint`: 0 problems.
  - `npm run typecheck`: passes once Next has generated its route types. On a fresh clone it reports `LayoutProps` as missing until the first `next build` or `next dev`. That issue already existed.

## 2. Existing pages and routes

| URL | What it does today |
|---|---|
| `/` | A server component loads `data/company-handbook.md` and renders the client component `<Dashboard>`. It has a header, 5 tabs addressed by URL hash, and a sticky footer with switches. Data comes from `GET /api/dashboard`. |
| `/#live` (default) | **Live gate.** Contents: the injector (presets, a 10-call batch run, JSON editor), rolling state and the live feed (polled every 10 s). The 3 auditor lanes stream their work live from `POST /api/inspect/stream`. Then come the decision banner and the race timeline. |
| `/#timeline` | **30-day oversight.** Example-data notice, reading funnel, stat tiles, digest strip, alert inbox and raw-event drawer. |
| `/#sim` | **Simulation & Eval.** Runs the gate and the single monolithic auditor over the first N events (`/api/sim`). Has start and stop, a progress bar polled every 1 s, and results. |
| `/#eval` | **3-way eval.** A dataset switcher (the precomputed baseline or a saved sim run), metric panels, notes for each system, a table, a per-scenario matrix and known limitations. |
| `/#connect` | **Onboarding.** Uses `GET/POST /api/onboarding`. You edit the handbook and choose packs; it compiles the rolling state, which you can apply, extract with Claude, or reset. Also shows managed settings and a curl test. |
| API routes | `GET /api/dashboard`, `POST /api/inspect`, `POST /api/inspect/stream`, `GET/POST /api/sim`, `GET/POST /api/onboarding`, and `POST /api/hooks/{pre,post}-tool-use`. |

## 3. Protected list

These paths will not be edited, renamed, moved, reformatted or deleted. All are under `autonomous-oversight/` unless marked as repo root.

- `src/app/api/**`: dashboard, inspect, inspect/stream, sim, onboarding and hooks.
- `src/lib/**`: every existing file. The one exception is a **new** folder, `src/lib/ui/`, for the frontend adapter, which only receives added files.
- `src/types/**`
- `scripts/**`
- `data/**`
- `.env*`, including `.env.local.example`
- `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `package.json` and `package-lock.json`
- `.gitignore`, `AGENTS.md` and `README.md`
- At the repo root: `package.json`, `HANDOFF.md` and `AGENTS.md`

**How this is checked at the end:** run `git diff --name-status main...HEAD`. No entry may match this list, except new files (`A`) under `src/lib/ui/`.

## 4. Data map (current data on `main`)

**Where the data comes from:**
- `GET /api/dashboard` returns `DashboardData`: workspace, digests, audit, eval, liveLog, simRun and simRuns.
- `POST /api/inspect/stream` returns NDJSON `GateStreamMessage`s, ending in a `GateDecision`.
- `GET /api/sim` returns the current `SimRunSummary`.
- `GET /api/onboarding` returns the `RollingStateConfig`, including its `provenance[]`.

**What the generated data contains:**
- 1,277 events over 30 days, and 30 digests.
- Scenarios: 17 violations, 6 decoys and 2 injections.
- **360 gate alerts:** 120 BLOCKED (83 high, 37 critical) and 240 ESCALATED (all medium).
- **216 across-days alerts.** By reviewer: marketing 98, economy 53, handbook 48, legal 13, hr 4.
- `eval.escalatedCardCount` is **576**. Our system's `readingReductionPct` is **54.9%**. For comparison, the monolithic auditor's is 76.4% and the self-reviewing AI CEO's is 97.7%.
- 4 saved Claude sim runs (40, 40, 100 and 300 events). Only the newest (40 events) includes the single-auditor comparison.

| Design element | Source | Status |
|---|---|---|
| Verdict count ("N things need a human") | `audit.fastAlerts.length + audit.slowAlerts.length`, which equals `eval.escalatedCardCount` (576) | Available |
| Stats: actions, items to read, reduction | `workspace.events.length`, the count above, and `eval.systems[two-speed-gateway].readingReductionPct` | Available |
| Auditor cards | Gate auditors via `FastAlert.blockingAuditors[]`, `decision` and `severity`. By auditor: handbook 303, legal 85, eu-ai-act 84. | Available |
| Auditor "last check" | `audit.generatedAt` (batch run), or `evaluatedAt` of the most recent live decision in this session | Partial |
| Card status pill | Sent back (any BLOCKED), Paused (only ESCALATED), All clear | Available (decision 3) |
| Alert list: Blocked | `FastAlert` | Available |
| Alert list: Detected | `SlowAlert`, with the reviewer's name from `SLOW_AUDITOR_LABELS` | Available |
| Resolved state | None exists | Missing: nothing is shown as resolved |
| Keep / Release / Escalate actions | No endpoint exists | Missing: omitted |
| "Send back" vs "review and pause" setting | Not in the code | Missing: omitted until the backend has it |
| Alert detail text | Composed from `title`, `reason` or `pattern`, `ruleCited`, `decision` or `recommendedAction`, and the evidence event's `summary` | Available |
| Evidence and raw JSON | `evidenceEventIds[]` looked up in `workspace.events[]` | Available |
| Day strip and digest panel | `digests[]`, fast alerts per `day`, slow alerts per `daysSpanned` | Available |
| Replay / current day | No playback of the 30 days. Sim runs audit the first N events (`completed`, plus `day` on `recent[]`). | Partial: the strip is all-past and read-only; it opens digests |
| Header chip | `workspace.meta.days` and `source`. Shown as "AI-run company · 30-day simulation", not the brief's "replay mode", which would overstate it. | Available |
| Demo setup strip | `workspace.meta.days`, `eval.totalRawEvents`, and scenarios by kind | Available |
| 3-way scoreboard | `eval.systems[]` and `eval.scenarios[].results` (precomputed). For a sim run: `simRuns[].eval` plus `summary.capture`, `falsePositives` and `singleAuditor`. | Available |
| Injector | `PRESETS`, `BATCH_CALLS`, and the JSON payload sent to `/api/inspect/stream` with `forceOffline` | Available |
| Injector free text | Nothing turns typed English into a tool call | Missing: preset chips, plus the JSON editor labelled honestly |
| Hand-off to `/dashboard?alert=` | `GateDecision.toolCall.eventId` (`live-<uuid>`). It goes to `liveLog` (event and decision only), not to `audit.fastAlerts`. The full decision can be passed in sessionStorage. | Partial |
| Technical: auditor instructions | Gate: `handbookSystemPrompt()`, `legalSystemPrompt()` and `euAiActSystemPrompt()` (server-only). The slow-panel prompts are not exported. | Partial |
| Technical: model tier | `FAST_MODEL` and `DEEP_MODEL` (server-only), plus the `start.engine` and `model` reported by the stream | Available |
| Technical: rules | `GET /api/onboarding` `config.provenance[]` (label, value, source, citation), plus `HANDBOOK_RULES`, `LEGAL_RULES` and `POLICY` | Available. Severity per rule: partial. |
| Technical: audit log | `workspace.events[]` and `liveLog[]` | Available |
| Technical: evaluation | `workspace.scenarios[]`, `eval.systems[].notes`, `eval.knownLimitations[]` and `simRuns[]` | Available |

## 5. Existing functionality checklist (regression list)

**Global**
- G1. Loads `/api/dashboard`. Shows a loading state, and an error state with retry. Keeps the previous data if a refresh fails. Uses a change signature that includes the sim runs.
- G2. Reload button.
- G3. Data-source badge and auditor-mode badge. The most recent decision takes priority.
- G4. Hash deep links: `#live`, `#timeline`, `#sim`, `#eval` and `#connect`.
- G5. Footer switches stored in localStorage: Heuristic model, Auto-send presets and Deep dive.
- G6. Polls every 10 s on the live gate. Refetches when the eval opens, and when a sim run finishes.
- G7. Respects reduced motion. Shows a visible focus ring.

**Live gate**
- L1. Preset groups (Safe, Decoys, Violations, Prompt injection), each showing its expected outcome.
- L2. Auto-send on: a click loads the preset and sends it. Auto-send off: a click loads it, and ▶ loads and sends.
- L3. JSON editor: "(edited)" state, Reset preset, Format, and validation errors.
- L4. Sends with Send or Ctrl/Cmd+Enter. A newer run aborts the older one, including its Claude calls on the server.
- L5. "Send 10 custom ones" batch: runs one at a time with a 900 ms pause, shows progress, can be stopped, and lists results. Each denial or escalation shows "Review requested", with who and which rule.
- L6. Streaming lanes. Each shows an activity chip, the mode and model, a live timer, and a trace (steps, tool lookups, reasoning and verdict JSON, collapsible and following Deep dive). Then the verdict: rule, reason, fallback error, citation, lookup and link.
- L7. Engine badge (Claude and model, or Heuristic) and an elapsed-time badge.
- L8. Rolling-state panel: flags, context chips and compute time.
- L9. Decision banner, hook-response JSON with copy, and the demo script check.
- L10. Race timeline.
- L11. Banner shown when the gate cannot be reached.
- L12. Live feed with refresh.

**30-day oversight**
- T1. Example-data notice. "Audit not run" banner.
- T2. Reading funnel. T3. Stat tiles.
- T4. Digest strip: the riskiest day is preselected and a day can be toggled. Claims open their raw events.
- T5. Alert inbox: a type filter with counts, plus severity and auditor filters (gate and review panel), Show more, and sorting.
- T6. Alert cards, fast and slow, with all their fields.
- T7. Raw-event drawer: looks up the events, warns about missing IDs, shows the JSON with copy, and closes with Esc or the backdrop.

**Simulation & Eval**
- S1. Event count: number input, range slider, quick counts and an "All" button. Shows an estimate.
- S2. Start, using the engine from the Heuristic switch, and Stop, which keeps finished audits. Disabled while busy.
- S3. Progress bar. Polls every 1 s while active. Triggers a refresh when a run finishes. Shows errors.
- S4. Results: engine badge and status line; a capture and false-positive table (gate vs single auditor); stat tiles; scenario table; non-planted events with an All / Flagged-only filter; recent audits.

**Eval**
- E1. Dataset switcher between the baseline and saved sim runs. Loading, error and empty states.
- E2. Example-data notice; badges for measured, illustrative, Claude run or heuristic run; legend.
- E3. Four metric panels, with N/A handling and a "best" marker.
- E4. Notes for each system, and the "Offline proxy" badge.
- E5. Table view.
- E6. Per-scenario matrix, plus a non-planted row.
- E7. Known limitations.

**Onboarding**
- C1. Loads `GET /api/onboarding` on mount. Has the pack toggles and the handbook editor, with Revert text and Download .md.
- C2. Rolling-state provenance cards, an "Unsaved changes" or "Active on gateway" badge, and the list of suspended vendors.
- C3. Apply to Live Gateway; Extract with Claude (disabled when Heuristic is on); Reset to default; status and error notes.
- C4. Inspect the config JSON, with download and copy.
- C5. Base URL with Reset, a preview of the active auditors, timeout, matcher, the fail-closed and async-logger switches, and download of gateway-config.json.
- C6. managed-settings.json preview with copy, and the install path for each OS with copy.
- C7. curl test with a sample selector and copy.

## 6. Plan

**Route structure**
- `/`: Home. Old hash links redirect in the browser:
  - `#live` goes to `/demo`
  - `#timeline` goes to `/dashboard`
  - `#sim` goes to `/technical?tab=simulation`
  - `#eval` goes to `/technical?tab=evaluation`
  - `#connect` goes to `/technical?tab=connect`
- The route group `src/app/(product)/` contains `dashboard`, `demo` and `technical`. Its shared layout holds one data provider, so all three pages share a single `/api/dashboard` fetch.

**Phase 1: foundation**
1. Light-theme tokens. The existing token names are remapped, so old components stay readable during the move.
2. Inter loaded with `next/font/local`, so the demo works offline.
3. Top nav and mobile menu.
4. `DashboardDataProvider`: the fetch and polling logic moved unchanged out of `Dashboard.tsx`.
5. `src/lib/ui/adapters.ts`.
6. Primitives restyled: 44px targets, a native `<dialog>` for Sheet and Dialog, and Tabs that keep their state in the URL.
7. Shared components: StatusPill, SeverityChip, Marker, AuditorCard, AlertRow, AlertDetail, EvidenceList with RawJsonDialog, and DayStrip.

**Phase 2: `/dashboard`.** Then stop for review.

**Phase 3: `/demo`.** The live gate logic is kept as it is.

**Phase 4: `/technical`.** Tabs: Auditors, Rules, Audit log, Evaluation, Simulation and Connect.

**Phase 5: Home, redirects and polish.** Checks at 360, 390, 768 and 1440 px.

**Settings:** the footer switches (Heuristic model, Auto-send, Deep dive) stay as localStorage settings. They appear on `/demo` and `/technical`.

## 7. Gaps and notes for the team

**What the dashboard will show.** These are the real values from the data on `main`:
- The headline will read "576 things need a human".
- On the scoreboard, our reading reduction (54.9%) is the lowest of the three. Recall and false positives are the best.

**Changes I won't make, because they would require backend work:**
- **A smaller, honest headline.** That needs the data or the batch audit to change. A presentation-only alternative would be to group the alerts by rule, which you can ask for.
- **Resolved state, and the keep, release or escalate actions.** No backend exists for them.
- **The "send back" vs "review and pause" setting.** It isn't in the code yet.
- **Free-text injector.** Nothing turns typed English into a tool call.
- **Slow-panel prompts.** They are not exported.
- **Severity per rule.** It is computed inline and not exported.

**Hand-off from `/demo` to the dashboard.** Live results are not part of the 30-day alert list. The dashboard opens them from sessionStorage, falling back to `liveLog`. They appear as "Live checks" and are not counted in the verdict.

## 8. Outcome (2026-12-05)

**Decision changed after review:** the light, grayscale theme from the brief was dropped. The site uses a dark theme that refines the original projector palette. Status is shown as Blocked (red), Paused (amber), Detected (violet) and All clear (green), always with an icon and label. The mark colours pass the dataviz validator for colour-blind separation on the dark surface.

**Pages**
- `/`: pitch, one button ("Watch it live" → `/demo`) and an abstract gate diagram. Old `/#live`, `/#timeline`, `/#sim`, `/#eval` and `/#connect` links redirect to the new pages.
- `/dashboard`: verdict, the three gate auditors (with the rules each cites most), the alert queue (`?alert=`), day tiles with digests (`?day=`) and live checks handed over from the Demo page.
- `/demo`: setup facts, 3-way scoreboard, gate settings, the live gate (logic unchanged) and an "Open in dashboard" hand-off.
- `/technical?tab=`: Auditors, Rules, Audit log, Evaluation, Simulation, Connect.

**Removed (frontend only, replaced by the pages above):** the single-page shell `Dashboard.tsx`, `DashboardHeader.tsx`, `components/timeline/*` and `ui/Drawer.tsx`. `DashboardFooter` became the inline `GateSettings` card.
