/**
 * Generated from scripts/build-site-lib.mjs — run: node scripts/pack-gas-build.mjs
 * Apps Script paste-ready (no import/export). sheetToObjects_ lives in SheetConfig.gs.
 * Bundled modules: version-graph.mjs, version-label-lib.mjs, build-site-lib.mjs
 */
function fetchJson_(url) {
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() >= 400) throw new Error('Fetch failed ' + url);
  return JSON.parse(res.getContentText());
}
function buildSiteJson_() {
  var ss = getSpreadsheet_();
  var gameRows = sheetToObjects_(ss.getSheetByName(TAB_GAMES));
  var linkRows = sheetToObjects_(ss.getSheetByName(TAB_LINKS));
  var meetingsRaw = fetchJson_(REPO_RAW_BASE + 'meetings.json');
  var historyRaw = fetchJson_(REPO_RAW_BASE + 'game_history.json');
  var tags = fetchJson_(REPO_RAW_BASE + 'tags.json');
  return buildSiteCore_({
    gameRows: gameRows,
    linkRows: linkRows,
    meetingsRaw: meetingsRaw,
    historyRaw: historyRaw,
    tags: tags,
    listStatuses: readStatusList_(),
    listPeople: readPeopleList_(),
  });
}

/** Shared version DAG helpers (build + tests). IDs are VD-### (case-insensitive). */

const COL_PREV = 'Previous version IDs';
const COL_NEXT = 'Next version IDs';

const ID_RE = /^VD-\d{3}$/i;

function normalizeGameId(raw) {
  const s = String(raw || '').trim().toUpperCase();
  return ID_RE.test(s) ? s : '';
}

function parseIdList(raw) {
  if (raw == null || raw === '') return [];
  const parts = String(raw)
    .split(/[,;]+/)
    .map((x) => normalizeGameId(x))
    .filter(Boolean);
  return [...new Set(parts)];
}

function formatIdList(ids) {
  const uniq = [...new Set(ids.map(normalizeGameId).filter(Boolean))];
  uniq.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return uniq.join(', ');
}

/** Directed edges: previous -> game (older to newer). */
function buildDirectedEdges(gamesById) {
  const edges = [];
  for (const g of Object.values(gamesById)) {
    const id = normalizeGameId(g.id);
    if (!id) continue;
    const prevs = g.previousVersionIds || parseIdList(g[COL_PREV]);
    for (const p of prevs) {
      if (p && p !== id) edges.push([p, id]);
    }
  }
  return edges;
}

function hasExplicitVersionLinks(game) {
  const prevs = game.previousVersionIds || parseIdList(game[COL_PREV]);
  const nexts = game.nextVersionIds || parseIdList(game[COL_NEXT]);
  return prevs.length > 0 || nexts.length > 0;
}

/** Undirected connected components among games with at least one explicit link endpoint in the edge. */
function explicitLinkComponents(gamesById) {
  const parent = {};
  function find(x) {
    if (!parent[x]) parent[x] = x;
    if (parent[x] !== x) parent[x] = find(parent[x]);
    return parent[x];
  }
  function unite(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  }
  for (const id of Object.keys(gamesById)) find(id);
  for (const g of Object.values(gamesById)) {
    const id = normalizeGameId(g.id);
    if (!id) continue;
    const prevs = g.previousVersionIds || parseIdList(g[COL_PREV]);
    const nexts = g.nextVersionIds || parseIdList(g[COL_NEXT]);
    for (const p of [...prevs, ...nexts]) {
      if (gamesById[p]) unite(id, p);
    }
  }
  const comps = {};
  for (const id of Object.keys(gamesById)) {
    const nid = normalizeGameId(id);
    if (!nid) continue;
    const root = find(nid);
    if (!comps[root]) comps[root] = new Set();
    comps[root].add(nid);
  }
  return Object.values(comps)
    .map((s) => [...s])
    .filter((ids) => ids.some((id) => hasExplicitVersionLinks(gamesById[id])));
}

function wouldCreateCycle(gamesById, fromId, toId) {
  const from = normalizeGameId(fromId);
  const to = normalizeGameId(toId);
  if (!from || !to || from === to) return true;
  const adj = {};
  for (const [a, b] of buildDirectedEdges(gamesById)) {
    if (!adj[a]) adj[a] = [];
    adj[a].push(b);
  }
  if (!adj[from]) adj[from] = [];
  adj[from].push(to);
  const stack = [to];
  const seen = new Set();
  while (stack.length) {
    const cur = stack.pop();
    if (cur === from) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    const nx = adj[cur] || [];
    for (const n of nx) stack.push(n);
  }
  return false;
}

function assertDAG(gamesById) {
  const adj = {};
  const ids = new Set();
  for (const [a, b] of buildDirectedEdges(gamesById)) {
    ids.add(a);
    ids.add(b);
    if (!adj[a]) adj[a] = [];
    adj[a].push(b);
  }
  const state = {};
  for (const id of ids) state[id] = 0;
  function dfs(u, vis) {
    state[u] = 1;
    vis.add(u);
    for (const v of adj[u] || []) {
      if (state[v] === 1) return true;
      if (!vis.has(v) && dfs(v, vis)) return true;
    }
    state[u] = 2;
    return false;
  }
  for (const id of ids) {
    if (state[id] === 0 && dfs(id, new Set())) {
      throw new Error('Version graph has a cycle (must be a DAG).');
    }
  }
}

