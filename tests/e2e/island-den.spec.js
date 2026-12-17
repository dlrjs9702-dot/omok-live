// 1.10.341 지하 도박장 (notes underground-den-20261116): the note on its bench (SPACE: the paper and its word) → the exchange,
// 테드's window: the word (the bookcase opens) → down the stairs → (1.10.350) the bar's 칩 바꾸기 → the dice table (the window, a play, the dice on the table)
// → a raid: on the island 마루 and the clerks walking and the 「잠시 자리 비움」; they come down -- the cell. A phone: the table's
// window fits the screen.
const { test, expect } = require('@playwright/test');
const { shopper, post, spaceOn, quietContest, revealTalk } = require('./skin-support');
quietContest(test); // (466: no contest toast over the ones waited for)

/* (1.10.583: one player on the island with the day's word and the ways in -- shared by the two tests below) */
const comeIn = async (browser, request, isMobile) => {
  const a = await shopper(browser, request, isMobile ? '지하손님m' : '지하손님', 100000, 'female'); const { page } = a;
  await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.view.in', 'third'); }); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); /* (D2: the 2D window's drawing must not throw) */
  const day = (await post(request, '/api/test/den', a.token, {})).data; expect(day.word).toBeTruthy();
  const space = () => page.evaluate(() => window.PlazaDebug().space);
  const at = async (door, want) => { await expect.poll(async () => { await page.evaluate((id) => { const d = window.PlazaDebug(); const w = d.doors[id]; if (w) d.teleport(w.x, w.z); }, door); await page.waitForTimeout(500); return page.evaluate(() => window.PlazaDebug().near); }, { timeout: 30000 }).toBe(want ?? door); };
  const press = async (id) => { await at(id); await spaceOn(page, id, isMobile); };
  const sitAt = async (sid) => { const id = `seat:den-${sid}`; await expect.poll(async () => { await page.evaluate((k) => { const d = window.PlazaDebug(); d.standUpNow?.(); const w = window.IslandDen.SEATS_W.find((x) => x.id === k); d.teleport(w.x, w.z); }, `den-${sid}`); await page.waitForTimeout(500); return page.evaluate(() => window.PlazaDebug().near); }, { timeout: 30000 }).toBe(id); await spaceOn(page, id, isMobile); }; /* (D1 결정 160: a game by its chair) */
  const through = async (door, want) => { for (let k = 0; k < 6 && await space() !== want; k += 1) { await press(door); await expect.poll(space, { timeout: 8000 }).toBe(want).catch(() => {}); } expect(await space()).toBe(want); };
  return { a, page, errs, day, space, at, press, sitAt, through };
};

