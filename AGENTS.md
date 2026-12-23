# Agents working on NatureCare

**Language (owner's binding rule, for every agent):** write every message to the owner in Arabic, from the first
reply of a session: replies, progress notes, reports, summaries and questions, even when the instructions, code or tool
output are in English. Code, commit messages, pull request text and English-language docs stay as they are.

Claude and ChatGPT both work on this repository with the owner (owner's decision, 6 December 2026; ChatGPT had stopped
from 1 to 5 December). There is no fixed split: each agent does what the owner asks it. Each agent works on its own
branches and pull requests, records every merge or deployment in `docs/handoff/` (one file per entry), picks migration numbers
above those on `main` and in open pull requests (and, when a higher migration reaches production first, renumbers its
own above it before merging, content unchanged, so the repository order stays the production order), and never pushes to
the other agent's branches. Claude reviews and merges ChatGPT's pull requests once every check is green and there is
no conflict, and applies their migrations to production and preview with the merge (owner's decision, 6 December 2026). Before starting, read:

1. `docs/working-rules.ar.md`: the working rules (one source of truth, no red checks, migrations, releases).
2. `docs/project-map.ar.md`: what is live and where.
3. `docs/handoff/`: the project log, one file per entry since 6 December 2026 (`docs/handoff/README.ar.md`); the newest
   sort last (`ls docs/handoff | sort | tail -15`). It records what changed recently, what touched production and what
   is left. Entries before that date are in the archive, `docs/agent-handoff.ar.md`, newest first.
4. `docs/naturecare-apps-design-reference.ar.md`: the owner's unified design and development reference for all apps
   (ideas, flows, acceptance scenarios, open decisions). Check it before designing a screen or a flow.
5. `docs/ui-ux-reference-adoption.ar.md`: which design references each app already follows and the spec of each
   component still to build. The owner made these references binding for all UI work.
6. `docs/naturecare-development-plan.ar.md`: the owner's development plan (v7). Section 8 holds the motion specs
   taken from the reference videos.
7. `docs/master-work-plan.ar.md`: the agreed order of design, fixes and development for the marketer app, the
   captain app and the console.

For every UI change, use the UI UX Pro Max skill installed in `.claude/skills/ui-ux-pro-max` (owner's decision):
query it (`python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<topic>" --domain ux`, or `--stack react-native`)
and pass its pre-delivery checklist (`references/pro-rules.md`). Keep NatureCare's palette and fonts.

To watch a reference video the owner sends (Facebook reel, Instagram, YouTube, TikTok), run
`python3 scripts/watch-video.py <url> --out <scratch dir>` (needs `pip install yt-dlp` and ffmpeg). It writes contact
sheets of frames and the caption. Plain page fetches of Facebook only return an error page.

Always, for every change you merge or publish (not only when asked):

- Add an entry as a new file in `docs/handoff/`, named `YYYY-MM-DD-HHMM-<agent>-<slug>.ar.md` in UTC (owner's decision,
  6 December 2026: a shared top of one file conflicted on every merge into `main`). Never add to the archive
  `docs/agent-handoff.ar.md`. The entry says:
  - what changed
  - what touched production
  - what is left
  - suggestions for improving, extending or adjusting what you built (especially design)
- Put the same content in the pull request description.
- Tell the owner your suggestions in your reply. Implement them only when the owner decides.
- Merge `origin/main` into your branch before merging and run the tests again.
- While a pull request waits for checks, merge `origin/main` into it as soon as another pull request lands, without
  waiting for GitHub to report a conflict (a conflicting pull request runs no checks).
- Keep checks split into short parallel jobs (owner's decision, 6 December 2026; `docs/working-rules.ar.md` section 2):
  a new journey or test joins a short group or a new one, and a failed check re-runs only its failed jobs.
- Never reuse a version or build number. Reserve each new one in the log first.

## Catalogue code (change-only sync)

The marketer and supervisor apps keep the catalogue cards they were sent and fetch only what the change log
(`naturecare_private.catalogue_changes`) names since their cursor; nothing reloads the whole catalogue on a timer. A
migration that changes how a card or a label is computed, without telling the apps, therefore leaves stale cards on
every device, silently. So:

- Any migration that changes a function or view in the closure of `catalogue_sync_core`, `commerce_catalog`,
  `supervisor_storefront_catalog` or `marketer_availability_catalogue` must update `tests/fixtures/catalogue-closure.json`
  (the md5 the test prints, the migration's file name, and one decision), and carry the decision out:
  - `identical`: a parity test in the same pull request proves every answer byte-identical;
  - `reconcile`: some cards may change; after deploy, off-peak and outside the night's window (03:30 to 04:30 Damascus), run
    `call naturecare_private.catalogue_reconcile();` until `finished_at` of shard 0 in `catalogue_reconcile_runs` is set (each
    call ends within about a minute; together they log exactly the changed cards) and record it in the handoff entry;
  - `replace`: the migration ends with `insert into naturecare_private.catalogue_changes(kind) values ('g');` (every
    app takes a complete set at its next sync);
  - `epoch`: the card's shape changed; the migration bumps `naturecare_private.catalogue_log_state.schema_epoch`.
  `tests/catalogue-closure-pin.test.cjs` fails until the fixture matches.
- A new table or column read by that closure needs a `catalogue_cap_` capture trigger or a reasoned entry in
  `tests/catalogue-capture-allowlist.json` (`tests/catalogue-trigger-coverage.test.cjs`).
- A script that writes catalogue tables with `session_replication_role = replica` (triggers off) must end with
  `insert into naturecare_private.catalogue_changes(kind) values ('g');` or be followed by the reconciler.
- The night jobs (`naturecare-catalogue-nightly`, `-nightly-1`, `naturecare-catalogue-prune`) are recorded as active on
  production since 22 December 2026 (handoff `2026-12-22-0954`), without `20261223230500_catalogue_night_locks`, which is
  still to be applied and then needs `catalogue_jobs_schedule()` once (it replaces the old jobs with short runs; the
  migration changes no job): how, between two nights, and how to watch, stop and undo them is
  `docs/catalogue-night-jobs.ar.md`. Schedule them again only after that migration and with the owner's opt-in, never in a
  migration without it. The server cuts every statement after 2 minutes, so a new night step is its own transaction of a few
  seconds inside `catalogue_night_run` or `catalogue_prune_tick`, never a longer statement. Their one lock
  order is in that migration's header; a new path that locks the label cache, the memos or `catalogue_log_state` follows it
  and gets a case in `tests/catalogue-night-locks.cjs`. The rollback of the whole stage is
  `docs/verification/catalogue-delta-rollback.sql`, and of that migration alone `catalogue-night-locks-rollback.sql` beside
  it (regenerate both with `node scripts/catalogue-delta-rollback.cjs` when a migration of the stage changes).
