'use strict';
// 1.10.444 Codex 433~440 검토 P2 · P3 (gamecenter-notes docs/codex-review-433-440.md, 결정 104 A): #8 점수 퍼즐 뒤처리 실패에도 「저장 중」에 갇히지 않음,
// #9 끝난 주로 기록 · 순위, #10 버리기 재시도가 빠른 칸 정리를 마저, #11 들어오는 배보다 먼저 나가지 않음, #12 승선 걸음은 서버와 같은 부두 판정,
// #13 사라진 승객의 승선 걸음 지움, #14 · #19 성능 재기(잠긴 화면 · 못 간 곳), #16 해안 난간 표본 한 번, #17 파일 저장소의 열린 되돌리기만,
// #6 · #15 tools/perf-run.cjs(남의 서버 · 바깥 주소), #18 시간 넘긴 가구 미리보기 캐시 안 함
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const B = require('../public/plaza/island-boat');
const { boot } = require('../test-support/test-server');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('444 #8 · #9 점수 퍼즐: 순위 조회가 한 번 실패해도 재시도가 「저장 중」에 갇히지 않고, 기록 · 순위는 끝난 시각의 주', async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codex444-solo-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('퍼즐손님'));
  const run = (await req('/api/solo/reflex/start', a, { game: 'slide', level: 'normal' })).data.id;
  await req('/api/test/reflex/age', a, { id: run, ageMs: 35000 });
  await req('/api/test/store/fail', null, { method: 'soloLeaders' });
  const first = await req('/api/solo/reflex/finish', a, { id: run, score: 30000 }); assert.deepEqual([first.status, first.data.error], [503, 'TRY_LATER']);
  const again = await req('/api/solo/reflex/finish', a, { id: run, score: 30000 }); assert.equal(again.status, 200, JSON.stringify(again.data)); assert.equal(again.data.best, 30000);
  const s = read('server.js');
  assert.match(s, /week: climbWeekOf\(endAt\) \/\* \(443 Codex #9/); assert.match(s, /soloWeekRank\(account, run\.game, run\.level, endAt\)/);
  assert.match(s, /finally \{ run\.saving = false; \}/);
});

test('444 #11 배: 들어오는 배가 부두 앞에 들어설 때까지 나가는 배가 길을 다 비우지 못하면 기다림', () => {
  const f = B.createFleet({ now: 0 }); const e = B.exitOf('dal', 0); const r = B.board(f, 'dal', 'a', 1000, { x: e.x, z: e.z }); const holder = r.boat; assert.equal(holder.phase, 'hold');
  const other = f.boats.find((o) => o !== holder); const t = 1000 + B.HOLD + 5000; Object.assign(other, { phase: 'sail', at: null, from: B.DOCKS.dal.other, to: 'dal', berthTo: 2, berth: -1, t0: t - 60000, until: t + 20000, inAt: t + 1000, clearAt: t - 50000 });
  B.tick(f, t); assert.equal(holder.phase, 'hold', '1초 뒤 들어올 배 -- 아직 안 나감');
  Object.assign(other, { inAt: t + 3600000 }); B.tick(f, t + 10); assert.equal(holder.phase, 'sail', '한참 뒤에 올 배면 나감');
});

test('444 화면 · 도구: #12 부두 판정 · #13 승선 걸음 지움 · #14 빈 표본 · #19 못 간 곳 · #16 해안 표본 · #17 열린 되돌리기 · #6 · #15 perf-run · #18 미리보기', () => {
  const scene = read('public/plaza/plaza-scene.js'); const isle = read('public/plaza/dalmaru-island.js'); const store = read('lib/point-store.js'); const tool = read('tools/perf-run.cjs'); const app = read('public/app.js');
  assert.match(scene, /BT\.nearDock\?\.\(b\.at, s\.x, s\.z, 2\.5\)/, '#12'); assert.match(scene, /walkOns\.delete\(o\.c\); \/\* \(443 Codex #13/, '#13');
  assert.match(scene, /if \(!t\.length\) \{ resolve\(\{ fps: null/, '#14'); assert.match(scene, /rows\.push\(\{ place, tier, see, fail: true \}\)/, '#19'); assert.match(app, /w\.fail \? '못 감'/);
  assert.match(isle, /const beach = \[\]; for \(const w of walkCurves\)/, '#16'); assert.match(isle, /if \(beach\.some\(/);
  assert.match(store, /pendingToolCount\(draft\.settlements, plan\.userId, plan\.toolKind, now, this\.undoKeysOpen\(draft\.settlements, now\)\)/, '#17');
  assert.match(tool, /port \$\{PORT\} is in use/, '#6'); assert.match(tool, /delete env\.RENDER_EXTERNAL_URL; delete env\.RENDER_EXTERNAL_HOSTNAME;/, '#15'); assert.match(tool, /if \(!exited\) \{ try \{ await fetch/, '#6 자기 것만 끔');
  assert.match(scene, /if \(url \|\| !timedOut\) furnPics\.set\(model, url\);/, '#18');
});

test('444 #17 파일 저장소: 되돌리기 목록은 열린 것만 들고, 버리면 늘고 쓰거나 지나면 빠짐', async () => {
  const { JsonPointStore } = require('../lib/point-store'); const I = require('../lib/island-items');
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codex444-undo-')); rmAtExit(dir);
  const store = new JsonPointStore(path.join(dir, 'points.json'), { initialGrant: 0 }); await store.init(); const U = 'guest:00000000-0000-4000-8000-000000000444';
  await store.islandGive({ userId: U, claimId: 'c444-herb-01', itemId: 'herb', qty: 5, quiet: true }); const herb = (await store.islandBag(U)).items.find((e) => e.itemId === 'herb');
  const t0 = Date.now(); const d = await store.islandDiscard({ userId: U, requestId: 'c444-disc-0001', entryId: herb.entryId, qty: 1, now: t0 }); assert.equal(d.applied, true);
  const keys = store.undoKeysOpen(store.data.settlements, t0 + 100); assert.ok(keys.has(`island_discard_undo:${d.undo}`), '열린 것');
  assert.equal(store.undoKeysOpen(store.data.settlements, t0 + 120000).size, 0, '지나면 빠짐'); assert.ok(I);
});
