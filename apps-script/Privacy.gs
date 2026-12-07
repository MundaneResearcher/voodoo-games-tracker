var EMAIL_RE_ = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
var MAILTO_RE_ = /mailto:[^\s)\]"']+/gi;
var MEET_RE_ = /https?:\/\/(meet\.google\.com|calendar\.google\.com)[^\s)\]"']*/gi;
var SCRIBBL_RE_ = /https?:\/\/[^\s)\]"']*scribbl[^\s)\]"']*/gi;
var PAYMENT_RE_ =
  /\$[\d,]+(?:\.\d{2})?|\b(?:fee|bonus|payment|contract|co-signature|signed contract)\b/gi;

function stripPrivateText_(text) {
  if (text === null || text === undefined) return '';
  var s = String(text);
  s = s.replace(MAILTO_RE_, '[redacted]');
  s = s.replace(EMAIL_RE_, '[redacted]');
  s = s.replace(MEET_RE_, '[redacted]');
  s = s.replace(SCRIBBL_RE_, '[redacted]');
  s = s.replace(PAYMENT_RE_, function (m) {
    return m.indexOf('$') === 0 ? '[amount redacted]' : '[redacted]';
  });
  return s.trim();
}