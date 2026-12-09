'use strict';
// 1.10.464 Rapier 시험판: the switch (only ?physics=rapier), a failed load keeps the circles (null), and the walk itself
// stops at a circle, slides along it, and lets a switched-off circle (off / gate / hw) through. 1.10.471 Rapier 1단계 a: a circle's model
// stands for it -- a hull (small) or its triangles (big: a door gap walked through), its column away and back when the model goes; what is
// above the body's band (a roof) or off lets me by.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const fs = require('node:fs'); const os = require('node:os');
const load = async () => { const tmp = path.join(os.tmpdir(), `rapier-walk-464-${process.pid}.mjs`); fs.copyFileSync(path.join(__dirname, '..', 'public', 'plaza', 'rapier-walk.js'), tmp); try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); } };

test('464 Rapier: switch, fallback, walk', async () => {
  const { wantRapier, createRapierWalk, RAPIER_URL } = await load();
  assert.equal(wantRapier('?physics=rapier'), true); assert.equal(wantRapier(''), true, '474: on by default'); assert.equal(wantRapier('?physics=circles'), false); assert.equal(wantRapier('?x=1&physics=rapier'), true);
  assert.equal(RAPIER_URL, '/vendor/rapier/rapier.mjs');
  const warn = console.warn; console.warn = () => {};
  try {
    assert.equal(await createRapierWalk({ load: async () => { throw new Error('404'); }, radius: 0.45 }), null, 'a failed load: null -- the circles stay');
    assert.equal(await createRapierWalk({ load: async () => ({}), radius: 0.45 }), null, 'not Rapier: null');
  } finally { console.warn = warn; }
  const off = { x: 0, z: -5, r: 1, off: true };
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [{ x: 0, z: 5, r: 1 }, off], shapes: [{ x: 10, z: 0, hx: 2, hz: 1, yaw: 0 }], blocks: (o) => !o.off });
  assert.ok(w, 'loaded'); assert.equal(w.count(), 3);
  const [, z1] = w.move(0, 0, 0, 5); assert.ok(z1 < 5 - 1.4 && z1 > 3, `stopped before the circle: ${z1}`);
  const [x2, z2] = w.move(0.2, 3.5, 1.2, 4.5); assert.ok(x2 > 0.5 && Math.hypot(x2, z2 - 5) >= 1.44, `slid along it: ${x2} ${z2}`);
  const [, z3] = w.move(0, 0, 0, -5); assert.equal(Math.round(z3 * 100) / 100, -5, 'an off circle lets me through');
  const [x4] = w.move(5, 0, 9, 0); assert.ok(x4 < 8 - 0.44, `the box stops me: ${x4}`);
  w.setTagged('yard', [{ x: 20, z: 0, r: 1 }]); assert.equal(w.count(), 4); const [x5] = w.move(15, 0, 20, 0); assert.ok(x5 < 19 - 0.44, `a tagged circle: ${x5}`);
  w.setTagged('yard', []); assert.equal(w.count(), 3); const [x6] = w.move(15, 0, 20, 0); assert.equal(Math.round(x6), 20, 'gone with its tag');
  w.free();
});

// a box's 12 triangles, as world x, y, z triples
const boxTris = (x0, x1, y0, y1, z0, z1) => {
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  return [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2].flatMap((i) => v[i]);
};

test('471 Rapier: models for their circles', async () => {
  const { createRapierWalk } = await load();
  const trunk = { x: 0, z: 5, r: 1.5 }; const house = { x: 20, z: 0, r: 3 }; const high = { x: -10, z: 0, r: 1 }; const shut = { x: 0, z: -10, r: 1, off: true };
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [trunk, house, high, shut], blocks: (o) => !o.off });
  assert.equal(w.columns(), 4);
  // a thin trunk (0.4 m) for a big circle (1.5): stopped at the trunk, not the circle
  const tm = w.addModel(new Float32Array(boxTris(-0.2, 0.2, 0, 3, 4.8, 5.2)), [trunk]); assert.equal(tm.kind, 'hull'); assert.equal(w.columns(), 3);
  const [, z1] = w.move(0, 0, 0, 5); assert.ok(z1 > 4.8 - 0.5 - 0.05 && z1 < 4.8 - 0.4, `at the trunk: ${z1}`);
  // a house front 8 m wide with a 1.2 m door gap in the middle: the gap walked through, the wall not
  const wall = [...boxTris(16, 19.4, 0, 3, -0.1, 0.1), ...boxTris(20.6, 24, 0, 3, -0.1, 0.1)];
  assert.equal(w.addModel(new Float32Array(wall), [house]).kind, 'mesh');
  const [, zd] = w.move(20, -2, 20, 2); assert.ok(zd > 1.9, `through the door: ${zd}`);
  const [, zw] = w.move(17.5, -2, 17.5, 2); assert.ok(zw < -0.5, `the wall stops me: ${zw}`);
  // a roof 2.5 m up (above the band): walked under; the same roof with my feet 1.5 m higher (a slope) blocks
  w.addModel(new Float32Array(boxTris(-11, -9, 2.5, 3, -1, 1)), [high]);
  const [x2] = w.move(-14, 0, -6, 0); assert.ok(x2 < -6.5 + 0.6 && x2 > -6.6, `under the roof: ${x2}`);
  const [x3] = w.move(-14, 0, -6, 0, 1.5); assert.ok(x3 < -11, `the roof at chest height stops me: ${x3}`);
  // an off circle's model lets me by
  w.addModel(new Float32Array(boxTris(-0.5, 0.5, 0, 2, -10.5, -9.5)), [shut]);
  const [, z4] = w.move(0, -6, 0, -14); assert.ok(z4 < -13.9, `off: through ${z4}`);
  assert.equal(w.addModel(new Float32Array(0), [trunk]), null, 'nothing in the band: nothing made');
  // the trunk's model gone (hidden, swapped): its circle's column back
  w.removeModel(tm); assert.equal(w.columns(), 1, "all four modelled, then the trunk's back");
  const [, z5] = w.move(0, 0, 0, 5); assert.ok(z5 < 5 - 1.5 - 0.4, `the circle again: ${z5}`);
  w.free();
});

