// 묶음 4 내 집 (gamecenter-notes docs/my-home-20261020.md, 사용자 2026-10-20 「4. 내 집 + 수조까지」): one house an account,
// on 툇마루섬's lots (assets 58 home.house, its door at the model's -Z); inside, an 8 x 8 m room of its own far off the
// island (each lot its own, so two houses never share a room) where the furniture of the 가구 창고 (묶음 2) is placed
// on 0.25 m steps, turned by quarters, the hung things against a wall; the tanks hold fish from the bag. Browser and
// server: the server checks every placing with these same rules.
(function (root, factory) {
  const terrain = typeof module === 'object' && module.exports ? require('./island-terrain.js') : root.IslandTerrain;
  const api = factory(terrain);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IslandHome = api;
}(typeof self !== 'undefined' ? self : this, (T) => {
  // 툇마루섬's twelve lots (dalmaru-island HOME_LOTS); each house faces the walk across the isle
  const ISLE = { x: 0, z: 143.29 };
  const LOTS = Object.freeze((T.HOME_LOTS || []).map((l) => [l.x, l.z])
    .map(([x, z], i) => { const yaw = (T.HOME_LOTS[i].yaw ?? Math.atan2(x - ISLE.x, z - 140.5)); return Object.freeze({ id: `lot${i + 1}`, n: i + 1, x, z, yaw }); })); // (yaw: the house's front, -Z, square to its walk -- 2회차 15, dalmaru-island HOME_LOTS)
  const lotById = (id) => LOTS.find((l) => l.id === id) || null;
  // the house's door: 0.7 m in front of its steps (assets 58 seats kind door: the 오두막 -2.9, the 작은 집 -3.9, the 큰 집
  // -6.2 past its veranda) -- model -Z is the front
  const DOOR = { 1: 3.6, 2: 4.6, 3: 6.9, 4: 6.9 }; // (R8 4단계: the 큰 집's footing and door)
  const doorOf = (lot, stage = 2) => { const d = DOOR[stage] || DOOR[2]; return { x: Math.round((lot.x - Math.sin(lot.yaw) * d) * 100) / 100, z: Math.round((lot.z - Math.cos(lot.yaw) * d) * 100) / 100 }; };
  // v1.10.318 집 손보기: the 「손보기 상자」 by the door -- 1.6 m to its right (lot-local +x, clear of the way to the gate), facing the
  // way the door does; lx/lz lot-local, x/z world
  const upkeepBoxOf = (lot, stage = 2) => { const lx = 1.6; const lz = -(DOOR[stage] || DOOR[2]) + 0.2; const c = Math.cos(lot.yaw); const s = Math.sin(lot.yaw); return { lx, lz, x: Math.round((lot.x + lx * c + lz * s) * 100) / 100, z: Math.round((lot.z - lx * s + lz * c) * 100) / 100, yaw: lot.yaw + Math.PI }; };
  const ROOFS = Object.freeze(['red', 'blue', 'green', 'brown']); // (the free four: the apply card and the old style route; 450's eight are EXT.COLORS.roof)
  // 1.10.450 집 꾸미기 ① 색 (notes docs/home-decor-overhaul-draft-20261120.md §3 · §5, 결정 28 · 29 · 31 · 36 A; assets 162): each house's
  // wall, roof, door and trim from these, each change dyed with things from the bag (×2 for the wall and roof, × home:ext:scale),
  // then 5 minutes' painting (ext.work) before everyone sees it. The models' painted zones are white × shade, so the colour is
  // multiplied in as linear r/255 (assets 162 README §3 -- as the storehouse's roof); `awning` takes the roof's colour.
  const EXT = (() => {
    const list = (rows) => Object.freeze(rows.map(([id, hex, name]) => Object.freeze({ id, hex, name })));
    const COLORS = Object.freeze({
      wall: list([['cream', '#f3e8d2', '크림'], ['white', '#fbf7ee', '흰색'], ['yellow', '#f2dc8e', '노랑'], ['pink', '#f0c9c9', '분홍'], ['sky', '#cfe3f0', '하늘'], ['mint', '#cfe8d8', '민트'], ['gray', '#c9c5bd', '회색'], ['brown', '#c9a27a', '갈색']]),
      roof: list([['red', '#c96a4a', '빨강'], ['blue', '#5a7fae', '파랑'], ['green', '#6f9a5a', '초록'], ['brown', '#8a5f3e', '갈색'], ['charcoal', '#4a4f57', '먹색'], ['orange', '#d98a3d', '주황'], ['mint', '#7fbfa8', '민트'], ['purple', '#8a6fb0', '보라']]),
      door: list([['brown', '#8a5a36', '갈색'], ['red', '#b5463c', '빨강'], ['blue', '#3f6fa0', '파랑'], ['green', '#4f7f52', '초록'], ['white', '#f1ece0', '흰색'], ['charcoal', '#3a3d42', '먹색']]),
      trim: list([['wood', '#a8754a', '나무색'], ['white', '#f4efe4', '흰색'], ['charcoal', '#4a4f57', '먹색'], ['gold', '#d6aa3f', '금빛']]),
    });
    const ZONES = Object.freeze(['wall', 'roof', 'door', 'trim']);
    const ZONE_NAME = Object.freeze({ wall: '외벽', roof: '지붕', door: '문', trim: '창틀' });
    const DEFAULT = Object.freeze({ wall: 'cream', roof: 'red', door: 'brown', trim: 'wood' });
    const FREE = Object.freeze({ wall: ['cream'], roof: [...ROOFS], door: ['brown'], trim: ['wood'] });
    // a colour's dye (the door and trim's amounts; the wall and roof twice): one way, or a second used only when the first falls short
    const DYE = Object.freeze({
      red: [[['berry', 15]]], orange: [[['crop_carrot', 10]], [['crop_pumpkin', 3]]], yellow: [[['crop_corn', 5]], [['seed_flower_yellow', 5]]],
      green: [[['weed', 40]]], mint: [[['ore_jade', 5], ['weed', 10]]], cream: [[['ore_sandstone', 20]]], white: [[['ore_sandstone', 20]]],
      charcoal: [[['ore_coal', 20]]], sky: [[['ore_crystal', 8]]], blue: [[['mushroom_blue', 2]], [['insect_butterfly_blue', 5]]],
      purple: [[['seed_flower_purple', 5], ['berry', 5]]], pink: [[['seed_flower_pink', 5]]], brown: [[['ore_clay', 20]]], gray: [[['ore_granite', 30]]], gold: [[['ore_gold', 5]]],
    });
    const WORK_MS = 5 * 60 * 1000; // (결정 31-1 C: a colour, 5 minutes)
    const has = (zone, id) => COLORS[zone]?.some((c) => c.id === id) || false;
    const colorOf = (zone, id) => COLORS[zone]?.find((c) => c.id === id) || COLORS[zone]?.find((c) => c.id === DEFAULT[zone]);
    // the ways to dye one zone that colour: [] when free; else each way's [[itemId, qty]], qty × 2 for the wall and roof, × scale, rounded up
    const ways = (zone, id, scale = 1) => (FREE[zone]?.includes(id) || !DYE[id] ? [] : DYE[id].map((way) => way.map(([item, q]) => [item, Math.ceil(q * (zone === 'wall' || zone === 'roof' ? 2 : 1) * Math.max(0, Number(scale) || 1))])));
    // what a house shows now: its roof and ext, a finished work's colours over them (`now` the server's clock)
    const lookOf = (home, now = Date.now()) => {
      const base = { ...DEFAULT, ...(home?.ext || {}), roof: home?.roof || DEFAULT.roof }; delete base.work;
      const w = home?.ext?.work; const look = w && now >= w.until ? { ...base, ...w.next } : base;
      return Object.fromEntries(ZONES.map((z) => [z, has(z, look[z]) ? look[z] : DEFAULT[z]]));
    };
    const linear = (hex) => [1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) / 255) * 1000) / 1000);
    // the painted zones' brightness: 1 keeps today's houses' look (assets 162 baked shade × 0.8 -- a cream wall reads grey-brown); 1.25 would undo
    // the 0.8 (결정 124 A: kept at 1 -- MEAN below matches the colour instead)
    const GAIN = 1;
    // (결정 124 A, 사용자 2026-11-30: each painted zone's baked colours divided by their mean -- the chosen colour becomes the zone's mean, its shade and
    // grain kept; the hut's logs too -- the loader's `paintMean`)
    const MEAN = true;
    // the loader's per-material paint for a look (assets 162: wall · roof · awning · trim · door; fixed and glow as they are)
    const paintOf = (look, gain = GAIN) => { const p = {}; for (const z of ZONES) p[z] = linear(colorOf(z, look[z]).hex).map((v) => Math.round(v * gain * 1000) / 1000); p.awning = p.roof; return p; };
    // the paint kit while it is painted (assets 162 README §3 -- by the door, the house's way round), lot-local
    const KIT = Object.freeze({ 1: [2.6, 0, -1.9], 2: [1.55, 0, -2.5], 3: [1.55, 0.3, -3.3], 4: [1.55, 0.3, -3.3] });
    // 1.10.452 집 꾸미기 ② 모양 (notes draft §6, 결정 28 · 29 · 31 · 45 A · 47 A; assets 165): the roof, door and windows' shapes -- the first of each
    // free; the others the owner's once their materials are in the box (§6-4 × home:ext:scale), then chosen freely. Work: a colour 5 min, a door or
    // window 30 min (the step platform), a roof 2 hours (the scaffold, which blocks the way -- 31-3 B); several at once take the biggest
    const SHAPES = Object.freeze({
      roof: list([['gable', '#', '맞배 지붕'], ['hip', '#', '모임지붕'], ['tile', '#', '기와지붕']]),
      door: list([['plank', '#', '나무 판문'], ['glass', '#', '유리 낀 문'], ['arch', '#', '둥근 아치 문'], ['lattice', '#', '격자 문']]),
      win: list([['square', '#', '네모 창'], ['round', '#', '둥근 창'], ['shutter', '#', '덧문 달린 창']]),
    });
    const PARTS = Object.freeze(['roof', 'door', 'win']);
    const PART_NAME = Object.freeze({ roof: '지붕 모양', door: '문', win: '창' });
    const SHAPE_DEFAULT = Object.freeze({ roof: 'gable', door: 'plank', win: 'square' });
    // 1.10.453 집 꾸미기 ③ (draft §7, 결정 48 A; assets 165 HANDOFF §8): add-ons in each stage's places -- 오두막 지붕 위 · 창 아래, 작은 집 + 현관 위,
    // 큰 집 + 문 옆, 2층 큰 집 + 처마 -- one a place (on all of that place's spots: both chimneys, every front flower box), and the wall's material
    // (not the hut's: its logs). Each the owner's once its materials are in the box; hung or taken off 30 minutes, a wall 2 hours
    const SLOT_NAME = Object.freeze({ roof: '지붕 위', sill: '창 아래', porch: '현관 위', doorside: '문 옆', eave: '처마' });
    const SLOTS = Object.freeze({ 1: Object.freeze(['roof', 'sill']), 2: Object.freeze(['roof', 'sill', 'porch']), 3: Object.freeze(['roof', 'sill', 'porch', 'doorside']), 4: Object.freeze(['roof', 'sill', 'porch', 'doorside', 'eave']) });
    const ADDONS = Object.freeze([['canopy_wood', 'porch', '나무 차양'], ['canopy_tile', 'porch', '기와 차양'], ['canopy_tent', 'porch', '바닷가 천막'], ['chimney_brick', 'roof', '벽돌 굴뚝'], ['chimney_stone', 'roof', '돌 굴뚝'], ['weathervane_fish', 'roof', '물고기 풍향계'],
      ['sill_flowers', 'sill', '꽃 화단'], ['sill_vegetables', 'sill', '채소 화단'], ['sill_mushrooms', 'sill', '버섯 화단'], ['butterfly_garden', 'sill', '나비 정원'], ['lamp_firefly', 'doorside', '반딧불이 등'], ['lamp_star', 'doorside', '별빛 등'], ['lamp_mushroom', 'doorside', '발광 버섯 등'],
      ['nameplate_gem', 'doorside', '보석 문패'], ['eave_gold', 'eave', '금빛 처마'], ['eave_jade', 'eave', '옥 풍경']].map(([id, slot, name]) => Object.freeze({ id, slot, name })));
    const WALLS = Object.freeze(['plaster', 'plank', 'brick', 'stone']);
    const WALL_NAME = Object.freeze({ plaster: '회벽', plank: '나무 판자', brick: '벽돌', stone: '돌' });
    const RECIPES = Object.freeze({
      'mat:plank': [['branch', 60], ['twig', 40], ['ore_iron', 20]], 'mat:brick': [['ore_clay', 300], ['ore_coal', 60]], 'mat:stone': [['ore_granite', 400], ['ore_sandstone', 150], ['stone', 30]],
      'add:canopy_wood': [['branch', 30], ['ore_iron', 15]], 'add:canopy_tile': [['ore_clay', 80], ['ore_coal', 20], ['branch', 20]], 'add:canopy_tent': [['weed', 60], ['fish_squid', 3], ['fish_blue_crab', 3]],
      'add:chimney_brick': [['ore_clay', 120], ['ore_coal', 60]], 'add:chimney_stone': [['ore_granite', 150], ['stone', 20]], 'add:weathervane_fish': [['ore_iron', 30], ['ore_copper', 20], ['fish_red_seabream', 1]],
      'add:sill_flowers': [...['red', 'yellow', 'white', 'pink', 'purple'].map((c) => [`seed_flower_${c}`, 2]), ['ore_clay', 20], ['compost', 2]], 'add:sill_vegetables': [['crop_carrot', 6], ['crop_tomato', 4], ['crop_cabbage', 2], ['ore_clay', 20]],
      'add:sill_mushrooms': [['mushroom', 10], ['mushroom_blue', 2], ['twig', 20]], 'add:butterfly_garden': [['insect_butterfly_swallowtail', 3], ['insect_butterfly_blue', 3], ['insect_honeybee', 3]],
      'add:lamp_firefly': [['insect_firefly', 5], ['ore_crystal', 10], ['ore_copper', 10]], 'add:lamp_star': [['star_fragment', 5], ['ore_crystal', 10]], 'add:lamp_mushroom': [['mushroom_glow', 3], ['ore_crystal', 10]],
      'add:nameplate_gem': [['gem_moonstone', 2], ['ore_silver', 20]], 'add:eave_gold': [['ore_gold', 20], ['ore_copper', 20]], 'add:eave_jade': [['ore_jade', 20], ['ore_tin', 10], ['twig', 10]],
      'roof:hip': [['branch', 80], ['ore_iron', 40], ['ore_clay', 100]], 'roof:tile': [['ore_clay', 500], ['ore_coal', 100], ['ore_obsidian', 10]],
      'door:glass': [['ore_crystal', 20], ['branch', 20], ['ore_iron', 10]], 'door:arch': [['ore_sandstone', 80], ['ore_copper', 30], ['branch', 20]], 'door:lattice': [['branch', 40], ['twig', 40], ['ore_jade', 10]],
      'win:round': [['ore_crystal', 40], ['ore_tin', 30]], 'win:shutter': [['ore_crystal', 30], ['branch', 40], ['ore_copper', 20]],
    });
    const recipe = (target, scale = 1) => (RECIPES[target] || []).map(([id, q]) => [id, Math.ceil(q * Math.max(0, Number(scale) || 1))]);
    const shapeHas = (part, id) => SHAPES[part]?.some((s) => s.id === id) || false;
    const shapeName = (part, id) => SHAPES[part]?.find((s) => s.id === id)?.name || '';
    const WORK = Object.freeze({ small: 5 * 60 * 1000, medium: 30 * 60 * 1000, big: 2 * 60 * 60 * 1000 });
    // the work a change makes: the roof's shape the big one, a door's or windows' the medium, colours the small
    const workOf = (next) => (next?.shape?.roof || next?.mat ? 'big' : next?.shape?.door || next?.shape?.win || next?.add ? 'medium' : 'small');
    // the shapes a house shows now (its finished work's over them)
    const shapeOf = (home, now = Date.now()) => { const w = home?.ext?.work; const s = { ...SHAPE_DEFAULT, ...(home?.ext?.shape || {}), ...(w && now >= w.until ? w.next?.shape || {} : {}) }; return Object.fromEntries(PARTS.map((p) => [p, shapeHas(p, s[p]) ? s[p] : SHAPE_DEFAULT[p]])); };
    // (453) an add-on by id; a box target's name (a shape, an add-on, a wall)
    const addon = (id) => ADDONS.find((a) => a.id === id) || null;
    const targetName = (target) => { const [k, id] = String(target).split(':'); return k === 'add' ? addon(id)?.name || '' : k === 'mat' ? WALL_NAME[id] || '' : shapeName(k, id); };
    // the add-ons hung, { place: id } -- its finished work's over them (a null takes one off); `stage` (n) keeps only its places (a house grown keeps its own)
    const addOf = (home, stage = null, now = Date.now()) => { const w = home?.ext?.work; const a = { ...(home?.ext?.add || {}), ...(w && now >= w.until ? w.next?.add || {} : {}) }; return Object.fromEntries(Object.entries(a).filter(([slot, id]) => addon(id)?.slot === slot && (stage == null || SLOTS[stage]?.includes(slot)))); };
    // the wall's material ('plaster' none); the hut's always its logs
    const matOf = (home, stage = null, now = Date.now()) => { const w = home?.ext?.work; const m = (w && now >= w.until && w.next?.mat) || home?.ext?.mat; return stage !== 1 && WALLS.includes(m) ? m : 'plaster'; };
    return Object.freeze({ COLORS, ZONES, ZONE_NAME, DEFAULT, FREE, DYE, WORK_MS, KIT, GAIN, MEAN, SHAPES, PARTS, PART_NAME, SHAPE_DEFAULT, RECIPES, WORK, recipe, shapeHas, shapeName, workOf, shapeOf, has, colorOf, ways, lookOf, linear, paintOf,
      SLOT_NAME, SLOTS, ADDONS, WALLS, WALL_NAME, addon, targetName, addOf, matOf });
  })();
  // the 「집 꾸미기」 spot: 1.6 m left of the door (lot-local -x), the upkeep box's twin across it
  const decorOf = (lot, stage = 2) => { const lx = -1.6; const lz = -(DOOR[stage] || DOOR[2]) + 0.2; const c = Math.cos(lot.yaw); const s = Math.sin(lot.yaw); return { lx, lz, x: Math.round((lot.x + lx * c + lz * s) * 100) / 100, z: Math.round((lot.z - lx * s + lz * c) * 100) / 100, yaw: lot.yaw + Math.PI }; };
  const FLOORS = Object.freeze(['boards__oak', 'boards__walnut', 'boards__birch', 'tiles__mint', 'tiles__pink']);
  const WALLS = Object.freeze(['cream', 'mint', 'pink', 'sky']);
  const VISITS = Object.freeze(['anyone', 'friends', 'none']); // (사용자 2026-10-20: 아무나 / 친구만 / 안 받음, 아무나 first)
  // the room: 8 x 8 m (assets 58 home.room), its low wall and doorway at local -Z (toward the camera), turned half
  // round in the world like the 백화점's floors; each lot's room 200 m from the next
  const ROOM = Object.freeze({ w: 12, d: 12, y: 0.4, half: 5.85 }); // (the 작은 집's; each stage its own -- STAGES)
  // (R8 2층: a house's upper floor is a room of its own, 90 m behind its 1층 -- a lot marked `upper` stands for it, so
  // every rule here takes it as it takes a lot)
  const roomOf = (lot) => ({ x: 300 + lot.n * 200, z: lot.upper ? -420 : -330, y: ROOM.y });
  const upperLot = (lot) => (lot ? Object.freeze({ ...lot, upper: true }) : null);
  const world = (lot, lx, lz) => { const r = roomOf(lot); return { x: Math.round((r.x - lx) * 100) / 100, z: Math.round((r.z - lz) * 100) / 100 }; };
  const local = (lot, x, z) => { const r = roomOf(lot); return { lx: r.x - x, lz: r.z - z }; };
  // 묶음 4-2 집 단계 (docs/my-home-20261020.md 「단계」·「실내 크기 다시」, 사용자 「첫 주택은 오두막에서 진화해 나가는 걸로」·「좀
  // 작은데 1단계부터 다시」): every house starts as a 오두막 (its room 9 x 9 m, 25 pieces, 10 fish), is made a 작은 집 at the
  // 관공서 (12 x 12, 45, 20) and then a 큰 집 (16 x 13, 70, 30; walls 3.4 m, a half wall with an arch on its right third and
  // a window seat) -- each the same room's middle, so the pieces stay where they stood; a house without a stage
  // (v1.10.112) is a 작은 집. hx, hz: the inside of the walls (assets 58: the wallpaper 0.05 m in, the walls 0.15)
  const STAGES = Object.freeze({
    1: Object.freeze({ n: 1, w: 9, d: 9, hx: 4.35, hz: 4.35, pieces: 25, fish: 10, house: 'hut', room: 'hut_room', tile: '_s1', name: '오두막', fixed: [], seats: [] }),
    2: Object.freeze({ n: 2, w: 12, d: 12, hx: 5.85, hz: 5.85, pieces: 45, fish: 20, house: 'house', room: 'room', tile: '', name: '작은 집', fixed: [], seats: [] }),
    3: Object.freeze({ n: 3, w: 16, d: 13, hx: 7.85, hz: 6.35, pieces: 70, fish: 30, house: 'manor', room: 'manor_room', tile: '_s3', name: '큰 집',
      // (home.manor_room: the half wall at x 2.67 with its arch |z| < 1.4 and two posts, the window seat on the back wall)
      fixed: [{ x0: 2.55, x1: 2.79, z0: 1.25, z1: 6.5 }, { x0: 2.55, x1: 2.79, z0: -6.5, z1: -1.25 } /* (문제 기록 1103 2: drawn out to the front wall) */, { x0: -4.0, x1: -1.2, z0: 5.9, z1: 6.5 }],
      seats: [{ x: -2.6, z: 6.05 }] }),
    // R8 4단계 큰 집 2층 (assets 58 2026-10-25, docs/my-home-20261020.md): the 큰 집's 1층 with the stairs up at its front left
    // (home.stairs_in at STAIRS, its foot by the front wall), and the 2층 (`upper`, a room of its own: home.upper_room, the
    // same 16 x 13, walls 3.0 m, the stair hole front left, a window seat at the back, the balcony door in the middle front)
    4: Object.freeze({ n: 4, w: 16, d: 13, hx: 7.85, hz: 6.35, pieces: 70, fish: 40, house: 'manor2', room: 'manor_room', tile: '_s3', name: '2층 큰 집',
      fixed: [{ x0: 2.55, x1: 2.79, z0: 1.25, z1: 6.5 }, { x0: 2.55, x1: 2.79, z0: -6.5, z1: -1.25 }, { x0: -4.0, x1: -1.2, z0: 5.9, z1: 6.5 }, { x0: -7.85, x1: -6.55, z0: -5.7, z1: -0.9 }], // (+ the stairs)
      seats: [{ x: -2.6, z: 6.05 }] }),
    upper: Object.freeze({ n: 4, upper: true, w: 16, d: 13, hx: 7.85, hz: 6.35, pieces: 50, fish: 40, house: 'manor2', room: 'upper_room', tile: '_s4', name: '2층',
      fixed: [{ x0: -8, x1: -6, z0: -6.5, z1: -1.5 }], seats: [{ x: 0, z: 6.08 }], entry: [-7, -0.95] }), // (the hole; one comes up behind it)
  });
  const TOP_STAGE = 4;
  // the stairs (room-local): home.stairs_in's middle (its seat stairs_up 2.7 m before it, at its foot), and where the 2층's
  // way down is (home.upper_room seat stairs_down, in the hole) -- one goes up or down standing within REACH of them
  const STAIRS = Object.freeze({ x: -7.3, z: -3.3, foot: { x: -7.3, z: -6.0 }, down: { x: -7, z: -2.1 }, reach: 1.8 });
  const stageOf = (n) => STAGES[n] || STAGES[2];
  const inRoom = (lot, x, z, pad = 0, stage = 2) => { const { lx, lz } = local(lot, x, z); const st = stageOf(stage); return Math.abs(lx) <= st.w / 2 + pad && Math.abs(lz) <= st.d / 2 + pad; };
  const entryOf = (stage = 2) => stageOf(stage).entry || [0, Math.round((-stageOf(stage).hz + 0.75) * 100) / 100]; // where one stands coming in (the doorway behind; the 2층: by the stairs)
  // a house as seen on one floor: the 2층 its own stage and the pieces on it (`floor: 2`), the 1층 the rest
  const onFloor = (p, floor) => (floor === 2 ? p.floor === 2 : p.floor !== 2);
  const floorView = (home, floor) => (floor === 2 && home ? { ...home, stage: 'upper', pieces: home.pieces.filter((p) => onFloor(p, 2)) } : home && { ...home, pieces: home.pieces.filter((p) => onFloor(p, 1)) });
  const doorwayOf = (stage = 2) => { const h = stageOf(stage).d / 2; return { x0: -0.8, x1: 0.8, z0: -h, z1: -h + 1.4 }; }; // kept clear (the way out)
  const ENTRY = Object.freeze(entryOf(2)); const DOORWAY = Object.freeze(doorwayOf(2));
  const MAX_PIECES = STAGES[TOP_STAGE].pieces + STAGES.upper.pieces; const MAX_FISH = STAGES[TOP_STAGE].fish; // (R8: both floors)
  // what each furniture shape takes (assets 57 manifest: width x, depth z, height), and which ones hang on a wall
  const SIZE = { aquarium_big: [2.4, 0.82, 1.82], aquarium_pillar: [1.9, 1.9, 2.65], aquarium_wall: [4.2, 1.46, 2.85], armchair: [0.9, 0.85, 0.88], bed: [1.16, 2.12, 0.95], bookshelf: [1.04, 0.37, 1.85], bunk_bed: [1.04, 1.9, 1.6], cheongsa_lantern: [0.52, 0.26, 1.32], coffee_table: [1.1, 0.6, 0.54], counter: [1.64, 0.66, 1.11], cupboard: [1.04, 0.49, 1.71], curtain_window: [1.41, 0.17, 1.29], desk: [1.2, 0.63, 0.85], dining_chair: [0.46, 0.46, 0.98], dining_table: [1.4, 0.85, 1.08], dresser: [1, 0.49, 0.85], fence_piece: [1.93, 0.13, 0.94], fish_bowl: [0.48, 0.48, 1.21], fish_tank: [0.92, 0.42, 1.01], floor_cushion: [0.59, 0.6, 0.11], floor_lamp: [0.52, 0.52, 1.71], folding_screen: [1.79, 0.18, 1.4], fridge: [0.7, 0.7, 1.75], garden_bench: [1.6, 0.53, 0.93], hanger_rack: [1.25, 0.45, 1.5], insect_case: [0.6, 0.34, 0.7], mini_lighthouse: [0.36, 0.36, 0.81], mirror_stand: [0.55, 0.3, 1.6], moon_lamp: [0.34, 0.32, 0.62], nightstand: [0.45, 0.44, 0.84], onggi: [0.6, 0.6, 0.79], parasol_table: [2.1, 2.1, 2.25], piano: [1.4, 0.74, 1.23], picture_frame: [0.7, 0.07, 0.55], plant_pot: [0.64, 0.61, 1.14], planter_box: [1.2, 0.45, 0.71], radio: [0.43, 0.2, 0.52], rug_round: [1.9, 1.9, 0.03], shell_lamp: [0.58, 0.28, 0.58], soban: [0.8, 0.8, 0.37], sofa: [1.9, 0.85, 0.84], stool: [0.36, 0.36, 0.52], tall_clock: [0.52, 0.35, 1.9], toy_box: [0.74, 0.49, 0.65], tv_stand: [1.3, 0.43, 1.16], wall_clock: [0.44, 0.07, 0.44], wall_shelf: [0.9, 0.24, 0.36], wardrobe: [1.26, 0.64, 2.06],
    // E1 계절 행사 (assets 72): the festival stall's goods and the contests' trophies
    trophy_fish: [0.44, 0.32, 0.55], trophy_bug: [0.44, 0.32, 0.55], harvest_basket: [0.7, 0.72, 0.73], choseung_lantern: [0.28, 0.28, 0.48], straw_sheaf: [0.47, 0.49, 1.09], corn_string: [0.54, 0.14, 0.57], persimmon_string: [0.9, 0.08, 0.94], feast_table: [1.1, 1.1, 0.5],
    // X1 크리스마스 (assets 76 README): the fireplace's back 0.25 behind its origin (against a wall), the stocking rack hung
    xmas_tree_small: [0.88, 0.9, 1.6], xmas_fireplace: [1.45, 0.65, 1.22], xmas_snow_globe: [0.29, 0.3, 0.36], xmas_stocking: [0.63, 0.08, 0.5], xmas_gingerbread_house: [0.5, 0.5, 0.37],
  xmas_check_sofa: [1.9, 0.84, 0.81], xmas_gift_pile: [0.865, 0.596, 0.791], xmas_rocking_reindeer: [0.413, 0.976, 1.128], xmas_snowman_lamp: [0.3, 0.321, 0.575], xmas_gingerbread_shelf: [1.106, 0.438, 1.865], xmas_rug_snowflake: [1.9, 1.9, 0.024], seollal_bok_pouch: [0.3, 0.3, 0.36], seollal_hanbok_rack: [1.0, 0.4, 1.54], seollal_tteokguk_table: [0.7, 0.49, 0.39], seollal_kite_deco: [0.77, 0.22, 1.13] /* (설날 230 A, assets 191) */, star_lamp: [0.3, 0.3, 0.513], star_mobile: [0.731, 0.727, 1.779], star_rug: [2, 1.4, 0.04] }; /* (366 별 가구, assets 154 islandHome) */ // (1.10.338 assets 149)
  const HUNG = new Set(['picture_frame', 'wall_clock', 'curtain_window', 'wall_shelf', 'corn_string', 'persimmon_string', 'xmas_stocking']); // (their backs on a wall, at the height made)
  const FLAT = new Set(['rug_round', 'xmas_rug_snowflake', 'star_rug']); // (under the rest)
  // 207 집 꾸미기 (gamecenter-notes docs/home-tabletop-20261029.md 1): a small thing whose footprint is all inside one of these
  // stands on its top -- the height its model's top really is (rays down over its middle, 2 cm: not the size's height, a
  // vase or a lip stands above some); the nightstand (its lamp), toy box (toys), TV stand (the TV) and feast table (dishes)
  // have no clear top. Moved on a top by 0.05 m
  const SMALL = new Set(['insect_case', 'radio', 'moon_lamp', 'shell_lamp', 'mini_lighthouse', 'choseung_lantern', 'trophy_fish', 'trophy_bug', 'xmas_snow_globe', 'xmas_gingerbread_house', 'star_lamp']);
  const TOPS = { desk: 0.765, dresser: 0.85, coffee_table: 0.45, dining_table: 0.78, counter: 0.89, soban: 0.34 };
  const TOP_SIZE = { insect_case: [0.36, 0.24] }; // (V1, assets 86: on a top the 곤충 상자 is the small tabletop one -- its own footprint there)
  // where one sits (assets 57 manifest seats, model local: x, height, z) -- 'lie' and 'floor' sit too for now
  const SEATS = { window_seat: [[0, 0.5, 0]], armchair: [[0, 0.46, -0.12]], dining_chair: [[0, 0.53, -0.02]], floor_cushion: [[0, 0.1, 0]], garden_bench: [[-0.4, 0.47, 0], [0.4, 0.47, 0]], sofa: [[-0.56, 0.46, -0.12], [0.56, 0.46, -0.12]] /* (6회차 4 「같이 앉으면 머리가 뚫려」: 0.9 m apart the two big heads met -- 1.12, still on its cushions) */, stool: [[0, 0.51, 0]], bed: [[0, 0.55, 0]], bunk_bed: [[0, 0.5, 0]], xmas_check_sofa: [[-0.56, 0.46, -0.12], [0.56, 0.46, -0.12]], xmas_rocking_reindeer: [[0, 0.65, 0.05]] /* (1.10.338 assets 149) */ }; // (3회차 3: the beds' heights as their models' mattresses)
  // the tanks (assets 57 manifest swim): where fish swim (model local), how many, the biggest size they take, how small fish show
  const TANKS = {
    fish_bowl: { min: [-0.1, 0.88, -0.1], max: [0.1, 1.08, 0.1], slots: 1, biggest: 'small', fishScale: 0.5 },
    fish_tank: { min: [-0.36, 0.66, -0.12], max: [0.36, 0.9, 0.12], slots: 3, biggest: 'small', fishScale: 0.6 },
    aquarium_big: { min: [-1.05, 0.85, -0.28], max: [1.05, 1.6, 0.28], slots: 8, biggest: 'medium', fishScale: 0.85 },
    aquarium_pillar: { min: [-0.6, 0.6, -0.6], max: [0.6, 2.25, 0.6], slots: 8, biggest: 'medium', fishScale: 0.85, cylinder: true },
    aquarium_wall: { min: [-1.75, 0.45, -0.4], max: [1.75, 2.2, 0.4], slots: 12, biggest: 'large', fishScale: 1 },
    insect_case: { min: [-0.12, 0.3, -0.05], max: [0.12, 0.5, 0.05], slots: 1, insects: true }, // (곤충 상자: one insect, sitting)
    insect_case_desk: { min: [-0.04, 0.12, -0.005], max: [0.04, 0.15, 0.005], slots: 1, insects: true }, // (assets 86: the tabletop one's perch -- drawn on a top, the same piece)
  };
  // the twelve insects (lib/island-insects.js, bag items insect_<id>)
  /* (383 Codex 371~380 #13: every insect of the 도감 -- the bag's insect_<id> are exactly lib/island-insects.js SPECIES (26 now, 별마루섬's 왕사슴벌레
     and 긴꼬리산누에나방 too); a list here had stopped at the first twelve) */
  const INSECTS = Object.freeze({ has: (id) => /^insect_[a-z]+(?:_[a-z]+)*$/.test(String(id)) }); /* (no furniture: insect_case__oak's double _ is not a kind) */
  const FISH_SIZE = { fish_anchovy: 'small', fish_crucian_carp: 'small', fish_gizzard_shad: 'small', fish_goby: 'small', fish_mackerel: 'small', fish_pale_chub: 'small', fish_smelt: 'small', fish_sweetfish: 'small', fish_pufferfish: 'small',
    fish_carp: 'medium', fish_catfish: 'medium', fish_cutlassfish: 'medium', fish_eel: 'medium', fish_flatfish: 'medium', fish_mandarin_fish: 'medium', fish_mullet: 'medium', fish_octopus: 'medium', fish_rockfish: 'medium', fish_sea_bass: 'medium', fish_stingray: 'medium', fish_giant_tuna: 'large',
    // 364 (user 「수조에 대형 물고기 안들어가나지금?」): the other 29 of the fifty by their biggest size (lib/island-fishing SIZES):
    // up to 30 cm small, up to 80 medium, more large (test/home-tank-fish.test.js keeps every species here)
    fish_horse_mackerel: 'small', fish_filefish: 'small', fish_blue_crab: 'small', fish_seahorse: 'small', fish_crayfish: 'small', fish_medaka: 'small', fish_bagrid_catfish: 'small', fish_minnow: 'small', fish_bitterling: 'small', fish_bluegill: 'small', fish_aucha_perch: 'small',
    fish_red_seabream: 'medium', fish_cod: 'medium', fish_squid: 'medium', fish_masu_salmon: 'medium', fish_barbel_steed: 'medium', fish_bass: 'medium', fish_rainbow_trout: 'medium',
    fish_yellowtail: 'large', fish_snakehead: 'large', fish_salmon: 'large', fish_golden_carp: 'large', fish_sturgeon: 'large', fish_dotdom: 'large', fish_giant_squid: 'large', fish_sunfish: 'large', fish_giant_octopus: 'large', fish_king_catfish: 'large', fish_taimen: 'large',
    fish_lenok: 'medium', fish_kumgang_minnow: 'small', fish_striped_beakperch: 'medium' /* (1.10.378 별마루섬's three: 70 / 12 / 55 cm) */ };
  const BOTTOM = new Set(['fish_octopus', 'fish_stingray', 'fish_flatfish', 'fish_blue_crab', 'fish_crayfish']); // (they keep to the sand; 364: the crab and the crayfish)
  const SIZE_RANK = { small: 1, medium: 2, large: 3 };
  // v1.10.227 (사용자 2026-11-02 「대신 여러마리 못넣게 참치가 자리를 많이차지하는걸로」): the giant tuna takes six of a tank's
  // places -- in the big and pillar tanks too now (one, and two others), the wall tank two (one with more already keeps them)
  const FISH_ROOM = { fish_giant_tuna: 6, fish_sturgeon: 6, fish_dotdom: 6, fish_giant_squid: 6, fish_sunfish: 6, fish_giant_octopus: 6, fish_king_catfish: 6, fish_taimen: 6 }; // (364: every one of 150 cm and more, as the tuna)
  const fishRoom = (id) => FISH_ROOM[id] || 1;
  const tankUsed = (fishes = []) => fishes.reduce((n, f) => n + fishRoom(f.itemId), 0);
  const fits = (tankShape, id) => { const t = TANKS[tankShape]; return Boolean(t && (t.insects ? INSECTS.has(id) : FISH_SIZE[id] && (SIZE_RANK[FISH_SIZE[id]] <= SIZE_RANK[t.biggest] || (FISH_ROOM[id] && t.biggest === 'medium')))); };
  const tankRoom = (tankShape, fishes, id) => { const t = TANKS[tankShape]; return Boolean(t) && tankUsed(fishes) + fishRoom(id) <= t.slots; };
  // 368 민물·바다 수조 (notes fish-keepnet-20261109.md 끝, 사용자 2026-11-19 1A 2A): the first fish sets a tank's water, then only fish of that
  // water go in; an emptied tank is free again. A tank already holding both (before this) is 「섞임」 -- its fish stay, taken out but
  // none put in. Which water: lib/island-fishing WATER_OF (the dex's) -- these 25 fresh, the rest sea (test/home-tank-water.test.js)
  const FRESH_FISH = new Set(['crucian_carp', 'pale_chub', 'smelt', 'sweetfish', 'carp', 'catfish', 'eel', 'mandarin_fish', 'crayfish', 'medaka', 'bagrid_catfish', 'minnow', 'bitterling', 'bluegill', 'aucha_perch', 'masu_salmon', 'barbel_steed', 'bass', 'rainbow_trout', 'snakehead', 'salmon', 'golden_carp', 'sturgeon', 'king_catfish', 'taimen', 'lenok', 'kumgang_minnow' /* (378: 별마루섬's creek) */].map((s) => `fish_${s}`));
  const waterOf = (id) => (FISH_SIZE[id] ? (FRESH_FISH.has(id) ? 'fresh' : 'sea') : null);
  const tankWater = (fishes = []) => { const w = new Set(fishes.map((f) => waterOf(f.itemId)).filter(Boolean)); return w.size > 1 ? 'mixed' : w.size ? [...w][0] : null; }; // null: empty (or insects) -- today's look
  const waterFits = (fishes, id) => { const w = tankWater(fishes); return !w || (w !== 'mixed' && w === waterOf(id)); };
  const WATER_WORD = Object.freeze({ fresh: '민물', sea: '바다' });
  const shapeOf = (goodId) => String(goodId || '').split('__')[0];
  // a placed piece's floor box (room-local): its footprint turned by rot quarters about (x, z)
  // (v1.10.315 배치 도구 1단계: `rot` in quarter turns, a sixth of one -- 15° -- the finest; turned between the quarters, the box
  // round its turned footprint)
  const turnedSize = (s, rot) => { const a = (Number(rot) || 0) * (Math.PI / 2); const c = Math.abs(Math.cos(a)); const n = Math.abs(Math.sin(a)); return [s[0] * c + s[1] * n, s[0] * n + s[1] * c]; };
  function boxOf(p) {
    const s = SIZE[shapeOf(p.id)]; if (!s) return null;
    const [w, d] = turnedSize(s, p.rot);
    return { x0: p.x - w / 2, x1: p.x + w / 2, z0: p.z - d / 2, z1: p.z + d / 2 };
  }
  const overlap = (a, b) => a.x0 < b.x1 - 1e-6 && b.x0 < a.x1 - 1e-6 && a.z0 < b.z1 - 1e-6 && b.z0 < a.z1 - 1e-6;
  const within = (a, b) => a.x0 >= b.x0 - 1e-6 && a.x1 <= b.x1 + 1e-6 && a.z0 >= b.z0 - 1e-6 && a.z1 <= b.z1 + 1e-6;
  // the piece a small thing stands on (null: the floor), and what stands on a piece -- by place alone, nothing saved for it
  const topBox = (p) => { const t = TOP_SIZE[shapeOf(p.id)]; if (!t) return boxOf(p); const [w, d] = turnedSize(t, p.rot); return { x0: p.x - w / 2, x1: p.x + w / 2, z0: p.z - d / 2, z1: p.z + d / 2 }; };
  const supportOf = (p, others = []) => { const b = SMALL.has(shapeOf(p.id)) && topBox(p); return (b && others.find((o) => o.uid !== p.uid && TOPS[shapeOf(o.id)] && within(b, boxOf(o)))) || null; };
  const liftOf = (p, others = []) => { const t = supportOf(p, others); return t ? TOPS[shapeOf(t.id)] : 0; };
  const heldOn = (t, pieces = []) => (TOPS[shapeOf(t.id)] ? pieces.filter((o) => o.uid !== t.uid && SMALL.has(shapeOf(o.id)) && within(topBox(o), boxOf(t))) : []);
  // the back of a piece (its +Z, as made) points to: rot 0 -> +z (the back wall), 1 -> -x... (a quarter turn each)
  const backDir = (rot) => [[0, 1], [1, 0], [0, -1], [-1, 0]][((rot % 4) + 4) % 4];
  // -> null when it may stand there, else why not (Korean, for the page)
  // (문제 기록 3회차 6 「벽면에 딱 안 붙어」: a piece stands on the 0.25 m steps or with an edge right against a wall -- the
  // walls are not on the steps, so a step short of one left a gap of up to 0.24 m)
  // (v1.10.315 「세밀」: a place on the 0.05 m steps everywhere -- the plain arrows keep their 0.25 m -- or flush on a wall; a
  // turn on the 15° steps, a hung piece still square to its wall)
  const FINE = 0.05; const onStep = (v) => Math.abs(v / FINE - Math.round(v / FINE)) < 1e-6;
  const onTurn = (r) => Number.isFinite(r) && r >= -1e-9 && r < 4 - 1e-9 && Math.abs(r * 6 - Math.round(r * 6)) < 1e-6;
  const flushOn = (v, half, H) => Math.abs(Math.abs(v) + half - H) < 1e-6;
  function placeError(p, others = [], stage = 2, { free = false } = {}) { // free: a held piece on its way (any place, not only the steps)
    const shape = shapeOf(p.id); if (!SIZE[shape]) return '놓을 수 없는 가구예요.';
    if (!onTurn(p.rot) || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return '자리를 확인해 주세요.';
    if (HUNG.has(shape) && !Number.isInteger(Math.round(p.rot * 1e6) / 1e6)) return '벽에 거는 가구는 벽과 나란히 걸어요.';
    const b = boxOf(p); const st = stageOf(stage); const HX = st.hx; const HZ = st.hz;
    const top = supportOf(p, others); // (207: on a desk -- any 0.05 m place on it; v1.10.315 사용자 「겹칠 수 있게」: into the other things on it too)
    if (top) return !free && !(onStep(p.x) && onStep(p.z)) ? '자리를 확인해 주세요.' : null;
    if (!free && !((onStep(p.x) || flushOn(p.x, (b.x1 - b.x0) / 2, HX)) && (onStep(p.z) || flushOn(p.z, (b.z1 - b.z0) / 2, HZ)))) return '자리를 확인해 주세요.';
    if (b.x0 < -HX - 1e-6 || b.x1 > HX + 1e-6 || b.z0 < -HZ - 1e-6 || b.z1 > HZ + 1e-6) return '방 밖으로 나가요.';
    if (st.fixed.some((w) => overlap(b, w))) return '방의 벽이나 창가 의자와 겹쳐요.';
    if (HUNG.has(shape)) { // its back against the back or a side wall (the low front wall holds nothing)
      const [bx, bz] = backDir(p.rot); const ok = (bz === 1 && b.z1 > HZ - 0.2) || (bx === 1 && b.x1 > HX - 0.2) || (bx === -1 && b.x0 < -HX + 0.2); // (on the 0.25 m steps: drawn flat against the wall)
      return ok ? null : '벽에 거는 가구예요. 뒤가 벽에 닿게 놓아 주세요.';
    }
    // (v1.10.315 사용자 「배치하는 물체들끼리는 겹칠 수 있게」: furniture may stand into other furniture -- only the doorway, the
    // way in and out, is kept clear)
    return overlap(b, doorwayOf(stage)) ? '문 앞은 비워 두세요.' : null;
  }
  // the place nearest p that placeError takes: its step, or against a wall when that is within a step (3회차 6)
  function snapPos(p, stage = 2, others = [], fine = false) { // (v1.10.315 fine: the 0.05 m steps on the floor too)
    const s = SIZE[shapeOf(p.id)]; if (!s) return { x: p.x, z: p.z }; const st = stageOf(stage); const step = fine ? FINE : 0.25;
    const [w0, d0] = turnedSize(s, p.rot);
    const top = supportOf(p, others); if (top) { const t = boxOf(top); const ts = TOP_SIZE[shapeOf(p.id)]; const [w, d] = ts ? turnedSize(ts, p.rot) : [w0, d0]; const near = (v, lo, hi) => Math.min(Math.floor(hi * 20 + 1e-6) / 20, Math.max(Math.ceil(lo * 20 - 1e-6) / 20, Math.round(v * 20) / 20)); return { x: near(p.x, t.x0 + w / 2, t.x1 - w / 2), z: near(p.z, t.z0 + d / 2, t.z1 - d / 2) }; }
    const one = (v, half, H) => { const hi = H - half; const q = Math.min(hi, Math.max(-hi, Math.round(Math.round(v / step) * step * 100) / 100)); return [q, hi, -hi].filter((c) => c === q || Math.abs(c - v) < step).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0]; };
    return { x: one(p.x, w0 / 2, st.hx), z: one(p.z, d0 / 2, st.hz) };
  }
  // a turn: a quarter, or 15° 「세밀」 (a hung piece always a quarter) -- kept on the sixths of a quarter (0 <= rot < 4)
  const turnBy = (p, fine = false, dir = 1) => { const k = Math.round((Number(p.rot) || 0) * 6) + (dir < 0 ? -1 : 1) * (fine && !HUNG.has(shapeOf(p.id)) ? 1 : 6); return ((k % 24) + 24) % 24 / 6; }; /* (465 #17: dir -1 the other way) */
  // v1.10.232 배치 도구 (docs/place-tool-20261103.md): a held piece aimed at a room-local point -- on its step (on a top by
  // 0.05 m, as the arrows), a wall piece within 0.6 m of the back or a side wall turned with its back to it, flush on it
  const WALL_REACH = 0.6;
  function aimAt(p, lx, lz, stage = 2, others = [], fine = false) {
    const q = { ...p, x: Number(lx), z: Number(lz) }; const s = SIZE[shapeOf(p.id)]; if (!s || !Number.isFinite(q.x) || !Number.isFinite(q.z)) return q;
    if (HUNG.has(shapeOf(p.id))) {
      const st = stageOf(stage); const [d, rot] = [[st.hz - q.z, 0], [st.hx - q.x, 1], [q.x + st.hx, 3]].sort((a, b) => a[0] - b[0])[0]; // (the back wall, then +x, -x; the low front holds nothing)
      if (d < WALL_REACH) { q.rot = rot; const [w, dd] = rot % 2 ? [s[1], s[0]] : [s[0], s[1]]; if (rot === 0) q.z = st.hz - dd / 2; else q.x = rot === 1 ? st.hx - w / 2 : -st.hx + w / 2; }
    }
    return { ...q, ...snapPos(q, stage, others, fine) };
  }
  // the placed piece at a room-local point (a thing on a top before its top; a wall piece by its footprint against the wall)
  function pieceAt(pieces, lx, lz) {
    const inBox = (b) => b && lx >= b.x0 - 1e-6 && lx <= b.x1 + 1e-6 && lz >= b.z0 - 1e-6 && lz <= b.z1 + 1e-6;
    const on = pieces.filter((p) => supportOf(p, pieces) && inBox(topBox(p)));
    return on[0] || pieces.find((p) => !FLAT.has(shapeOf(p.id)) && inBox(boxOf(p))) || pieces.find((p) => inBox(boxOf(p))) || null; // (a rug last: what stands on it first)
  }
  // where one may stand inside: in the walls, out of the floor pieces (0.3 m round them)
  function clamp(lot, x, z, pieces = [], stage = 2) {
    const fin = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d); const st = stageOf(stage); const HX = st.hx; const HZ = st.hz;
    const en = entryOf(stage); const e = world(lot, en[0], en[1]);
    let { lx, lz } = local(lot, fin(x, e.x), fin(z, e.z));
    const W = 0.55; // (문제 기록 2회차 12: off the walls by the big head's radius -- 0.35 let it into them)
    lx = Math.max(-HX + W, Math.min(HX - W, lx)); lz = Math.max(-HZ + W, Math.min(HZ - W, lz));
    const solid = [...pieces.filter((p) => !HUNG.has(shapeOf(p.id)) && !FLAT.has(shapeOf(p.id))).map(boxOf).filter(Boolean), ...st.fixed];
    const hit = (x, z) => solid.find((b) => x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3);
    for (let pass = 0, b = hit(lx, lz); b && pass < 4; pass += 1, b = hit(lx, lz)) {
      const ways = [[b.x0 - 0.3, lz], [b.x1 + 0.3, lz], [lx, b.z0 - 0.3], [lx, b.z1 + 0.3]].sort((p, q) => Math.hypot(p[0] - lx, p[1] - lz) - Math.hypot(q[0] - lx, q[1] - lz));
      [lx, lz] = ways.find(([x, z]) => !hit(x, z) && Math.abs(x) <= HX - W && Math.abs(z) <= HZ - W) || ways[0];
    }
    return world(lot, lx, lz);
  }
  // the house made bigger: each piece where it stood (the same middle), the hung ones moved out onto the new walls; one
  // that no longer fits (none should) goes back to the 가구 창고 -> { pieces, back: [uid] }
  function grownPieces(pieces, stage) {
    const { hx: HX, hz: HZ } = stageOf(stage); const out = []; const back = [];
    for (const p of [...pieces.filter((x) => !SMALL.has(shapeOf(x.id))), ...pieces.filter((x) => SMALL.has(shapeOf(x.id)))]) { // (207: what stands on a top after it)
      const shape = shapeOf(p.id); const s = SIZE[shape]; let q = { ...p };
      if (HUNG.has(shape) && s) { const [bx, bz] = backDir(p.rot); const d = s[1]; const snap = (v) => Math.round(v * 4) / 4; q = bz === 1 ? { ...q, z: snap(HZ - d / 2) } : bx === 1 ? { ...q, x: snap(HX - d / 2) } : bx === -1 ? { ...q, x: snap(-HX + d / 2) } : q; }
      if (placeError(q, out, stage) && !TANKS[shape]) back.push(p.uid); else out.push(q); // (a tank stays, with its fish, even in the 큰 집's half wall -- moved by its owner)
    }
    return { pieces: out, back };
  }
  // every seat in a house: its pieces' and the room's own (the 큰 집's window seat: id home:room<k>:0)
  const allSeatsOf = (lot, home) => [...(home?.pieces || []).flatMap((p) => seatsOf(lot, p)), ...stageOf(home?.stage).seats.flatMap((q, k) => seatsOf(lot, { uid: `room${k}`, id: 'window_seat', x: q.x, z: q.z, rot: 0 }))];
  // a piece's seats in the world (room-local turned by rot, then into the world)
  // (y: the scene lifts a seat 0.28 and SitIdle's seat of the body is 0.26 above the root -- so the root 0.54 under the
  // seat's top, as on a plaza bench; 3회차 3 「소파 위에 떠 있어」: it was 0.45, 9 cm up)
  const SIT_BELOW = 0.54;
  // v1.10.189: backless seats -- sat on facing the way I faced (45° steps), turned there with ←/→ or ↺↻
  const ANY_DIR = new Set(['stool', 'floor_cushion']);
  function seatsOf(lot, p) {
    const list = SEATS[shapeOf(p.id)] || []; const a = (p.rot * Math.PI) / 2;
    const anyDir = ANY_DIR.has(shapeOf(p.id));
    return list.map(([sx, sy, sz], k) => { const lx = p.x + sx * Math.cos(a) + sz * Math.sin(a); const lz = p.z - sx * Math.sin(a) + sz * Math.cos(a); const w = world(lot, lx, lz); return { id: `home:${p.uid}:${k}`, x: w.x, z: w.z, y: ROOM.y + sy - SIT_BELOW, yaw: a, anyDir }; /* (yaw: the piece's front, the room turned half round) */ });
  }
  // 1.10.463 집 공사 연출 (결정 176 A): one build clock (0..1) from the work's start and end -- the same time, the same look, whoever
  // looks and however often the page comes back. 넓히기: the new stage's body rises from its plinth (a height cut), the roof settles
  // onto it, then the door, the windows and the add-ons one by one; 2시간 공사: the new walls, then the new roof. `pose` fills `out`.
  const BUILD = (() => {
    const seg = (p, a, b) => (p <= a ? 0 : p >= b ? 1 : (p - a) / (b - a));
    const ROOF_DROP = 1.6; const TRIM_DROP = 0.5; const TRIM_SETTLE = 0.04;
    function clock(now, from, to) { if (!Number.isFinite(now) || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 1; return Math.min(1, Math.max(0, (now - from) / (to - from))); }
    // 넓히기 from the day's request (ms; none kept: that day's 00:00 Seoul) to the next day's 00:00 Seoul
    function upgradeSpan(day, at) { const d0 = Date.parse(`${day}T00:00:00+09:00`); if (!Number.isFinite(d0)) return null; const from = Number.isFinite(at) && at >= d0 && at < d0 + 86400000 ? at : d0; return { from, to: d0 + 86400000 }; }
    // out: { body (0..1 of its height shown), roof (0..1: 0 none, 1 seated), roofDrop (m above its seat), trims [k] (0..1), trimDrop [k] (m) }
    function pose(p, plan, out) {
      const n = plan.trims || 0; out.trims ||= []; out.trimDrop ||= []; out.trims.length = n; out.trimDrop.length = n;
      let wallAt = [0, 0.55]; let roofAt = [0.55, 0.8]; let trimAt = [0.8, 1];
      if (plan.kind === 'work') { const w = plan.wall; const r = plan.roof; wallAt = w ? [0, r ? 0.5 : 1] : [0, 0]; roofAt = r ? [w ? 0.5 : 0, 1] : [1, 1]; trimAt = [1, 1]; }
      out.body = wallAt[1] > wallAt[0] ? seg(p, wallAt[0], wallAt[1]) ** 1.5 : 1; /* (slow first: the plinth and the low walls read before the gables) */
      const r = roofAt[1] > roofAt[0] ? seg(p, roofAt[0], roofAt[1]) : 1; out.roof = r; out.roofDrop = r > 0 ? (1 - r) * (1 - r) * ROOF_DROP : ROOF_DROP;
      for (let k = 0; k < n; k += 1) { const a = trimAt[0] + ((trimAt[1] - trimAt[0]) * k) / n; const t = p >= 1 ? 1 : seg(p, a, Math.min(trimAt[1], a + TRIM_SETTLE)); out.trims[k] = t; out.trimDrop[k] = (1 - t) * TRIM_DROP; }
      return out;
    }
    return Object.freeze({ clock, upgradeSpan, pose, ROOF_DROP, TRIM_DROP });
  })();
  return { BUILD, FISH_ROOM, fishRoom, tankUsed, tankRoom, waterOf, tankWater, waterFits, WATER_WORD /* (368 민물·바다 수조) */, LOTS, lotById, upperLot, STAIRS, onFloor, floorView, doorOf, upkeepBoxOf, decorOf, EXT, ROOFS, FLOORS, WALLS, VISITS, ROOM, STAGES, TOP_STAGE, allSeatsOf, stageOf, entryOf, doorwayOf, grownPieces, roomOf, world, local, inRoom, ENTRY, DOORWAY, MAX_PIECES, MAX_FISH, SIZE, HUNG, FLAT, SEATS, TANKS, FISH_SIZE, INSECTS, BOTTOM, fits, shapeOf, boxOf, placeError, snapPos, clamp, seatsOf, SMALL, TOPS, TOP_SIZE, topBox, supportOf, liftOf, heldOn, WALL_REACH, aimAt, pieceAt, turnBy, FINE, onTurn };
}));
