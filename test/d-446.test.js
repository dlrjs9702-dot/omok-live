'use strict';
// 1.10.446 D 주민 · 동물 (gamecenter-notes docs/issue-plan-20261128.md 5): D1 문제 기록 8c44250e 빛나가 둥둥 -- each motion file's clip named by the
// key it was asked for; D4 호랑이 엉덩이 등뼈 (assets 166 HANDOFF.md): the chest kept, the joints on the chest's path, the bend not piling up.
// 447 Codex #601 ④: every preset's clips as they will be picked, and the bend on both tigers' High and Low files
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const glbJson = (file) => { const b = fs.readFileSync(file); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))); };

test('446 D1 동작 이름: 주민 프리셋이 고르는 동작마다 파일이 있고 안 이름이 그 이름 -- 로더도 요청한 이름으로 붙임', () => {
  const { REGISTRY } = require('../public/plaza/island-assets.js'); let n = 0;
  for (const [id, e] of Object.entries(REGISTRY)) {
    const p = e.preset; if (!p) continue;
    for (const clip of Object.values(p.animations)) {
      const url = p.clips[clip] || REGISTRY['character.base'].clips[clip]; assert.ok(url, `${id} ${clip}`);
      assert.equal(glbJson(path.join(ROOT, 'public', url)).animations[0].name, clip, `${id}: ${url}`); n += 1;
    }
  }
  assert.ok(n > 100, `${n} picks`);
  const loader = read('public/plaza/asset-loader.js');
  assert.match(loader, /const name = keyOf\.get\(clipUrls\[i\]\); if \(!a \|\| !name \|\| a\.name === name\) return a; const named = a\.clone\(\); named\.name = name; return named;/);
});

/* (tigers-view.js with three from node_modules: its one import swapped; a tiger file without its pictures -- node draws no images) */
let viewMod = null;
async function tigerKit(file) {
  if (!viewMod) { const src = read('public/plaza/tigers-view.js').replace(/^import \* as THREE from '\/vendor\/three\/three\.module\.js';/m, `import * as THREE from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'node_modules/three/build/three.module.js')).href)};`);
    const tmp = path.join(os.tmpdir(), `tigers-view-446-${process.pid}.mjs`); fs.writeFileSync(tmp, src); viewMod = await import(pathToFileURL(tmp).href); fs.rmSync(tmp, { force: true }); }
  const THREE = await import('three'); const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js'); await MeshoptDecoder.ready;
  const b = fs.readFileSync(path.join(ROOT, 'public/assets/island/byeolmaru-v1', file)); const n = b.readUInt32LE(12); const j = JSON.parse(b.subarray(20, 20 + n)); const data = b.subarray(28 + n);
  delete j.images; delete j.textures; delete j.samplers; for (const m of j.materials || []) { delete m.normalTexture; if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.baseColorTexture; }
  for (const k of ['extensionsUsed', 'extensionsRequired']) if (j[k]) j[k] = j[k].filter((x) => x !== 'EXT_texture_webp');
  const s = JSON.stringify(j); const js = Buffer.from(s + ' '.repeat((4 - (Buffer.byteLength(s) % 4)) % 4)); const out = Buffer.alloc(28 + js.length + data.length);
  out.write('glTF'); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(js.length, 12); out.write('JSON', 16); js.copy(out, 20); out.writeUInt32LE(data.length, 20 + js.length); out.write('BIN\0', 24 + js.length); data.copy(out, 28 + js.length);
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength), '');
  return { view: viewMod, THREE, g };
}

