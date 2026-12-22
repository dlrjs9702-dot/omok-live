'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../public/plaza/island-terrain.js');
const P = require('../public/plaza/island-npcs.js');

// v1.10.12 배회 NPC: about 10 islanders on rounds worked out from fixed seeds -- the same on every screen and the
// server -- that stay on standable ground clear of buildings and trees, never turn straight back, stop for a while
// away from doors, and never jump.
test('배회 NPC: 27명(v1.10.216 근무표 C2: 주민 모두), 같은 시각이면 같은 자리, 설 수 있는 곳만, 순간이동 없음', () => {
  assert.equal(P.COUNT, require('../public/plaza/island-cast.js').RESIDENTS.length);
  for (let n = 0; n < P.COUNT; n += 1) {
    const r = P.round(n);
    assert.ok(r.period > 30 && Number.isFinite(r.period));
    let prev = P.at(n, 0);
    for (let ms = 100; ms <= r.period * 1000; ms += 100) {
      const p = P.at(n, ms);
      assert.ok(T.walkable(p.x, p.z), `n${n} ${ms}ms 설 수 있는 곳`);
      assert.ok(Math.hypot(p.x - prev.x, p.z - prev.z) <= r.speed * 0.1 + 0.01, `n${n} ${ms}ms 순간이동 없음`);
      prev = p;
    }
    const once = P.at(n, 123456789); const later = P.at(n, 123456789 + r.period * 1000 * 3);
    assert.ok(Math.hypot(once.x - later.x, once.z - later.z) < 1e-6, '같은 바퀴를 반복');
    for (const part of r.parts) for (const pt of part.pts) assert.ok(P.free(pt.x, pt.z) || part.moving === false, '건물·나무를 피함');
  }
});

// I8-2 (문제 기록 8회차 2 「주민들이 몰려있어」): every part of the day, an hour of it every 30 s, on a week's days (C2: those
// walking that day, island-roster walks -- about 15) -- never more than three islanders standing within 8 m of one (two
// passing by besides at most: four in all); and their homes spread over the island's four quarters
test('주민 고르게: 일주일 그날 걷는 주민, 반경 8 m 안 서 있는 사람 최대 3명(지나가는 사람까지 4명), 동네가 섬 네 구역에 퍼짐', () => {
  const R = require('../public/plaza/island-roster.js'); const Calendar = require('../public/plaza/island-calendar.js');
  try {
    for (const phase of ['day', 'morning', 'evening', 'night']) {
      P.setPhaseOf(() => phase); let worst = 0; let standing = 0; let when = '';
      for (let d = '2026-11-02'; d < '2026-11-09'; d = Calendar.addDays(d, 1)) {
        const set = Array.from({ length: P.COUNT }, (_, n) => n).filter((n) => R.walks(n, d));
        for (let ms = 0; ms <= 3600 * 1000; ms += 30000) {
          const ps = set.map((n) => P.at(n, ms));
          for (const p of ps) { const near = ps.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) <= 8); const k = near.filter((q) => !q.moving).length; if (near.length > worst || k > standing) when = `${d} ${ms / 1000}s`; worst = Math.max(worst, near.length); standing = Math.max(standing, k); }
        }
      }
      assert.ok(standing <= 3 && worst <= 4, `${phase}: ${when} 반경 8m 서 있는 ${standing}명·모두 ${worst}명`);
    }
  } finally { P.setPhaseOf(() => 'day'); }
  const stops = P.stopPlaces(); const mid = (vs) => vs.slice().sort((a, b) => a - b)[Math.floor(vs.length / 2)]; // (the island's quarters by where its walks are)
  const mx = mid(stops.map((p) => p.x)); const mz = mid(stops.map((p) => p.z));
  const quarter = (p) => (p.x >= mx ? 1 : 0) + (p.z >= mz ? 2 : 0);
  const per = [0, 0, 0, 0]; for (let n = 0; n < P.COUNT; n += 1) per[quarter(P.homeOf(n))] += 1;
  assert.ok(per.every((c) => c >= 3 && c <= 10), `구역별 동네 ${per}`); // (27 homes)
});

// (주민 길 격자를 서버에서) the grid packed in 2 bits a cell, taken by another screen: the same grid and the same rounds,
// with nothing made there but the connected parts; bytes of another size (another map) are refused
test('주민 길 격자를 서버에서: 싸서 받은 화면도 같은 격자·같은 바퀴', () => {
  const bytes = P.packGrid();
  delete require.cache[require.resolve('../public/plaza/island-npcs.js')];
  const Q = require('../public/plaza/island-npcs.js');
  assert.equal(Q.hasGrid(), false);
  assert.equal(Q.useGrid(bytes.slice(1)), false); assert.equal(Q.hasGrid(), false);
  const t0 = performance.now(); assert.equal(Q.useGrid(bytes), true); const took = performance.now() - t0;
  assert.ok(took < 200, `받아서 쓰기 ${Math.round(took)} ms`);
  assert.deepEqual(Q.packGrid(), bytes);
  for (let n = 0; n < P.COUNT; n += 1) assert.deepEqual(Q.round(n), P.round(n), `n${n}`);
});

