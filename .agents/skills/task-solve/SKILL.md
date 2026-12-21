---
name: task-solve
description: >-
  Implement an approved plan from docs/plans/, verify build, lint, formatting, and
  task checks, stop before committing to propose a commit for developer review,
  and suggest documentation and optional tracking follow-ups after commit.
  Use when the user asks to execute/solve a planned task or invokes task-solve.
---

# Task Solve

Execute an approved plan from `docs/plans/`, verify everything cleanly, and enforce a developer review gate before committing.

## Language

Communicate in the user's language (German if the user wrote in German, otherwise English). Keep technical identifiers, file paths, and command names exact.

## Workflow

1. **Load Plan & Project Rules**
   - Read `AGENTS.md` at the repository root.
   - Locate the target plan file in `docs/plans/` (excluding `README.md`) using this priority order:
     1. **Explicit argument**: A plan file path or slug/keyword specified by the user.
     2. **Branch match**: A non-`Completed` plan whose header metadata (`Branch`) matches `git branch --show-current`.
     3. **Sole open plan**: If only one plan in `docs/plans/` has status `Draft`, `Approved`, or `In Progress` (ignoring `Completed` plans), select it and state which plan was picked.
     4. **Ask the user**: If multiple or zero open plans match, list only the non-`Completed` plans (with status and branch) and ask which one to execute.
   - Confirm which solution approach is approved and resolve any open questions in the plan before modifying source code.

2. **Git Pre-Flight Check**
   - Run `git branch --show-current` and `git status --short`.
   - If currently on `main`, **stop** and ask the user whether to create/switch to a dedicated descriptive task branch first.
   - If unrelated uncommitted changes exist, warn the user and ensure those files remain untouched throughout implementation and staging.

3. **Execute the Plan**
   - Update the plan file's `Status` to `In Progress`.
   - Implement the approved steps cleanly, adhering to `AGENTS.md` (no `console` calls, `import type` for type-only imports, `_` prefix for intentionally unused args, no duplicate logic).
   - Check off completed steps (`- [x]`) in the plan file. Only append a short `## Notes` bullet at the end if there was an actual deviation from the plan.

4. **Verify Changes**
   - Run `npm run build` (and `npm run -w website build` if `website/` or shared UI/protocol/diagram exports used by it were affected).
   - Run `npm run lint:check`.
   - Format only the files you created or modified using `npx prettier --write <changed-files...>` and verify with `npx prettier --check <changed-files...>`. Never run global `npm run format` if unrelated dirty files exist.
   - Run any task-specific tests or manual verification steps defined in the plan and record the exact results in the plan's execution notes.

5. **Developer Review & Commit Gate (Mandatory Stop)**
   - **Hard Rule**: Never run `git commit` or `git push` without explicit developer review and confirmation.
   - Present a clear review summary containing:
     - Modified/created files grouped by package.
     - Exact verification results (commands run and outcomes).
     - Output of `git status --short` and `git diff --stat` for your changes.
     - Exact list of files proposed for staging (explicitly excluding unrelated pre-existing dirty files).
     - Proposed commit message (concise imperative subject + optional bullet points; include `#<id>` only if a GitHub issue is linked).
   - Wait for the developer's explicit approval or requested edits. Once approved, stage only the confirmed files and run `git commit`.

6. **Post-Solve Follow-Up Proposals (Do Not Auto-Apply)**
   - After the commit succeeds, work through [post-solve-checklist.md](./references/post-solve-checklist.md) and present concrete proposals for:
     - **Documentation updates** (only where genuinely warranted).
     - **Plan status completion** (marking the plan `Completed` with the commit hash, if not already included in the commit).
     - **Optional GitHub issue / effort note** (only if linked or requested; never run `gh` write commands without confirmation).
