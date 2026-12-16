'use strict';
// 1.10.328 주민 성격별 동작 (assets 123 presets.json, gamecenter-notes docs/resident-motion-presets-20261114.md): each kind's
// islanders play its own Idle / SlowWalk / Walk (and Run, or the common Run; 어르신 run on their Walk, 노을 faster), the files
// there as the bundle made them, the speeds the loops were made for times each islander's size; the lean the looks' own
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { REGISTRY } = require('../public/plaza/island-assets.js');

const EXPECT = { // (presets.json: kind -> run clip, run rate, islanders and sizes)
  Elder: ['Walk_Elder', 1, { sea_grandpa: 1, kkotnim_work: 0.62, kkotnim_off: 0.62, neuti_work: 0.8, neuti_off: 0.8 }],
  ElderBrisk: ['Walk_ElderBrisk', 6.2 / 4.2, { noeul_granny: 1 }],
  Kid: ['Run_Kid', 1, { garam: 0.75, kongi_work: 0.45, kongi_off: 0.45 }],
  Formal: ['Run', 1, { useong_off: 1.15, danbi_work: 0.82, hansol_off: 0.95, saerom_work: 1.12, darae_off: 0.86, hangyeol_work: 0.78, ted_work: 1.04 }],
  Sleuth: ['Run', 1, { detective_oh: 1 }],
  Dreamy: ['Run', 1, { haram: 1, isol: 1, goeun_off: 0.88, garak_work: 1.22, bitna_off: 1.18, bitna_work: 1.18 }], /* (447 결정 110 A: 빛나 back from 151's Photo -- the camera on her chest, assets 184) */
  Brisk: ['Run_Brisk', 1, { barami: 1, daon: 1, cheori_off: 0.82, bawi_work: 1.28, handeul_off: 1.3 }],
};

