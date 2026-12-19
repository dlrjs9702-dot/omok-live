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

test('improve 3: 시험 단계만으론 시작점 근처에서만 날기, 시험 중 방패는 남에게 안 닿음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'trial-here-')); rmAtExit(dir);
  const { req, issue, enter, admin } = await boot(t, dir);
  const guest = await enter(await issue('구경꾼'));
  const pilot = await enter(await issue('시험생'));
  await req('/api/admin/island/ability', admin, { id: 'fly_jet', on: true });
  assert.equal((await req('/api/test/quest/take', pilot, { stories: ['iron_fly'], step: Q.STORIES.iron_fly.steps.findIndex((s) => s.kind === 'trial_reach') })).status, 200);
  const from = Q.STORIES.iron_fly.steps.find((s) => s.kind === 'trial_reach').from;
  const flyOf = async () => (await req('/api/test/plaza-snapshot', guest)).data.players.find((p) => p.name === '시험생')?.fly ?? 0;
  await req('/api/plaza/state', guest, { x: from.x + 3, z: from.z, yaw: 0 });
  await req('/api/plaza/state', pilot, { x: 0, z: -60, yaw: 0, fly: 2 }); assert.equal(await flyOf(), 0, '시작점 먼 곳: 시험 단계만으론 못 낢');
  await new Promise((r) => setTimeout(r, 1200)); await req('/api/plaza/state', pilot, { x: from.x, z: from.z, yaw: 0, fly: 2 });
  assert.equal(await flyOf(), 2, '시작점에선 날아오름');
  assert.equal((await req('/api/test/quest/take', pilot, { stories: ['cap_shield'], step: 4 })).status, 200);
  assert.equal((await req('/api/island/shield/throw', pilot, { path: [{ x: from.x, z: from.z }, { x: from.x, z: from.z + 10 }] })).status, 409, '시험 중 방패: 일반 던지기 아님');
});

test('improve 9 (Codex 11): 슈퍼맨 떠 있기는 위치가 5초 넘게 끊기면 그때부터 다시 셈', () => {
  const soar = Q.STORIES.super_fly.steps.find((s) => s.kind === 'trial_soar'); const B = soar.spot; const t0 = 1e6;
  let run = { at: t0, last: { x: B.x, z: B.z, t: t0 } };
  run = Q.flightCheck(run, soar, { x: B.x, z: B.z, fly: soar.min + 1 }, t0 + 1000); assert.equal(run.since, t0 + 1000);
  run = Q.flightCheck(run, soar, { x: B.x, z: B.z, fly: soar.min + 1 }, t0 + 1000 + soar.ms); assert.ok(!run.done, '끊긴 뒤 같은 곳에서 다시 와도 바로 성공 아님');
  assert.equal(run.since, t0 + 1000 + soar.ms);
  for (let t = run.since + 1000; !run.done && t <= run.since + soar.ms + 1000; t += 1000) run = Q.flightCheck(run, soar, { x: B.x, z: B.z, fly: soar.min + 1 }, t);
  assert.equal(run.done, true, '이어서 보고하면 성공');
});
