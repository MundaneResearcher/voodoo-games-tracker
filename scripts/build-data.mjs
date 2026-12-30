#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseCsvSync } from 'csv-parse/sync';
import { buildSite } from './build-site-lib.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(__dirname, '..', 'data');
const OUT = path.join(__dirname, '..', 'public', 'data');

function parseCsv(text) {
  return parseCsvSync(text, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    bom: true,
  });
}

const gamesCsv = fs.readFileSync(path.join(DATA, 'Voodoo_Games_Tracker_Games.csv'), 'utf8');
const linksCsv = fs.readFileSync(path.join(DATA, 'Voodoo_Games_Tracker_All_Links.csv'), 'utf8');
const meetingsRaw = JSON.parse(fs.readFileSync(path.join(DATA, 'meetings.json'), 'utf8'));
const historyRaw = JSON.parse(fs.readFileSync(path.join(DATA, 'game_history.json'), 'utf8'));
const tags = JSON.parse(fs.readFileSync(path.join(DATA, 'tags.json'), 'utf8'));

const site = buildSite({
  gameRows: parseCsv(gamesCsv),
  linkRows: parseCsv(linksCsv),
  meetingsRaw,
  historyRaw,
  tags,
});

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'site.json'), JSON.stringify(site, null, 2));
console.log(`Wrote ${site.games.length} games, ${site.links.length} links → public/data/site.json`);
console.log(
  `Date coverage: ${site.dateCoverage.withRealDate} with real dates, ${site.dateCoverage.exportDateOnly} export-date-only`,
);
const warn = site.peopleParseWarnings || [];
if (warn.length) {
  console.log(`People parse warnings (${warn.length}):`);
  for (const w of warn) {
    console.log(`  ${w.id || '?'} ${w.name || ''}: ${w.warnings.join('; ')}`);
  }
} else {
  console.log('People parse warnings: none');
}