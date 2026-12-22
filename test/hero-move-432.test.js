'use strict';
// 432~438 변신 이동 능력: Iron Man's inertia, the engine, the nearest shore (public/plaza/hero-move.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../public/plaza/hero-move.js');

const run = (s, wish, secs, dt = 1 / 60) => { for (let t = 0; t < secs - 1e-9; t += dt) s = H.inertiaStep(s, wish, dt); return s; };
const still = { yaw: 0, speed: 0, vx: 0, vz: 0 };

test('아이언맨: 2초에 최고 16 m/s, 손 떼면 4초 밀려 나가 멈춤', () => {
  const top = run(still, 0, 2);
  assert.ok(Math.abs(top.speed - H.IRON.top) < 0.2, `2 s: ${top.speed}`);
  assert.ok(run(still, 0, 1).speed < 9, 'not at the top in 1 s');
  const coast = run(top, null, 2);
  assert.ok(coast.speed > 6 && coast.speed < 10, `2 s let go: ${coast.speed}`);
  assert.ok(run(top, null, 4.1).speed === 0, 'stopped after 4 s');
});

test('아이언맨: 초당 70°만 돌고, 돌 때 바깥으로 밀림', () => {
  const top = run(still, 0, 3);
  const half = run(top, Math.PI / 2, 0.5);
  assert.ok(Math.abs(half.yaw - (35 * Math.PI) / 180) < 0.02, `0.5 s turn: ${(half.yaw * 180) / Math.PI}°`);
  const way = Math.atan2(half.vx, half.vz);
  assert.ok(way < half.yaw - 0.05, 'the velocity lags the heading (swings out)');
  const done = run(top, Math.PI / 2, 4);
  assert.ok(Math.abs(done.yaw - Math.PI / 2) < 1e-6, 'gets there and stops turning');
});

test('엔진: 60초 날기, 땅에 서 있을 때만 20초에 가득', () => {
  let e = 1; for (let t = 0; t < 30; t += 1) e = H.engineStep(e, 1, true, false);
  assert.ok(Math.abs(e - 0.5) < 1e-9);
  for (let t = 0; t < 40; t += 1) e = H.engineStep(e, 1, true, false);
  assert.equal(e, 0);
  assert.equal(H.engineStep(0.3, 5, false, false), 0.3, 'in the air, landing or not on ground: no fill');
  for (let t = 0; t < 20; t += 1) e = H.engineStep(e, 1, false, true);
  assert.ok(Math.abs(e - 1) < 1e-9);
});

test('바다에 빠지면 가장 가까운 바닷가, 2 m 안쪽', () => {
  const land = (x) => x >= 40; /* (the shore: x = 40, land east) */
  const p = H.nearestShore(0, 0, (x) => land(x));
  assert.ok(p && p.x >= 42 && Math.abs(p.z) < 1, JSON.stringify(p));
  assert.equal(H.nearestShore(0, 0, () => false, 20), null);
});

test('439 A 비행 고도: 바다 기준 높이 유지, 높은 땅은 땅+1 m로 밀어 올림, 상한 땅+12 m, 낮은 땅 위에선 초당 1 m 활공', () => {
  const step = (abs, g, secs, climb = false, down = false) => { for (let t = 0; t < secs - 1e-9; t += 1 / 60) abs = H.altStep(abs, g, 1 / 60, climb, down); return abs; };
  assert.equal(step(20, 10, 2), 20, 'held: the same y over lower ground within 12 m');
  assert.ok(Math.abs(step(20, 19.5, 1) - 20.5) < 0.01, 'a hill: pushed up to ground + 1 m');
  assert.ok(step(20, 19.5, 0.2) > 20.3, 'within ~0.2 s');
  assert.ok(Math.abs(step(0, 0, 10, true) - 12) < 1e-9, 'SPACE: to ground + 12 m, no more');
  const glide = step(30, 0, 3); assert.ok(Math.abs(glide - 27) < 0.05, `off a cliff: 1 m/s down (${glide})`);
  assert.ok(Math.abs(step(30, 0, 30) - 12) < 1e-9, 'down to the cap, then held');
  assert.equal(step(5, 0, 3, false, true), 0, 'Shift: down to the ground (landing)');
});

