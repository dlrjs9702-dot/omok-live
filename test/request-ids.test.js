'use strict';
// 1.10.626 요청 번호: a request's id is its own account's -- the same id from two accounts is two requests, asked again it is done once and answered as
// done, asked again for another thing it is refused; the server's own ids are where no page can write; what was kept before still counts, for its own
const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { JsonPointStore, PostgresPointStore, ownUse } = require('../lib/point-store');
const { testDatabase } = require('../test-support/pg-database');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot } = require('../test-support/test-server');

const A = 'guest:00000000-0000-4000-8000-0000000062a1'; const B = 'guest:00000000-0000-4000-8000-0000000062b2'; const C = 'guest:00000000-0000-4000-8000-0000000062c3';
const used = (r) => assert.deepEqual([r.applied, r.reason], [false, 'used']);

async function sameIds(store) {
  let n = 0; const give = async (userId, itemId, qty = 1) => assert.equal((await store.islandGive({ userId, claimId: `ids-give-${String(n += 1).padStart(4, '0')}`, itemId, qty, quiet: true })).applied, true);
  const has = async (userId, itemId) => (await store.islandBag(userId)).items.filter((e) => e.itemId === itemId).reduce((k, e) => k + e.qty, 0);
  const money = async (userId) => (await store.getAccount(userId)).balance;
  for (const u of [A, B, C]) await store.ensureAccount(u);
  for (const u of [A, B]) { await give(u, 'milk', 5); await give(u, 'bread', 5); await give(u, 'gift_wrap', 4); await give(u, 'weed', 4); await give(u, 'fish_carp', 1); }

  // a use: each account's own, once; another thing by the same id -- refused
  const id = 'same-id-0001'; const use = (userId, itemId, more = { requestId: id }) => store.islandUse({ userId, itemId, ...more });
  const two = await Promise.all([use(A, 'milk'), use(A, 'milk'), use(B, 'milk')]); assert.equal(two.filter((r) => r.applied).length, 2); assert.equal(two[2].applied, true); assert.deepEqual([await has(A, 'milk'), await has(B, 'milk')], [4, 4]);
  { const r = await use(A, 'milk'); assert.equal(r.applied, false); assert.equal(r.reason, undefined); assert.equal(r.itemId, 'milk'); }
  used(await use(A, 'bread')); assert.deepEqual([await has(A, 'milk'), await has(A, 'bread')], [4, 5]);

  // the server's own ids: one a page sent with the same words is another; a page cannot write one
  assert.equal((await use(A, 'milk', { requestId: 'errand-ids-0001' })).applied, true); assert.equal(await ownUse(store, A, 'errand-ids-0001'), null);
  assert.equal((await use(A, 'bread', { own: 'errand-ids-0001' })).applied, true); assert.equal(await has(A, 'bread'), 4); assert.equal((await ownUse(store, A, 'errand-ids-0001')).itemId, 'bread'); assert.equal(await ownUse(store, B, 'errand-ids-0001'), null);
  { const r = await use(A, 'milk', { own: 'errand-ids-0001' }); assert.deepEqual([r.applied, r.itemId], [false, 'bread'], '앞서 나간 물건을 알려 줌'); }
  for (const bad of ['own:errand-ids-0001', `${A}:own:errand-ids-0001`, 'short', 'x'.repeat(65), null]) await assert.rejects(use(A, 'milk', { requestId: bad }), TypeError);

  // kept before (no account in the key): done for its own account, for its own thing; nothing to the others
  const old = (key, result) => store.markSettlement(key, 'island', result);
  await old('island_use:same-id-old1', { kind: 'island_use', at: new Date().toISOString(), userId: A, itemId: 'milk', bought: false }); const before = await has(A, 'milk');
  { const r = await use(A, 'milk', { requestId: 'same-id-old1' }); assert.equal(r.applied, false); assert.equal(r.reason, undefined); } used(await use(A, 'bread', { requestId: 'same-id-old1' })); assert.equal(await has(A, 'milk'), before);
  assert.equal((await use(B, 'milk', { requestId: 'same-id-old1' })).applied, true);
  assert.equal((await ownUse(store, A, 'same-id-old1')).itemId, 'milk'); assert.equal(await ownUse(store, B, 'same-id-old1'), null);

  // a gift: the other's bag once; the same id to another person or by another account
  const gift = (userId, to, itemId, more = {}) => store.islandGift({ userId, to, itemId, requestId: id, ...more });
  assert.equal((await gift(A, C, 'milk')).applied, true); { const r = await gift(A, C, 'milk'); assert.equal(r.applied, false); assert.equal(r.reason, undefined); } assert.equal(await has(C, 'milk'), 1);
  used(await gift(A, B, 'milk')); used(await gift(A, C, 'bread')); assert.equal((await gift(B, C, 'milk')).applied, true); assert.equal(await has(C, 'milk'), 2);
  assert.equal((await gift(A, C, 'milk', { mail: true })).applied, true, '손에 준 것과 편지 소포는 따로'); assert.equal(await has(C, 'milk'), 3); assert.equal(await has(A, 'gift_wrap'), 2);
  for (const e of (await store.islandBag(C)).items) assert.ok(!JSON.stringify(e).includes(A) && !JSON.stringify(e).includes(id), '준 사람의 계정과 번호는 받은 가방에 없음');

  // points: a gift to the island, a look, a sale
  const give2 = (userId, amount) => store.donate({ userId, requestId: id, amount, name: '이름' }, Date.now()); const m = [await money(A), await money(B)];
  assert.equal((await give2(A, 1000)).applied, true); assert.equal((await give2(A, 1000)).applied, false); used(await give2(A, 2000)); assert.equal((await give2(B, 2000)).applied, true); assert.deepEqual([await money(A), await money(B)], [m[0] - 1000, m[1] - 2000]);
  const look = (userId, value) => store.chargeLook({ userId, requestId: id, kind: 'surgery', slot: 'face_eyes', value, price: 5000, title: '눈' });
  assert.equal((await look(A, 'eyes_heart')).applied, true); assert.equal((await look(A, 'eyes_heart')).applied, false); used(await look(A, 'eyes_star')); assert.equal((await look(B, 'eyes_star')).applied, true); assert.deepEqual([await money(A), await money(B)], [m[0] - 6000, m[1] - 7000]);
  const sell = (userId, place = 'office') => store.islandSell({ userId, requestId: id, place }, Date.now());
  const sold = await sell(A); assert.equal(sold.applied, true); assert.ok(sold.paid > 0); { const r = await sell(A); assert.deepEqual([r.applied, r.paid], [false, sold.paid]); } used(await sell(A, 'merchant')); { const r = await sell(B); assert.deepEqual([r.applied, r.paid], [true, sold.paid]); } assert.equal(await money(A), m[0] - 6000 + sold.paid);

  // thrown away: each its own
  const entry = async (userId) => (await store.islandBag(userId)).items.find((e) => e.itemId === 'bread').entryId; const toss = async (userId) => store.islandDiscard({ userId, requestId: id, entryId: await entry(userId), qty: 1, now: Date.now() });
  const bread = [await has(A, 'bread'), await has(B, 'bread')]; assert.equal((await toss(A)).applied, true); assert.equal((await toss(A)).applied, false); assert.equal((await toss(B)).applied, true); assert.deepEqual([await has(A, 'bread'), await has(B, 'bread')], [bread[0] - 1, bread[1] - 1]);
}

