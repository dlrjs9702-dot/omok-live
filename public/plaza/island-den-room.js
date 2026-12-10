// 1.10.341 지하 도박장 (notes docs/underground-den-20261116.md; assets 147 den_room; D1 assets 188 den-v2: 16 x 12, ten tables, a chair at each game): its own room far off the island like the
// 증권거래소's (turned half round the same way), reached by the bookcase door beside 테드's counter. Room-local metres from assets
// 147 (the stairs at local -Z: `door_in` (-3.0, -2.8); `walls` outline x ±4.35, z ±3.35 and its twelve blocks; the tables' places).
// Each table's spot: before its front (-Z). Browser and server.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IslandDen = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const ROOM = Object.freeze({ x: 310, z: -330, y: 0.4, w: 15.7, d: 11.7, entry: Object.freeze({ lx: -5.4, lz: -4.85 }), exit: Object.freeze({ lx: -5.4, lz: -5.3 }) }); /* (188: the walk line x ±7.85 z ±5.85, `door_in` (-5.4, -5.3)) */
  const world = (lx, lz) => ({ x: Math.round((ROOM.x - lx) * 100) / 100, z: Math.round((ROOM.z - lz) * 100) / 100 });
  const local = (x, z) => ({ lx: ROOM.x - x, lz: ROOM.z - z });
  const inRoom = (x, z, pad = 0) => Math.abs(x - ROOM.x) <= ROOM.w / 2 + pad && Math.abs(z - ROOM.z) <= ROOM.d / 2 + pad;
  // (188 `extras.blocks`: the bar and its shelf, its five stools, the four slot machines and the tables, a chair before each game,
  // the sofa, its low table and the lamp -- [x, z, w, d], room-local)
  const B = [6.35, -0.6, 0.76, 7.4, 7.315, 0.4, 1.37, 11.2, 5.52, -3.6, 0.42, 0.42, 5.52, -2.1, 0.42, 0.42, 5.52, -0.6, 0.42, 0.42, 5.52, 0.9, 0.42, 0.42, 5.52, 2.4, 0.42, 0.42,
    -6.6, 5.45, 0.84, 0.6, -6.6, 4.63, 0.52, 0.5, -5.3, 5.45, 0.84, 0.6, -5.3, 4.63, 0.52, 0.5, -4, 5.45, 0.84, 0.6, -4, 4.63, 0.52, 0.5, -2.7, 5.45, 0.84, 0.6, -2.7, 4.63, 0.52, 0.5,
    -0.3, 4, 2.6, 1.3, -1.35, 2.93, 0.52, 0.5, -0.2, 2.93, 0.52, 0.5, 0.95, 2.93, 0.52, 0.5, 3, 4, 2.6, 1.3, 1.95, 2.93, 0.52, 0.5, 3.1, 2.93, 0.52, 0.5, 4.25, 2.93, 0.52, 0.5,
    -5, 0.5, 2.2, 1.2, -5.6, -0.52, 0.52, 0.5, -4.4, -0.52, 0.52, 0.5, -1.4, 0.21, 2.3, 1.16, -2.608, -0.257, 0.52, 0.5, -1.4, -0.66, 0.52, 0.5, -0.192, -0.257, 0.52, 0.5,
    2.1, 0.5, 2.2, 1.2, 1.5, -0.52, 0.52, 0.5, 2.7, -0.52, 0.52, 0.5, -1.4, -3.49, 2.3, 1.16, -2.608, -3.957, 0.52, 0.5, -1.4, -4.36, 0.52, 0.5, -0.192, -3.957, 0.52, 0.5,
    2.8, -5.35, 2.4, 0.8, 2.8, -4.35, 1.2, 0.6, 4.4, -5.4, 0.4, 0.4];
  const FIXTURES = Object.freeze(Array.from({ length: B.length / 4 }, (_, k) => Object.freeze({ x: B[k * 4], z: B[k * 4 + 1], w: B[k * 4 + 2], d: B[k * 4 + 3] })));
  // the tables (188 `place_*`, no turn) and their chairs (188 `extras.seats`: [x, the seat's top y, z, the sitter's yaw]; one sits at
  // y - 0.26 on it, SitIdle) -- 결정 160: one sits down to play, the chair's table's game
  const KIND = { dice: ['dice', 'den.table_dice', '주사위'], cards: ['hilo', 'den.table_cards', '카드 하이로우'], roulette: ['roulette', 'den.table_roulette', '룰렛'], slots: ['slots', 'den.slot_machine', '슬롯머신'] };
  const PLACES = [['slots_0', -6.6, 5.45], ['slots_1', -5.3, 5.45], ['slots_2', -4, 5.45], ['slots_3', -2.7, 5.45], ['roulette_0', -0.3, 4], ['roulette_1', 3, 4], ['dice_0', -5, 0.5], ['dice_1', 2.1, 0.5], ['cards_0', -1.4, 0.4], ['cards_1', -1.4, -3.3]];
  const TABLES = Object.freeze(PLACES.map(([place, lx, lz]) => { const [id, model, name] = KIND[place.split('_')[0]]; return Object.freeze({ id, model, place, lx, lz, name }); }));
  const S = { 'slots_0:0': [-6.6, 0.5, 4.63, -3.1416], 'slots_1:0': [-5.3, 0.5, 4.63, -3.1416], 'slots_2:0': [-4, 0.5, 4.63, -3.1416], 'slots_3:0': [-2.7, 0.5, 4.63, -3.1416],
    'roulette_0:0': [-1.35, 0.5, 2.93, -3.1416], 'roulette_0:1': [-0.2, 0.5, 2.93, -3.1416], 'roulette_0:2': [0.95, 0.5, 2.93, -3.1416], 'roulette_1:0': [1.95, 0.5, 2.93, -3.1416], 'roulette_1:1': [3.1, 0.5, 2.93, -3.1416], 'roulette_1:2': [4.25, 0.5, 2.93, -3.1416],
    'dice_0:0': [-5.6, 0.5, -0.52, -3.1416], 'dice_0:1': [-4.4, 0.5, -0.52, -3.1416], 'dice_1:0': [1.5, 0.5, -0.52, -3.1416], 'dice_1:1': [2.7, 0.5, -0.52, -3.1416],
    'cards_0:0': [-2.608, 0.5, -0.257, -2.1304], 'cards_0:1': [-1.4, 0.5, -0.66, 3.1416], 'cards_0:2': [-0.192, 0.5, -0.257, 2.1304], 'cards_1:0': [-2.608, 0.5, -3.957, -2.1304], 'cards_1:1': [-1.4, 0.5, -4.36, 3.1416], 'cards_1:2': [-0.192, 0.5, -3.957, 2.1304],
    'sofa:0': [2.24, 0.49, -5.31, 3.1416], 'sofa:1': [3.36, 0.49, -5.31, 3.1416] };
  const SEATS = Object.freeze(Object.entries(S).map(([id, [lx, y, lz, yaw]]) => { const k = TABLES.findIndex((t) => t.place === id.split(':')[0]); return Object.freeze({ id, lx, lz, y, yaw, table: k >= 0 ? k : null }); }));
  // the chairs on the island's seat list (yaw as marked -- the room turned half round and the body turned as the game draws it cancel; y as the others' -- the body 0.26 under the mark, less
  // the scene's SEAT_LIFT 0.28); a game's chair opens its game (counter 'den')
  const SEATS_W = Object.freeze(SEATS.map((s) => Object.freeze({ id: `den-${s.id}`, ...world(s.lx, s.lz), yaw: s.yaw, y: Math.round((ROOM.y + s.y - 0.26 - 0.28) * 1000) / 1000, room: 'den', table: s.table, ...(s.table != null ? { counter: 'den', hint: `앉아서 ${TABLES[s.table].name}` } : {}) })));
  const REACH = 1.2; // (a chair's door: by its seat)
  const tableAt = (x, z) => { const { lx, lz } = local(x, z); let best = null; let d = 0.6; for (const s of SEATS) { if (s.table == null) continue; const k = Math.hypot(lx - s.lx, lz - s.lz); if (k <= d) { d = k; best = TABLES[s.table]; } } return best; }; /* (seated: on its chair) */
  function clamp(x, z) {
    const fin = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
    const e = world(ROOM.entry.lx, ROOM.entry.lz); let { lx, lz } = local(fin(x, e.x), fin(z, e.z));
    lx = Math.max(-ROOM.w / 2 + 0.3, Math.min(ROOM.w / 2 - 0.3, lx)); lz = Math.max(-ROOM.d / 2 + 0.3, Math.min(ROOM.d / 2 - 0.3, lz));
    const hit = (x, z) => FIXTURES.find((f) => Math.abs(x - f.x) < f.w / 2 + 0.3 - 1e-6 && Math.abs(z - f.z) < f.d / 2 + 0.3 - 1e-6);
    for (let pass = 0, f = hit(lx, lz); f && pass < 4; pass += 1, f = hit(lx, lz)) {
      const hx = f.w / 2 + 0.3; const hz = f.d / 2 + 0.3;
      const ways = [[f.x - hx, lz], [f.x + hx, lz], [lx, f.z - hz], [lx, f.z + hz]].sort((p, q) => Math.hypot(p[0] - lx, p[1] - lz) - Math.hypot(q[0] - lx, q[1] - lz));
      [lx, lz] = ways.find(([x, z]) => !hit(x, z) && Math.abs(x) <= ROOM.w / 2 - 0.3 && Math.abs(z) <= ROOM.d / 2 - 0.3) || ways[0];
    }
    return world(lx, lz);
  }
  // the bookcase door in the exchange room (147: 118b local (-4.70, 0, 0), turned -π/2; one stands at (-3.38, 0) to go down) and
  // the 관공서's 「잠시 자리 비움」 (147: the townhall's local (1.7, 0, 8.35), turned half round)
  // (361 문제 기록 3c7be8cf 「비밀문 근처 복잡」, 사용자 3A: off its place between 테드's counter and the bench -- to the other wall by the
  // back planter, mirrored: +X, turned +π/2, 1.9 m toward the board)
  const DOOR = Object.freeze({ lx: 4.70, lz: 1.9, yaw: Math.PI / 2, stand: Object.freeze({ lx: 3.38, lz: 1.9 }), closed: Object.freeze({ x: 4.48, z: 1.9, w: 0.44, d: 1.40 }) });
  const SIGN = Object.freeze({ lx: 1.7, lz: 8.35, yaw: Math.PI });
  // (1.10.342 assets 147b den-results.json, measured on the game files: the roulette's pockets -- the wheel at rotation w, pocket n
  // is at w + POCKETS[n]; the ball in a pocket BALL_IN (dr, dy) from its track; each die's rotation (XYZ) with face v up)
  const RESULTS = Object.freeze({
    pockets: [-0.1654, -0.4961, -0.8268, -1.1575, -1.4881, -1.8189, -2.1495, -2.4803, -2.8109, -3.1416, 2.8109, 2.4803, 2.1495, 1.8189, 1.4881, 1.1575, 0.8268, 0.4961, 0.1654],
    ball: { dr: -0.105, dy: -0.0099 }, /* (188: the 147b lengths x 1.3 -- the track 0.43, in a pocket 0.325) */
    dice: [[[0, 0, 0], [-3.1416, 0, 0], [0, 0, 1.5708], [0, 0, -1.5708], [-1.5708, 0, 0], [1.5708, 0, 0]],
      [[0, 0, 0], [-3.1416, -1.0001, 0], [0.5569, 0.4343, 1.3145], [-0.5569, 0.4343, -1.3146], [-1.3145, -0.4343, 0.557], [1.3146, -0.4343, -0.5568]],
      [[0, 0, 0], [0, -1.1416, 3.1416], [1.2368, 0.472, 0.6519], [-1.2369, 0.472, -0.6518], [-0.6519, -0.472, 1.2367], [0.6518, -0.472, -1.2369]]],
  });
  // 1.10.350 칩 바꾸기 (사용자 「안쪽 바텐더에게」): the bar (188: the counter x 6.35, 0.76 x 7.4; `bar_stand` (4.92, -0.4) the guest's place,
  // `bartender` (7.05, -0.4) behind it); no bartender yet: its 안내 종이 (NOTE) on the counter's top
  const BAR = Object.freeze({ lx: 6.35, lz: -0.6, stand: Object.freeze({ lx: 4.92, lz: -0.4 }), top: 0.93, NOTE: Object.freeze({ lx: 6.2, lz: -0.2 }) }); /* (189: the bar top 1.11 -> 0.93 m) */
  // D3 assets 189 밤결: behind the bar (188 node `bartender`), and his hatch (`hide_in`: he goes down where he stands, facing the back wall)
  const BARTENDER = Object.freeze({ post: Object.freeze({ lx: 7.05, lz: -0.4, yaw: -Math.PI / 2 }), hide: Object.freeze({ lx: 7.225, lz: 4.225, yaw: 0 }), walk: 1.4, downMs: 2800, upMs: 2400 });
  const atBar = (x, z) => { const { lx, lz } = local(x, z); return lx >= 4.2 && lx <= 6.0 && lz >= -4.3 && lz <= 3.1 && !tableAt(x, z); }; /* (review #662: not by the last roulette chair -- a table's place is not the bar's) */
  // D4 걸어서 이송: one caught below walks to the 구치소 among the four -- where they come back along the raid's path (their way
  // there, backwards, searchEnd -> end), ESCORT.gap m ahead of the last of them -- between the second and the third; before they set off, at the exchange's door (the path's
  // end). The server and every screen the same: (raid view { path, arrive, start, searchEnd, end }, now) -> { x, z, yaw, walking, done }
  const ESCORT = Object.freeze({ gap: 1.95 });
  function escortAt(r, now) {
    if (!r || !Array.isArray(r.path) || r.path.length < 2) return null;
    const P = r.path; let len = 0; for (let i = 1; i < P.length; i += 1) len += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
    const walkMs = Math.max(1, r.arrive - r.start); const d = now < r.searchEnd ? len : Math.max(0, Math.min(len, len - ((now - r.searchEnd) / walkMs) * len - ESCORT.gap));
    let left = d; let at = { x: P[0].x, z: P[0].z, yaw: 0 };
    for (let i = 1; i < P.length; i += 1) { const a = P[i - 1]; const b = P[i]; const l = Math.hypot(b.x - a.x, b.z - a.z); if (left <= l || i === P.length - 1) { const k = l ? Math.min(1, Math.max(0, left / l)) : 1; at = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(a.x - b.x, a.z - b.z) }; break; } left -= l; }
    return { x: Math.round(at.x * 100) / 100, z: Math.round(at.z * 100) / 100, yaw: at.yaw, walking: now >= r.searchEnd && now < r.end && d > 0, done: now >= r.end, speed: (len / walkMs) * 1000 };
  }
  return { ROOM, FIXTURES, TABLES, SEATS, SEATS_W, REACH, DOOR, SIGN, RESULTS, BAR, BARTENDER, ESCORT, escortAt, world, local, inRoom, tableAt, atBar, clamp };
}));
