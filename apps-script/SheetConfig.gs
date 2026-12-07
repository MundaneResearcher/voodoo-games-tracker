/** Tab names — do not rename formula tabs (Dashboard, By Teammate, etc.). */
var TAB_GAMES = 'Games';
var TAB_LINKS = 'All Links';
var TAB_LISTS = 'Lists';
var TAB_CHANGE_LOG = 'Change Log';

/** Static JSON mirrors in repo (meetings, history, tags) until moved to Sheet tabs. */
var REPO_RAW_BASE =
  'https://raw.githubusercontent.com/MundaneResearcher/voodoo-games-tracker/main/data/';

var CACHE_KEY_SITE = 'vgt_site_json_v1';
var CACHE_SECONDS = 60;

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

var SHEET_TZ_ = 'Asia/Karachi';

/** Normalize any sheet cell for JSON/build (Dates must not reach google.script.run). */
function cellToString_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    var s = Utilities.formatDate(v, SHEET_TZ_, 'yyyy-MM-dd HH:mm');
    if (s.slice(-6) === ' 00:00') return s.slice(0, 10);
    return s;
  }
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}

/** Last sheet row with a non-empty game ID (column A). Ignores checkbox-only trailing rows. */
function lastGamesIdRow_(sheet) {
  if (!sheet) return 1;
  var col = sheet.getRange('A:A').getValues();
  for (var i = col.length - 1; i >= 1; i--) {
    if (String(col[i][0] || '').trim()) return i + 1;
  }
  return 1;
}

function sheetToObjects_(sheet) {
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0];
  var isGames = sheet.getName() === TAB_GAMES;
  var idIdx = -1;
  var nameIdx = -1;
  if (isGames) {
    for (var h = 0; h < headers.length; h++) {
      var hn = cellToString_(headers[h]).trim();
      if (hn === 'ID') idIdx = h;
      if (hn === 'Game name') nameIdx = h;
    }
  }
  var out = [];
  for (var i = 1; i < values.length; i++) {
    if (isGames && idIdx >= 0 && nameIdx >= 0) {
      var id = cellToString_(values[i][idIdx]).trim();
      var gname = cellToString_(values[i][nameIdx]).trim();
      if (!id && !gname) continue;
    }
    var row = {};
    var empty = true;
    for (var j = 0; j < headers.length; j++) {
      var header = cellToString_(headers[j]);
      if (!header) continue;
      var cell = cellToString_(values[i][j]);
      row[header] = cell;
      if (cell !== '') empty = false;
    }
    if (!empty) out.push(row);
  }
  return out;
}

var TEXT_DATE_HEADERS_ = {
  'Status updated': true,
  'Stage date or last update': true,
  'Teams first posted': true,
  Date: true,
};

function formatTextDateColumns_(sheet, rowNum, headers) {
  if (!rowNum || rowNum < 1) return;
  for (var c = 0; c < headers.length; c++) {
    if (TEXT_DATE_HEADERS_[String(headers[c])]) {
      sheet.getRange(rowNum, c + 1).setNumberFormat('@');
    }
  }
}

/** Lists tab column from startRow through last non-empty row. */
function readListColumnDynamic_(tabName, col, startRow) {
  var sh = getSpreadsheet_().getSheetByName(tabName);
  if (!sh) return [];
  var last = sh.getLastRow();
  if (last < startRow) return [];
  var vals = sh.getRange(startRow, col, last, col).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var v = cellToString_(vals[i][0]).trim();
    if (v) out.push(v);
  }
  return out;
}

function readStatusList_() {
  return readListColumnDynamic_(TAB_LISTS, 1, 2);
}

function readPeopleList_() {
  return readListColumnDynamic_(TAB_LISTS, 7, 2);
}