function gameSortKey(g) {
  const d = g.teamsFirstPosted || g.mainDate || g.anchorDate || '';
  if (d) return d + 'T' + String(g.id || '');
  return '9999-' + String(g.id || '');
}

/** Topological order; tie-break by gameSortKey ascending. */
function topologicalOrder(gameIds, gamesById) {
  const set = new Set(gameIds);
  const indeg = {};
  const adj = {};
  for (const id of set) {
    indeg[id] = 0;
    adj[id] = [];
  }
  for (const id of set) {
    const g = gamesById[id];
    const prevs = (g?.previousVersionIds || []).filter((p) => set.has(p));
    for (const p of prevs) {
      indeg[id]++;
      if (!adj[p]) adj[p] = [];
      adj[p].push(id);
    }
  }
  for (const id of set) {
    (adj[id] || []).sort((a, b) => gameSortKey(gamesById[a]).localeCompare(gameSortKey(gamesById[b])));
  }
  const ready = [...set].filter((id) => indeg[id] === 0).sort((a, b) => gameSortKey(gamesById[a]).localeCompare(gameSortKey(gamesById[b])));
  const out = [];
  while (ready.length) {
    const u = ready.shift();
    out.push(u);
    for (const v of adj[u] || []) {
      indeg[v]--;
      if (indeg[v] === 0) {
        ready.push(v);
        ready.sort((a, b) => gameSortKey(gamesById[a]).localeCompare(gameSortKey(gamesById[b])));
      }
    }
  }
  if (out.length !== set.size) throw new Error('Version graph cycle prevents topological sort.');
  return out;
}

/** Generation depth: roots V1; multiple parents → max(parent depth)+1. */
function computeVersionDepths(gameIds, gamesById) {
  const order = topologicalOrder(gameIds, gamesById);
  const depth = {};
  for (const id of order) {
    const prevs = (gamesById[id]?.previousVersionIds || []).filter((p) => gameIds.includes(p));
    if (!prevs.length) depth[id] = 1;
    else depth[id] = Math.max(...prevs.map((p) => depth[p] || 1)) + 1;
  }
  return depth;
}

function buildVersionTree(gameIds, gamesById) {
  const order = topologicalOrder(gameIds, gamesById);
  const depths = computeVersionDepths(gameIds, gamesById);
  const children = {};
  for (const id of gameIds) children[id] = [];
  for (const id of gameIds) {
    const prevs = (gamesById[id]?.previousVersionIds || []).filter((p) => gameIds.includes(p));
    if (!prevs.length) continue;
    const parent = [...prevs].sort((a, b) => gameSortKey(gamesById[a]).localeCompare(gameSortKey(gamesById[b])))[0];
    children[parent].push(id);
  }
  for (const id of gameIds) {
    children[id].sort((a, b) => gameSortKey(gamesById[a]).localeCompare(gameSortKey(gamesById[b])));
  }
  const roots = order.filter((id) => !(gamesById[id]?.previousVersionIds || []).some((p) => gameIds.includes(p)));
  return {
    order,
    depths,
    children,
    roots,
  };
}