test('주민 성격별 동작: 묶음마다 자기 Idle·느린 걸음·걸음(·달리기), 속도는 주민 크기만큼, 기울기는 그대로', () => {
  for (const [kind, [run, runRate, who]] of Object.entries(EXPECT)) {
    for (const [id, size] of Object.entries(who)) {
      const e = REGISTRY[`character.walker.${id}`]; assert.ok(e?.preset, `${id} preset`); const p = e.preset;
      const { shoot, ...gaits } = p.animations; assert.deepEqual(gaits, { idle: `Idle_${kind}`, slow: `SlowWalk_${kind}`, walk: `Walk_${kind}`, run }, id);
      assert.equal(shoot, id.startsWith('bitna_') ? 'Photo_Shoot' : undefined, `${id} shoot`); /* (447 D2 assets 184: 빛나's camera taken up) */
      for (const [k, v] of Object.entries({ slow: 1, walk: 4.2, run: 6.2 })) assert.ok(Math.abs(p.speeds[k] - v * size) < 1e-9, `${id} ${k}`);
      assert.deepEqual(p.rates, { slow: 1, walk: 1, run: runRate }, id);
      for (const clip of Object.values(p.animations)) assert.ok(p.clips[clip] || REGISTRY['character.base'].clips[clip], `${id} ${clip} loaded`);
    }
  }
  for (const id of ['bomi', 'duri']) /* (203: 물결 on his own bakes now -- the common names, his files) */ assert.equal(REGISTRY[`character.walker.${id}`].preset, undefined, `${id}: the common motions`);
  /* (392 A assets 200: 마루 his own 14 on the common names -- each file in the game folder and its sha as the bundle's) */
  const want = Object.fromEntries(require('../tools/assets/island-models.json').files.filter((f) => f.src.startsWith('maru200:07. Maru-in/05. Motions-M/')).map((f) => [path.basename(f.out, '.glb').replace(/^Maru_/, ''), f.sha256]));
  assert.equal(Object.keys(want).length, 14);
  for (const id of ['maru_off', 'maru_work']) { const p = REGISTRY[`character.walker.${id}`].preset; assert.deepEqual(p.animations, {}, id); assert.deepEqual(Object.keys(p.clips).sort(), Object.keys(want).sort(), id);
    for (const [n, url] of Object.entries(p.clips)) { assert.ok(REGISTRY['character.base'].clips[n], `${n}: a common name`); assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '../public', url))).digest('hex'), want[n], `${id} ${n}`); } }
  /* (413 A assets 200 · 201: 바람이 + 2무리 their own -- every file the bundle's bytes, their kind's gaits kept; 반디 마루's way) */
  const files = require('../tools/assets/island-models.json').files; const own = { barami: ['Barami', 19], noeul_granny: ['Noeul', 17], garam: ['Garam', 19], bandi_work: ['Bandi', 14], bandi_off: ['Bandi', 14], bawi_work: ['Bawi', 19], bawi_off: ['Bawi', 19], sea_grandpa: ['Haesong', 18],
    /* (202 3무리: 우성's 18 also 테드's, 단비's 18 also 다래 · 한솔 · 새롬's) */ useong_work: ['Useong', 18], useong_off: ['Useong', 18], ted_work: ['Useong', 18], danbi_work: ['Danbi', 18], danbi_off: ['Danbi', 18], darae_work: ['Danbi', 18], darae_off: ['Danbi', 18], hansol_work: ['Danbi', 18], hansol_off: ['Danbi', 18], saerom_work: ['Danbi', 18], saerom_off: ['Danbi', 18],
    /* (203 4무리: 빛나's common ones 단비's files, her camera the game's Photo_Shoot) */ kkotnim_work: ['Kkotnim', 18], kkotnim_off: ['Kkotnim', 18], mulgyeol_work: ['Mulgyeol', 15], mulgyeol_off: ['Mulgyeol', 15], handeul_work: ['Handeul', 19], handeul_off: ['Handeul', 19], bitna_work: ['Bitna', 19], bitna_off: ['Bitna', 19],
    /* (203 남은 6) */ goeun_work: ['Goeun', 18], goeun_off: ['Goeun', 18], cheori_work: ['Cheori', 19], cheori_off: ['Cheori', 19], garak_work: ['Garak', 18], garak_off: ['Garak', 18], hangyeol_work: ['Hangyeol', 18], hangyeol_off: ['Hangyeol', 18], neuti_work: ['Neuti', 18], neuti_off: ['Neuti', 18], kongi_work: ['Kongi', 19], kongi_off: ['Kongi', 19] };
  for (const [id, [who, n]] of Object.entries(own)) { const p = REGISTRY[`character.walker.${id}`].preset; assert.equal(Object.keys(p.clips).length, n, id);
    if (who === 'Bandi') assert.deepEqual(p.animations, {}, id); else for (const clip of Object.values(p.animations)) assert.ok(p.clips[clip], `${id} ${clip} its own`);
    for (const [c, url] of Object.entries(p.clips)) { const f = files.find((x) => `/assets/island/${x.out}` === url); assert.ok(f, `${id} ${c} in island-models`); assert.equal(path.basename(url), who === 'Cheori' && c === 'Run_Brisk' ? 'Handeul_Run_Brisk.glb' : who === 'Bitna' && c === 'Photo_Shoot' ? 'Photo_Shoot.glb' : who === 'Bitna' && !c.endsWith('_Dreamy') ? `Danbi_${c}.glb` : `${who}_${c}.glb`); assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '../public', url))).digest('hex'), f.sha256, `${id} ${c}`); } }
  const ted = REGISTRY['character.walker.ted_work']; assert.equal(ted.scale, 1.04);
});

test('주민 성격별 동작 파일: 10개가 (413 A: 노을의 ElderBrisk 셋은 그의 것으로; 203: Elder · Formal · Kid 열은 저마다 제 것으로) 게임 폴더에 있고 묶음 SHA256SUMS와 같은 바이트', () => {
  const dir = path.join(__dirname, '../public/assets/island/characters/motions');
  const want = Object.fromEntries(require('../tools/assets/island-models.json').files.filter((f) => f.src.startsWith('motions123:')).map((f) => [path.basename(f.out), f.sha256]));
  assert.equal(Object.keys(want).length, 10);
  for (const [name, sha] of Object.entries(want)) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex'), sha, name);
  const used = new Set(Object.values(REGISTRY).flatMap((e) => Object.keys(e.preset?.clips || {}))); for (const name of Object.keys(want)) assert.ok(used.has(name.replace(/\.glb$/, '')), `${name} used`);
});
