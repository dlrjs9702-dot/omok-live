'use strict';
// 결정 334 A 관리자 점검용 능력: only the admin; given, the five abilities on the admin's own account; taken back, as before
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');
const Q = require('../lib/island-quests');

test('점검용 능력(334 A): 관리자만, 받기 → 다섯 능력, 거두기 → 받기 전 그대로', async (t) => {
  const before = { cin_float: { step: 2, taken: true, count: 1, done: false, v: 2 }, cap_shield: { step: 5, taken: true, count: 0, done: true, v: 2 } };
  const given = Q.adminGrant(before);
  assert.deepEqual([...Q.abilitiesOf(given)].sort(), ['car', 'float', 'fly_cape', 'fly_jet', 'shield', 'web']);
  assert.equal(Q.adminGrant(given), null, '두 번 받기는 안 됨');
  const back = Q.adminRevoke(given);
  for (const id of Q.TEST_STORIES) assert.deepEqual(Q.storyState(back, id), Q.storyState(before, id), id);
  assert.deepEqual(Q.abilitiesOf(back), ['shield']); assert.equal(Q.adminRevoke(back), null);

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ability-test-')); rmAtExit(dir);
  const { req, issue, enter, admin } = await boot(t, dir);
  const guest = await enter(await issue('손님'));
  assert.equal((await req('/api/admin/island/ability-test', guest, { on: true })).status, 403);
  const got = await req('/api/admin/island/ability-test', admin, { on: true }); assert.equal(got.status, 200, JSON.stringify(got.data));
  assert.deepEqual([...got.data.abilities].sort(), ['car', 'float', 'fly_cape', 'fly_jet', 'web']);
  assert.equal((await req('/api/admin/island/ability-test', admin, { on: true })).data.error, 'ALREADY_GIVEN');
  const sw = (await req('/api/admin/island/ability', admin)).data.abilities; assert.equal(sw.fly_jet, false, '전체 스위치는 그대로');
  const off = await req('/api/admin/island/ability-test', admin, { on: false }); assert.equal(off.status, 200); assert.deepEqual(off.data.abilities, []);
  assert.equal((await req('/api/admin/island/ability-test', admin, { on: false })).data.error, 'NOT_GIVEN');
});
