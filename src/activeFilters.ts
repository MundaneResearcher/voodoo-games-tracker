import type { AppState, ViewId } from './types';

export interface ActiveFilterChip {
  key: string;
  label: string;
  clear: Partial<AppState>;
}

/** Filters that affect filterGames() for the current view. */
function gameListFilterChips(state: AppState, view: ViewId): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  const nav = (clear: Partial<AppState>) => ({ ...clear, view });
  if (state.status) chips.push({ key: 'status', label: `Status: ${state.status}`, clear: nav({ status: null }) });
  if (state.family) chips.push({ key: 'family', label: `Family: ${state.family}`, clear: nav({ family: null }) });
  if (state.person) chips.push({ key: 'person', label: `Maker: ${state.person}`, clear: nav({ person: null }) });
  if (state.genre) chips.push({ key: 'genre', label: `Genre: ${state.genre}`, clear: nav({ genre: null }) });
  if (state.mechanic) chips.push({ key: 'mechanic', label: `Mechanic: ${state.mechanic}`, clear: nav({ mechanic: null }) });
  if (state.buildType) chips.push({ key: 'buildType', label: `Build: ${state.buildType}`, clear: nav({ buildType: null }) });
  if (state.goodPotentialOnly) {
    chips.push({ key: 'goodPotentialOnly', label: 'Good potential', clear: nav({ goodPotentialOnly: false }) });
  }
  if (state.latestVersionOnly) {
    chips.push({ key: 'latestVersionOnly', label: 'Latest version only', clear: nav({ latestVersionOnly: false }) });
  }
  if (state.q && (view === 'games' || view === 'search')) {
    chips.push({ key: 'q', label: `Search: “${state.q}”`, clear: nav({ q: '' }) });
  }
  return chips;
}

function familyListFilterChips(state: AppState, view: ViewId): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  const nav = (clear: Partial<AppState>) => ({ ...clear, view });
  if (state.status) chips.push({ key: 'status', label: `Status: ${state.status}`, clear: nav({ status: null }) });
  if (state.person) chips.push({ key: 'person', label: `Maker: ${state.person}`, clear: nav({ person: null }) });
  if (state.genre) chips.push({ key: 'genre', label: `Genre: ${state.genre}`, clear: nav({ genre: null }) });
  if (state.mechanic) chips.push({ key: 'mechanic', label: `Mechanic: ${state.mechanic}`, clear: nav({ mechanic: null }) });
  if (state.buildType) chips.push({ key: 'buildType', label: `Build: ${state.buildType}`, clear: nav({ buildType: null }) });
  if (state.goodPotentialOnly) {
    chips.push({ key: 'goodPotentialOnly', label: 'Good potential', clear: nav({ goodPotentialOnly: false }) });
  }
  if (state.q && view === 'families') {
    chips.push({ key: 'q', label: `Search: “${state.q}”`, clear: nav({ q: '' }) });
  }
  if (state.family && view === 'families') {
    chips.push({
      key: 'family',
      label: `Family detail: ${state.family}`,
      clear: nav({ family: null }),
    });
  }
  return chips;
}

function timelineFilterChips(state: AppState): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  const nav = (clear: Partial<AppState>) => ({ ...clear, view: 'timeline' as ViewId });
  if (state.from) chips.push({ key: 'from', label: `From ${state.from}`, clear: nav({ from: null }) });
  if (state.to) chips.push({ key: 'to', label: `To ${state.to}`, clear: nav({ to: null }) });
  if (state.date) chips.push({ key: 'date', label: `Date ${state.date}`, clear: nav({ date: null }) });
  if (state.group === 'week') chips.push({ key: 'group', label: 'Group by week', clear: nav({ group: 'day' }) });
  chips.push(...gameListFilterChips(state, 'timeline').filter((c) => c.key !== 'q'));
  return chips;
}

export function activeFiltersForView(view: ViewId, state: AppState): ActiveFilterChip[] {
  switch (view) {
    case 'games':
    case 'search':
      return gameListFilterChips(state, view);
    case 'pipeline':
    case 'families':
      return familyListFilterChips(state, view);
    case 'timeline':
      return timelineFilterChips(state);
    case 'filters':
      return [
        ...(state.genre ? [{ key: 'genre', label: `Genre: ${state.genre}`, clear: { view: 'filters' as ViewId, genre: null } }] : []),
        ...(state.mechanic
          ? [{ key: 'mechanic', label: `Mechanic: ${state.mechanic}`, clear: { view: 'filters' as ViewId, mechanic: null } }]
          : []),
        ...gameListFilterChips(state, 'filters').filter((c) => !['genre', 'mechanic'].includes(c.key)),
      ];
    case 'builds':
      return [
        ...(state.buildType
          ? [{ key: 'buildType', label: `Build: ${state.buildType}`, clear: { view: 'builds' as ViewId, buildType: null } }]
          : []),
        ...gameListFilterChips(state, 'builds').filter((c) => c.key !== 'buildType'),
      ];
    case 'themes':
      return state.theme
        ? [{ key: 'theme', label: `Theme: ${state.theme}`, clear: { view: 'themes' as ViewId, theme: null } }]
        : [];
    case 'dashboard':
      return state.goodPotentialOnly
        ? [{ key: 'goodPotentialOnly', label: 'Good potential', clear: { view: 'dashboard', goodPotentialOnly: false } }]
        : [];
    case 'people':
      return state.person
        ? [{ key: 'person', label: `Person: ${state.person}`, clear: { view: 'people' as ViewId, person: null } }]
        : [];
    case 'days':
    case 'meetings':
      return gameListFilterChips(state, view);
    default:
      return [];
  }
}

export function clearAllFiltersForView(view: ViewId): Partial<AppState> {
  return {
    view,
    status: null,
    person: null,
    genre: null,
    mechanic: null,
    buildType: null,
    family: null,
    theme: null,
    goodPotentialOnly: false,
    latestVersionOnly: false,
    q: '',
    date: null,
    from: null,
    to: null,
    group: 'day',
  };
}

export function renderActiveFiltersBar(
  view: ViewId,
  state: AppState,
  esc: (s: string | null | undefined) => string,
): string {
  const chips = activeFiltersForView(view, state);
  if (!chips.length) return '';
  const clearAll = clearAllFiltersForView(view);
  return `<div class="chip-row active-filters-row" role="status" aria-label="Active filters">
    <span class="muted small">Active filters</span>
    ${chips
      .map(
        (c) =>
          `<button type="button" class="chip active active-filter-chip" data-nav='${JSON.stringify(c.clear)}'>${esc(c.label)} ×</button>`,
      )
      .join('')}
    <button type="button" class="chip active-filter-clear" data-nav='${JSON.stringify(clearAll)}'>Clear all</button>
  </div>`;
}