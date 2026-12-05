// 1.10.464 Rapier 시험판 (결정 178 B): my own walk through a Rapier KinematicCharacterController (a capsule) instead of the
// hand-made circle push-out -- for numbers only, off unless the address asks (?physics=rapier) or PlazaDebug().physics('rapier').
// Flat on purpose: the ground stays heightAt / groundY (no ground collider), so every collider is a tall column on y = 0 --
// the circles as cylinders, a few shapes (the 박물관, the 큰 집) as boxes from their models. While it is on it is the one judge;
// what is in the way now (off(), gate, hw) is asked per collider through `blocks`, as the circles' blocksNow.
// Loaded late (the WASM is ~3 MB inlined), never when off; any failure -> null, and the caller keeps the circles.
export const RAPIER_URL = '/vendor/rapier/rapier.mjs';
export const wantRapier = (search) => { try { return new URLSearchParams(search || '').get('physics') === 'rapier'; } catch { return false; } };

const TALL = 50; /* (half-height: a column through any ground -- all on y = 0) */
const yawQ = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

export async function createRapierWalk({ load, radius, solids = [], shapes = [], blocks = () => true, now = () => performance.now() }) {
  try {
    const t0 = now(); const mod = await load(); const RAPIER = mod?.default?.World ? mod.default : mod; if (!RAPIER?.World) return null; await RAPIER.init?.();
    const t1 = now(); const world = new RAPIER.World({ x: 0, y: 0, z: 0 }); const owner = new Map(); const tagged = new Map();
    const add = (desc, o) => { const c = world.createCollider(desc); owner.set(c.handle, o); return c; };
    const cyl = (o) => add(RAPIER.ColliderDesc.cylinder(TALL, o.r).setTranslation(o.x, 0, o.z), o);
    const box = (o) => add(RAPIER.ColliderDesc.cuboid(o.hx, TALL, o.hz).setTranslation(o.x, 0, o.z).setRotation(yawQ(o.yaw || 0)), o);
    for (const o of solids) cyl(o); for (const o of shapes) box(o);
    const me = world.createCollider(RAPIER.ColliderDesc.capsule(0.5, radius)); /* (no body: placed by hand each step) */
    const kcc = world.createCharacterController(0.02); kcc.setSlideEnabled(true); kcc.disableAutostep(); kcc.disableSnapToGround(); kcc.setApplyImpulsesToDynamicBodies(false);
    const probe = new RAPIER.Capsule(0.5, Math.max(0.05, radius - 0.03)); const ROT = { x: 0, y: 0, z: 0, w: 1 }; const spot = { x: 0, y: 0, z: 0 };
    const clear = (x, z) => { spot.x = x; spot.z = z; return !world.intersectionWithShape(spot, ROT, probe, undefined, undefined, me, undefined, pred); };
    let dirty = true; const pred = (c) => { const o = owner.get(c.handle); return !o || blocks(o); }; const at = { x: 0, y: 0, z: 0 }; const step = { x: 0, y: 0, z: 0 };
    const ready = Math.round((now() - t1) * 10) / 10; const loadMs = Math.round((t1 - t0) * 10) / 10;
    return {
      loadMs, readyMs: ready,
      move(px, pz, nx, nz) {
        if (dirty) { world.step(); dirty = false; } /* (the broad phase sees colliders added or moved since) */
        at.x = px; at.z = pz; me.setTranslation(at); step.x = nx - px; step.z = nz - pz;
        kcc.computeColliderMovement(me, step, undefined, undefined, pred); const m = kcc.computedMovement();
        /* (the controller, starting in contact, now and then lets a whole step through a wall -- 0.12 m in a row of steps: the end
           checked with a capsule 3 cm thinner; in something -> only its x part, only its z part, or stay) */
        if (clear(px + m.x, pz + m.z) || !clear(px, pz)) return [px + m.x, pz + m.z]; /* (already in something -- put there: the controller walks me out) */ if (clear(px + m.x, pz)) return [px + m.x, pz]; if (clear(px, pz + m.z)) return [px, pz + m.z]; return [px, pz];
      },
      setTagged(tag, list) { for (const c of tagged.get(tag) || []) { owner.delete(c.handle); world.removeCollider(c, false); } tagged.set(tag, list.map(cyl)); dirty = true; },
      count: () => owner.size,
      free() { kcc.free?.(); world.free(); },
    };
  } catch (error) { console.warn('[physics] rapier off:', error?.message || error); return null; }
}
