'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PostgresPointStore } = require('../lib/point-store');
const { testDatabase } = require('../test-support/pg-database');

// serverperf 2·3: the unfinished entries asked every minute and the undo asked at each tool bought read the whole settlements
// table -- their partial indexes are used only while the words of the WHERE are the index's own
test('결산 표 부분 인덱스: 끝나지 않은 참가 · 버리기 되돌리기 찾기가 표 전체를 읽지 않음', async () => {
  const db = await testDatabase(); const store = new PostgresPointStore(db.url); await store.init();
  const client = await store.pool.connect();
  try {
    const asked = []; const real = store.pool.query; store.pool.query = (text, ...rest) => { asked.push(text); return real.call(store.pool, text, ...rest); };
    assert.deepEqual(await store.openEntries(), []); store.pool.query = real;
    const undo = String(PostgresPointStore.prototype.islandBuy).match(/SELECT COALESCE\(SUM.*?ANY\(\$3::text\[\]\)/s)?.[0]; assert.ok(undo);
    await client.query('SET enable_seqscan = off');
    const plan = async (sql) => (await client.query(`EXPLAIN ${sql}`)).rows.map((r) => r['QUERY PLAN']).join('\n');
    assert.match(await plan(asked[0]), /point_settlements_open_idx/);
    assert.match(await plan(undo.replace('$1', "'u'").replace('$2', '0').replace('$3', "'{a}'")), /point_settlements_undo_idx/);
  } finally { client.release(); await store.pool.end(); await db.stop(); }
});
