'use strict';
// 1.10.453 집 꾸미기 ③ 붙이는 것 · 외벽 재질 (notes draft §7, 결정 48 A; assets 165 HANDOFF §8): 16 add-ons in each stage's places (오두막 2 · 작은 집 3 ·
// 큰 집 4 · 2층 큰 집 5), one a place; the wall's material (not the hut's); each made in the box as ②'s shapes, then hung 30 min / walled 2 hours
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
const I = require('../lib/island-items');
const D = require('../public/plaza/home-v2-data');
const A = require('../public/plaza/island-assets');

test('453 붙이는 것 목록 · 단계별 자리 · 조리법 · 자리 표 · 공사 크기', () => {
  const E = H.EXT;
  assert.equal(E.ADDONS.length, 16); assert.deepEqual([1, 2, 3, 4].map((n) => E.SLOTS[n].length), [2, 3, 4, 5]);
  assert.deepEqual(E.SLOTS[1], ['roof', 'sill']); assert.deepEqual(E.SLOTS[4].slice(2), ['porch', 'doorside', 'eave']);
  for (const a of E.ADDONS) { assert.ok(E.SLOT_NAME[a.slot], a.id); assert.ok(A.REGISTRY[`home2.addon.${a.id}`], a.id); for (const [id] of E.recipe(`add:${a.id}`)) assert.ok(I.ITEMS[id], `${a.id} ${id}`); }
  for (const m of E.WALLS.slice(1)) for (const [id] of E.recipe(`mat:${m}`)) assert.ok(I.ITEMS[id], `${m} ${id}`);
  assert.deepEqual(E.recipe('add:eave_jade', 2), [['ore_jade', 40], ['ore_tin', 20], ['twig', 20]], 'one economy key: home:ext:scale');
  assert.deepEqual([E.workOf({ add: { sill: 'sill_flowers' } }), E.workOf({ mat: 'brick' }), E.workOf({ add: { roof: null }, wall: 'pink' })], ['medium', 'big', 'medium']);
  assert.deepEqual([E.targetName('add:lamp_star'), E.targetName('mat:stone'), E.targetName('door:arch')], ['별빛 등', '돌', '둥근 아치 문']);
  /* (a place this stage lacks is left out -- a house grown keeps the rest; a wrong place none; the hut's wall always its logs) */
  const h = { ext: { add: { roof: 'chimney_stone', eave: 'eave_gold', sill: 'lamp_star' }, mat: 'brick' } };
  assert.deepEqual(E.addOf(h, 1), { roof: 'chimney_stone' }); assert.deepEqual(E.addOf(h, 4), { roof: 'chimney_stone', eave: 'eave_gold' });
  assert.equal(E.matOf(h, 1), 'plaster'); assert.equal(E.matOf(h, 2), 'brick');
  /* (165 sockets: chimney tops 1 · 1 · 2 · 2, flower boxes 1 · 2 · 2 · 2, lamps by the door 1 · 1 · 2 · 2, the replaced body nodes) */
  const S = (s) => D.STAGES[s].addons;
  assert.deepEqual(['hut', 'house', 'manor', 'manor2'].map((s) => [S(s).roof.at.length, S(s).sill.at.length, S(s).doorside.at.length]), [[1, 1, 1], [1, 2, 1], [2, 2, 2], [2, 2, 2]]);
  assert.deepEqual(['hut', 'house', 'manor', 'manor2'].map((s) => [S(s).roof.replaces, S(s).sill.replaces, S(s).porch.replaces || null, S(s).doorside.replaces || null]), [['def_roof', 'def_sill', null, null], ['def_roof', 'def_sill', 'def_porch', null], ['def_roof', 'def_sill', null, 'def_door'], ['def_roof', 'def_sill', null, 'def_door']]);
});

