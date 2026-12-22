'use strict';
// 344 A 설날 도장: 윷놀이 (a game finished, once a day, two), 세배 (a bow within 1.5 m of an islander -- one each, three a day, a 덕담 back),
// 떡국 (대청마당's 떡국 shop in the 군고구마 stall's place, a bowl once a day) -- switched on only by the 설날 calendar
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot } = require('../test-support/test-server');
const C = require('../public/plaza/island-calendar.js');
const T = require('../public/plaza/island-terrain.js');
const N = require('../public/plaza/island-npcs.js');

test('설날 달력: 윷놀이 2 · 세배 하루 3 · 떡국 1 · 섬 대회, 떡국집은 군고구마 자리에서 설 수 있는 앞', () => {
  const f = C.FESTIVALS.find((x) => x.id === 'seollal-2027');
  assert.deepEqual(Object.fromEntries(Object.entries(f.tasks).map(([k, v]) => [k, [v.stamps, v.perDay]])), { yut: [2, 1], sebae: [1, 3], tteokguk: [1, 1], islandContest: [1, 1] });
  const m = C.PLACES.tteokguk; const sp = C.PLACES.market.find((x) => x.id === 'sweetpotato'); assert.deepEqual([m.x, m.z, m.yaw], [sp.x, sp.z, sp.yaw]);
  assert.ok(T.walkable(m.x - Math.sin(m.yaw) * 1.13, m.z - Math.cos(m.yaw) * 1.13), '사는 자리');
  assert.ok(!C.FESTIVALS.find((x) => x.id === 'christmas-2026').tasks.tteokguk, '크리스마스엔 없음');
});

test('설날 서버: 떡국집은 설날에만 · 사면 도장 하루 1, 세배는 이웃마다 하루 한 번 덕담과 함께', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'seollal-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('세배손님'));
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '세배손님');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 300000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const m = C.PLACES.tteokguk; const buy = { x: m.x - Math.sin(m.yaw) * 1.13, z: m.z - Math.cos(m.yaw) * 1.13 };
  const stand = (p, extra = {}) => req('/api/plaza/state', a, { x: p.x, z: p.z, yaw: 0, moving: false, ...extra });
  const order = () => req('/api/island/market/buy', a, { stall: m.id, requestId: crypto.randomUUID() });
  await req('/api/test/festival/clock', null, { at: Date.parse('2027-01-20T12:00:00+09:00') }); await stand(buy);
  assert.equal((await order()).data.error, 'CLOSED', '겨울방학엔 닫힘');
  await req('/api/test/festival/clock', null, { at: Date.parse('2027-02-03T12:00:00+09:00') }); await stand(buy);
  assert.equal((await order()).data.error, 'CLOSED', '310: 켜기 전엔 설날도 꺼짐');
  assert.equal((await req('/api/admin/calendar', server.admin)).data.festivals.find((f) => f.id === 'seollal-2027').defaultOff, true);
  assert.equal((await req('/api/admin/calendar', server.admin, { override: { 'seollal-2027': { off: false } } })).status, 200);
  const r = await order(); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.snack.id, 'tteokguk');
  assert.equal((await req('/api/island/festival/tteokguk', a, {})).data.added, 1); assert.equal((await req('/api/island/festival/tteokguk', a, {})).status, 409, '하루 한 그릇');
  assert.notEqual((await req('/api/island/festival/market', a, {})).status, 200, '설날엔 마켓 도장 없음');
  // 세배: by a walking islander (the server's walk, seen a few seconds behind too)
  /* (the server says whose bow it was -- the nearest within 1.5 m, or a keeper whose counter they pass: only the one bowed to counts, twice; one gone off
     meanwhile, the next. #782 CI: the first stamp was another's, so the second bow stamped too. Their round is worked out at the first ask: asked once before) */
  let got = null; let actN = 0;
  for (const n of N.walking()) {
    N.residentAt(n, Date.now()); const bow = async () => { const p = N.residentAt(n, Date.now()); actN += 1; return p ? (await stand(p, { act: 'bow', actN })).data.sebae : undefined; };
    const s = await bow(); if (s?.n !== n || !s.added) continue;
    let again; for (let k = 0; k < 10 && again?.n !== n; k += 1) { if (k) await new Promise((r) => { setTimeout(r, 250); }); again = await bow(); }
    if (again?.n === n) { got = { n, s, again }; break; }
  }
  assert.ok(got, '걷는 이웃 곁에서 절'); assert.equal(got.s.added, 1); assert.match(got.s.say, /새해/);
  assert.equal(got.again.added, 0, '같은 이웃은 하루 한 번');
  assert.equal((await stand(N.residentAt(got.n, Date.now()), { act: 'bow', actN })).data.sebae, undefined, '같은 절(actN)은 다시 안 봄');
});

test('설날 윷놀이 (소스): 끝난 윷놀이 판마다 사람 자리에 도장, AI 판도', () => {
  const src = require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(src, /async function recordFinishedMatch\(room\) \{\r?\n  if \(room\.gameType === 'yut' && usageGames\.get\(room\) !== room\.game\) for \(const seat of recordSeats\(room\)\)/);
  assert.match(src, /festivalStamp\(account, 'yut'\)\.then\(\(n\) => \{ if \(n\) notifyAccount\(account, 'festStamp'/);
});
