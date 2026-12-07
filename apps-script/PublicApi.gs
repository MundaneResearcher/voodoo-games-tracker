function publicApiResponse_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get(CACHE_KEY_SITE);
  if (cached) {
    return ContentService.createTextOutput(cached).setMimeType(ContentService.MimeType.JSON);
  }
  var site = buildSiteJson_();
  site.dataSource = 'live';
  var json = JSON.stringify(site);
  cache.put(CACHE_KEY_SITE, json, CACHE_SECONDS);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function invalidatePublicCache_() {
  CacheService.getScriptCache().remove(CACHE_KEY_SITE);
}