/* What Brittany may see. Used when writing brittany-share (worker.js) and again when showing it (health.js).
   Never shared: mental health, substance use, sexual health. Anything tagged #private is never shared either.
   An entry that mentions any of these is left out whole; a profile list (for example medications) loses only that item. */
(function (G) {
  var BLOCK = new RegExp('\\b(' + [
    // mental health
    'mental', 'psych\\w*', 'therap(y|ist|ists)', 'counsel\\w*', 'anxiety', 'anxious', 'depress\\w*', 'panic', 'ptsd', 'ocd', 'adhd', 'bipolar',
    'suicid\\w*', 'self[- ]?harm', 'mood', 'intrusive', 'ruminat\\w*', 'health anxiety', 'cbt', 'emdr',
    'sertraline', 'zoloft', 'escitalopram', 'lexapro', 'citalopram', 'celexa', 'fluoxetine', 'prozac', 'paroxetine', 'paxil', 'venlafaxine', 'effexor',
    'duloxetine', 'cymbalta', 'bupropion', 'wellbutrin', 'mirtazapine', 'remeron', 'trazodone', 'buspirone', 'buspar', 'hydroxyzine', 'vistaril',
    'lorazepam', 'ativan', 'alprazolam', 'xanax', 'clonazepam', 'klonopin', 'diazepam', 'valium', 'quetiapine', 'seroquel', 'aripiprazole', 'abilify',
    'lamotrigine', 'lithium', 'ssri', 'snri', 'antidepressant\\w*', 'anxiolytic\\w*',
    // substance use
    'alcohol\\w*', 'beer', 'wine', 'liquor', 'sober\\w*', 'sobriety', 'relapse', 'aa meeting', 'cannabis', 'marijuana', 'weed', 'thc', 'cbd',
    'nicotine', 'vap(e|es|ing)', 'smok\\w*', 'cigar\\w*', 'tobacco', 'opioid\\w*', 'naloxone', 'narcan', 'suboxone', 'buprenorphine', 'methadone',
    'naltrexone', 'cocaine', 'meth', 'kratom', 'substance', 'addict\\w*', 'rehab',
    // sexual health
    'sex\\w*', 'std', 'stds', 'sti', 'stis', 'hiv', 'herpes', 'hpv test', 'chlamydia', 'gonorrh\\w*', 'syphilis', 'erectile', 'libido',
    'viagra', 'sildenafil', 'cialis', 'tadalafil', 'testosterone', 'contracept\\w*', 'condom\\w*', 'vasectomy', 'fertility', 'urolog\\w*'
  ].join('|') + ')\\b|#private', 'i'), PREP = /\bPrEP\b/;
  var bad = function () { for (var i = 0; i < arguments.length; i++) { var s = String(arguments[i] == null ? '' : arguments[i]); if (BLOCK.test(s) || PREP.test(s)) return true; } return false; };
  var DAY = 864e5;
  var str = function (v) { return v == null ? '' : String(v); };
  function profile(rows) {
    return (rows || []).filter(function (p) { return p && str(p.field) && !bad(p.field); }).map(function (p) {
      var parts = str(p.value).split(/\s*[,;\n]\s*/).filter(function (x) { return x && !bad(x); });
      return { field: str(p.field), value: parts.join(', '), notes: bad(p.notes) ? '' : str(p.notes) };
    }).filter(function (p) { return p.value || p.notes; });
  }
  function appointments(rows) {
    return (rows || []).filter(function (a) { return a && !bad(a.item, a.notes, a.category); })
      .map(function (a) { return { date: str(a.date), time: str(a.time), item: str(a.item), notes: str(a.notes) }; });
  }
  function log(rows, now) {
    var since = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - 30 * DAY;
    return (rows || []).filter(function (l) {
      if (!l || bad(l.type, l.item, l.value, l.notes)) return false;
      var m = str(l.date).match(/^(\d{4})-(\d\d)-(\d\d)/);
      return m && new Date(+m[1], +m[2] - 1, +m[3]).getTime() >= since;
    }).map(function (l) { return { date: str(l.date).slice(0, 10), type: str(l.type), item: str(l.item), value: str(l.value), notes: str(l.notes) }; });
  }
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  function build(snap, now) {
    return {
      format: 'brittany-share/1', source: 'life-hub',
      asOf: now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + 'T' + pad(now.getHours()) + ':' + pad(now.getMinutes()),
      profile: profile(snap.profile), appointments: appointments(snap.appointments), log: log(snap.log, now)
    };
  }
  var body = function (o) { return { profile: o.profile || [], appointments: o.appointments || [], log: o.log || [] }; };
  // Re-check a file read from the repo (any writer) before showing it
  function clean(o, now) { o = o || {}; return { format: o.format, source: o.source, asOf: str(o.asOf), profile: profile(o.profile), appointments: appointments(o.appointments), log: log(o.log, now) }; }
  G.LHShare = { build: build, body: body, clean: clean, blocked: bad };
})(typeof self !== 'undefined' ? self : this);
