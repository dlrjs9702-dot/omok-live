'use strict';
// 1.10.464 Rapier 시험판: the switch (only ?physics=rapier), a failed load keeps the circles (null), and the walk itself
// stops at a circle, slides along it, and lets a switched-off circle (off / gate / hw) through.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const fs = require('node:fs'); const os = require('node:os');
const load = async () => { const tmp = path.join(os.tmpdir(), `rapier-walk-464-${process.pid}.mjs`); fs.copyFileSync(path.join(__dirname, '..', 'public', 'plaza', 'rapier-walk.js'), tmp); try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); } };

test('464 Rapier: switch, fallback, walk', async () => {
  const { wantRapier, createRapierWalk, RAPIER_URL } = await load();
  assert.equal(wantRapier('?physics=rapier'), true); assert.equal(wantRapier(''), false); assert.equal(wantRapier('?physics=circles'), false); assert.equal(wantRapier('?x=1&physics=rapier'), true);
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
