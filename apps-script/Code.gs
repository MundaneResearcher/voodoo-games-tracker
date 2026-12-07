/**
 * Web app entry — use two deployments (see DEPLOY.md):
 * - Public read API: default URL, Anyone, execute as owner → returns JSON only for view=api
 * - Admin panel: second URL with view=admin, Only myself, execute as user
 */
function doGet(e) {
  var view = (e && e.parameter && e.parameter.view) || 'api';
  if (view === 'admin') {
    return HtmlService.createTemplateFromFile('Admin')
      .evaluate()
      .setTitle('Voodoo Games Tracker — Admin')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return publicApiResponse_();
}

/** No doPost on public deployment — writes go through Admin HtmlService (google.script.run). */