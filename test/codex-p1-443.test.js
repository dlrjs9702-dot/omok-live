'use strict';
// 1.10.443 Codex 433~440 검토 P1 (gamecenter-notes docs/codex-review-433-440.md, 결정 104 A): the paths 433 · 434 mended, tried again where they broke --
// #1 택시: the ticket's store failing once is a retry with the same id (one fare)  #2 수조: a put whose bag was taken but tank never saved, put however late
// #3 수조: the done mark this account's, a retry's kind the first one's  #5 호랑이: done ids kept 48 h, a failed pending removal tried again
// #7 통: a page without `to` told to reload, nothing paid
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const T = require('../public/plaza/island-terrain');
const H = require('../public/plaza/island-home');
const X = require('../public/plaza/island-taxi');
const { boot } = require('../test-support/test-server');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const total = (bag, itemId) => bag.items.filter((e) => e.itemId === itemId).reduce((n, e) => n + e.qty, 0);

test('443 #1 택시: 승차권 저장이 한 번 실패하면 503 TAXI_RETRY, 같은 요청 ID로 다시 타면 요금은 한 번', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codex443-taxi-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('택시손님'));
  await req('/api/test/points-credit', a, { amount: 100000 }); const balance = async () => (await req('/api/points', a)).data.balance;
  const P = X.stopOf('plaza'); await req('/api/plaza/state', a, { x: P.out.x, z: P.out.z, yaw: 0, moving: false });
  const before = await balance(); const body = { from: 'plaza', to: 'isle', pay: 'fare', requestId: 'c443-taxi-00000001' };
  await req('/api/test/store/fail', null, { method: 'useTaxiTicket' });
  const first = await req('/api/island/taxi', a, body); assert.deepEqual([first.status, first.data.error], [503, 'TAXI_RETRY'], JSON.stringify(first.data));
  const again = await req('/api/island/taxi', a, body); assert.equal(again.status, 200, JSON.stringify(again.data));
  /* (461 Codex: the ride's own fare from the stop's list -- the retry answers 0 (paid by the first), so never the total against itself) */
  const fare = (await req('/api/island/taxi?from=plaza', a)).data.dests.find((d) => d.id === 'isle').fare; assert.ok(fare > 0);
  assert.equal(before - await balance(), fare, '한 번만 빠짐');
  const app = read('public/app.js'); assert.match(app, /if \(error\?\.status && error\?\.data\?\.error !== 'TAXI_RETRY'\) taxiPending\.delete\(key\)/, '화면은 TAXI_RETRY에서 요청 ID 유지');
});

test('443 #2 · #3 수조: 가방에서만 빠지고 멈춘 넣기는 늦게라도 넣음, 다시 보낼 때 어종이 다르면 거절, 완료 표시는 계정별', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codex443-tank-')); rmAtExit(dir);
  let server = await boot(t, dir); const key = await server.issue('수조손님'); let a = await server.enter(key); let req = server.req;
  await req('/api/test/points-credit', a, { amount: 200000 });
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false });
  const door = T.facilityDoor('townhall'); await stand(door.x, door.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200);
  const lot = H.LOTS[6]; assert.equal((await req('/api/home/apply', a, { lot: lot.id, roof: 'blue' })).status, 200);
  const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(ex.x, ex.z); await req('/api/island/townhall/leave', a, {});
  const [tank] = (await req('/api/test/home/furniture', a, { ids: ['fish_tank__oak'] })).data.pieces;
  await req('/api/test/island/give', a, { itemId: 'fish_goby', qty: 2, meta: { size: 22 } });
  const d = H.doorOf(lot, 1); await stand(d.x, d.z); assert.equal((await req('/api/home/enter', a, { lot: lot.id })).status, 200);
  assert.equal((await req('/api/home/place', a, { uid: tank.uid, x: 2, z: 2, rot: 0 })).status, 200);
  await server.stop();
  // a stop between the bag and the tank, 20 minutes ago: one goby out of the bag, its use claim kept, no fish in the tank
  const pFile = path.join(dir, 'points.json'); const raw = JSON.parse(fs.readFileSync(pFile, 'utf8'));
  const account = Object.keys(raw.accounts).find((k) => k.startsWith('guest:')); const bag = raw.island.bags[account]; const g = bag.find((e) => e.itemId === 'fish_goby'); g.qty -= 1;
  const at = new Date(Date.now() - 20 * 60000).toISOString(); raw.settlements['island_use:hometank-c443-tank-0001'] ={ kind: 'island_use', at, userId: account, itemId: 'fish_goby', bought: false };
  fs.writeFileSync(pFile, JSON.stringify(raw));
  server = await boot(t, dir); req = server.req; a = await server.enter(key);
  await req('/api/plaza/state', a, { x: d.x, z: d.z, yaw: 0, moving: false }); assert.equal((await req('/api/home/enter', a, { lot: lot.id })).status, 200);
  const wrong = await req('/api/home/tank', a, { tank: tank.uid, put: 'fish_anchovy', requestId: 'c443-tank-0001' });
  assert.deepEqual([wrong.status, wrong.data.error], [409, 'TANK_RETRY_KIND'], '처음 빠진 어종과 다르면 거절');
  const late = await req('/api/home/tank', a, { tank: tank.uid, put: 'fish_goby', requestId: 'c443-tank-0001' });
  assert.equal(late.status, 200, JSON.stringify(late.data)); assert.equal(late.data.home.tanks[tank.uid].length, 1, '20분 뒤에도 수조에 들어감');
  assert.equal(total((await req('/api/island/bag', a)).data, 'fish_goby'), 1, '가방에는 한 마리 그대로');
  const twice = await req('/api/home/tank', a, { tank: tank.uid, put: 'fish_goby', requestId: 'c443-tank-0001' });
  assert.equal(twice.data.home.tanks[tank.uid].length, 1, '다시 보내도 한 마리');
  const s = read('server.js');
  assert.match(s, /const doneKey = `home_tank_done:\$\{account\}:\$\{claim\}`;/, '완료 표시에 계정'); assert.match(s, /\(doneOld && doneOld\.userId === account\)/, '옛 표시는 같은 계정 것만');
});

