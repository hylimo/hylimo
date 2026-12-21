# AGENTS.md

Project guidelines for AI coding agents working in the **HyLiMo** (`hylimo-layouting`) repository.

## Project Overview

- **Stack**: TypeScript monorepo using npm workspaces (Node `24.x` in CI).
- **Workspaces**:
  - `packages/core`: Core DSL execution and runtime
  - `packages/diagram`: Diagram engine and auto-layout implementation
  - `packages/diagram-common`: Shared diagram model and layout types
  - `packages/diagram-protocol`: Client/server diagram protocol messages
  - `packages/diagram-ui`: Browser/canvas diagram UI
  - `packages/language-server`: Language server and diagram edit integration
  - `packages/diagram-render-svg`, `packages/diagram-render-pdf`: SVG/PDF renderers
  - `packages/monaco-editor-support`, `packages/cli`, `packages/fonts`, `packages/wasm-libs`
  - `website`: VitePress documentation and web editor (`http://localhost:5173`)

## Git & Branching Rules

- **Never work or commit directly on `main`**.
- **One branch per task**: Create or stay on a single, descriptively named branch dedicated to the current task (no issue ID required, e.g. `elk-edge-routing` or `feat/elk-layout-options`).
- **Commit & push gate**: Never run `git commit`, `git push`, `git reset --hard`, or other destructive git commands on your own. Always propose the staged file list and commit message first, and commit only after explicit developer review and confirmation.
- **Dirty working tree**: Do not modify, format, or stage unrelated pre-existing uncommitted files.

## Build, Lint & Format Commands

Run from the repository root unless noted otherwise:

- Full build: `npm run build` (`build:wasm-libs` + `tsc -b tsconfig.build.json`)
- TypeScript packages only: `npm run build:packages`
- Website build: `npm run -w website build`
- Website dev server: `npm run dev`
- Lint check (CI gate): `npm run lint:check` (`oxlint --type-aware`)
- Lint auto-fix: `npm run lint`
- Format check (CI gate): `npm run format:check` (`prettier --check .`)
- Format specific files (prefer over global `npm run format` when unrelated files are dirty): `npx prettier --write <files...>`

## Code Style & Linter Rules

Enforced by `.oxlintrc.json` and `package.json`:

- **No `console` calls** (`no-console: error`).
- **No unused variables** (`no-unused-vars: error`; prefix intentionally unused parameters with `_`).
- **Type-only imports required** (`typescript/consistent-type-imports: error` — use `import type { ... }`).
- **No deprecated APIs** (`typescript/no-deprecated: error`).
- **Prettier formatting**:
  - `*.ts`, `*.js`, `*.json`: 4-space indentation, no trailing commas, `printWidth: 120`.
  - `*.md`, `*.yml`, `*.yaml`: 2-space indentation.

## Testing & Verification

- **Current state**: No automated test suite or test framework (`vitest`, `jest`, etc.) is configured in `packages/` or `website/`. Note that `**/test.ts` is listed in `.gitignore` for local debug scratch files.
- **Mandatory verification**: Every task must define and verify concrete checks — at minimum `npm run build`, `npm run lint:check`, and Prettier verification on changed files (plus `npm run -w website build` when `website/` or shared UI/protocol/diagram exports are affected), paired with concrete manual/CLI/diagram verification or newly added automated tests when appropriate.

## Task Planning & Execution Workflow

- Cross-agent skills live in `.agents/skills/` (with thin wrappers in `.claude/skills/`):
  - **`task-plan`**: Analyzes the codebase, compares approaches + verification strategies, lists risks/steps, and writes a plan to `docs/plans/<YYYY-MM-DD>-<slug>.md` without modifying source code.
  - **`task-solve`**: Implements an approved plan from `docs/plans/`, runs verification gates, stops before committing for developer review, and proposes documentation/tracking follow-ups afterward.
