/** Chunk size under CacheService 100KB value limit (UTF-16 safe margin). */
var CACHE_CHUNK_CHARS_ = 90000;

function readSiteJsonFromCache_() {
  try {
    var cache = CacheService.getScriptCache();
    var legacy = cache.get(CACHE_KEY_SITE);
    if (legacy) {
      return legacy;
    }
    var nStr = cache.get(CACHE_KEY_SITE + ':chunks');
    if (!nStr) {
      return null;
    }
    var n = parseInt(nStr, 10);
    if (!n || n < 1) {
      return null;
    }
    var keys = [];
    for (var i = 0; i < n; i++) {
      keys.push(CACHE_KEY_SITE + ':c' + i);
    }
    var parts = cache.getAll(keys);
    var json = '';
    for (var j = 0; j < n; j++) {
      var part = parts[CACHE_KEY_SITE + ':c' + j];
      if (part == null || part === '') {
        return null;
      }
      json += part;
    }
    return json;
  } catch (e) {
    return null;
  }
}

function writeSiteJsonToCache_(json) {
  try {
    var cache = CacheService.getScriptCache();
    cache.remove(CACHE_KEY_SITE);
    var chunkSize = CACHE_CHUNK_CHARS_;
    var n = Math.ceil(json.length / chunkSize);
    if (n <= 1 && json.length <= CACHE_CHUNK_CHARS_) {
      cache.put(CACHE_KEY_SITE + ':chunks', '1', CACHE_SECONDS);
      cache.put(CACHE_KEY_SITE + ':c0', json, CACHE_SECONDS);
      cache.put(CACHE_KEY_SITE + ':chunks_prev', '1', CACHE_SECONDS);
      return;
    }
    var batch = {};
    batch[CACHE_KEY_SITE + ':chunks'] = String(n);
    for (var i = 0; i < n; i++) {
      batch[CACHE_KEY_SITE + ':c' + i] = json.substring(i * chunkSize, (i + 1) * chunkSize);
    }
    cache.putAll(batch, CACHE_SECONDS);
    var prev = parseInt(cache.get(CACHE_KEY_SITE + ':chunks_prev') || '0', 10);
    for (var k = n; k < prev; k++) {
      cache.remove(CACHE_KEY_SITE + ':c' + k);
    }
    cache.put(CACHE_KEY_SITE + ':chunks_prev', String(n), CACHE_SECONDS);
  } catch (e) {
    // Cache is best-effort — live response still succeeds without it.
  }
}

function publicApiResponse_() {
  var json = readSiteJsonFromCache_();
  if (!json) {
    var site = buildSiteJson_();
    site.dataSource = 'live';
    json = JSON.stringify(site);
    writeSiteJsonToCache_(json);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function invalidatePublicCache_() {
  try {
    var cache = CacheService.getScriptCache();
    var nStr = cache.get(CACHE_KEY_SITE + ':chunks');
    var n = parseInt(nStr || '0', 10);
    var prev = parseInt(cache.get(CACHE_KEY_SITE + ':chunks_prev') || '0', 10);
    var max = Math.max(n, prev, 32);
    cache.remove(CACHE_KEY_SITE);
    cache.remove(CACHE_KEY_SITE + ':chunks');
    cache.remove(CACHE_KEY_SITE + ':chunks_prev');
    for (var i = 0; i < max; i++) {
      cache.remove(CACHE_KEY_SITE + ':c' + i);
    }
  } catch (e) {
    // ignore
  }
}