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

// P1-5: a stop between the bag and the tank, the page opened again (its request id gone) -- the house's door puts the fish in that tank; a
// tank gone by then -- the fish back to the bag; a new put never takes a second fish for the first
test('461 P1-5 수조: 멈춘 넣기는 다시 열어도 문에서 마무리 · 수조가 없으면 가방으로', async (t) => {
  const fsSync = require('node:fs'); const H = require('../public/plaza/island-home');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'c461tank-')); rmAtExit(dir);
  let server = await boot(t, dir); const key = await server.issue('수조461'); let a = await server.enter(key); let req = server.req;
  await req('/api/test/points-credit', a, { amount: 200000 });
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false });
  const door = T.facilityDoor('townhall'); await stand(door.x, door.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200);
  const lot = H.LOTS[6]; assert.equal((await req('/api/home/apply', a, { lot: lot.id, roof: 'blue' })).status, 200);
  const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(ex.x, ex.z); await req('/api/island/townhall/leave', a, {});
  const [tank] = (await req('/api/test/home/furniture', a, { ids: ['fish_tank__oak'] })).data.pieces;
  await req('/api/test/island/give', a, { itemId: 'fish_goby', qty: 2, meta: { size: 22 } });
  const d = H.doorOf(lot, 1); await stand(d.x, d.z); assert.equal((await req('/api/home/enter', a, { lot: lot.id })).status, 200);
  assert.equal((await req('/api/home/place', a, { uid: tank.uid, x: 2, z: 2, rot: 0 })).status, 200);
  const stop = async (rid, tankUid) => {
    await server.stop();
    const pFile = path.join(dir, 'points.json'); const raw = JSON.parse(fsSync.readFileSync(pFile, 'utf8'));
    const account = Object.keys(raw.accounts).find((k) => k.startsWith('guest:')); const bag = raw.island.bags[account]; const k = bag.findIndex((e) => e.itemId === 'fish_goby'); if ((bag[k].qty || 1) > 1) bag[k].qty -= 1; else bag.splice(k, 1);
    raw.settlements[`island_use:${'hometank-' + rid}`] = { kind: 'island_use', at: new Date().toISOString(), userId: account, itemId: 'fish_goby', bought: false, size: 22 };
    raw.quests ||= {}; raw.quests[`${account}|hometank`] = { pending: { id: rid, tank: tankUid, itemId: 'fish_goby' } };
    fsSync.writeFileSync(pFile, JSON.stringify(raw));
    server = await boot(t, dir); req = server.req; a = await server.enter(key);
    await req('/api/plaza/state', a, { x: d.x, z: d.z, yaw: 0, moving: false });
  };
  const goby = async () => count((await req('/api/island/bag', a)).data, 'fish_goby');
  await stop('c461-tank-0001', tank.uid);
  assert.equal(await goby(), 1, '가방에서 한 마리 빠진 채');
  const inside = await req('/api/home/enter', a, { lot: lot.id }); assert.equal(inside.status, 200);
  const home = (await req('/api/home/inside', a)).data.home; assert.equal(home.tanks[tank.uid].length, 1, '문에서 수조에 넣음'); assert.equal(home.tanks[tank.uid][0].size, 22);
  assert.equal(await goby(), 1, '두 번째 물고기는 안 빠짐');
  // a tank no longer there: back to the bag
  await stop('c461-tank-0002', 'no-such-tank');
  assert.equal(await goby(), 0);
  assert.equal((await req('/api/home/enter', a, { lot: lot.id })).status, 200);
  assert.equal(await goby(), 1, '수조가 없으면 가방으로');
  await req('/api/home/enter', a, { lot: lot.id }); assert.equal(await goby(), 1, '다시 들어가도 한 번만');
  // a full fish tab: the put stays pending (never lost), the door finishes it once there is room
  await stop('c461-tank-0003', 'no-such-tank');
  for (let k = 0; k < 20; k += 1) if ((await req('/api/test/island/give', a, { itemId: 'fish_goby', qty: 1, meta: { size: 30 + k } })).data.reason === 'full') break;
  const n = await goby();
  assert.equal((await req('/api/home/enter', a, { lot: lot.id })).status, 200); assert.equal(await goby(), n, '가방 가득이면 그대로 기다림');
  /* (475 Codex 461-470 a-1: another put meanwhile -- refused, the waiting one's record kept) */
  { const r = await req('/api/home/tank', a, { tank: tank.uid, put: 'fish_goby', requestId: 'c475-tank-other1' }); assert.equal(r.data.error, 'BAG_FULL', JSON.stringify(r.data)); assert.equal(await goby(), n, '새 물고기도 안 빠짐'); }
  const one = (await req('/api/island/bag', a)).data.items.find((e) => e.itemId === 'fish_goby');
  assert.equal((await req('/api/island/bag/discard', a, { requestId: 'c461-tank-disc1', entryId: one.entryId, qty: 1 })).status, 200);
  await req('/api/home/enter', a, { lot: lot.id }); assert.equal(await goby(), n, '빈칸이 생기면 문에서 돌려받음');
});

