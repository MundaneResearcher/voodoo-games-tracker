/** Max bootstrap JSON before dropping embedded full game rows (lazy getGameRow). */
var BOOTSTRAP_JSON_LIMIT_ = 900000;

function jsonReturn_(obj) {
  try {
    return JSON.stringify(obj);
  } catch (serErr) {
    return JSON.stringify({ error: 'JSON.stringify failed: ' + serErr.message });
  }
}

function adminErrorReturn_(e) {
  return jsonReturn_({ error: e.message || String(e), stack: e.stack || '' });
}

function leanGameRow_(row) {
  var keys = [
    'ID',
    'Game name',
    'Status',
    'Made by',
    'Owners',
    'Contributors',
    'Teams first posted',
    'Stage date or last update',
    'Previous version IDs',
    'Next version IDs',
    'Good potential',
  ];
  var o = {};
  keys.forEach(function (k) {
    o[k] = row[k] != null ? row[k] : '';
  });
  return o;
}

function leanLinkRow_(row) {
  var keys = ['URL', 'Matched game ID', 'Game name', 'Category'];
  var o = {};
  keys.forEach(function (k) {
    o[k] = row[k] != null ? row[k] : '';
  });
  return o;
}