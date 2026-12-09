// TASK-044: local-ai-guard, an OpenClaw plugin baked read-only into the sandbox image (plugins.load.paths). Before a
// browser action that may submit, buy, post, delete or sign in, it pauses the run and asks the user in the Control UI
// (plugin approvals). It remembers each session's last browser snapshot to know what a "click e12" is.
// A soft layer: the gateway and the agent's shell share the container and its user, so a determined agent can get
// around it (decision-017). Google actions are held outside the sandbox, by the relay.
import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry';
import { needsApproval, parseSnapshot } from './guard-rules.ts';
import type { Refs } from './guard-rules.ts';

const sessions = new Map<string, Refs>();
const refsFor = (key: string | undefined) => {
  const k = key ?? '-';
  let r = sessions.get(k);
  if (!r) { r = new Map(); sessions.set(k, r); if (sessions.size > 200) sessions.delete(sessions.keys().next().value as string); }
  return r;
};
const text = (v: unknown): string => { try { return typeof v === 'string' ? v : JSON.stringify(v) ?? ''; } catch { return ''; } };

export default definePluginEntry({
  id: 'local-ai-guard',
  name: 'Local AI guard',
  description: 'Asks the user before browser actions that submit, buy, post, delete or sign in.',
  register(api: any) {
    api.on('after_tool_call', (event: any, ctx: any) => {
      const out = text(event?.result ?? event?.output ?? event);
      if (out.includes('[ref=')) {
        const refs = refsFor(ctx?.sessionKey);
        if (String(event?.params?.action ?? '') === 'snapshot') refs.clear();
        parseSnapshot(out.replace(/\\n/g, '\n').replace(/\\"/g, '"'), refs);
      }
    }, { matcher: ['browser'] });

    api.on('before_tool_call', (event: any, ctx: any) => {
      const ask = needsApproval((event?.params ?? {}) as Record<string, unknown>, refsFor(ctx?.sessionKey));
      if (!ask) return undefined;
      return {
        requireApproval: {
          title: ask.title.slice(0, 80),
          description: ask.description.slice(0, 500),
          severity: 'warning',
          allowedDecisions: ['allow-once', 'deny'],
          timeoutMs: 600_000,
        },
      };
    }, { matcher: ['browser'], priority: 100 });
  },
});
