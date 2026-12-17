'use strict';
// 12-18 총괄 A (엔진 ②): a model added or taken away far off does not step the world before my next walk step -- only a query whose box
// meets it does; a model added in my way still stops that very step (not a frame late), and a query over the far one sees it.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs'); const os = require('node:os');

const load = async () => { const tmp = path.join(os.tmpdir(), `rapier-lazy-${process.pid}.mjs`); fs.copyFileSync(path.join(__dirname, '..', 'public', 'plaza', 'rapier-walk.js'), tmp); try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); } };
/* (a block hx x hz, 0.5 to 1.5 m up -- in the body's band -- its 8 corners) */
const block = (x, z, hx, hz) => { const p = []; for (const a of [-hx, hx]) for (const b of [-hz, hz]) for (const y of [0.5, 1.5]) p.push(x + a, y, z + b); return new Float32Array(p); };

test('A: far models wait, near ones block at once', async () => {
  const { createRapierWalk } = await load();
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [{ x: 0, z: 8, r: 1 }] });
  assert.ok(w, 'loaded');
  w.move(0, 0, 0, 0.1); const s0 = w.stats().steps; assert.ok(s0 >= 1, 'the first query steps');
  const far = w.addModel(block(100, 100, 1, 1), [{ x: 100, z: 100, r: 1 }]); assert.ok(far);
  for (let k = 0; k < 5; k += 1) w.move(0, 0, 0, 0.1);
  assert.equal(w.stats().steps, s0, 'a far model: no step for my walk'); assert.ok(w.stats().pending > 0, 'it waits');
  const wall = w.addModel(block(0, 3, 1.2, 0.2), [{ x: 0, z: 3, r: 1.2 }]); assert.ok(wall);
  const [, z1] = w.move(0, 0, 0, 5); assert.ok(z1 < 3 - 0.2 - 0.4, `a model in my way stops this very step: ${z1}`);
  assert.ok(w.stats().steps > s0, 'stepped for it'); assert.equal(w.stats().pending, 0, 'all settled at that step');
  assert.equal(w.clearAt(100, 100), false, 'the far one is there for a query over it');
  const far2 = w.addModel(block(-100, 100, 1, 1), [{ x: -100, z: 100, r: 1 }]); const s1 = w.stats().steps;
  w.move(0, 0, 0.2, 0); assert.equal(w.stats().steps, s1, 'again no step near me');
  const hit = w.castWall(-100, 1, 90, 0, 1, 20); assert.ok(hit && hit.d > 8 && hit.d < 9.1, `a ray toward it steps and meets it: ${hit?.d}`);
  w.removeModel(far2); w.move(0, 0, 0.2, 0); assert.equal(w.stats().steps, s1 + 1, 'a far removal: no step near me either');
  assert.equal(w.clearAt(-100, 100), true, 'gone for a query over it');
  assert.equal(w.clearAt(0, 8), false, 'the circle as ever'); w.free();
});
