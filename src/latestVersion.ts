import type { Family, Game } from './types';

function parseVersionIndex(name: string): number {
  const s = String(name);
  let m = s.match(/\s+[Vv](\d+)(?:\.\d+)?\s*$/);
  if (m) return parseInt(m[1], 10);
  m = s.match(/\(.*?[Vv](\d+)/);
  if (m) return parseInt(m[1], 10);
  return 1;
}

function pickRepresentativeId(gameIds: string[], gameById: Record<string, Game>): string {
  const sorted = [...gameIds].sort((a, b) => {
    const ga = gameById[a];
    const gb = gameById[b];
    const dv = parseVersionIndex(gb?.name || '') - parseVersionIndex(ga?.name || '');
    if (dv !== 0) return dv;
    return b.localeCompare(a, undefined, { numeric: true });
  });
  return sorted[0];
}

/** One row per family — same final version as Families rollup (`representativeId` from site build). */
export function latestVersionIdForFamily(f: Family, gameById: Record<string, Game>): string {
  if (f.gameIds.length === 1) return f.gameIds[0];
  if (f.representativeId && gameById[f.representativeId]) return f.representativeId;
  return pickRepresentativeId(f.gameIds, gameById);
}

export function buildLatestVersionIdSet(families: Family[], gameById: Record<string, Game>): Set<string> {
  const latest = new Set<string>();
  for (const f of families) {
    const id = latestVersionIdForFamily(f, gameById);
    if (id) latest.add(id);
  }
  return latest;
}