'use strict';
// 1.10.463 집 공사 연출 (결정 176 A): one build clock from the work's start and end; the pieces in order, never back; the upgrade's
// request time kept (an old record without it starts at that day's 00:00) and its span shown with the house.
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { boot } = require('../test-support/test-server');
const H = require('../public/plaza/island-home');
const T = require('../public/plaza/island-terrain');

test('463 공사 시계 · 차례: 0 · 1/4 · 1/2 · 끝 직전 · 끝, 거꾸로 안 감', () => {
  const B = H.BUILD;
  assert.equal(B.clock(50, 0, 100), 0.5); assert.equal(B.clock(-5, 0, 100), 0); assert.equal(B.clock(500, 0, 100), 1); assert.equal(B.clock(5, 10, 10), 1); assert.equal(B.clock(NaN, 0, 1), 1);
  const up = (p) => ({ ...B.pose(p, { kind: 'up', trims: 6 }, {}) });
  const o0 = up(0); assert.equal(o0.body, 0); assert.equal(o0.roof, 0); assert.ok(o0.trims.every((t) => t === 0));
  const q = up(0.25); assert.ok(q.body > 0 && q.body < 1 && q.roof === 0, '1/4: walls rising, no roof');
  const h = up(0.5); assert.ok(h.body > q.body && h.roof === 0);
  const late = up(0.999); assert.equal(late.body, 1); assert.equal(late.roof, 1); assert.equal(late.roofDrop, 0); assert.ok(late.trims.slice(0, -1).every((t) => t === 1) && late.trims[5] > 0.9);
  const end = up(1); assert.ok(end.body === 1 && end.roof === 1 && end.trims.every((t) => t === 1) && end.trimDrop.every((d) => d === 0));
  // in order and never back: body before roof before trims, each only up
  let was = null;
  for (let i = 0; i <= 400; i += 1) {
    const o = up(i / 400); const all = [o.body, o.roof, ...o.trims];
    if (o.roof > 0) assert.equal(o.body, 1, 'roof only on full walls'); if (o.trims.some((t) => t > 0)) assert.equal(o.roof, 1, 'trims after the roof');
    for (let k = 1; k < o.trims.length; k += 1) assert.ok(o.trims[k] <= o.trims[k - 1], 'trims one by one');
    if (was) all.forEach((v, k) => assert.ok(v >= was[k], `never back at ${i}`)); was = all;
  }
  // a 2-hour work: walls then roof; one of them alone takes the whole span
  const both = (p) => ({ ...B.pose(p, { kind: 'work', wall: true, roof: true }, {}) });
  assert.ok(both(0.25).body > 0 && both(0.25).roof === 0); assert.ok(both(0.75).body === 1 && both(0.75).roof > 0 && both(0.75).roof < 1); assert.equal(both(1).roof, 1);
  const roofOnly = B.pose(0.5, { kind: 'work', wall: false, roof: true }, {}); assert.equal(roofOnly.body, 1); assert.equal(roofOnly.roof, 0.5);
  const wallOnly = B.pose(0.5, { kind: 'work', wall: true, roof: false }, {}); assert.equal(wallOnly.body, 0.5 ** 1.5, 'slow first'); assert.equal(wallOnly.roof, 1);
  // the same object filled again: no new arrays each frame
  const out = {}; B.pose(0.3, { kind: 'up', trims: 3 }, out); const arr = out.trims; B.pose(0.9, { kind: 'up', trims: 3 }, out); assert.equal(out.trims, arr);
  // 넓히기's span: the request time that day, else that day's 00:00, to the next day's 00:00 (Seoul)
  const d0 = Date.parse('2026-12-05T00:00:00+09:00');
  assert.deepEqual(B.upgradeSpan('2026-12-05', d0 + 3600000), { from: d0 + 3600000, to: d0 + 86400000 });
  assert.deepEqual(B.upgradeSpan('2026-12-05', undefined), { from: d0, to: d0 + 86400000 });
  assert.deepEqual(B.upgradeSpan('2026-12-05', d0 - 1), { from: d0, to: d0 + 86400000 }, 'another day\'s time: that day\'s 00:00');
});

test('463 서버: 넓히기 신청 시각이 집 목록의 공사 시작, 끝나면 지움', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'homebuild-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('짓는이'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '짓는이');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false });
  const townhall = async (fn) => { const d = T.facilityDoor('townhall'); await stand(d.x, d.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200); await fn(); const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(ex.x, ex.z); await req('/api/island/townhall/leave', a, {}); };
  await townhall(async () => assert.equal((await req('/api/home/apply', a, { lot: 'lot6', roof: 'red' })).status, 200));
  const mine = async () => (await req('/api/home', a)).data.lots.find((l) => l.mine);
  assert.equal((await mine()).build, null);
  const before = Date.now(); await townhall(async () => assert.equal((await req('/api/home/upgrade', a, {})).status, 200)); const after = Date.now();
  const b = (await mine()).build; assert.ok(b.from >= before - 1000 && b.from <= after + 1000, JSON.stringify(b)); assert.equal(new Date(b.to + 9 * 3600000).toISOString().slice(11, 19), '00:00:00'); assert.ok(b.to > b.from && b.to - b.from <= 86400000);
  await req('/api/test/home/next-day', a, {});
  const done = await mine(); assert.equal(done.build, null); assert.equal(done.stage, 2); assert.equal((await req('/api/home', a)).data.mine.upgradeAt, null);
});
