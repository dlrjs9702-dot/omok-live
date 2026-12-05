'use strict';
// 1.10.452 집 꾸미기 ② 모양 (notes draft §6, 결정 28 · 29 · 31 · 45 A · 47 A; assets 165): roof 3 · door 4 · window 3, the first of each free; another one's
// materials put in the box by the door (as I have them, one target a time) -- full, mine for good; given back on 그만두기; chosen then for a door or
// windows 30 minutes' work, a roof 2 hours'; once per request; locked at 낡음 2; a house grown keeps its shapes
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
const noNeed = (b) => { if (!b) return b; const { need, ...rest } = b; return rest; }; /* (465 #12: a box keeps its need) */
const D = require('../public/plaza/home-v2-data');

test('452 모양 목록 · 조리법 · 자리 표', () => {
  const E = H.EXT;
  assert.deepEqual(Object.fromEntries(E.PARTS.map((p) => [p, E.SHAPES[p].map((s) => s.id)])), { roof: ['gable', 'hip', 'tile'], door: ['plank', 'glass', 'arch', 'lattice'], win: ['square', 'round', 'shutter'] });
  for (const [t, list] of Object.entries(E.RECIPES).filter(([k]) => !/^(add|mat):/.test(k)) /* (453's add-ons and walls: home-addon-453) */) { const [p, s] = t.split(':'); assert.ok(E.shapeHas(p, s) && s !== E.SHAPE_DEFAULT[p], t); for (const [id] of list) assert.ok(I.ITEMS[id], `${t} ${id}`); }
  assert.deepEqual([E.workOf({ wall: 'pink' }), E.workOf({ shape: { win: 'round' } }), E.workOf({ wall: 'pink', shape: { door: 'arch', roof: 'hip' } })], ['small', 'medium', 'big']);
  assert.deepEqual([E.WORK.small, E.WORK.medium, E.WORK.big].map((ms) => ms / 60000), [5, 30, 120]);
  /* (165: the windows a stage, the crate where the 「집 꾸미기」 spot is -- left of the door) */
  assert.deepEqual(['hut', 'house', 'manor', 'manor2'].map((s) => D.STAGES[s].windows.length), [2, 4, 14, 25]);
  for (const [n, s] of [[1, 'hut'], [2, 'house'], [3, 'manor'], [4, 'manor2']]) { const lot = H.lotById('lot1'); const dc = H.decorOf(lot, n); assert.deepEqual([dc.lx, dc.lz].map((v) => Math.round(v * 100) / 100), [D.STAGES[s].crate[0], D.STAGES[s].crate[2]], s); }
  assert.deepEqual(['hut', 'house', 'manor', 'manor2'].map((s) => D.STAGES[s].scaffold.length), [31, 45, 63, 63]);
  /* (§8-5 31-3 B: the scaffold and the step platform block the way -- but never the door's front (its width + 0.5 m a side, 2 m out), the way to
     the gate (|x| < 0.7 before the door) nor the crate's and the repair box's spots) */
  for (const s of ['hut', 'house', 'manor', 'manor2']) {
    const S = D.STAGES[s]; const dz = S.door.at[2]; const half = S.door.w / 2 + 0.5;
    const [px, , pz, py] = S.platform; const pc = Math.cos(py); const ps = Math.sin(py); const plat = D.PLATFORM.solids.map(([x, z, r]) => [px + x * pc + z * ps, pz - x * ps + z * pc, r]);
    for (const [x, z, r] of [...S.scaffold, ...plat]) {
      const inBox = (x0, x1, z0, z1) => x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1;
      assert.ok(!inBox(-half, half, dz - 2, dz), `${s} door front ${x},${z}`); assert.ok(!(Math.abs(x) + r < 0.7 + r && z < dz && Math.abs(x) < 0.7), `${s} gate way ${x},${z}`);
      for (const [bx, bz] of [[S.crate[0], S.crate[2]], [-S.crate[0], S.crate[2]]]) assert.ok(Math.hypot(x - bx, z - bz) > r + 0.3, `${s} box spot ${x},${z}`);
    }
  }
});