// P1-6: a paid ticket whose first try failed, ridden 20 minutes later on the same id -- once; a ride the server stopped in the middle of rides
// again on the same id (the fare not again), and not after it ended
test('461 P1-6 택시: 안 탄 표는 10분 뒤에도 같은 요청으로 · 멈춘 승차는 다시 · 끝난 표는 안 됨', async (t) => {
  const fsSync = require('node:fs'); const X = require('../public/plaza/island-taxi');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'c461taxi-')); rmAtExit(dir);
  let server = await boot(t, dir); const key = await server.issue('택시461'); let a = await server.enter(key); let req = server.req;
  await req('/api/test/points-credit', a, { amount: 100000 });
  const P = X.stopOf('plaza'); const here = () => req('/api/plaza/state', a, { x: P.out.x, z: P.out.z, yaw: 0, moving: false }); await here();
  const balance = async () => (await req('/api/points', a)).data.balance; const before = await balance();
  const fare = (await req('/api/island/taxi?from=plaza', a)).data.dests.find((d) => d.id === 'isle').fare;
  const body = { from: 'plaza', to: 'isle', pay: 'fare', requestId: 'c461-taxi-00000001' };
  await req('/api/test/store/fail', null, { method: 'useTaxiTicket' });
  assert.equal((await req('/api/island/taxi', a, body)).data.error, 'TAXI_RETRY');
  const edit = async (fn) => {
    await server.stop(); const pFile = path.join(dir, 'points.json'); const raw = JSON.parse(fsSync.readFileSync(pFile, 'utf8')); fn(raw); fsSync.writeFileSync(pFile, JSON.stringify(raw));
    server = await boot(t, dir); req = server.req; a = await server.enter(key); await here();
  };
  const claimOf = (raw) => Object.keys(raw.settlements).find((k) => k.startsWith('taxi:') && k.endsWith(':c461-taxi-00000001'));
  await edit((raw) => { raw.settlements[claimOf(raw)].at = new Date(Date.now() - 20 * 60000).toISOString(); });
  const late = await req('/api/island/taxi', a, body); assert.equal(late.status, 200, JSON.stringify(late.data));
  assert.equal(before - await balance(), fare, '20분 뒤에도 타고 요금은 한 번');
  assert.doesNotMatch(JSON.stringify(late.data), /guest:/, '승차 정보에 계정 없음');
  await edit(() => {}); /* (the server stopped mid-ride: the ride in memory gone) */
  const again = await req('/api/island/taxi', a, body); assert.equal(again.status, 200, JSON.stringify(again.data)); assert.equal(before - await balance(), fare, '다시 타도 요금은 그대로');
  await edit((raw) => { const c = claimOf(raw); raw.settlements[`taxi_done:${c}`] = { kind: 'taxi_done', claim: c, at: new Date().toISOString() }; });
  assert.equal((await req('/api/island/taxi', a, body)).data.error, 'TAXI_PRICE', '끝난 승차의 표는 다시 안 됨');
});