test('434 슈퍼맨: 0.8초에 13 m/s, 초당 200°, 손 떼면 금방 멈춤, 옆 밀림 거의 없음', () => {
  const C = H.CAPE;
  const runC = (s, wish, secs) => { for (let t = 0; t < secs - 1e-9; t += 1 / 60) s = H.inertiaStep(s, wish, 1 / 60, C); return s; };
  const top = runC(still, 0, 0.8); assert.ok(Math.abs(top.speed - 13) < 0.3, `0.8 s: ${top.speed}`);
  assert.equal(runC(top, null, 0.65).speed, 0, 'stopped within 0.6 s');
  const half = runC(runC(still, 0, 2), Math.PI / 2, 0.25); assert.ok(Math.abs(half.yaw - (50 * Math.PI) / 180) < 0.02, `0.25 s: ${(half.yaw * 180) / Math.PI}°`);
  assert.ok(Math.abs(Math.atan2(half.vx, half.vz) - half.yaw) < 0.05, 'the velocity keeps up with the heading');
});

test('435 배트맨: 2.5초에 20 m/s, 초당 90°, 커브에서 밀려 나감, 늪 8 m/s', () => {
  const C = H.CAR; let s = { yaw: 0, speed: 0, vx: 0, vz: 0 };
  for (let t = 0; t < 2.5 - 1e-9; t += 1 / 60) s = H.inertiaStep(s, 0, 1 / 60, C);
  assert.ok(Math.abs(s.speed - 20) < 0.3, `2.5 s: ${s.speed}`);
  let q = s; for (let t = 0; t < 0.5 - 1e-9; t += 1 / 60) q = H.inertiaStep(q, Math.PI / 2, 1 / 60, C);
  assert.ok(Math.abs(q.yaw - Math.PI / 4) < 0.02, `0.5 s: ${(q.yaw * 180) / Math.PI}°`);
  assert.ok(Math.atan2(q.vx, q.vz) < q.yaw - 0.05, 'slides out: the velocity behind the nose');
  assert.ok(C.swamp < C.top && C.swamp > 4.3, 'the swamp: slower, still past a bike');
  const Q = require('../lib/island-quests.js'); const step = { ms: 60000, points: [{ x: 0, z: 0 }, { x: 999, z: 0 }], r: 5 }; const run = { at: 0, next: 1, last: { x: 0, z: 0, t: 0 } };
  assert.equal(Q.lapCheck(run, step, { x: 130, z: 0 }, 5000).error, 'LAP_FAST', '18 m/s cap (×1.25) without heroMove');
  assert.equal(Q.lapCheck(run, step, { x: 130, z: 0 }, 5000, 20).error, undefined, '20 under heroMove');
});

test('436 캡틴: 달리기 12, 돌진 18 m/s 1.5초, 5초마다', () => {
  const C = H.CAP; assert.equal(C.run, 12); assert.equal(C.dash, 18);
  assert.ok(H.dashOn(1000, 2400) && !H.dashOn(1000, 2500), '1.5 s of dash');
  assert.ok(!H.dashReady(1000, 5999) && H.dashReady(1000, 6000), 'once in 5 s');
  assert.ok(H.dashReady(-Infinity, 0), 'the first one at once');
});

test('437 스파이더맨: 그네 3초 48 m, 가장 낮을 때 22 m/s · 평균 16, 끝 땅+15, 중간 땅+2.5, 방향 그대로', () => {
  const S = H.SWING; const flat = () => 0; const sw = H.swingStart(0, 0, 15, Math.PI / 2, flat);
  const v = (u) => { const a = H.swingAt(sw, u); const b = H.swingAt(sw, u + 1e-4); return Math.hypot(b.x - a.x, b.z - a.z) / (1e-4 * S.T); };
  assert.ok(Math.abs(v(0.5) - 22) < 0.1, `bottom ${v(0.5)}`); assert.ok(Math.abs(v(0) - 10) < 0.1, `ends ${v(0)}`);
  const end = H.swingAt(sw, 1); assert.ok(Math.abs(end.x - 48) < 1e-6 && Math.abs(end.z) < 1e-6, 'the way held (east)'); assert.ok(Math.abs(end.y - 15) < 1e-6, 'its end at ground + 15');
  assert.ok(Math.abs(H.swingAt(sw, 0.5).y - 2.5) < 1e-6, 'low over the ground + 2.5'); assert.ok(sw.anchor.y > 15 && Math.abs(sw.anchor.x - 24) < 1e-6, 'the anchor over the low point'); { const hi = H.swingStart(0, 0, 35, Math.PI / 2, () => 0); assert.ok(hi.anchor.y >= 38, 'a swing from 35 m: its pivot over that start'); }
  const hill = (x) => (x > 30 ? 10 : 0); const up = H.swingStart(0, 0, 3, Math.PI / 2, hill); assert.ok(Math.abs(H.swingAt(up, 1).y - 25) < 1e-6, 'the end over a rise');
});

