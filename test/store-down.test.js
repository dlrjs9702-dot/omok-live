'use strict';
// 7-3 (economy 4~7): what a player asked for while the store is down for a moment -- no lie told, nothing lost
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');
const Skins = require('../lib/skins');
const T = require('../public/plaza/island-terrain');

test('저장소가 잠깐 멈췄을 때: 사기는 500(400 아님), 스킨 선물은 다시 보낼 수 있음, 세금은 남은 계정도, 기부는 뒤에서 다시 넣음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'store-down-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const fail = (body) => req('/api/test/store/fail', null, body);
  const a = await server.enter(await server.issue('저장가')); const bKey = await server.issue('저장나'); const b = await server.enter(bKey);
  await req('/api/test/points-credit', a, { amount: 5_000_000 }); const balance = async () => (await req('/api/skins', a)).data.balance;

  // 스킨 선물 (before the island: no counter to stand at)
  const purse = await balance(); const hair = Skins.skinById('avatar_hair_1'); const gift = { skinId: hair.id, to: bKey.id, requestId: crypto.randomUUID() };
  await fail({ method: 'giftSkin' }); { const r = await req('/api/skins/gift', a, gift); assert.equal(r.status, 500, JSON.stringify(r.data)); }
  const sent = await req('/api/skins/gift', a, gift); assert.equal(sent.status, 200, JSON.stringify(sent.data)); assert.equal(sent.data.already, undefined);
  assert.ok((await req('/api/skins', b)).data.owned.includes(hair.id)); assert.equal(await balance(), purse - hair.price);
  { const next = Skins.skinById('avatar_hair_2'); const lost = { skinId: next.id, to: bKey.id, requestId: crypto.randomUUID() }; const had = await balance(); // (down for longer: the count not taken back either)
    await fail({ method: 'giftSkin' }); await fail({ method: 'questApply', skip: 1, key: 'skinGifts' }); assert.equal((await req('/api/skins/gift', a, lost)).status, 500);
    const again = await req('/api/skins/gift', a, lost); assert.deepEqual([again.status, again.data.error], [409, 'GIFT_NOT_SENT']); assert.equal(await balance(), had);
    const fresh = { ...lost, requestId: crypto.randomUUID() }; assert.equal((await req('/api/skins/gift', a, fresh)).status, 200); assert.equal((await req('/api/skins/gift', a, fresh)).data.already, true); assert.equal(await balance(), had - next.price); }

  // 사기
  await req('/api/plaza/state', a, { ...T.facilityDoor('store'), yaw: 0, moving: false }); assert.equal((await req('/api/island/store/enter', a, {})).status, 200);
  const buy = { itemId: 'ore_iron', qty: 1, requestId: crypto.randomUUID() }; const start = await balance();
  await fail({ method: 'islandBuy' }); assert.equal((await req('/api/island/store/ores', a, buy)).status, 500); assert.equal(await balance(), start);
  assert.equal((await req('/api/island/store/ores', a, buy)).status, 200); const paid = await balance(); assert.ok(paid < start);
  await req('/api/island/store/ores', a, buy); assert.equal(await balance(), paid, '같은 번호는 한 번만');

  // 주민세: the second account's fails -- the same day's next run takes it
  for (const who of [a, b]) await req('/api/test/visit', who, {});
  const bills = async () => (await Promise.all([a, b].map(async (who) => (await req('/api/island/tax', who)).data.bills.length))).sort().join();
  await fail({ method: 'taxCollect', skip: 1 }); await req('/api/test/tax', null, {}); assert.equal(await bills(), '0,1');
  await req('/api/test/tax', null, {}); assert.equal(await bills(), '1,1');
  await req('/api/test/tax', null, {}); assert.equal(await bills(), '1,1', '하루 한 번');

  // 기부
  const sum = async () => { const s = (await req('/api/test/projects', a, {})).data.state; return s.raised + s.saved; }; const had = await sum();
  await req('/api/test/points-credit', b, { amount: 5_000_000 }); await req('/api/plaza/state', b, { ...T.facilityDoor('donate'), yaw: 0, moving: false });
  await fail({ method: 'setWorldValue', key: 'projects' });
  const give = await req('/api/donation', b, { amount: 1000, requestId: crypto.randomUUID() }); assert.equal(give.status, 200, JSON.stringify(give.data));
  for (let i = 0; i < 40 && await sum() !== had + 1000; i += 1) await new Promise((ok) => setTimeout(ok, 250));
  assert.equal(await sum(), had + 1000);
});
