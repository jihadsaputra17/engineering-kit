---
name: release-check
description: >-
  Run a pre-deploy and release hygiene check before pushing or merging to a
  production branch. Verifies branch safety, CI/deploy ignores, secret hygiene,
  and CHANGELOG/README sync. Use before merging a PR, deploying, or cutting a
  release.
---

# Release & Deploy Safety Check

Verify that a branch is safe to merge and deploy without breaking production.

## Steps

1. **Check Git branch & deploy triggers:**
   * Run `git branch --show-current` and inspect `.github/workflows/` (if present).
   * Confirm whether pushing/merging to `main` triggers an automatic production deploy (for example, `clasp deploy` or Vercel/Cloud Run). Never push unverified edits straight to an auto-deploy branch without user confirmation.

2. **Check ignore & packaging rules:**
   * Verify secrets (`.env`, `.clasprc.json`, credentials) are untracked and ignored by `.gitignore`.
   * For Google Apps Script projects, verify `.claspignore` excludes `.agents/**`, `AGENTS.md`, `GEMINI.md`, and docs so they are never pushed to Apps Script.
   * Verify CI workflow `paths-ignore` skips production redeploys when only docs or `.agents/` files change.

3. **Run verification:**
   * Invoke the `verify-app` skill and confirm zero failures.

4. **Check documentation sync:**
   * If user-facing behavior, configuration keys, or sheet/DB schemas changed, check whether `CHANGELOG.md` and `README.md` should be updated before merge.

5. **Report Go / No-Go:**
   * Summarize readiness clearly with any remaining manual post-deploy smoke test steps.
