/* Life Hub engine: runs the original backend logic (backend.js) against JSON files instead of a Google Sheet.
   Used in the browser worker (worker.js) and by the daily GitHub job (tools/daily.js).
   It holds no data and no keys. File format: see README.md. */
(function (G) {
'use strict';
var FIRST_ROW = 5;

/* ---------- tabs: [key, header] per column; f = formula column (computed, not stored) ---------- */
var TABS = {
  'Moves': { file: 'moves', cols: [['id', 'ID'], ['date', 'Date'], ['amount', 'Amount'], ['from', 'From'], ['to', 'To'], ['note', 'Note'], ['category', 'Category'], ['fromChange', 'From change'], ['toChange', 'To change'], ['loggedAt', 'Logged at']] },
  'Spending': { file: 'spending', cols: [['date', 'Date'], ['amount', 'Amount'], ['store', 'Store'], ['category', 'Category'], ['why', 'Why'], ['paidWith', 'Paid with'], ['receipt', 'Receipt'], ['notes', 'Notes']] },
  'Payments': { file: 'payments', cols: [['date', 'Date paid'], ['type', 'Type'], ['name', 'Name'], ['amount', 'Amount'], ['forCheck', 'For check'], ['notes', 'Notes']] },
  'Money In': { file: 'money-in', cols: [['date', 'Date'], ['amount', 'Amount'], ['from', 'From'], ['for', 'For'], ['forCheck', 'For check (pay date)'], ['notes', 'Notes']] },
  'Accounts': { file: 'accounts', cols: [['account', 'Account'], ['balance', 'Balance'], ['checkedAt', 'Checked at'], ['unused', '(unused)'], ['loggedOutBaseline', 'Logged-out baseline (script)'], ['notes', 'Notes']] },
  'Bills': { file: 'bills', cols: [['bill', 'Bill'], ['category', 'Category'], ['amount', 'Monthly amount'], ['dueDay', 'Due day'], ['half15', '15th check', 'f'], ['halfLast', 'Last-day check', 'f'], ['paidWith', 'Paid with'], ['autopay', 'Autopay'], ['nextDue', 'Next due', 'f'], ['daysUntilDue', 'Days until due', 'f'], ['calendarReminder', 'Calendar reminder'], ['notes', 'Notes'], ['calendarId', 'Calendar ID (script)']] },
  'Debts': { file: 'debts', cols: [['debt', 'Debt'], ['balance', 'Balance'], ['minimum', 'Minimum payment'], ['dueDay', 'Due day'], ['apr', 'APR'], ['notes', 'Notes'], ['checkedAt', 'Checked at (script)'], ['cardBaseline', 'Card spending baseline (script)'], ['paymentAmount', 'Payment amount'], ['every', 'Every'], ['nextPayment', 'Next payment'], ['calendarId', 'Calendar ID (script)']] },
  'Coming Costs': { file: 'coming-costs', cols: [['name', 'Name'], ['dueDate', 'Due date'], ['amount', 'Amount'], ['savedSoFar', 'Saved so far', 'f'], ['stillNeeded', 'Still needed', 'f'], ['checksLeft', 'Checks left', 'f'], ['perCheck', 'Per check', 'f']] },
  'Check Planner': { file: 'check-planner', cols: [['payDate', 'Pay date', 'fs'], ['check', 'Check', 'f'], ['expected', 'Expected', 'f'], ['actual', 'Actual'], ['incomeUsed', 'Income used', 'f'], ['billsSetAside', 'Bills set aside', 'f'], ['extraDebt', 'Extra debt payment', 'f'], ['savings', 'Savings', 'f'], ['leftToSpend', 'Left to spend', 'f'], ['notes', 'Notes'], ['oneTimeBillChange', 'One-time bill change (+/-)'], ['spent', 'Spent (logged)', 'f'], ['toSavings', 'To savings and goals', 'f'], ['actuallyLeft', 'Actually left', 'f'], ['moneyInNotPay', 'Money in (not pay)', 'f'], ['landedEarlyOn', 'Landed early on']] },
  'Needs': { file: 'needs', cols: [['added', 'Added'], ['item', 'Item'], ['for', 'For'], ['estCost', 'Est. cost'], ['kind', 'Kind'], ['status', 'Status'], ['notes', 'Notes']] },
  'Habits': { file: 'habits', cols: [['date', 'Date'], ['habit', 'Habit'], ['done', 'Done']] },
  'Appointments': { file: 'appointments', cols: [['date', 'Date'], ['time', 'Time'], ['item', 'Item'], ['category', 'Category'], ['status', 'Status'], ['addToCalendar', 'Add to calendar'], ['notes', 'Notes'], ['calendarId', 'Calendar ID (script)']] },
  'Health Profile': { file: 'health-profile', cols: [['field', 'Field'], ['value', 'Value'], ['notes', 'Notes']] },
  'Health Log': { file: 'health-log', cols: [['date', 'Date'], ['type', 'Type'], ['item', 'Item'], ['value', 'Value'], ['notes', 'Notes']] }
};
// Settings tab: fixed rows, value in column B (same row numbers the backend uses)
var SETTINGS = {
  5: ['takeHomePerCheck', 'Take-home per check'], 6: ['savingsPerCheck', 'Savings per check'], 7: ['payDays', 'Pay days'],
  8: ['firstPayDate', 'First pay date on Check Planner'], 9: ['billReminderLeadDays', 'Bill reminder lead time (days)'],
  34: ['categories', 'Spending categories'], 35: ['reasons', 'Spending reasons'], 36: ['habits', 'Habits'],
  37: ['emergencyGoal', 'Emergency fund goal'], 38: ['leftoverSweep', 'Leftover sweep prompt'], 39: ['homeTiles', 'Home tiles'],
  40: ['savingsLeaveBank', 'Savings and coming costs move out of checking'], 41: ['spendingTargets', 'Spending targets per check (Category=amount, ...)']
};

/* ---------- dates: stored as "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm:ss" (local time) ---------- */
var pad = function (n) { return (n < 10 ? '0' : '') + n; };
function dateOut(d) {
  var s = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  if (d.getHours() || d.getMinutes() || d.getSeconds()) s += 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  return s;
}
var DATE_RE = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d))?)?$/;
function dateIn(v) {
  var m = typeof v === 'string' && v.match(DATE_RE);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : v;
}
var valOut = function (v) { return v instanceof Date ? dateOut(v) : v; };
var empty = function (v) { return v === '' || v === null || v === undefined; };
var day0 = function (d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
var today = function () { return day0(new Date()); };
var num = function (v) { var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[$,]/g, '')); return isFinite(n) ? n : 0; };
var isDate = function (v) { return v instanceof Date && !isNaN(v); };
var same = function (a, b) { return isDate(a) && isDate(b) && day0(a).getTime() === day0(b).getTime(); };
var roundup2 = function (x) { return Math.ceil(Math.round(x * 1e6) / 1e4) / 100; };
function nextPay(d) { return d.getDate() === 15 ? new Date(d.getFullYear(), d.getMonth() + 1, 0) : new Date(d.getFullYear(), d.getMonth() + 1, 15); }

