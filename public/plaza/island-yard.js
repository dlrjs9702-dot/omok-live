// v1.10.225 마당 꾸미기 (gamecenter-notes docs/yard-20261102.md, assets 70 yard-v1): outside each house on 툇마루섬 its
// owner's yard -- the twelve yard goods (bought on the 백화점 3층's 「마당」 shelf, kept in the 가구 창고) placed on 0.25 m
// steps, turned by quarters. The yard: a box round the house (2.5 m out at first, 4 m and 6 m once made bigger at the
// 관공서, each side only as far as the lot's own flat ground goes) less the house, the 1.4 m way from its door to the
// walk, the walks, water, slopes, the neighbours' side and what grows there (trees, bushes, lamps) -- 총괄 saw it drawn
// for all twelve lots (notes img/yard-225). Lot-local metres as island-home's houses: the lot's front -Z toward its walk.
// Browser and server: the server checks every placing with these same rules.
(function (root, factory) {
  const terrain = typeof module === 'object' && module.exports ? require('./island-terrain.js') : root.IslandTerrain;
  const api = factory(terrain);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IslandYard = api;
}(typeof self !== 'undefined' ? self : this, (T) => {
  const LOTS = (T.HOME_LOTS || []).map((l, i) => ({ id: `lot${i + 1}`, ...l }));
  const lotById = (id) => LOTS.find((l) => l.id === id) || null;
  // shape (its name: island-furniture YARD_GOODS) -> footprint [w, d] (its own x, z before turning), what it blocks (own x, z, r), seats (own x, z)
  const ITEMS = Object.freeze({
    fence_wood: { foot: [1, 0.3], solids: [[-0.4, 0, 0.15], [0, 0, 0.15], [0.4, 0, 0.15]], fence: true },
    fence_stone: { foot: [1, 0.35], solids: [[-0.4, 0, 0.18], [0, 0, 0.18], [0.4, 0, 0.18]], fence: true },
    fence_flower: { foot: [1, 0.3], solids: [[-0.4, 0, 0.15], [0, 0, 0.15], [0.4, 0, 0.15]], fence: true },
    stepping_stones: { foot: [0.75, 2], solids: [] },
    garden_light: { foot: [0.5, 0.5], solids: [[0, 0, 0.15]], glow: true },
    birdhouse: { foot: [0.5, 0.5], solids: [[0, 0, 0.18]] },
    flowerbed: { foot: [1.25, 0.75], solids: [[-0.3, 0, 0.32], [0.3, 0, 0.32]] },
    planter_box: { foot: [1, 0.5], solids: [[-0.22, 0, 0.26], [0.22, 0, 0.26]] },
    mailbox: { foot: [0.5, 0.5], solids: [[0, 0, 0.2]] },
    bench: { foot: [1.25, 0.5], solids: [[-0.35, 0.05, 0.25], [0.35, 0.05, 0.25]], seats: [[-0.3, -0.18], [0.3, -0.18]] },
    lantern_stone: { foot: [0.5, 0.5], solids: [[0, 0, 0.24]], glow: true },
  star_ornament: { foot: [0.75, 0.75], solids: [[0, 0, 0.35]], glow: true }, // (366 마당 별 장식, assets 154: one circle over the base and the arms' small stars)
  /* (1.10.457 게임관 별 10 · 25 · 40, assets 186: the lamp, the arch -- only its two posts block, walked under -- and the tower) */
  starlight_lamp: { foot: [0.5, 0.5], solids: [[0, 0, 0.18]], glow: true }, starlight_arch: { foot: [1.5, 0.5], solids: [[-0.62, 0, 0.12], [0.62, 0, 0.12]], glow: true }, starlight_tower: { foot: [1.0, 1.0], solids: [[0, 0, 0.44]], glow: true },
    arch: { foot: [1.5, 0.5], solids: [[-0.65, 0, 0.12], [0.65, 0, 0.12]] }, // (only its two posts: walked through)
    // v1.10.318 마당 농사 F1 (assets 115 README): the 텃밭, 2.8 × 1.9 m, each of its six cells a 0.45 m round that blocks; how many a
    // yard holds: island-farm bedsFor(level)
    farm_bed: { foot: [2.8, 1.9], solids: [[0.9, -0.45, 0.45], [0, -0.45, 0.45], [-0.9, -0.45, 0.45], [0.9, 0.45, 0.45], [0, 0.45, 0.45], [-0.9, 0.45, 0.45]], farm: true },
    // v1.10.319 111b 새 마당 물건 25 (assets 111 README 「새 마당 물건」: places rounded up to the 0.25 m step, a round a metre;
    // the 조약돌 flat -- walked over like the stepping stones)
    fence_veg_a: { foot: [1.5, 0.5], solids: [[0, 0, 0.142]], fence: true }, fence_veg_b: { foot: [1.25, 0.25], solids: [[0, 0, 0.088]], fence: true },
    gate_stick: { foot: [1, 0.75], solids: [[0, 0, 0.351]] }, gate_plank: { foot: [1.5, 0.75], solids: [[0, 0, 0.262]] }, wooden_pin: { foot: [0.25, 0.25], solids: [[0, 0, 0.099]] },
    fence_lattice: { foot: [2.5, 0.5], solids: [[-0.584, 0, 0.148], [0.584, 0, 0.148]], fence: true }, gate_iron: { foot: [1.25, 0.25], solids: [[0, 0, 0.063]] },
    wall_brick_high: { foot: [1.75, 0.75], solids: [[-0.394, 0, 0.251], [0.394, 0, 0.251]], fence: true },
    watering_can: { foot: [0.25, 0.5], solids: [[0, 0, 0.1]] }, hay_bale: { foot: [1.5, 1], solids: [[0, 0, 0.496]] }, milk_can: { foot: [0.5, 0.5], solids: [[0, 0, 0.151]] },
    ladder: { foot: [1, 0.5], solids: [[0, 0, 0.223]] }, farm_sign: { foot: [2, 0.25], solids: [[-0.484, 0, 0.101], [0.484, 0, 0.101]] }, barrel: { foot: [1, 1], solids: [[0, 0, 0.386]] },
    bucket: { foot: [0.5, 0.5], solids: [[0, 0, 0.199]] }, hand_cart: { foot: [1, 2], solids: [[0, -0.484, 0.498], [0, 0.484, 0.498]] }, water_jar: { foot: [0.5, 0.5], solids: [[0, 0, 0.228]] },
    wooden_box: { foot: [0.5, 0.75], solids: [[0, 0, 0.25]] }, spade: { foot: [0.25, 0.25], solids: [[0, 0, 0.034]] }, log_bench: { foot: [1.5, 0.5], solids: [[0, 0, 0.201]] },
    stall_awning: { foot: [2.75, 1.75], solids: [[-0.86, 0, 0.5], [0, 0, 0.5], [0.86, 0, 0.5]] }, fountain: { foot: [1.75, 2], solids: [[0, -0.45, 0.5], [0, 0.45, 0.5]] },
    greenhouse_small: { foot: [2.75, 4.5], solids: [[0, -1.65, 0.5], [0, -0.55, 0.5], [0, 0.55, 0.5], [0, 1.65, 0.5]] }, pebbles: { foot: [1, 1], solids: [] }, duck: { foot: [0.25, 0.5], solids: [[0, 0, 0.1]] },
    // v1.10.251 기록의 탑 트로피 (assets 98): 1 m square, its base the 0.45 m round that blocks
    ...Object.fromEntries(['mole', 'reaction', 'color', 'numbers', 'beat', 'sky', 'mines', 'sudoku', 'nonogram', 'bridges', 'circuit', 'klondike', 'freecell', 'spider', 'star', 'lights', 'slide', 'blocks', 'apple', 'melon' /* (H1 assets 180) */].map((sym) => [`trophy_${sym}`, { foot: [1, 1], solids: [[0, 0, 0.45]], trophy: true, glow: true }])),
    // 1.10.386 마당 창고 (사용자 결정 19~21·24·32, assets 160 storehouse.json): its four stages, the doors at its -z with a 0.75 m apron in the
    // footprint; two rows of blocking rounds over the body; `door`: where one stands to open it (0.6 m before the doors). One a house, built
    // and grown at the 관공서, never among the yard's counted pieces (STORE.uid)
    storehouse_1: { foot: [2.5, 2.5], solids: [[-0.667, -0.125, 0.507], [0, -0.125, 0.507], [0.667, -0.125, 0.507], [-0.667, 0.625, 0.507], [0, 0.625, 0.507], [0.667, 0.625, 0.507]], door: [0, -1.1], store: 1 },
    storehouse_2: { foot: [3.5, 3], solids: [[-1, -0.25, 0.712], [0, -0.25, 0.712], [1, -0.25, 0.712], [-1, 0.75, 0.712], [0, 0.75, 0.712], [1, 0.75, 0.712]], door: [-0.35, -1.35], store: 2 },
    storehouse_3: { foot: [5, 3], solids: [-1.8, -0.9, 0, 0.9, 1.8].flatMap((x) => [[x, -0.25, 0.678], [x, 0.75, 0.678]]), door: [0, -1.35], store: 3 },
    storehouse_4: { foot: [6.5, 3], solids: [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].flatMap((x) => [[x, -0.25, 0.712], [x, 0.75, 0.712]]), door: [-0.75, -1.35], store: 4, glow: true },
  });
  // 1.10.386 마당 창고: its slots by stage (each up to 99 of a thing), the piece's uid in the yard, its id at a stage
  const STORE = Object.freeze({ uid: 'storehouse', SLOTS: Object.freeze([20, 40, 60, 100]), STAGES: 4, STACK: 99, idOf: (stage) => `yard_storehouse_${stage}__plain`, NAMES: Object.freeze(['작은 나무 창고', '헛간', '큰 헛간', '큰 곳간']) });
  const isStore = (p) => Boolean(p) && p.uid === STORE.uid;
  // where one stands to open it (world) -- its door's spot turned with it -- or null
  const storeDoor = (lot, p) => { const it = ITEMS[shapeOf(p?.id)]; if (!it?.door) return null; const [lx, lz] = turn(p, it.door[0], it.door[1]); return world(lot, lx, lz); };
  // the pieces that count toward the yard's limit (not its storehouse)
  const counted = (items) => (items || []).filter((p) => !isStore(p));
  const SHAPES = Object.freeze(Object.keys(ITEMS));
  const goodId = (shape) => `yard_${shape}__plain`; // (in the 가구 창고 with the furniture: island-furniture's YARD_GOODS)
  const shapeOf = (id) => { const m = /^yard_([a-z0-9_]+?)__(plain|gold|silver|bronze)$/.exec(String(id || '')); /* (386: a storehouse's stage digit) */ return m && ITEMS[m[1]] && (m[2] === 'plain') !== Boolean(ITEMS[m[1]].trophy) ? m[1] : null; }; // (a trophy's: its metal)
  const isYard = (id) => shapeOf(id) !== null;
  const LIMIT = Object.freeze([24, 40, 60]); // pieces a yard holds, by its level (1 at first, 2 and 3 made bigger)
  const LEVELS = LIMIT.length;
  // v1.10.230 울타리 마을 (gamecenter-notes docs/yard-fenced-20261102.md): the yard is inside the lot's fence -- 18 x 16 m at first,
  // 22 x 20 and 26 x 24 made bigger (across x depth, the house in it), its front at the gate 10 m before the house, going back and
  // out from there; a thing goes anywhere inside, clear of the house and the 1.4 m way from the door to the gate
  const FENCE = Object.freeze([[18, 16], [22, 20], [26, 24]]); const GATE_BACK = T.GATE_BACK ?? 10; const POST = 0.3; // (inside the posts)
  // the house models' ground (home-v1 glb bounds, eaves and all) and 0.3 m round: [x0, x1, z0, z1]
  const FOOT = Object.freeze({ 1: [-2.95, 2.95, -3.0, 2.66], 2: [-3.8, 3.8, -4.0, 3.3], 3: [-5.65, 6.0, -6.48, 4.26], 4: [-5.65, 6.0, -6.48, 4.26] });
  const footOf = (stage) => FOOT[stage] || FOOT[2];
  const PATH = 0.7; // half the 1.4 m way from the door to the walk, kept clear
  const STEP = 0.25;

  const world = (lot, lx, lz) => { const c = Math.cos(lot.yaw); const s = Math.sin(lot.yaw); return { x: lot.x + lx * c + lz * s, z: lot.z - lx * s + lz * c }; };
  const local = (lot, x, z) => { const c = Math.cos(lot.yaw); const s = Math.sin(lot.yaw); const dx = x - lot.x; const dz = z - lot.z; return { lx: dx * c - dz * s, lz: dx * s + dz * c }; };
  const inHouse = (stage, lx, lz) => { const f = footOf(stage); return lx > f[0] && lx < f[1] && lz > f[2] && lz < f[3]; };
  const inPath = (stage, lx, lz) => Math.abs(lx) < PATH && lz <= footOf(stage)[2]; // (the door's way to the gate)
  // the fence at a level, lot-local [x0, x1, z0, z1] (its posts' line), and the yard's box inside it
  const fenceOf = (level) => { const [w, d] = FENCE[Math.min(LEVELS, Math.max(1, level)) - 1]; return [-w / 2, w / 2, -GATE_BACK, -GATE_BACK + d]; };
  // the fence itself at a level, lot-local: 1 m wooden pieces (yard.fence_wood) along each side, each side's pieces stretched to
  // fit it -- the front split by the 1.4 m gate -- {x, z, rot, len}; and its solids in the world
  const GATE = 1.4;
  function fencePieces(level) {
    const [x0, x1, z0, z1] = fenceOf(level); const out = [];
    const run = (a, b, at, rot) => { const n = Math.max(1, Math.round(b - a)); const len = (b - a) / n; for (let k = 0; k < n; k += 1) { const m = a + len * (k + 0.5); out.push(rot ? { x: at, z: m, rot: 1, len } : { x: m, z: at, rot: 0, len }); } };
    run(x0, -GATE / 2, z0, 0); run(GATE / 2, x1, z0, 0); run(x0, x1, z1, 0); run(z0, z1, x0, 1); run(z0, z1, x1, 1);
    return out;
  }
  const fenceSolids = (lot, level) => fencePieces(level).flatMap((p) => [-0.4, 0, 0.4].map((o) => { const lx = p.rot ? p.x : p.x + o * p.len; const lz = p.rot ? p.z + o * p.len : p.z; return { ...world(lot, lx, lz), r: 0.15 }; }));
  function boxOf(lot, stage, level) { const [x0, x1, z0, z1] = fenceOf(level); return [x0 + POST, x1 - POST, z0 + POST, z1 - POST]; }
  function usable(lot, stage, level, lx, lz) {
    const b = boxOf(lot, stage, level);
    return lx >= b[0] - 1e-6 && lx <= b[1] + 1e-6 && lz >= b[2] - 1e-6 && lz <= b[3] + 1e-6 && !inHouse(stage, lx, lz) && !inPath(stage, lx, lz);
  }
  // the yard's room in m² (a 0.25 m grid), for the 관공서's 「넓히기」 line
  const areas = new Map();
  function areaOf(lot, stage, level) {
    const key = `${lot.id}:${stage}:${level}`; if (areas.has(key)) return areas.get(key);
    const b = boxOf(lot, stage, level); let n = 0;
    for (let lx = b[0] + STEP / 2; lx < b[1]; lx += STEP) for (let lz = b[2] + STEP / 2; lz < b[3]; lz += STEP) if (usable(lot, stage, level, lx, lz)) n += 1;
    const a = Math.round(n * STEP * STEP); areas.set(key, a); return a;
  }
  // a piece {uid, id, x, z, rot} (lot-local): its footprint box, its blocking circles and seats in the world
  // (v1.10.315 배치 도구 1단계: `rot` in quarter turns, a sixth of one -- 15° -- the finest; a piece turned between the quarters
  // takes the box round its turned footprint)
  function footBox(p) { const it = ITEMS[shapeOf(p.id)]; const a = (Number(p.rot) || 0) * (Math.PI / 2); const c = Math.abs(Math.cos(a)); const s = Math.abs(Math.sin(a)); const w = it.foot[0] * c + it.foot[1] * s; const d = it.foot[0] * s + it.foot[1] * c; return [p.x - w / 2, p.x + w / 2, p.z - d / 2, p.z + d / 2]; }
  const turn = (p, ox, oz) => { const a = (p.rot * Math.PI) / 2; return [p.x + ox * Math.cos(a) + oz * Math.sin(a), p.z - ox * Math.sin(a) + oz * Math.cos(a)]; };
  function solidsOf(lot, p) { const it = ITEMS[shapeOf(p.id)]; return (it?.solids || []).map(([ox, oz, r]) => { const [lx, lz] = turn(p, ox, oz); return { ...world(lot, lx, lz), r }; }); }
  function seatsOf(lot, p) {
    const it = ITEMS[shapeOf(p.id)]; const yaw = lot.yaw + (p.rot * Math.PI) / 2;
    return (it?.seats || []).map(([ox, oz], k) => { const [lx, lz] = turn(p, ox, oz); const w = world(lot, lx, lz); return { id: `yard:${lot.id}:${p.uid}:${k}`, x: Math.round(w.x * 100) / 100, z: Math.round(w.z * 100) / 100, yaw: yaw + Math.PI, name: '앉기' }; });
  }
  // (v1.10.315 「세밀」: a place on the 0.05 m steps, a turn on the 15° ones; the plain arrows keep the 0.25 m and quarters)
  const FINE = 0.05; const onStep = (v) => Math.abs(v / FINE - Math.round(v / FINE)) < 1e-6;
  const onTurn = (r) => Number.isFinite(r) && r >= -1e-9 && r < 4 - 1e-9 && Math.abs(r * 6 - Math.round(r * 6)) < 1e-6;
  const samples = (a, b) => { const out = []; for (let v = a + 0.02; v < b - 0.02; v += STEP) out.push(v); out.push(b - 0.02); return out; }; // (across a footprint, its far edge too)
  // why a piece may not stand there (null: it may) -- in my yard, on the steps, clear of the house and the door's way and
  // the ground's edge. (v1.10.315 사용자 「배치하는 물체들끼리는 겹칠 수 있게」: one piece may stand into another now -- only
  // where one would be shut in or kept from passing: the house, the way from its door to the gate, outside the fence)
  function placeError(p, others, lot, stage, level) {
    const shape = shapeOf(p.id); if (!shape) return '마당 물건이 아니에요.';
    if (![p.x, p.z].every(Number.isFinite) || !onStep(p.x) || !onStep(p.z) || !onTurn(p.rot)) return '자리를 확인해 주세요.';
    const b = footBox(p);
    for (const lx of samples(b[0], b[1])) {
      for (const lz of samples(b[2], b[3])) {
        if (inHouse(stage, lx, lz)) return '집에 너무 붙었어요.';
        if (inPath(stage, lx, lz)) return '현관에서 길까지는 비워 둬요.';
        if (!usable(lot, stage, level, lx, lz)) return '마당 칸 밖이에요.';
      }
    }
    void others; return null;
  }
  // the pieces that no longer fit (a bigger house, say) -- they go back to the 가구 창고
  const misfits = (items, lot, stage, level) => items.filter((p, i) => placeError(p, items.slice(0, i), lot, stage, level));
  const limitOf = (level) => LIMIT[Math.min(LEVELS, Math.max(1, level)) - 1];
  // a lot-local spot snapped to the steps
  const snap = (v, fine = false) => { const s = fine ? FINE : STEP; return Math.round(Math.round(v / s) * s * 100) / 100; };
  // v1.10.232 배치 도구: a held piece aimed at a lot-local point (its step), and the placed piece there -- as the house's
  // (v1.10.315 「세밀」: on the 0.05 m steps -- a drag no longer jumps to the 0.25 m ones)
  const aimAt = (p, lx, lz, fine = false) => ({ ...p, x: snap(Number(lx), fine), z: snap(Number(lz), fine) });
  // a turn: a quarter, or 15° 「세밀」 -- kept on the sixths of a quarter (0 <= rot < 4)
  const turnBy = (rot, fine = false, dir = 1) => { const k = Math.round((Number(rot) || 0) * 6) + (dir < 0 ? -1 : 1) * (fine ? 1 : 6); return ((k % 24) + 24) % 24 / 6; }; /* (465 #17) */
  const pieceAt = (items, lx, lz) => items.find((p) => { if (!ITEMS[shapeOf(p.id)]) return false; const [x0, x1, z0, z1] = footBox(p); return lx >= x0 - 1e-6 && lx <= x1 + 1e-6 && lz >= z0 - 1e-6 && lz <= z1 + 1e-6; }) || null;
  // is this spot (world) in the yard of that lot (its box at that level, a little round it): where 「마당 꾸미기」 shows
  function inYard(lot, stage, level, x, z, pad = 0.5) { const { lx, lz } = local(lot, x, z); const b = boxOf(lot, stage, level); return lx > b[0] - pad && lx < b[1] + pad && lz > b[2] - pad && lz < b[3] + pad && !inHouse(stage, lx, lz); }
  return { STORE, isStore, storeDoor, counted, ITEMS, SHAPES, LIMIT, LEVELS, FENCE, fenceOf, GATE, fencePieces, fenceSolids, FOOT, PATH, STEP, LOTS, lotById, goodId, shapeOf, isYard, world, local, inHouse, inPath, boxOf, usable, areaOf, footBox, solidsOf, seatsOf, placeError, misfits, limitOf, snap, inYard, aimAt, pieceAt, turnBy, FINE, onTurn };
}));
