import type { Family, Game } from './types';

function gameSortKey(g: Game | undefined): string {
  if (!g) return '9999';
  const d = g.teamsFirstPosted || g.mainDate || g.anchorDate || '';
  return (d ? d + 'T' : '9999-') + g.id;
}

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

function familyHasVersionLinks(gameIds: string[], gameById: Record<string, Game>): boolean {
  const set = new Set(gameIds);
  return gameIds.some((id) => {
    const g = gameById[id];
    if (!g) return false;
    return (
      (g.previousVersionIds || []).some((p) => set.has(p)) || (g.nextVersionIds || []).some((n) => set.has(n))
    );
  });
}

/**
 * Latest tip(s) per family: DAG leaves when Previous/Next links exist; otherwise highest name-rule version (one id).
 */
export function latestVersionIdsForFamily(gameIds: string[], gameById: Record<string, Game>): string[] {
  if (gameIds.length <= 1) return [...gameIds];
  if (!familyHasVersionLinks(gameIds, gameById)) {
    return [pickRepresentativeId(gameIds, gameById)];
  }
  const set = new Set(gameIds);
  const hasChild = new Set<string>();
  for (const id of gameIds) {
    for (const p of (gameById[id]?.previousVersionIds || []).filter((x) => set.has(x))) {
      hasChild.add(p);
    }
  }
  const tips = gameIds.filter((id) => !hasChild.has(id));
  return tips.length ? tips : [pickRepresentativeId(gameIds, gameById)];
}

export function buildLatestVersionIdSet(families: Family[], gameById: Record<string, Game>): Set<string> {
  const latest = new Set<string>();
  for (const f of families) {
    for (const id of latestVersionIdsForFamily(f.gameIds, gameById)) {
      latest.add(id);
    }
  }
  return latest;
}

export function latestVersionRowCount(families: Family[], gameById: Record<string, Game>): number {
  return buildLatestVersionIdSet(families, gameById).size;
}