test('453 서버: 상자에서 만들기 · 자리 · 가진 것만 · 떼기 · 외벽 2시간 · 오두막 외벽 없음 · 부서짐 잠김', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'homeaddon-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('붙이는이'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '붙이는이');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false });
  const townhall = async (fn) => { const d = T.facilityDoor('townhall'); await stand(d.x, d.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200); await fn(); const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(ex.x, ex.z); await req('/api/island/townhall/leave', a, {}); };
  await townhall(async () => assert.equal((await req('/api/home/apply', a, { lot: 'lot6', roof: 'red' })).status, 200));
  const lot = H.lotById('lot6'); const atBox = async (n = 1) => { const s = H.decorOf(lot, n); await stand(s.x, s.z); };
  const box = (target) => req('/api/home/exterior/box', a, { requestId: crypto.randomUUID(), target });
  const ext = (body) => req('/api/home/exterior', a, { requestId: crypto.randomUUID(), ...body });
  const give = async (itemId, qty) => { for (let left = qty; left > 0; left -= 99) await req('/api/test/island/give', a, { itemId, qty: Math.min(99, left) }); }; /* (a stack 99) */
  const mine = async () => (await req('/api/home', a)).data.lots.find((l) => l.mine);
  // a wrong place, a place the hut lacks, the hut's wall, not mine yet
  assert.equal((await ext({ add: { porch: 'chimney_brick' } })).data.error, 'BAD_ADDON');
  assert.equal((await ext({ add: { porch: 'canopy_wood' } })).data.error, 'NO_SLOT');
  assert.equal((await ext({ mat: 'brick' })).data.error, 'NO_WALL');
  assert.equal((await ext({ add: { roof: 'chimney_stone' } })).data.error, 'NOT_OWNED');
  // made in the box (화강암 150 · 작은 돌 20), hung: 30 minutes, then it shows
  await give('ore_granite', 150); await give('stone', 20); await atBox();
  const made = await box('add:chimney_stone'); assert.equal(made.data.done, true, JSON.stringify(made.data));
  const r1 = await ext({ add: { roof: 'chimney_stone' } }); assert.equal(r1.status, 200, JSON.stringify(r1.data));
  let m = await mine(); assert.equal(m.ext.work.size, 'medium'); assert.deepEqual(m.ext.add, {}, 'not till the work is done');
  await req('/api/test/home/paint-done', a, {}); m = await mine(); assert.deepEqual(m.ext.add, { roof: 'chimney_stone' });
  // taken off (back to the house's own): 30 minutes too
  assert.equal((await ext({ add: { roof: null } })).status, 200); await req('/api/test/home/paint-done', a, {}); assert.deepEqual((await mine()).ext.add, {});
  assert.equal((await ext({ add: { roof: null } })).data.error, 'NO_CHANGE');
  assert.equal((await ext({ add: { roof: 'chimney_stone' } })).status, 200); await req('/api/test/home/paint-done', a, {});
  // grown to the 작은 집: the chimney kept; a wall made and put on -- 2 hours
  await townhall(async () => assert.equal((await req('/api/home/upgrade', a, {})).status, 200)); await req('/api/test/home/next-day', a, {});
  m = await mine(); assert.equal(m.stage, 2); assert.deepEqual(m.ext.add, { roof: 'chimney_stone' }); assert.equal(m.ext.mat, 'plaster');
  for (const [id, q] of [['branch', 60], ['twig', 40], ['ore_iron', 20]]) await give(id, q);
  await atBox(2); assert.equal((await box('mat:plank')).data.done, true);
  const r2 = await ext({ mat: 'plank', add: { porch: null } }); assert.equal(r2.status, 200, JSON.stringify(r2.data));
  m = await mine(); assert.equal(m.ext.work.size, 'big'); assert.ok(m.ext.work.left > 119 * 60000); assert.equal(m.ext.work.until - m.ext.work.from, 2 * 3600000, '463: the build clock span');
  await req('/api/test/home/paint-done', a, {}); m = await mine(); assert.equal(m.ext.mat, 'plank'); assert.deepEqual(m.ext.add, { roof: 'chimney_stone' });
  // 낡음 2: locked
  await req('/api/test/home/farm-time', a, { level: 2 }); assert.equal((await ext({ mat: 'plaster' })).data.error, 'HOUSE_WORN');
});
