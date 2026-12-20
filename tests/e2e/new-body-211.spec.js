const { test, expect } = require('@playwright/test');
const { shopper, grant, buyAndEquip, expectNoScriptError } = require('./skin-support');
const A = require('../../public/plaza/island-assets');

/* 새 몸 211 옷 구조 (사용자 12-20 22:00): the menu's 「새 몸 써 보기」 puts the new body on with its own face and hair; an item bought
   and worn shows on it only if it has a _211 file, else that slot's default stays (island-assets player211Of) */
const skinOf = (wearId) => Object.keys(A.WARDROBE).find((k) => A.WARDROBE[k] === wearId);
const D = A.DEFAULT_211;

async function newBodyOn(page) {
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug?.()?.placeNow)), { timeout: 60000 }).toBe(true);
  await page.locator('#gameMenuBtn').click();
  await page.locator('#newBodyToggle').check();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().body211().url), { timeout: 40000 }).toMatch(/player211/);
}
const worn = (page) => page.evaluate(() => window.PlazaDebug().body211().worn);

test('새 몸 211: 메뉴로 켜면 기본 얼굴 · 머리, _211 없는 옷은 기본 그대로, _211 있는 옷은 입음', async ({ browser, request }) => {
  test.setTimeout(240000);
  const who = await shopper(browser, request, '새몸', 0, 'male'); const { page } = who;
  /* (bought from the lobby -- on the island the shop's counter has to be near) */
  const cape = 'wear.cape_short'; expect(A.WEAR_211.has(cape)).toBe(false);
  const has = [...A.WEAR_211].find((id) => skinOf(id) && A.REGISTRY[id]?.fit?.slot !== 'cape'); /* (one with its _211 file, 에셋's batches) */
  await grant(request, who, 400000); await buyAndEquip(request, who, [skinOf(cape), ...(has ? [skinOf(has)] : [])]);
  await newBodyOn(page);
  /* the cape has no _211 file: not on the new body -- the defaults; the one with its file worn as itself */
  const want = has ? `${has}@211` : null;
  await expect.poll(async () => { const w = await worn(page); return w.includes(D.hair) && !w.some((id) => id.startsWith(cape)) && (!want || w.includes(want)); }, { timeout: 30000 }).toBe(true);
  if (!want) expect(await worn(page)).toEqual([D.face, D.hair, 'wear.basic_shirt@211', 'wear.basic_pants@211', 'wear.shoes@211'].sort()); /* (the male base clothes' _211 files) */
  expect((await page.evaluate(() => window.PlazaDebug().body211().colors)).hair).toBe('#4a3326');
  await expectNoScriptError(page);
  await who.context.close();
});
