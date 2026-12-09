"""Coding long-context check (TASK-050, AC3).

Puts every text file under scripts/, sandbox/, config/ and bench/ (no node_modules, no fixtures) in one prompt and
asks five questions whose answers sit in single lines of those files. The answers are scored by hand against
code-check-key.md. Standard library only:
  python code-check.py --url http://127.0.0.1:8081 --label q4km-q8 --out answers.jsonl
"""
import argparse, json, os, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
DIRS = ['scripts', 'sandbox', 'config', 'bench']
EXT = ('.py', '.ps1', '.ts', '.js', '.json', '.json5', '.yaml', '.yml', '.md', '.sh', '.jinja', '.psd1', 'Dockerfile')
SKIP = {'node_modules', 'fixtures', '__pycache__', '.git'}
QUESTIONS = """Answer these five questions about the code base above. Name the file for each answer. Be brief.
1. On which host loopback port does a user's Google approval page listen by default?
2. Which PowerShell function publishes a local port on the tailnet, and which parameters does it take?
3. Which base image, with its tag, does the Google relay's Dockerfile start from?
4. Which environment variable lists the services the sandbox gate lets the sandbox reach, and in which file is it read?
5. What is the first port llama-swap gives to models, and at what percentage of the window does Claude Code compact?"""


def corpus():
    parts = []
    for top in DIRS:
        for d, dirs, fs in os.walk(os.path.join(REPO, top)):
            dirs[:] = sorted(x for x in dirs if x not in SKIP)
            for f in sorted(fs):
                if f.endswith(EXT):
                    p = os.path.join(d, f)
                    try:
                        with open(p, encoding='utf-8') as fh:
                            parts.append(f'===== file: {os.path.relpath(p, REPO).replace(os.sep, "/")}\n{fh.read()}')
                    except (UnicodeDecodeError, OSError):
                        pass
    return '\n\n'.join(parts)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8081')
    ap.add_argument('--model', default='x')
    ap.add_argument('--label', required=True)
    ap.add_argument('--kwargs', default='', help='chat_template_kwargs as key=value pairs')
    ap.add_argument('--out', required=True)
    args = ap.parse_args()
    body = {'model': args.model, 'max_tokens': 8000, 'temperature': 1.0, 'top_p': 0.95, 'top_k': 20,
            'messages': [{'role': 'user', 'content': 'Here is part of a code base.\n\n' + corpus() + '\n\n' + QUESTIONS}]}
    if args.kwargs:
        body['chat_template_kwargs'] = {k: {'true': True, 'false': False}.get(v, v)
                                        for k, v in (kv.split('=', 1) for kv in args.kwargs.split(','))}
    t = time.time()
    req = urllib.request.Request(args.url + '/v1/chat/completions', json.dumps(body).encode(), {'content-type': 'application/json'})
    r = json.load(urllib.request.urlopen(req, timeout=3600))
    row = {'label': args.label, 'prompt_tokens': r['usage']['prompt_tokens'], 'secs': round(time.time() - t, 1),
           'answer': r['choices'][0]['message'].get('content'), 'at': time.strftime('%Y-%m-%dT%H:%M:%S')}
    with open(args.out, 'a', encoding='utf-8') as fh:
        fh.write(json.dumps(row) + '\n')
    print(f"{args.label}: {row['prompt_tokens']} tok, {row['secs']} s\n{row['answer']}")


if __name__ == '__main__':
    main()
