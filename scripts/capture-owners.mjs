#!/usr/bin/env node
/** Screenshots for owners / contributors PR evidence. */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const out = '/opt/cursor/artifacts';
const basePath = '/voodoo-games-tracker';
const port = 4176;

mkdirSync(out, { recursive: true });

const mime = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
};

/** Force snapshot site.json so screenshots show Owners/Contributors before the live Sheet has those columns. */
const snapshotConfig = JSON.stringify({ readApiUrl: '', adminPanelUrl: '' });

const server = createServer((req, res) => {
  let urlPath = req.url?.split('?')[0] ?? '/';
  if (!urlPath.startsWith(basePath)) {
    res.writeHead(404);
    res.end();
    return;
  }
  let rel = urlPath.slice(basePath.length) || '/index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  if (rel === '/config.json' || rel === 'config.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(snapshotConfig);
    return;
  }
  const f = path.join(dist, rel.replace(/^\//, ''));
  if (!existsSync(f)) {
    res.writeHead(404);
    res.end();
    return;
  }
  const ext = path.extname(f);
  res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
  res.end(readFileSync(f));
});

await new Promise((r) => server.listen(port, '127.0.0.1', r));
const origin = `http://127.0.0.1:${port}${basePath}/`;
const browser = await chromium.launch();

const shots = [
  { file: 'owners-games-list-light.png', hash: '#view=games&q=Frostworks', theme: 'light' },
  { file: 'owners-games-list-dark.png', hash: '#view=games&q=Frostworks', theme: 'dark' },
  { file: 'owners-game-detail-light.png', hash: '#view=games&gameId=VD-015', theme: 'light' },
  { file: 'owners-game-detail-dark.png', hash: '#view=games&gameId=VD-015', theme: 'dark' },
  { file: 'owners-cookie-detail-light.png', hash: '#view=games&gameId=VD-012', theme: 'light' },
  { file: 'owners-people-sharjeel-light.png', hash: '#view=people&person=Sharjeel%20Hussain', theme: 'light' },
  { file: 'owners-people-sharjeel-dark.png', hash: '#view=people&person=Sharjeel%20Hussain', theme: 'dark' },
  { file: 'owners-people-suleman-light.png', hash: '#view=people&person=Suleman%20Javaid', theme: 'light' },
  { file: 'owners-pipeline-light.png', hash: '#view=pipeline', theme: 'light' },
];

for (const shot of shots) {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    colorScheme: shot.theme === 'dark' ? 'dark' : 'light',
  });
  const page = await ctx.newPage();
  await page.goto(origin, { waitUntil: 'networkidle' });
  // Force theme via the app toggle if needed
  await page.evaluate((theme) => {
    const html = document.documentElement;
    if (theme === 'dark') html.setAttribute('data-theme', 'dark');
    else html.setAttribute('data-theme', 'light');
    localStorage.setItem('vgt-theme', theme);
  }, shot.theme);
  await page.goto(`${origin}${shot.hash}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  // Re-apply theme after navigation/render
  await page.evaluate((theme) => {
    document.documentElement.setAttribute('data-theme', theme);
  }, shot.theme);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(out, shot.file), fullPage: true });
  await ctx.close();
  console.log('saved', shot.file);
}

server.close();
await browser.close();
console.log('done →', out);
