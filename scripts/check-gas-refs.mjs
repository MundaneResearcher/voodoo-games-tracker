#!/usr/bin/env node
/**
 * Cross-file reference check + VM smoke for packed BuildSite.gs bundle helpers.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const gasDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps-script');

const KEYWORDS = new Set([
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'return',
  'function',
  'typeof',
  'instanceof',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'await',
  'async',
  'try',
  'catch',
  'finally',
  'throw',
  'class',
  'extends',
  'super',
  'import',
  'export',
  'let',
  'const',
  'var',
  'default',
  'true',
  'false',
  'null',
  'undefined',
  'this',
  'with',
  'yield',
]);

const GLOBAL_ALLOW = new Set([
  'UrlFetchApp',
  'SpreadsheetApp',
  'Logger',
  'Utilities',
  'HtmlService',
  'ContentService',
  'Session',
  'PropertiesService',
  'ScriptApp',
  'DriveApp',
  'MailApp',
  'CacheService',
  'LockService',
  'Browser',
  'console',
  'JSON',
  'Math',
  'Object',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Date',
  'Map',
  'Set',
  'RegExp',
  'parseInt',
  'parseFloat',
  'isNaN',
  'isFinite',
  'encodeURI',
  'decodeURI',
  'encodeURIComponent',
  'decodeURIComponent',
  'Error',
  'TypeError',
  'RangeError',
  'Intl',
  'Promise',
  'Symbol',
  'Proxy',
  'Reflect',
  'WeakMap',
  'WeakSet',
  'BigInt',
  'globalThis',
  'TAB_GAMES',
  'TAB_LINKS',
  'REPO_RAW_BASE',
  'COL_PREV',
  'COL_NEXT',
  'STATUSES',
  'ID_RE',
  'STATUS_PRECEDENCE',
]);

function stripForCallAnalysis(source) {
  return source
    .replace(/'(?:\\.|[^'\\])*'/g, ' ')
    .replace(/"(?:\\.|[^"\\])*"/g, ' ')
    .replace(/`(?:\\.|[^`\\])*`/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

function extractFunctionDefs(source) {
  const defs = new Set();
  for (const m of source.matchAll(/\bfunction\s+([a-zA-Z_$][\w$]*)\s*\(/g)) defs.add(m[1]);
  for (const m of source.matchAll(/\b(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*function\b/g)) defs.add(m[1]);
  for (const m of source.matchAll(/\b(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*=\s*\([^)]*\)\s*=>/g))
    defs.add(m[1]);
  return defs;
}

/** Top-level calls: identifier( not preceded by . */
function extractTopLevelCalls(source, fileLabel) {
  const clean = stripForCallAnalysis(source);
  const calls = [];
  const re = /(?:^|[^.\w$])([a-zA-Z_$][\w$]*)\s*\(/gm;
  for (const m of clean.matchAll(re)) {
    calls.push({ name: m[1], file: fileLabel });
  }
  return calls;
}

function isPlausibleCallName(name) {
  if (name.endsWith('_')) return true;
  if (name.length < 3) return false;
  if (/[A-Z]/.test(name.slice(1))) return true;
  return false;
}

function checkCrossFileReferences() {
  const files = fs
    .readdirSync(gasDir)
    .filter((f) => f.endsWith('.gs'))
    .sort();
  const defs = new Set();
  const allCalls = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(gasDir, f), 'utf8');
    for (const d of extractFunctionDefs(src)) defs.add(d);
    allCalls.push(...extractTopLevelCalls(src, f));
  }

  const missing = new Map();
  for (const { name, file } of allCalls) {
    if (!isPlausibleCallName(name)) continue;
    if (KEYWORDS.has(name)) continue;
    if (GLOBAL_ALLOW.has(name)) continue;
    if (defs.has(name)) continue;
    const key = name;
    if (!missing.has(key)) missing.set(key, new Set());
    missing.get(key).add(file);
  }

  if (missing.size) {
    console.error('FAIL undefined top-level calls across apps-script/*.gs:');
    for (const [name, files] of [...missing.entries()].sort()) {
      console.error(`  ${name} (from ${[...files].join(', ')})`);
    }
    return false;
  }
  console.log('OK cross-file top-level call references');
  return true;
}

function extractBuildSiteBundleSource() {
  const full = fs.readFileSync(path.join(gasDir, 'BuildSite.gs'), 'utf8');
  const marker = '/** Shared version DAG helpers';
  const idx = full.indexOf(marker);
  if (idx < 0) throw new Error('BuildSite.gs: missing version-graph bundle marker');
  return full.slice(idx);
}

function runBuildSiteBundleSmoke() {
  const bundle = extractBuildSiteBundleSource();
  const script = `
${bundle}
function __vgtGasSmoke__() {
  if (typeof versionLabelFromGameName !== 'function') {
    throw new Error('versionLabelFromGameName is not defined in packed bundle');
  }
  if (typeof buildSiteCore_ !== 'function') {
    throw new Error('buildSiteCore_ is not defined in packed bundle');
  }
  var lb = versionLabelFromGameName('Hop Hop V4', 'Hop Hop');
  if (lb !== 'V4') throw new Error('versionLabelFromGameName smoke failed: ' + lb);
  var out = buildSiteCore_({
    gameRows: [
      { ID: 'VD-055', 'Game name': 'Hop Hop V2', Status: 'Iterate', 'Made by': 'Tester', 'Good potential': '', 'Previous version IDs': '', 'Next version IDs': '' },
      { ID: 'VD-072', 'Game name': 'Hop Hop V4', Status: 'Shelved', 'Made by': 'Tester', 'Good potential': '', 'Previous version IDs': 'VD-055', 'Next version IDs': '' },
    ],
    linkRows: [],
    meetingsRaw: [],
    historyRaw: [],
    tags: {},
    listStatuses: ['Iterate', 'Shelved', 'New Proposal'],
    listPeople: ['Tester'],
  });
  if (!out.games || !out.families) throw new Error('buildSiteCore_ returned invalid shape');
  var g = out.games.filter(function(x) { return x.id === 'VD-072'; })[0];
  if (!g || g.versionLabel !== 'V4') {
    throw new Error('finalizeFamilies versionLabel failed: ' + (g && g.versionLabel));
  }
}
__vgtGasSmoke__();
`;
  vm.runInNewContext(script, {}, { timeout: 15_000, filename: 'BuildSite-bundle-smoke.js' });
  console.log('OK BuildSite.gs bundle VM smoke (versionLabelFromGameName + buildSiteCore_)');
  return true;
}

let ok = checkCrossFileReferences();
try {
  runBuildSiteBundleSmoke();
} catch (err) {
  ok = false;
  console.error('FAIL BuildSite bundle VM smoke:', err.message);
}
if (!ok) process.exit(1);