for (const [file, id] of [['tiger.glb', 'ure'], ['tiger_low.glb', 'ure'], ['tiger_angae.glb', 'angae'], ['tiger_angae_low.glb', 'angae']]) {
  test(`446 D4 호랑이 휘기 ${file}: 굽은 길에서 가슴은 제자리 · 엉덩이는 길 쪽 · 쌓이지 않음 · 건너뛴 자리는 잇지 않음`, async () => {
    const { view, THREE, g } = await tigerKit(file);
    /* (as the game: the holder's root turned by yaw, the model in it at 2.4x and turned half round -- island-assets 'byeolmaru.tiger') */
    const c = { root: new THREE.Group() }; g.scene.scale.setScalar(2.4); g.scene.rotation.y = Math.PI; c.root.add(g.scene);
    const mixer = new THREE.AnimationMixer(g.scene); mixer.clipAction(g.animations.find((a) => a.name === 'Walk')).play();
    const bend = view.bender(c, id); const bones = {}; c.root.traverse((o) => { if (o.isBone && !bones[o.name]) bones[o.name] = o; });
    /* (a circle of 6 m, its centre at +x: from the origin heading +z, the way along it the yaw) */
    const R = 6; const at = (k) => { const th = k * 0.02; return { x: R - R * Math.cos(th), z: R * Math.sin(th), yaw: th }; };
    const frame = (p, clip = 'Walk') => { c.root.position.set(p.x, 0, p.z); c.root.rotation.set(0, p.yaw, 0); c.beforeMix(); mixer.update(1 / 60); c.afterMix(); return bend(1 / 60, p.yaw, clip); };
    let last = null;
    for (let k = 0; k < 400; k += 1) {
      const p = at(k); c.root.position.set(p.x, 0, p.z); c.root.rotation.set(0, p.yaw, 0); c.beforeMix(); mixer.update(1 / 60); c.afterMix();
      const chest0 = bones.Chest.getWorldPosition(new THREE.Vector3()); last = bend(1 / 60, p.yaw, 'Walk');
      assert.ok(chest0.distanceTo(bones.Chest.getWorldPosition(new THREE.Vector3())) < 1e-3, 'chest kept');
    }
    assert.ok(last && last.w === 1 && Math.abs(last.c) <= 12 && Math.abs(last.s) <= 15 && Math.abs(last.t) <= 30 && Math.abs(last.s) > 3, JSON.stringify(last));
    const hips = bones.Hips.getWorldPosition(new THREE.Vector3()); const q = at(399); const back = id === 'ure' ? 1.79 : 1.43;
    const offFlat = Math.abs(Math.hypot(q.x - Math.sin(q.yaw) * back - R, q.z - Math.cos(q.yaw) * back) - R);
    assert.ok(Math.abs(Math.hypot(hips.x - R, hips.z) - R) < offFlat, 'hips nearer the path than unbent');
    /* (the bones put back each frame: the same bend again, not twice) */
    const once = bones.Hips.quaternion.clone(); c.beforeMix(); c.afterMix(); bend(0, q.yaw, 'Walk'); assert.ok(bones.Hips.quaternion.angleTo(once) < 0.02, 'no pile-up');
    assert.equal(bend(1 / 60, q.yaw, 'Walk'), null, 'no bend on a frame the mixer skipped');
    /* (Codex #601 ②: put 20 m off -- seen again after hiding -- the old path is not joined to the new place: straight) */
    const far = { x: q.x + 20, z: q.z, yaw: q.yaw }; const jump = frame(far); assert.ok(Math.abs(jump.c) + Math.abs(jump.s) + Math.abs(jump.t) < 0.5, `after a jump ${JSON.stringify(jump)}`);
    for (let k = 0; k < 20; k += 1) last = frame(q, 'Nap') || last; assert.equal(last.w, 0, 'lying down: none');
  });
}

test('446 D4 화면: 믹서 앞뒤로 뼈를 되돌리고 저장 · 매 프레임 휘기 · 뛰어오르기 덮치기는 매 프레임 서버 시각', () => {
  const loader = read('public/plaza/asset-loader.js'); const v = read('public/plaza/tigers-view.js');
  assert.match(loader, /c\.beforeMix\?\.\(\); c\.mixer\.update\(dt\); c\.afterMix\?\.\(\);/);
  assert.match(v, /c\.bend = bender\(c, id\);/); assert.match(v, /h\.bent = h\.c\.bend\(dt, h\.yaw, h\.c\.now\) \|\| h\.bent;/);
  assert.match(v, /const BEND_LIM = \{ c: 12, s: 15, t: 30 \};/);
  /* (Codex #601 ①: at 10 fps the mixer's 50 ms cap left the hop's Pounce half way -- its time from the server's clock every frame) */
  assert.match(v, /if \(a && st\.hop && st\.clip === 'Pounce'\) \{ a\.time = Math\.max\(0, Math\.min\(a\.getClip\(\)\.duration, \(\(tNow - st\.hop\.at\) \/ 1000\) \* HOP_RATE\)\); a\.timeScale = HOP_RATE; \}/);
});
