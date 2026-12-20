'use strict';
// 엔진 ② ① (461, 12-18): a column only as tall as the thing drawn over it (setTop) -- a flyer over a low thing passes it; walking into it
// stops as ever; a thing with no top known, and the switch off, a column through any height as before.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs'); const os = require('node:os');

const load = async () => { const tmp = path.join(os.tmpdir(), `rapier-tops-${process.pid}.mjs`); fs.copyFileSync(path.join(__dirname, '..', 'public', 'plaza', 'rapier-walk.js'), tmp); try { return await import(pathToFileURL(tmp).href); } finally { fs.rmSync(tmp, { force: true }); } };
const make = async (tops) => { const { createRapierWalk, REAL_TOPS } = await load(); const low = { x: 0, z: 3, r: 1 }; const tall = { x: 6, z: 3, r: 1 }; const w = await createRapierWalk({ load: () => import('@dimforge/rapier3d-compat'), radius: 0.45, solids: [low, tall], tops }); return { w, low, tall, REAL_TOPS }; };

test('461: off (?tops=0) -- a low thing still stops a flyer; 512: on by default', async () => {
  const { REAL_TOPS } = await load(); assert.equal(REAL_TOPS, true, '512: the switch ships on');
  const { w, low } = await make(false);
  w.setTop(low, 1.2); const [, z] = w.move(0, 0, 0, 5, 6); assert.ok(z < 2, `off: stopped at any height: ${z}`); w.free();
});

test('461: on -- over a low thing in the air, into it on foot; one with no top stays tall', async () => {
  const { w, low, tall } = await make(true);
  w.setTop(low, 1.2);
  const [, zf] = w.move(0, 0, 0, 5, 3); assert.ok(zf > 4.9, `flying 3 m up passes over its 1.2 m top: ${zf}`);
  const [, zw] = w.move(0, 0, 0, 5, 0); assert.ok(zw < 2, `walking stops at it: ${zw}`);
  const [, zt] = w.move(6, 0, 6, 5, 6); assert.ok(zt < 2, `no top known: a column through any height: ${zt}`);
  w.setTop(low, 0.5); const [, zf2] = w.move(0, 0, 0, 5, 0.6); assert.ok(zf2 < 2, `a lower model later keeps the higher top: ${zf2}`);
  w.setTop(tall, 8); const [, zt2] = w.move(6, 0, 6, 5, 6); assert.ok(zt2 < 2, `an 8 m top still stops a flyer at 6 m: ${zt2}`); w.free();
});
