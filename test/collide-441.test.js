'use strict';
// 1.10.441 ④ C1 · C2 (gamecenter-notes docs/engine-borrow-feasibility-20261122.md §2-3, 결정 62 「5 B」): what blocks comes from one list --
// the server's (islanders, events, gathering) is the scene's, e2e dalmaru-walk checks every server circle blocks on the page; here the
// shared list's own rule (a log only where the scene sets it down) and the swept step
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const T = require('../public/plaza/island-terrain.js');

test('441 C1 막는 것 한 곳에서: 통나무는 화면이 놓는 자리(settledSpot)의 것만 막음 — 서버 목록에 화면에 없는 통나무 없음', () => {
  const n = T.nature(); const logs = n.logs || []; assert.ok(logs.length > 20, '통나무가 있음');
  const away = logs.filter((l) => !T.settledSpot(l.x, l.z)); const kept = logs.filter((l) => T.settledSpot(l.x, l.z));
  const solids = T.natureSolids(); const near = (o, l) => Math.hypot(o.x - l.x, o.z - l.z) < 1.2;
  for (const l of away) for (const o of T.logRounds(l)) assert.ok(!solids.some((s) => s.x === o.x && s.z === o.z && s.r === o.r), `놓이지 않은 통나무 (${l.x.toFixed(1)}, ${l.z.toFixed(1)})는 안 막음`);
  for (const l of kept.slice(0, 40)) assert.ok(solids.some((s) => near(s, l)), '놓인 통나무는 막음');
  const island = fs.readFileSync(path.join(__dirname, '../public/plaza/island.js'), 'utf8');
  assert.match(island, /for \(const l of N4\.logs\) if \(settled\(l\)\) for \(const o of T\.logRounds\(l\)\) solids\.push/, '화면도 같은 규칙');
  const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(server, /pathname === '\/api\/test\/island\/solids'/); assert.match(fs.readFileSync(path.join(__dirname, '../tests/e2e/dalmaru-walk.spec.js'), 'utf8'), /\/api\/test\/island\/solids[\s\S]*?solidsAt\(x, z, true\)/, 'e2e가 서버 원마다 화면에서 막는지 봄');
});

test('441 C2 쓸어 가며 검사: 0.3 m 넘는 한 걸음은 0.3 m마다 밀어냄 — 0.65 m 반 두께 벽을 0.69 m 걸음이 못 넘음', () => {
  const scene = fs.readFileSync(path.join(__dirname, '../public/plaza/plaza-scene.js'), 'utf8');
  assert.match(scene, /if \(stepLen > 0\.3 && stepLen <= 3\) \{ const n = Math\.ceil\(stepLen \/ 0\.3\);[^\n]*for \(let k = 0; k < n; k \+= 1\) \[cx, cz\] = pushOut\(cx \+ sx, cz \+ sz\);/);
  /* the same sweep on a model fence: circles of r 0.65 every 0.6 m along x = 0, a walker of r 0.35 heading +x from x = -1.05 (just touching) */
  const fence = []; for (let z = -60; z <= 60; z += 0.6) fence.push({ x: 0, z, r: 0.65 }); const R = 0.35;
  const pushOut = (x, z) => { for (let pass = 0; pass < 3; pass += 1) { let moved = false; for (const s of fence) { let dx = x - s.x; let dz = z - s.z; let d = Math.hypot(dx, dz); const min = s.r + R; if (d >= min) continue; if (d < 1e-6) { dx = 1; dz = 0; d = 1; } x = s.x + (dx / d) * min; z = s.z + (dz / d) * min; moved = true; } if (!moved) break; } return [x, z]; };
  const once = (x, z, nx, nz) => pushOut(nx, nz);
  const swept = (x, z, nx, nz) => { const len = Math.hypot(nx - x, nz - z); if (len <= 0.3 || len > 3) return pushOut(nx, nz); const n = Math.ceil(len / 0.3); let cx = x; let cz = z; for (let k = 0; k < n; k += 1) [cx, cz] = pushOut(cx + (nx - x) / n, cz + (nz - z) / n); return [cx, cz]; };
  const walk = (move) => { let x = -1.05; let z = 0.3; for (let k = 0; k < 10; k += 1) [x, z] = move(x, z, x + 0.69 * 3, z); return x; };
  assert.ok(walk(once) > 0, '한 번만 보면 2 m 걸음이 벽을 넘음(그 전)');
  assert.ok(walk(swept) < 0, '쓸어 가면 벽 이쪽에 남음');
});
