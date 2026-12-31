#!/usr/bin/env node
/**
 * Portable, zero-dependency verification script for Antigravity engineering-kit.
 * Auto-detects project stack (Google Apps Script, Node/TypeScript, Static Web)
 * and runs fast local static & contract checks.
 *
 * Usage:
 *   node verify.mjs [repo-root] [--run-scripts] [--strict]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const runPkgScripts = args.includes('--run-scripts');
const strictMode = args.includes('--strict');
const targetArg = args.find((a) => !a.startsWith('-'));
const rootDir = path.resolve(targetArg || process.cwd());

const IGNORE_DIRS = new Set([
  '.git',
  '.agents',
  '.agent',
  '.cursor',
  '.claude',
  '.github',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.vercel',
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
]);

const results = [];
let hasFailures = false;

function pass(check, detail) {
  results.push({ status: 'PASS', check, detail });
}

function warn(check, detail) {
  results.push({ status: 'WARN', check, detail });
}

function fail(check, detail) {
  hasFailures = true;
  results.push({ status: 'FAIL', check, detail });
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function rel(filePath) {
  return path.relative(rootDir, filePath) || path.basename(filePath);
}

function nodeSyntaxCheck(code, label, isModule = false) {
  const ext = isModule ? '.mjs' : '.cjs';
  const tmpFile = path.join(
    os.tmpdir(),
    `agy-verify-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`
  );
  try {
    fs.writeFileSync(tmpFile, code, 'utf8');
    const res = spawnSync(process.execPath, ['--check', tmpFile], {
      encoding: 'utf8',
    });
    if (res.status !== 0) {
      const cleanedErr = (res.stderr || res.stdout || 'Syntax error')
        .replaceAll(tmpFile, label)
        .trim();
      return { ok: false, error: cleanedErr };
    }
    return { ok: true };
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore temp cleanup errors
    }
  }
}

function extractInlineScripts(htmlContent) {
  const scripts = [];
  const regex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(htmlContent)) !== null) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const typeMatch = attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i);
    const scriptType = typeMatch ? typeMatch[1].toLowerCase() : '';
    if (
      scriptType &&
      scriptType !== 'text/javascript' &&
      scriptType !== 'application/javascript' &&
      scriptType !== 'module'
    ) {
      // Skip JSON-LD, importmap, template scripts, etc.
      continue;
    }
    if (!body.trim()) continue;
    const startLine = htmlContent.slice(0, match.index).split('\n').length;
    const bodyOffset = match[0].indexOf('>') + 1;
    const bodyStartLine = htmlContent
      .slice(0, match.index + bodyOffset)
      .split('\n').length;
    scripts.push({
      startLine,
      bodyStartLine,
      isModule: scriptType === 'module',
      body,
    });
  }
  return scripts;
}

/**
 * Finds balanced closing delimiter starting at openIdx (`(` or `[`),
 * respecting strings, template literals, and comments.
 */
