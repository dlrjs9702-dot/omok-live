'use strict';
// 1.10.454 #607 Codex P1 (결정 167 A): materials bought at the 잡화점 (meta.bought) put in the 재료 상자 and taken back by 그만두기 come back marked
// bought -- before, they came back plain and sold at the plain rate. A bag too full: the box keeps them, the mark too.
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

test('454 재료 상자 그만두기: 산 재료는 산 재료로 돌아옴, 가방이 가득이면 상자에 표시째 남음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'boxbought-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('산재료'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '산재료');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false });
  { const d = T.facilityDoor('townhall'); await stand(d.x, d.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200); assert.equal((await req('/api/home/apply', a, { lot: 'lot7', roof: 'red' })).status, 200); const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(ex.x, ex.z); await req('/api/island/townhall/leave', a, {}); }
  const atBox = async () => { const s = H.decorOf(H.lotById('lot7'), 1); await stand(s.x, s.z); };
  const give = (itemId, qty, meta = null) => req('/api/test/island/give', a, { itemId, qty, ...(meta ? { meta } : {}) });
  const bag = async () => (await req('/api/island/bag', a)).data.items || [];
  const units = (items, id, bought) => items.filter((e) => e.itemId === id && Boolean(e.meta?.bought) === bought).reduce((n, e) => n + (e.qty || 1), 0);
  await give('ore_crystal', 12, { bought: true }); await give('branch', 20);
  assert.deepEqual([units(await bag(), 'ore_crystal', true), units(await bag(), 'branch', false)], [12, 20]);
  await atBox(); const put = await req('/api/home/exterior/box', a, { requestId: crypto.randomUUID(), target: 'door:glass' }); assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.deepEqual(noNeed((await req('/api/home', a)).data.extBox), { target: 'door:glass', given: { ore_crystal: 12, branch: 20 }, bought: { ore_crystal: 12 } });
  // 그만두기: the crystals back bought, the branches plain
  const back = await req('/api/home/exterior/box/cancel', a, { requestId: crypto.randomUUID() }); assert.equal(back.status, 200, JSON.stringify(back.data));
  { const b = await bag(); assert.deepEqual([units(b, 'ore_crystal', true), units(b, 'ore_crystal', false), units(b, 'branch', false), units(b, 'branch', true)], [12, 0, 20, 0], '산 재료 표시 그대로'); }
  // in again, then a bag with no room: nothing back, the box keeps both counts; room again -- back bought
  await atBox(); assert.equal((await req('/api/home/exterior/box', a, { requestId: crypto.randomUUID(), target: 'door:glass' })).status, 200);
  const fillers = Object.keys(I.ITEMS).filter((id) => I.ITEMS[id].shop && !['ore_crystal', 'branch'].includes(id)); const filled = [];
  for (const id of fillers) { if ((await give(id, 1)).status !== 200) break; filled.push(id); }
  const full = await req('/api/home/exterior/box/cancel', a, { requestId: crypto.randomUUID() });
  /* (the materials' section full: the branches (채집 칸) back, the crystals stay -- their bought count with them) */
  assert.ok(filled.length >= 5, `filled ${filled.length}`); assert.equal(full.status, 200, JSON.stringify(full.data)); assert.deepEqual([full.data.back, full.data.left], [{ branch: 20 }, { ore_crystal: 12 }]);
  assert.deepEqual(noNeed((await req('/api/home', a)).data.extBox), { target: 'door:glass', given: { ore_crystal: 12 }, bought: { ore_crystal: 12 } }, '일부만 돌아가면 남은 것은 표시째 상자에');
});