test('지하 도박장: 쪽지 → 테드에게 암호 → 지하 바에서 칩 → 주사위 (+ 함께 내려온 사람)', async ({ browser, request, isMobile }) => {
  test.setTimeout(300000);
  const { a, page, errs, day, space, at, press, sitAt, through } = await comeIn(browser, request, isMobile);
  // the note: its paper and the word
  await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug().den().note)), { timeout: 20000 }).toBe(true);
  await press('den:note'); await expect(page.locator('#plazaDialog .denPaperWord')).toHaveText(day.word, { timeout: 15000 });
  if (isMobile) { const fit = await page.evaluate(() => { const r = document.querySelector('#plazaDialog .denPaper').getBoundingClientRect(); return r.right <= window.innerWidth + 1 && r.left >= -1; }); expect(fit).toBe(true); await a.context.close(); return; }
  await page.evaluate(() => document.getElementById('plazaDialog').close());
  // D5 밀고: to 마루 at the gate -- 「알겠소, 채비하겠소」; the four side by side at the gate, the bell; then over (the test's end)
  await press('mayor'); await revealTalk(page); await page.locator('#plazaDialog [data-topic="work"]').click(); await revealTalk(page);
  await page.locator('#denTipBtn').click(); await expect(page.locator('#plazaDialog')).toContainText('알겠소, 채비하겠소', { timeout: 10000 });
  await page.evaluate(() => document.getElementById('plazaDialog').close());
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().denCrew?.()), { timeout: 15000 }).toEqual({ shown: 4, bell: true });
  if (process.env.DEN_SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: '../den5-gate.png' }); }
  await post(request, '/api/test/den', a.token, { end: true });
  // the exchange, 테드: the word, chips
  await through('stocks', 'exchange');
  await press('exchange:clerk'); await expect(page.locator('#plazaDialog .tedCard')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#plazaDialog .tedAmount')).toHaveCount(0); await expect(page.locator('#plazaDialog button', { hasText: '포인트 → 칩' })).toHaveCount(0); /* (1.10.345: no chips before the word) */
  await page.locator('#plazaDialog .tedWord').fill(day.word); await page.locator('#plazaDialog button', { hasText: '작게 말하기' }).click();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().den().open), { timeout: 10000 }).toBe(true);
  await press('exchange:clerk'); await expect(page.locator('#plazaDialog .tedCard')).toContainText('책장 쪽으로', { timeout: 15000 });
  await expect(page.locator('#plazaDialog button', { hasText: '지갑 전부 칩으로' })).toHaveCount(0); /* (1.10.350: no chips at 테드) */
  await page.evaluate(() => document.getElementById('plazaDialog').close());
  // down the stairs: a table before the bar -- its word; the bar's 칩 바꾸기 (the whole wallet); then the dice
  await through('den:door', 'den');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().den().built)).toBe(true);
  await sitAt('dice_0:0'); await expect(page.locator('#toast')).toContainText('바 카운터', { timeout: 10000 }); await expect(page.locator('#plazaDialog .denCard')).toHaveCount(0);
  await page.evaluate(() => window.PlazaDebug().standUpNow?.()); await press('den:bar'); await expect(page.locator('#plazaDialog .denBarCard')).toBeVisible({ timeout: 15000 });
  await page.locator('#plazaDialog button', { hasText: '지갑 전부 칩으로' }).click(); /* (1.10.346: the whole wallet, 50,000P at least) */
  await expect(page.locator('#plazaDialog .denBarCard .denBarEntry')).toContainText('계단으로 올라가면', { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().denBartender?.()), { timeout: 20000 }).toMatchObject({ model: true, phase: 'post', said: 1 }); /* (D3 189: 밤결 behind the bar, the chips pushed over) */
  if (process.env.DEN_SHOTS) { await page.evaluate(() => document.getElementById('plazaDialog').close()); await page.waitForTimeout(400); await page.screenshot({ path: '../den3-bar.png' }); }
  await page.evaluate(() => document.getElementById('plazaDialog').close());
  await sitAt('dice_0:0'); await expect(page.locator('#plazaDialog .denCard')).toBeVisible({ timeout: 15000 });
  await page.locator('#plazaDialog .denBet').fill('100'); await page.locator('#plazaDialog .denPicks button', { hasText: '크다' }).click();
  await expect(page.locator('#plazaDialog .denOut')).toContainText('주사위', { timeout: 10000 });
  // D2 (190): the window's picture -- each game's canvas drawn, played, the result written under it
  const drawn = () => page.evaluate(() => { const c = document.querySelector('#plazaDialog .denView'); if (!c) return 0;  const d = c.getContext('2d').getImageData(c.width / 2 - 40, c.height / 2 - 40, 80, 80).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 0; return n; });
  await expect.poll(drawn, { timeout: 10000 }).toBeGreaterThan(5000);
  if (process.env.DEN_SHOTS) { await page.waitForTimeout(1500); await page.locator('#plazaDialog').screenshot({ path: '../den2-dice.png' }); }
  for (const [sid, game, pick, word] of [['slots_0:0', 'slots', '당기기', '받았어요|잃었어요'], ['roulette_0:0', 'roulette', '빨강', '빨강|검정|초록'], ['cards_0:0', 'hilo', '더 높다', '다음 카드']]) {
    await page.evaluate(() => document.getElementById('plazaDialog').close());
    await sitAt(sid); await expect(page.locator(`#plazaDialog .denCard[data-game="${game}"] .denView`)).toBeVisible({ timeout: 15000 });
    await expect.poll(drawn, { timeout: 10000 }).toBeGreaterThan(5000);
    await page.locator('#plazaDialog .denBet').fill('100'); await page.locator('#plazaDialog .denPicks button', { hasText: pick }).first().click();
    if (process.env.DEN_SHOTS) { await page.waitForTimeout(700); await page.locator('#plazaDialog').screenshot({ path: `../den2-${game}-mid.png` }); }
    await expect(page.locator('#plazaDialog .denOut')).toContainText(new RegExp(word), { timeout: 10000 });
    if (process.env.DEN_SHOTS) await page.locator('#plazaDialog').screenshot({ path: `../den2-${game}.png` });
  }
  expect(errs).toEqual([]);
  await page.evaluate(() => document.getElementById('plazaDialog').close()); await page.evaluate(() => window.PlazaDebug().standUpNow?.());
  // 1.10.459 문제 기록 ff5b6754 「파묻혀 보여」: another below with me stands on the den's floor on my screen (it was drawn at the island's ground, 1 m down)
  { const c = await shopper(browser, request, '지하동행', 100000, 'male'); const cp = c.page; await cp.evaluate(() => { localStorage.removeItem('gc.testClassic'); }); await cp.reload();
    await expect.poll(() => cp.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    const cSpace = () => cp.evaluate(() => window.PlazaDebug().space);
    const cAt = async (door) => { await expect.poll(async () => { await cp.evaluate((id) => { const d = window.PlazaDebug(); const w = d.doors[id]; if (w) d.teleport(w.x, w.z); }, door); await cp.waitForTimeout(500); return cp.evaluate(() => window.PlazaDebug().near); }, { timeout: 30000 }).toBe(door); };
    const cThrough = async (door, want) => { for (let k = 0; k < 6 && await cSpace() !== want; k += 1) { await cAt(door); await spaceOn(cp, door, false); await expect.poll(cSpace, { timeout: 8000 }).toBe(want).catch(() => {}); } expect(await cSpace()).toBe(want); };
    await cThrough('stocks', 'exchange'); await cAt('exchange:clerk'); await spaceOn(cp, 'exchange:clerk', false); await cp.locator('#plazaDialog .tedWord').fill(day.word); await cp.locator('#plazaDialog button', { hasText: '작게 말하기' }).click();
    await expect.poll(() => cp.evaluate(() => window.PlazaDebug().den().open), { timeout: 10000 }).toBe(true); await cp.evaluate(() => document.getElementById('plazaDialog').close());
    await cThrough('den:door', 'den');
    await expect.poll(async () => { const o = (await page.evaluate(() => window.PlazaDebug().othersActs())).find((x) => x.space === 'den' && x.shown); return o ? Math.abs(o.y - o.myY) : null; }, { timeout: 20000 }).toBeLessThan(0.05);
    await c.context.close(); }
  await a.context.close();
});

