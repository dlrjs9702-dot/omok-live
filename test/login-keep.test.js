'use strict';
// v1.10.268 입장 파일 없애기 + 아이디 저장·자동 로그인 (gamecenter-notes docs/login-keep-no-entry-file-20261107.md): a device kept
// logged in from the island's first screen (keepGame) logs in again by POST /api/account/device-login -- the messenger's own
// kept login does not; a new password or 로그아웃 ends it; 「모두 막기」 stops every account with no id (kept, restorable); on the
// live server (Render, no ALLOW_ENTRY_KEYS) no files are issued.
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');

async function server(t, env) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'login-keep-')); rmAtExit(dir); /* (after the servers stop: test-support/rm-at-exit) */
  const s = await boot(t, dir, env); let ip = 0;
  const call = async (route, body, headers = {}) => {
    const res = await fetch(s.base + route, { method: body === undefined ? 'GET' : 'POST', headers: { 'X-Forwarded-For': `10.88.0.${++ip % 250 + 1}`, ...headers, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  const admin = (await s.req('/api/admin/login', null, { password: 'look-test' })).data.sessionToken;
  return { ...s, call, admin };
}

test('자동 로그인: 게임 용도 기기 토큰만 device-login, 메신저 토큰은 403, 비밀번호 바꾸면·로그아웃하면 끝', async (t) => {
  const s = await server(t); const { req, issue, call, admin } = s;
  const k = await issue('자동손님'); await req('/api/test/login-id', admin, { keyId: k.id, loginId: 'auto_guest' });
  const login = (keepGame, keep) => call('/api/account/login', { loginId: 'auto_guest', password: 'secret123', keepGame, keep, device: '윈도우 크롬', deviceKind: 'pc' });
  assert.equal((await login(false)).data.deviceToken, undefined); // (off by default: nothing kept)
  const game = (await login(true)).data.deviceToken; assert.ok(game);
  const dev = (token) => call('/api/account/device-login', {}, { 'X-Messenger-Device': token });
  const again = await dev(game); assert.equal(again.status, 200); assert.equal(again.data.account.loginId, 'auto_guest');
  assert.equal((await call('/api/account/me', undefined, { 'X-Account-Token': again.data.accountToken })).status, 200);
  assert.equal((await dev('nope'.repeat(10))).status, 401);
  assert.equal((await call('/api/messenger', undefined, { 'X-Messenger-Device': game })).status, 401); // (총괄 검토: a game-only token -- no messenger permission -- not past the messenger's door)
  // the messenger's own kept login (a permitted account): not the game's
  await req(`/api/admin/keys/${k.id}/messenger`, admin, { allowed: true });
  const mess = (await login(false, true)).data.deviceToken; assert.ok(mess);
  assert.equal((await dev(mess)).data.error, 'DEVICE_SCOPE');
  // 로그아웃 with this device: its kept login ends (the other device's stays)
  const other = (await login(true)).data.deviceToken;
  const acct = (await dev(other)).data.accountToken;
  assert.equal((await call('/api/account/logout', {}, { 'X-Account-Token': acct, 'X-Messenger-Device': other })).status, 200);
  assert.equal((await dev(other)).status, 401); assert.equal((await dev(game)).status, 200);
  // a new password: every kept login ends
  assert.equal((await call('/api/account/password', { current: 'secret123', next: 'newsecret9' }, { 'X-Account-Token': again.data.accountToken })).status, 200);
  assert.equal((await dev(game)).status, 401);
  // the administrator's reset: the kept login and the game open on it end too
  const kept = await call('/api/account/login', { loginId: 'auto_guest', password: 'newsecret9', keepGame: true, device: '예전 기기', deviceKind: 'pc' }); assert.equal((await dev(kept.data.deviceToken)).status, 200);
  const page = await fetch(s.base + '/guest-entry', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ account: kept.data.accountToken }).toString() });
  const open = (await page.text()).match(/data-session="([^"]+)"/)?.[1]; assert.equal((await req('/api/session', open)).data.label, '자동손님');
  const reset = await req(`/api/admin/keys/${k.id}/password-reset`, admin, {}); assert.equal(reset.status, 200);
  assert.equal((await dev(kept.data.deviceToken)).status, 401); assert.equal((await req('/api/session', open)).data.authenticated, false);
  assert.equal((await call('/api/account/me', undefined, { 'X-Account-Token': kept.data.accountToken })).status, 401);
  // (1.10.626) stopped, then opened again: what it was kept by before does not come back -- a new login does
  const enter = () => call('/api/account/login', { loginId: 'auto_guest', password: reset.data.password, keepGame: true, device: '다시 켠 기기', deviceKind: 'pc' });
  const was = (await enter()).data; assert.equal((await dev(was.deviceToken)).status, 200);
  assert.equal((await req(`/api/admin/keys/${k.id}/revoke`, admin, {})).status, 200); assert.equal((await dev(was.deviceToken)).status, 401);
  assert.equal((await req(`/api/admin/keys/${k.id}/restore`, admin, {})).status, 200); assert.equal((await dev(was.deviceToken)).status, 401, '복구 뒤에도 옛 기기는 못 들어옴');
  assert.equal((await call('/api/account/me', undefined, { 'X-Account-Token': was.accountToken })).status, 401); const fresh = (await enter()).data; assert.equal((await dev(fresh.deviceToken)).status, 200);
  // (a restore of one never stopped ends nothing)
  assert.equal((await req(`/api/admin/keys/${k.id}/restore`, admin, {})).status, 200); assert.equal((await dev(fresh.deviceToken)).status, 200);
});

