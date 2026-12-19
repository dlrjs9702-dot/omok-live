'use strict';
// improve 1 (Codex 3 · 네온 T1): the lamp street is the web trial's own place -- once the web is one's own, a swing anywhere is seen by the
// others (its height to a swing's top, 15 m); off the street without it, still none
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');
const Q = require('../lib/island-quests');

test('스파이더맨: 거미줄을 얻은 뒤엔 가로등 길 밖에서도 남에게 보임(15 m까지)', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'web-anywhere-')); rmAtExit(dir);
  const { req, issue, enter, admin } = await boot(t, dir);
  const guest = await enter(await issue('구경꾼'));
  const off = { x: 0, z: -60 }; assert.equal(Q.webAt(off.x, off.z), false, '가로등 길 밖');
  const flyOf = async () => (await req('/api/test/plaza-snapshot', guest)).data.players.find((p) => p.fly != null && p.name !== '구경꾼')?.fly ?? 0;
  await req('/api/plaza/state', guest, { x: 2, z: -60, yaw: 0 });
  await req('/api/admin/island/ability', admin, { id: 'web', on: true });
  await req('/api/skins/equip', admin, { skinId: 'avatar_tf_spiderman' }).catch(() => {});
  await req('/api/plaza/state', admin, { ...off, yaw: 0, fly: 14 }); assert.equal(await flyOf(), 0, '거미줄 없으면 날기 아님');
  assert.equal((await req('/api/admin/island/ability-test', admin, { on: true })).status, 200);
  assert.equal((await req('/api/skins/equip', admin, { skinId: 'avatar_tf_spiderman' })).status, 200);
  await new Promise((r) => setTimeout(r, 1600)); await req('/api/plaza/state', admin, { ...off, yaw: 0, fly: 14 });
  assert.equal(await flyOf(), 14, '얻은 뒤엔 길 밖에서도 14 m 그대로');
  await new Promise((r) => setTimeout(r, 1600)); await req('/api/plaza/state', admin, { ...off, yaw: 0, fly: 30 });
  assert.equal(await flyOf(), 15, '그네 꼭대기 15 m까지');
});

test('improve 7: 날고 있는 사람과 땅 위 사람은 서로 밀지 않음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fly-pass-')); rmAtExit(dir);
  const { req, issue, enter, admin } = await boot(t, dir);
  const walker = await enter(await issue('걷는이'));
  assert.equal((await req('/api/admin/island/ability-test', admin, { on: true })).status, 200);
  assert.equal((await req('/api/skins/equip', admin, { skinId: 'avatar_tf_spiderman' })).status, 200);
  await req('/api/plaza/state', admin, { x: 0, z: -60, yaw: 0, fly: 12 }); await new Promise((r) => setTimeout(r, 1200));
  await req('/api/plaza/state', admin, { x: 0, z: -60, yaw: 0, fly: 12 });
  const w = (await req('/api/plaza/state', walker, { x: 0.2, z: -60, yaw: 0 })).data;
  const me = (await req('/api/test/plaza-snapshot', walker)).data.players.find((p) => p.name === '걷는이');
  assert.ok(Math.hypot(me.x - 0.2, me.z + 60) < 0.05, `아래 사람은 밀리지 않음 (${me.x}, ${me.z}) ${JSON.stringify(w).slice(0, 80)}`);
});
