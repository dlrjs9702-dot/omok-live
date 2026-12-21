const { test, expect } = require('@playwright/test');
const { shopper, quietContest, post } = require('./skin-support');
quietContest(test);

// 545 (사용자 12-21): the new body is everyone's by default -- a boy in 226, a girl in 228, others drawn in it too;
// the menu's 「원래 몸으로 돌아가기」 brings the old one back on this device. PC and phone.
test('새 몸 기본: 남자 226 · 여자 228, 서로에게도 새 몸, 메뉴로 원래 몸', async ({ browser, request }) => {
  test.setTimeout(180000);
  const boy = await shopper(browser, request, '새몸남', 500000, 'male');
  const girl = await shopper(browser, request, '새몸여', 0, 'female');
  const url = (p) => p.evaluate(() => window.PlazaDebug()?.body211()?.url || '');
  expect((await post(request, '/api/skins/buy', boy.token, { skinId: 'avatar_outfit_6' })).status).toBe(200); /* (bought in the lobby: the island asks to stand at the shop) */
  for (const p of [boy.page, girl.page]) { await p.evaluate(() => localStorage.removeItem('gc.testClassic')); await p.reload(); }
  for (const p of [boy.page, girl.page]) await expect.poll(() => p.evaluate(() => window.PlazaDebug()?.running), { timeout: 30000 }).toBe(true);
  await expect.poll(() => url(boy.page), { timeout: 30000 }).toMatch(/\/player226\/player226\.glb$/);
  await expect.poll(() => url(girl.page), { timeout: 30000 }).toMatch(/\/player226\/player228_girl\.glb$/);
  /* the other one, on my screen */
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().othersBody().map((o) => o.url).join(' ')), { timeout: 45000 }).toMatch(/player228_girl\.glb/);
  /* a clip plays on the new body: walk */
  await expect.poll(() => boy.page.evaluate(() => JSON.stringify(window.PlazaDebug().body211('walk'))), { timeout: 30000 }).toMatch(/"model":true,.*"held":true/);
  /* 545 next: an outfit on the new body -- its own file, the default top under it hidden; off again, the default clothes back; the other screen too */
  expect((await post(request, '/api/skins/equip', boy.token, { skinId: 'avatar_outfit_6' })).status).toBe(200);
  await boy.page.reload(); await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 30000 }).toBe(true);
  await expect.poll(() => boy.page.evaluate(() => JSON.stringify(window.PlazaDebug().wardrobe)), { timeout: 30000 }).toContain('wear226.outfit_casual');
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().bodyPieces().join(' ')), { timeout: 30000 }).toMatch(/skin_head/);
  expect(await boy.page.evaluate(() => window.PlazaDebug().bodyPieces())).not.toContain('default_top');
  await expect.poll(() => girl.page.evaluate(() => window.PlazaDebug().othersBody().map((o) => o.outfit).join(' ')), { timeout: 60000 }).toContain('wear226.outfit_casual');
  expect((await post(request, '/api/skins/equip', boy.token, { game: 'avatar', slot: 'outfit', skinId: null })).status).toBe(200);
  await boy.page.reload(); await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 30000 }).toBe(true);
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().bodyPieces().join(' ')), { timeout: 30000 }).toMatch(/default_top/);
  /* the menu: back to the old body */
  await boy.page.evaluate(() => { const t = document.getElementById('newBodyToggle'); t.checked = true; t.dispatchEvent(new Event('change')); });
  await expect.poll(() => url(boy.page), { timeout: 30000 }).not.toMatch(/player22[68]/);
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().othersBody().map((o) => o.url || '').join(' ')), { timeout: 45000 }).not.toMatch(/player22[68]/);
  await boy.page.reload();
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 30000 }).toBe(true);
  await expect.poll(() => url(boy.page), { timeout: 30000 }).not.toMatch(/player22[68]/);
  expect(await boy.page.evaluate(() => document.getElementById('newBodyToggle').checked)).toBe(true);
});
