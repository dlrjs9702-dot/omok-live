const { test, expect } = require('@playwright/test');
const { shopper, post, get, adminToken, intoMall, outOfMall, expectNoScriptError, spaceOn, standAt, serverClock, quietContest } = require('./skin-support');
quietContest(test); // (466: no contest toast over the ones waited for)
const Y = require('../../public/plaza/island-yard.js');

// v1.10.225 마당 꾸미기 (gamecenter-notes docs/yard-20261102.md): the 3층's 「마당」 shelf (bought into the 가구 창고's 「마당」
// tab), a house from the 민원 창구, then in my yard 「마당 꾸미기」 -- three fences end to end, a bench sat on, an arch walked
// through (its posts only block), lamps lit at night; another player sees it all but has no 「마당 꾸미기」; 「마당 넓히기」
// at the 민원 창구 (the room and count before → after), a piece then out at the side; the yard filled to 60 and the frame
// time on 툇마루섬 against the empty yard (one line); the 2층 큰 집 blocks as the 큰 집. PC and phone; SHOT_DIR photos.
test('마당 꾸미기: 3층 마당 진열대 → 내 마당(울타리 잇기·벤치·아치·석등) → 남은 구경만 → 넓히기 → 밤 불빛 · 프레임 비교', async ({ browser, request, isMobile }) => {
  test.setTimeout(1500000);
  const tag = isMobile ? 'm' : 'p';
  const a = await shopper(browser, request, `마당주인${tag}`, 3000000, 'female'); const { page } = a;
  const b = await shopper(browser, request, `구경꾼${tag}`, 0, 'male');
  const again = async (fn) => { for (let k = 0; ; k += 1) { try { return await fn(); } catch (error) { if (k >= 2 || !/ECONNRESET|socket hang up/.test(String(error?.message))) throw error; } } };
  const admin = await again(() => adminToken(request)); const time = (mode) => again(() => request.post('/api/admin/island/time', { headers: { 'X-Session-Token': admin }, data: { mode } }));
  // (the real models only for the photos, SHOT_DIR -- otherwise the island in boxes, far quicker on a slow runner: CI 25 min)
  const real = Boolean(process.env.SHOT_DIR);
  for (const who of [a, b]) { await who.page.evaluate((real) => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); if (real) localStorage.setItem('gc.testRealView', '1'); else localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null])))); }, real); await who.page.reload(); await expect.poll(() => who.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true); }
  const press = async (p = page) => { if (isMobile) await p.locator('#plazaHint').tap(); else { await p.locator('#plazaStage').focus(); await p.keyboard.press('Space'); } };
  const shot = async (name, p = page, wait = 1500) => { if (!process.env.SHOT_DIR) return; await p.waitForTimeout(wait); await p.screenshot({ path: `${process.env.SHOT_DIR}/${test.info().project.name}-${name}.png` }); };
  const goTo = async (p, door, text) => expect.poll(async () => { await p.evaluate((id) => { const d = window.PlazaDebug(); const w = d.doors[id]; if (w) d.teleport(w.x, w.z); else d.place(id); }, door); await p.waitForTimeout(500); return p.locator('#plazaHint').textContent(); }, { timeout: 20000 }).toContain(text);
  const through = async (p, door, text, space) => {
    for (let tries = 0; tries < 4 && await p.evaluate(() => window.PlazaDebug().space) !== space; tries += 1) {
      if (await p.locator('#plazaDialog').isVisible()) await p.locator('#plazaCloseBtn').click();
      await goTo(p, door, text); if (await p.evaluate(() => window.PlazaDebug().space) === space) break;
      await press(p); await expect.poll(() => p.evaluate(() => window.PlazaDebug().space), { timeout: 10000 }).toBe(space).catch(() => {});
    }
    expect(await p.evaluate(() => window.PlazaDebug().space)).toBe(space);
  };
  const toDesk = async () => {
    await through(page, 'townhall', '관공서 들어가기', 'townhall');
    await expect.poll(async () => { await page.evaluate(() => { const c = window.IslandTerrain.plazaProps().seats.find((x) => x.id === 'c-civil'); window.PlazaDebug().teleport(c.x, c.z + 1.1); }); await page.waitForTimeout(400); return page.locator('#plazaHint').textContent(); }, { timeout: 15000 }).toContain('앉아서 민원 창구 업무');
    await press();
  };
  const frames = (p) => p.evaluate(() => new Promise((resolve) => { const times = []; let last = performance.now(); const end = last + 4000; const step = (t) => { times.push(t - last); last = t; if (t < end) requestAnimationFrame(step); else { const avg = times.reduce((n, v) => n + v, 0) / times.length; const d = window.PlazaDebug(); resolve({ avgMs: +avg.toFixed(1), fps: +(1000 / avg).toFixed(1), calls: d.render?.calls, triangles: d.render?.triangles }); } }; requestAnimationFrame(step); }));
  let lot = null;
  try {
    await time('day'); { const th = await b.page.evaluate(() => window.PlazaDebug().doors.townhall); await standAt(request, b, th.x, th.z + 3); } /* (not at the spawn with me: the server never lets one through another -- both stuck there) */
    // 3층 「마당」 진열대: the arch, at its price, into the 가구 창고's 「마당」 tab
    const phoneShort = isMobile && !process.env.SHOT_DIR; /* (CI 정리 결정 251 A, 네온: the phone keeps its touch part -- the rest of the flow once, on PC) */ // (the phone: the arch given, not bought; the edit button and the pad, then stops)
    if (phoneShort) expect((await post(request, '/api/test/home/furniture', a.token, { ids: [Y.goodId('arch')] })).status).toBe(200);
    else {
    await intoMall(page, null, isMobile);
    await expect.poll(async () => { await page.evaluate(() => { const d = window.PlazaDebug(); const l = d.doors['lift:1']; d.teleport(l.x, l.z); }); await page.waitForTimeout(500); return page.locator('#plazaHint').textContent(); }, { timeout: 20000 }).toContain('승강기');
    await press(); await page.locator('#liftCard button[data-floor="3"]').click();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().space), { timeout: 15000 }).toBe('furniture');
    await expect.poll(() => page.evaluate(() => Object.keys(window.PlazaDebug().furniture() || {}).length), { timeout: 15000 }).toBe(64); // (16 + 4 + the yard's 12 + the week's 6; v1.10.318 the 텃밭, the yard's 13th; v1.10.319 111b's 25)
    const W = await page.evaluate(() => { const F = window.IslandFurniture; const s = F.YARD_SLOTS.find((x) => x.good === 'yard_arch__plain'); const w = F.world(s.lx, s.lz); return F.clamp(w.x, w.z); });
    await expect.poll(async () => { await page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), [W.x, W.z]); await page.waitForTimeout(500); return page.locator('#plazaHint').textContent(); }, { timeout: 20000 }).toContain('꽃 아치');
    await page.evaluate(() => window.PlazaDebug().setCamYaw(-Math.PI / 2)); await shot('shop-shelf-view', page, 2500); await press(); await expect(page.locator('#furnitureCard')).toContainText('20,000P'); await expect(page.locator('#furnitureCard')).toContainText('마당 물건이에요');
    await shot('shop-shelf', page, 800);
    await page.locator('#furnitureCard button', { hasText: '사기' }).click(); await expect(page.locator('#furnitureCard')).toBeHidden({ timeout: 15000 });
    if (isMobile) await page.locator('#gameMenuBtn').tap(); else await page.locator('#gameMenuBtn').click();
    await page.locator('#furnitureStorageBtn').click(); await page.locator('#furnitureStorage .storageTabs button[data-tab="yard"]').click();
    await expect(page.locator('#furnitureStorage .furniturePiece')).toHaveText(['꽃 아치']); await page.locator('#plazaCloseBtn').click();
    await expect.poll(async () => { await page.evaluate(() => { const d = window.PlazaDebug(); const l = d.doors['lift:3']; d.teleport(l.x, l.z); }); await page.waitForTimeout(500); return page.locator('#plazaHint').textContent(); }, { timeout: 20000 }).toContain('승강기');
    await press(); await page.locator('#liftCard button[data-floor="1"]').click(); await expect.poll(() => page.evaluate(() => window.PlazaDebug().space), { timeout: 15000 }).toBe('store');
    await outOfMall(page);
    }
    // a house from the 민원 창구 (a free lot); 「마당 넓히기」 shows once there is one
    await toDesk(); await expect(page.locator('#yardGrowBtn')).toBeHidden();
    await page.locator('#homeApplyBtn').click(); const open = page.locator(`#homeCard .homeLots button[data-lot="${isMobile ? 'lot8' : 'lot7'}"]:not([disabled])`); /* (총괄 225 검토: an open lot for the photos, not lot 1 under the station) */ const free = (await open.count()) ? open : page.locator('#homeCard .homeLots button:not([disabled])').first(); lot = await free.getAttribute('data-lot'); await free.click();
    await page.locator('#homeCard button', { hasText: '신청하기' }).click(); await expect(page.locator('#homeCard')).toBeHidden({ timeout: 15000 });
    await through(page, 'room:exit', '나가기', 'island');
    const L = Y.lotById(lot); const pieces = (await post(request, '/api/test/home/furniture', a.token, { ids: ['fence_wood', 'fence_wood', 'fence_wood', 'bench', 'lantern_stone', 'garden_light', 'flowerbed', 'fence_stone'].map(Y.goodId) })).data.pieces;
    // the empty yard's frames (the line's first half)
    const stand = (lx, lz) => page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), [Y.world(L, lx, lz).x, Y.world(L, lx, lz).z]);
    // (v1.10.230 울타리 마을: from far off -- the 관공서, 350 m -- in by a warp: the server took the one long step for a stale pose and
    // put me back at the hall's door, CI #376; the steps within the yard stay teleports)
    const arrive = (lx, lz) => page.evaluate(([x, z]) => window.PlazaWarp(x, z), [Y.world(L, lx, lz).x, Y.world(L, lx, lz).z]);
    await arrive(0, -7); await page.evaluate((yaw) => window.PlazaDebug().setCamYaw(yaw), L.yaw + Math.PI); await page.waitForTimeout(3000); const empty = await frames(page); /* (v1.10.277: settled in 3 s) */
    // in my yard: 「마당 꾸미기」 (the button; on a PC Y too)
    await stand(-4.25, -2.25); await expect(page.locator('#yardEditBtn')).toBeVisible({ timeout: 10000 });
    if (isMobile) await page.locator('#yardEditBtn').tap(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyY'); }
    const edit = page.locator('#yardEdit'); const status = edit.locator('[role="status"]'); await expect(edit).toBeVisible();
    await expect(edit.locator('.furniturePiece')).toHaveCount(9); // (the arch bought and the eight)
    const at = async () => (await status.getAttribute('data-at')).split(',').map(Number);
    const tap = (label) => edit.getByRole('button', { name: label, exact: true }).evaluate((el) => el.click()); // (v1.10.233, 검토: a slow runner's actionability checks took 4~8 s a click)
    // which way each arrow goes on the yard's grid (the camera held while decorating)
    const ARROWS = ['왼쪽으로', '오른쪽으로', '안쪽으로', '앞쪽으로']; let way = null;
    const placeAt = async (uid, lx, lz, rot = 0) => {
      await edit.locator(`.furniturePiece[data-uid="${uid}"]`).evaluate((el) => el.click());
      if (!way) { way = {}; for (const k of ARROWS) { const [x0, z0] = await at(); await tap(k); const [x1, z1] = await at(); way[k] = [x1 - x0, z1 - z0]; } }
      // (the taps for each axis in one call, not a round trip each)
      for (let pass = 0; pass < 3; pass += 1) {
        const [x, z] = await at();
        for (const [axis, d] of [[0, lx - x], [1, lz - z]]) { const n = Math.round(Math.abs(d) / 0.25); const k = ARROWS.find((k) => way[k][axis] && Math.sign(way[k][axis]) === Math.sign(d)); if (n && k) await edit.getByRole('button', { name: k, exact: true }).evaluate((el, n) => { for (let i = 0; i < n; i += 1) el.click(); }, n); }
        const [x1, z1] = await at(); if (Math.abs(x1 - lx) < 1e-6 && Math.abs(z1 - lz) < 1e-6) break;
      }
      for (let r = (await at())[2]; r !== rot; r = (r + 1) % 4) await tap('돌리기');
      await expect(status).not.toContainText('밖이에요'); await edit.getByRole('button', { name: '놓기', exact: true }).evaluate((el) => el.click());
      await expect.poll(async () => ((await get(request, '/api/home', a.token)).data.lots.find((l) => l.id === lot).yard || []).some((p) => p.uid === uid && p.x === lx && p.z === lz), { timeout: 15000 }).toBe(true);
      await expect(edit).toBeVisible();
      await expect(edit.locator(`.furniturePiece[data-uid="${uid}"]`)).toContainText('놓음', { timeout: 15000 }); // (v1.10.233, 검토: the window made again after a placing -- the next piece from the new list, not the old one under it)
    };
    const by = (shape) => pieces.filter((p) => p.id === Y.goodId(shape));
    // (v1.10.277 시험 정리 2차: the window places the first fence and the arch -- arrows, turning, 놓기, the list made again; the
    // rest at the same spots by the yard's own API, as the trophy and the 60 below -- 9 placings by taps were minutes on CI)
    const put = async (p, x, z, rot = 0) => { const r = await post(request, '/api/home/yard', a.token, { uid: p.uid, id: p.id, x, z, rot }); expect(r.status, JSON.stringify(r.data)).toBe(200); };
    const fences = by('fence_wood'); await placeAt(fences[0].uid, -4.25, -0.5, 1); for (const [k, f] of fences.entries()) if (k) await put(f, -4.25, -0.5 + k, 1); // (end to end along the side: their posts shared)
    if (phoneShort) { await expectNoScriptError(page); await a.context.close(); await b.context.close(); return; } /* (CI 정리 결정 251 A, 네온: the phone keeps its touch part -- the rest of the flow once, on PC) */ // (the clock and the lot put back in finally)
    await put(by('bench')[0], -3, -3.75, 0); /* (in the front yard, facing the walk) */ await put(by('lantern_stone')[0], 1.5, 4); await put(by('garden_light')[0], -2.5, 4.25);
    const arch = (await get(request, '/api/island/furniture/mine', a.token)).data.pieces.find((p) => p.id === Y.goodId('arch')); await placeAt(arch.uid, 4.25, 0, 1);
    await page.locator('#plazaCloseBtn').click();
    // seen in 3D: the batches, what blocks (the arch's middle free, its posts not), the bench's seats
    await expect.poll(() => page.evaluate((id) => window.PlazaDebug().yards().lots.find((l) => l.id === id)?.n, lot), { timeout: 15000 }).toBe(7);
    const mid = Y.world(L, 4.25, 0); const archPost = Y.solidsOf(L, { id: Y.goodId('arch'), x: 4.25, z: 0, rot: 1 })[0];
    expect(await page.evaluate(([x, z]) => window.PlazaDebug().solidAt(x, z, 0.25), [mid.x, mid.z])).toBe(false);
    expect(await page.evaluate(([x, z]) => window.PlazaDebug().solidAt(x, z, 0), [archPost.x, archPost.z])).toBe(true);
    const fenceMid = Y.world(L, -4.25, 0); expect(await page.evaluate(([x, z]) => window.PlazaDebug().solidAt(x, z, 0), [fenceMid.x, fenceMid.z])).toBe(true);
    await stand(0.75, -8.5); await page.evaluate((yaw) => { const d = window.PlazaDebug(); d.setCamYaw(yaw); d.setCamPitch?.(0.35); }, L.yaw + Math.PI); await shot('yard-day');
    const seat = (await page.evaluate(() => window.PlazaDebug().yards().seats))[0]; await page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), [seat.x, seat.z]);
    await expect.poll(() => spaceOn(page, `seat:${seat.id}`, isMobile), { timeout: 10000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().act().sitting), { timeout: 10000 }).toBeTruthy(); await page.evaluate((yaw) => { const d = window.PlazaDebug(); d.setCamYaw(yaw); d.setCamPitch?.(0.2); }, L.yaw + Math.PI * 1.1); await shot('yard-bench');
    await page.evaluate(() => window.PlazaDebug().standUpNow()); await expect.poll(() => page.evaluate(() => window.PlazaDebug().act().sitting)).toBeFalsy();
    // another player: the same yard, no 「마당 꾸미기」
    await expect.poll(() => b.page.evaluate((id) => window.PlazaDebug().yards().lots.find((l) => l.id === id)?.n, lot), { timeout: 20000 }).toBe(7);
    await b.page.evaluate(([x, z, yaw]) => { const d = window.PlazaDebug(); d.teleport(x, z); d.setCamYaw(yaw); }, [Y.world(L, -4.25, -2.25).x, Y.world(L, -4.25, -2.25).z, L.yaw + Math.PI * 1.2]);
    await b.page.waitForTimeout(1500); await expect(b.page.locator('#yardEditBtn')).toBeHidden(); await shot('yard-visitor', b.page);
    // (v1.10.251 기록의 탑 트로피, docs/gamehall-ranking-board-20261103.md §3-1) the week's 1st of 지뢰찾기 중급 (a 1 s clear by the API),
    // the week settled as from next week: its gold trophy in the storage with its plate, a letter from the 게임관; placed in my
    // yard, the visitor sees it (its plate's words; with the real models its gold and written plate too)
    { const g = (await post(request, '/api/solo/minesweeper/new', a.token, { level: 'intermediate' })).data; const first = (await post(request, '/api/solo/minesweeper/act', a.token, { id: g.id, action: 'open', x: 8, y: 8 })).data;
      const mines = new Set((await post(request, '/api/test/solo/peek', a.token, { ageMs: 1000 })).data.mines);
      let cells = first.view?.cells || null; /* (v1.10.277: a cell the flood already opened not asked again -- 256 calls were most of a minute on CI) */
      for (let i = 0; i < 256; i += 1) if (!mines.has(i) && !(cells && cells[i] >= 0)) { const r = (await post(request, '/api/solo/minesweeper/act', a.token, { id: g.id, action: 'open', x: i % 16, y: Math.floor(i / 16) })).data; cells = r.view.cells; if (r.view.status === 'won') break; } }
    await post(request, '/api/test/solo/settle', a.token, { now: (await serverClock(request)).now + 7 * 86400000 }); /* (466 결정 186 A: the server's clock, not this one) */
    const trophy = (await get(request, '/api/island/furniture/mine', a.token)).data.pieces.find((p) => p.id === 'yard_trophy_mines__gold');
    expect(trophy?.plate).toMatch(/^지뢰 탐정 · 마당주인/);
    expect((await get(request, '/api/island/mail', a.token)).data.letters.some((l) => l.from === 'gamehall' && l.text.includes('지뢰 탐정 금 트로피'))).toBe(true);
    { const yardNow = (await get(request, '/api/home', a.token)).data.lots.find((l) => l.id === lot).yard || []; let placed = null;
      for (let lz = 1; lz <= 4 && !placed; lz += 0.5) for (const lx of [3, 2, -1, 0.5]) { const q = { uid: trophy.uid, id: trophy.id, x: lx, z: lz, rot: 0 }; if (placed || Y.placeError(q, yardNow, L, 1, 1)) continue; const r = await post(request, '/api/home/yard', a.token, q); if (r.status === 200) placed = q; }
      expect(placed, '트로피 놓을 자리').not.toBe(null);
      await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().yards().trophies.find((t) => t.id === 'yard_trophy_mines__gold')?.plate || ''), { timeout: 20000 }).toMatch(/^지뢰 탐정 · 마당주인/);
      if (real) { await expect.poll(() => b.page.evaluate(() => { const t = window.PlazaDebug().yards().trophies.find((x) => x.id === 'yard_trophy_mines__gold'); return t && [t.model, t.metal, t.plateDrawn]; }), { timeout: 30000 }).toEqual([true, 'e8b53a', true]);
        const w = Y.world(L, placed.x + 1.3, placed.z + 1.8); /* (beside it: the visitor not in front of it) */ await b.page.evaluate(([x, z, yaw]) => { const d = window.PlazaDebug(); d.teleport(x, z); d.setCamYaw(yaw); d.setCamPitch?.(0.3); }, [w.x, w.z, L.yaw]); await shot('yard-trophy', b.page, 2500); }
    }
    // 「마당 넓히기」: room and count before → after; then a piece out at the side
    await toDesk(); await page.locator('#yardGrowBtn').click(); const card = page.locator('#homeCard');
    const a0 = Y.areaOf(L, 1, 1); const a1 = Y.areaOf(L, 1, 2);
    await expect(card).toContainText(`지금 마당 ${a0} m² → 넓히면 ${a1} m²`); await expect(card).toContainText('놓을 수 있는 물건 24 → 40개'); await shot('yard-grow', page, 600);
    const before = (await get(request, '/api/points', a.token)).data.balance; await card.locator('button', { hasText: '넓히기 · 100,000P' }).click();
    await expect(card).toBeHidden({ timeout: 15000 }); expect((await get(request, '/api/points', a.token)).data.balance).toBe(before - 100000);
    await through(page, 'room:exit', '나가기', 'island');
    const side = (() => { for (let lz = 0; lz < 3; lz += 0.25) for (const lx of [-9.25, -9.5, 9.25, 9.5]) { /* (v1.10.230: the fence 18 m across at first, 22 made bigger -- the strip between) */ const p = { uid: 'x', id: Y.goodId('fence_stone'), x: lx, z: lz, rot: 1 }; if (Y.placeError(p, [], L, 1, 1) && !Y.placeError(p, [], L, 1, 2)) return [lx, lz]; } return null; })();
    expect(side, '넓히기 1로 생긴 옆 칸').not.toBe(null);
    await arrive(side[0] > 0 ? 4.75 : -4.75, -2.25); await expect(page.locator('#yardEditBtn')).toBeVisible({ timeout: 10000 }); await page.locator('#yardEditBtn').click(); await expect(edit).toBeVisible();
    way = null; await placeAt(by('fence_stone')[0].uid, side[0], side[1], 1); await page.locator('#plazaCloseBtn').click();
    // night: the stone lantern and the garden light lit (the loader's glow, as the windows)
    expect(await page.evaluate(() => window.IslandAssets.REGISTRY['yard.lantern_stone'].nightGlow)).toBe(true);
    // filled to 60 (level 3): the frame line against the empty yard
    await post(request, '/api/test/yard', a.token, { level: 3 });
    const more = (await post(request, '/api/test/home/furniture', a.token, { ids: [...Array(51)].map(/* (v1.10.251: 9 placed with the trophy; trophies have no plain good) */(_, i, all, s = Y.SHAPES.filter((k) => !Y.ITEMS[k].trophy && !Y.ITEMS[k].store /* (386: the storehouse is built, not a good) */)) => Y.goodId(s[i % s.length])) })).data.pieces;
    let yard = (await get(request, '/api/home', a.token)).data.lots.find((l) => l.id === lot).yard; const box = Y.boxOf(L, 1, 3);
    await stand(-4.75, -2.25); await page.waitForTimeout(800);
    for (const p of more) {
      let done = false;
      for (let lz = box[2]; lz < box[3] && !done; lz += 0.5) for (let lx = box[0]; lx < box[1] && !done; lx += 0.5) {
        const q = { uid: p.uid, id: p.id, x: Y.snap(lx), z: Y.snap(lz), rot: 0 }; if (Y.placeError(q, yard, L, 1, 3)) continue;
        const r = await post(request, '/api/home/yard', a.token, q); if (r.status === 200) { yard = r.data.yard; done = true; }
      }
    }
    expect(yard.length).toBe(60);
    await expect(page.locator('#yardEditBtn')).toBeVisible(); // (60 placed: the count the server lets)
    await expect.poll(() => page.evaluate((id) => window.PlazaDebug().yards().lots.find((l) => l.id === id)?.n, lot), { timeout: 20000 }).toBe(60);
    await arrive(0, -7); await page.evaluate((yaw) => window.PlazaDebug().setCamYaw(yaw), L.yaw + Math.PI); await page.waitForTimeout(3000); const full = await frames(page);
    await shot('yard-full');
    await time('night'); await expect.poll(() => page.evaluate(() => window.PlazaDebug().projects().night), { timeout: 30000 }).toBe(true);
    await arrive(0, -7); await page.evaluate((yaw) => window.PlazaDebug().setCamYaw(yaw), L.yaw + Math.PI); await shot('yard-night', page, 2500);
    await time('day');
    console.log(`YARD-FPS ${test.info().project.name} 빈 마당 ${empty.avgMs} ms (${empty.fps} fps, draw ${empty.calls}) → 60개 ${full.avgMs} ms (${full.fps} fps, draw ${full.calls})`);
    test.info().annotations.push({ type: 'yard-fps', description: `${empty.avgMs} → ${full.avgMs} ms` });
    expect(full.avgMs, '마당 60개로 프레임이 눈에 띄게 떨어지지 않음').toBeLessThan(empty.avgMs * 1.5 + 8);
    // the 2층 큰 집 (R8 4) blocks as the 큰 집 did -- three growths, each the next day
    await toDesk();
    for (let n = 0; n < 3; n += 1) { expect((await post(request, '/api/home/upgrade', a.token, {})).status).toBe(200); await post(request, '/api/test/home/next-day', a.token, {}); }
    expect((await get(request, '/api/home', a.token)).data.mine.stage).toBe(4);
    await page.locator('#islandPlaceCloseBtn').click(); await through(page, 'room:exit', '나가기', 'island');
    await expect.poll(() => page.evaluate((id) => window.PlazaDebug().homes()[id], lot), { timeout: 15000 }).toMatch(/:4:false$/);
    expect(await page.evaluate(([x, z]) => window.PlazaDebug().solidAt(x, z, 0), [L.x + Math.sin(L.yaw) * 2, L.z + Math.cos(L.yaw) * 2])).toBe(true);
    const mail = (await get(request, '/api/island/mail', a.token)).data; expect(mail.letters.some((l) => l.from === 'office' && /마당 물건 \d+개를 창고에/.test(l.text))).toBe(true); // (the bigger house stood on some)
  } finally {
    await time('auto'); await post(request, '/api/test/home/release', a.token, {}).catch(() => {}); await post(request, '/api/test/yard', a.token, { level: 1 }).catch(() => {});
  }
  await expectNoScriptError(page); await a.context.close(); await b.context.close();
});

