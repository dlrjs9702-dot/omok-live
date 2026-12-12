// 백화점 개편 A안 (v1.10.211): now the 3rd floor -- each zone a column of three plinths 2 m apart (assets 82 README 「3층 새
// 좌표」), the counter assets 82's mall.counter__f3.
// 묶음 2 가구점 (gamecenter-notes docs/furniture-shop-20261019.md, 사용자 확정 2026-10-19): the 백화점's second floor --
// furniture standing on the floor (assets 57: 48 shapes, each in 2-4 colours = 145 goods), a different display every day
// (Seoul 00:00, the same for everyone), one sold is gone for everyone until the next day's display; a few plain goods
// always on sale. The room is its own far off the island like the 1st floor (turned half round the same way: its front
// toward the camera); the lift on each floor goes between them. Browser and server.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IslandFurniture = api;
}(typeof self !== 'undefined' ? self : this, () => {
  // shape -> [name, zone, rarity, kind] (kind: floor, wall -- hung on the back wall --, wide -- along the back wall)
  const SHAPES = {
    sofa: ['소파', 'living', 'uncommon'], armchair: ['1인 의자', 'living', 'common'], coffee_table: ['낮은 탁자', 'living', 'common'], bookshelf: ['책장', 'living', 'uncommon'],
    floor_lamp: ['스탠드', 'living', 'common'], rug_round: ['둥근 러그', 'living', 'common'], plant_pot: ['화분', 'living', 'common'], tv_stand: ['TV장', 'living', 'common'],
    radio: ['라디오', 'living', 'common'], piano: ['피아노', 'living', 'rare'], tall_clock: ['괘종시계', 'living', 'rare'], aquarium_big: ['큰 수조', 'living', 'rare'],
    aquarium_pillar: ['원기둥 수조', 'living', 'rare'], fish_tank: ['어항', 'living', 'uncommon'], fish_bowl: ['둥근 어항', 'living', 'common'],
    bed: ['침대', 'bedroom', 'uncommon'], bunk_bed: ['2층 침대', 'bedroom', 'rare'], nightstand: ['협탁', 'bedroom', 'common'], wardrobe: ['옷장', 'bedroom', 'uncommon'],
    dresser: ['서랍장', 'bedroom', 'common'], mirror_stand: ['전신 거울', 'bedroom', 'uncommon'], hanger_rack: ['옷걸이', 'bedroom', 'common'], toy_box: ['장난감 상자', 'bedroom', 'common'],
    desk: ['책상', 'bedroom', 'uncommon'], folding_screen: ['병풍', 'bedroom', 'uncommon'], floor_cushion: ['방석', 'bedroom', 'common'], moon_lamp: ['초승달 조명', 'bedroom', 'uncommon'],
    dining_table: ['식탁', 'kitchen', 'uncommon'], dining_chair: ['식탁 의자', 'kitchen', 'common'], cupboard: ['찬장', 'kitchen', 'uncommon'], fridge: ['냉장고', 'kitchen', 'uncommon'],
    counter: ['조리대', 'kitchen', 'uncommon'], stool: ['스툴', 'kitchen', 'common'], soban: ['소반', 'kitchen', 'common'], onggi: ['항아리', 'kitchen', 'common'],
    garden_bench: ['정원 벤치', 'garden', 'uncommon'], planter_box: ['꽃 화분대', 'garden', 'common'], parasol_table: ['파라솔 탁자', 'garden', 'rare'], fence_piece: ['울타리', 'garden', 'common'],
    mini_lighthouse: ['초승등대 모형', 'garden', 'rare'], cheongsa_lantern: ['청사초롱', 'garden', 'uncommon'], shell_lamp: ['조개 조명', 'garden', 'uncommon'], insect_case: ['곤충 상자', 'garden', 'uncommon'],
    picture_frame: ['액자', 'wall', 'common', 'wall'], wall_clock: ['벽시계', 'wall', 'common', 'wall'], curtain_window: ['커튼 창', 'wall', 'common', 'wall'], wall_shelf: ['벽 선반', 'wall', 'common', 'wall'],
    aquarium_wall: ['벽면 수조', 'wall', 'rare', 'wide'],
  };
  const VARIANTS = { // the pack's colour boards (assets 57 manifest), first = the one the 3D sheet shows
    aquarium_big: 'oak white walnut navy', aquarium_pillar: 'white oak navy', aquarium_wall: 'stone oak white', armchair: 'mint coral lavender', bed: 'sky pink sage butter',
    bookshelf: 'oak white mint', bunk_bed: 'oak white', cheongsa_lantern: 'blue_red', coffee_table: 'oak white walnut', counter: 'white oak navy', cupboard: 'oak white walnut mint',
    curtain_window: 'pink sage sky butter', desk: 'oak white walnut', dining_chair: 'oak white walnut', dining_table: 'oak white walnut', dresser: 'oak white walnut pink',
    fence_piece: 'white oak mint', fish_bowl: 'white walnut', fish_tank: 'oak white walnut', floor_cushion: 'red navy mint lavender', floor_lamp: 'cream mint pink',
    folding_screen: 'walnut red oak', fridge: 'white mint butter red', garden_bench: 'oak white mint', hanger_rack: 'oak charcoal', insect_case: 'oak walnut', mini_lighthouse: 'classic navy',
    mirror_stand: 'oak white gold', moon_lamp: 'gold navy white', nightstand: 'oak white walnut', onggi: 'brown charcoal white', parasol_table: 'red mint navy', piano: 'black white walnut',
    picture_frame: 'oak gold white', plant_pot: 'terracotta white navy', planter_box: 'oak white walnut', radio: 'red mint oak', rug_round: 'sage pink navy butter', shell_lamp: 'pink cream sky',
    soban: 'walnut red oak', sofa: 'mint coral navy sage', stool: 'oak walnut white', tall_clock: 'walnut white', toy_box: 'sky pink oak', tv_stand: 'oak white walnut', wall_clock: 'oak mint red',
    wall_shelf: 'oak white', wardrobe: 'oak white walnut mint',
  };
  const COLOR = { oak: '참나무', white: '하양', walnut: '호두나무', navy: '남색', stone: '돌', mint: '민트', coral: '산호', lavender: '연보라', sky: '하늘', pink: '분홍', sage: '세이지',
    butter: '버터', blue_red: '청홍', red: '빨강', cream: '크림', charcoal: '숯', classic: '흰 등대', gold: '금빛', brown: '갈색', black: '검정', terracotta: '테라코타' };
  const RARITY = { common: '흔함', uncommon: '보통', rare: '드묾' };
  const WEIGHT = { common: 6, uncommon: 3, rare: 1 };
  const GOODS = Object.freeze(Object.entries(VARIANTS).flatMap(([shape, list]) => list.split(' ').map((variant) => {
    const [name, zone, rarity, kind = 'floor'] = SHAPES[shape];
    return Object.freeze({ id: `${shape}__${variant}`, shape, variant, name: `${name} (${COLOR[variant]})`, zone, rarity, kind, model: `furn.${shape}__${variant}` });
  })));
  // E1 계절 행사 (assets 72): pieces only an event gives -- a festival stall's for stamps, a contest's trophies -- never on the
  // shop's display, kept and placed like the rest
  const EVENT_GOODS = Object.freeze([
    ['trophy_fish', 'gold', '낚시 대회 금 트로피', 'event.trophy_fish_gold'], ['trophy_fish', 'silver', '낚시 대회 은 트로피', 'event.trophy_fish_silver'], ['trophy_fish', 'bronze', '낚시 대회 동 트로피', 'event.trophy_fish_bronze'],
    ['trophy_bug', 'gold', '곤충 대회 금 트로피', 'event.trophy_bug_gold'], ['trophy_bug', 'silver', '곤충 대회 은 트로피', 'event.trophy_bug_silver'], ['trophy_bug', 'bronze', '곤충 대회 동 트로피', 'event.trophy_bug_bronze'],
    ['harvest_basket', 'plain', '수확 바구니', 'harvest.basket'], ['straw_sheaf', 'plain', '볏단 장식', 'harvest.straw_sheaf'], ['corn_string', 'plain', '옥수수 걸이', 'harvest.corn_string', 'wall'],
    ['persimmon_string', 'plain', '곶감 걸이', 'harvest.persimmon_string', 'wall'], ['feast_table', 'plain', '잔칫상', 'harvest.feast_table'],
    ['choseung_lantern', 'plain', '초승 등불', 'story.choseung_lantern'], // (S2: the last chapter's lamp)
    ['xmas_tree_small', 'plain', '크리스마스 트리', 'xmas.tree_small'], ['xmas_fireplace', 'plain', '벽난로', 'xmas.fireplace'], ['xmas_snow_globe', 'plain', '스노볼', 'xmas.snow_globe'], // (X1 크리스마스, assets 76)
    ['xmas_stocking', 'plain', '양말 걸이', 'xmas.stocking', 'wall'], ['xmas_gingerbread_house', 'plain', '과자 집', 'xmas.gingerbread_house'],
    ['star_lamp', 'plain', '별빛 램프', 'star.lamp'], ['star_mobile', 'plain', '별 모빌', 'star.mobile'], ['star_rug', 'plain', '별자리 러그', 'star.rug'], // (366 별 가구: made from star fragments at the 손보기 상자, assets 154)
    ['xmas_check_sofa', 'plain', '빨간 체크 소파', 'xmas.check_sofa'], ['xmas_gift_pile', 'plain', '선물 상자 더미', 'xmas.gift_pile'], ['xmas_rocking_reindeer', 'plain', '루돌프 흔들목마', 'xmas.rocking_reindeer'], ['xmas_snowman_lamp', 'plain', '눈사람 램프', 'xmas.snowman_lamp'], ['xmas_gingerbread_shelf', 'plain', '진저브레드 선반', 'xmas.gingerbread_shelf'], ['xmas_rug_snowflake', 'plain', '크리스마스 러그', 'xmas.rug_snowflake'], // (1.10.338 사용자 128A, assets 149)
    ['seollal_bok_pouch', 'plain', '복주머니', 'seollal.bok_pouch'], ['seollal_hanbok_rack', 'plain', '한복 걸이', 'seollal.hanbok_rack'], ['seollal_tteokguk_table', 'plain', '떡국상', 'seollal.tteokguk_table'], ['seollal_kite_deco', 'plain', '연 장식', 'seollal.kite_deco'], // (설날 230 A, assets 191)
  ].map(([shape, variant, name, model, kind = 'floor']) => Object.freeze({ id: `${shape}__${variant}`, shape, variant, name, zone: 'event', rarity: 'event', kind, model, event: true })));
  // v1.10.225 마당 꾸미기 (assets 70 yard-v1): the yard's twelve, always on the 「마당」 shelf, kept in the 가구 창고 with the
  // furniture but placed only outside (island-yard.js) -- priced by economy yard:<shape>
  const YARD_GOODS = Object.freeze([['fence_wood', '나무 울타리'], ['fence_stone', '돌담'], ['fence_flower', '꽃 울타리'], ['stepping_stones', '디딤돌'], ['garden_light', '정원등'], ['birdhouse', '새집'],
    ['flowerbed', '화단'], ['planter_box', '텃밭 상자'], ['mailbox', '우편함'], ['bench', '정원 벤치'], ['lantern_stone', '석등'], ['arch', '꽃 아치'],
  ['farm_bed', '텃밭'], /* (v1.10.318 마당 농사 F1, assets 115: six soil cells to sow -- island-farm) */
    /* v1.10.319 111b 새 마당 물건 25 (assets 111 README, notes docs/yard-111b-prices-20261110.md): the small 19 on the 「마당」 corner, the big 6 at their own size (YARD_BIG) */
    ['fence_veg_a', '채소밭 울타리'], ['fence_veg_b', '채소밭 울타리 2'], ['gate_stick', '가지 문'], ['gate_plank', '널 문'], ['wooden_pin', '말뚝'], ['fence_lattice', '격자 울타리'], ['gate_iron', '쇠 대문'],
    ['watering_can', '물뿌리개'], ['milk_can', '우유통'], ['ladder', '사다리'], ['farm_sign', '농장 간판'], ['barrel', '나무통'], ['bucket', '나무 들통'], ['water_jar', '물 항아리'], ['wooden_box', '나무 상자'],
    ['spade', '삽'], ['log_bench', '통나무 의자'], ['pebbles', '조약돌'], ['duck', '오리'],
    ['greenhouse_small', '작은 온실'], ['stall_awning', '차양 진열대'], ['fountain', '분수'], ['hand_cart', '손수레'], ['hay_bale', '건초'], ['wall_brick_high', '높은 벽돌담']]
    .map(([shape, name]) => Object.freeze({ id: `yard_${shape}__plain`, shape: `yard_${shape}`, yardShape: shape, variant: 'plain', name, zone: 'yard', rarity: 'yard', kind: 'yard', model: `yard.${shape}`, yard: true })));
  // v1.10.251 기록의 탑 트로피 (assets 98): the week's 1·2·3 of a game a yard trophy -- given at the week's settling, never sold or
  // bought (no shelf), placed in the yard; its metal a colour of the one model, its name plate the piece's own words
  const TROPHY_SYMS = Object.freeze({ mole: '두더지 왕', reaction: '번개 손', color: '매의 눈', numbers: '숫자 사냥꾼', beat: '리듬 천재', sky: '하늘 정복자', mines: '지뢰 탐정', sudoku: '스도쿠 박사',
    nonogram: '그림 퍼즐 장인', bridges: '다리 건축가', circuit: '회로 마법사', klondike: '카드 정리왕', freecell: '프리셀 고수', spider: '거미줄 마스터', star: '게임관의 별',
    lights: '불빛 화가', slide: '숫자 조각가', blocks: '블록 장인', apple: '사과 농부', melon: '수박 농부' /* (H1 assets 180) */, bullets: '탄막 생존자', racing: '질주왕' /* (460 H2 assets 187) */ });
  const TROPHY_GOODS = Object.freeze(Object.entries(TROPHY_SYMS).flatMap(([sym, title]) => (sym === 'star' ? ['gold'] : ['gold', 'silver', 'bronze']).map((metal) => Object.freeze({
    id: `yard_trophy_${sym}__${metal}`, shape: `yard_trophy_${sym}`, yardShape: `trophy_${sym}`, variant: metal, name: `${title} ${({ gold: '금', silver: '은', bronze: '동' })[metal]} 트로피`,
    zone: 'yard', rarity: 'trophy', kind: 'yard', model: `yard.trophy_${sym}`, yard: true, trophy: true, metal }))));
  // (366 마당 별 장식: made from star fragments, never on the 「마당」 shelf -- as a trophy, kept and placed in the yard)
  const CRAFT_YARD = Object.freeze([Object.freeze({ id: 'yard_star_ornament__plain', shape: 'yard_star_ornament', yardShape: 'star_ornament', variant: 'plain', name: '마당 별 장식', zone: 'yard', rarity: 'craft', kind: 'yard', model: 'yard.star_ornament', yard: true, craft: true })]);
  // (1.10.457 게임관 별 단계 장식, 결정 135 · 136 A: given at 10 · 25 · 40 stars -- kept and placed in the yard as a trophy is; their own models
  // are assets 186's)
  const STAR_TIER = Object.freeze([['lamp', '작은 별 등', 1], ['arch', '별 아치', 2], ['tower', '큰 별 탑', 3]].map(([k, name, n]) => Object.freeze({ id: `yard_starlight_${k}__plain`, shape: `yard_starlight_${k}`, yardShape: `starlight_${k}`, variant: 'plain', name, zone: 'yard', rarity: 'craft', kind: 'yard', model: `yard.starlight_${k}`, yard: true, craft: true, starTier: n })));
  const byId = new Map([...GOODS, ...EVENT_GOODS, ...YARD_GOODS, ...TROPHY_GOODS, ...CRAFT_YARD, ...STAR_TIER].map((g) => [g.id, g]));
  // always on sale, no end to them (and not counted in a day's three)
  const BASE = Object.freeze(['stool__oak', 'floor_cushion__red', 'plant_pot__terracotta', 'dining_chair__oak']);

  // the room: room-local metres (its front, low wall toward the camera, at local -Z), turned half round in the world
  // (v1.10.319 111b, 사용자 10A·11B, notes img/yard-111b map-A2: 30 x 20 -> 38 x 26 -- 4 m each side (6 m left to the 1층·4층
  // rooms beside it), 3 m front and back (no room that way); the back wall's displays went back with it)
  const ROOM = Object.freeze({ x: 140, z: -330, y: 0.4, w: 38, d: 26 });
  const BACK = ROOM.d / 2 - 0.18; // (the back wall's displays, their faces on it)
  const world = (lx, lz) => ({ x: Math.round((ROOM.x - lx) * 100) / 100, z: Math.round((ROOM.z - lz) * 100) / 100 });
  const local = (x, z) => ({ lx: ROOM.x - x, lz: ROOM.z - z });
  const inRoom = (x, z, pad = 0) => Math.abs(x - ROOM.x) <= ROOM.w / 2 + pad && Math.abs(z - ROOM.z) <= ROOM.d / 2 + pad;
  // the lift on the left wall of each floor (assets 57 mall.elevator, its back on the wall, its front into the room)
  const LIFT = Object.freeze({ lx: -ROOM.w / 2 + 0.95, lz: 0, yaw: -Math.PI / 2, stand: Object.freeze([-ROOM.w / 2 + 3.5, 0]) }); // (3층; 1층's in island-store.js)
  const ZONES = Object.freeze({ living: [-6.2, -1.6], bedroom: [-1.8, -1.6], kitchen: [2.6, -1.6], garden: [7.0, -1.6] });
  // the display: 3 plinths a zone, 3 places on the back wall for what hangs, 1 wide one for a wall tank (or a big piece)
  const SLOTS = Object.freeze([
    ...Object.entries(ZONES).flatMap(([zone, [x, z]]) => [[0, -4.4], [0, 0], [0, 4.4]].map(([dx, dz], i) => ({ id: `${zone}${i}`, zone, kind: 'floor', lx: x + dx, lz: z + dz, yaw: 0 }))),
    ...[-6.5, -2.5, 1.5].map((x, i) => ({ id: `wall${i}`, zone: 'wall', kind: 'wall', lx: x, lz: BACK, yaw: 0, plinth: false })),
    { id: 'wide0', zone: 'wall', kind: 'wide', lx: 8.6, lz: BACK - 0.76, yaw: 0, plinth: false },
  ].map((s) => Object.freeze(s)));
  const BASE_SLOTS = Object.freeze(BASE.map((id, i) => Object.freeze({ id: `base${i}`, good: id, lx: [11.5, 13.7, 11.5, 13.7][i], lz: [-6.8, -6.8, -8.8, -8.8][i], yaw: 0 })));
  // the 「마당」 corner by the lift's wall: four columns of small plinths, eight deep, the way from the lift (its middle 3 m) clear
  // -- the first twelve, the 텃밭 (318: 2.8 m across, shown at 0.42), then 111b's small nineteen (v1.10.319, map-A2)
  const CORNER = [-17.0, -14.6, -12.2, -9.8].flatMap((lx) => [-8.6, -6.6, -4.6, -2.6, 2.6, 4.6, 6.6, 8.6].map((lz) => [lx, lz]));
  // 111b's big six at their own size, each on a platform 0.3 m round it [w, d] (its yard foot turned by its yaw, island-yard ITEMS):
  // the greenhouse and the stall on the band in front, the fountain, the cart, the hay and the high wall on the strip by the right wall
  const YARD_BIG = Object.freeze({ greenhouse_small: [-4.0, -11.0, Math.PI / 2, [5.1, 3.35]], stall_awning: [2.2, -11.3, 0, [3.35, 2.35]], fountain: [17.4, 10.0, 0, [2.35, 2.6]],
    hand_cart: [17.6, 5.4, 0, [1.6, 2.6]], hay_bale: [17.6, 1.05, Math.PI / 2, [1.6, 2.1]], wall_brick_high: [17.75, -3.2, Math.PI / 2, [1.35, 2.35]] });
  const YARD_SLOTS = Object.freeze(YARD_GOODS.map((g, i) => { const big = YARD_BIG[g.yardShape];
    return Object.freeze(big ? { id: `yard${i}`, good: g.id, yard: true, lx: big[0], lz: big[1], yaw: big[2], plat: Object.freeze(big[3]) }
      : { id: `yard${i}`, good: g.id, yard: true, lx: CORNER[i][0], lz: CORNER[i][1], yaw: 0, ...(g.yardShape === 'farm_bed' ? { scale: 0.42 } : {}) }); }));
  // v1.10.227 주간 신상: the 「이번 주 신상」 shelf -- six plinths right of the counter, two across, three deep (the rare
  // floor pieces, a week each)
  const WEEK_SLOTS = Object.freeze([0, 1, 2, 3, 4, 5].map((i) => Object.freeze({ id: `week${i}`, weekly: i, kind: 'floor', lx: [10.6, 13.4][i % 2], lz: [2.0, 4.6, 7.2][Math.floor(i / 2)], yaw: 0 })));
  const CHECKOUT = Object.freeze({ lx: 11.8, lz: -1.5, yaw: 0, keeper: Object.freeze([11.8, -0.6, 0]) });
  const FIXTURES = Object.freeze([ // what is walked round (x, z centre, w, d): the plinths, the counter, the lift
    ...SLOTS.filter((s) => s.plinth !== false).map((s) => ({ x: s.lx, z: s.lz, w: 2.4, d: 2.4 })),
    { x: 8.6, z: BACK - 0.72, w: 4.3, d: 1.6 }, { x: CHECKOUT.lx, z: CHECKOUT.lz, w: 2.3, d: 0.85 }, { x: LIFT.lx + 0.955, z: LIFT.lz, w: 1.91, d: 2.1 } /* (the lift's body into the room, 2회차 8) */,
    ...[...BASE_SLOTS, ...YARD_SLOTS].map((s) => ({ x: s.lx, z: s.lz, w: s.plat ? s.plat[0] : 1.2, d: s.plat ? s.plat[1] : 1.2 })),
    ...WEEK_SLOTS.map((s) => ({ x: s.lx, z: s.lz, w: 2.0, d: 2.0 })),
  ].map((f) => Object.freeze(f)));
  const REACH = 2.1; // a piece within this of me (to its plinth's middle) is the one SPACE buys

  // a day's display: each place its good -- the rarer ones less often, no shape twice -- the same everywhere for a day
  const seeded = (text) => { let s = 2166136261; for (const ch of text) s = Math.imul(s ^ ch.charCodeAt(0), 16777619) >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
  // v1.10.227 주간 신상 (docs/weekly-new-20261102.md): a week runs from Monday 00:00 Seoul; week 0 the one from 2026-11-02 --
  // the 옷가게's rare and legend look items and the 3층's rare pieces change with it, the same everywhere
  const WEEK_START = Date.parse('2026-11-02T00:00:00+09:00'); const WEEK_MS = 7 * 86400000;
  const weekOf = (ms) => Math.floor((ms - WEEK_START) / WEEK_MS);
  const weekEndsAt = (week) => WEEK_START + (week + 1) * WEEK_MS;
  // the week's six: rare floor pieces, no shape twice (the wall tank keeps its own wide place on the daily display)
  const WEEK_SHAPES = [...new Set(GOODS.filter((g) => g.rarity === 'rare' && g.kind === 'floor').map((g) => g.shape))];
  function weeklyOf(week) {
    const rnd = seeded(`new:${week}`); const shapes = [...WEEK_SHAPES];
    for (let i = shapes.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [shapes[i], shapes[j]] = [shapes[j], shapes[i]]; }
    return shapes.slice(0, WEEK_SLOTS.length).map((shape) => { const list = GOODS.filter((g) => g.shape === shape); return list[Math.floor(rnd() * list.length)].id; });
  }
  function displayOf(day) {
    const rnd = seeded(`furniture:${day}`); const used = new Set(); const out = {};
    for (const slot of SLOTS) {
      const fits = GOODS.filter((g) => !used.has(g.shape) && !BASE.includes(g.id) && (g.rarity !== 'rare' || g.kind === 'wide') && (slot.kind === 'floor' ? g.kind === 'floor' && g.zone === slot.zone : slot.kind === 'wall' ? g.kind === 'wall' : g.kind === 'wide' || (g.kind === 'floor' && g.zone === 'living')));
      const pool = fits;
      const weight = (g) => WEIGHT[g.rarity] * (slot.kind === 'wide' && g.kind === 'wide' ? 5 : 1); // (the wall tank: about one day in eight)
      const total = pool.reduce((n, g) => n + weight(g), 0); let r = rnd() * total; let pick = pool[pool.length - 1];
      for (const g of pool) { r -= weight(g); if (r <= 0) { pick = g; break; } }
      // (the wide place: a wall tank on its rare days, else one more living piece)
      out[slot.id] = pick.id; used.add(pick.shape);
    }
    return out;
  }
  // where one may stand: inside the walls (0.45 m off them), out of what stands (0.35 m round it)
  function clamp(x, z) {
    const fin = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    const e = world(LIFT.stand[0], LIFT.stand[1]);
    let { lx, lz } = local(fin(x, e.x), fin(z, e.z));
    lx = Math.max(-ROOM.w / 2 + 0.45, Math.min(ROOM.w / 2 - 0.45, lx)); lz = Math.max(-ROOM.d / 2 + 0.45, Math.min(ROOM.d / 2 - 0.45, lz));
    const hit = (x, z) => FIXTURES.find((f) => Math.abs(x - f.x) < f.w / 2 + 0.35 - 1e-6 && Math.abs(z - f.z) < f.d / 2 + 0.35 - 1e-6);
    for (let pass = 0, f = hit(lx, lz); f && pass < 4; pass += 1, f = hit(lx, lz)) {
      const hx = f.w / 2 + 0.35; const hz = f.d / 2 + 0.35;
      const ways = [[f.x - hx, lz], [f.x + hx, lz], [lx, f.z - hz], [lx, f.z + hz]].sort((p, q) => Math.hypot(p[0] - lx, p[1] - lz) - Math.hypot(q[0] - lx, q[1] - lz));
      [lx, lz] = ways.find(([x, z]) => !hit(x, z) && Math.abs(x) <= ROOM.w / 2 - 0.45 && Math.abs(z) <= ROOM.d / 2 - 0.45) || ways[0];
    }
    return world(lx, lz);
  }
  // the display place (or always-on-sale place) nearest me within reach
  function placeAt(x, z) {
    const { lx, lz } = local(x, z); let best = null; let bd = REACH;
    for (const s of [...SLOTS, ...BASE_SLOTS, ...YARD_SLOTS, ...WEEK_SLOTS]) {
      /* (v1.10.319: a big platform by its edge -- 0.6 m at it, as at a small plinth's) */
      const d = s.plat ? Math.hypot(Math.max(0, Math.abs(s.lx - lx) - s.plat[0] / 2), Math.max(0, Math.abs(s.lz - lz) - s.plat[1] / 2)) + 0.6 : Math.hypot(s.lx - lx, s.lz - lz) - (s.kind === 'wall' || s.kind === 'wide' ? 0.6 : 0);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  // v1.10.226 가구 리폼 (docs/furniture-reform-20261102.md): a shop piece made another of its shape's colours -- the
  // colours a piece may take (its own first), none for an event piece, a yard piece or a shape in one colour only
  const reformColors = (id) => { const g = byId.get(id); if (!g || g.event || g.yard) return []; const list = GOODS.filter((x) => x.shape === g.shape); return list.length > 1 ? list : []; };
  const reformTo = (from, to) => { const g = byId.get(to); return Boolean(g) && from !== to && reformColors(from).includes(g); };
  return { WEEK_SLOTS, WEEK_SHAPES, weekOf, weekEndsAt, weeklyOf, seeded, reformColors, reformTo, SHAPES, COLOR, RARITY, GOODS, EVENT_GOODS, YARD_GOODS, BASE, ROOM, LIFT, ZONES, SLOTS, BASE_SLOTS, YARD_SLOTS, YARD_BIG, CHECKOUT, FIXTURES, REACH, world, local, inRoom, clamp, placeAt, displayOf, good: (id) => byId.get(id) || null };
}));
