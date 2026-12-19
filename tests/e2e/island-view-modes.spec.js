const { test, expect } = require('@playwright/test');
const { shopper, post, get, standAt, holdTool, pressFishArrows, expectNoScriptError, serverClock } = require('./skin-support');
const T = require('../../public/plaza/island-terrain.js'); const DAL = T.MAP === 'dalmaru';

// V1 시점 (gamecenter-notes docs/view-modes-20261029.md, 사용자 「밖에선 3인칭이 기본에 1인칭을 선택할 수 있게. 집, 관공서
// 등 집 안에선 1인칭이 기본에 3인칭을 선택할 수 있게」): out on the island the third by default -- 「👁 시점」 / V the first
// (at my eyes, my body hidden, W walks where I look); indoors the first by default; the third chosen there is kept for
// indoors, the outside's choice for outside. PC and phone. (v1.10.237, B7: the one-time notice on this first island; the first
// person's fishing, PC)
// (2026-11-20: the real 수확제 (11-20~26) -- its 「이야기 책에 새 행사 이야기가 생겼어요」 toast lay over 「시점」 in the layout check. The festival's
// clock held before it for that test, back after every test here)
test.afterEach(async ({ request }) => { await post(request, '/api/test/festival/clock', null, { at: 0 }); });
test('시점: 밖 3인칭 기본 → 1인칭, 실내 1인칭 기본, 밖·안 따로 기억', async ({ browser, request, isMobile }) => {
  test.setTimeout(process.env.CI ? 300000 : 180000);
  expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2026-11-12T12:00:00+09:00') })).status).toBe(200);
  const who = await shopper(browser, request, isMobile ? '시점m' : '시점', 0, 'female'); const { page } = who;
  await page.evaluate((shots) => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.testRealView', '1'); localStorage.removeItem('gc.view.out'); localStorage.removeItem('gc.view.in'); if (!shots) localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null])))); }, Boolean(process.env.SHOT_DIR));
  expect((await post(request, '/api/test/notices', who.token, { on: true })).status).toBe(200); // (문제 기록 1103 4: the one-time 섬 소식 -- its seen kept: unit island-notice-server)
  await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  const view = () => page.evaluate(() => window.PlazaDebug().view());
  const shot = async (name) => { if (process.env.SHOT_DIR) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOT_DIR}/${test.info().project.name}-view-${name}.png` }); } };
  await expect(page.locator('#plazaDialogTitle')).toHaveText('섬 소식', { timeout: 15000 }); /* (277 B ①: 📢 drawn) */ await shot('notice');
  await page.locator('#plazaDialog').getByRole('button', { name: '알겠어요' }).click(); await expect(page.locator('#plazaDialog')).toBeHidden();
  if (isMobile) { // (297 사용자 「핸드폰에서 시점 버튼이 안보여」: 360 · 412 · a fold open × 메신저 × 대회 띠 -- 「시점」 over nothing, pressed itself)
    const size = page.viewportSize(); const bad = [];
    for (const width of [360, 412, 884]) {
      await page.setViewportSize({ width, height: 900 });
      for (const m of [false, true]) for (const band of [false, true]) {
        bad.push(...await page.evaluate(([m, band]) => {
          const $ = (id) => document.getElementById(id); $('islandMessengerTab').classList.toggle('hidden', !m); const bar = $('contestBar'); bar.textContent = '🏆 내일 13:30 · 두더지 잡기 대회'; bar.classList.toggle('hidden', !band);
          const v = $('islandViewTab').getBoundingClientRect(); const out = []; const at = `${innerWidth} 메신저${m ? 'O' : 'X'} 띠${band ? 'O' : 'X'}`;
          for (const id of ['gameMenuBtn', 'islandChatTab', 'islandMessengerTab', 'contestBar']) { const r = $(id).getBoundingClientRect(); if (r.width && !(r.right <= v.left || v.right <= r.left || r.bottom <= v.top || v.bottom <= r.top)) out.push(`${at}: ${id}`); }
          const hit = document.elementFromPoint(v.left + v.width / 2, v.top + v.height / 2); if (!v.width || hit !== $('islandViewTab')) out.push(`${at}: ${hit?.id || hit?.className || 'none'}`);
          return out;
        }, [m, band]));
        if (process.env.SHOT_DIR && m && band) await page.screenshot({ path: `${process.env.SHOT_DIR}/${test.info().project.name}-view-btn-${width}.png` });
      }
    }
    await page.setViewportSize(size); await page.evaluate(() => { document.getElementById('islandMessengerTab').classList.add('hidden'); document.getElementById('contestBar').classList.add('hidden'); });
    expect(bad).toEqual([]);
  }
  const toggle = async () => { if (isMobile) await page.locator('#islandViewTab').click(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyV'); } };
  // outside: the third, then the first -- at my eyes, my body hidden, 75°
  expect(await view()).toMatchObject({ mode: 'third', side: 'out', body: true });
  await shot('out-third');
  await toggle(); await expect.poll(async () => (await view()).mode).toBe('first');
  const fp = await view(); expect(fp.body).toBe(false); expect(fp.fov).toBe(70); expect(fp.eye).toBeGreaterThan(0.8); expect(fp.eye).toBeLessThan(2);
  await expect(page.locator('#toast')).toContainText('1인칭');
  await shot('out-first');
  if (!isMobile) { // (v1.10.210, as the third: the arrows walk -- ↑ where I look, → a side step, the look kept; W/A/S/D turn the look)
    const at = () => page.evaluate(() => [window.PlazaDebug().x, window.PlazaDebug().z]); const hold = async (key) => { await page.locator('#plazaStage').focus(); await page.keyboard.down(key); await page.waitForTimeout(700); await page.keyboard.up(key); await page.waitForTimeout(300); };
    let a = await at(); const { yaw } = await view(); await hold('KeyW');
    let b = await at(); let moved = Math.hypot(b[0] - a[0], b[1] - a[1]);
    expect(moved).toBeGreaterThan(0.3); expect(((b[0] - a[0]) * -Math.sin(yaw) + (b[1] - a[1]) * -Math.cos(yaw)) / moved).toBeGreaterThan(0.9);
    a = b; await hold('KeyD'); b = await at(); moved = Math.hypot(b[0] - a[0], b[1] - a[1]);
    expect(moved).toBeGreaterThan(0.3); expect(((b[0] - a[0]) * Math.cos(yaw) + (b[1] - a[1]) * -Math.sin(yaw)) / moved).toBeGreaterThan(0.9); expect(Math.abs((await view()).yaw - yaw)).toBeLessThan(0.02);
    a = b; await hold('ArrowRight'); b = await at();
    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThan(0.05); expect(Math.abs((await view()).yaw - yaw)).toBeGreaterThan(0.3); // (D: the look turns, I stay)
  }
  // a talk in the first: face to face -- the view turned to them (no talk camera), my body still hidden; closed, the first on
  const dialog = page.locator('#plazaDialog'); const talking = async () => /talkMode/.test(await dialog.getAttribute('class') || '');
  await expect.poll(async () => {
    if (!await talking()) { await post(request, '/api/test/island/free-residents', who.token, {}); await page.evaluate(async () => { const w = window.PlazaDebug().wanderers.find((o) => o.visible && !o.held && o.speed < 0.2); /* (1.10.326 흔들림 §6: one drawn where the server has them) */ if (w) { await window.PlazaWarp(w.x + 1.3, w.z); window.PlazaDebug().talkResident(w.n); } }); await page.waitForTimeout(900); }
    return talking();
  }, { timeout: 120000, intervals: [300] }).toBe(true);
  await expect.poll(async () => Math.abs((await page.evaluate(() => window.PlazaDebug().talkAim()))?.x ?? 9), { timeout: 10000 }).toBeLessThan(0.2); /* (their eyes in the middle of the screen -- the figure drawn, not the walker's reckoned spot: v1.10.210 local phone run, one held while walking drawn a step behind) */
  expect(await view()).toMatchObject({ mode: 'first', body: false, fov: 64 });
  await shot('talk-first');
  await expect.poll(async () => { if (await talking()) await page.evaluate(() => document.getElementById('plazaDialog').close()); await page.waitForTimeout(400); return await talking() ? 'talking' : await page.evaluate(() => window.PlazaDebug().talkAim()); }, { timeout: 30000 }).toBe(null); /* (흔들림 3차: the open poll asks again -- a late answer reopened it after close; shut till it stays shut, as talk-camera framed()) */ await expect.poll(async () => (await view()).fov).toBe(70); expect(await view()).toMatchObject({ mode: 'first', fov: 70 });
  // (문제 기록 1103 3 「의자에 앉았을 때도 1인칭이 유지되게」) seated: the first kept, the eyes lower, the look held within ±100°
  // of the seat's way; stood up, the first still
  {
    const standEye = (await view()).eye;
    const seat = await page.evaluate(() => { const d = window.PlazaDebug(); const taken = d.takenSeats(); const n = d.doors['den:note']; const free = (s) => !(n && Math.hypot(s.x - n.x, s.z - n.z) < 3); /* (478 CI: the day's 접힌 쪽지 on a bench -- its SPACE before the seat's) */ return d.seats.filter((s) => !taken[s.id] && !s.anyDir && !s.counter && !String(s.id).includes(':') && !String(s.id).startsWith('pm-') && free(s)); });
    let k = 0; await expect.poll(async () => { const t = seat[k++ % seat.length]; await page.evaluate(([x, z, yaw]) => window.PlazaWarp(x + Math.sin(yaw) * 1.2, z + Math.cos(yaw) * 1.2), [t.x, t.z, t.yaw]); await page.waitForTimeout(800); return page.locator('#plazaHint').textContent(); }, { timeout: 30000 }).toContain('앉기'); /* (흔들림 3차: a seat whose SPACE is its own -- something else by it (a 쪽지, a door) the next one) */
    if (isMobile) await page.locator('#plazaHint').click(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); }
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().act().sitting)).toBe(true);
    await expect.poll(async () => (await view()).eye, { timeout: 8000 }).toBeLessThan(standEye - 0.2); expect((await view()).mode).toBe('first');
    /* (1.10.336 사용자 「앉으면 화면이 고정되는데 … 평소랑 같이 돌아볼 수 있게」: seated, the look turns all the way round -- past 1103 3's ±100°) */
    const y0 = await page.evaluate(() => window.PlazaDebug().view().yaw);
    if (!isMobile) { await page.locator('#plazaStage').focus(); await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(2500); await page.keyboard.up('ArrowLeft'); await page.waitForTimeout(400); }
    else { await page.evaluate(() => window.PlazaDebug().setCamYaw(window.PlazaDebug().view().yaw + 2.6)); await page.waitForTimeout(400); }
    const turned = await page.evaluate((a) => Math.abs(window.PlazaDebug().view().yaw - a), y0);
    expect(turned).toBeGreaterThan((100 * Math.PI) / 180 + 0.2); expect(await page.evaluate(() => window.PlazaDebug().act().sitting)).toBe(true);
    await shot('sit-first');
    await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyW'); await expect.poll(() => page.evaluate(() => window.PlazaDebug().act().sitting)).toBe(false);
    expect((await view()).mode).toBe('first');
  }
  // (문제 기록 1104 G 「1인칭 시점에서 낚시 시작하면 1인칭으로 낚시 계속 이어지게 해」, PC -- the phone's arrows tapped, the same
  // scene code) cast in the first: the first through the wait, the bite, the catch and after; the line from the rod in my hand
  if (!isMobile) {
    expect((await post(request, '/api/test/island/give', who.token, { itemId: 'fishing_rod', qty: 1 })).status).toBe(200);
    const pierAt = (k, side) => (DAL ? { x: T.PIER.x + T.PIER.ux * k - T.PIER.uz * side, z: T.PIER.z + T.PIER.uz * k + T.PIER.ux * side } : { x: T.PIER.x + side, z: T.PIER.z + k });
    const tourists = ((await get(request, '/api/test/island/events')).data.events || []).filter((e) => e.type === 'photo' && e.npc).map((e) => e.npc);
    const spots = DAL ? [[7, 0], [7, -1.3], [7, 1.3], [9, 0], [5, -1.3]].map(([k, s]) => pierAt(k, s)) : [pierAt(9, 0)];
    const fishAt = spots.find((p) => Math.min(99, ...tourists.map((t) => Math.hypot(t.x - p.x, t.z - p.z))) >= 4) || spots[0];
    await page.evaluate((p) => window.PlazaWarp(p.x, p.z), fishAt);
    await holdTool(page, 'fishing_rod');
    await expect(page.locator('#plazaHint')).toHaveText('SPACE · 낚시', { timeout: 15000 });
    await page.locator('#plazaStage').focus(); await page.keyboard.press('Space');
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().fishing()?.phase), { timeout: 10000 }).toMatch(/cast|wait/);
    expect((await view()).mode).toBe('first');
    if (process.env.SHOT_DIR) { expect(await page.evaluate(() => window.PlazaDebug().fpHeld().of)).toBe('rod'); await page.waitForTimeout(2500); await shot('fishing-wait'); } // (the models on: the rod in my hand, the line from its tip; off -- CI -- no model to hold)
    await expect.poll(async () => {
      if (!(await page.evaluate(() => window.PlazaDebug().fishing()?.phase))) { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); return 'cast again'; }
      await page.evaluate(() => window.PlazaDebug().fishBiteNow(12)); return page.locator('#plazaHint').textContent();
    }, { timeout: 40000, intervals: [1500] }).toMatch(/^입질! 화살표/);
    expect((await view()).mode).toBe('first');
    expect((await post(request, '/api/test/fish/bite', who.token, { species: 'mackerel', slack: 20000 })).data.ok).toBe(true);
    await pressFishArrows(page, false);
    if (process.env.SHOT_DIR) await expect.poll(() => page.evaluate(() => window.PlazaDebug().fpHeld().of), { timeout: 8000, intervals: [100] }).toBe('catch').catch(() => {}); // (the fish in my hand, held up as a tool is -- photos only; on PC it is late at times, the shots then without it)
    if (process.env.SHOT_DIR) for (const k of [1, 2]) { await page.waitForTimeout(k === 1 ? 150 : 500); await page.screenshot({ path: `${process.env.SHOT_DIR}/${test.info().project.name}-view-fishing-catch-${k}.png` }); }
    await expect.poll(async () => ((await get(request, '/api/island/bag', who.token)).data.items || []).find((e) => e.itemId === 'fish_mackerel')?.qty || 0, { timeout: 10000 }).toBe(1);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().fishing()), { timeout: 10000 }).toBe(null);
    expect((await view()).mode).toBe('first');
  }
  // the 관공서 (V2, docs/view-v2-interiors-20261108.md 5: every room): the first by default, its ceiling and front wall in it;
  // my house: the first by default, the third chosen there kept for indoors
  const th = await page.evaluate(() => window.PlazaDebug().doors.townhall); await standAt(request, who, th.x, th.z);
  const space = () => page.evaluate(() => window.PlazaDebug().space);
  const enter = async (door, want, now = space) => { // (pressed once, then waited for: inside, one stands by the way out -- a second press would leave)
    for (let tries = 0; tries < 8 && await now() !== want; tries += 1) {
      await page.evaluate(([id, k]) => { const d = window.PlazaDebug(); const w = d.doors[id]; if (w) d.teleport(w.x, w.z); else d.place?.(id); /* (the 박물관's door is an event's) */ if (k) d.setCamYaw?.(d.view().yaw + Math.PI / 2); }, [door, tries]); await page.waitForTimeout(400); /* (the first: SPACE only within 60° of where I look -- a quarter turn each try) */
      if (isMobile) await page.locator('#plazaHint').click().catch(() => {}); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); }
      await expect.poll(now, { timeout: 8000 }).toBe(want).catch(() => {});
    }
    expect(await now()).toBe(want);
  };
  await enter('townhall', 'townhall');
  await expect.poll(async () => (await view())).toMatchObject({ side: 'in', mode: 'first', body: false });
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().roomLids().townhall)).toBe(true); await shot('townhall-first');
  await toggle(); await expect.poll(async () => (await view()).mode).toBe('third'); await expect.poll(() => page.evaluate(() => window.PlazaDebug().roomLids().townhall)).toBe(false); /* (474: the lid goes with the next frame) */ await shot('townhall-third');
  await toggle(); await expect.poll(async () => (await view()).mode).toBe('first'); // (indoors back to the first for the rooms below)
  { // (총괄 #424 검토) the 민원 창구 in the first: sat at its window, its paper open; closed -- stood up, the first again
    await page.evaluate(() => { const c = window.IslandTerrain.plazaProps().seats.find((x) => x.id === 'c-civil'); const d = window.PlazaDebug(); d.teleport(c.x, c.z + 1.1); d.setCamYaw?.(0); });
    await expect(page.locator('#plazaHint')).toContainText('앉아서 민원 창구 업무', { timeout: 10000 });
    if (isMobile) await page.locator('#plazaHint').click(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); }
    await expect(page.locator('#islandPlaceDialog.counterMode')).toBeVisible({ timeout: 10000 }); await shot('townhall-counter');
    await page.locator('#islandPlaceCloseBtn').click();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().act().sitting)).toBe(false);
    await expect.poll(async () => (await view())).toMatchObject({ side: 'in', mode: 'first', body: false }); await shot('townhall-counter-after');
  }
  const lot = (await get(request, '/api/home', who.token)).data.lots.find((l) => l.owner === null).id;
  expect((await post(request, '/api/home/apply', who.token, { lot, roof: 'blue' })).status).toBe(200);
  try {
    await enter('room:exit', 'island');
    expect(await view()).toMatchObject({ side: 'out', mode: 'first' }); // (outside's own choice)
    for (const sp of ['jail', 'museum']) { // (V2: the 구치소 and the 박물관 the same -- the first with its ceiling, the third without)
      await enter(sp, sp);
      await expect.poll(async () => (await view()).mode).toBe('first'); await expect.poll(() => page.evaluate((k) => window.PlazaDebug().roomLids()[k], sp)).toBe(true); await shot(`${sp}-first`);
      await toggle(); await expect.poll(async () => (await view()).mode).toBe('third'); await expect.poll(() => page.evaluate((k) => window.PlazaDebug().roomLids()[k], sp)).toBe(false); /* (474: the lid goes with the next frame) */ await shot(`${sp}-third`);
      await toggle(); await expect.poll(async () => (await view()).mode).toBe('first');
      if (sp === 'museum' && process.env.SHOT_DIR) { // (총괄 #424 검토, a photo) the aquarium's big tank in the first, close by its glass: its fish seen through it
        const room = () => page.evaluate(() => window.PlazaDebug().museum()?.room);
        expect((await post(request, '/api/test/island/give', who.token, { itemId: 'fish_mackerel', qty: 1, meta: { size: 99 } })).status).toBe(200);
        await page.evaluate(() => { const M = window.IslandMuseum; const w = M.world(M.TALK.lx, M.TALK.lz); window.PlazaDebug().teleport(w.x, w.z); }); await page.waitForTimeout(1500);
        expect([200, 409]).toContain((await post(request, '/api/island/museum/donate', who.token, { itemId: 'fish_mackerel' })).status); /* (409: a bigger one shown already) */
        await enter('museum:go:aquarium', 'aquarium', room);
        await expect.poll(() => page.evaluate(() => window.PlazaDebug().museum().slots.fish_mackerel?.shown), { timeout: 15000 }).toBe(true);
        await page.evaluate(() => { const M = window.IslandMuseum; const t = M.worldIn('aquarium', M.TANK.lx, M.TANK.lz); const me = M.worldIn('aquarium', M.TANK.lx, M.TANK.lz - 2.9); const d = window.PlazaDebug(); d.teleport(me.x, me.z); d.setCamYaw(Math.atan2(-(t.x - me.x), -(t.z - me.z))); });
        await shot('museum-tank');
        await enter('museum:go:hall:aquarium', 'hall', room);
      }
      await enter(`${sp}:exit`, 'island');
    }
    await enter(`home:${lot}`, 'home');
    await expect.poll(async () => (await view())).toMatchObject({ side: 'in', mode: 'first', body: false });
    // (a desk with a snow globe, a coffee table with the radio -- in again: the room as the server has it)
    const [desk, globe, table, radio, box] = (await post(request, '/api/test/home/furniture', who.token, { ids: ['desk__oak', 'xmas_snow_globe__plain', 'coffee_table__oak', 'radio__red', 'insect_case__oak'] })).data.pieces.map((p) => p.uid);
    for (const [uid, x, z] of [[desk, -1.5, 2.5], [globe, -1.85, 2.5], [box, -1.3, 2.5], [table, 1.5, 2.5], [radio, 1.5, 2.5]]) /* (assets 86: the tabletop 곤충 상자 on the desk) */ expect((await post(request, '/api/home/place', who.token, { uid, x, z, rot: 0 })).status).toBe(200);
    await enter('home:exit', 'island'); await enter(`home:${lot}`, 'home');
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().lid()?.visible)).toBe(true); // (the ceiling, the walls up to it)
    { // (Codex 검토 5차 P3-6) the ceiling built again and again: its old pieces let go -- the GPU's count stays
      const geos = () => page.evaluate(() => window.PlazaDebug().render?.geometries);
      await page.evaluate(() => window.PlazaDebug().lid(3.6)); await page.waitForTimeout(500); const before = await geos();
      for (let k = 0; k < 6; k += 1) { await page.evaluate((h) => window.PlazaDebug().lid(h), k % 2 ? 3.6 : 4.0); await page.waitForTimeout(300); }
      await page.evaluate(() => window.PlazaDebug().lid(null)); await page.waitForTimeout(500); expect(await geos()).toBeLessThanOrEqual(before + 4);
    }
    await shot('home-first');
    { // (v1.10.239 「집 안쪽 칸 나누는 부분이 이상해」) the front in the first: a wall to the ceiling, not the low one and the night over it
      await page.evaluate((id) => { const d = window.PlazaDebug(); const w = window.IslandHome.world(window.IslandHome.lotById(id), 0, 0); d.teleport(w.x, w.z); }, lot); await page.waitForTimeout(500);
      await page.evaluate(() => { const d = window.PlazaDebug(); d.setCamYaw?.(d.view().yaw + Math.PI); }); await page.waitForTimeout(800);
      expect((await page.evaluate(() => window.PlazaDebug().whatAt(0.5, 0.2)))[0]?.layer, '1인칭 실내 앞벽').toBe('lid');
    }
    if (process.env.SHOT_DIR) { await page.evaluate(() => window.PlazaDebug().setCamYaw?.(window.PlazaDebug().view().yaw)); for (const h of [3.6, 4.0]) { await page.evaluate((h) => window.PlazaDebug().lid(h), h); await page.evaluate(() => { const d = window.PlazaDebug(); d.setCamYaw(d.view().yaw); }); await shot(`home-ceil-${h}`); } await page.evaluate(() => window.PlazaDebug().lid(null)); }
    // 꾸미기: the room from above while it is open, the first again when closed
    await page.locator('#homeEditBtn').click(); await expect(page.locator('#homeEdit')).toBeVisible(); await expect.poll(async () => (await view()).mode).toBe('third');
    await page.evaluate(() => document.getElementById('plazaDialog').close()); await expect.poll(async () => (await view()).mode).toBe('first');
    await toggle(); await expect.poll(async () => (await view()).mode).toBe('third');
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().lid()?.visible)).toBe(false); // (the third as before)
    await shot('home-third');
    await enter('home:exit', 'island');
    expect(await view()).toMatchObject({ side: 'out', mode: 'first' });
    await toggle(); await expect.poll(async () => (await view()).mode).toBe('third');
    await enter(`home:${lot}`, 'home');
    expect(await view()).toMatchObject({ side: 'in', mode: 'third' }); // (indoors' own, kept)
    expect(await page.evaluate(() => [localStorage.getItem('gc.view.out'), localStorage.getItem('gc.view.in')])).toEqual(['third', 'third']);
  } finally { await post(request, '/api/test/home/release', who.token, {}); }
  await expectNoScriptError(page); await who.context.close();
});

// 366 로딩 화면 (notes docs/install-button-20261118.md): the first island entry after 「게임 접속」 (its flag) -- the island picture,
// 「섬으로 가는 중…」, the bar and a tip over the page, lifted once the island runs smooth (20 s at most). PC and phone.
/* (1-B B1 캐릭터 투명: a mesh of mine whose vertex shader does not build -- its own log kept (not the link's line), the mesh drawn plain;
   the real view -- the test view never draws my body, so its shader never builds) */
test('B1: 안 만들어지는 셰이더의 내 몸 조각은 그냥 칠해 그림 (투명 아님)', async ({ browser, request }) => {
  test.setTimeout(180000);
  const who = await shopper(browser, request, '비원', 0, 'female'); const { page } = who;
  try {
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); }); await page.reload();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    expect(await page.evaluate(() => window.PlazaDebug().breakMe())).toBeTruthy();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().myPlain()), { timeout: 20000 }).toBeGreaterThan(0);
    expect((await page.evaluate(() => window.PlazaDebug().glFail())).last.vs).toContain('b1-test');
    /* (#758 review P2: a mesh that takes up the failed program later -- three's cache, no second error -- drawn plain too) */
    const [plain, fails] = await page.evaluate(() => [window.PlazaDebug().myPlain(), window.PlazaDebug().glFail().n]);
    expect(await page.evaluate(() => window.PlazaDebug().breakMe())).toBeTruthy();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().myPlain()), { timeout: 10000 }).toBeGreaterThan(plain);
    expect((await page.evaluate(() => window.PlazaDebug().glFail())).n, 'the same program again: no new error').toBe(fails);
  } finally { await who.context.close(); }
});

test('로딩 화면: 게임 접속 뒤 처음 섬에 들어갈 때 그림·제목·막대·팁이 덮였다가 걷힌다', async ({ browser, request, isMobile }) => {
  test.setTimeout(240000); /* (CI #688: the swap and ground steps added -- the reload's check ran past 120 s on a slow runner) */
  const who = await shopper(browser, request, isMobile ? '로딩m' : '로딩', 0, 'female'); const { page } = who;
  // (368 로딩 안정화, 사용자 「로딩창 중 다 안정화 되고 넘어가게」: one ground picture held back 3 s -- out of the resource cache, so it
  // comes from the network -- and the cover stays up until it is in; the old rule lifted on 1.5 s of quiet with the ground bare)
  // (468: held until the checks below are done, not 3 s -- entering is quicker now and a busy page answered one check 12 s late, CI #623)
  let releasedAt = 0; let release = () => {}; const held = new Promise((r) => { release = () => { releasedAt ||= Date.now(); r(); }; }); const HOLD = '**/assets/island/ground-v2/cover-a.png*';
  await who.context.route(HOLD, async (route) => { await held; await route.continue(); });
  await page.evaluate(async () => { for (const k of await caches.keys()) { const c = await caches.open(k); for (const r of await c.keys()) if (r.url.includes('/ground-v2/cover-a.png')) await c.delete(r); } localStorage.removeItem('gc.testClassic'); sessionStorage.setItem('gc.coverNext', '1'); });
  await page.reload();
  const cover = page.locator('#loadingCover');
  await expect(cover).toBeVisible({ timeout: 15000 }); await expect(cover.locator('.loadingTitle')).toHaveText('섬으로 가는 중…');
  await expect(page.locator('#loadingTip')).toContainText('💡', { timeout: 10000 });
  expect(await cover.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none'); /* (never takes a click) */
  // 1.10.467 로딩 화면 (결정 181): the step line is a real step (n/4), one card at a time -- a tap the next --, whole on the screen above
  // nothing it hides (the bar and the step line over it), the same on a phone
  await expect(page.locator('#loadingStep')).toHaveText(/^[1-4]\/4 (받기|모델|땅·충돌 준비|입장)$/);
  const card = page.locator('#loadingCards'); await expect(card).toBeVisible({ timeout: 10000 });
  const kind = await card.getAttribute('data-kind'); await card.click(); await expect(card).not.toHaveAttribute('data-kind', kind);
  { const vp = page.viewportSize(); const c = await card.boundingBox(); const bar = await page.locator('.loadingBar').boundingBox();
    expect(c.x >= 0 && c.x + c.width <= vp.width + 1 && c.y + c.height <= vp.height + 1, '카드가 화면 안').toBe(true); expect(c.y, '진행 줄 아래').toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(await card.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(15); }
  await expect.poll(() => page.evaluate(() => window.PlazaReady?.()?.running ?? false), { timeout: 60000 }).toBe(true);
  expect(await page.evaluate(() => window.PlazaReady().ready)).toBe(false); await expect(cover).toBeVisible(); /* (the picture still held: not ready, still covered) */
  release();
  await expect(cover).toBeHidden({ timeout: 40000 });
  expect(releasedAt, '덮개는 붙잡힌 땅 그림이 온 뒤에야 걷힘').toBeGreaterThan(0);
  expect(await page.evaluate(() => window.PlazaReady())).toMatchObject({ running: true, textures: 0, ready: true });
  { const t = await page.evaluate(() => window.LoadingTimes); const ph = await page.evaluate(() => window.PlazaDebug().physics()); console.log(`LOADTIME ${isMobile ? 'phone' : 'pc'} ${JSON.stringify(t)} rapier ${JSON.stringify({ on: ph.on, loadMs: ph.loadMs, readyMs: ph.readyMs, shapeMs: ph.shapeMs, onAt: ph.onAt })}`); /* (the stage table: CI's log) */
    /* (474 결정 206: Rapier on -- the cover's 「땅·충돌 준비」 ended only once its world stood) */
    if (process.env.PHYSICS !== 'circles') { expect(ph.on).toBe(true); if (t['땅·충돌 준비']) expect(t['땅·충돌 준비']).toBeGreaterThanOrEqual(ph.onAt - 50) /* (the step's end is the frame's own time, taken as it began -- Rapier's end, in a timer of that same frame, may come a few ms after it: one frame of slack) */; }
    const order = ['shown', '받기', '모델', '땅·충돌 준비', '입장', 'lifted'].map((k) => t[k]); expect(order.every((v, i) => Number.isFinite(v) && (!i || v >= order[i - 1])), JSON.stringify(t)).toBe(true); expect(t.timedOut).toBeUndefined(); }
  if (process.env.PHYSICS !== 'circles') { /* (문제 기록 0946e771 「벽을 뚫고 출발해」: a model swapped in near me -- its stand-in or Low gone -- shaped for walking at once, ahead of the slow pass's two) */
    await expect.poll(async () => { const w = await page.evaluate(() => window.PlazaDebug().physics('swap')); return w.swaps > 0 && w.soon === 0 && w.attached; }, { timeout: 60000 }).toBe(true);
    const w = await page.evaluate(() => window.PlazaDebug().physics('swap')); expect(w.made, JSON.stringify(w)).toBe(w.meshes); }
  await expect(page.locator('#loadingCards')).toBeHidden();
  await who.context.unroute(HOLD);
  /* (f7349bc3 땅 투명: a ground program that does not link is told 문제 기록 and built again -- the ground drawn without going in and out) */
  const told = page.waitForRequest((r) => r.url().includes('/api/client/report') && (r.postData() || '').includes('[gl] ground'), { timeout: 30000 });
  await page.evaluate(() => window.PlazaDebug().breakGround());
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().glFail()), { timeout: 30000 }).toMatchObject({ ground: 1, heals: 1, runnable: true });
  await told; await page.waitForTimeout(1500); expect(await page.evaluate(() => window.PlazaDebug().glFail())).toMatchObject({ ground: 1, runnable: true });
  // a reload (not after 「게임 접속」): only the short cover -- no tip -- and only while not ready
  await page.reload(); await expect.poll(() => page.evaluate(() => { const r = window.PlazaReady?.(); return r ? { running: r.running, textures: r.textures, files: r.files, compiled: r.compiled, physics: r.physics, ready: r.ready } : { ready: false }; }), { timeout: 60000 }).toMatchObject({ ready: true }); /* (what holds it, if it does) */
  await expect(cover).toBeHidden({ timeout: 15000 }); expect(await page.locator('#loadingTip').isVisible()).toBe(false);
  await expectNoScriptError(page); await who.context.close();
});

// 1.10.369 (사용자 「이벤트 누르면 그 공지창이 뜨게 해」): the island event's chip on the top is a button -- its card (the admin's words, from when
// to when) held open till 닫기. PC and phone.
test('섬 이벤트 칩: 누르면 그 공지 카드가 뜨고 닫기로 닫힘', async ({ browser, request, isMobile }) => {
  test.setTimeout(process.env.CI ? 180000 : 90000);
  const who = await shopper(browser, request, isMobile ? '칩m' : '칩', 0, 'female'); const { page } = who;
  await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); }); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  const admin = await require('./skin-support').adminToken(request);
  const opened = await post(request, '/api/admin/island-events', admin, { kind: 'sell', target: 'weed', mult: 3, minutes: 30, text: '잡초 값이 3배예요!' }); expect(opened.status, JSON.stringify(opened.data)).toBe(200);
  const id = opened.data.list.find((e) => e.target === 'weed' && !e.closedAt).id;
  try {
    const chip = page.locator('#islandEventLine .islandEventItem').first(); await expect(chip).toContainText('잡초', { timeout: 30000 });
    await expect(page.locator('#islandEventBand')).toBeHidden({ timeout: 15000 }); /* (흔들림 2차, 원인 모름: the opening band gone first -- waited for, not 7.5 s) */ await chip.click();
    const band = page.locator('#islandEventBand'); await expect(band).toBeVisible(); await expect(band).toContainText('잡초 값이 3배예요!'); await expect(band).toContainText(/\d{2}:\d{2} ~ \d{2}:\d{2}/);
    if (isMobile) expect((await chip.boundingBox()).height).toBeGreaterThanOrEqual(43);
    await band.locator('.islandEventClose').click(); await expect(band).toBeHidden();
  } finally { await post(request, '/api/admin/island-events/end', admin, { id }); }
  await expectNoScriptError(page); await who.context.close();
});

// 1.10.369 N1b §6 가려도 내 캐릭터 보이기 (사용자 「거려지는 곳 근처만 투명처리」): in 별마루섬's 숲속 a tree on the line from the camera to me opens
// the hole round me (on 1, a circle of the screen); the first person has none. PC and phone.
test('가려도 내 캐릭터 보이기: 숲속에서 나무가 가리면 내 둘레만 뚫리고, 1인칭에서는 꺼짐', async ({ browser, request, isMobile }) => {
  test.setTimeout(process.env.CI ? 240000 : 150000);
  const who = await shopper(browser, request, isMobile ? '숲속m' : '숲속', 0, 'female'); const { page } = who;
  await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.testRealView', '1'); localStorage.removeItem('gc.view.out'); }); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  // a spot in the wood where a tree stands between the camera and me: tried in turn over the 숲속 squares
  const spots = []; for (let x = 300; x <= 440; x += 12) for (let z = 120; z <= 330; z += 12) if (T.isle2Zone?.(x, z) === 'deep' && T.walkable(x, z)) spots.push([x, z]);
  let found = null;
  for (const [x, z] of spots.slice(0, 40)) { await page.evaluate(async ([x, z]) => { await window.PlazaWarp(x, z); }, [x, z]); await page.waitForTimeout(700); if ((await page.evaluate(() => window.PlazaSee()))?.blocked) { found = [x, z]; break; } }
  expect(found, '나무에 가리는 숲속 자리').not.toBeNull();
  await expect.poll(() => page.evaluate(() => window.PlazaSee().on), { timeout: 5000 }).toBe(1); expect((await page.evaluate(() => window.PlazaSee())).faded, '별마루섬은 반투명 없이 구멍 (결정 328)').toBe(0);
  const s = await page.evaluate(() => window.PlazaSee()); expect(s.radius).toBeGreaterThan(30); expect(s.depth).toBeGreaterThan(2);
  /* (1.10.371 §3 숲의 빛·공기: in the wood its fog nearer, the leaves falling, and by day the shafts -- at night the fireflies) */
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().forestAir().wood), { timeout: 15000 }).toBeGreaterThan(0.2);
  const air = await page.evaluate(() => ({ ...window.PlazaDebug().forestAir(), phase: window.PlazaDebug().time().phase }));
  expect(air.fogFar, JSON.stringify(air)).toBeLessThan(165); expect(air.fogNear).toBeLessThan(65); if (T.seasonAt(found[0], found[1], (await serverClock(request)).now) === 'winter') /* (466: the server's day) */ expect(air.leaves).toBe(0); else expect(air.leaves).toBeGreaterThan(0); /* (1.10.398: none falling in the winter, by design -- forest-air; the wood's zone turned winter on 11-22) */
  if (air.phase === 'night') expect(air.fireflies).toBeGreaterThan(0); else expect(air.shafts).toBeGreaterThan(0);
  /* (379 사용자 「별마루에서만 사용하고 달마루섬에서는 해당 기법을 건물에만」: on 달마루섬 a tree on the line leaves the trees whole -- no hole) */
  { const main = []; for (let x = -170; x <= -70; x += 10) for (let z = -40; z <= 60; z += 10) if (T.walkable(x, z) && !T.onIsle2?.(x, z)) main.push([x, z]);
    let mainFound = null; for (const [x, z] of main.slice(0, 60)) { await page.evaluate(async ([x, z]) => { await window.PlazaWarp(x, z); }, [x, z]); await page.waitForTimeout(500); if ((await page.evaluate(() => window.PlazaSee()))?.blocked) { mainFound = [x, z]; break; } }
    if (mainFound) { await page.waitForTimeout(600); expect(await page.evaluate(() => window.PlazaSee().on), `달마루섬 ${mainFound}`).toBe(0); } }
  /* (380 사용자 「건물, 절벽 등에만」: on 달마루섬 a coast cliff between the camera and me -- its hole, the trees still whole) */
  { const cliffs = (await page.evaluate(() => window.PlazaSee().cliffs)).filter(([x, z]) => !T.onIsle2?.(x, z)); expect(cliffs.length).toBeGreaterThan(5);
    const tries = []; for (const [x, z] of cliffs.slice(0, 20)) for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) if (T.walkable(x + dx, z + dz)) tries.push([x + dx, z + dz]);
    let cliffAt = null; for (const [x, z] of tries.slice(0, 60)) { await page.evaluate(async ([x, z]) => { await window.PlazaWarp(x, z); }, [x, z]); await page.waitForTimeout(450); if ((await page.evaluate(() => window.PlazaSee()))?.cliffBlocked) { cliffAt = [x, z]; break; } }
    expect(cliffAt, '달마루섬 절벽이 가리는 자리').not.toBeNull();
    await expect.poll(() => page.evaluate(() => window.PlazaSee().ghost), { timeout: 5000 }).toBe(1); expect(await page.evaluate(() => window.PlazaSee().cliff), '달마루섬 절벽은 구멍 대신 통째로 옅게 (결정 328)').toBe(0);
    expect(await page.evaluate(() => window.PlazaSee().on)).toBe(0); }
  /* (결정 322 · 323 A: no pull-in -- a trunk or the 박물관 between the camera and me on 달마루섬, the camera stays at my zoom; the leaves near the camera cut there too, the trees' hole not) */
  { const trees = await page.evaluate(() => window.IslandTerrain.nature().trees.filter((t) => !window.IslandTerrain.onIsle2?.(t.x, t.z)).slice(0, 400).map((t) => [t.x, t.z]));
    let behind = null; for (const [tx, tz] of trees) { const x = tx - 2.2; const z = tz; if (!T.walkable(x, z)) continue; behind = [x, z, Math.atan2(tx - x, tz - z)]; break; }
    expect(behind, '달마루섬 나무 옆 자리').not.toBeNull();
    await page.evaluate(async ([x, z, y]) => { await window.PlazaWarp(x, z); window.PlazaDebug().setCamYaw(y); }, behind); await page.waitForTimeout(900);
    const d = await page.evaluate(() => { const v = window.PlazaDebug(); return { dist: v.camDist, zoom: v.zoom, see: window.PlazaSee() }; });
    expect(d.dist, JSON.stringify(d)).toBeGreaterThan(d.zoom - 0.3); expect(d.see.near, '달마루섬 3인칭 가까운 잎 잘라내기').toBe(1); expect(d.see.on, '나무 구멍은 별마루섬만').toBe(0);
    const M = T.MUSEUM; const tries = []; for (let a = 0; a < 16; a += 1) { const ang = (a / 16) * Math.PI * 2; const x = M.x + Math.sin(ang) * 7.5; const z = M.z + Math.cos(ang) * 7.5; if (T.walkable(x, z)) tries.push([x, z]); }
    let wallAt = null; for (const [x, z] of tries) { const toward = Math.atan2(M.x - x, M.z - z); await page.evaluate(async ([x, z, y]) => { await window.PlazaWarp(x, z); window.PlazaDebug().setCamYaw(y); }, [x, z, toward]); await page.waitForTimeout(600); if ((await page.evaluate(() => window.PlazaSee()))?.buildingBlocked) { wallAt = [x, z]; break; } }
    expect(wallAt, '박물관 뒤 카메라').not.toBeNull();
    await expect.poll(() => page.evaluate(() => window.PlazaSee().faded), { timeout: 5000 }).toBeGreaterThan(0); expect(await page.evaluate(() => window.PlazaSee().cliff), '건물은 구멍 대신 반투명 (결정 328)').toBe(0);
    const w = await page.evaluate(() => { const v = window.PlazaDebug(); return { dist: v.camDist, zoom: v.zoom }; }); expect(w.dist, JSON.stringify(w)).toBeGreaterThan(w.zoom - 0.3); }
  const toggle = async () => { if (isMobile) await page.locator('#islandViewTab').click(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyV'); } };
  await toggle(); await expect.poll(() => page.evaluate(() => window.PlazaDebug().view().mode)).toBe('first');
  await expect.poll(() => page.evaluate(() => window.PlazaSee().on), { timeout: 5000 }).toBe(0);
  await expectNoScriptError(page); await who.context.close();
});
