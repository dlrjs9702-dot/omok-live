'use strict';
// 1.10.481 던지고 맞히기 공통 부품 (결정 229 A): the path off a wall (Rapier's ray and the circles agree), what it touched after how
// many bounces, and the server's look at a page's path (start by the thrower, length, bounces).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const { pathToFileURL } = require('node:url');
const T = require('../public/plaza/throw-hit.js');

const loadWalk = async () => { const tmp = path.join(os.tmpdir(), `rapier-walk-481-${process.pid}.mjs`); fs.copyFileSync(path.join(__dirname, '..', 'public', 'plaza', 'rapier-walk.js'), tmp); try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); } };

test('481 던지고 맞히기: a bounce off a wall, hits in order, the server check', async () => {
  const wall = { x: 0, z: 10, r: 2 }; const gone = { x: 0, z: 4, r: 1, off: true };
  const circles = T.castCircles([wall, gone], (o) => !o.off);
  const a = T.fly({ x: 0, z: 0 }, 0, 'shield', circles);
  assert.equal(a.bounces >= 1, true, 'bounced off the circle (the off one passed through)');
  assert.ok(Math.abs(a.path[1].z - 8) < 0.1, `met it at its near side: ${a.path[1].z}`);
  assert.ok(a.path[2].z < a.path[1].z, 'and came back');
  assert.ok(Math.abs(T.lengthOf(a.path) - T.KINDS.shield.range) < 0.2, 'its whole range');

  const { createRapierWalk } = await loadWalk();
  const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [wall, gone], blocks: (o) => !o.off });
  const r = T.fly({ x: 0, z: 0 }, 0, 'shield', (x, z, dx, dz, max) => w.castWall(x, 1.1, z, dx, dz, max));
  assert.ok(Math.abs(r.path[1].z - a.path[1].z) < 0.15, `Rapier's ray meets the same wall: ${r.path[1].z}`);
  assert.equal(r.bounces, a.bounces);
  w.free();

  const targets = [{ id: 'far', x: 0, z: 2, r: 0.4 }, { id: 'out', x: 5, z: 5, r: 0.4 }];
  const h = T.hits(a.path, targets, 'shield');
  assert.deepEqual(h.map((o) => [o.id, o.after]), [['far', 0]], 'touched on the way out, before any bounce; the other never');
  const back = T.hits([{ x: 0, z: 0 }, { x: 0, z: 8 }, { x: 0, z: 1 }], [{ id: 'b', x: 0.2, z: 3 }], 'shield');
  assert.equal(back[0].after, 0, 'the first touch counts (on the way out)');
  const onlyBack = T.hits([{ x: 0, z: 0 }, { x: 3, z: 8 }, { x: 6, z: 1 }], [{ id: 'b', x: 5.6, z: 2 }], 'shield');
  assert.equal(onlyBack[0].after, 1, 'met only after the bounce');

  assert.equal(T.check(a.path, 'shield', { x: 0.5, z: 0 }), null);
  assert.equal(T.check(a.path, 'shield', { x: 9, z: 0 }), 'TOO_FAR');
  assert.equal(T.check([{ x: 0, z: 0 }, { x: 0, z: 40 }], 'shield', { x: 0, z: 0 }), 'TOO_LONG');
  assert.equal(T.check([{ x: 0, z: 0 }, { x: 0, z: 1 }, { x: 0, z: 2 }, { x: 0, z: 3 }, { x: 0, z: 4 }, { x: 0, z: 5 }], 'shield', { x: 0, z: 0 }), 'BAD_PATH', 'more bounces than the kind has');
  assert.equal(T.check([{ x: 0, z: 0 }, { x: NaN, z: 1 }], 'shield', { x: 0, z: 0 }), 'BAD_PATH');
  assert.equal(T.check(a.path, 'rock', { x: 0, z: 0 }), 'BAD_KIND');
});
