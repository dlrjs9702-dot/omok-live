'use strict';
// 1.10.461 Codex 441~451 검토 고침 (결정 166 A): the paths whose money or things could be lost, each against both stores (JSON, PostgreSQL)
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { boot } = require('../test-support/test-server');
const { testDatabase } = require('../test-support/pg-database');
const { JsonPointStore, PostgresPointStore } = require('../lib/point-store');
const T = require('../public/plaza/island-terrain');

const count = (bag, id) => (bag?.items || []).filter((e) => e.itemId === id).reduce((n, e) => n + (e.qty || 1), 0);

async function homeOwner(server, label, lot) {
  const { req } = server; const issued = (await req('/api/admin/keys', server.admin, { label })).data; /* (PostgreSQL: `key` null there -- the file's token) */
  const a = await server.enter({ id: issued.key?.id ?? null, key: issued.html.match(/name="token" value="([^"]+)"/)[1] });
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === label);
  if (key) await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() }); /* (PostgreSQL: not listed -- its first grant buys the house) */
  const door = T.facilityDoor('townhall'); await req('/api/plaza/state', a, { x: door.x, z: door.z, yaw: 0, moving: false });
  assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200);
  assert.equal((await req('/api/home/apply', a, { lot, roof: 'red' })).status, 200);
  return a;
}

// P1-1: the dye taken, then the house's save fails -- the work kept with the dye is put on at the next request (the same id or a new one),
// the dye taken once. P1-8: a request id stays done past 50 newer ones
async function paintFlow(server) {
  const { req } = server; const a = await homeOwner(server, '칠하기', 'lot3');
  const mine = async () => (await req('/api/home', a)).data.lots.find((l) => l.mine);
  const bag = async () => (await req('/api/island/bag', a)).data;
  assert.equal((await req('/api/test/island/give', a, { itemId: 'seed_flower_pink', qty: 12 })).status, 200);
  assert.equal((await req('/api/test/store/fail', a, { method: 'setWorldValue' })).status, 200);
  const id1 = crypto.randomUUID(); const lost = await req('/api/home/exterior', a, { requestId: id1, wall: 'pink' });
  assert.notEqual(lost.status, 200, 'the house save failed');
  assert.equal(count(await bag(), 'seed_flower_pink'), 2, 'the dye taken'); assert.equal((await mine()).ext.work, null, 'no work on the house yet');
  const busy = await req('/api/home/exterior', a, { requestId: crypto.randomUUID(), roof: 'blue' });
  assert.equal(busy.data.error, 'PAINTING', 'a new request: the paid work put on first'); assert.deepEqual((await mine()).ext.work.next, { wall: 'pink' });
  const again = await req('/api/home/exterior', a, { requestId: id1, wall: 'pink' }); assert.equal(again.status, 200, 'the same request: done, no second take');
  assert.equal(count(await bag(), 'seed_flower_pink'), 2);
  await req('/api/test/home/paint-done', a, {}); assert.equal((await mine()).ext.wall, 'pink');
  // the same request after its work finished: never twice
  const after = await req('/api/home/exterior', a, { requestId: id1, wall: 'cream' }); assert.equal(after.data.error, 'DONE'); assert.equal((await mine()).ext.work, null);
  // P1-8: 51 newer works, then the first id again -- still done
  const roofs = ['blue', 'red'];
  for (let k = 0; k < 51; k += 1) { const r = await req('/api/home/exterior', a, { requestId: crypto.randomUUID(), roof: roofs[k % 2] }); assert.equal(r.status, 200, JSON.stringify(r.data)); await req('/api/test/home/paint-done', a, {}); }
  assert.equal((await req('/api/home/exterior', a, { requestId: id1, wall: 'cream' })).data.error, 'DONE', 'an old request id still done');
}

test('461 P1-1 · P1-8 칠하기: 집 저장 실패 뒤 한 번만 · 51번 뒤에도 같은 요청은 끝난 것 (JSON)', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'c461-')); rmAtExit(dir);
  await paintFlow(await boot(t, dir));
});

// (the server on PostgreSQL is not bootable in tests -- the store's own step, both stores: the dye taken and the work kept together, or neither)
async function paintStep(store) {
  const U = 'guest:00000000-0000-4000-8000-000000000461'; await store.islandGive({ userId: U, claimId: 'give-pink-461', itemId: 'seed_flower_pink', qty: 12, quiet: true });
  const step = (id, fail) => store.questApply(U, 'homeext', (d) => (fail ? { error: 'MISSING' } : { doc: { ...d, done: { ...(d.done || {}), [id]: 1 }, pending: { id, next: { wall: 'pink' }, size: 'small' } }, take: [{ itemId: 'seed_flower_pink', qty: 10 }] }));
  const out = await step('req-461-a', false); assert.ok(out?.doc);
  const doc = (await store.questDoc(U, 'homeext')).doc; assert.deepEqual(doc.pending, { id: 'req-461-a', next: { wall: 'pink' }, size: 'small' }); assert.equal(doc.done['req-461-a'], 1);
  assert.equal(count(await store.islandBag(U), 'seed_flower_pink'), 2, 'taken in the same step');
  assert.equal((await step('req-461-b', true))?.error, 'MISSING'); assert.equal((await store.questDoc(U, 'homeext')).doc.pending.id, 'req-461-a', 'a refused step changes nothing');
  assert.equal(count(await store.islandBag(U), 'seed_flower_pink'), 2);
}

test('461 P1-1 칠하기 한 걸음: JSON · PostgreSQL 같은 동작', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'c461s-')); rmAtExit(dir);
  const json = new JsonPointStore(path.join(dir, 'points.json'), { initialGrant: 100000 }); await json.init(); await paintStep(json);
  const database = await testDatabase(); t.after(() => database.stop());
  const pg = new PostgresPointStore(database.url, { initialGrant: 100000 }); t.after(() => pg.pool.end()); await pg.init(); await paintStep(pg);
});
