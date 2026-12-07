/** Shared version DAG helpers (build + tests). IDs are VD-### (case-insensitive). */

export const COL_PREV = 'Previous version IDs';
export const COL_NEXT = 'Next version IDs';

const ID_RE = /^VD-\d{3}$/i;

export function normalizeGameId(raw) {
  const s = String(raw || '').trim().toUpperCase();
  return ID_RE.test(s) ? s : '';
}

export function parseIdList(raw) {
  if (raw == null || raw === '') return [];
  const parts = String(raw)
    .split(/[,;]+/)
    .map((x) => normalizeGameId(x))
    .filter(Boolean);
  return [...new Set(parts)];
}

export function formatIdList(ids) {
  const uniq = [...new Set(ids.map(normalizeGameId).filter(Boolean))];
  uniq.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return uniq.join(', ');
}

/** Directed edges: previous -> game (older to newer). */
export function buildDirectedEdges(gamesById) {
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

export function hasExplicitVersionLinks(game) {
  const prevs = game.previousVersionIds || parseIdList(game[COL_PREV]);
  const nexts = game.nextVersionIds || parseIdList(game[COL_NEXT]);
  return prevs.length > 0 || nexts.length > 0;
}

/** Undirected connected components among games with at least one explicit link endpoint in the edge. */
export function explicitLinkComponents(gamesById) {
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

export function wouldCreateCycle(gamesById, fromId, toId) {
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

export function assertDAG(gamesById) {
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

export function gameSortKey(g) {
  const d = g.teamsFirstPosted || g.mainDate || g.anchorDate || '';
  if (d) return d + 'T' + String(g.id || '');
  return '9999-' + String(g.id || '');
}

/** Topological order; tie-break by gameSortKey ascending. */
export function topologicalOrder(gameIds, gamesById) {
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
export function computeVersionDepths(gameIds, gamesById) {
  const order = topologicalOrder(gameIds, gamesById);
  const depth = {};
  for (const id of order) {
    const prevs = (gamesById[id]?.previousVersionIds || []).filter((p) => gameIds.includes(p));
    if (!prevs.length) depth[id] = 1;
    else depth[id] = Math.max(...prevs.map((p) => depth[p] || 1)) + 1;
  }
  return depth;
}

export function buildVersionTree(gameIds, gamesById) {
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
export function applyPrevListChange(allRows, gameId, newPrevList) {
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