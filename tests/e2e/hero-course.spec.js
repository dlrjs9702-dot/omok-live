const { test, expect } = require('@playwright/test');
const { shopper, post, adminToken, expectNoScriptError, quietContest } = require('./skin-support');
quietContest(test);
const T = require('../../public/plaza/island-terrain.js');

// 497 A 2부 (개선 17) 주간 기록 코스: a transformation story done, its last trial again as the week's course -- the tracker's line while
// wearing the hero, flown again, the time and this week's best told; a slower one keeps the best. PC (phone: the same server path)
test('아이언맨 기록 코스: 끝낸 이야기의 백화점 → 채석장 날기를 다시, 시간 · 이번 주 최고 · 등수', async ({ browser, request, isMobile }) => {
  test.skip(isMobile, 'PC 실행이 같은 확인을 함'); test.setTimeout(240000); test.skip(!T.dalmaru, '달마루섬');
  const Q = require('../../lib/island-quests.js');
  const admin = await adminToken(request);
  await Promise.all([post(request, '/api/admin/switches', admin, { heroMove: true }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'fly_jet', on: true } })]);
  const who = await shopper(browser, request, '코스', 50000000, 'male'); const { page } = who;
  const track = async () => ((await post(request, '/api/test/quest/take', who.token, { stories: [] })).data.track || []).find((t) => t.story === 'iron_fly');
  const warp = async (x, z, ms = 900) => { await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [x, z]); await page.waitForTimeout(ms); };
  const ready = async () => { await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true); };
  const fly = () => page.evaluate(() => window.PlazaDebug().flyInfo());
  const up = async (ms) => { await page.locator('#plazaStage').focus(); await page.keyboard.down('Space'); await page.waitForTimeout(ms); await page.keyboard.up('Space'); };
  const takeOff = async () => { await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().carInfo().doors)).includes('fly:toggle'), { timeout: 30000 }).toBe(true); await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyF'); await expect.poll(async () => (await fly()).on, { timeout: 5000 }).toBe(true); };
  const run = async () => { /* up by the 백화점, then 2 m steps every 0.2 s (10 m/s, inside the server's pace) round the store to the 채석장 */
    const A = Q.MALL_FRONT; await warp(A.x, A.z, 1200); await takeOff(); await up(3000);
    await expect(page.locator('#toast')).toContainText('🏁 출발', { timeout: 10000 }); await page.evaluate(() => { window.__stepAt = undefined; });
    for (const P of [{ x: 50, z: -110 }, { x: 48, z: -124 }, Q.QUARRY_TOP]) for (;;) {
      const d = await page.evaluate(([bx, bz]) => { const D = window.PlazaDebug(); const dx = bx - D.x; const dz = bz - D.z; const n = Math.hypot(dx, dz); const now = performance.now(); const s = Math.min(n, 15, 10 * ((now - (window.__stepAt || now - 200)) / 1000)); window.__stepAt = now; if (n > 0.5) D.teleport(D.x + (dx * s) / n, D.z + (dz * s) / n); return n; }, [P.x, P.z]); /* (10 m/s by the page clock, up to 15 m a step -- the server allows 17.5 m/s and 20 m over: CI 12-21 evening, a step took seconds and 2 m ones ran past the 30 s -- FLY_LATE) */
      if (d <= 0.5) break; await page.waitForTimeout(200);
    }
  };
  try {
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); localStorage.setItem('gc.ironEngine', '1'); });
    expect((await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_ironman' })).status).toBe(200);
    expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_ironman' })).status).toBe(200);
    await post(request, '/api/test/quest/take', who.token, { stories: ['iron_fly'], done: true });
    await ready();
    await expect.poll(async () => (await track())?.course ? (await track()).label : null, { timeout: 30000 }).toBe('이번 주 기록에 도전');
    await expect.poll(async () => (await fly()).quest?.kind || null, { timeout: 30000 }).toBe('reach');
    const ends = []; page.on('response', async (r) => { if (r.url().includes('/api/plaza/state')) { const e = (await r.json().catch(() => ({}))).flight?.end; if (e) ends.push(e); } }); /* (CI 12-21 evening: a first run ended early -- which end) */
    await run();
    await expect(page.locator('#toast'), `ends: ${JSON.stringify(ends)}`).toContainText(/🏁 [0-9.]+초! 이번 주 내 최고 [0-9.]+초 · [0-9]+등 \/ [0-9]+명/, { timeout: 15000 }); /* (any count: a retry on the same store sees the first try's record) */
    await expect.poll(async () => (await track())?.label || '', { timeout: 15000 }).toMatch(/^이번 주 내 최고 [0-9.]+초$/);
    /* (네온 601-1 P1: another hero put on on the way ends the run there -- not counted when changed back by the finish) */
    await ready(); /* (down from the first run's flight -- the takeoff door is the ground's) */ { const A = Q.MALL_FRONT; await warp(A.x, A.z, 1200); await takeOff(); await up(3000); }
    await expect(page.locator('#toast')).toContainText('🏁 출발', { timeout: 10000 });
    const ended = page.waitForResponse(async (r) => r.url().includes('/api/plaza/state') && (await r.json().catch(() => ({}))).flight?.end === 'NOT_HERO', { timeout: 15000 }); /* (#784 2차 읽기 B: the run ended for the hero changed -- not for a fall or the pace) */
    expect((await post(request, '/api/skins/equip', who.token, { game: 'avatar', slot: 'transform', skinId: null })).status).toBe(200); /* (out of the hero) */
    await ended; await expect(page.locator('#toast')).toContainText('다시 시작하는 곳에서', { timeout: 15000 });
    expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_ironman' })).status).toBe(200);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/course-pc.png` });
    await expectNoScriptError(page);
  } finally {
    await Promise.all([post(request, '/api/admin/switches', admin, { heroMove: false }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'fly_jet', on: false } })]);
    await who.context.close();
  }
});
