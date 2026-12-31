# engineering-kit (Antigravity Plugin)

A lightweight, portable Antigravity plugin providing stack-aware engineering discipline, automated verification, code review, and release safety checks across **Google Apps Script**, **TypeScript/Node**, and **Static HTML/Web** projects.

## What's Included

* **`rules/AGENTS.md`** — Portable core engineering principles (smallest clean diff, root-cause fixes, verify before done, safe deploy discipline).
* **`skills/verify-app/`** — Auto-detecting static & contract verification (`scripts/verify.mjs` uses zero external dependencies):
  * **Google Apps Script:** `node --check` on `.js`/`.gs`, inline `<script>` syntax check in `.html` (with GAS scriptlet sanitization and exact line numbers), and `google.script.run.*` → backend function binding verification.
  * **Node / TypeScript:** JSON validation + detects/runs `typecheck`, `lint`, `test`, `build`.
  * **Static Web:** JS & inline `<script>` syntax checks + relative `src`/`href` asset check.
* **`skills/code-review/`** — Stack-aware pre-merge bug, security, and unslop review.
* **`skills/release-check/`** — Pre-deploy branch, secret, ignore-file, and changelog hygiene check.

## Install & Use

### Option 1: Install once via Antigravity CLI (applies to all your local repos)
```bash
agy plugin install https://github.com/jihadsaputra17/engineering-kit
```
Verify it is active:
```bash
agy plugin list
```

### Option 2: Add directly to a repository (works in Remote Agents & CI too)
Copy this repository into `.agents/plugins/engineering-kit/` inside any project, and add a small project-specific `AGENTS.md` at that project's root for repo-specific schemas, runtime constraints, and deploy rules.

### Running Verification Directly
```bash
node .agents/plugins/engineering-kit/skills/verify-app/scripts/verify.mjs
```
For Node/TypeScript projects, pass `--run-scripts` to execute detected `package.json` checks:
```bash
node .agents/plugins/engineering-kit/skills/verify-app/scripts/verify.mjs --run-scripts
```

## License

MIT
