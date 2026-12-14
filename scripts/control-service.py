"""Control service: starts and stops the local AI stack on request, so it can be run from another device
(m-3, TASK-025). It only runs scripts\\ai-up.ps1 and scripts\\ai-down.ps1, without parameters; it never
starts the stack by itself and holds no GPU memory. Since TASK-059 those also start and stop the owner's agent
sandbox (and Docker Desktop, if it is not running), so they get ACTION_TIMEOUT.

Listens on 127.0.0.1:4100. tailscale serve publishes it under /control on tailnet port 4000 and strips
that prefix (TASK-022). Routes:
  GET  /health  no auth; for the launcher's readiness check
  GET  /status  router, llama-swap, loaded model, VRAM, agent sandbox and its Control UI link, running action
  POST /up      runs ai-up.ps1 (game guard included)
  POST /down    runs ai-down.ps1
A request is let in only when tailscale serve forwarded it from a login on the router's allowlist
(Get-AllowedLogins in scripts\\lib\\stack.ps1, re-read on demand, see _allowed_logins) and it carries neither Origin nor
Sec-Fetch-Site, which browsers send and command-line clients do not (TASK-031). One up/down runs at a
time; a second one gets 409. Every request is logged to <root>\\logs\\control.log.

The launch page (TASK-060), for a browser or phone on the tailnet: /control/launch/ shows the stack and the owner's
agent, starts and stops them, lists the browsers waiting for the agent's device approval with Approve and Reject, and
opens the Control UI with the gateway token in the link's fragment (owner's choice, 2026-12-14). It uses no script.
  GET  /launch/                    the page (allowlisted login)
  GET  /launch/open                to the Control UI with the token when the agent is ready, else to the page; what
                                   /openclaw opens (TASK-061), so the client never holds the token
  POST /launch/up, /launch/down    start or stop, in the background; the page refreshes itself
  POST /launch/approve/<id>, /launch/reject/<id>   a pending device request, by an id in the current list
Its POSTs need, besides the login: Origin equal to the page's tailnet origin, Sec-Fetch-Site same-origin when sent, and
the page's token (new on every service start), so another site open in the same browser cannot press its buttons.

Usage: python control-service.py <root>      (started by scripts\\start-control.ps1)
"""
import html
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST, PORT = "127.0.0.1", 4100
SCRIPTS = os.path.dirname(os.path.abspath(__file__))
ROOT = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("LOCAL_AI_ROOT", r"D:\local-ai")
LOG = os.path.join(ROOT, "logs", "control.log")
ALLOWED_TTL, ALLOWED_RETRY = 60, 5   # seconds between re-reads of the allowlist: while it has logins / while empty
ACTION_TIMEOUT = 420   # s: Docker Desktop start (up to 120) + the stack + the sandbox (up to about 90)
SANDBOX, SANDBOX_PORT = "openclaw-owner", 18789   # scripts\sandbox.ps1: the owner's container and gateway port
MODEL_PORTS = {10001: "local-coder"}
TAILNET_PORT = 4000   # the tailnet port tailscale serve publishes /control on
PAGE_TOKEN = secrets.token_urlsafe(24)   # in the launch page's forms; new on every start
OPENCLAW = ["docker", "exec", SANDBOX, "node", "/app/openclaw.mjs"]
DEVICE_ID = re.compile(r"^[A-Za-z0-9_-]{6,128}$")   # llama-server port from config\llama-swap.yaml (one model)

_action_lock = threading.Lock()
_running = None   # "up" / "down" while one runs
_last = None   # the launch page's last action: {"action", "ok", "lines", "at"}
_log_lock = threading.Lock()
_allowed_lock = threading.Lock()
_initial = frozenset(x.strip().lower() for x in os.environ.get("LOCAL_AI_ALLOWED_LOGINS", "").split(",") if x.strip())
_allowed = {"logins": _initial, "at": time.monotonic() if _initial else float("-inf")}   # from scripts\start-control.ps1; empty: re-read at once


def _log(login, method, path, code, outcome):
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {login or '-'} {method} {path} {code} {outcome}\n"
    with _log_lock, open(LOG, "a", encoding="utf-8") as f:
        f.write(line)


