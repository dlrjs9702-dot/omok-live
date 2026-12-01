const { test, expect } = require('@playwright/test');
const { shopper, get, expectNoScriptError } = require('./skin-support');

// 1.10.460 H2 한판마당 혼자 액션 (notes docs/hanpan-h2-prep-20261130.md, 결정 148~155 A): 총알 피하기 · 질주 레이싱 open from their game hall cards
// (the 순발력 set), each round opened by the server, the frames run; the race has no 1인칭 / free course / online choices. PC and phone.
test('H2 혼자 액션: 총알 피하기 · 질주 레이싱 -- 게임관 카드, 서버가 판을 열고, 화면이 돌아감', async ({ browser, request }) => {
  test.setTimeout(150000);
  const a = await shopper(browser, request, '혼자액션'); const { page, token } = a;
  const cards = await page.evaluate(() => window.GamehallCatalog.GAMES.filter((g) => g.id === 'bullets' || g.id === 'racing').map((g) => [g.id, g.name, g.set]));
  expect(cards).toEqual([['bullets', '총알 피하기', 'reflex'], ['racing', '질주 레이싱', 'reflex']]);
  const records = (await get(request, '/api/solo/reflex', token)).data.records; for (const [id] of cards) expect(records).toHaveProperty(id);
  for (const [id] of cards) {
    const started = page.waitForResponse((r) => r.url().endsWith('/api/solo/reflex/start') && r.request().method() === 'POST');
    await page.evaluate((g) => { window.GameLaunch.play(g); }, id);
    expect((await started).status(), id).toBe(200);
    await expect(page.locator('#reflexView .reflexFrame.playing'), id).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(2500); // (its frames: a script error would show -- the race's countdown and first metres too)
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${test.info().project.name}-h2-${id}.png` });
    await expectNoScriptError(page);
    await page.locator('#reflexQuitBtn').click(); await expect(page.locator('#reflexView .reflexFrame.playing')).toBeHidden();
  }
  await a.context.close();
});
