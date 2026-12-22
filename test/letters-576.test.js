'use strict';
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { boot, sleep } = require('../test-support/test-server');

// 576: things others do to me are told to me -- my week's 1st taken (a letter, one a game a day), a gift given by hand (a note at once)
async function two(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'letters576-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  return { server, req, a: await server.enter(await server.issue('일등이')), b: await server.enter(await server.issue('도전자')) };
}

test('576 주간 1등을 뺏기면 뺏긴 사람에게 편지 한 통, 하루 게임마다 한 통', async (t) => {
  const { req, a, b } = await two(t);
  const rec = async (who, ms, level = 'intermediate') => (await req('/api/test/solo/record', who, { game: 'minesweeper', level, ms })).data.weekRank;
  const taken = async (who) => (await req('/api/island/mail', who)).data.letters.filter((l) => l.id.startsWith('solo-first-'));
  const wait = async (who, n) => { for (let i = 0; i < 40; i += 1) { if ((await taken(who)).length === n) break; await sleep(50); } return taken(who); };
  assert.equal(await rec(a, 90000), 1); assert.equal(await rec(a, 80000), 1); assert.equal(await rec(b, 85000), 2); await sleep(300);
  assert.equal((await taken(a)).length, 0, '내 기록을 내가 넘거나 2등이면 편지 없음');
  assert.equal(await rec(b, 70000), 1);
  const l = await wait(a, 1); assert.equal(l.length, 1); assert.match(l[0].text, /^도전자님이 「지뢰찾기」 새 기록/); assert.equal(l[0].from, 'gamehall'); assert.equal((await taken(b)).length, 0);
  assert.equal(await rec(a, 60000), 1); assert.equal((await wait(b, 1)).length, 1, '되찾으면 상대에게');
  assert.equal(await rec(b, 50000), 1); await sleep(300); assert.equal((await taken(a)).length, 1, '같은 날 같은 게임은 한 통');
  assert.equal(await rec(a, 9000, 'beginner'), 1); assert.equal(await rec(b, 8000, 'beginner'), 1); await sleep(300); assert.equal((await taken(a)).length, 1, '순위판 단계만');
});

test('576 손으로 준 선물: 받은 사람 화면에 알림, 같은 요청은 한 번', async (t) => {
  const { server, req, a, b } = await two(t);
  const stop = new AbortController(); t.after(() => stop.abort()); let heard = '';
  const res = await fetch(`${server.base}/api/lobby/events`, { headers: { 'X-Session-Token': b, Accept: 'text/event-stream' }, signal: stop.signal }); assert.equal(res.status, 200);
  (async () => { const dec = new TextDecoder(); for await (const chunk of res.body) heard += dec.decode(chunk, { stream: true }); })().catch(() => {});
  await req('/api/plaza/state', a, { x: 20, z: 20, yaw: 0, moving: false }); const seen = await req('/api/plaza/state', b, { x: 21, z: 20, yaw: 0, moving: false });
  const again = await req('/api/plaza/state', a, { x: 20, z: 20, yaw: 0, moving: false }); const other = (again.data.players || again.data.others || []).find((p) => p.name === '도전자'); assert.ok(other, JSON.stringify(Object.keys(again.data)) + JSON.stringify(seen.data).slice(0, 200));
  await req('/api/test/island/give', a, { itemId: 'gift_wrap', qty: 2 }); await req('/api/test/island/give', a, { itemId: 'mushroom', qty: 2 });
  const body = { plazaId: other.id, itemId: 'mushroom', requestId: 'gift-576-0001' };
  assert.equal((await req('/api/island/gift', a, body)).status, 200); assert.equal((await req('/api/island/gift', a, body)).status, 200);
  for (let i = 0; i < 40 && !heard.includes('islandGift'); i += 1) await sleep(50); await sleep(200);
  assert.equal(heard.split('event: islandGift').length - 1, 1, heard.slice(-600)); assert.match(heard, /"from":"일등이","name":"버섯"/);
});
