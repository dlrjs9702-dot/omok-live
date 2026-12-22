const { test, expect } = require('@playwright/test');
const { shopper, expectNoScriptError } = require('./skin-support');

// (12-19 사용자 「잘 잡히지도 않고 잡히는 것도 이상하고 잡혔는지 명확하지도 않아」) the net's catch: the hoop's own way
// through the swing, a 0.5 m ball, meets an insect's 0.25 m one; I turn toward the one aimed at (at most 60°); the ring
// under it. Test insects held still before me (not the server's) -- PC and phone.
test('잠자리채: 앞 1.5 m(높이 0.3 · 1.2)와 옆 40°는 잡히고 3 m는 안 잡힘, 겨눈 곤충 발밑 동그라미', async ({ browser, request, isMobile }) => {
  test.setTimeout(120000);
  const a = await shopper(browser, request, isMobile ? '채휘둘m' : '채휘둘', 0, 'male');
  const { page } = a;
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload(); /* (the island drawn, as the insects' own test) */
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().holdTool('bugnet')), { timeout: 30000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().hoopAt()), { timeout: 10000 }).not.toBeNull();
  await expect(page.locator('#netNear'), '505 A: the net in hand -- the insects near').toHaveText(/^🦋 근처 곤충 \d+$/);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/near-${isMobile ? 'phone' : 'pc'}.png` });
  const tryAt = async (ahead, up, side = 0) => page.evaluate(async ([ah, u, s]) => {
    const d = window.PlazaDebug(); d.testInsectsGone(); d.faceYaw(0); const id = d.testInsect(ah, u, s);
    await new Promise((r) => setTimeout(r, 150)); const ring = d.netRing();
    await new Promise((r) => setTimeout(r, 500)); /* (a swing just before still runs) */
    const hit = await d.netSwingTest(); const sw = d.lastSwing(); d.testInsectsGone(); await new Promise((r) => setTimeout(r, 700));
    return { caught: hit?.insect === id, ring, path: sw?.path };
  }, [ahead, up, side]);
  const low = await tryAt(1.5, 0.3);
  expect(low.path, 'the hoop followed frame by frame').toBeGreaterThan(2);
  expect(low.caught, '앞 1.5 m, 높이 0.3').toBe(true);
  expect(low.ring?.near, 'green: a swing now reaches it').toBe(true);
  expect((await tryAt(1.5, 1.2)).caught, '앞 1.5 m, 높이 1.2').toBe(true);
  expect((await tryAt(1.5, 0.6, (40 * Math.PI) / 180)).caught, '옆 40° (turned toward it)').toBe(true);
  const far = await tryAt(3, 0.3);
  expect(far.caught, '3 m: not caught').toBe(false);
  const grey = await tryAt(2.4, 0.3);
  expect(grey.ring?.near, 'grey: aimed at but too far yet').toBe(false);
  await expectNoScriptError(page);
  await a.context.close();
});

// 네온 611-1 #2: 「원래 몸으로 돌아가기」 switched on and off with the net in hand -- the net back in the new character's hand
test('잠자리채 든 채 원래 몸 켜고 끄기: 채가 손에 그대로', async ({ browser, request, isMobile }) => {
  test.skip(isMobile, 'PC 실행이 같은 확인을 함'); test.setTimeout(120000);
  const { page, context } = await shopper(browser, request, '몸바꿈채', 0, 'male');
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().holdTool('bugnet')), { timeout: 30000 }).toBe(true);
  for (const old of [true, false]) {
    await page.evaluate((on) => { const t = document.getElementById('newBodyToggle'); t.checked = on; t.dispatchEvent(new Event('change')); }, old);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().body211().on), { timeout: 30000 }).toBe(!old);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().body211().model), { timeout: 30000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().hoopAt()), { timeout: 30000, message: `old body ${old}: the net in hand` }).not.toBeNull();
  }
  await context.close();
});