test('아이디 없는 계정 「모두 막기」: 아이디 있는 계정은 그대로, 막힌 계정은 복구 가능; 관리자만', async (t) => {
  const { req, issue, admin } = await server(t);
  const a = await issue('파일하나'); const b = await issue('파일둘'); const c = await issue('아이디있음'); await req('/api/test/login-id', admin, { keyId: c.id, loginId: 'has_id' });
  const keys = async () => (await req('/api/admin/keys', admin)).data;
  assert.equal((await keys()).entryKeys, true); // (tests: files still made)
  assert.equal((await req('/api/admin/keys/revoke-no-id', null, {})).status, 401);
  const r = await req('/api/admin/keys/revoke-no-id', admin, {}); assert.equal(r.data.revoked, 2);
  const after = (await keys()).keys; assert.ok(after.find((k) => k.id === a.id).revokedAt && after.find((k) => k.id === b.id).revokedAt); assert.equal(after.find((k) => k.id === c.id).revokedAt, null);
  assert.equal((await req(`/api/admin/keys/${a.id}/restore`, admin, {})).status, 200);
});

test('운영(Render, ALLOW_ENTRY_KEYS 없음): 입장 파일 발급·재발급·내 계정 파일 404', async (t) => {
  const { req, call, admin } = await server(t, { NODE_ENV: 'production', RENDER: 'true', ALLOW_ENTRY_KEYS: '' });
  assert.equal((await req('/api/admin/keys', admin)).data.entryKeys, false);
  assert.equal((await req('/api/admin/keys', admin, { label: '새손님' })).status, 404);
  assert.equal((await req('/api/admin/keys/00000000-0000-0000-0000-000000000000/reissue', admin, {})).status, 404);
  assert.equal((await call('/api/account/entry-file', {})).status, 401); // (no login: as before)
});

test('한 기기를 여럿이: 다른 사람이 로그인하면 앞사람의 이어 둔 로그인과 알림이 끝남, 같은 사람이면 그대로', async (t) => {
  const s = await server(t); const { req, issue, call, admin } = s; const people = {};
  for (const id of ['share_a', 'share_b']) { const k = await issue(id); await req('/api/test/login-id', admin, { keyId: k.id, loginId: id }); await req(`/api/admin/keys/${k.id}/messenger`, admin, { allowed: true }); people[id] = k.id; }
  const login = async (loginId, more = {}, device = '') => (await call('/api/account/login', { loginId, password: 'secret123', device: '같이 쓰는 폰', deviceKind: 'phone', ...more }, device ? { 'X-Messenger-Device': device } : {})).data;
  const dev = async (token) => (await call('/api/account/device-login', {}, { 'X-Messenger-Device': token })).status;
  const a = await login('share_a', { keepGame: true }); assert.equal(await dev(a.deviceToken), 200); const elsewhere = await login('share_a', { keepGame: true });
  // the same person again, not kept this time: theirs stays; a wrong password ends nothing
  const again = await login('share_a', {}, a.deviceToken); assert.equal(again.deviceKept, true); assert.equal((await call('/api/account/login', { loginId: 'share_b', password: 'no' }, { 'X-Messenger-Device': a.deviceToken })).status, 403); assert.equal(await dev(a.deviceToken), 200);
  // the same person, kept again: the device's one row goes on -- its notices with it --, not a second one left behind to ring for them
  const rows = async (token) => (await call('/api/messenger/devices', undefined, { 'X-Messenger-Device': token })).data.devices; const before = await rows(a.deviceToken);
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/share', p256dh: Buffer.concat([Buffer.from([4]), crypto.randomBytes(64)]).toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') }; assert.equal((await call('/api/messenger/push', sub, { 'X-Messenger-Device': a.deviceToken })).status, 200);
  const kept = await login('share_a', { keepGame: true }, a.deviceToken); assert.equal(await dev(a.deviceToken), 401); assert.equal(await dev(kept.deviceToken), 200); assert.deepEqual((await rows(kept.deviceToken)).map((d) => d.id).sort(), before.map((d) => d.id).sort());
  assert.equal((await call('/api/messenger/push', undefined, { 'X-Messenger-Device': kept.deviceToken })).data.on, true); a.deviceToken = kept.deviceToken;
  // someone else here: it ends, on this device only
  const b = await login('share_b', {}, a.deviceToken); assert.ok(b.accountToken); assert.equal(b.deviceKept, false); assert.equal(b.deviceToken, undefined); assert.equal(await dev(a.deviceToken), 401); assert.equal(await dev(elsewhere.deviceToken), 200);
  const c = await login('share_b', { keepGame: true }, elsewhere.deviceToken); assert.equal(await dev(c.deviceToken), 200); assert.equal(await dev(elsewhere.deviceToken), 401);
});
