/** Explicit version DAG columns + two-way sync (Apps Script). */

var COL_PREV_IDS_ = 'Previous version IDs';
var COL_NEXT_IDS_ = 'Next version IDs';

function ensureGameVersionColumns_() {
  var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
  if (!sh) return;
  var lastCol = sh.getLastColumn();
  var headers = sh
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return cellToString_(h).trim();
    });
  var changed = false;
  if (headers.indexOf(COL_PREV_IDS_) < 0) {
    lastCol++;
    sh.getRange(1, lastCol).setValue(COL_PREV_IDS_);
    headers.push(COL_PREV_IDS_);
    changed = true;
  }
  if (headers.indexOf(COL_NEXT_IDS_) < 0) {
    lastCol = sh.getLastColumn();
    lastCol++;
    sh.getRange(1, lastCol).setValue(COL_NEXT_IDS_);
    changed = true;
  }
  return changed;
}

function normalizeGameId_(raw) {
  var s = String(raw || '').trim().toUpperCase();
  if (!/^VD-\d{3}$/.test(s)) return '';
  return s;
}

function parseIdList_(raw) {
  if (raw === null || raw === undefined || raw === '') return [];
  var parts = String(raw)
    .split(/[,;]+/)
    .map(normalizeGameId_)
    .filter(function (x) {
      return x;
    });
  var seen = {};
  var out = [];
  parts.forEach(function (p) {
    if (!seen[p]) {
      seen[p] = true;
      out.push(p);
    }
  });
  return out;
}

function formatIdList_(ids) {
  var uniq = [];
  var seen = {};
  (ids || []).forEach(function (id) {
    var n = normalizeGameId_(id);
    if (n && !seen[n]) {
      seen[n] = true;
      uniq.push(n);
    }
  });
  uniq.sort(function (a, b) {
    return a.localeCompare(b, undefined, { numeric: true });
  });
  return uniq.join(', ');
}

function readAllGameVersionMaps_() {
  var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
  ensureGameVersionColumns_();
  var rows = sheetToObjects_(sh);
  var byId = {};
  rows.forEach(function (row) {
    var id = normalizeGameId_(row.ID);
    if (!id) return;
    byId[id] = {
      prev: parseIdList_(row[COL_PREV_IDS_]),
      next: parseIdList_(row[COL_NEXT_IDS_]),
    };
  });
  return { sheet: sh, rows: rows, byId: byId };
}

function buildDirectedEdgesFromMaps_(byId) {
  var edges = [];
  Object.keys(byId).forEach(function (id) {
    (byId[id].prev || []).forEach(function (p) {
      if (p && p !== id) edges.push([p, id]);
    });
  });
  return edges;
}

function assertVersionDag_(byId) {
  var adj = {};
  var ids = {};
  buildDirectedEdgesFromMaps_(byId).forEach(function (e) {
    ids[e[0]] = true;
    ids[e[1]] = true;
    if (!adj[e[0]]) adj[e[0]] = [];
    adj[e[0]].push(e[1]);
  });
  var state = {};
  Object.keys(ids).forEach(function (id) {
    state[id] = 0;
  });
  function dfs(u, onStack) {
    state[u] = 1;
    onStack[u] = true;
    var nx = adj[u] || [];
    for (var i = 0; i < nx.length; i++) {
      var v = nx[i];
      if (state[v] === 1 || onStack[v]) return true;
      if (state[v] === 0 && dfs(v, onStack)) return true;
    }
    state[u] = 2;
  onStack[u] = false;
    return false;
  }
  var keys = Object.keys(ids);
  for (var k = 0; k < keys.length; k++) {
    if (state[keys[k]] === 0 && dfs(keys[k], {})) {
      throw new Error('Version graph has a cycle (must be a DAG).');
    }
  }
}

function writeVersionMapsToSheet_(sh, byId, actionLabel, actorId) {
  var headers = sh
    .getRange(1, 1, 1, sh.getLastColumn())
    .getValues()[0]
    .map(function (h) {
      return cellToString_(h).trim();
    });
  var prevCol = headers.indexOf(COL_PREV_IDS_);
  var nextCol = headers.indexOf(COL_NEXT_IDS_);
  if (prevCol < 0 || nextCol < 0) throw new Error('Version columns missing');
  var ids = sh.getRange('A:A').getValues();
  for (var i = 1; i < ids.length; i++) {
    var id = normalizeGameId_(ids[i][0]);
    if (!id || !byId[id]) continue;
    var rowNum = i + 1;
    var oldP = sh.getRange(rowNum, prevCol + 1).getValue();
    var oldN = sh.getRange(rowNum, nextCol + 1).getValue();
    var newP = formatIdList_(byId[id].prev);
    var newN = formatIdList_(byId[id].next);
    if (String(oldP) !== newP) {
      logChange_(actionLabel, id, COL_PREV_IDS_, String(oldP), newP);
      sh.getRange(rowNum, prevCol + 1).setValue(newP);
    }
    if (String(oldN) !== newN) {
      logChange_(actionLabel, id, COL_NEXT_IDS_, String(oldN), newN);
      sh.getRange(rowNum, nextCol + 1).setValue(newN);
    }
  }
}

/**
 * Apply prev/next from payload for one game; keeps graph consistent and bidirectional.
 * payload may include COL_PREV_IDS_ and/or COL_NEXT_IDS_.
 */
