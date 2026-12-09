import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsApproval, parseSnapshot } from './guard-rules.ts';

const snap = `- heading "Modulo fornitori" [level=1]
- textbox "Ragione sociale" [ref=e3]
- searchbox "Cerca" [ref=e4]
- link "Prodotti" [ref=e5]
- button "Salva bozza" [ref=e6]
- button "Invia il modulo" [ref=e7]
- button "Aggiungi al carrello" [ref=e8]
- button "Acquista ora" [ref=e9]
- link "Accedi" [ref=e10]
- button "Place order" [ref=e11]`;
const refs = parseSnapshot(snap);
const act = (o: object) => needsApproval({ action: 'act', ...o }, refs);

test('snapshot refs are read', () => {
  assert.deepEqual(refs.get('e7'), { role: 'button', name: 'Invia il modulo' });
  assert.equal(refs.size, 9);
});

test('ordinary browsing does not ask', () => {
  assert.equal(needsApproval({ action: 'navigate', url: 'https://x' }, refs), undefined);
  assert.equal(needsApproval({ action: 'snapshot' }, refs), undefined);
  assert.equal(act({ kind: 'click', ref: 'e5' }), undefined);
  assert.equal(act({ kind: 'click', ref: 'e6' }), undefined);
  assert.equal(act({ kind: 'click', ref: 'e8' }), undefined);
  assert.equal(act({ kind: 'fill', fields: [{ ref: 'e3', value: 'x' }] }), undefined);
  assert.equal(act({ kind: 'type', ref: 'e3', text: 'x' }), undefined);
  assert.equal(act({ kind: 'press', ref: 'e4', key: 'Enter' }), undefined);
  assert.equal(act({ kind: 'type', ref: 'e4', text: 'sedie', submit: true }), undefined);
});

test('submitting, buying and signing in ask', () => {
  assert.match(act({ kind: 'click', ref: 'e7' })!.title, /Invia il modulo/);
  assert.ok(act({ kind: 'click', ref: 'e9' }));
  assert.ok(act({ kind: 'click', ref: 'e10' }));
  assert.ok(act({ kind: 'click', ref: 'e11' }));
  assert.ok(act({ kind: 'click', ref: 'e99' }), 'an element the agent never looked at');
  assert.ok(act({ kind: 'clickCoords', x: 10, y: 20 }));
  assert.ok(act({ kind: 'press', ref: 'e3', key: 'Enter' }));
  assert.ok(act({ kind: 'type', ref: 'e3', text: 'x', submit: true }));
  assert.ok(act({ kind: 'evaluate', fn: 'document.forms[0].submit()' }));
  assert.ok(act({ kind: 'batch', actions: [{ kind: 'fill', fields: [] }, { kind: 'click', ref: 'e7' }] }));
  assert.ok(needsApproval({ action: 'upload', paths: ['/home/node/work/a.pdf'] }, refs));
  assert.ok(needsApproval({ action: 'act', request: { kind: 'click', ref: 'e9' } }, refs), 'nested request form');
});
