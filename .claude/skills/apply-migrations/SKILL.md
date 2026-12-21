---
name: apply-migrations
description: Applies the migrations merged into main to the NatureCare preview and then to production, with the md5 guard, a rehearsal, read-only verification and a handoff entry. Only the owner starts it.
argument-hint: "[preview | production | both]"
disable-model-invocation: true
---

# Apply merged migrations

Target: `$ARGUMENTS` (empty means the preview first, then production). Write to the owner in Arabic.

The rules are `docs/working-rules.ar.md` section 3 and the owner's latest decisions. Read the newest entries of
`docs/handoff/` and the memories about migrations first. **The owner typing this command allows the migrations that are
pending and not held; it does not lift a hold.** The Realtime six (20261220090000 to 20261220100300) and the catalogue
delta wait for the owner's explicit word and have their own plans; never apply them with this skill.

| Database | Project | Connector |
|---|---|---|
| preview | `hhlxiiflagorbnodmhed` | the Supabase account labelled Preview |
| production | `kppfaheorfkpifihjcpw` | the other Supabase account |

Call `list_projects` on a connector before using it: the tool names differ between sessions, the project ids do not.
Finish the preview, verification included, before production.

## Steps, for each database

1. **Read the state.** `git fetch origin main`. Save the result of `list_migrations` as JSON in the scratchpad, as
   returned (a list of `{version, name}`).
2. **Generate the checks**, with `--out` in the scratchpad:
   `node scripts/claude/migration-apply.cjs --database <preview|production> --journal <file> --mode check --out <dir>`
   - It refuses when merged versions below the latest recorded one are missing. Pass them in `--held` only when an owner
     decision holds exactly those; name the decision in your report. Otherwise stop and ask the owner.
   - A migration that is to run and is lower than the latest recorded one is never forced in: stop and ask.
   - `unknown` lists what the preview holds from open pull requests; say so.
   - Nothing pending: say so and stop.
3. **Review each pending migration** with the `migration-reviewer` agent, unless its pull request already had that review
   on the same text. A blocking finding stops the application.
4. **Read what the pull request and its handoff entry ask for** besides SQL: an Edge Function to deploy first, a setting,
   a cron job, a rollback file. Production settings, secrets and scheduled jobs need the owner's own yes.
5. **Run the check scripts** with `execute_sql`, the exact file text, one file per call. Only the first can pass before
   anything is applied; the later ones expect the one before them.
6. **One migration at a time, in order:** generate `--mode rehearse`, run its script and see `rehearsal passed`; then
   generate `--mode apply`, compare the script's sha256 with `manifest.json`, run it and see `applied`.
   - A rehearsal takes the same locks as the application, so skip it on production only for a migration whose text says
     it is heavy, and tell the owner.
   - After an error or a dropped connection, read the journal before anything else: the migration is either recorded in
     full or left no trace. Never send a script twice without that reading.
   - An error starting with `guard:` is a stop, not something to work around. Never edit a generated script.
7. **Verify.** Run `verify.sql`: every row must have `ok = true`. Compare a failing row with the state before the
   application, since an older object can cause it. Then check what the migration itself promises (counts of policies,
   grants, a call to a new function as the right role), read-only.
8. **Record it.** Add a new file to `docs/handoff/` (`docs/handoff/README.ar.md`): commit, versions, md5, the latest
   version and row count before and after, the verification, what is held and why, and the rollback file.

## Never

- `apply_migration`, `supabase db push`, `supabase db pull`, or SQL typed by hand to change the schema.
- An edit of `supabase_migrations.schema_migrations`, or a second run of a recorded migration.
- Customer, captain or marketer data in the report, the log or the scratchpad.

End with a short report: what was applied where, what is held, what is left.
