'use strict';
// 1.10.447 D2 빛나 카메라 목걸이 (문제 기록 16615fe1, 결정 107 · 109 · 110 A, assets 184 HANDOFF): the five files as the bundle made them, the camera
// on its own Camera bone, Photo_Shoot named as it is asked for (2.6 s), and played where 빛나 takes a picture
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..'); const A = (p) => path.join(ROOT, 'public/assets/island', p);
const glbJson = (file) => { const b = fs.readFileSync(file); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))); };

test('447 D2 파일: 에셋 184의 빛나 4벌 · Photo_Shoot가 가져오기 목록 SHA와 같고, 카메라 뼈 · 찍기 동작 이름 · 길이', () => {
  const files = require('../tools/assets/island-models.json').files.filter((f) => /^neckcam184:/.test(f.src));
  assert.deepEqual(files.map((f) => f.out).sort(), ['characters/motions/Photo_Shoot.glb', 'characters/npc_walker_bitna_off.glb', 'characters/npc_walker_bitna_work.glb']);
  const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(A(p))).digest('hex');
  for (const f of files) { assert.equal(sha(f.out), f.sha256, f.out); if (f.lowSha256) assert.equal(sha(f.out.replace(/\.glb$/, '_low.glb')), f.lowSha256, `${f.out} low`); }
  for (const look of ['off', 'work']) for (const low of ['', '_low']) assert.ok(glbJson(A(`characters/npc_walker_bitna_${look}${low}.glb`)).nodes.some((n) => n.name === 'Camera'), `${look}${low} Camera bone`);
  const shoot = glbJson(A('characters/motions/Photo_Shoot.glb')); assert.equal(shoot.animations.length, 1); assert.equal(shoot.animations[0].name, 'Photo_Shoot');
});

test('447 D2 화면: 빛나는 Dreamy 걸음 + shoot, 사진 부탁의 고마움 · 낮에 서 있을 때 찍기', () => {
  const { REGISTRY } = require('../public/plaza/island-assets.js');
  for (const id of ['bitna_off', 'bitna_work']) { const p = REGISTRY[`character.walker.${id}`].preset; assert.equal(p.kind, 'Dreamy'); assert.equal(p.animations.shoot, 'Photo_Shoot'); assert.equal(p.clips.Photo_Shoot, '/assets/island/characters/motions/Photo_Shoot.glb'); }
  const scene = fs.readFileSync(path.join(ROOT, 'public/plaza/plaza-scene.js'), 'utf8');
  assert.match(scene, /if \(!\(o\.resident === 12 && o\.npc\.anim\?\.play\('shoot'\)\)\) emoteRun\(o\.npc, 'jumpjoy'\);/);
  assert.match(scene, /if \(!night && weatherKind !== 'rain' && w\.n === 12 && Math\.random\(\) < 0\.5 && c\.anim\?\.play\('shoot'\)\) \{ c\.idleFelt = 'shoot'; return; \}/);
});
