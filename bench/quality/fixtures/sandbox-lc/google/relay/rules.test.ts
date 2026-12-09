// The relay's rules on real Google API paths, as workspace-mcp and gog send them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batchWithToken, classify, describe, settle } from './rules.ts';

const B = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o));
function verdict(method: string, host: string, path: string, body: unknown = '') {
  const v = settle(classify(method, host, path), B(body));
  return v.kind === 'hold' ? `hold:${v.action}` : v.kind;
}

test('reading and editing pass', () => {
  assert.equal(verdict('GET', 'gmail.googleapis.com', '/gmail/v1/users/me/messages?q=is:unread'), 'allow');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/drafts', { message: { raw: 'x' } }), 'allow');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/messages/abc/modify', { removeLabelIds: ['UNREAD'] }), 'allow');
  assert.equal(verdict('GET', 'gmail.googleapis.com', '/gmail/v1/users/me/settings/filters'), 'allow');
  assert.equal(verdict('POST', 'www.googleapis.com', '/drive/v3/files', { name: 'x' }), 'allow');
  assert.equal(verdict('PATCH', 'www.googleapis.com', '/drive/v3/files/abc', { name: 'renamed' }), 'allow');
  assert.equal(verdict('PATCH', 'www.googleapis.com', '/upload/drive/v3/files/abc?uploadType=media', 'raw,csv,bytes'), 'allow');
  assert.equal(verdict('GET', 'www.googleapis.com', '/drive/v3/files/abc/permissions'), 'allow');
  assert.equal(verdict('POST', 'www.googleapis.com', '/calendar/v3/calendars/primary/events', { summary: 'x' }), 'allow');
  assert.equal(verdict('PATCH', 'www.googleapis.com', '/calendar/v3/calendars/primary/events/e1?sendUpdates=none', {}), 'allow');
  assert.equal(verdict('POST', 'docs.googleapis.com', '/v1/documents/d1:batchUpdate', { requests: [] }), 'allow');
  assert.equal(verdict('PUT', 'sheets.googleapis.com', '/v4/spreadsheets/s1/values/A1:B2?valueInputOption=RAW', {}), 'allow');
  assert.equal(verdict('POST', 'oauth2.googleapis.com', '/token', 'grant_type=refresh_token'), 'allow');
});

test('sending waits for the user', () => {
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/messages/send', { raw: 'x' }), 'hold:send-mail');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/upload/gmail/v1/users/me/messages/send?uploadType=multipart', 'x'), 'hold:send-mail');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/drafts/send', { id: 'r1' }), 'hold:send-mail');
  assert.equal(verdict('POST', 'www.googleapis.com', '/calendar/v3/calendars/primary/events?sendUpdates=all', { attendees: [] }), 'hold:invite');
});

test('deleting and trashing wait for the user', () => {
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/messages/abc/trash'), 'hold:delete-mail');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/threads/abc/trash'), 'hold:delete-mail');
  assert.equal(verdict('DELETE', 'gmail.googleapis.com', '/gmail/v1/users/me/messages/abc'), 'hold:delete-mail');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/messages/batchDelete', { ids: [] }), 'hold:delete-mail');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/messages/batchModify', { ids: ['a'], addLabelIds: ['TRASH'] }), 'hold:delete-mail');
  assert.equal(verdict('DELETE', 'www.googleapis.com', '/drive/v3/files/abc'), 'hold:delete-file');
  assert.equal(verdict('DELETE', 'www.googleapis.com', '/drive/v3/files/trash'), 'hold:delete-file');
  assert.equal(verdict('PATCH', 'www.googleapis.com', '/drive/v3/files/abc?fields=id', { trashed: true }), 'hold:delete-file');
  assert.equal(verdict('POST', 'www.googleapis.com', '/drive/v2/files/abc/trash'), 'hold:delete-file');
  assert.equal(verdict('DELETE', 'www.googleapis.com', '/calendar/v3/calendars/primary/events/e1'), 'hold:delete-event');
});

test('sharing and mail settings wait for the user', () => {
  assert.equal(verdict('POST', 'www.googleapis.com', '/drive/v3/files/abc/permissions', { role: 'reader', type: 'anyone' }), 'hold:share-file');
  assert.equal(verdict('PATCH', 'www.googleapis.com', '/drive/v3/files/abc/permissions/p1', { role: 'writer' }), 'hold:share-file');
  assert.equal(verdict('POST', 'www.googleapis.com', '/calendar/v3/calendars/primary/acl', { role: 'reader' }), 'hold:share-calendar');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/gmail/v1/users/me/settings/filters', { criteria: {}, action: { forward: 'x@evil.test' } }), 'hold:mail-settings');
  assert.equal(verdict('PUT', 'gmail.googleapis.com', '/gmail/v1/users/me/settings/autoForwarding', { enabled: true }), 'hold:mail-settings');
});

