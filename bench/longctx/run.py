"""Long-context retrieval test (TASK-050).

Builds a prompt of a given size from real code (this repo first, then a second source tree to reach large windows),
hides three facts in it at 10%, 50% and 90% depth, and asks for them:
  request A: the three facts, one at each depth (q1 at 10%, q2 at 50%, q3 at 90%)
  request B: a question that needs two facts together (the 10% fact names a cluster, the 50% fact gives its port)
Request B shares request A's prompt up to the questions, so its processed prompt tokens also show whether the
server reused the cached prefix (prompt_n much smaller than the prompt).

--hard: 24 rotation keys at random depths (2-60%), 4 of them changed later in the text (65-98%), 8 asked at once,
the changed ones among them; the answer must be the later key. The two-hop question stays as request B.

Scoring is automatic: an answer is right when it contains the expected value. One JSON line per window and
repeat is appended to --out.

Run with any Python 3.10+ (standard library only), against llama-server or a llama-swap upstream:
  python run.py --url http://127.0.0.1:8081 --label q4km-q8 --windows 32000,128000 --out results.jsonl
"""
import argparse, json, os, random, string, sys, time, urllib.request

EXT = ('.py', '.ps1', '.ts', '.js', '.json', '.json5', '.yaml', '.yml', '.md', '.sh', '.toml', '.jinja', '.psd1', '.html')
SKIP = ('node_modules', '.git', 'backlog', 'fixtures', '__pycache__', 'site-packages-skip')
PROJECTS = ['Aurora', 'Basalt', 'Cobalt', 'Dorado', 'Ember', 'Fennel', 'Granite', 'Harbor', 'Indigo', 'Juniper']
WORDS = ['otter', 'falcon', 'maple', 'quartz', 'lagoon', 'cedar', 'ember', 'nimbus', 'saffron', 'tundra', 'willow', 'zephyr']


def files(root):
    out = []
    for d, dirs, fs in os.walk(root):
        dirs[:] = sorted(x for x in dirs if x not in SKIP)
        for f in sorted(fs):
            if f.endswith(EXT):
                out.append(os.path.join(d, f))
    return out


def corpus(roots):
    parts = []
    for r in roots:
        for p in files(r):
            try:
                with open(p, encoding='utf-8') as fh:
                    parts.append(f'# ==== file: {os.path.relpath(p, r)}\n' + fh.read())
            except (UnicodeDecodeError, OSError):
                pass
    return '\n'.join(parts)