test('472 Rapier: the ground from the height function -- a slope walked up, a cliff not', async () => {
  const { createRapierWalk } = await load();
  /* (flat to z 5, then 25° up to z 15; at x > 10 a cliff: 3 m up within 0.5 m) */
  const ground = (x, z) => (x > 10.5 ? 3 : x > 10 ? (x - 10) * 6 : 0) + Math.max(0, Math.min(z, 15) - 5) * Math.tan((25 * Math.PI) / 180);
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, ground });
  let x = 0; let z = 0; for (let k = 0; k < 120; k += 1) [x, z] = w.move(x, z, x, z + 0.12, ground(x, z));
  assert.ok(z > 14, `up the slope: ${z}`); assert.ok(w.tiles() >= 9, `tiles: ${w.tiles()}`);
  x = 6; z = 2; for (let k = 0; k < 60; k += 1) [x, z] = w.move(x, z, x + 0.12, z, ground(x, z));
  assert.ok(x < 10.2, `the cliff stops me: ${x}`);
  w.free();
});

test('472 Rapier: a 55° slope (under the 60° limit) is climbed, not stopped by the wall check', async () => {
  const { createRapierWalk } = await load();
  const ground = (x, z) => Math.max(0, Math.min(z, 8) - 3) * Math.tan((55 * Math.PI) / 180);
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, ground });
  let x = 0; let z = 0; for (let k = 0; k < 120; k += 1) [x, z] = w.move(x, z, x, z + 0.1, ground(x, z));
  assert.ok(z > 4, `up the 55° slope: ${z}`); assert.ok(w.clearAt(0, 5, ground(0, 5), 0.45), 'the wall check sees no wall on the slope');
  w.free();
});

test('473 Rapier: put down inside a model -- walked out of it, never through a wall behind it', async () => {
  const { createRapierWalk } = await load();
  const desk = { x: 0, z: 0, r: 1.5 }; const back = { x: 0, z: -1.6, r: 3 };
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [desk, back] });
  w.addModel(new Float32Array(boxTris(-1, 1, 0, 1.2, -0.5, 0.5)), [desk]); /* (a desk 2 x 1 m) */
  w.addModel(new Float32Array(boxTris(-6, 6, 0, 3, -1.25, -1.05)), [back]); /* (a wall 0.2 m thick just behind it) */
  let x = 0; let z = 0; for (let k = 0; k < 40; k += 1) [x, z] = w.move(x, z, x, z - 0.12);
  assert.ok(z > -1.05 + 0.4, `the wall behind holds: ${z}`);
  x = 0; z = 0; for (let k = 0; k < 40; k += 1) [x, z] = w.move(x, z, x, z + 0.12);
  assert.ok(z > 1.5, `out of the desk the other way: ${z}`);
  w.free();
});

test('474 Rapier: a circle inside a hollow model (no piece over its middle) keeps its column -- a gap in the wall leads nowhere', async () => {
  const { createRapierWalk } = await load();
  const inner = { x: 0, z: 0, r: 1.1 };
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [inner] });
  w.addModel(new Float32Array(boxTris(0.9, 1.1, -1, 1, 0.2, 1.8)), [inner]); /* (only a strip of wall at the circle's edge) */
  let x = -3; for (let k = 0; k < 30; k += 1) [x] = w.move(x, 0, x + 0.12, 0); assert.ok(x < -1.1 - 0.4 + 0.02, `stopped at the circle, not let in: ${x}`);
  w.free();
});

test('474 Rapier (#629 검토): one model for two circles covers both middles -- neither gets its column back', async () => {
  const { createRapierWalk } = await load();
  const a = { x: 0, z: 0, r: 1 }; const b = { x: 1.5, z: 0, r: 1 };
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [a, b] });
  w.addModel(new Float32Array(boxTris(-0.3, 1.8, 0, 2, -0.3, 0.3)), [a, b]); /* (a thin bar through both middles: the circles' sides open) */
  let x = -3; for (let k = 0; k < 60; k += 1) [x] = w.move(x, -1, x + 0.12, -1); assert.ok(x > 2.9, `walked past along the open side: ${x}`);
  w.free();
});

// 486 문제 기록 7cc5ed3a: a ring shown now and then (r 0, its size in `on`: the sled hill, the snow forts) -- made at its `on`, off while r is 0
test('486 Rapier: a now-and-then ring blocks once shown', async () => {
  const { createRapierWalk } = await load();
  const ring = { x: 0, z: 5, r: 0, on: 1 };
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [ring], blocks: (o) => !(o.on && !(o.r > 0)) });
  const [, z0] = w.move(0, 0, 0, 5); assert.equal(Math.round(z0 * 100) / 100, 5, 'hidden: walked through');
  ring.r = ring.on; const [, z1] = w.move(0, 0, 0, 5); assert.ok(z1 < 5 - 1.4 && z1 > 3, `shown: stopped before it: ${z1}`);
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'plaza', 'plaza-scene.js'), 'utf8');
  assert.match(src, /const blocksNow = \(o\) => !\(.*\|\| \(o\.on && !\(o\.r > 0\)\)\);/, 'the game asks the same');
  w.free();
});
