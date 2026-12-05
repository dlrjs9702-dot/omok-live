'use strict';
// 1.10.465 Codex 452~460 #16 (결정 186): a file that failed is asked again after a while (a house's roof missed once no longer stays missing)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('../public/plaza/asset-pipeline');

test('465 실패한 파일은 잠시 뒤 다시 받음 · 부품 빠진 집은 만들지 않음', async () => {
  let n = 0; const cache = P.createLoadCache(async () => { n += 1; if (n === 1) throw new Error('net'); return { ok: true }; }, () => {}, 20);
  assert.equal(await cache.get('roof.glb'), null);
  assert.equal(await cache.get('roof.glb'), null, '바로는 그대로');
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(await cache.get('roof.glb'), { ok: true }, '잠시 뒤 다시');
  const loader = fs.readFileSync(path.join(__dirname, '../public/plaza/asset-loader.js'), 'utf8');
  assert.match(loader, /if \(parts\.some\(\(p, i\) => !loaded\[i\] && wanted\(p\)\)\) \{ homeGeos\.delete\(key\); throw/, '받을 부품 하나라도 없으면 대체 집 (꺼진 부품 · 먼 파일 없는 부품은 빼고)');
});
