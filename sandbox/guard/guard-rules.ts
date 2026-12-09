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
