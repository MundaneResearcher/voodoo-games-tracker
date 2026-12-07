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