// P1-7: a full fish section (10 places) holding two old two-fish lots; one fish thrown from each (no place freed), both undone in time -- both fit,
// each back into its own lot (12 fish in 10 places); JSON and PostgreSQL
test('461 P1-7 옛 두 마리 묶음: 가득 찬 물고기 칸에서 둘 다 버렸다 되돌려도 둘 다 제 묶음으로', async (t) => {
  const W = 'guest:00000000-0000-4000-8000-000000004617';
  const old = [...Array.from({ length: 8 }, (_, k) => ({ entryId: `fish_carp:old-${k}`, itemId: 'fish_carp', qty: 1, meta: { sizes: [30 + k] } })),
    { entryId: 'fish_carp:lot-a', itemId: 'fish_carp', qty: 2, meta: { sizes: [50, 51] } }, { entryId: 'fish_carp:lot-b', itemId: 'fish_carp', qty: 2, meta: { sizes: [60, 61] } }];
  const check = async (store, tag) => {
    const t0 = Date.now(); const fishIn = (bag) => (bag.items || bag).filter((e) => e.itemId === 'fish_carp');
    const a = await store.islandDiscard({ userId: W, requestId: `c461-${tag}-da-0001`, entryId: 'fish_carp:lot-a', qty: 1, now: t0 });
    const b = await store.islandDiscard({ userId: W, requestId: `c461-${tag}-db-0001`, entryId: 'fish_carp:lot-b', qty: 1, now: t0 + 100 });
    assert.equal(a.applied && b.applied, true, tag);
    const ua = await store.islandDiscardUndo({ userId: W, undo: a.undo, now: t0 + 1000 }); assert.equal(ua.applied, true, `${tag}: 첫째`);
    const ub = await store.islandDiscardUndo({ userId: W, undo: b.undo, now: t0 + 1500 }); assert.equal(ub.applied, true, `${tag}: 둘째도`);
    const fish = fishIn(await store.islandBag(W)); assert.equal(fish.length, 10, `${tag}: 칸은 10 그대로`); assert.equal(fish.reduce((n, e) => n + e.qty, 0), 12);
    assert.deepEqual(fish.find((e) => e.entryId === 'fish_carp:lot-a').sizes.slice().sort(), [50, 51]);
  };
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'c461lot-')); rmAtExit(dir); const file = path.join(dir, 'points.json');
  const json0 = new JsonPointStore(file, { initialGrant: 0 }); await json0.init(); await json0.islandGive({ userId: W, claimId: 'c461-seed-0001', itemId: 'herb', qty: 1, quiet: true });
  const raw = JSON.parse(require('node:fs').readFileSync(file, 'utf8')); raw.island.bags[W] = old; require('node:fs').writeFileSync(file, JSON.stringify(raw));
  const json = new JsonPointStore(file, { initialGrant: 0 }); await json.init(); await check(json, 'json');
  const database = await testDatabase(); t.after(() => database.stop());
  const pg = new PostgresPointStore(database.url, { initialGrant: 0 }); t.after(() => pg.pool.end()); await pg.init();
  await pg.islandGive({ userId: W, claimId: 'c461-seed-0002', itemId: 'herb', qty: 1, quiet: true });
  await pg.pool.query('DELETE FROM island_bags WHERE user_id = $1', [W]);
  for (const e of old) await pg.pool.query('INSERT INTO island_bags (user_id, entry_id, item_id, qty, meta) VALUES ($1, $2, $3, $4, $5::jsonb)', [W, e.entryId, e.itemId, e.qty, JSON.stringify(e.meta)]);
  await check(pg, 'pg');
});

