---
name: unslop
description: >-
  Clean up AI slop across uncommitted changes, a branch diff, or docs before
  opening a PR. Removes leftover debug code, narrating comments, single-use
  wrapper bloat, dead branches, defensive over-engineering, and repetitive AI
  writing tells without changing behavior. Use when asked to unslop, tighten,
  simplify, or polish changes before review.
---

# Unslop & Tighten Diff

Strip AI-generated noise and bloat from the current diff while keeping behavior identical.

## Steps

1. **Inspect the actual diff and run automated slop checks first:**
   ```bash
   git status
   git diff --stat
   git diff
   ```
   Run the `verify-app` script (passing `--strict` when you want warnings treated as failures) to catch deterministic slop signals (`debugger`, leftover `console.log()`, silent empty `catch {}`, `TODO`/`FIXME` stubs, TypeScript `any` escapes).

2. **Strip Code Slop (in changed files only — no drive-by rewrites):**
   * **Comments:** Delete comments that merely narrate the next line (`// increment counter`, `// return result`). Keep comments that explain *why* a non-obvious constraint, workaround, or invariant exists.
   * **Redundant wrappers & abstractions:** Inline single-caller helper functions that add indirection without clarity. Remove unused imports, unused parameters, and dead code paths.
   * **Speculative defensiveness:** Keep guards at system boundaries (user input, network/RPC payloads, spreadsheet cells, config files); remove redundant null/type checks repeated deep inside already-validated code.
   * **Error handling:** Never leave silent empty `catch (e) {}` blocks—either surface/handle the error or add a brief comment explaining why failure is intentionally ignored.
   * **TypeScript hygiene:** Replace unnecessary `: any` / `as any` casts with proper types or `unknown` + narrowing.

3. **Strip Writing & UI Copy Slop (docs, PR descriptions, UI text):**
   * Replace generic AI filler ("delve", "comprehensive", "robust", "seamlessly", "leverage", "it is worth noting") with concrete, direct wording.
   * Keep UI labels consistent in language and tone (for example, don't mix English and Indonesian inconsistently in the same screen).
   * Remove redundant headings, duplicate bullet intros, or decorative badges that add no signal.

4. **Prove Nothing Broke:**
   * Re-run `verify-app` (and tests/build if present) after cleanup.
   * Review `git diff --stat` and confirm the diff got cleaner and smaller without altering intended behavior.
