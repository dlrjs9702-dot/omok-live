import * as THREE from '/vendor/three/three.module.js';

// Buildings and frozen landmark characters need sight bounds, not a triangle/skinning raycast
// on each frame. Cache one local box per mesh; asset swaps and frozen poses invalidate it.
export function createOcclusion(camera) {
  const records = new Map();
  const ray = new THREE.Ray(); const direction = new THREE.Vector3();
  const localRay = new THREE.Ray(); const hit = new THREE.Vector3();
  const inverse = new THREE.Matrix4();
  const stats = { builds: 0, boxTests: 0, materials: 0, updates: 0 };
  let last = 0;
  const visible = (mesh, root) => {
    for (let o = mesh; o; o = o.parent) { if (!o.visible) return false; if (o === root) return true; }
    return false;
  };
  function restore(rec) {
    for (const item of rec.meshes) if (item.original) { item.mesh.material = item.original; item.original = null; }
    for (const material of rec.ghosts.values()) { material.dispose(); stats.materials -= 1; }
    rec.ghosts.clear();
  }
  function remove(root) {
    const rec = records.get(root); if (rec) restore(rec);
    records.delete(root);
  }
  function build(root) {
    remove(root); root.updateWorldMatrix(true, true);
    // meshes: whose materials fade; tests: one box each -- an instanced mesh (the yard's walls) one per instance, 문제 기록 7
    const rec = { revision: root.userData.occlusionRevision || 0, meshes: [], tests: [], box: new THREE.Box3(), ghosts: new Map(), prepared: false, a: 0, seen: -Infinity, opacity: null };
    const im = new THREE.Matrix4();
    root.traverse((mesh) => {
      if (!mesh.isMesh) return;
      if (mesh.isSkinnedMesh) { mesh.skeleton.update(); mesh.computeBoundingBox(); }
      else if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const box = (mesh.isSkinnedMesh ? mesh.boundingBox : mesh.geometry.boundingBox)?.clone();
      if (!box || box.isEmpty()) return;
      rec.meshes.push({ mesh, original: null });
      for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i += 1) { // (Codex 검토 #13: the drawn ones -- mesh.count -- not the buffer's room)
        const world = mesh.isInstancedMesh ? (mesh.getMatrixAt(i, im), im.premultiply(mesh.matrixWorld)).clone() : mesh.matrixWorld.clone();
        rec.tests.push({ mesh, box, world, inverse: world.clone().invert() });
        rec.box.union(box.clone().applyMatrix4(world));
      }
    });
    records.set(root, rec); stats.builds += 1;
    return rec;
  }
  function apply(rec, opacity) {
    if (!rec.prepared) for (const item of rec.meshes) {
      if (!item.original) {
        item.original = item.mesh.material;
        const ghost = (source) => {
          let material = rec.ghosts.get(source);
          if (!material) {
            material = source.clone(); material.transparent = true; material.depthWrite = false;
            // Three's default transparent DoubleSide renders two passes. A landmark needs
            // one blended pass, preserving both sides without doubling its draw calls.
            material.forceSinglePass = true;
            rec.ghosts.set(source, material); stats.materials += 1;
          }
          return material;
        };
        item.mesh.material = Array.isArray(item.original) ? item.original.map(ghost) : ghost(item.original);
      }
    }
    rec.prepared = true;
    for (const [source, material] of rec.ghosts) {
      if (source.emissive && material.emissive) material.emissive.copy(source.emissive);
      material.emissiveIntensity = source.emissiveIntensity;
    }
    if (rec.opacity !== opacity) {
      for (const material of rec.ghosts.values()) material.opacity = opacity;
      rec.opacity = opacity; stats.updates += 1;
    }
  }
  function update(roots, p, clock) {
    const dt = Math.max(0, Math.min(0.1, clock - last)); last = clock;
    const live = new Set(roots);
    for (const root of records.keys()) if (!live.has(root)) remove(root);
    for (const root of roots) {
      let rec = records.get(root);
      if ((root.userData.occlusionAt || root.position).distanceToSquared(p) >= 900 && !rec?.a) continue; // (a group laid out in world coordinates names where it is)
      const rev = `${root.userData.occlusionRevision || 0}:${root.userData.seeRev || 0}`; /* (결정 328: an island building's model swapped in for its stand-in bumps seeRev -- its boxes again, or the hidden stand-in's were tested) */
      if (!rec || rec.revision !== rev) {
        const a = rec?.a || 0; const seen = rec?.seen ?? -Infinity;
        rec = build(root); rec.a = a; rec.seen = seen; rec.revision = rev;
      }
      let blocked = false;
      for (const height of [0.4, 1, 1.6]) {
        direction.set(p.x, p.y + height, p.z).sub(camera.position);
        const far = direction.length(); ray.set(camera.position, direction.normalize());
        stats.boxTests += 1;
        // intersectBox returns the exit when the origin is inside: that exit can be beyond the player.
        if (!rec.box.containsPoint(ray.origin) && (!ray.intersectBox(rec.box, hit) || hit.distanceToSquared(camera.position) >= far * far)) continue;
        for (const item of rec.tests) {
          if (!visible(item.mesh, root)) continue;
          // Local boxes retain each mesh's rotation; gaps between separate parts stay open.
          inverse.copy(item.inverse); localRay.copy(ray).applyMatrix4(inverse); stats.boxTests += 1;
          if (item.box.containsPoint(localRay.origin) || (localRay.intersectBox(item.box, hit) && hit.applyMatrix4(item.world).distanceToSquared(camera.position) < far * far)) { blocked = true; break; }
        }
        if (blocked) break;
      }
      if (blocked) rec.seen = clock;
      rec.a = Math.max(0, Math.min(1, rec.a + (clock - rec.seen <= 0.4 ? 1 : -1) * dt / 0.25));
      if (rec.a > 0) apply(rec, 1 - 0.7 * rec.a);
      else if (rec.opacity !== null) {
        // Keep clones for the next crossing, but restore source materials immediately.
        for (const item of rec.meshes) if (item.original) { item.mesh.material = item.original; item.original = null; }
        rec.opacity = null; rec.prepared = false;
      }
    }
  }
  /* (1.10.398 사용자 결정 55 A: a question only -- does one of `holders` (the buildings seen through by SEE.cliff) stand on the camera's line to me
     (my middle, the last 0.8 m by me left out)? nothing faded; a holder rebuilt as its model changes (userData.seeRev) */
  const inScene = (o) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o.isScene) return true; } return false; };
  function blocked(holders, p) {
    /* (1.10.403 Codex 391~400 #19: a holder no longer in the list -- a yard storehouse moved or rebuilt -- its record let go, not kept a whole visit) */
    if (records.size > holders.length) { const keep = new Set(holders); for (const root of [...records.keys()]) if (!keep.has(root)) remove(root); }
    direction.set(p.x, p.y + 1.1, p.z).sub(camera.position); const far = direction.length() - 0.8; if (far < 1.2) return false; ray.set(camera.position, direction.normalize());
    for (const root of holders) {
      if (!inScene(root)) continue;
      let rec = records.get(root); const rev = root.userData.seeRev || 0; if (!rec || rec.revision !== rev) { rec = build(root); rec.revision = rev; }
      if (rec.box.isEmpty() || rec.box.distanceToPoint(p) > 30) continue;
      if (!rec.box.containsPoint(ray.origin) && (!ray.intersectBox(rec.box, hit) || hit.distanceToSquared(camera.position) >= far * far)) continue;
      for (const item of rec.tests) {
        if (!visible(item.mesh, root)) continue; localRay.copy(ray).applyMatrix4(item.inverse);
        if (item.box.containsPoint(localRay.origin) || (localRay.intersectBox(item.box, hit) && hit.applyMatrix4(item.world).distanceToSquared(camera.position) < far * far)) return true;
      }
    }
    return false;
  }
  return { update, blocked, remove, dispose: () => { for (const root of [...records.keys()]) remove(root); },
    debug: () => ({ ...stats, roots: records.size, faded: [...records.values()].filter((r) => r.a > 0).length,
      active: [...records].filter(([, r]) => r.a > 0).map(([root, r]) => ({ x: root.position.x, z: root.position.z, alpha: r.a })) }) };
}
