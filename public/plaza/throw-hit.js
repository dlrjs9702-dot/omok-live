// 1.10.481 「던지고 맞히기」 공통 부품 (결정 229 A): a thing thrown along the ground at chest height, bounced off what is in the
// way, and what it touched on the way. The page draws its path from a wall cast (Rapier's ray when on, the circles when not);
// the server takes the page's path and checks only its numbers (start by the thrower, length, bounces) -- the walls are the
// page's (server Rapier later). First user: 캡틴 아메리카's shield trial (3 targets, at least one bounce before each).
// Browser and server.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ThrowHit = api;
}(typeof self !== 'undefined' ? self : this, () => {
  // m/s, metres all told, walls bounced off at most, its own radius (m)
  const KINDS = Object.freeze({ shield: Object.freeze({ speed: 16, range: 28, bounces: 3, r: 0.3 }) });
  const EPS = 0.05; /* (off the wall before the next leg: no hitting it again at once) */

  // the path from `from` toward yaw (x = sin, z = cos, as the walk): `cast(x, z, dx, dz, max)` -> { d, nx, nz, stop? } or null
  // 332: `home` given -- a path that reached its end (nothing stopped it) comes back to the hand like a boomerang, one leg cast the same
  // way (stopped by what is in between); `back` is the index the way home starts at (null when it never turned)
  function fly(from, yaw, kind, cast, home = null) {
    const K = KINDS[kind]; if (!K) throw new Error(`no throw kind ${kind}`);
    let x = from.x; let z = from.z; let dx = Math.sin(yaw); let dz = Math.cos(yaw); let left = K.range; let bounces = 0;
    const path = [{ x, z }];
    while (left > EPS) {
      const h = cast(x, z, dx, dz, left);
      if (!h || !(h.d < left)) { x += dx * left; z += dz * left; path.push({ x, z }); break; }
      const d = h.stop ? h.d : Math.max(0, h.d - EPS); /* (Codex 511~520 B1: a person or a tiger hit -- the way ends on them, not 0.05 short, where the server's reach 0.75 missed a straight hit) */ x += dx * d; z += dz * d; left -= d; path.push({ x, z });
      const n = Math.hypot(h.nx, h.nz); if (h.stop) return { path, bounces, back: null, stop: h.o || true, ms: Math.round((lengthOf(path) / K.speed) * 1000) };
      if (n < 0.3 || bounces >= K.bounces) break; /* (ground, or no wall's side to turn off) */
      const nx = h.nx / n; const nz = h.nz / n; const dot = dx * nx + dz * nz; dx -= 2 * dot * nx; dz -= 2 * dot * nz; bounces += 1;
    }
    let back = null; let stop = null;
    if (home && Number.isFinite(home.x) && Number.isFinite(home.z)) {
      const e = path[path.length - 1]; const L = Math.hypot(home.x - e.x, home.z - e.z);
      if (L > EPS && L <= K.range) { const ux = (home.x - e.x) / L; const uz = (home.z - e.z) / L; const h = cast(e.x, e.z, ux, uz, L); back = path.length - 1;
        const d = h && h.d < L ? (h.stop ? h.d : Math.max(0, h.d - EPS)) : L; path.push({ x: e.x + ux * d, z: e.z + uz * d }); if (h && h.d < L) stop = h.o || true; }
    }
    return { path, bounces, back, ...(stop ? { stop } : {}), ms: Math.round((lengthOf(path) / K.speed) * 1000) };
  }
  const lengthOf = (path) => { let L = 0; for (let i = 1; i < path.length; i += 1) L += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z); return L; };

  // the targets ({ id, x, z, r }) touched, in the order met: { id, at (m along), after (bounces before it) }
  function hits(path, targets, kind) {
    const r = KINDS[kind].r; const out = []; let along = 0;
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1]; const b = path[i]; const sx = b.x - a.x; const sz = b.z - a.z; const L = Math.hypot(sx, sz);
      for (const t of targets) {
        if (out.some((o) => o.id === t.id)) continue;
        const u = L ? Math.max(0, Math.min(1, ((t.x - a.x) * sx + (t.z - a.z) * sz) / (L * L))) : 0;
        if (Math.hypot(a.x + sx * u - t.x, a.z + sz * u - t.z) <= (t.r || 0.5) + r) out.push({ id: t.id, at: along + L * u, after: i - 1 });
      }
      along += L;
    }
    return out.sort((p, q) => p.at - q.at);
  }

  // the server's look at a page's path: an error code, or null when its numbers hold. `back` (332): the way home is the one last leg
  function check(path, kind, thrower, back = null) {
    const K = KINDS[kind]; if (!K) return 'BAD_KIND';
    const home = back == null ? 0 : 1; if (home && !(Number.isInteger(back) && back === path?.length - 2)) return 'BAD_PATH';
    if (!Array.isArray(path) || path.length < 2 || path.length > K.bounces + 2 + home) return 'BAD_PATH';
    if (!path.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.z))) return 'BAD_PATH';
    if (Math.hypot(path[0].x - thrower.x, path[0].z - thrower.z) > 2.5) return 'TOO_FAR';
    if (lengthOf(home ? path.slice(0, -1) : path) > K.range + 0.5 || (home && lengthOf(path.slice(-2)) > K.range + 0.5)) return 'TOO_LONG';
    return null;
  }

  // where along the path at `t` ms into its flight (`ms` all told): { x, z, i (the leg) }
  function pointAt(path, t, ms) {
    const L = lengthOf(path); let want = Math.max(0, Math.min(1, ms > 0 ? t / ms : 1)) * L;
    for (let i = 1; i < path.length; i += 1) { const a = path[i - 1]; const b = path[i]; const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (want <= seg || i === path.length - 1) { const f = seg ? Math.min(1, want / seg) : 1; return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, i }; } want -= seg; }
    return { x: path[0].x, z: path[0].z, i: 0 };
  }

  // the walls without Rapier: the circles ({ x, z, r }; `blocks(o)` false -> passed through)
  const castCircles = (solids, blocks = () => true) => (x, z, dx, dz, max) => {
    let best = null;
    for (const o of solids) {
      if (!blocks(o)) continue; const ox = x - o.x; const oz = z - o.z; const b = ox * dx + oz * dz; const c = ox * ox + oz * oz - o.r * o.r;
      if (c <= 0) continue; /* (started inside it: not its wall) */
      const disc = b * b - c; if (disc < 0) continue; const d = -b - Math.sqrt(disc);
      if (d >= 0 && d < max && (!best || d < best.d)) best = { d, nx: (x + dx * d - o.x) / o.r, nz: (z + dz * d - o.z) / o.r, o };
    }
    return best;
  };

  return { KINDS, fly, hits, check, castCircles, lengthOf, pointAt };
}));
