'use strict';
// 1.10.446 D 주민 · 동물 (gamecenter-notes docs/issue-plan-20261128.md 5): D1 문제 기록 8c44250e 빛나가 둥둥 -- each motion file's clip named by the
// key it was asked for; D4 호랑이 엉덩이 등뼈 (assets 166 HANDOFF.md): the chest kept, the joints on the chest's path, the bend not piling up
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const glbJson = (file) => { const b = fs.readFileSync(file); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))); };

test('446 D1 빛나: assets 151의 Photo 동작 파일은 안 이름이 달라 -- 불러올 때 파일 키 이름으로', () => {
  const M = path.join(ROOT, 'public/assets/island/characters/motions');
  assert.equal(glbJson(path.join(M, 'Idle_Photo.glb')).animations[0].name, 'Idle_Dreamy', '(the files as they are -- why the loader names them)');
  const loader = read('public/plaza/asset-loader.js');
  assert.match(loader, /const keyOf = new Map\(Object\.entries\(\{ \.\.\.\(base\?\.clips \|\| \{\}\), \.\.\.\(preset\?\.clips \|\| \{\}\) \}\)\.map\(\(\[name, url\]\) => \[url, name\]\)\);/);
  assert.match(loader, /const name = keyOf\.get\(clipUrls\[i\]\); if \(!a \|\| !name \|\| a\.name === name\) return a; const named = a\.clone\(\); named\.name = name; return named;/);
});

/* (tigers-view.js with three from node_modules: its one import swapped; the tiger file without its pictures -- node draws no images) */
async function tigerKit() {
  const src = read('public/plaza/tigers-view.js').replace(/^import \* as THREE from '\/vendor\/three\/three\.module\.js';/m, `import * as THREE from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'node_modules/three/build/three.module.js')).href)};`);
  const tmp = path.join(os.tmpdir(), `tigers-view-446-${process.pid}.mjs`); fs.writeFileSync(tmp, src);
  const view = await import(pathToFileURL(tmp).href); fs.rmSync(tmp, { force: true });
  const THREE = await import('three'); const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js'); await MeshoptDecoder.ready;
  const b = fs.readFileSync(path.join(ROOT, 'public/assets/island/byeolmaru-v1/tiger.glb')); const n = b.readUInt32LE(12); const j = JSON.parse(b.subarray(20, 20 + n)); const data = b.subarray(28 + n);
  delete j.images; delete j.textures; delete j.samplers; for (const m of j.materials || []) { delete m.normalTexture; if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.baseColorTexture; }
  for (const k of ['extensionsUsed', 'extensionsRequired']) if (j[k]) j[k] = j[k].filter((x) => x !== 'EXT_texture_webp');
  const s = JSON.stringify(j); const js = Buffer.from(s + ' '.repeat((4 - (Buffer.byteLength(s) % 4)) % 4)); const out = Buffer.alloc(28 + js.length + data.length);
  out.write('glTF'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(js.length, 12); out.write('JSON', 16); js.copy(out, 20); out.writeUInt32LE(data.length, 20 + js.length); out.write('BIN\0', 24 + js.length); data.copy(out, 28 + js.length);
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength), '');
  return { view, THREE, g };
}