// 사용자 12-21: turning or pressing the reverse way made 아이언맨 · 배트맨 suddenly much faster -- the slide added on top of the full speed
test('변신 이동: 꺾거나 반대로 눌러도 속도 크기가 최고 속도를 넘지 않음', () => {
  const H = require('../public/plaza/hero-move.js');
  for (const P of [H.IRON, H.CAR, H.CAPE]) for (const wish of [Math.PI / 2, Math.PI, -Math.PI / 2, (3 * Math.PI) / 4]) {
    let s = { yaw: 0, speed: P.top, vx: 0, vz: P.top };
    for (let i = 0; i < 300; i += 1) { s = H.inertiaStep(s, wish, 1 / 60, P); assert.ok(Math.hypot(s.vx, s.vz) <= P.top + 1e-9, `${P.top} ${wish} ${Math.hypot(s.vx, s.vz)}`); }
  }
});

// 네온 785 #1: the speed kept with the cut -- a hard turn at the top, then let go: it coasts down from what is left along the heading
test('변신 이동: 꺾어 자른 뒤 speed도 진행 방향 성분으로 줄어 놓으면 바로 감속', () => {
  const H = require('../public/plaza/hero-move.js');
  let s = { yaw: 0, speed: 16, vx: 0, vz: 16 };
  for (let i = 0; i < 30; i += 1) s = H.inertiaStep(s, Math.PI / 2, 1 / 60, H.IRON);
  const along = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  assert.ok(Math.abs(s.speed - along) < 1e-9, `speed ${s.speed} along ${along}`);
  assert.ok(s.speed < 16, `cut below the top on the turn (${s.speed})`);
});

// 사용자 12-21 역분사 멈춤: the reverse key while moving stops the hero in about 0.5 s (not at once), the heading held, then it goes the new way
test('변신 이동: 반대로 누르면 약 0.5초에 멈춘 뒤 그쪽으로 감', () => {
  const H = require('../public/plaza/hero-move.js');
  for (const P of [H.IRON, H.CAR, H.CAPE]) {
    let s = { yaw: 0, speed: P.top, vx: 0, vz: P.top }; let t = 0;
    while (Math.hypot(s.vx, s.vz) > 0.01 && t < 3) { s = H.inertiaStep(s, Math.PI, 1 / 60, P); t += 1 / 60; if (s.speed > 0) { assert.equal(s.brake, true); assert.ok(Math.abs(s.yaw) < 1e-9, 'heading held while braking'); } }
    assert.ok(t > 0.4 && t < 0.6, `${P.top}: stopped in ${t.toFixed(2)} s`);
    for (let i = 0; i < 120; i += 1) s = H.inertiaStep(s, Math.PI, 1 / 60, P);
    assert.ok(s.vz < -1, `${P.top}: then away the other way (${s.vz.toFixed(1)})`);
  }
});

// 네온 hero-brake #1 · #2: the same stop at any frame rate, and never over the top (a slide taken into the swamp) while braking
test('변신 이동: 역분사 정지 거리는 프레임과 상관없이 같고, 늪에서도 최고 속도를 안 넘음', () => {
  const H = require('../public/plaza/hero-move.js');
  for (const P of [H.IRON, H.CAR, H.CAPE]) {
    const stop = (fps) => { let s = { yaw: 0, speed: P.top, vx: 0, vz: P.top }; let d = 0; for (let i = 0; i < fps; i += 1) { s = H.inertiaStep(s, s.speed > 0 ? Math.PI : null, 1 / fps, P); d += (s.mz ?? s.vz) / fps; } return d; };
    const want = (P.top * H.BRAKE.s) / 2; for (const fps of [20, 33, 60, 144]) assert.ok(Math.abs(stop(fps) - want) < 1e-6, `${P.top} at ${fps} fps: ${stop(fps)} m, not ${want}`);
  }
  const swamp = { ...H.CAR, top: H.CAR.swamp }; const slide = { yaw: 0, speed: 14, vx: 14, vz: 14 };
  for (const wish of [Math.PI, 0, null]) { const s = H.inertiaStep(slide, wish, 1 / 60, swamp); assert.ok(Math.hypot(s.vx, s.vz) <= swamp.top + 1e-9 && Math.hypot(s.mx ?? 0, s.mz ?? 0) <= swamp.top + 1e-9, `into the swamp, wish ${wish}: ${Math.hypot(s.vx, s.vz)}`); }
});