/* ---------- formulas (same as the Sheet's) ---------- */
function F(db) {
  var col = function (tab, key) { return TABS[tab].cols.findIndex(function (c) { return c[0] === key; }); };
  var cell = function (tab, i, key) { return db.sheet(tab).cellAt(i, col(tab, key)); };
  var rows = function (tab) { return db.sheet(tab).grid.length; };
  var sumIf = function (tab, valKey, test) { var s = 0, sh = db.sheet(tab); for (var i = 0; i < sh.grid.length; i++) if (test(i, sh)) s += num(sh.cellAt(i, col(tab, valKey))); return Math.round(s * 100) / 100; };
  var billsTotal = function () { return sumIf('Bills', 'amount', function () { return true; }); };
  var setting = function (r) { return db.settings[SETTINGS[r][0]]; };
  var pays = function (i, types) { var pd = cell('Check Planner', i, 'payDate'); return sumIf('Payments', 'amount', function (j) { return types.indexOf(cell('Payments', j, 'type')) >= 0 && same(cell('Payments', j, 'forCheck'), pd); }); };
  return {
    'Bills': {
      half15: function (i) { var c = cell('Bills', i, 'amount'); return empty(c) ? '' : num(c) / 2; },
      halfLast: function (i) { var c = cell('Bills', i, 'amount'); return empty(c) ? '' : num(c) / 2; },
      nextDue: function (i) {
        var d = cell('Bills', i, 'dueDay'); if (empty(d)) return ''; d = num(d);
        var t = today(), endThis = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(), endNext = new Date(t.getFullYear(), t.getMonth() + 2, 0).getDate();
        var thisDue = new Date(t.getFullYear(), t.getMonth(), Math.min(d, endThis));
        return thisDue >= t ? thisDue : new Date(t.getFullYear(), t.getMonth() + 1, Math.min(d, endNext));
      },
      daysUntilDue: function (i) { var n = cell('Bills', i, 'nextDue'); return isDate(n) ? Math.round((n - today()) / 864e5) : ''; }
    },
    'Coming Costs': {
      savedSoFar: function (i) { var n = cell('Coming Costs', i, 'name'); if (empty(n)) return ''; return sumIf('Payments', 'amount', function (j) { return cell('Payments', j, 'type') === 'Coming cost' && String(cell('Payments', j, 'name')) === String(n); }); },
      stillNeeded: function (i) { if (empty(cell('Coming Costs', i, 'name'))) return ''; var x = num(cell('Coming Costs', i, 'amount')) - num(cell('Coming Costs', i, 'savedSoFar')); return x < 0 ? 0 : Math.round(x * 100) / 100; },
      checksLeft: function (i) {
        if (empty(cell('Coming Costs', i, 'name'))) return ''; var due = cell('Coming Costs', i, 'dueDate'), t = today(), n = 0;
        for (var j = 0; j < rows('Check Planner'); j++) { var p = cell('Check Planner', j, 'payDate'); if (isDate(p) && p >= t && isDate(due) && p < due) n++; }
        return n;
      },
      perCheck: function (i) { if (empty(cell('Coming Costs', i, 'name'))) return ''; var f = num(cell('Coming Costs', i, 'checksLeft')), e = num(cell('Coming Costs', i, 'stillNeeded')); return f === 0 ? e : roundup2(e / f); }
    },
    'Check Planner': {
      payDate: function (i) { if (i === 0) return dateIn(setting(8)) || ''; var p = cell('Check Planner', i - 1, 'payDate'); return isDate(p) ? nextPay(p) : ''; },
      check: function (i) { var a = cell('Check Planner', i, 'payDate'); return isDate(a) ? (a.getDate() === 15 ? '15th' : 'Last day') : ''; },
      expected: function () { return num(setting(5)); },
      incomeUsed: function (i) { var d = cell('Check Planner', i, 'actual'); return empty(d) ? num(cell('Check Planner', i, 'expected')) : num(d); },
      billsSetAside: function (i) { var t = billsTotal(), e2 = roundup2(t / 2), f2 = Math.round((t - e2) * 100) / 100; return (cell('Check Planner', i, 'check') === '15th' ? e2 : f2) + num(cell('Check Planner', i, 'oneTimeBillChange')); },
      extraDebt: function (i) { return pays(i, ['Extra debt']); },
      savings: function () { return num(setting(6)); },
      leftToSpend: function (i) { var c = function (k) { return num(cell('Check Planner', i, k)); }; return Math.round((c('incomeUsed') - c('billsSetAside') - c('extraDebt') - c('savings')) * 100) / 100; },
      spent: function (i) {
        var a = cell('Check Planner', i, 'payDate'); if (!isDate(a)) return 0;
        var p = cell('Check Planner', i, 'landedEarlyOn'), from = isDate(p) ? day0(p) : a;
        var pn = i + 1 < rows('Check Planner') ? cell('Check Planner', i + 1, 'landedEarlyOn') : '', to = isDate(pn) ? day0(pn) : nextPay(a);
        return sumIf('Spending', 'amount', function (j) { var d = cell('Spending', j, 'date'); return isDate(d) && d >= from && d < to && cell('Spending', j, 'paidWith') !== 'Credit card'; });
      },
      toSavings: function (i) { return pays(i, ['Savings', 'Coming cost', 'Set aside']); },
      actuallyLeft: function (i) { var c = function (k) { return num(cell('Check Planner', i, k)); }; return Math.round((c('leftToSpend') - c('spent') - c('toSavings') + c('moneyInNotPay')) * 100) / 100; },
      moneyInNotPay: function (i) { var pd = cell('Check Planner', i, 'payDate'); return sumIf('Money In', 'amount', function (j) { return same(cell('Money In', j, 'forCheck'), pd); }); }
    }
  };
}

