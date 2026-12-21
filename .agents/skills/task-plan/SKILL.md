---
name: task-plan
description: >-
  Analyze a task description against AGENTS.md and the codebase, design and evaluate
  concrete solution approaches with verification strategies, list risks and steps,
  and write an implementation plan to docs/plans/ without editing source code.
  Use when the user asks to plan a task or invokes task-plan.
---

# Task Plan

Create a short, scannable implementation plan in `docs/plans/` before modifying source code.

## Brevity & Readability (Hard Rules)

- **Target length**: ~40–70 lines total (hard ceiling ~90 lines for complex tasks). Must be readable in under 1 minute.
- **The plan file IS the answer**: Write it like a sharp, direct engineering reply—no formal spec prose, no multi-sentence paragraphs, and **no Markdown tables** (hard to read in raw `.md` files); use concise bullet lists instead.
- **Zero repetition**: Do not repeat file lists across Current State, Approaches, and Steps. Do not repeat standard `AGENTS.md` CI gates (`build`, `lint:check`, `prettier`) under every approach—only mention task-specific tests/checks.
- **Omit unneeded sections**: Leave out `Open Questions` if none exist; never add empty placeholder sections (like empty `Execution Notes`).

## Language

Write the plan file and your summary response in the user's language (German if the user wrote in German, otherwise English). Keep technical identifiers, file paths, and command names exact.

## Workflow

1. **Capture Task Input**
   - Use the user's task description as the primary source of truth.
   - Do **not** require an issue ID. Only fetch a GitHub issue (`gh issue view <id>`) if explicitly referenced.

2. **Rules & Git Pre-Flight Check**
   - Read `AGENTS.md` and inspect `git branch --show-current` and `git status --short`.
   - Verify work is on a dedicated, sensibly named task branch (never `main`). If on `main` or if unrelated dirty files exist, note it in 1 bullet and suggest a branch name—do **not** switch branches or touch unrelated files.

3. **Analyze Current State**
   - Inspect affected `packages/*` and `website/` modules.
   - Summarize only the core bottleneck and key affected packages in 2–4 short bullets (no exhaustive per-file catalog).

4. **Design & Evaluate Approaches**
   - Present 2–3 concrete approaches as compact bullet blocks (2–3 nested bullets each: `Idea & Scope`, `Tests / Verification`, `Pro / Con`), followed by a 1–2 sentence **Recommendation**. Do not use Markdown tables.

5. **Risks, Steps & Open Questions**
   - **Risks**: 3–5 one-line `Risk -> Mitigation` bullets.
   - **Steps**: Concise 1-line `- [ ]` checklist naming packages/files, ending with 1 verification step (`AGENTS.md` gates + task-specific checks).
   - **Open Questions**: Short numbered questions only if decisions are genuinely open; otherwise omit.

6. **Save Plan (Strict Read-Only on Source Code)**
   - **Never** edit application or config source code during `task-plan`.
   - Write to `docs/plans/<YYYY-MM-DD>-<slug>.md` using [plan-template.md](./references/plan-template.md).
   - Format **only** that plan file with `npx prettier --write docs/plans/<YYYY-MM-DD>-<slug>.md`.

7. **Hand Off**
   - Keep the chat reply ultra-short: link the saved plan file and highlight only a branch warning (if any) and open questions needing an answer before `task-solve`.
