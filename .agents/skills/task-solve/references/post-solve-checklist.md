# Post-Solve Checklist

Present concrete, actionable suggestions after `git commit` succeeds. Do **not** edit extra docs or run external tracker commands until the user confirms.

## 1. Documentation Proposals

Check whether any of the following should be updated based on what changed:

- **Repository docs**: `README.md` or `website/docs/` (new user-facing features, DSL syntax, CLI flags, UI controls).
- **Agent / architecture rules**: `AGENTS.md` (new build/test scripts, new packages, changed conventions).
- **Code documentation**: JSDoc/TSDoc on new public APIs, protocol types, or non-obvious layout heuristics.
- **External / research notes**: Concrete bullet points the user can copy into their research project documentation if relevant.

If no documentation update is needed, state that explicitly and briefly explain why.

## 2. Plan Housekeeping

- If the plan file in `docs/plans/` was not yet marked `Completed` with the commit hash in the main commit, offer to update its status to `Completed` (and record the commit hash) either in a small follow-up commit or amended commit (only upon confirmation).

## 3. Optional Issue & Effort Summary

- Only if a GitHub issue is referenced in the plan or the user asks for tracking text:
  - Draft a concise ready-to-post issue comment summarizing:
    - What was implemented
    - How it was verified (build/lint/tests/manual checks)
    - Commit hash (and branch name)
  - Include a brief effort/time-tracking template (task scope, rough effort breakdown) for the user to fill in or adjust.
  - Ask for confirmation before executing any `gh issue comment` / `gh issue close` command.
