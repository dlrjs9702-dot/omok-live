const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const { shopper, quietContest, post } = require('./skin-support');
quietContest(test);

// 564 (12-22): the wardrobe on the new body -- a hat, a necklace, a cape, a tail and shoes over an outfit, all at once: each in its new-body file,
// the dye on it, the outfit's own shoes and the body's own off with the feet back in the worn ones, and no file asked for that is not worn.
test('새 몸 꾸밈: 옷 위에 모자 · 목걸이 · 망토 · 꼬리 · 신발, 염색, 입은 것만 받음', async ({ browser, request }) => {
  test.setTimeout(300000);
  const DRAWN = { timeout: 90000 };
  const worn = { avatar_outfit_6: 'outfit_casual', avatar_hat_10: 'hat_wizard', avatar_necklace_5: 'necklace_gem', avatar_cape_7: 'cape_royal', avatar_tail_2: 'tail_fox', avatar_shoes_10: 'shoes_slippers' };
  const p = await shopper(browser, request, '새몸꾸밈', 2_000_000, 'female');
  for (const skinId of Object.keys(worn)) { /* (from the lobby: the island asks to stand at the shop) */
    expect((await post(request, '/api/skins/buy', p.token, { skinId })).status, skinId).toBe(200);
    expect((await post(request, '/api/skins/equip', p.token, { skinId })).status, skinId).toBe(200);
  }
  expect((await post(request, '/api/avatar/dye', p.token, { itemId: 'avatar_necklace_5', color: 'c22', requestId: randomUUID() })).status).toBe(200);
  const asked = new Set(); p.context.on('request', (r) => { const m = new URL(r.url()).pathname.match(/\/wear226\/(.+)\.glb$/); if (m) asked.add(m[1].replace(/_low$/, '')); });
  await p.page.evaluate(() => localStorage.removeItem('gc.testClassic')); await p.page.reload();
  const names = Object.values(worn);
  await expect.poll(() => p.page.evaluate(() => (window.PlazaDebug()?.wardrobe || []).slice().sort()), DRAWN).toEqual(names.map((n) => `wear226.${n}`).sort());
  const pieces = await p.page.evaluate(() => window.PlazaDebug().bodyPieces().join(' '));
  expect(pieces).toMatch(/skin_footL/); expect(pieces).toMatch(/skin_footR/); expect(pieces).not.toMatch(/default_/);
  expect((await p.page.evaluate(() => window.PlazaDebug().wornColors)).rose).toBe('#34507e');
  expect([...asked].filter((n) => !names.includes(n))).toEqual([]);
  await p.context.close();
});
