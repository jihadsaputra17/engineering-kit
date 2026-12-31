---
name: code-review
description: >-
  Review uncommitted changes, a branch diff, or a pull request for bugs,
  security issues, regressions, and AI slop. Stack-aware for Google Apps Script,
  TypeScript/React/Next.js, and static web apps. Use when the user asks for a
  code review, PR review, security check, or cleanup before merging.
---

# Code Review & Unslop

Perform a rigorous, evidence-backed review of the actual diff before merging.

## Steps

1. **Gather the diff first** (never review from memory):
   ```bash
   git status
   git diff --stat
   git diff
   ```
   *(For a branch or PR review, compare against the base branch with `git diff origin/main...HEAD` or `gh pr diff <number>`.)*

2. **General Engineering & Unslop Audit:**
   * **Root cause vs band-aid:** Does the change fix the underlying cause, or just swallow an error/symptom?
   * **Minimalism:** Flag dead code, unused helpers, duplicated logic, or unnecessary abstractions.
   * **Security & boundaries:** Check for hardcoded secrets/tokens, unsanitized HTML (`innerHTML` XSS), broken auth checks, or unvalidated user input.
   * **Comments:** Remove redundant comments that narrate obvious lines; keep comments that explain *why* a non-obvious constraint exists.

3. **Apply Stack-Specific Checks:**
   * **Google Apps Script (`appsscript.json` / `.clasp.json`):**
     * No Node-only or browser-only globals in server `.js`/`.gs` files.
     * Concurrent writes to Google Sheets use `LockService` where needed and invalidate `CacheService` keys consistently.
     * Sheet column indices/headers remain backward-compatible with existing data.
     * Every `google.script.run.*` call matches a real backend function and handles `.withFailureHandler(...)`.
     * Print/PDF CSS rules and mobile-first layouts are preserved.
   * **TypeScript / React / Next.js (`package.json`):**
     * Avoid `any`, unsafe type assertions, and unguarded external JSON parsing.
     * Check client/server boundary separation, unnecessary re-renders, and error/loading states.
   * **Static HTML / CSS / JS:**
     * Check responsive breakpoints, accessible semantic markup, and valid relative asset paths.

4. **Deliver a concise, prioritized report:**
   * Group findings into **Blockers** (bugs/security/regressions), **Improvements** (simplification/cleanup), and **Verified OK**.
   * Cite exact file paths and line numbers for every finding, and suggest the concrete fix.
