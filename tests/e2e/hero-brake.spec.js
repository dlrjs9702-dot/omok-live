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
    const before = await hero(); await page.keyboard.up('KeyW'); await page.keyboard.down('KeyS');
    const seen = { brake: false, clip: null, yaw: [] };
    await expect.poll(async () => { const h = await hero(); if (h.brake) { seen.brake = true; seen.clip ||= h.clip; seen.yaw.push(h.yaw); } top = Math.max(top, h.speed); return h.speed; }, { timeout: 20000, intervals: [100] }).toBeLessThan(0.5);
    await page.screenshot({ path: info.outputPath('iron-brake.png') });
    await page.keyboard.up('KeyS');
    console.log('brake', JSON.stringify({ clip: seen.clip, top, yaw0: before.yaw }));
    expect(seen.brake, '역분사가 걸림').toBe(true);
    for (const y of seen.yaw) expect(Math.abs(Math.atan2(Math.sin(y - before.yaw), Math.cos(y - before.yaw))), '멈추는 동안 방향 그대로').toBeLessThan(0.05);
    expect(top, '최고 16 m/s를 넘지 않음').toBeLessThanOrEqual(16.01);
    /* (네온 hero-brake #3: landed in the middle of a brake -- the brake and its pose over with it; F pressed in the page, in the brake's own frame) */
    await page.keyboard.down('KeyW'); await expect.poll(async () => (await hero()).speed, { timeout: 60000 }).toBeGreaterThan(10); await page.keyboard.up('KeyW');
    const landed = page.evaluate(() => new Promise((done) => { const t0 = performance.now(); const tick = () => { const h = window.PlazaDebug().heroInfo(); if (h.brake || performance.now() - t0 > 15000) { document.getElementById('plazaStage').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', bubbles: true })); done(h.brake); } else requestAnimationFrame(tick); }; tick(); }));
    await page.keyboard.down('KeyS'); expect(await landed, '다시 역분사').toBe(true); await page.keyboard.up('KeyS');
    await expect.poll(() => page.evaluate(() => { const h = window.PlazaDebug().heroInfo(); return [window.PlazaDebug().flyInfo().on, h.brake, /Brake$/.test(h.clip || '')]; }), { timeout: 5000 }).toEqual([false, false, false]);
  } finally {
    await Promise.all([post(request, '/api/admin/switches', admin, { heroMove: false }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'fly_jet', on: false } })]);
    await who.context.close();
  }
});