// P2 (screen and AI): each fix where it lives -- the house let go of on a new swatch (#605), the band's picks after the work (#605), the dress
// compare by what is chosen (#606), the old roof refused while working, the dye counted as the server does, the saved turn of trees · bushes · rocks,
// a failed layout read tried again, boarding by nearDock, the layout tool's pick at a move's new place, an AI tie never a cut-off bound
test('461 P2 소스: 화면 · AI 고침 자리', () => {
  const read = (f) => require('node:fs').readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
  const scene = read('public/plaza/plaza-scene.js'); const app = read('public/app.js'); const server = read('server.js'); const island = read('public/plaza/island.js'); const orbit = read('lib/games/orbit4.js');
  assert.match(scene, /was\.root\.traverse\(\(o\) => holders\.push\(o\)\); for \(const o of holders\) assets\.detach\(o\); disposeOwn\(was\.root\);/, 'P2-9');
  assert.match(app, /if \(o\.wasWork\) \{ o\.wasWork = false; o\.pick = \{ \.\.\.cur \};/, 'P2-10');
  assert.match(app, /room\.want = differs \? key : null;[\s\S]{0,1500}if \(room\.want === key\) show\(room\.ready\)/, 'P2-11');
  assert.match(server, /body\.roof != null && body\.roof !== h\.roof && h\.ext\?\.work\) return sendError\(res, 409, 'PAINTING'/, 'P2-12');
  assert.match(app, /const used = new Map\(\); const have = \(id\) => held\(o\.items, id\) - \(used\.get\(id\) \|\| 0\);/, 'P2-13');
  assert.equal((island.match(/t\.yaw \?\? hash\(t\.hx \?\? t\.x, t\.hz \?\? t\.z, 3\) \* TAU/g) || []).length, 2, 'P2-14 trees'); assert.equal((island.match(/r\.yaw \?\? r\.r\)/g) || []).length, 2, 'P2-14 rocks');
  assert.equal((island.match(/b\.yaw \?\? hash\(b\.hx \?\? b\.x, b\.hz \?\? b\.z, 8\) \* TAU/g) || []).length, 2, 'P2-14 bushes');
  assert.match(app, /const layoutToday = layoutOnce\(\)\.catch\(/, 'P2-15'); assert.match(app, /if \(!r\.ok\) throw new Error\(`layout \$\{r\.status\}`\)/);
  assert.match(scene, /if \(!BT\.nearDock\(b\.at, s\.x, s\.z\)\) return false;/, 'P2-16'); assert.doesNotMatch(scene, /Math\.hypot\(e\.x - s\.x, e\.z - s\.z\) > 16/);
  assert.match(app, /if \(t\?\.removes\.has\(k\)\) continue; const m = t\?\.moves\.get\(k\);/, 'P2-17');
  assert.match(orbit, /if \(e == null && d > 1 && v === a && Number\.isFinite\(a\)\) v = -aiNega\(k\.s, op, d - 1, -Infinity, Infinity, until\);/, 'P2-18');
});

// P3-19: the perf line keeps a missing number as null and a place not reached as fail; P3-20: an empty layout saved is applied at the next start
test('461 P3-19 · P3-20 성능 줄 null · fail, 빈 배치도 반영 rev', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'c461p3-')); rmAtExit(dir);
  let server = await boot(t, dir); let { req } = server;
  assert.equal((await req('/api/admin/perf', server.admin, { phone: true, gpu: 'x', rows: [{ place: 'plaza', tier: 1, see: true, fps: null, p50: null, p95: 30 }, { place: 'stop', tier: 1, see: true, fail: true }] })).status, 200);
  let line = ''; for (let k = 0; k < 20 && !line; k += 1) { line = server.logs().split('\n').find((l) => l.startsWith('[perf]')) || ''; if (!line) await new Promise((ok) => { setTimeout(ok, 100); }); }
  const rows = JSON.parse(line.slice(7)).rows; assert.equal(rows[0].fps, null); assert.equal(rows[0].p50, null); assert.equal(rows[0].p95, 30); assert.equal(rows[1].fail, true);
  assert.equal((await req('/api/admin/layout', server.admin, { rev: 0, moves: [], removes: [] })).status, 200);
  await server.stop(); server = await boot(t, dir); req = server.req;
  const d = (await req('/api/admin/layout', server.admin)).data; assert.equal(d.saved.rev, 1); assert.equal(d.applied.rev, 1, '빈 배치도 반영');
});