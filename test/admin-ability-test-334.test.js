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
  assert.deepEqual([...Q.abilitiesOf(given)].sort(), ['car', 'fly_cape', 'fly_jet', 'shield', 'web']); /* (97b5b65e: 시나모롤 out, 캡틴 in) */
  assert.equal(Q.adminGrant(given), null, '두 번 받기는 안 됨');
  const back = Q.adminRevoke(given);
  for (const id of Q.TEST_STORIES) assert.deepEqual(Q.storyState(back, id), Q.storyState(before, id), id);
  assert.deepEqual(Q.abilitiesOf(back), ['shield']); assert.equal(Q.adminRevoke(back), null);
  { const kept = { ...given.adminTest }; delete kept.cap_shield; assert.equal(Q.adminRevoke({ ...given, adminTest: kept }).cap_shield.done, true, '캡틴 전에 받은 것을 거두어도 방패는 그대로'); }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ability-test-')); rmAtExit(dir);
  const { req, issue, enter, admin } = await boot(t, dir);
  const guest = await enter(await issue('손님'));
  const outfits = () => req('/api/skins', admin).then((r) => r.data.owned.filter((id) => id.startsWith('avatar_tf_')).sort());
  const TF = ['avatar_tf_batman', 'avatar_tf_captainamerica', 'avatar_tf_ironman', 'avatar_tf_spiderman', 'avatar_tf_superman'].sort();
  assert.equal((await req('/api/admin/island/ability-test', guest, { on: true })).status, 403);
  assert.equal((await req('/api/admin/island/ability-test', admin, { on: 'yes' })).status, 400, 'Codex 521~530 A13: 참·거짓만');
  const sw0 = (await req('/api/admin/island/ability', admin)).data.abilities; /* (improve 5: all on by default now -- compared with before) */
  const got = await req('/api/admin/island/ability-test', admin, { on: true }); assert.equal(got.status, 200, JSON.stringify(got.data));
  assert.deepEqual([...got.data.abilities].sort(), ['car', 'fly_cape', 'fly_jet', 'shield', 'web']);
  assert.deepEqual(await outfits(), TF, '(12-12 사용자 「돈이 없어서 변신 시험을 못 하겠어」) 변신 옷 다섯 벌도 무료로');
  const worn = await req('/api/skins/equip', admin, { skinId: 'avatar_tf_ironman' }); assert.equal(worn.status, 200, '산 것처럼 입을 수 있음');
  assert.equal((await req('/api/admin/island/ability-test', admin, { on: true })).data.error, 'ALREADY_GIVEN');
  const sw = (await req('/api/admin/island/ability', admin)).data.abilities; assert.deepEqual(sw, sw0, '전체 스위치는 그대로');
  const off = await req('/api/admin/island/ability-test', admin, { on: false }); assert.equal(off.status, 200); assert.deepEqual(off.data.abilities, []);
  assert.deepEqual(await outfits(), [], '거두면 그때 준 옷도 다시 가져감');
  assert.equal((await req('/api/skins', admin)).data.equipped.avatar?.transform, undefined, '입고 있던 변신도 벗겨짐');
  assert.equal((await req('/api/admin/island/ability-test', admin, { on: false })).data.error, 'NOT_GIVEN');
});

test('Codex 521~530 A1: 점검용 옷 거둘 때 그사이 산 옷은 그대로 (무료로 받은 것만)', async (t) => {
  const { JsonPointStore } = require('../lib/point-store');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'skin-take-')); rmAtExit(dir);
  const store = new JsonPointStore(path.join(dir, 'points.json'), { initialGrant: 300000 }); await store.init(); const user = 'guest:00000000-0000-4000-8000-0000000000c1';
  await store.getAccount(user);
  assert.deepEqual(await store.grantFreeSkins(user, ['avatar_tf_batman']), ['avatar_tf_batman']);
  assert.equal((await store.buySkin({ userId: user, skinId: 'avatar_tf_ironman', price: 1000, requestId: 'buy-tf-0001', title: 'tf' })).applied, true);
  await store.removeSkins(user, ['avatar_tf_batman', 'avatar_tf_ironman']);
  assert.deepEqual((await store.skinState(user)).owned, ['avatar_tf_ironman']);
});

test('#701: 변신 스위치 둘을 한꺼번에 켜도 둘 다 켜짐 (A14 뒤 나중 저장이 앞 것을 지우던 것)', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ability-race-')); rmAtExit(dir);
  const { req, admin } = await boot(t, dir);
  await Promise.all(['fly_jet', 'fly_cape', 'web'].map((id) => req('/api/admin/island/ability', admin, { id, on: true })));
  const now = (await req('/api/admin/island/ability', admin)).data.abilities; assert.deepEqual([now.fly_jet, now.fly_cape, now.web], [true, true, true], JSON.stringify(now));
});