test('요청 번호: 계정마다 따로 · 다시 보내면 한 번만 · 다른 물건이면 거절 · 서버 번호는 따로 · 옛 기록은 제 계정 것만 (JSON · PostgreSQL)', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'request-ids-')); rmAtExit(dir);
  const json = new JsonPointStore(path.join(dir, 'points.json'), { initialGrant: 1_000_000 }); await json.init(); await sameIds(json);
  const database = await testDatabase(); t.after(() => database.stop());
  const pg = new PostgresPointStore(database.url, { initialGrant: 1_000_000 }); t.after(() => pg.pool.end()); await pg.init(); await sameIds(pg);
});

test('요청 번호(서버): 같은 요청을 다시 보내면 효과는 다시 안 나고, 남의 번호로는 남의 결과가 안 나옴', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'request-ids-server-')); rmAtExit(dir);
  const server = await boot(t, dir, { TEST_SERVER_CLOCK: '1' }); const { req } = server; const key = await server.issue('폭죽하나'); const a = await server.enter(key); const b = await server.enter(await server.issue('폭죽둘'));
  const spot = require('../public/plaza/island-terrain').facilityDoor('townhall'); const stand = (who, more = {}) => req('/api/plaza/state', who, { x: spot.x, z: spot.z, yaw: 0, moving: false, ...more });
  for (const who of [a, b]) { await req('/api/test/points-credit', who, { amount: 100000 }); await req('/api/test/island/give', who, { itemId: 'firework', qty: 2 }); await req('/api/test/island/give', who, { itemId: 'balloon', qty: 1 }); await stand(who); }
  const seen = async () => (await req('/api/test/plaza-snapshot', b)).data.players.find((p) => p.name === '폭죽하나')?.act; const left = async (who) => (await req('/api/island/bag', who)).data.items.find((e) => e.itemId === 'firework')?.qty || 0;
  const use = (who, itemId = 'firework') => req('/api/island/goods/use', who, { itemId, requestId: 'show-same-0001' });
  const first = await use(a); assert.equal(first.status, 200, JSON.stringify(first.data)); await stand(a, { act: 'show:firework', actN: 1 }); assert.equal(await seen(), 'show:firework');
  const again = await use(a); assert.equal(again.status, 200); assert.equal(await left(a), 1, '한 번만 씀'); assert.deepEqual([(await use(a, 'balloon')).status, (await use(a, 'balloon')).data.error], [409, 'ALREADY_DONE']);
  assert.equal((await use(b)).status, 200); assert.equal(await left(b), 1, '다른 사람은 제 것을 씀');
  // the show over (another entry): the same request again shows nothing
  await stand(a, { act: null }); await server.release(a); const later = await server.enter(key); await stand(later); assert.equal((await use(later)).status, 200); await stand(later, { act: 'show:firework', actN: 2 }); assert.notEqual(await seen(), 'show:firework'); assert.equal(await left(later), 1);
  // points: another's id with one's own amount
  const box = require('../public/plaza/island-terrain').facilityDoor('donate'); for (const who of [later, b]) await req('/api/plaza/state', who, { x: box.x, z: box.z, yaw: 0, moving: false });
  const give = (who, amount) => req('/api/donation', who, { requestId: 'give-same-0001', amount }); const one = await give(later, 1000); assert.equal(one.status, 200, JSON.stringify(one.data));
  const two = await give(b, 300); assert.equal(two.status, 200); assert.equal(two.data.amount, 300); assert.equal((await give(b, 500)).data.error, 'ALREADY_DONE');
});
