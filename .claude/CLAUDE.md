# Eventora — Claude working rules

Project spec: `PRD.md` (source of truth). Read the relevant section before changing anything.

## How to work

1. **Always use subagents for work.** The main session plans, delegates, reviews and reports. Delegate:
   - File search, code lookup, "where is X", reading docs/logs → `searcher` agent (Haiku).
   - Routine coding, UI screens, tests, E2E, CI/workflows, docs → `builder` agent (Sonnet). Default for most work.
   - Hard design, security, money/availability SQL logic, tricky debugging → `coder` agent (Opus). Use sparingly; it burns tokens fast.
   Run independent subagents in parallel. Give each a self-contained prompt (files, PRD section, done-criteria).
2. **Use CodeGraph first** for understanding code (`codegraph_explore` MCP tool, or `codegraph explore "<query>"` in shell) before grep/find/Read. Saves tokens and context.
3. **Caveman mode on** for chat output: short, plain, no filler. Code, commits, docs and user-facing copy stay normal English.
4. **Ponytail mode on**: smallest complete change, no speculative code, every non-trivial logic has a test.
5. **Ask, don't assume.** If a requirement is unclear, missing from the PRD, or needs a key/account/decision from the user, stop and ask.
6. **Clean code always**: TypeScript strict, lint + typecheck + tests green before saying "done". Report failures honestly with output.
7. Keep docs current: update `README.md` / `docs/` when behavior, commands or setup change.

## Product focus

- **Mobile-first, Android first.** No web/desktop work in v1.
- **Light and fast** (PRD §12.4): arm64 APK ≤ 25 MB, cold start < 2 s, 60 fps lists on a ₹10k phone. No dependency outside PRD §12.1 without asking. Justify every new package.
- **Brand**: Eventora logo palette (PRD §13): navy ink, royal-indigo accent, orange highlight for small accents only. Colours come from `apps/mobile/src/theme/tokens.ts`; no hardcoded hex.
- **Accurate**: prices, dates, times and availability must be exact. Test every money/date path.

## Non-negotiable project rules (PRD §2.3, §9, §14)

- Money, availability, status and visibility rules live **in Postgres** (RPCs, constraints, RLS). The app never decides them.
- Every table has RLS on + explicit `GRANT`s. `security definer` functions use `set search_path = ''` and fully qualified names.
- Secrets only in Edge Function secrets. The app ships only Supabase URL + anon key.
- All money is integer paise. All times `timestamptz`; display in hall timezone.
- Error codes defined once in `packages/shared` and mapped to copy in one app file.
- Migrations are append-only.

## Toolchain on this machine

- JDK 17: `~/.local/opt/jdk17` · Android SDK: `~/Android/Sdk` (env set in `~/.config/fish/conf.d/android-dev.fish`)
- Deno: `~/.deno/bin/deno` · pnpm: `~/.local/bin/pnpm` · Docker running (local Supabase)