/** Apply bidirectional sync for one game's prev list; returns map id -> {prev, next} strings. */
function applyPrevListChange(allRows, gameId, newPrevList) {
  const id = normalizeGameId(gameId);
  const byId = {};
  for (const row of allRows) {
    const rid = normalizeGameId(row.ID || row.id);
    if (!rid) continue;
    byId[rid] = {
      ID: rid,
      [COL_PREV]: parseIdList(row[COL_PREV]),
      [COL_NEXT]: parseIdList(row[COL_NEXT]),
    };
  }
  if (!byId[id]) throw new Error('Game not found: ' + id);
  for (const pid of newPrevList) {
    if (!byId[pid]) throw new Error('Unknown previous version: ' + pid);
    if (pid === id) throw new Error('A game cannot link to itself.');
  }
  const oldPrev = new Set(byId[id][COL_PREV]);
  const newPrev = new Set(newPrevList.map(normalizeGameId).filter(Boolean));

  const gamesById = {};
  for (const rid of Object.keys(byId)) {
    gamesById[rid] = {
      id: rid,
      previousVersionIds: [...byId[rid][COL_PREV]],
      nextVersionIds: [...byId[rid][COL_NEXT]],
    };
  }
  gamesById[id].previousVersionIds = [...newPrev];
  for (const pid of newPrev) {
    if (!gamesById[pid].nextVersionIds.includes(id)) gamesById[pid].nextVersionIds.push(id);
  }
  for (const pid of oldPrev) {
    if (!newPrev.has(pid)) {
      gamesById[pid].nextVersionIds = gamesById[pid].nextVersionIds.filter((x) => x !== id);
    }
  }
  for (const rid of Object.keys(gamesById)) {
    byId[rid][COL_PREV] = gamesById[rid].previousVersionIds;
    byId[rid][COL_NEXT] = gamesById[rid].nextVersionIds;
  }
  const tempById = {};
  for (const rid of Object.keys(gamesById)) {
    tempById[rid] = {
      id: rid,
      previousVersionIds: gamesById[rid].previousVersionIds,
    };
  }
  assertDAG(tempById);
  const out = {};
  for (const rid of Object.keys(byId)) {
    out[rid] = {
      [COL_PREV]: formatIdList(byId[rid][COL_PREV]),
      [COL_NEXT]: formatIdList(byId[rid][COL_NEXT]),
    };
  }
  return out;
}
/** Shared with src/versionLabel.ts — keep in sync. */
function versionLabelFromGameName(name, familyKey) {
  let rest = String(name || '').trim();
  const fam = String(familyKey || '').trim();
  if (fam && rest.toLowerCase().startsWith(fam.toLowerCase())) {
    rest = rest.slice(fam.length).trim();
  }
  if (!rest) return null;

  const paren = rest.match(/^\((.+)\)$/);
  if (paren) {
    const inner = paren[1].trim();
    return inner || null;
  }

  const apkV = rest.match(/^(APK)\s+[Vv](\d+(?:\.\d+)?)$/i);
  if (apkV) return `APK V${apkV[2]}`;

  const vOnly = rest.match(/^[Vv](\d+(?:\.\d+)?)$/);
  if (vOnly) return `V${vOnly[1]}`;

  const prefixedV = rest.match(/^(.+?)\s+[Vv](\d+(?:\.\d+)?)$/);
  if (prefixedV) {
    const prefix = prefixedV[1].trim();
    if (prefix.length <= 24) return `${prefix} V${prefixedV[2]}`;
  }

  if (rest.length > 0 && rest.length <= 36 && !/^\d+$/.test(rest)) {
    return rest;
  }
  return null;
}
/**
 * Transforms raw tracker CSV/JSON into public/data/site.json for the static site.
 * Strips private fields (emails, meet links, payment terms, etc.) at build time.
 */
const STATUSES = [
  'New Proposal',
  'To Validate',
  'Green Lit',
  'Iterate',
  'In development',
  'Prototype ready',
  'In QA',
  'On hold',
  'Shelved',
  'Killed',
  'Not Submitted',
];

const STATUS_ALIASES = {
  'green lit': 'Green Lit',
  greenlit: 'Green Lit',
  'passed / iterate': 'Iterate',
  'on hold': 'On hold',
  'prototype ready': 'Prototype ready',
  'in development': 'In development',
  'in qa': 'In QA',
  'new proposal': 'New Proposal',
  'to validate': 'To Validate',
  shelved: 'Shelved',
  killed: 'Killed',
  iterate: 'Iterate',
  'not submitted': 'Not Submitted',
};

function cellStr(v) {
  return String(v ?? '').trim();
}

function parseGoodPotential(raw) {
  if (raw === true) return true;
  if (raw === false) return false;
  return /^true$/i.test(cellStr(raw));
}

function normalizeStatus(raw) {
  if (!raw || !String(raw).trim()) return 'Not Submitted';
  const key = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
  if (STATUS_ALIASES[key]) return STATUS_ALIASES[key];
  const found = STATUSES.find((s) => s.toLowerCase() === key);
  return found || String(raw).trim();
}


const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const MAILTO_RE = /mailto:[^\s)\]"']+/gi;
const MEET_RE = /https?:\/\/(meet\.google\.com|calendar\.google\.com)[^\s)\]"']*/gi;
const SCRIBBL_RE = /https?:\/\/[^\s)\]"']*scribbl[^\s)\]"']*/gi;
const PAYMENT_RE =
  /\$[\d,]+(?:\.\d{2})?|\b(?:fee|bonus|payment|contract|co-signature|signed contract)\b/gi;

function stripPrivateText(text) {
  if (!text) return '';
  let s = String(text);
  s = s.replace(MAILTO_RE, '[redacted]');
  s = s.replace(EMAIL_RE, '[redacted]');
  s = s.replace(MEET_RE, '[redacted]');
  s = s.replace(SCRIBBL_RE, '[redacted]');
  s = s.replace(PAYMENT_RE, (m) => (m.startsWith('$') ? '[amount redacted]' : '[redacted]'));
  return s.trim();
}

function splitUrls(cell) {
  if (!cell) return [];
  return String(cell)
  .split(/\s+/)
  .map((u) => u.replace(/[>,;)]+$/, '').trim())
  .filter((u) => /^https?:\/\//i.test(u));
}

function buildTypeFromUrl(url) {
  const u = url.toLowerCase();
  if (u.includes('.apk') || u.includes('application/vnd.android')) return 'APK';
  if (u.includes('itch.io')) return 'itch.io / web';
  if (u.includes('drive.google.com')) return 'Drive artifact';
  if (u.includes('github.com') || u.includes('gitlab')) return 'Repo';
  if (u.includes('notion.')) return 'Notion';
  if (u.endsWith('.html') || u.includes('pages.dev') || u.includes('netlify')) return 'Web build';
  if (u.includes('docs.google.com/document')) return 'Doc';
  return 'Link';
}

const MONTHS = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function parseDateLoose(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[0];
  m = s.match(/(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon) return `${m[3]}-${mon}-${String(m[1]).padStart(2, '0')}`;
  }
  return null;
}

