import { chromium, devices } from 'playwright';
import path from 'node:path';

import { siteBasePrefixFromEnv } from './site-base.mjs';

const prefix = siteBasePrefixFromEnv();
const base = `http://127.0.0.1:4173${prefix}/`;
const out = '/opt/cursor/artifacts';

const shots = [
  { file: 'dashboard-light.png', url: `${base}#view=dashboard`, mobile: false },
  {
    file: 'timeline-range-light.png',
    url: `${base}#view=timeline&from=2026-11-01&to=2026-12-07&group=week`,
    mobile: false,
  },
  {
    file: 'game-drawer-light.png',
    url: `${base}#view=pipeline&gameId=VD-012`,
    mobile: false,
    wait: 500,
  },
  { file: 'dashboard-mobile-light.png', url: `${base}#view=dashboard`, mobile: true },
];

const browser = await chromium.launch();
for (const shot of shots) {
  const context = await browser.newContext(
    shot.mobile ? { ...devices['iPhone 13'], colorScheme: 'light' } : { viewport: { width: 1280, height: 800 }, colorScheme: 'light' },
  );
  const page = await context.newPage();
  await page.goto(shot.url, { waitUntil: 'networkidle' });
  if (shot.wait) await page.waitForTimeout(shot.wait);
  await page.screenshot({ path: path.join(out, shot.file), fullPage: true });
  await context.close();
  console.log('saved', shot.file);
}
await browser.close();