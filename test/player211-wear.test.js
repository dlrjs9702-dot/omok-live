const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../public/plaza/island-assets.js');

/* 새 몸 211 옷 구조 (사용자 12-20): per slot the worn item's _211 file, else the new body's default */
test('211 옷: 기본 얼굴 · 머리, _211 있는 옷은 입고, 없는 옷은 기본으로', () => {
  const D = A.DEFAULT_211;
  const plain = A.player211Of(A.wardrobeOf({}), {});
  assert.deepEqual(plain.parts.sort(), [D.face, D.hair, 'wear.basic_shirt@211', 'wear.basic_pants@211', 'wear.shoes@211'].sort(), '기본 모습: 211 얼굴 · 머리 · 기본 옷');
  assert.deepEqual(A.player211Of(A.wardrobeOf({ gender: 'female' }), { gender: 'female' }).parts.sort(), [D.face, D.hair, 'wear.female_shirt@211', 'wear.short_skirt@211', 'wear.shoes@211'].sort(), '여자 기본 옷');
  assert.match(A.REGISTRY['wear.basic_shirt@211'].url, /basic_shirt_211\.glb$/); assert.match(A.REGISTRY['wear.basic_shirt@211'].low.url, /basic_shirt_211_low\.glb$/);
  assert.deepEqual(plain.colors[D.hair], { hair: '#4a3326' }); assert.equal(plain.body211, true); assert.equal(plain.transformation, null);
  assert.deepEqual(A.player211Of(A.wardrobeOf({ hairColor: '#123456' }), { hairColor: '#123456' }).colors[D.hair], { hair: '#123456' }, '고른 머리색');
  const outfit = Object.keys(A.WARDROBE).find((k) => A.WARDROBE[k] === 'wear.outfit_stripes'); const hat = Object.keys(A.WARDROBE).find((k) => A.REGISTRY[A.WARDROBE[k]]?.fit?.slot === 'hat');
  const look = { outfit, hat, dye: { [outfit]: '#ff0000' } }; const plan = A.wardrobeOf(look);
  A.WEAR_211.add('wear.outfit_stripes');
  try {
    const p = A.player211Of(plan, look);
    assert.ok(p.parts.includes('wear.outfit_stripes@211'), '_211 있는 옷은 입음');
    assert.ok(!p.parts.some((id) => /basic_(shirt|pants)/.test(id)), '한 벌 옷이 기본 윗옷 · 아래옷을 대신함');
    assert.match(A.REGISTRY['wear.outfit_stripes@211'].url, /outfit_stripes_211\.glb$/);
    assert.ok(!p.parts.includes(A.WARDROBE[hat]) && !p.parts.some((id) => id.startsWith(`${A.WARDROBE[hat]}@`)), '_211 없는 모자는 안 씀(기본으로)');
    assert.ok(p.parts.includes(D.face) && p.parts.includes(D.hair));
    if (plan.colors['wear.outfit_stripes']) assert.deepEqual(p.colors['wear.outfit_stripes@211'], plan.colors['wear.outfit_stripes'], '염색 그대로');
  } finally { A.WEAR_211.delete('wear.outfit_stripes'); }
});
