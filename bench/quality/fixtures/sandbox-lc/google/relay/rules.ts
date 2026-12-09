// Which Google API calls wait for the user (TASK-044, doc-003 AF5): sending, deleting or trashing, sharing, and
// changing mail settings (filters, forwarding). Reading and editing documents run without asking.
// Pure functions, so they can be tested without a network.

export type Verdict =
  | { kind: 'allow' }
  | { kind: 'hold'; action: string }
  | { kind: 'body'; check: (body: Buffer) => Verdict }   // decided by the request body (read whole first)
  | { kind: 'deny'; why: string };

export const GOOGLE_API = /^([a-z0-9-]+\.)*googleapis\.com$/;

function json(body: Buffer): any { try { return JSON.parse(body.toString('utf8') || '{}'); } catch { return undefined; } }

export function classify(method: string, host: string, rawPath: string): Verdict {
  const m = method.toUpperCase();
  if (!GOOGLE_API.test(host)) return { kind: 'deny', why: 'not a Google API host' };
  const url = new URL(rawPath, 'https://x');
  const path = url.pathname.replace(/^\/upload\//, '/').replace(/\/+$/, '');
  const read = m === 'GET' || m === 'HEAD' || m === 'OPTIONS';

  // Batch: several calls in one multipart body (googleapiclient uses it). Each inner call gets the same rules, and
  // one risky call holds the whole batch.
  if (/^\/batch(\/|$)/.test(path)) {
    if (read) return { kind: 'allow' };
    return { kind: 'body', check: (b) => {
      const inner = batchParts(b);
      if (inner === undefined) return { kind: 'deny', why: 'unreadable batch' };
      for (const p of inner) {
        const v = settle(classify(p.method, host, p.path), p.body);
        if (v.kind !== 'allow') return v;
      }
      return { kind: 'allow' };
    } };
  }

  // Gmail
  let g = /^\/gmail\/v1\/users\/[^/]+\/(.*)$/.exec(path);
  if (g) {
    const rest = g[1];
    if (read) return { kind: 'allow' };
    if (/^(messages|drafts)\/send$/.test(rest)) return { kind: 'hold', action: 'send-mail' };
    if (m === 'DELETE' || /^(messages|threads)\/[^/]+\/trash$/.test(rest) || /^messages\/batchDelete$/.test(rest)) return { kind: 'hold', action: 'delete-mail' };
    if (/^settings(\/|$)/.test(rest)) return { kind: 'hold', action: 'mail-settings' };
    if (/^(messages\/batchModify|messages\/[^/]+\/modify|threads\/[^/]+\/modify)$/.test(rest)) {
      return { kind: 'body', check: (b) => (json(b)?.addLabelIds ?? []).includes('TRASH') ? { kind: 'hold', action: 'delete-mail' } : { kind: 'allow' } };
    }
    return { kind: 'allow' };   // drafts, labels, import, insert, modify
  }

  // Drive (v3 and v2)
  g = /^\/drive\/v[23]\/(.*)$/.exec(path);
  if (g) {
    const rest = g[1];
    if (read) return { kind: 'allow' };
    if (/^files\/[^/]+\/permissions(\/[^/]+)?$/.test(rest) || /^drives\/[^/]+\/permissions/.test(rest)) return { kind: 'hold', action: 'share-file' };
    if (m === 'DELETE' || /^files\/[^/]+\/trash$/.test(rest) || /^files\/trash$/.test(rest)) return { kind: 'hold', action: 'delete-file' };
    if ((m === 'PATCH' || m === 'PUT') && /^files\/[^/]+$/.test(rest)) {
      return { kind: 'body', check: (b) => {
        const j = json(b);
        // a media upload's body is the file itself: an overwrite with new content, which the file's history keeps
        if (j === undefined) return { kind: 'allow' };
        return j.trashed === true ? { kind: 'hold', action: 'delete-file' } : { kind: 'allow' };
      } };
    }
    return { kind: 'allow' };
  }

  // Calendar
  g = /^\/calendar\/v3\/(.*)$/.exec(path);
  if (g) {
    const rest = g[1];
    if (read) return { kind: 'allow' };
    if (/^calendars\/[^/]+\/acl/.test(rest)) return { kind: 'hold', action: 'share-calendar' };
    if (m === 'DELETE' || /^calendars\/[^/]+\/clear$/.test(rest)) return { kind: 'hold', action: 'delete-event' };
    const notify = url.searchParams.get('sendUpdates');
    if (/^calendars\/[^/]+\/events/.test(rest) && (notify === 'all' || notify === 'externalOnly')) return { kind: 'hold', action: 'invite' };
    return { kind: 'allow' };
  }

  // Docs, Sheets, sign-in and the rest of the Google APIs: reading and editing
  return { kind: 'allow' };
}

// The calls inside a batch body: each part is "application/http" holding "<METHOD> <path> HTTP/1.1", headers, a blank
// line and an optional body. Parts are found by the request line, so the boundary need not be known. Undefined when
// a part cannot be read, which refuses the batch.
export function batchParts(body: Buffer): { method: string; path: string; body: Buffer }[] | undefined {
  const text = body.toString('latin1');
  const out: { method: string; path: string; body: Buffer }[] = [];
  const re = /^(GET|POST|PUT|PATCH|DELETE|HEAD)\s+(\S+)\s+HTTP\/1\.1\r?$/gm;
  const starts: { i: number; method: string; path: string; end: number }[] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) starts.push({ i: m.index, method: m[1], path: m[2], end: m.index + m[0].length });
  if (starts.length === 0) return text.trim() ? undefined : [];
  for (let k = 0; k < starts.length; k++) {
    const s = starts[k];
    const stop = k + 1 < starts.length ? starts[k + 1].i : text.length;
    const chunk = text.slice(s.end, stop);
    const blank = chunk.search(/\r?\n\r?\n/);
    let inner = blank >= 0 ? chunk.slice(blank).replace(/^\r?\n\r?\n/, '') : '';
    inner = inner.replace(/\r?\n--[^\r\n]*(\r?\n)?[\s\S]*$/, '');   // up to the next boundary
    let path = s.path;
    try { if (/^https?:\/\//.test(path)) path = new URL(path).pathname + new URL(path).search; } catch { return undefined; }
    out.push({ method: s.method, path, body: Buffer.from(inner, 'latin1') });
  }
  return out;
}

// A batch body with the real token on every inner call: googleapiclient puts the client's own Authorization header in
// each part, and the client only has a placeholder (TASK-045: every part of a Gmail batch came back 401). Only the
// header block of each part is touched (from its request line to the first blank line); other bodies pass unchanged.
export function batchWithToken(path: string, body: Buffer, token: string): Buffer {
  if (!/^\/batch(\/|\?|$)/.test(path.replace(/^\/upload\//, '/'))) return body;
  const text = body.toString('latin1');
  const out = text.replace(/^((?:GET|POST|PUT|PATCH|DELETE|HEAD)\s+\S+\s+HTTP\/1\.1\r?\n)([\s\S]*?)(\r?\n\r?\n|(?![\s\S]))/gm,
    (_all, line: string, headers: string, end: string) =>
      line + headers.replace(/^authorization:[^\r\n]*/gim, `Authorization: Bearer ${token}`) + end);
  return out === text ? body : Buffer.from(out, 'latin1');
}

// Final verdict for a request whose body has been read (when the first verdict asked for it).
export function settle(v: Verdict, body: Buffer): Exclude<Verdict, { kind: 'body' }> {
  let r = v;
  while (r.kind === 'body') r = r.check(body);
  return r;
}

const TITLES: Record<string, string> = {
  'send-mail': 'Inviare una mail',
  'delete-mail': 'Eliminare della posta',
  'mail-settings': 'Cambiare le impostazioni della posta',
  'share-file': 'Condividere un file',
  'delete-file': 'Eliminare un file',
  'share-calendar': 'Condividere il calendario',
  'delete-event': 'Eliminare un evento',
  'invite': 'Mandare inviti',
};
export function title(action: string): string { return TITLES[action] ?? action; }

// What the user is shown: read from the request itself, never from what the agent says about it. For a batch, the
// risky call inside it.
export function describe(action: string, method: string, path: string, body: Buffer, host = 'www.googleapis.com'): string[] {
  if (/^\/batch(\/|$)/.test(path.split('?')[0])) {
    for (const p of batchParts(body) ?? []) {
      const v = settle(classify(p.method, host, p.path), p.body);
      if (v.kind === 'hold') return [`(in a batch) ${describe(v.action, p.method, p.path, p.body, host).join(' | ')}`];
    }
  }
  const out: string[] = [`${method} ${path.split('?')[0]}`];
  const j = json(body);
  if (action === 'send-mail') {
    const raw = typeof j?.raw === 'string' ? Buffer.from(j.raw, 'base64url').toString('utf8') : (j === undefined ? body.toString('utf8') : '');
    if (raw) {
      const [head, ...rest] = raw.split(/\r?\n\r?\n/);
      const unfolded = head.replace(/\r?\n[ \t]+/g, ' ');
      for (const h of ['To', 'Cc', 'Bcc', 'Subject']) {
        const v = new RegExp(`^${h}:\\s*(.*)$`, 'im').exec(unfolded);
        if (v) out.push(`${h}: ${decodeWords(v[1])}`);
      }
      const text = mailText(unfolded, rest.join('\n\n')).replace(/\s+/g, ' ').trim();
      if (text) out.push(`Testo: ${text.slice(0, 400)}${text.length > 400 ? '…' : ''}`);
    }
    if (j?.id) out.push(`Bozza: ${j.id}`);
  } else if (j && typeof j === 'object' && Object.keys(j).length) {
    for (const k of ['role', 'type', 'emailAddress', 'domain', 'trashed', 'criteria', 'action', 'forwardingEmail', 'emailAddress', 'summary', 'attendees', 'scope']) {
      if (j[k] !== undefined) out.push(`${k}: ${JSON.stringify(j[k]).slice(0, 300)}`);
    }
  }
  return out;
}

// The readable text of a message: its text/plain part, decoded (quoted-printable or base64).
function mailText(head: string, body: string): string {
  const ct = /^Content-Type:\s*([^;\r\n]+)(.*)$/im.exec(head);
  const cte = (/^Content-Transfer-Encoding:\s*(\S+)/im.exec(head)?.[1] ?? '').toLowerCase();
  if (ct && /^multipart\//i.test(ct[1])) {
    const b = /boundary="?([^";\r\n]+)"?/i.exec(ct[2]);
    if (!b) return body;
    const parts = body.split(`--${b[1]}`).map((p) => p.replace(/^\r?\n/, '')).filter((p) => p.trim() && !p.startsWith('--'));
    const pick = parts.find((p) => /^Content-Type:\s*text\/plain/im.test(p.split(/\r?\n\r?\n/)[0])) ?? parts.find((p) => /^Content-Type:\s*multipart\//im.test(p.split(/\r?\n\r?\n/)[0]));
    if (!pick) return '';
    const [h, ...r] = pick.split(/\r?\n\r?\n/);
    return mailText(h.replace(/\r?\n[ \t]+/g, ' '), r.join('\n\n'));
  }
  if (cte === 'base64') { try { return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8'); } catch { return body; } }
  if (cte === 'quoted-printable') {
    return Buffer.from(body.replace(/=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');
  }
  return body;
}

// RFC 2047 encoded words (=?utf-8?b?...?= and =?utf-8?q?...?=), as mail clients write non-ASCII subjects
function decodeWords(s: string): string {
  return s.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_m, _cs, enc, txt) => {
    try {
      return enc.toLowerCase() === 'b' ? Buffer.from(txt, 'base64').toString('utf8')
        : Buffer.from(txt.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_x: string, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');
    } catch { return txt; }
  });
}
