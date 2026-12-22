'use strict';
// 583 부적록 입장권 (lib/bujeok.js, /bujeok; the sister game's 입장권.md): an islander into 부적록 by the island's account -- a signed ticket, a minute
// long, back to one set address; never for an administrator, an entry file alone, or an account stopped or waiting; the signing key and the
// number's secret made once, a failed read makes none; a 「나가기 알림」 after a password change or a stop, sent again till it is taken.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const Bujeok = require('../lib/bujeok');
const { boot, sleep } = require('../test-support/test-server');

const part = (s) => JSON.parse(Buffer.from(s, 'base64url')); const STATE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'; const HOME = 'https://bujeok.geonmaru.net/';
const good = (text, keys) => { const [h, b, s] = text.split('.'); const jwk = keys.find((k) => k.kid === part(h).kid); return Boolean(jwk) && crypto.verify(null, Buffer.from(`${h}.${b}`), crypto.createPublicKey({ format: 'jwk', key: jwk }), Buffer.from(s, 'base64url')); };

test('부적록 입장권: 「맞춰 보기」 값 그대로 · 모양 · 열쇠 바꾸기', () => {
  const key = { kid: 'test-1', d: 'nWGxne_9WmC6hEr0kuwsxERJxWl7MmkZcDusAxyuf2A', x: '11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo' }; /* (RFC 8037's public example) */
  const sub = Bujeok.subOf('sub-secret-for-test', '11111111-2222-4333-8444-555555555555'); assert.equal(sub, 'IC9l1zH2ZCT0pRtdUyIQa4u4gBBHQlxtejsiB8jPAvQ');
  assert.equal(Bujeok.ticket(key, { sub, name: '달마루', state: STATE, at: 1798243200_000, jti: 'AAECAwQFBgcICQoLDA0ODw' }), 'eyJhbGciOiJFZERTQSIsInR5cCI6ImJ1amVvay10aWNrZXQiLCJraWQiOiJ0ZXN0LTEifQ.eyJ2IjoxLCJpc3MiOiJpc2xhbmQiLCJhdWQiOiJidWplb2tyb2siLCJzdWIiOiJJQzlsMXpIMlpDVDBwUnRkVXlJUWE0dTRnQkJIUWx4dGVqc2lCOGpQQXZRIiwibmFtZSI6IuuLrOuniOujqCIsImlhdCI6MTc5ODI0MzIwMCwiZXhwIjoxNzk4MjQzMjYwLCJqdGkiOiJBQUVDQXdRRkJnY0lDUW9MREEwT0R3Iiwic3RhdGUiOiJFOU1lbGhvYTJPd3ZGckVNVEpndUNIYW9lSzF0OFVSV2J1R0pTc3R3LWNNIn0.PkYB6OW4bFA-wgm-aXLYVxV1WKScO7v-WikF3CAJ8k7_JEmJTUTxdasMeT9-qnKGXk7nsjRBSsIZtZgNuOPDBQ');
  assert.equal(Bujeok.notice(key, { sub, iat: 1798243200 }), 'eyJhbGciOiJFZERTQSIsInR5cCI6ImJ1amVvay1sb2dvdXQiLCJraWQiOiJ0ZXN0LTEifQ.eyJ2IjoxLCJpc3MiOiJpc2xhbmQiLCJhdWQiOiJidWplb2tyb2siLCJzdWIiOiJJQzlsMXpIMlpDVDBwUnRkVXlJUWE0dTRnQkJIUWx4dGVqc2lCOGpQQXZRIiwiaWF0IjoxNzk4MjQzMjAwfQ.Mj-NWHeBoDnoNyoRB2-aqsgiyX3Fpown2BEvw19_VYaBQ_wgazffcJutRWu86jvbkOKSh2HqqK42mZk9LKZlCw');
  const at = 1798243200_999; const keys = [Bujeok.newKey(at)]; const long = Bujeok.ticket(keys[0], { sub, name: '가'.repeat(40), state: STATE, at }); const c = part(long.split('.')[1]);
  assert.equal(c.name.length, 24); assert.equal(c.iat, 1798243200); assert.equal(c.exp - c.iat, 60); assert.match(c.jti, /^[A-Za-z0-9_-]{22}$/); assert.ok(long.length < 2048);
  // a new key: the old one's public half ten minutes more, its secret half gone at once; leaked -- out at once
  const next = Bujeok.turned(keys, at); assert.equal(next.length, 2); assert.equal(next[1].d, undefined); assert.ok(good(long, Bujeok.publicKeys(next, at + 60_000))); assert.equal(good(long, Bujeok.publicKeys(next, at + Bujeok.OLD_MS)), false);
  assert.equal(Bujeok.turned(next, at + Bujeok.OLD_MS).length, 2); assert.equal(Bujeok.turned(keys, at, true).length, 1);
  for (const k of Bujeok.publicKeys(next, at)) assert.deepEqual(Object.keys(k), ['kty', 'crv', 'kid', 'x']);
});