/** Mass-import day on Status updated — not a real portfolio date when sheet has Teams/stage dates. */
const BULK_IMPORT_STATUS_DAY = '2026-12-06';

function parseStageField(raw) {
  if (!raw) return { date: null, reason: '', raw: '' };
  const s = String(raw).trim();
  const pkt = s.match(/^(\d{4}-\d{2}-\d{2})\s*PKT\s*(?:\((.*)\))?\s*$/i);
  if (pkt) return { date: pkt[1], reason: (pkt[2] || '').trim(), raw: s };
  const d = parseDateLoose(s);
  return { date: d, reason: '', raw: s };
}

function gameHasSheetRealDates(game) {
  return Boolean(parseDateLoose(game.teamsFirstPosted)) || Boolean(game.stageDate);
}

function resolveStatusUpdated(raw, game) {
  const d = parseDateLoose(raw);
  if (!d) return null;
  if (d === BULK_IMPORT_STATUS_DAY && gameHasSheetRealDates(game)) return null;
  return d;
}

function isExportNoiseHistory(ev) {
  const src = String(ev.source || '');
  const reason = String(ev.reason || '');
  if (src === 'Games tracker: Status updated') return true;
  if (/Tracker last recorded Status/i.test(reason)) return true;
  if (src === 'Games tracker: Stage date or last update' && /Tracker stage date or last update/i.test(reason)) {
    return true;
  }
  return false;
}

function isHistoryEventNoise(ev, game) {
  if (isExportNoiseHistory(ev)) return true;
  if (game && ev.date === BULK_IMPORT_STATUS_DAY && gameHasSheetRealDates(game)) return true;
  return false;
}

function mainGameDate(game, extraDates) {
  const teams = parseDateLoose(game.teamsFirstPosted);
  if (teams) return teams;
  const candidates = [];
  if (game.stageDate) candidates.push(game.stageDate);
  for (const d of extraDates || []) {
    const p = parseDateLoose(d);
    if (p) candidates.push(p);
  }
  if (!candidates.length) return null;
  candidates.sort();
  return candidates[0];
}

function timelinePriority(type, ev) {
  if (type === 'meeting') return 100;
  if (type === 'posted') return 80;
  if (type === 'link') return 70;
  if (type === 'history' && !isExportNoiseHistory(ev)) return 60;
  if (type === 'history') return 10;
  return 40;
}

function timelineLabel(type, ev, status) {
  if (type === 'meeting') return 'Voodoo portfolio review';
  if (type === 'posted') return 'First posted on Teams';
  if (type === 'link') return ev.linkLabel || 'Prototype link shared';
  if (status && isExportNoiseHistory(ev)) return `Status: ${status}`;
  if (status) return `Status → ${status}`;
  if (type === 'history' && /meeting/i.test(ev.source || '')) return 'Status change (review)';
  return 'Activity update';
}

function collapseTimeline(events) {
  const byKey = new Map();
  for (const e of events) {
    const key = `${e.date}|${e.gameId}`;
    const prev = byKey.get(key);
    if (!prev || e.priority > prev.priority) byKey.set(key, e);
  }
  return [...byKey.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || a.gameName.localeCompare(b.gameName),
  );
}

function dropExportNoiseWhenBetterExists(events) {
  const hasReal = new Set();
  for (const e of events) {
    if (!e.isExportNoise) hasReal.add(e.gameId);
  }
  return events.filter((e) => !e.isExportNoise || !hasReal.has(e.gameId));
}

function versionFamilyKey(name) {
  const base = String(name)
    .replace(/\s*\(.*?v\d+.*?\)\s*$/i, '')
    .replace(/\s+v\d+(\.\d+)?$/i, '')
    .replace(/\s+V\d+(\.\d+)?$/i, '')
    .trim();
  return base || name;
}

/** Highest rank among all versions becomes the family status (not “latest row wins” unless tied low). */
/** Family rollup: highest precedence among versions wins (active beats terminal Killed/Shelved). */
const STATUS_PRECEDENCE = {
  'Green Lit': 100,
  'In QA': 90,
  'Prototype ready': 85,
  'In development': 80,
  'To Validate': 70,
  Iterate: 60,
  'On hold': 50,
  'New Proposal': 40,
  Shelved: 30,
  Killed: 25,
  'Not Submitted': 10,
};

function statusPrecedence(status) {
  return STATUS_PRECEDENCE[normalizeStatus(status)] ?? 20;
}

