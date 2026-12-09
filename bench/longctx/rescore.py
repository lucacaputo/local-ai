"""Rescore results files written by run.py with the current scoring (per JSON field). Prints one line per run and a
summary per label and window:  python rescore.py results.jsonl [...]"""
import collections, importlib.util, json, os, sys

spec = importlib.util.spec_from_file_location('run', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'run.py'))
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)
tot = collections.defaultdict(lambda: [0, 0])
for path in sys.argv[1:]:
    for line in open(path, encoding='utf-8'):
        r = json.loads(line)
        s = run.score_answers(r['expect'], r['a']['answer'], r['b']['answer'])
        miss = [k for k, v in s.items() if not v]
        print(f"{os.path.basename(path)} {r['label']} {r['window']} r{r['rep']}: {sum(s.values())}/{len(s)} miss {miss}")
        t = tot[(os.path.basename(path), r['label'], r['window'])]
        t[0] += sum(s.values()); t[1] += len(s)
print()
for (f, label, w), (a, b) in tot.items():
    print(f'{f:16} {label:14} {w:>7}: {a}/{b}')
