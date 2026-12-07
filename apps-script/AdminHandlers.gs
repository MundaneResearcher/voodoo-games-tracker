function getAdminBootstrap() {
  assertAdmin_();
  try {
    ensureGameVersionColumns_();
    ensureGoodPotentialColumn_();
    var ss = getSpreadsheet_();
    var gameSh = ss.getSheetByName(TAB_GAMES);
    var linkSh = ss.getSheetByName(TAB_LINKS);
    var gamesAll = sheetToObjects_(gameSh);
    var linksAll = sheetToObjects_(linkSh);
    var payload = {
      gamesLean: gamesAll.map(leanGameRow_),
      linksLean: linksAll.map(leanLinkRow_),
      gameHeaders: headerRow_(gameSh),
      linkHeaders: headerRow_(linkSh),
      statuses: readStatusList_(),
      people: readPeopleList_(),
      changeLog: getChangeLogRows_(50),
      nextGameId: nextGameId_(),
      gamesFull: false,
    };
    var withFull = JSON.parse(JSON.stringify(payload));
    withFull.games = gamesAll;
    withFull.links = linksAll;
    withFull.gamesFull = true;
    if (JSON.stringify(withFull).length <= BOOTSTRAP_JSON_LIMIT_) {
      return jsonReturn_(withFull);
    }
    return jsonReturn_(payload);
  } catch (e) {
    return adminErrorReturn_(e);
  }
}

function getGameRow(id) {
  assertAdmin_();
  try {
    var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
    var rows = sheetToObjects_(sh);
    var want = String(id || '').trim();
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].ID).trim() === want) {
        return jsonReturn_({ game: rows[i], gameHeaders: headerRow_(sh) });
      }
    }
    return jsonReturn_({ error: 'Game not found: ' + want });
  } catch (e) {
    return adminErrorReturn_(e);
  }
}

function getLinkRow(url) {
  assertAdmin_();
  try {
    var sh = getSpreadsheet_().getSheetByName(TAB_LINKS);
    var rows = sheetToObjects_(sh);
    var want = String(url || '').trim();
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].URL).trim() === want) {
        return jsonReturn_({ link: rows[i], linkHeaders: headerRow_(sh) });
      }
    }
    return jsonReturn_({ error: 'Link not found' });
  } catch (e) {
    return adminErrorReturn_(e);
  }
}

function headerRow_(sheet) {
  if (!sheet || sheet.getLastColumn() < 1) return [];
  return sheet
    .getRange(1, 1, 1, sheet.getLastColumn())
    .getValues()[0]
    .map(function (h) {
      return cellToString_(h).trim();
    })
    .filter(Boolean);
}

function previewNextGameId() {
  assertAdmin_();
  return nextGameId_();
}

function findRowById_(sheet, id) {
  var col = sheet.getRange('A:A').getValues();
  for (var i = 1; i < col.length; i++) {
    if (String(col[i][0]).trim() === id) return i + 1;
  }
  return -1;
}

