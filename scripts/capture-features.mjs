import { chromium, devices } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDistServer } from './static-dist-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const out = '/opt/cursor/artifacts';
const port = 4175;

const { server, origin } = createDistServer(dist, port);
await new Promise((r) => server.listen(port, '127.0.0.1', r));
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
  await page.goto(`${origin}${hash}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, file), fullPage: true });
  await ctx.close();
}
const admin = await browser.newPage({ viewport: { width: 1100, height: 700 } });
await admin.goto(`${origin}/admin-preview.html`);
await admin.screenshot({ path: path.join(out, 'feature-admin-mock.png'), fullPage: true });
server.close();
await browser.close();
console.log('screenshots saved');