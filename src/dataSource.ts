import type { SiteConfig } from './config';
import type { Game, SiteData } from './types';
import { normalizeTimelineEvent } from './timeline';

export type DataMode = 'live' | 'snapshot';

export interface DataLoadMeta {
  mode: DataMode;
  loadedAt: number;
  liveAgeSec: number | null;
  error: string | null;
}

let meta: DataLoadMeta = {
  mode: 'snapshot',
  loadedAt: Date.now(),
  liveAgeSec: null,
  error: null,
};

export function getDataMeta(): DataLoadMeta {
  return meta;
}

function hydrate(raw: SiteData): SiteData {
  // Backfill owners/contributors when an older live API build predates those fields.
  const games = (raw.games || []).map((g) => {
    const owners = g.owners?.length ? g.owners : g.madeBy || [];
    const contributors = Array.isArray(g.contributors) ? g.contributors : [];
    return {
      ...g,
      owners,
      contributors,
      madeBy: g.madeBy?.length ? g.madeBy : owners,
    };
  });
  const families = (raw.families || []).map((f) => {
    const owners = f.owners?.length ? f.owners : f.madeBy || [];
    const contributors = Array.isArray(f.contributors) ? f.contributors : [];
    return { ...f, owners, contributors, madeBy: f.madeBy?.length ? f.madeBy : owners };
  });
  const people = (raw.people || []).map((p) => ({
    ...p,
    ownedFamilyKeys: p.ownedFamilyKeys ?? p.familyKeys ?? [],
    contributedFamilyKeys: p.contributedFamilyKeys ?? [],
    ownedGameIds: p.ownedGameIds ?? p.gameIds ?? [],
    contributedGameIds: p.contributedGameIds ?? [],
  }));
  const gameById = Object.fromEntries(games.map((g) => [g.id, g]));
  return {
    ...raw,
    games,
    families,
    people,
    timelineEvents: (raw.timelineEvents ?? []).map((e) => normalizeTimelineEvent(e, gameById)),
    recentTimeline: (raw.recentTimeline ?? []).map((e) => normalizeTimelineEvent(e, gameById)),
  };
}

async function fetchJson<T>(url: string, timeoutMs: number): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

export async function loadSiteData(base: string, config: SiteConfig): Promise<SiteData> {
  const snapshotUrl = `${base}data/site.json`;
  const snapshot = hydrate(await fetchJson<SiteData>(snapshotUrl, 8000));

  if (!config.readApiUrl) {
    meta = { mode: 'snapshot', loadedAt: Date.now(), liveAgeSec: null, error: null };
    return snapshot;
  }

  const liveAttempts = [
    { delayMs: 0, timeoutMs: 8000 },
    { delayMs: 600, timeoutMs: 12000 },
  ];
  let lastErr: unknown = null;
  for (const attempt of liveAttempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      const live = hydrate(await fetchJson<SiteData>(config.readApiUrl, attempt.timeoutMs));
      if (!Array.isArray(live.games) || live.games.length === 0) {
        throw new Error('Live API returned invalid or empty games');
      }
      const ageHeader = live.generatedAt ? new Date(live.generatedAt).getTime() : Date.now();
      meta = {
        mode: 'live',
        loadedAt: Date.now(),
        liveAgeSec: Math.max(0, Math.round((Date.now() - ageHeader) / 1000)),
        error: null,
      };
      return live;
    } catch (err) {
      lastErr = err;
    }
  }
  meta = {
    mode: 'snapshot',
    loadedAt: Date.now(),
    liveAgeSec: null,
    error: lastErr instanceof Error ? lastErr.message : String(lastErr ?? 'Live fetch failed'),
  };
  return snapshot;
}

export function buildGameById(games: Game[]): Record<string, Game> {
  return Object.fromEntries(games.map((g) => [g.id, g]));
}