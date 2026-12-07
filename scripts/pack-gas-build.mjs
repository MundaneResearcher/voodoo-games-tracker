#!/usr/bin/env node
/** Regenerate apps-script/BuildSite.gs from scripts/build-site-lib.mjs (+ imported helpers). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const scriptsDir = path.join(root, 'scripts');
const BUILD_ENTRY = 'build-site-lib.mjs';

/** Remove ESM import lines (including multi-line named imports). */
function stripModuleImports(source) {
  return source.replace(/^import\s+(?:\{[\s\S]*?\}|\*\s+as\s+[\w$]+|[\w$]+)\s+from\s+['"][^'"]+['"];?\s*\n/gm, '');
}

/** Apps Script V8: strip export keyword only; keep const/let/arrows. */
function stripExports(source) {
  return source.replace(/^export\s+/gm, '');
}

function parseLocalImports(source) {
  const deps = [];
  const re = /from\s+['"]\.\/([^'"]+)['"]/g;
  for (const m of source.matchAll(re)) {
    let name = m[1];
    if (!name.endsWith('.mjs')) name += '.mjs';
    deps.push(name);
  }
  return deps;
}

/** Dependency-first order for build-site-lib.mjs and every ./ import it reaches. */
function collectModuleClosure(entryFile) {
  const seen = new Set();
  const order = [];
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const full = path.join(scriptsDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(`pack-gas-build: missing module ${file} (required by ${entryFile})`);
    }
    const src = fs.readFileSync(full, 'utf8');
    for (const dep of parseLocalImports(src)) visit(dep);
    order.push(file);
  }
  visit(entryFile);
  return order;
}

function prepareModule(file) {
  let src = fs.readFileSync(path.join(scriptsDir, file), 'utf8');
  if (file === BUILD_ENTRY) {
    src = src.replace(/^\/\/#!.*\n/m, '');
    src = src.replace(/^\/\/#\/usr\/bin\/env node\n/m, '');
    src = src.replace(/export function buildSite\(input\)/g, 'function buildSiteCore_(input)');
  }
  src = src.replace(/^\/\/.*\n/gm, '');
  return stripExports(stripModuleImports(src));
}

const moduleOrder = collectModuleClosure(BUILD_ENTRY);
const bundle = moduleOrder.map((f) => prepareModule(f)).join('\n');

const wrapper = `/**
 * Generated from scripts/build-site-lib.mjs — run: node scripts/pack-gas-build.mjs
 * Apps Script paste-ready (no import/export). sheetToObjects_ lives in SheetConfig.gs.
 * Bundled modules: ${moduleOrder.join(', ')}
 */
function fetchJson_(url) {
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() >= 400) throw new Error('Fetch failed ' + url);
  return JSON.parse(res.getContentText());
}
function buildSiteJson_() {
  var ss = getSpreadsheet_();
  var gameRows = sheetToObjects_(ss.getSheetByName(TAB_GAMES));
  var linkRows = sheetToObjects_(ss.getSheetByName(TAB_LINKS));
  var meetingsRaw = fetchJson_(REPO_RAW_BASE + 'meetings.json');
  var historyRaw = fetchJson_(REPO_RAW_BASE + 'game_history.json');
  var tags = fetchJson_(REPO_RAW_BASE + 'tags.json');
  return buildSiteCore_({
    gameRows: gameRows,
    linkRows: linkRows,
    meetingsRaw: meetingsRaw,
    historyRaw: historyRaw,
    tags: tags,
    listStatuses: readStatusList_(),
    listPeople: readPeopleList_(),
  });
}
`;
fs.writeFileSync(path.join(root, 'apps-script/BuildSite.gs'), `${wrapper}\n${bundle}`);
console.log('Updated apps-script/BuildSite.gs');
console.log('Bundled:', moduleOrder.join(' → '));