function nextGameId_() {
  var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
  var vals = sh.getRange('A2:A').getValues();
  var max = 0;
  vals.forEach(function (r) {
    var m = String(r[0]).match(/^VD-(\d+)$/i);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return 'VD-' + String(max + 1).padStart(3, '0');
}

function saveGameRow(payload) {
  assertAdmin_();
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    return saveGameRow_(payload);
  } catch (e) {
    return adminErrorReturn_(e);
  } finally {
    lock.releaseLock();
  }
}

function saveGameRow_(payload) {
    ensureGameVersionColumns_();
    ensureGoodPotentialColumn_();
    var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var id = String(payload.ID || payload.id || '').trim();
    var isNew = false;
    if (!id) {
      id = nextGameId_();
      payload.ID = id;
      isNew = true;
    }
    var rowNum = findRowById_(sh, id);
    var row;
    if (rowNum > 0) {
      row = sh.getRange(rowNum, 1, 1, headers.length).getValues()[0].map(cellToString_);
    } else {
      row = headers.map(function () {
        return '';
      });
      isNew = true;
    }
    var action = isNew ? 'create' : 'edit';
    var statusCol = headers.indexOf('Status');
    var statusUpdatedCol = headers.indexOf('Status updated');
    var oldStatus = statusCol >= 0 ? row[statusCol] : '';
    var newStatus = payload.Status !== undefined ? payload.Status : oldStatus;
  if (
      statusCol >= 0 &&
      statusUpdatedCol >= 0 &&
      String(oldStatus) !== String(newStatus) &&
      payload['Status updated'] === undefined
    ) {
      payload['Status updated'] = Utilities.formatDate(
        new Date(),
        Session.getScriptTimeZone() || 'Etc/GMT',
        'yyyy-MM-dd',
      );
    }
    var versionPrevPayload = payload[COL_PREV_IDS_];
    var versionNextPayload = payload[COL_NEXT_IDS_];
    for (var c = 0; c < headers.length; c++) {
      var h = String(headers[c] || '').trim();
      if (!h || payload[h] === undefined) continue;
      if (h === COL_PREV_IDS_ || h === COL_NEXT_IDS_) continue;
      var newVal = payload[h];
      var oldVal = row[c];
      if (String(oldVal) === String(newVal)) continue;
      logChange_(action, id, h, String(oldVal), String(newVal));
      row[c] = newVal;
    }
    if (String(row[0]).trim() === '') row[0] = id;
    var writtenRow = rowNum;
    if (rowNum > 0) {
      sh.getRange(rowNum, 1, 1, headers.length).setValues([row]);
    } else {
      sh.appendRow(row);
      writtenRow = sh.getLastRow();
    }
    formatTextDateColumns_(sh, writtenRow, headers);
    if (versionPrevPayload !== undefined || versionNextPayload !== undefined) {
      var versionPatch = {};
      if (versionPrevPayload !== undefined) versionPatch[COL_PREV_IDS_] = versionPrevPayload;
      if (versionNextPayload !== undefined) versionPatch[COL_NEXT_IDS_] = versionNextPayload;
      applyVersionLinksFromPayload_(versionPatch, id);
    }
    invalidatePublicCache_();
    return jsonReturn_({ ok: true, id: id });
}

function deleteGameById(id) {
  assertAdmin_();
  try {
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
      var rowNum = findRowById_(sh, id);
      if (rowNum < 0) throw new Error('Game not found: ' + id);
      var old = sh.getRange(rowNum, 1, 1, sh.getLastColumn()).getValues()[0].map(cellToString_);
      sh.deleteRow(rowNum);
      logChange_('delete', id, 'row', old.join('|'), '');
      invalidatePublicCache_();
      return jsonReturn_({ ok: true });
    } finally {
      lock.releaseLock();
    }
  } catch (e) {
    return adminErrorReturn_(e);
  }
}

function bulkSetStatus(ids, status) {
  assertAdmin_();
  try {
    bulkSetStatus_(ids, status);
    return jsonReturn_({ ok: true });
  } catch (e) {
    return adminErrorReturn_(e);
  }
}

function bulkSetStatus_(ids, status) {
  assertAdmin_();
  ids.forEach(function (id) {
    var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
    var rowNum = findRowById_(sh, id);
    if (rowNum < 0) return;
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var statusCol = headers.indexOf('Status') + 1;
    if (statusCol < 1) return;
    var old = sh.getRange(rowNum, statusCol).getValue();
    sh.getRange(rowNum, statusCol).setValue(status);
    logChange_('bulk_status', id, 'Status', String(old), String(status));
  });
  invalidatePublicCache_();
}

function saveLinkRow(payload) {
  assertAdmin_();
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    return saveLinkRow_(payload);
  } catch (e) {
    return adminErrorReturn_(e);
  } finally {
    lock.releaseLock();
  }
}