/* ---------- the Sheet stand-in ---------- */
function Sheet(db, name, def) {
  this.db = db; this.name = name; this.def = def; this.grid = []; // grid[0] is sheet row 5
}
Sheet.prototype.width = function () { return this.def ? this.def.cols.length : 3; };
Sheet.prototype.cellAt = function (i, c) {
  if (c < 0) return '';
  var row = this.grid[i], v = row ? row[c] : undefined, cdef = this.def && this.def.cols[c];
  if (cdef && cdef[2] && empty(v) && row && !this.isBlank(i)) { var fn = this.db.formulas[this.name] && this.db.formulas[this.name][cdef[0]]; if (fn) return fn(i); }
  return empty(v) ? '' : v;
};
Sheet.prototype.isBlank = function (i) {
  var row = this.grid[i]; if (!row) return true;
  for (var c = 0; c < row.length; c++) { var cd = this.def && this.def.cols[c]; if (cd && cd[2] === 'f') continue; if (!empty(row[c]) && row[c] !== false) return false; }
  return true;
};
Sheet.prototype.get = function (r, c) { // 1-based
  if (this.name === 'Settings') { var s = SETTINGS[r]; if (!s) return ''; if (c === 1) return s[1]; if (c === 2) { var v = this.db.settings[s[0]]; return empty(v) ? '' : dateIn(v); } return ''; }
  if (r === 4) { var h = this.def && this.def.cols[c - 1]; return h ? h[1] : ''; }
  if (r < FIRST_ROW) return '';
  return this.cellAt(r - FIRST_ROW, c - 1);
};
Sheet.prototype.set = function (r, c, v) {
  if (v instanceof Date && isNaN(v)) v = '';
  if (this.name === 'Settings') { var s = SETTINGS[r]; if (s && c === 2) this.db.settings[s[0]] = valOut(v); return; }
  if (r < FIRST_ROW) return; // titles and headers are fixed
  var i = r - FIRST_ROW; while (this.grid.length <= i) this.grid.push([]);
  this.grid[i][c - 1] = v;
};
Sheet.prototype.lastRow = function () {
  if (this.name === 'Settings') return 41;
  for (var i = this.grid.length - 1; i >= 0; i--) if (!this.isBlank(i)) return FIRST_ROW + i;
  return 4;
};
function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr || 1; this.nc = nc || 1; }
Range.prototype.getValues = function () { var out = []; for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) row.push(this.sh.get(this.r + i, this.c + j)); out.push(row); } return out; };
Range.prototype.getValue = function () { return this.sh.get(this.r, this.c); };
Range.prototype.getDisplayValue = function () { return String(this.getValue()); };
Range.prototype.setValues = function (vals) { for (var i = 0; i < vals.length; i++) for (var j = 0; j < vals[i].length; j++) this.sh.set(this.r + i, this.c + j, vals[i][j]); return this; };
Range.prototype.setValue = function (v) { for (var i = 0; i < this.nr; i++) for (var j = 0; j < this.nc; j++) this.sh.set(this.r + i, this.c + j, v); return this; };
Range.prototype.clearContent = function () { return this.setValue(''); };
Range.prototype.getRow = function () { return this.r; };
Range.prototype.getNumRows = function () { return this.nr; };
Range.prototype.copyTo = function (dest) { // copies stored cells only; formula columns recompute
  var src = this.getStored();
  var fx = this.sh.db.formulas[this.sh.name] || {};
  for (var i = 0; i < dest.nr; i++) {
    var s = src[i % src.length];
    for (var j = 0; j < Math.min(this.nc, dest.nc); j++) {
      var cd = this.sh.def && this.sh.def.cols[this.c - 1 + j], v = s[j];
      if (cd && cd[2] === 'f') v = '';
      else if (cd && cd[2] === 'fs') v = fx[cd[0]] ? fx[cd[0]](dest.r + i - FIRST_ROW) : ''; // e.g. the next pay date is stored, not copied
      dest.sh.set(dest.r + i, dest.c + j, v);
    }
  }
  return dest;
};
Range.prototype.getStored = function () { var out = []; for (var i = 0; i < this.nr; i++) { var row = this.sh.grid[this.r - FIRST_ROW + i] || [], o = []; for (var j = 0; j < this.nc; j++) o.push(row[this.c - 1 + j]); out.push(o); } return out; };
// Formatting calls (fonts, validation, notes) are ignored
['setFontWeight', 'setFontSize', 'setNumberFormat', 'setNumberFormats', 'setDataValidation', 'setBackground', 'setFontColor', 'setNote', 'setHorizontalAlignment', 'setWrap', 'activate'].forEach(function (k) { Range.prototype[k] = function () { return this; }; });
Sheet.prototype.getRange = function (r, c, nr, nc) {
  if (typeof r === 'string') throw new Error('A1 ranges are not supported: ' + r);
  return new Range(this, r, c, nr, nc);
};
Sheet.prototype.getName = function () { return this.name; };
Sheet.prototype.getLastRow = function () { return this.lastRow(); };
Sheet.prototype.getMaxRows = function () { return Math.max(this.lastRow() + 20, 100); };
Sheet.prototype.getLastColumn = function () { return this.width(); };
Sheet.prototype.getMaxColumns = function () { return this.width(); };
Sheet.prototype.deleteRow = function (r) { if (r >= FIRST_ROW) this.grid.splice(r - FIRST_ROW, 1); return this; };
Sheet.prototype.deleteRows = function (r, n) { if (r >= FIRST_ROW) this.grid.splice(r - FIRST_ROW, n || 1); return this; };
['insertRowsAfter', 'insertRowAfter', 'setFrozenRows', 'hideRows', 'showRows', 'setColumnWidth', 'autoResizeColumns'].forEach(function (k) { Sheet.prototype[k] = function () { return this; }; });

