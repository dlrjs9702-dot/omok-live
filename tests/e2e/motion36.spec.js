const { test, expect } = require('@playwright/test');
const { shopper, post, expectNoScriptError } = require('./skin-support');

// v1.10.79 3인칭 동작·어깨 정비 (assets 36): Shift tapped switches 느리게/보통 걷기, held it runs (the clip follows: SlowWalk,
// Walk, Run); 운동복 is worn over the body made for it. PC 전용 (the phone's 걸음 button calls the same paceDown/paceUp).
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');

test('이동 3단계(Shift 탭·홀드)와 운동복 전용 몸', async ({ browser, request }) => {
  test.setTimeout(120000);
  const who = await shopper(browser, request, '걸음', 500000, 'male');
  const { page, token } = who;
  // 운동복 bought in the classic lobby (the island asks to stand at the shop), then the island with it on
  for (const path of ['/api/skins/buy', '/api/skins/equip']) expect((await post(request, path, token, { skinId: 'avatar_outfit_15' })).status).toBe(200);
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 30000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().bodyUrl), { timeout: 30000 }).toMatch(/body_sports\.glb$/); // its own body under it
  await page.locator('#plazaStage').focus();

  // (흔들림 2차: the speed by the frames drawn -- each frame's time and place, the first 0.3 s (the start) left out; a fixed
  // wait on a runner drawing ~3 frames a second was 2~3 steps, one more or less half the distance)
  let start = null;
  const walkFor = async (ms, want, shift = false) => {
    start ??= await page.evaluate(() => [window.PlazaDebug().x, window.PlazaDebug().z]);
    if (shift) await page.keyboard.down('Shift');
    await page.keyboard.down('KeyW');
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().gait), { timeout: 10000 }).toBe(want); /* (흔들림 2차: the clip waited for, the keys held) */
    await page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), start); /* (back to the start: the wait walked me into the 앉기 board's bed) */
    const r = await page.evaluate((ms) => new Promise((done) => {
      /* (흔들림 12-22, #791 · #799 CI: each frame's own speed, the middle one -- a runner at 3 frames a second had one pull back to where the server
         had me among its three steps: 9 m/s walking, 5 m/s slow). The game's own time: a frame steps at most 0.05 s -- plaza-scene frame() */
      const s = []; const t0 = performance.now();
      const tick = () => { const d = window.PlazaDebug(); const t = performance.now(); if (t - t0 >= 300) s.push([t, d.x, d.z]);
        if (t - t0 < ms || s.length < 8) { requestAnimationFrame(tick); return; }
        const v = s.slice(1).map((b, i) => Math.hypot(b[1] - s[i][1], b[2] - s[i][2]) / Math.min(0.05, Math.max(0.001, (b[0] - s[i][0]) / 1000))).sort((a, b) => a - b); done({ v: v[v.length >> 1], frames: s.length }); };
      requestAnimationFrame(tick); }), ms);
    await page.keyboard.up('KeyW'); if (shift) await page.keyboard.up('Shift');
    await page.keyboard.press('KeyS'); // turn back so the next walk has room
    return r;
  };
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().pace)).toBe('walk');
  const walk = await walkFor(800, 'walk');
  await page.keyboard.press('Shift'); // a tap: 느리게
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().pace)).toBe('slow');
  const slow = await walkFor(800, 'slow');
  expect(slow.v, JSON.stringify({ walk, slow })).toBeLessThan(walk.v * 0.5);
  const run = await walkFor(1200, 'run', true); // held: 뛰기, then back to 느리게
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().pace)).toBe('slow');

  await expectNoScriptError(page);
  await who.context.close();
});
