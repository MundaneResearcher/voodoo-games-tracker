import type { AppState, ViewId } from './types';

const DEFAULT: AppState = {
  view: 'dashboard',
  status: null,
  person: null,
  genre: null,
  mechanic: null,
  buildType: null,
  family: null,
  theme: null,
  gameId: null,
  date: null,
  from: null,
  to: null,
  group: 'day',
  q: '',
  meetingReplay: null,
  replayStep: null,
  goodPotentialOnly: false,
  latestVersionOnly: false,
};

const VIEWS: ViewId[] = [
  'dashboard',
  'games',
  'timeline',
  'pipeline',
  'meetings',
  'families',
  'people',
  'filters',
  'themes',
  'days',
  'builds',
  'search',
];

function parseHash(): Partial<AppState> {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return {};
  const params = new URLSearchParams(raw.includes('=') ? raw : `view=${raw}`);
  const out: Partial<AppState> = {};
  const view = params.get('view') as ViewId | null;
  if (view && VIEWS.includes(view)) out.view = view;
  for (const key of [
    'status',
    'person',
    'genre',
    'mechanic',
    'buildType',
    'family',
    'theme',
    'gameId',
    'date',
    'from',
    'to',
    'q',
    'meetingReplay',
    'replayStep',
  ] as const) {
    const v = params.get(key);
    if (v) out[key] = decodeURIComponent(v);
  }
  const g = params.get('group');
  if (g === 'week' || g === 'day') out.group = g;
  const gameParam = params.get('game') || params.get('gameId');
  if (gameParam) out.gameId = decodeURIComponent(gameParam);
  const mr = params.get('meetingReplay');
  const rs = params.get('replayStep');
  if (mr != null && mr !== '') out.meetingReplay = Number(mr);
  if (rs != null && rs !== '') out.replayStep = Number(rs);
  if (params.get('goodPotential') === '1') out.goodPotentialOnly = true;
  if (params.get('latestOnly') === '1') out.latestVersionOnly = true;
  return out;
}

export function loadState(): AppState {
  return { ...DEFAULT, ...parseHash() };
}

export function syncState(state: AppState): void {
  const params = new URLSearchParams();
  params.set('view', state.view);
  if (state.status) params.set('status', state.status);
  if (state.person) params.set('person', state.person);
  if (state.genre) params.set('genre', state.genre);
  if (state.mechanic) params.set('mechanic', state.mechanic);
  if (state.buildType) params.set('buildType', state.buildType);
  if (state.family) params.set('family', state.family);
  if (state.theme) params.set('theme', state.theme);
  if (state.gameId) {
    params.set('game', state.gameId);
    params.delete('gameId');
  }
  if (state.date) params.set('date', state.date);
  if (state.from) params.set('from', state.from);
  if (state.to) params.set('to', state.to);
  if (state.group !== 'day') params.set('group', state.group);
  if (state.q) params.set('q', state.q);
  if (state.meetingReplay != null) params.set('meetingReplay', String(state.meetingReplay));
  if (state.replayStep != null) params.set('replayStep', String(state.replayStep));
  if (state.goodPotentialOnly) params.set('goodPotential', '1');
  if (state.latestVersionOnly) params.set('latestOnly', '1');
  const next = params.toString();
  const hash = `#${next}`;
  if (window.location.hash !== hash) {
    history.replaceState(null, '', hash);
  }
}

export function navigate(partial: Partial<AppState>, state: AppState): AppState {
  const next = { ...state, ...partial };
  syncState(next);
  return next;
}