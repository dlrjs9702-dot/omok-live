'use strict';
// 1.10.470 공용 틀 (lib/once-op.js), both stores: the same id twice · another account's same id · stopped before the end record
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { testDatabase } = require('../test-support/pg-database');
const { JsonPointStore, PostgresPointStore } = require('../lib/point-store');
const OnceOp = require('../lib/once-op');

const A = 'guest:00000000-0000-4000-8000-000000004701';
const B = 'guest:00000000-0000-4000-8000-000000004702';
const LATER = Date.now() + OnceOp.STALE_MS + 60000;

async function check(store) {
  // the same id twice: the work once, the answer again
  let runs = 0; const work = async () => { runs += 1; return { final: true, answer: { n: runs } }; };
  const one = await OnceOp.runOnce(store, { kind: 'box.fill', account: A, requestId: 'req-same-0001' }, work);
  const two = await OnceOp.runOnce(store, { kind: 'box.fill', account: A, requestId: 'req-same-0001' }, work);
  assert.equal(runs, 1); assert.deepEqual(one.answer, { n: 1 }); assert.equal(two.again, true); assert.deepEqual(two.answer, { n: 1 });
  // another account, the same id: its own work -- never A's answer
  const other = await OnceOp.runOnce(store, { kind: 'box.fill', account: B, requestId: 'req-same-0001' }, work);
  assert.equal(runs, 2); assert.notEqual(other.again, true); assert.deepEqual(other.answer, { n: 2 });
  // not final (a store failing for a moment): left open -- the same id runs again
  await OnceOp.runOnce(store, { kind: 'box.fill', account: A, requestId: 'req-open-0001' }, async () => ({ final: false }));
  const retry = await OnceOp.runOnce(store, { kind: 'box.fill', account: A, requestId: 'req-open-0001' }, work);
  assert.equal(runs, 3); assert.notEqual(retry.again, true);
  await assert.rejects(OnceOp.beginOp(store, { kind: 'box.fill', account: A, requestId: 'bad id!' }), TypeError);

  // stopped before the end record -- 잡화점 오늘의 물건: the count held for two requests; one bought, one not
  const day = '2026-12-07'; const hold = (rid) => store.questApply(A, 'storetoday', (d) => { const n = { ...(d.day === day ? d.n : {}) }; const reqs = { ...(d.day === day ? d.reqs : {}) }; n.ore = (n.ore || 0) + 5; reqs[rid] = { id: 'ore', qty: 5 }; return { doc: { day, n, reqs } }; });
  for (const rid of ['req-bought-01', 'req-unpaid-01']) { await OnceOp.beginOp(store, { kind: 'store.today', account: A, requestId: rid, data: { day, itemId: 'ore', qty: 5 } }); await hold(rid); }
  await store.markSettlement(`island_buy:${A}:req-bought-01`, 'island', { kind: 'island_buy', userId: A }); // (the buy done -- the end record never written)
  assert.equal(await OnceOp.sweepOps(store, OnceOp.settlersFor(store), { now: Date.now() }), 0, 'not before 10 minutes');
  const logs = []; const settled = await OnceOp.sweepOps(store, OnceOp.settlersFor(store), { now: LATER, log: (l) => logs.push(l) });
  assert.equal(settled, 2, 'the two store ops (the open box op ended by its retry)');
  assert.ok(logs.some((l) => l.includes('store.today kept')) && logs.some((l) => l.includes('store.today undone')), logs.join('\n'));
  let seen = null; await store.questApply(A, 'storetoday', (d) => { seen = d; return null; });
  assert.equal(seen.n.ore, 5, 'the bought one keeps its count; the unpaid one given back (no 차익)'); assert.ok(seen.reqs['req-bought-01'] && !seen.reqs['req-unpaid-01']);
  assert.equal(await OnceOp.sweepOps(store, OnceOp.settlersFor(store), { now: LATER }), 0, 'settled once');

  // old op records dropped after 7 days
  assert.ok(await OnceOp.pruneOps(store, { now: Date.now() + OnceOp.KEEP_MS + 60000 }) >= 8);
  assert.equal(await store.settlementOf(`op:box.fill:${A}:req-same-0001`), null);
}

test('once-op: JSON store', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'once-op-'));
  const store = new JsonPointStore(path.join(dir, 'points.json'), { initialGrant: 0 }); await store.init(); await check(store);
});

test('once-op: PostgreSQL store (and its partial index used)', async (t) => {
  const database = await testDatabase(); t.after(() => database.stop());
  const store = new PostgresPointStore(database.url, { initialGrant: 0 }); t.after(() => store.pool.end()); await store.init(); await check(store);
  const client = await store.pool.connect();
  try {
    await client.query('SET enable_seqscan = off');
    const plan = (await client.query("EXPLAIN SELECT 1 FROM point_settlements WHERE game_type = 'op_start' AND created_at < now()")).rows.map((r) => r['QUERY PLAN']).join('\n');
    assert.match(plan, /point_settlements_op_idx/, plan);
  } finally { client.release(); }
});