// ... and the server hands it out: the same bytes (gzipped on the way), not sent again while unchanged (ETag 304), no login
test('주민 길 격자 API: 서버가 만든 그대로, 같으면 304', { timeout: 60_000 }, async (t) => {
  const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const net = require('node:net'); const { spawn } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'npc-grid-'));
  const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const proc = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dir, DATABASE_URL: '', ADMIN_PASSWORD: 'grid-test', NODE_ENV: 'test' }, stdio: 'ignore' });
  t.after(async () => {
    if (proc.exitCode === null && proc.signalCode === null) { const exited = new Promise((resolve) => proc.once('exit', resolve)); proc.kill('SIGTERM'); await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000).unref())]); }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  await require('../test-support/wait-ready').waitReady(base, proc); /* (364: up to 30 s -- the server starts in ~11 s on CI) */
  const res = await fetch(`${base}/api/island/npc-grid`, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(res.status, 200); assert.equal(res.headers.get('content-encoding'), 'gzip');
  // (as a page makes it: the train's stations and line clear their trees first -- island-train.js, loaded before
  // island-npcs.js in index.html and by the server; this file's own P is made without it)
  const { execFileSync } = require('node:child_process');
  const asPage = execFileSync(process.execPath, ['-e', "require('./public/plaza/island-train.js'); process.stdout.write(Buffer.from(require('./public/plaza/island-npcs.js').packGrid()).toString('base64'))"], { cwd: path.resolve(__dirname, '..') }).toString();
  assert.equal(Buffer.from(await res.arrayBuffer()).toString('base64'), asPage);
  const again = await fetch(`${base}/api/island/npc-grid`, { headers: { 'If-None-Match': res.headers.get('etag') } });
  assert.equal(again.status, 304);
});

test('배회 NPC: 서는 곳은 시설 입구에서 떨어져 있고, 왔던 곳으로 바로 돌아가지 않으며, 3~9초 쉰다', () => {
  for (let n = 0; n < P.COUNT; n += 1) {
    const r = P.round(n);
    const stops = r.parts.filter((p) => !p.moving);
    assert.ok(stops.length >= 5 && stops.length <= 7, `${n}: 정류 ${stops.length}`);
    for (const s of stops) {
      assert.ok(s.t1 - s.t0 >= 3 && s.t1 - s.t0 <= 9);
      for (const spot of Object.values(T.SPOTS)) assert.ok(Math.hypot(s.pts[0].x - spot.x, s.pts[0].z - spot.z) >= 8, '입구를 막지 않음');
    }
    for (let k = 2; k < stops.length; k += 1) assert.ok(Math.hypot(stops[k].pts[0].x - stops[k - 2].pts[0].x, stops[k].pts[0].z - stops[k - 2].pts[0].z) >= 10, '바로 되돌아가지 않음');
  }
  const spread = new Set(Array.from({ length: P.COUNT }, (_, n) => { const p = P.at(n, 1_000_000); return `${Math.round(p.x / 10)},${Math.round(p.z / 10)}`; }));
  assert.ok(spread.size >= 7, '한곳에 몰리지 않음');
});

test('배회 NPC: 닫힌 마지막 구간도 14~55m이며 주기 경계에서 바로 되돌아가지 않는다', () => {
  for (let n = 0; n < P.COUNT; n += 1) {
    const stops = P.round(n).parts.filter(p => !p.moving).map(p => p.pts[0]);
    for (let k = 0; k < stops.length; k += 1) {
      const a = stops[k], b = stops[(k + 1) % stops.length], next = stops[(k + 2) % stops.length];
      const distance = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(distance >= 14 && distance <= 55, `NPC${n} 구간${k}: ${distance.toFixed(3)}m`);
      assert.ok(Math.hypot(a.x - next.x, a.z - next.z) >= 10, `NPC${n} 구간${k}: 주기 경계 즉시 되돌림 없음`);
      assert.ok(P.findPath(a, b), `NPC${n} 구간${k}: 실제 연결 경로 있음`);
    }
  }
});


