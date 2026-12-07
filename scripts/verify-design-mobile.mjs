import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDistServer } from './static-dist-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');
const port = 4179;

const views = [
  'dashboard',
  'games',
  'timeline',
  'pipeline',
  'meetings',
  'families',
  'people',
  'filters',
  'themes',
  'days',
  'builds',
  'search',
];

const { server, origin } = createDistServer(dist, port);
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
let failed = false;

for (const view of views) {
  const errors = [];
  page.removeAllListeners('pageerror');
  page.removeAllListeners('console');
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/script\.google\.com.*CORS/i.test(text)) return;
    errors.push(text);
  });
  await page.goto(`${origin}/#view=${view}`, { waitUntil: 'networkidle' });
  await page.locator('#drawer-close').click({ timeout: 800 }).catch(() => {});
  const metrics = await page.evaluate(() => {
    const se = document.scrollingElement || document.documentElement;
    const sw = se.scrollWidth;
    const cw = se.clientWidth;
    const fonts = [...document.fonts].map((f) => `${f.family} ${f.weight}`);
    const body = document.body;
    const bs = body && getComputedStyle(body);
    const minText = (() => {
      let min = 999;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const t = n.textContent?.trim();
        if (!t) continue;
        const el = n.parentElement;
        if (!el) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (!Number.isNaN(fs) && fs > 0) min = Math.min(min, fs);
      }
      return min === 999 ? null : min;
    })();
    return {
      scrollWidth: sw,
      clientWidth: cw,
      bodyFontSize: bs?.fontSize,
      bodyLineHeight: bs?.lineHeight,
      minTextPx: minText,
      fontFamilies: [...new Set(fonts)],
    };
  });
  if (metrics.scrollWidth > 390) {
    failed = true;
    console.error(`FAIL ${view} scrollWidth=${metrics.scrollWidth} > 390`);
  } else {
    console.log(`OK ${view} scrollWidth=${metrics.scrollWidth}`);
  }
  if (errors.length) {
    failed = true;
    console.error(`FAIL ${view} console`, errors);
  }
  if (view === 'games') {
    const mono = await page.evaluate(() => {
      const cell = document.querySelector('.games-table .mono');
      if (!cell) return null;
      const s = getComputedStyle(cell);
      return { fontFamily: s.fontFamily, whiteSpace: s.whiteSpace, text: cell.textContent };
    });
    if (!mono?.fontFamily.toLowerCase().includes('roboto mono')) {
      failed = true;
      console.error('FAIL games mono font', mono);
    } else if (mono.whiteSpace !== 'nowrap') {
      failed = true;
      console.error('FAIL games mono nowrap', mono);
    } else {
      console.log('OK games ID mono nowrap', mono.text);
    }
  }
  if (view === 'dashboard') {
    if (metrics.bodyFontSize !== '16px') {
      failed = true;
      console.error('FAIL body font size', metrics.bodyFontSize);
    }
    if (metrics.minTextPx != null && metrics.minTextPx < 12) {
      failed = true;
      console.error('FAIL min text size px', metrics.minTextPx);
    }
    const loaded = metrics.fontFamilies.some((f) => /Inter/i.test(f));
    if (!loaded) {
      failed = true;
      console.error('FAIL fonts not loaded', metrics.fontFamilies.slice(0, 8));
    } else {
      console.log('OK fonts sample', metrics.fontFamilies.filter((f) => /Inter|Jakarta|Roboto Mono/i.test(f)).slice(0, 6));
    }
  }
}

server.close();
await browser.close();
if (failed) process.exit(1);
console.log('OK all mobile overflow checks');