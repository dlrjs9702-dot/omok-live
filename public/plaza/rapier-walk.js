// 1.10.464 Rapier 시험판 (결정 178 B): my own walk through a Rapier KinematicCharacterController (a capsule) instead of the
// hand-made circle push-out -- for numbers only, off unless the address asks (?physics=rapier) or PlazaDebug().physics('rapier').
// Flat on purpose: the ground stays heightAt / groundY (no ground collider), so every collider is a tall column on y = 0 --
// the circles as cylinders, a few shapes (the 박물관, the 큰 집) as boxes from their models. While it is on it is the one judge;
// what is in the way now (off(), gate, hw) is asked per collider through `blocks`, as the circles' blocksNow.
// Loaded late (the WASM is ~3 MB inlined), never when off; any failure -> null, and the caller keeps the circles.
export const RAPIER_URL = '/vendor/rapier/rapier.mjs';
/* 1.10.474 결정 206: on for everyone -- ?physics=circles (or RAPIER_ON false here and a release) turns it back to the circles */
export const RAPIER_ON = true;
export const wantRapier = (search) => { let q = null; try { q = new URLSearchParams(search || '').get('physics'); } catch { /* none */ } return q === 'circles' ? false : q === 'rapier' ? true : RAPIER_ON; };

const TALL = 500; /* (half-height: a column through any ground -- all on y = 0) */
/* (엔진 ② ① 461, 12-18: a column only as tall as its thing -- `o.top`, the top of the model drawn over it, from the scan (setTop); a flyer
   over a low thing is not stopped by it. Off until the device check (310): every column TALL as before) */
export const REAL_TOPS = true; /* (512: on for everyone -- ?tops=0 the old way) */ const FLOOR = -40; /* (a column's foot: under any ground and the sea's bottom) */
/* (엔진 ② ② 348 A, 12-18: gravity and 「on the ground」 -- floorAt gives what is under my feet (the ground, or the top of a shape: a bench, a
   rock), the page falls onto it. Off until the device check (310); ?fall=1 tries it. No jump, nothing sent to others yet) */
export const REAL_FALL = true; /* (512: on for everyone -- ?fall=0 the old way) */ export const GRAVITY = 20;
/* 1.10.471 Rapier 1단계 a (결정 182 A): a circle's model, once drawn, stands for it -- its triangles in the body's band (BAND above the
   ground under them) as a convex hull (small things: a tree's trunk, a rock, a bench) or a triangle mesh (a house, a fence row: thin and
   hollow -- a door's gap walked through), and the circle's column taken away. The body a capsule from 0.3 to 1.7 m over my feet. */
export const BAND = [0.3, 1.7];
/* 1.10.472 Rapier 1단계 b: the ground -- tiles of the height function (TILE m, 1 m apart: what is drawn is made from the same function),
   the 3 x 3 round me, built as I go; the body's foot BODY0 over my feet (the height function and a tile's straight lines between its
   points differ a little on stairs), climbing up to SLOPE, stepping up STEP; my height itself stays the height function's */
const TILE = 32; const BODY0 = 0.25; const SLOPE = (60 * Math.PI) / 180; const STEP = 0.4;
const HULL_MAX = 2.5; /* (m across: up to this a hull; bigger, the triangles themselves) */
const yawQ = (yaw) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });

