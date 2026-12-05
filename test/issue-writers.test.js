'use strict';
// 「문제 기록」 쓰기 허용 (사용자 2026-10-20 「메신저 권한 주는 것처럼 문제 기록도 관리자가 권한을 줄 수 있게」): an account the
// administrator allows writes records (who wrote it kept) and reads only its own; any other is refused; the
// administrator's list shows every record and who wrote it.
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');

test('문제 기록 허용: 허용 안 된 계정은 403, 허용하면 바로 쓰기, 자기 기록만 보고, 관리자는 쓴 사람과 함께 모두 본다', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'issue-writers-')); rmAtExit(dir); /* (after the servers stop: test-support/rm-at-exit) */
  const server = await boot(t, dir); const { req, admin } = server;
  const ka = await server.issue('기록가'); const kb = await server.issue('다른이');
  const a = await server.enter(ka); const b = await server.enter(kb);
  const add = (who, text) => req('/api/issues', who, { action: 'add', text, kind: 'bug', ctx: { screen: 'island' } });
  assert.equal((await req('/api/issues/me', a)).data.allowed, false);
  assert.equal((await add(a, '허용 전')).status, 403);
  assert.equal((await req('/api/issues', a)).status, 403);
  assert.equal((await req('/api/admin/issues', a)).status, 403, '관리자 목록은 관리자만');
  // allowed from the account list: at once
  assert.equal((await req(`/api/admin/keys/${ka.id}/issues`, admin, { allowed: true })).data.issues, true);
  assert.equal((await req('/api/issues/me', a)).data.allowed, true);
  assert.equal((await req('/api/admin/keys', admin)).data.keys.find((k) => k.id === ka.id).issues, true);
  assert.equal((await add(a, '섬에서 이상해요')).status, 201);
  assert.equal((await add(b, '나도')).status, 403, '다른 계정은 그대로');
  assert.equal((await req('/api/admin/issues', admin, { action: 'add', text: '관리자 기록', kind: 'idea' })).status, 201);
  const mine = (await req('/api/issues', a)).data.issues;
  assert.deepEqual(mine.map((i) => i.text), ['섬에서 이상해요'], '자기 것만');
  assert.equal(mine[0].by.label, '기록가');
  const all = (await req('/api/admin/issues', admin)).data.issues;
  assert.deepEqual(all.map((i) => [i.text, i.by?.label]), [['관리자 기록', '관리자'], ['섬에서 이상해요', '기록가']]);
  // a writer cannot change or remove one (the administrator's)
  assert.equal((await req('/api/issues', a, { action: 'status', id: mine[0].id, status: 'done' })).status, 400);
  // taken back: refused again
  await req(`/api/admin/keys/${ka.id}/issues`, admin, { allowed: false });
  assert.equal((await add(a, '해제 뒤')).status, 403);
});

