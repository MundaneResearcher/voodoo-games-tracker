import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { siteBasePrefixFromEnv } from './site-base.mjs';

export function contentType(file) {
  if (file.endsWith('.html')) return 'text/html';
  if (file.endsWith('.js')) return 'text/javascript';
  if (file.endsWith('.css')) return 'text/css';
  if (file.endsWith('.json')) return 'application/json';
  if (file.endsWith('.svg')) return 'image/svg+xml';
  if (file.endsWith('.woff2')) return 'font/woff2';
  if (file.endsWith('.map')) return 'application/json';
  return 'application/octet-stream';
}

/**
 * Minimal static server for `dist/`, honoring SITE_BASE (default root).
 * @returns {{ server: import('node:http').Server, origin: string, basePrefix: string }}
 */
export function createDistServer(distDir, port, env = process.env) {
  const basePrefix = siteBasePrefixFromEnv(env);

  const server = createServer((req, res) => {
    let urlPath = req.url?.split('?')[0] ?? '/';
    if (basePrefix) {
      if (urlPath === '/') urlPath = `${basePrefix}/`;
      if (!urlPath.startsWith(basePrefix)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      urlPath = urlPath.slice(basePrefix.length) || '/';
    }
    let rel = urlPath === '/' ? '/index.html' : urlPath;
    if (rel.endsWith('/')) rel += 'index.html';
    if (rel === '/config.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ readApiUrl: '', adminPanelUrl: '' }));
      return;
    }
    const file = path.join(distDir, rel.replace(/^\//, ''));
    if (!existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType(file) });
    res.end(readFileSync(file));
  });

  const origin = `http://127.0.0.1:${port}${basePrefix}`;
  return { server, origin, basePrefix };
}