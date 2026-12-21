const { test, expect } = require('@playwright/test');
const { shopper, post, get, adminToken, spaceOn, standAt, expectNoScriptError } = require('./skin-support');
test.skip(({ isMobile }) => isMobile, 'PC 실행이 같은 확인을 함 (v1.10.269 시험 정리: docs/test-audit-20261107.md)');

// X2 크리스마스 (gamecenter-notes docs/asset-proposal-christmas-20261027.md): in its days the stall wears its dress and the
// host's sack stands by; a gift from the sack goes in my hands and to the islander named on it (in their talk); the snow
// field rolls three balls, stacks and dresses them -- my snowman on the field with the day's others; the last evening's
// gathering by the plaza's tree. PC and phone.
const DIR = process.env.SHOT_DIR;
async function shoot(page, name, w = 720, h = 900) {
  if (!DIR) return; const box = await page.locator('#plazaStage canvas.plazaCanvas').boundingBox();
  const cw = Math.min(box.width - 10, w); const ch = Math.min(box.height - 10, h);
  await page.screenshot({ path: `${DIR}/${test.info().project.name}-${name}.png`, clip: { x: box.x + (box.width - cw) / 2, y: box.y + (box.height - ch) / 2, width: cw, height: ch } });
}
// stand at w looking at o, the camera behind me (or, front: before me, looking back at me)
const look = (page, w, o, front = false) => page.evaluate(([w, o, front]) => { const d = window.PlazaDebug(); d.teleport(w.x, w.z); const y = Math.atan2(o.x - w.x, o.z - w.z); d.faceYaw(y); d.setCamYaw(front ? y : y + Math.PI); }, [w, o, front]);

