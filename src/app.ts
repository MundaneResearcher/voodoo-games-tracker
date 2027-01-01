import type { AppState, Family, Game, HistoryEvent, Meeting, MeetingDecision, PersonStats, SiteData, TimelineEvent, ViewId } from './types';
import { loadState, navigate, syncState } from './router';
import { statusColor } from './statusColors';
import {
  collapseTimelineEvents,
  filterExportNoiseWhenBetterExists,
  normalizeTimelineEvent,
} from './timeline';
import { loadConfig, type SiteConfig } from './config';
import { buildGameById, getDataMeta, loadSiteData } from './dataSource';
import {
  maybeConfettiGreenLit,
  runPostRenderAnimations,
  setAnimationTheme,
  snapshotKanbanPositions,
} from './animations';
import { mascotSvg } from './mascot';
import { itchProfileLinks, isPublicHttpUrl, linkifyPrivateText, stripPrivateText } from './privacy';
import {
  buildVersionCountMap,
  GAME_SORT_OPTIONS,
  loadViewSort,
  saveViewSort,
  sortFamilyList,
  sortGameList,
  toggleSort,
  type GameSortKey,
} from './sortGames';
import {
  renderFamilyDetail,
  renderFamilyOverviewCard,
  type FamilyRenderCtx,
} from './familyView';
import { renderActiveFiltersBar } from './activeFilters';

let site: SiteData;
let state: AppState;
let themeDark = false;
let siteConfig: SiteConfig = { readApiUrl: '', adminPanelUrl: '' };
let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
let gamesSearchDebounceTimer: ReturnType<typeof setTimeout> | undefined;
let familiesSearchDebounceTimer: ReturnType<typeof setTimeout> | undefined;

function familyViewCtx(): FamilyRenderCtx {
  return { esc, statusPill, themeDark };
}

