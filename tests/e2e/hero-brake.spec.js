const { test, expect } = require('@playwright/test');
const { shopper, post, adminToken, quietContest } = require('./skin-support');
quietContest(test);
const T = require('../../public/plaza/island-terrain.js');
test.skip(({ isMobile }) => isMobile, 'PC 실행이 같은 확인을 함');

// 사용자 12-21 역분사 멈춤: flying at speed, the reverse key brakes (the heading held) to a stop -- not a turn round at full speed
test('아이언맨 역분사: 날다가 반대로 누르면 방향 그대로 멈추고, 속도는 최고를 안 넘음', async ({ browser, request }, info) => {
  test.setTimeout(240000); test.skip(!T.dalmaru, '달마루섬');
  const Q = require('../../lib/island-quests.js');
  const admin = await adminToken(request);
  await Promise.all([post(request, '/api/admin/switches', admin, { heroMove: true }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'fly_jet', on: true } })]);
  const who = await shopper(browser, request, '역분사', 50000000, 'male'); const { page } = who;
  const hero = () => page.evaluate(() => window.PlazaDebug().heroInfo());
  try {
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); localStorage.setItem('gc.ironEngine', '1'); });
    expect((await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_ironman' })).status).toBe(200);
    expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_ironman' })).status).toBe(200);
    expect((await post(request, '/api/test/quest/grant', who.token, {})).status).toBe(200); /* (the abilities mine, as after their stories) */
    await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [Q.BEACH.x, Q.BEACH.z]); await page.waitForTimeout(1500);
    await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().carInfo().doors)).includes('fly:toggle'), { timeout: 30000 }).toBe(true);
    await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyF');
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().flyInfo().on), { timeout: 5000 }).toBe(true);
    await page.keyboard.down('Space'); await page.waitForTimeout(800); await page.keyboard.up('Space');
    await page.evaluate(() => window.PlazaDebug().setCamYaw(-Math.PI / 2)); await page.keyboard.down('KeyW');
    let top = 0; await expect.poll(async () => { top = Math.max(top, (await hero()).speed); return top; }, { timeout: 60000 }).toBeGreaterThan(10);
    const before = await hero(); await page.keyboard.up('KeyW');
    /* (watched each frame in the page: held on, the key flies him back the other way within a second -- a read every 100 ms missed the stop) */
    const watch = page.evaluate(() => new Promise((done) => { const o = { brake: false, clip: null, yaw: [], top: 0, least: 99 }; const t0 = performance.now(); const tick = () => { const h = window.PlazaDebug().heroInfo(); o.top = Math.max(o.top, h.speed); if (h.brake) { o.brake = true; o.clip ||= h.clip; o.yaw.push(h.yaw); } if (o.brake) o.least = Math.min(o.least, h.speed); if ((o.brake && !h.brake) || performance.now() - t0 > 20000) done(o); else requestAnimationFrame(tick); }; tick(); }));
    await page.keyboard.down('KeyS'); const seen = await watch; top = Math.max(top, seen.top);
    await page.screenshot({ path: info.outputPath('iron-brake.png') });
    await page.keyboard.up('KeyS');
    console.log('brake', JSON.stringify({ clip: seen.clip, top, yaw0: before.yaw }));
    expect(seen.brake, '역분사가 걸림').toBe(true); expect(seen.least, '멈춤').toBeLessThan(2);
    for (const y of seen.yaw) expect(Math.abs(Math.atan2(Math.sin(y - before.yaw), Math.cos(y - before.yaw))), '멈추는 동안 방향 그대로').toBeLessThan(0.05);
    expect(top, '최고 16 m/s를 넘지 않음').toBeLessThanOrEqual(16.01);
    /* (네온 hero-brake #3: landed in the middle of a brake -- the brake and its pose over with it; F pressed in the page, in the brake's own frame) */
    await page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), [Q.BEACH.x - 30, Q.BEACH.z]); /* (over land: over the sea F does not land) */
    await page.keyboard.down('KeyW'); await expect.poll(async () => (await hero()).speed, { timeout: 60000 }).toBeGreaterThan(10); await page.keyboard.up('KeyW');
    const landed = page.evaluate(() => new Promise((done) => { const t0 = performance.now(); const tick = () => { const h = window.PlazaDebug().heroInfo(); if (h.brake || performance.now() - t0 > 15000) { document.getElementById('plazaStage').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', bubbles: true })); done(h.brake); } else requestAnimationFrame(tick); }; tick(); }));
    await page.keyboard.down('KeyS'); expect(await landed, '다시 역분사').toBe(true); await page.keyboard.up('KeyS');
    await expect.poll(() => page.evaluate(() => { const h = window.PlazaDebug().heroInfo(); return [window.PlazaDebug().flyInfo().on, h.brake, /Brake$/.test(h.clip || '')]; }), { timeout: 5000 }).toEqual([false, false, false]);
  } finally {
    await Promise.all([post(request, '/api/admin/switches', admin, { heroMove: false }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'fly_jet', on: false } })]);
    await who.context.close();
  }
});

// 영웅 검토 #1: a swing let go over a house -- down on its roof, not through it into the house
test('스파이더맨: 그네가 집 위에서 끝나면 지붕 위에 내려앉음', async ({ browser, request, isMobile }) => {
  test.skip(isMobile, 'PC 실행이 같은 확인을 함'); test.setTimeout(240000); test.skip(!T.dalmaru, '달마루섬');
  const house = T.BUILDINGS.find((b) => b.kind === 'house'); const admin = await adminToken(request);
  await Promise.all([post(request, '/api/admin/switches', admin, { heroMove: true }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'web', on: true } })]); /* (on is the default) */
  const who = await shopper(browser, request, '지붕', 50000000, 'male'); const { page } = who;
  const at = () => page.evaluate(() => { const D = window.PlazaDebug(); const f = D.fall(); return { on: D.flyInfo().on, swing: D.heroInfo().swing, up: f.y - f.ground }; });
  try {
    await page.evaluate(() => localStorage.removeItem('gc.testClassic'));
    expect((await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_spiderman' })).status).toBe(200);
    expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_spiderman' })).status).toBe(200);
    expect((await post(request, '/api/test/quest/grant', who.token, {})).status).toBe(200);
    await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), house.face);
    await expect.poll(() => page.evaluate(([x, z]) => { const D = window.PlazaDebug(); const dx = x - D.x; const dz = z - D.z; const n = Math.hypot(dx, dz); return Boolean(D.blockerAhead(dx / n, dz / n, n)); }, [house.x, house.z]), { timeout: 60000, message: '집이 그려짐' }).toBe(true);
    await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().carInfo().doors)).includes('fly:toggle'), { timeout: 30000 }).toBe(true);
    await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyF'); await expect.poll(async () => (await at()).swing != null, { timeout: 5000 }).toBe(true);
    /* (the swing over -- falling from 15 m: over the house, then down) */
    await page.evaluate(([x, z]) => new Promise((done) => { const tick = () => { const D = window.PlazaDebug(); if (D.flyInfo().on && D.heroInfo().swing != null) return requestAnimationFrame(tick); if (!D.flyInfo().on) return done(); D.teleport(x, z); requestAnimationFrame(tick); }; tick(); }), [house.x, house.z]); /* (held over it: a swing let go still drifts 10 m on) */
    await expect.poll(async () => (await at()).on, { timeout: 15000 }).toBe(false); await page.waitForTimeout(700);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/spider-roof.png` });
    expect((await at()).up, '지붕 높이').toBeGreaterThan(2);
  } finally {
    await post(request, '/api/admin/switches', admin, { heroMove: false });
    await who.context.close();
  }
});
