const { test, expect } = require('@playwright/test');
const { shopper, get, post, adminToken, expectNoScriptError } = require('./skin-support');

// 달마루섬 개편 2단계 (gamecenter-notes docs/dalmaru-implementation-20261019.md 0. 원칙 — 단계마다 사용자 확인 대신 자동 검사):
// on the preview island with its walks and buildings, what is drawn blocks and what blocks is drawn, nothing floats or
// sinks, and every door, house and landmark (the cliff fronts, 이웃골, 초승등대, 달끝나루, 툇마루섬 over 윤슬다리, the ridge
// up its stairs) can be walked to from the first spot. Models on (MODELS=1) or the stand-ins (quicker). PC 전용.
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');
test('달마루섬 2단계: 보이는 것 = 막는 것, 뜨거나 묻힌 것 없음, 문·집·명소 모두 걸어서 닿음', async ({ browser, request }) => {
  test.setTimeout(300000);
  /* (12-01: December's plaza decor has no stand-in -- with the models off its circles block with nothing drawn; the decor held 「off」 here) */
  const admin = await adminToken(request); expect((await post(request, '/api/admin/island/decor', admin, { mode: 'off' })).status).toBe(200);
  try {
  const who = await shopper(browser, request, '한바퀴', 0, 'male'); const { page } = who;
  await page.evaluate((models) => {
    localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.islandMap', 'dalmaru');
    if (!models) localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null]))));
  }, Boolean(process.env.MODELS));
  await page.route('**/api/island/map', (route) => route.fulfill({ json: { ok: true, map: 'dalmaru' } })); // (as for an administrator)
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 120000 }).toBe(true);
  expect(await page.evaluate(() => window.IslandTerrain.MAP)).toBe('dalmaru');
  await page.waitForTimeout(process.env.MODELS ? 20000 : 3000); // (the models in)
  const r = await page.evaluate(() => window.PlazaDebug().mapCheck());
  console.log(JSON.stringify(r));
  expect(r.unseen).toEqual([]);
  expect(r.unblocked).toEqual([]);
  expect(r.floating).toEqual([]);
  expect(r.sunk).toEqual([]);
  expect(r.unreachable).toEqual([]);
  expect(r.reachedCells).toBeGreaterThan(30000);
  // 1.10.471 Rapier 1단계 (결정 182 A): on, the models made into its shapes -- the same walk with Rapier judging, and the 박물관 walked at
  // from 16 sides: never into its walls (the circles let 16 tries in, 464)
  expect((await page.evaluate(() => window.PlazaDebug().physics('rapier'))).on).toBe(true);
  expect((await page.evaluate(() => window.PlazaDebug().physics('scan'))).shaped).toBeGreaterThan(100);
  const rr = await page.evaluate(() => window.PlazaDebug().mapCheck()); console.log('RAPIER', JSON.stringify({ cells: rr.reachedCells, unreachable: rr.unreachable }));
  expect(rr.unreachable).toEqual([]); expect(rr.reachedCells).toBeGreaterThan(30000);
  const into = await page.evaluate(() => { const d = window.PlazaDebug(); const M = window.IslandTerrain.MUSEUM; const c = Math.cos(M.yaw); const s = Math.sin(M.yaw); const out = [];
    for (let k = 0; k < 16; k += 1) { const t = (k / 16) * Math.PI * 2; d.teleport(M.x + Math.cos(t) * 9, M.z + Math.sin(t) * 9); const e = d.walkToward(M.x, M.z, 120, 0.12); const dx = e.x - M.x; const dz = e.z - M.z; out.push(+Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - 4.5), Math.max(0, Math.abs(dx * s + dz * c) - 3.6)).toFixed(2)); }
    return out; });
  expect(Math.min(...into), JSON.stringify(into)).toBeGreaterThan(0.4);
  /* (1.10.481 던지고 맞히기: a shield thrown at the 박물관 from 12 m -- Rapier's ray turns it off the wall, well short of the middle) */
  const thrown = await page.evaluate(() => { const d = window.PlazaDebug(); const M = window.IslandTerrain.MUSEUM; const x = M.x + 12; const z = M.z; d.teleport(x, z); const p = d.throwPath('shield', Math.atan2(M.x - x, M.z - z), x, z); return { rapier: p.rapier, bounces: p.bounces, first: Math.hypot(p.path[1].x - M.x, p.path[1].z - M.z) }; });
  expect(thrown.rapier).toBe(true); expect(thrown.bounces, JSON.stringify(thrown)).toBeGreaterThanOrEqual(1); expect(thrown.first, JSON.stringify(thrown)).toBeGreaterThan(2);
  /* (472: the ground in Rapier too -- the long stairs walked up to the top, step by step as the keys make them) */
  const up = await page.evaluate(() => { const d = window.PlazaDebug(); const st = window.IslandTerrain.STAIRS; const at = (k) => [st.x + st.ux * k + st.nx * 1.7, st.z + st.uz * k + st.nz * 1.7]; d.teleport(...at(-2)); const e = d.walkToward(...at(34), 500, 0.12); const top = at(34); return +Math.hypot(e.x - top[0], e.z - top[1]).toFixed(2); });
  expect(up).toBeLessThan(0.5);
  // 482 (문제 기록 1facb261 · b7d82baf): with Rapier, out of the jail cell's door once let out (the body thin by a door, as the circles);
  // the 관공서's white waiting chairs not walked through
  /* (c61c2197 #710: these rooms are entered by the page only -- the server, never told, says 'island' and the page follows it out; its answer's
     space left out while here) */
  const roomsOnly = async (route) => { const r = await route.fetch(); const j = await r.json().catch(() => null); if (j) delete j.space; await route.fulfill({ response: r, json: j ?? undefined }); };
  await page.route('**/api/plaza/state', roomsOnly);
  const rooms = await page.evaluate(async () => {
    const d = window.PlazaDebug(); const J = window.IslandJail; const T = window.IslandTerrain; const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
    const shaped = async () => { for (let k = 0; k < 400 && !window.PlazaReady().shaped; k += 1) await wait(100); return window.PlazaReady().shaped; }; /* (482: the place's shapes before a step; 40 s -- the 8 s cap counts frame time, longer on a slow runner) */
    const times = {}; for (const [space, R] of [['townhall', T.TOWNHALL_ROOM], ['store', window.IslandStore.ROOM], ['fashion', window.IslandFashion.ROOM], ['furniture', window.IslandFurniture.ROOM], ['petshop', window.IslandPetShop.ROOM], ['museum', window.IslandMuseum.ROOM], ['exchange', window.IslandExchange.ROOM], ['den', window.IslandDen.ROOM], ['jail', J.ROOM]]) { d.setSpace(space, R.x, R.z); const t0 = performance.now(); if (!(await shaped())) times[space] = 'timeout'; else times[space] = Math.round(performance.now() - t0); (times.part ||= {})[space] = window.PlazaDebug().physics()?.partTop; }
    { d.setSpace('island', 0, -300); await shaped(); await wait(500); d.setSpace('townhall', T.TOWNHALL_ROOM.x, T.TOWNHALL_ROOM.z); const t0 = performance.now(); await shaped(); times.townhallAgain = Math.round(performance.now() - t0); }
    const C = J.CELL; const stand = J.world(C.stand.lx, C.stand.lz); d.setSpace('jail', stand.x, stand.z); await shaped(); d.setJail({ inmate: 'free' }); await wait(300); d.teleport(stand.x, stand.z); /* (the start in the cell -- a state answer had put me at the room's door now and then) */
    const out = J.world(C.door.lx + C.door.w / 2, C.door.lz - 1.2); const door = J.world(C.door.lx + C.door.w / 2, C.door.lz + 0.6);
    const start = window.PlazaDebug(); if (!J.inCell(start.x, start.z)) return { cell: -1 }; d.walkToward(door.x, door.z, 200, 0.08); const e = d.walkToward(out.x, out.z, 200, 0.08);
    const seat = T.TOWNHALL_ROOM.layout.seats.find((s) => s[0] === 'desk.bank.chair.1.seat'); const ch = T.roomWorld(seat[1], 0.6);
    d.setSpace('townhall', ch.x, ch.z + 2.5); const held = d.walkToward(ch.x, ch.z - 2, 5, 0.08).z - (ch.z + 2.5); await shaped();
    const f = d.walkToward(ch.x, ch.z - 2, 200, 0.08);
    /* (네온 471~481 P1: a room with nothing over its middle got a whole-room column -- the wall's slide went; 45° into the 관공서's west wall, along it) */
    const R = T.TOWNHALL_ROOM; d.teleport(R.x - R.w / 2 + 2.5, R.z + 4); const s0 = window.PlazaDebug(); const sl = d.walkToward(R.x - R.w / 2 - 6, R.z - 2, 200, 0.08);
    return { cell: Math.hypot(e.x - out.x, e.z - out.z), chair: f.z - ch.z, held, times, slide: { along: s0.z - sl.z, x: sl.x - (R.x - R.w / 2) } };
  });
  await page.unroute('**/api/plaza/state', roomsOnly);
  /* (5-2 「x 163」: the page was left in the 관공서 while its steps went over the island -- the server's second 'island' answer took it out as if stuck in a room, keys let go:
     the W just pressed was gone and never pressed again. Out here, as a person is) */
  await page.evaluate(() => window.PlazaDebug().setSpace('island', 0, 236)); await expect.poll(() => page.evaluate(() => [window.PlazaDebug().space, window.PlazaReady().shaped].join()), { timeout: 40000 }).toBe('island,true');
  console.log('ROOMS', JSON.stringify({ chair: rooms.chair, held: rooms.held, times: rooms.times }));
  expect(rooms.cell, 'out of the cell').toBeGreaterThanOrEqual(0); expect(rooms.cell, 'out of the cell').toBeLessThan(0.3);
  expect(rooms.chair, 'stopped before the waiting chair').toBeGreaterThan(0.4);
  console.log('SLIDE', JSON.stringify(rooms.slide)); expect(rooms.slide.x, 'inside the west wall').toBeGreaterThan(0); expect(rooms.slide.along, 'slid along the wall').toBeGreaterThan(1.5);
  console.log('SHAPE_MS', JSON.stringify(rooms.times), 'held', rooms.held); expect(Object.values(rooms.times)).not.toContain('timeout');
  if (process.env.PHYSICS === 'circles') await page.evaluate(() => window.PlazaDebug().physics('circles')); /* (474: Rapier the default -- left on) */
  // (1.10.441 ④ C1) what the server keeps the islanders off -- nature, village, structures -- blocks on the screen too: each one's middle
  const server = (await get(request, '/api/test/island/solids', who.token)).data.solids; expect(server.length).toBeGreaterThan(5000);
  /* (one there but off just now -- the book cart put away -- counts: solidsAt's `any`) */
  const missed = await page.evaluate((list) => { const d = window.PlazaDebug(); return list.filter(([x, z]) => !d.solidsAt(x, z, true)); }, server);
  expect(missed.slice(0, 20)).toEqual([]);
  // 3단계 영웅마루: the donors' 1st and 2nd and the contest's winner carved into the niches -- one stone each
  const N = await page.evaluate(() => window.IslandTerrain.NICHES);
  await page.evaluate(() => window.PlazaDebug().carveStatues([{ rank: 1, name: '일등', look: {} }, { rank: 2, name: '이등', look: {} }, { contest: true, name: '우승', look: {} }], '2026-W42'));
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().carveStatues().map((s) => s.stone)), { timeout: 30000 }).toEqual([true, true, true]);
  const at = await page.evaluate(() => window.PlazaDebug().carveStatues());
  at.forEach((s, k) => expect(Math.hypot(s.x - N[k].x, s.z - N[k].z)).toBeLessThan(1));
  // (5단계) the two waterfalls, their water running
  const fall = () => page.evaluate(() => window.PlazaDebug().environment.water);
  expect((await fall()).falls).toBe(2);
  const f0 = (await fall()).fall; await expect.poll(async () => (await fall()).fall).not.toBe(f0);
  // N1 새 섬 (notes island-expansion §8): far off it, out; walked over 새 섬다리 (no rail or solid in the way), all of it in; on its
  // far side (x 480) the server keeps where one is (ISLAND_RADIUS 540); back over, out again
  const isle = () => page.evaluate(() => window.PlazaDebug().isle2());
  await page.evaluate(() => window.PlazaDebug().teleport(0, 236)); await expect.poll(async () => (await isle()).state).toBe('none');
  await page.evaluate(() => { const d = window.PlazaDebug(); d.teleport(163, 226); d.setCamYaw(-Math.PI / 2); }); await page.waitForTimeout(600);
  /* (run, Shift: CI's ~3 frames a second walked 40 m of the 70 in 40 s) */
  await page.locator('#plazaStage').focus(); await page.keyboard.down('Shift'); await page.keyboard.down('KeyW'); try { await expect.poll(() => page.evaluate(() => window.PlazaDebug().x), { timeout: 90000 }).toBeGreaterThan(230); } catch (error) { /* (5-2 총괄 A: a stop on the bridge -- where, and what is in front, in the output; the test as it was) */ error.message += `\nstuck: ${await page.evaluate(() => { const d = window.PlazaDebug(); return JSON.stringify({ x: d.x, z: d.z, ahead: d.blockerAhead(1, 0), phys: d.physics?.() ?? null }); }).catch((e) => e.message)}`; throw error; } await page.keyboard.up('KeyW'); await page.keyboard.up('Shift');
  expect(await page.evaluate(() => Math.abs(window.PlazaDebug().z - 226))).toBeLessThan(2); /* (straight over -- nothing turned it aside) */
  await expect.poll(async () => (await isle()).state).toBe('full'); expect((await isle()).shown).toBeGreaterThan(5);
  await page.evaluate(() => window.PlazaDebug().teleport(480, 230)); await page.waitForTimeout(2500);
  await expect.poll(async () => (await get(request, '/api/test/plaza-snapshot', who.token)).data.players?.find((p) => p.name === '한바퀴')?.x ?? 0, { timeout: 15000 }).toBeGreaterThan(470);
  await page.evaluate(() => window.PlazaDebug().teleport(0, 236)); await expect.poll(async () => (await isle()).state).toBe('none');
  await expectNoScriptError(page);
  await who.context.close();
  } finally { await post(request, '/api/admin/island/decor', admin, { mode: 'auto' }); }
});