function esc(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let gameById: Record<string, Game> = {};
let versionCountByFamily: Record<string, number> = {};

function sortedGames(games: Game[], view: string): Game[] {
  return sortGameList(games, loadViewSort(view), site.statuses, versionCountByFamily);
}

function sortedFamilies(fams: Family[], view: string): Family[] {
  return sortFamilyList(fams, loadViewSort(view), site.statuses, gameById);
}

function sortToolbarHtml(view: string): string {
  const cur = loadViewSort(view);
  const opts = GAME_SORT_OPTIONS.map(
    (o) =>
      `<option value="${o.key}"${cur.key === o.key ? ' selected' : ''}>${esc(o.label)}</option>`,
  ).join('');
  return `<div class="sort-toolbar">
      <label class="sort-label">Sort
        <select class="vgt-sort-select" data-sort-view="${esc(view)}">${opts}</select>
      </label>
      <button type="button" class="btn secondary vgt-sort-dir" data-sort-view="${esc(view)}" aria-label="Toggle sort direction">${cur.dir > 0 ? '↑ Asc' : '↓ Desc'}</button>
    </div>`;
}

function sortableTh(view: string, key: GameSortKey, label: string): string {
  const cur = loadViewSort(view);
  const active = cur.key === key;
  const arrow = active ? (cur.dir > 0 ? ' ↑' : ' ↓') : '';
  return `<th scope="col"><button type="button" class="th-sort${active ? ' active' : ''}" data-sort-view="${esc(view)}" data-sort-key="${key}">${esc(label)}${arrow}</button></th>`;
}

function versionLinkList(ids: string[] | undefined, label: string): string {
  if (!ids?.length) return '';
  return `<p><strong>${esc(label)}</strong> ${ids
    .map((id) => {
      const g = gameById[id];
      const name = g?.name || id;
      return `<button type="button" class="linkish" data-game="${esc(id)}">${esc(id)} · ${esc(name)}</button>`;
    })
    .join(' ')}</p>`;
}

function publicLinkAnchor(url: string, label?: string): string {
  const u = stripPrivateText(url);
  if (!u || !isPublicHttpUrl(u)) return esc(label || u);
  return `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(label || u)}</a>`;
}

function normalizeTimelineList(events: TimelineEvent[] | undefined): TimelineEvent[] {
  return (events ?? []).map((e) => normalizeTimelineEvent(e, gameById));
}

function weekKey(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00Z');
  const day = d.getUTCDay();
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

function gameFeedTotal(): number {
  return site.gameRowCount ?? site.games.length;
}

function activeFiltersHtml(view: ViewId): string {
  return renderActiveFiltersBar(view, state, esc);
}

function gameFamilyCount(): number {
  const statusSum = Object.values(site.statusCounts ?? {}).reduce((a, n) => a + (n || 0), 0);
  if (statusSum > 0) return statusSum;
  return site.familyCount ?? site.families.length;
}

function filterFamilies(): Family[] {
  let list = [...site.families];
  if (state.status) list = list.filter((f) => f.status === state.status);
  if (state.person) list = list.filter((f) => familyInvolvesPerson(f, state.person!));
  if (state.genre) list = list.filter((f) => f.gameIds.some((id) => gameById[id]?.genre === state.genre));
  if (state.mechanic) list = list.filter((f) => f.gameIds.some((id) => gameById[id]?.mechanic === state.mechanic));
  if (state.buildType) list = list.filter((f) => f.gameIds.some((id) => gameById[id]?.buildTypes.includes(state.buildType!)));
  if (state.goodPotentialOnly) list = list.filter((f) => f.goodPotential);
  if (state.q && state.view === 'families') {
    const q = state.q.toLowerCase();
    list = list.filter(
      (f) =>
        f.familyKey.toLowerCase().includes(q) ||
        familyOwners(f).some((m) => m.toLowerCase().includes(q)) ||
        familyContributors(f).some((m) => m.toLowerCase().includes(q)) ||
        f.gameIds.some((id) => {
          const g = gameById[id];
          return (
            g &&
            (g.name.toLowerCase().includes(q) ||
              g.id.toLowerCase().includes(q) ||
              (g.versionLabel || '').toLowerCase().includes(q))
          );
        }),
    );
  }
  return list;
}

function filterGames(): Game[] {
  let list = [...site.games];
  if (state.status) list = list.filter((g) => g.status === state.status);
  if (state.person) list = list.filter((g) => gameInvolvesPerson(g, state.person!));
  if (state.genre) list = list.filter((g) => g.genre === state.genre);
  if (state.mechanic) list = list.filter((g) => g.mechanic === state.mechanic);
  if (state.buildType) list = list.filter((g) => g.buildTypes.includes(state.buildType!));
  if (state.family) list = list.filter((g) => g.familyKey === state.family);
  if (state.goodPotentialOnly) list = list.filter((g) => g.goodPotential);
  if (state.q && (state.view === 'search' || state.view === 'games')) {
    const q = state.q.toLowerCase();
    list = list.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.id.toLowerCase().includes(q) ||
        gameOwners(g).some((m) => m.toLowerCase().includes(q)) ||
        gameContributors(g).some((m) => m.toLowerCase().includes(q)) ||
        g.notes.toLowerCase().includes(q) ||
        g.pitch.toLowerCase().includes(q) ||
        (g.itchAccount || '').toLowerCase().includes(q) ||
        g.familyKey.toLowerCase().includes(q),
    );
  }
  return list;
}

function timelineEventsFiltered(): TimelineEvent[] {
  let ev = normalizeTimelineList(site.timelineEvents);
  if (state.from) ev = ev.filter((e) => e.date >= state.from!);
  if (state.to) ev = ev.filter((e) => e.date <= state.to!);
  if (state.date) ev = ev.filter((e) => e.date === state.date);
  const familyKeys = new Set(filterFamilies().map((f) => f.familyKey));
  if (
    state.status ||
    state.person ||
    state.genre ||
    state.mechanic ||
    state.buildType ||
    state.family ||
    state.goodPotentialOnly
  ) {
    ev = ev.filter((e) => (e.familyKey ? familyKeys.has(e.familyKey) : familyKeys.has(gameById[e.gameId]?.familyKey ?? '')));
  }
  if (state.family) {
    ev = ev.filter((e) => e.familyKey === state.family || gameById[e.gameId]?.familyKey === state.family);
  }
  return collapseTimelineEvents(filterExportNoiseWhenBetterExists(ev));
}

function timelineRow(e: TimelineEvent): string {
  const versions =
    e.versions && e.versions.length
      ? `<details class="timeline-versions"><summary class="small linkish">Versions (${e.versions.length})</summary><ul class="timeline-version-list">${e.versions
          .map(
            (v) =>
              `<li><button type="button" class="linkish" data-game="${v.id}">${esc(v.name)}</button> ${statusPill(v.status)}</li>`,
          )
          .join('')}</ul></details>`
      : '';
  const openTarget = e.familyKey
    ? `data-nav='${JSON.stringify({ view: 'families', family: e.familyKey })}'`
    : `data-game="${e.gameId}"`;
  const famGp =
    e.familyKey && site.families.find((f) => f.familyKey === e.familyKey)?.goodPotential;
  const showGp = Boolean(gameById[e.gameId]?.goodPotential || famGp);
  return `<div class="row-item timeline-row${e.familyKey ? ' timeline-family' : ''}">
    <time class="mono muted">${esc(e.date)}</time>
    <div class="timeline-main">
      <button type="button" class="linkish" ${openTarget}>${esc(e.gameName)}</button>
      ${e.status ? statusPill(e.status) : ''}
      ${goodPotentialBadge(showGp)}
      <span class="tag">${esc(e.type)}</span>
    </div>
    <p class="timeline-label muted small">${esc(e.label)}</p>
    ${versions}
  </div>`;
}

function applyThemeToDocument(): void {
  document.documentElement.dataset.theme = themeDark ? 'dark' : 'light';
  setAnimationTheme(themeDark);
}

function dataSourceBanner(): string {
  const meta = getDataMeta();
  if (meta.mode === 'live') {
    return `<span class="live-badge">Live from Sheet · updated ${meta.liveAgeSec ?? 0}s ago</span>`;
  }
  if (meta.error) {
    return `<span class="snapshot-badge">Showing snapshot — live feed unavailable</span>`;
  }
  return `<span class="snapshot-badge">Snapshot data</span>`;
}

function historyLabel(h: HistoryEvent): string {
  if (/Tracker last recorded Status/i.test(h.reason)) {
    return h.status ? `Status: ${h.status}` : 'Status update recorded';
  }
  if (/Tracker stage date or last update/i.test(h.reason)) {
    return h.status ? `Milestone · ${h.status}` : 'Stage milestone';
  }
  if (/First posted in the Voodoo/i.test(h.reason)) return 'First posted on Teams';
  if (/meeting/i.test(h.source) && h.status) return `Voodoo review → ${h.status}`;
  if (h.status) return `Status → ${h.status}`;
  return 'Activity recorded';
}

function statusPill(status: string): string {
  const c = statusColor(status, themeDark);
  return `<span class="pill" style="--pill:${c}">${esc(status)}</span>`;
}

function goodPotentialBadge(show: boolean): string {
  if (!show) return '';
  return `<span class="potential-badge" title="Team flagged good potential">★ Good potential</span>`;
}

function gameOwners(g: Game): string[] {
  return g.owners?.length ? g.owners : g.madeBy || [];
}

function gameContributors(g: Game): string[] {
  return g.contributors || [];
}

function familyOwners(f: Family): string[] {
  return f.owners?.length ? f.owners : f.madeBy || [];
}

function familyContributors(f: Family): string[] {
  return f.contributors || [];
}

function gameInvolvesPerson(g: Game, person: string): boolean {
  return gameOwners(g).includes(person) || gameContributors(g).includes(person);
}

function familyInvolvesPerson(f: Family, person: string): boolean {
  return familyOwners(f).includes(person) || familyContributors(f).includes(person);
}

/** Compact owner / contributor chips for cards and the game drawer. */
function personChipsHtml(
  owners: string[],
  contributors: string[],
  opts: { interactive?: boolean; compact?: boolean } = {},
): string {
  const interactive = opts.interactive !== false;
  const ownerChips = owners.map((name) => {
    const label = esc(name);
    const cls = 'person-chip owner';
    if (!interactive) return `<span class="${cls}" title="Owner">${label}</span>`;
    return `<button type="button" class="${cls}" title="Owner · view ${label}" data-nav='${JSON.stringify({ person: name, view: 'people' })}'>${label}</button>`;
  });
  const contribChips = contributors.map((name) => {
    const label = esc(name);
    const cls = 'person-chip contributor';
    if (!interactive) return `<span class="${cls}" title="Contributor">${label}</span>`;
    return `<button type="button" class="${cls}" title="Contributor · view ${label}" data-nav='${JSON.stringify({ person: name, view: 'people' })}'>${label}</button>`;
  });
  if (!ownerChips.length && !contribChips.length) return '';
  if (opts.compact) {
    return `<span class="person-chip-row">${ownerChips.join('')}${contribChips.join('')}</span>`;
  }
  const ownerBlock = ownerChips.length
    ? `<span class="person-chip-group"><span class="person-chip-label">Owners</span>${ownerChips.join('')}</span>`
    : '';
  const contribBlock = contribChips.length
    ? `<span class="person-chip-group"><span class="person-chip-label">Contributors</span>${contribChips.join('')}</span>`
    : '';
  return `<div class="person-chip-row">${ownerBlock}${contribBlock}</div>`;
}

function gameCard(g: Game, extraClass = ''): string {
  const green = g.status === 'Green Lit' ? ' green-lit-glow' : '';
  const days = g.daysInStatus != null ? `<span class="muted small"> · ${g.daysInStatus}d in status</span>` : '';
  return `<button type="button" class="game-card kanban-card${green} ${extraClass}" data-game="${g.id}" data-kanban-id="${g.id}">
    <div class="game-card-top">
      <span class="mono muted">${esc(g.id)}</span>
      ${statusPill(g.status)}
      ${goodPotentialBadge(Boolean(g.goodPotential))}
    </div>
    <strong>${esc(g.name)}</strong>
    <p class="muted small">${esc(g.pitch || g.genre)}</p>
    ${personChipsHtml(gameOwners(g), gameContributors(g), { interactive: false, compact: true })}${days}
  </button>`;
}

function familyCard(f: Family): string {
  const green = f.status === 'Green Lit' ? ' green-lit-glow' : '';
  const rep = gameById[f.representativeId];
  const badge =
    f.versionCount > 1
      ? `<button type="button" class="version-badge" data-nav='${JSON.stringify({ view: 'families', family: f.familyKey })}'>${f.versionCount} versions</button>`
      : '';
  const days = f.daysInStatus != null ? `<span class="muted small"> · ${f.daysInStatus}d in status</span>` : '';
  return `<div class="game-card kanban-card family-card${green}" role="button" tabindex="0" data-game="${f.representativeId}" data-kanban-id="${f.familyKey}">
    <div class="game-card-top">
      <span class="mono muted">${esc(rep?.id || f.representativeId)}</span>
      ${statusPill(f.status)}
      ${goodPotentialBadge(Boolean(f.goodPotential))}
      ${badge}
    </div>
    <strong>${esc(f.familyKey)}</strong>
    <p class="muted small">${esc(f.pitch || rep?.pitch || rep?.genre || '')}</p>
    ${personChipsHtml(familyOwners(f), familyContributors(f), { interactive: false, compact: true })}${days}
  </div>`;
}

function renderDashboard(): string {
  const total = gameFamilyCount();
  const green = site.statusCounts['Green Lit'] || 0;
  const goodPot = site.goodPotentialFamilyCount ?? site.families.filter((f) => f.goodPotential).length;
  const meetings = site.meetings.length;
  const recent = site.recentTimeline?.length
    ? normalizeTimelineList(site.recentTimeline)
    : normalizeTimelineList(site.timelineEvents).slice(0, 12);
  const dc = site.dateCoverage;
  return `<section class="panel">
    <h2>Dashboard</h2>
    <p class="lead">Office tracker for Voodoo mobile game prototypes — organized by dates, status, and review meetings.</p>
    <p class="small muted">Headline = <strong>version families</strong> (one per game line, final version wins). Sheet has <strong>${site.gameRowCount ?? site.games.length} rows</strong> (${site.families.length} family records in JSON). Live vs snapshot can differ by a row or two until the API matches.</p>
    <div class="stat-grid">
      <div class="stat"><span class="stat-n" data-count="${total}">${total}</span><span class="stat-l">Version families</span></div>
      <div class="stat"><span class="stat-n" data-count="${green}">${green}</span><span class="stat-l">Green Lit</span></div>
      <div class="stat"><span class="stat-n" data-count="${goodPot}">${goodPot}</span><span class="stat-l">Good potential</span></div>
      <div class="stat"><span class="stat-n" data-count="${meetings}">${meetings}</span><span class="stat-l">Review meetings</span></div>
    </div>
    ${activeFiltersHtml('dashboard')}
    <p class="toolbar" style="margin-top:0.75rem">
      <button type="button" class="btn secondary${state.goodPotentialOnly ? ' active' : ''}" data-nav='${JSON.stringify({ goodPotentialOnly: !state.goodPotentialOnly, view: state.view })}'>★ ${state.goodPotentialOnly ? 'Showing good potential only' : 'Filter: good potential only'}</button>
    </p>
    ${
      dc
        ? `<p class="small muted">Date coverage in data: <strong>${dc.withRealDate}</strong> families with a meaningful activity date, <strong>${dc.exportDateOnly}</strong> with only sheet-export metadata.</p>`
        : ''
    }
    <h3>Quick views</h3>
    <div class="chip-row">
      ${site.statuses
        .filter((s) => (site.statusCounts[s] || 0) > 0)
        .map(
          (s) =>
            `<button type="button" class="chip" data-nav='${JSON.stringify({ view: 'pipeline', status: s })}'>${esc(s)} (${site.statusCounts[s]})</button>`,
        )
        .join('')}
    </div>
    <h3>Recent timeline</h3>
    <div class="list-compact">
      ${recent.map((e) => timelineRow(e)).join('')}
    </div>
  </section>`;
}

function renderTimeline(): string {
  const ev = timelineEventsFiltered();
  const groups = new Map<string, TimelineEvent[]>();
  for (const e of ev) {
    const key = state.group === 'week' ? weekKey(e.date) : e.date;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  const keys = [...groups.keys()].sort((a, b) => b.localeCompare(a));
  return `<section class="panel">
    <h2>Date timeline</h2>
    <p class="muted">Jump to a date or filter a range — events group by ${state.group}.</p>
    <div class="filters-inline">
      <label>Jump to <input type="date" id="tl-date" value="${state.date || ''}" /></label>
      <label>From <input type="date" id="tl-from" value="${state.from || ''}" /></label>
      <label>To <input type="date" id="tl-to" value="${state.to || ''}" /></label>
      <label>Group
        <select id="tl-group">
          <option value="day" ${state.group === 'day' ? 'selected' : ''}>By day</option>
          <option value="week" ${state.group === 'week' ? 'selected' : ''}>By week</option>
        </select>
      </label>
      <button type="button" class="btn secondary" id="tl-clear">Clear dates</button>
    </div>
    ${activeFiltersHtml('timeline')}
    ${keys.length === 0 ? '<p class="muted">No events in this range.</p>' : ''}
    ${keys
      .map((k) => {
        const label = state.group === 'week' ? `Week of ${k}` : k;
        const items = groups.get(k)!;
        return `<div class="day-group"><h3>${esc(label)} <span class="muted">(${items.length})</span></h3>
      ${items.map((e) => timelineRow(e)).join('')}
    </div>`;
      })
      .join('')}
  </section>`;
}

function renderGames(): string {
  const q = state.q || '';
  const games = sortedGames(filterGames(), 'games');
  const sort = loadViewSort('games');
  return `<section class="panel games-panel">
    <h2>All games</h2>
    <p class="muted">Every sheet row in the feed (${site.gameRowCount ?? site.games.length} games) — search and filter like the rest of the site.</p>
    <input type="search" id="games-search" class="search-input" placeholder="Search ID, name, people, family…" autocomplete="off" spellcheck="false" value="${esc(q)}" />
    ${activeFiltersHtml('games')}
  <p class="toolbar">
    <span class="muted small">${games.length} shown of ${gameFeedTotal()}</span>
    <button type="button" class="btn secondary${state.goodPotentialOnly ? ' active' : ''}" data-nav='${JSON.stringify({ goodPotentialOnly: !state.goodPotentialOnly, view: 'games' })}'>★ Good potential only</button>
  </p>
    <div class="chip-row status-filter-row">
      <button type="button" class="chip${!state.status ? ' active' : ''}" data-nav='${JSON.stringify({ view: 'games', status: null })}'>All statuses</button>
      ${site.statuses
        .filter((s) => (site.statusCounts[s] || 0) > 0)
        .map(
          (s) =>
            `<button type="button" class="chip${state.status === s ? ' active' : ''}" data-nav='${JSON.stringify({ view: 'games', status: s })}'>${esc(s)}</button>`,
        )
        .join('')}
    </div>
    <div class="table-scroll">
    <table class="data-table games-table">
      <thead><tr>
        ${sortableTh('games', 'id', 'ID')}
        ${sortableTh('games', 'name', 'Name')}
        ${sortableTh('games', 'status', 'Status')}
        ${sortableTh('games', 'goodPotential', '★')}
        ${sortableTh('games', 'madeBy', 'Owners')}
        ${sortableTh('games', 'developer', 'Developer')}
        ${sortableTh('games', 'family', 'Family')}
        ${sortableTh('games', 'teamsFirstPosted', 'First posted')}
        ${sortableTh('games', 'statusUpdated', 'Status updated')}
      </tr></thead>
      <tbody>
      ${
        games.length === 0
          ? '<tr><td colspan="9" class="muted">No games match.</td></tr>'
          : games
              .map(
                (g) => `<tr class="games-row clickable" data-game="${g.id}" tabindex="0">
          <td class="mono">${esc(g.id)}</td>
          <td><button type="button" class="linkish" data-game="${g.id}">${esc(g.name)}</button></td>
          <td>${statusPill(g.status)}</td>
          <td>${g.goodPotential ? '<span class="gp-star" title="Good potential">★</span>' : ''}</td>
          <td class="small people-cell">${personChipsHtml(gameOwners(g), gameContributors(g), { interactive: false, compact: true })}</td>
          <td class="small">${esc(stripPrivateText(g.itchAccount || ''))}</td>
          <td class="small"><button type="button" class="linkish" data-nav='${JSON.stringify({ view: 'families', family: g.familyKey })}'>${esc(g.familyKey)}</button></td>
          <td class="mono small">${g.teamsFirstPosted ? esc(g.teamsFirstPosted.slice(0, 10)) : '—'}</td>
          <td class="mono small">${g.statusUpdated ? esc(g.statusUpdated.slice(0, 10)) : '—'}</td>
        </tr>`,
              )
              .join('')
      }
      </tbody>
    </table>
    </div>
    <p class="muted small">Sorted by ${esc(GAME_SORT_OPTIONS.find((o) => o.key === sort.key)?.label || sort.key)} (${sort.dir > 0 ? 'asc' : 'desc'}). Click a column header to re-sort.</p>
  </section>`;
}

function renderPipeline(): string {
  const fams = sortedFamilies(filterFamilies(), 'pipeline');
  const columns = site.statuses.map((s) => {
    const colFamilies = fams.filter((f) => f.status === s);
    const c = statusColor(s, themeDark);
    const active = state.status === s ? ' active' : '';
    return `<div class="kanban-col${active}" style="--col-accent:${c}">
      <button type="button" class="kanban-col-head" data-nav='${JSON.stringify({ view: 'pipeline', status: s })}'>
        ${statusPill(s)} <span class="muted">(${colFamilies.length})</span>
      </button>
      <div class="kanban-col-body">${colFamilies.map((f) => familyCard(f)).join('') || `<p class="empty-col muted small">${mascotSvg('mascot-mini')} Nothing here</p>`}</div>
    </div>`;
  });
  return `<section class="panel">
    <h2>Status pipeline</h2>
    <p class="muted">Kanban by status — click a column header to filter.</p>
    ${activeFiltersHtml('pipeline')}
    ${state.status ? `<p>Filter: ${statusPill(state.status)} <button type="button" class="linkish" data-nav='${JSON.stringify({ status: null })}'>Show all columns</button></p>` : ''}
    <p class="toolbar">${sortToolbarHtml('pipeline')}<button type="button" class="btn secondary${state.goodPotentialOnly ? ' active' : ''}" data-nav='${JSON.stringify({ goodPotentialOnly: !state.goodPotentialOnly, view: 'pipeline' })}'>★ Good potential only</button></p>
    <div class="kanban-board">${columns.join('')}</div>
  </section>`;
}

let meetingSummaryOpen = false;

function meetingsNewestFirst(): Meeting[] {
  return [...site.meetings].sort((a, b) => b.date.localeCompare(a.date));
}

function formatMeetingDate(date: string, opts: Intl.DateTimeFormatOptions): string {
  const d = new Date(date + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('en-GB', opts);
}

function cleanMeetingGameName(name: string): string {
  return name.replace(/\s*\(notes:.*\)\s*$/i, '').trim() || name;
}

function meetingGameAlias(name: string): string {
  const m = name.match(/\(notes:\s*(.*)\)\s*$/i);
  return m ? m[1].trim() : '';
}

function noStatusDecision(status: string): boolean {
  return /^No status decision/i.test(status);
}

function decisionGroup(status: string): string {
  return noStatusDecision(status) ? 'No status decision' : status;
}

function decisionLabel(status: string): string {
  if (!noStatusDecision(status)) return status;
  return /deferred/i.test(status) ? 'Review deferred' : 'No status decision';
}

function meetingDecisionPill(status: string, text?: string): string {
  const c = statusColor(status, themeDark);
  return '<span class="pill" style="--pill:' + c + '">' + esc(text ?? decisionLabel(status)) + '</span>';
}

function meetingOwnerNames(gameId: string): string[] {
  const g = gameById[gameId];
  if (!g) return [];
  return gameOwners(g).filter((n) => n && n !== 'Unknown');
}

function meetingGameButton(d: MeetingDecision): string {
  const name = esc(cleanMeetingGameName(d.game));
  if (!gameById[d.gameId]) return '<strong class="meetings-game-name">' + name + '</strong>';
  return '<button type="button" class="linkish meetings-game-name" data-game="' + esc(d.gameId) + '">' + name + '</button>';
}

function meetingListMeta(m: Meeting): string {
  const names: string[] = [];
  for (const d of m.decisions) {
    const label = gameById[d.gameId]?.familyKey || cleanMeetingGameName(d.game);
    if (!names.includes(label)) names.push(label);
  }
  const shown = names.slice(0, 3).join(', ');
  const extra = names.length > 3 ? '…' : '';
  const count = m.decisions.length + ' game' + (m.decisions.length === 1 ? '' : 's');
  return shown ? count + ' · ' + shown + extra : count;
}

function renderMeetingDecision(d: MeetingDecision): string {
  const g = gameById[d.gameId];
  const owners = meetingOwnerNames(d.gameId);
  const showCurrent = Boolean(g && g.status && g.status !== d.newStatus);
  const current = showCurrent ? '<div class="meetings-current">Current status: ' + esc(g!.status) + '</div>' : '';
  const changes = d.requiredChanges || [];
  const n = changes.length;
  const expandLabel = n === 0 ? 'Full feedback' : 'Full feedback and ' + n + ' required change' + (n === 1 ? '' : 's');
  const alias = meetingGameAlias(d.game);
  const recorded = noStatusDecision(d.newStatus)
    ? '<div class="meetings-alias">Recorded outcome: ' + esc(d.newStatus) + '</div>'
    : '';
  const aliasHtml = alias ? '<div class="meetings-alias">Also called in notes: ' + esc(alias) + '</div>' : '';
  const changesHtml = n
    ? '<h4 class="meetings-changes-title">Required changes</h4><ul class="meetings-changes">' +
      changes.map((c) => '<li>' + linkifyPrivateText(c) + '</li>').join('') +
      '</ul>'
    : '';
  return (
    '<article class="meetings-decision">' +
    '<div class="meetings-decision-main"><div>' +
    meetingGameButton(d) +
    current +
    (owners.length ? '<div class="meetings-owner">' + esc(owners.join(', ')) + '</div>' : '') +
    '</div><div class="meetings-decision-status">' +
    meetingDecisionPill(d.newStatus) +
    '</div></div>' +
    '<div class="meetings-decision-body">' +
    '<p class="meetings-feedback clamped">' +
    linkifyPrivateText(d.reason) +
    '</p>' +
    '<details class="meetings-more"><summary>' +
    esc(expandLabel) +
    '</summary><div class="meetings-detail-body">' +
    linkifyPrivateText(d.reason) +
    recorded +
    aliasHtml +
    changesHtml +
    '</div></details></div></article>'
  );
}

let meetingQuery = '';
let meetingGameFilter = '';
let meetingDecisionFilter = '';
let meetingPersonFilter = '';
let meetingFiltersOpen = false;

function meetingFiltersActive(): boolean {
  return Boolean(meetingQuery.trim() || meetingGameFilter || meetingDecisionFilter || meetingPersonFilter);
}

function meetingFamilyKey(d: MeetingDecision): string {
  return gameById[d.gameId]?.familyKey || cleanMeetingGameName(d.game);
}

function meetingPeople(gameId: string): string[] {
  const g = gameById[gameId];
  if (!g) return [];
  const names = [...gameOwners(g), ...gameContributors(g)];
  return names.filter((n) => n && n !== 'Unknown');
}

function meetingDecisionMatches(d: MeetingDecision): boolean {
  if (meetingGameFilter && meetingFamilyKey(d) !== meetingGameFilter) return false;
  if (meetingDecisionFilter && decisionGroup(d.newStatus) !== meetingDecisionFilter) return false;
  if (meetingPersonFilter && !meetingPeople(d.gameId).includes(meetingPersonFilter)) return false;
  const q = meetingQuery.trim().toLowerCase();
  if (!q) return true;
  const hay = [d.game, d.reason, ...(d.requiredChanges || []), ...meetingPeople(d.gameId), meetingFamilyKey(d)]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

function optionList(allLabel: string, values: string[], selected: string): string {
  const uniq = [...new Set(values)].sort((a, b) => a.localeCompare(b));
  return (
    '<option value="">' +
    esc(allLabel) +
    '</option>' +
    uniq
      .map((v) => '<option value="' + esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + esc(v) + '</option>')
      .join('')
  );
}

function renderMeetingFilters(meetings: Meeting[]): string {
  const decisions = meetings.flatMap((m) => m.decisions);
  const activeCount = [meetingGameFilter, meetingDecisionFilter, meetingPersonFilter].filter(Boolean).length;
  return (
    '<div class="meetings-filters' +
    (meetingFiltersOpen ? ' open' : '') +
    '" id="meetings-filters">' +
    '<label class="meetings-search-label">Search all meetings<input id="meetings-q" type="search" placeholder="Search all meetings" value="' +
    esc(meetingQuery) +
    '" autocomplete="off" spellcheck="false"></label>' +
    '<button type="button" class="btn secondary meetings-filter-toggle" id="meetings-filter-toggle" aria-expanded="' +
    (meetingFiltersOpen ? 'true' : 'false') +
    '">' +
    (activeCount ? 'Filters (' + activeCount + ')' : 'Filters') +
    '</button>' +
    '<label>Game<select id="meetings-game">' +
    optionList('All games', decisions.map(meetingFamilyKey), meetingGameFilter) +
    '</select></label>' +
    '<label>Decision<select id="meetings-decision">' +
    optionList('All decisions', decisions.map((d) => decisionGroup(d.newStatus)), meetingDecisionFilter) +
    '</select></label>' +
    '<label>Team member<select id="meetings-person">' +
    optionList('All team members', decisions.flatMap((d) => meetingPeople(d.gameId)), meetingPersonFilter) +
    '</select></label>' +
    '</div>'
  );
}

function clearMeetingFilters(): void {
  meetingQuery = '';
  meetingGameFilter = '';
  meetingDecisionFilter = '';
  meetingPersonFilter = '';
}

function renderFilteredMeetings(meetings: Meeting[]): string {
  const groups = meetings
    .map((m) => {
      const ds = m.decisions.filter(meetingDecisionMatches);
      if (!ds.length) return '';
      return (
        '<div class="meetings-result-date"><h3>' +
        esc(formatMeetingDate(m.date, { day: 'numeric', month: 'long', year: 'numeric' })) +
        '</h3><button type="button" class="linkish" data-meeting-date="' +
        esc(m.date) +
        '">Open meeting →</button></div>' +
        ds.map(renderMeetingDecision).join('')
      );
    })
    .join('');
  const count = meetings.reduce((n, m) => n + m.decisions.filter(meetingDecisionMatches).length, 0);
  const heading = meetingGameFilter || meetingPersonFilter || meetingDecisionFilter || 'Search results';
  const body = count
    ? groups
    : '<div class="meetings-empty-inline"><h3>No decisions match these filters</h3><p class="muted">Try another game or search term.</p><button type="button" class="btn secondary" id="meetings-clear-empty">Clear filters</button></div>';
  return (
    '<div class="meetings-filter-context"><span>' +
    count +
    ' result' +
    (count === 1 ? '' : 's') +
    ' across all meetings, newest first</span><button type="button" class="linkish" id="meetings-clear">Clear filters</button></div>' +
    '<div class="meetings-layout">' +
    renderMeetingArchive(meetings, null) +
    '<article class="panel meetings-detail meetings-results">' +
    '<div class="meetings-detail-head"><div><div class="meetings-eyebrow">Filtered results</div>' +
    '<h3 class="meetings-detail-title">' +
    esc(heading) +
    '</h3></div><span class="muted">' +
    count +
    ' decision' +
    (count === 1 ? '' : 's') +
    '</span></div>' +
    body +
    '</article></div>'
  );
}


function renderMeetingArchive(meetings: Meeting[], selected: string | null): string {
  let month = '';
  const list = meetings
    .map((m, i) => {
      const mo = formatMeetingDate(m.date, { month: 'long', year: 'numeric' });
      let head = '';
      if (mo !== month) {
        head = '<div class="meetings-month">' + esc(mo) + '</div>';
        month = mo;
      }
      const active = selected != null && m.date === selected;
      return (
        head +
        '<button type="button" class="meetings-item' +
        (active ? ' active' : '') +
        '" data-meeting-date="' +
        esc(m.date) +
        '"' +
        (active ? ' aria-current="true"' : '') +
        '><span class="meetings-item-date">' +
        esc(formatMeetingDate(m.date, { weekday: 'short', day: 'numeric', month: 'short' })) +
        (i === 0 ? '<span class="meetings-latest">Latest</span>' : '') +
        '</span><span class="meetings-item-meta">' +
        esc(meetingListMeta(m)) +
        '</span></button>'
      );
    })
    .join('');
  return (
    '<aside class="panel meetings-archive" aria-label="Meeting history">' +
    '<h3>Meeting history</h3><p class="meetings-order muted">Newest first</p>' +
    list +
    '</aside>'
  );
}

function renderMeetings(): string {
  const meetings = meetingsNewestFirst();
  if (!meetings.length) {
    return (
      '<section class="meetings-page">' +
      '<header class="meetings-pagehead"><h2>Meetings</h2>' +
      '<p class="muted">See what Voodoo decided and what each game needs next.</p></header>' +
      '<div class="panel meetings-empty"><h3>No meetings yet</h3>' +
      '<p class="muted">Review meetings will appear here once they are added.</p></div></section>'
    );
  }

  const newest = meetings[0].date;
  const requested = state.meeting;
  const meeting = (requested && meetings.find((m) => m.date === requested)) || meetings[0];
  const isLatest = meeting.date === newest;

  const options = meetings
    .map(
      (m, i) =>
        '<option value="' +
        esc(m.date) +
        '"' +
        (m.date === meeting.date ? ' selected' : '') +
        '>' +
        esc(formatMeetingDate(m.date, { day: 'numeric', month: 'long', year: 'numeric' })) +
        (i === 0 ? ' — Latest' : '') +
        '</option>',
    )
    .join('');

  const counts = new Map<string, number>();
  for (const d of meeting.decisions) {
    const k = decisionGroup(d.newStatus);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const countHtml = [...counts.entries()].map(([k, v]) => meetingDecisionPill(k, v + ' ' + k)).join('');

  const notes =
    meeting.docUrl && isPublicHttpUrl(meeting.docUrl)
      ? '<a class="meetings-notes" href="' +
        esc(meeting.docUrl) +
        '" target="_blank" rel="noopener noreferrer">Original meeting notes ↗</a>'
      : '';

  const summary = meeting.summary || '';
  const longSummary = summary.length > 180;
  const summaryHtml = summary
    ? '<p class="meetings-summary' +
      (longSummary && !meetingSummaryOpen ? ' clamped' : '') +
      '">' +
      linkifyPrivateText(summary) +
      '</p>' +
      (longSummary
        ? '<button type="button" class="linkish meetings-summary-toggle" id="meetings-summary-toggle">' +
          (meetingSummaryOpen ? 'Show less' : 'Read full summary') +
          '</button>'
        : '')
    : '';

  const decisionsHtml = meeting.decisions.length
    ? meeting.decisions.map(renderMeetingDecision).join('')
    : '<div class="meetings-empty-inline"><h3>No game decisions</h3><p class="muted">No game decisions were recorded for this meeting.</p></div>';

  if (meetingFiltersActive()) {
    return (
      '<section class="meetings-page">' +
      '<header class="meetings-pagehead"><h2>Meetings</h2>' +
      '<p class="muted">See what Voodoo decided and what each game needs next.</p></header>' +
      renderMeetingFilters(meetings) +
      renderFilteredMeetings(meetings) +
      '</section>'
    );
  }

  return (
    '<section class="meetings-page">' +
    '<header class="meetings-pagehead"><h2>Meetings</h2>' +
    '<p class="muted">See what Voodoo decided and what each game needs next.</p></header>' +
    renderMeetingFilters(meetings) +
    '<div class="meetings-layout">' +
    renderMeetingArchive(meetings, meeting.date) +
    '<article class="panel meetings-detail">' +
    '<div class="meetings-mobile-select"><label for="meetings-select">Meeting</label>' +
    '<select id="meetings-select">' +
    options +
    '</select></div>' +
    '<header class="meetings-detail-head"><div>' +
    '<div class="meetings-eyebrow">Voodoo review' +
    (isLatest ? ' · Latest meeting' : '') +
    '</div>' +
    '<h3 class="meetings-detail-title">' +
    esc(formatMeetingDate(meeting.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) +
    '</h3></div>' +
    notes +
    '</header>' +
    summaryHtml +
    (countHtml ? '<div class="meetings-counts">' + countHtml + '</div>' : '') +
    '<div class="meetings-decisions">' +
    decisionsHtml +
    '</div></article></div></section>'
  );
}

function renderFamilies(): string {
  const ctx = familyViewCtx();
  const famList = sortedFamilies(filterFamilies(), 'families');
  const multi = famList.filter((f) => f.versionCount > 1);
  const standalone = famList.filter((f) => f.versionCount <= 1);
  const selected = state.family ? site.families.find((f) => f.familyKey === state.family) : null;
  const makers = [...site.people]
    .filter((p) => (p.familyKeys?.length ?? p.gameIds.length) > 0)
    .sort((a, b) => (b.familyKeys?.length ?? b.gameIds.length) - (a.familyKeys?.length ?? a.gameIds.length))
    .slice(0, 28);
  const q = state.q || '';
  const card = (f: Family) =>
    renderFamilyOverviewCard(f, gameById, ctx, {
      compact: f.versionCount <= 1,
      active: state.family === f.familyKey,
    });
  return `<section class="panel families-panel">
    <h2>Version families</h2>
    <p class="muted">One card per game line — open a family for the version graph (Previous/Next links).</p>
    <input type="search" id="families-search" class="search-input" placeholder="Search family, version, maker, ID…" autocomplete="off" spellcheck="false" value="${esc(q)}" />
    ${activeFiltersHtml('families')}
    <p class="toolbar">
      <span class="muted small">${famList.length} shown of ${site.families.length}</span>
      ${sortToolbarHtml('families')}
      <button type="button" class="btn secondary${state.goodPotentialOnly ? ' active' : ''}" data-nav='${JSON.stringify({ goodPotentialOnly: !state.goodPotentialOnly, view: 'families' })}'>★ Good potential only</button>
    </p>
    <div class="chip-row status-filter-row">
      <button type="button" class="chip${!state.status ? ' active' : ''}" data-nav='${JSON.stringify({ view: 'families', status: null })}'>All statuses</button>
      ${site.statuses
        .filter((s) => (site.statusCounts[s] || 0) > 0)
        .map(
          (s) =>
            `<button type="button" class="chip${state.status === s ? ' active' : ''}" data-nav='${JSON.stringify({ view: 'families', status: s })}'>${esc(s)}</button>`,
        )
        .join('')}
    </div>
    <div class="chip-row maker-filter-row">
      <button type="button" class="chip${!state.person ? ' active' : ''}" data-nav='${JSON.stringify({ view: 'families', person: null })}'>All people</button>
      ${makers
        .map(
          (p) =>
            `<button type="button" class="chip${state.person === p.name ? ' active' : ''}" data-nav='${JSON.stringify({ view: 'families', person: p.name })}'>${esc(p.name)}</button>`,
        )
        .join('')}
    </div>
    ${selected ? renderFamilyDetail(selected, gameById, ctx) : ''}
    ${
      multi.length
        ? `<h3 class="families-section-title">Multi-version families <span class="muted">(${multi.length})</span></h3>
    <div class="family-overview-grid">${multi.map(card).join('')}</div>`
        : '<p class="muted">No multi-version families match these filters.</p>'
    }
    ${
      standalone.length
        ? `<h3 class="families-section-title">Standalone games <span class="muted">(${standalone.length})</span></h3>
    <div class="family-overview-grid family-overview-grid-standalone">${standalone.map(card).join('')}</div>`
        : ''
    }
  </section>`;
}

const RING_R = 42;
const RING_C = 2 * Math.PI * RING_R;
const RING_GAP = 3;

/** Statuses with count > 0, in the site's status order (unknown statuses last). */
function personStatuses(p: PersonStats): [string, number][] {
  const order = [...site.statuses, ...Object.keys(p.statusCounts).filter((s) => !site.statuses.includes(s))];
  return order.filter((s) => (p.statusCounts[s] || 0) > 0).map((s) => [s, p.statusCounts[s]] as [string, number]);
}

/** Ring split into status-colored segments, clockwise from the top, with small gaps. */
function personRingSvg(p: PersonStats, parts: [string, number][]): string {
  const total = parts.reduce((n, [, c]) => n + c, 0);
  const label = parts.map(([s, c]) => `${c} ${s}`).join(', ');
  let offset = 0;
  const arcs = parts
    .map(([s, c]) => {
      const share = (c / total) * RING_C;
      const gap = parts.length > 1 ? RING_GAP : 0;
      const len = Math.max(share - gap, 0.5);
      const arc = `<circle class="hit-seg" cx="50" cy="50" r="${RING_R}" fill="none" stroke="${statusColor(s, themeDark)}" stroke-width="8" stroke-dasharray="${len.toFixed(2)} ${(RING_C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 50 50)"><title>${esc(s)}: ${c}</title></circle>`;
      offset += share;
      return arc;
    })
    .join('');
  return `<svg class="hit-svg" viewBox="0 0 100 100" width="96" height="96" role="img" aria-label="${esc(`${p.name}: ${label || 'no families'}`)}">
                <circle cx="50" cy="50" r="${RING_R}" fill="none" stroke="var(--border)" stroke-width="8"/>${arcs}
              </svg>`;
}

function personOwnedCount(p: PersonStats): number {
  return p.ownedFamilyKeys?.length ?? p.familyKeys?.length ?? 0;
}

function personContributedCount(p: PersonStats): number {
  return p.contributedFamilyKeys?.length ?? 0;
}

function renderPeople(): string {
  const sel = state.person ? site.people.find((p) => p.name === state.person) : null;
  // Alphabetical by name, A-Z, case-insensitive.
  const people = [...site.people].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return `<section class="panel">
    <h2>Teammates</h2>
    <p class="muted small">Ring = owned families by status. Contributor credits are listed separately under each person.</p>
    ${activeFiltersHtml('people')}
    <div class="people-grid">
      ${people
        .map((p) => {
          const active = state.person === p.name;
          const parts = personStatuses(p);
          const owned = personOwnedCount(p);
          const contributed = personContributedCount(p);
          return `<div class="person-flip${active ? ' active' : ''}" data-nav-person='${esc(p.name)}'>
          <div class="person-flip-inner">
            <button type="button" class="person-face front" data-nav='${JSON.stringify({ person: p.name, view: 'people' })}'>
              <span class="hit-wrap">
              ${personRingSvg(p, parts)}
              <span class="hit-center" title="Owned game families">${owned}</span>
              </span>
              <strong>${esc(p.name)}</strong>
              <span class="muted small">${p.greenLit} of ${p.submitted} submitted</span>
              <span class="person-role-counts"><span class="person-chip owner static" title="Owned families">${owned} owned</span>${contributed ? `<span class="person-chip contributor static" title="Contributed families">${contributed} contrib</span>` : ''}</span>
              <span class="person-legend">${parts.map(([s, c]) => `<span class="legend-item"><i style="background:${statusColor(s, themeDark)}"></i>${esc(s)} ${c}</span>`).join('')}</span>
            </button>
            <div class="person-face back">
              <strong>${esc(p.name)}</strong>
              <span class="small">${owned} owned · ${contributed} contributed · ${p.greenLit} green</span>
              <button type="button" class="linkish" data-nav='${JSON.stringify({ person: p.name, view: 'people' })}'>View games</button>
            </div>
          </div>
        </div>`;
        })
        .join('')}
    </div>
    ${
      sel
        ? (() => {
            const ownedFamilies = sortedFamilies(
              site.families.filter((f) => familyOwners(f).includes(sel.name)),
              'people',
            );
            const contributedFamilies = sortedFamilies(
              site.families.filter(
                (f) => familyContributors(f).includes(sel.name) && !familyOwners(f).includes(sel.name),
              ),
              'people',
            );
            return `<h3>${esc(sel.name)}</h3>
    <div class="chip-row">${site.statuses.map((s) => (sel.statusCounts[s] ? `<span class="chip static">${esc(s)}: ${sel.statusCounts[s]}</span>` : '')).join('')}</div>
    ${sortToolbarHtml('people')}
    <h4 class="people-section-title">Owned <span class="muted">(${ownedFamilies.length})</span></h4>
    <div class="card-grid">${ownedFamilies.length ? ownedFamilies.map((f) => familyCard(f)).join('') : '<p class="muted small">No owned families.</p>'}</div>
    <h4 class="people-section-title">Contributed <span class="muted">(${contributedFamilies.length})</span></h4>
    <div class="card-grid">${contributedFamilies.length ? contributedFamilies.map((f) => familyCard(f)).join('') : '<p class="muted small">No contributor credits.</p>'}</div>`;
          })()
        : ''
    }
  </section>`;
}

function renderFilters(): string {
  return `<section class="panel">
    <h2>Genre &amp; mechanic filters</h2>
    <p class="muted">Tags from the sheet; overrides live in <code>data/tags.json</code>. Derived tags are marked.</p>
    ${activeFiltersHtml('filters')}
    <h3>Genre</h3>
    <div class="chip-row">${site.genres.map((g) => `<button type="button" class="chip${state.genre === g ? ' active' : ''}" data-nav='${JSON.stringify({ genre: g, view: 'filters' })}'>${esc(g)}</button>`).join('')}</div>
    <h3>Mechanic</h3>
    <div class="chip-row">${site.mechanics.map((m) => `<button type="button" class="chip${state.mechanic === m ? ' active' : ''}" data-nav='${JSON.stringify({ mechanic: m, view: 'filters' })}'>${esc(m)}</button>`).join('')}</div>
    ${state.genre || state.mechanic ? `${sortToolbarHtml('filters')}<div class="card-grid">${sortedGames(filterGames(), 'filters').map(gameCard).join('')}</div>` : '<p class="muted">Select a tag to filter.</p>'}
  </section>`;
}

function renderThemes(): string {
  const filtered = state.theme
    ? site.reasonThemes.filter((t) => t.label === state.theme)
    : site.reasonThemes;
  return `<section class="panel">
    <h2>Reason themes</h2>
    <p class="muted">Grouped from Voodoo review meeting feedback.</p>
    ${activeFiltersHtml('themes')}
    <div class="chip-row">${site.reasonThemes.map((t) => `<button type="button" class="chip${state.theme === t.label ? ' active' : ''}" data-nav='${JSON.stringify({ theme: t.label, view: 'themes' })}'>${esc(t.label)} (${t.count})</button>`).join('')}</div>
    <ul class="theme-list">${filtered.map((t) => `<li><strong>${esc(t.label)}</strong> — ${t.count} mentions <span class="muted">e.g. ${t.examples.map(esc).join(', ')}</span></li>`).join('')}</ul>
  </section>`;
}

function renderDays(): string {
  const games = sortedGames([...site.games], 'days');
  return `<section class="panel">
    <h2>Days in current status</h2>
    <p class="muted">From <code>game_history.json</code> — days since the last status change (as of site build).</p>
    <table class="data-table"><thead><tr>${sortableTh('days', 'name', 'Game')}${sortableTh('days', 'status', 'Status')}${sortableTh('days', 'statusUpdated', 'Since')}${sortableTh('days', 'daysInStatus', 'Days')}</tr></thead><tbody>
    ${games
      .map(
        (g) => `<tr>
      <td><button type="button" class="linkish" data-game="${g.id}">${esc(g.name)}</button></td>
      <td>${statusPill(g.status)}</td>
      <td class="mono">${g.statusSince ? esc(g.statusSince) : '—'}</td>
      <td class="mono">${g.daysInStatus != null ? g.daysInStatus : '—'}</td>
    </tr>`,
      )
      .join('')}
    </tbody></table>
  </section>`;
}

function renderBuilds(): string {
  return `<section class="panel">
    <h2>Build types</h2>
    <p class="muted">Derived from itch, Drive APK, web, and repo links.</p>
    ${activeFiltersHtml('builds')}
    <div class="chip-row">${site.buildTypes.map((b) => `<button type="button" class="chip${state.buildType === b ? ' active' : ''}" data-nav='${JSON.stringify({ buildType: b, view: 'builds' })}'>${esc(b)}</button>`).join('')}</div>
    ${state.buildType ? `${sortToolbarHtml('builds')}<div class="card-grid">${sortedGames(filterGames(), 'builds').map(gameCard).join('')}</div>` : ''}
  </section>`;
}

function renderSearchResultsHtml(q: string): string {
  const savedQ = state.q;
  state.q = q;
  const games = filterGames();
  const people = site.people.filter((p) => q && p.name.toLowerCase().includes(q.toLowerCase()));
  const meetingHits = site.meetings.flatMap((m) =>
    m.decisions
      .filter((d) => q && (d.reason.toLowerCase().includes(q.toLowerCase()) || d.game.toLowerCase().includes(q.toLowerCase())))
      .map((d) => ({ m, d })),
  );
  const linkHits =
    q &&
    site.links.filter(
      (l) =>
        (l.url && l.url.toLowerCase().includes(q.toLowerCase())) ||
        l.label.toLowerCase().includes(q.toLowerCase()) ||
        l.gameName.toLowerCase().includes(q.toLowerCase()),
    );
  state.q = savedQ;
  if (!q) return '<p class="muted">Type to search games, people, links, and meeting notes.</p>';
  const ordered = sortGameList(games, loadViewSort('search'), site.statuses, versionCountByFamily);
  return `${`<h3>Games (${games.length})</h3>${sortToolbarHtml('search')}<div class="card-grid">${ordered.slice(0, 48).map(gameCard).join('')}</div>`}
    ${people.length ? `<h3>People</h3><div class="chip-row">${people.map((p) => `<button type="button" class="chip" data-nav='${JSON.stringify({ person: p.name, view: 'people' })}'>${esc(p.name)}</button>`).join('')}</div>` : ''}
    ${meetingHits.length ? `<h3>Meeting notes</h3><ul>${meetingHits.slice(0, 10).map(({ m, d }) => `<li class="reason"><button type="button" class="linkish" data-nav='${JSON.stringify({ view: 'meetings', meeting: m.date, gameId: null })}'>${esc(m.date)}</button> — <button type="button" class="linkish" data-game="${d.gameId}">${esc(d.game)}</button>: ${esc(d.reason)}</li>`).join('')}</ul>` : ''}
    ${linkHits && linkHits.length ? `<h3>Links</h3><ul>${linkHits.slice(0, 12).map((l) => `<li>${l.gameId ? `<button type="button" class="linkish" data-game="${l.gameId}">${esc(l.gameName)}</button>` : esc(l.label)} ${l.url ? `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.url)}</a>` : ''}</li>`).join('')}</ul>` : ''}`;
}

function renderSearch(): string {
  const q = state.q;
  return `<section class="panel">
    <h2>Search</h2>
    <p class="muted">Press <kbd>/</kbd> or <kbd>Ctrl+K</kbd> anywhere. <span id="search-query-label">Query: <strong>${esc(q || '(empty)')}</strong></span></p>
    <input type="search" id="global-search" class="search-input" placeholder="Games, people, links, meeting notes…" autocomplete="off" spellcheck="false" />
    ${activeFiltersHtml('search')}
    <div id="search-results">${renderSearchResultsHtml(q)}</div>
  </section>`;
}

function updateSearchResultsOnly(): void {
  const label = document.getElementById('search-query-label');
  if (label) {
    label.innerHTML = `Query: <strong>${esc(state.q || '(empty)')}</strong>`;
  }
  const results = document.getElementById('search-results');
  if (results) {
    results.innerHTML = renderSearchResultsHtml(state.q);
    bindInteractive(results);
    bindSortControls(results);
  }
}

function setupGamesSearch(): void {
  const input = document.getElementById('games-search') as HTMLInputElement | null;
  if (!input) return;
  if (document.activeElement !== input) {
    input.value = state.q || '';
  }
  if (input.dataset.vgtSearchBound === '1') return;
  input.dataset.vgtSearchBound = '1';
  input.addEventListener('input', () => {
    clearTimeout(gamesSearchDebounceTimer);
    gamesSearchDebounceTimer = setTimeout(() => {
      state = navigate({ q: input.value, view: 'games' }, state);
      render();
    }, 150);
  });
}

function setupFamiliesSearch(): void {
  const input = document.getElementById('families-search') as HTMLInputElement | null;
  if (!input) return;
  if (document.activeElement !== input) {
    input.value = state.q || '';
  }
  if (input.dataset.vgtSearchBound === '1') return;
  input.dataset.vgtSearchBound = '1';
  input.addEventListener('input', () => {
    clearTimeout(familiesSearchDebounceTimer);
    familiesSearchDebounceTimer = setTimeout(() => {
      state = navigate({ q: input.value, view: 'families' }, state);
      render();
    }, 150);
  });
}

function bindSortControls(root: ParentNode = document): void {
  root.querySelectorAll<HTMLSelectElement>('.vgt-sort-select').forEach((el) => {
    if (el.dataset.vgtSortBound === '1') return;
    el.dataset.vgtSortBound = '1';
    el.addEventListener('change', () => {
      const view = el.dataset.sortView || 'games';
      const key = el.value as GameSortKey;
      saveViewSort(view, { key, dir: loadViewSort(view).dir });
      render();
    });
  });
  root.querySelectorAll<HTMLButtonElement>('.vgt-sort-dir').forEach((el) => {
    if (el.dataset.vgtSortBound === '1') return;
    el.dataset.vgtSortBound = '1';
    el.addEventListener('click', () => {
      const view = el.dataset.sortView || 'games';
      const cur = loadViewSort(view);
      saveViewSort(view, { key: cur.key, dir: cur.dir > 0 ? -1 : 1 });
      render();
    });
  });
  root.querySelectorAll<HTMLButtonElement>('[data-sort-key]').forEach((el) => {
    if (el.dataset.vgtSortBound === '1') return;
    el.dataset.vgtSortBound = '1';
    el.addEventListener('click', () => {
      const view = el.dataset.sortView || 'games';
      const key = el.dataset.sortKey as GameSortKey;
      toggleSort(view, key);
      render();
    });
  });
}

function setupSearchInput(): void {
  const input = document.getElementById('global-search') as HTMLInputElement | null;
  if (!input) return;
  if (document.activeElement !== input) {
    input.value = state.q || '';
  }
  if (input.dataset.vgtSearchBound === '1') return;
  input.dataset.vgtSearchBound = '1';
  input.addEventListener('input', () => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      state = navigate({ q: input.value, view: 'search' }, state);
      updateSearchResultsOnly();
    }, 150);
  });
}

function renderDrawer(): string {
  if (!state.gameId) return '';
  const g = site.games.find((x) => x.id === state.gameId);
  if (!g) return '';
  const family = site.families.find((f) => f.familyKey === g.familyKey);
  const meetingDecs = site.meetings.flatMap((m) =>
    m.decisions.filter((d) => d.gameId === g.id).map((d) => ({ m, d })),
  );
  const itchHtml = itchProfileLinks(g.itchAccount);
  const primaryLines = g.primaryUrls
    .filter((u) => isPublicHttpUrl(u))
    .map((u) => `<li>${publicLinkAnchor(u, 'itch.io / build')}</li>`)
    .join('');
  return `<aside class="drawer open" role="dialog" aria-label="Game detail" aria-modal="true">
    <button type="button" class="drawer-backdrop" id="drawer-backdrop" aria-label="Close overlay"></button>
    <div class="drawer-inner">
      <header class="drawer-head">
        <div><span class="mono muted">${esc(g.id)}</span><h2>${esc(g.name)}</h2>${statusPill(g.status)} ${goodPotentialBadge(Boolean(g.goodPotential))}</div>
        <button type="button" class="icon-btn" id="drawer-close" aria-label="Close">×</button>
      </header>
      ${g.pitch ? `<p>${linkifyPrivateText(g.pitch)}</p>` : ''}
      ${g.description ? `<p class="muted small rich-text">${linkifyPrivateText(g.description)}</p>` : ''}
      ${personChipsHtml(gameOwners(g), gameContributors(g), { interactive: true })}
      ${itchHtml ? `<p><strong>Developer / itch</strong> ${itchHtml}</p>` : ''}
      ${g.teamsPostedBy ? `<p><strong>Posted by</strong> ${esc(stripPrivateText(g.teamsPostedBy))}</p>` : ''}
      <p class="small">${g.teamsFirstPosted ? `<strong>First posted</strong> ${esc(g.teamsFirstPosted.slice(0, 16))}` : ''}
        ${g.statusUpdated ? `${g.teamsFirstPosted ? ' · ' : ''}<strong>Status updated</strong> ${esc(g.statusUpdated.slice(0, 16))}` : ''}
        ${g.stageDate ? ` · <strong>Stage date</strong> ${esc(g.stageDate.slice(0, 16))}` : ''}</p>
      <p><strong>Family</strong> <button type="button" class="linkish" data-nav='${JSON.stringify({ view: 'families', family: g.familyKey })}'>${esc(g.familyKey)}</button> <span class="muted">(${versionCountByFamily[g.familyKey] ?? family?.versionCount ?? 1} version${(versionCountByFamily[g.familyKey] ?? 1) > 1 ? 's' : ''})</span></p>
      ${versionLinkList(g.previousVersionIds, 'Previous versions')}
      ${versionLinkList(g.nextVersionIds, 'Next versions')}
      <p><strong>Genre</strong> ${esc(g.genre)} ${g.genreDerived ? '<span class="tag">derived</span>' : ''} · <strong>Mechanic</strong> ${esc(g.mechanic)} ${g.mechanicDerived ? '<span class="tag">derived</span>' : ''}</p>
      ${g.daysInStatus != null ? `<p><strong>Days in status</strong> ${g.daysInStatus} (since ${esc(g.statusSince || '')})</p>` : ''}
      ${g.testNotes ? `<h3>Test / KPI notes</h3><p class="small rich-text">${linkifyPrivateText(g.testNotes)}</p>` : ''}
      ${g.nextStep ? `<h3>Next step</h3><p class="small rich-text">${linkifyPrivateText(g.nextStep)}</p>` : ''}
      <h3>Links</h3>
      <ul class="link-list">
        ${primaryLines}
        ${g.links
          .map((l) =>
            l.url && isPublicHttpUrl(l.url)
              ? `<li><span class="tag">${esc(l.buildType || 'Link')}</span> ${publicLinkAnchor(l.url, l.label)}</li>`
              : l.label
                ? `<li><span class="muted">${esc(stripPrivateText(l.label))}</span></li>`
                : '',
          )
          .join('')}
        ${g.otherUrls.filter(isPublicHttpUrl).map((u) => `<li>${publicLinkAnchor(u)}</li>`).join('')}
        ${g.repoPath ? `<li><span class="tag">Repo / folder</span> <span class="rich-text">${linkifyPrivateText(g.repoPath)}</span></li>` : ''}
      </ul>
      <h3>History</h3>
      <ol class="history">${g.history.map((h) => `<li><time>${esc(h.date)}</time> ${h.status ? statusPill(h.status) : ''} <span class="small">${esc(historyLabel(h))}</span></li>`).join('')}</ol>
      ${meetingDecs.length ? `<h3>Meeting decisions</h3>${meetingDecs.map(({ m, d }) => `<div class="row-item"><button type="button" class="linkish" data-nav='${JSON.stringify({ view: 'meetings', meeting: m.date, gameId: null })}'>${esc(m.date)}</button> ${statusPill(d.newStatus)}<p class="small rich-text">${linkifyPrivateText(d.reason)}</p></div>`).join('')}` : ''}
      ${family && family.gameIds.length > 1 ? `<h3>Family versions</h3>${family.statuses.map((s) => `<div class="family-step-inline"><span class="version-tag">${esc(s.versionLabel || '')}</span><button type="button" class="linkish" data-game="${s.id}">${esc(s.name)}</button> ${statusPill(s.status)}</div>`).join('')}` : ''}
      ${g.notes ? `<h3>Notes</h3><p class="small notes rich-text">${linkifyPrivateText(g.notes)}</p>` : ''}
    </div>
  </aside>`;
}

const NAV: { id: AppState['view']; label: string }[] = [
  { id: 'dashboard', label: 'Home' },
  { id: 'games', label: 'Games' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'meetings', label: 'Meetings' },
  { id: 'families', label: 'Families' },
  { id: 'people', label: 'Team' },
  { id: 'filters', label: 'Tags' },
  { id: 'themes', label: 'Themes' },
  { id: 'days', label: 'Days' },
  { id: 'builds', label: 'Builds' },
  { id: 'search', label: 'Search' },
];

function renderMain(): string {
  try {
    return renderMainInner();
  } catch (err) {
    console.error('View render failed:', state.view, err);
    return `<section class="panel error-panel" role="alert">
      <h2>Could not render this view</h2>
      <p class="muted">Navigation and other parts of the app should still work. Try another tab or refresh the page.</p>
      <p class="small mono">${esc(err instanceof Error ? err.message : String(err))}</p>
    </section>`;
  }
}

function renderMainInner(): string {
  let body = '';
  switch (state.view) {
    case 'dashboard':
      body = renderDashboard();
      break;
    case 'games':
      body = renderGames();
      break;
    case 'timeline':
      body = renderTimeline();
      break;
    case 'pipeline':
      body = renderPipeline();
      break;
    case 'meetings':
      body = renderMeetings();
      break;
    case 'families':
      body = renderFamilies();
      break;
    case 'people':
      body = renderPeople();
      break;
    case 'filters':
      body = renderFilters();
      break;
    case 'themes':
      body = renderThemes();
      break;
    case 'days':
      body = renderDays();
      break;
    case 'builds':
      body = renderBuilds();
      break;
    case 'search':
      body = renderSearch();
      break;
  }
  return body;
}

export function render(): void {
  applyThemeToDocument();
  const root = document.getElementById('app');
  if (!root) return;
  const themeNext = themeDark ? 'light' : 'dark';
  try {
  root.innerHTML = `
    <h1 class="visually-hidden">Voodoo Games Tracker</h1>
    <div class="shell">
      <header class="topbar">
        <div class="brand">
          <span class="logo" aria-hidden="true">V</span>
          <div class="brand-text">
            <span class="brand-title">Voodoo Games Tracker</span>
            <a class="small muted" href="${esc(site.sourceSheet)}" target="_blank" rel="noopener">Source sheet</a>
          </div>
        </div>
        <div class="topbar-actions">
          ${dataSourceBanner()}
          ${siteConfig.adminPanelUrl ? `<a class="btn secondary" href="${esc(siteConfig.adminPanelUrl)}" target="_blank" rel="noopener noreferrer">Admin</a>` : ''}
          <button type="button" class="btn secondary theme-toggle" id="theme-toggle" aria-label="Switch to ${themeNext} mode">
            <span aria-hidden="true">${themeDark ? '☀️' : '🌙'}</span>
            <span>${themeDark ? 'Light mode' : 'Dark mode'}</span>
          </button>
        </div>
      </header>
      <nav class="sidenav" aria-label="Views">
        ${NAV.map((n) => `<button type="button" class="nav-item${state.view === n.id ? ' active' : ''}" data-nav='${JSON.stringify({ view: n.id })}'>${n.label}</button>`).join('')}
      </nav>
      <main class="main">
        ${renderMain()}
        <footer class="site-footer muted small">
          <span>UI v${esc(__APP_VERSION__)}</span>
          <span aria-hidden="true"> · </span>
          <span>Data ${esc(site.generatedAt)}</span>
        </footer>
      </main>
      ${safeRenderDrawer()}
    </div>`;
  bindEvents();
  if (state.view === 'pipeline') snapshotKanbanPositions();
  runPostRenderAnimations(state.view, site, state as unknown as Record<string, unknown>);
  } catch (err) {
    console.error('Render failed:', err);
    root.innerHTML = `<div class="load-error panel" role="alert">
      <h1>Voodoo Games Tracker</h1>
      <p>Something went wrong while drawing the page. Try refreshing.</p>
      <p class="small muted">${esc(err instanceof Error ? err.message : String(err))}</p>
    </div>`;
  }
}

function safeRenderDrawer(): string {
  try {
    return renderDrawer();
  } catch (err) {
    console.error('Drawer render failed:', err);
    return '';
  }
}

function bindInteractive(root: ParentNode = document): void {
  root.querySelectorAll('[data-nav]').forEach((el) => {
    if ((el as HTMLElement).dataset.vgtNavBound === '1') return;
    (el as HTMLElement).dataset.vgtNavBound = '1';
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (state.view === 'pipeline') snapshotKanbanPositions();
      const partial = JSON.parse((el as HTMLElement).dataset.nav || '{}');
      if (partial.view === 'meetings' && partial.meeting) clearMeetingFilters();
      if (partial.status !== undefined && partial.status === state.status && state.view === 'pipeline') {
        partial.status = null;
      }
      state = navigate(partial, state);
      render();
    });
  });
  root.querySelectorAll('[data-game]').forEach((el) => {
    if ((el as HTMLElement).dataset.vgtGameBound === '1') return;
    (el as HTMLElement).dataset.vgtGameBound = '1';
    const open = () => {
      const id = (el as HTMLElement).dataset.game || null;
      const g = id ? site.games.find((x) => x.id === id) : null;
      const fam = g ? site.families.find((f) => f.familyKey === g.familyKey) : null;
      state = navigate({ gameId: id }, state);
      render();
      maybeConfettiGreenLit(fam?.status ?? g?.status);
    };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (ev) => {
      if (ev instanceof KeyboardEvent && (ev.key === 'Enter' || ev.key === ' ')) {
        ev.preventDefault();
        open();
      }
    });
  });
}

