#!/usr/bin/env node
/** Regenerate apps-script/BuildSite.gs from scripts/build-site-lib.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Remove ESM import lines (including multi-line named imports). */
function stripModuleImports(source) {
  return source.replace(/^import\s+(?:\{[\s\S]*?\}|\*\s+as\s+[\w$]+|[\w$]+)\s+from\s+['"][^'"]+['"];?\s*\n/gm, '');
}

/** Apps Script V8: strip export keyword only; keep const/let/arrows. */
function stripExports(source) {
  return source.replace(/^export\s+/gm, '');
}

let vg = fs.readFileSync(path.join(root, 'scripts/version-graph.mjs'), 'utf8');
vg = vg.replace(/^\/\/.*\n/gm, '');
vg = stripExports(vg);

let lib = fs.readFileSync(path.join(root, 'scripts/build-site-lib.mjs'), 'utf8');
lib = lib.replace(/^\/\/#!.*\n/m, '');
lib = lib.replace(/^\/\/#\/usr\/bin\/env node\n/m, '');
lib = lib.replace(/export function buildSite\(input\)/g, 'function buildSiteCore_(input)');
lib = stripExports(lib);
lib = stripModuleImports(lib);

const bundle = `${vg}\n${lib}`;

const wrapper = `/**
 * Generated from scripts/build-site-lib.mjs — run: node scripts/pack-gas-build.mjs
 * Apps Script paste-ready (no import/export). sheetToObjects_ lives in SheetConfig.gs.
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