/* ---------- database: load from / save to JSON files ---------- */
function DB(files) {
  this.files = files || {}; this.sheets = {}; this.settings = {}; this.props = {}; this.calendar = [];
  var j = function (k, d) { try { return files[k] ? JSON.parse(files[k]) : d; } catch (e) { throw new Error('Data file ' + k + ' is not valid JSON'); } };
  this.settings = j('data/settings.json', {});
  this.props = j('data/state.json', {});
  this.calendar = j('data/calendar-queue.json', { ops: [] }).ops || [];
  this.meta = j('data/meta.json', { version: 1, recentOps: [] });
  this.feedCache = j('data/feed-cache.json', null);
  this.formulas = F(this);
  var self = this;
  Object.keys(TABS).forEach(function (name) {
    var def = TABS[name], sh = new Sheet(self, name, def), data = j('data/' + def.file + '.json', { rows: [] });
    sh.grid = (data.rows || []).map(function (o) { return def.cols.map(function (c) { return c[2] === 'f' ? undefined : (o[c[0]] === undefined ? '' : dateIn(o[c[0]])); }); });
    self.sheets[name] = sh;
  });
  this.sheets.Settings = new Sheet(this, 'Settings', null);
}
DB.prototype.sheet = function (name) { return this.sheets[name] || null; };
var stable = function (o) { return JSON.stringify(o, null, 1) + '\n'; };
DB.prototype.serialize = function () {
  var out = {}, self = this;
  Object.keys(TABS).forEach(function (name) {
    var def = TABS[name], sh = self.sheets[name], rows = [];
    sh.grid.forEach(function (row, i) {
      if (sh.isBlank(i)) return;
      var o = {};
      def.cols.forEach(function (c, k) { if (c[2] === 'f') return; var v = row[k]; if (!empty(v)) o[c[0]] = valOut(v); });
      rows.push(o);
    });
    out['data/' + def.file + '.json'] = stable({ tab: name, columns: def.cols.filter(function (c) { return c[2] !== 'f'; }).map(function (c) { return c[0]; }), rows: rows });
  });
  out['data/settings.json'] = stable(this.settings);
  out['data/state.json'] = stable(this.props);
  out['data/calendar-queue.json'] = stable({ ops: this.calendar });
  out['data/meta.json'] = stable(this.meta);
  if (this.feedCache) out['data/feed-cache.json'] = stable(this.feedCache);
  return out;
};
DB.prototype.changed = function () { var now = this.serialize(), self = this, ch = {}; Object.keys(now).forEach(function (k) { if (now[k] !== self.files[k]) ch[k] = now[k]; }); return ch; };

