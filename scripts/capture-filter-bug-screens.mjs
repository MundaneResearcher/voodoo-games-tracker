import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDistServer } from './static-dist-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = process.argv[3] ? path.resolve(process.argv[3]) : path.join(__dirname, '..', 'dist');
const port = 4177;
const outDir = process.argv[2] || '/opt/cursor/artifacts/filter-bug';

const { server, origin } = createDistServer(dist, port);
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();

async function captureGamesAfterFamilyFlow(name, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${origin}/#view=families&family=Suitcase%20Close`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Games' }).click();
  await page.waitForTimeout(400);
  const toolbar = await page.locator('.games-panel .toolbar .muted.small').first().textContent();
  const filterRow = page.locator('.active-filters-row');
  const hasActiveFamily = (await filterRow.count()) > 0 ? await filterRow.textContent() : null;
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: false });
  await page.close();
  return { toolbar, hasActiveFamily };
}

for (const [w, h, tag] of [
  [1440, 900, 'desktop'],
  [390, 844, 'mobile'],
]) {
  const r = await captureGamesAfterFamilyFlow(`${tag}-games-after-family`, w, h);
  console.log(tag, r);
}

server.close();
await browser.close();