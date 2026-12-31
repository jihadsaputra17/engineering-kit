---
name: verify-app
description: >-
  Run stack-aware automated verification (Google Apps Script, TypeScript/Node,
  or Static HTML/JS) after making code edits and before opening a PR or
  deploying. Use whenever you finish editing code, fix a bug, or want to prove
  the project builds and has no broken syntax or RPC bindings.
---

# Verify App (Stack-Aware)

Prove that changes work before declaring a task complete.

## Steps

1. **Run the verification helper** ([verify.mjs](./scripts/verify.mjs)) from the repository root:
   ```bash
   node .agents/plugins/engineering-kit/skills/verify-app/scripts/verify.mjs
   ```
   *(Pass `--strict` to fail on warnings too, or `--run-scripts` to execute Node/TypeScript `package.json` scripts. If loaded globally in another repo without `.agents/plugins/engineering-kit/`, fetch `scripts/verify.mjs` from this skill's bundled resources and run it with `node` against the target repo root.)*

2. **Interpret stack-specific & anti-slop checks:**
   * **Anti-slop hygiene (all stacks):** Flags leftover `debugger` statements (fail), silent empty `catch {}` blocks, leftover `console.log()` calls in app code, unfinished `TODO`/`FIXME`/stub markers, and TypeScript `any` escapes.
   * **Google Apps Script (`appsscript.json` / `.clasp.json`):**
     * Confirms all `.js`/`.gs` backend files pass `node --check`.
     * Extracts and syntax-checks every inline `<script>` block inside `.html` files with exact HTML line numbers.
     * Verifies every static `google.script.run.<fn>()` call in HTML matches a defined backend function.
     * Reminds you that live Google Workspace runtime APIs (`SpreadsheetApp`, `DriveApp`, `CacheService`, `PropertiesService`) cannot execute locally—explicitly list any live checks still needed after deployment.
   * **Node / TypeScript (`package.json`):**
     * Re-run with `--run-scripts` (or run the repo's `typecheck`, `lint`, `test`, and `build` scripts directly) to prove compilation and tests pass.
   * **Static HTML / CSS / JS:**
     * Confirms standalone `.js` and inline `<script>` blocks have valid syntax and flags broken relative asset links (`src`/`href`).

3. **Inspect the real diff:**
   * Run `git status` and `git diff --stat` to confirm no stray temporary files, secrets, or unintended edits were left behind.

4. **Report concrete evidence:**
   * State the exact commands run, pass/warn/fail counts, and any manual live verification still required.