test('452 모양 서버: 상자에 나눠 넣기 · 완성 · 그만두기 · 고르기 · 공사 시간 · 한 번만 · 넓혀도 그대로', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'homeshape-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('모양짓는이'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '모양짓는이');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false });
  const townhall = async (fn) => { const d = T.facilityDoor('townhall'); await stand(d.x, d.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200); await fn(); const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(ex.x, ex.z); await req('/api/island/townhall/leave', a, {}); };
  await townhall(async () => assert.equal((await req('/api/home/apply', a, { lot: 'lot5', roof: 'red' })).status, 200));
  const lot = H.lotById('lot5'); const atBox = async (n = 1) => { const s = H.decorOf(lot, n); await stand(s.x, s.z); };
  const box = (target, id = crypto.randomUUID()) => req('/api/home/exterior/box', a, { requestId: id, target });
  const give = (itemId, qty) => req('/api/test/island/give', a, { itemId, qty });
  const home = async () => (await req('/api/home', a)).data;
  // far from the box: refused; nothing in the bag: refused
  assert.equal((await box('door:glass')).data.error, 'TOO_FAR');
  await atBox(); assert.equal((await box('door:glass')).data.error, 'NEED_ITEMS'); assert.equal((await box('roof:gable')).data.error, 'BAD_SHAPE');
  // not mine yet: can't be chosen
  assert.equal((await req('/api/home/exterior', a, { requestId: crypto.randomUUID(), shape: { door: 'glass' } })).data.error, 'NOT_OWNED');
  // put in twice: crystal 12 then the rest (수정 20 · 나뭇가지 20 · 철광석 10); the same request again takes nothing
  await give('ore_crystal', 12); await give('branch', 20);
  const id1 = crypto.randomUUID(); const r1 = await box('door:glass', id1); assert.equal(r1.status, 200, JSON.stringify(r1.data)); assert.deepEqual(r1.data.given, { ore_crystal: 12, branch: 20 }); assert.equal(r1.data.done, false);
  assert.equal((await box('door:glass', id1)).data.error, 'DONE');
  let h = await home(); assert.deepEqual(noNeed(h.extBox), { target: 'door:glass', given: { ore_crystal: 12, branch: 20 } }); assert.equal(h.lots.find((l) => l.mine).box.target, 'door:glass'); assert.ok(h.lots.find((l) => l.mine).box.fill > 0.5);
  assert.equal((await box('win:round')).data.error, 'BOX_BUSY', 'one target a time');
  await give('ore_crystal', 8); await give('ore_iron', 10);
  const r2 = await box('door:glass'); assert.equal(r2.data.done, true); h = await home(); assert.deepEqual(h.extOwned, ['door:glass']); assert.equal(h.extBox, null);
  assert.equal((await box('door:glass')).data.error, 'OWNED');
  // chosen: 30 minutes' work (a door), then it shows
  const c1 = await req('/api/home/exterior', a, { requestId: crypto.randomUUID(), shape: { door: 'glass' } }); assert.equal(c1.status, 200, JSON.stringify(c1.data));
  let m = (await home()).lots.find((l) => l.mine); assert.equal(m.ext.work.size, 'medium'); assert.ok(m.ext.work.left > 29 * 60000 && m.ext.work.left <= 30 * 60000); assert.equal(m.ext.shape.door, 'plank', 'the old door till then');
  await req('/api/test/home/paint-done', a, {}); m = (await home()).lots.find((l) => l.mine); assert.equal(m.ext.shape.door, 'glass');
  // 그만두기: what was put in comes back
  await give('ore_crystal', 15); await give('ore_tin', 5); await atBox(); const r3 = await box('win:round'); assert.deepEqual(r3.data.given, { ore_crystal: 15, ore_tin: 5 });
  const back = await req('/api/home/exterior/box/cancel', a, { requestId: crypto.randomUUID() }); assert.equal(back.status, 200, JSON.stringify(back.data)); assert.deepEqual(back.data.back, { ore_crystal: 15, ore_tin: 5 });
  const count = (bag, id) => (bag?.items || []).filter((e) => e.itemId === id).reduce((n, e) => n + (e.qty || 1), 0); assert.equal(count(back.data.bag, 'ore_crystal'), 15); assert.equal((await home()).extBox, null);
  assert.equal((await req('/api/home/exterior/box/cancel', a, { requestId: crypto.randomUUID() })).data.error, 'BOX_EMPTY');
  // a roof: 2 hours' work; a colour and a door with it -- the biggest
  for (const [id, q] of [['branch', 80], ['ore_iron', 40], ['ore_clay', 99], ['ore_clay', 1]]) await give(id, q);
  assert.equal((await box('roof:hip')).data.done, true);
  const c2 = await req('/api/home/exterior', a, { requestId: crypto.randomUUID(), wall: 'cream', door: 'brown', shape: { roof: 'hip', door: 'plank' } }); assert.equal(c2.status, 200, JSON.stringify(c2.data));
  m = (await home()).lots.find((l) => l.mine); assert.equal(m.ext.work.size, 'big'); assert.ok(m.ext.work.left > 119 * 60000);
  await req('/api/test/home/paint-done', a, {}); m = (await home()).lots.find((l) => l.mine); assert.deepEqual(m.ext.shape, { roof: 'hip', door: 'plank', win: 'square' });
  // grown: the shapes kept
  await townhall(async () => assert.equal((await req('/api/home/upgrade', a, {})).status, 200)); await req('/api/test/home/next-day', a, {});
  m = (await home()).lots.find((l) => l.mine); assert.equal(m.stage, 2); assert.deepEqual(m.ext.shape, { roof: 'hip', door: 'plank', win: 'square' });
  // 낡음 2: the box locked
  await req('/api/test/home/farm-time', a, { level: 2 }); await atBox(2); assert.equal((await box('win:round')).data.error, 'HOUSE_WORN');
});
