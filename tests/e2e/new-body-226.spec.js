const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const { shopper, quietContest, post } = require('./skin-support');
quietContest(test);

// 545 (사용자 12-21): the new body is everyone's by default -- a boy in 226, a girl in 228, others drawn in it too;
// the menu's 「원래 몸으로 돌아가기」 brings the old one back on this device. PC and phone.
test('새 몸 기본: 남자 226 · 여자 228, 서로에게도 새 몸, 메뉴로 원래 몸', async ({ browser, request }) => {
  test.setTimeout(180000);
  const boy = await shopper(browser, request, '새몸남', 0, 'male');
  const girl = await shopper(browser, request, '새몸여', 0, 'female');
  const url = (p) => p.evaluate(() => window.PlazaDebug()?.body211()?.url || '');
  for (const p of [boy.page, girl.page]) { await p.evaluate(() => localStorage.removeItem('gc.testClassic')); await p.reload(); }
  for (const p of [boy.page, girl.page]) await expect.poll(() => p.evaluate(() => window.PlazaDebug()?.running), { timeout: 30000 }).toBe(true);
  await expect.poll(() => url(boy.page), { timeout: 30000 }).toMatch(/\/player226\/player226\.glb$/);
  await expect.poll(() => url(girl.page), { timeout: 30000 }).toMatch(/\/player226\/player228_girl\.glb$/);
  /* the other one, on my screen */
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().othersBody().map((o) => o.url).join(' ')), { timeout: 45000 }).toMatch(/player228_girl\.glb/);
  /* a clip plays on the new body: walk */
  await expect.poll(() => boy.page.evaluate(() => JSON.stringify(window.PlazaDebug().body211('walk'))), { timeout: 30000 }).toMatch(/"model":true,.*"held":true/);
  /* a blink: the old body's shut eyes never drawn (they came in the air behind the new head) */
  expect(await boy.page.evaluate(() => new Promise((ok) => { const D = window.PlazaDebug(); const was = D.feeling().blinks || 0; const t0 = Date.now(); const id = setInterval(() => { const f = D.feeling(); if (f.shown.some((x) => x.includes('_x_')) || (f.blinks || 0) > was + 1 || Date.now() - t0 > 20000) { clearInterval(id); ok({ blinked: (f.blinks || 0) > was, old: f.shown.filter((x) => x.includes('_x_')) }); } }, 15); }))).toEqual({ blinked: true, old: [] });
  /* a lost thing picked up: on the chest, before me -- it hung on the back (the new body's file faces the other way) */
  const lost = (await post(request, '/api/test/island/lost', boy.token, {})).data.event; const carry = () => boy.page.evaluate(() => window.PlazaDebug().carry);
  await boy.page.evaluate(([x, z]) => window.PlazaWarp(x, z), [lost.x, lost.z]); await boy.page.locator('#plazaStage').focus();
  await expect.poll(async () => { if ((await carry()).mine !== lost.id) await boy.page.keyboard.press('Space'); await boy.page.waitForTimeout(1000); return (await carry()).mine; }, { timeout: 30000 }).toBe(lost.id);
  await expect.poll(carry, { timeout: 60000 }).toMatchObject({ arms: true, held: true, on: 'Chest', front: true });
  /* the menu: back to the old body */
  await boy.page.evaluate(() => { const t = document.getElementById('newBodyToggle'); t.checked = true; t.dispatchEvent(new Event('change')); });
  await expect.poll(() => url(boy.page), { timeout: 30000 }).not.toMatch(/player22[68]/);
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().othersBody().map((o) => o.url || '').join(' ')), { timeout: 45000 }).not.toMatch(/player22[68]/);
  await boy.page.reload();
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 30000 }).toBe(true);
  await expect.poll(() => url(boy.page), { timeout: 30000 }).not.toMatch(/player22[68]/);
  expect(await boy.page.evaluate(() => document.getElementById('newBodyToggle').checked)).toBe(true);
});

// 565 (12-22): the hair and eye dyes bought at the 염색사 show on the new body (they stayed in the old wardrobe's parts);
// 「처음 색으로」 gives the file's own colours back.
test('새 몸 염색: 머리색 · 눈 색이 보이고 처음 색으로 돌아감', async ({ browser, request }) => {
  test.setTimeout(180000);
  const worn = (p) => p.page.evaluate(() => { const d = window.PlazaDebug(); return d?.running && /player22[68]/.test(d.body211()?.url || '') && d.wornColors ? { hair: d.wornColors.hair || null, eyes: d.wornColors.eyes || null } : 'loading'; });
  const island = async (p, on) => { await p.page.evaluate((v) => (v ? localStorage.removeItem('gc.testClassic') : localStorage.setItem('gc.testClassic', '1')), on); await p.page.reload(); };
  const dye = async (p, colors) => { // (from the lobby: on the island the 염색사 has to be near -- so off it first)
    for (const [itemId, color] of Object.entries(colors)) await expect.poll(async () => { await post(request, '/api/plaza/leave', p.token, {}); return (await post(request, '/api/avatar/dye', p.token, { itemId, color, requestId: randomUUID() })).status; }, { timeout: 30000 }).toBe(200);
    await island(p, true);
  };
  for (const [label, gender] of [['새몸염색남', 'male'], ['새몸염색여', 'female']]) {
    const p = await shopper(browser, request, label, 50000, gender);
    await dye(p, { base_hair: 'c05', eyes: 'c22' });
    await expect.poll(() => worn(p), { timeout: 60000 }).toEqual({ hair: '#e2c27a', eyes: '#34507e' });
    await island(p, false); await dye(p, { base_hair: null, eyes: null });
    await expect.poll(() => worn(p), { timeout: 60000 }).toEqual({ hair: null, eyes: null });
    await p.context.close();
  }
});
