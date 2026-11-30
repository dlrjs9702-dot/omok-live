'use strict';
// 1.10.456 잡화점 「오늘의 물건」 (notes store-daily-prep-20261130, 사용자 결정 「전부 추천」; assets 185): the table's front row the day's four -- three
// of the house's materials (never crops, fish, insects, gems or stars) at the merchant's price × store:todayMul, one 소모품 at its own price, the same
// for everyone from Seoul midnight; each up to store:todayMax a person a day; the 열매 · 버섯 only so
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { boot } = require('../test-support/test-server');
const T = require('../public/plaza/island-terrain');
const S = require('../public/plaza/island-store');
const I = require('../lib/island-items');
const E = require('../lib/economy');
const A = require('../public/plaza/island-assets');

test('456 오늘의 물건 규칙: 하루 4가지(재료 3 + 소모품 1), 날마다 같은 차례, 작물 · 물고기 · 곤충 · 보석 · 별 없음', () => {
  const days = Array.from({ length: 40 }, (_, k) => new Date(Date.UTC(2026, 11, 1 + k)).toISOString().slice(0, 10));
  for (const d of days) {
    const t = S.todayOf(d); assert.deepEqual(t.map((x) => [x.slot, x.kind]), [[0, 'mat'], [1, 'mat'], [2, 'mat'], [3, 'use']], d); assert.deepEqual(S.todayOf(d), t, '같은 날은 같은 것');
    assert.equal(new Set(t.map((x) => x.id)).size, 4, d);
    for (const x of t) { const def = I.ITEMS[x.id]; assert.ok(def, x.id); assert.ok(!/^(crop_|seed_|fish_|insect_|gem_|star_)/.test(x.id), x.id); if (x.kind === 'use') assert.ok(def.good, x.id); else { assert.ok(!def.good, x.id); assert.ok(A.REGISTRY[`good.${x.look}`]?.keepNodes, x.look); assert.match(x.fill, /^#[0-9a-f]{6}$/); } }
  }
  assert.ok(new Set(days.map((d) => S.todayOf(d).map((x) => x.id).join())).size > 30, '날마다 바뀜');
  assert.ok(days.some((d) => S.todayOf(d).some((x) => x.id === 'mushroom_blue')), '푸른 버섯도 나오는 날이 있음');
  /* (the front row the day's; the play things moved, still on sale) */
  assert.deepEqual(S.SHELF.slice(0, 4).map((s) => s.id), ['today:0', 'today:1', 'today:2', 'today:3']); for (const id of ['firework', 'bubbles', 'balloon', 'badge']) assert.ok(S.SHELF.some((s) => s.id === id), id);
  assert.deepEqual([E.value('store:todayMul'), E.value('store:todayMax')], [2, 20]); assert.equal(E.shopOrePrice('ore_iron', 'store:todayMul') * 3, E.shopOrePrice('ore_iron') * 2, '평소 ×3, 오늘 ×2');
});

test('456 오늘의 물건 서버: 목록 · 사기(물건 앞) · 값 · 산 것 표시 · 하루 20개 · 같은 요청 한 번', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'store-today-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('오늘손님'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '오늘손님');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const door = T.facilityDoor('store'); await req('/api/plaza/state', a, { x: door.x, z: door.z, yaw: 0 }); assert.equal((await req('/api/island/store/enter', a, {})).status, 200);
  const list = (await req('/api/island/store', a)).data; const day = list.day; const want = S.todayOf(day);
  const m = list.goods.find((g) => g.id === 'today:0'); assert.equal(m.itemId, want[0].id); assert.equal(m.price, E.shopOrePrice(want[0].id, 'store:todayMul')); assert.deepEqual([m.left, m.max, m.look, m.fill], [20, 20, want[0].look, want[0].fill]);
  const u = list.goods.find((g) => g.id === 'today:3'); assert.equal(u.itemId, want[3].id); assert.equal(u.price, E.value(`good:${want[3].id}`));
  const buy = async (slot, qty, id = crypto.randomUUID()) => { const w = S.standFor(`today:${slot}`); await req('/api/plaza/state', a, { x: w.x, z: w.z, yaw: 0 }); return req('/api/island/store/buy', a, { itemId: `today:${slot}`, qty, requestId: id }); };
  const bal = async () => (await req('/api/points', a)).data.balance;
  { const w = S.standFor('today:3'); await req('/api/plaza/state', a, { x: w.x, z: w.z, yaw: 0 }); assert.equal((await req('/api/island/store/buy', a, { itemId: 'today:0', qty: 1, requestId: crypto.randomUUID() })).data.error, 'TOO_FAR', '그 물건 앞에서만'); }
  const b0 = await bal(); const id1 = crypto.randomUUID(); const r1 = await buy(0, 10, id1); assert.equal(r1.status, 200, JSON.stringify(r1.data)); assert.equal(b0 - await bal(), m.price * 10);
  const got = (r1.data.bag.items || []).filter((e) => e.itemId === want[0].id); assert.equal(got.reduce((n, e) => n + (e.qty || 1), 0), 10); assert.ok(got.every((e) => e.bought || e.meta?.bought), `산 것 표시 ${JSON.stringify(got)}`);
  assert.equal((await buy(0, 10, id1)).status, 200); assert.equal(b0 - await bal(), m.price * 10, '같은 요청은 한 번');
  assert.equal((await req('/api/island/store', a)).data.goods.find((g) => g.id === 'today:0').left, 10);
  assert.equal((await buy(0, 10)).status, 200); const over = await buy(0, 1); assert.equal(over.data.error, 'TODAY_MAX'); assert.equal((await req('/api/island/store', a)).data.goods.find((g) => g.id === 'today:0').left, 0);
  assert.equal((await buy(1, 5)).status, 200, '다른 물건은 따로 셈'); assert.equal((await buy(3, 1)).status, 200, '소모품');
  assert.equal((await buy(2, 3)).data.error, 'BAD_QTY');
});
