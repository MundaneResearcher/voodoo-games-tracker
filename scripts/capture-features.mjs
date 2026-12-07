import { chromium, devices } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const out = '/opt/cursor/artifacts';
const basePath = '/voodoo-games-tracker';
const port = 4175;

const server = createServer((req, res) => {
  let urlPath = req.url?.split('?')[0] ?? '/';
  if (!urlPath.startsWith(basePath)) {
    res.writeHead(404);
    res.end();
    return;
  }
  let rel = urlPath.slice(basePath.length) || '/index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(dist, rel === '/index.html' ? '/index.html' : rel);
  const f = path.join(dist, rel.replace(/^\//, ''));
  if (!existsSync(f)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200);
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(port, '127.0.0.1', r));
const origin = `http://127.0.0.1:${port}${basePath}`;
const browser = await chromium.launch();
const shots = [
  ['feature-dashboard.png', '#view=dashboard', false],
  ['feature-kanban.png', '#view=pipeline', false],
  ['feature-families.png', '#view=families', false],
  ['feature-team.png', '#view=people', false],
  ['feature-meeting-replay.png', '#view=meetings&meetingReplay=0&replayStep=1', false],
  ['feature-mobile.png', '#view=dashboard', true],
];
for (const [file, hash, mobile] of shots) {
  const ctx = await browser.newContext(
    mobile ? devices['iPhone 13'] : { viewport: { width: 1280, height: 800 } },
  );
  const page = await ctx.newPage();
  await page.goto(`${origin}/${hash}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, file), fullPage: true });
  await ctx.close();
}
const admin = await browser.newPage({ viewport: { width: 1100, height: 700 } });
await admin.goto(`http://127.0.0.1:${port}${basePath}/admin-preview.html`);
await admin.screenshot({ path: path.join(out, 'feature-admin-mock.png'), fullPage: true });
server.close();
await browser.close();
console.log('screenshots saved');