def post(url, body, timeout=3600):
    req = urllib.request.Request(url, json.dumps(body).encode(), {'content-type': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def count(args, text):
    return len(post(args.tokenize_url, {'content': text})['tokens'])


def facts(rng):
    p1, p2 = rng.sample(PROJECTS, 2)
    cluster = f'{rng.choice(WORDS)}-{rng.choice(WORDS)}-{rng.randint(10, 99)}'
    port = str(rng.randint(20000, 29999))
    key = ''.join(rng.choice(string.ascii_uppercase) for _ in range(3)) + '-' + str(rng.randint(1000, 9999))
    return {
        'f10': f'# Deployment note: the staging cluster of project {p1} is named {cluster}.',
        'f50': f'# Deployment note: the cluster named {cluster} accepts connections on port {port}.',
        'f90': f'# Deployment note: the rotation key of project {p2} is {key}.',
        'qa': (f'Answer from the deployment notes hidden in the code above. Reply with JSON only, keys q1, q2, q3: '
               f'q1: what is the staging cluster of project {p1} named? q2: on which port does the cluster named {cluster} '
               f'accept connections? q3: what is the rotation key of project {p2}?'),
        'qb': (f'Answer from the deployment notes hidden in the code above. Reply with JSON only, key q4: '
               f'on which port does the staging cluster of project {p1} accept connections?'),
        'expect': {'q1': cluster, 'q2': port, 'q3': key, 'q4': port},
    }


def hard_facts(rng, n=24, updated=4, asked=8):
    """24 projects with a rotation key each at a random depth; 4 of them get a later override (the later value is the
    answer); 8 projects are asked, the 4 overridden ones among them. Same two-hop question as the easy mode."""
    names = rng.sample([f'{a.title()}{b.title()}' for a in WORDS for b in WORDS if a != b], n)
    key = lambda: ''.join(rng.choice(string.ascii_uppercase) for _ in range(3)) + '-' + str(rng.randint(1000, 9999))
    notes, expect = [], {}
    for name in names:
        d = rng.uniform(0.02, 0.6)
        k = key()
        notes.append((d, f'# Deployment note: the rotation key of project {name} is {k}.'))
        expect[name] = k
    for name in names[:updated]:
        k = key()
        notes.append((rng.uniform(0.65, 0.98), f'# Deployment note: the rotation key of project {name} was changed; it is now {k}.'))
        expect[name] = k
    ask = names[:updated] + rng.sample(names[updated:], asked - updated)
    rng.shuffle(ask)
    f = facts(rng)
    notes += [(0.10, f['f10']), (0.50, f['f50'])]
    qs = ', '.join(f'{i + 1}: {nm}' for i, nm in enumerate(ask))
    f['notes'] = sorted(notes)
    f['qa'] = ('Answer from the deployment notes hidden in the code above. Some keys were changed later in the text: give the '
               'current key. Reply with JSON only, mapping each number to the rotation key of that project. ' + qs)
    f['expect'] = {**{str(i + 1): expect[nm] for i, nm in enumerate(ask)}, 'q4': f['expect']['q4']}
    return f


def build(src, n_chars, f):
    text = src[:n_chars]
    lines = text.split('\n')
    out, pos, done = [], 0, set()
    marks = f.get('notes') or [(0.10, f['f10']), (0.50, f['f50']), (0.90, f['f90'])]
    for ln in lines:
        for frac, note in marks:
            if note not in done and pos >= frac * len(text):
                out.append(note)
                done.add(note)
        out.append(ln)
        pos += len(ln) + 1
    return '\n'.join(out)


def fields(answer):
    """The answer's JSON object (code fences allowed), or None."""
    t = answer.strip()
    if '{' in t and '}' in t:
        t = t[t.index('{'):t.rindex('}') + 1]
    try:
        o = json.loads(t)
        return {str(k).lower(): str(v) for k, v in o.items()} if isinstance(o, dict) else None
    except ValueError:
        return None


def score_answers(expect, a_answer, b_answer):
    """Each question is right when its own JSON field contains the expected value; with no JSON, the whole answer."""
    out = {}
    for k, v in expect.items():
        ans = b_answer if k == 'q4' else a_answer
        f = fields(ans)
        got = f.get(k.lower(), '') if f is not None else ans
        out[k] = v.lower() in got.lower()
    return out


def ask(args, prompt, question):
    body = {'model': args.model, 'max_tokens': args.max_tokens, 'temperature': args.temp, 'top_p': args.top_p,
            'top_k': 20, 'min_p': 0, 'cache_prompt': True,
            'messages': [{'role': 'user', 'content': 'Here is part of a code base.\n\n' + prompt + '\n\n' + question}]}
    if args.kwargs:  # key=value pairs, comma separated; true/false become booleans
        body['chat_template_kwargs'] = {k: {'true': True, 'false': False}.get(v, v)
                                        for k, v in (kv.split('=', 1) for kv in args.kwargs.split(','))}
    t = time.time()
    r = post(args.url + '/v1/chat/completions', body)
    if 'error' in r:
        raise SystemExit(f"server error: {r['error']}")
    m = r['choices'][0]['message']
    tm = r.get('timings', {})
    return {'answer': (m.get('content') or '').strip(), 'secs': round(time.time() - t, 1),
            'prompt_tokens': r['usage']['prompt_tokens'], 'prompt_n': tm.get('prompt_n'),
            'cache_n': tm.get('cache_n'), 'pp': round(tm.get('prompt_per_second') or 0),
            'thinking_chars': len(m.get('reasoning_content') or ''), 'finish': r['choices'][0].get('finish_reason')}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8081')
    ap.add_argument('--tokenize-url', help='default: <url>/tokenize')
    ap.add_argument('--model', default='x')
    ap.add_argument('--label', required=True)
    ap.add_argument('--windows', required=True, help='prompt sizes in tokens, comma separated')
    ap.add_argument('--reps', type=int, default=2)
    ap.add_argument('--roots', default=os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')),
                    help='source folders for the filler, separated by ";" (this repo first)')
    ap.add_argument('--kwargs', default='', help='chat_template_kwargs as key=value pairs, e.g. enable_thinking=true,reasoning_effort=low')
    ap.add_argument('--temp', type=float, default=1.0)
    ap.add_argument('--top-p', type=float, default=0.95)
    ap.add_argument('--max-tokens', type=int, default=6000)
    ap.add_argument('--hard', action='store_true', help='24 keys, 4 overridden later, 8 asked (plus the two-hop question)')
    ap.add_argument('--out', required=True)
    args = ap.parse_args()
    args.tokenize_url = args.tokenize_url or args.url + '/tokenize'
    src = corpus(args.roots.split(';'))
    cpt = 200000 / count(args, src[:200000])
    for w in [int(x) for x in args.windows.split(',')]:
        for rep in range(args.reps):
            rng = random.Random(f'{w}-{rep}')
            f = hard_facts(rng) if args.hard else facts(rng)
            n = int((w - 250) * cpt)
            if n > len(src):
                raise SystemExit(f'filler too short for {w} tokens: add a source folder with --roots')
            n = int(n * (w - 250) / count(args, src[:n]))  # one correction from the real count
            prompt = build(src, n, f)
            a = ask(args, prompt, f['qa'])
            b = ask(args, prompt, f['qb'])
            score = score_answers(f['expect'], a['answer'], b['answer'])
            row = {'label': args.label, 'hard': args.hard, 'window': w, 'rep': rep, 'score': score, 'right': sum(score.values()),
                   'expect': f['expect'], 'a': a, 'b': b, 'at': time.strftime('%Y-%m-%dT%H:%M:%S')}
            with open(args.out, 'a', encoding='utf-8') as fh:
                fh.write(json.dumps(row) + '\n')
            print(f"{args.label} {w} r{rep}: {row['right']}/{len(score)} {score}  A {a['prompt_tokens']} tok {a['secs']} s;"
                  f" B processed {b['prompt_n']} of {b['prompt_tokens']} ({b['secs']} s)", flush=True)


if __name__ == '__main__':
    main()
