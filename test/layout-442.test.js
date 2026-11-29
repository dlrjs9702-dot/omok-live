'use strict';
// 1.10.442 ④ L1 섬 배치 (gamecenter-notes docs/engine-borrow-feasibility-20261122.md §1-3, 결정 62 · 64): an administrator's moves and removals put over
// the rules' nature -- nothing set is what it always was; a moved tree blocks where it went, a removed bush nowhere; a key no longer made is an orphan;
// the islanders' grid made again round what moved is the grid made whole with the same edits
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PLAZA = path.join(__dirname, '../public/plaza');
const fresh = () => { for (const k of Object.keys(require.cache)) if (k.startsWith(PLAZA)) delete require.cache[k]; return { T: require('../public/plaza/island-terrain.js'), Npcs: require('../public/plaza/island-npcs.js') }; };

test('442 L1 덧입히기: 빈 값은 지금과 같음, 옮김 · 지움 · 주인 잃은 것, 막는 원도 따라감', () => {
  const { T } = fresh(); const base = T.nature(); assert.equal(T.setLayout(null).rev, 0); assert.equal(T.nature(), base, '빈 값: 같은 것(부팅 캐시 그대로)');
  const tree = base.trees[120]; const bush = base.bushes[60]; const tk = T.layoutKey('trees', tree); const bk = T.layoutKey('bushes', bush);
  assert.match(tk, /^trees:-?\d+\.\d{2}:-?\d+\.\d{2}$/);
  const r = T.setLayout({ rev: 3, moves: [{ key: tk, x: tree.x + 3, z: tree.z - 2 }], removes: [bk, 'rocks:9999.00:9999.00', 'house:1:1'] });
  assert.deepEqual(r, { rev: 3, moved: 1, removed: 1, orphans: ['rocks:9999.00:9999.00'] }, '모르는 묶음(house)은 버림, 없는 열쇠는 주인 잃은 것');
  const n = T.nature(); assert.notEqual(n, base); assert.equal(n.trees.length, base.trees.length); assert.equal(n.bushes.length, base.bushes.length - 1);
  const moved = n.trees.find((t) => t.layoutKey === tk); assert.ok(moved); assert.equal(moved.x, Math.round((tree.x + 3) * 100) / 100); assert.equal(T.layoutKey('trees', moved), tk, '옮긴 뒤에도 같은 열쇠');
  const solids = T.natureSolids(); const at = (x, z) => solids.some((s) => Math.hypot(s.x - x, s.z - z) < 0.01);
  assert.ok(at(moved.x, moved.z), '옮긴 자리에서 막음'); assert.ok(!at(tree.x, tree.z), '옛 자리는 안 막음'); assert.ok(!at(bush.x, bush.z), '지운 덤불은 안 막음');
  T.setLayout(null); assert.equal(T.nature(), base, '되돌리면 처음 것');
});

test('442 L1 주민 격자: 옮긴 둘레만 다시 만든 것 = 같은 값으로 전체 다시 만든 것', { timeout: 120000 }, () => {
  let { T, Npcs } = fresh(); const n = T.nature(); const tree = n.trees.find((t) => Math.hypot(t.x, t.z) < 150 && t.s > 1); const bush = n.bushes[200];
  const edits = { rev: 1, moves: [{ key: T.layoutKey('trees', tree), x: tree.x + 2.5, z: tree.z + 1.5 }], removes: [T.layoutKey('bushes', bush)] };
  Npcs.buildGrid(); const before = Buffer.from(Npcs.packGrid());
  T.setLayout(edits); const cells = Npcs.regridAround([tree, { x: tree.x + 2.5, z: tree.z + 1.5 }, bush]); assert.ok(cells > 50);
  const part = Buffer.from(Npcs.packGrid()); assert.ok(!part.equals(before), '격자가 바뀜');
  ({ T, Npcs } = fresh()); T.setLayout(edits); Npcs.buildGrid(); const whole = Buffer.from(Npcs.packGrid());
  assert.ok(part.equals(whole), '둘레만 = 전체');
});

test('442 L1 서버 시작: DB의 layoutEdits를 읽어 덧입히고 화면에 같은 값을 줌, 없으면 빈 값', { timeout: 120000 }, async (t) => {
  const os = require('node:os'); const rmAtExit = require('../test-support/rm-at-exit'); const { boot } = require('../test-support/test-server');
  const { T } = fresh(); const tree = T.nature().trees[120]; const key = T.layoutKey('trees', tree);
  const empty = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'layout442-')); rmAtExit(empty);
  const a = await boot(t, empty); const none = (await a.req('/api/island/layout-edits')).data; assert.equal(none.rev, 0); assert.equal(none.edits, null);
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'layout442-')); rmAtExit(dir);
  const edits = { rev: 5, moves: [{ key, x: tree.x + 2, z: tree.z }], removes: ['bushes:9999.00:9999.00'] };
  await fs.promises.writeFile(path.join(dir, 'points.json'), JSON.stringify({ accounts: {}, ledger: [], island: { bags: {}, days: {}, world: { layoutEdits: edits } } }));
  const b = await boot(t, dir); const got = (await b.req('/api/island/layout-edits')).data;
  assert.equal(got.rev, 5); assert.deepEqual(got.edits.moves, edits.moves);
});

test('442 L1 서버 · 화면: DB가 준비된 뒤 요청 전에 덧입힘, 화면은 섬을 만들기 전에 같은 값', () => {
  const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8').replace(/\r\n/g, '\n'); const app = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(server, /bootMark\('points'\);\n\s*await applyLayoutEdits\(\)/, 'points 바로 뒤');
  assert.match(server, /worldValue\('layoutEdits'\)/); assert.match(server, /IslandNpcs\.regridAround\(points\)/); assert.match(server, /console\.log\(`\[layout\] rev=\$\{layoutApplied\.rev\} moved=/);
  assert.match(server, /pathname === '\/api\/island\/layout-edits'\) return sendJson\(res, 200, \{ ok: true, rev: layoutApplied\.rev, edits: layoutEditsNow \}\)/);
  assert.match(app, /setLayout\?\.\(layout\?\.edits \|\| null\)[^\n]*\n(?:[^\n]*pending[^\n]*\n)?\s*plaza\.controller = mod\.createPlaza/, '섬을 만들기 바로 전');
});