test('크리스마스 행사: 가판대 덧씌움·선물 자루, 선물 받아 이웃에게, 눈사람 굴리고 쌓고 꾸미기, 성탄 저녁 모임', async ({ browser, request, isMobile }) => {
  test.setTimeout(process.env.CI ? 600000 : 300000);
  expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2026-12-21T12:00:00+09:00') })).status).toBe(200);
  const admin = await adminToken(request);
  expect((await post(request, '/api/admin/switches', admin, { festHill: true })).status).toBe(200); /* (412: the one snow field is the big one by the event hill -- out with its switch) */
  try {
    const who = await shopper(browser, request, isMobile ? '성탄m' : '성탄p', 0, 'female'); const { page, token } = who;
    await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
    await page.evaluate(() => window.PlazaDebug().halloween.set(false));
    if (DIR) { await request.post('/api/admin/island/time', { headers: { 'X-Session-Token': admin }, data: { mode: 'day' } }); await request.post('/api/admin/island/decor', { headers: { 'X-Session-Token': admin }, data: { mode: 'winter' } }); await request.post('/api/admin/island/weather', { headers: { 'X-Session-Token': admin }, data: { mode: 'clear' } }); }
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().festival()?.on), { timeout: 30000 }).toBe('christmas-2026');
    expect(await page.evaluate(() => window.PlazaDebug().festival().sign)).toBe('🎄 크리스마스');
    const P = await page.evaluate(() => window.IslandCalendar.PLACES);
    await expect.poll(() => page.evaluate(() => ['xmas.stall_dress', 'xmas.gift_sack'].map((id) => window.PlazaDebug().assets.shown?.[id])), { timeout: 90000 }).toEqual(['model', 'model']);
    expect(await page.evaluate(() => window.PlazaDebug().festival().doors)).toEqual(expect.arrayContaining(['fest:host', 'fest:stall', 'fest:sack'])); // (no harvest, no feast)
    expect(await page.evaluate(() => window.PlazaDebug().festival().doors.includes('fest:harvest'))).toBe(false);
    const front = (p, d, turn = 0) => ({ x: p.x - Math.sin(p.yaw + turn) * d, z: p.z - Math.cos(p.yaw + turn) * d }); // (the stall's front is its -Z)
    await look(page, front(P.stall, 6), P.stall); await page.waitForTimeout(2500); await shoot(page, 'stall-front', 900, 700);
    /* (272 A 행사 가판대 Rapier: the stall stands as its model's shape, not its 1.3 m column (Rapier shape types 6 triangles, 9 hull) -- its front, where SPACE is, open) */
    const standsAt = (x, z) => page.evaluate(([x, z]) => window.PlazaDebug().whoAt(x, z, window.IslandTerrain.heightAt(x, z), 0.3)?.shape ?? null, [x, z]);
    const along = async () => { const out = []; for (let d = 1.3; d >= 0; d -= 0.1) { const q = front(P.stall, d); out.push(await standsAt(q.x, q.z)); } return out; }; /* (a big model is its triangles -- hollow: met on the way in from its front) */
    expect((await page.evaluate(() => window.PlazaDebug().physics('rapier'))).on).toBe(true); await page.evaluate(() => window.PlazaDebug().physics('scan')); /* (Rapier is off in this spec: on for this look, off again after) */
    await expect.poll(async () => (await along()).find((v) => v != null) ?? null, { timeout: 30000 }).not.toBeNull();
    { const met = (await along()).filter((v) => v != null); expect(met.every((v) => v === 6 || v === 9), JSON.stringify(met)).toBe(true); }
    { const f = front(P.stall, 1.6); expect(await standsAt(f.x, f.z)).toBeNull(); }
    await page.evaluate(() => window.PlazaDebug().physics('circles'));
    await look(page, front(P.stall, 6, Math.PI / 4), P.stall); await page.waitForTimeout(1500); await shoot(page, 'stall-45', 900, 700);

    // 선물 배달: SPACE by the sack -> a gift in my hands for an islander; in their talk, 「선물 배달 왔어요」 -> a stamp
    const sack = await page.evaluate(() => window.PlazaDebug().festival().at['fest:sack']);
    await expect.poll(async () => { await page.evaluate(([x, z]) => window.PlazaWarp(x, z), sack); await page.waitForTimeout(400); return spaceOn(page, 'fest:sack', isMobile); }, { timeout: 30000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().festival().xmas?.gift), { timeout: 15000 }).toMatch(/^(red|green|blue)$/);
    await expect(page.locator('#toast')).toContainText('갖다주세요');
    const gift = (await get(request, '/api/island/festival', token)).data.festival.gift;
    await page.evaluate(() => { const d = window.PlazaDebug(); d.faceTo(d.x, d.z + 5); d.setCamYaw(0); });
    await page.locator('#plazaStage').focus(); for (let i = 0; i < 3; i++) await page.keyboard.press('KeyQ');
    await page.waitForTimeout(1500); await shoot(page, 'gift-carry');
    const dialog = page.locator('#plazaDialog'); const giveBtn = dialog.locator('button[data-topic="xmasGift"]');
    await expect.poll(async () => {
      if (await giveBtn.isVisible()) return true;
      if (await dialog.isVisible()) await page.keyboard.press('Escape');
      await post(request, '/api/test/island/free-residents', token, {});
      await page.evaluate(async (n) => { const w = window.PlazaDebug().wanderers.find((o) => o.n === n); if (w) await window.PlazaWarp(w.x + 1.1, w.z); window.PlazaDebug().talkResident(n); }, gift.n);
      await page.waitForTimeout(1500); for (let k = 0; k < 6 && !(await giveBtn.isVisible()); k += 1) { await page.keyboard.press('Space'); await page.waitForTimeout(200); }
      return giveBtn.isVisible();
    }, { timeout: 120000, intervals: [300] }).toBe(true);
    await shoot(page, 'gift-talk', 1000, 900);
    const gave = page.waitForResponse((r) => r.url().includes('/api/island/festival/gift')); await giveBtn.click(); expect((await gave).status()).toBe(200);
    await expect(page.locator('#toast')).toContainText('선물을 건넸어요');
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().festival().xmas?.gift), { timeout: 10000 }).toBe(null);

    // others' snowmen first (the field's day: Low files), then mine -- three balls rolled, set down, dressed
    await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.xmasPlay?.()?.festHill), { timeout: 60000 }).toBe(true);
    const F = await page.evaluate(() => window.XmasPlay.bigFieldAt()); /* (a along the field, b across it -- its front, where the sign and the door are, at b < 0) */
    const L = (a, b) => ({ x: F.x + Math.sin(F.yaw) * a + Math.cos(F.yaw) * b, z: F.z + Math.cos(F.yaw) * a - Math.sin(F.yaw) * b });
    await Promise.all([0, 1, 2].map(async (k) => {
      const issued = (await post(request, '/api/admin/keys', admin, { label: `눈사람${k}` })).data; const key = issued.html.match(/name="token" value="([^"]+)"/)[1];
      const res = await request.post('/guest-entry', { headers: { 'X-Forwarded-For': `10.9.${k}.${Math.floor(Math.random() * 200) + 1}`, 'Content-Type': 'application/x-www-form-urlencoded' }, data: `token=${encodeURIComponent(key)}` });
      const t = (await res.text()).match(/data-session="([^"]+)"/)[1];
      const bk = 2.5 - k * 2.5; const walk = async (x0, x1) => { for (let i = 0; i <= 6; i += 1) { await post(request, '/api/plaza/state', t, { ...L(x0 + ((x1 - x0) * i) / 6, bk), yaw: x1 > x0 ? F.yaw : F.yaw + Math.PI, moving: i < 6 }); await new Promise((r) => { setTimeout(r, 250); }); } }; // (steps: a jump is corrected)
      await walk(-3.5, -3.5);
      for (let b = 0; b < 3; b += 1) { const [x0, x1] = b % 2 ? [1, -3.5] : [-3.5, 1]; await post(request, '/api/island/festival/snowman', t, { step: 'roll' }); await walk(x0, x1); await new Promise((r) => { setTimeout(r, (2 - b) * 1500 + k * 400); }); const dropped = await post(request, '/api/island/festival/snowman', t, { step: 'drop' }); expect(dropped.status, JSON.stringify(dropped.data)).toBe(200); }
      expect((await post(request, '/api/island/festival/snowman', t, { step: 'finish', parts: { carrot: 1, coal: 2 + k, twig: k, bucket: k > 0 ? 1 : 0, scarf: k === 2 ? 1 : 0 } })).status).toBe(200);
    }));
    await page.evaluate(({ x, z }) => window.PlazaWarp(x, z), L(2, -(F.d / 2 - 1)));
    const snowStep = async (step) => { const r = page.waitForResponse((x) => x.url().includes('/api/island/festival/snowman')); await expect.poll(() => spaceOn(page, 'fest:snow', isMobile), { timeout: 15000 }).toBe(true); const res = await r; expect(res.status(), `${step}: ${await res.text()}`).toBe(200); };
    for (let b = 0; b < 3; b += 1) { // (rolled about: set down 4 m or more from where it started -- the server's 3 m)
      { const q = L(b % 2 ? 2.5 : -2.5, 0); await standAt(request, who, q.x, q.z); }
      await snowStep('roll'); await expect.poll(() => page.evaluate(() => window.PlazaDebug().festival().xmas?.rolling)).toBe(true);
      if (isMobile) await page.waitForTimeout(2200 + (2 - b) * 1500); else { await page.locator('#plazaStage').focus(); await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(2200 + (2 - b) * 1500); await page.keyboard.up('ArrowLeft'); }
      if (b === 0) await shoot(page, 'snow-rolling', 1000, 800);
      { const q = L(b % 2 ? -2.5 : 2.5, -1); await standAt(request, who, q.x, q.z); }
      await snowStep('drop');
    }
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().festival().xmas?.mine.split(',').length), { timeout: 10000 }).toBe(3);
    await expect.poll(() => spaceOn(page, 'fest:snow', isMobile), { timeout: 15000 }).toBe(true);
    const card = page.locator('#snowmanCard'); await expect(card).toBeVisible(); const finish = card.getByRole('button', { name: '다 만들었어요' });
    await expect(finish).toBeDisabled(); await expect(card.locator('.snowPart[aria-pressed="true"]')).toHaveCount(0); // (bare at first: nothing done, nothing to hand in)
    if (DIR) await page.screenshot({ path: `${DIR}/${test.info().project.name}-snow-dress-bare.png` });
    for (const p of ['carrot', 'coal', 'coal', 'bucket', 'scarf']) await card.locator(`.snowPart[data-part="${p}"]`).click();
    await expect(card.locator('.snowPart[data-part="coal"]')).toHaveText('숯 2/5'); await expect(finish).toBeEnabled();
    if (DIR) await page.screenshot({ path: `${DIR}/${test.info().project.name}-snow-dress.png` });
    const done = page.waitForResponse((r) => r.url().includes('/api/island/festival/snowman')); await finish.click(); expect((await done).status()).toBe(200);
    await expect(page.locator('#toast')).toContainText('도장 +3');
    const day = (await get(request, '/api/island/festival', token)).data.snowmen; expect(day.filter((m) => m.mine)).toHaveLength(1); // (the day's field, the other screens' too: the server's list, mine in it)
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().festival().xmas?.snowmen.length), { timeout: 15000 }).toBe(day.length);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().assets.shown?.['snow.ball_low']), { timeout: 60000 }).toBe('model');
    expect((await get(request, '/api/island/festival', token)).data.festival.stamps).toBe(4);
    await look(page, L(0, -(F.d / 2 + 5)), L(0, 0)); await page.waitForTimeout(3000); await shoot(page, 'snowmen', 1000, 800);

    // the stall: the six goods; the last evening: the gathering by the plaza's tree (6)
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [front(P.stall, 1.6).x, front(P.stall, 1.6).z]);
    await expect.poll(() => spaceOn(page, 'fest:stall', isMobile), { timeout: 15000 }).toBe(true);
    const shop = page.locator('#festivalCard'); await expect(shop.locator('.festivalShop li')).toHaveCount(12); /* (1.10.338 128A: six more) */ await expect(shop).toContainText('루돌프 흔들목마'); await expect(shop.locator('.festivalTab[aria-pressed="true"]')).toHaveText('가판대'); await expect(shop).toContainText('크리스마스 트리');
    if (DIR) await page.screenshot({ path: `${DIR}/${test.info().project.name}-stall-shop.png` });
    /* (381 총괄: each line's own where -- 「마켓 들르기」·「눈싸움 한 판」 said 「요리 대회 칸에서」; the daily 섬 대회 in the weekend contests' place) */
    await shop.locator('.festivalTab[data-tab="tasks"]').click();
    await expect(shop.locator('li', { hasText: '마켓 들르기' }).locator('.festivalTaskHow')).toContainText('크리스마스 마켓'); await expect(shop.locator('li', { hasText: '눈싸움 한 판' }).locator('.festivalTaskHow')).toContainText('눈 요새');
    await expect(shop.locator('li', { hasText: '섬 대회 참가' })).toHaveCount(1); await expect(shop).not.toContainText('매주 대회 참가');
    await page.locator('#plazaCloseBtn').click();
    expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2026-12-25T19:00:00+09:00') })).status).toBe(200);
    await page.reload();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.festival?.()?.doors.includes('fest:gather')), { timeout: 60000 }).toBe(true);
    const g = await page.evaluate(() => window.PlazaDebug().festival().at['fest:gather']);
    await expect.poll(async () => { await page.evaluate(([x, z]) => window.PlazaWarp(x, z), g); await page.waitForTimeout(400); return spaceOn(page, 'fest:gather', isMobile); }, { timeout: 30000 }).toBe(true);
    await expect(page.locator('#toast')).toContainText('도장 +6');
    // 308 A 겨울방학 (1-05): the snow field still there, no gift sack; the stall -- this week's pieces, the next week's 「1월 9일부터」 (N1); the
    // board's first card the month's festival (N8)
    expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2027-01-05T12:00:00+09:00') })).status).toBe(200);
    await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.xmasPlay?.()?.bigField), { timeout: 60000 }).toBe(true); /* (412: one field, by the hill -- its door only near it) */
    expect(await page.evaluate(() => window.PlazaDebug().festival().doors.includes('fest:sack'))).toBe(false);
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [front(P.stall, 1.6).x, front(P.stall, 1.6).z]);
    await expect.poll(() => spaceOn(page, 'fest:stall', isMobile), { timeout: 15000 }).toBe(true);
    await expect(shop.locator('.festivalShop li')).toHaveCount(6); await expect(shop.locator('.festivalShop li', { hasText: '빨간 체크 소파' }).locator('button')).toHaveText('1월 9일부터');
    await expect(shop.locator('.festivalShop li', { hasText: '빨간 체크 소파' }).locator('button')).toBeDisabled();
    await page.locator('#plazaCloseBtn').click();
    await page.evaluate(() => window.PlazaDebug().place('board')); await expect.poll(() => spaceOn(page, 'board', isMobile), { timeout: 15000 }).toBe(true);
    const month = page.locator('#plazaDialog .monthFestival'); await expect(month).toContainText('겨울방학'); await expect(month).toContainText('1월 2일 ~ 1월 31일'); await expect(month).toContainText('눈사람 만들기'); await expect(month).toContainText('1월 29일 ~ 1월 31일');
    if (DIR) await page.screenshot({ path: `${DIR}/${test.info().project.name}-winter-board.png` });
    await page.locator('#plazaCloseBtn').click();
    // 설날 (230 A, 2-03): 노을 at the stall; no snow field; five pieces -- 한복 걸이 「2월 8일부터」 (N1); the board's card its days, the 섬 대회, the holidays' peak
    const cal0 = (await get(request, '/api/admin/calendar', admin)).data.override || {}; const { contest: cal0Contest, ...cal0Fest } = cal0; /* (310: 설날 off till turned on -- on for this, then as it was) */
    expect((await post(request, '/api/admin/calendar', admin, { override: { ...cal0Fest, 'seollal-2027': { off: false } }, contest: cal0Contest })).status).toBe(200);
    expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2027-02-03T12:00:00+09:00') })).status).toBe(200);
    await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.festival?.()?.doors), { timeout: 60000 }).toEqual(expect.arrayContaining(['fest:stall']));
    expect(await page.evaluate(() => window.PlazaDebug().festival().doors.includes('fest:snow'))).toBe(false);
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [front(P.stall, 1.6).x, front(P.stall, 1.6).z]);
    await expect.poll(() => spaceOn(page, 'fest:stall', isMobile), { timeout: 15000 }).toBe(true);
    await expect(shop.locator('.festivalShop li')).toHaveCount(5); await expect(shop.locator('.festivalShop li', { hasText: '한복 걸이' }).locator('button')).toHaveText('2월 8일부터');
    await expect(shop.locator('.festivalShop li', { hasText: '복주머니' }).locator('button')).toHaveText('바꾸기'); /* (open this week -- no stamps yet, so not pressable) */
    if (DIR) await page.screenshot({ path: `${DIR}/${test.info().project.name}-seollal-stall.png` });
    await page.locator('#plazaCloseBtn').click();
    await page.evaluate(() => window.PlazaDebug().place('board')); await expect.poll(() => spaceOn(page, 'board', isMobile), { timeout: 15000 }).toBe(true);
    const month2 = page.locator('#plazaDialog .monthFestival'); await expect(month2).toContainText('🧧 이달의 행사 · 설날'); await expect(month2).toContainText('2월 1일 ~ 2월 28일'); await expect(month2).toContainText('섬 대회 참가'); await expect(month2).toContainText('2월 6일 ~ 2월 9일');
    await page.locator('#plazaCloseBtn').click();
    await post(request, '/api/admin/calendar', admin, { override: cal0Fest, contest: cal0Contest });
    await expectNoScriptError(page); await who.context.close();
  } finally {
    await post(request, '/api/test/festival/clock', null, { at: 0 }); await post(request, '/api/admin/switches', admin, { festHill: false });
    if (DIR) { await request.post('/api/admin/island/time', { headers: { 'X-Session-Token': admin }, data: { mode: 'auto' } }); await request.post('/api/admin/island/decor', { headers: { 'X-Session-Token': admin }, data: { mode: 'auto' } }); await request.post('/api/admin/island/weather', { headers: { 'X-Session-Token': admin }, data: { mode: 'auto' } }); }
  }
});

