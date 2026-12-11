"""One-time migration: the export (from export-for-github.gs) -> life-hub-data JSON files.
Usage:  python migrate.py <export .csv (the _export tab) or .json> <path to life-hub-data checkout>
Writes data/*.json in the same format the app writes (see README). Run it on a clean checkout, then commit.
Column names come from lh-engine.js so the two never disagree."""
import ast, csv, io, json, re, sys
from pathlib import Path

ENGINE = Path(__file__).resolve().parent.parent / 'lh-engine.js'
src = ENGINE.read_text(encoding='utf-8')
TABS = {}
for m in re.finditer(r"^  '([^']+)': \{ file: '([^']+)', cols: (\[.*\]) \},?$", src, re.M):
    TABS[m.group(1)] = {'file': m.group(2), 'cols': ast.literal_eval(m.group(3))}
SETTINGS = {int(k): ast.literal_eval('[' + v + ']')[0] for k, v in re.findall(r"(\d+): \[('[^']+'), '[^']*'\]", src)}
assert len(TABS) == 14 and len(SETTINGS) == 13, (len(TABS), len(SETTINGS))

def empty(v): return v is None or v == ''

def main(export_path, repo):
    raw = Path(export_path).read_text(encoding='utf-8-sig')
    if export_path.lower().endswith('.csv'): raw = ''.join(r[0] for r in csv.reader(io.StringIO(raw)) if r)
    ex = json.loads(raw)
    out_dir = Path(repo) / 'data'; out_dir.mkdir(parents=True, exist_ok=True)
    def write(name, obj): (out_dir / name).write_text(json.dumps(obj, indent=1, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')
    report = []
    for tab, d in TABS.items():
        rows = []
        for r in ex['tabs'].get(tab, []):
            o = {}
            for i, c in enumerate(d['cols']):
                if len(c) > 2 and c[2] == 'f': continue          # formula columns are recalculated by the app
                v = r[i] if i < len(r) else ''
                if not empty(v): o[c[0]] = v
            stored = [k for k in o if o[k] is not False]
            if stored: rows.append(o)
        write(d['file'] + '.json', {'tab': tab, 'columns': [c[0] for c in d['cols'] if not (len(c) > 2 and c[2] == 'f')], 'rows': rows})
        report.append(f'{tab}: {len(rows)} rows')
    settings = {}
    for row, key in SETTINGS.items():
        v = ex['settings'].get(str(row), {}).get('value', '')
        if not empty(v): settings[key] = v
    write('settings.json', settings)
    props = {k: v for k, v in ex.get('props', {}).items() if not re.match(r'^(APP_TOKEN|HEALTH_TOKEN|GEMINI_API_KEY|SIMPLEFIN_|PLAID_)', k)}
    write('state.json', props)
    write('calendar-queue.json', {'ops': []})
    write('meta.json', {'version': 1, 'migratedFrom': 'Google Sheet', 'migratedAt': ex.get('exportedAt'), 'recentOps': []})
    print('\n'.join(report)); print('settings:', ', '.join(settings)); print('state keys:', ', '.join(sorted(props)))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
