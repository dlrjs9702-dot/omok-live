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
      const s = []; const t0 = performance.now(); let game = 0; /* (the game's own time: each frame steps at most 0.05 s -- plaza-scene frame(); a runner at 3 frames a second moved 0.15 s in a real second) */
      const tick = () => { const d = window.PlazaDebug(); const t = performance.now(); if (t - t0 >= 300) { if (s.length) game += Math.min(0.05, (t - s[s.length - 1][0]) / 1000); s.push([t, d.x, d.z, d.gait]); }
        if (t - t0 < ms || s.length < 4) { requestAnimationFrame(tick); return; }
        const a = s[0]; const b = s[s.length - 1]; done({ v: Math.hypot(b[1] - a[1], b[2] - a[2]) / game, frames: s.length }); };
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
