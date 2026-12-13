'use strict';
const test = require('node:test'); const assert = require('node:assert');
const P = require('../public/plaza/asset-pipeline.js');

test('370 A 팔 내리기: 45° 쉬는 팔은 25° 더 내려가고, 수평 · 위로 든 팔은 그대로, 0이면 아무것도 안 함', async () => {
  const THREE = await import('three');
  const rig = (angDeg) => { // (an upper arm on each side, its lower arm along it: angDeg below level)
    const root = new THREE.Group();
    const arm = (side, name) => { const b = new THREE.Bone(); b.name = name; b.position.set(side * 0.2, 1.4, 0); const c = new THREE.Bone(); c.position.set(side * 0.3 * Math.cos(angDeg * Math.PI / 180), -0.3 * Math.sin(angDeg * Math.PI / 180), 0); b.add(c); root.add(b); return c; };
    return { root, hands: [arm(1, 'UpperArmL'), arm(-1, 'UpperArmR')] };
  };
  const below = (root, c) => { root.updateMatrixWorld(true); const p = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld); const o = new THREE.Vector3().setFromMatrixPosition(c.parent.matrixWorld); return Math.atan2(o.y - p.y, Math.abs(p.x - o.x)) * 180 / Math.PI; };
  for (const [ang, drop, want] of [[45, 25, 70], [0, 25, 0], [-30, 25, -30], [45, 0, 45]]) {
    const { root, hands } = rig(ang); const anim = P.createAnimator(THREE, root, [], {}, { armDrop: drop }); for (let k = 0; k < 5; k += 1) anim.update(0.016, 0); /* (#701 review: no clip writes the bones -- five frames, still one drop) */
    for (const h of hands) assert.ok(Math.abs(below(root, h) - want) < 0.5, `${ang}° 팔, ${drop}° → ${want}° (got ${below(root, h).toFixed(1)})`);
  }
});
