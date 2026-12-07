import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const outDir = '/opt/cursor/artifacts/latest-version-toggle';
const basePath = '/voodoo-games-tracker';
const port = 4178;

function contentType(file) {
  if (file.endsWith('.html')) return 'text/html';
  if (file.endsWith('.js')) return 'text/javascript';
  if (file.endsWith('.css')) return 'text/css';
  if (file.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

const server = createServer((req, res) => {
  let urlPath = req.url?.split('?')[0] ?? '/';
  if (urlPath === '/') urlPath = `${basePath}/`;
  if (!urlPath.startsWith(basePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  let rel = urlPath.slice(basePath.length) || '/index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  if (rel === '/config.json') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ readApiUrl: '', adminPanelUrl: '' }));
    return;
  }
  const file = path.join(dist, rel);
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': contentType(file) });
  res.end(readFileSync(file));
});

await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
mkdirSync(outDir, { recursive: true });
const origin = `http://127.0.0.1:${port}${basePath}`;
const browser = await chromium.launch();

async function capture(name, latestOnly, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const url = latestOnly ? `${origin}#view=games&latestOnly=1` : `${origin}#view=games`;
  await page.goto(url, { waitUntil: 'networkidle' });
  const label = await page.locator('.games-panel .toolbar .muted.small').first().textContent();
  await page.screenshot({ path: path.join(outDir, name), fullPage: false });
  await page.close();
  return label?.trim();
}

const offD = await capture('games-all-desktop.png', false, 1440, 900);
const onD = await capture('games-latest-desktop.png', true, 1440, 900);
const offM = await capture('games-all-mobile.png', false, 390, 844);
const onM = await capture('games-latest-mobile.png', true, 390, 844);
console.log({ offD, onD, offM, onM });

server.close();
await browser.close();