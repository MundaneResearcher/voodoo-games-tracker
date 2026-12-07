function getAdminBootstrap() {
  assertAdmin_();
  var ss = getSpreadsheet_();
  var gameSh = ss.getSheetByName(TAB_GAMES);
  var linkSh = ss.getSheetByName(TAB_LINKS);
  return {
    games: sheetToObjects_(gameSh),
    links: sheetToObjects_(linkSh),
    gameHeaders: headerRow_(gameSh),
    linkHeaders: headerRow_(linkSh),
    statuses: readListColumn_(TAB_LISTS, 1, 2, 11),
    people: readListColumn_(TAB_LISTS, 7, 2, 24),
    changeLog: getChangeLogRows_(50),
    nextGameId: nextGameId_(),
  };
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

function readListColumn_(tab, col, startRow, endRow) {
  var sh = getSpreadsheet_().getSheetByName(tab);
  if (!sh) return [];
  var vals = sh.getRange(startRow, col, endRow - startRow + 1, 1).getValues();
  return vals.map(function (r) { return cellToString_(r[0]).trim(); }).filter(Boolean);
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
      row = sh.getRange(rowNum, 1, 1, headers.length).getValues()[0];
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
    for (var c = 0; c < headers.length; c++) {
      var h = String(headers[c] || '').trim();
      if (!h || payload[h] === undefined) continue;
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
    invalidatePublicCache_();
    return { ok: true, id: id };
  } finally {
    lock.releaseLock();
  }
}

function deleteGameById(id) {
  assertAdmin_();
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
    var rowNum = findRowById_(sh, id);
    if (rowNum < 0) throw new Error('Game not found: ' + id);
    var old = sh.getRange(rowNum, 1, 1, sh.getLastColumn()).getValues()[0];
    sh.deleteRow(rowNum);
    logChange_('delete', id, 'row', JSON.stringify(old), '');
    invalidatePublicCache_();
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function bulkSetStatus(ids, status) {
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
  return { ok: true };
}

function saveLinkRow(payload) {
  assertAdmin_();
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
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
      row = sh.getRange(rowNum, 1, 1, headers.length).getValues()[0];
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
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function deleteLinkByUrl(url) {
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
  var sh = getSpreadsheet_().getSheetByName(TAB_LISTS);
  var col = kind === 'people' ? 7 : 1;
  var start = 2;
  sh.getRange(start, col, 50, 1).clearContent();
  var rows = values.map(function (v) { return [v]; });
  if (rows.length) sh.getRange(start, col, start + rows.length - 1, 1).setValues(rows);
  logChange_('update_list', kind, 'values', '', values.join('|'));
  invalidatePublicCache_();
  return { ok: true };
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
  return getChangeLogRows_(limit || 50);
}