function bindEvents(): void {
  bindInteractive(document);
  document.querySelectorAll<HTMLElement>('[data-meeting-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearMeetingFilters();
      meetingSummaryOpen = false;
      state = navigate({ view: 'meetings', meeting: btn.dataset.meetingDate || null, gameId: null }, state);
      render();
    });
  });
  document.getElementById('meetings-select')?.addEventListener('change', (e) => {
    clearMeetingFilters();
    meetingSummaryOpen = false;
    state = navigate({ view: 'meetings', meeting: (e.target as HTMLSelectElement).value || null }, state);
    render();
  });
  const meetingsSearch = document.getElementById('meetings-q') as HTMLInputElement | null;
  meetingsSearch?.addEventListener('input', () => {
    meetingQuery = meetingsSearch.value;
    const pos = meetingsSearch.selectionStart;
    render();
    const again = document.getElementById('meetings-q') as HTMLInputElement | null;
    if (again) {
      again.focus();
      if (pos != null) again.setSelectionRange(pos, pos);
    }
  });
  document.getElementById('meetings-game')?.addEventListener('change', (e) => {
    meetingGameFilter = (e.target as HTMLSelectElement).value;
    render();
  });
  document.getElementById('meetings-decision')?.addEventListener('change', (e) => {
    meetingDecisionFilter = (e.target as HTMLSelectElement).value;
    render();
  });
  document.getElementById('meetings-person')?.addEventListener('change', (e) => {
    meetingPersonFilter = (e.target as HTMLSelectElement).value;
    render();
  });
  document.getElementById('meetings-filter-toggle')?.addEventListener('click', () => {
    meetingFiltersOpen = !meetingFiltersOpen;
    render();
  });
  const clearFilters = () => {
    clearMeetingFilters();
    render();
  };
  document.getElementById('meetings-clear')?.addEventListener('click', clearFilters);
  document.getElementById('meetings-clear-empty')?.addEventListener('click', clearFilters);
  document.getElementById('meetings-summary-toggle')?.addEventListener('click', () => {
    meetingSummaryOpen = !meetingSummaryOpen;
    render();
  });
  document.querySelectorAll<HTMLDetailsElement>('.meetings-more').forEach((el) => {
    const sync = () => {
      const feedback = el.parentElement?.querySelector<HTMLElement>('.meetings-feedback');
      if (feedback) feedback.style.display = el.open ? 'none' : '';
    };
    el.addEventListener('toggle', sync);
    sync();
  });
  document.getElementById('drawer-close')?.addEventListener('click', () => {
    state = navigate({ gameId: null }, state);
    render();
  });
  document.getElementById('drawer-backdrop')?.addEventListener('click', (e) => {
    if (e.target !== e.currentTarget) return;
    state = navigate({ gameId: null }, state);
    render();
  });
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    themeDark = !themeDark;
    localStorage.setItem('vgt-theme', themeDark ? 'dark' : 'light');
    render();
  });

  const tlDate = document.getElementById('tl-date') as HTMLInputElement | null;
  const tlFrom = document.getElementById('tl-from') as HTMLInputElement | null;
  const tlTo = document.getElementById('tl-to') as HTMLInputElement | null;
  const tlGroup = document.getElementById('tl-group') as HTMLSelectElement | null;
  const applyTl = () => {
    state = navigate(
      {
        date: tlDate?.value || null,
        from: tlFrom?.value || null,
        to: tlTo?.value || null,
        group: (tlGroup?.value as 'day' | 'week') || 'day',
        view: 'timeline',
      },
      state,
    );
    render();
  };
  tlDate?.addEventListener('change', applyTl);
  tlFrom?.addEventListener('change', applyTl);
  tlTo?.addEventListener('change', applyTl);
  tlGroup?.addEventListener('change', applyTl);
  document.getElementById('tl-clear')?.addEventListener('click', () => {
    state = navigate({ date: null, from: null, to: null, view: 'timeline' }, state);
    render();
  });

  setupSearchInput();
  setupGamesSearch();
  setupFamiliesSearch();
  bindSortControls();
}

export async function initApp(): Promise<void> {
  const stored = localStorage.getItem('vgt-theme');
  if (stored === 'dark') themeDark = true;
  else if (stored === 'light') themeDark = false;
  else themeDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyThemeToDocument();
  const base = import.meta.env.BASE_URL;
  siteConfig = await loadConfig(base);
  site = await loadSiteData(base, siteConfig);
  gameById = buildGameById(site.games);
  versionCountByFamily = buildVersionCountMap(site.families);
  state = loadState();
  syncState(state);

  window.addEventListener('hashchange', () => {
    state = { ...state, ...loadState() };
    render();
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      state = navigate({ view: 'search' }, state);
      render();
      setTimeout(() => document.getElementById('global-search')?.focus(), 0);
    }
    if (e.key === '/' && !(e.target as HTMLElement).matches('input, textarea')) {
      e.preventDefault();
      state = navigate({ view: 'search' }, state);
      render();
      setTimeout(() => document.getElementById('global-search')?.focus(), 0);
    }
    if (e.key === 'Escape' && state.gameId) {
      e.preventDefault();
      state = navigate({ gameId: null }, state);
      render();
    }
  });

  render();
}
