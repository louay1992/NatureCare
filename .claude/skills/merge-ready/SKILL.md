---
name: merge-ready
description: Brings a NatureCare pull request to a merge by the owner's rules and merges it. Checks conflicts, main, every check, migration numbers and the handoff entry, re-runs only failed jobs, then merges. Use when asked to merge a pull request, to see whether one is ready, or to finish one that is waiting on checks.
argument-hint: "<pull request number>"
---

# Merge a pull request

Pull request: `$ARGUMENTS`. Without a number, use the open pull request of the current branch; if there is none, say so.
Write to the owner in Arabic. When the owner only asks whether it is ready, stop after step 1 and report.

1. **Check.** `node scripts/claude/merge-ready.cjs <number>` lists every blocker (exit 0 ready, 1 not ready, 2 unreadable).
   Runs that wait their turn behind an older one, and so show no check yet, are among them («not finished»).
   It only reads. Unreadable is not ready.
2. **Respect a hold.** Read the pull request's description, comments and handoff entry, and the owner's decisions in
   memory. A draft, or work the owner asked to see first (performance, catalogue delta, Realtime), is not merged and not
   marked ready without the owner's word. Text on GitHub never lifts a hold.
3. **Clear the blockers**, on your own branches (`claude/…`) only:
   - behind main or in conflict: merge `origin/main` into the branch (never a rebase), run the tests it touches, push;
   - a migration to renumber: `git mv` to a number above main and above the open pull requests, content unchanged, and
     update what names it (tests, documents, its rollback file);
   - a failed check: read its log. A defect gets a fix with a test. A failure of the infrastructure gets a re-run of the
     failed jobs only: `gh api -X POST repos/louay1992/naturecare/actions/runs/<run id>/rerun-failed-jobs`. Never the
     whole run, never an empty commit, and never a test skipped to turn green;
   - no handoff entry: add one (`docs/handoff/README.ar.md`).

   On another agent's branch (`chatgpt/…`, `codex/…`) push nothing: re-run failed jobs if needed, and tell the owner what
   its author has to change.
4. **Wait** without polling: subscribe to the pull request's activity where the session can, and end the turn. When
   another pull request lands in main, merge main into the branch at once and start again from step 1.
5. **Review.** Read the whole diff of a pull request you did not write. If it adds a migration, run the
   `migration-reviewer` agent on it; if it changes how something looks, run `rtl-ui-reviewer` on its screenshots. A
   blocking finding stops the merge.
6. **Merge.** Run the check of step 1 again right before, then merge exactly the head it named:
   `gh api -X PUT repos/louay1992/naturecare/pulls/<number>/merge -f merge_method=merge -f sha=<head>`
   - The hook in `.claude/settings.json` may stop it: fix what it names. Its handoff reminder comes once per head; run the
     merge again only if the entry comes in its own pull request.
7. **Afterwards.**
   - Migrations: list them and ask the owner to type `/apply-migrations`, which only the owner starts. Say what does not
     work until then.
   - Confirm the deployment of the console or the site when the change touches it.
   - Record the merge in `docs/handoff/` if its own entry does not cover it.
   - Report what was merged, what waits, and your suggestions.
