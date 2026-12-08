'use strict';
// 1.10.443 ④ A1 관리자 배치 ① (gamecenter-notes docs/engine-borrow-feasibility-20261122.md §1-4, 결정 64 전부 A): the rules' own tests for a moved piece
// (layoutMisfit), the administrator's save -- all or nothing, each refusal with why, a newer save in between refused --, the log line with counts
// only, and the page's tool (PC only, the box hidden on a touch screen; the saved one shown on the administrator's page)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot } = require('../test-support/test-server');
const T = require('../public/plaza/island-terrain.js');
const Npcs = require('../public/plaza/island-npcs.js');
const X = require('../public/plaza/island-taxi.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const n = T.nature(); const tree = n.trees[120]; const key = T.layoutKey('trees', tree);
const stops = Npcs.stopPlaces();
const goodSpot = () => { for (let d = 1; d < 12; d += 0.5) for (const [ux, uz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const x = Math.round((tree.x + ux * d) * 100) / 100; const z = Math.round((tree.z + uz * d) * 100) / 100; if (!T.layoutMisfit('trees', tree, x, z) && !stops.some((s) => Math.hypot(s.x - x, s.z - z) < T.layoutRadius('trees', tree) + 1)) return { x, z }; } return null; };

test('443 A1 놓는 규칙: 원래 자리는 됨, 대청마당 · 섬 밖 · 택시 길 · 걷는 길 · 건물은 이유와 함께 안 됨', () => {
  assert.equal(T.layoutMisfit('trees', tree, tree.x, tree.z), null, '규칙이 놓은 자리');
  assert.equal(T.layoutMisfit('trees', tree, 0, -80), '대청마당이에요');
  assert.equal(T.layoutMisfit('trees', tree, 9999, 0), '설 수 없는 땅이에요');
  const road = (X.ROADS || [X.ROUTE])[0]; const [rx, rz] = road[Math.floor(road.length / 2)]; assert.equal(T.layoutMisfit('trees', tree, rx, rz), '택시 길이에요');
  const roads = X.ROADS || [X.ROUTE]; const farFromRoads = (x, z) => roads.every((r) => r.every(([a, b]) => Math.hypot(a - x, b - z) > 12));
  const p = T.walkCurves.flatMap((w) => w.pts).find(([x, z]) => farFromRoads(x, z) && !T.layoutMisfit('flowers', { s: 1 }, x, z)); assert.ok(p, '차도에서 먼 걷는 길');
  assert.equal(T.layoutMisfit('bushes', { s: 1 }, p[0], p[1]), '걷는 길 위예요'); assert.equal(T.layoutMisfit('flowers', { s: 1 }, p[0], p[1]), null, '꽃은 길가에도');
  assert.equal(T.layoutMisfit('house', tree, tree.x, tree.z), '옮길 수 없는 것이에요');
  assert.ok(goodSpot(), '둘레에 놓을 자리가 있음');
});

test('443 A1 저장: 관리자만, 전부 아니면 하나도, 걸린 것마다 이유, 사이에 저장이 있으면 거절, 로그 줄은 숫자만', { timeout: 120000 }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'layout443-')); rmAtExit(dir);
  const s = await boot(t, dir); const { req, issue, enter } = s; const guest = await enter(await issue('배치손님'));
  assert.equal((await req('/api/admin/layout', guest)).status, 403); assert.equal((await req('/api/admin/layout', guest, { rev: 0, moves: [] })).status, 403, '관리자만');
  const first = await req('/api/admin/layout', s.admin); assert.equal(first.status, 200); assert.equal(first.data.saved, null); assert.equal(first.data.applied.rev, 0);
  const spot = goodSpot(); const bush = n.bushes[60]; const bk = T.layoutKey('bushes', bush);
  const bad = await req('/api/admin/layout', s.admin, { rev: 0, moves: [{ key, x: spot.x, z: spot.z }, { key: T.layoutKey('rocks', n.rocks[5]), x: 0, z: -80 }], removes: ['logs:9999.00:9999.00'] });
  assert.equal(bad.status, 422); assert.equal(bad.data.code, 'LAYOUT_MISFIT');
  assert.deepEqual(bad.data.misfits.map((m) => m.why).sort(), ['대청마당이에요', '없는 것이에요'], '걸린 것마다 이유');
  assert.equal((await req('/api/admin/layout', s.admin)).data.saved, null, '하나도 저장 안 됨');
  const ok = await req('/api/admin/layout', s.admin, { rev: 0, moves: [{ key, x: spot.x, z: spot.z, yaw: 0.5 }], removes: [bk] });
  assert.equal(ok.status, 200); assert.equal(ok.data.saved.rev, 1); assert.deepEqual(ok.data.saved.removes, [bk]); assert.equal(ok.data.saved.moves[0].yaw, 0.5);
  assert.equal((await req('/api/admin/layout', s.admin, { rev: 0, moves: [], removes: [] })).status, 409, '그사이 다른 저장');
  /* (461 Codex P1-3: a list missing, or past 400 -- the whole save refused, nothing cut) */
  assert.equal((await req('/api/admin/layout', s.admin, { rev: 1, moves: [] })).status, 400, '빠진 목록');
  assert.equal((await req('/api/admin/layout', s.admin, { rev: 1, moves: Array.from({ length: 401 }, () => ({ key, x: spot.x, z: spot.z })), removes: [] })).data.error, 'LAYOUT_TOO_MANY');
  /* (461 Codex P1-2: two tabs at the same rev at once -- one saved, the other told; P1-4: the log unreadable -- nothing saved) */
  const both = await Promise.all([1, 2].map(() => req('/api/admin/layout', s.admin, { rev: 1, moves: [{ key, x: spot.x, z: spot.z }], removes: [bk] })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await req('/api/test/store/fail', null, { method: 'worldValue', key: 'layoutLog' })).status, 200);
  assert.equal((await req('/api/admin/layout', s.admin, { rev: 2, moves: [], removes: [] })).data.error, 'LAYOUT_SAVE_FAILED');
  assert.equal((await req('/api/admin/layout', s.admin)).data.saved.rev, 2, '로그를 못 읽으면 저장 안 함');
  const now = await req('/api/admin/layout', s.admin); assert.equal(now.data.saved.rev, 2); assert.equal(now.data.applied.rev, 0, '반영은 다음 시작 때');
  assert.equal((await req('/api/island/layout-edits')).data.edits, null, '다른 사람 화면은 아직 그대로');
  let line = ''; for (let k = 0; k < 20 && !line; k += 1) { line = s.logs().split('\n').find((l) => l.startsWith('[layout] saved')) || ''; if (!line) await sleep(100); }
  assert.equal(line, '[layout] saved rev=1 moved=1 removed=1'); /* (the first save's line) */ assert.doesNotMatch(s.logs(), /배치손님.*\[layout\]|\[layout\].*배치손님/);
});

