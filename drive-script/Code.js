/**
 * OrthoPortfolio → Google Drive
 *
 * This runs in YOUR Google account and saves the app's backups in YOUR Drive,
 * in a folder called "OrthoPortfolio backups". Only someone holding the secret
 * key below can use it, and all it can do is save and read these backups.
 *
 * The app fills in the key when you tap "Copy the script". Keep it private.
 */
var KEY = '__KEY__';
var ROOT_NAME = 'OrthoPortfolio backups';
var SCRIPT_VERSION = 1;

function doGet() {
  return reply_({ ok: true, app: 'orthoportfolio', script: SCRIPT_VERSION, message: 'Backup is switched on. Go back to OrthoPortfolio and paste this address there.' });
}

function doPost(e) {
  try {
    var q = JSON.parse(e.postData.contents);
    if (!KEY || KEY.indexOf('__') === 0 || !sameText_(String(q.key || ''), KEY)) return reply_({ ok: false, code: 'bad-key' });
    var actions = { status: status_, push: push_, pull: pull_, 'media-put': mediaPut_, 'media-get': mediaGet_, 'media-remove': mediaRemove_ };
    if (!actions[q.action]) return reply_({ ok: false, code: 'unknown-action' });
    return reply_(actions[q.action](q));
  } catch (err) {
    return reply_({ ok: false, code: 'script-error', message: String((err && err.message) || err) });
  }
}

/* ---------- actions ---------- */

function status_() {
  return { ok: true, script: SCRIPT_VERSION, versions: readList_(), folderUrl: folder_('root').getUrl() };
}

/** Save a new version. `base` is the version the app last saw; if another device saved since, say so. */
function push_(q) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var list = readList_();
    var latest = list.length ? list[list.length - 1] : null;
    if ((q.base || null) !== (latest ? latest.id : null)) return { ok: false, code: 'conflict', versions: list };
    var file = folder_('versions').createFile(Utilities.newBlob(q.payload, 'application/json', String(q.name)));
    var now = new Date().getTime();
    var entry = { id: file.getId(), t: latest ? Math.max(now, latest.t + 1) : now, n: Number(q.count) || 0, d: String(q.device || '').slice(0, 30), b: String(q.payload).length };
    list.push(entry);
    // If far fewer entries arrive than before, something may be wrong: keep every older version
    var most = 0;
    for (var i = 0; i < list.length; i++) most = Math.max(most, list[i].n);
    if (entry.n >= most * 0.7) list = prune_(list, entry.t);
    writeList_(list);
    return { ok: true, id: entry.id, versions: list };
  } finally {
    lock.releaseLock();
  }
}

function pull_(q) {
  var list = readList_();
  var id = q.id || (list.length ? list[list.length - 1].id : null);
  if (!id) return { ok: true, id: null, payload: null };
  var known = list.some(function (v) { return v.id === id; });
  if (!known) return { ok: false, code: 'not-found' };
  return { ok: true, id: id, payload: DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8') };
}

function mediaPut_(q) {
  var folder = folder_('media');
  var name = String(q.name);
  if (!folder.getFilesByName(name).hasNext()) folder.createFile(Utilities.newBlob(Utilities.base64Decode(q.base64), q.mime || 'application/octet-stream', name));
  return { ok: true };
}

function mediaGet_(q) {
  var it = folder_('media').getFilesByName(String(q.name));
  if (!it.hasNext()) return { ok: false, code: 'not-found' };
  return { ok: true, base64: Utilities.base64Encode(it.next().getBlob().getBytes()) };
}

/** Moves files to the Drive bin, where Google keeps them for a while before deleting them. */
function mediaRemove_(q) {
  var folder = folder_('media');
  (q.names || []).forEach(function (n) {
    var it = folder.getFilesByName(String(n));
    while (it.hasNext()) it.next().setTrashed(true);
  });
  return { ok: true };
}

/* ---------- which versions to keep (same rules as src/services/sync/retention.ts) ---------- */

var MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
var RULES = [[2 * HOUR, 10 * MIN], [DAY, 4 * HOUR], [9 * DAY, DAY], [36 * DAY, 7 * DAY], [100 * DAY, 30 * DAY]];

function keepTimes_(times, now) {
  var sorted = times.slice().sort(function (a, b) { return b - a; });
  var keep = {}, seen = {};
  if (!sorted.length) return keep;
  sorted.slice(0, 4).forEach(function (t) { keep[t] = true; });
  sorted.forEach(function (t) {
    var age = Math.max(0, now - t);
    for (var i = 0; i < RULES.length; i++) {
      if (age > RULES[i][0]) continue;
      var bucket = i + ':' + Math.floor(t / RULES[i][1]);
      if (!seen[bucket]) { seen[bucket] = true; keep[t] = true; }
      break;
    }
  });
  for (var j = 0; j < sorted.length; j++) if (now - sorted[j] >= 30 * DAY) { keep[sorted[j]] = true; break; }
  return keep;
}

function prune_(list, now) {
  var keep = keepTimes_(list.map(function (v) { return v.t; }), now);
  return list.filter(function (v) {
    if (keep[v.t]) return true;
    try { DriveApp.getFileById(v.id).setTrashed(true); } catch (err) { /* already gone */ }
    return false;
  });
}

/* ---------- storage helpers ---------- */

function folder_(which) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('folder-' + which);
  if (id) {
    try {
      var f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (err) { /* deleted by hand: make a new one */ }
  }
  var made = which === 'root' ? DriveApp.createFolder(ROOT_NAME) : folder_('root').createFolder(which === 'versions' ? 'Versions' : 'Recordings and files');
  props.setProperty('folder-' + which, made.getId());
  return made;
}

/** The list of versions, split into pieces because one property holds at most 9 KB. */
function readList_() {
  var props = PropertiesService.getScriptProperties();
  var n = Number(props.getProperty('list-n') || 0), text = '';
  for (var i = 0; i < n; i++) text += props.getProperty('list-' + i) || '';
  var list = text ? JSON.parse(text) : [];
  // Forget versions someone deleted from Drive by hand; the newest must really be there
  while (list.length) {
    try {
      if (!DriveApp.getFileById(list[list.length - 1].id).isTrashed()) break;
    } catch (err) { /* gone */ }
    list.pop();
  }
  return list;
}

function writeList_(list) {
  var props = PropertiesService.getScriptProperties();
  var text = JSON.stringify(list), size = 8000, n = Math.ceil(text.length / size);
  for (var i = 0; i < n; i++) props.setProperty('list-' + i, text.substr(i * size, size));
  props.setProperty('list-n', String(n));
}

function sameText_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function reply_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