def _allowed_logins():
    """The router's allowlist: <root>\\allowed-logins.txt if it exists, else the login this PC is signed in to Tailscale
    with (Get-AllowedLogins in scripts\\lib\\stack.ps1, the single place for this rule). Re-read every ALLOWED_TTL
    seconds, and every ALLOWED_RETRY seconds while empty: at logon the service starts before Tailscale is signed in
    (TASK-026), and a changed allowed-logins.txt applies without a restart."""
    with _allowed_lock:
        age = time.monotonic() - _allowed["at"]
        if age < (ALLOWED_TTL if _allowed["logins"] else ALLOWED_RETRY):
            return _allowed["logins"]
        stack = os.path.join(SCRIPTS, "lib", "stack.ps1")
        try:
            out = subprocess.run(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
                                  f". '{stack}'; (Get-AllowedLogins '{ROOT}') -join ','"],
                                 capture_output=True, text=True, errors="replace", timeout=30).stdout
            logins = frozenset(x.strip().lower() for x in out.strip().split(",") if x.strip())
        except Exception:
            logins = frozenset()
        if logins != _allowed["logins"]:
            _log("-", "ALLOWLIST", "-", "-", f"{len(logins)} allowed login(s)")
        _allowed.update(logins=logins, at=time.monotonic())
        return logins


def _http_ok(url):
    try:
        with urllib.request.urlopen(url, timeout=2) as r:
            return r.status == 200
    except Exception:
        return False


def _listening(port):
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _vram():
    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=memory.used,memory.total", "--format=csv,noheader,nounits"],
                             capture_output=True, text=True, timeout=10).stdout.splitlines()[0]
        used, total = (int(v) for v in out.split(","))
        return used, total
    except Exception:
        return None, None


def _sandbox(with_token=False):
    """(state, Control UI link) of the owner's sandbox, plus its gateway token when with_token. state: ready, starting,
    exited (stopped), not created, docker not running, docker not installed."""
    fmt = '{{.State.Status}}{{range .Config.Env}}{{if eq (index (split . "=") 0) "OPENCLAW_PUBLIC_ORIGIN"}} {{.}}{{end}}{{end}}'
    if with_token:
        fmt += '{{range .Config.Env}}{{if eq (index (split . "=") 0) "OPENCLAW_GATEWAY_TOKEN"}} {{.}}{{end}}{{end}}'
    try:
        p = subprocess.run(["docker", "inspect", "-f", fmt, SANDBOX], capture_output=True, text=True, errors="replace", timeout=15)
    except FileNotFoundError:
        return ("docker not installed", None) + ((None,) if with_token else ())
    except Exception:
        return ("docker not running", None) + ((None,) if with_token else ())
    if p.returncode != 0:
        state = "not created" if "no such" in (p.stdout + p.stderr).lower() else "docker not running"
        return (state, None) + ((None,) if with_token else ())
    words = p.stdout.split()
    state = words[0] if words else "unknown"
    env = dict(w.split("=", 1) for w in words[1:] if "=" in w)
    origin = env.get("OPENCLAW_PUBLIC_ORIGIN") or None
    if state == "running":
        state = "ready" if _http_ok(f"http://127.0.0.1:{SANDBOX_PORT}/readyz") else "starting"
    return (state, origin) + ((env.get("OPENCLAW_GATEWAY_TOKEN"),) if with_token else ())


def _status():
    router = _http_ok("http://127.0.0.1:4000/health/liveliness")
    swap = _http_ok("http://127.0.0.1:8080/health")
    used, total = _vram()
    sandbox, control_ui = _sandbox()
    return {
        "stack": "up" if router and swap else ("partial" if router or swap else "down"),
        "router": router,
        "llama_swap": swap,
        "model_loaded": next((name for port, name in MODEL_PORTS.items() if _listening(port)), None),
        "vram_used_mib": used,
        "vram_total_mib": total,
        "sandbox": sandbox,
        "control_ui": control_ui,
        "running": _running,
    }


def _run_script(name):
    """Runs scripts\\<name>.ps1 and returns (ok, lines). A throw comes back as its message only: the wrapper writes it
    to stderr as one line, where powershell -File would print the whole error record wrapped at the console width
    (which cut the game guard message, TASK-027). Warnings come through as one 'WARNING: ' line each, not wrapped."""
    script = os.path.join(SCRIPTS, f"{name}.ps1")
    p = subprocess.run(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
                        f"try {{ & '{script}' 3>&1 | ForEach-Object {{ if ($_ -is [Management.Automation.WarningRecord]) {{ 'WARNING: ' + $_.Message }} else {{ [string]$_ }} }}; exit 0 }} catch {{ [Console]::Error.WriteLine($_.Exception.Message); exit 1 }}"],
                       capture_output=True, text=True, errors="replace", timeout=ACTION_TIMEOUT)
    out = [line.rstrip() for line in p.stdout.splitlines() if line.strip()]
    if p.returncode == 0:
        return True, out
    err = [line.strip() for line in p.stderr.splitlines() if line.strip()]
    return False, out + err[-1:]