function saveLinkRow_(payload) {
    var sh = getSpreadsheet_().getSheetByName(TAB_LINKS);
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    var url = String(payload.URL || '').trim();
    var rowNum = -1;
    if (url) {
      var urls = sh.getRange('A:A').getValues();
      for (var i = 1; i < urls.length; i++) {
        if (String(urls[i][0]).trim() === url) {
          rowNum = i + 1;
          break;
        }
      }
    }
    var isNew = rowNum < 1;
    var row;
    if (rowNum > 0) {
      row = sh.getRange(rowNum, 1, 1, headers.length).getValues()[0].map(cellToString_);
    } else {
      row = headers.map(function () {
        return '';
      });
    }
    var gameId = payload['Matched game ID'] || '';
    var action = isNew ? 'create_link' : 'edit_link';
    for (var c = 0; c < headers.length; c++) {
      var h = String(headers[c] || '').trim();
      if (!h || payload[h] === undefined) continue;
      var newVal = payload[h];
      var oldVal = row[c];
      if (String(oldVal) === String(newVal)) continue;
      logChange_(action, gameId, h, String(oldVal), String(newVal));
      row[c] = newVal;
    }
    var writtenRow = rowNum;
    if (rowNum > 0) {
      sh.getRange(rowNum, 1, 1, headers.length).setValues([row]);
    } else {
      sh.appendRow(row);
      writtenRow = sh.getLastRow();
    }
    formatTextDateColumns_(sh, writtenRow, headers);
    invalidatePublicCache_();
    return jsonReturn_({ ok: true });
}

function deleteLinkByUrl(url) {
  assertAdmin_();
  try {
    deleteLinkByUrl_(url);
    return jsonReturn_({ ok: true });
  } catch (e) {
    return adminErrorReturn_(e);
  }
}

function deleteLinkByUrl_(url) {
  assertAdmin_();
  var sh = getSpreadsheet_().getSheetByName(TAB_LINKS);
  var urls = sh.getRange('A:A').getValues();
  for (var i = 1; i < urls.length; i++) {
    if (String(urls[i][0]).trim() === url) {
      sh.deleteRow(i + 1);
      logChange_('delete_link', '', 'URL', url, '');
      invalidatePublicCache_();
      return { ok: true };
    }
  }
  throw new Error('Link not found');
}

function updateListValues(kind, values) {
  assertAdmin_();
  try {
    updateListValues_(kind, values);
    return jsonReturn_({ ok: true });
  } catch (e) {
    return adminErrorReturn_(e);
  }
}

function updateListValues_(kind, values) {
  assertAdmin_();
  var sh = getSpreadsheet_().getSheetByName(TAB_LISTS);
  var col = kind === 'people' ? 7 : 1;
  var start = 2;
  var last = Math.max(start, sh.getLastRow());
  if (last >= start) sh.getRange(start, col, last, col).clearContent();
  var rows = values.map(function (v) {
    return [v];
  });
  if (rows.length) sh.getRange(start, col, start + rows.length - 1, col).setValues(rows);
  logChange_('update_list', kind, 'values', '', values.join('|'));
  invalidatePublicCache_();
}

function getChangeLogRows_(limit) {
  assertAdmin_();
  var sh = ensureChangeLogSheet_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var start = Math.max(2, last - limit + 1);
  var vals = sh.getRange(start, 1, last, 6).getValues();
  return vals.map(function (r) {
    return {
      timestamp: cellToString_(r[0]),
      action: cellToString_(r[1]),
      id: cellToString_(r[2]),
      field: cellToString_(r[3]),
      oldValue: cellToString_(r[4]),
      newValue: cellToString_(r[5]),
    };
  }).reverse();
}

function ensureChangeLogSheet_() {
  assertAdmin_();
  var ss = getSpreadsheet_();
  var sh = ss.getSheetByName(TAB_CHANGE_LOG);
  if (!sh) {
    sh = ss.insertSheet(TAB_CHANGE_LOG);
    sh.appendRow(['Timestamp', 'Action', 'ID', 'Field', 'Old value', 'New value']);
  }
  return sh;
}

function logChange_(action, id, field, oldVal, newVal) {
  assertAdmin_();
  var sh = ensureChangeLogSheet_();
  sh.appendRow([new Date(), action, id, field, oldVal, newVal]);
}

/** Client-callable change log (google.script.run cannot rely on trailing underscore). */
function getChangeLog(limit) {
  assertAdmin_();
  try {
    return jsonReturn_({ changeLog: getChangeLogRows_(limit || 50) });
  } catch (e) {
    return adminErrorReturn_(e);
  }
}