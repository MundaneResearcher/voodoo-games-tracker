import { chromium, devices } from 'playwright';
import path from 'node:path';

const base =
  process.env.SITE_PUBLIC_URL?.endsWith('/')
    ? process.env.SITE_PUBLIC_URL
    : `${(process.env.SITE_PUBLIC_URL || 'https://voodootracker.tecshield.io').replace(/\/?$/, '')}/`;
const out = '/opt/cursor/artifacts';

const shots = [
  { file: 'live-dashboard-light.png', url: `${base}#view=dashboard`, theme: 'light', mobile: false },
  { file: 'live-dashboard-dark.png', url: `${base}#view=dashboard`, theme: 'dark', mobile: false },
  {
    file: 'live-timeline-light.png',
    url: `${base}#view=timeline&from=2026-11-01&to=2026-12-07&group=week`,
    theme: 'light',
    mobile: false,
  },
  { file: 'live-mobile-light.png', url: `${base}#view=dashboard`, theme: 'light', mobile: true },
];

const browser = await chromium.launch();
for (const shot of shots) {
  const context = await browser.newContext(
    shot.mobile
      ? { ...devices['iPhone 13'], colorScheme: shot.theme }
      : { viewport: { width: 1280, height: 800 }, colorScheme: shot.theme },
  );
  const page = await context.newPage();
  await page.goto(shot.url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1500);
  if (shot.theme === 'dark') {
    const toggle = page.locator('#theme-toggle');
    const label = await toggle.textContent();
    if (label?.includes('Dark mode')) await toggle.click();
    await page.waitForTimeout(400);
  } else {
    const toggle = page.locator('#theme-toggle');
    const label = await toggle.textContent();
    if (label?.includes('Light mode')) await toggle.click();
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: path.join(out, shot.file), fullPage: true });
  await context.close();
  console.log('saved', shot.file);
}
await browser.close();