/** Games tab: Good potential flag (independent of Status). */

var COL_GOOD_POTENTIAL_ = 'Good potential';
var GP_VAL_ROW_PROP_ = 'vgt_gpValLastRow';

function parseGoodPotential_(raw) {
  if (raw === true) return true;
  if (raw === false) return false;
  return /^true$/i.test(String(raw || '').trim());
}

function goodPotentialColIndex_(sh) {
  var lastCol = sh.getLastColumn();
  if (lastCol < 1) return -1;
  var headers = sh
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return cellToString_(h).trim();
    });
  return headers.indexOf(COL_GOOD_POTENTIAL_);
}

function checkboxValidationOnCell_(cell) {
  try {
    var v = cell.getDataValidation();
    if (!v) return false;
    return v.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.CHECKBOX;
  } catch (e) {
    return false;
  }
}

/**
 * Append column if missing; checkbox validation only on rows with a game ID.
 * Idempotent: skips when column exists and all ID rows through lastGamesIdRow_ already validated.
 */
function ensureGoodPotentialColumn_() {
  var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
  if (!sh) return false;
  var lastIdRow = lastGamesIdRow_(sh);
  var colIdx = goodPotentialColIndex_(sh);
  var addedCol = false;
  if (colIdx < 0) {
    var nextCol = sh.getLastColumn() + 1;
    sh.getRange(1, nextCol).setValue(COL_GOOD_POTENTIAL_);
    colIdx = nextCol - 1;
    addedCol = true;
  }
  var col = colIdx + 1;
  var props = PropertiesService.getDocumentProperties();
  var prevValRow = parseInt(props.getProperty(GP_VAL_ROW_PROP_) || '0', 10);
  if (!addedCol && lastIdRow <= prevValRow && lastIdRow >= 2 && checkboxValidationOnCell_(sh.getRange(2, col))) {
    return false;
  }
  if (lastIdRow < 2) return addedCol;
  var rule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
  var fromRow = addedCol ? 2 : Math.max(2, prevValRow + 1);
  if (fromRow > lastIdRow) fromRow = 2;
  if (addedCol || fromRow <= lastIdRow) {
    sh.getRange(fromRow, col, lastIdRow, col).setDataValidation(rule);
    props.setProperty(GP_VAL_ROW_PROP_, String(lastIdRow));
  }
  return addedCol || fromRow <= lastIdRow;
}

/** Admin: clear trailing rows with empty ID + name (e.g. checkbox-only FALSE). Does not delete rows with IDs. */
function cleanupBlankGameRows() {
  assertAdmin_();
  try {
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var n = cleanupBlankGameRows_();
      invalidatePublicCache_();
      return jsonReturn_({ ok: true, cleared: n });
    } finally {
      lock.releaseLock();
    }
  } catch (e) {
    return adminErrorReturn_(e);
  }
}

function cleanupBlankGameRows_() {
  var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
  if (!sh) return 0;
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return 0;
  var width = Math.max(sh.getLastColumn(), 1);
  var values = sh.getRange(1, 1, lastRow, width).getValues();
  var headers = values[0].map(function (h) {
    return cellToString_(h).trim();
  });
  var idIdx = headers.indexOf('ID');
  var nameIdx = headers.indexOf('Game name');
  if (idIdx < 0) idIdx = 0;
  var cleared = 0;
  for (var i = 1; i < values.length; i++) {
    var id = idIdx >= 0 ? cellToString_(values[i][idIdx]).trim() : '';
    var name = nameIdx >= 0 ? cellToString_(values[i][nameIdx]).trim() : '';
    if (id || name) continue;
    var rowEmptyish = true;
    for (var j = 0; j < values[i].length; j++) {
      var v = values[i][j];
      if (v === '' || v === null || v === undefined) continue;
      if (v === false) continue;
      if (typeof v === 'boolean' && !v) continue;
      if (String(v).trim() === '' || /^false$/i.test(String(v).trim())) continue;
      rowEmptyish = false;
      break;
    }
    if (!rowEmptyish) continue;
    sh.getRange(i + 1, 1, i + 1, width).clearContent();
    cleared++;
  }
  if (cleared > 0) {
    PropertiesService.getDocumentProperties().setProperty(GP_VAL_ROW_PROP_, String(lastGamesIdRow_(sh)));
  }
  return cleared;
}