test('지하 도박장 단속: 바 아래 → 섬의 걷는 넷·팻말 → 이송(수갑) → 구치소', async ({ browser, request, isMobile }) => {
  test.setTimeout(300000); test.skip(isMobile, '(the phone: the paper fits -- in the test above)');
  const { a, page, day, space, press, through } = await comeIn(browser, request, isMobile);
  await through('stocks', 'exchange'); await press('exchange:clerk'); await expect(page.locator('#plazaDialog .tedCard')).toBeVisible({ timeout: 15000 });
  await page.locator('#plazaDialog .tedWord').fill(day.word); await page.locator('#plazaDialog button', { hasText: '작게 말하기' }).click();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().den().open), { timeout: 10000 }).toBe(true); await page.evaluate(() => document.getElementById('plazaDialog').close());
  await through('den:door', 'den'); await expect.poll(() => page.evaluate(() => window.PlazaDebug().den().built)).toBe(true);
  // a raid: another screen on the island sees the four walk and the sign; then they come down -- the cell
  const b = await shopper(browser, request, '단속구경꾼', 0, 'male'); await b.page.evaluate(() => { localStorage.removeItem('gc.testClassic'); }); await b.page.reload();
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    await post(request, '/api/test/den', a.token, { raid: true, walkM: 60 });
  await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug().den().raid)), { timeout: 15000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().denBartender?.().phase), { timeout: 30000 }).toMatch(/^(toHide|down|hidden)$/); /* (D3: the lamps flicker -- 밤결 to his hatch) */
  const hideShots = process.env.DEN_SHOTS ? (async () => { await page.evaluate(() => { const D = window.IslandDen; const c = D.world(4.6, 2.2); const a = D.world(7.2, 4.2); window.PlazaDebug().photoCam({ cam: [c.x, D.ROOM.y + 2.4, c.z], at: [a.x, D.ROOM.y + 0.8, a.z], fov: 50 }); });
    for (let k = 1; k <= 8; k += 1) { await page.waitForTimeout(600); await page.screenshot({ path: `../den3-hide-${k}.png` }); } await page.evaluate(() => window.PlazaDebug().photoCam(null)); })() : null;
  await b.page.evaluate(() => { const d = window.PlazaDebug(); const w = window.IslandTerrain.facilityDoor('townhall'); d.teleport(w.x + 3, w.z + 3); });
  await expect.poll(() => b.page.evaluate(() => { const d = window.PlazaDebug().den(); return d.crew > 0 && d.sign; }), { timeout: 20000 }).toBe(true);
  await hideShots;
  await post(request, '/api/test/den', a.token, { tick: true });
  // D4 걸어서 이송: out on the island by the exchange, 「이송 중」 and a cuff on each wrist; among the four as they go back; the cell when they are back
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().escort?.()), { timeout: 20000 }).toMatchObject({ tag: '이송 중', cuffs: 2 });
  expect(await space()).toBe('island');
  if (process.env.DEN_SHOTS) { await page.waitForTimeout(3000); await page.evaluate(() => { const p = window.PlazaDebug().escort(); window.PlazaDebug().photoCam({ cam: [p.x + 1.6, p.y + 1.6, p.z + 1.6], at: [p.x, p.y + 0.8, p.z], fov: 45 }); }); await page.waitForTimeout(600); await page.screenshot({ path: '../den4-cuffs.png' }); await page.evaluate(() => window.PlazaDebug().photoCam(null)); }
  await post(request, '/api/test/den', a.token, { walkNow: true });
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().escort()?.walking), { timeout: 15000 }).toBe(true);
  if (process.env.DEN_SHOTS) { await page.waitForTimeout(2500); await page.screenshot({ path: '../den4-walk.png' }); }
  await post(request, '/api/test/den', a.token, { end: true });
  await expect.poll(space, { timeout: 20000 }).toBe('jail');
  expect(await page.evaluate(() => window.PlazaDebug().escort())).toBe(null);
  await post(request, '/api/test/den', a.token, { end: true });
  await b.context.close(); await a.context.close();
});
