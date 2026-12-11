/**
 * Life Hub calendar helper (the only part of Life Hub left on Google).
 * It creates and deletes Google Calendar events when the app asks. It stores no Life Hub data,
 * only a map from the app's event ids ("lh:...") to real event ids, and which requests it already did.
 *
 * Setup (once): new Apps Script project > paste this file > Project Settings > Script properties:
 *   CAL_KEY = a long random string (the same "calendar key" goes in the app's setup link)
 * Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone. Copy the /exec URL into config.js (CAL_API).
 * Run setupCalendarKey() once if you want the script to make a key for you (it shows in the log).
 */
var CAL_ID = 'primary'; // your main Google calendar

function doPost(e) {
  var out;
  try { out = handle_(JSON.parse(e.postData.contents)); }
  catch (err) { out = { ok: false, error: err.userFacing ? err.message : 'Calendar script error' }; console.error(err && err.stack || err); }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(m) { var e = new Error(m); e.userFacing = true; return e; }

function handle_(body) {
  var p = PropertiesService.getScriptProperties(), real = p.getProperty('CAL_KEY'), key = String(body.key || '');
  if (!real || key.length !== real.length) throw fail_('Calendar key not accepted');
  var diff = 0; for (var i = 0; i < real.length; i++) diff |= real.charCodeAt(i) ^ key.charCodeAt(i);
  if (diff) throw fail_('Calendar key not accepted');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw fail_('Busy, try again');
  try {
    var map = store_(p, 'm:'), did = store_(p, 'd:'), done = [], errors = [];
    var cal = CalendarApp.getCalendarById(CAL_ID) || CalendarApp.getDefaultCalendar();
    (body.ops || []).slice(0, 50).forEach(function (op) {
      if (!op || !op.opId) return;
      if (did.get(op.opId)) { done.push(op.opId); return; } // already did this one
      try {
        apply_(cal, op, map);
        did.set(op.opId, String(Date.now())); done.push(op.opId);
      } catch (err) {
        errors.push((op.title || op.type) + ': ' + err.message);
        if (/not found|does not exist/i.test(err.message)) { did.set(op.opId, String(Date.now())); done.push(op.opId); } // nothing left to delete
      }
    });
    prune_(p);
    return { ok: true, done: done, errors: errors };
  } finally { lock.releaseLock(); }
}

function apply_(cal, op, map) {
  var ev, title = String(op.title || 'Life Hub').slice(0, 200), opts = op.description ? { description: String(op.description).slice(0, 2000) } : {};
  if (op.type === 'create') ev = cal.createEvent(title, date_(op.start), date_(op.end), opts);
  else if (op.type === 'createAllDay') ev = cal.createAllDayEvent(title, date_(op.date), opts);
  else if (op.type === 'createAllDaySeries') {
    var r = op.recurrence || {}, rec = CalendarApp.newRecurrence();
    if (r.freq === 'monthly') rec.addMonthlyRule().onlyOnMonthDay(Math.min(Math.max(Number(r.monthDay) || 1, 1), 28));
    else if (r.freq === 'weekly') rec.addWeeklyRule().interval(Math.max(Number(r.interval) || 1, 1));
    else throw new Error('Unknown repeat rule');
    ev = cal.createAllDayEventSeries(title, date_(op.date), rec, opts);
  } else if (op.type === 'delete' || op.type === 'deleteSeries') {
    var id = map.get(op.id) || op.id; // old events from the Sheet days use their real id
    var target = op.type === 'deleteSeries' ? (cal.getEventSeriesById(id) || cal.getEventById(id)) : (cal.getEventById(id) || cal.getEventSeriesById(id));
    if (!target) throw new Error('event not found');
    if (target.deleteEventSeries) target.deleteEventSeries(); else target.deleteEvent();
    if (map.get(op.id)) map.del(op.id);
    return;
  } else throw new Error('Unknown request ' + op.type);
  if (op.reminders) { ev.removeAllReminders(); op.reminders.slice(0, 5).forEach(function (m) { ev.addPopupReminder(Number(m) || 0); }); }
  if (op.id) map.set(op.id, ev.getId());
}

function date_(s) {
  var m = String(s).match(/^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d))?)?$/);
  if (!m) throw new Error('Bad date ' + s);
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
}
// One script setting per entry ("m:<app id>" = real event id, "d:<request id>" = time done), so no value gets too big.
function store_(p, pre) {
  return { get: function (k) { return p.getProperty(pre + k); }, set: function (k, v) { p.setProperty(pre + k, v); }, del: function (k) { p.deleteProperty(pre + k); } };
}
// Forget requests done more than 60 days ago. Event ids are kept while the event may still be deleted.
function prune_(p) {
  var all = p.getProperties(), cut = Date.now() - 60 * 864e5;
  Object.keys(all).forEach(function (k) { if (k.indexOf('d:') === 0 && Number(all[k]) < cut) p.deleteProperty(k); });
}

function setupCalendarKey() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('CAL_KEY')) p.setProperty('CAL_KEY', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  console.log('Calendar key is in Project Settings > Script properties > CAL_KEY. Put it in the app (Settings > Keys on this device).');
}
