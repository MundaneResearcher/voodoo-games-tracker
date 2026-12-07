#!/usr/bin/env node
/**
 * Parse-check Apps Script .gs files (V8: ES2019-style syntax is OK).
 * Uses node --check on a temp .js copy per file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const gasDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps-script');
const files = fs
  .readdirSync(gasDir)
  .filter((f) => f.endsWith('.gs'))
  .map((f) => path.join(gasDir, f))
  .sort();

const tmpRoot = mkdtempSync(path.join(tmpdir(), 'vgt-gas-syntax-'));
let failed = false;

for (const file of files) {
  const base = path.basename(file, '.gs') + '.js';
  const tmp = path.join(tmpRoot, base);
  writeFileSync(tmp, fs.readFileSync(file, 'utf8'));
  const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
  if (r.status !== 0) {
    failed = true;
    console.error(`Syntax error: ${path.relative(process.cwd(), file)}`);
    console.error(r.stderr || r.stdout || 'node --check failed');
  } else {
    console.log(`OK ${path.basename(file)}`);
  }
}

rmSync(tmpRoot, { recursive: true, force: true });

if (failed) process.exit(1);
console.log(`Parsed ${files.length} Apps Script file(s).`);