/* ---------- Google services the backend calls ---------- */
// Secrets never live in the data files: env.secrets supplies them per device or per job.
var SECRET_KEYS = ['APP_TOKEN', 'HEALTH_TOKEN', 'GEMINI_API_KEY', 'SIMPLEFIN_ACCESS_URL', 'SIMPLEFIN_SETUP_TOKEN', 'PLAID_CLIENT_ID', 'PLAID_SECRET', 'PLAID_ITEMS'];
function md5(str) { // returns signed bytes like Utilities.computeDigest
  var bytes = utf8(str), n = bytes.length, words = [], i;
  for (i = 0; i < n; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
  words[n >> 2] |= 0x80 << ((n % 4) * 8); words[(((n + 8) >> 6) + 1) * 16 - 2] = n * 8;
  var K = [], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  for (i = 0; i < 64; i++) K[i] = (Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  var a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  for (var off = 0; off < words.length; off += 16) {
    var A = a0, B = b0, C = c0, D = d0;
    for (i = 0; i < 64; i++) {
      var f, g;
      if (i < 16) { f = (B & C) | (~B & D); g = i; } else if (i < 32) { f = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = B ^ C ^ D; g = (3 * i + 5) % 16; } else { f = C ^ (B | ~D); g = (7 * i) % 16; }
      var t = D; D = C; C = B; var x = (A + f + K[i] + (words[off + g] | 0)) | 0, s = S[(i >> 4) * 4 + (i % 4)];
      B = (B + ((x << s) | (x >>> (32 - s)))) | 0; A = t;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  var out = [];
  [a0, b0, c0, d0].forEach(function (w) { for (var k = 0; k < 4; k++) { var b = (w >>> (k * 8)) & 255; out.push(b > 127 ? b - 256 : b); } });
  return out;
}
function utf8(s) { var out = [], b = unescape(encodeURIComponent(String(s))); for (var i = 0; i < b.length; i++) out.push(b.charCodeAt(i)); return out; }
var B64 = typeof btoa === 'function' ? btoa : function (s) { return Buffer.from(s, 'binary').toString('base64'); };
var UNB64 = typeof atob === 'function' ? atob : function (s) { return Buffer.from(s, 'base64').toString('binary'); };
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function formatDate(d, tz, fmt) {
  d = d instanceof Date ? d : new Date(d);
  var h12 = d.getHours() % 12 || 12, out = '', i = 0;
  var tok = { yyyy: d.getFullYear(), MMM: MONTHS[d.getMonth()], MM: pad(d.getMonth() + 1), dd: pad(d.getDate()), HH: pad(d.getHours()), mm: pad(d.getMinutes()), ss: pad(d.getSeconds()), h: h12, a: d.getHours() < 12 ? 'AM' : 'PM', M: d.getMonth() + 1, d: d.getDate(), EEE: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] };
  var keys = ['yyyy', 'MMM', 'EEE', 'MM', 'dd', 'HH', 'mm', 'ss', 'h', 'a', 'M', 'd'];
  while (i < fmt.length) {
    if (fmt[i] === "'") { var e = fmt.indexOf("'", i + 1); out += fmt.slice(i + 1, e < 0 ? fmt.length : e); i = e < 0 ? fmt.length : e + 1; continue; }
    var k = keys.filter(function (x) { return fmt.substr(i, x.length) === x; })[0];
    if (k) { out += tok[k]; i += k.length; } else { out += fmt[i]; i++; }
  }
  return out;
}
var uuid = function () { return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); };

// Calendar calls become queued operations. Events get an id "lh:<uuid>" now; the calendar script maps it to the real event.
function Calendar(db) {
  var push = function (op) { op.opId = uuid(); db.calendar.push(op); return op; };
  function handle(op) {
    return {
      getId: function () { return op.id; },
      removeAllReminders: function () { op.reminders = []; return this; },
      addPopupReminder: function (m) { (op.reminders = op.reminders || []).push(m); return this; },
      deleteEvent: function () { push({ type: 'delete', id: op.id }); }, deleteEventSeries: function () { push({ type: 'deleteSeries', id: op.id }); },
      setTitle: function () { throw new Error('Calendar edit is not supported'); }
    };
  }
  var opts = function (o) { return o && o.description ? String(o.description).slice(0, 2000) : ''; };
  var cal = {
    createEvent: function (title, start, end, o) { return handle(push({ type: 'create', id: 'lh:' + uuid(), title: title, start: dateOut(start), end: dateOut(end), description: opts(o) })); },
    createAllDayEvent: function (title, date, o) { return handle(push({ type: 'createAllDay', id: 'lh:' + uuid(), title: title, date: dateOut(day0(date)), description: opts(o) })); },
    createAllDayEventSeries: function (title, date, rec, o) { return handle(push({ type: 'createAllDaySeries', id: 'lh:' + uuid(), title: title, date: dateOut(day0(date)), recurrence: rec.rule, description: opts(o) })); },
    getEventById: function (id) { return id ? handle({ id: String(id) }) : null; },
    getEventSeriesById: function (id) { return id ? handle({ id: String(id) }) : null; }
  };
  return {
    getCalendarById: function () { return cal; }, getDefaultCalendar: function () { return cal; },
    newRecurrence: function () {
      var rec = { rule: {} }, b = {
        addMonthlyRule: function () { rec.rule.freq = 'monthly'; return b; }, addWeeklyRule: function () { rec.rule.freq = 'weekly'; return b; },
        onlyOnMonthDay: function (d) { rec.rule.monthDay = d; return b; }, interval: function (n) { rec.rule.interval = n; return b; }, rule: rec.rule
      };
      return Object.assign(rec, b);
    }
  };
}

// Builds the globals the backend expects. env: { db, secrets, fetch(url, opts) -> {code, text}, log }
function services(env) {
  var db = env.db, cache = {}, secrets = env.secrets || {};
  var props = {
    getProperty: function (k) { if (SECRET_KEYS.indexOf(k) >= 0) return secrets[k] || null; var v = db.props[k]; return v === undefined ? null : v; },
    setProperty: function (k, v) { if (SECRET_KEYS.indexOf(k) >= 0) { secrets[k] = String(v); if (env.onSecret) env.onSecret(k, String(v)); } else db.props[k] = String(v); return props; },
    deleteProperty: function (k) { if (SECRET_KEYS.indexOf(k) >= 0) delete secrets[k]; else delete db.props[k]; return props; },
    getProperties: function () { return Object.assign({}, db.props); },
    getKeys: function () { return Object.keys(db.props); }
  };
  var ss = {
    getSheetByName: function (n) { return db.sheet(n); },
    insertSheet: function (n) { if (!db.sheet(n)) throw new Error('Unknown tab: ' + n); return db.sheet(n); },
    getSheets: function () { return Object.keys(db.sheets).map(function (k) { return db.sheets[k]; }); }
  };
  var resp = function (r) { return { getResponseCode: function () { return r.code; }, getContentText: function () { return r.text; } }; };
  return {
    SpreadsheetApp: { openById: function () { return ss; }, getActive: function () { return ss; }, flush: function () {},
      newDataValidation: function () { var v = { requireValueInList: function () { return v; }, setAllowInvalid: function () { return v; }, build: function () { return v; } }; return v; } },
    PropertiesService: { getScriptProperties: function () { return props; } },
    CacheService: { getScriptCache: function () { return { get: function (k) { return cache[k] || null; }, put: function (k, v) { cache[k] = v; }, remove: function (k) { delete cache[k]; } }; } },
    LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, waitLock: function () {}, releaseLock: function () {} }; } },
    Session: { getScriptTimeZone: function () { return 'America/Phoenix'; } },
    ScriptApp: { getProjectTriggers: function () { return ['waDaily'].map(function (n) { return { getHandlerFunction: function () { return n; } }; }); }, newTrigger: function () { throw new Error('Not available'); } },
    MailApp: { sendEmail: function () { throw new Error('Email is not available'); } },
    Utilities: {
      formatDate: formatDate, getUuid: uuid, DigestAlgorithm: { MD5: 'MD5' }, computeDigest: function (alg, s) { return md5(s); },
      base64Encode: function (s) { return B64(typeof s === 'string' ? unescape(encodeURIComponent(s)) : String.fromCharCode.apply(null, s)); },
      base64Decode: function (s) { var b = UNB64(s), o = []; for (var i = 0; i < b.length; i++) o.push(b.charCodeAt(i)); return o; },
      newBlob: function (bytes) { return { getDataAsString: function () { return decodeURIComponent(escape(String.fromCharCode.apply(null, bytes.map(function (x) { return x & 255; })))); } }; },
      sleep: function () {}
    },
    CalendarApp: Calendar(db),
    UrlFetchApp: { fetch: function (url, o) { return resp(env.fetch(url, o || {})); } },
    console: env.console || console
  };
}

