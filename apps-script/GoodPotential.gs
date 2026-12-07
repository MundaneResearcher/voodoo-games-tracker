/** Games tab: Good potential flag (independent of Status). */

var COL_GOOD_POTENTIAL_ = 'Good potential';

function parseGoodPotential_(raw) {
  if (raw === true) return true;
  if (raw === false) return false;
  return /^true$/i.test(String(raw || '').trim());
}

/** Append column at end if missing; checkbox validation on data rows. */
function ensureGoodPotentialColumn_() {
  var sh = getSpreadsheet_().getSheetByName(TAB_GAMES);
  if (!sh) return;
  var lastCol = sh.getLastColumn();
  var headers = sh
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return cellToString_(h).trim();
    });
  var colIdx = headers.indexOf(COL_GOOD_POTENTIAL_);
  if (colIdx < 0) {
    lastCol++;
    sh.getRange(1, lastCol).setValue(COL_GOOD_POTENTIAL_);
    colIdx = lastCol - 1;
  }
  var col = colIdx + 1;
  var lastRow = sh.getLastRow();
  if (lastRow < 2) return;
  var rule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
  sh.getRange(2, col, lastRow, col).setDataValidation(rule);
}