export async function createRapierWalk({ load, radius, doorRadius = radius, solids = [], shapes = [], blocks = () => true, now = () => performance.now(), ground = null, tops = REAL_TOPS }) {
  try {
    const t0 = now(); const mod = await load(); const RAPIER = mod?.default?.World ? mod.default : mod; if (!RAPIER?.World) return null; await RAPIER.init?.();
    const t1 = now(); const world = new RAPIER.World({ x: 0, y: 0, z: 0 }); const owner = new Map(); const tagged = new Map();
    const add = (desc, o) => { const c = world.createCollider(desc); owner.set(c.handle, o); return c; };
    /* (486 문제 기록 7cc5ed3a: a ring shown only now and then -- r 0 until then, its size in `on` -- made at that size: made at 0 it never grew, the sled hill and the snow forts walked through; off, `blocks` lets it be) */
    const half = (o) => (tops && o.top > FLOOR + 0.1 ? (o.top - FLOOR) / 2 : TALL); const mid = (o) => (tops && o.top > FLOOR + 0.1 ? (o.top + FLOOR) / 2 : 0);
    const cyl = (o) => add(RAPIER.ColliderDesc.cylinder(half(o), Math.max(o.r, o.on || 0)).setTranslation(o.x, mid(o), o.z), o);
    const box = (o) => add(RAPIER.ColliderDesc.cuboid(o.hx, half(o), o.hz).setTranslation(o.x, mid(o), o.z).setRotation(yawQ(o.yaw || 0)), o);
    const columns = new Map(); /* (471: circle -> its column, taken away once its model stands for it) */
    const cylOwned = (o) => { const c = cyl(o); columns.set(o, c); return c; };
    /* (474: a circle in a hollow model -- the hall's rooms inside its walls, with no LOD inside to fill them: no piece of its own over its middle -> its column stays, as before Rapier) */
    const fresh = new Set(); const middle = new Map(); const ownersOf = new Map(); /* (#629 검토: a model for two circles is either's) */
    const settle = () => { for (const o of fresh) { if (!modelled.has(o) || columns.has(o) || !solidSet.has(o)) continue; /* (네온 471~481 P1: a room owner (PHYS_ROOMS) is no circle -- never its whole-room column) */ let p = middle.get(o.r); if (!p) { p = new RAPIER.Cylinder(TALL, Math.max(0.05, o.r * 0.3)); middle.set(o.r, p); } let mine = false; world.intersectionsWithShape({ x: o.x, y: 0, z: o.z }, ROT, p, (c) => { if (owner.get(c.handle) === o || ownersOf.get(c.handle)?.includes(o)) { mine = true; return false; } return true; }); if (!mine) { cylOwned(o); dirty = true; } } fresh.clear(); };
    /* (472) the ground's tiles: rows along z, columns along x, about the tile's middle (rapier heightfield) */
    const tiles = new Map(); let tileAt = ''; let tileMs = 0; /* (366 A 엔진 ② 측정: the ground tiles' making time, all told) */
    const groundAt = (x, z) => {
      const tx = Math.floor(x / TILE); const tz = Math.floor(z / TILE); const key = `${tx},${tz}`; if (key === tileAt) return; tileAt = key; const tt0 = now();
      for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) {
        const k = `${tx + dx},${tz + dz}`; if (tiles.has(k)) continue;
        const x0 = (tx + dx) * TILE; const z0 = (tz + dz) * TILE; const n = TILE; const h = new Float32Array((n + 1) * (n + 1));
        for (let c = 0; c <= n; c += 1) for (let rw = 0; rw <= n; rw += 1) h[rw + c * (n + 1)] = ground(x0 + c, z0 + rw);
        tiles.set(k, world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, h, { x: TILE, y: 1, z: TILE }).setTranslation(x0 + TILE / 2, 0, z0 + TILE / 2)));
      }
      for (const [k, c] of tiles) { const [a, b] = k.split(',').map(Number); if (Math.abs(a - tx) > 2 || Math.abs(b - tz) > 2) { world.removeCollider(c, false); tiles.delete(k); } } tileMs += now() - tt0; /* (5 x 5 kept at most) */
      dirty = true;
    };
    const modelled = new Map(); const solidSet = new Set(solids);
    for (const o of solids) cylOwned(o); for (const o of shapes) box(o);
    const HALF = (BAND[1] - BODY0) / 2 - radius; const MID = (BODY0 + BAND[1]) / 2; /* (471: the capsule's middle MID over the feet; 472: its foot BODY0 up) */
    const meWide = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, radius)); /* (no body: placed by hand each step) */
    /* (482 문제 기록 1facb261: by a door the body thinner, as the circles' DOOR_PLAYER_R -- a second capsule; the one not in use parked far below) */
    const HALF_S = (BAND[1] - BODY0) / 2 - doorRadius; const meSlim = doorRadius < radius ? world.createCollider(RAPIER.ColliderDesc.capsule(HALF_S, doorRadius)) : meWide; const PARK = { x: 0, y: -1e4, z: 0 }; if (meSlim !== meWide) meSlim.setTranslation(PARK);
    let me = meWide;
    const kcc = world.createCharacterController(0.02); kcc.setSlideEnabled(true); if (ground) { kcc.enableAutostep(STEP, 0.2, false); kcc.setMaxSlopeClimbAngle(SLOPE); kcc.setMinSlopeSlideAngle(SLOPE + 0.2); } else kcc.disableAutostep(); kcc.disableSnapToGround(); kcc.setApplyImpulsesToDynamicBodies(false);
    const probeWide = new RAPIER.Capsule(HALF, Math.max(0.05, radius - 0.03)); const probeSlim = new RAPIER.Capsule(HALF_S, Math.max(0.05, doorRadius - 0.03)); let probe = probeWide; const ROT = { x: 0, y: 0, z: 0, w: 1 }; const spot = { x: 0, y: 0, z: 0 };
    const balls = new Map(); /* (332) */ const probes = new Map(); let feet = 0; let flatNow = false; const clear = (x, z) => { spot.x = x; spot.y = (ground && !flatNow ? Math.max(ground(x, z), feet) : feet) + MID; /* (Codex P2 · 586 #1: in the air, at the feet -- not on the ground under them) */ spot.z = z; /* (472: at that spot's own ground -- up a slope) */ return !world.intersectionWithShape(spot, ROT, probe, undefined, undefined, me, undefined, pred); };
    let lastX = NaN; let lastZ = NaN; const placedIn = new Set(); const keep = (x, z) => { lastX = x; lastZ = z; return [x, z]; };
    const inside = (x, z, into) => { spot.x = x; spot.y = (ground && !flatNow ? Math.max(ground(x, z), feet) : feet) + MID; spot.z = z; world.intersectionsWithShape(spot, ROT, probe, (c) => { into.add(c.handle); return true; }, undefined, undefined, me, undefined, pred); };
    /* (12-18 총괄 A, 엔진 ②: a model added or taken away far off no longer steps the world before my next query -- its box waits in `pend`
       (with its circles' and the circles waiting to settle); a query steps (and settles) only when its own box meets one of them, so a new
       shape near me still blocks at once. `dirty` stays for the rest -- the ground's tiles, a tag's list, the body swapped: everything) */
    const pend = []; let steps = 0; const meets = (b, x0, z0, x1, z1) => b[0] <= x1 && b[2] >= x0 && b[1] <= z1 && b[3] >= z0;
    const ownBox = (o) => { const r = Math.max(o.r || 0, o.on || 0, o.hx || 0, o.hz || 0) + 0.1; return [o.x - r, o.z - r, o.x + r, o.z + r]; };
    const need = (x0, z0, x1, z1, walk = false) => { /* (walk: my step also settles the circles waiting -- as before, only a step does: a ray or a spot asked after a warp, standing in a tree's circle, met its column put back -- #747 CI river-fishing) */
      if (!dirty) { let hit = false; for (const b of pend) if (meets(b, x0, z0, x1, z1)) { hit = true; break; } if (!hit && walk) for (const o of fresh) if (meets(ownBox(o), x0, z0, x1, z1)) { hit = true; break; } if (!hit) return; }
      world.step(); steps += 1; dirty = false; pend.length = 0; if (walk && fresh.size) { settle(); if (dirty) { world.step(); steps += 1; dirty = false; } }
    };
    let dirty = true; const pred = (c) => { const o = owner.get(c.handle); return !o || blocks(o); }; /* (#627 검토: the ground's tiles never stop the wall check -- rapier's shape overlap does not report a heightfield, tried: a 55° slope climbed, unit test) */ const at = { x: 0, y: 0, z: 0 }; const step = { x: 0, y: 0, z: 0 };
    const ready = Math.round((now() - t1) * 10) / 10; const loadMs = Math.round((t1 - t0) * 10) / 10;
    return {
      loadMs, readyMs: ready, stats: () => ({ tileMs, steps, pending: pend.length + fresh.size, columns: columns.size, topped: [...columns.keys()].filter((o) => o.top > FLOOR).length /* (461) */ }),
      /* (473: flat -- a room's floor, y itself: no ground tiles there) */
      move(px, pz, nx, nz, y = 0, flat = false, slim = false) {
        const body = slim ? meSlim : meWide; if (body !== me) { me.setTranslation(PARK); me = body; probe = slim ? probeSlim : probeWide; dirty = true; }
        flatNow = flat; if (ground && !flat) groundAt(px, pz);
        { const R = Math.max(radius, doorRadius) + 0.6; need(Math.min(px, nx) - R, Math.min(pz, nz) - R, Math.max(px, nx) + R, Math.max(pz, nz) + R, true); } /* (the broad phase sees colliders added or moved since -- near this step) */
        feet = y; at.x = px; at.y = y + MID; at.z = pz; me.setTranslation(at); step.x = nx - px; step.z = nz - pz;
        kcc.computeColliderMovement(me, step, undefined, undefined, pred); const m = kcc.computedMovement();
        /* (the controller, starting in contact, now and then lets a whole step through a wall -- 0.12 m in a row of steps: the end
           checked with a capsule 3 cm thinner; in something -> only its x part, only its z part, or stay) */
        /* (473: put down in something -- a room's door spot in a model: what I was put in lets me out, anything else stops me as ever; once out, no more) */
        if (!(Math.hypot(px - lastX, pz - lastZ) <= 1)) { /* (#628 검토: the first step too -- lastX NaN) (474: only a jump is a placing -- a nudge by someone's circle while pressed on a wall made the wall 'mine' and let me through it) */ placedIn.clear(); if (!clear(px, pz)) inside(px, pz, placedIn); }
        if (placedIn.size) { if (!clear(px, pz)) { const now = new Set(); inside(nx, nz, now); if ([...now].every((h) => placedIn.has(h))) return keep(nx, nz); return keep(px, pz); } placedIn.clear(); }
        if (!clear(px, pz)) return keep(px + m.x, pz + m.z); /* (in something otherwise -- the controller's) */ /* (474: pressed into a corner of shapes the controller gave a few cm this way, then that, every step -- never still: under a fifth of the step asked is a stop) */
        { const ask = step.x * step.x + step.z * step.z; const rise = ground && !flatNow ? ground(nx, nz) - ground(px, pz) : 0; const climbing = rise > 0.002 && rise < Math.sqrt(ask) * Math.tan(SLOPE); if (ask > 1e-4 && !climbing && (m.x * step.x + m.z * step.z) < 0.2 * ask) return keep(px, pz); } /* (not up a slope it may climb -- slow there, not stopped; a cliff's foot is a stop) */
        if (clear(px + m.x, pz + m.z)) return keep(px + m.x, pz + m.z); if (clear(px + m.x, pz)) return keep(px + m.x, pz); if (clear(px, pz + m.z)) return keep(px, pz + m.z); return keep(px, pz);
      },
      /* (474: a tagged list's circles as the rest -- a column unless a model stands for it, and back when its model goes: before, a tagged circle's model gone left nothing) */
      setTagged(tag, list) { for (const o of tagged.get(tag) || []) { solidSet.delete(o); const c = columns.get(o); if (c) { columns.delete(o); owner.delete(c.handle); world.removeCollider(c, false); } } tagged.set(tag, list); for (const o of list) { solidSet.add(o); if (!modelled.has(o) && !columns.has(o)) cylOwned(o); } dirty = true; },
      /* (471) a model for its circles: points -- world x, y, z triples, three to a triangle; owners -- the circles it stands for (the first one's
         blocksNow asked). Small -> a hull, big -> the triangles. Returns the collider kind made, or null (nothing in the band) */
      addModel(points, owners) {
        if (!points.length || !owners.length) return null;
        let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity; for (let k = 0; k < points.length; k += 3) { x0 = Math.min(x0, points[k]); x1 = Math.max(x1, points[k]); z0 = Math.min(z0, points[k + 2]); z1 = Math.max(z1, points[k + 2]); }
        const hull = Math.max(x1 - x0, z1 - z0) <= HULL_MAX; const n = points.length / 3;
        const desc = hull ? RAPIER.ColliderDesc.convexHull(points) : RAPIER.ColliderDesc.trimesh(points, Uint32Array.from({ length: n }, (_, k) => k));
        if (!desc) return null; let made; try { made = add(desc, owners[0]); } catch { return null; } if (owners.length > 1) ownersOf.set(made.handle, owners); /* (a shape Rapier refuses -- flat, degenerate: the circle keeps its column) */
        for (const o of owners) { const c = columns.get(o); if (c) { columns.delete(o); owner.delete(c.handle); world.removeCollider(c, false); } modelled.set(o, (modelled.get(o) || 0) + 1); fresh.add(o); }
        const mb = [x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1]; pend.push(mb); for (const o of owners) pend.push(ownBox(o)); if (pend.length > 2000 || fresh.size > 2000) { pend.length = 0; dirty = true; } /* (12-18: the settling list too -- 13k waited after a warp, each query looking through them all) */ /* (a long ride with no query near: the list not grown without end -- the next query steps once) */ return { kind: hull ? 'hull' : 'mesh', collider: made, owners, box: mb };
      },
      /* (348 A ②: the floor under (x, z) for feet at y -- the ground, or the highest shape top at most STEP over my feet (stepped up onto) and
         under them; a column with no real top is no floor (a wall, not a roof). A ball dropped from STEP over my feet) */
      floorAt(x, z, y) {
        const g = ground ? ground(x, z) : 0; const r = 0.25; const from = y + STEP + r; if (from - r <= g) return g;
        need(x - r - 0.1, z - r - 0.1, x + r + 0.1, z + r + 0.1); let b = balls.get(r); if (!b) { b = new RAPIER.Ball(r); balls.set(r, b); }
        const onlyShapes = (c) => { const o = owner.get(c.handle); if (!o || !pred(c)) return false; const col = columns.get(o); return !(col && col.handle === c.handle && !(tops && o.top > FLOOR)); };
        /* (the ball already in a shape at the start: it rises over a step -- a wall, not a floor; Codex 561~600 P2 · 586: but what is under it
           still is -- a post over the stand I am on: cast again without the ones it started in) */
        const skip = new Set(); for (let k = 0; k < 4; k += 1) {
          const h = world.castShape({ x, y: from, z }, ROT, { x: 0, y: -1, z: 0 }, b, 0, from - r - g + 0.01, true, undefined, undefined, me, undefined, skip.size ? (c) => !skip.has(c.handle) && onlyShapes(c) : onlyShapes);
          if (!h) return g; if (h.time_of_impact > 1e-4) return Math.max(g, from - h.time_of_impact - r); skip.add(h.collider.handle);
        }
        return g;
      },
      /* (461: the top of what is drawn over a circle -- only ever higher (a lower model later keeps the higher top: in the way rather than through);
         a column standing for it now made again at that height) */
      setTop(o, top) {
        if (!(top > (o.top ?? -Infinity) + 0.05)) return; o.top = top; if (!tops) return;
        const c = columns.get(o); if (!c) return; columns.delete(o); owner.delete(c.handle); world.removeCollider(c, false); cylOwned(o); pend.push(ownBox(o));
      },
      /* (a model gone -- hidden, moved, swapped: its collider away; a circle with no model left gets its column back) */
      removeModel(m) {
        if (m.gone) return; m.gone = true; /* (once: a second removal re-added the column twice) */
        owner.delete(m.collider.handle); ownersOf.delete(m.collider.handle); world.removeCollider(m.collider, false);
        for (const o of m.owners) { const n = (modelled.get(o) || 1) - 1; if (n > 0) modelled.set(o, n); else { modelled.delete(o); if (solidSet.has(o) && !columns.has(o)) cylOwned(o); } pend.push(ownBox(o)); }
        if (m.box && pend.length < 2000) pend.push(m.box); else { pend.length = 0; dirty = true; }
      },
      /* (471: a spot standable for a body of radius r -- mapCheck's walk with Rapier on) */
      clearAt(x, z, y = 0, r = 0.3, ignore = null) { need(x - r - 0.1, z - r - 0.1, x + r + 0.1, z + r + 0.1); let p = probes.get(r); if (!p) { p = new RAPIER.Capsule(Math.max(0.05, (BAND[1] - BAND[0]) / 2 - r), r); probes.set(r, p); } spot.x = x; spot.y = y + MID; spot.z = z; return !world.intersectionWithShape(spot, ROT, p, undefined, undefined, me, undefined, ignore ? (c) => pred(c) && !ignore(owner.get(c.handle) || {}) : pred); },
      whoAt(x, z, y = 0, r = 0.3) { if (!this.clearAt(x, z, y, r)) { let hit = null; world.intersectionsWithShape(spot, ROT, probes.get(r), (c) => { hit = { ...(owner.get(c.handle) || {}), shape: c.shape.type }; return false; }, undefined, undefined, me, undefined, pred); return hit; } return null; },
      /* (481 던지고 맞히기: a level ray at height y from (x, z) toward (dx, dz) -- the nearest wall, its side's way; a ground tile = stop) */
      castWall(x, y, z, dx, dz, max) { need(Math.min(x, x + dx * max) - 0.1, Math.min(z, z + dz * max) - 0.1, Math.max(x, x + dx * max) + 0.1, Math.max(z, z + dz * max) + 0.1); const h = world.castRayAndGetNormal(new RAPIER.Ray({ x, y, z }, { x: dx, y: 0, z: dz }), max, true, undefined, undefined, me, undefined, pred); if (!h) return null; const o = owner.get(h.collider.handle); return { d: h.timeOfImpact, nx: h.normal.x, nz: h.normal.z, stop: !o || Math.abs(h.normal.y) > 0.7, o: o || null }; },
      /* (맞히기 나머지, 229 A: a ray along any way (dx, dy, dz a unit vector) -- the first solid or ground tile: { d, o, column } (column: a circle's
         whole-height stand-in, not its model -- the caller judges its height), or null; a thrown snowball's step) */
      castSeg(x, y, z, dx, dy, dz, max) { need(Math.min(x, x + dx * max) - 0.1, Math.min(z, z + dz * max) - 0.1, Math.max(x, x + dx * max) + 0.1, Math.max(z, z + dz * max) + 0.1); const h = world.castRay(new RAPIER.Ray({ x, y, z }, { x: dx, y: dy, z: dz }), max, true, undefined, undefined, me, undefined, pred); if (!h) return null; const o = owner.get(h.collider.handle) || null; return { d: h.timeOfImpact, o, column: Boolean(o && columns.get(o)?.handle === h.collider.handle) }; },
      /* (332 캡틴 방패: the shield's own size -- a ball of radius r cast level from (x, y, z); a ground tile or no owner = stop) */
      castBall(x, y, z, dx, dz, max, r = 0.3) { need(Math.min(x, x + dx * max) - r - 0.1, Math.min(z, z + dz * max) - r - 0.1, Math.max(x, x + dx * max) + r + 0.1, Math.max(z, z + dz * max) + r + 0.1); let b = balls.get(r); if (!b) { b = new RAPIER.Ball(r); balls.set(r, b); } const h = world.castShape({ x, y, z }, ROT, { x: dx, y: 0, z: dz }, b, 0, max, false, undefined, undefined, me, undefined, pred); if (!h) return null; const o = owner.get(h.collider.handle); const n = h.normal1; return { d: h.time_of_impact, nx: n.x, nz: n.z, stop: !o || Math.abs(n.y) > 0.7, o: o || null }; },
      tiles: () => tiles.size,
      count: () => owner.size,
      columns: () => columns.size,
      free() { kcc.free?.(); world.free(); },
    };
  } catch (error) { console.warn('[physics] rapier off:', error?.message || error); return null; }
}