function applyVersionLinksFromPayload_(payload, primaryId) {
  var data = readAllGameVersionMaps_();
  var byId = data.byId;
  var id = normalizeGameId_(primaryId);
  if (!byId[id]) throw new Error('Game not found: ' + id);

  if (payload[COL_PREV_IDS_] !== undefined) {
    applyPrevSetForGame_(byId, id, parseIdList_(payload[COL_PREV_IDS_]));
  } else if (payload[COL_NEXT_IDS_] !== undefined) {
    applyNextSetForGame_(byId, id, parseIdList_(payload[COL_NEXT_IDS_]));
  }

  Object.keys(byId).forEach(function (gid) {
    (byId[gid].prev || []).forEach(function (p) {
      if (!byId[p]) throw new Error('Unknown previous version: ' + p);
      if (p === gid) throw new Error('A game cannot link to itself.');
    });
    (byId[gid].next || []).forEach(function (n) {
      if (!byId[n]) throw new Error('Unknown next version: ' + n);
      if (n === gid) throw new Error('A game cannot link to itself.');
    });
  });

  reconcileNextFromPrev_(byId);
  assertVersionDag_(byId);
  writeVersionMapsToSheet_(data.sheet, byId, 'edit', id);
  return byId;
}

function reconcileNextFromPrev_(byId) {
  Object.keys(byId).forEach(function (k) {
    byId[k].next = [];
  });
  Object.keys(byId).forEach(function (k) {
    (byId[k].prev || []).forEach(function (p) {
      if (!byId[p]) return;
      if (byId[p].next.indexOf(k) < 0) byId[p].next.push(k);
    });
  });
}

function applyPrevSetForGame_(byId, id, newPrevList) {
  var oldPrev = {};
  Object.keys(byId).forEach(function (k) {
    oldPrev[k] = byId[k].prev.slice();
  });
  var newPrev = [];
  newPrevList.forEach(function (p) {
    p = normalizeGameId_(p);
    if (p) newPrev.push(p);
  });
  byId[id].prev = newPrev;
  Object.keys(byId).forEach(function (k) {
    byId[k].next = byId[k].next.filter(function (x) {
      return x !== id;
    });
  });
  newPrev.forEach(function (p) {
    if (!byId[p]) throw new Error('Unknown previous version: ' + p);
    if (p === id) throw new Error('A game cannot link to itself.');
    if (byId[p].next.indexOf(id) < 0) byId[p].next.push(id);
  });
}

function applyNextSetForGame_(byId, id, newNextList) {
  var oldNext = byId[id].next.slice();
  var newNext = [];
  newNextList.forEach(function (n) {
    n = normalizeGameId_(n);
    if (n) newNext.push(n);
  });
  oldNext.forEach(function (n) {
    if (newNext.indexOf(n) < 0) {
      byId[n].prev = byId[n].prev.filter(function (x) {
        return x !== id;
      });
    }
  });
  byId[id].next = newNext;
  newNext.forEach(function (n) {
    if (!byId[n]) throw new Error('Unknown next version: ' + n);
    if (n === id) throw new Error('A game cannot link to itself.');
    if (byId[n].prev.indexOf(id) < 0) byId[n].prev.push(id);
  });
}

function syncVersionFieldsOnGameSave_(payload, id) {
  if (payload[COL_PREV_IDS_] === undefined && payload[COL_NEXT_IDS_] === undefined) {
    ensureGameVersionColumns_();
    return;
  }
  applyVersionLinksFromPayload_(payload, id);
  payload[COL_PREV_IDS_] = undefined;
  payload[COL_NEXT_IDS_] = undefined;
}

function seedVersionChainsFromNames() {
  assertAdmin_();
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    ensureGameVersionColumns_();
    var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
    var rows = sheetToObjects_(sh);
    var byFam = {};
    rows.forEach(function (row) {
      var id = normalizeGameId_(row.ID);
      if (!id) return;
      var prev = parseIdList_(row[COL_PREV_IDS_]);
      var next = parseIdList_(row[COL_NEXT_IDS_]);
      if (prev.length || next.length) return;
      var name = String(row['Game name'] || '');
      var fam = versionFamilyKey_(name);
      if (!byFam[fam]) byFam[fam] = [];
      byFam[fam].push(row);
    });
    var data = readAllGameVersionMaps_();
    var byId = data.byId;
    var chains = 0;
    Object.keys(byFam).forEach(function (fam) {
      var list = byFam[fam];
      if (list.length < 2) return;
      var skipFam = false;
      list.forEach(function (row) {
        if (parseIdList_(row[COL_PREV_IDS_]).length || parseIdList_(row[COL_NEXT_IDS_]).length) skipFam = true;
      });
      if (skipFam) return;
      list.sort(function (a, b) {
        var da = String(a['Teams first posted'] || a.ID);
        var db = String(b['Teams first posted'] || b.ID);
        if (da !== db) return da.localeCompare(db);
        return String(a.ID).localeCompare(String(b.ID), undefined, { numeric: true });
      });
      for (var i = 1; i < list.length; i++) {
        var newer = normalizeGameId_(list[i].ID);
        var older = normalizeGameId_(list[i - 1].ID);
        applyPrevSetForGame_(byId, newer, [older]);
      }
      chains++;
    });
    reconcileNextFromPrev_(byId);
    assertVersionDag_(byId);
    writeVersionMapsToSheet_(sh, byId, 'seed_versions', 'seed');
    invalidatePublicCache_();
    return jsonReturn_({ ok: true, familiesChained: chains });
  } catch (e) {
    return adminErrorReturn_(e);
  } finally {
    lock.releaseLock();
  }
}

function versionFamilyKey_(name) {
  var base = String(name || '')
    .replace(/\s*\(.*?v\d+.*?\)\s*$/i, '')
    .replace(/\s+v\d+(\.\d+)?$/i, '')
    .replace(/\s+V\d+(\.\d+)?$/i, '')
    .trim();
  return base || name;
}