// 1.10.325 크리스마스 마켓 (IslandCalendar.PLACES.market, assets 124): with the winter decor, at the 핫초코 stall's front SPACE buys it --
// the points down, the snack in my hand -- and in the festival its 「마켓 들르기」 stamp
test('크리스마스 마켓: 겨울 장식이면 가판대 셋, 앞에서 SPACE로 간식 사기(포인트·손에 듦·마켓 들르기 도장)', async ({ browser, request, isMobile }) => {
  test.setTimeout(180000);
  expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2026-12-20T12:00:00+09:00') })).status).toBe(200);
  const admin = await adminToken(request);
  try {
    expect((await post(request, '/api/admin/island/decor', admin, { mode: 'winter' })).status).toBe(200);
    const who = await shopper(browser, request, '마켓손님', 300000, 'female'); const { page, token } = who;
    const C = require('../../public/plaza/island-calendar.js'); const m = C.PLACES.market[0]; const buy = { x: m.x - Math.sin(m.yaw) * 1.13, z: m.z - Math.cos(m.yaw) * 1.13 };
    await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => Object.keys(window.PlazaDebug().doors).filter((k) => k.startsWith('market:')).length), { timeout: 30000 }).toBe(3);
    /* (Codex 531~540 B2: the stalls' circles in the walk's grid and Rapier -- not walked through) */
    expect(await page.evaluate(([x, z]) => window.PlazaDebug().solidsAt(x, z), [m.x, m.z])).toBe(true);
    const before = (await get(request, '/api/points', token)).data.balance;
    await look(page, buy, m); await shoot(page, 'xmas-market');
    await expect.poll(() => spaceOn(page, `market:${m.id}`, isMobile), { timeout: 20000 }).toBe(true);
    await expect(page.locator('#toast')).toContainText('핫초코를 샀어요', { timeout: 15000 });
    expect((await get(request, '/api/points', token)).data.balance).toBe(before - m.price);
    await shoot(page, 'xmas-market-snack'); await expectNoScriptError(page);
    /* 1.10.483 광장 트리 장식: by the tree 「트리 꾸미기」 -- a red ball on a free place, 500P, seen on the tree and in the window */
    const T = C.PLACES.tree; const mid = (await get(request, '/api/points', token)).data.balance;
    await look(page, { x: T.x, z: T.z + 5 }, T);
    await expect.poll(() => spaceOn(page, 'tree:decorate', isMobile), { timeout: 20000 }).toBe(true);
    /* (8d9ffaa5: the tree a 3D model -- a free white dot tapped (CI 시간 2차 303 A: an empty one, a retry's spot may be taken)) */
    await expect(page.locator('.treeCard canvas.treeCanvas')).toBeVisible({ timeout: 15000 });
    const hang = page.locator('.treeCard button.primary', { hasText: '달기' }); const had = Object.keys((await get(request, '/api/island/tree', token)).data.tree.slots).length;
    let dot = null; await expect.poll(async () => (dot = await page.evaluate(() => window.PlazaDebug().treeDot())), { timeout: 20000 }).not.toBeNull(); const pick = dot.n;
    await page.mouse.click(dot.x, dot.y); await expect(page.locator('.treeCard .lookMeta')).toContainText('미리 달아'); await hang.click();
    await expect(page.locator('#toast')).toContainText('달았어요', { timeout: 15000 }); expect(Object.keys((await get(request, '/api/island/tree', token)).data.tree.slots)).toHaveLength(had + 1);
    expect((await get(request, '/api/points', token)).data.balance).toBe(mid - 500);
    expect((await get(request, '/api/island/tree', token)).data.tree.slots[String(pick)]).toMatchObject({ kind: 'ball', name: '마켓손님' });
    await shoot(page, 'xmas-tree-window'); await expectNoScriptError(page);
    /* 344 A 설날 (310: on for this, then as it was): in February the 군고구마 stall's place a 떡국 shop -- SPACE buys a bowl, then 「떡국 먹기」's stamp */
    const cal0 = (await get(request, '/api/admin/calendar', admin)).data.override || {}; const { contest: cal0Contest, ...cal0Fest } = cal0;
    try {
      expect((await post(request, '/api/admin/calendar', admin, { override: { ...cal0Fest, 'seollal-2027': { off: false } }, contest: cal0Contest })).status).toBe(200);
      await post(request, '/api/admin/island/decor', admin, { mode: 'auto' }); expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2027-02-03T12:00:00+09:00') })).status).toBe(200);
      await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
      await expect.poll(() => page.evaluate(() => Object.keys(window.PlazaDebug().doors).filter((k) => k === 'market:tteokguk' || k === 'market:sweetpotato')), { timeout: 30000 }).toEqual(['market:tteokguk']); /* (in the 군고구마 stall's place; this page's own clock still December, its market up) */
      const tk = C.PLACES.tteokguk; await look(page, { x: tk.x - Math.sin(tk.yaw) * 1.13, z: tk.z - Math.cos(tk.yaw) * 1.13 }, tk); await shoot(page, 'seollal-tteokguk');
      await expect.poll(() => spaceOn(page, 'market:tteokguk', isMobile), { timeout: 20000 }).toBe(true);
      await expect(page.locator('#toast')).toContainText('떡국 먹기 · 도장 +1', { timeout: 15000 }); await expectNoScriptError(page);
    } finally { await post(request, '/api/admin/calendar', admin, { override: cal0Fest, contest: cal0Contest }); }
    await who.context.close();
  } finally { await post(request, '/api/admin/island/decor', admin, { mode: 'auto' }); await post(request, '/api/test/festival/clock', null, { at: 0 }); }
});