test('443 A1 화면: 관리자 섬 운영의 「섬 배치」(폰에서는 숨김) · 섬 모드 배치 도구 · 관리자 화면은 저장한 것을 보여 줌', () => {
  const html = read('public/index.html'); const css = read('public/styles.css'); const app = read('public/app.js'); const scene = read('public/plaza/plaza-scene.js');
  assert.match(html, /<details id="layoutBox" class="economyBox"><summary>섬 배치<\/summary><button id="layoutEditBtn" class="primary" type="button">섬 배치<\/button><\/details>/);
  assert.match(css, /@media \(pointer:coarse\)\{#layoutBox\{display:none\}\}/, 'PC만');
  assert.match(app, /byId\('layoutEditBtn'\)\?\.addEventListener\('click'/); assert.match(app, /plaza\.controller\.placeTool\(\{ kind: 'island', onAim: layoutAim, onClick: layoutClick/);
  assert.match(app, /h\.why = layoutT\(\)\.layoutMisfit\(h\.group, h\.item, h\.x, h\.z\)/, '화면도 같은 규칙'); assert.match(app, /api\('\/api\/admin\/layout', \{ method: 'POST'/);
  assert.match(app, /sessionRole === 'admin' \? tenSeconds\(api\('\/api\/admin\/layout'\)\)\.then\(\(d\) => \(\{ edits: d\.saved \|\| null/, '관리자는 저장한 것을 미리 봄');
  assert.match(scene, /if \(placeAim\.kind === 'island'\) \{/); assert.match(scene, /\(placeAim && placeAim\.kind !== 'island' && !placeAim\.hand\)\) return;/, '섬에서는 걸으며 배치 (455: 1인칭으로 든 때도)');
  assert.match(scene, /layoutMarks \/\* \(443 A1\) \*\//);
});
