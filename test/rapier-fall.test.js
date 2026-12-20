'use strict';
// 엔진 ② ② (348 A, 12-18): floorAt -- the floor under my feet for gravity: the ground, a shape's top up to a step over my feet
// (stepped onto), never a shape over a step (a wall), never a column with no real top; the switch ships off.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs'); const os = require('node:os');

const load = async () => { const tmp = path.join(os.tmpdir(), `rapier-fall-${process.pid}.mjs`); fs.copyFileSync(path.join(__dirname, '..', 'public', 'plaza', 'rapier-walk.js'), tmp); try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); } };
/* (a box hx x hz from y0 to y1 -- its 8 corners) */
const block = (x, z, hx, hz, y0, y1) => { const p = []; for (const a of [-hx, hx]) for (const b of [-hz, hz]) for (const y of [y0, y1]) p.push(x + a, y, z + b); return new Float32Array(p); };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.03, `${msg}: ${a} vs ${b}`);

test('348 A ②: the floor -- ground, a low top stepped onto, a tall one only from above, a column never', async () => {
  const { createRapierWalk, REAL_FALL, GRAVITY } = await load(); assert.equal(REAL_FALL, true, '512: the switch ships on'); assert.ok(GRAVITY > 0);
  const col = { x: 20, z: 0, r: 1 };
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [col], ground: (x) => (x > 30 ? 0.5 : 0) });
  w.addModel(block(0, 0, 1, 1, 0.3, 0.35), [{ x: 0, z: 0, r: 1 }]); /* (a low step, 0.35 m) */
  w.addModel(block(8, 0, 1, 1, 0.3, 1.0), [{ x: 8, z: 0, r: 1 }]); /* (a 1 m block) */
  near(w.floorAt(-5, 0, 0), 0, 'open ground');
  near(w.floorAt(0, 0, 0), 0.35, 'a low top stepped onto from the ground');
  near(w.floorAt(8, 0, 0), 0, 'a 1 m block is a wall from the ground, not a floor');
  near(w.floorAt(8, 0, 1.0), 1.0, 'standing on it: its top');
  near(w.floorAt(8, 0, 3), 1.0, 'falling from 3 m: lands on it');
  near(w.floorAt(20, 0, 3), 0, 'a column (no real top) is no floor');
  near(w.floorAt(35, 0, 2), 0.5, 'the ground function itself');
  w.addModel(block(-12, 0, 1, 1, 0.3, 0.35), [{ x: -12, z: 0, r: 1 }]); w.addModel(block(-11.8, 0, 0.2, 0.2, 0.3, 2.0), [{ x: -11.8, z: 0, r: 0.2 }]); /* (Codex P2 · 586: a stand and a post on it) */
  near(w.floorAt(-12, 0, 0.35), 0.35, 'on the stand by a post: still the stand');
  w.free();
});

test('484 A: rising under a table its top is no floor from below; standing on it, it is', async () => {
  const { createRapierWalk } = await load();
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, ground: () => 0 });
  w.addModel(block(0, 0, 1, 1, 1.1, 1.2), [{ x: 0, z: 0, r: 1 }]); /* (a table's top, 1.1 to 1.2 m) */
  near(w.floorAt(0, 0, 0.8 - 0.4 + 0.1), 0, 'feet at 0.8 under it (the page asks from feet - 0.3): no floor over my head');
  near(w.floorAt(0, 0, 1.2 - 0.4 + 0.1), 1.2, 'feet on it: its top');
  w.free();
});
