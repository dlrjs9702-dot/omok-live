'use strict';
// 1.10.450 집 꾸미기 ① 색 (notes home-decor-overhaul-draft §5, 결정 28 · 29 · 31 · 36 A): 26 colours, each zone's dye from the bag (the free ones
// none), 5 minutes' painting (ext.work) before it shows, one at a time, once per request, locked at 낡음 2, the house's growing kept apart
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

test('450 집 꾸미기 색 목록 · 염료', () => {
  const E = H.EXT;
  assert.deepEqual(Object.fromEntries(E.ZONES.map((z) => [z, E.COLORS[z].length])), { wall: 8, roof: 8, door: 6, trim: 4 });
  for (const z of E.ZONES) for (const c of E.COLORS[z]) { assert.match(c.hex, /^#[0-9a-f]{6}$/); if (!E.FREE[z].includes(c.id)) assert.ok(E.DYE[c.id], `${z} ${c.id} has a dye`); }
  for (const ways of Object.values(E.DYE)) for (const way of ways) for (const [id] of way) assert.ok(I.ITEMS[id], `${id} is an item`);
  assert.deepEqual(E.ways('door', 'brown'), []); assert.deepEqual(E.ways('roof', 'blue'), []); assert.deepEqual(E.ways('trim', 'wood'), []); assert.deepEqual(E.ways('wall', 'cream'), []);
  assert.deepEqual(E.ways('wall', 'white'), [[['ore_sandstone', 40]]], 'wall ×2'); assert.deepEqual(E.ways('door', 'white', 3), [[['ore_sandstone', 60]]], 'scale');
  assert.deepEqual(E.lookOf(null), { wall: 'cream', roof: 'red', door: 'brown', trim: 'wood' });
  assert.deepEqual(E.lookOf({ roof: 'blue', ext: { wall: 'pink', work: { until: 10, next: { roof: 'mint' } } } }, 5).roof, 'blue', 'painting: as it was');
  assert.deepEqual(E.lookOf({ roof: 'blue', ext: { wall: 'pink', work: { until: 10, next: { roof: 'mint' } } } }, 10).roof, 'mint', 'done');
  const p = E.paintOf(E.lookOf(null)); assert.deepEqual(p.awning, p.roof); assert.deepEqual(p.wall, [0.953, 0.91, 0.824]);
});

test('450 집 꾸미기 서버: 공짜 색 · 염료 · 모자람 · 5분 공사 · 한 번만 · 낡음 잠김 · 넓히기와 따로', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'homeext-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('꾸미는이'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '꾸미는이');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false });
  const door = T.facilityDoor('townhall'); await stand(door.x, door.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200);
  assert.equal((await req('/api/home/apply', a, { lot: 'lot3', roof: 'red' })).status, 200);
  const mine = async () => (await req('/api/home', a)).data.lots.find((l) => l.mine);
  const ext = (body) => req('/api/home/exterior', a, { requestId: crypto.randomUUID(), ...body });
  const count = (bag, id) => (bag?.items || []).filter((e) => e.itemId === id).reduce((n, e) => n + (e.qty || 1), 0);
  assert.deepEqual((await mine()).ext, { wall: 'cream', door: 'brown', trim: 'wood', shape: { roof: 'gable', door: 'plank', win: 'square' } /* (452) */, add: {}, mat: 'plaster' /* (453) */, work: null });
  const names = (await req('/api/home', a)).data.dyeNames; assert.equal(names.crop_carrot, '당근'); assert.equal(names.ore_gold, '금 광석'); assert.ok(Object.keys(names).length >= 17); /* (452: the shapes' materials too) */
  assert.equal((await ext({ roof: 'gold' })).data.error, 'BAD_COLOR'); assert.equal((await ext({ trim: 'gold' })).data.error, 'NEED_ITEMS');
  assert.equal((await ext({ roof: 'red' })).data.error, 'NO_CHANGE');
  // a free colour: no dye, then 5 minutes' painting -- the old roof till then; anything else meanwhile waits; the house can't grow meanwhile
  const id1 = crypto.randomUUID(); const r1 = await req('/api/home/exterior', a, { requestId: id1, roof: 'blue', door: 'brown' }); assert.equal(r1.status, 200, JSON.stringify(r1.data));
  let m = await mine(); assert.equal(m.roof, 'red'); assert.deepEqual(m.ext.work.next, { roof: 'blue' }); assert.ok(m.ext.work.left > 290000 && m.ext.work.left <= 300000, String(m.ext.work.left));
  assert.equal((await req('/api/home/exterior', a, { requestId: id1, roof: 'blue' })).status, 200, 'the same request again');
  const busy = await ext({ wall: 'cream', door: 'red' }); assert.equal(busy.data.error, 'PAINTING'); assert.match(busy.data.message, /5분 남았어요/);
  assert.equal((await req('/api/home/upgrade', a, {})).data.error, 'PAINTING', '넓히기는 칠한 뒤');
  await req('/api/test/home/paint-done', a, {}); m = await mine(); assert.equal(m.roof, 'blue'); assert.equal(m.ext.work, null);
  assert.equal((await req('/api/home/exterior', a, { requestId: id1, roof: 'green' })).data.error, 'DONE', 'a request id once');
  // dye: short → what is missing (nothing taken); given → taken in the same step; the second way only when the first falls short
  const short = await ext({ wall: 'pink', door: 'white' }); assert.equal(short.data.error, 'NEED_ITEMS');
  assert.deepEqual(short.data.short.map((s) => [s.zone, s.itemId, s.need, s.have]), [['wall', 'seed_flower_pink', 10, 0], ['door', 'ore_sandstone', 20, 0]]);
  for (const [itemId, qty] of [['seed_flower_pink', 12], ['ore_sandstone', 20], ['crop_pumpkin', 3]]) assert.equal((await req('/api/test/island/give', a, { itemId, qty })).status, 200);
  const ok = await ext({ wall: 'pink', door: 'white' }); assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(count(ok.data.bag, 'seed_flower_pink'), 2); assert.equal(count(ok.data.bag, 'ore_sandstone'), 0);
  await req('/api/test/home/paint-done', a, {}); m = await mine(); assert.deepEqual([m.ext.wall, m.ext.door, m.roof], ['pink', 'white', 'blue']);
  assert.equal((await ext({ door: 'red' })).data.short[0].itemId, 'berry');
  assert.equal((await ext({ trim: 'charcoal', door: 'red' })).data.error, 'NEED_ITEMS');
  const orange = await ext({ door: 'red', trim: 'wood' }); assert.equal(orange.data.error, 'NEED_ITEMS');
  const o2 = await req('/api/home/exterior', a, { requestId: crypto.randomUUID(), roof: 'orange' }); assert.equal(o2.data.error, 'NEED_ITEMS', 'roof orange: carrot 20 or pumpkin 6');
  await req('/api/test/island/give', a, { itemId: 'crop_pumpkin', qty: 3 }); const o3 = await ext({ roof: 'orange' }); assert.equal(o3.status, 200, JSON.stringify(o3.data)); assert.equal(count(o3.data.bag, 'crop_pumpkin'), 0, '호박 6');
  await req('/api/test/home/paint-done', a, {});
  // 낡음 2: locked
  await req('/api/test/home/farm-time', a, { level: 2 }); assert.equal((await ext({ roof: 'red' })).data.error, 'HOUSE_WORN');
});