test('446 D4 호랑이 휘기: 굽은 길에서 가슴은 제자리 · 엉덩이 관절은 길 위 · 매 프레임 되돌려 쌓이지 않음', async () => {
  const { view, THREE, g } = await tigerKit();
  /* (as the game: the holder's root turned by yaw, the model in it at 2.4x and turned half round -- island-assets 'byeolmaru.tiger') */
  const c = { root: new THREE.Group() }; g.scene.scale.setScalar(2.4); g.scene.rotation.y = Math.PI; c.root.add(g.scene);
  const mixer = new THREE.AnimationMixer(g.scene); const walk = mixer.clipAction(g.animations.find((a) => a.name === 'Walk')); walk.play();
  const bend = view.bender(c, 'ure'); const bones = {}; c.root.traverse((o) => { if (o.isBone && !bones[o.name]) bones[o.name] = o; });
  /* (a circle of 6 m, its centre at +x: from the origin heading +z, the way along it the yaw) */
  const R = 6; const at = (k) => { const th = k * 0.02; return { x: R - R * Math.cos(th), z: R * Math.sin(th), yaw: Math.atan2(Math.sin(th), Math.cos(th)) }; };
  let last = null; const w = new THREE.Vector3();
  for (let k = 0; k < 400; k += 1) {
    const p = at(k); c.root.position.set(p.x, 0, p.z); c.root.rotation.set(0, p.yaw, 0);
    c.beforeMix(); mixer.update(1 / 60); c.afterMix(); c.root.updateMatrixWorld(true);
    const chest0 = bones.Chest.getWorldPosition(new THREE.Vector3());
    last = bend(1 / 60, p.yaw, 'Walk');
    const chest1 = bones.Chest.getWorldPosition(w);
    assert.ok(chest0.distanceTo(chest1) < 1e-3, `chest kept (${chest0.distanceTo(chest1)})`);
  }
  /* (the chest constant: 0.518 m ahead of the root along the yaw -- where the path is read) */
  const p = at(399); const chestAt = bones.Chest.getWorldPosition(new THREE.Vector3());
  assert.ok(Math.hypot(chestAt.x - (p.x + Math.sin(p.yaw) * 0.518), chestAt.z - (p.z + Math.cos(p.yaw) * 0.518)) < 0.12, 'chest where the path reads it');
  /* (R 6: the bends within the limits, the rear swung to the tiger's right on a right turn: + by bend()'s sign; the hips joint near the circle) */
  assert.ok(last && last.w === 1 && Math.abs(last.c) <= 12 && Math.abs(last.s) <= 15 && Math.abs(last.t) <= 30, JSON.stringify(last));
  assert.ok(Math.abs(last.s) > 3, `bent at all (${JSON.stringify(last)})`);
  const hips = bones.Hips.getWorldPosition(new THREE.Vector3()); const off = Math.abs(Math.hypot(hips.x - R, hips.z) - R);
  const flat = new THREE.Vector3(); { const q = at(399); flat.set(q.x - Math.sin(q.yaw) * 1.79, 0, q.z - Math.cos(q.yaw) * 1.79); }
  const offFlat = Math.abs(Math.hypot(flat.x - R, flat.z) - R);
  assert.ok(off < offFlat, `hips nearer the path than unbent (${off.toFixed(3)} vs ${offFlat.toFixed(3)})`);
  /* (the bones put back: the same as kept after the update -- a second frame's bend from there is the same, not twice) */
  const once = bones.Hips.quaternion.clone(); c.beforeMix(); c.afterMix(); bend(0, at(399).yaw, 'Walk'); c.root.updateMatrixWorld(true);
  assert.ok(bones.Hips.quaternion.angleTo(once) < 0.02, `no pile-up (${bones.Hips.quaternion.angleTo(once)})`);
  /* (no fresh keep, no bend: a frame the mixer skipped -- hidden -- never bends twice) */
  assert.equal(bend(1 / 60, at(399).yaw, 'Walk'), null);
  /* (lying down: weight to 0) */
  for (let k = 0; k < 20; k += 1) { c.beforeMix(); mixer.update(1 / 60); c.afterMix(); last = bend(1 / 60, at(399).yaw, 'Nap') || last; }
  assert.equal(last.w, 0);
});

test('446 D4 화면: 믹서 앞뒤로 뼈를 되돌리고 저장 · 매 프레임 휘기', () => {
  const loader = read('public/plaza/asset-loader.js'); const v = read('public/plaza/tigers-view.js');
  assert.match(loader, /c\.beforeMix\?\.\(\); c\.mixer\.update\(dt\); c\.afterMix\?\.\(\);/);
  assert.match(v, /c\.bend = bender\(c, id\);/); assert.match(v, /h\.bent = h\.c\.bend\(dt, h\.yaw, h\.c\.now\) \|\| h\.bent;/);
  assert.match(v, /const BEND_LIM = \{ c: 12, s: 15, t: 30 \};/);
});