function parseVersionIndex(name) {
  const s = String(name);
  let m = s.match(/\s+[Vv](\d+)(?:\.\d+)?\s*$/);
  if (m) return parseInt(m[1], 10);
  m = s.match(/\(.*?[Vv](\d+)/);
  if (m) return parseInt(m[1], 10);
  return 1;
}

function familyStatusForVersions(versionGames) {
  let best = normalizeStatus(versionGames[0]?.status);
  let bestRank = statusPrecedence(best);
  for (const g of versionGames) {
    const rank = statusPrecedence(g.status);
    if (rank > bestRank) {
      bestRank = rank;
      best = g.status;
    }
  }
  return best;
}

function pickRepresentativeGame(versionGames) {
  return [...versionGames].sort((a, b) => {
    const dv = parseVersionIndex(b.name) - parseVersionIndex(a.name);
    if (dv !== 0) return dv;
    return b.id.localeCompare(a.id, undefined, { numeric: true });
  })[0];
}

function assignExplicitFamilyKeys(games, gameById) {
  const graphMembers = new Set();
  for (const comp of explicitLinkComponents(gameById)) {
    for (const id of comp) graphMembers.add(id);
    const rep = [...comp].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0];
    const key = versionFamilyKey(gameById[rep].name);
    for (const id of comp) {
      gameById[id].familyKey = key;
      gameById[id].explicitVersionGraph = true;
    }
  }
  for (const g of games) {
    if (!graphMembers.has(g.id)) g.familyKey = g.nameFamilyKey;
  }
}

function finalizeFamilies(families, gameById) {
  for (const f of Object.values(families)) {
    let order = f.gameIds;
    let depths = {};
    let children = {};
    let roots = [];
    try {
      if (f.gameIds.length > 1 && f.gameIds.some((id) => hasExplicitVersionLinks(gameById[id]))) {
        const tree = buildVersionTree(f.gameIds, gameById);
        order = tree.order;
        depths = tree.depths;
        children = tree.children;
        roots = tree.roots;
      } else {
        order = [...f.gameIds].sort((a, b) => {
          const ga = gameById[a];
          const gb = gameById[b];
          return gameSortKey(ga).localeCompare(gameSortKey(gb)) || ga.name.localeCompare(gb.name);
        });
        depths = Object.fromEntries(order.map((id, i) => [id, i + 1]));
      }
    } catch {
      order = f.gameIds;
    }
    f.versionOrder = order;
    f.versionRoots = roots;
    f.versionChildren = children;
    const versionGames = order.map((id) => gameById[id]);
    for (const g of versionGames) {
      g.versionDepth = depths[g.id] ?? 1;
      g.versionLabel =
        versionLabelFromGameName(g.name, f.familyKey) ?? 'V' + g.versionDepth;
    }
    f.status = familyStatusForVersions(versionGames);
    const rep = pickRepresentativeGame(versionGames);
    f.representativeId = rep.id;
    f.versionCount = f.gameIds.length;
    f.madeBy = [...new Set(versionGames.flatMap((g) => g.madeBy))];
    f.goodPotential = versionGames.some((g) => g.goodPotential);
    f.pitch = rep.pitch || rep.genre || '';
    f.daysInStatus = rep.daysInStatus ?? null;
    f.statusSince = rep.statusSince ?? null;
    const dates = versionGames.map((g) => g.mainDate || g.anchorDate).filter(Boolean);
    f.firstVersionDate = dates.length ? dates.sort()[0] : null;
    f.statuses = order.map((id) => ({
      id,
      name: gameById[id].name,
      status: gameById[id].status,
      statusSince: gameById[id].statusSince,
      versionLabel: gameById[id].versionLabel,
      versionDepth: gameById[id].versionDepth,
      depth: gameById[id].versionDepth,
    }));
  }
}

function buildFamilyTimelineEvents(families, gameById, gameLevelEvents) {
  const out = [];
  for (const f of families) {
    const idSet = new Set(f.gameIds);
    const related = gameLevelEvents.filter((e) => idSet.has(e.gameId));
    const firstDate =
      f.firstVersionDate ||
      (related.length ? related.map((e) => e.date).sort()[0] : null) ||
      null;
    if (!firstDate) continue;
    const versionRollup = f.statuses.map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status,
    }));
    out.push({
      date: firstDate,
      gameId: f.representativeId,
      gameName: f.familyKey,
      familyKey: f.familyKey,
      status: f.status,
      label: `First version in family · ${f.versionCount} version${f.versionCount > 1 ? 's' : ''}`,
      type: 'family',
      priority: 80,
      isExportNoise: false,
      versions: versionRollup,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.familyKey.localeCompare(b.familyKey));
}