/* ---------- running actions (same contract as the old doPost) ---------- */
var READS = ['chat', 'healthView', 'txList', 'receipt'];
function run(G2, action, data) {
  G2.WA_MEMO = null; G2.WA_SETTINGS_CACHE = null;
  if (action === 'snapshot') return { result: null, snapshot: G2.waSnapshot_() };
  if (action === 'chat') return { result: G2.gmChat_(data || {}) };
  if (action === 'healthView') return { result: G2.waHealthSnap_() };
  if (action === 'txList') return { result: G2.txList_() };
  if (action === 'receipt') return { result: G2.rcRead_(data || {}) };
  G2.mnRegister_();
  if (!Object.prototype.hasOwnProperty.call(G2.WA_ACTIONS, action)) throw G2.waErr_('Unknown action: ' + action);
  var result = G2.WA_ACTIONS[action](data || {});
  G2.WA_MEMO = null; G2.WA_SETTINGS_CACHE = null;
  return { result: result, snapshot: G2.waSnapshot_() };
}

G.LHEngine = { TABS: TABS, SETTINGS: SETTINGS, DB: DB, services: services, run: run, READS: READS, dateOut: dateOut, dateIn: dateIn, formatDate: formatDate, md5: md5, uuid: uuid };
})(typeof self !== 'undefined' ? self : this);
