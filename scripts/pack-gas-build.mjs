#!/usr/bin/env node
/** Regenerate apps-script/BuildSite.gs from scripts/build-site-lib.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let lib = fs.readFileSync(path.join(root, 'scripts/build-site-lib.mjs'), 'utf8');
lib = lib.replace(/^\/\/#!.*\n/m, '');
lib = lib.replace(/^\/\/#\/usr\/bin\/env node\n/m, '');
lib = lib.replace(/export function buildSite\(input\)/g, 'function buildSiteCore_(input)');
lib = lib.replace(/^export\s+/gm, '');
lib = lib.replace(/^import\s+.*\n/gm, '');
const wrapper = `/**
 * Generated from scripts/build-site-lib.mjs — run: node scripts/pack-gas-build.mjs
 * Apps Script paste-ready (no import/export).
 */
function sheetToObjects_(sheet) {
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0];
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var row = {};
    var empty = true;
    for (var j = 0; j < headers.length; j++) {
      row[headers[j]] = values[i][j];
      if (values[i][j] !== '' && values[i][j] !== null) empty = false;
    }
    if (!empty) out.push(row);
  }
  return out;
}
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
  });
}
`;
fs.writeFileSync(path.join(root, 'apps-script/BuildSite.gs'), wrapper + '\n' + lib);
console.log('Updated apps-script/BuildSite.gs');