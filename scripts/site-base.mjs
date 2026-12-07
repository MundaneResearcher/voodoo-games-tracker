/**
 * Deploy base path for GitHub Pages / local static servers.
 * SITE_BASE=/ (default) → site at domain root (custom domain).
 * SITE_BASE=/voodoo-games-tracker/ → legacy project Pages URL.
 */
export function normalizeSiteBase(raw) {
  const trimmed = (raw ?? '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  let path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (!path.endsWith('/')) path += '/';
  return path;
}

/** Vite `base` option (always ends with /). */
export function viteBaseFromEnv(env = process.env) {
  return normalizeSiteBase(env.SITE_BASE ?? '/');
}

/** URL pathname prefix without trailing slash; empty string for root deploy. */
export function siteBasePrefixFromEnv(env = process.env) {
  const base = normalizeSiteBase(env.SITE_BASE ?? '/');
  if (base === '/') return '';
  return base.endsWith('/') ? base.slice(0, -1) : base;
}