test('주민 대기: 모든 화면의 예약 위치를 유지하고 다른 사람은 회피하며 늦은 해제도 순간이동하지 않는다', () => {
  let held=true;
  const poseAt=(n,ms)=>n===0&&held ? {x:10,z:10,yaw:0,moving:false,held:true}
    : {x:n===0?10+(ms-1000)/1000:10.2,z:10,yaw:Math.PI/2,moving:n===0};
  const make=()=>P.createWalkers({walkable:()=>true,solidsNear:()=>[],poseAt});
  const a=make(), b=make(); a.add(0,0); b.add(0,0); a.add(1,0);
  for(let ms=0;ms<=1000;ms+=100) {
    a.step(ms,.1,[{x:10,z:10,r:.5}]); b.step(ms,.1);
    assert.equal(a.list[0].x,10); assert.equal(a.list[0].z,10);
    assert.equal(b.list[0].x,10); assert.equal(a.list[0].speed,0);
    assert.ok(Math.hypot(a.list[1].x-10,a.list[1].z-10)>=P.WALKER.SEP-.01);
  }
  held=false; a.step(10000,.1);
  assert.equal(a.resyncs(),0); assert.ok(Math.hypot(a.list[0].x-10,a.list[0].z-10)<=P.WALKER.TOP+.01);
});


test('주민 지정: 로컬 회피 위치에서 공용 대기 위치까지 속도 제한을 지켜 접근한다',()=>{
  let held=false;
  const walkers=P.createWalkers({walkable:()=>true,solidsNear:()=>[],poseAt:()=>
    ({x:held?14:10,z:10,yaw:Math.PI/2,moving:false,held})});
  const w=walkers.add(0,0);walkers.step(0,.1);held=true;
  for(let t=100;t<=1200;t+=100) {
    const x=w.x;walkers.step(t,.1);assert.ok(w.x-x<=P.WALKER.TOP*.1+.001);assert.equal(w.warped,false);
  }
  assert.equal(w.x,14);assert.equal(w.z,10);assert.equal(w.arrived,true);assert.equal(walkers.resyncs(),0);
});

// 문제 기록 3회차 후속 (#271 「못 고친 것」): the page makes the islanders' grid a few rows a frame -- the same grid as made in
// one go, in many pieces; and a way between two parts that never meet is found to be none at once (the 아침 rounds)
test('주민 길 격자: 조금씩 만들어도 한 번에 만든 것과 같고, 이어지지 않은 곳 사이 길은 바로 없음', () => {
  const fresh = () => { delete require.cache[require.resolve('../public/plaza/island-npcs.js')]; return require('../public/plaza/island-npcs.js'); };
  T.natureSolids(); // (worked out by the scene before; not the grid's own time)
  const A = fresh(); let slices = 0; while (!A.buildGridSlice(2)) slices += 1;
  const B = fresh(); const a = A.buildGrid(); const b = B.buildGrid();
  assert.ok(slices > 20, `slices ${slices}`);
  assert.deepEqual([Buffer.from(a.blocked).equals(Buffer.from(b.blocked)), Buffer.from(a.cost.buffer).equals(Buffer.from(b.cost.buffer)), Buffer.from(a.comp.buffer).equals(Buffer.from(b.comp.buffer))], [true, true, true]);
  const parts = new Map(); a.comp.forEach((c, id) => { if (c >= 0 && !parts.has(c)) parts.set(c, id); });
  assert.ok(parts.size > 1);
  const [p, q] = [...parts.values()]; const N = Math.sqrt(a.blocked.length); const E = (N * 1.5) / 2; const at = (id) => ({ x: -E + ((id % N) + 0.5) * 1.5, z: -E + (Math.floor(id / N) + 0.5) * 1.5 });
  const t0 = performance.now(); assert.equal(A.findPath(at(p), at(q)), null); assert.ok(performance.now() - t0 < 50);
  assert.deepEqual(A.round(3, 'morning'), B.round(3, 'morning'));
  // (CI #315) an islander held at a place in another part (a river between, no way round): there at once, not stuck on the
  // bank re-planning nothing every 1.5 s
  const to = at(q); let held = false;
  const walkers = A.createWalkers({ walkable: T.walkable, solidsNear: () => [], poseAt: () => (held ? { x: to.x, z: to.z, yaw: 0, moving: false, held: true } : { ...at(p), yaw: 0, moving: false }) });
  const w = walkers.add(0, 0); held = true;
  for (let ms = 100; ms <= 3000; ms += 100) walkers.step(ms, 0.1);
  assert.deepEqual([w.x, w.z, w.arrived, walkers.resyncs()], [to.x, to.z, true, 1]);
});

