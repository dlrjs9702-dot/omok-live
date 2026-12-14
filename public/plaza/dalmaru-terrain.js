// 달마루섬 지형 시안 (2026-10-19, gamecenter-notes docs/island-crescent-redesign-20261019.md): the crescent island that
// replaces island-terrain.js's round one -- the same idea (the ground is a few formulas, everything else is laid on it),
// written standalone so it can be checked and drawn before it goes into the game. Units: metres, x east, z south
// (north = -z), heights over the waterline 0 (the sea's surface is -0.6 in the game, as now).
//
// Shape: a big circle (R_OUT) minus the bay circle (R_BAY, its centre BAY_Z south) = the crescent, plus 툇마루섬 on the
// line between the crescent's two tips. Both edges wobble a little so the coast is never a compass line.
// Height: low fields round 윤슬만, the 달마루 ridge round the north (its inner face the 영웅마루 cliff, ~22 m), 대청마당 a
// flat terrace before the cliff, 거울호수 and two rivers cut in, beaches along the shores, the island low and flat.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.DalmaruTerrain = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const TAU = Math.PI * 2;
  const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  // ---- the plan (the numbers in the plan page) ----
  // (문제 기록 14 「빈 집터가 공중에 떠 있어. 섬을 확장하는 방향으로」: 툇마루섬 34 -> 41 m, every lot on its flat top at least
  // 2 m in from where the beach starts; 윤슬다리 shortened to meet it, 툇마루역 still clear -- the ring is r 194 since 묶음 5)
  const R_OUT = 165, R_BAY = 95, BAY_Z = 95, R_ISLE = 41;
  const TIP_Z = (R_OUT * R_OUT - R_BAY * R_BAY + BAY_Z * BAY_Z) / (2 * BAY_Z); // 143.3
  const TIP_X = Math.sqrt(R_OUT * R_OUT - TIP_Z * TIP_Z); // 81.8
  // (문제 기록 2회차 15 「집터가 길을 침범하고 집끼리도 겹쳐. 섬을 더 확장해서 정리해」: wider toward 윤슬만 only -- an
  // ellipse, rn its radius on that side (-z); the station and the train's ring on the other side and the bridges either side
  // stay where they are. isleDist: the distance from its middle in units of its radius 41 there)
  const ISLE = { x: 0, z: TIP_Z, r: R_ISLE, rn: 50 };
  const isleDist = (x, z) => Math.hypot(x - ISLE.x, (z - ISLE.z) * (z < ISLE.z ? ISLE.r / ISLE.rn : 1));
  // the crescent's horns end in round capes (the bare tips are a point): 윤슬다리 lands on them, 초승등대 and 달끝나루 stand on them
  const CAPES = [{ x: -92, z: 140, r: 14 }, { x: 92, z: 140, r: 14 }];
  // v1.10.230 울타리 마을 (gamecenter-notes docs/yard-fenced-20261102.md, 사용자 「섬을 더 넓히고 실제 울타리로 구분되는 땅을 마당
  // 으로」, 자리 A): new land south of 툇마루섬 past the train's ring -- a broad flat field (its corners rounded, its coast wavy as
  // the rest), and a grass neck from the isle down to it under the ring (no pillar on land: island-train stands them in the sea)
  const VILLAGE = { x0: -154, x1: 170, z0: 199, z1: 281, r: 14 };
  const NECK = { x: -20, z0: 168, z1: 210, hw: 15 };
  const villageDist = (x, z) => { const qx = Math.abs(x - (VILLAGE.x0 + VILLAGE.x1) / 2) - (VILLAGE.x1 - VILLAGE.x0) / 2 + VILLAGE.r; const qz = Math.abs(z - (VILLAGE.z0 + VILLAGE.z1) / 2) - (VILLAGE.z1 - VILLAGE.z0) / 2 + VILLAGE.r; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - VILLAGE.r; }; // (< 0 inside)
  const neckDist = (x, z) => Math.hypot(x - NECK.x, z - Math.max(NECK.z0, Math.min(NECK.z1, z))) - NECK.hw;
  // (총괄 검토: the coast in long bends, 80~110 m, each edge its own -- the north one shallow (the lots' backs 7 m clear of the
  // beach), the south one deeper, a cove at the open east end; no short ripple: not a pie's crust)
  const villageWob = (x, z) => {
    const s = smooth(240, 262, z); const n = 1 - smooth(204, 222, z); const w = 1 - smooth(-140, -120, x); const e = smooth(140, 160, x);
    return s * (4.5 * Math.sin(x * 0.058 + 0.8) - 7 * Math.exp(-(((x - 138) / 13) ** 2))) + n * 1.8 * Math.sin(x * 0.05 + 2) + w * 3.5 * Math.sin(z * 0.075 + 1.3) + e * 4 * Math.sin(z * 0.07 + 0.4);
  };
  // N1 새 섬 (notes docs/island-expansion-20261115.md §8, 163A~166A; 사용자 「자연 구역」): over the sea east of the village, the
  // island two thirds the size of this one -- its own coast, a peak (전망대), a south hill, a sea bluff on its east (돌돔), a
  // camp ground's flat, a creek from a spring on the peak's north-west flank to the north-west shore; the bridge to it at z 226
  const NEW_ISLE = Object.freeze({ x: 365, z: 226, r: 145, peak: { x: 393, z: 212, h: 42, s: 70, safe: 11.9, ring: { n: 31, r: 11.84 }, tower: { x: 394.75, z: 216.75, yaw: 1.9199 } /* (1.10.416 S4 assets 178: inside the yard, off the trail, its stair foot by it) */ } /* (1.10.415 S3: inside its stone-walled yard -- 14 -> 11.9, 검토 §2-3 · 결정 72 4 A) */, hill: { x: 327, z: 312, h: 14, s: 34 } /* (1.10.534 행사 언덕: xmas-play BIG -- its top by the hill's crest, 70° east-north-east down, 17.5 m from every walk) */, bluff: { x: 497, z: 214, h: 13, s: 30 }, camp: { x: 259, z: 250, r: 18, h: 3, safe: 22.9, ring: { n: 60, r: 22.9 } }, bridgeZ: 226,
  yard: [[223.6, 243.33], [237.21, 242.85], [243, 238], [249.75, 229.02], [246.25, 222.7], [230.19, 217.49], [228.4, 217.19]] }); /* (사용자 결정 86, notes terminal-yard-20261123 §3: the taxi terminal's yard inside its palisade -- safe too; its two west points past the island's outer fence, the third inside the camp's round) */ /* (1.10.413 S1 사용자 결정 72, 검토 safe-zones-visible §2-1 · §3: `safe` -- the tigers' safe round, read by the server (lib/island-tigers) and the screens (tigers-view) alike; the camp's inside its tall palisade (`ring`: 60 pieces, their middles 22.9 m out)) */
  const CREEK = Object.freeze({ name: '별마루섬 개울', w: 2.4, pts: [[363, 176], [341, 160], [319, 150], [297, 136], [279, 118], [265, 104]] });
  const newIsleR = (th) => NEW_ISLE.r + 4 * Math.sin(3 * th + 0.5) + 2.5 * Math.sin(7 * th + 1.1) + 1.2 * Math.sin(13 * th);
  /* (+ on its land; far off, a bound -- its coast wobbles 7.7 m at most) */
  const newIsleCoast = (x, z) => { const dx = x - NEW_ISLE.x; const dz = z - NEW_ISLE.z; const d = Math.sqrt(dx * dx + dz * dz); return d > NEW_ISLE.r + 12 ? NEW_ISLE.r + 8 - d : newIsleR(Math.atan2(dz, dx)) - d; };
  const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + (h * h * k) / 4; }; // (a soft union: the neck meets the isle and the field in a curve)
  const RIDGE = { a0: (184 * Math.PI) / 180, a1: (356 * Math.PI) / 180, inner: 128, top: 22 }; // 달마루 능선: angles round the north, the cliff's foot radius, the ridge's height
  const PLAZA = { x: 0, z: -84, hw: 44, d0: -112, d1: -52, h: 1.2 }; // 대청마당: a terrace before the cliff (half width, north and south edges)
  const SEA = -0.6;

  // 묶음 5 능선 위 넓히기 (docs/ridge-widen-20261020.md, 사용자 「절벽 위 공간이 굉장히 작은데 그 공간을 더 크게 키우자」): the coast
  // behind the ridge 12 m further out (only along the ridge, easing to nothing over 0.3 rad at each end)
  const ridgeBulge = (th) => { const a = ((th % TAU) + TAU) % TAU; return 12 * Math.min(smooth(RIDGE.a0 - 0.05, RIDGE.a0 + 0.3, a), smooth(RIDGE.a1 + 0.05, RIDGE.a1 - 0.3, a)); };
  const outerR = (th) => R_OUT + ridgeBulge(th) + 3.2 * Math.sin(3 * th + 0.4) + 2.2 * Math.sin(7 * th + 1.3) + 1.2 * Math.sin(13 * th);
  const bayR = (th) => R_BAY + 2.4 * Math.sin(4 * th + 0.9) + 1.4 * Math.sin(9 * th + 2.1);
  // (CI 3차: one point is asked for again straight after -- the island's ground() takes landHeight three times over, the
  // walk grid the coast distance before landHeight does. The last point's answer is kept: the same number, not worked out
  // again. The server's start was 5 s, 3 of them the walk grid; parallel unit tests waited past 8 s for it.)
  const lastOf = (f) => { let lx = NaN; let lz = NaN; let lv = 0; return (x, z) => { if (Object.is(x, lx) && Object.is(z, lz)) return lv; lv = f(x, z); lx = x; lz = z; return lv; }; };
  // > 0 on land: distance (roughly, metres) inside the crescent or the island
  const coastDist = lastOf(coastDistOf);
  function coastDistOf(x, z) {
    const r = Math.hypot(x, z); const th = Math.atan2(z, x);
    const dOut = outerR(th) - r;
    const bx = x, bz = z - BAY_Z; const dBay = Math.hypot(bx, bz) - bayR(Math.atan2(bz, bx));
    const crescent = Math.min(dOut, dBay);
    const isle = ISLE.r + 1.2 * Math.sin(5 * Math.atan2(z - ISLE.z, x) + 0.7) - isleDist(x, z);
    let cape = -Infinity; for (const c of CAPES) cape = Math.max(cape, c.r - Math.hypot(x - c.x, z - c.z)); // (a loop, not a list made per call)
    // (the village counts only where it could: its box's distance bounds it from above -- the wobble 2.3 and the soft union's 2.5
    // at most -- and the soft union is the isle itself once the village is 12 below it; the same answer, no seam, a third of the cost)
    const ox = Math.max(VILLAGE.x0 - x, 0, x - VILLAGE.x1); const oz = Math.max(NECK.z0 - NECK.hw - z, 0, z - VILLAGE.z1);
    const isle2 = newIsleCoast(x, z); // (N1 새 섬)
    if (11 - Math.hypot(ox, oz) <= isle - 12) return Math.max(crescent, isle, cape, isle2); // (the bends 8.5 at most, the soft union 2.5)
    const village = smax(-villageDist(x, z) + villageWob(x, z), -neckDist(x, z) + 1.2 * Math.sin(z * 0.09), 10);
    return Math.max(crescent, smax(isle, village, 12), cape, isle2);
  }
  const inBay = (x, z) => Math.hypot(x, z - BAY_Z) < bayR(Math.atan2(z - BAY_Z, x)) && Math.hypot(x, z) < outerR(Math.atan2(z, x)) + 4 && z < TIP_Z;

  // 0..1: how far into the ridge band (1 on the ridge top), by angle round the north and radius
  function ridgeAt(x, z) {
    const th = Math.atan2(z, x); const a = ((th % TAU) + TAU) % TAU; // 0..2π, north = 3π/2
    const along = Math.min(smooth(RIDGE.a0, RIDGE.a0 + 0.22, a), smooth(RIDGE.a1, RIDGE.a1 - 0.22, a));
    const r = Math.hypot(x, z);
    const across = smooth(RIDGE.inner - 1.5, RIDGE.inner + 4.5, r); // the steep inner face (the cliff)
    return along * across;
  }

  // 거울호수, the rivers, the pools under the falls
  const LAKE = { x: -105, z: -26, rx: 20, rz: 14 };
  const RIVERS = [
    { name: '서쪽 강', w: 5, pts: [[-124, -55], [-118, -44], [-110, -36]] },
    { name: '서쪽 강', w: 5.5, pts: [[-106, -12], [-111, 10], [-108, 30], [-99, 48], [-88, 62]] },
    { name: '은하내', w: 5, pts: [[111, -78], [114, -60], [124, -40], [146, -22], [168, -12]] },
  ];
  const POOLS = [{ x: -124, z: -55, r: 7 }, { x: 111, z: -78, r: 7, hw: 4.5 }]; // (hw: the sheet's half width -- 문제 기록 12 「폭포를 더 크게」: the east one twice as wide) // 마루폭포 under the ridge's west end (204°), the east fall (325°) -- clear of 관공서·계단 (206–241°) and 백화점 (298–312°)
  const ISLE_POND = { x: 8, z: TIP_Z + 4, rx: 6, rz: 4 };
  function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(px - ax - dx * t, pz - az - dz * t); }
  const lineDist = (x, z, pts) => { let d = Infinity; for (let i = 0; i + 1 < pts.length; i++) d = Math.min(d, segDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1])); return d; };
  const riverDist = (x, z) => { let d = Infinity; for (const r of RIVERS) d = Math.min(d, lineDist(x, z, r.pts) - r.w / 2); return d; };
  // (CI 3차: each river's box, grown past its half width and ground()'s 2.2 m bank by a metre more -- outside every box no
  // river is near enough to cut the ground, and its distance need not be worked out)
  const RIVER_BOX = RIVERS.map((r) => { const m = r.w / 2 + 3.2; const xs = r.pts.map((p) => p[0]); const zs = r.pts.map((p) => p[1]); return [Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...zs) - m, Math.max(...zs) + m]; });
  const nearRiver = (x, z) => { for (let i = 0; i < RIVER_BOX.length; i += 1) { const b = RIVER_BOX[i]; if (x > b[0] && x < b[1] && z > b[2] && z < b[3]) return true; } return false; }; /* (1.10.352 ⑨: no callback a call) */
  const lakeDist = (x, z) => (Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz) - 1) * Math.min(LAKE.rx, LAKE.rz);
  const poolDist = (x, z) => { let d = Infinity; for (let i = 0; i < POOLS.length; i += 1) { const p = POOLS[i]; const dx = x - p.x; const dz = z - p.z; const e = Math.sqrt(dx * dx + dz * dz) - p.r; if (e < d) d = e; } return d; };
  const islePondDist = (x, z) => (Math.hypot((x - ISLE_POND.x) / ISLE_POND.rx, (z - ISLE_POND.z) / ISLE_POND.rz) - 1) * ISLE_POND.rz;

  // 동산 다듬기 (gamecenter-notes docs/terrain-paint-design-20261025.md 3, 사용자 「진행해」: no baked height picture -- shapes
  // added to the ground's own formula, the same on the server and every screen): a short list, each in open ground (no walk,
  // door, stair, bridge or lot within its round -- test/terrain-brushes.test.js), the plaza, the isle and the buildings'
  // pads flattened after it as before. mound: a round rise; hollow: a dip; terrace: a hill in flat steps with short risers;
  // ledge: a step across the round (yaw: the step's facing), a little cliff
  const BRUSHES = Object.freeze([
    { kind: 'terrace', x: 82, z: -58, r: 14, h: 4, steps: 2 },
    { kind: 'mound', x: 50, z: -22, r: 15, h: 3.6 },
    { kind: 'mound', x: 138, z: 34, r: 13, h: 3 },
    { kind: 'hollow', x: -126, z: 70, r: 12, h: 0.9 },
    { kind: 'ledge', x: -86, z: -58, r: 13, h: 2.4, yaw: 0.6 },
  ].map((b) => Object.freeze(b)));
  // 행사 언덕 (399 A): the sled hill raised on the grass by the coastal road (F) -- 별마루섬's south hill gave it before, its
  // forest kept off the lane. A ramp: a 3 m flat top, `len` m down along `yaw` (smooth both ends, 0.26 on average like the old
  // run), banks round it at `bank` (with the run's own fall 0.8 at most -- walkable, terrain-brushes.test); the run-out and the
  // snow field (`field`: s along, u across) on the flat grass past its foot. The biggest that keeps off the walks there (scratchpad fit)
  const SLED_HILL = Object.freeze({ x: 87.5, z: 15, yaw: 3.7525 /* (215°: down to the south-west) */, h: 8 /* (409 A: 7 m over the grass -- the soft foot takes 1) */, len: 26.9 /* (0.26 a metre) */, ease: 4, top: 3, bank: 0.72, run: 10, half: 1.6, clear: 3.2, safe: 45, field: Object.freeze({ s: 37.9, u: -11, w: 12, d: 8 }) });
  const SH_UX = Math.sin(SLED_HILL.yaw); const SH_UZ = Math.cos(SLED_HILL.yaw);
  const SH_REACH = SLED_HILL.len + SLED_HILL.h / SLED_HILL.bank + 6; /* (a round round all of it: cheap out) */
  function rampAt(x, z) {
    const H = SLED_HILL; const dx = x - H.x; const dz = z - H.z; if (dx * dx + dz * dz > SH_REACH * SH_REACH) return 0;
    const s = dx * SH_UX + dz * SH_UZ; const u = dx * SH_UZ - dz * SH_UX;
    const E = H.ease; const lin = (t) => (t <= 0 ? 0 : t >= E ? t - E / 2 : (t * t) / (2 * E)); const ss = Math.max(0, Math.min(H.len, s));
    const c = Math.max(0, H.h - (H.h / (H.len - E)) * (lin(ss) - lin(ss - (H.len - E)))); /* (409 A: one even slope, its top and foot eased over 4 m -- the flat top for s < 0) */
    const soft = (d) => (d <= -1.5 ? 0 : d >= 1.5 ? d : ((d + 1.5) * (d + 1.5)) / 6); const out = Math.hypot(soft(-H.top - s), soft(Math.abs(u) - H.clear)); /* (how far outside the lane and its top -- its edges rounded over 3 m: the 2 m drawn ground cuts no crease, dalmaru-island heightAt) */
    const v = c - H.bank * out; return v <= 0 ? 0 : v >= 2 ? v - 1 : (v * v) / 4; /* (soft at the foot, 0 past it: no kink to trip on -- the top 1 m under h + 1) */
  }
  const onSledHill = (x, z, m = 0) => rampAt(x, z) > 0.05 || (() => { const dx = x - SLED_HILL.x; const dz = z - SLED_HILL.z; const s = dx * SH_UX + dz * SH_UZ; const u = dx * SH_UZ - dz * SH_UX; const F = SLED_HILL.field; return (s >= -SLED_HILL.top - m && s <= SLED_HILL.len + SLED_HILL.run + m && Math.abs(u) <= SLED_HILL.clear + m) || (Math.abs(s - F.s) <= F.w / 2 + m && Math.abs(u - F.u) <= F.d / 2 + m); })(); /* (the hill, its run-out and the field: no tree, bush or rock -- dalmaru-island) */
  /* (412 · 사용자 12-14 「언덕에는 잡초가 안 자라게, 그 공간으로 다른 행사도」: the hill's ground as one named round -- its top and banks, the run-out,
     the snow field, 2 m about -- what clears trees, keeps weeds and the like from growing, and a later event's place all read this one) */
  const EVENT_HILL = (() => { const H = SLED_HILL; const F = H.field; const side = H.clear + H.h / H.bank;
    const back = H.h / H.bank; const k = back / Math.SQRT2; /* (the ground falls away behind the top too, rounded) */ const pts = [[-H.top, -side], [-H.top, side], [-H.top - back, 0], [-H.top - k, -H.clear - k], [-H.top - k, H.clear + k], [H.len + H.run, -H.clear], [H.len + H.run, H.clear], ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [F.s + (a * F.w) / 2, F.u + (b * F.d) / 2]))];
    const ss = pts.map((p) => p[0]); const us = pts.map((p) => p[1]); const sm = (Math.min(...ss) + Math.max(...ss)) / 2; const um = (Math.min(...us) + Math.max(...us)) / 2;
    const r = Math.max(...pts.map(([s, u]) => Math.hypot(s - sm, u - um))) + 2;
    return Object.freeze({ x: Math.round((H.x + SH_UX * sm + SH_UZ * um) * 10) / 10, z: Math.round((H.z + SH_UZ * sm - SH_UX * um) * 10) / 10, r: Math.round(r * 10) / 10 }); })();
  const inEventHill = (x, z, m = 0) => Math.hypot(x - EVENT_HILL.x, z - EVENT_HILL.z) <= EVENT_HILL.r + m && (rampAt(x, z) > 0 || onSledHill(x, z, 2 + m)); /* (the round only a quick bound: inside it, the hill's own ground -- its banks, run-out and field, 2 m about; not the shore or the stop the round's edge reaches) */
  function brushAt(x, z) {
    let add = rampAt(x, z);
    for (let i = 0; i < BRUSHES.length; i += 1) { const b = BRUSHES[i]; /* (1.10.352 ⑨) */
      const bx = x - b.x; const bz = z - b.z; const d = Math.sqrt(bx * bx + bz * bz); if (d >= b.r) continue;
      const p = 0.5 + 0.5 * Math.cos((Math.PI * d) / b.r); // (1 in the middle, 0 at the rim, smooth both ends)
      if (b.kind === 'mound') add += b.h * p;
      else if (b.kind === 'hollow') add -= b.h * p;
      else if (b.kind === 'terrace') { // flat steps, each a grass bank up (0.55 on average: its steepest 0.83, under walkable()'s 0.9) -- the outer one by the rim
        const rise = b.h / b.steps; const bw = rise / 0.55; for (let k = 0; k < b.steps; k += 1) { const at = b.r - bw / 2 - 0.4 - k * (b.r * 0.42); add += rise * (1 - smooth(at - bw / 2, at + bw / 2, d)); }
      }
      else if (b.kind === 'ledge') { const bw = b.h / 0.55; add += b.h * smooth(-bw / 2, bw / 2, (x - b.x) * Math.cos(b.yaw) + (z - b.z) * Math.sin(b.yaw)) * Math.min(1, p * 2.2); }
    }
    return add;
  }
  const landHeight = lastOf(landHeightOf);
  // N1 새 섬's own ground (the review's formula, §8-2): fields rising from the shore, the peak, hill and bluff as round rises,
  // the camp ground flat at 3 m (blended over 14 m), its beaches 7 m of sand -- but where the land stands over 6 m, a 1.2 m
  // drop (the bluff's sea cliff); the creek's bed 0.7 m down, its banks over 5 m
  const creekDist = (x, z) => lineDist(x, z, CREEK.pts) - CREEK.w / 2;
  function newIsleHeight(x, z, cd) {
    let h = 0.6 + 0.9 * smooth(0, 40, cd) + 0.3 * Math.sin(x * 0.07) * Math.cos(z * 0.06);
    for (const p of [NEW_ISLE.peak, NEW_ISLE.hill, NEW_ISLE.bluff]) { const dx = x - p.x; const dz = z - p.z; h += p.h * Math.exp(-(dx * dx + dz * dz) / (p.s * p.s)); }
    const C = NEW_ISLE.camp; const dc = Math.hypot(x - C.x, z - C.z); if (dc < C.r + 14) h = lerp(C.h, h, smooth(C.r, C.r + 14, dc));
    const beach = h > 6 ? 1.2 : 7; if (cd < beach) h = lerp(SEA - 0.3, h, cd / beach);
    const cr = lineDist(x, z, CREEK.pts); if (cr < 5) h -= 0.7 * (1 - smooth(1.5, 5, cr));
    return gateCut(x, z, h);
  }
  /* 1.10.394 N4-c (notes n4-plan-20261120 §5-4, 결정 41-1 B; assets 163 ground-cut.json): inside the wide gate on 별마루다리's head the ground
     rose 0.57 m where its leaves swing in -- cut, only inside the gate's line (lz > 0) and never raised: flat at the line's height 0.04 for
     7 m along it and 2.3 m in, then 0.3 a metre up inward and to both sides (round at the corners), at most 0.55 m deep. The gate's
     place and turn as isle2-props puts it (#182 of the fence). 1.10.408 assets 171 (ground-cut171.json): the road gate's longer, wider leaves and
     its wickets -- flat 9.2 m along and 3 m in, at most 0.65 deep (every leaf 15.8 cm and more over it at every opening) */
  const GATE_CUT = Object.freeze({ x: 228.23, z: 225.65, c: Math.cos(1.327), s: Math.sin(1.327), y: 0.04, hw: 4.6, d: 3.0, slope: 0.3, max: 0.65 });
  function gateCut(x, z, h) {
    const G = GATE_CUT; const dx = x - G.x; const dz = z - G.z; if (dx * dx + dz * dz > 100) return h;
    const lx = dx * G.c - dz * G.s; const lz = dx * G.s + dz * G.c; if (lz <= 0) return h;
    const t = G.y + G.slope * Math.hypot(Math.max(0, lz - G.d), Math.max(0, Math.abs(lx) - G.hw));
    return Math.max(Math.min(h, t), h - G.max);
  }
  function landHeightOf(x, z) {
    const cd = coastDist(x, z);
    if (cd < 0) return SEA - 0.35 + cd * 0.35; // the sea floor going down
    if (newIsleCoast(x, z) >= cd) return newIsleHeight(x, z, cd); // (N1: the new island's land -- its own formula)
    const r = Math.hypot(x, z);
    const onIsle = isleDist(x, z) < ISLE.r + 4;
    // the fields: rise gently away from 윤슬만 and the coast, a little roll
    let h = 0.6 + 0.9 * smooth(0, 60, cd) + 0.35 * Math.sin(x * 0.07) * Math.cos(z * 0.06);
    // the ridge: 22 m on top, a sheer inner face; its outer side falls to sea cliffs
    const rg = ridgeAt(x, z);
    if (rg > 0) { const outerFall = smooth(2, 9, cd); /* (묶음 5: flat nearly to the coast, then the sea cliff) */ h = lerp(h, RIDGE.top * (0.55 + 0.45 * outerFall) + 1.5 * Math.sin(x * 0.11), rg); }
    h += brushAt(x, z); // (동산 다듬기)
    // 대청마당: a flat terrace up to the cliff's foot
    const px = Math.max(0, Math.abs(x - PLAZA.x) - PLAZA.hw); const pz = Math.max(0, PLAZA.d0 - z, z - PLAZA.d1);
    const outP = Math.hypot(px, pz); if (outP < 8 && rg < 0.5) h = lerp(PLAZA.h, h, smooth(0, 8, outP));
    if (onIsle) h = lerp(0.9, h, smooth(ISLE.r - 2.5, ISLE.r + 4, isleDist(x, z))); // (2회차 15: flat nearer the shore -- the lots by it)
    if (z > 160) { const v = Math.min(villageDist(x, z), neckDist(x, z)); if (v < 4) h = lerp(0.9, h, smooth(-7, 3, v)); } // (v1.10.230: the village's field and its neck flat, as the isle)
    // beaches: the last few metres to the water lie low (not under the ridge's sea cliffs)
    const beach = rg > 0.3 ? 1.2 : 7;
    if (cd < beach) h = lerp(SEA - 0.3, h, cd / beach);
    return h;
  }
  const cutAt = (h, dist, depth, bank) => (dist < bank ? lerp(Math.min(h, SEA - depth), h, smooth(-0.5, bank, dist)) : h); /* (1.10.352 ⑨: no closure made each call) */
  function ground(x, z) {
    let h = landHeight(x, z);
    h = cutAt(h, nearRiver(x, z) ? riverDist(x, z) : Infinity, 0.9, 2.2); h = cutAt(h, lakeDist(x, z), 1.6, 3); h = cutAt(h, poolDist(x, z), 1.8, 2.5); h = cutAt(h, islePondDist(x, z), 0.8, 1.5);
    for (let i = 0; i < HEAD_PONDS.length; i += 1) { const f = HEAD_PONDS[i]; const fx = x - f.x; const fz = z - f.z; const d = Math.sqrt(fx * fx + fz * fz) - f.r; if (d < 1.2) h = lerp(Math.min(h, f.y - 0.6), h, smooth(-0.3, 1.2, d)); } // (2회차 18: the ponds over the falls)
    return h;
  }
  const heightAt = (x, z) => Math.max(ground(x, z), SEA);
  // 문제 기록 2회차 18 (사용자 「폭포 위쪽엔 물이 없는데 물이 흐르는 게 이상해. 위에 작은 연못이라도 만들어 이어지게」): each fall
  // from its pool up the face to the lip (the side the land is highest, where it reaches 0.6 m under that), and over the
  // lip a small pond of its own height on the ridge the fall runs out of -- worked out before the ponds are dug
  const HEAD_PONDS = [];
  const FALLS = POOLS.map((p) => {
    let a = 0; let top = -Infinity;
    for (let k = 0; k < 72; k += 1) { const t = (k / 72) * Math.PI * 2; const h = heightAt(p.x + Math.cos(t) * (p.r + 4), p.z + Math.sin(t) * (p.r + 4)); if (h > top) { top = h; a = t; } }
    const ux = Math.cos(a); const uz = Math.sin(a); let lip = p.r; while (lip < p.r + 4 && heightAt(p.x + ux * lip, p.z + uz * lip) < top - 0.6) lip += 0.25;
    // (the spot whose rim stays highest, its edge at the lip -- 마루폭포's crest is narrow, a cliff 2 m to one side)
    const r = 1.8; const rimOf = (x, z) => { let m = Infinity; for (let k = 0; k < 16; k += 1) { const t = (k / 16) * Math.PI * 2; m = Math.min(m, landHeight(x + Math.cos(t) * r, z + Math.sin(t) * r)); } return m; };
    let best = null; const lx = p.x + ux * lip; const lz = p.z + uz * lip;
    for (let al = r - 0.2; al <= r + 0.5; al += 0.35) for (let ac = -1.5; ac <= 1.5; ac += 0.5) { const x = lx + ux * al - uz * ac; const z = lz + uz * al + ux * ac; if (Math.hypot(x - lx, z - lz) > r + 0.5) continue; const rim = rimOf(x, z); if (!best || rim > best.rim) best = { x, z, rim }; }
    return { pool: p, ux, uz, lip, top, pond: { x: best.x, z: best.z, r, y: best.rim - 0.12 } };
  });
  HEAD_PONDS.push(...FALLS.map((f) => f.pond));
  const inHeadPond = (x, z) => HEAD_PONDS.some((f) => Math.hypot(x - f.x, z - f.z) < f.r + 0.3 && ground(x, z) < f.y);
  const inCreek = (x, z) => Math.abs(x - 314) < 60 && Math.abs(z - 140) < 48 && creekDist(x, z) < 0; // (N1 새 섬's creek: its water, over its bed -- a box first)
  const isWater = (x, z) => ground(x, z) < SEA || inHeadPond(x, z) || inCreek(x, z);
  // walkable: on land above the water, not on the cliff faces (too steep)
  function slopeAt(x, z) { const e = 1; return Math.hypot(ground(x + e, z) - ground(x - e, z), ground(x, z + e) - ground(x, z - e)) / (2 * e); }
  const walkable = (x, z) => !isWater(x, z) && slopeAt(x, z) < 0.9;

  // 계절 구역 4곳: 푸른숲골(서쪽 팔), 북쪽 가운데, 잔치마루(동쪽 팔), 툇마루섬
  function seasonZoneAt(x, z) {
    if (isleDist(x, z) < ISLE.r + 6 || (z > 160 && Math.min(villageDist(x, z), neckDist(x, z)) < 6)) return 3; // (v1.10.230: the village with the isle)
    const a = ((Math.atan2(z, x) % TAU) + TAU) % TAU; const deg = (a * 180) / Math.PI;
    return deg >= 115 && deg < 225 ? 0 : deg >= 225 && deg < 315 ? 1 : 2;
  }
  const BRIDGE_Z = 140; // 윤슬다리 (assets 55 bridge.yunseul, 50 m): centred over the 45 m of water between 툇마루섬 and each cape, 2.5 m on land at each end
  const BRIDGES = [-1, 1].map((sgn) => ({ x: sgn * 59.35, z: BRIDGE_Z, length: 42, ends: [[sgn * 38.35, BRIDGE_Z], [sgn * 80.35, BRIDGE_Z]] })); // (the model is 50 m: drawn to this length)
  /* (1.10.389 N3-a, 사용자 27A·37-3, assets 133: the east one high and long for the boats under it -- 56 m at the model's own length, a
     flat-topped trapezoid 7.0 m over the sea; its ramps' last 9 m on land each side. `bank`: the road's bank keeps to the old 42 m, the
     ground round its ends as it was) */
  Object.assign(BRIDGES[1], { length: 56, ends: [[31.35, BRIDGE_Z], [87.35, BRIDGE_Z]], high: true, bank: 42, lane: true, flat: [1] });
  /* (1.10.412 L3 (사용자 결정 67 · 69, notes taxi-island-loop §3 · bridges-two-way §8, b055b39b): the west one the same -- high and wide (assets 170),
     56 m, its ends 7 m out each way (-87.35 · -31.35); the ring's road over it. `flat`: the end whose ground leans across -- the cape's) */
  Object.assign(BRIDGES[0], { length: 56, ends: [[-87.35, BRIDGE_Z], [-31.35, BRIDGE_Z]], high: true, bank: 42, lane: true, flat: [0] }); /* (1.10.405 L0 `taxi`: the box the taxi keeps one lane in -- island-taxi reads the bridges from here. 1.10.407 assets 170: two lanes now, none; `lane`: the taxi road over it, its yellow middle line drawn on the deck) */
  // (N1 새 섬: the village's east shore (168.25) to the new island's west shore (224) over 55.8 m of water, 3 m on land each end --
  // the same 윤슬다리 model drawn to 61.75 m, 새 섬다리)
  /* (1.10.411 assets 173, notes taxi-island-loop §2 ㄹ: the west river's road bridge on L2 -- 14 m, 7.8 m wide, low and arched (0.4), across the river
     slantwise: its way (dir) from its north-east end to its south-west) */
  { const RIV = { x: -92.5, z: 55.5, dir: [-0.4138, 0.9104], half: 7 }; BRIDGES.push({ x: RIV.x, z: RIV.z, length: 14, dir: RIV.dir, ends: [-1, 1].map((s) => [RIV.x + RIV.dir[0] * RIV.half * s, RIV.z + RIV.dir[1] * RIV.half * s]), river: true, lane: true }); }
  BRIDGES.push({ x: 196.125, z: NEW_ISLE.bridgeZ, length: 61.75, ends: [[165.25, NEW_ISLE.bridgeZ], [227, NEW_ISLE.bridgeZ]], isle2: true }); /* (L0: its one-lane box on through the wide gate -- 1.10.408 assets 171: two lanes and walks, 7.8 m, as the 윤슬다리; none) */
  // where the pieces stand (assets 55): angles round the island's centre, degrees (north = 270), r = distance from it
  const deg = (r, a) => ({ x: Math.round(r * Math.cos((a * Math.PI) / 180) * 10) / 10, z: Math.round(r * Math.sin((a * Math.PI) / 180) * 10) / 10, yawToCentre: Math.atan2(-Math.cos((a * Math.PI) / 180), -Math.sin((a * Math.PI) / 180)) });
  const PLACES = {
    // (361 문제 기록 a3933cc0 「동상들 끼리의 거리가 너무 멀어 … 좁혀서」: 3 m between the frames (0.85 m × m wide) at 126.5 m -- was ~10 m;
    // the cliff on either side left for more)
    niches: [[270, 14], [264, 10], [276, 10], [259.4, 7], [280.6, 7], [255.3, 7], [284.7, 7]].map(([a, m], i) => ({ ...deg(RIDGE.inner - 1.5, a), m, now: i < 3 })), // 기부 1위·2위·대회 우승 now, the rest empty
    facadeTownhall: deg(RIDGE.inner - 2, 235), facadeMall: deg(RIDGE.inner - 2, 305),
    stairs: { from: deg(RIDGE.inner - 2, 226), to: deg(RIDGE.inner - 2, 210.5) }, // up the cliff face westward beside 관공서 (문제 기록 3회차 11: on along the ridge, its foot 2 m and more off the hall's front)
    lighthouse: { x: -96, z: 144 }, pier: { x: 98, z: 150, yaw: Math.PI * 0.75 }, dock: { x: 0, z: 3.5 }, // (its gangway onto the beach)
    dock2: { x: 223.6, z: 197 }, // (1.10.389 N3-a 별마루섬 부두: its float's middle; the gangway east onto the beach -- dalmaru-island DOCK2)
    gamehall: { x: 56, z: -66 }, jail: { x: -66.4, z: -75.7 } /* (R4 구치소: by 관공서, level ground clear of the walks, its door south to the walk east of it) */, notice: { x: -42, z: -71 }, /* (묶음 5: 알림마루 -- one row along 대청마당's west edge, its middle) */ village: { x: -60, z: -30 }, contest: { x: 120, z: 18 }, museum: { x: 108, z: 58 }, farm: { x: -128, z: 50 },
    // 2단계 (2026-10-19): the rest of what stands by hand -- [x, z] or { x, z, face: [x, z] } (the point its front looks at)
    spawn: { x: -22, z: -60 }, // 첫 접속 자리: 알림마루's east side, on 대청마당
    records: { x: 64, z: -86, face: [60, -95] }, missions: { x: -42.2, z: -82, face: [-30, -82] } /* (1.10.325 대청마당 다시 배치 54A: the 알림마루 row's north end) */, // beside the 게임관 (묶음 5 배치 점검: 기록관 off the 백화점 walk, facing it; 미션 게시판 by the hall's door, off its walk)
    admin: { x: -54, z: -72, face: [-40, -76] }, chat: { x: -86, z: -4, face: [-100, -20] }, climb: { x: -128, z: -12, face: [-112, -10] },
    // (the trader and the 작명소 are indoors: the 백화점's 노점 and the 관공서's 개명 신청 window)
    lane: [[-52, -48], [-74, -4]], // 이웃골's street (the islanders' ten houses either side of it)
    // (거리 악단 자리 2026-10-25 「너무 뜬금없이 있어」: a paved round 6 m across on 물가 거리's land side, west of where the
    // walk goes down to 배 타는 곳 (266.5°, its middle 105.3 from the bay's centre -- the walk's edge 102.6; clear of the
    // photographer's spot west of it); faces the water)
    mural: { x: -33, z: -105, face: [0, -84] } /* (1.10.325 54A: to the north-west 쉼터, facing the fountain) */, busk: { x: -8, z: -15.5, face: [0, 95] } /* (1.10.411 assets 179 ①: off L2's corner -- its four spots were on the new road; 179's (-8.9, -14.1) put a bench by the photographer's spot (-12, -12): the one place near it clear of her, the electrician's toolbox and both roads (work: busk411)) */, stones: { x: -103.5, z: 39 }, bookcart: { x: -25, z: -91, face: [-20, -86] }, /* (묶음 5: by the north-west garden, off 알림마루) */
    omokTable: { x: -94, z: -8, face: [-86, -4] }, birthday: { x: 9.9, z: -74.1, face: [0, -84] }, /* (1.10.346 155A C안: across the north walk from the 벼룩시장 board) */
    hallLamps: [[-4.1, -22], [5.0, -30], [-4.1, -38]], // the three lamps the electrician mends, beside the walk to the water (off it; T1 길 넓히기: at the taxi road's walk's outer edge, 4.5 m from its middle at x 0.5)
    stationmaster: { x: 89, z: 146 }, // by 달끝역's way in (1.10.389 N3-a: from (83, 137) -- the high bridge's ramp stands there now; 2.2 m from the station's way in (88.3, 143.9) then -- 4.3 m from 1.10.407's straight one (91.9, 142.9) -- 3.5 m off the bridge's side, 6.7 off the road's middle, by the walk)
    // 5단계 the quest givers and the places they send one to (lib/island-quests.js; 지금 섬's own spots there)
    // October's fields (a scarecrow and a hay bale each), its brooms, hay and a cauldron by 거울호수 (island-halloween.js)
    halloween: { fields: [[-60, 20], [60, 20], [120, 40], [-8, 150], [-132, 30]], extras: [['broom', -112, -22, 0.6], ['broom', -96, 36, 2.1], ['hay', -122, 46, 1.2], ['cauldron', -82, -24, 1.57]] },
    quests: { photographer: { x: -12, z: -12 }, gardener: { x: -131, z: 40.2 } /* (문제 기록 5회차 8 「정원사 할머니도 너무 뜬금없는 곳에 서 있어」: in her own little garden by the farm's gate, off its trail -- plaza-scene puts her flower bed and watering can there) */, flowers: { x: -94, z: 44 }, fisher: { x: 84, z: 133 }, pierEnd: { x: 107, z: 165 },
      station: { x: -88.3, z: 140.3 } /* (v1.10.233: 3.6 m off the lift's door -- its prompt took the 이름판's within 2.6 m, 철이's 2단계 never showed) */, stonesBank: { x: -99, z: 36 }, kid: { x: -15, z: -60.5 } /* (1.10.338 plaza-relayout 55A: off the 경매 게시판's place at (-9, -64); 1.10.340: 1 m off the long garden) */, pumpkin: { x: 0, z: -78.5 } },
  };
  const TRAIN = { r: 194, /* (묶음 5: out from the widened ridge coast, ~177) */ stations: { west: Math.PI - Math.atan2(TIP_Z, TIP_X), north: -Math.PI / 2, east: Math.atan2(TIP_Z, TIP_X), isle: Math.PI / 2 } };
  // (v1.10.160 역 터, 사용자 「땅 다지기」: each stop -- its angle (°), the platform's distance from the centre, its height over the
  // sea, the lift at its end ahead (+1) or behind (-1); island-train runs the line by them, dalmaru-island levels the ground under
  // each lift and its way in. liftAt: the platform 3.24 m in from the line (island-train DOCK), the lift 5.5 m past its middle,
  // the way in 7 m inland of the lift -- test/station-ground checks it against island-train's own)
  const toDeg = (t) => (t * 180) / Math.PI;
  // (1.10.407 a0d86433 「승강장 올라가는 부분 방향」: 달끝역 · 초승역 go in straight north (`in`, the way in's direction), not 32°
  // aslant toward the centre -- it reached the wide 윤슬다리's new guard 4.3 m off its middle; the new way in is 4.5 m past its end)
  TRAIN.stops = { E: { a: toDeg(TRAIN.stations.east), r: 179, y: 14, lift: 1, in: [0, -1] }, I: { a: 90, r: 175.5, y: 12, lift: 1 }, W: { a: toDeg(TRAIN.stations.west), r: 179, y: 14, lift: -1, in: [0, -1] }, N: { a: 270, r: 165, y: 27, lift: 1 } };
  TRAIN.entryOf = (id, x, z) => { const r = Math.hypot(x, z); const [ux, uz] = TRAIN.stops[id].in || [-x / r, -z / r]; return [x + ux * 7, z + uz * 7]; };
  TRAIN.liftAt = (id) => {
    const s = TRAIN.stops[id]; const t = (s.a * Math.PI) / 180; const pr = s.r - 3.24;
    const x = pr * Math.cos(t) + s.lift * 5.5 * Math.sin(t); const z = pr * Math.sin(t) - s.lift * 5.5 * Math.cos(t);
    return { x, z, entry: TRAIN.entryOf(id, x, z) };
  };
  const NAMES = { island: '달마루섬', ridge: '달마루 능선', cliff: '영웅마루', plaza: '대청마당', notice: '알림마루', bay: '윤슬만', isle: '툇마루섬', bridge: '윤슬다리', village: '이웃골', west: '푸른숲골', lake: '거울호수', falls: '마루폭포', east: '잔치마루', eastRiver: '은하내', lighthouse: '초승등대', pier: '달끝나루', newIsle: '별마루섬', newBridge: '별마루다리', camp: '캠핑장', peak: '전망대 봉우리', creek: '별마루섬 개울' }; /* (N1: 사용자 2026-11-18 「A」 -- 별마루섬, 별마루다리) */

  return { TAXI_GATES: Object.freeze([Object.freeze({ x: GATE_CUT.x, z: GATE_CUT.z, yaw: Math.atan2(GATE_CUT.s, GATE_CUT.c), y: GATE_CUT.y })]) /* (408: its turn too -- the bridge end's flat stops short of its line) */ /* (1.10.406 결정 65-1: the gates the taxi stops for -- 별마루다리's wide gate) */, VILLAGE, NECK, villageDist, neckDist, CAPES, BRUSHES, brushAt, PLACES, BRIDGE_Z, R_OUT, R_BAY, BAY_Z, R_ISLE, TIP_X, TIP_Z, ISLE, RIDGE, PLAZA, SEA, LAKE, RIVERS, POOLS, ISLE_POND, BRIDGES, TRAIN, NAMES, FALLS, HEAD_PONDS, inHeadPond,
    coastDist, inBay, ridgeAt, landHeight, ground, heightAt, isWater, slopeAt, walkable, seasonZoneAt, riverDist, lakeDist, smooth, lerp, wrap,
    NEW_ISLE, CREEK, newIsleCoast, creekDist, inCreek, SLED_HILL, onSledHill, EVENT_HILL, inEventHill };
}));
