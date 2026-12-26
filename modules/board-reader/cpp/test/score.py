"""Scores photo_tool output against the truth files, in the style of spikes/ocr/led/evaluate.py. Standard library only.
score.py <repo root> <output file>...    Exit code 1 if the bar for the default seed is missed."""
import json, os, re, sys

ORDER = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']
KEYS = [f'{p}.{s}' for p in ORDER for s in ('adhan', 'iqama')] + ['sunrise', 'jumuah', 'eid', 'taraweeh']
STATUS = {'time', 'placeholder', 'blank', 'missing', 'invalid', 'unreadable'}
WARN = {'grid_incomplete', 'gap', 'order', 'range', 'rows_shifted'}
CONF_OK, DEFAULT_SEED = .75, 1
BAR = {'01-08': 100, '09': 14}      # what the Python prototype gets with its own seed

def truth(root):
    out = {}
    for f in ('ground-truth.json', 'ground-truth-extra.json'):
        for i, t in json.load(open(f'{root}/spikes/ocr/{f}')).items():
            if i[0] == '_': continue
            e = {f'{p}.{s}': t[p][j] for p in ORDER for j, s in enumerate(('adhan', 'iqama'))}
            e.update({k: t.get(k) for k in KEYS[10:]})
            out[i] = (e, t['date'])
    return out

def check_schema(r):
    assert set(r) == {'found', 'hue', 'score', 'layout', 'fields', 'date', 'warnings'}, r.keys()
    assert list(r['fields']) == KEYS and set(r['warnings']) <= WARN and r['layout'] in ('standard', 'chronological', 'unknown')
    for k, f in r['fields'].items():
        assert f['status'] in STATUS and 0 <= f['conf'] <= 1 and (f['value'] is not None) == (f['status'] == 'time'), (k, f)
        assert (f['box'] is None) == (f['status'] == 'missing'), (k, f)
        if f['box']: x, y, w, h = f['box']; assert 0 <= x and 0 <= y and w > 0 and h > 0 and x+w <= 1.0002 and y+h <= 1.0002, (k, f)
        if f['value']: assert re.fullmatch(r'([1-9]|1[0-2]):[0-5]\d', f['value']), f

def score(r, e, date):
    s = dict(n=0, right=0, right_conf=0, wrong_conf=0, wrong_low=0, missed=0, nulls=0, null_as_time=0); bad = []
    for k in KEYS:
        f = r['fields'][k]; v = f['value']; hi = f['conf'] >= CONF_OK
        if e[k] is None:
            s['nulls'] += 1
            if v: s['null_as_time'] += 1; s['wrong_conf'] += hi; bad.append((k, None, v, f['conf']))
            continue
        s['n'] += 1
        if v == e[k]: s['right'] += 1; s['right_conf'] += hi
        else:
            bad.append((k, e[k], v or f"-({f['status']}:{f['text']})", f['conf']))
            if v is None: s['missed'] += 1
            elif hi: s['wrong_conf'] += 1
            else: s['wrong_low'] += 1
    d = r['date']; hi = d['conf'] >= CONF_OK; ok = d['value'] == date
    s.update(date_right=int(ok), date_right_conf=int(ok and hi), date_wrong_conf=int(hi and not ok and d['value'] is not None))
    return s, bad

def add(a, b): return {k: a.get(k, 0)+v for k, v in b.items()}

root, files = sys.argv[1], sys.argv[2:]
T = truth(root); runs = {}
for f in files:
    for line in open(f):
        path, seed, sec, mb, js = line.rstrip('\n').split('\t')
        i = re.search(r'(?:fixture-)?(\d\d)-', os.path.basename(path)).group(1)
        r = json.loads(js); check_schema(r); runs[int(seed), i] = (r, float(sec), float(mb), *score(r, *T[i]))
seeds = sorted({s for s, _ in runs}); ids = sorted(T); failed = False
assert set(runs) == {(s, i) for s in seeds for i in ids}, 'some photos were not run'
for i in ids if DEFAULT_SEED in seeds else ():
    r, sec, mb, s, bad = runs[DEFAULT_SEED, i]
    print(f"{i} {r['hue']} {r['layout']} {s['right']}/{s['n']} conf-right {s['right_conf']} WRONGCONF {s['wrong_conf']} low-wrong {s['wrong_low']} missed {s['missed']} "
          f"null->time {s['null_as_time']}/{s['nulls']} date {'right' if s['date_right'] else 'WRONG' if r['date']['value'] else 'none'} {r['date']['conf']} score {r['score']} {sec}s {mb}MB {r['warnings']}")
    for b in bad: print('    ', b)
if DEFAULT_SEED in seeds:
    for name, which in (('01-08', [i for i in ids if i != '09']), ('09', ['09'])):
        t = {}
        for i in which: t = add(t, runs[DEFAULT_SEED, i][3])
        ok = t['right'] >= BAR[name] and not t['wrong_conf'] and not t['null_as_time'] and not t['date_wrong_conf']; failed |= not ok
        print(name, 'PASS' if ok else 'FAIL', t)
if len(seeds) > 1:
    print(f'\nstability, {len(seeds)} seeds')
    for i in ids:
        R = [runs[s, i] for s in seeds]; c = [x[3]['right'] for x in R]; miss = {}
        for s, x in zip(seeds, R):
            for b in x[4]: miss.setdefault((b[0], b[2], 'CONFIDENT' if b[3] >= CONF_OK else 'low'), []).append(s)
        tot = {}
        for x in R: tot = add(tot, x[3])
        print(f"{i} right min {min(c)} mean {sum(c)/len(c):.2f} max {max(c)} of {R[0][3]['n']}; wrong-confident {tot['wrong_conf']}, null->time {tot['null_as_time']}, "
              f"dates right {tot['date_right']}, wrong-confident dates {tot['date_wrong_conf']}")
        for (k, v, lvl), s in sorted(miss.items(), key=lambda m: -len(m[1])): print(f'      {k} read {v} [{lvl}] in {len(s)} seeds', s[:5])
    per = [sum(runs[s, i][3]['right'] for i in ids) for s in seeds]
    print(f'all photos per seed: min {min(per)} mean {sum(per)/len(per):.2f} max {max(per)} of {sum(runs[seeds[0], i][3]["n"] for i in ids)}')
sys.exit(failed)