function findMatchingClose(src, openIdx, openChar, closeChar) {
  let depth = 0;
  let i = openIdx;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      const nl = src.indexOf('\n', i + 2);
      i = nl === -1 ? src.length : nl + 1;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    // Quoted strings & template literals
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i++;
      while (i < src.length) {
        if (src[i] === '\\') {
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

function skipWhitespaceAndComments(src, idx) {
  let i = idx;
  while (i < src.length) {
    if (/\s/.test(src[i])) {
      i++;
      continue;
    }
    if (src[i] === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i + 2);
      i = nl === -1 ? src.length : nl + 1;
      continue;
    }
    if (src[i] === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    break;
  }
  return i;
}

const GAS_RUNNER_CHAIN_METHODS = new Set([
  'withSuccessHandler',
  'withFailureHandler',
  'withUserObject',
]);

function extractGasRunCalls(code, lineOffset) {
  const calls = [];
  const token = 'google.script.run';
  let pos = 0;

  while ((pos = code.indexOf(token, pos)) !== -1) {
    let i = pos + token.length;
    const callLine = lineOffset + code.slice(0, pos).split('\n').length - 1;

    while (i < code.length) {
      i = skipWhitespaceAndComments(code, i);
      if (code[i] === '.') {
        i = skipWhitespaceAndComments(code, i + 1);
        const idMatch = code.slice(i).match(/^[A-Za-z_$][A-Za-z0-9_$]*/);
        if (!idMatch) break;
        const name = idMatch[0];
        i = skipWhitespaceAndComments(code, i + name.length);
        if (code[i] !== '(') break;
        const closeParen = findMatchingClose(code, i, '(', ')');
        if (closeParen === -1) break;
        if (GAS_RUNNER_CHAIN_METHODS.has(name)) {
          i = closeParen + 1;
          continue;
        }
        calls.push({ kind: 'static', name, line: callLine });
        break;
      } else if (code[i] === '[') {
        const closeBracket = findMatchingClose(code, i, '[', ']');
        if (closeBracket === -1) break;
        const expr = code.slice(i + 1, closeBracket).trim();
        const litMatch = expr.match(/^['"]([A-Za-z_$][A-Za-z0-9_$]*)['"]$/);
        if (litMatch) {
          calls.push({ kind: 'static', name: litMatch[1], line: callLine });
        } else {
          calls.push({ kind: 'dynamic', expr, line: callLine });
        }
        break;
      } else {
        break;
      }
    }
    pos += token.length;
  }

  return calls;
}

function extractTopLevelGasFunctions(jsContent) {
  const names = new Set();
  for (const m of jsContent.matchAll(/^\s*(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/gm)) {
    names.add(m[1]);
  }
  for (const m of jsContent.matchAll(/^\s*(?:var|let|const)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][A-Za-z0-9_$]*\s*=>)/gm)) {
    names.add(m[1]);
  }
  return names;
}

function checkMergeConflictMarkers(files) {
  const textExts = new Set(['.js', '.gs', '.ts', '.tsx', '.jsx', '.mjs', '.cjs', '.html', '.css', '.json', '.md', '.yml', '.yaml']);
  const hits = [];
  for (const file of files) {
    if (!textExts.has(path.extname(file).toLowerCase())) continue;
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');
    for (let idx = 0; idx < lines.length; idx++) {
      if (/^(<{7}\s|={7}$|>{7}\s)/.test(lines[idx])) {
        hits.push(`${rel(file)}:${idx + 1}`);
        break;
      }
    }
  }
  if (hits.length > 0) {
    fail('merge-conflicts', `Unresolved conflict markers found: ${hits.join(', ')}`);
  } else {
    pass('merge-conflicts', 'No unresolved merge conflict markers found');
  }
}

function checkJsonFiles(files) {
  const jsonFiles = files.filter((f) => path.extname(f).toLowerCase() === '.json');
  let checked = 0;
  for (const file of jsonFiles) {
    try {
      JSON.parse(fs.readFileSync(file, 'utf8'));
      checked++;
    } catch (err) {
      fail('json-valid', `${rel(file)}: ${err.message}`);
    }
  }
  if (checked > 0) {
    pass('json-valid', `Validated ${checked} JSON file(s)`);
  }
}

function sanitizeGasScriptlets(code) {
  // Replace printing scriptlets (<?= ... ?> and <?!= ... ?>) with `null`,
  // and control-flow scriptlets (<? ... ?>) with a comment, preserving
  // newlines so Node reports exact HTML line numbers on syntax errors.
  return code
    .replace(/<\?!?=[\s\S]*?\?>/g, (m) => {
      const nl = (m.match(/\n/g) || []).length;
      return 'null' + '\n'.repeat(nl);
    })
    .replace(/<\?[\s\S]*?\?>/g, (m) => {
      const nl = (m.match(/\n/g) || []).length;
      return '/*gas*/' + '\n'.repeat(nl);
    });
}

function checkGasStack(files) {
  const jsFiles = files.filter((f) => {
    const ext = path.extname(f).toLowerCase();
    return ext === '.js' || ext === '.gs';
  });
  const htmlFiles = files.filter((f) => path.extname(f).toLowerCase() === '.html');

  // 1. Check backend GAS JS/GS syntax and collect exported functions
  const backendFunctions = new Set();
  for (const file of jsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const check = nodeSyntaxCheck(content, rel(file), false);
    if (check.ok) {
      pass(`gas-syntax:${rel(file)}`, 'Valid JavaScript syntax');
    } else {
      fail(`gas-syntax:${rel(file)}`, check.error);
    }
    for (const fn of extractTopLevelGasFunctions(content)) {
      backendFunctions.add(fn);
    }
  }

  // 2. Check inline <script> blocks in HTML and cross-check google.script.run RPC calls
  let totalStaticCalls = 0;
  let totalDynamicCalls = 0;
  const missingCalls = [];

  for (const file of htmlFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const scripts = extractInlineScripts(content);
    scripts.forEach((script, idx) => {
      // Pad leading newlines so syntax errors report exact HTML line numbers
      const sanitized = sanitizeGasScriptlets(script.body);
      const padded = '\n'.repeat(Math.max(0, script.bodyStartLine - 1)) + sanitized;
      const label = `${rel(file)} <script #${idx + 1}>`;
      const check = nodeSyntaxCheck(padded, label, script.isModule);
      if (check.ok) {
        pass(`html-script:${rel(file)}#${idx + 1}`, `Valid inline script syntax (starts line ${script.startLine})`);
      } else {
        fail(`html-script:${rel(file)}#${idx + 1}`, check.error);
      }

      const calls = extractGasRunCalls(script.body, script.bodyStartLine);
      for (const call of calls) {
        if (call.kind === 'static') {
          totalStaticCalls++;
          if (!backendFunctions.has(call.name)) {
            missingCalls.push(`${rel(file)}:${call.line} -> ${call.name}()`);
          }
        } else {
          totalDynamicCalls++;
        }
      }
    });
  }

  if (missingCalls.length > 0) {
    fail(
      'gas-rpc-bindings',
      `google.script.run calls missing from backend JS/GS: ${missingCalls.join(', ')}`
    );
  } else if (totalStaticCalls > 0 || totalDynamicCalls > 0) {
    pass(
      'gas-rpc-bindings',
      `All ${totalStaticCalls} static google.script.run call(s) match backend functions` +
        (totalDynamicCalls > 0 ? ` (${totalDynamicCalls} dynamic call(s) skipped)` : '')
    );
  }

  // 3. Check .claspignore protects .agents and AGENTS.md if .claspignore exists
  const claspIgnorePath = path.join(rootDir, '.claspignore');
  if (fs.existsSync(claspIgnorePath)) {
    const ciText = fs.readFileSync(claspIgnorePath, 'utf8');
    if (!ciText.includes('.agents')) {
      warn('claspignore', '.claspignore does not ignore .agents/** — add it so agent skills are not pushed to Apps Script');
    } else {
      pass('claspignore', '.claspignore excludes .agents/**');
    }
  }
}

function detectPackageManager() {
  if (fs.existsSync(path.join(rootDir, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(rootDir, 'yarn.lock'))) return 'yarn';
  if (fs.existsSync(path.join(rootDir, 'bun.lock')) || fs.existsSync(path.join(rootDir, 'bun.lockb'))) return 'bun';
  return 'npm';
}

function checkNodeStack() {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const scripts = pkg.scripts || {};
  const pm = detectPackageManager();
  const preferred = ['typecheck', 'check', 'lint', 'test', 'build'];
  const available = preferred.filter((name) => Boolean(scripts[name]));

  if (available.length === 0) {
    warn('node-scripts', 'package.json has no standard typecheck/lint/test/build scripts');
    return;
  }

  if (!runPkgScripts) {
    pass(
      'node-scripts',
      `Detected ${pm} scripts: ${available.join(', ')} (rerun with --run-scripts to execute)`
    );
    return;
  }

  for (const scriptName of available) {
    const cmdArgs = pm === 'npm' ? ['run', scriptName] : [scriptName];
    try {
      execFileSync(pm, cmdArgs, { cwd: rootDir, stdio: 'pipe', encoding: 'utf8' });
      pass(`node:${scriptName}`, `${pm} ${cmdArgs.join(' ')} succeeded`);
    } catch (err) {
      const detail = (err.stderr || err.stdout || err.message || '').trim().slice(-600);
      fail(`node:${scriptName}`, `${pm} ${cmdArgs.join(' ')} failed:\n${detail}`);
    }
  }
}

function checkStaticWebStack(files) {
  const jsFiles = files.filter((f) => ['.js', '.mjs', '.cjs'].includes(path.extname(f).toLowerCase()));
  const htmlFiles = files.filter((f) => path.extname(f).toLowerCase() === '.html');

  for (const file of jsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const isModule = path.extname(file).toLowerCase() === '.mjs' || /^\s*(import|export)\s/m.test(content);
    const check = nodeSyntaxCheck(content, rel(file), isModule);
    if (check.ok) {
      pass(`js-syntax:${rel(file)}`, 'Valid JavaScript syntax');
    } else {
      fail(`js-syntax:${rel(file)}`, check.error);
    }
  }

  const missingAssets = [];
  for (const file of htmlFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const scripts = extractInlineScripts(content);
    scripts.forEach((script, idx) => {
      const padded = '\n'.repeat(Math.max(0, script.bodyStartLine - 1)) + script.body;
      const check = nodeSyntaxCheck(padded, `${rel(file)} <script #${idx + 1}>`, script.isModule);
      if (check.ok) {
        pass(`html-script:${rel(file)}#${idx + 1}`, `Valid inline script syntax (starts line ${script.startLine})`);
      } else {
        fail(`html-script:${rel(file)}#${idx + 1}`, check.error);
      }
    });

    // Check relative local src/href assets exist
    const assetRe = /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = assetRe.exec(content)) !== null) {
      const ref = m[1].trim();
      if (
        !ref ||
        ref.startsWith('http://') ||
        ref.startsWith('https://') ||
        ref.startsWith('//') ||
        ref.startsWith('#') ||
        ref.startsWith('mailto:') ||
        ref.startsWith('tel:') ||
        ref.startsWith('data:') ||
        ref.startsWith('javascript:') ||
        ref.includes('${') ||
        ref.includes('{{')
      ) {
        continue;
      }
      const cleanRef = ref.split(/[?#]/)[0];
      if (!cleanRef) continue;
      const resolved = cleanRef.startsWith('/')
        ? path.join(rootDir, cleanRef)
        : path.resolve(path.dirname(file), cleanRef);
      if (!fs.existsSync(resolved)) {
        missingAssets.push(`${rel(file)} -> ${ref}`);
      }
    }
  }

  if (missingAssets.length > 0) {
    warn('static-assets', `Potentially missing local asset(s): ${missingAssets.join(', ')}`);
  } else if (htmlFiles.length > 0) {
    pass('static-assets', `Checked local asset references across ${htmlFiles.length} HTML file(s)`);
  }
}

function stripCommentsPreserveLines(code) {
  let out = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    // Preserve strings so // or /* inside strings are not stripped
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i++;
      while (i < code.length) {
        if (code[i] === '\\' && i + 1 < code.length) {
          out += code[i] + code[i + 1];
          i += 2;
          continue;
        }
        out += code[i];
        if (code[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function formatHits(hits, max = 5) {
  if (hits.length <= max) return hits.join(', ');
  return `${hits.slice(0, max).join(', ')} (+${hits.length - max} more)`;
}

function checkAntiSlop(files) {
  const codeExts = new Set(['.js', '.gs', '.mjs', '.cjs', '.ts', '.tsx', '.jsx']);
  const tsExts = new Set(['.ts', '.tsx']);
  const debuggerHits = [];
  const emptyCatchHits = [];
  const consoleLogHits = [];
  const placeholderHits = [];
  const tsAnyHits = [];

  const scanChunk = (rawCode, fileLabel, lineOffset, { isTs, isCli }) => {
    const noComments = stripCommentsPreserveLines(rawCode);
    const rawLines = rawCode.split('\n');
    const codeLines = noComments.split('\n');

    // Empty catch blocks (check rawCode so `catch (e) { // intentional }` is allowed)
    const emptyCatchRe = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g;
    let m;
    while ((m = emptyCatchRe.exec(rawCode)) !== null) {
      const line = lineOffset + rawCode.slice(0, m.index).split('\n').length - 1;
      emptyCatchHits.push(`${fileLabel}:${line}`);
    }

    for (let idx = 0; idx < codeLines.length; idx++) {
      const lineNum = lineOffset + idx;
      const codeLine = codeLines[idx];
      const rawLine = rawLines[idx] || '';

      if (/^\s*debugger\s*;?\s*$/.test(codeLine) || /[;{}]\s*debugger\s*;?/.test(codeLine)) {
        debuggerHits.push(`${fileLabel}:${lineNum}`);
      }
      if (!isCli && /\bconsole\.log\s*\(/.test(codeLine)) {
        consoleLogHits.push(`${fileLabel}:${lineNum}`);
      }
      if (/\/\/\s*(?:TODO|FIXME|XXX)\b|\/\*\s*(?:TODO|FIXME|XXX)\b|throw\s+new\s+Error\s*\(\s*['"]Not implemented/i.test(rawLine)) {
        placeholderHits.push(`${fileLabel}:${lineNum}`);
      }
      if (isTs && (/(?::\s*any\b|\bas\s+any\b|<any>)/.test(codeLine))) {
        tsAnyHits.push(`${fileLabel}:${lineNum}`);
      }
    }
  };

  let scannedCount = 0;
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    const relPath = rel(file);
    if (codeExts.has(ext)) {
      const content = fs.readFileSync(file, 'utf8');
      const isCli =
        content.startsWith('#!') ||
        /(^|\/)(scripts|bin)\//.test(relPath.replaceAll('\\', '/'));
      scanChunk(content, relPath, 1, { isTs: tsExts.has(ext), isCli });
      scannedCount++;
    } else if (ext === '.html') {
      const content = fs.readFileSync(file, 'utf8');
      const scripts = extractInlineScripts(content);
      for (const script of scripts) {
        scanChunk(script.body, relPath, script.bodyStartLine, { isTs: false, isCli: false });
        scannedCount++;
      }
    }
  }

  if (scannedCount === 0) return;

  if (debuggerHits.length > 0) {
    fail('slop-debugger', `Leftover debugger statement(s): ${formatHits(debuggerHits)}`);
  } else {
    pass('slop-debugger', 'No debugger statements found');
  }

  if (emptyCatchHits.length > 0) {
    warn('slop-empty-catch', `Silent empty catch block(s) (handle or add a comment explaining why): ${formatHits(emptyCatchHits)}`);
  } else {
    pass('slop-empty-catch', 'No silent empty catch blocks found');
  }

  if (consoleLogHits.length > 0) {
    warn('slop-console-log', `Leftover console.log() call(s): ${formatHits(consoleLogHits)}`);
  } else {
    pass('slop-console-log', 'No leftover console.log() calls in app code');
  }

  if (placeholderHits.length > 0) {
    warn('slop-placeholders', `Unfinished TODO/FIXME/stub marker(s): ${formatHits(placeholderHits)}`);
  } else {
    pass('slop-placeholders', 'No TODO/FIXME/stub markers found');
  }

  if (tsAnyHits.length > 0) {
    warn('slop-ts-any', `TypeScript 'any' escape(s): ${formatHits(tsAnyHits)}`);
  } else if (files.some((f) => tsExts.has(path.extname(f).toLowerCase()))) {
    pass('slop-ts-any', "No TypeScript 'any' escapes found");
  }
}

// --- Main ---
const files = walkFiles(rootDir);
const isGas =
  fs.existsSync(path.join(rootDir, 'appsscript.json')) ||
  fs.existsSync(path.join(rootDir, '.clasp.json'));
const isNode = fs.existsSync(path.join(rootDir, 'package.json'));
const hasHtml = files.some((f) => path.extname(f).toLowerCase() === '.html');

const detectedStacks = [];
if (isGas) detectedStacks.push('google-apps-script');
if (isNode) detectedStacks.push('node-typescript');
if (!isGas && !isNode && hasHtml) detectedStacks.push('static-web');
if (detectedStacks.length === 0) detectedStacks.push('generic');

console.log(`=== engineering-kit verify (${rootDir}) ===`);
console.log(`Detected stack(s): ${detectedStacks.join(', ')}\n`);

checkMergeConflictMarkers(files);
checkJsonFiles(files);

if (isGas) checkGasStack(files);
if (isNode) checkNodeStack();
if (!isGas && !isNode && hasHtml) checkStaticWebStack(files);
checkAntiSlop(files);

for (const r of results) {
  console.log(`[${r.status}] ${r.check}: ${r.detail}`);
}

const counts = results.reduce(
  (acc, r) => {
    acc[r.status] = (acc[r.status] || 0) + 1;
    return acc;
  },
  { PASS: 0, WARN: 0, FAIL: 0 }
);

console.log(`\nSummary: ${counts.PASS} passed, ${counts.WARN} warning(s), ${counts.FAIL} failed.`);
const failedStrict = strictMode && counts.WARN > 0;
if (failedStrict) {
  console.log('Strict mode enabled: failing due to warnings.');
}
process.exit(hasFailures || failedStrict ? 1 : 0);