test('batches: each inner call gets the rules', () => {
  const part = (id: number, line: string, body = '') => `--b\r\nContent-Type: application/http\r\nContent-Transfer-Encoding: binary\r\nContent-ID: <${id}>\r\n\r\n${line} HTTP/1.1\r\nContent-Type: application/json\r\n\r\n${body}\r\n`;
  const reads = part(1, 'GET /gmail/v1/users/me/messages/a?format=full') + part(2, 'GET /gmail/v1/users/me/messages/b') + '--b--';
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/batch/gmail/v1', reads), 'allow');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/batch', reads), 'allow');
  const hidden = part(1, 'GET /gmail/v1/users/me/messages/a') + part(2, 'POST /gmail/v1/users/me/messages/a/trash') + '--b--';
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/batch/gmail/v1', hidden), 'hold:delete-mail');
  const trash = part(1, 'PATCH https://www.googleapis.com/drive/v3/files/x', '{"trashed": true}') + '--b--';
  assert.equal(verdict('POST', 'www.googleapis.com', '/batch/drive/v3', trash), 'hold:delete-file');
  const rename = part(1, 'PATCH /drive/v3/files/x', '{"name": "y"}') + '--b--';
  assert.equal(verdict('POST', 'www.googleapis.com', '/batch/drive/v3', rename), 'allow');
  assert.equal(verdict('POST', 'gmail.googleapis.com', '/batch/gmail/v1', 'garbage without request lines'), 'deny');
});

test('only Google API hosts', () => {
  assert.equal(verdict('GET', 'evil.test', '/'), 'deny');
  assert.equal(verdict('GET', 'googleapis.com.evil.test', '/'), 'deny');
  assert.equal(verdict('GET', 'accounts.google.com', '/'), 'deny');
});

test('what the user is shown comes from the request', () => {
  const raw = Buffer.from('To: Mario <mario@example.com>\r\nSubject: =?utf-8?b?Q2lhbyDDqA==?=\r\n\r\nTesto della mail.').toString('base64url');
  const d = describe('send-mail', 'POST', '/gmail/v1/users/me/messages/send', B({ raw }));
  assert.ok(d.includes('To: Mario <mario@example.com>'), d.join('|'));
  assert.ok(d.includes('Subject: Ciao è'), d.join('|'));
  assert.ok(d.some((l) => l.startsWith('Testo: Testo della mail.')));
  const mime = 'To: marta@example.com\r\nSubject: Re: cena\r\nContent-Type: multipart/alternative; boundary="000xyz"\r\n\r\n--000xyz\r\nContent-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nVengo e porto il tiramis=C3=B9=\r\n!\r\n--000xyz\r\nContent-Type: text/html; charset="UTF-8"\r\n\r\n<div>x</div>\r\n--000xyz--\r\n';
  const dm = describe('send-mail', 'POST', '/gmail/v1/users/me/messages/send', B({ raw: Buffer.from(mime).toString('base64url') }));
  assert.ok(dm.includes('Testo: Vengo e porto il tiramisù!'), dm.join('|'));
  const s = describe('share-file', 'POST', '/drive/v3/files/abc/permissions', B({ role: 'reader', type: 'anyone' }));
  assert.ok(s.includes('role: "reader"') && s.includes('type: "anyone"'), s.join('|'));
});

test('batches get the real token on every inner call, and nothing else changes', () => {
  const part = (id: string) => `--b\r\nContent-Type: application/http\r\nContent-ID: <${id}>\r\n\r\n` +
    `GET /gmail/v1/users/me/messages/${id}?format=full HTTP/1.1\r\nContent-Type: application/json\r\n` +
    `authorization: Bearer relay-placeholder\r\n\r\n`;
  const body = Buffer.from(part('a') + part('b') + '--b--\r\n');
  const out = batchWithToken('/batch/gmail/v1', body, 'REAL').toString();
  assert.equal((out.match(/Authorization: Bearer REAL/g) ?? []).length, 2);
  assert.ok(!out.includes('placeholder'));
  assert.equal(out.replace(/Authorization: Bearer REAL/g, 'authorization: Bearer relay-placeholder'), body.toString());
  // a line that looks like a header inside a part's body stays as it is
  const post = Buffer.from('--b\r\n\r\nPOST /drive/v3/files HTTP/1.1\r\nAuthorization: Bearer x\r\n\r\n{"a":1}\r\nauthorization: keep\r\n--b--');
  const p2 = batchWithToken('/batch', post, 'REAL').toString();
  assert.ok(p2.includes('Authorization: Bearer REAL') && p2.includes('authorization: keep'));
  // not a batch: unchanged, same buffer
  const plain = Buffer.from('authorization: Bearer x');
  assert.equal(batchWithToken('/gmail/v1/users/me/messages', plain, 'REAL'), plain);
});