// v1.10.318 마당 농사 F1 + 집 손보기 (public/plaza/island-farm.js, notes docs/yard-farming-20261109.md·gather-must-ideas-20261114.md): a
// house and a 텃밭 set up as the server would have them, then the screen -- SPACE at an empty cell, a seed sown from the dialog
// (its mound drawn), grown (the server's clock moved on), 거두기 into the bag; the 「손보기 상자」 by the door: a kind put in;
// a week missed: the house weathered; the yard's weeds: one pulled with SPACE. PC and phone; SHOT_DIR photos.
test('마당 농사·집 손보기: 텃밭 칸 SPACE → 심기 → 다 자라면 거두기 · 손보기 상자 넣기 · 허름함 · 마당 잡초 뽑기', async ({ browser, request, isMobile }) => {
  test.skip(isMobile && !process.env.SHOT_DIR, 'PC 한 번 -- 폰에서는 같은 흐름 (CI 정리 결정 251 A, 네온)'); /* (CI 정리 결정 251 A, 네온: the phone keeps its touch part -- the rest of the flow once, on PC) */
  test.setTimeout(420000);
  const T = require('../../public/plaza/island-terrain.js'); const H = require('../../public/plaza/island-home.js');
  const tag = isMobile ? 'm' : 'p'; const a = await shopper(browser, request, `농부${tag}`, 300000, 'female'); const { page, token } = a;
  const real = Boolean(process.env.SHOT_DIR);
  await page.evaluate((real) => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); if (real) localStorage.setItem('gc.testRealView', '1'); }, real);
  await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
  const press = async () => { if (isMobile) await page.locator('#plazaHint').tap(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); } };
  const shot = async (name, wait = 1500) => { if (!process.env.SHOT_DIR) return; await page.waitForTimeout(wait); await page.screenshot({ path: `${process.env.SHOT_DIR}/${test.info().project.name}-farm-${name}.png` }); };
  /* (that very prompt -- every empty cell's reads the same: the scene's own `near` is the one asked for) */
  const goTo = async (door, text) => expect.poll(async () => { await page.evaluate((id) => { const d = window.PlazaDebug(); d.yardFarm(); const w = d.doors[id]; if (w) d.teleport(w.x, w.z); }, door); await page.waitForTimeout(500); const near = await page.evaluate(() => window.PlazaDebug().yardFarm().near); return near === door ? page.locator('#plazaHint').textContent() : `near ${near}`; }, { timeout: 20000 }).toContain(text);
  const bag = async (itemId) => ((await get(request, '/api/island/bag', token)).data.items || []).filter((e) => e.itemId === itemId).reduce((n, e) => n + (e.qty || 1), 0);
  let lot = null;
  try {
    // a house (the 민원 창구's way) and a 텃밭 in its yard
    const th = await page.evaluate(() => window.PlazaDebug().doors.townhall); await standAt(request, a, th.x, th.z); expect((await post(request, '/api/island/townhall/enter', token, {})).status).toBe(200);
    lot = (await get(request, '/api/home', token)).data.lots.find((l) => l.owner === null).id; expect((await post(request, '/api/home/apply', token, { lot, roof: 'blue' })).status).toBe(200);
    const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await standAt(request, a, ex.x, ex.z); await post(request, '/api/island/townhall/leave', token, {});
    const L = Y.lotById(lot); const bed = (await post(request, '/api/test/home/furniture', token, { ids: [Y.goodId('farm_bed')] })).data.pieces[0];
    let spot = null; const b = Y.boxOf(L, 1, 1); for (let lz = b[2] + 2; lz < b[3] - 1.5 && !spot; lz += 0.5) for (let lx = b[0] + 2; lx < b[1] - 2 && !spot; lx += 0.5) { const p = { uid: 'q', id: bed.id, x: Y.snap(lx), z: Y.snap(lz), rot: 0 }; if (!Y.placeError(p, [], L, 1, 1) && lz > 3) spot = p; }
    const near = Y.world(L, spot.x, spot.z - 1.6); await standAt(request, a, near.x, near.z);
    expect((await post(request, '/api/home/yard', token, { uid: bed.uid, x: spot.x, z: spot.z, rot: 0 })).status).toBe(200);
    await post(request, '/api/test/island/give', token, { itemId: 'seed_carrot', qty: 2 });
    // SPACE at an empty cell: the seed from the dialog
    await goTo(`bed:${bed.uid}:0`, '빈 칸 · 씨앗 심기'); await press();
    const dialog = page.locator('#plazaDialog'); await expect(dialog.locator('.farmCard')).toBeVisible(); await dialog.locator('.farmActions button', { hasText: '당근' }).click();
    await expect(page.locator('#toast')).toContainText('당근 씨앗을 심었어요'); expect(await bag('seed_carrot')).toBe(1);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().yardFarm().drawn), { timeout: 20000 }).toBeGreaterThanOrEqual(2); /* (the mound and the box) */
    await shot('sown');
    // grown: 거두기 into the bag
    await post(request, '/api/test/home/farm-time', token, { ms: 13 * 3600000 });
    await goTo(`bed:${bed.uid}:0`, '당근 · 거두기'); await press(); await dialog.locator('.farmActions button', { hasText: '거두기' }).click();
    await expect(page.locator('#toast')).toContainText('당근 3개를 거뒀어요'); expect(await bag('crop_carrot')).toBe(3);
    // (576) the whole bed at once: four seeds for six empty cells, then all four reaped -- the same amounts a cell
    await post(request, '/api/test/island/give', token, { itemId: 'seed_carrot', qty: 3 });
    await goTo(`bed:${bed.uid}:0`, '빈 칸 · 씨앗 심기'); await press(); await dialog.locator('.farmAll input').check(); await shot('all');
    await dialog.locator('.farmActions button', { hasText: '당근' }).click();
    await expect(page.locator('#toast')).toContainText('당근 씨앗을 4칸에 심었어요. 씨앗이 떨어졌어요. 빈 칸이 2개 남았어요.'); expect(await bag('seed_carrot')).toBe(0);
    await post(request, '/api/test/home/farm-time', token, { ms: 13 * 3600000 });
    await goTo(`bed:${bed.uid}:0`, '당근 · 거두기'); await press(); await dialog.locator('.farmActions button', { hasText: '모두 거두기 (4칸)' }).click();
    await expect(page.locator('#toast')).toContainText('4칸에서 당근 12개를 거뒀어요.'); expect(await bag('crop_carrot')).toBe(15);
    expect(await page.evaluate(() => window.IslandFeel.shown().map((w) => w.text))).toContain('쏙!');
    // the 「손보기 상자」: weeds put in
    await post(request, '/api/test/island/give', token, { itemId: 'weed', qty: 12 });
    await goTo('upkeep:box', '손보기 상자'); await press(); await expect(dialog.locator('.upkeepCard')).toBeVisible();
    await expect(dialog.locator('.upkeepCount').first()).toContainText('잡초 0 / 30'); await shot('box');
    await dialog.locator('.upkeepRow button', { hasText: '잡초 넣기' }).click(); await expect(page.locator('#toast')).toContainText('12개 넣었어요');
    expect((await get(request, '/api/home', token)).data.upkeep.given.weed).toBe(12);
    // a week missed: weathered for everyone; the yard's weeds grown, one pulled
    await post(request, '/api/test/home/farm-time', token, { weeks: 2, days: 1 });
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().yardFarm().shabbyMeshes), { timeout: 20000 }).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().yardFarm().doors.filter((k) => k.startsWith('yardweed:')).length), { timeout: 20000 }).toBe(3);
    const weed = (await page.evaluate(() => window.PlazaDebug().yardFarm().doors)).find((k) => k.startsWith('yardweed:'));
    { const d = H.doorOf(L, 1); await standAt(request, a, d.x, d.z - 2); } await shot('shabby', 2500);
    const weeds0 = await bag('weed'); await goTo(weed, '잡초 뽑기'); await press();
    await expect.poll(() => bag('weed'), { timeout: 15000 }).toBe(weeds0 + 1);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().yardFarm().doors.filter((k) => k.startsWith('yardweed:')).length), { timeout: 20000 }).toBe(2);
    // (1.10.351 Codex 341-350 P1: a weathered house's box opens, its 고치기 row in it -- it threw before)
    await goTo('upkeep:box', '손보기 상자'); await press(); await expect(dialog.locator('.upkeepRepair')).toBeVisible(); await page.locator('#plazaCloseBtn').click(); /* (1.10.418 U4: the head ✕ -- no bottom 닫기) */
    // 1.10.348 4b: two weeks missed -- 낡음: 139's overlay on the house, its leaning fence blocks; 145's cockroaches about it (8),
    // their legs turned; 「벌레 흐리게」 (☰) the dots; 부서짐: the next overlay, the December dressing off, 15
    const F = require('../../public/plaza/island-farm.js'); const size = H.stageOf(1).house;
    await expect.poll(() => page.evaluate((id) => window.PlazaDebug().houseLook(id), lot), { timeout: 30000 }).toMatchObject({ decay: 'worn', decayModel: true });
    { const [x, z] = F.decaySolids(size, 'worn')[1]; const c = Math.cos(L.yaw); const s = Math.sin(L.yaw); expect(await page.evaluate(([px, pz]) => window.PlazaDebug().solidAt(px, pz, 0), [L.x + x * c + z * s, L.z - x * s + z * c])).toBe(true); }
    await expect.poll(() => page.evaluate((k) => window.PlazaDebug().bugs().find((s) => s.key === k), `yard:${lot}`), { timeout: 20000 }).toMatchObject({ n: 8, dim: false });
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().bugs()[0]?.legs || 0), { timeout: 30000 }).toBeGreaterThan(0);
    await shot('worn-bugs', 2500);
    await page.evaluate(() => { const t = document.getElementById('bugsDimToggle'); t.checked = true; t.dispatchEvent(new Event('change')); });
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().bugs()[0]?.dim), { timeout: 10000 }).toBe(true);
    // (「오늘 알림」, the day's first look -- off in tests unless asked: asked here, the homes broadcast's look brings it up)
    await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); localStorage.setItem('gc.testTodayNotice', '1'); for (const k of Object.keys(localStorage)) if (k.startsWith('gc.todayNotice.')) localStorage.removeItem(k); });
    await post(request, '/api/test/home/farm-time', token, { level: 3 }); /* (its 'homes' broadcast draws it again) */
    await expect.poll(() => page.evaluate((id) => window.PlazaDebug().houseLook(id), lot), { timeout: 30000 }).toMatchObject({ decay: 'broken', dress: false });
    await expect(page.locator('#plazaDialog .todayNotice')).toContainText('내 집 · 부서짐', { timeout: 20000 }); await expect(page.locator('#plazaDialog .todayNotice')).toContainText('수리비 20,000P'); await shot('today-notice', 800);
    await page.locator('#plazaCloseBtn').click(); /* (349 A: the window's own 닫기 only) */
    await expect.poll(() => page.evaluate((k) => window.PlazaDebug().bugs().find((s) => s.key === k)?.n, `yard:${lot}`), { timeout: 20000 }).toBe(15);
    await expectNoScriptError(page);
  } finally { if (lot) await post(request, '/api/test/home/release', token, { lot }).catch(() => {}); await a.context.close(); }
});

