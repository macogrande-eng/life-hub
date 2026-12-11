/**
 * ONE-TIME migration helper. Paste into the existing "Life Hub Script" project as a new file, run
 * exportForGitHub once, then delete this file. It writes the export into a temporary tab "_export" (column A),
 * which is downloaded as CSV and then deleted. It needs no new permissions (no Drive access).
 * It copies every data tab plus the non-secret script settings (bank account matches and sync state).
 * Keys and tokens (APP_TOKEN, HEALTH_TOKEN, GEMINI_API_KEY, SIMPLEFIN_*, PLAID_*) are never read.
 */
function exportForGitHub() {
  var ss = SpreadsheetApp.getActive(), tz = Session.getScriptTimeZone() || 'America/Phoenix';
  var tabs = ['Moves', 'Spending', 'Payments', 'Money In', 'Accounts', 'Bills', 'Debts', 'Coming Costs', 'Check Planner', 'Needs', 'Habits', 'Appointments', 'Health Profile', 'Health Log'];
  var cell = function (v) {
    if (!(v instanceof Date)) return v;
    if (v.getFullYear() < 1900) return Utilities.formatDate(v, tz, 'h:mm a'); // a time of day with no date
    var s = Utilities.formatDate(v, tz, "yyyy-MM-dd'T'HH:mm:ss");
    return /T00:00:00$/.test(s) ? s.slice(0, 10) : s;
  };
  var out = { exportedAt: Utilities.formatDate(new Date(), tz, "yyyy-MM-dd'T'HH:mm:ss"), timeZone: tz, tabs: {}, settings: {}, props: {} };
  tabs.forEach(function (t) {
    var sh = ss.getSheetByName(t); if (!sh) { out.tabs[t] = []; return; }
    var last = sh.getLastRow(), w = sh.getLastColumn();
    out.tabs[t] = last < 5 ? [] : sh.getRange(5, 1, last - 4, w).getValues().map(function (r) { return r.map(cell); });
  });
  var st = ss.getSheetByName('Settings');
  [5, 6, 7, 8, 9, 34, 35, 36, 37, 38, 39, 40, 41].forEach(function (r) { out.settings[r] = { label: st.getRange(r, 1).getValue(), value: cell(st.getRange(r, 2).getValue()) }; });
  var SECRET = /^(APP_TOKEN|HEALTH_TOKEN|GEMINI_API_KEY|SIMPLEFIN_|PLAID_)/;
  var p = PropertiesService.getScriptProperties();
  p.getKeys().forEach(function (k) { if (!SECRET.test(k)) out.props[k] = p.getProperty(k); });
  var text = JSON.stringify(out), parts = [];
  for (var i = 0; i < text.length; i += 40000) parts.push([text.slice(i, i + 40000)]);
  var tmp = ss.getSheetByName('_export') || ss.insertSheet('_export');
  tmp.clear(); tmp.getRange(1, 1, parts.length, 1).setNumberFormat('@').setValues(parts);
  console.log('Export written to tab _export: ' + parts.length + ' cell(s), ' + text.length + ' characters. gid=' + tmp.getSheetId());
}
