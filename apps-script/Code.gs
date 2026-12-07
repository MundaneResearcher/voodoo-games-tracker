/**
 * Web app entry — two deployments (see DEPLOY.md).
 * Public: default doGet → read-only JSON only. view=admin requires owner sign-in or "Not authorized".
 * Admin UI and google.script.run writes require isAuthorizedAdmin_() (active user === OWNER_EMAIL).
 */
function doGet(e) {
  var view = (e && e.parameter && e.parameter.view) || 'api';
  if (view === 'admin') {
    if (!isAuthorizedAdmin_()) {
      return notAuthorizedHtml_();
    }
    return HtmlService.createTemplateFromFile('Admin')
      .evaluate()
      .setTitle('Voodoo Games Tracker — Admin')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return publicApiResponse_();
}

/** No doPost — public deployment must stay read-only via HTTP. */