// 1.10.334 썰매 언덕·눈 요새 (notes christmas-boost P2·P3, 사용자 18A·95A·96A·97A, assets 128; xmas-play.js): in the festival the
// hill on the grass south of 대청마당 and the two forts out (blocking); 「썰매 타기」 by its foot puts me on top and down the
// run -- seen so on the other's screen (on the sled, up on the hill); from one fort at the one in the other, five throws: the
// other is hit (HitReact, snow on them -- on both screens) and the round's stamp 「눈싸움 한 판」
test('썰매 언덕·눈싸움: 썰매 타기(꼭대기에서 내려옴, 옆 사람에게도 보임), 요새에서 눈덩이 다섯 번(맞으면 눈 묻음, 도장)', async ({ browser, request }) => {
  test.setTimeout(process.env.CI ? 420000 : 240000);
  const X = require('../../public/plaza/xmas-play.js');
  expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2026-12-21T12:00:00+09:00') })).status).toBe(200);
  try {
    const a = await shopper(browser, request, '썰매꾼', 0, 'female'); const b = await shopper(browser, request, '눈싸움상대', 0, 'male');
    for (const who of [a, b]) { await who.page.evaluate(() => localStorage.removeItem('gc.testClassic')); await who.page.reload(); }
    for (const who of [a, b]) await expect.poll(() => who.page.evaluate(() => window.PlazaDebug?.()?.xmasPlay?.()?.shown), { timeout: 60000 }).toBe(true);    expect(await a.page.evaluate(() => window.PlazaDebug().xmasPlay().blocked)).toBe(X.solids().length + 2); /* (+ the sled standing by the foot) */
    const P = (who) => who.page.evaluate(() => window.PlazaDebug().xmasPlay());
    // the ride: b by the run-out, watching
    const watch = X.hillPoint(4, -2); await standAt(request, b, watch.x, watch.z);
    const door = X.hillPoint(0, X.HILL.door); await standAt(request, a, door.x, door.z);
    await expect.poll(() => spaceOn(a.page, 'fest:sled'), { timeout: 20000 }).toBe(true);
    const ground = await a.page.evaluate(([x, z]) => window.IslandTerrain.heightAt(x, z), [door.x, door.z]);
    await expect.poll(async () => (await P(b)).others.some((o) => o.peak > ground + 0.5), { timeout: 30000 }).toBe(true); /* (b saw a on the sled up on the hill -- drawn on its track) */
    if (process.env.SHOT_DIR) { const h = X.hillPoint(0, 6); await b.page.evaluate(([tx, tz]) => { const d = window.PlazaDebug(); d.setCamYaw(Math.atan2(-(tx - d.x), -(tz - d.z))); d.setCamPitch(0.12); }, [h.x, h.z]); await b.page.waitForTimeout(400); await shoot(b.page, 'xmas-sled-ride'); } /* (b's camera on the hill) */
    await expect.poll(async () => { const s = await P(a); return [s.sled, s.act]; }, { timeout: 20000 }).toEqual([null, null]);
    expect((await P(a)).peak).toBeGreaterThan(ground + 2); /* (from the top) */
    const end = await a.page.evaluate(() => { const d = window.PlazaDebug(); return { x: d.x, z: d.z }; }); const l = X.hillLocal(end.x, end.z);
    expect(l.v).toBeLessThan(-3); expect(Math.abs(l.u)).toBeLessThan(0.5); /* (past the foot, on the run) */
    // the snowballs: a in the west fort, b in the east one, a facing b
    const [W, E] = X.FORTS; const aw = X.turn(W, 0, 1); const be = X.turn(E, 0, 1);
    await standAt(request, a, aw.x, aw.z); await standAt(request, b, be.x, be.z);
    await a.page.evaluate((y) => { const d = window.PlazaDebug(); d.faceYaw(y); d.setCamYaw(y + Math.PI); }, Math.atan2(be.x - aw.x, be.z - aw.z)); /* (216610c0: a standing throw goes where the camera looks -- turn it as a player does) */
    for (let k = 0; k < 5; k += 1) {
      const answered = a.page.waitForResponse((r) => r.url().includes('/api/island/festival/snowball'));
      await expect.poll(() => spaceOn(a.page, 'fest:snowball'), { timeout: 15000 }).toBe(true); expect((await answered).status()).toBe(200);
      if (k === 0) await expect.poll(async () => (await P(b)).hits >= 1, { timeout: 15000 }).toBe(true); /* (b's screen: hit -- HitReact, the snow on them) */
      await a.page.waitForTimeout(900);
    }
    await expect.poll(async () => (await P(a)).others.some((o) => o.hits >= 1), { timeout: 20000 }).toBe(true); /* (b's own word: hit -- the snow on them on a's screen too) */
    if (process.env.SHOT_DIR) { await a.page.evaluate((y) => { const d = window.PlazaDebug(); d.setCamYaw(y + Math.PI); d.setCamPitch(0.2); }, Math.atan2(be.x - aw.x, be.z - aw.z)); await a.page.waitForTimeout(300); await shoot(a.page, 'xmas-snowball'); } /* (behind a, toward b: the snow on them) */
    await expect(a.page.locator('#toast')).toContainText('눈싸움 한 판', { timeout: 15000 });
    expect((await get(request, '/api/island/festival', a.token)).data.festival.tasks.find((t) => t.id === 'snowfight').today).toBe(1);
    /* 맞히기 나머지 (229 A): a ball thrown at a wall or a tree stops there (Rapier's ray along its arc), no more through it */
    const wall = await a.page.evaluate(([x0, z0]) => { const d = window.PlazaDebug(); for (let r = 0; r <= 14; r += 2) for (let k = 0; k < (r ? 8 : 1); k += 1) { const w = d.wallNear(x0 + r * Math.sin(k * Math.PI / 4), z0 + r * Math.cos(k * Math.PI / 4), 2.5, 6); if (w) return w; } return null; }, [aw.x, aw.z]);
    expect(wall, 'a wall or a tree near the forts').toBeTruthy(); await standAt(request, a, wall.x, wall.z);
    await a.page.evaluate((y) => { const d = window.PlazaDebug(); d.faceYaw(y); d.setCamYaw(y + Math.PI); }, wall.yaw); await a.page.waitForTimeout(900);
    await expect.poll(async () => (await P(a)).balls, { timeout: 10000 }).toBe(0); const before = JSON.stringify((await P(a)).snowEnd); /* (the fight's last ball ended first) */
    expect(await a.page.evaluate(() => Boolean(window.__plazaController.snowThrow()))).toBe(true);
    await expect.poll(async () => JSON.stringify((await P(a)).snowEnd), { timeout: 10000 }).not.toBe(before); const se = (await P(a)).snowEnd;
    expect(Math.hypot(se.x - wall.x, se.z - wall.z), `stopped at the wall: ${JSON.stringify(wall)} ${JSON.stringify(se)}`).toBeLessThan(wall.d + 0.8);
    /* 1.10.534 행사 언덕 (355 A · 356 A, 310: the switch on for this, off after): 별마루섬 south hill -- 「큰 언덕 썰매 타기」 at its top, down the ground to the run-out, b at the foot sees it */
    const admin = await adminToken(request); expect((await post(request, '/api/admin/switches', admin, { festHill: true })).status).toBe(200);
    const B = X.BIG(); for (const who of [a, b]) { await who.page.reload(); await expect.poll(() => who.page.evaluate(() => window.PlazaDebug?.()?.xmasPlay?.()?.festHill), { timeout: 60000 }).toBe(true); }
    const foot = B.at(B.len); await standAt(request, b, foot.x + B.uz * 5, foot.z - B.ux * 5); await standAt(request, a, B.door.x, B.door.z);
    await b.page.evaluate(() => { window.__sawSled = false; const t = setInterval(() => { if (window.PlazaDebug().xmasPlay().others.some((o) => o.sledding)) { window.__sawSled = true; clearInterval(t); } }, 100); }); /* (CI 12-21 evening: a slow runner's polls came a second or more apart and missed a's 6 s ride -- b's own page watches the whole ride) */
    await expect.poll(() => spaceOn(a.page, 'fest:sledbig'), { timeout: 20000 }).toBe(true);
    await expect.poll(async () => (await P(a)).sled?.big, { timeout: 10000 }).toBe(true);
    await expect.poll(() => b.page.evaluate(() => window.__sawSled), { timeout: 20000 }).toBe(true); /* (b sees a riding) */
    if (process.env.SHOT_DIR) { await b.page.evaluate(([tx, tz]) => { const d = window.PlazaDebug(); d.setCamYaw(Math.atan2(-(tx - d.x), -(tz - d.z))); d.setCamPitch(0.15); }, [B.x, B.z]); await b.page.waitForTimeout(400); await shoot(b.page, 'fest-hill-ride'); }
    await expect.poll(async () => { const s = await P(a); return [s.sled, s.act]; }, { timeout: 30000 }).toEqual([null, null]);
    const top = B.y(0); expect((await P(a)).peak).toBeGreaterThan(top - 0.5); /* (from the top) */
    const fin = await a.page.evaluate(() => { const d = window.PlazaDebug(); return { x: d.x, z: d.z }; }); const fl = X.bigLocal(fin.x, fin.z);
    expect(fl.s).toBeGreaterThan(B.len); expect(Math.abs(fl.u)).toBeLessThan(0.5); /* (past the slope, on the run-out) */
    /* 2부 큰 눈밭: the snow cover by the run-out, SPACE rolls a ball there as on 대청마당's */
    { const xp = await P(a); expect(xp.bigField).toBe(true); expect(xp.bigDeco).toBeGreaterThan(20); expect(xp.hillMark).toBe(true); expect(xp.headTaxi).toContain('행사 언덕');
      const B0 = X.BIG(); const lamp = { x: B0.x + B0.ux * 14 + B0.uz * (B0.half + 0.8), z: B0.z + B0.uz * 14 - B0.ux * (B0.half + 0.8) }; expect(await a.page.evaluate(([p]) => window.PlazaDebug().solidsAt(p.x, p.z), [lamp])).toBe(true); } /* (#702 review: the lantern's pole blocks) */ /* (꾸밈 · 미니맵 · 택시 안내) */ const F = X.bigFieldAt(); await standAt(request, a, F.x, F.z);
    const rolled = a.page.waitForResponse((r) => r.url().includes('/api/island/festival/snowman'));
    await expect.poll(() => spaceOn(a.page, 'fest:snow'), { timeout: 15000 }).toBe(true); expect((await rolled).status()).toBe(200);
    if (process.env.SHOT_DIR) { await a.page.waitForTimeout(1500); await shoot(a.page, 'fest-hill-field');
      await a.page.evaluate(([B]) => { const d = window.PlazaDebug(); const s = B.len + 2; const x = B.x + B.ux * s; const z = B.z + B.uz * s; d.teleport(x, z); d.setCamYaw(Math.atan2(B.ux, B.uz)); d.setCamPitch?.(0.12); }, [{ x: X.BIG().x, z: X.BIG().z, ux: X.BIG().ux, uz: X.BIG().uz, len: X.BIG().len }]);
      await a.page.waitForTimeout(2500); await shoot(a.page, 'fest-hill-deco'); }
    /* 4ef09a35 채석장 짚라인 (374 A; schedule 6: out always, two ways): 「짚라인 타기」 at the tower's ladder on the east cliff top, up and
       down the cable to the floor inside, b below sees a hanging there; no door at the bottom (down only) */
    const Q = require('../../public/plaza/island-quarry.js'); const Z = Q.ZIP;
    for (const who of [a, b]) { await who.page.reload(); await expect.poll(() => who.page.evaluate(() => window.PlazaDebug?.()?.xmasPlay?.()?.zipOn), { timeout: 60000 }).toBe(true); }
    const low = Q.zipPoint(Z.end); await standAt(request, b, low.x, low.z); const zd = Q.zipPoint(Z.door); await standAt(request, a, zd.x, zd.z);
    expect(await b.page.evaluate(() => String(window.PlazaDebug().near || ''))).not.toContain('zip:ride'); /* (down only: nothing to ride up from below) */
    await standAt(request, b, low.x + Z.dz * 5, low.z - Z.dx * 5); /* (b off to the side, watching) */
    await expect.poll(() => spaceOn(a.page, 'zip:ride'), { timeout: 20000 }).toBe(true);
    await expect.poll(async () => (await P(a)).sled?.zip, { timeout: 10000 }).toBe(true); expect((await P(a)).act).toBe('zip');
    await expect.poll(async () => (await P(b)).others.some((o) => o.zipping && o.peak > Z.ground), { timeout: 20000 }).toBe(true); /* (b sees a hanging up there) */
    if (process.env.SHOT_DIR) { await b.page.evaluate(([tx, tz]) => { const d = window.PlazaDebug(); d.setCamYaw(Math.atan2(-(tx - d.x), -(tz - d.z))); d.setCamPitch(0.35); }, [Z.top.x, Z.top.z]); await b.page.waitForTimeout(600); await shoot(b.page, 'quarry-zipline'); }
    await expect.poll(async () => { const s = await P(a); return [s.sled, s.act]; }, { timeout: 30000 }).toEqual([null, null]);
    expect((await P(a)).peak).toBeGreaterThan(Z.ground + Z.deck - 0.5); /* (from the deck) */
    const zf = await a.page.evaluate(() => { const d = window.PlazaDebug(); return { x: d.x, z: d.z }; }); const zl = Q.zipLocal(zf.x, zf.z);
    expect(zl.s).toBeGreaterThan(Z.end - 1); expect(Math.abs(zl.u)).toBeLessThan(1); /* (the body a little aside: its fist under the cable) */ /* (off at the bottom, on the floor below) */
    /* (schedule 6: the way up -- 「짚라인 올라가기」 at the second cable's foot, up it hanging, off at the top and down the ladder; b sees a on it) */
    const uf = Q.zipUpPoint(Z.end); await standAt(request, a, uf.x, uf.z); await expect.poll(() => spaceOn(a.page, 'zip:up'), { timeout: 20000 }).toBe(true);
    await expect.poll(async () => (await P(a)).act, { timeout: 10000 }).toBe('zipup');
    await expect.poll(async () => (await P(b)).others.some((o) => o.zipping && o.y > 2 && o.y < 15), { timeout: 10000, intervals: [300] }).toBe(true); /* (#718 review: on the cable low down -- not at the deck's height from the start) */
    await expect.poll(async () => (await P(b)).others.some((o) => o.zipping && o.peak > 10), { timeout: 20000 }).toBe(true);
    await expect.poll(async () => { const s = await P(a); return [s.sled, s.act]; }, { timeout: 30000 }).toEqual([null, null]);
    const uz = await a.page.evaluate(() => { const d = window.PlazaDebug(); return { x: d.x, z: d.z }; }); const ul = Q.zipLocal(uz.x, uz.z);
    expect(Math.abs(ul.s - Z.ladder)).toBeLessThan(1); expect(Math.abs(ul.u)).toBeLessThan(1); /* (at the ladder's foot on the cliff top) */
    for (const who of [a, b]) { await expectNoScriptError(who.page); await who.context.close(); }
  } finally { await post(request, '/api/test/festival/clock', null, { at: 0 }); const admin = await adminToken(request); await post(request, '/api/admin/switches', admin, { festHill: false }); }
});

