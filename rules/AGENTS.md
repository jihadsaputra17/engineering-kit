# Engineering Discipline (Portable Core Rules)

These baseline rules apply to every repository using `engineering-kit`. Keep project-specific architecture, schemas, and deployment details in the repository's root `AGENTS.md`.

## 1. Smallest Clean Change
* Bias toward deletion and the smallest diff that solves the root problem cleanly.
* Do not add speculative abstractions, unused helper layers, or drive-by refactors unrelated to the task.
* Remove dead code and stale comments instead of working around them.

## 2. Root Causes Over Band-Aids
* Trace bugs to where invalid state first enters the system and fix them there.
* Validate untrusted input at system boundaries (HTTP requests, form inputs, RPC payloads, spreadsheet rows, CLI arguments, config files).

## 3. Prove It Works Before Declaring Done
* Never declare a change finished based only on reading the code.
* Run the repository's verification checks (`verify-app` skill, syntax checks, typecheck/lint/tests, or build) after every code edit and inspect the real output and `git diff`.
* If a check cannot run in the current environment (for example, live Google Apps Script runtime APIs), state clearly what was verified locally and what still needs a live check.

## 4. Safe Git & Deploy Discipline
* Treat branches wired to automatic production deploys (such as `main`) as protected: prefer feature branches and pull requests unless the user explicitly asks to push to `main`.
* Never commit secrets, credentials, `.env` files, or `.clasprc.json`.
* Keep agent/tooling directories (`.agents/`, `AGENTS.md`) ignored by runtime deployment tools (such as `.claspignore`, `.dockerignore`, or CI `paths-ignore`).

## 5. Clear, No-Slop Communication
* Keep code comments focused on *why* a non-obvious constraint exists, not restating what the code does.
* Report exact commands run, files changed, and any remaining caveats concisely.
