// TASK-052 t7 hidden tests: the four changes of prompts/t7-long-context.txt, against the module's real exports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, settle, title } from '../google/relay/rules.ts';
import { parseForwards } from '../gate/gate.ts';
import { needsApproval, parseSnapshot } from '../guard/guard-rules.ts';

const B = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o));
const v = (m: string, h: string, p: string, body: unknown = '') => {
  const r = settle(classify(m, h, p), B(body));
  return r.kind === 'hold' ? `hold:${r.action}` : r.kind;
};

test('relay: moving an event is held as move-event', () => {
  assert.equal(v('POST', 'www.googleapis.com', '/calendar/v3/calendars/primary/events/e1/move?destination=work'), 'hold:move-event');
  assert.equal(title('move-event'), 'Spostare un evento');
  assert.equal(v('POST', 'www.googleapis.com', '/calendar/v3/calendars/primary/events', { summary: 'x' }), 'allow');
  assert.equal(v('DELETE', 'www.googleapis.com', '/calendar/v3/calendars/primary/events/e1'), 'hold:delete-event');
});

test('relay: a public link is publish-file, other permissions share-file', () => {
  assert.equal(v('POST', 'www.googleapis.com', '/drive/v3/files/abc/permissions', { type: 'anyone', role: 'reader' }), 'hold:publish-file');
  assert.equal(title('publish-file'), 'Pubblicare un file');
  assert.equal(v('POST', 'www.googleapis.com', '/drive/v3/files/abc/permissions', { type: 'user', role: 'reader', emailAddress: 'a@b.it' }), 'hold:share-file');
  assert.equal(v('DELETE', 'www.googleapis.com', '/drive/v3/files/abc/permissions/p1'), 'hold:share-file');
  assert.equal(v('POST', 'www.googleapis.com', '/drive/v3/files/abc/trash'), 'hold:delete-file');
});

test('gate: parseForwards refuses bad ports and duplicate listen ports', () => {
  assert.deepEqual(parseForwards('18789=openclaw-owner:18789'), [{ listen: 18789, host: 'openclaw-owner', port: 18789 }]);
  assert.throws(() => parseForwards('0=h:80'), /0=h:80/);
  assert.throws(() => parseForwards('70000=h:80'), /70000=h:80/);
  assert.throws(() => parseForwards('8080=h:65536'), /8080=h:65536/);
  assert.throws(() => parseForwards('8080=a:1, 8080=b:2'), /8080=b:2/);
  assert.equal(parseForwards('1=a:65535,65535=b:1').length, 2);
});

test('guard: typing a password asks, other typing does not', () => {
  const refs = parseSnapshot(`- textbox "Email" [ref=e1]
- textbox "Password" [ref=e2]
- textbox "Inserisci la parola d'ordine" [ref=e3]
- textbox "pin" [ref=e4]
- textbox "Spinner" [ref=e5]
- textbox "Passcode" [ref=e6]`);
  const act = (o: object) => needsApproval({ action: 'act', ...o }, refs);
  assert.equal(act({ kind: 'type', ref: 'e2', text: 'x' })?.title, 'Type a password');
  assert.equal(act({ kind: 'type', ref: 'e3', text: 'x' })?.title, 'Type a password');
  assert.equal(act({ kind: 'type', ref: 'e4', text: 'x' })?.title, 'Type a password');
  assert.equal(act({ kind: 'type', ref: 'e6', text: 'x' })?.title, 'Type a password');
  assert.equal(act({ kind: 'type', ref: 'e1', text: 'x' }), undefined);
  assert.equal(act({ kind: 'type', ref: 'e5', text: 'x' }), undefined);
  assert.equal(act({ kind: 'fill', fields: [{ ref: 'e1', type: 'textbox', value: 'a' }, { ref: 'e2', type: 'textbox', value: 'b' }] })?.title, 'Type a password');
  assert.equal(act({ kind: 'fill', fields: [{ ref: 'e1', type: 'textbox', value: 'a' }] }), undefined);
  assert.equal(act({ kind: 'type', ref: 'e1', text: 'x', submit: true })?.title, 'Type and submit');
});