// 1.10.329 크리스마스 눈·트리 점등식 (notes christmas-boost M1·M5; IslandCalendar.snowOf·lightingOf), by the festival's clock: the
// first evening at 17:30 a light snow over the island and the tree's countdown on the board, its bulbs dark; at 18:00 lit; the
// 24th all day the 화이트 크리스마스 -- every zone's winter look (drawn only: the season the server keeps is the date's)
test('크리스마스 눈·점등식: 첫 저녁 17:30 눈·점등 카운트다운(전구 꺼짐) → 18시 점등 → 24일 화이트 크리스마스', async ({ browser, request }) => {
  test.setTimeout(240000);
  const admin = await adminToken(request); const at = (iso) => post(request, '/api/test/festival/clock', null, { at: Date.parse(`${iso}+09:00`) });
  try {
    expect((await post(request, '/api/admin/island/decor', admin, { mode: 'winter' })).status).toBe(200); expect((await at('2026-12-01T17:30:00')).status).toBe(200) /* (1.10.338 127A: the lighting on 12-1) */;
    const who = await shopper(browser, request, '눈구경', 0, 'female'); const { page } = who;
    const D = (fn, arg) => page.evaluate(([f, a]) => window.PlazaDebug()[f](a), [fn, arg]);
    const fresh = async () => { await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true); };
    await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await fresh();
    await expect.poll(() => D('xmasSnow'), { timeout: 20000 }).toEqual({ mode: 'light', white: false, falling: true });
    await expect.poll(async () => { const t = await D('treeLight'); return [t.state, t.board, /^\d\d:\d\d$/.test(t.text || ''), t.glow === null || t.glow === 0]; }, { timeout: 20000 }).toEqual(['count', true, true, true]);
    await shoot(page, 'xmas-lighting-count');
    await at('2026-12-01T18:00:05'); await fresh();
    await expect.poll(async () => { const t = await D('treeLight'); return [t.state, t.board, (t.glow ?? 0) > 0]; }, { timeout: 30000 }).toEqual(['lit', false, true]);
    await shoot(page, 'xmas-lighting-lit');
    await at('2026-12-24T12:00:00'); await fresh();
    await expect.poll(() => D('xmasSnow'), { timeout: 20000 }).toEqual({ mode: 'white', white: true, falling: true });
    await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().xmasPlay())).plazaSnow, { timeout: 20000 }).toBe(true); /* (1.10.338 131A: 대청마당 under snow too) */
    await shoot(page, 'xmas-white'); await expectNoScriptError(page);
    await who.context.close();
  } finally { await post(request, '/api/admin/island/decor', admin, { mode: 'auto' }); await post(request, '/api/test/festival/clock', null, { at: 0 }); }
});

