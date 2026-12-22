'use strict';
// 1.10.487 보안 고침 (결정 270 A)
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { boot } = require('../test-support/test-server');
const Y = require('../public/plaza/island-yard');
const H = require('../public/plaza/island-home');
const T = require('../public/plaza/island-terrain');
const C = require('../public/plaza/island-calendar.js');

const tmp = async (name) => { const dir = await fs.mkdtemp(path.join(os.tmpdir(), name)); rmAtExit(dir); return dir; };

test('487 #2 · #3: a server off Render issues no entry files unless asked; the forwarded header no new address there', async (t) => {
  const s = await boot(t, await tmp('sec487a-'), { NODE_ENV: 'production', RENDER: '', ALLOW_ENTRY_KEYS: '' });
  const call = async (route, body, headers = {}) => { const res = await fetch(s.base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); return res.status; };
  const ok = await fetch(s.base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'look-test' }) }).then((r) => r.json());
  assert.equal((await s.req('/api/admin/keys', ok.sessionToken)).data.entryKeys, false, '#3: off without ALLOW_ENTRY_KEYS');
  const tries = []; for (let k = 0; k < 8; k += 1) tries.push(await call('/api/admin/login', { password: 'wrong' }, { 'X-Forwarded-For': `10.9.${k}.${k + 1}` }));
  assert.ok(tries.includes(429), `#2: a new X-Forwarded-For each time is still one address: ${tries}`);
  const viaTunnel = []; for (let k = 0; k < 3; k += 1) viaTunnel.push(await call('/api/admin/login', { password: 'wrong' }, { 'CF-Connecting-IP': `203.0.113.${k + 1}` }));
  assert.ok(!viaTunnel.includes(429), `the tunnel on this machine names each one: ${viaTunnel}`);
});

test('487 #5 · #14: a house style change charged once each, a request again changes nothing; the market snack once a request', async (t) => {
  const server = await boot(t, await tmp('sec487b-')); const { req } = server;
  const a = await server.enter(await server.issue('보안집주인'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '보안집주인');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 500000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const stand = (who, x, z) => req('/api/plaza/state', who, { x, z, yaw: 0, moving: false });
  const bal = async () => (await req('/api/points', a)).data.balance;
  const lot = Y.lotById('lot6'); const door = T.facilityDoor('townhall'); await stand(a, door.x, door.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200);
  /* (7-3 #2) the store down while paying: nothing paid, no house; its answer lost: paid once, the house there -- asked again, told so */
  { const b0 = await bal(); const fail = (body) => req('/api/test/store/fail', null, { method: 'charge', ...body }); const ask = () => req('/api/home/apply', a, { lot: lot.id, roof: 'red' });
    await fail({}); assert.equal((await ask()).status, 500); assert.equal(await bal(), b0); assert.equal((await req('/api/home', a)).data.mine, null);
    await fail({ after: true }); assert.equal((await ask()).status, 500); const paid = b0 - await bal(); assert.ok(paid > 0); assert.equal((await ask()).data.error, 'HAS_HOME'); assert.equal(b0 - await bal(), paid); assert.equal((await req('/api/home', a)).data.mine.lot, lot.id); }
  const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(a, ex.x, ex.z); await req('/api/island/townhall/leave', a, {});
  { const fail = { method: 'charge', after: true }; const b1 = await bal(); const look = { floor: H.FLOORS[4], requestId: crypto.randomUUID() }; await req('/api/test/store/fail', null, fail);
    assert.equal((await req('/api/home/style', a, look)).status, 500); const b2 = await bal(); assert.ok(b2 < b1); const again = await req('/api/home/style', a, look); assert.equal(again.status, 200); assert.equal(again.data.home.floor, H.FLOORS[4], '7-3 #2: paid, its answer lost -- the floor kept'); assert.equal(await bal(), b2); }
  let b0 = await bal(); const one = await req('/api/home/style', a, { floor: H.FLOORS[1], requestId: crypto.randomUUID() }); assert.equal(one.status, 200, JSON.stringify(one.data)); const price = b0 - await bal(); assert.ok(price > 0);
  b0 = await bal(); const rid = crypto.randomUUID(); assert.equal((await req('/api/home/style', a, { floor: H.FLOORS[2], wall: H.WALLS[1], requestId: rid })).status, 200);
  assert.equal(b0 - await bal(), 2 * price, '#5: two changes, two charges');
  b0 = await bal(); const again = await req('/api/home/style', a, { floor: H.FLOORS[2], wall: H.WALLS[1], requestId: rid });
  assert.equal(again.status, 200); assert.equal(await bal(), b0, 'not charged again');
  const back = crypto.randomUUID(); await req('/api/home/style', a, { floor: H.FLOORS[1], requestId: back }); b0 = await bal();
  const swap = await req('/api/home/style', a, { floor: H.FLOORS[2], requestId: rid }); assert.equal(swap.data.home.floor, H.FLOORS[1], '#5: a paid request again changes nothing'); assert.equal(await bal(), b0);
  assert.equal((await req('/api/home/style', a, { floor: H.FLOORS[3], wall: 'no-such', requestId: crypto.randomUUID() })).data.error, 'BAD_STYLE'); assert.equal(await bal(), b0, 'a bad one refused before anything is paid');
  // #14 the market: a request again -- no second snack
  assert.equal((await req('/api/admin/island/decor', server.admin, { mode: 'winter' })).status, 200);
  const m = C.PLACES.market[0]; const buy = { x: m.x - Math.sin(m.yaw) * 1.13, z: m.z - Math.cos(m.yaw) * 1.13 }; await stand(a, buy.x, buy.z);
  const mid = crypto.randomUUID(); const s1 = await req('/api/island/market/buy', a, { stall: m.id, requestId: mid }); assert.equal(s1.status, 200, JSON.stringify(s1.data));
  await new Promise((r) => setTimeout(r, 30)); const s2 = await req('/api/island/market/buy', a, { stall: m.id, requestId: mid });
  assert.equal(s2.status, 200); assert.equal(s2.data.snack.at, s1.data.snack.at, '#14: the same snack, not a fresh one');
});

test('487 #13: one failed save does not stop the next ones', async () => {
  const { JsonAccessStore } = require('../lib/access-store');
  const dir = await tmp('sec487c-'); const s = new JsonAccessStore(path.join(dir, 'keys.json')); await s.init();
  const realWrite = fs.writeFile; let fail = true;
  fs.writeFile = async (...a) => { if (fail) { fail = false; throw new Error('disk'); } return realWrite(...a); };
  try { await assert.rejects(s.create('하나', 'a'.repeat(40))); await s.create('둘', 'b'.repeat(40)); } finally { fs.writeFile = realWrite; }
  const saved = JSON.parse(await fs.readFile(path.join(dir, 'keys.json'), 'utf8')); assert.ok(saved.keys.some((k) => k.label === '둘'));
});

test('487 #23 · #41: a bad % in the path is a 400; a quote in an attribute escaped', async (t) => {
  const server = await boot(t, await tmp('sec487d-'));
  assert.equal((await fetch(server.base + '/api/%E0%A4%A')).status, 400);
  assert.match(require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8'), /\.replace\(\/'\/g, '&#39;'\)/);
});
