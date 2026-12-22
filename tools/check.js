#!/usr/bin/env node
/* Checks a change before it goes live. Made-up data only: no real data, no keys, no bank contact.
   1. Every .js file parses.
   2. The engine self-test (tools/test.js) passes.
   3. The bank job (tools/daily.js) runs from start to finish against a pretend bank and saves the new balances.
   Usage: node tools/check.js   (GitHub runs it on every pull request, see .github/workflows/check.yml) */
'use strict';
process.env.TZ = 'America/Phoenix';
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), cp = require('child_process');
const root = path.resolve(__dirname, '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };

// 1. Syntax
for (const dir of ['.', 'tools']) for (const f of fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.js'))) {
  const r = cp.spawnSync(process.execPath, ['--check', path.join(root, dir, f)], { encoding: 'utf8' });
  check(r.status === 0, 'parses: ' + path.join(dir, f) + (r.status ? '\n' + r.stderr : ''));
}

// 2. Engine self-test, in a stand-in for the browser page tools/test.html
const out = { textContent: '' };
const page = vm.createContext({ console, Buffer, document: { getElementById: () => out } });
page.self = page.window = page;
let samples = null;
try {
  for (const f of ['lh-engine.js', 'backend.js', 'share-filter.js', 'tools/test.js']) vm.runInContext(read(f), page, { filename: f });
  const lines = out.textContent.split('\n').filter(l => /^(PASS|FAIL) /.test(l));
  check(lines.length > 0 && !lines.some(l => l.startsWith('FAIL')), 'engine self-test (' + lines.length + ' checks)');
  lines.filter(l => l.startsWith('FAIL')).forEach(l => console.log('  ' + l));
  // Sample files for the bank job, with money mode on and one bank account matched to Checking
  samples = vm.runInContext(`(() => { const db = new E.DB(sample());
    run(db, 'moneySetup', { checking: 500, savings: 1200, cash: 20, owes: { Concora: 300, Car: 5000 } });
    return db.serialize(); })()`, page);
} catch (e) { check(false, 'engine self-test crashed: ' + e.stack); }

// 3. Bank job. Every web request it makes is answered by a pretend bank.
if (samples) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lifehub-check-'));
  try {
    fs.mkdirSync(path.join(tmp, 'data'));
    for (const [p, text] of Object.entries(samples)) fs.writeFileSync(path.join(tmp, p), text);
    const stateFile = path.join(tmp, 'data/state.json');
    const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
    state.FEED_MAP = JSON.stringify({ 's:T1': 'acct:Checking' });
    fs.writeFileSync(stateFile, JSON.stringify(state));
    const bank = path.join(tmp, 'pretend-bank.js');
    fs.writeFileSync(bank, `const now = Math.floor(Date.now() / 1000);
globalThis.fetch = async () => new Response(JSON.stringify({ errors: [], accounts: [{ id: 'T1', name: 'Test checking', currency: 'USD',
  balance: '612.34', 'available-balance': '612.34', 'balance-date': now, org: { name: 'Test Bank' }, holdings: [],
  transactions: [{ id: 'X1', posted: now, transacted_at: now, amount: '-12.50', description: 'TEST STORE', payee: 'Test Store', memo: '' }] }] }));`);
    const r = cp.spawnSync(process.execPath, [path.join(root, 'tools/daily.js'), tmp], {
      encoding: 'utf8', timeout: 120000,
      env: { PATH: process.env.PATH, TZ: 'America/Phoenix', NODE_OPTIONS: '--require ' + JSON.stringify(bank), SIMPLEFIN_ACCESS_URL: 'https://user:pass@bank.invalid/simplefin' }
    });
    const load = f => JSON.parse(fs.readFileSync(path.join(tmp, 'data', f), 'utf8'));
    check(r.status === 0, 'bank job finishes');
    // The job logs a problem and carries on, so anything it reports counts as a failure here
    check(!r.stderr.trim(), 'bank job reports no problems' + (r.stderr.trim() ? '\n' + r.stderr : ''));
    const checking = load('accounts.json').rows.find(a => a.account === 'Checking');
    check(checking && checking.balance === 612.34, 'bank job saves the new Checking balance');
    check(fs.existsSync(path.join(tmp, 'data/feed-cache.json')) && load('feed-cache.json').transactions.accounts[0].transactions.length === 1, 'bank job saves the transactions');
  } catch (e) { check(false, 'bank job check crashed: ' + e.stack); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

console.log(failed ? '\n' + failed + ' failed. Do not merge.' : '\nAll good.');
process.exit(failed ? 1 : 0);
