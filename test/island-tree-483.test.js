'use strict';
// 1.10.483 광장 트리 장식 고르기 (결정 242 A+): the rules, and through the real server -- the price taken once (the same request
// again: as it was), 3 a day, a place once, only by the tree, only at Christmas; a place left pending with its claim taken is kept
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');
const { pinClock } = require('../test-support/fake-clock'); const CLOCK = pinClock();
const Tree = require('../public/plaza/island-tree');
const C = require('../public/plaza/island-calendar');

test('483 트리 장식 규칙: 종류 · 색 · 자리 · 하루 3개 · 80자리', () => {
  let t = Tree.empty(); const day = '2026-12-10';
  assert.equal(Tree.check(t, { kind: 'nope', slot: 0 }, 'a', day), 'BAD_KIND');
  assert.equal(Tree.check(t, { kind: 'ball', color: '#000000', slot: 0 }, 'a', day), 'BAD_COLOR');
  assert.equal(Tree.check(t, { kind: 'candy', color: '#d8262c', slot: 0 }, 'a', day), 'BAD_COLOR', 'one look only');
  assert.equal(Tree.check(t, { kind: 'ball', color: '#d8262c', slot: 80 }, 'a', day), 'BAD_SLOT'); assert.equal(Tree.check(t, { kind: 'constructor', color: null, slot: 0 }, 'a', day), 'BAD_KIND', 'C5');
  for (let k = 0; k < 3; k += 1) t = Tree.hang(t, { kind: 'ball', color: '#d8262c', slot: k }, 'a', '가', day, 1);
  assert.equal(Tree.check(t, { kind: 'ball', color: '#d8262c', slot: 9 }, 'a', day), 'DAILY_LIMIT');
  assert.equal(Tree.check(t, { kind: 'ball', color: '#d8262c', slot: 9 }, 'a', '2026-12-11'), null, 'a new day');
  assert.equal(Tree.check(t, { kind: 'candy', color: null, slot: 1 }, 'b', day), 'SLOT_TAKEN');
  for (let k = 3; k < 80; k += 1) t = Tree.hang(t, { kind: 'candy', slot: k }, `p${k}`, '나', day, 1);
  assert.equal(Tree.check(t, { kind: 'candy', slot: 5 }, 'z', day), 'TREE_FULL', '482~490 검토 C6: full first');
  assert.deepEqual(Tree.view(t, 'a', day).slots[0], { kind: 'ball', color: '#d8262c', name: '가' }); assert.equal(Tree.view(t, 'a', day).mine, 3);
  assert.equal(Tree.view(Tree.hang(Tree.empty(), { kind: 'bell', color: '#e6b13c', slot: 4 }, 'a', '가', day, 1, 'c1'), 'a', day).slots[4], undefined, 'pending not shown');
  t = Tree.unhang(t, 0, 'a', day); assert.equal(t.slots[0], undefined); assert.equal(t.daily.a.n, 2);
  assert.deepEqual(Object.keys(Tree.KINDS).map((k) => Tree.KINDS[k].price), [500, 500, 1000, 1000, 2000, 2000]);
});

test('483 트리 장식 서버: 트리 곁에서만, 값 한 번(같은 요청은 그대로), 하루 3개, 행사 밖 닫힘', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tree-483-')); rmAtExit(dir);
  const { req, issue, enter, admin } = await boot(t, dir, CLOCK);
  const a = await enter(await issue('트리꾸미기'));
  const key = (await req('/api/admin/keys', admin)).data.keys.find((k) => k.label === '트리꾸미기');
  await req(`/api/admin/keys/${key.id}/points`, admin, { amount: 10000, category: 'other', memo: '시험', requestId: require('node:crypto').randomUUID() });
  const clock = (s) => req('/api/test/festival/clock', null, { at: Date.parse(`${s}+09:00`) });
  const stand = (p) => req('/api/plaza/state', a, { x: p.x, z: p.z, yaw: 0, moving: false });
  const balance = async () => (await req('/api/points', a)).data?.balance;
  await clock('2026-12-10T12:00:00');
  assert.equal((await req('/api/island/tree', a)).data.tree.fest, 'christmas-2026');
  const hang = (slot, kind, color, id) => req('/api/island/tree/hang', a, { slot, kind, color, requestId: id });
  await stand({ x: C.PLACES.tree.x + 30, z: C.PLACES.tree.z }); assert.equal((await hang(0, 'ball', '#d8262c', 'req-far-0001')).data.error, 'TOO_FAR');
  await stand({ x: C.PLACES.tree.x + 3, z: C.PLACES.tree.z });
  const b0 = await balance();
  const h1 = await hang(0, 'ball', '#d8262c', 'req-one-0001'); assert.equal(h1.status, 200, JSON.stringify(h1.data)); assert.deepEqual(h1.data.tree.slots['0'], { kind: 'ball', color: '#d8262c', name: '트리꾸미기' });
  const again = await hang(0, 'ball', '#d8262c', 'req-one-0001'); assert.equal(again.status, 200, 'the same request: as it was');
  assert.equal(typeof b0, 'number'); assert.equal(await balance(), b0 - 500, 'charged once');
  assert.equal((await hang(0, 'bell', '#e6b13c', 'req-two-0001')).data.error, 'SLOT_TAKEN');
  assert.equal((await hang(1, 'bulb', '#5aa8ff', 'req-two-0002')).status, 200);
  assert.equal((await hang(2, 'candy', null, 'req-two-0003')).status, 200);
  assert.equal((await hang(3, 'candy', null, 'req-two-0004')).data.error, 'DAILY_LIMIT');
  assert.equal((await req('/api/island/tree', a)).data.tree.mine, 3);
  await clock('2026-12-31T12:00:00'); assert.equal((await req('/api/island/tree', a)).data.tree, null, 'down on the 31st');
  assert.equal((await hang(5, 'candy', null, 'req-late-0001')).data.error, 'TREE_CLOSED');
  await clock(0);
});