function normalizePerson(raw) {
  if (!raw) return 'Unknown';
  return String(raw)
    .replace(/_TS$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandMadeBy(raw) {
  const p = normalizePerson(raw);
  if (!p || p.toLowerCase() === 'unknown') return ['Unknown'];
  if (p.toLowerCase() === 'both') return ['Zaigham', 'Mohammad Salman'];
  if (p.includes('/') || p.includes('&')) {
    return p.split(/[/&]/).map((x) => normalizePerson(x)).filter(Boolean);
  }
  return [p];
}

function deriveGenreMechanic(game, overrides) {
  const id = game.id;
  const ov = overrides.genreOverrides?.[id] || {};
  const mechOv = overrides.mechanicOverrides?.[id] || {};
  let genre = ov.genre || game.genreRaw || '';
  let mechanic = mechOv.mechanic || game.mechanicRaw || '';
  let genreDerived = !ov.genre && !!game.genreRaw;
  let mechanicDerived = !mechOv.mechanic && !!game.mechanicRaw;
  if (!genre) {
    const notes = (game.notes + ' ' + game.pitch).toLowerCase();
    if (notes.includes('puzzle')) genre = 'Casual puzzle';
    else if (notes.includes('arcade')) genre = 'Arcade';
    else genre = 'Casual';
    genreDerived = true;
  }
  if (!mechanic) {
    const n = (game.name + ' ' + game.notes).toLowerCase();
    if (n.includes('pack') || n.includes('suitcase') || n.includes('cargo')) mechanic = 'Packing';
    else if (n.includes('cookie') || n.includes('shift')) mechanic = 'Grid shift / match';
    else if (n.includes('hop')) mechanic = 'Hop / movement';
    mechanicDerived = true;
  }
  return {
    genre: genre.trim(),
    mechanic: mechanic.trim(),
    genreDerived,
    mechanicDerived,
  };
}

function submittedStatuses() {
  return new Set([
    'Green Lit',
    'Iterate',
    'To Validate',
    'In development',
    'Prototype ready',
    'In QA',
    'On hold',
    'Shelved',
    'Killed',
  ]);
}

function buildStatusOrder(input, games) {
  const sheetList = (input.listStatuses || [])
    .map((s) => normalizeStatus(cellStr(s)))
    .filter(Boolean);
  const order = sheetList.length ? [...sheetList] : [...STATUSES];
  const inOrder = new Set(order);
  for (const g of games) {
    const s = normalizeStatus(g.status);
    if (!inOrder.has(s)) {
      order.push(s);
      inOrder.add(s);
    }
  }
  return order;
}

function buildSiteCore_(input) {
  const gameRows = (input.gameRows || []).filter((r) => cellStr(r.ID) || cellStr(r['Game name']));
  const linkRows = input.linkRows;
  const meetingsRaw = input.meetingsRaw;
  const historyRaw = input.historyRaw;
  const tags = input.tags;

  const games = gameRows.map((r) => {
    const id = cellStr(r.ID);
    const itchUrls = splitUrls(r['itch.io / build link']);
    const otherUrls = splitUrls(r['Other links']);
    return {
      id,
      name: stripPrivateText(r['Game name']),
      pitch: stripPrivateText(r['One-line pitch']),
      description: stripPrivateText(r.Description),
      genreRaw: stripPrivateText(r.Genre),
      mechanicRaw: stripPrivateText(r['Core mechanic']),
      madeByRaw: r['Made by'],
      itchAccount: stripPrivateText(r['Developer / itch account']),
      status: normalizeStatus(r.Status),
      goodPotential: parseGoodPotential(r['Good potential']),
      statusUpdatedRaw: cellStr(r['Status updated']) || null,
      stageDateRaw: cellStr(r['Stage date or last update']) || null,
      teamsPostedBy: normalizePerson(r['Teams posted by']),
      teamsFirstPosted: cellStr(r['Teams first posted']) || null,
      repoPath: cellStr(r['Repo or folder']) || null,
      testNotes: stripPrivateText(r['Test result or KPI notes']),
      nextStep: stripPrivateText(r['Next step']),
      notes: stripPrivateText(r['Notes/source']),
      primaryUrls: itchUrls,
      otherUrls,
      previousVersionIds: parseIdList(r[COL_PREV]),
      nextVersionIds: parseIdList(r[COL_NEXT]),
    };
  });

  for (const g of games) {
    const tagsInfo = deriveGenreMechanic(g, tags);
    g.genre = tagsInfo.genre;
    g.mechanic = tagsInfo.mechanic;
    g.genreDerived = tagsInfo.genreDerived;
    g.mechanicDerived = tagsInfo.mechanicDerived;
    g.madeBy = expandMadeBy(g.madeByRaw);
    g.nameFamilyKey = versionFamilyKey(g.name);
    g.familyKey = g.nameFamilyKey;
  }

  for (const g of games) {
    const stage = parseStageField(g.stageDateRaw);
    g.stageDate = stage.date;
    g.stageReason = stage.reason;
    g.statusUpdated = resolveStatusUpdated(g.statusUpdatedRaw, g);
    g.mainDate = null;
  }

  const gameById = Object.fromEntries(games.map((g) => [g.id, g]));
  const statusOrder = buildStatusOrder(input, games);

  const links = [];
  for (const row of linkRows) {
    const gameId = cellStr(row['Matched game ID']);
    const notGame = !gameId || /^not a game$/i.test(gameId);
    const url = cellStr(row.URL);
    const category = stripPrivateText(row.Category);
    const labelOnly = notGame;
    let href = null;
    if (!labelOnly && url && /^https?:\/\//i.test(url)) {
      const cleaned = stripPrivateText(url);
      if (!cleaned.includes('[redacted]') && /^https?:\/\//i.test(cleaned)) href = cleaned;
    }
    if (labelOnly && !category) continue;
    links.push({
      url: href,
      label: category || (row['What is it?'] || 'Link').trim() || 'Not a game',
      gameId: notGame ? null : gameId,
      gameName: stripPrivateText(row['Game name']),
      postedBy: normalizePerson(row['Posted by']),
      date: cellStr(row.Date) || null,
      buildType: href ? buildTypeFromUrl(href) : null,
      labelOnly,
    });
  }

  for (const g of games) {
    g.links = links.filter((l) => l.gameId === g.id && (l.url || !l.labelOnly));
    const types = [...new Set(g.links.filter((l) => l.buildType).map((l) => l.buildType))];
    if (g.primaryUrls.length && !types.includes('itch.io / web')) types.push('itch.io / web');
    g.buildTypes = types;
  }

  const historyById = {};
  const today = new Date('2026-12-07T12:00:00Z');
  for (const entry of historyRaw) {
    const h = entry.history.map((ev) => ({
      date: parseDateLoose(ev.date) || ev.date,
      status: ev.status ? normalizeStatus(ev.status) : null,
      reason: stripPrivateText(ev.reason),
      source: stripPrivateText(ev.source),
    }));
    historyById[entry.game_id] = {
      gameId: entry.game_id,
      game: entry.game,
      currentStatus: normalizeStatus(entry.current_status),
      history: h,
    };
    const g = gameById[entry.game_id];
    if (g) {
      g.history = h.filter((ev) => !isHistoryEventNoise(ev, g));
      if (g.stageDate) {
        const d = new Date(g.stageDate + 'T00:00:00Z');
        g.daysInStatus = Math.max(0, Math.round((today - d) / 86400000));
        g.statusSince = g.stageDate;
      } else {
        const nonNoise = h.filter((ev) => ev.status && !isHistoryEventNoise(ev, g));
        const lastChange = nonNoise.length ? nonNoise[nonNoise.length - 1].date : g.statusUpdated;
        if (lastChange) {
          const d = new Date(parseDateLoose(lastChange) + 'T00:00:00Z');
          g.daysInStatus = Math.max(0, Math.round((today - d) / 86400000));
          g.statusSince = parseDateLoose(lastChange);
        } else {
          g.daysInStatus = null;
          g.statusSince = null;
        }
      }
    }
  }

  for (const g of games) {
    if (!g.history) g.history = historyById[g.id]?.history || [];
    if (g.daysInStatus === undefined) g.daysInStatus = null;
  }

  assignExplicitFamilyKeys(games, gameById);

  const families = {};
  for (const g of games) {
    if (!families[g.familyKey]) {
      families[g.familyKey] = { familyKey: g.familyKey, gameIds: [], statuses: [] };
    }
    families[g.familyKey].gameIds.push(g.id);
  }
  const familyList = Object.values(families);

  const themeMap = tags.reasonThemeLabels || {};
  const reasonThemes = {};
  const meetings = meetingsRaw.map((m) => {
    const decisions = (m.decisions || []).map((d) => {
      const oldStatus = gameById[d.game_id]?.status;
      const themes = (d.reason_themes || []).map((t) => themeMap[t] || t);
      for (const t of d.reason_themes || []) {
        const label = themeMap[t] || t;
        if (!reasonThemes[label]) reasonThemes[label] = { label, count: 0, examples: [] };
        reasonThemes[label].count++;
        if (reasonThemes[label].examples.length < 5) {
          reasonThemes[label].examples.push(d.game);
        }
      }
      return {
        game: d.game,
        gameId: d.game_id,
        oldStatus: oldStatus || null,
        newStatus: normalizeStatus(d.new_status),
        reason: stripPrivateText(d.reason),
        requiredChanges: (d.required_changes || []).map(stripPrivateText),
        reasonThemes: themes,
      };
    });
    return {
      date: m.date,
      title: stripPrivateText(m.title),
      docUrl: m.doc_url && !String(m.doc_url).match(MEET_RE) ? m.doc_url : null,
      summary: stripPrivateText(m.summary),
      decisions,
    };
  });

  // Drop meeting sections that routinely contain contract/payment or internal ops detail.
  for (const m of meetings) {
    for (const d of m.decisions) {
      d.reason = stripPrivateText(d.reason);
    }
  }

  const timelineRaw = [];
  const linkDatesByGame = {};
  const meetingDatesByGame = {};
  for (const g of games) {
    for (const ev of g.history || []) {
      if (!ev.date) continue;
      const noise = isHistoryEventNoise(ev, g);
      timelineRaw.push({
        date: parseDateLoose(ev.date) || ev.date,
        gameId: g.id,
        gameName: g.name,
        status: ev.status,
        label: timelineLabel('history', ev, ev.status),
        type: 'history',
        priority: timelinePriority('history', ev),
        isExportNoise: noise,
      });
    }
    if (g.teamsFirstPosted) {
      const d = parseDateLoose(g.teamsFirstPosted);
      if (d) {
        timelineRaw.push({
          date: d,
          gameId: g.id,
          gameName: g.name,
          status: null,
          label: 'First posted on Teams',
          type: 'posted',
          priority: timelinePriority('posted', {}),
          isExportNoise: false,
        });
      }
    }
    if (g.stageDate) {
      const label = g.stageReason
        ? `Stage · ${g.stageReason}`
        : g.status
          ? `Stage · ${g.status}`
          : 'Stage update';
      timelineRaw.push({
        date: g.stageDate,
        gameId: g.id,
        gameName: g.name,
        status: g.status,
        label,
        type: 'history',
        priority: timelinePriority('history', { source: 'sheet-stage' }),
        isExportNoise: false,
      });
    }
  }
  for (const row of links) {
    if (!row.gameId || !row.date) continue;
    const d = parseDateLoose(row.date);
    if (!d) continue;
    const g = gameById[row.gameId];
    if (!g) continue;
    if (!linkDatesByGame[g.id]) linkDatesByGame[g.id] = [];
    linkDatesByGame[g.id].push(d);
    timelineRaw.push({
      date: d,
      gameId: g.id,
      gameName: g.name,
      status: null,
      label: `Link · ${row.buildType || row.label}`,
      type: 'link',
      priority: timelinePriority('link', { linkLabel: row.label }),
      isExportNoise: false,
    });
  }
  for (const m of meetings) {
    for (const d of m.decisions) {
      if (d.gameId) {
        if (!meetingDatesByGame[d.gameId]) meetingDatesByGame[d.gameId] = [];
        meetingDatesByGame[d.gameId].push(m.date);
      }
      timelineRaw.push({
        date: m.date,
        gameId: d.gameId,
        gameName: d.game,
        status: d.newStatus,
        label: 'Voodoo portfolio review',
        type: 'meeting',
        priority: timelinePriority('meeting', {}),
        isExportNoise: false,
      });
    }
  }

  const timelineForCoverage = collapseTimeline(timelineRaw);
  for (const g of games) {
    const extras = [...(linkDatesByGame[g.id] || []), ...(meetingDatesByGame[g.id] || [])];
    g.mainDate = mainGameDate(g, extras);
    const ge = timelineForCoverage.filter((e) => e.gameId === g.id);
    const real = ge.filter((e) => !e.isExportNoise);
    g.hasRealDate = Boolean(g.mainDate) || real.length > 0;
    g.anchorDate =
      g.mainDate || (real.length ? real.map((e) => e.date).sort()[0] : ge.length ? ge[0].date : null);
  }
  finalizeFamilies(families, gameById);

  const submitted = submittedStatuses();
  const people = {};
  for (const f of familyList) {
    const owners = new Set(f.madeBy);
    for (const person of owners) {
      if (!people[person]) {
        people[person] = {
          name: person,
          familyKeys: [],
          gameIds: [],
          statusCounts: Object.fromEntries(statusOrder.map((s) => [s, 0])),
          submitted: 0,
          greenLit: 0,
        };
      }
      if (people[person].familyKeys.includes(f.familyKey)) continue;
      people[person].familyKeys.push(f.familyKey);
      f.gameIds.forEach((id) => {
        if (!people[person].gameIds.includes(id)) people[person].gameIds.push(id);
      });
      people[person].statusCounts[f.status] = (people[person].statusCounts[f.status] || 0) + 1;
      if (submitted.has(f.status)) people[person].submitted++;
      if (f.status === 'Green Lit') people[person].greenLit++;
    }
  }
  for (const p of Object.values(people)) {
    p.hitRate = p.submitted > 0 ? Math.round((p.greenLit / p.submitted) * 1000) / 10 : null;
    p.familyKeys.sort();
    p.gameIds.sort();
  }

  let withRealDate = 0;
  let exportDateOnly = 0;
  for (const f of familyList) {
    const anyReal = f.gameIds.some((id) => gameById[id].hasRealDate);
    if (anyReal) withRealDate++;
    else exportDateOnly++;
  }

  const finalizeTimeline = (list) =>
    list.map((e) => ({
      ...e,
      gameName: e.gameName || gameById[e.gameId]?.name || e.gameId || 'Unknown game',
      label: e.label || 'Update',
    }));

  const gameTimelineDisplay = finalizeTimeline(dropExportNoiseWhenBetterExists(timelineForCoverage));
  const timelineEvents = buildFamilyTimelineEvents(familyList, gameById, gameTimelineDisplay);
  const recentTimeline = [...timelineEvents]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 12);

  const statusCounts = Object.fromEntries(statusOrder.map((s) => [s, 0]));
  for (const f of familyList) statusCounts[f.status] = (statusCounts[f.status] || 0) + 1;

  const goodPotentialFamilyCount = familyList.filter((f) => f.goodPotential).length;

  const site = {
    generatedAt: new Date().toISOString(),
    sourceSheet:
      'https://docs.google.com/spreadsheets/d/1wAPd4Bon1aUtaM9ickGiWfUQWc80K2aiepnhr4ruVAM/edit',
    statuses: statusOrder,
    statusCounts,
    goodPotentialFamilyCount,
    familyCount: familyList.length,
    gameRowCount: games.length,
    games,
    links: links.filter((l) => !l.labelOnly || l.gameId),
    meetings,
    reasonThemes: Object.values(reasonThemes).sort((a, b) => b.count - a.count),
    families: familyList.sort((a, b) => a.familyKey.localeCompare(b.familyKey)),
    people: Object.values(people).sort((a, b) => a.name.localeCompare(b.name)),
    timelineEvents,
    recentTimeline,
    dateCoverage: {
      withRealDate,
      exportDateOnly,
      total: familyList.length,
      gameRowCount: games.length,
    },
    genres: [...new Set(games.map((g) => g.genre))].filter(Boolean).sort(),
    mechanics: [...new Set(games.map((g) => g.mechanic))].filter(Boolean).sort(),
    buildTypes: [...new Set(games.flatMap((g) => g.buildTypes))].sort(),
  };

    return site;
}