_tailnet = {"origin": os.environ.get("LOCAL_AI_TAILNET_ORIGIN"), "at": float("-inf")}


def _tailnet_origin():
    """http://<this PC's MagicDNS name>:4000, the launch page's origin as the browser sees it (LOCAL_AI_TAILNET_ORIGIN
    overrides, for tests). Re-read every ALLOWED_TTL seconds."""
    if os.environ.get("LOCAL_AI_TAILNET_ORIGIN") or time.monotonic() - _tailnet["at"] < ALLOWED_TTL:
        return _tailnet["origin"]
    try:
        out = subprocess.run([r"C:\Program Files\Tailscale\tailscale.exe", "status", "--json"],
                             capture_output=True, text=True, errors="replace", timeout=15).stdout
        name = json.loads(out)["Self"]["DNSName"].rstrip(".")
        _tailnet["origin"] = f"http://{name}:{TAILNET_PORT}" if name else None
    except Exception:
        _tailnet["origin"] = None
    _tailnet["at"] = time.monotonic()
    return _tailnet["origin"]


def _run_action(action):
    """Runs ai-<action> under _action_lock (already taken by the caller) and keeps the result for the launch page."""
    global _running, _last
    try:
        ok, lines = _run_script(f"ai-{action}")
    except subprocess.TimeoutExpired:
        ok, lines = False, [f"ai-{action} did not finish within {ACTION_TIMEOUT} s"]
    except Exception as e:
        ok, lines = False, [str(e)]
    finally:
        _running = None
        _action_lock.release()
    _last = {"action": action, "ok": ok, "lines": lines, "at": time.time()}
    _log("-", "LAUNCH", action, "-", f"{action} {'ok' if ok else 'failed'}: {(lines[0] if ok else lines[-1]) if lines else ''}")


def _pending_devices():
    """The agent's pending device requests, newest first, or None when they cannot be read."""
    try:
        p = subprocess.run(OPENCLAW + ["devices", "list", "--json"], capture_output=True, text=True, errors="replace", timeout=30)
        pending = json.loads(p.stdout).get("pending") or []
    except Exception:
        return None
    return sorted((d for d in pending if DEVICE_ID.match(str(d.get("requestId", "")))), key=lambda d: -(d.get("createdAtMs") or d.get("ts") or 0))


def _ago(ms):
    if not ms:
        return ""
    s = max(0, int(time.time() - ms / 1000))
    return f"{s} s fa" if s < 90 else (f"{s // 60} min fa" if s < 5400 else f"{s // 3600} h fa")


STACK_TEXT = {"up": "attivi", "down": "spenti", "partial": "avviati solo in parte (premi Ferma, poi Avvia)"}
AGENT_TEXT = {"ready": "pronto", "starting": "in avvio", "exited": "fermo", "created": "fermo", "not created": "non ancora creato",
              "docker not running": "fermo (Docker Desktop non è avviato: Avvia lo avvia)",
              "docker not installed": "non disponibile: Docker Desktop non è installato sul PC"}
PAGE_CSS = """:root{color-scheme:light dark;--bg:#fff;--fg:#1f2328;--mut:#59636e;--line:#d1d9e0;--ok:#1a7f37;--bad:#cf222e}
@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--mut:#9198a1;--line:#3d444d;--ok:#3fb950;--bad:#f85149}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif}main{max-width:40rem;margin:0 auto;padding:1.5rem 16px}
h1{font-size:1.5rem;margin:0 0 1rem}h2{font-size:1.1rem;margin:0 0 .5rem}section{border:1px solid var(--line);border-radius:8px;padding:1rem;margin:1rem 0}
.mut{color:var(--mut);font-size:.9rem}dl{display:grid;grid-template-columns:auto 1fr;gap:.25rem 1rem;margin:0}dt{color:var(--mut)}dd{margin:0}
.row{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1rem}form{margin:0}
button,a.btn{font:inherit;display:inline-block;padding:.6rem 1.3rem;border-radius:6px;border:1px solid var(--line);background:none;color:inherit;cursor:pointer;text-decoration:none}
.ok,a.btn.ok{background:var(--ok);border-color:var(--ok);color:#fff}summary{cursor:pointer;font-weight:600}.bad{color:var(--bad)}ul{padding-left:1.1rem;word-break:break-word;margin:.5rem 0}"""


