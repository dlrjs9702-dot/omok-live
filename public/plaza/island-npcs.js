// v1.10.12 게임 아일랜드 배회 NPC (비공개 IDEAS 「서버 공용 랜덤 이벤트」 중 일반 배회 NPC 약 10명): islanders who stroll from
// place to place along the walks, stop for a while, and go on. Nothing about them is sent over the network: each one's
// round is worked out from a fixed seed on the island's own map (the same file in the browser and on the server), and
// where they are at a moment is a pure function of the server clock -- so every screen shows them in the same places.
// A round is a loop through 5–7 stopping places (never straight back the way they came), found with A* on a coarse
// grid that keeps off water, cliffs, buildings, trees and the plaza fountain, and prefers the walks.
// They are kept apart from event NPCs (lib/island-events.js): their state here is only where they walk.
(function (root, factory) {
  const terrain = typeof module === 'object' && module.exports ? require('./island-terrain.js') : root.IslandTerrain;
  const api = factory(terrain);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IslandNpcs = api;
}(typeof self !== 'undefined' ? self : this, (T) => {
  // v1.10.216 근무표 C2: every islander (island-cast RESIDENTS) -- those at a post that day not walking (island-roster walks).
  // (v1.10.284: as many as the cast has -- read when first wanted: this file loads before island-cast.js in the page)
  let castCount = 0; const count = () => (castCount ||= ((typeof module === 'object' && module.exports ? require('./island-cast.js') : (typeof self !== 'undefined' ? self : globalThis).IslandCast)?.RESIDENTS?.length || 27));
  // 달마루섬 (5단계): the bigger island's grid; where one may stand is the island's own walkable (rivers, the lake, the
  // cliffs, the stairs), the cliff fronts are rectangles, the structures' circles shared with the scene
  const DAL = T.MAP === 'dalmaru'; const PC = T.PLAZA_C || { x: 0, z: 0 };
  const CELL = 1.5; const EXTENT = DAL ? 200 : 120; const N = Math.round((EXTENT * 2) / CELL);
  const MARGIN = 1.1; // more than half a cell's diagonal: every point of a free cell is standable
  const TAXI_ROAD_COST = 40; // (317 C1: a step on the taxi road's middle away from a 건널목 -- only where there is no other way)
  const STOP_MIN = 3; const STOP_MAX = 9; // seconds standing at each stopping place
  const LOOKS = [ // shirt, hair, skin, hat (null = none)
    [0xf4a261, 0x3d2b1f, 0xffdcbc, null], [0x8ecae6, 0x6b4a2b, 0xffe0c4, 0xffffff], [0xb5838d, 0x2b2b2b, 0xf1c9a5, null],
    [0x90be6d, 0x8b5a2b, 0xffdcbc, 0xf2c14e], [0xe76f51, 0xd9d4cc, 0xf1c9a5, null], [0x6d6875, 0x3d2b1f, 0xffe0c4, 0x2b2b2b],
    [0xffb4a2, 0x6b4a2b, 0xffdcbc, null], [0x2a9d8f, 0x2b2b2b, 0xf1c9a5, 0xe9c46a], [0xcdb4db, 0x8b5a2b, 0xffe0c4, null],
    [0xffd166, 0x3d2b1f, 0xffdcbc, 0x118ab2],
  ];

  const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // v1.10.92 백화점: its 24 x 14 m body (and a margin) in its own frame, the front toward `face`
  const inMall = (s, x, z) => { const a = Math.atan2(s.face[0] - s.x, s.face[1] - s.z); const dx = x - s.x; const dz = z - s.z; const lx = Math.cos(a) * dx - Math.sin(a) * dz; const lz = Math.sin(a) * dx + Math.cos(a) * dz; return Math.abs(lx) < 12 + MARGIN && Math.abs(lz) < 7 + MARGIN; };
  const inFacade = (s, x, z) => { const a = Math.atan2(s.face[0] - s.x, s.face[1] - s.z); const dx = x - s.x; const dz = z - s.z; const lx = Math.cos(a) * dx - Math.sin(a) * dz; const lz = Math.sin(a) * dx + Math.cos(a) * dz; return Math.abs(lx) < T.FACADE.w / 2 + MARGIN && lz > -2 && lz < T.FACADE.d + MARGIN; };
  const BUILDING_R = { cottage: 3.9, jail: 5.6, hall: 13, shop: 3.4, house: 3.4, office: 3.4, townhall: 3.4, tower: 3.5, gazebo: 3.2, board: 1.6, npc: 1.6, desk: 1.6, stall: 1.8, donation: 1.4, mapboard: 1.4 };

  // On a bridge deck, with a little room (a bridge is a way over its stream).
  // the whole cell (its centre and corners) on the deck, so a path through it never clips the water at the side
  const onAnyBridge = (x, z) => [[0, 0], [-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]].every(([dx, dz]) => T.onBridge(x + dx, z + dz));
  const cellOf = (x, z) => [Math.floor((x + EXTENT) / CELL), Math.floor((z + EXTENT) / CELL)];
  const centre = (i, j) => ({ x: -EXTENT + (i + 0.5) * CELL, z: -EXTENT + (j + 0.5) * CELL });
  let grid = null; // Uint8Array: 0 free, 1 blocked; and the cost of stepping on each cell; comp: each free cell's connected part
  // (문제 기록 3회차 후속: made in one go it held the page 1.5 s and more just after the island came up -- the page makes it
  // a few rows a frame instead, buildGridSlice; whoever needs it sooner has the rest made at once, buildGrid)
  let building = null;
  function buildGrid() { while (!grid) buildGridSlice(Infinity); return grid; }
  function buildGridSlice(ms = 8) {
    if (grid) return true;
    const until = (typeof performance !== 'undefined' ? performance : Date).now() + ms;
    if (!building) building = { j: 0, blocked: new Uint8Array(N * N), cost: new Float32Array(N * N), ...gridContext() };
    const { blocked, cost } = building;
    for (; building.j < N; building.j += 1) {
      if ((typeof performance !== 'undefined' ? performance : Date).now() > until) return false; // (a row: about 5 ms on a quick PC)
      const j = building.j;
      for (let i = 0; i < N; i += 1) {
        const id = j * N + i;
        blocked[id] = cellBad(i, j, building) ? 1 : 0;
        cost[id] = 2.4;
      }
    }
    for (const curve of T.streamCurves) for (const [x, z] of curve) streamCells(x, z, blocked); // the streams (bridges stay open)
    gridCosts(cost);
    grid = { blocked, cost, comp: connect(blocked) }; building = null;
    return true;
  }
  /* (1.10.442 ④ L1: the grid's own pieces, so a few cells can be made again -- an administrator's moved tree: regridAround) */
  function gridContext() {
    const solids = [...T.natureSolids(), ...T.villageSolids().map((v) => ({ x: v.x, z: v.z, r: v.r })), ...(T.structureSolids?.() || []), ...(T.HOME_LOTS || []).map((l) => ({ x: l.x, z: l.z, r: 4.4 }))]; // (v1.10.93 마을 소품; 달마루섬 구조물; 묶음 4: the house lots, bought or not -- a house may stand there any day)
    const near = new Map(); // a coarse bucket of the nature solids
    for (const s of solids) { const k = `${Math.floor(s.x / 6)},${Math.floor(s.z / 6)}`; if (!near.has(k)) near.set(k, []); near.get(k).push(s); }
    const props = T.plazaProps();
    return { near, spots: T.BUILDINGS /* v1.10.13: the cottages too */, sceneProps: [...props.benches, ...props.lamps, ...props.beds, ...T.RESERVED_LOTS.map((l) => ({ x: l.x, z: l.z, r: 3.2 }))] };
  }
  function streamCells(x, z, blocked, only = null) {
    const reach = T.STREAM_HALF + (T.riverExtra?.(x, z) || 0) + 0.25 + MARGIN + 0.6; const [i0, j0] = cellOf(x - reach, z - reach); const [i1, j1] = cellOf(x + reach, z + reach);
    for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j += 1) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i += 1) {
      if (only && !only(i, j)) continue; const c = centre(i, j); if (T.streamDist(c.x, c.z) < T.STREAM_HALF + 0.25 + MARGIN && !onAnyBridge(c.x, c.z)) blocked[j * N + i] = 1;
    }
  }
  function cellBad(i, j, ctx) {
    const { near, spots, sceneProps } = ctx;
    {
      {
        const x = -EXTENT + (i + 0.5) * CELL; const z = -EXTENT + (j + 0.5) * CELL;
        const stair = DAL && T.onStairs(x, z); // (묶음 1 주민 동산 순환: the ridge's stairs, their treads (a diagonal strip of the 1.5 m grid needs most of the 3 m to join up) -- the islanders go up to the ridge too)
        let bad = DAL ? ((stair ? !(stair.v > 0.3 && stair.v < 3.1) : (!onAnyBridge(x, z) && (T.coastDist(x, z) < 2.2 + MARGIN || !T.walkable(x, z) || [[MARGIN, 0], [-MARGIN, 0], [0, MARGIN], [0, -MARGIN]].some(([dx, dz]) => !T.walkable(x + dx, z + dz))))) || Math.hypot(x - PC.x, z - PC.z) < 4.4)
          : T.coastDist(x, z) < 2.2 + T.cliffAt(x, z) * 1.2 + MARGIN || Math.hypot(x - T.POND.x, z - T.POND.z) < T.POND.r + 0.2 + MARGIN || Math.hypot(x, z) < 4.4;
        if (!bad) for (const s of spots) if (s.kind === 'mall' ? inMall(s, x, z) : s.kind === 'facade' ? inFacade(s, x, z) : s.kind !== 'townhall' && Math.hypot(x - s.x, z - s.z) < (s.size ? Math.max(s.front ?? 0, ...s.size.map((v) => v / 2)) + 0.5 : BUILDING_R[s.kind] || 2)) { bad = true; break; }
        if (!bad && T.inTownhall(x, z, MARGIN + 0.5)) bad = true; // v1.10.41: the town hall and its walled yard (the islanders keep out)
        if (!bad) for (const s of T.STATUE_SPOTS) if (Math.hypot(x - s.x, z - s.z) < 1.9) { bad = true; break; }
        // v1.10.16: the plaza's benches, lamps and flower beds and the shop street's reserved lot, as the scene places them.
        // Measured to the whole cell, not its centre: a lamp on a cell corner would otherwise leave all four cells round it
        // free and a diagonal step straight through it; this way every step between free cells keeps 0.5 clear.
        if (!bad) for (const s of sceneProps) {
          const dx = Math.max(0, Math.abs(x - s.x) - CELL / 2); const dz = Math.max(0, Math.abs(z - s.z) - CELL / 2);
          if (Math.hypot(dx, dz) < s.r + 0.5) { bad = true; break; }
        }
        if (!bad) for (let a = -1; a <= 1 && !bad; a += 1) for (let b = -1; b <= 1 && !bad; b += 1) for (const s of near.get(`${Math.floor(x / 6) + a},${Math.floor(z / 6) + b}`) || []) if (Math.hypot(x - s.x, z - s.z) < s.r + (s.rail ? 0.15 : 0.5)) { bad = true; break; } // (a stair rail: a thin post the walkers step round themselves)
        if (bad && DAL && [[0, 0], [0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75]].every(([dx, dz]) => T.walkable(x + dx, z + dz))) { /* (the whole cell standable) */ const S = T.STAIRS; const dx = x - S.x; const dz = z - S.z; const u = dx * S.ux + dz * S.uz; const v = dx * S.nx + dz * S.nz; if ((u > -0.5 && u < 2.2 && v > 0 && v < 4.6) || (u > 32.5 && u < 36.5 && v > -9 && v < 1)) bad = false; } // (the stairs' foot -- it faces the 관공서 front's side, the rail starts 1.1 m up -- and the landing at their top onto the ridge, a fill 4 m wide: the ways on and off, open to the islanders)
        return bad;
      }
    }
  }
  function gridCosts(cost) {
    for (const w of T.walkCurves) for (const [x, z] of w.pts) { // the walks are preferred (cheaper to step on)
      const r = w.w / 2; const [i0, j0] = cellOf(x - r, z - r); const [i1, j1] = cellOf(x + r, z + r);
      for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j += 1) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i += 1) {
        const c = centre(i, j); if (Math.hypot(c.x - x, c.z - z) <= r + 0.2) cost[j * N + i] = 1;
      }
    }
    // v1.10.317 택시 C1 (notes docs/taxi-yield-20261109.md): the taxi's road -- its middle (the car's half width + 0.6 m) dear to
    // step on, so a round crosses it rather than walking along it, and the strip 1.5~3.2 m beside it as cheap as a walk: the
    // islanders go beside the road and over it where they must (read when the grid is made: island-taxi.js is loaded by then)
    const TX = (typeof module === 'object' && module.exports ? require('./island-taxi.js') : (typeof self !== 'undefined' ? self : globalThis).IslandTaxi);
    const roads = TX ? (TX.ROADS || [TX.ROUTE]) : []; const crossings = TX?.CROSSINGS || []; const half = TX?.CROSS_HALF ?? 2.2; const LANE = TX?.ROAD?.lane ?? 1.45; const ROADW = TX?.ROAD?.half ?? 3.2;
    /* (건널목: the road's middle within `half` of one is a walk to cross on; a bridge's deck stays as it was -- the way over the stream) */
    /* (1.10.407: its stripe across the road, not a disc -- two 7 m apart at the wide 윤슬다리's east end made one cheap run down the lanes between them;
       each crossing's own way along the road read once from the nearest piece of it) */
    const along = crossings.map((c) => { let best = { d: Infinity, ux: 1, uz: 0 }; for (const route of roads) for (let s = 1; s < route.length; s += 1) { const [ax, az] = route[s - 1]; const [bx, bz] = route[s]; const L = Math.hypot(bx - ax, bz - az) || 1e-9; const u = Math.max(0, Math.min(1, ((c.x - ax) * (bx - ax) + (c.z - az) * (bz - az)) / (L * L))); const d = Math.hypot(c.x - ax - (bx - ax) * u, c.z - az - (bz - az) * u); if (d < best.d) best = { d, ux: (bx - ax) / L, uz: (bz - az) / L }; } return best; });
    const crossingAt = (x, z) => crossings.some((c, k) => Math.hypot(x - c.x, z - c.z) < half + 0.75 && Math.abs((x - c.x) * along[k].ux + (z - c.z) * along[k].uz) < half + 0.3);
    const onWideBridge = (x, z) => (T.bridges || []).some((b) => b.w >= 7.8 && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) <= b.half && Math.abs(-(x - b.x) * b.uz + (z - b.z) * b.ux) <= b.w / 2); /* (407) */
    for (const route of roads) for (let s = 1; s < route.length; s += 1) { /* (1.10.395 N4-c: the road on to 별마루섬 too) */
      const [ax, az] = route[s - 1]; const [bx, bz] = route[s]; const len2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-9;
      const reach = ROADW + 0.6; const [i0, j0] = cellOf(Math.min(ax, bx) - reach, Math.min(az, bz) - reach); const [i1, j1] = cellOf(Math.max(ax, bx) + reach, Math.max(az, bz) + reach);
      for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j += 1) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i += 1) {
        const c = centre(i, j); const u = Math.max(0, Math.min(1, ((c.x - ax) * (bx - ax) + (c.z - az) * (bz - az)) / len2)); const d = Math.hypot(c.x - ax - (bx - ax) * u, c.z - az - (bz - az) * u); const id = j * N + i;
        /* (T1 길 넓히기, notes island-expansion §9-4: the two lanes dear but at a 건널목, the walks beside them cheap) */
        /* (1.10.407 assets 170, notes bridges-two-way §7: a bridge as wide as the road (two lanes and walks) the road's rule too -- its walks, not its lanes) */
        if (d < LANE + 0.2) { if (crossingAt(c.x, c.z)) cost[id] = 1; else if (!onAnyBridge(c.x, c.z) || onWideBridge(c.x, c.z)) cost[id] = TAXI_ROAD_COST; } else if (d <= ROADW && cost[id] !== TAXI_ROAD_COST) cost[id] = 1;
      }
    }
  }
  // the connected parts (4 ways: a diagonal step needs both sides free, so it never joins two parts): a path between two
  // parts is known to be none at once -- each failed search went over the whole island (the 아침 rounds by the pier, 9 s)
  function connect(blocked) {
    const comp = new Int32Array(N * N).fill(-1); const queue = new Int32Array(N * N);
    for (let s = 0, label = 0; s < N * N; s += 1) {
      if (blocked[s] || comp[s] >= 0) continue;
      let head = 0; let tail = 0; queue[tail++] = s; comp[s] = label;
      while (head < tail) {
        const id = queue[head++]; const i = id % N;
        for (const nid of [i > 0 ? id - 1 : -1, i < N - 1 ? id + 1 : -1, id - N, id + N]) if (nid >= 0 && nid < N * N && !blocked[nid] && comp[nid] < 0) { comp[nid] = label; queue[tail++] = nid; }
      }
      label += 1;
    }
    return comp;
  }
  // (주민 길 격자를 서버에서) the grid in 2 bits a cell -- 1 blocked, 2 on a walk (cost 1), 0 else (2.4), 3 the taxi road's middle
  // (317, TAXI_ROAD_COST) -- for the server to hand
  // to the screens (/api/island/npc-grid), which then make nothing but the connected parts (a few ms)
  function packGrid() {
    buildGrid(); const out = new Uint8Array(Math.ceil((N * N) / 4));
    for (let id = 0; id < N * N; id += 1) out[id >> 2] |= (grid.blocked[id] ? 1 : grid.cost[id] === TAXI_ROAD_COST ? 3 : grid.cost[id] === 1 ? 2 : 0) << ((id & 3) * 2); /* (317: 3 the taxi road's middle -- a blocked cell needs no walk bit) */
    return out;
  }
  /* (1.10.442 ④ L1, notes engine-borrow §1-3: an administrator's moved or removed tree -- only the cells within `reach` of where it was and where it is
     made again, from the solids as they are now (a cell's own test sees circles within one 6 m bucket of it: 4 m covers the biggest), their step
     costs from a fresh pass (a packed grid keeps none for a blocked cell), then the connected parts and the rounds afresh. test/layout-442: the
     same as the whole grid made again) */
  function regridAround(points, reach = 4) {
    buildGrid(); if (!points?.length) return 0; const ctx = gridContext(); const fresh = new Float32Array(N * N).fill(2.4); gridCosts(fresh);
    const mark = new Uint8Array(N * N); let n = 0;
    for (const p of points) { const [i0, j0] = cellOf(p.x - reach, p.z - reach); const [i1, j1] = cellOf(p.x + reach, p.z + reach);
      for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j += 1) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i += 1) { const id = j * N + i; if (mark[id]) continue; mark[id] = 1; n += 1; grid.blocked[id] = cellBad(i, j, ctx) ? 1 : 0; grid.cost[id] = fresh[id]; } }
    for (const curve of T.streamCurves) for (const [x, z] of curve) streamCells(x, z, grid.blocked, (i, j) => mark[j * N + i] === 1);
    grid.comp = connect(grid.blocked); grid.main = null; stops = null; rounds.clear(); making.clear(); return n;
  }
  // -> false (and nothing changed) when the bytes are not this island's size (another map: the administrator's preview)
  function useGrid(bytes) {
    if (grid) return true;
    if (!bytes || bytes.length !== Math.ceil((N * N) / 4)) return false;
    const blocked = new Uint8Array(N * N); const cost = new Float32Array(N * N);
    for (let id = 0; id < N * N; id += 1) { const v = (bytes[id >> 2] >> ((id & 3) * 2)) & 3; blocked[id] = v === 1 ? 1 : 0; cost[id] = v === 3 ? TAXI_ROAD_COST : v & 2 ? 1 : 2.4; }
    grid = { blocked, cost, comp: connect(blocked) }; building = null;
    return true;
  }
  // `extra` (a screen's own path to an event's place): more cells it may not step on -- what the shared grid does not
  // know, as October night's pumpkins. It never changes the rounds, which every screen and the server must agree on.
  let extra = null;
  const free = (i, j) => i >= 0 && j >= 0 && i < N && j < N && !grid.blocked[j * N + i] && !extra?.(j * N + i);
  // the nearest free cell to a point standing in a blocked one (squeezed between props), up to two cells off
  function freeNear(i, j) {
    if (free(i, j)) return [i, j];
    for (let r = 1; r <= 2; r += 1) for (let dj = -r; dj <= r; dj += 1) for (let di = -r; di <= r; di += 1) if (Math.max(Math.abs(di), Math.abs(dj)) === r && free(i + di, j + dj)) return [i + di, j + dj];
    return null;
  }

  // A* over the grid (8 directions, no corner cutting), then the corners cut where the straight line stays clear.
  function findPath(a, b, blockedCell = null) {
    buildGrid();
    extra = blockedCell;
    try { return search(a, b); } finally { extra = null; }
  }
  function search(a, b) {
    const s0 = cellOf(a.x, a.z); const t0 = cellOf(b.x, b.z);
    const sc = extra ? freeNear(...s0) : s0; const tc = extra ? freeNear(...t0) : t0;
    if (!sc || !tc || !free(...sc) || !free(...tc)) return null;
    const [si, sj] = sc; const [ti, tj] = tc;
    const start = sj * N + si; const goal = tj * N + ti;
    if (grid.comp[start] !== grid.comp[goal]) return null; // (no way between them: known without the search -- `extra` only takes cells away)
    const g = new Float32Array(N * N).fill(Infinity); const from = new Int32Array(N * N).fill(-1); const closed = new Uint8Array(N * N);
    const heap = []; // [f, id]
    const push = (f, id) => { heap.push([f, id]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1; const r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    g[start] = 0; push(0, start);
    while (heap.length) {
      const [, id] = pop();
      if (closed[id]) continue;
      if (id === goal) break;
      closed[id] = 1;
      const i = id % N; const j = (id - i) / N;
      for (let dj = -1; dj <= 1; dj += 1) for (let di = -1; di <= 1; di += 1) {
        if (!di && !dj) continue;
        const ni = i + di; const nj = j + dj;
        if (!free(ni, nj) || (di && dj && (!free(i + di, j) || !free(i, j + dj)))) continue;
        const nid = nj * N + ni; const step = (di && dj ? Math.SQRT2 : 1) * grid.cost[nid];
        if (g[id] + step < g[nid]) { g[nid] = g[id] + step; from[nid] = id; push(g[nid] + Math.hypot(ti - ni, tj - nj), nid); }
      }
    }
    if (from[goal] < 0 && goal !== start) return null;
    const cells = []; for (let id = goal; id >= 0; id = from[id]) { cells.push(id); if (id === start) break; }
    cells.reverse();
    const pts = cells.map((id) => centre(id % N, Math.floor(id / N)));
    if (extra) { pts.unshift({ x: a.x, z: a.z }); pts.push({ x: b.x, z: b.z }); } // moved off a squeezed start or end: keep the cell centre between
    else { pts[0] = { x: a.x, z: a.z }; pts[pts.length - 1] = { x: b.x, z: b.z }; }
    return smoothPath(pts);
  }
  function clearLine(p, q) {
    const d = Math.hypot(q.x - p.x, q.z - p.z); const n = Math.ceil(d / 0.4); let road = 0;
    for (let k = 1; k < n; k += 1) { const t = k / n; const x = p.x + (q.x - p.x) * t; const z = p.z + (q.z - p.z) * t; const [i, j] = cellOf(x, z); if (!free(i, j)) return false; if (grid?.cost[j * N + i] === TAXI_ROAD_COST && (road += 1) > 1) return false; } /* (317 C1: a shortcut never over the taxi road's middle -- the 건널목 are walks) */
    return true;
  }
  function smoothPath(pts) {
    const out = [pts[0]]; let k = 0;
    while (k < pts.length - 1) {
      let far = k + 1;
      for (let m = Math.min(pts.length - 1, k + 12); m > k + 1; m -= 1) if (clearLine(pts[k], pts[m])) { far = m; break; } // stays near the walk: short shortcuts only
      out.push(pts[far]); k = far;
    }
    return out;
  }

  // (317 C1) a point within 1.5 m of the taxi road's middle -> 2.3 m from it, its own side first (else the other); null when
  // neither side is a free cell; any other point as it is. T1 길 넓히기: a point on the lanes -> the middle of the walk beside them
  function offTaxiRoad(x, z) {
    const TX = (typeof module === 'object' && module.exports ? require('./island-taxi.js') : (typeof self !== 'undefined' ? self : globalThis).IslandTaxi);
    const roads = TX ? (TX.ROADS || [TX.ROUTE]) : []; const LANE = TX?.ROAD?.lane ?? 1.3; const TO = TX?.ROAD ? TX.ROAD.lane + TX.ROAD.walk / 2 : 2.3;
    let best = null;
    for (const route of roads) for (let s = 1; s < route.length; s += 1) { /* (395: every road) */
      const [ax, az] = route[s - 1]; const [bx, bz] = route[s]; const L = Math.hypot(bx - ax, bz - az) || 1e-9; const u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (L * L)));
      const px = ax + (bx - ax) * u; const pz = az + (bz - az) * u; const d = Math.hypot(x - px, z - pz); if (!best || d < best.d) best = { d, px, pz, nx: (bz - az) / L, nz: -(bx - ax) / L };
    }
    if (!best || best.d >= LANE + 0.2) return [x, z];
    const side = Math.sign((x - best.px) * best.nx + (z - best.pz) * best.nz) || 1;
    for (const k of [side, -side]) { const qx = best.px + best.nx * TO * k; const qz = best.pz + best.nz * TO * k; const [i, j] = cellOf(qx, qz); if (free(i, j) && grid.cost[j * N + i] !== TAXI_ROAD_COST) return [qx, qz]; }
    return null;
  }
  // Stopping places: points on the walks, clear of the grid's blocks and well away from every building door.
  let stops = null;
  function stopPlaces() {
    if (stops) return stops;
    buildGrid();
    stops = [];
    for (const w of T.walkCurves) for (let i = 4; i < w.pts.length; i += 9) {
      const moved = offTaxiRoad(...w.pts[i]); if (!moved) continue; const [x, z] = moved; /* (317 C1: a stop on the taxi road -- the walks' middles -- stood in the car's way: 2.3 m to its side) */
      const [ci, cj] = cellOf(x, z);
      if (!free(ci, cj) || Math.hypot(x, z) < T.PLAZA_R + 2) continue;
      if (T.STREET_Z && z > 168 && Math.abs(x - (T.dalmaru?.NECK?.x ?? -20)) < 20) continue; // (v1.10.230: not down the way to the 울타리 마을 -- under the ring, past their grid; their rounds as before)
      if (Object.values(T.SPOTS).some((s) => Math.hypot(x - s.x, z - s.z) < 8)) continue;
      if (stops.some((p) => Math.hypot(p.x - x, p.z - z) < 6)) continue;
      stops.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
    }
    return stops;
  }

  // 달마루섬: on the big island a random next stop is rarely in reach -- each step picks among the stops 14-55 m on that
  // keep every rule of the round (never straight back, the closing leg like any other, a real path), starting afresh
  // from another first stop when it runs out (the same seed: the same round everywhere)
  const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  function dalmaruRoute(rnd, places, strict = false) { // (strict: null when no whole round fits these places -- I8-2 tries a wider neighbourhood)
    let best = null;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const want = 5 + Math.floor(rnd() * 3); const route = [places[Math.floor(rnd() * places.length)]];
      while (route.length < want) {
        const last = route[route.length - 1]; const before = route[route.length - 2]; const first = route[0]; const finalStep = route.length === want - 1;
        const pool = places.filter((p) => !route.includes(p) && far(p, last) >= 14 && far(p, last) <= 55 && (!before || far(p, before) >= 10) && (route.length < 2 || far(p, first) >= 10)
          && (!finalStep || (far(p, first) >= 14 && far(p, first) <= 55 && far(p, route[1]) >= 10)));
        let next = null;
        while (pool.length && !next) { const k = Math.floor(rnd() * pool.length); const p = pool.splice(k, 1)[0]; if (findPath(last, p) && (!finalStep || findPath(p, first))) next = p; }
        if (!next) break;
        route.push(next);
      }
      if (route.length === want) return route;
      if (!best || route.length > best.length) best = route;
    }
    return strict ? null : best;
  }
  // (R3 ③ 주민의 하루) a round for each time of the island's day (I8-2: in their own neighbourhood, an outing once a day).
  // `phaseOf(ms)`: the island's time of day then, given by the server and each screen alike (setPhaseOf), so every one of
  // them has each islander in the same place; at a change of the time of day they are on their next round at once
  let phaseOf = () => 'day';
  const setPhaseOf = (fn) => { phaseOf = typeof fn === 'function' ? fn : () => 'day'; };
  // (I8-2, 문제 기록 8회차 2 「주민들이 몰려있어, 섬 전체에 고르게 퍼지게 해줘」: 아침 every round was by the pier -- all ten in one heap
  // by the pier and the station.) Each islander has a neighbourhood of their own -- ten homes spread over the island's stops
  // (the farthest stop from those taken, each in turn) -- and walks the stops within 50 m of it; once a day an outing to
  // another's neighbourhood, 낮·밤 home. A phase's rounds are made together, in order: a stop in two rounds already is left to
  // the others (unless that leaves too few)
  const NEIGHBOURHOODS = [50, 70, 95]; const SHARED = 2;
  let homes = null;
  function homeStops() {
    if (homes) return homes;
    const all = stopPlaces(); if (!all.length) return (homes = []);
    const c = { x: PC.x, z: PC.z }; homes = [all.reduce((b, p) => (far(p, c) < far(b, c) ? p : b))];
    while (homes.length < Math.min(count(), all.length)) homes.push(all.reduce((b, p) => (Math.min(...homes.map((h) => far(h, p))) > Math.min(...homes.map((h) => far(h, b))) ? p : b)));
    return homes;
  }
  // (the outing: of an 아침 the even ones, of an 저녁 the odd ones, to the neighbourhood three homes on -- a visit, never
  // a crowd: no neighbourhood has more than its own and one guest)
  const OUTING = { morning: 0, evening: 1 };
  function placesFor(n, phase, used, radius) {
    const all = stopPlaces(); if (!Number.isFinite(radius)) return all;
    const hs = homeStops(); if (!hs.length) return all;
    const centre = hs[(OUTING[phase] === n % 2 ? n + 3 : n) % hs.length];
    const near = all.filter((p) => far(p, centre) <= radius);
    const free = used ? near.filter((p) => (used.get(p) || 0) < SHARED) : near; return free.length >= 6 ? free : near;
  }
  // One islander's round: legs between stopping places and the time each part takes. Cached; the ten of a part of the day
  // made together (in order, whoever is asked first), so each sees which stops the ones before them took
  const rounds = new Map(); const making = new Map(); /* phase -> { used, k }: how far its rounds are made -- one tally of the stops taken, so rounds made a few at a time (warmRounds) are the ones made at once */
  function makeNext(phase) { let m = making.get(phase); if (!m) making.set(phase, m = { used: new Map(), k: 0 }); if (m.k >= count()) return false; makeRound(m.k, phase, m.used); m.k += 1; return true; }
  /* the rounds made ahead, `ms` at a time -> true once made: every part of the day's, or only the one at the time `at` (28 at once hold the
     server and the screen 0.2-0.8 s) */
  function warmRounds(ms, at = null) { const end = Date.now() + ms; for (const phase of at == null ? ['day', 'morning', 'evening', 'night'] : [phaseOf(at)]) while (makeNext(phase)) if (Date.now() >= end) return false; return true; }
  function round(n, phase = 'day') {
    const key = phase === 'day' ? n : `${n}:${phase}`; if (rounds.has(key)) return rounds.get(key);
    if (n < count()) { while (!rounds.has(key) && makeNext(phase)); return rounds.get(key); }
    return makeRound(n, phase, null);
  }
  const lookOf = (n) => { const [shirt, hair, skin, hat] = LOOKS[n % LOOKS.length]; return { shirt, hair, skin, hat }; }; /* (the clothes alone: no round made for them) */
  function makeRound(n, phase, used) {
    const key = phase === 'day' ? n : `${n}:${phase}`; if (rounds.has(key)) return rounds.get(key);
    const rnd = seeded(0x5eed1 + n * 7919 + ({ day: 0, morning: 101, evening: 202, night: 303 }[phase] || 0));
    let places = placesFor(n, phase, used, Infinity);
    const speed = 1.25 + rnd() * 0.5;
    let route = null; // (달마루섬: their own neighbourhood, a wider one when no whole round fits it, the whole island last)
    if (DAL) for (const radius of [...NEIGHBOURHOODS, Infinity]) { places = placesFor(n, phase, used, radius); route = dalmaruRoute(rnd, places, Number.isFinite(radius)); if (route) break; }
    else route = [places[Math.floor(rnd() * places.length)]];
    for (let guard = 0; !DAL && route.length < 5 + Math.floor(rnd() * 3) && guard < 400; guard += 1) {
      const last = route[route.length - 1]; const before = route[route.length - 2];
      const next = places[Math.floor(rnd() * places.length)];
      const d = Math.hypot(next.x - last.x, next.z - last.z);
      if (d < 14 || d > 55 || route.includes(next)) continue;
      if (before && Math.hypot(next.x - before.x, next.z - before.z) < 10) continue; // never straight back
      const first = route[0];
      // Every possible final stop (5–7 stops) must close by the same rules as an ordinary leg.
      // Keep earlier stops away from the first too: last -> first must not reverse the preceding leg.
      if (route.length >= 2 && Math.hypot(next.x - first.x, next.z - first.z) < 10) continue;
      if (route.length >= 4) {
        const closing = Math.hypot(next.x - first.x, next.z - first.z);
        const second = route[1];
        if (closing < 14 || closing > 55 || Math.hypot(next.x - second.x, next.z - second.z) < 10 || !findPath(next, first)) continue;
      }
      if (!findPath(last, next)) continue; // across water with no bridge near: somewhere else
      route.push(next);
    }
    const parts = []; let t = 0;
    for (let k = 0; k < route.length; k += 1) {
      const a = route[k]; const b = route[(k + 1) % route.length];
      const stop = STOP_MIN + rnd() * (STOP_MAX - STOP_MIN);
      parts.push({ t0: t, t1: t + stop, pts: [a], moving: false }); t += stop;
      const path = findPath(a, b) || findPath(b, a)?.slice().reverse() || [a, a];
      for (let m = 0; m < path.length - 1; m += 1) {
        const p = path[m]; const q = path[m + 1]; const len = Math.hypot(q.x - p.x, q.z - p.z);
        if (len < 1e-6) continue;
        parts.push({ t0: t, t1: t + len / speed, pts: [p, q], moving: true }); t += len / speed;
      }
    }
    const r = { period: t, parts, speed, look: lookOf(n), phase: rnd() * t };
    rounds.set(key, r);
    if (used) for (const p of route) used.set(p, (used.get(p) || 0) + 1);
    return r;
  }
  // Where islander n is at server time `ms`: { x, z, yaw, moving } (on that time of day's round)
  function at(n, ms) {
    const r = round(n, phaseOf(ms));
    const t = (((ms / 1000 + r.phase) % r.period) + r.period) % r.period;
    let lo = 0; let hi = r.parts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (r.parts[mid].t0 <= t) lo = mid; else hi = mid - 1; }
    const part = r.parts[lo];
    if (!part.moving) { // standing: facing the way they will walk next
      const next = r.parts[(lo + 1) % r.parts.length]; const p = part.pts[0]; const q = next.pts[1] || next.pts[0];
      return { x: p.x, z: p.z, yaw: Math.atan2(q.x - p.x, q.z - p.z), moving: false };
    }
    const [p, q] = part.pts; const k = (t - part.t0) / (part.t1 - part.t0);
    return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k, yaw: Math.atan2(q.x - p.x, q.z - p.z), moving: true };
  }

  // A-6 섬 소문: where islander n is often seen -- the map's place nearest the middle of their stops, else a side of the island
  // (north is -z on the map)
  function homeOf(n) { // (the middle of their stops -- 묶음 1 멀리 심부름: how far apart two islanders live)
    const st = round(n).parts.filter((p) => !p.moving).map((p) => p.pts[0]);
    return { x: st.reduce((a, p) => a + p.x, 0) / st.length, z: st.reduce((a, p) => a + p.z, 0) / st.length };
  }
  function hangout(n, phase = phaseOf(Date.now())) { // (R3: where they are this part of the day)
    const st = round(n, phase).parts.filter((p) => !p.moving).map((p) => p.pts[0]);
    const x = st.reduce((a, p) => a + p.x, 0) / st.length; const z = st.reduce((a, p) => a + p.z, 0) / st.length;
    let best = null; let bd = 30;
    for (const a of Object.values(T.AREAS)) { const d = Math.hypot(a.x - x, a.z - z); if (d < bd) { best = a.label; bd = d; } }
    if (best) return best;
    // (묶음 1: a round over a wide stretch -- its middle falls in the bay or a field: the place most of their stops are by)
    const count = new Map();
    for (const p of round(n, phase).parts.filter((q) => !q.moving).map((q) => q.pts[0])) {
      let near = null; let nd = 45; for (const a of Object.values(T.AREAS)) { const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < nd) { near = a.label; nd = d; } }
      if (near) count.set(near, (count.get(near) || 0) + 1);
    }
    const most = [...count].sort((a, b) => b[1] - a[1])[0]; if (most && most[1] >= 2) return most[0];
    const side = ['북쪽', '북동쪽', '동쪽', '남동쪽', '남쪽', '남서쪽', '서쪽', '북서쪽'][Math.round(((Math.atan2(x, -z) / (Math.PI * 2)) * 8 + 8)) % 8];
    return `섬 ${side}`;
  }
  // A server reservation pauses this resident's existing round, rather than creating another NPC.
  function residentAt(n, ms, state = null) {
    const hold = state?.hold;
    if (hold && Number.isFinite(hold.x) && Number.isFinite(hold.z) && Number.isFinite(hold.yaw)) {
      return { x: hold.x, z: hold.z, yaw: hold.yaw, moving: false, held: true, ...(hold.from ? { from: hold.from } : {}), ...(String(hold.eventId || '').startsWith('contest:') ? { contest: hold.eventId } : {}) };
    }
    const delay = Number.isFinite(state?.delay) && state.delay >= 0 ? state.delay : 0;
    return at(n, ms - delay);
  }

  // v1.10.16 이동 현실화: how the islanders are drawn walking on a screen. The shared round (`at`) stays the plan every
  // screen agrees on; what is drawn is that point plus a small local offset, which only grows to step around what the
  // coarse route grid does not know (benches, flower beds, a fence, a lamp), around each other and around people, and
  // shrinks back to the route by itself (RETURN per second) -- so it never builds up, and screens drift apart only while
  // something is being avoided. Every move is swept in short steps through the scene's real collision circles and kept
  // on standable ground, so a slow frame cannot tunnel through a thin prop and no push ever lands in water or a wall.
  // `solidsNear(x, z)` gives the circles {x, z, r} that may touch a character standing at (x, z).
  // WARP: a target further than this from where it is drawn cannot come from walking (a frame moves the target less
  // than 0.5 even mid-avoidance); it means a paused tab, and the islander is put straight back on its round.
  // MAX_OFF: stuck in a pocket further than this from the round (props packed together) -- put back on the round.
  // TOP: the fastest an islander is ever drawn going (catching up with its round after stepping round something: a jog)
  const WALKER = { R: 0.42, SEP: 0.9, SWEEP: 0.22, RETURN: 2.5, WARP: 1.5, MAX_OFF: 5, TOP: 4 };
  // 1.10.354 (지형 호출 줄이기): the ground's answer for a point asked again -- the exact (x, z) kept in a small table, nothing made
  // a call. A frame's walk starts where the last one ended and a blocked step asks its neighbours again; walkable() costs some six
  // ground evaluations (water, the slope's four, the coast), each boxing numbers. The ground never changes: the same answers.
  function pointMemo(f, size = 1024) {
    const xs = new Float64Array(size).fill(NaN); const zs = new Float64Array(size); const vs = new Uint8Array(size);
    const buf = new Float64Array(2); const bits = new Uint32Array(buf.buffer); const mask = size - 1;
    const memo = (x, z) => {
      buf[0] = x; buf[1] = z; let h = Math.imul(bits[0] ^ Math.imul(bits[1], 0x9e3779b1) ^ Math.imul(bits[2], 0x85ebca6b) ^ bits[3], 0xc2b2ae35); h = (h ^ (h >>> 15)) & mask;
      if (xs[h] === x && zs[h] === z) { memo.hits += 1; return vs[h] === 1; }
      const v = Boolean(f(x, z)); xs[h] = x; zs[h] = z; vs[h] = v ? 1 : 0; memo.misses += 1; return v;
    };
    memo.hits = 0; memo.misses = 0; return memo;
  }
  function createWalkers({ walkable: groundWalkable, solidsNear, poseAt = at }) {
    const { R, SEP, SWEEP, RETURN, WARP, MAX_OFF, TOP } = WALKER; const walkable = pointMemo(groundWalkable); /* (1.10.354) */
    // out of every circle it stands in; a point can be in two (a fence next to a tree), so settle a few times
    function pushOut(x, z, r = R) {
      for (let pass = 0; pass < 3; pass += 1) {
        let changed = false;
        for (const s of solidsNear(x, z)) {
          let dx = x - s.x; let dz = z - s.z; let d = Math.hypot(dx, dz); const min = s.r + r;
          if (d >= min) continue;
          if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
          x = s.x + (dx / d) * min; z = s.z + (dz / d) * min; changed = true;
        }
        if (!changed) break;
      }
      return [x, z];
    }
    // inside no circle (with a hair of tolerance)
    const clear = (x, z) => solidsNear(x, z).every((s) => Math.hypot(x - s.x, z - s.z) >= s.r + R - 0.01);
    const free = (x, z) => walkable(x, z) && clear(x, z);
    // a short walk from (px, pz) toward (nx, nz): sampled every SWEEP and pushed out of the circles at each sample.
    // A sample still not free (water, coast, cliff, or wedged where two circles meet) first tries keeping one axis,
    // then the same step turned 45 and 90 degrees either way -- sliding along the edge and round the end of a group of
    // props -- and otherwise the walk stops at the last free point for this frame.
    const TURNS = [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2];
    function move(px, pz, nx, nz) {
      const count = Math.max(1, Math.ceil(Math.hypot(nx - px, nz - pz) / SWEEP));
      const sx = (nx - px) / count; const sz = (nz - pz) / count; const len = Math.hypot(sx, sz);
      let x = px; let z = pz; const stuck = !free(px, pz); // already inside (just placed): any way out is taken
      // a way round counts only if it really gets somewhere (a push straight back into the same corner does not)
      const usable = (p) => free(p[0], p[1]) && Math.hypot(p[0] - x, p[1] - z) > len * 0.3;
      for (let k = 1; k <= count; k += 1) {
        let [tx, tz] = pushOut(x + sx, z + sz);
        if (!free(tx, tz)) {
          let found = null;
          for (const [cx, cz] of [[x + sx, z], [x, z + sz]]) { const p = pushOut(cx, cz); if (usable(p)) { found = p; break; } }
          for (let i = 0; !found && i < TURNS.length; i += 1) {
            const c = Math.cos(TURNS[i]); const s = Math.sin(TURNS[i]);
            const p = pushOut(x + sx * c - sz * s, z + sx * s + sz * c); if (usable(p)) found = p;
          }
          if (found) [tx, tz] = found; else if (!stuck) break;
        }
        x = tx; z = tz;
      }
      return [x, z];
    }
    const list = [];
    // a new islander starts where its round has it now (not at the origin, walking over to it)
    function add(n, ms) {
      const pose = poseAt(n, ms); let [x, z] = pose.held ? [pose.x, pose.z] : pushOut(pose.x, pose.z);
      // (not on top of one already out: set apart now, rather than shoved apart by the first frame)
      if (!pose.held) for (const o of list) { const d = Math.hypot(x - o.x, z - o.z); if (d < SEP) { const a = d < 1e-5 ? n : Math.atan2(z - o.z, x - o.x); [x, z] = move(x, z, o.x + Math.cos(a) * (SEP + 0.005), o.z + Math.sin(a) * (SEP + 0.005)); } }
      const w = { n, x, z, px: x, pz: z, bx: pose.x, bz: pose.z, pose, speed: 0, heading: null };
      list.push(w); return w;
    }
    // One frame. `people` are other circles to give way to ({x, z, r}: me, other players, event visitors).
    let resyncs = 0; // times an islander was put back on its round (a paused tab, or stuck)
    let lastMs = null;
    // v1.10.73 (IDEAS #bug-event-resident-stuck): the way to a held place on the route grid, with this screen's own
    // solids (October night's pumpkins) kept off it too. A cell is blocked where a solid comes within an islander of it.
    const blockedCell = ({ x, z }) => !walkable(x, z) || solidsNear(x, z).some((s) => Math.hypot(Math.max(0, Math.abs(x - s.x) - CELL / 2), Math.max(0, Math.abs(z - s.z) - CELL / 2)) < s.r + R);
    function pathTo(w, x, z, from = null, jump = true) { // (jump false: no way found -- no route, the caller walks as before; v1.10.316 the way back)
      const cells = new Map(); const at = (id) => { if (!cells.has(id)) cells.set(id, blockedCell(centre(id % N, Math.floor(id / N)))); return cells.get(id); };
      let pts = findPath({ x: w.x, z: w.z }, { x, z }, at) || findPath({ x: w.x, z: w.z }, { x, z });
      if (!pts && from) { [w.x, w.z] = [from.x, from.z]; resyncs += 1; pts = findPath(from, { x, z }, at) || findPath(from, { x, z }, () => false); } /* (대회 순위: no way from where they are drawn -- 가락's reeds -- the hold's own start, the 백화점's door, and the walk from there) */
      // (CI #315: no walking way at all -- parts of the grid that never meet, a river between -- a straight walk stopped on
      // the bank for good: there at once instead, as a screen that was paused puts them)
      if (!pts && jump) { [w.x, w.z] = [x, z]; resyncs += 1; }
      w.route = pts ? pts.slice(1) : null; w.routeTo = `${x},${z}`; w.routeCheck = { t: 0, d: Infinity };
    }
    // along the route: the next corner, passed once close to it
    function routeTarget(w) {
      while (w.route.length > 1 && Math.hypot(w.route[0].x - w.x, w.route[0].z - w.z) < 0.35) w.route.shift();
      return w.route[0];
    }
    function step(ms, frameDt, people = []) {
      // the time that really passed on the server clock the rounds run on (a scene caps its frame step for animation;
      // on a slow PC that cap would leave the islanders falling ever further behind their rounds)
      // v1.10.73: more than a second with no frame (a hidden tab, the scene stopped for the game hall) is a pause: what
      // the islanders did meanwhile is put right at once, as every screen that kept drawing has it
      const paused = lastMs !== null && ms - lastMs > 1000;
      const dt = lastMs === null ? frameDt : Math.min(1, Math.max(0, (ms - lastMs) / 1000)); lastMs = ms;
      const keep = Math.exp(-RETURN * dt);
      for (const w of list) { // 1) the shared route, plus what is left of the offset
        const pose = poseAt(w.n, ms); w.px = w.x; w.pz = w.z;
        if (pose.held) {
          // v1.10.73: on the route grid to the held place (the server's safe point, the same on every screen); a straight
          // walk crossed the plaza and wedged between the jack-o'-lantern's base, a bench and the pumpkins. A screen that
          // was paused when the place was taken puts the islander there (the others have long since seen them arrive).
          // Within MAX_OFF (as the round keeps it) the islander steps straight there as before; further, or after 1.5 s
          // without headway (wedged on the way), it takes the route grid from where it stands.
          if (paused) { [w.x, w.z] = [pose.x, pose.z]; w.route = null; resyncs += 1; }
          const left = Math.hypot(pose.x - w.x, pose.z - w.z); const key = `${pose.x},${pose.z}`;
          if (w.routeTo !== key) { w.route = null; w.routeTo = key; w.routeCheck = { t: 0, d: left }; [w.holdX, w.holdZ] = pushOut(pose.x, pose.z); if (left > MAX_OFF) pathTo(w, pose.x, pose.z, pose.from); }
          else if ((w.routeCheck.t += dt) >= 1.5) { if (left > 0.05 && left > w.routeCheck.d - 0.2) pathTo(w, pose.x, pose.z, pose.from); else w.routeCheck = { t: 0, d: left }; }
          if (left < 0.6) w.route = null;
          // (v1.10.316 검토 resident-stuck ㅁ: the held place as this screen can stand on it -- pushed out of what blocks here; a
          // place the server chose in a solid was never 「arrived」 at, 0.35 m short, and 「말 걸기」 never came)
          const end = { x: w.holdX ?? pose.x, z: w.holdZ ?? pose.z };
          const goal = w.route ? routeTarget(w) : end;
          const distance=Math.hypot(goal.x-w.x,goal.z-w.z), scale=distance?Math.min(1,TOP*dt/distance):1;
          [w.x,w.z]=move(w.x,w.z,w.x+(goal.x-w.x)*scale,w.z+(goal.z-w.z)*scale);
          w.bx=pose.x; w.bz=pose.z; w.pose=pose;
          { const v = dt ? Math.hypot(w.x - w.px, w.z - w.pz) / dt : 0; w.speed += (v - w.speed) * Math.min(1, dt * 10); } /* (ㄷ: eased as the walking ones -- a frame's back and forth between two solids no longer reads as a walk) */
          w.arrived=Math.hypot(w.x-end.x,w.z-end.z)<0.05;
          w.heading = distance > 0.05 ? Math.atan2(goal.x - w.x, goal.z - w.z) : null; w.warped = false; w.rejoining = false;
          continue; // approach the same safe server point; never teleport away from local avoidance
        }
        if (w.pose.held) { w.rejoining = w.pose.contest !== 'contest:back'; w.route = null; w.routeTo = null; w.rejoin = { t: 0, d: Infinity, tries: 0 }; w.holdX = null; w.holdZ = null; } /* (대회 순위: 가락 home from the tent -- at his round's spot, or gone in at the 백화점's door: straight back on his round) */
        if (w.rejoining && Math.hypot(w.x-pose.x,w.z-pose.z)<0.5) w.rejoining = false;
        // (v1.10.316 검토 resident-stuck ㄱ·ㄴ, 사용자 「장애물에 막혀서 못가고 그자리에서 걸어가는」: back to the round from a hold far off
        // -- a photo spot up to 150 m away -- on the route grid, as the way there (pathTo, this screen's solids kept off), not a
        // straight jog into the fountain, a row of benches or the bay. The round's spot moves on: the way found again every
        // 1.5 s. No headway for 1.5 s twice over: given up -- the round takes them back as any stuck islander (the warp))
        const back = w.rejoining ? Math.hypot(pose.x - w.x, pose.z - w.z) : 0;
        if (w.rejoining && back > MAX_OFF) {
          const r = w.rejoin || (w.rejoin = { t: 0, d: Infinity, tries: 0 });
          if (!w.routeTo) pathTo(w, pose.x, pose.z, null, false);
          if ((r.t += dt) >= 1.5) { if (back > r.d - 0.2) { r.tries += 1; if (r.tries >= 2) w.rejoining = false; } else r.tries = 0; r.t = 0; r.d = back; if (w.rejoining) pathTo(w, pose.x, pose.z, null, false); }
          if (w.rejoining && w.route && w.route.length) {
            const goal = routeTarget(w); const distance = Math.hypot(goal.x - w.x, goal.z - w.z); const scale = distance ? Math.min(1, (TOP * dt) / distance) : 1;
            [w.x, w.z] = move(w.x, w.z, w.x + (goal.x - w.x) * scale, w.z + (goal.z - w.z) * scale);
            w.warped = false; w.bx = pose.x; w.bz = pose.z; w.pose = pose; continue;
          }
        } else { w.route = null; w.routeTo = null; } // (far and no way found: as before, straight -- not asked again till the 1.5 s check)
        let tx = pose.x + (w.x - w.bx) * keep; let tz = pose.z + (w.z - w.bz) * keep;
        const want = Math.hypot(tx - w.x, tz - w.z);
        w.warped = !w.rejoining && (want > WARP || Math.hypot(w.x - w.bx, w.z - w.bz) > MAX_OFF); // a long pause (a hidden tab), or stuck: back on the round at once
        if (want > TOP * dt) { tx = w.x + ((tx - w.x) * TOP * dt) / want; tz = w.z + ((tz - w.z) * TOP * dt) / want; } // never faster than a jog
        if (w.warped) { [w.x, w.z] = pushOut(pose.x, pose.z); w.speed = 0; resyncs += 1; } else [w.x, w.z] = move(w.x, w.z, tx, tz);
        w.bx = pose.x; w.bz = pose.z; w.pose = pose;
      }
      for (let pass = 0; pass < 3; pass += 1) { // 2) apart from each other, in a fixed order
        for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i]; const b = list[j];
          const dx = a.x - b.x; const dz = a.z - b.z; let d = Math.hypot(dx, dz);
          if (d >= SEP || (a.pose.held && b.pose.held)) continue;
          let ux; let uz;
          if (d < 1e-5) { const angle = ((a.n * 17 + b.n * 31) % 16) * (Math.PI / 8); ux = Math.cos(angle); uz = Math.sin(angle); d = 0; } else { ux = dx / d; uz = dz / d; }
          const shift = (SEP - d) / 2 + 0.005;
          // pushed straight apart, two meeting head-on on a walk would only shove each other back; whoever has the other
          // ahead of them also steps to their own right -- meeting, both do and pass; following, the one behind overtakes
          const [ra, rb] = [[a, b], [b, a]].map(([me, other]) => {
            if (!me.pose.moving) return [0, 0];
            const hx = Math.sin(me.pose.yaw); const hz = Math.cos(me.pose.yaw);
            return hx * (other.x - me.x) + hz * (other.z - me.z) > 0 ? [hz * shift, -hx * shift] : [0, 0];
          });
          if (!a.pose.held) [a.x, a.z] = move(a.x, a.z, a.x + ux * shift + ra[0], a.z + uz * shift + ra[1]);
          // b takes whatever a could not (a against a wall or a prop): the pair still ends SEP apart where there is room
          const left = SEP + 0.005 - Math.hypot(a.x - b.x, a.z - b.z);
          if (left > 0 && !b.pose.held) [b.x, b.z] = move(b.x, b.z, b.x - ux * left + rb[0], b.z - uz * left + rb[1]);
          // and a takes what b could not in turn (b held, or b against a prop -- 문제 기록 2회차 15: 0.74 m beside one)
          const rest = SEP + 0.005 - Math.hypot(a.x - b.x, a.z - b.z);
          if (rest > 0 && !a.pose.held) [a.x, a.z] = move(a.x, a.z, a.x + ux * rest, a.z + uz * rest);
        }
      }
      for (const w of list) for (const o of people) { // 3) out of people's way
        if (w.pose.held) continue;
        let dx = w.x - o.x; let dz = w.z - o.z; let d = Math.hypot(dx, dz); const min = R + o.r;
        if (d >= min) continue;
        if (d < 1e-5) { dx = 1; dz = 0; d = 1; }
        [w.x, w.z] = move(w.x, w.z, o.x + (dx / d) * min, o.z + (dz / d) * min);
      }
      for (const w of list) { // the drawn pace and heading pick the walk and the facing
        if (w.warped || w.pose.held) continue;
        const moved = Math.hypot(w.x - w.px, w.z - w.pz); const v = dt > 0 ? moved / dt : 0;
        w.speed += (v - w.speed) * Math.min(1, dt * 10);
        if (moved > dt * 0.3) w.heading = Math.atan2(w.x - w.px, w.z - w.pz);
      }
    }
    return { list, add, step, pushOut, move, clear, resyncs: () => resyncs, walkMemo: () => ({ hits: walkable.hits, misses: walkable.misses }) };
  }

  // the islanders walking about the island now (X2 선물 배달 picks from these) -- all of them for now; 주민 근무표 changes
  // only this when some keep a shop part of the day
  const walking = () => Array.from({ length: count() }, (_, n) => n);
  return { get COUNT() { return count(); }, WALKER, round, lookOf, warmRounds, at, residentAt, walking, homeOf, hangout, setPhaseOf, findPath, stopPlaces, buildGrid, buildGridSlice, packGrid, useGrid, regridAround /* (442 L1) */, hasGrid: () => Boolean(grid), createWalkers, pointMemo /* (1.10.354; tests) */, free: (x, z) => { buildGrid(); const [i, j] = cellOf(x, z); return free(i, j); },
    /* (369 검토 #7: the unstuck move's spot on the island's main connected part -- not a pocket walled in like the one it left) */
    open: (x, z) => { buildGrid(); const [i, j] = cellOf(x, z); if (!free(i, j)) return false; if (grid.main == null) { const n = new Map(); for (const c of grid.comp) if (c >= 0) n.set(c, (n.get(c) || 0) + 1); grid.main = [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1; } return grid.comp[j * N + i] === grid.main; } };
}));
