const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// 12-22: an idle connection the DB drops comes out as the pool's 'error'; with nobody listening it ends the whole server.
test('노는 DB 연결이 끊겨도 서버가 꺼지지 않음: 모든 저장소의 pool이 error를 받음', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const lib = path.join(__dirname, '..', 'lib');
  const files = fs.readdirSync(lib).filter((f) => f.endsWith('.js') && fs.readFileSync(path.join(lib, f), 'utf8').includes('new Pool('));
  assert.ok(files.length >= 5);
  for (const f of files) {
    const [, Store] = Object.entries(require(path.join(lib, f))).find(([name]) => /^Postgres/.test(name));
    const { pool } = new Store('postgres://u:p@localhost:1/none'); // (no connection is made until a query)
    assert.doesNotThrow(() => pool.emit('error', new Error('terminating connection')), f);
    await pool.end();
  }
});
