const { test, expect } = require('@playwright/test');
const { shopper, get, post, expectNoScriptError, intoMall, outOfMall, standForGood } = require('./skin-support');
const T = require('../../public/plaza/island-terrain.js');

// B 47 처음 온 사람 안내 (IDEAS #future-onboarding; 사용자 2026-10-18: 첫 접속이면 무조건, 끝난 뒤에도 광장 한쪽 안내 주민이
// 말 걸면 가르쳐 줌): the steps one by one with a big line and an arrow, done where they happen, the welcome paid once;
// her talk teaches again or starts it over. (Tests start it themselves -- a test account is new.) PC 전용.
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');

test('안내 주민: 단계마다 큰 안내·화살표, 걷기·화면 돌리기·말 걸기로 진행, 끝나면 환영 선물 한 번, 말 걸면 다시 배우기', async ({ browser, request }) => {
  test.setTimeout(240000);
  const a = await shopper(browser, request, '새내기', 0, 'female');
  const { page } = a;
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  expect((await get(request, '/api/island/guide', a.token)).data.active).toBe(false); // (not started by itself in tests)
  await expect(page.locator('#guidePanel')).toBeHidden();
  // (문제 기록 1103 9) no guide standing apart: the 출석대's keeper does it -- its stamp card's 「섬 안내」, the topics and 「처음부터 다시 배우기」
  expect((await page.evaluate(() => window.PlazaDebug().guide())).door).toBeFalsy();
  const G = T.facilityDoor('attendance'); const door = await page.evaluate(() => window.PlazaDebug().doors.attendance);
  const toDesk = async () => { await expect.poll(async () => { await page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), [door.x, door.z]); await page.waitForTimeout(600); return page.locator('#plazaHint').textContent(); }, { timeout: 20000 }).toContain('출석'); await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); };
  await toDesk(); await page.getByRole('button', { name: '섬 안내' }).click();
  await expect(page.getByRole('button', { name: '처음부터 다시 배우기' })).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: '걸어 보기' }).click(); await expect(page.locator('.lostRequestLine')).toContainText('방향키');
  await page.getByRole('button', { name: '처음부터 다시 배우기' }).click();
  await expect(page.locator('#guidePanel')).toContainText('안내 1/7'); await expect(page.locator('#guidePanel')).toContainText('걸어 보기');
  /* (1.10.451 DESIGN.md:391: on the island the guide is paper too -- light and opaque, its words 4.5:1 or more on it) */
  expect(await page.evaluate(() => { const rgba = (s) => { const m = s.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; }; const lum = (c) => c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const p = document.getElementById('guidePanel'); const bg = rgba(getComputedStyle(p).backgroundColor); const b = lum(bg);
    const worst = Math.min(...[p, ...p.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => { const a = lum(rgba(getComputedStyle(e).color)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }));
    return { paper: bg[3] >= 0.99 && b > 0.7, ok: worst >= 4.5, worst: +worst.toFixed(1) }; })).toMatchObject({ paper: true, ok: true });
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/451-guide-${test.info().project.name}.png` });
  // 1 걷기, 2 화면 돌리기: watched on the page
  await page.evaluate((p) => window.PlazaDebug().teleport(p.x, p.z), T.PLAZA_C || { x: 0, z: 0 }); // (the plaza's middle, either island)
  await expect(page.locator('#guidePanel')).toContainText('화면 돌려 보기', { timeout: 10000 });
  await page.evaluate(() => window.PlazaDebug().setCamYaw(1.5));
  await expect(page.locator('#guidePanel')).toContainText('출석하기', { timeout: 10000 });
  // 3 출석 (1.10.458 결정 142 A): the arrow toward the desk while far, gone by it; 「오늘 출석하기」 there marks it (opening the card alone not)
  await page.evaluate((p) => window.PlazaDebug().teleport(p.x - 20, p.z - 20), T.PLAZA_C || { x: 0, z: 0 }); await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.PlazaDebug().guide())).toMatchObject({ arrow: true, target: { x: G.x, z: G.z } });
  await toDesk(); expect((await page.evaluate(() => window.PlazaDebug().guide())).arrow).toBe(false);
  await expect(page.locator('#guidePanel')).toContainText('출석하기'); await page.getByRole('button', { name: /오늘 출석하기/ }).click();
  // 4 낚싯대 사기: the arrow toward the 백화점
  await expect(page.locator('#guidePanel')).toContainText('낚싯대 사기', { timeout: 10000 }); await page.evaluate(() => document.getElementById('plazaDialog').close());
  { const S = T.facilityDoor('store'); await page.evaluate((p) => window.PlazaDebug().teleport(p.x - 20, p.z - 20), T.PLAZA_C || { x: 0, z: 0 }); await expect.poll(() => page.evaluate(() => window.PlazaDebug().guide()), { timeout: 15000 }).toMatchObject({ arrow: true, target: { x: S.x, z: S.z } }); }
  // a step out of order counts for nothing; the rest in order (5 물고기: an arrow to a shore), the welcome once
  expect((await post(request, '/api/island/guide', a.token, { done: 'menu' })).data.step).toBe(3);
  // 12-22 검토: inside the 백화점 the arrow is to the rod on its wall (it pointed back through the door); bought there, no arrow till out -- then the shore nearest that door
  { const guide = () => page.evaluate(() => window.PlazaDebug().guide()); await intoMall(page); const rod = await page.evaluate(() => window.IslandStore.standFor('fishing_rod'));
    await expect.poll(guide, { timeout: 15000 }).toMatchObject({ arrow: true, aim: { x: rod.x, z: rod.z } });
    await standForGood(page, 'fishing_rod', '낚싯대'); await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); await page.locator('#goodCard').getByRole('button', { name: /^1개/ }).click();
    await expect(page.locator('#guidePanel')).toContainText('물고기 1마리 낚기', { timeout: 15000 }); await page.evaluate(() => document.getElementById('plazaDialog').close());
    await page.waitForTimeout(500); expect(await guide()).toMatchObject({ arrow: false, target: null }); await outOfMall(page); await expect.poll(async () => Boolean((await guide()).target), { timeout: 15000 }).toBe(true);
    const S = T.facilityDoor('store'); const to = (p) => Math.hypot(p.x - S.x, p.z - S.z); const best = Math.min(...(await page.evaluate(() => window.IslandTerrain.shoreSpots())).map(to)); expect(to((await guide()).target)).toBeLessThan(best + 6); }
  /* (465 Codex 452~460 #9: the rod and the fish steps by the server's records -- a rod in the bag, a fish in the 도감) */
  await post(request, '/api/test/island/give', a.token, { itemId: 'fishing_rod', qty: 1 });
  let last = (await post(request, '/api/island/guide', a.token, { done: 'rod' })).data; expect(last.step).toBe(4);
  await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  await expect(page.locator('#guidePanel')).toContainText('물고기 1마리 낚기', { timeout: 15000 }); await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug().guide().target)), { timeout: 15000 }).toBe(true);
  await post(request, '/api/test/island/give', a.token, { itemId: 'fish_goby', qty: 1, meta: { size: 8 }, dex: true });
  for (const kind of ['fish', 'games', 'menu']) last = (await post(request, '/api/island/guide', a.token, { done: kind })).data;
  expect([last.done, last.active, last.gift]).toEqual([true, false, 2000]);
  await post(request, '/api/island/guide', a.token, { restart: true });
  for (const kind of ['move', 'camera', 'attend', 'rod', 'fish', 'games', 'menu']) last = (await post(request, '/api/island/guide', a.token, { done: kind })).data;
  expect([last.done, last.gift]).toEqual([true, 0]); // (the welcome was paid)
  if (process.env.SHOT_DIR) { // (458: the 백화점 and 게임관 steps point at their doors; photos)
    await post(request, '/api/island/guide', a.token, { restart: true }); for (const kind of ['move', 'camera']) await post(request, '/api/island/guide', a.token, { done: kind });
    for (const [kind, id] of [['attend', 'store'], ['rod', null], ['fish', 'games']]) {
      await post(request, '/api/island/guide', a.token, { done: kind }); if (!id) continue; await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
      const D = T.facilityDoor(id); await page.evaluate((p) => window.PlazaDebug().teleport(p.x - 20, p.z - 20), T.PLAZA_C || { x: 0, z: 0 });
      await expect.poll(() => page.evaluate(() => window.PlazaDebug().guide()), { timeout: 15000 }).toMatchObject({ arrow: true, target: { x: D.x, z: D.z } });
      await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOT_DIR}/chromium-guide-${id}.png` });
    }
  }
  await expectNoScriptError(page);
  await a.context.close();
});
