/** Run from editor function dropdown (owner session). */
function runSheetConvertSmoke() {
  assertAdmin_();
  runSheetConvertSmoke_();
  return jsonReturn_({ ok: true, message: 'runSheetConvertSmoke passed' });
}

function runSheetConvertSmoke_() {
  var midnightUtc = new Date('2026-12-06T19:00:00Z');
  var noonUtc = new Date('2026-10-13T07:21:00Z');
  var midnightStr = cellToString_(midnightUtc);
  assertTrue_(/^\d{4}-\d{2}-\d{2}$/.test(midnightStr), 'midnight Date is date-only, got ' + midnightStr);
  assertTrue_(noonStrHasDate_(cellToString_(noonUtc), '2026-10-13'), 'noon Date contains calendar day');
  assertEq_(cellToString_(42), '42', 'number');
  assertEq_(cellToString_(true), 'TRUE', 'boolean true');
  assertEq_(cellToString_(false), 'FALSE', 'boolean false');
  assertEq_(cellToString_(null), '', 'null');
  var row = { ID: 'VD-1', Status: new Date('2026-12-06T19:00:00Z'), Note: 99 };
  var safe = {};
  Object.keys(row).forEach(function (k) {
    safe[k] = cellToString_(row[k]);
  });
  assertTrue_(/^\d{4}-\d{2}-\d{2}$/.test(safe.Status), 'row Status string');
  assertEq_(safe.Note, '99', 'row map number');
  Logger.log('runSheetConvertSmoke_: all passed');
}

function noonStrHasDate_(s, prefix) {
  return String(s).indexOf(prefix) === 0;
}

function assertTrue_(cond, msg) {
  if (!cond) throw new Error(msg || 'assertTrue failed');
}

function assertEq_(a, b, msg) {
  if (a !== b) throw new Error((msg || 'assert') + ' — got ' + a + ' expected ' + b);
}