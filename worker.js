/* Background worker: loads Life Hub data from the private GitHub repo, runs actions with the backend logic,
   and saves each change as one commit. Keys arrive from the page at start-up; nothing is stored here. */
importScripts('lh-engine.js', 'backend.js', 'share-filter.js');
var E = self.LHEngine, CFG = {}, ST = { head: null, tree: null, files: {} }, SHARE = { sha: null, text: null };
var HEALTH_ACTIONS = ['addAppointment', 'updateAppointment', 'markAppointmentDone', 'removeAppointment', 'logHealth', 'setHealthProfile'];

/* ---------- GitHub REST (synchronous: allowed in workers, keeps the backend code unchanged) ---------- */
function NetErr(m) { var e = new Error(m); e.net = true; return e; }
function gh(method, path, body, accept) {
  var x = new XMLHttpRequest(), url = 'https://api.github.com' + path + (method === 'GET' ? (path.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now() : '');
  x.open(method, url, false);
  x.setRequestHeader('Authorization', 'Bearer ' + CFG.token);
  x.setRequestHeader('Accept', accept || 'application/vnd.github+json');
  x.setRequestHeader('X-GitHub-Api-Version', '2022-11-28');
  if (body) x.setRequestHeader('Content-Type', 'application/json');
  try { x.send(body ? JSON.stringify(body) : null); } catch (e) { throw NetErr('No connection'); }
  if (x.status === 0) throw NetErr('No connection');
  var j = null; try { j = JSON.parse(x.responseText); } catch (e) {}
  return { status: x.status, json: j, text: x.responseText };
}
function ghOk(r, what) {
  if (r.status === 401) { var tk = String(CFG.token || ''); throw new Error('GitHub token not accepted (app v15; the saved token ' + (!tk ? 'is empty' : /^(github_pat_|gh[pousr]_)/.test(tk) ? 'looks like a GitHub token, ' + tk.length + ' characters' : 'is not a GitHub token') + '). Make a new one, then Settings > Keys on this device.'); }
  if (r.status === 403 && /rate limit/i.test(r.text)) throw new Error('GitHub says slow down. Try again in a few minutes.');
  if (r.status === 404) throw new Error(what + ': not found. Check the token can see the repo.');
  if (r.status >= 300) throw new Error(what + ' failed (' + r.status + ')');
  return r.json;
}
var repo = function (name) { return '/repos/' + CFG.owner + '/' + name; };
function b64utf8(b64) { var b = atob(b64.replace(/\n/g, '')), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new TextDecoder().decode(u); }
function utf8b64(s) { var u = new TextEncoder().encode(s), b = ''; for (var i = 0; i < u.length; i += 0x8000) b += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(b); }
// git blob id, so files we just wrote are not downloaded again
function gitSha(text) {
  var m = new TextEncoder().encode(text), pre = new TextEncoder().encode('blob ' + m.length + '\0'), b = new Uint8Array(pre.length + m.length); b.set(pre); b.set(m, pre.length);
  var n = b.length, w = new Uint32Array(((n + 8 >> 6) + 1) * 16), i;
  for (i = 0; i < n; i++) w[i >> 2] |= b[i] << (24 - (i % 4) * 8);
  w[n >> 2] |= 0x80 << (24 - (n % 4) * 8); w[w.length - 1] = n * 8;
  var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0, W = new Uint32Array(80);
  for (var o = 0; o < w.length; o += 16) {
    for (i = 0; i < 16; i++) W[i] = w[o + i];
    for (i = 16; i < 80; i++) { var t = W[i - 3] ^ W[i - 8] ^ W[i - 14] ^ W[i - 16]; W[i] = (t << 1) | (t >>> 31); }
    var a = h0, bb = h1, c = h2, d = h3, e = h4;
    for (i = 0; i < 80; i++) {
      var f, k; if (i < 20) { f = (bb & c) | (~bb & d); k = 0x5A827999; } else if (i < 40) { f = bb ^ c ^ d; k = 0x6ED9EBA1; } else if (i < 60) { f = (bb & c) | (bb & d) | (c & d); k = 0x8F1BBCDC; } else { f = bb ^ c ^ d; k = 0xCA62C1D6; }
      var tmp = (((a << 5) | (a >>> 27)) + f + e + k + W[i]) >>> 0; e = d; d = c; c = (bb << 30) | (bb >>> 2); bb = a; a = tmp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map(function (v) { return ('00000000' + (v >>> 0).toString(16)).slice(-8); }).join('');
}

/* ---------- load the latest data ---------- */
function pull() {
  var ref = ghOk(gh('GET', repo(CFG.dataRepo) + '/git/ref/heads/main'), 'Data repo');
  if (ref.object.sha === ST.head) return;
  var commit = ghOk(gh('GET', repo(CFG.dataRepo) + '/git/commits/' + ref.object.sha), 'Data commit');
  var tree = ghOk(gh('GET', repo(CFG.dataRepo) + '/git/trees/' + commit.tree.sha + '?recursive=1'), 'Data files');
  var files = {};
  tree.tree.forEach(function (t) {
    if (t.type !== 'blob' || !/^data\/[\w.-]+\.json$/.test(t.path)) return;
    var have = ST.files[t.path];
    if (have && have.sha === t.sha) { files[t.path] = have; return; }
    var blob = ghOk(gh('GET', repo(CFG.dataRepo) + '/git/blobs/' + t.sha), t.path);
    files[t.path] = { sha: t.sha, text: b64utf8(blob.content) };
  });
  ST = { head: ref.object.sha, tree: commit.tree.sha, files: files };
}
var texts = function () { var o = {}; Object.keys(ST.files).forEach(function (k) { o[k] = ST.files[k].text; }); return o; };

/* ---------- save: one commit, refused if someone else saved first ---------- */
function commit(changes, message) {
  var entries = Object.keys(changes).map(function (p) { return { path: p, mode: '100644', type: 'blob', content: changes[p] }; });
  var tree = ghOk(gh('POST', repo(CFG.dataRepo) + '/git/trees', { base_tree: ST.tree, tree: entries }), 'Save (tree)');
  var c = ghOk(gh('POST', repo(CFG.dataRepo) + '/git/commits', { message: message, tree: tree.sha, parents: [ST.head] }), 'Save (commit)');
  var r = gh('PATCH', repo(CFG.dataRepo) + '/git/refs/heads/main', { sha: c.sha, force: false });
  if (r.status === 422 || r.status === 409) return false; // another device saved first: reload and redo
  ghOk(r, 'Save');
  ST.head = c.sha; ST.tree = tree.sha;
  Object.keys(changes).forEach(function (p) { ST.files[p] = { sha: gitSha(changes[p]), text: changes[p] }; });
  return true;
}

/* ---------- backend environment ---------- */
function fetchSync(url, o) {
  if (/^https:\/\/feed\.cache\//.test(url)) { // bank data saved by the daily GitHub job
    var fc = CUR.db.feedCache;
    if (!fc) return { code: 503, text: '{}' };
    var body = /balances-only/.test(url) ? fc.balances : fc.transactions;
    return body ? { code: 200, text: JSON.stringify(body) } : { code: 503, text: '{}' };
  }
  var x = new XMLHttpRequest();
  x.open((o.method || 'get').toUpperCase(), url, false);
  var hd = o.headers || {}; Object.keys(hd).forEach(function (k) { x.setRequestHeader(k, hd[k]); });
  if (o.contentType) x.setRequestHeader('Content-Type', o.contentType);
  try { x.send(o.payload || null); } catch (e) { throw NetErr('No connection'); }
  if (x.status === 0) throw NetErr('No connection');
  return { code: x.status, text: x.responseText };
}
var CUR = { db: null };
function bind(db) {
  CUR.db = db;
  var secrets = { GEMINI_API_KEY: CFG.gemini || null, SIMPLEFIN_ACCESS_URL: db.feedCache ? 'https://feed:cache@feed.cache' : null };
  var svc = E.services({ db: db, secrets: secrets, fetch: fetchSync });
  Object.keys(svc).forEach(function (k) { self[k] = svc[k]; });
}
// Browser versions of the bank feed actions. The real bank sync runs in the daily GitHub job.
FD_ACTIONS.feedRefresh = function () {
  var r = gh('POST', repo(CFG.dataRepo) + '/actions/workflows/bank.yml/dispatches', { ref: 'main' });
  if (r.status === 404) throw waErr_('Bank job not found in ' + CFG.dataRepo + '. Check the setup steps.');
  if (r.status === 403) throw waErr_('This token cannot start the bank job (needs Actions: read and write).');
  if (r.status >= 300) throw waErr_('Could not start the bank job (' + r.status + ')');
  return 'Bank check started. New balances arrive in about a minute: tap Refresh now then.';
};
FD_ACTIONS.feedConnect = FD_ACTIONS.feedFinish = function () { throw waErr_('Plaid is not set up in this version. SimpleFIN runs in the daily GitHub job.'); };

// Brittany's link expiry (only the date, for the reminder) is kept with the data so every device sees it
WA_ACTIONS.setShareExpiry = function (d) {
  if (!/^\d{4}-\d\d-\d\d$/.test(String(d.exp || ''))) throw waErr_('Pick the date her token expires');
  PropertiesService.getScriptProperties().setProperty('BRITTANY_LINK_EXP', d.exp);
  return "Reminder set for " + d.exp;
};
var waSnapshotBase_ = waSnapshot_;
waSnapshot_ = function () { var s = waSnapshotBase_(); s.links = { brittanyExp: PropertiesService.getScriptProperties().getProperty('BRITTANY_LINK_EXP') || '' }; return s; };

/* ---------- run an action (the old doPost) ---------- */
function runItem(item) {
  for (var attempt = 0; attempt < 4; attempt++) {
    pull();
    var db = new E.DB(texts()); bind(db);
    var seen = item.id && (db.meta.recentOps || []).filter(function (o) { return o.id === item.id; })[0];
    if (seen) return { result: seen.result, duplicate: true, snapshot: E.run(self, 'snapshot').snapshot };
    var out = E.run(self, item.action, item.data);
    if (E.READS.indexOf(item.action) < 0 && item.id) {
      db.meta.recentOps = (db.meta.recentOps || []).concat([{ id: item.id, action: item.action, at: E.dateOut(new Date()), result: typeof out.result === 'string' ? out.result : (out.result && out.result.message) || 'Saved' }]).slice(-150);
    }
    var ch = db.changed();
    if (!Object.keys(ch).length) return out;
    if (commit(ch, 'app: ' + item.action + (item.label && item.label !== item.action ? ' (' + String(item.label).slice(0, 60) + ')' : ''))) {
      out.after = after(db, HEALTH_ACTIONS.indexOf(item.action) >= 0);
      return out;
    }
  }
  throw new Error('Busy: another device kept saving. Try again.');
}

/* ---------- after a save: Brittany's copy and calendar ---------- */
function after(db, health) {
  var notes = [];
  try { updateShare(db, health); } catch (e) { notes.push("Brittany's page not updated: " + e.message); }
  try { flushCalendar(); } catch (e) { notes.push('Calendar not updated yet: ' + e.message); }
  return notes;
}
function updateShare(db, force) {
  if (!CFG.shareRepo) return;
  bind(db);
  var snap = waHealthSnap_(), payload = LHShare.build(snap, new Date());
  if (!SHARE.text) {
    var r = gh('GET', repo(CFG.shareRepo) + '/contents/life-hub.json');
    if (r.status === 200) { SHARE.sha = r.json.sha; SHARE.text = b64utf8(r.json.content); } else if (r.status !== 404) ghOk(r, "Brittany's repo");
  }
  var old = null; try { old = JSON.parse(SHARE.text); } catch (e) {}
  var same = old && JSON.stringify(LHShare.body(old)) === JSON.stringify(LHShare.body(payload)) && String(old.asOf).slice(0, 10) === payload.asOf.slice(0, 10);
  if (same) return; // health saves always check; other saves rewrite once a day so the 30-day window moves
  var text = JSON.stringify(payload, null, 1) + '\n';
  for (var i = 0; i < 3; i++) {
    var put = gh('PUT', repo(CFG.shareRepo) + '/contents/life-hub.json', { message: 'life-hub: update shared health info', content: utf8b64(text), sha: SHARE.sha || undefined });
    if (put.status === 200 || put.status === 201) { SHARE.sha = put.json.content.sha; SHARE.text = text; return; }
    if (put.status === 409 || put.status === 422) { var g = gh('GET', repo(CFG.shareRepo) + '/contents/life-hub.json'); SHARE.sha = g.status === 200 ? g.json.sha : null; continue; }
    ghOk(put, "Brittany's repo");
  }
}
function flushCalendar() {
  for (var attempt = 0; attempt < 3; attempt++) {
    var db = new E.DB(texts());
    if (!db.calendar.length) return;
    if (!CFG.calApi || !CFG.calKey) throw new Error('calendar link not set on this device');
    var x = new XMLHttpRequest();
    x.open('POST', CFG.calApi, false);
    x.setRequestHeader('Content-Type', 'text/plain;charset=utf-8');
    try { x.send(JSON.stringify({ key: CFG.calKey, ops: db.calendar })); } catch (e) { throw NetErr('No connection'); }
    var j = null; try { j = JSON.parse(x.responseText); } catch (e) {}
    if (!j || !j.ok) throw new Error((j && j.error) || 'calendar script error ' + x.status);
    var done = {}; (j.done || []).forEach(function (id) { done[id] = 1; });
    db.calendar = db.calendar.filter(function (op) { return !done[op.opId]; });
    var ch = db.changed();
    if (!Object.keys(ch).length) return;
    if (commit(ch, 'app: calendar synced')) { if (j.errors && j.errors.length) throw new Error(j.errors[0]); return; }
    pull();
  }
}

/* ---------- messages from the page ---------- */
onmessage = function (ev) {
  var m = ev.data, reply = function (o) { o.n = m.n; postMessage(o); };
  try {
    if (m.type === 'init') { CFG = m.cfg; ST = { head: null, tree: null, files: {} }; SHARE = { sha: null, text: null }; return reply({ ok: true }); }
    if (m.type === 'refresh') {
      pull(); var db = new E.DB(texts()); bind(db);
      var snap = E.run(self, 'snapshot').snapshot, notes = [];
      if (m.housekeeping) notes = after(db, false);
      return reply({ ok: true, data: snap, notes: notes });
    }
    if (m.type === 'run') return reply({ ok: true, data: runItem(m.item) });
  } catch (e) {
    reply({ ok: false, net: !!e.net, error: e.userFacing || e.net || /^(GitHub|Busy|Data|Save)/.test(e.message) ? e.message : (e.message || 'Something went wrong'), stack: e.userFacing ? '' : String(e.stack || '').slice(0, 500) });
  }
};