def _launch_page():
    st = _status()
    state, ui, token = _sandbox(with_token=True)
    devices = _pending_devices() if state == "ready" else []
    esc = html.escape
    rows = [f"<dt>Modelli</dt><dd>{esc(STACK_TEXT.get(st['stack'], st['stack']))}</dd>",
            f"<dt>Assistente</dt><dd>{esc(AGENT_TEXT.get(state, state))}</dd>"]
    if st["running"]:
        busy = "Avvio in corso: di solito mezzo minuto, qualche minuto se Docker Desktop deve partire." if st["running"] == "up" else "Arresto in corso."
        rows.append(f"<dt>Ora</dt><dd>{busy}</dd>")
    form = lambda action, label, cls="": (f'<form method="post" action="{action}"><input type="hidden" name="t" value="{PAGE_TOKEN}">'
                                          f'<button{" class=" + chr(34) + cls + chr(34) if cls else ""}>{label}</button></form>')
    buttons = []
    if not st["running"]:
        if st["stack"] != "up" or state not in ("ready", "starting", "docker not installed"):
            buttons.append(form("up", "Avvia", "ok"))
        if st["stack"] != "down" or state in ("ready", "starting"):
            buttons.append(form("down", "Ferma"))
    if state == "ready" and ui and token:
        buttons.insert(0, f'<a class="btn ok" href="{esc(ui)}/#token={esc(token)}" rel="noreferrer">Apri l\'assistente</a>')
    last = ""
    if _last and time.time() - _last["at"] < 600:
        what = "Avvio" if _last["action"] == "up" else "Arresto"
        lines = [l for l in _last["lines"] if not l.startswith("Use: ")]
        last = (f'<section><details{"" if _last["ok"] else " open"}><summary class="{"" if _last["ok"] else "bad"}">{what} {"riuscito" if _last["ok"] else "non riuscito"}</summary>'
                f'<ul>{"".join(f"<li>{esc(l)}</li>" for l in lines)}</ul></details></section>')
    dev = ""
    if state == "ready":
        if devices is None:
            dev = '<section><h2>Nuovi browser</h2><p class="mut">Non riesco a leggere le richieste in attesa.</p></section>'
        elif devices:
            cards = []
            for d in devices:
                what = " · ".join(esc(str(d[k])) for k in ("platform", "clientId", "remoteIp") if d.get(k))
                rid = esc(d["requestId"])
                cards.append(f'<li><strong>{what or "dispositivo"}</strong> <span class="mut">{_ago(d.get("createdAtMs") or d.get("ts"))}</span>'
                             f'<div class="row">{form("approve/" + rid, "Approva", "ok")}{form("reject/" + rid, "Rifiuta")}</div></li>')
            dev = ('<section><h2>Nuovi browser in attesa</h2><p class="mut">Approva solo un browser che hai aperto tu, adesso.</p>'
                   f'<ul>{"".join(cards)}</ul></section>')
    refresh = 3 if st["running"] or state == "starting" else (5 if state == "ready" else 30)
    return f"""<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="same-origin"><meta http-equiv="refresh" content="{refresh}"><title>Assistente</title><style>{PAGE_CSS}</style></head>
<body><main><h1>Assistente</h1><section><dl>{"".join(rows)}</dl><div class="row">{"".join(buttons)}</div></section>{dev}{last}
<p class="mut">La prima volta, un nuovo browser chiede di essere approvato: torna qui e premi Approva.</p></main></body></html>"""


