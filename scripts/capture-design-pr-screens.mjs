import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDistServer } from './static-dist-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const outDir = '/opt/cursor/artifacts/design-pr1';
const port = 4176;

const { server, origin } = createDistServer(dist, port);
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();

const shots = [
  { name: 'desktop-home', view: 'dashboard', width: 1440, height: 900 },
  { name: 'desktop-games', view: 'games', width: 1440, height: 900 },
  { name: 'desktop-days', view: 'days', width: 1440, height: 900 },
  { name: 'mobile-home', view: 'dashboard', width: 390, height: 844 },
  { name: 'mobile-games', view: 'games', width: 390, height: 844 },
  { name: 'mobile-days', view: 'days', width: 390, height: 844 },
];

for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: s.width, height: s.height } });
  await page.goto(`${origin}/#view=${s.view}`, { waitUntil: 'networkidle' });
  await page.locator('#drawer-close').click({ timeout: 800 }).catch(() => {});
  await page.screenshot({ path: path.join(outDir, `${s.name}.png`), fullPage: false });
  await page.close();
  console.log('wrote', s.name);
}

server.close();
await browser.close();