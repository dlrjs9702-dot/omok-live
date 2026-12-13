'use strict';
// Codex 511~520 A1 · A2 · A15 · B6 (516): the administrator's notice board -- a new post's id never repeats, the same post sent
// again (its request id) is one post, and the list is swapped in memory only after it is stored (the page side: B6 B7 below).
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');

test('알림판 저장: 새 글 id는 UUID, 같은 요청 id로 다시 보내도 한 건, 고치기 · 지우기 그대로', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'board-save-')); rmAtExit(dir);
  const { req, admin } = await boot(t, dir);
  const day = 86400000; const post = (extra) => req('/api/admin/board', admin, { title: '공지', headline: '한 줄', message: '내용', startAt: new Date(Date.now() - day).toISOString(), endAt: new Date(Date.now() + day).toISOString(), ...extra });
  const ask = '11111111-2222-4333-8444-555555555555';
  const [r1, r2] = await Promise.all([post({ requestId: ask }), post({ requestId: ask })]);
  assert.equal(r1.status, 200); assert.equal(r2.status, 200);
  let own = (await req('/api/admin/board', admin)).data.own; assert.equal(own.length, 1, '같은 요청은 한 건');
  assert.match(own[0].id, /^board_[0-9a-f]{32}$/);
  const [a, b] = await Promise.all([post({}), post({})]); assert.equal(a.status, 200); assert.equal(b.status, 200);
  own = (await req('/api/admin/board', admin)).data.own; assert.equal(own.length, 3, '요청 id 없는 두 글은 둘 다'); assert.equal(new Set(own.map((e) => e.id)).size, 3);
  assert.equal((await req('/api/admin/board', admin, { id: own[0].id, active: false })).status, 200);
  assert.equal((await req('/api/admin/board', admin, { id: own[1].id, remove: true })).status, 200);
  own = (await req('/api/admin/board', admin)).data.own; assert.equal(own.length, 2); assert.equal(own.find((e) => e.id === own[0].id).active, false);
  assert.equal((await req('/api/admin/board', admin, { id: 'board_nope', remove: true })).status, 404);
});

test('알림판 저장 (소스): 읽기 실패면 쓰기 막음, 저장 성공 뒤 메모리 교체, 화면은 저장 중 잠금 · 늦은 응답은 같은 편집일 때만 비움', () => {
  const sv = require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(sv, /if \(!boardKept\) \{ try \{ await boardLoad\(\); \} catch \{ return \[503, 'BOARD_UNREAD'/);
  assert.match(sv, /await pointStore\.setWorldValue\('boardNotices', \[\.\.\.next, \.\.\.boardKept\]\);[^]*boardNotices = next;/);
  const app = require('node:fs').readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(app, /if \(!editing && \(!boardAsk \|\| boardAskFor !== JSON\.stringify\(text\)\)\) \{ boardAsk = crypto\.randomUUID\(\); boardAskFor = JSON\.stringify\(text\); \}/); /* (Codex 531~540 B1: the same request id over a resend -- a new one once the post changed) */
  assert.match(app, /if \(await send\(body, editing \? '고쳤어요\.' : '올렸어요\.'\) && n === editN\) reset\(\);/);
});
