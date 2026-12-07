import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDistServer } from './static-dist-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const outDir = '/opt/cursor/artifacts/custom-domain';
const port = 4180;

mkdirSync(outDir, { recursive: true });
const { server, origin } = createDistServer(dist, port);
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

const browser = await chromium.launch();

async function capture(name, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(`${origin}/#view=dashboard`, { waitUntil: 'networkidle' });
  await page.screenshot({ path: path.join(outDir, name), fullPage: false });
  await page.close();
  if (errors.length) throw new Error(`${name}: ${errors.join('; ')}`);
}

await capture('home-desktop.png', 1440, 900);
await capture('home-mobile.png', 390, 844);

server.close();
await browser.close();
console.log('Wrote screenshots to', outDir);