// v1.10.7: the island's shape and where a character may stand, shared word for word by the browser (island.js builds
// the 3D island from it) and the server (which checks the positions it keeps -- the same-day spot, later events and
// people walking about). Pure numbers, no Three.js. Moved here unchanged from island.js (v1.10.0).
(function (root, factory) {
  const api = factory();
  // (달마루섬 5단계: the island -- 달마루섬, built over this as the browser does; 묶음 3: the old island's switch is gone)
  if (typeof module === 'object' && module.exports) module.exports = require('./dalmaru-island.js')(require('./dalmaru-terrain.js'), api);
  else root.IslandTerrain = api;
}(typeof self !== 'undefined' ? self : this, () => {

  const TAU = Math.PI * 2;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const bump = (d, w) => Math.exp(-((d / w) ** 2));
  const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const lerp = (a, b, t) => a + (b - a) * t;

  // --- shape ---------------------------------------------------------------------------------------------------------
  // Distance from the centre to the shore in direction th (x east, z south). About 200 across: ~40 s of straight walking.
  function coastR(th) {
    return 100 + 7 * Math.sin(3 * th + 0.6) + 5 * Math.sin(5 * th + 2) + 3 * Math.sin(8 * th + 0.3)
      - 17 * bump(wrap(th - Math.PI / 2), 0.2) // the harbour bay (south)
      + 12 * bump(wrap(th + Math.PI / 4), 0.13) // a cape (north-east)
      - 9 * bump(wrap(th - Math.PI), 0.22) // a west bay
      + 7 * bump(wrap(th + 2.4), 0.15);
  }
  const coastDist = (x, z) => coastR(Math.atan2(z, x)) - Math.hypot(x, z); // > 0 on land
  const cliffAt = (x, z) => smooth(0.35, 0, Math.abs(wrap(Math.atan2(z, x) + Math.PI / 2 + 0.1)) - 0.55); // the north coast

  const PLAZA_R = 16; // the raised central plaza (flat top), ramps down to 22
  const PLAZA_H = 1;
  const HILLS = [[-60, -30, 7, 15], [-12, -82, 4, 13], [26, -76, 5, 12], [-24, 68, 3, 9], [72, 30, 3, 10], [-82, 16, 2.5, 9]];
  const POND = { x: -50, z: 44, r: 8 };

  // Areas (the map labels them; buildings and walks are placed around them).
  const AREAS = {
    plaza: { x: 0, z: 0, label: '중앙광장' },
    hall: { x: 0, z: -48, label: '게임관' },
    shops: { x: 50, z: -2, label: '상점가' },
    nature: { x: -46, z: 46, label: '자연 구역' },
    climb: { x: -60, z: -30, label: '등반 도전' },
    harbor: { x: 6, z: 92, label: '선착장' },
  };

  // Facility spots: position and the point the front faces. `kind` picks the model in plaza-scene.
  const SPOTS = {
    games: { x: 0, z: -58, face: [0, -40], kind: 'hall', wall: 0xffe3b3, roof: 0xf08a6b },
    records: { x: -20, z: -48, face: [-6, -42], kind: 'house', wall: 0xf3e2ff, roof: 0x9b7fd6 },
    missions: { x: 13, z: -46, face: [0, -42], kind: 'board', tint: 0x8fd18a },
    // v1.10.30 상점가 꾸미기 점포 세분화: across the street from the shops, facing them (the reserved lot is the 잡화점)
    store: { x: 48, z: -15, face: [48, 0], kind: 'mall', wall: 0xf3e6c8, roof: 0xd9734f }, // v1.10.92 백화점 (사용자 2026-10-18, assets 43): the shop street's shops in one building, its sectors inside
    board: { x: -10, z: -6, face: [0, 0], kind: 'board' },
    attendance: { x: 10, z: -6, face: [0, 0], kind: 'npc' },
    map: { x: -11, z: 6, face: [0, 2], kind: 'mapboard' },
    donate: { x: 9.8, z: 9.8, face: [0, 0], kind: 'donation' }, // v1.10.5 기부함, between the two statues
    chat: { x: -18, z: 27, face: [-4, 22], kind: 'gazebo' },
    climb: { x: -59, z: -28, face: [-44, -19], kind: 'tower' }, // a tall tower on the hill, seen from far away
    admin: { x: 24, z: 15, face: [14, 6], kind: 'office', wall: 0xe4e7ec, roof: 0x7b8794 },
  townhall: { x: -32.3, z: 6.4, face: [-14.6, 1.1], kind: 'townhall', wall: 0xf7f0e1, roof: 0x3f7d68 }, // v1.10.10 중앙 관공서 (settles trash, takes found wallets); v1.10.41 the marble hall, 8 m back from (-24, 6) and 2 m to its right, clear of the stream
  trader: { x: 62, z: -6, face: [62, 4], kind: 'stall' }, // v1.10.10 상점가 상인: buys herbs, berries and mushrooms
  naming: { x: 48.5, z: -3.4, face: [48.5, 4], kind: 'desk' }, // v1.10.9 작명소: a folding desk on the shop street, between the two shops
  };
  function facilityDoor(id) {
    const s = SPOTS[id]; if (!s) return null;
    const depth = { hall: 10, tower: 6.4, townhall: 12.6, shop: 2.7, house: 2.7, office: 2.7, board: .3, donation: .9, mapboard: .3, gate: 1.2, gazebo: 2.4, npc: .9, stall: 1.3, desk: 1.2, mall: 14 }[s.kind];
    if (depth === undefined) return null;
    const distance = s.kind === 'townhall' ? 8.6 : Math.max(1.4, depth / 2 + 1.3) + (s.kind === 'hall' ? 2.6 : 0);
    const dx = s.face[0] - s.x; const dz = s.face[1] - s.z; const length = Math.hypot(dx, dz) || 1;
    return { x: s.x + dx / length * distance, z: s.z + dz / length * distance };
  }
  const RESERVED_LOTS = []; // v1.10.30: the shop street's reserved lot became the 미용실 (more lots come with land reclamation)
  const STATUE_SPOTS = [{ x: 12, z: 5 }, { x: 5.5, z: 12.5 }]; // 기부 동상 자리 (rules not decided yet: plinths only)
  const MUSEUM = Object.freeze({ x: 28, z: 34, yaw: Math.atan2(28 - 22.9, 34 - 24), r: 5 }); // (r: nothing grows within 5.8 m -- its door clear; solid at 4) // B 47 섬 박물관 (its door, -Z, toward the north-east walk; the outside only)
  const SOLO_STATUE = Object.freeze({ x: 45, z: -60 }); // (v1.10.238: the game contest's winner before the 게임관, north of its door -- the mission board south, 기록의 탑 before it)
  const CONTEST_STATUE = Object.freeze({ x: -11, z: 0 }); // A4 섬 대회 우승자 (west of the plaza, clear of its props; its new place comes with the 달마루섬 map)
  const SPAWN = { x: 0, z: 8 };
  // v1.10.13 생활 마을: islanders' cottages on empty ground beside the walks -- a lane down to the harbour and two at the
  // far end of the shop street. Decoration only (no door to enter); each `style` picks a different build (plaza-scene).
  const COTTAGES = [
    { x: 10.8, z: 36.6, face: [4, 37], style: 0 }, { x: -3.1, z: 38.8, face: [3.3, 41.3], style: 1 },
    { x: 7.6, z: 48.3, face: [1.4, 45.8], style: 2 }, { x: -6.8, z: 49.9, face: [0, 50.3], style: 3 },
    { x: 9.6, z: 59.3, face: [3.2, 61.4], style: 4 }, { x: -4, z: 61.7, face: [2.3, 59.2], style: 5 },
    { x: 10.5, z: 69.4, face: [3.8, 68.2], style: 6 }, { x: 67.8, z: 8.3, face: [70.3, 2], style: 7 },
    { x: 74.5, z: -3.7, face: [72.1, 2.7], style: 8 },
  ];
  // v1.10.41 관공서 확장 (IDEAS, 사용자 확정 2026-10-07): the marble town hall (15 x 10 on a 16.2 x 12.6 terrace, its
  // steps out to 7.35 in front) with a walled marble yard before it (18 wide, 9 deep, a 3.2 m open gate in the middle of
  // the front wall where the mayor stands), all on ground raised to the plaza's top and run on from it. Measured in the
  // hall's own frame: lx to its right, lz toward its front (the plaza).
  const TOWNHALL = (() => {
    const s = SPOTS.townhall; const ry = Math.atan2(s.face[0] - s.x, s.face[1] - s.z);
    return { x: s.x, z: s.z, ry, cos: Math.cos(ry), sin: Math.sin(ry), body: { hx: 8.1, z0: -6.3, z1: 7.35 }, yard: { hx: 8.3, z0: 7.35, z1: 16.35 }, gate: { hw: 1.6 }, pad: { hx: 12.5, z0: -9, z1: 26 } };
  })();
  const townhallLocal = (x, z) => { const dx = x - TOWNHALL.x; const dz = z - TOWNHALL.z; return { lx: TOWNHALL.cos * dx - TOWNHALL.sin * dz, lz: TOWNHALL.sin * dx + TOWNHALL.cos * dz }; };
  const townhallWorld = (lx, lz) => ({ x: TOWNHALL.x + TOWNHALL.cos * lx + TOWNHALL.sin * lz, z: TOWNHALL.z - TOWNHALL.sin * lx + TOWNHALL.cos * lz });
  // inside the hall's terrace, or its yard (within the walls), with `m` more all round
  const inTownhall = (x, z, m = 0) => { const { lx, lz } = townhallLocal(x, z); const b = TOWNHALL.body; return Math.abs(lx) <= b.hx + m && lz >= b.z0 - m && lz <= TOWNHALL.yard.z1 + m; };
  const inTownhallYard = (x, z, m = 0) => { const { lx, lz } = townhallLocal(x, z); const y = TOWNHALL.yard; return Math.abs(lx) <= y.hx - m && lz >= y.z0 - m && lz <= y.z1 - m; };
  // Everything built that the island's other parts keep clear of (events, islanders' walks, trees).
  const BUILDINGS = [...Object.values(SPOTS), ...COTTAGES.map((c) => ({ ...c, kind: 'cottage' }))];

  // Streams: from the plaza edge toward the sea on the four diagonals, winding more the further they go.
  function makeStream(a0, phase) {
    const pts = [];
    for (let r = PLAZA_R + 1; ; r += 2) {
      const a = a0 + 0.26 * smooth(PLAZA_R, 50, r) * Math.sin(r * 0.085 + phase);
      const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      pts.push([x, z]);
      if (coastDist(x, z) < -5) break;
    }
    return pts;
  }
  const STREAMS = [makeStream(Math.PI / 4, 0.4), makeStream((3 * Math.PI) / 4, 2.1), makeStream((-3 * Math.PI) / 4, 4.0), makeStream(-Math.PI / 4, 5.3)];
  const STREAM_HALF = 1.25;

  // Walks (centre lines); the ring links the areas without crossing the plaza.
  const ring = [];
  const hallA = Math.atan2(TOWNHALL.z, TOWNHALL.x) + 0.12; // v1.10.41: the ring goes round behind the town hall
  for (let i = 0; i < 48; i += 1) { const a = (i / 48) * TAU; const r = 34 + 3 * Math.sin(3 * a + 1) + 12 * bump(wrap(a - hallA), 0.62); ring.push([Math.cos(a) * r, Math.sin(a) * r]); }
  ring.push(ring[0]);
  const WALKS = [
    { w: 3.2, pts: [[0, -15], [3, -23], [-3, -32], [0, -41]] }, // to the hall
    { w: 3.2, pts: [[15, 1], [25, 4], [35, -1], [47, 2], [60, -1], [73, 3]] }, // the shop street
    { w: 3, pts: [[-14, -6], [-24, -12], [-35, -14], [-44, -19], [-52, -24]] }, // up to the climb (v1.10.41: south of the town hall's yard)
    { w: 3.2, pts: [[0, 15], [-3, 25], [4, 37], [0, 51], [4, 65], [2, 78], [5, 86]] }, // down to the harbour
    { w: 2.6, pts: [[-2, 32], [-14, 37], [-27, 41], [-36, 47], [-40, 56]] }, // into the nature area
    { w: 2.4, pts: ring },
    { w: 2.4, pts: [[-6, 31], [-12, 28], [-16, 30]] }, // to the gazebo
  ];

  // --- geometry helpers -------------------------------------------------------------------------------------------------
  function catmull(pts, step = 0.8) { // a smooth curve through the points, sampled about every `step`
    const out = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[Math.max(0, i - 1)]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let k = 0; k < n; k += 1) {
        const t = k / n; const t2 = t * t; const t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  const streamCurves = STREAMS.map((s) => catmull(s, 1));
  const walkCurves = WALKS.map((w) => ({ w: w.w, pts: catmull(w.pts, 0.8) }));
  function segDist(px, pz, ax, az, bx, bz) {
    const dx = bx - ax; const dz = bz - az; const l = dx * dx + dz * dz;
    const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l)) : 0;
    return Math.hypot(px - ax - dx * t, pz - az - dz * t);
  }
  /* (1.10.371 부팅 무게: a long line's 16-segment chunks each in a box, made once -- a chunk whose box is farther than the nearest so far is
     skipped whole; the same distance. nature()'s taxi-road checks were a third of the server's start) */
  const lineChunks = new WeakMap(); const CHUNK = 16;
  function chunksOf(pts) {
    let c = lineChunks.get(pts); if (c) return c; c = [];
    for (let s = 0; s < pts.length - 1; s += CHUNK) { let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity; const e = Math.min(pts.length - 1, s + CHUNK); for (let i = s; i <= e; i += 1) { const [x, z] = pts[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } c.push([s, e, x0, x1, z0, z1]); }
    lineChunks.set(pts, c); return c;
  }
  function lineDist(px, pz, pts) {
    let best = Infinity; if (!pts || pts.length < 2) return best;
    if (pts.length <= CHUNK + 1) { for (let i = 0; i < pts.length - 1; i += 1) { const a = pts[i]; const b = pts[i + 1]; if (Math.abs(px - a[0]) > best + 3 && Math.abs(px - b[0]) > best + 3) continue; best = Math.min(best, segDist(px, pz, a[0], a[1], b[0], b[1])); } return best; }
    for (const [s, e, x0, x1, z0, z1] of chunksOf(pts)) {
      const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0; const dz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0; if (dx * dx + dz * dz >= best * best) continue;
      for (let i = s; i < e; i += 1) { const a = pts[i]; const b = pts[i + 1]; best = Math.min(best, segDist(px, pz, a[0], a[1], b[0], b[1])); }
    }
    return best;
  }
  // v1.10.47 관광열차 A역 (IDEAS 2026-10-08): the north-west stream is widened to about 12 m by the inner river stop, its
  // ends easing back to the usual width over RIVER_WIDE.ramp -- the water reaches further there, so every distance to a
  // stream (the ground cut, where one can stand, trees, weeds, the islanders' paths, bridges) sees the wider water
  const RIVER_WIDE = { pts: [[-21.35, -23.39], [-21.57, -24.08], [-21.77, -24.8], [-21.95, -25.53], [-22.1, -26.28], [-22.22, -27.04], [-22.32, -27.82], [-22.4, -28.6], [-22.47, -29.4], [-22.51, -30.2], [-22.55, -31.0], [-22.57, -31.8], [-22.59, -32.6], [-22.61, -33.4], [-22.64, -34.18], [-22.67, -34.96], [-22.72, -35.72], [-22.79, -36.47], [-22.88, -37.19], [-23.0, -37.9], [-23.16, -38.58], [-23.37, -39.24], [-23.61, -39.87], [-23.91, -40.47], [-24.26, -41.03], [-24.67, -41.57], [-25.13, -42.07], [-25.66, -42.53], [-26.24, -42.95]], half: 6, ramp: 6 };
  { let s = 0; RIVER_WIDE.at = RIVER_WIDE.pts.map((p, i, a) => (s += i ? Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) : 0)); RIVER_WIDE.len = s; }
  function riverExtra(x, z) { // how much wider than STREAM_HALF the water is here (0 away from the widened reach)
    const W = RIVER_WIDE; if (Math.abs(x - W.pts[14][0]) > 30 || Math.abs(z - W.pts[14][1]) > 30) return 0;
    let best = Infinity; let at = 0;
    for (let i = 0; i < W.pts.length - 1; i += 1) {
      const [ax, az] = W.pts[i]; const [bx, bz] = W.pts[i + 1]; const vx = bx - ax; const vz = bz - az; const l2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2)); const d = Math.hypot(x - ax - vx * t, z - az - vz * t);
      if (d < best) { best = d; at = W.at[i] + t * (W.at[i + 1] - W.at[i]); }
    }
    if (best > W.half + 6) return 0;
    const full = W.half - STREAM_HALF; const k = Math.min(smooth(0, W.ramp, at), 1 - smooth(W.len - W.ramp, W.len, at));
    return full * k;
  }
  const streamDist = (x, z) => { let d = Infinity; for (const s of streamCurves) d = Math.min(d, lineDist(x, z, s)); const e = riverExtra(x, z); return e > 0 ? Math.min(d, lineDist(x, z, streamCurves[2]) - e) : d; };
  const walkDist = (x, z) => { let d = Infinity; for (const w of walkCurves) d = Math.min(d, lineDist(x, z, w.pts) - w.w / 2); return d; };

  // Ground before water is cut in: plateau, hills, north cliffs, beaches; flat pads under buildings and squares.
  function rawLand(x, z) {
    const r = Math.hypot(x, z);
    let h = 0;
    for (const [hx, hz, hh, hw] of HILLS) h += hh * bump(Math.hypot(x - hx, z - hz), hw);
    h += 0.35 * Math.sin(x * 0.08) * Math.cos(z * 0.07); // a gentle roll so the grass is never flat
    h = lerp(PLAZA_H, h, smooth(PLAZA_R, PLAZA_R + 6, r)); // the plaza sits a little higher
    const cd = coastDist(x, z); const cliff = cliffAt(x, z);
    h += cliff * 4.2 * smooth(30, 6, cd) * smooth(-1, 1.5, cd);
    const shore = lerp(7, 1.4, cliff);
    if (cd < shore) h = lerp(-0.95, h, Math.max(0, cd) / shore);
    if (cd < 0) h = -0.95 + cd * 0.45;
    return h;
  }
  const PADS = [[0, -44, 9.5], [MUSEUM.x, MUSEUM.z, 6.5], ...RESERVED_LOTS.map((l) => [l.x, l.z, 5]), ...COTTAGES.map((c) => [c.x, c.z, 4.6]), ...Object.values(SPOTS).filter((s) => Math.hypot(s.x, s.z) > PLAZA_R + 4 && s.kind !== 'townhall').map((s) => [s.x, s.z, s.kind === 'hall' ? 11 : 4.5])]
    .map(([x, z, r]) => ({ x, z, r, h: rawLand(x, z) }));
  function land(x, z) {
    let h = rawLand(x, z);
    for (const p of PADS) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r + 5) h = lerp(p.h, h, smooth(p.r, p.r + 5, d)); }
    // v1.10.41: the town hall's ground at the plaza's top, run on from the plaza (a rounded slab, 5 m of slope round it)
    const { lx, lz } = townhallLocal(x, z); const pad = TOWNHALL.pad;
    const out = Math.hypot(Math.max(0, Math.abs(lx) - pad.hx), Math.max(0, pad.z0 - lz, lz - pad.z1));
    if (out < 5) h = Math.max(h, lerp(PLAZA_H, h, smooth(0, 5, out)));
    return h;
  }
  const streamDepth = (x, z) => lerp(0.22, 1, smooth(PLAZA_R + 7, PLAZA_R + 19, Math.hypot(x, z)));
  const streamWaterHeight = (x, z) => Math.max(-0.58, land(x, z) - Math.min(0.45, streamDepth(x, z) * 0.55));
  function ground(x, z) {
    let h = land(x, z);
    const sd = streamDist(x, z);
    if (sd < STREAM_HALF + 1.4) h = lerp(h - streamDepth(x, z), h, smooth(STREAM_HALF - 0.3, STREAM_HALF + 1.4, sd));
    const pd = Math.hypot(x - POND.x, z - POND.z);
    if (pd < POND.r + 2) h = lerp(h - 1, h, smooth(POND.r - 0.5, POND.r + 2, pd));
    return h;
  }

  // Height on the actual 2m terrain triangles, rather than the smooth source surface.
  function meshGroundHeight(x, z) {
    const x0 = Math.floor((x + 125) / 2) * 2 - 125, z0 = Math.floor((z + 125) / 2) * 2 - 125;
    const u = (x - x0) / 2, v = (z - z0) / 2;
    const a = ground(x0, z0), b = ground(x0 + 2, z0), c = ground(x0, z0 + 2);
    return u + v <= 1 ? a * (1 - u - v) + b * u + c * v
      : b * (1 - v) + c * (1 - u) + ground(x0 + 2, z0 + 2) * (u + v - 1);
  }

  // Bridges where a walk crosses a stream (found from the curves, so moving a walk moves its bridge).
  const bridges = [];
  for (const walk of walkCurves) {
    let run = null;
    walk.pts.forEach(([x, z], i) => {
      const d = streamDist(x, z);
      if (d < STREAM_HALF + 0.8) { if (!run || d < run.d) run = { d, i, x, z, w: walk.w }; }
      else if (run) { addBridge(run, walk.pts); run = null; }
    });
    if (run) addBridge(run, walk.pts);
  }
  function addBridge(run, pts) {
    if (bridges.some((b) => Math.hypot(b.x - run.x, b.z - run.z) < 4)) return;
    const a = pts[Math.max(0, run.i - 2)]; const b = pts[Math.min(pts.length - 1, run.i + 2)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ux = (b[0] - a[0]) / len; const uz = (b[1] - a[1]) / len;
    const half = 3.3 + riverExtra(run.x, run.z); const ends = // v1.10.47: longer over the widened river
      (land(run.x - ux * half, run.z - uz * half) + land(run.x + ux * half, run.z + uz * half)) / 2;
    bridges.push({ x: run.x, z: run.z, ux, uz, half, w: Math.max(2.6, run.w), deck: Math.max(ends, ground(run.x, run.z) + 0.9) + 0.1 });
  }
  function onBridge(x, z) {
    for (const b of bridges) {
      const dx = x - b.x; const dz = z - b.z; const u = dx * b.ux + dz * b.uz; const v = -dx * b.uz + dz * b.ux;
      if (Math.abs(u) <= b.half && Math.abs(v) <= b.w / 2) return { b, u };
    }
    return null;
  }
  const deckAt = (hit) => hit.b.deck + 0.35 * (1 - (hit.u / hit.b.half) ** 2);

  // Harbour: a pier straight out into the bay and a stone breakwater with a lighthouse.
  const bayR = coastR(Math.PI / 2);
  const PIER = { x: 5, z: bayR - 6, ux: 0, uz: 1, half: 13, w: 3, deck: 0.45 };
  PIER.x += PIER.ux * PIER.half; PIER.z += PIER.uz * PIER.half;
  const bwA = Math.PI / 2 - 0.42; const bwBase = coastR(bwA) - 4;
  const BREAKWATER = { x: Math.cos(bwA) * bwBase, z: Math.sin(bwA) * bwBase, ux: Math.cos(bwA + 0.35), uz: Math.sin(bwA + 0.35), half: 12, w: 3.4, deck: 0.7 };
  BREAKWATER.x += BREAKWATER.ux * BREAKWATER.half; BREAKWATER.z += BREAKWATER.uz * BREAKWATER.half;
  const inRect = (r, x, z, grow = 0) => { const dx = x - r.x; const dz = z - r.z; return Math.abs(dx * r.ux + dz * r.uz) <= r.half + grow && Math.abs(-dx * r.uz + dz * r.ux) <= r.w / 2 + grow; };

  // --- what the characters use ------------------------------------------------------------------------------------------
  function heightAt(x, z) {
    const hit = onBridge(x, z);
    if (hit) return deckAt(hit);
    if (inRect(PIER, x, z)) return PIER.deck;
    if (inRect(BREAKWATER, x, z)) return BREAKWATER.deck;
    return Math.max(ground(x, z), -0.6);
  }
  // Where a character may stand: land above the waterline, not in a stream or the pond (bridges, the pier and the
  // breakwater are fine), not over a cliff edge.
  function walkable(x, z) {
    if (inRect(PIER, x, z) || inRect(BREAKWATER, x, z) || onBridge(x, z)) return true;
    const cd = coastDist(x, z);
    if (cd < 2.2 + cliffAt(x, z) * 1.2) return false;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 0.2) return false;
    return streamDist(x, z) > STREAM_HALF + 0.25;
  }
  // v1.10.42 낚시: the pier, the breakwater, or the shore's edge by the water (not the cliffs) -- where a cast may start
  // v1.10.90 낚시 도감: 'sea' (the pier, the breakwater, the shore by the sea) or 'river' (a stream's bank, off the
  // bridges and away from the plaza) -- or null where no line reaches water
  function fishWater(x, z) {
    if (!walkable(x, z)) return null;
    if (inRect(PIER, x, z, 0.2) || inRect(BREAKWATER, x, z, 0.2)) return 'sea';
    if (onBridge(x, z)) return null;
    if (coastDist(x, z) < 5 && cliffAt(x, z) < 0.35) return 'sea';
    const d = streamDist(x, z); if (d > STREAM_HALF + .05 && d < STREAM_HALF + 2.4 && Math.hypot(x, z) > PLAZA_R + 6) return 'river';
    return null;
  }
  function canFish(x, z) { return fishWater(x, z) !== null; }
  const ISLAND_RADIUS = 130; // the server's outer bound for positions

  // --- building the scene -----------------------------------------------------------------------------------------------


  // v1.10.11: the seeded nature of the island (moved from island.js unchanged, same seed and order): trees, flowers,
  // bushes, grass tufts, shore rocks, cliff fence posts and lamps. Computed once, on first use, by both the browser
  // (which draws them) and the server (which keeps events off them).
  let natureCache = null; const treeBlocks = []; // v1.10.47: places a tree must not stand (under the train's rail)
  function addTreeBlock(fn) { treeBlocks.push(fn); natureCache = null; }
  const natureBlocks = [];
  // (v1.10.85/86: the counter has three windows, each with its own clerk -- 민원 (left), 세금 (middle), 예금 (right))
  // v1.10.84 관공서 실내 (IDEAS 2026-10-07 「관공서 실내 공간」): a separate room, the 1층 민원실, set far off the island (past
  // the fog, so neither place shows in the other) -- its own coordinates for the server's positions too. Local layout:
  // the door on +z (the way in and out), the counter across the back (-z) with the clerk behind it, benches at the sides.
  // B 44 민원실 넓히기 (IDEAS 「민원실 넓히기」, assets 44 townhall-v3): 28 x 18 m, the 민원·세금·예금 desks 9 m apart (5.6 m between their
  // edges), each with a queue spot (interact) and its clerk, 18 marble seats to sit on, the lobby props. The pack is turned half
  // round here (its door at -z) so the door stays toward the camera at +z as before: lx = -x, lz = -z of the pack's numbers.
  const TH = Object.freeze({
    desks: [{id: "civil", lx: 10.2, lz: -4.5, keeper: -6.15}, {id: "tax", lx: 3.4, lz: -4.5, keeper: -6.15}, {id: "bank", lx: -3.4, lz: -4.5, keeper: -6.15}, {id: "rename", lx: -10.2, lz: -4.5, keeper: -6.15}],
    props: [["bench_marble",6,0,5,4.7124],["bench_marble",-6,0,5,1.5708],["ticket_machine",2.7,0,6.6,3.1416],["notice_board",-2.7,0,6.6,3.1416],["plant_pot",12.4,0,-6.6,3.1416],["plant_pot",-12.4,0,-6.6,3.1416],["mayor_door",0,0,-8.65,3.1416],["flag_stand",12.2,0,-2.4,3.1416],["water_cooler",-12.3,0,3,3.1416],["counter_bell",9.3,1.06,-4.32,3.1416],["counter_bell",2.5,1.06,-4.32,3.1416],["counter_bell",-4.3,1.06,-4.32,3.1416],["counter_bell",-11.1,1.06,-4.32,3.1416],["rope_stand",6.8,0,-3.8,4.7124],["rope_stand",0,0,-3.8,4.7124],["rope_stand",-6.8,0,-3.8,4.7124]], // [file, lx, y, lz, yaw] (the pack's placements without the desks, chairs and clerks)
    seats: [["desk.civil.chair.1.seat",12.225,0.62,3.1416],["desk.civil.chair.2.seat",10.875,0.62,3.1416],["desk.civil.chair.3.seat",9.525,0.62,3.1416],["desk.civil.chair.4.seat",8.175,0.62,3.1416],["desk.tax.chair.1.seat",5.425,0.62,3.1416],["desk.tax.chair.2.seat",4.075,0.62,3.1416],["desk.tax.chair.3.seat",2.725,0.62,3.1416],["desk.tax.chair.4.seat",1.375,0.62,3.1416],["desk.bank.chair.1.seat",-1.375,0.62,3.1416],["desk.bank.chair.2.seat",-2.725,0.62,3.1416],["desk.bank.chair.3.seat",-4.075,0.62,3.1416],["desk.bank.chair.4.seat",-5.425,0.62,3.1416],["desk.rename.chair.1.seat",-8.175,0.62,3.1416],["desk.rename.chair.2.seat",-9.525,0.62,3.1416],["desk.rename.chair.3.seat",-10.875,0.62,3.1416],["desk.rename.chair.4.seat",-12.225,0.62,3.1416],["lobby.left.seat.1",5.98,3.65,1.5708],["lobby.left.seat.2",5.98,5,1.5708],["lobby.left.seat.3",5.98,6.35,1.5708],["lobby.right.seat.1",-5.98,6.35,-1.5708],["lobby.right.seat.2",-5.98,5,-1.5708],["lobby.right.seat.3",-5.98,3.65,-1.5708]], // [id, lx, lz, yaw]
    obstacles: [[10.2,-4.5,3.4,1.1],[12.225,0.6,1.14,1.28],[10.875,0.6,1.14,1.28],[9.525,0.6,1.14,1.28],[8.175,0.6,1.14,1.28],[3.4,-4.5,3.4,1.1],[5.425,0.6,1.14,1.28],[4.075,0.6,1.14,1.28],[2.725,0.6,1.14,1.28],[1.375,0.6,1.14,1.28],[-3.4,-4.5,3.4,1.1],[-1.375,0.6,1.14,1.28],[-2.725,0.6,1.14,1.28],[-4.075,0.6,1.14,1.28],[-5.425,0.6,1.14,1.28],[-10.2,-4.5,3.4,1.1],[-8.175,0.6,1.14,1.28],[-9.525,0.6,1.14,1.28],[-10.875,0.6,1.14,1.28],[-12.225,0.6,1.14,1.28],[6.8,-3.8,2.18,0.37],[0,-3.8,2.18,0.37],[-6.8,-3.8,2.18,0.37],[6,5,3.98,1.28],[-6,5,3.98,1.28],[2.7,6.61,0.68,0.54],[-2.7,6.6,1.65,0.55],[12.4,-6.6,1.02,1.02],[-12.4,-6.6,1.02,1.02],[0,-8.6,2.5,0.48],[11.86,-2.4,1.41,0.72],[-12.3,3.05,0.66,0.72],[13,4.7,0.96,0.96],[13,-1,0.96,0.96],[4.5,-7.2,0.96,0.96],[-4.5,-7.2,0.96,0.96],[-13,-1,0.96,0.96],[-13,4.7,0.96,0.96],[0,-8.9,28,0.2],[13.9,0,0.2,18],[7.75,8.9,12.5,0.2],[-13.9,0,0.2,18],[-7.75,8.9,12.5,0.2]] // [lx, lz, w, d]
  });
  const TOWNHALL_ROOM = Object.freeze({ x: 0, z: -330, y: 0.4, w: 28, d: 18, entry: Object.freeze({ lx: 0, lz: 7.7 }), exit: Object.freeze({ lx: 0, lz: 8.3 }), desk: Object.freeze({ lx: 10.2, lz: -2.5 }), tax: Object.freeze({ lx: 3.4, lz: -2.5 }), bank: Object.freeze({ lx: -3.4, lz: -2.5 }), rename: Object.freeze({ lx: -10.2, lz: -2.5 }), layout: TH });
  // A-7 (사용자 2026-10-19 「앞에 의자를 놓고 그 의자에 앉으면 공무원과 대화하는 것처럼 ... 업무 보게」): a customer's chair at
  // each window, facing its clerk -- the window's business opens only seated there (the chair stands where the queue spot
  // was: the server's 1.8 m of the counter still holds)
  // (달마루섬 5단계: a fourth window, 개명 신청 -- the 작명소's business, same fee and wait -- the four 6.8 m apart)
  const COUNTERS = Object.freeze([['civil', 10.2, 'room:desk', '민원 창구'], ['tax', 3.4, 'room:tax', '세금 창구'], ['bank', -3.4, 'room:bank', '예금 창구'], ['rename', -10.2, 'room:rename', '개명 신청']]
    .map(([id, lx, door, name]) => Object.freeze({ id, lx, lz: -2.9, door, name })));
  const roomWorld = (lx, lz) => ({ x: TOWNHALL_ROOM.x + lx, z: TOWNHALL_ROOM.z + lz });
  const inRoom = (x, z, pad = 0) => Math.abs(x - TOWNHALL_ROOM.x) <= TOWNHALL_ROOM.w / 2 + pad && Math.abs(z - TOWNHALL_ROOM.z) <= TOWNHALL_ROOM.d / 2 + pad;
  // where one may stand inside: within the walls (0.6 m off them) and in front of the counter
  // the desks' front (their box and the 0.35 a body keeps off it), room-local
  let deskFront = null;
  const deskLine = () => deskFront ??= Math.max(...TOWNHALL_ROOM.layout.desks.map((d) => { const o = TOWNHALL_ROOM.layout.obstacles.find(([ox, oz]) => ox === d.lx && oz === d.lz); return d.lz + (o ? o[3] / 2 : 0.55) + 0.35; }));
  function roomClamp(x, z) {
    const R = TOWNHALL_ROOM; const fin = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    let lx = Math.max(-R.w / 2 + 0.6, Math.min(R.w / 2 - 0.6, fin(x, R.x + R.entry.lx) - R.x));
    // (문제 기록 3회차 9 「세금 창구 데스크 뒤로 빨려 들어가」: the clerks' side is theirs -- no one stands behind the desks'
    // front, and a way out of a piece is never one behind it)
    const line = deskLine();
    let lz = Math.max(line, Math.min(R.d / 2 - 0.6, fin(z, R.z + R.entry.lz) - R.z));
    // (B 44: out of the desks, chairs and props -- of the four ways out of a piece, the nearest clear one, as in the 백화점)
    const hit = (x, z) => [...R.layout.obstacles, ...COUNTERS.map((c) => [c.lx, c.lz, 1.14, 1.28])].find(([ox, oz, w, d]) => Math.abs(x - ox) < w / 2 + 0.35 - 1e-6 && Math.abs(z - oz) < d / 2 + 0.35 - 1e-6);
    for (let pass = 0, o = hit(lx, lz); o && pass < 4; pass += 1, o = hit(lx, lz)) {
      const hx = o[2] / 2 + 0.35; const hz = o[3] / 2 + 0.35;
      const ways = [[o[0] - hx, lz], [o[0] + hx, lz], [lx, o[1] - hz], [lx, o[1] + hz]].sort((p, q) => Math.hypot(p[0] - lx, p[1] - lz) - Math.hypot(q[0] - lx, q[1] - lz));
      [lx, lz] = ways.find(([x, z]) => !hit(x, z) && Math.abs(x) <= R.w / 2 - 0.6 && z >= line && z <= R.d / 2 - 0.6) || ways.find(([, z]) => z >= line) || ways[0];
    }
    return { x: Math.round((R.x + lx) * 100) / 100, z: Math.round((R.z + lz) * 100) / 100 };
  }
  // v1.10.80 농부 밭 (IDEAS #future-island-minigames): the 8 x 5 m field beside the village lane (its models' floor centre,
  // the long side along x), the farmer at its corner by the walk, the helpers' sign at its west end. What grew there
  // (a tree, two bushes) gives way -- taken out after the seeded scenery, so nothing else moves. Its tufts stay: the
  // weeds are numbered by them (island-weeds `w<index>`), and a weed in the field is no wonder.
  const FARM = Object.freeze({ x: -17, z: 45.5, w: 8, d: 5, farmer: Object.freeze({ x: -12.4, z: 42.7 }), sign: Object.freeze({ x: -22.6, z: 44.6 }) });
  const inFarm = (x, z) => Math.abs(x - FARM.x) < FARM.w / 2 + 1.2 && Math.abs(z - FARM.z) < FARM.d / 2 + 1.2;
  // v1.10.93 마을 주민 미니게임 퀘스트 (IDEAS #future-island-minigames, assets 39): where the painter's mural and easel and the
  // busker's stage stand (their fronts toward the plaza), and where each keeper waits; `r` keeps islanders and trees off
  const toPlaza = (x, z) => Math.atan2(x, z); // a model whose front is -Z, turned to face the plaza's centre (-Z then points at it)
  const VILLAGE = Object.freeze({
    mural: Object.freeze({ x: -12, z: 22, yaw: toPlaza(-12, 22), r: 2.4 }), easel: Object.freeze({ x: -8.6, z: 20.4, yaw: toPlaza(-8.6, 20.4), r: 0.7 }),
    painter: Object.freeze({ x: -9.4, z: 19.2 }),
    busk: Object.freeze({ x: 23, z: 9.6, yaw: toPlaza(23, 9.6), r: 2.0 }), busker: Object.freeze({ x: 21.3, z: 8.4 }), // (clear of the walk's lamp at 19.4, 5.4)
    stationmaster: Object.freeze({ x: 97.6, z: -8.2 }), // by the 동해안역's lift
    // A2b: the three lamps by the walk to the hall the electrician mends, the stepping stones across the north-east stream
    // (their row across the water: yaw along the stream; on the water, assets 39 README) and the librarian's book cart
    lamps: Object.freeze([[-1.0, -18.5], [0.5, -22.5], [-5.3, -30.7]].map(([x, z]) => Object.freeze({ x, z, r: 0.4 }))),
    electrician: Object.freeze({ x: -2.2, z: -16.6 }), toolbox: Object.freeze({ x: -3.1, z: -15.9, yaw: toPlaza(-3.1, -15.9), r: 0.4 }),
    stones: Object.freeze({ x: 16.4, z: 17.1, yaw: 0.71 }), builder: Object.freeze({ x: 14, z: 19.2 }),
    bookcart: Object.freeze({ x: -20.6, z: 2.6, yaw: toPlaza(-20.6, 2.6), r: 0.8 }), librarian: Object.freeze({ x: -18.5, z: 1.5 }),
    // A2c: the gazebo grandpa and his 오목 table, west of the gazebo
    omokTable: Object.freeze({ x: -25.4, z: 24.2, yaw: toPlaza(-25.4, 24.2), r: 1.4 }), grandpa: Object.freeze({ x: -25.5, z: 27 }),
    // B 47 함께하는 섬: the 우체통 on the plaza's east side, the birthday corner on its north-west (decorations only on the day)
    mailbox: Object.freeze({ x: 11, z: -6, yaw: toPlaza(11, -6), r: 0.5 }), guide: Object.freeze({ x: 7, z: 8, yaw: toPlaza(7, 8), r: 0.45 }), /* (the guide resident, east of the spawn, always there -- 7 m off it, so two players at the spawn greet each other) */ birthday: Object.freeze({ x: -9, z: 8.5, yaw: toPlaza(-9, 8.5) }),
  });
  const villageSolids = () => [VILLAGE.mural, VILLAGE.easel, VILLAGE.busk, ...VILLAGE.lamps, VILLAGE.toolbox, VILLAGE.bookcart, VILLAGE.omokTable, VILLAGE.mailbox, /* (1103 9: no guide standing apart -- its spot open) */ MUSEUM];
  const inVillage = (x, z) => villageSolids().some((v) => Math.hypot(x - v.x, z - v.z) < v.r + 0.8);
  function addNatureBlock(fn) { natureBlocks.push(fn); natureCache = null; }
  function nature() {
    if (natureCache) return natureCache;
    let seed = 0x1a2b3c;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const clearOf = (x, z, walkGap) => {
      if (!walkable(x, z) || coastDist(x, z) < 6) return false;
      if (Math.hypot(x, z) < PLAZA_R + 7) return false;
      if (walkDist(x, z) < walkGap || streamDist(x, z) < STREAM_HALF + 2) return false;
      if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 2.5 || Math.hypot(x, z + 44) < 11) return false;
      for (const s of BUILDINGS) if (s.kind !== 'townhall' && Math.hypot(x - s.x, z - s.z) < (s.kind === 'hall' ? 13 : 7)) return false;
      if (inTownhall(x, z, 4)) return false; // v1.10.41
      if (treeBlocks.some((fn) => fn(x, z))) return false; // v1.10.47 (island-train.js)
      if (x > 30 && x < 80 && z > -16 && z < 17) return false; // the shop street stays open
      return true;
    };
    const trees = [];
    const woods = [[-48, 44, 22, 46], [30, -62, 20, 30], [-72, 6, 16, 22], [70, 40, 16, 20], [-30, -66, 16, 20]];
    for (const [wx, wz, wr, n] of woods) for (let k = 0, tries = 0; k < n && tries < n * 12; tries += 1) {
      const a = rnd() * TAU; const r = Math.sqrt(rnd()) * wr; const x = wx + Math.cos(a) * r; const z = wz + Math.sin(a) * r;
      if (clearOf(x, z, 3) && trees.every((t) => Math.hypot(t.x - x, t.z - z) > 3.2)) { trees.push({ x, z, s: 0.8 + rnd() * 0.55 }); k += 1; }
    }
    for (let tries = 0; trees.length < 260 && tries < 6000; tries += 1) { // and scattered everywhere else
      const a = rnd() * TAU; const r = 24 + rnd() * 80; const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      if (clearOf(x, z, 4) && trees.every((t) => Math.hypot(t.x - x, t.z - z) > 6)) trees.push({ x, z, s: 0.75 + rnd() * 0.5 });
    }
    const flowers = [];
    for (const [fx, fz, fr, n] of [[-34, 58, 9, 120], [-58, 30, 6, 60], [20, 40, 6, 50], [-22, -30, 5, 40], [58, 22, 5, 40], [-6, 44, 4, 30]]) {
      for (let k = 0; k < n; k += 1) { const a = rnd() * TAU; const r = Math.sqrt(rnd()) * fr; const x = fx + Math.cos(a) * r; const z = fz + Math.sin(a) * r; if (walkable(x, z) && walkDist(x, z) > 0.6) flowers.push({ x, z, c: k % 5 }); }
    }
    // Bushes along the walks and around the woods, and grass tufts everywhere, so open ground never looks bare.
    const bushes = [];
    for (const w of walkCurves) for (let i = 3; i < w.pts.length; i += 5) {
      if (rnd() < 0.45) continue;
      const [x, z] = w.pts[i]; const [x2, z2] = w.pts[Math.max(0, i - 1)]; const l = Math.hypot(x - x2, z - z2) || 1;
      const side = rnd() < 0.5 ? -1 : 1; const off = w.w / 2 + 1.3 + rnd() * 1.2;
      const bx = x + side * (-(z - z2) / l) * off; const bz = z + side * ((x - x2) / l) * off;
      if (clearOf(bx, bz, 0.9) && Math.hypot(bx, bz) > PLAZA_R + 3) bushes.push({ x: bx, z: bz, s: 0.6 + rnd() * 0.5 });
    }
    for (let tries = 0; bushes.length < 420 && tries < 5000; tries += 1) {
      const a = rnd() * TAU; const r = 26 + rnd() * 76; const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      if (clearOf(x, z, 1.5)) bushes.push({ x, z, s: 0.55 + rnd() * 0.6 });
    }
    // v1.10.41: never in front of a facility's door (a weed there would take its SPACE): 3.5 and 6 m out along its face
    const fronts = Object.values(SPOTS).flatMap((sp) => { const dx = sp.face[0] - sp.x; const dz = sp.face[1] - sp.z; const l = Math.hypot(dx, dz) || 1; return [3.5, 6].map((d) => ({ x: sp.x + (dx / l) * d, z: sp.z + (dz / l) * d })); });
    const tufts = [];
    for (let tries = 0; tufts.length < 1400 && tries < 9000; tries += 1) {
      const a = rnd() * TAU; const r = PLAZA_R + 5 + rnd() * 85; const x = Math.cos(a) * r; const z = Math.sin(a) * r;
      if (walkable(x, z) && coastDist(x, z) > 7 && walkDist(x, z) > 0.4 && PADS.every((p) => Math.hypot(x - p.x, z - p.z) > p.r) && !inTownhall(x, z, 3) && fronts.every((f) => Math.hypot(x - f.x, z - f.z) > 4)) tufts.push({ x, z, s: 0.6 + rnd() * 0.7, r: rnd() * 6 });
    }
    const rocks = [];
    for (let tries = 0; rocks.length < 90 && tries < 4000; tries += 1) {
      const a = rnd() * TAU; const x = Math.cos(a) * (coastR(a) - 2 - rnd() * 5); const z = Math.sin(a) * (coastR(a) - 2 - rnd() * 5);
      if (Math.abs(wrap(a - Math.PI / 2)) < 0.5) continue; // keep the harbour beach clear
      rocks.push({ x, z, s: 0.5 + rnd() * (cliffAt(x, z) > 0.4 ? 1.6 : 0.8), r: rnd() * 6 });
    }
    const posts = []; // a low fence along the top of the north cliffs
    for (let a = -Math.PI; a < Math.PI; a += 0.035) {
      const R = coastR(a) - 3.6; const x = Math.cos(a) * R; const z = Math.sin(a) * R;
      if (cliffAt(x, z) > 0.55) posts.push({ x, z });
    }
    const lampSpots = [];
    for (const w of walkCurves.slice(0, 5)) for (let i = 8; i < w.pts.length - 4; i += 14) {
      const [x, z] = w.pts[i]; const [x2, z2] = w.pts[i + 1]; const l = Math.hypot(x2 - x, z2 - z) || 1;
      const lx = x - ((z2 - z) / l) * (w.w / 2 + 0.8); const lz = z + ((x2 - x) / l) * (w.w / 2 + 0.8);
      if (walkable(lx, lz) && streamDist(lx, lz) > STREAM_HALF + 1.5) lampSpots.push({ x: lx, z: lz });
    }
    natureCache = { trees, flowers, bushes, tufts, rocks, posts, lampSpots };
    // Remove only obstructing props, retaining the original seeded positions of all remaining scenery.
    for (const key of Object.keys(natureCache)) natureCache[key] = natureCache[key].filter(p => !natureBlocks.some(fn => fn(p.x, p.z, p.s || 1)) && (key === 'tufts' || (!inFarm(p.x, p.z) && !inVillage(p.x, p.z)))); // (v1.10.93: nothing grows through the mural or the stage)
    return natureCache;
  }
  // v1.10.16: the plaza's fixed props with their collision circles -- benches facing the fountain, lamps on a ring, flower
  // beds along the rim -- placed once here for both the scene (plaza-scene.js draws them) and the islanders' route grid
  // (island-npcs.js), so a round never runs through them and the islanders have nothing there to squeeze round.
  function plazaProps() {
    const busy = (x, z, gap) => [...Object.values(SPOTS), ...STATUE_SPOTS].some((s) => Math.hypot(s.x - x, s.z - z) < gap);
    const benches = [0.38, -0.38, Math.PI - 0.38, Math.PI + 0.38].map((a) => ({ x: Math.cos(a) * 5, z: Math.sin(a) * 5, r: 0.9 }));
    const lamps = [];
    for (let k = 0; k < 8; k += 1) {
      const a = Math.PI / 8 + (k * Math.PI) / 4; const x = Math.cos(a) * 12; const z = Math.sin(a) * 12;
      if (!busy(x, z, 3)) lamps.push({ x, z, r: 0.35 });
    }
    const beds = [];
    for (let i = 0; i < 12; i += 1) {
      const a = Math.PI / 4 + ((i % 4) * Math.PI) / 2 + (i < 4 ? 0.3 : i < 8 ? -0.3 : 0.62);
      const x = Math.cos(a) * (PLAZA_R - 2.2); const z = Math.sin(a) * (PLAZA_R - 2.2);
      if (!busy(x, z, 3.4)) beds.push({ x, z, r: 1.1, i }); // i: the bed's place in the ring (its flower colours)
    }
    // v1.10.44 앉기: a seat on each bench, facing the way the bench does. v1.10.45: one, in the middle -- a sitting
    // character is 1.06 m across with its arms and the bench 1.56 m between its armrests, so two always overlapped (and
    // the outer hands went into the armrests). v1.10.46: 0.18 forward of the bench's middle (was 0.08) -- the back of the
    // bench 0.40 behind the hips, so a cape (0.31-0.41 behind them seated) clears it; still on the seat, knees past its edge
    const seats = benches.map((b, k) => { const ry = Math.atan2(-b.x, -b.z); return { id: `b${k}`, x: b.x + Math.sin(ry) * 0.18, z: b.z + Math.cos(ry) * 0.18, yaw: ry }; });
    // B 44: the 민원실's 18 marble seats (y: the room's floor -- not the island's ground)
    const R = TOWNHALL_ROOM; seats.push(...R.layout.seats.map(([, lx, lz, yaw], k) => ({ id: `t${k}`, x: R.x + lx, z: R.z + lz, yaw, y: R.y, room: 'townhall' })));
    seats.push(...COUNTERS.map((c) => ({ id: `c-${c.id}`, x: R.x + c.lx, z: R.z + c.lz, yaw: Math.PI, y: R.y, room: 'townhall', counter: c.id, door: c.door, name: c.name }))); // A-7
    return { benches, lamps, beds, seats };
  }
  // Things a character walks around, with their radius (the same circles the browser uses).
  // A small deterministic subset; both server and renderer use the same trunk and approach.
  // v1.10.77 (IDEAS #future-life 「모든 과일나무 채집」): which drawn kind each tree is, decided here once for the renderer
  // and the server alike (it was island.js's own pick, so 12 trees bore fruit nobody could pick)
  const TREE_SHARES = [['round', 0.3], ['tiered', 0.18], ['pine', 0.16], ['tall', 0.12], ['blossom', 0.06], ['fruit', 0.06], ['sapling', 0.08], ['stump', 0.04]];
  const treeHash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
  function treeKind(t) { let r = treeHash(t.hx ?? t.x, t.hz ?? t.z); /* (442 L1: a moved tree keeps its kind) */ for (const [kind, share] of TREE_SHARES) { r -= share; if (r <= 0) return kind; } return 'round'; }
  let harvestNature = null; let harvestCache = null;
  // The trees fruit is picked from: the 20 spaced ones of v1.10.50 (same places, same order) and every other tree drawn
  // as a fruit tree. Each needs a free spot to stand at its trunk; a fruit-kind tree without one is drawn plain.
  function harvestTrees() {
    const n = nature(); if (harvestNature === n) return harvestCache;
    const out = [];
    const approachOf = (t) => {
      const p = { x: t.x, z: t.z + 0.685 };
      if (Math.hypot(p.x,p.z)<PLAZA_R+4) return null;
      if (!walkable(p.x, p.z) || walkDist(p.x, p.z) < 1.5 || streamDist(p.x, p.z) < STREAM_HALF + 2 || inTownhall(p.x, p.z, 3)) return null;
      if (n.trees.some(o => o !== t && Math.hypot(p.x - o.x, p.z - o.z) < 0.75 * o.s + 0.91) || n.bushes.some(o => Math.hypot(p.x - o.x, p.z - o.z) < 0.75 * o.s + 0.91)) return null;
      if (BUILDINGS.some(b => b.kind !== 'townhall' && Math.hypot(p.x-b.x,p.z-b.z)<(b.kind === 'hall' ? 14 : 7)) || STATUE_SPOTS.some(b => Math.hypot(p.x-b.x,p.z-b.z)<3) || n.lampSpots.some(b => Math.hypot(p.x-b.x,p.z-b.z)<1.2)) return null;
      return p;
    };
    const add = (t, p) => out.push({ x: t.x, z: t.z, s: 1, yaw: -Math.atan2(0.515, 0.53), approach: p });
    for (const t of n.trees) {
      if (out.length === 20) break;
      const p = approachOf(t); if (!p || out.some(o => Math.hypot(t.x - o.x, t.z - o.z) < 14)) continue;
      add(t, p);
    }
    for (const t of n.trees) {
      if (treeKind(t) !== 'fruit' || out.some(o => Math.hypot(o.x - t.x, o.z - t.z) < 5)) continue; // events keep 4 m apart (island-events GAP)
      const p = approachOf(t); if (p) add(t, p);
    }
    harvestNature = n; harvestCache = out; return out;
  }
  function natureSolids() {
    const n = nature();
    const harvest = harvestTrees();
    return [...n.trees.map((t) => ({ x: t.x, z: t.z, r: harvest.some(h => h.x === t.x && h.z === t.z) ? 0.5 * t.s : 0.75 * t.s })), ...n.bushes.map((b) => ({ x: b.x, z: b.z, r: 0.75 * b.s })), ...n.lampSpots.map((p) => ({ x: p.x, z: p.z, r: 0.3 }))];
  }

  // --- seasons (v1.10.27 게임 아일랜드 4계절 동시 존재·일일 회전, 사용자 결정 2026-10-05) ----------------------------
  // All four seasons are on the island at once, one per zone; at 00:00 Asia/Seoul every season moves one zone
  // clockwise, so the same arrangement comes back every 4 days. Only which season a zone shows moves -- the ground,
  // its places, collision, paths, events and today's spot stay where they are. The central plaza (and its ramps) is
  // neutral, part of no season.
  // Zones: 0 north, 1 east, 2 south, 3 west (clockwise seen from above, north = -z). Their edges are not straight
  // lines: the angle is bent with the distance from the centre (so an edge curves across the island) and, thing by
  // thing, shifted a little by place (so neighbouring seasons mix over a few metres instead of meeting on a line).
  // Callers that draw the ground or plants by zone can use the same function and get the same edges.
  const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'];
  const SEASON_NEUTRAL_R = 24; // the plaza (16) and its ramps (to 22), with a little room
  const KST_MS = 9 * 3600 * 1000; const DAY_MS = 24 * 3600 * 1000; // Korea keeps no summer time
  const placeNoise = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233 + 11.3) * 43758.5453; return v - Math.floor(v); };
  function seasonZoneAt(x, z) {
    const r = Math.hypot(x, z);
    if (r < SEASON_NEUTRAL_R) return -1;
    const th = Math.atan2(x, -z) + 0.34 * Math.sin(r * 0.045 + 1.1) + 0.16 * Math.sin(r * 0.11 + 2.3) + (placeNoise(x, z) - 0.5) * 0.24;
    return ((Math.floor((th + Math.PI / 4) / (Math.PI / 2)) % 4) + 4) % 4;
  }
  // days since 1970-01-01 in Seoul: the rotation step (changes at 00:00 KST)
  const seasonDay = (ms) => Math.floor((ms + KST_MS) / DAY_MS);
  // the season a zone shows on a day (null for the neutral plaza): zone k has season k on days divisible by 4, and a
  // season in zone k today is in zone k+1 tomorrow
  const zoneSeason = (zone, day) => (zone < 0 ? null : SEASON_ORDER[(((zone - day) % 4) + 4) % 4]);
  const seasonAt = (x, z, ms) => zoneSeason(seasonZoneAt(x, z), seasonDay(ms));

  // v1.10.38 10월 할로윈 (v1.10.46: shared, so its edges are tested): October in Asia/Seoul, by the server's clock
  // Shared placement anchors: the renderer keeps its existing fit/order; server reservations avoid its full fit range.
  const HALLOWEEN_FIELDS = [[-34,58],[-58,30],[20,40],[-22,-30],[58,22],[-6,44]];
  const HALLOWEEN_EXTRAS = [['broom',-46,50,0.6],['broom',-60,-24,2.1],['hay',-44,40,1.2]];
  const isHalloween = (ms) => new Date(ms + 9 * 3600 * 1000).getUTCMonth() === 9;
  // B 46 겨울 축제 (Asia/Seoul). 결정 189 A (1.10.467): the snow and the winter decor from December to the end of February (off at
  // 3/1 0:00); the Christmas market only December -- and through the countdown, shut at its end, 1/1 01:00
  const isWinterFest = (ms) => [11, 0, 1].includes(new Date(ms + 9 * 3600 * 1000).getUTCMonth());
  const isXmasMarket = (ms) => { const d = new Date(ms + 9 * 3600 * 1000); return d.getUTCMonth() === 11 || (d.getUTCMonth() === 0 && d.getUTCDate() === 1 && d.getUTCHours() < 1); };
  return { catmull, MUSEUM, TOWNHALL_ROOM, COUNTERS, roomWorld, inRoom, roomClamp, deskLine /* (473: the clerks' side -- Rapier's wall, the server's line) */, FARM, VILLAGE, villageSolids, CONTEST_STATUE, SOLO_STATUE, HALLOWEEN_FIELDS, HALLOWEEN_EXTRAS, facilityDoor, harvestTrees, treeKind, addNatureBlock, addTreeBlock, RIVER_WIDE, riverExtra, isHalloween, isWinterFest, isXmasMarket, canFish, TOWNHALL, townhallLocal, townhallWorld, inTownhall, inTownhallYard, SEASON_ORDER, SEASON_NEUTRAL_R, seasonZoneAt, seasonDay, zoneSeason, seasonAt, fishWater, nature, natureSolids, plazaProps, coastR, PLAZA_R, AREAS, SPOTS, COTTAGES, BUILDINGS, RESERVED_LOTS, STATUE_SPOTS, SPAWN, heightAt, walkable, ISLAND_RADIUS, TAU, wrap, smooth, lerp, coastDist, cliffAt, PLAZA_H, POND, STREAMS, STREAM_HALF, streamCurves, streamDepth, streamWaterHeight, walkCurves, segDist, lineDist, streamDist, walkDist, rawLand, PADS, land, ground, meshGroundHeight, bridges, onBridge, deckAt, bayR, PIER, BREAKWATER };
}));