test('443 #4 버리기 되돌리기(JSON · PostgreSQL): 12/10마리에서 두 탭이 한 마리씩 버리고 버린 순서대로 되돌려도 둘 다 됨 · 버린 뒤 칸 수 기록', async (t) => {
  const I = require('../lib/island-items'); const { JsonPointStore, PostgresPointStore } = require('../lib/point-store'); const { testDatabase } = require('../test-support/pg-database');
  const W = 'guest:00000000-0000-4000-8000-000000000443';
  const check = async (store, tag) => {
    I.setBoxHook((uid, kind) => (uid === W && kind === 'fish' ? 50 : null));
    for (let k = 0; k < 12; k += 1) assert.equal((await store.islandGive({ userId: W, claimId: `c443-${tag}-fish-${String(k).padStart(2, '0')}`, itemId: 'fish_carp', qty: 1, meta: { size: 30 + k }, quiet: true })).applied, true);
    I.setBoxHook(() => null); const t0 = Date.now(); const bag = await store.islandBag(W); const fish = (size) => bag.items.find((e) => e.itemId === 'fish_carp' && e.sizes?.[0] === size);
    const a = await store.islandDiscard({ userId: W, requestId: `c443-${tag}-da-0001`, entryId: fish(31).entryId, qty: 1, now: t0 });
    const b = await store.islandDiscard({ userId: W, requestId: `c443-${tag}-db-0001`, entryId: fish(32).entryId, qty: 1, now: t0 + 100 });
    assert.equal(total(b.bag, 'fish_carp'), 10);
    const ua = await store.islandDiscardUndo({ userId: W, undo: a.undo, now: t0 + 1000 }); assert.equal(ua.applied, true, `${tag}: 첫째 되돌리기`);
    const ub = await store.islandDiscardUndo({ userId: W, undo: b.undo, now: t0 + 1500 }); assert.equal(ub.applied, true, `${tag}: 둘째 되돌리기도 (12까지)`); assert.equal(total(ub.bag, 'fish_carp'), 12);
    const rec = await store.settlementOf(`island_discard_undo:${a.undo}`); assert.equal(rec.afterUsed, 11, `${tag}: 버린 뒤 칸 수`);
  };
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codex443-undo-')); rmAtExit(dir);
  const json = new JsonPointStore(path.join(dir, 'points.json'), { initialGrant: 0 }); await json.init(); await check(json, 'json');
  const database = await testDatabase(); t.after(() => database.stop());
  const pg = new PostgresPointStore(database.url, { initialGrant: 0 }); t.after(() => pg.pool.end()); await pg.init(); await check(pg, 'pg');
});

test('443 #5 호랑이 · #7 통: 잡힘 ID 48시간 완료 · 미처리 지우기 재시도, to 없는 구매는 새로 고침 안내', () => {
  const s = read('server.js');
  assert.match(s, /doc\.lastId === id \|\| doc\.lost\?\.\[id\] \|\| doc\.done\?\.\[id\]\) return \{ error: 'DONE' \}/);
  assert.match(s, /filter\(\(\[, t\]\) => Number\(t\) > at - 48 \* 3600000\)\.slice\(-499\), \[id, at\]\]\)/, '48시간 · 500개');
  assert.match(s, /if \(tries < 5\) setTimeout\(\(\) => tigerPendingMutate\(id, entry, tries \+ 1\)/, '지우기 실패 재시도');
  assert.match(s, /if \(body\.to === undefined \|\| body\.to === null\) return sendError\(res, 409, 'STALE_BOX', '화면을 새로 고친 뒤 다시 사 주세요\.'\);/);
});