class Handler(BaseHTTPRequestHandler):
    server_version = "local-ai-control"
    sys_version = ""

    def _send(self, code, body, login, outcome):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        _log(login, self.command, self.path, code, outcome)

    def _caller(self):
        """The allowlisted Tailscale login of a non-browser request, else None."""
        login = (self.headers.get("Tailscale-User-Login") or "").strip().lower()
        from_browser = "Origin" in self.headers or "Sec-Fetch-Site" in self.headers
        return login if login and not from_browser and login in _allowed_logins() else None

    def _page(self, code, body, login, outcome, location=None):
        data = body.encode()
        self.send_response(code)
        if location:
            self.send_header("Location", location)
        self.send_header("Content-Type", "text/html; charset=utf-8" if body else "text/plain")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "same-origin")   # no-referrer would make the form's Origin "null"
        self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(data)
        _log(login, self.command, self.path.split("?", 1)[0], code, outcome)

    def _launch(self, path, raw_login):
        """The launch page and its actions (TASK-060)."""
        global _running
        if not raw_login or raw_login not in _allowed_logins():
            return self._page(403, "Non autorizzato: serve il login Tailscale del proprietario.", raw_login, "launch refused: login")
        if path == "/launch":
            return self._page(303, "", raw_login, "launch redirect", location="launch/")
        if self.command == "GET" and path == "/launch/":
            return self._page(200, _launch_page(), raw_login, "launch page")
        if self.command == "GET" and path == "/launch/open":
            state, ui, token = _sandbox(with_token=True)
            if state == "ready" and ui and token:
                return self._page(303, "", raw_login, "launch open: control ui", location=f"{ui}/#token={token}")
            return self._page(303, "", raw_login, f"launch open: agent {state}, page", location="./")
        m = re.fullmatch(r"/launch/(up|down|approve|reject)(?:/([A-Za-z0-9_-]{6,128}))?", path)
        if self.command != "POST" or not m or (m.group(1) in ("approve", "reject")) != bool(m.group(2)):
            return self._page(404, "Non trovato.", raw_login, "launch unknown route")
        origin = (self.headers.get("Origin") or "").rstrip("/")
        site = self.headers.get("Sec-Fetch-Site")
        expected = _tailnet_origin()
        length = min(int(self.headers.get("Content-Length") or 0), 4096)
        form = dict(x.split("=", 1) for x in self.rfile.read(length).decode("ascii", "replace").split("&") if "=" in x)
        if not expected or origin != expected or (site is not None and site != "same-origin"):
            return self._page(403, "Richiesta da un'altra pagina: rifiutata.", raw_login, f"launch refused: origin {origin or 'none'}, site {site or 'none'}")
        if not secrets.compare_digest(form.get("t", ""), PAGE_TOKEN):
            return self._page(403, "Pagina scaduta: ricaricala.", raw_login, "launch refused: stale page")
        action, rid = m.group(1), m.group(2)
        if action in ("up", "down"):
            if not _action_lock.acquire(blocking=False):
                return self._page(303, "", raw_login, f"launch busy ({_running})", location="./")
            _running = action
            threading.Thread(target=_run_action, args=(action,), daemon=True).start()
            return self._page(303, "", raw_login, f"launch {action} started", location="./")
        pending = _pending_devices() or []
        if rid not in {d["requestId"] for d in pending}:
            return self._page(303, "", raw_login, f"launch {action}: no such pending request", location="../")
        try:
            p = subprocess.run(OPENCLAW + ["devices", action, rid], capture_output=True, text=True, errors="replace", timeout=30)
            ok = p.returncode == 0
        except Exception:
            ok = False
        return self._page(303, "", raw_login, f"launch {action} {rid[:12]} {'ok' if ok else 'failed'}", location="../")

    def _handle(self):
        global _running
        path0 = self.path.split("?", 1)[0]
        if path0 == "/launch" or path0.startswith("/launch/"):
            return self._launch(path0, (self.headers.get("Tailscale-User-Login") or "").strip().lower())
        routes = {"/health": "GET", "/status": "GET", "/up": "POST", "/down": "POST"}
        path = self.path.split("?", 1)[0]
        raw_login = (self.headers.get("Tailscale-User-Login") or "").strip().lower()
        if path not in routes:
            return self._send(404, {"error": "unknown route"}, raw_login, "unknown route")
        if self.command != routes[path]:
            return self._send(405, {"error": f"use {routes[path]}"}, raw_login, "wrong method")
        if path == "/health":
            return self._send(200, {"ok": True}, raw_login, "health")
        login = self._caller()
        if login is None:
            hint = "" if _allowed_logins() else " (the PC has no allowed logins yet: is Tailscale signed in there?)"
            return self._send(401, {"error": "not authorised: needs an allowlisted Tailscale login, not from a browser" + hint}, raw_login, "refused")
        if path == "/status":
            return self._send(200, _status(), login, "status")
        action = path.lstrip("/")
        if not _action_lock.acquire(blocking=False):
            return self._send(409, {"error": f"busy: {_running} is running"}, login, f"busy ({_running})")
        try:
            _running = action
            ok, lines = _run_script(f"ai-{action}")
        except subprocess.TimeoutExpired:
            ok, lines = False, [f"ai-{action} did not finish within {ACTION_TIMEOUT} s"]
        finally:
            _running = None
            _action_lock.release()
        body = {"ok": ok, "action": action, "output": lines, "status": _status()}
        summary = (lines[0] if ok else lines[-1]) if lines else ""   # "Stack healthy ..." / "Stopped: ..." or the error
        return self._send(200 if ok else 422, body, login, f"{action} {'ok' if ok else 'failed'}: {summary}")

    do_GET = do_POST = _handle

    def log_message(self, *args):
        pass   # requests are logged by _log


if __name__ == "__main__":
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    _log("-", "START", "-", "-", f"listening on {HOST}:{PORT}, {len(_allowed['logins'])} allowed login(s) at start")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
