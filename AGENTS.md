# Agents

The app lives in `autonomous-oversight/` (see `autonomous-oversight/README.md` and `autonomous-oversight/AGENTS.md` for Next.js 16 rules).

- Do not spend Claude tokens unprompted (verify with heuristics / `OVERSIGHT_OFFLINE=1`).
- Commit only when asked.
- Never print or commit `.env.local`.
