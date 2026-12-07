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
  const gameById = Object.fromEntries(raw.games.map((g) => [g.id, g]));
  return {
    ...raw,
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

  try {
    const live = hydrate(await fetchJson<SiteData>(config.readApiUrl, 5000));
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
    meta = {
      mode: 'snapshot',
      loadedAt: Date.now(),
      liveAgeSec: null,
      error: err instanceof Error ? err.message : String(err),
    };
    return snapshot;
  }
}

export function buildGameById(games: Game[]): Record<string, Game> {
  return Object.fromEntries(games.map((g) => [g.id, g]));
}