// 1.10.462 결정 169~172: 「관리자 취급」 (administrator only) -- owner records outside the limits; a user 5 a day, 20 open; a reply line
// (100 characters, administrator only) seen in the writer's own list; log lines carry who, and a reply's line no name
test('462 관리자 취급 · 한도 5 · 20 · 답 한 줄', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'issue-owners-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req, admin } = server;
  const ko = await server.issue('놀이계정'); const ku = await server.issue('이용자1');
  const o = await server.enter(ko); const u = await server.enter(ku);
  for (const k of [ko, ku]) await req(`/api/admin/keys/${k.id}/issues`, admin, { allowed: true });
  const add = (who, text) => req('/api/issues', who, { action: 'add', text, kind: 'bug', ctx: { screen: 'island' } });
  assert.equal((await req(`/api/admin/keys/${ko.id}/issueOwner`, o, { allowed: true })).status, 403, '켜기는 관리자만');
  assert.equal((await req(`/api/admin/keys/${ko.id}/issueOwner`, admin, { allowed: true })).data.issueOwner, true);
  assert.equal((await req('/api/admin/keys', admin)).data.keys.find((k) => k.id === ko.id).issueOwner, true);
  // a user: 5 today, the sixth refused; the owner account is not counted
  for (let n = 0; n < 5; n += 1) assert.equal((await add(u, `제보 ${n}`)).status, 201);
  const sixth = await add(u, '제보 5'); assert.equal(sixth.status, 429); assert.equal(sixth.data.code || sixth.data.error, 'ISSUE_DAY');
  for (let n = 0; n < 6; n += 1) assert.equal((await add(o, `지시 ${n}`)).status, 201, 'owner 한도 없음');
  const all = (await req('/api/admin/issues', admin)).data.issues;
  assert.ok(all.filter((i) => i.by.label === '놀이계정').every((i) => i.by.owner === true));
  assert.ok(all.filter((i) => i.by.label === '이용자1').every((i) => !i.by.owner));
  // reply: the administrator only, up to 100; the writer sees it, nobody else's
  const one = all.find((i) => i.text === '제보 0');
  assert.equal((await req('/api/issues', u, { action: 'reply', id: one.id, text: '나도' })).status, 400, '이용자는 답 못 씀');
  assert.equal((await req('/api/admin/issues', admin, { action: 'reply', id: one.id, text: 'ㄱ'.repeat(101) })).status, 400);
  assert.equal((await req('/api/admin/issues', admin, { action: 'reply', id: one.id, text: '재현 안 돼서 닫아요' })).status, 200);
  assert.equal((await req('/api/issues', u)).data.issues.find((i) => i.id === one.id).reply, '재현 안 돼서 닫아요');
  assert.ok((await req('/api/issues', o)).data.issues.every((i) => !i.reply), '남의 답은 안 보임');
  // log lines: who on each; the reply's line has no name, no token
  const lines = server.logs().split('\n').filter((l) => l.startsWith('[issue] ')).map((l) => JSON.parse(l.slice(8)));
  assert.ok(lines.some((l) => l.event === 'add' && l.who === 'owner') && lines.some((l) => l.event === 'add' && l.who === 'user'));
  const r = lines.find((l) => l.event === 'reply'); assert.equal(r.by, ''); assert.equal(r.reply, '재현 안 돼서 닫아요'); assert.equal(r.who, 'user');
  assert.ok(!JSON.stringify(r).includes('이용자1') && !JSON.stringify(r).includes(ku.key));
  await req('/api/admin/issues', admin, { action: 'reply', id: one.id, text: ' sos   fixed\n ' });
  assert.equal((await req('/api/issues', u)).data.issues.find((i) => i.id === one.id).reply, 'sos fixed', '띄어쓰기만 하나로');
  // open 20: the days move on, done ones do not count
  const raw = (await req('/api/admin/issues', admin)).data.issues;
  const pFile = path.join(dir, 'points.json'); await server.stop();
  const doc = JSON.parse(await fs.readFile(pFile, 'utf8')); const list = doc.island.world.issueLog;
  for (let n = 0; n < 15; n += 1) list.push({ ...raw.find((i) => i.text === '제보 1'), id: `old-${n}`, at: Date.now() - 3 * 86400000, text: `옛 제보 ${n}` });
  for (const i of list) if (i.by?.label === '이용자1') i.at = Math.min(i.at, Date.now() - 2 * 86400000);
  await fs.writeFile(pFile, JSON.stringify(doc));
  const again = await boot(t, dir); const u2 = await again.enter(ku);
  const full = await again.req('/api/issues', u2, { action: 'add', text: '스물한 번째', kind: 'bug' }); assert.equal(full.status, 409); assert.equal(full.data.code || full.data.error, 'ISSUE_OPEN');
  await again.req('/api/admin/issues', again.admin, { action: 'status', id: 'old-0', status: 'done' });
  assert.equal((await again.req('/api/issues', u2, { action: 'add', text: '하나 닫힌 뒤', kind: 'bug' })).status, 201);
});
