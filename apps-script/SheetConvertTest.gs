/** Run from editor function dropdown (owner session). */
function runSheetConvertSmoke() {
  assertAdmin_();
  runSheetConvertSmoke_();
  return jsonReturn_({ ok: true, message: 'runSheetConvertSmoke passed' });
}

function runSheetConvertSmoke_() {
  var noon = new Date('2026-10-13T07:21:00Z');
  var midnight = new Date('2026-12-06T19:00:00Z');
  assertEq_(cellToString_(midnight), '2026-12-06', 'midnight Date drops 00:00');
  assertEq_(cellToString_(noon).indexOf('2026-10-13'), 0, 'noon Date has date');
  assertEq_(cellToString_(42), '42', 'number');
  assertEq_(cellToString_(true), 'TRUE', 'boolean true');
  assertEq_(cellToString_(false), 'FALSE', 'boolean false');
  assertEq_(cellToString_(null), '', 'null');
  var row = { ID: 'VD-1', Status: new Date('2026-12-06T19:00:00Z'), Note: 99 };
  var safe = {};
  Object.keys(row).forEach(function (k) {
    safe[k] = cellToString_(row[k]);
  });
  assertEq_(safe.Status, '2026-12-06', 'row map Status');
  assertEq_(safe.Note, '99', 'row map number');
  Logger.log('runSheetConvertSmoke_: all passed');
}

function assertEq_(a, b, msg) {
  if (a !== b) throw new Error((msg || 'assert') + ' — got ' + a + ' expected ' + b);
}