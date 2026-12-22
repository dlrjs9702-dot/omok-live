const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

// 12-22: a connection the DB drops, idle in the pool or taken out in the middle of a charge, must not end the server.
const lib = path.join(__dirname, '..', 'lib');
const stores = fs.readdirSync(lib).filter((f) => f.endsWith('.js') && fs.readFileSync(path.join(lib, f), 'utf8').includes('new Pool('));

// a stand-in for the DB: lets anyone in, says ready, and hangs up at the first query
const dropper = net.createServer((socket) => {
  let greeted = false; socket.on('error', () => {});
  socket.on('data', () => { if (greeted) { socket.destroy(); return; } greeted = true; socket.write(Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0, 0x5a, 0, 0, 0, 5, 0x49])); });
});

test('DB 연결이 끊겨도 서버가 꺼지지 않음: 놀던 연결 · 꺼내 쓰던 연결, 하던 요청은 실패로 끝남', async (t) => {
  const warned = t.mock.method(console, 'warn', () => {});
  await new Promise((done) => dropper.listen(0, '127.0.0.1', done)); t.after(() => dropper.close());
  assert.equal(stores.length, 5);
  for (const f of stores) {
    const [, Store] = Object.entries(require(path.join(lib, f))).find(([name]) => /^Postgres/.test(name));
    const { pool } = new Store(`postgres://u:secret@127.0.0.1:${dropper.address().port}/none`);
    const idle = await pool.connect(); idle.release();
    idle.emit('error', new Error('dropped while idle')); // (an uncaught one fails the test)
    assert.equal(pool.totalCount, 0, `${f}: the dropped one is out of the pool`);
    const before = warned.mock.callCount();
    const client = await pool.connect();
    await assert.rejects(client.query('SELECT 1'), f);
    await new Promise((next) => setTimeout(next, 20));
    client.release(); // (as the stores do, not told it is broken)
    assert.equal(pool.totalCount, 0, `${f}: nor is a broken one handed out again`);
    assert.ok(warned.mock.callCount() > before, `${f}: said once in the log`);
    await pool.end();
  }
  assert.ok(warned.mock.calls.every((c) => !c.arguments.join(' ').includes('secret')));
});
