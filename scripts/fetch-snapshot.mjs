#!/usr/bin/env node
/**
 * Refresh public/data/site.json from the live read API when configured.
 * Used by CI (hourly) and optional local runs: READ_API_URL=https://... node scripts/fetch-snapshot.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'public', 'data', 'site.json');

const url = process.env.READ_API_URL?.trim();
if (!url) {
  console.log('READ_API_URL not set — skipping snapshot refresh.');
  process.exit(0);
}

const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
if (!res.ok) throw new Error(`Read API HTTP ${res.status}`);
const data = await res.json();
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(data, null, 2));
console.log(`Wrote snapshot from live API (${data.games?.length ?? '?'} games) → ${OUT}`);