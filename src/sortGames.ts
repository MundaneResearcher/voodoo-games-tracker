import { familyLatestActivity } from './familyView';
import type { Family, Game } from './types';

export type GameSortKey =
  | 'id'
  | 'name'
  | 'status'
  | 'madeBy'
  | 'developer'
  | 'teamsFirstPosted'
  | 'stageDate'
  | 'statusUpdated'
  | 'goodPotential'
  | 'family'
  | 'versionCount'
  | 'daysInStatus'
  | 'genre'
  | 'mechanic';

export type FamilySortKey = GameSortKey | 'representative';

export interface ViewSortState {
  key: GameSortKey;
  dir: 1 | -1;
}

export const GAME_SORT_OPTIONS: { key: GameSortKey; label: string }[] = [
  { key: 'id', label: 'ID' },
  { key: 'name', label: 'Name' },
  { key: 'status', label: 'Status' },
  { key: 'madeBy', label: 'Owners' },
  { key: 'developer', label: 'Developer / itch' },
  { key: 'teamsFirstPosted', label: 'First posted' },
  { key: 'stageDate', label: 'Stage date' },
  { key: 'statusUpdated', label: 'Status updated' },
  { key: 'goodPotential', label: 'Good potential' },
  { key: 'family', label: 'Family' },
  { key: 'versionCount', label: 'Versions in family' },
  { key: 'daysInStatus', label: 'Days in status' },
  { key: 'genre', label: 'Genre' },
  { key: 'mechanic', label: 'Mechanic' },
];

const DEFAULT_SORT: ViewSortState = { key: 'id', dir: 1 };

function storageKey(view: string): string {
  return `vgt-sort-${view}`;
}

export function loadViewSort(view: string): ViewSortState {
  try {
    const raw = localStorage.getItem(storageKey(view));
    if (!raw && view === 'families') return { key: 'versionCount', dir: -1 };
    if (!raw) return { ...DEFAULT_SORT };
    const p = JSON.parse(raw) as ViewSortState;
    if (!p?.key || (p.dir !== 1 && p.dir !== -1)) {
      return view === 'families' ? { key: 'versionCount', dir: -1 } : { ...DEFAULT_SORT };
    }
    return p;
  } catch {
    return view === 'families' ? { key: 'versionCount', dir: -1 } : { ...DEFAULT_SORT };
  }
}

export function saveViewSort(view: string, sort: ViewSortState): void {
  localStorage.setItem(storageKey(view), JSON.stringify(sort));
}

function str(v: string | null | undefined): string {
  return String(v ?? '').toLowerCase();
}

function dateKey(v: string | null | undefined): string {
  return v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '';
}

function statusRank(status: string, order: string[]): number {
  const i = order.indexOf(status);
  return i >= 0 ? i : order.length + 1;
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return str(String(a)).localeCompare(str(String(b)), undefined, { numeric: true });
}

export function gameSortValue(
  g: Game,
  key: GameSortKey,
  statusOrder: string[],
  versionCountByFamily: Record<string, number>,
): string | number | boolean {
  switch (key) {
    case 'id':
      return g.id;
    case 'name':
      return g.name;
    case 'status':
      return statusRank(g.status, statusOrder);
    case 'madeBy':
      return [...(g.owners || g.madeBy || []), ...(g.contributors || [])].join(', ');
    case 'developer':
      return g.itchAccount ?? '';
    case 'teamsFirstPosted':
      return dateKey(g.teamsFirstPosted);
    case 'stageDate':
      return dateKey(g.stageDate);
    case 'statusUpdated':
      return dateKey(g.statusUpdated);
    case 'goodPotential':
      return Boolean(g.goodPotential);
    case 'family':
      return g.familyKey;
    case 'versionCount':
      return versionCountByFamily[g.familyKey] ?? 1;
    case 'daysInStatus':
      return g.daysInStatus ?? -1;
    case 'genre':
      return g.genre;
    case 'mechanic':
      return g.mechanic;
    default:
      return g.id;
  }
}

export function sortGameList(
  games: Game[],
  sort: ViewSortState,
  statusOrder: string[],
  versionCountByFamily: Record<string, number>,
): Game[] {
  const list = [...games];
  list.sort((ga, gb) => {
    const cmp = compare(
      gameSortValue(ga, sort.key, statusOrder, versionCountByFamily),
      gameSortValue(gb, sort.key, statusOrder, versionCountByFamily),
    );
    return cmp * sort.dir;
  });
  return list;
}

export function familySortValue(
  f: Family,
  key: GameSortKey,
  statusOrder: string[],
  gameById: Record<string, Game>,
): string | number | boolean {
  const rep = gameById[f.representativeId];
  if (key === 'versionCount') return f.versionCount;
  if (key === 'family') return f.familyKey;
  if (key === 'status') return statusRank(f.status, statusOrder);
  if (key === 'madeBy') return [...(f.owners || f.madeBy || []), ...(f.contributors || [])].join(', ');
  if (key === 'goodPotential') return Boolean(f.goodPotential);
  if (key === 'daysInStatus') return f.daysInStatus ?? rep?.daysInStatus ?? -1;
  if (key === 'name') return f.familyKey;
  if (rep) return gameSortValue(rep, key, statusOrder, { [f.familyKey]: f.versionCount });
  return f.familyKey;
}

export function sortFamilyList(
  families: Family[],
  sort: ViewSortState,
  statusOrder: string[],
  gameById: Record<string, Game>,
): Family[] {
  const list = [...families];
  list.sort((fa, fb) => {
    const cmp = compare(
      familySortValue(fa, sort.key, statusOrder, gameById),
      familySortValue(fb, sort.key, statusOrder, gameById),
    );
    let result = cmp * sort.dir;
    if (result === 0) {
      result = compare(familyLatestActivity(fb, gameById), familyLatestActivity(fa, gameById));
    }
    if (result === 0) {
      result = compare(fb.versionCount, fa.versionCount);
    }
  return result;
  });
  return list;
}

export function buildVersionCountMap(families: Family[]): Record<string, number> {
  const m: Record<string, number> = {};
  for (const f of families) {
    for (const id of f.gameIds) m[id] = f.versionCount;
    m[f.familyKey] = f.versionCount;
  }
  return m;
}

export function toggleSort(view: string, key: GameSortKey): ViewSortState {
  const cur = loadViewSort(view);
  const next: ViewSortState =
    cur.key === key ? { key, dir: (cur.dir > 0 ? -1 : 1) as 1 | -1 } : { key, dir: 1 };
  saveViewSort(view, next);
  return next;
}