'use strict';
// 1.10.465 Codex 452~460 #2 · #12 · #13 (결정 186): the 재료 상자 -- a fish comes back with its own length, a box's need is fixed when it starts
// (the 배수 lowered after: a full box completes), the bought part and the rest go back each as it fits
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

test('465 재료 상자: 물고기 길이 그대로 · 배수 바뀌어도 시작 때 양 · 산 것과 아닌 것 따로 돌려받기', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'box465-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('상자465'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '상자465');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false });
  { const d = T.facilityDoor('townhall'); await stand(d.x, d.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200); assert.equal((await req('/api/home/apply', a, { lot: 'lot7', roof: 'red' })).status, 200); const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(ex.x, ex.z); await req('/api/island/townhall/leave', a, {}); }
  const atBox = async () => { const s = H.decorOf(H.lotById('lot7'), 1); await new Promise((r) => setTimeout(r, 1500)); const r = await stand(s.x, s.z); if (process.env.DBG) console.log('STAND', r.status, JSON.stringify(r.data).slice(0, 300)); };
  const give = (itemId, qty, meta = null) => req('/api/test/island/give', a, { itemId, qty, ...(meta ? { meta } : {}) });
  const bag = async () => (await req('/api/island/bag', a)).data.items || [];
  const box = (target) => req('/api/home/exterior/box', a, { requestId: crypto.randomUUID(), target });
  const cancel = () => req('/api/home/exterior/box/cancel', a, { requestId: crypto.randomUUID() });
  const units = (items, id, bought) => items.filter((e) => e.itemId === id && Boolean(e.meta?.bought) === bought).reduce((n, e) => n + (e.qty || 1), 0);

  // #2: a big 참돔 in, 그만두기 -- the same length back
  await give('fish_red_seabream', 1, { size: 88 }); await atBox();
  { const r = await box('add:weathervane_fish'); assert.equal(r.status, 200, JSON.stringify(r.data)); }
  assert.equal((await cancel()).status, 200);
  assert.deepEqual((await bag()).filter((e) => e.itemId === 'fish_red_seabream').flatMap((e) => I.sizesOf(e)), [88], '길이 그대로');

  // 475 Codex 461-470 a-17: three squid in, two free fish tabs -- two back, one stays in the box with its own length
  { for (const s of [21, 22, 23]) await give('fish_squid', 1, { size: s }); await atBox();
    { const r = await box('add:canopy_tent'); assert.equal(r.status, 200, JSON.stringify(r.data)); }
    let n = 0; for (; n < 60; n += 1) { const r = await give('fish_goby', 1, { size: 5 }); if (r.status !== 200 || r.data.reason === 'full') break; }
    const drop = async (k) => { for (let i = 0; i < k; i += 1) { const e = (await bag()).find((x) => x.itemId === 'fish_goby'); if (!e) return; assert.equal((await req('/api/island/bag/discard', a, { requestId: crypto.randomUUID(), entryId: e.entryId, qty: 1 })).status, 200); } };
    await drop(2);
    const r = await cancel(); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.deepEqual([r.data.back.fish_squid, r.data.left.fish_squid], [2, 1], JSON.stringify(r.data));
    assert.deepEqual((await bag()).filter((e) => e.itemId === 'fish_squid').flatMap((e) => I.sizesOf(e)).sort(), [21, 22]);
    await drop(1); const r2 = await cancel(); assert.equal(r2.status, 200, JSON.stringify(r2.data)); assert.deepEqual((await bag()).filter((e) => e.itemId === 'fish_squid').flatMap((e) => I.sizesOf(e)).sort(), [21, 22, 23], '남은 한 마리도 제 길이');
    await drop(99); for (const e of (await bag()).filter((x) => x.itemId === 'fish_squid')) await req('/api/island/bag/discard', a, { requestId: crypto.randomUUID(), entryId: e.entryId, qty: e.qty || 1 }); }

  // #12: half of the glass door's need in at 배수 2, the 배수 down to 1 -- the box still asks what it asked; filled, it completes
  assert.equal((await req('/api/admin/economy', server.admin, { changes: { 'home:ext:scale': 2 } })).status, 200);
  const need2 = H.EXT.recipe('door:glass', 2); for (const [id, q] of need2) await give(id, q / 2);
  await atBox(); const half = await box('door:glass'); assert.equal(half.status, 200, JSON.stringify(half.data)); assert.deepEqual(half.data.need, need2);
  assert.equal((await req('/api/admin/economy', server.admin, { changes: { 'home:ext:scale': 1 } })).status, 200);
  for (const [id, q] of need2) await give(id, q / 2);
  const rest = await box('door:glass'); assert.equal(rest.status, 200, JSON.stringify(rest.data)); assert.equal(rest.data.done, true);
  for (const [id] of need2) assert.equal(units(await bag(), id, false), 0, `${id} 남는 것 없음`);

  // #13: ore_iron bought 5 + caught 5 in; a caught ore_iron stack with room in the bag, every other material slot full -- the caught 5 back
  // onto that stack, the bought 5 stay in the box
  await give('ore_iron', 5, { bought: true }); await give('ore_iron', 5); await atBox();
  assert.equal((await box('add:weathervane_fish')).status, 200);
  await give('ore_iron', 1);
  const fillers = Object.keys(I.ITEMS).filter((id) => I.ITEMS[id].shop && I.sectionOf?.(id) === I.sectionOf?.('ore_iron') && id !== 'ore_iron');
  for (const id of fillers) { if ((await give(id, 1)).status !== 200) break; }
  const back = await cancel(); assert.equal(back.status, 200, JSON.stringify(back.data));
  assert.deepEqual([back.data.back, back.data.left], [{ fish_red_seabream: 1, ore_iron: 5 }, { ore_iron: 5 }]);
  assert.equal(units(await bag(), 'ore_iron', false), 6);
  assert.deepEqual((await req('/api/home', a)).data.extBox.bought, { ore_iron: 5 });
  // nothing fits at all: 가방 부족, not 「다시 시도」
  const full = await cancel(); assert.equal(full.data.error, 'BAG_FULL', JSON.stringify(full.data));
});