// v1.10.317 택시 C1 (notes docs/taxi-yield-20261109.md, 사용자 「큰길을 건너는 자리는 건널목 몇 곳으로 모아요」): no stopping place on the
// taxi road's middle; a round goes over the road only at a 건널목 (a bridge's deck aside -- the way over its stream); it never
// walks along the road's middle for long; nothing solid within 5 m of a 건널목
test('택시 C1: 멈출 자리는 택시 길 밖, 건너기는 건널목에서만, 길 가운데를 따라 걷지 않음, 건널목은 비움', () => {
  const X = require('../public/plaza/island-taxi.js'); const R = X.ROUTE;
  const near = (x, z) => { let b = { d: Infinity }; for (let i = 1; i < R.length; i += 1) { const [a, c] = [R[i - 1], R[i]]; const L = Math.hypot(c[0] - a[0], c[1] - a[1]); const u = Math.max(0, Math.min(1, ((x - a[0]) * (c[0] - a[0]) + (z - a[1]) * (c[1] - a[1])) / (L * L))); const px = a[0] + (c[0] - a[0]) * u; const pz = a[1] + (c[1] - a[1]) * u; const d = Math.hypot(x - px, z - pz); if (d < b.d) b = { d, side: Math.sign((c[0] - a[0]) * (z - a[1]) - (c[1] - a[1]) * (x - a[0])), x: px, z: pz }; } return b; };
  for (const s of P.stopPlaces()) assert.ok(near(s.x, s.z).d >= 1.5, `stop on the road ${s.x},${s.z}`);
  let along = 0; let worst = 0;
  for (let n = 0; n < P.COUNT; n += 1) {
    const pts = P.round(n).parts.filter((p) => p.moving).flatMap((p) => p.pts); let inAt = null; let run = 0; let side = null;
    for (let i = 1; i < pts.length; i += 1) { const a = pts[i - 1]; const b = pts[i]; const L = Math.hypot(b.x - a.x, b.z - a.z); for (let s = 0; s < L; s += 0.5) { const x = a.x + (b.x - a.x) * s / L; const z = a.z + (b.z - a.z) * s / L; const q = near(x, z);
      if (q.d < 1.45) { inAt ||= q; run += 0.5; continue; }
      if (q.d < 6) { if (inAt && side !== null && q.side !== side && !T.onBridge(inAt.x, inAt.z)) assert.ok(X.CROSSINGS.some((c) => Math.hypot(inAt.x - c.x, inAt.z - c.z) < 6), `${n} crossed at ${inAt.x.toFixed(1)},${inAt.z.toFixed(1)}`); side = q.side; }
      if (inAt && !T.onBridge(inAt.x, inAt.z)) { along += run; worst = Math.max(worst, run); } inAt = null; run = 0; } }
  }
  assert.ok(along < 80 + 10 * X.CROSSINGS.length && worst < 12, `along the road's middle ${along} m, longest ${worst} m`); /* (T1: twelve 건널목, each walked over -- the sum by their number; one long run still under 12 m) */
  const solids = [...T.natureSolids(), ...T.villageSolids(), ...(T.structureSolids?.() || [])];
  for (const c of X.CROSSINGS) for (const o of solids) if (!o.rail) /* (411: the bay's railing runs along the walk's edge -- a crossing comes up to it) */ assert.ok(Math.hypot(c.x - o.x, c.z - o.z) - (o.r || 0) > X.CROSS_CLEAR, `건널목 ${c.x},${c.z}: ${o.x.toFixed(1)},${o.z.toFixed(1)}`);
});

// 12-22 미리 나눠 만들기: the rounds of every part of the day and the insects' table made a few at a time -- asked for in the middle too -- are those made at once
test('산책길 · 곤충 자리: 나눠 만든 것이 한 번에 만든 것과 똑같음', () => {
  const file = require.resolve('../public/plaza/island-npcs.js'); const kept = require.cache[file];
  const fresh = () => { delete require.cache[file]; const m = require(file); require.cache[file] = kept; return m; };
  const phases = ['day', 'morning', 'evening', 'night']; const all = (m) => phases.map((p) => Array.from({ length: m.COUNT }, (_, n) => m.round(n, p)));
  const once = fresh(); const want = JSON.stringify(all(once)); const parts = fresh(); assert.ok(parts.useGrid(once.packGrid()));
  let turns = 0; while (!parts.warmRounds(0)) { turns += 1; if (turns === 9) parts.round(20, 'day'); if (turns === 12) parts.round(3, 'evening'); }
  assert.ok(turns > 50, `made in turns (${turns})`); assert.equal(JSON.stringify(all(parts)), want);
  const Insects = require('../lib/island-insects.js'); const T = require('../public/plaza/island-terrain.js');
  const g = Insects.spotSteps(T); let r = g.next(); let steps = 0; while (!r.done) { steps += 1; r = g.next(); } assert.ok(steps > 200); assert.deepEqual(r.value, Insects.spotsOf(T));
});
