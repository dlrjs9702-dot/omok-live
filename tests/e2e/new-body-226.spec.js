const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const { shopper, quietContest, post } = require('./skin-support');
quietContest(test);

// 545 (사용자 12-21): the new body is everyone's by default -- a boy in 226, a girl in 228, others drawn in it too;
// the menu's 「원래 몸으로 돌아가기」 brings the old one back on this device. PC and phone.
test('새 몸 기본: 남자 226 · 여자 228, 서로에게도 새 몸, 메뉴로 원래 몸', async ({ browser, request }) => {
  test.setTimeout(600000);
  /* (#782 CI: `bodyUrl` is the body asked for -- the model itself is drawn 24-27 s after the island runs without a GPU, past 30 s on the CI box, and the
     island's own start took 16-24 s there: every wait here gets the 90 s the other specs give a start) */
  const DRAWN = { timeout: 90000 };
  /* the island on, then the body drawn: how long that took is written down, never failed on (12-22: 24-27 s without a GPU, 6-10 with one) */
  const arrive = async (p, who) => {
    await expect.poll(() => p.evaluate(() => window.PlazaDebug()?.running), DRAWN).toBe(true); const t = Date.now();
    await expect.poll(() => p.evaluate(() => window.PlazaDebug().body211()?.model), DRAWN).toBe(true);
    const took = `${who} ${((Date.now() - t) / 1000).toFixed(1)}s`; test.info().annotations.push({ type: 'body drawn after', description: took }); console.log('body drawn after', took);
  };
  const boy = await shopper(browser, request, '새몸남', 500000, 'male');
  const girl = await shopper(browser, request, '새몸여', 0, 'female');
  const url = (p) => p.evaluate(() => window.PlazaDebug()?.body211()?.url || '');
  expect((await post(request, '/api/skins/buy', boy.token, { skinId: 'avatar_outfit_6' })).status).toBe(200); /* (bought in the lobby: the island asks to stand at the shop) */
  for (const p of [boy.page, girl.page]) { await p.evaluate(() => localStorage.removeItem('gc.testClassic')); await p.reload(); }
  await Promise.all([arrive(boy.page, 'boy'), arrive(girl.page, 'girl')]);
  await expect.poll(() => url(boy.page), DRAWN).toMatch(/\/player226\/player226\.glb$/);
  await expect.poll(() => url(girl.page), DRAWN).toMatch(/\/player226\/player228_girl\.glb$/);
  /* the other one, on my screen */
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().othersBody().map((o) => o.url).join(' ')), DRAWN).toMatch(/player228_girl\.glb/);
  /* a clip plays on the new body: walk */
  await expect.poll(() => boy.page.evaluate(() => JSON.stringify(window.PlazaDebug().body211('walk'))), DRAWN).toMatch(/"model":true,.*"held":true/);
  /* a blink: the old body's shut eyes never drawn (they came in the air behind the new head) */
  expect(await boy.page.evaluate(() => new Promise((ok) => { const D = window.PlazaDebug(); const was = D.feeling().blinks || 0; const t0 = Date.now(); const id = setInterval(() => { const f = D.feeling(); if (f.shown.some((x) => x.includes('_x_')) || (f.blinks || 0) > was + 1 || Date.now() - t0 > 20000) { clearInterval(id); ok({ blinked: (f.blinks || 0) > was, old: f.shown.filter((x) => x.includes('_x_')) }); } }, 15); }))).toEqual({ blinked: true, old: [] });
  /* a lost thing picked up: on the chest, before me -- it hung on the back (the new body's file faces the other way) */
  const lost = (await post(request, '/api/test/island/lost', boy.token, {})).data.event; const carry = () => boy.page.evaluate(() => window.PlazaDebug().carry);
  await boy.page.evaluate(([x, z]) => window.PlazaWarp(x, z), [lost.x, lost.z]); await boy.page.locator('#plazaStage').focus();
  await expect.poll(async () => { if ((await carry()).mine !== lost.id) await boy.page.keyboard.press('Space'); await boy.page.waitForTimeout(1000); return (await carry()).mine; }, { timeout: 30000 }).toBe(lost.id);
  await expect.poll(carry, { timeout: 60000 }).toMatchObject({ arms: true, held: true, on: 'Chest', front: true });
  /* 545 next: an outfit on the new body -- its own file, the default top under it hidden; off again, the default clothes back; the other screen too */
  expect((await post(request, '/api/skins/equip', boy.token, { skinId: 'avatar_outfit_6' })).status).toBe(200);
  await boy.page.reload(); await arrive(boy.page, 'boy in an outfit');
  await expect.poll(() => boy.page.evaluate(() => JSON.stringify(window.PlazaDebug().wardrobe)), DRAWN).toContain('wear226.outfit_casual');
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().bodyPieces().join(' ')), DRAWN).toMatch(/skin_head/);
  expect(await boy.page.evaluate(() => window.PlazaDebug().bodyPieces().join(' '))).not.toMatch(/default_top/);
  await expect.poll(() => girl.page.evaluate(() => window.PlazaDebug().othersBody().map((o) => o.outfit).join(' ')), DRAWN).toContain('wear226.outfit_casual');
  /* the outfit's file does not come: the body stands all the same, in its own clothes */
  await boy.page.addInitScript(() => { const real = window.fetch; window.fetch = (r, o) => (sessionStorage.getItem('test.lost') && String(r.url || r).includes('/wear226/outfit_casual') ? Promise.reject(new TypeError('lost')) : real(r, o)); }); /* (not a route: the worker holds the file already) */
  await boy.page.evaluate(() => sessionStorage.setItem('test.lost', '1')); await boy.page.reload(); await arrive(boy.page, 'boy without the outfit file');
  expect(await boy.page.evaluate(() => [window.PlazaDebug().wardrobe, window.PlazaDebug().bodyPieces().includes('default_top')])).toEqual([[], true]);
  await boy.page.evaluate(() => sessionStorage.removeItem('test.lost'));
  expect((await post(request, '/api/skins/equip', boy.token, { game: 'avatar', slot: 'outfit', skinId: null })).status).toBe(200);
  await boy.page.reload(); await arrive(boy.page, 'boy, the outfit off');
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().bodyPieces().join(' ')), DRAWN).toMatch(/default_top/);
  /* the menu: back to the old body */
  await boy.page.evaluate(() => { const t = document.getElementById('newBodyToggle'); t.checked = true; t.dispatchEvent(new Event('change')); });
  await expect.poll(() => url(boy.page), DRAWN).not.toMatch(/player22[68]/);
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug().othersBody().map((o) => o.url || '').join(' ')), DRAWN).not.toMatch(/player22[68]/);
  await boy.page.reload();
  await expect.poll(() => boy.page.evaluate(() => window.PlazaDebug()?.running), DRAWN).toBe(true);
  await expect.poll(() => url(boy.page), DRAWN).not.toMatch(/player22[68]/);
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
