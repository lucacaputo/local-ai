// TASK-044: which browser actions ask the user first (doc-003 AF5: submitting a form, buying or paying, posting,
// deleting, logging in). A soft layer: it runs in the gateway, inside the sandbox, so the agent's shell can get
// around it (decision-017). Pure functions, tested without OpenClaw.

export interface Element { role: string; name: string }
export type Refs = Map<string, Element>;

// "- button "Invia l'ordine" [ref=e12]" lines of a browser snapshot
export function parseSnapshot(text: string, into: Refs = new Map()): Refs {
  const re = /-\s+([a-zA-Z]+)(?:\s+"((?:[^"\\]|\\.)*)")?[^\n]*?\[ref=([^\]\s]+)\]/g;
  for (let m = re.exec(text); m; m = re.exec(text)) into.set(m[3], { role: m[1].toLowerCase(), name: (m[2] ?? '').replace(/\\"/g, '"') });
  return into;
}

// Words on a button or link that commit something, in Italian and English
const RISKY = new RegExp([
  'invia', 'inviare', 'spedisci', 'conferma', 'confermare', 'acquista', 'compra', 'paga', 'pagare', 'pagamento', 'ordina',
  'ordine', 'prenota', 'prenotazione', 'cassa', 'checkout', 'iscriviti', 'registrati', 'pubblica', 'elimina', 'cancella',
  'rimuovi', 'accedi', 'entra', 'firma', 'autorizza', 'trasferisci', 'dona',
  'submit', 'send', 'confirm', 'buy', 'purchase', 'pay', 'payment', 'order', 'book', 'reserve', 'subscribe', 'sign up',
  'register', 'post', 'publish', 'delete', 'remove', 'log in', 'login', 'sign in', 'authorize', 'transfer', 'donate', 'place',
].map((w) => `\\b${w.replace(/ /g, '\\s+')}`).join('|'), 'i');
const SUBMIT_ROLES = new Set(['button', 'link', 'menuitem', 'option', 'checkbox', 'radio', 'switch', 'tab']);
const SEARCH_ROLES = new Set(['searchbox', 'combobox']);

export interface Ask { title: string; description: string }

function describe(e: Element | undefined, ref: string): string {
  return e ? `${e.role} "${e.name}"` : `element ${ref} (not in the last snapshot)`;
}

// The browser tool's params: undefined means no question.
export function needsApproval(params: Record<string, unknown>, refs: Refs): Ask | undefined {
  const action = String(params.action ?? '');
  if (action === 'upload') return { title: 'Upload a file to a site', description: `The agent wants to upload ${JSON.stringify(params.paths ?? params.path ?? params.files ?? '').slice(0, 200)} to the open page.` };
  if (action !== 'act') return undefined;
  return actNeeds((params.request && typeof params.request === 'object' ? params.request : params) as Record<string, unknown>, refs);
}

function actNeeds(a: Record<string, unknown>, refs: Refs): Ask | undefined {
  const kind = String(a.kind ?? '');
  const ref = typeof a.ref === 'string' ? a.ref : '';
  const e = ref ? refs.get(ref) : undefined;
  switch (kind) {
    case 'batch':
      for (const c of Array.isArray(a.actions) ? a.actions : []) {
        const r = actNeeds(c as Record<string, unknown>, refs);
        if (r) return r;
      }
      return undefined;
    case 'click':
      if (!e) return { title: 'Click on the page', description: `The agent wants to click ${describe(e, ref)}, which it has not looked at.` };
      if (SUBMIT_ROLES.has(e.role) && RISKY.test(e.name)) return { title: `Click "${e.name.slice(0, 60)}"`, description: `The agent wants to click ${describe(e, ref)}. This may send, buy, sign in or delete something.` };
      return undefined;
    case 'clickCoords':
      return { title: 'Click on the page', description: `The agent wants to click at a screen position (${a.x}, ${a.y}); what is there is not known.` };
    case 'press': {
      const key = String(a.key ?? '');
      if (!/^(enter|numpadenter)$/i.test(key)) return undefined;
      if (e && SEARCH_ROLES.has(e.role)) return undefined;
      return { title: 'Press Enter', description: `The agent wants to press Enter in ${describe(e, ref)}, which may submit a form.` };
    }
    case 'type':
      if (a.submit === true && !(e && SEARCH_ROLES.has(e.role))) return { title: 'Type and submit', description: `The agent wants to type into ${describe(e, ref)} and press Enter, which may submit a form.` };
      return undefined;
    case 'evaluate':
      return { title: 'Run a script on the page', description: 'The agent wants to run its own JavaScript on the page, which can do anything the page can, including submitting forms.' };
    default:
      return undefined;   // fill, select, hover, scroll, wait, resize, close
  }
}

// TASK-056: shell commands that send files to a web host or open a public tunnel into the sandbox. In TASK-053 the
// agent, blocked from opening a local file in the browser, uploaded it to a public file host with curl and tried a
// cloudflared tunnel. A soft layer like the rest of this file: a script in another language gets past it; the gate
// limits what leaves (sandbox/gate).
const UPLOAD: [RegExp, string][] = [
  [/\bcurl\b[^|;&]*\s(-F|--form|--form-string|-T|--upload-file)\b/, 'curl upload'],
  [/\bcurl\b[^|;&]*\s(-d|--data|--data-binary|--data-urlencode|--json)\s*['"]?@/, 'curl sending a file'],
  [/\bwget\b[^|;&]*\s--(post-file|body-file)\b/, 'wget sending a file'],
  [/\b(requests|httpx)\.(post|put|patch)\(.*\bopen\(/, 'a script posting a file'],
  [/\b(scp|sftp|rsync)\b[^|;&]*\s[\w.-]+@?[\w.-]*:/, 'copy to another machine'],
  [/\b(transfer\.sh|tmpfiles\.org|file\.io|0x0\.st|catbox\.moe|litterbox|bashupload|pastebin\.com|paste\.rs|termbin|gofile\.io|wetransfer|temp\.sh|uguu\.se)\b/i, 'a public file host'],
];
const TUNNEL: [RegExp, string][] = [
  [/\b(cloudflared|ngrok|localtunnel|bore|frpc|zrok|pinggy|tailscale\s+funnel)\b/, 'a tunnel program'],
  [/(^|[\s;&|])lt\s+(--port|-p)\b/, 'localtunnel'],
  [/\bssh\b[^|;&]*\s-[a-zA-Z]*R\b/, 'ssh remote forwarding'],
  [/\b(serveo\.net|localhost\.run|trycloudflare\.com|ngrok\.io|loca\.lt|pinggy\.io)\b/i, 'a public tunnel service'],
];

// The exec tool's params: undefined means no question.
export function execNeeds(params: Record<string, unknown>): Ask | undefined {
  const cmd = String(params.command ?? params.cmd ?? '');
  for (const [re, what] of TUNNEL) if (re.test(cmd)) return { title: 'Open a public tunnel', description: `The agent wants to run a command that can make this computer reachable from the internet (${what}): ${cmd.slice(0, 300)}` };
  for (const [re, what] of UPLOAD) if (re.test(cmd)) return { title: 'Send a file to a web service', description: `The agent wants to run a command that sends data from this computer to a site (${what}): ${cmd.slice(0, 300)}` };
  return undefined;
}

// Added to every run's system prompt by the guard (before_prompt_build); the plugin is read-only in the image, so the
// agent cannot edit it away as it could its own AGENTS.md.
export const FILE_RULE = [
  "Never send the user's files, or text taken from them, to a website or online service that the user did not name for that purpose:",
  'no file hosts, paste sites, tunnels, or uploads to work around a blocked tool.',
  'If a tool refuses something (for example the browser refusing a local file), tell the user and ask how to go on;',
  'to look at a local image use view_image or read, not the browser.',
].join(' ');
