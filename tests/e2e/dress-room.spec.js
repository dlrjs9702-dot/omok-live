const { test, expect } = require('@playwright/test');
const { shopper, get, intoMall, expectNoScriptError } = require('./skin-support');

// 3-1 꾸미기 창 (사용자 2026-10-19, gamecenter-notes docs/shop-tryon-20261019.md): the clothes shop, 성형외과 and the
// 변신 의상실 show my character in 3D beside their list from the moment they open; pointing at (or tapping) an item puts
// it on there; closing puts the preview away and leaves what I wear as it was. PC and phone.
test('꾸미기 창: 열자마자 내 모습, 항목을 가리키면 바로 입은 모습, 닫으면 정리', async ({ browser, request, isMobile }) => {
  test.setTimeout(240000);
  const who = await shopper(browser, request, '꾸미기손님', 1000000, 'female'); const { page } = who;
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  const point = async (el) => { if (isMobile) await el.tap(); else await el.hover(); };
  // the clothes shop: the 3D at once, then the pointed card's name on it
  let press = await intoMall(page, 'avatar', isMobile); await press();
  const shopView = page.locator('#skinShopTryOn');
  await expect(shopView.locator('canvas.dressCanvas')).toBeVisible({ timeout: 15000 });
  await expect(shopView.locator('.skinTryOnCap strong')).toHaveText('지금 내 모습');
  // (bugs 11·12) one line an item beside my 3D look, no pictures; the island under the window drawn twice a second, not
  // every frame; the list to its end
  await expect(page.locator('#skinShopBody .skinCard').first()).toBeVisible();
  // (12-22: the line and the tag only for what the new body does not show yet)
  const waits = await page.evaluate(() => { const A = window.IslandAssets; return [...document.querySelectorAll('#skinShopBody .skinCard')].map((c) => { const part = A.WARDROBE[c.querySelector('button').dataset.skin]; return [Boolean(part && !A.REGISTRY[`wear226.${part.slice(5)}`]), c.textContent.includes('새 몸 준비 중')]; }); });
  expect(waits.length).toBeGreaterThan(5); expect(waits.filter(([want, has]) => want !== has)).toEqual([]);
  await expect(page.locator('#skinShopBody .newBodyNote')).toHaveCount(waits.some(([want]) => want) ? 1 : 0);
  await expect(page.locator('#skinShopBody .skinCard canvas')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().covered)).toBe(true);
  const drawn = await page.evaluate(() => window.PlazaDebug().draws); await page.waitForTimeout(2000);
  expect(await page.evaluate(() => window.PlazaDebug().draws) - drawn).toBeLessThanOrEqual(6);
  await page.locator('#skinShopBody .skinCard').last().scrollIntoViewIfNeeded(); await page.locator('#skinShopBody .skinCard').first().scrollIntoViewIfNeeded();
  const card = page.locator('#skinShopBody .skinCard').nth(2); const cardName = (await card.locator('.skinName').textContent()).trim();
  await point(card.locator('.skinName'));
  await expect(shopView.locator('.skinTryOnCap strong')).toContainText(cardName);
  // picked: a green edge, the detail strip, the bar's 구매 = the card's own button; 착용 전 → 착용 후 beside the preview
  await card.locator('.skinName').click();
  await expect(card).toHaveClass(/selected/);
  await expect(page.locator('.skinShopDialog .dressDetail strong')).toHaveText(cardName);
  /* (1.10.451 DESIGN.md:391: on the island the detail strip and the bar are paper -- light and opaque, their words 4.5:1 or more) */
  for (const sel of ['.skinShopDialog .dressDetail', '.skinShopDialog .dressBar']) expect(await page.evaluate((s) => { const rgba = (t) => { const m = t.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; }; const lum = (c) => c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const p = document.querySelector(s); const bg = rgba(getComputedStyle(p).backgroundColor); const b = lum(bg);
    const worst = Math.min(...[p, ...p.querySelectorAll(':scope > *, p, strong, span')].filter((e) => e.offsetParent && getComputedStyle(e).backgroundColor === getComputedStyle(p).backgroundColor || e === p || rgba(getComputedStyle(e).backgroundColor)[3] === 0).filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => { const a = lum(rgba(getComputedStyle(e).color)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }), 99);
    return { sel: s, paper: bg[3] >= 0.99 && b > 0.7, ok: worst >= 4.5, worst: +worst.toFixed(1) }; }, sel)).toMatchObject({ paper: true, ok: true });
  /* (451 총괄: 착용 전 → 착용 후 shown only with both pictures really drawn -- no broken picture meanwhile) */
  await expect.poll(() => page.evaluate(() => { const c = document.querySelector('.skinShopDialog .dressCompare'); return c && !c.classList.contains('hidden') ? [...c.querySelectorAll('img')].map((i) => i.complete && i.naturalWidth > 0) : 'hidden'; }), { timeout: 30000 }).toEqual([true, true]);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/451-dress-${isMobile ? 'phone' : 'pc'}.png` });
  await expect(page.locator('.skinShopDialog .dressBuy')).toHaveText(await card.locator('button[data-skin]').textContent());
  await expect(shopView.locator('.dressCompare')).toBeVisible();
  // 선물하기 (사용자 2026-10-19 「선물 허용으로」「우체국으로 쪽지 오는걸로」): for another account -- theirs, a note in their 우체통, I pay
  const friendName = `받는이${Date.now() % 100000}`; const friend = await shopper(browser, request, friendName, 0, 'male');
  const before = (await get(request, '/api/points', who.token)).data.balance;
  await page.locator('.skinShopDialog .dressBar .dressGift').click();
  const form = page.locator('.skinShopDialog .dressGiftForm');
  await expect(form.locator('select option', { hasText: friendName })).toHaveCount(1);
  await form.locator('select').selectOption({ label: friendName });
  await form.locator('input').fill('생일 축하해!');
  await form.getByRole('button', { name: '보내기' }).click();
  await page.locator('#askYesOk').click(); /* (449: the island's paper, not the browser's confirm) */
  await expect(form).toBeHidden({ timeout: 15000 });
  const skinId = await card.locator('button[data-skin]').getAttribute('data-skin');
  await expect.poll(async () => (await get(request, '/api/skins', friend.token)).data.owned.includes(skinId)).toBe(true);
  const mail = (await get(request, '/api/island/mail', friend.token)).data.letters.find((l) => l.skinId === skinId);
  expect(mail.text).toBe('생일 축하해!'); expect(mail.skinName).toBe(cardName);
  expect((await get(request, '/api/points', who.token)).data.balance).toBeLessThan(before);
  await friend.context.close();
  for (let k = 0; k < 3; k += 1) await shopView.getByRole('button', { name: '다음 모습' }).click(); // 정면 → 옆 → 뒤 → 걷기
  await page.locator('#skinShopCloseBtn').click();
  await expect(shopView).toBeHidden();
  await expectNoScriptError(page);
  await who.context.close();
});

// (CI 2차 단축: on its own -- the whole was past four minutes on the phone run) 염색사 and the 변신 의상실 (565 A: the 성형외과 is closed)
test('꾸미기 창: 염색사·변신 의상실도 열자마자 내 모습, 가리키면 입은 모습, 닫으면 아무것도 남지 않음', async ({ browser, request, isMobile }) => {
  test.setTimeout(240000);
  const who = await shopper(browser, request, '꾸미기둘', 1000000, 'female'); const { page } = who;
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  const point = async (el) => { if (isMobile) await el.tap(); else await el.hover(); };
  let press;
  // 염색사: a colour on me; 변신 의상실: the transformation on me
  // (bugs 10: the 변신 의상실 first, then 염색사 -- whose window shows none of the other's list; closed, neither stays on the page)
  for (const [place, item] of [['transform', '#transformShop .tfRow strong'], ['dye', '.lookShop button[data-key]']]) {
    press = await intoMall(page, place, isMobile); await press();
    const view = page.locator('#plazaDialogBody .dressSide');
    await expect(view.locator('canvas.dressCanvas')).toBeVisible({ timeout: 15000 });
    const el = page.locator(item).nth(1); const label = (await el.textContent()).trim();
    await point(el);
    await expect(view.locator('.skinTryOnCap strong')).toContainText(label.replace(/ · 지금$/, ''));
    if (place === 'dye') { await expect(page.locator('#plazaDialogBody #transformShop')).toHaveCount(0); await expect(page.locator('.newBodyNote:visible')).toHaveCount(0); } // (the hair and eye colours show already: no note)
    await page.locator('#plazaCloseBtn').click(); await expect(view).toBeHidden();
    await expect(page.locator('.dressRoom:visible, .lookShop:visible, #transformShop:visible')).toHaveCount(0);
  }
  expect(await page.evaluate(() => window.PlazaDebug().transformation ?? null)).toBe(null); // (pointed at, never worn)
  await expectNoScriptError(page);
  await who.context.close();
});
