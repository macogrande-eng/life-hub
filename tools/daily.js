#!/usr/bin/env node
/* Daily job for Life Hub, run by GitHub Actions in the private life-hub-data repo (see tools/bank.yml).
   Same work the old 6 AM Apps Script job did: bank balance sync (SimpleFIN), extend the Check Planner,
   clean old prompts, debt schedules. Also saves the bank data the app's "bank list" reads.
   Usage: node daily.js <path to life-hub-data checkout>
   Secrets come from environment variables only: SIMPLEFIN_ACCESS_URL (required for the bank),
   CAL_API + CAL_KEY (optional: send queued calendar changes). Nothing secret is written to a file. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), cp = require('child_process');
const dataDir = path.resolve(process.argv[2] || '.'), engineDir = path.resolve(__dirname, '..');
process.env.TZ = process.env.TZ || 'America/Phoenix';

// Load data files
const files = {};
for (const f of fs.readdirSync(path.join(dataDir, 'data'))) if (/\.json$/.test(f)) files['data/' + f] = fs.readFileSync(path.join(dataDir, 'data', f), 'utf8');

// Run the engine and backend in one sandboxed context, like the browser worker does
const ctx = vm.createContext({ console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, TypeError, parseFloat, parseInt, isFinite, isNaN, encodeURIComponent, decodeURIComponent, escape, unescape, Buffer });
ctx.self = ctx;
for (const f of ['lh-engine.js', 'backend.js']) vm.runInContext(fs.readFileSync(path.join(engineDir, f), 'utf8'), ctx, { filename: f });
const E = ctx.LHEngine, db = new E.DB(files);

// Synchronous HTTP for the backend (it was written for Apps Script's UrlFetchApp)
function fetchSync(url, o) {
  const child = "let d='';process.stdin.on('data',c=>d+=c).on('end',async()=>{const{u,o}=JSON.parse(d);try{const r=await fetch(u,{method:(o.method||'get').toUpperCase(),headers:Object.assign({},o.headers||{},o.contentType?{'Content-Type':o.contentType}:{}),body:o.payload||undefined,signal:AbortSignal.timeout(60000)});process.stdout.write(JSON.stringify({code:r.status,text:await r.text()}))}catch(e){process.stdout.write(JSON.stringify({code:0,text:String(e.message)}))}})";
  const out = cp.execFileSync(process.execPath, ['-e', child], { input: JSON.stringify({ u: url, o }), maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(out.toString());
}
const feed = { at: '', balances: null, transactions: null };
function recordingFetch(url, o) {
  const r = fetchSync(url, o);
  if (r.code === 200 && /\/accounts\?balances-only=1/.test(url)) feed.balances = JSON.parse(r.text);
  if (r.code === 200 && /\/accounts\?start-date=/.test(url)) feed.transactions = JSON.parse(r.text);
  return r;
}
const secrets = { SIMPLEFIN_ACCESS_URL: process.env.SIMPLEFIN_ACCESS_URL || null };
const svc = E.services({ db, secrets, fetch: recordingFetch, onSecret: k => console.warn('Note: the job tried to save ' + k + '. Store it as a repo secret instead.') });
Object.assign(ctx, svc);

ctx.WA_MEMO = null; ctx.WA_SETTINGS_CACHE = null;
ctx.waDaily();                                   // planner, prompts, bank balance sync, debt schedules
if (secrets.SIMPLEFIN_ACCESS_URL) { try { ctx.txFetch_([]); } catch (e) { console.error('Bank transactions: ' + e.message); } }
if (feed.balances || feed.transactions) {
  feed.at = E.formatDate(new Date(), 'America/Phoenix', "yyyy-MM-dd'T'HH:mm");
  db.feedCache = Object.assign({}, db.feedCache || {}, Object.fromEntries(Object.entries(feed).filter(([, v]) => v)));
}
if (!secrets.SIMPLEFIN_ACCESS_URL) console.log('No SIMPLEFIN_ACCESS_URL secret: bank sync skipped.');

// Save changed files
const ch = db.changed();
for (const [p, text] of Object.entries(ch)) fs.writeFileSync(path.join(dataDir, p), text);
console.log('Changed: ' + (Object.keys(ch).join(', ') || 'nothing'));

// Optional: send queued calendar changes
(async () => {
  if (!process.env.CAL_API || !process.env.CAL_KEY || !db.calendar.length) return;
  try {
    const r = await fetch(process.env.CAL_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: process.env.CAL_KEY, ops: db.calendar }), redirect: 'follow' });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    const done = new Set(j.done || []);
    db.files = Object.assign({}, db.files, ch);
    db.calendar = db.calendar.filter(op => !done.has(op.opId));
    for (const [p, text] of Object.entries(db.changed())) fs.writeFileSync(path.join(dataDir, p), text);
    console.log('Calendar: ' + done.size + ' sent' + (j.errors && j.errors.length ? ', errors: ' + j.errors.join('; ') : ''));
  } catch (e) { console.error('Calendar not sent: ' + e.message); }
})();