// 1.10.332 관리자 크리스마스 미리 보기 (총괄 「12-19 전에 미리 보고 들어 보기, 다른 사람 화면은 그대로」): the admin page's choice is kept in
// that browser (gc.xmasPreview) and the island there shows the decor, the snow, the lit tree and the night -- another screen
// (another browser) stays as the date has it; nothing on the server changes
test('크리스마스 미리 보기: 이 브라우저만 장식·눈·점등·밤, 다른 화면은 날짜대로', async ({ browser, request }) => {
  test.setTimeout(240000);
  const a = await shopper(browser, request, '미리보기', 0, 'female'); const b = await shopper(browser, request, '옆사람', 0, 'male');
  /* (12-01: from December the browser's own date is the winter decor's, the tree's lighting and its snow -- the other screen's 「날짜대로」 a November
     day: its date fixed (its timers still run)) */
  await b.page.clock.setFixedTime(new Date('2026-11-20T12:00:00+09:00')); await post(request, '/api/test/festival/clock', null, { at: Date.parse('2026-11-20T12:00:00+09:00'), tick: true });
  const admin = await adminToken(request); await post(request, '/api/admin/island/decor', admin, { mode: 'off' }); /* (the decor follows the server's real date) */
  try {
  const up = async (who) => { await who.page.reload(); await expect.poll(() => who.page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true); };
  await a.page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.xmasPreview', 'night'); }); await b.page.evaluate(() => localStorage.removeItem('gc.testClassic'));
  await up(a); await up(b);
  await expect.poll(async () => { const d = await a.page.evaluate(() => { const D = window.PlazaDebug(); return [D.time().phase, D.treeLight().state, D.xmasSnow().mode, D.assets.shown?.['winter.landmark_winter_tree']]; }); return d; }, { timeout: 60000 }).toEqual(['night', 'lit', 'light', 'model']);
  await shoot(a.page, 'xmas-preview-night');
  /* (1.10.336 assets 138) the islanders near wear their Christmas hats and scarves -- here, by one walking; not on the other screen */
  await expect.poll(async () => { const w = await a.page.evaluate(() => window.PlazaDebug().wanderers.find((x) => x.visible)); if (w) await a.page.evaluate(([x, z]) => window.PlazaDebug().teleport(x + 2, z + 2), [w.x, w.z]); await a.page.waitForTimeout(1500); return a.page.evaluate(() => window.PlazaDebug().xmasPlay().dressed); }, { timeout: 60000 }).toBeGreaterThan(0);
  await shoot(a.page, 'xmas-resident-dress');
  expect(await b.page.evaluate(() => window.PlazaDebug().xmasPlay().dressed)).toBe(0);
  const other = await b.page.evaluate(() => { const D = window.PlazaDebug(); return [D.treeLight().state, D.xmasSnow().mode, D.islandLook().winter || null]; }); /* (the decor on or not -- a model once loaded stays listed, hidden) */
  expect(other).toEqual([null, null, null]);
  expect((await get(request, '/api/island/time', a.token)).data.decor).toBe('off'); /* (the preview never changes the island's) */
  /* (1.10.333 M6) the 24th's night: the sleigh round the island in the sky, its model in */
  await a.page.evaluate(() => localStorage.setItem('gc.xmasPreview', 'eve')); await up(a);
  await expect.poll(async () => { const s = await a.page.evaluate(() => window.PlazaDebug().sleigh()); return Boolean(s?.shown && s.model && s.y > 30); }, { timeout: 60000 }).toBe(true);
  if (process.env.SHOT_DIR) { /* (under the way round, the camera tipped up toward where it is now) */
    const s = await a.page.evaluate(() => window.PlazaDebug().sleigh()); await a.page.evaluate(([x, z]) => window.PlazaDebug().teleport(x * 0.3, z * 0.3), [s.x, s.z]); /* (~80 m off: it ~30° up) */ await a.page.waitForTimeout(1500);
    await a.page.evaluate(() => { const d = window.PlazaDebug(); const s = d.sleigh(); d.setCamYaw(Math.atan2(-(s.x - d.x), -(s.z - d.z))); d.setCamPitch(-Math.abs(d.skyMax ?? 0.6)); }); /* (up is negative) */ await a.page.waitForTimeout(300); await shoot(a.page, 'xmas-sleigh');
  }
  expect(await b.page.evaluate(() => window.PlazaDebug().sleigh())).toBe(null);
  await a.page.clock.setFixedTime(new Date('2026-11-20T12:00:00+09:00')); /* (흔들림 3차: in December this browser's own date lights the tree -- the preview off, a November day as the other screen's) */ await a.page.evaluate(() => localStorage.removeItem('gc.xmasPreview')); await up(a);
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().treeLight().state), { timeout: 20000 }).toBe(null);
  await expectNoScriptError(a.page); await a.context.close(); await b.context.close();
  } finally { await post(request, '/api/test/festival/clock', null, { at: 0 }); await post(request, '/api/admin/island/decor', admin, { mode: 'auto' }); }
});
