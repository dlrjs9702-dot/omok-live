'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../public/plaza/asset-pipeline.js');
const { REGISTRY, WARDROBE } = require('../public/plaza/island-assets.js');

// 564 새 몸 꾸밈 (assets 228 · 232): a piece for the new body is an old item's, in its slot, dyed through the same materials
const materials = (url) => { const b = fs.readFileSync(path.join(__dirname, '..', 'public', url)); return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))).materials.map((m) => m.name); };
test('새 몸 꾸밈: 옛 아이템마다 하나, 같은 자리, 물들이는 재질이 새 파일에도 있음', () => {
  const ids = Object.keys(REGISTRY).filter((id) => id.startsWith('wear226.')); assert.ok(ids.length >= 77, `${ids.length}`);
  const items = new Set(Object.values(WARDROBE));
  for (const id of ids) {
    const old = `wear.${id.slice(8)}`; const e = REGISTRY[id]; assert.ok(items.has(old), `${id}: 아이템 있음`);
    assert.equal(e.fit.slot, REGISTRY[old].fit.slot, id); assert.deepEqual(e.dye, REGISTRY[old].dye, id); assert.equal(e.baked, true, id);
    for (const url of [e.url, e.low?.url].filter(Boolean)) for (const name of [].concat(e.dye || [])) assert.ok(materials(url).includes(name), `${url}: 염색 재질 ${name}`);
  }
});

test('새 몸의 동작은 모두 새 몸의 파일(옛 몸의 동작이면 말없이 뒤로 돌아 나옴)', () => {
  for (const id of ['character.player226', 'character.player228']) { const clips = Object.entries(REGISTRY[id].clips); assert.ok(clips.length > 100, id); for (const [name, url] of clips) assert.match(url, /\/motions\/P226_/, `${id} ${name}`); }
});

// a box from (-x, y0, -z) to (x, y1, z), the front +z
const box = (x, y0, y1, z) => { const c = [[-x, y0], [x, y0], [x, y1], [-x, y1]]; return [{ pos: Float32Array.from([...c.flatMap(([a, b]) => [a, b, z]), ...c.flatMap(([a, b]) => [a, b, -z])]), index: [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6] }]; };
test('새 몸 꾸밈 맞춤: 목걸이 · 망토는 옷 두께만큼 앞뒤로, 꼬리 · 모자 · 옷 없는 몸은 그대로, 옷 신발은 신발 꾸밈에 자리를 내줌', () => {
  const body = P.drapeBody(box(0.3, 0.7, 1.4, 0.1)); let made = 0; const field = P.drapeOver(body, box(0.3, 0.7, 1.4, 0.15)); const drape = () => { made += 1; return field; };
  const outfit = { id: 'o', fit: { slot: 'outfit', hideWith: { shoes: ['shoes', 'sole'] } } }; const part = (slot) => ({ id: slot, fit: { slot } });
  const fit = P.fitWardrobe226([outfit, ...['necklace', 'cape', 'tail', 'hat', 'shoes'].map(part)], drape);
  assert.deepEqual(fit.o.hide, ['shoes', 'sole']); for (const slot of ['tail', 'hat', 'shoes']) assert.deepEqual(fit[slot], { ops: [], hide: [] });
  const [pendant, chain, back] = [[0, 1.1, 0.11], [0.1, 1.3, 0], [0, 1, -0.12]]; const at = P.applyFit(Float32Array.from([...pendant, ...chain, ...back]), null, fit.necklace.ops).pos;
  assert.ok(Math.abs(at[2] - 0.16) < 1e-3, `앞 ${at[2]}`); assert.equal(at[5], 0); assert.ok(Math.abs(at[8] + 0.17) < 1e-3, `뒤 ${at[8]}`);
  assert.ok(JSON.stringify(fit.cape.ops).length < 80); // (the fitted geometry's key)
  const hem = P.applyFit(Float32Array.from([0.3, 0.5, -0.2]), null, fit.cape.ops).pos; assert.ok(Math.abs(hem[2] + 0.25) < 1e-3, `망토 끝 ${hem[2]}`); // (below the shirt: hanging from where it went out)
  made = 0; assert.deepEqual(P.fitWardrobe226([part('necklace'), part('shoes')], drape).necklace.ops, []); assert.deepEqual(P.fitWardrobe226([outfit, part('hat')], drape).o, { ops: [], hide: [] }); assert.equal(made, 0);
  const tail = P.applyFit(Float32Array.from([0, 1, -0.65]), null, P.sitOps('tail', 'male')).pos; assert.ok(Math.abs(tail[2] + 0.3) < 1e-6 && tail[1] > 1.3); // (seated: short of a bench's back)
  // seated: what hangs under the seat's top laid back on it -- 0.68 up a man's rest pose, 0.62 a woman's; the old body as it was
  const laid = (slot, body, y, name) => { const ops = P.sitOps(slot, body, name); return ops && P.applyFit(Float32Array.from([0, y, -0.2]), null, ops).pos; };
  for (const [body, top] of [['male', 0.684], ['female', 0.624]]) { const h = laid('cape', body, 0.4); assert.ok(h[1] >= top && h[1] < top + 0.01 && h[2] < -0.21 && h[2] > -0.25, `${body} ${h}`) /* (inside a chair's back, 0.24 behind) */; assert.equal(laid('cape', body, 0.8)[2], Math.fround(-0.2)); }
  assert.ok(laid('outfit', 'male', 0.4, 'cape_main')[1] > 0.68); assert.equal(P.sitOps('outfit', 'male', 'main'), null); assert.equal(P.sitOps('cape', undefined), null); assert.deepEqual(P.sitOps('tail', undefined), [P.TAIL_TUCK]);
});