// 1.10.386 마당 창고 (사용자 결정 19~21·24·32, assets 160): built at the 관공서 (its button), placed in my yard, its door's SPACE opens it -- my bag's
// carrots in, some back out, a tool not offered; everyone's screen draws it (its roof the house's colour)
test('마당 창고: 관공서에서 짓기 → 마당에 놓기 → 문 앞 SPACE → 넣기·하나만 꺼내기 · 도구는 안 보임', async ({ browser, request, isMobile }) => {
  test.skip(isMobile, 'PC 한 번 -- 폰에서는 같은 흐름 (CI 정리 결정 251 A, 네온)'); /* (CI 정리 결정 251 A, 네온: the phone keeps its touch part -- the rest of the flow once, on PC) */
  test.setTimeout(300000);
  const T = require('../../public/plaza/island-terrain.js');
  const tag = isMobile ? 'm' : 'p'; const a = await shopper(browser, request, `창고${tag}`, 300000, 'female'); const { page, token } = a;
  await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); });
  await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
  const press = async () => { if (isMobile) await page.locator('#plazaHint').tap(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); } };
  let lot = null;
  try {
    const th = await page.evaluate(() => window.PlazaDebug().doors.townhall); await standAt(request, a, th.x, th.z); expect((await post(request, '/api/island/townhall/enter', token, {})).status).toBe(200);
    lot = (await get(request, '/api/home', token)).data.lots.find((l) => l.owner === null).id; expect((await post(request, '/api/home/apply', token, { lot, roof: 'green' })).status).toBe(200);
    const before = (await get(request, '/api/points', token)).data.balance;
    const built = await post(request, '/api/home/storehouse/build', token, { to: 1 }); expect(built.status).toBe(200); expect(built.data.slots).toBe(20);
    expect(before - (await get(request, '/api/points', token)).data.balance).toBe(100000); /* (10만, 결정 19) */
    const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await standAt(request, a, ex.x, ex.z); await post(request, '/api/island/townhall/leave', token, {});
    const L = Y.lotById(lot); let spot = null; const b = Y.boxOf(L, 1, 1);
    for (let lz = b[2] + 2; lz < b[3] - 1.5 && !spot; lz += 0.5) for (let lx = b[0] + 2; lx < b[1] - 2 && !spot; lx += 0.5) { const p = { uid: 'storehouse', id: Y.STORE.idOf(1), x: Y.snap(lx), z: Y.snap(lz), rot: 0 }; if (!Y.placeError(p, [], L, 1, 1) && lz > 3) spot = p; }
    const near = Y.world(L, spot.x, spot.z - 2.4); await standAt(request, a, near.x, near.z);
    expect((await post(request, '/api/home/yard', token, { uid: 'storehouse', x: spot.x, z: spot.z, rot: 0 })).status).toBe(200);
    await post(request, '/api/test/island/give', token, { itemId: 'crop_carrot', qty: 7 }); await post(request, '/api/test/island/give', token, { itemId: 'bread', qty: 1 });
    // its door: SPACE -> the window
    await expect.poll(async () => { await page.evaluate(() => { const d = window.PlazaDebug(); d.yardFarm(); const w = d.doors['storehouse:door']; if (w) d.teleport(w.x, w.z); }); await page.waitForTimeout(500); return page.locator('#plazaHint').textContent(); }, { timeout: 30000 }).toContain('마당 창고 열기');
    await press(); const dialog = page.locator('#plazaDialog'); await expect(dialog).toContainText('작은 나무 창고 · 0/20칸');
    await expect(dialog.locator('.storeCan button[data-dir="put"]', { hasText: '빵' })).toHaveCount(0); /* (an errand thing not offered) */
    await dialog.locator('.storeCan button[data-dir="put"]', { hasText: '당근' }).click(); await expect(dialog).toContainText('1/20칸');
    await dialog.locator('.storeIn .storeRow', { hasText: '당근' }).locator('button', { hasText: '하나만' }).click(); await expect(dialog.locator('.storeIn')).toContainText('×6');
    const s = (await get(request, '/api/home/storehouse', token)).data.storehouse; expect(s.items.map((e) => [e.itemId, e.qty])).toEqual([['crop_carrot', 6]]);
    expect(((await get(request, '/api/island/bag', token)).data.items || []).filter((e) => e.itemId === 'crop_carrot').reduce((n, e) => n + e.qty, 0)).toBe(1);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().storehouses?.() || []), { timeout: 20000 }).toContainEqual(expect.objectContaining({ lot, model: `yard.storehouse_1.green` }));
    await expectNoScriptError(page);
  } finally { if (lot) await post(request, '/api/test/home/release', token, { lot }).catch(() => {}); await a.context.close(); }
});