import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDistServer } from './static-dist-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const port = 4174;

const { server, origin } = createDistServer(dist, port);
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

async function assertStaticAsset(pathname) {
  const res = await fetch(`${origin}${pathname}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${pathname}`);
}

for (const asset of ['/config.json', '/data/site.json', '/favicon.svg']) {
  await assertStaticAsset(asset);
}
console.log('OK static assets', ['/config.json', '/data/site.json', '/favicon.svg']);

const views = [
  'dashboard',
  'games',
  'games&game=VD-012',
  'timeline&from=2026-11-01&to=2026-12-07',
  'pipeline',
  'meetings',
  'families',
  'families&family=Cookie%20Shift',
  'people',
  'filters',
  'themes',
  'days',
  'builds',
  'search',
  'pipeline&gameId=VD-012',
];

const browser = await chromium.launch();
let failed = false;

for (const theme of ['light', 'dark']) {
  for (const view of views) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (/script\.google\.com.*CORS/i.test(text)) return;
      errors.push(text);
    });
    await page.goto(`${origin}/#view=${view}`, { waitUntil: 'networkidle' });
    await page.locator('#drawer-close').click({ timeout: 800 }).catch(() => {});
    if (theme === 'dark') {
      const t = page.locator('#theme-toggle');
      const txt = await t.textContent();
      if (txt?.includes('Dark mode')) await t.click({ force: true });
    }
    const text = await page.locator('body').innerText();
    if (text.includes('Failed to load tracker data') || text.includes('Could not start')) {
      errors.push(`Fatal copy visible on view=${view}`);
    }
    if (errors.length) {
      failed = true;
      console.error('FAIL', theme, view, errors);
    } else {
      console.log('OK', theme, view);
    }
    await page.close();
  }
}

const sitePath = path.join(dist, 'data', 'site.json');
if (existsSync(sitePath)) {
  const site = JSON.parse(readFileSync(sitePath, 'utf8'));
  const rows = site.gameRowCount ?? site.games?.length ?? 0;
  const families = site.familyCount ?? site.families?.length ?? 0;
  const statusSum = Object.values(site.statusCounts || {}).reduce((a, b) => a + b, 0);
  if (families >= rows) {
    console.error('FAIL family counts: expected families < rows', { families, rows });
    failed = true;
  }
  if (statusSum !== families) {
    console.error('FAIL family status sum', { statusSum, families });
    failed = true;
  }
  for (const p of site.people || []) {
    const fk = p.familyKeys?.length ?? 0;
    const sc = Object.values(p.statusCounts || {}).reduce((a, b) => a + b, 0);
    if (fk > 0 && sc !== fk) {
      console.error('FAIL person family status sum', p.name, { fk, sc });
      failed = true;
    }
  }
  const importDay = '2026-12-06';
  const mainDates = (site.games || []).map((g) => g.mainDate || g.anchorDate || '');
  const onImport = mainDates.filter((d) => d === importDay).length;
  const pct = site.games?.length ? onImport / site.games.length : 0;
  if (pct >= 0.15) {
    console.error('FAIL too many games on bulk import date', { onImport, total: site.games.length, pct });
    failed = true;
  }
  const blankGames = (site.games || []).filter((g) => !String(g.id || '').trim() && !String(g.name || '').trim());
  if (blankGames.length) {
    console.error('FAIL phantom games with empty id and name', blankGames.length);
    failed = true;
  }
  const gpFieldOk = (site.games || []).every((g) => typeof g.goodPotential === 'boolean');
  if (!gpFieldOk) {
    console.error('FAIL games missing boolean goodPotential');
    failed = true;
  }
  const gpFamiliesFromVersions = new Set(
    (site.games || []).filter((g) => g.goodPotential).map((g) => g.familyKey),
  ).size;
  const gpCount = site.goodPotentialFamilyCount ?? 0;
  if (gpCount !== gpFamiliesFromVersions) {
    console.error('FAIL goodPotentialFamilyCount', { gpCount, gpFamiliesFromVersions });
    failed = true;
  }
  for (const f of site.families || []) {
    if (typeof f.goodPotential !== 'boolean') {
      console.error('FAIL family missing goodPotential', f.familyKey);
      failed = true;
    }
    const anyGp = (f.gameIds || []).some((id) => {
      const g = (site.games || []).find((x) => x.id === id);
      return g && g.goodPotential;
    });
    if (Boolean(f.goodPotential) !== anyGp) {
      console.error('FAIL family goodPotential rollup', f.familyKey, f.goodPotential, anyGp);
      failed = true;
    }
  }
  if (!failed) {
    console.log('OK family rollup', { rows, families, statusSum, importDayGames: onImport, importPct: pct });
    console.log('OK good potential', { gpCount, gpFieldOk });
  }
} else {
  console.error('FAIL missing dist/data/site.json');
  failed = true;
}

server.close();
await browser.close();
if (failed) process.exit(1);