/** Script property key — set in Apps Script editor (never commit a value). */
var PROP_OWNER_EMAIL = 'OWNER_EMAIL';

/**
 * Canonical spreadsheet owner email for admin checks (lowercase).
 * Prefer Script Property OWNER_EMAIL; else effective user when the property is unset.
 */
function getOwnerEmail_() {
  var stored = PropertiesService.getScriptProperties().getProperty(PROP_OWNER_EMAIL);
  if (stored && String(stored).trim()) {
    return String(stored).trim().toLowerCase();
  }
  var effective = Session.getEffectiveUser().getEmail();
  return effective ? String(effective).trim().toLowerCase() : '';
}

/** True only when a signed-in Google user is the configured owner. */
function isAuthorizedAdmin_() {
  var active = Session.getActiveUser().getEmail();
  if (!active || !String(active).trim()) {
    return false;
  }
  var owner = getOwnerEmail_();
  if (!owner) {
    return false;
  }
  return String(active).trim().toLowerCase() === owner;
}

/** First line of every admin RPC and before serving Admin HTML. */
function assertAdmin_() {
  if (!isAuthorizedAdmin_()) {
    throw new Error('Not authorized');
  }
}

function notAuthorizedHtml_() {
  return HtmlService.createHtmlOutput('<!DOCTYPE html><html><body><p>Not authorized</p></body></html>')
    .setTitle('Not authorized')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DENY);
}