// a server with the setting on, a caller by address, and accounts of its own
async function setup(t, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bujeok-')); let n = 0;
  t.after(async () => { await on.server?.stop(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const on = { server: null, dir, start: async (more = {}) => { on.server = await boot(t, dir, { BUJEOK_HOME: HOME, ...env, ...more }); } }; await on.start();
  on.call = async (route, body, headers = {}) => { const res = await fetch(on.server.base + route, { method: body === undefined ? 'GET' : 'POST', headers: { 'X-Forwarded-For': `10.83.${Math.floor(++n / 200)}.${n % 200 + 1}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: res.status, headers: res.headers, data: await res.json().catch(() => ({})) }; };
  on.admin = (route, body) => on.server.req(route, on.server.admin, body);
  on.idOf = async (loginId) => (await on.admin('/api/admin/keys')).data.keys.find((k) => k.loginId === loginId).id;
  on.join = async (loginId, nickname) => { await on.call('/api/account/signup', { realName: '가나다', loginId, password: 'secret123', nickname }); const row = (await on.admin('/api/admin/signups')).data.signups.find((x) => x.loginId === loginId); await on.admin(`/api/admin/signups/${row.id}/approve`, {}); return on.login(loginId); };
  on.login = async (loginId, password = 'secret123') => { const r = await on.call('/api/account/login', { loginId, password }); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.accountToken; };
  on.ask = (token, body = { state: STATE }) => on.call('/api/bujeok/ticket', body, token ? { 'X-Account-Token': token } : {});
  on.ticket = async (token) => { const r = await on.ask(token); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.ok(r.data.to.startsWith(`${HOME}#ticket=`)); const text = r.data.to.split('#ticket=')[1]; return { text, kid: part(text.split('.')[0]).kid, ...part(text.split('.')[1]) }; };
  on.keys = async () => (await on.call('/bujeok/keys.json')).data.keys;
  return on;
}

test('부적록 입장권: 로그인한 섬사람만 · 정해진 곳으로만 · 횟수 · 열쇠와 번호는 하나 · 기록에 없음', async (t) => {
  const on = await setup(t); const one = await on.join('bj_one', '입장하나'); const two = await on.join('bj_two', '입장둘');
  const page = await fetch(`${on.server.base}/bujeok`); const html = await page.text(); assert.equal(page.status, 200); assert.match(html, /<script src="\/bujeok\.js\?/); assert.ok(html.includes(`data-home="${HOME}"`));
  assert.equal(page.headers.get('x-frame-options'), 'DENY'); assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/); assert.equal(page.headers.get('cache-control'), 'no-store'); assert.equal(page.headers.get('referrer-policy'), 'no-referrer');

  // the first asks at once: one key, one secret
  const [a, b, shown] = await Promise.all([on.ticket(one), on.ticket(two), on.keys()]); const keys = await on.keys(); assert.equal(keys.length, 1); assert.deepEqual(shown, keys); assert.ok(good(a.text, keys) && good(b.text, keys));
  assert.deepEqual([a.v, a.iss, a.aud, a.name, a.state], [1, 'island', 'bujeokrok', '입장하나', STATE]); assert.notEqual(a.sub, b.sub);
  const id = await on.idOf('bj_one'); for (const secret of [id, 'bj_one', '가나다']) assert.ok(!Buffer.from(a.text.split('.')[1], 'base64url').toString().includes(secret));
  // an address in the ask is not looked at; a mark the wrong shape: no
  assert.ok((await on.ask(one, { state: STATE, to: 'https://example.com/', home: 'https://example.com/' })).data.to.startsWith(`${HOME}#`));
  for (const state of [undefined, '', STATE.slice(1), `${STATE}a`, `${STATE.slice(1)} `, [STATE], { length: 43 }]) assert.equal((await on.ask(one, { state })).status, 400);

  // nobody else: no token, an administrator's, an entry file's session
  const guest = await on.server.enter(await on.server.issue('파일손님')); assert.ok(guest); for (const token of ['', on.server.admin, guest]) assert.equal((await on.ask(token)).status, 401);
  assert.equal((await on.call('/api/bujeok/ticket', { state: STATE }, { 'X-Session-Token': guest })).status, 401); assert.notEqual((await on.call('/api/admin/bujeok-key', {}, { 'X-Session-Token': guest })).status, 200);
  // ten a minute, that account only
  let last; for (let i = 0; i < 10; i += 1) last = await on.ask(one); assert.equal(last.status, 429); assert.equal((await on.ask(two)).status, 200);

  // a new key by the administrator: the old public half stays a while; the number the same
  const turned = await on.admin('/api/admin/bujeok-key', {}); assert.equal(turned.status, 200); assert.deepEqual(turned.data.keys.map((k) => k.kid).slice(1), [keys[0].kid]);
  const after = await on.ticket(two); assert.equal(after.kid, turned.data.keys[0].kid); assert.equal(after.sub, b.sub); assert.ok(good(after.text, await on.keys()) && good(a.text, await on.keys()));
  // stopped: its open login ends with it
  assert.equal((await on.admin(`/api/admin/keys/${await on.idOf('bj_two')}/revoke`, {})).status, 200); const no = await on.ask(two); assert.deepEqual([no.status, no.data.error], [401, 'ACCOUNT_AUTH']);

  // the same keys and number after the server starts again -- and a read that fails makes no new ones
  const world = () => JSON.parse(fs.readFileSync(path.join(on.dir, 'points.json'), 'utf8')).island.world; const kept = world(); assert.ok(kept.bujeokSub && kept.bujeokKeys[0].d); const logs = [on.server.logs()];
  await on.server.stop(); await on.start(); const again = await on.login('bj_one');
  for (const key of ['bujeokKeys', 'bujeokSub']) { await on.admin('/api/test/store/fail', { method: 'worldValue', key }); const r = await on.ask(again); assert.deepEqual([r.status, r.data.error], [503, 'BUJEOK_LATER']); }
  const back = await on.ticket(again); assert.equal(back.sub, a.sub); assert.equal(back.kid, after.kid); assert.equal(world().bujeokSub, kept.bujeokSub); assert.deepEqual(world().bujeokKeys, kept.bujeokKeys);
  // leaked: only the new one
  const only = await on.admin('/api/admin/bujeok-key', { leaked: true }); assert.equal(only.data.keys.length, 1); assert.deepEqual(await on.keys(), only.data.keys);
  // neither a ticket nor a secret in the log or in an answer
  logs.push(on.server.logs()); const said = logs.join('\n') + JSON.stringify([turned.data, only.data, (await on.admin('/api/admin/keys')).data]); for (const secret of [kept.bujeokSub, kept.bujeokKeys[0].d, a.text, after.text, back.text]) assert.ok(!said.includes(secret));
});

test('부적록 나가기 알림: 비밀번호 바꾸기 · 초기화 · 막기 · 지우기, 안 받으면 다시(껐다 켜도), 그 일은 막지 않음', async (t) => {
  const got = []; let status = 200; const sister = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { got.push({ url: req.url, type: req.headers['content-type'], ...JSON.parse(b) }); res.writeHead(status); res.end('{}'); }); });
  await new Promise((r) => sister.listen(0, '127.0.0.1', r)); t.after(() => { sister.closeAllConnections(); sister.close(); });
  const env = { BUJEOK_LOGOUT: `http://127.0.0.1:${sister.address().port}/api/island/logout`, TEST_SERVER_CLOCK: '1' }; const on = await setup(t, env);
  const soon = async (is) => { for (let i = 0; i < 600 && !is(); i += 1) await sleep(50); };
  const until = async (n) => { await soon(() => got.length >= n); assert.equal(got.length, n); return part(got[n - 1].notice.split('.')[1]); };
  const list = () => JSON.parse(fs.readFileSync(path.join(on.dir, 'points.json'), 'utf8')).island.world.bujeokOut;
  const one = await on.join('bj_out', '알림하나'); const { sub, iat } = await on.ticket(one); const id = await on.idOf('bj_out');

  // its own change: told, and only the login that asked goes on
  const other = await on.login('bj_out'); assert.equal((await on.call('/api/account/password', { current: 'secret123', next: 'secret456' }, { 'X-Account-Token': one })).status, 200);
  const first = await until(1); assert.deepEqual(got[0].url, '/api/island/logout'); assert.match(got[0].type, /^application\/json/); assert.equal(part(got[0].notice.split('.')[0]).typ, 'bujeok-logout'); assert.ok(good(got[0].notice, await on.keys()));
  assert.deepEqual(first, { v: 1, iss: 'island', aud: 'bujeokrok', sub, iat: first.iat }); assert.ok(first.iat >= iat); assert.equal((await on.ask(other)).status, 401); assert.equal((await on.ask(one)).status, 200);

  // the administrator's reset, not taken: the reset stands; the same words again a minute on -- the server off and on in between
  status = 503; const reset = await on.admin(`/api/admin/keys/${id}/password-reset`, {}); assert.equal(reset.status, 200); await until(2); await soon(() => list()[0]?.n === 1); assert.equal(list()[0].n, 1);
  await on.server.stop(); await on.start({ TEST_SERVER_CLOCK_SHIFT: '-600000' }); await sleep(1200); assert.equal(got.length, 2, '때가 되기 전에는 안 보냄');
  await on.server.stop(); status = 200; await on.start({ TEST_SERVER_CLOCK_SHIFT: '90000' }); await until(3); assert.equal(got[2].notice, got[1].notice); await soon(() => !list().length); assert.deepEqual(list(), []);

  // nobody there at all: stopping and deleting go through; the later one takes the earlier one's place
  sister.closeAllConnections(); await new Promise((r) => sister.close(r)); assert.equal((await on.admin(`/api/admin/keys/${id}/revoke`, {})).status, 200); assert.equal((await on.server.req(`/api/admin/keys/${id}/restore`, on.server.admin, {})).status, 200);
  const gone = await fetch(`${on.server.base}/api/admin/keys/${id}`, { method: 'DELETE', headers: { 'X-Session-Token': on.server.admin } }); assert.equal(gone.status, 200); const left = list(); assert.equal(left.length, 1); assert.equal(left[0].id, id);
});

test('부적록 입장권: 설정이 비면 화면도 API도 없고, 첫 쪽에 단추의 주소도 없음', async (t) => {
  const on = await setup(t, { BUJEOK_HOME: '' }); const one = await on.join('bj_off', '꺼짐');
  assert.equal((await fetch(`${on.server.base}/bujeok`)).status, 404); assert.equal((await on.call('/bujeok/keys.json')).status, 404); assert.equal((await on.ask(one)).status, 404); assert.equal((await on.admin('/api/admin/bujeok-key', {})).status, 404);
  const first = async () => { const html = await (await fetch(`${on.server.base}/`)).text(); return [/ data-bujeok="([^"]*)"/.exec(html)?.[1], /<a id="accountBujeokLink" class="([^"]*)">/.exec(html)?.[1].split(' ').includes('hidden')]; };
  assert.deepEqual(await first(), ['', true]); /* (「부적록 접속」: hidden in the page, no address to show it with) */
  assert.equal((await on.call('/api/account/password', { current: 'secret123', next: 'secret456' }, { 'X-Account-Token': one })).status, 200); /* (BUJEOK_LOGOUT not set: a password changed keeps no notice) */
  const world = JSON.parse(fs.readFileSync(path.join(on.dir, 'points.json'), 'utf8')).island?.world; assert.deepEqual([world?.bujeokSub, world?.bujeokKeys, world?.bujeokOut], [undefined, undefined, undefined]);
  await on.server.stop(); await on.start({ BUJEOK_HOME: HOME }); assert.deepEqual(await first(), [HOME, true]); /* (set: the address in the page; app.js shows the link) */
});
