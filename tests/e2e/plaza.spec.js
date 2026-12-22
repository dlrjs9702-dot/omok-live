const { test, expect } = require('@playwright/test');
const { post, get, shopper, buyAndEquip, expectNoScriptError, spaceOn, pressFishArrows, bagTabFor, adminToken, serverClock, quietContest } = require('./skin-support');
quietContest(test); // (466: no contest toast over the ones waited for)
const { paperLooks } = require('./island-paper');

// 게임 아일랜드: 방향키 이동, 시설 근처 안내, Space·클릭이 같은 시설 창을 열고, 창이 열린 동안 이동이 멈춘다.
// v1.9.7부터 일반 사용자에게 기존 로비 전환 UI는 없고, 계정 메뉴는 관리자 창(관리자만)·내 정보·접속 종료만 둔다. PC 전용.
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');
// The plaza is one shared square and each page renders 3D: these run one after another (users of another test would
// walk into this one, and several software-rendered pages at once are slow).
test.describe.configure({ mode: process.env.CI ? 'parallel' : 'default' }); // (CI: each part has its own server and runs one test at a time -- 'parallel' lets the three PC parts split this file's tests, not the whole file into one)

// 달마루섬 5단계: the island the server runs (the same terrain file, ISLAND_MAP) -- the places these tests walk to come
// from it on either island
const T = require('../../public/plaza/island-terrain.js'); const DAL = T.MAP === 'dalmaru';
const PC = T.PLAZA_C || { x: 0, z: 0 };
const LANE = DAL ? { x: 0.6, z: -40 } : { x: -1, z: 22 }; // a straight walk going south (the harbour walk / 대청마당 to 물가 거리)
const state = (page) => page.evaluate(() => { const d = window.PlazaDebug(); return d && { x: d.x, z: d.z, near: d.near, running: d.running }; });
// CI 3차 후속: up, and its islanders out -- just after `running` the page works out the islanders' route grid in one task
// (island-npcs.js buildGrid: 1.5 s on a fast PC, past 8 s on a slow one) and nothing else runs meanwhile, a check's
// page.evaluate included: a 8 s check right after a reload never got to read anything (첫 접속 성별, 광장 챔피언)
const islandSettled = (page) => page.evaluate(() => { const d = window.PlazaDebug(); return Boolean(d?.running) && d.wanderers.length >= window.IslandCast.WALKERS.length; }); /* (314 CI: 13:35~15:00, the 대회's hours, 가락 walks to its tent too -- an eleventh) */ // (v1.10.216: the rounds are 27, a tests' server -- the table off -- has the ten out)

// These tests check movement, sync, collision and the island's rules, not its 3D models (tests/e2e/island-assets.spec.js
// does that): every registered model is switched off, so each page draws the light procedural island. On a CI runner
// (software rendering) several pages full of seasonal and Low models made these the slowest, flakiest tests.
// v1.10.29: and a smaller window (still a PC width, about half the pixels): on the 2-core CI runner two or three
// software-rendered pages starved each other's timers -- a first position post 23 s late, a toast 5 s late.
async function islandPage(page) {
  await page.setViewportSize({ width: 960, height: 680 });
  await page.evaluate(() => {
    localStorage.removeItem('gc.testClassic');
    localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null]))));
  });
  await page.reload();
}

async function intoPlaza(browser, request, label, points = 0, clockSkew = 0) {
  const who = await shopper(browser, request, label, points);
  await expect(who.page.locator('#lobbyView')).toBeVisible();
  if (clockSkew) await who.page.addInitScript((skew) => { const realNow = Date.now.bind(Date); Date.now = () => realNow() + skew; }, clockSkew);
  await islandPage(who.page);
  await expect(who.page.locator('#lobbyView')).toBeVisible();
  // (CI 2차: the island's own signal that it is shown -- on a busy runner the scene takes longer than 15 s to come up
  // after the lobby; the canvas is checked once it says so)
  await expect.poll(() => state(who.page).then((s) => s?.running), { timeout: 60000 }).toBe(true);
  await expect(who.page.locator('#plazaStage canvas.plazaCanvas')).toBeVisible();
  // v1.10.41: these tests are about the island itself -- October's night (its decor, bats and lights) is the Halloween
  // tests' (island-assets.spec), and on a software-rendered runner it made this file too slow for its shard
  await who.page.evaluate(() => window.PlazaDebug().halloween.set(false));
  return who;
}

// v1.10.63 메뉴 (IDEAS 2026-10-11): no account bar; Esc opens the menu (not while typing), Esc closes it, the theme
// chosen there is kept, and a window opened from it replaces it
test('Esc 메뉴: 섬에서 Esc로 열고 닫기, 입력 중에는 열리지 않음, 테마 선택 유지, 내 정보로 넘어감', async ({ browser, request }) => {
  test.setTimeout(90000); // a 3D island page: slower on CI
  const a = await intoPlaza(browser, request, '메뉴');
  const { page } = a;
  try {
    const menu = page.locator('#gameMenuDialog');
    await expect(page.locator('.islandTopbar')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark'); // the default
    await page.locator('#plazaStage').focus();
    await page.keyboard.press('Escape');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await page.keyboard.press('Enter'); // the chat input: Esc there cancels the typing, never opens the menu
    await expect(page.locator('#islandChatInput')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    // (#629 검토: opened and shut by clicks -- close() hands focus to the ☰ first; the island takes it back, so I and Enter still work)
    await page.locator('#gameMenuBtn').click(); await expect(menu).toBeVisible(); await page.locator('#gameMenuCloseBtn').click(); await expect(menu).toBeHidden();
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('plazaStage');
    await page.locator('#gameMenuBtn').click();
    await expect(menu).toBeVisible();
    await page.locator('input[name="gcTheme"][value="light"]').check();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
    // 449 밝은 테마 안 보이던 글자: each one's words against its own background (one put over another composited) 4.5:1 or more
    expect(await page.evaluate(() => {
      const rgba = (s) => { const m = s.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
      const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const out = {}; const box = document.createElement('div'); document.body.append(box);
      for (const cls of ['chatJumpBtn', 'boardOverlay', 'twentyCategory', 'twentyStatus', 'twentyPrivate', 'twentyResult']) {
        const e = document.createElement(cls === 'chatJumpBtn' ? 'button' : 'div'); e.className = cls; e.textContent = '글자'; box.append(e);
        const layers = []; for (let n = e; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] >= 1) break; }
        let bg = [255, 255, 255]; for (const c of layers.reverse()) bg = bg.map((v, i) => v * (1 - c[3]) + c[i] * c[3]);
        const [a, b] = [lum(rgba(getComputedStyle(e).color)), lum(bg)]; out[cls] = +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1);
      }
      box.remove(); return Object.entries(out).filter(([, v]) => v < 4.5);
    })).toEqual([]);
    // (1.10.322 편의 1) U2 화면 3단계: the two details set together, 「지금 화면」 says what is drawn; back to 자동
    await page.locator('input[name="gcScreen"][value="min"]').check();
    await expect(page.locator('#screenNowLine')).toContainText('최대한 가볍게 · 낮음 ·');
    expect(await page.evaluate(() => [document.getElementById('qualitySelect').value, document.getElementById('renderScaleSelect').value, localStorage.getItem('gc.quality'), localStorage.getItem('gc.renderScale')])).toEqual(['0', '60', '0', '60']);
    await page.locator('input[name="gcScreen"][value="auto"]').check(); await expect(page.locator('#screenNowLine')).toContainText('지금 화면: 자동');
    await expect(page.locator('#unstuckBtn')).toBeVisible(); await expect(page.locator('#controlsBtn')).toBeVisible();
    // U4 조작법: PC (this device) and phone side by side
    await page.locator('#controlsBtn').click(); const card = page.locator('.controlsCard'); await expect(card).toBeVisible();
    await expect(card.locator('.controlsCol h3')).toHaveText(['PC (지금 기기)', '폰']); await expect(card.locator('dt').first()).toHaveText('W A S D · 방향키');
    await page.locator('#plazaCloseBtn').click(); await expect(card).toBeHidden(); /* (349 A: the window's own 닫기 only) */
    // U5 지금 자리 over the minimap, U3 막혔을 때 (364: the nearest free spot within 15 m, not 대청마당): from far off, moved a little
    await expect.poll(() => page.locator('.islandPlaceChip span').textContent(), { timeout: 10000 }).toMatch(/^대청마당/);
    await page.evaluate(() => window.PlazaDebug().teleport(-60, -30)); await expect.poll(() => page.evaluate(() => window.PlazaDebug().placeNow().words), { timeout: 10000 }).toMatch(/^이웃골/);
    await expect(page.locator('#unstuckBtn')).toHaveText('막혔을 때 빠져나오기');
    await page.locator('#gameMenuBtn').click(); await page.locator('#unstuckBtn').click(); await expect(menu).toBeHidden();
    await expect(page.locator('#toast')).toContainText('근처 빈 자리로 옮겼어요');
    await expect.poll(() => page.evaluate(() => { const p = window.PlazaDebug().placeNow(); return Math.hypot(p.x + 60, p.z + 30) <= 15.5; }), { timeout: 10000 }).toBe(true);
    await page.locator('#gameMenuBtn').click(); await expect(page.locator('#unstuckBtn')).toBeVisible();
    await page.locator('#unstuckBtn').click(); await expect(page.locator('#toast')).toContainText('10분에 한 번'); /* (once in 10 minutes; the menu stays) */
    await page.locator('#myInfoBtn').click();
    await expect(page.locator('#myInfoDialog')).toBeVisible();
    await expect(menu).toBeHidden();
    await page.reload();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
    await page.evaluate(() => localStorage.removeItem('gc.theme'));
  } finally { await a.context.close(); }
});

test('광장 시설: 원거리 클릭은 창을 열지 않고 근처에서만 클릭·SPACE 실행', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const a = await intoPlaza(browser, request, '근접 클릭');
  const { page } = a;
  try {
    const door = await page.evaluate(() => window.PlazaDebug().doors.board);
    await page.evaluate(async (d) => window.PlazaWarp(d.x + 4, d.z), door);
    await expect.poll(async () => {
      const p = await state(page); return Math.hypot(p.x - door.x, p.z - door.z);
    }).toBeGreaterThan(2.4);
    const far = await page.evaluate(() => window.PlazaDebug().screenOf('board'));
    await page.mouse.click(far.x, far.y);
    await expect(page.locator('#plazaDialog')).toBeHidden();
    await page.evaluate(async (d) => window.PlazaWarp(d.x, d.z), door);
    await expect(page.locator('#plazaHint')).toHaveText('SPACE · 게시판');
    const near = await page.evaluate(() => window.PlazaDebug().screenOf('board'));
    await page.mouse.click(near.x, near.y);
    await expect(page.locator('#plazaDialogTitle')).toHaveText('게시판');
    await page.locator('#plazaCloseBtn').click();
    await page.keyboard.press('Space');
    await expect(page.locator('#plazaDialog')).toBeVisible();
    await expectNoScriptError(page);
  } finally { await a.context.close(); }
});

test('상점 전환: 이전 목록을 비우고 늦은 응답이 새 상점을 덮지 않는다', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const a = await intoPlaza(browser, request, '상점 응답'); const { page } = a;
  let release; let firstSeen; const pending = new Promise((resolve) => { release = resolve; });
  const seen = new Promise((resolve) => { firstSeen = resolve; }); let requests = 0;
  try {
    await page.route('**/api/skins', async (route) => {
      const first = ++requests === 1; const response = await route.fetch(); const data = await response.json();
      data.balance = first ? 111 : 222;
      if (first) { firstSeen(); await pending; }
      await route.fulfill({ response, json: data });
    });
    await require('./skin-support').intoMall(page, 'avatar'); // v1.10.92: the shops are the 백화점's sectors (v1.10.211: the 옷가게 on the 2nd floor)
    await expect(page.locator('#plazaHint')).toHaveText('SPACE · 옷가게');
    await page.keyboard.press('Space'); await seen;
    await page.keyboard.press('Escape');
    const sit = await require('./skin-support').intoMall(page, 'hair'); // (v1.10.211: hair at a 꾸미기 mirror -- sat, its button)
    await sit();
    await expect(page.locator('#skinShopTitle')).toHaveText('미용실');
    await expect(page.locator('#skinShopBalance')).toHaveText('보유 222P');
    const lateResponse = page.waitForResponse((r) => r.url().endsWith('/api/skins') && r.status() === 200);
    release(); await lateResponse;
    await expect(page.locator('#skinShopBalance')).toHaveText('보유 222P');
    await expectNoScriptError(page);
  } finally { release(); await a.context.close(); }
});

test('광장: 방향키로 걷고, 시설 앞 안내, Space와 클릭이 같은 창을 열며 창이 열린 동안 멈춘다', async ({ browser, request }) => {
  test.setTimeout(process.env.CI ? 120000 : 60000); /* (CI 2차: the island's start alone may take 60 s on the runner) */ // a software-rendered 3D page walking to two facilities: about 21-29 s on a CI runner already
  const a = await intoPlaza(browser, request, '광장');
  const { page } = a;
  await expect(page.locator('#announcementsCard')).toBeHidden(); // the classic lobby sections are put away

  // Arrow keys move the character.
  const start = await state(page);
  await page.keyboard.down('KeyW'); // held until it has walked (a busy machine renders few frames)
  await expect.poll(async () => start.z - (await state(page)).z, { timeout: 10000 }).toBeGreaterThan(0.3);
  await page.keyboard.up('KeyW');

  // At the game hall: its 「스킨」 tab opens the game skin shop (v1.10.211 백화점 개편 A안: no longer in the 백화점, no keeper)
  await expect.poll(async () => { await page.evaluate(() => window.PlazaDebug().place('games')); await page.waitForTimeout(500); return page.locator('#plazaHint').textContent(); }, { timeout: 20000 }).toContain('게임관');
  await page.locator('#plazaStage').focus(); await page.keyboard.press('Space');
  await page.locator('.gamehallChip[data-cat="skins"]').click();
  await expect(page.locator('#skinShopDialog')).toBeVisible();
  await expect(page.locator('#skinShopTitle')).toHaveText('게임 스킨 상점');
  await expect(page.locator('#skinShopDialog').getByRole('tab', { name: '광장 아바타' })).toHaveCount(0); // character skins: the shop next door
  const before = await state(page);
  await page.keyboard.down('KeyA'); await page.waitForTimeout(300); await page.keyboard.up('KeyA');
  const during = await state(page);
  expect(Math.hypot(during.x - before.x, during.z - before.z)).toBeLessThan(0.01); // no walking while a window is open
  await page.keyboard.press('Escape');
  await expect(page.locator('#skinShopDialog')).toBeHidden();
  await page.keyboard.press('Escape'); await expect.poll(() => page.evaluate(() => document.body.classList.contains('plazaMode'))).toBe(true); // (v1.10.211: Esc again leaves the game hall, back on the island)
  await page.locator('#plazaStage').focus(); await page.keyboard.down('KeyS'); // back to walking right away
  await expect.poll(async () => { const now = await state(page); return Math.hypot(now.x - during.x, now.z - during.z); }, { timeout: 10000 }).toBeGreaterThan(0.2);
  await page.keyboard.up('KeyS');

  // A click on a facility runs the same action: the board opens the notices in a window, closing puts them back.
  await page.evaluate(() => window.PlazaDebug().place('board'));
  await page.waitForTimeout(300);
  const board = await page.evaluate(() => window.PlazaDebug().screenOf('board'));
  await page.mouse.click(board.x, board.y);
  await expect(page.locator('#plazaDialog')).toBeVisible();
  await expect(page.locator('#plazaDialogTitle')).toHaveText('게시판');
  await expect(page.locator('#plazaDialog #announcementsCard')).toBeVisible();
  await page.locator('#plazaCloseBtn').click();
  await expect(page.locator('#plazaDialog')).toBeHidden();
  await expect(page.locator('#lobbyHighlights #announcementsCard')).toHaveCount(1);

  // The mission board and the records hall.
  await page.evaluate(() => window.PlazaDebug().place('missions'));
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 미션판'); // the next frame marks it as near (a slow runner pressed too early)
  await page.keyboard.press('Space');
  await expect(page.locator('#missionDialog')).toBeVisible();
  await page.locator('#missionTabEvents').click(); // v1.8.9: the events tab is live (open events or "none")
  await expect(page.locator('#missionPanelEvents')).toBeVisible();
  await expect(page.locator('#eventSummary')).not.toHaveText('');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.PlazaDebug().place('records'));
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 전적관');
  await page.keyboard.press('Space');
  await expect(page.locator('#plazaDialog #myRecordsCard')).toBeVisible();
  await page.keyboard.press('Escape');

  // Attendance: the keeper pays the daily reward once (창 2단계: on the stamp card -- attendance-card.spec)
  await page.evaluate(() => window.PlazaDebug().place('attendance'));
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 출석');
  await page.keyboard.press('Space');
  await page.locator('#plazaDialog .stampBtn').click();
  await expect(page.locator('#attendanceBtn')).toHaveText('오늘 출석 완료');

  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.73 게임관 전면 개편 (IDEAS #future-gamehall-renewal): Space at the door opens the game hall's own screen (the island
// sleeps), every game is a card, a card opens its sheet, 방 만들기 there makes the room; out of the room back to the game
// hall, and 「‹ 섬으로」 (or Esc) back to the island where I was
test('게임 아일랜드: 게임관 전용 화면 → 카드 → 상세 시트 → 방 만들기, 나오면 게임관, ‹ 섬으로 아일랜드 유지', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const a = await intoPlaza(browser, request, '게임관');
  const { page } = a;
  await page.evaluate(() => window.PlazaDebug().place('games'));
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 게임관');
  const at = await state(page);
  await page.keyboard.press('Space');
  const hall = page.locator('#gamehallView');
  await expect(hall).toBeVisible();
  expect((await state(page)).running).toBe(false); // the island sleeps behind it
  await expect(page.locator('#plazaDialog')).toBeHidden();
  const cards = hall.locator('.gameCard');
  await expect(cards).toHaveCount(await page.evaluate(() => window.GamehallCatalog.GAMES.filter((g) => !g.soon).length));
  await expect(hall.locator('.gamehallToday')).toContainText('오늘의 게임');
  await expect(hall.locator('[data-sum="week"]')).toHaveText('0판');
  await expect(hall.locator('.gameChoice, [data-game-mode]')).toHaveCount(0); // no 멀티/싱글 tabs, no old buttons
  // a chip shows its games only; arrow keys walk the chips
  await hall.locator('.gamehallChip[data-cat="ai"]').click();
  await expect(cards).toHaveCount(5); /* (484 결정 255: 달무리 사목 · 윷놀이 too) */
  await page.keyboard.press('ArrowLeft');
  await expect(hall.locator('.gamehallChip[data-cat="solitaire"]')).toBeFocused();
  await hall.locator('.gamehallChip[data-cat="solo"]').click(); await hall.locator('.gameCard[data-game="climb"]').click();
  await page.locator('#gameSheetActions button', { hasText: '시작' }).click(); await expect(page.locator('#climbDialog')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('#climbDialog')).toBeHidden();
  await hall.locator('.gamehallChip[data-cat="all"]').click();
  // (문제 기록 1103 10, 사용자 2026-11-04) W/A/S/D: S from the chips the first card, D the next, S the one below it, W back, W on the top row the chips
  await page.keyboard.press('KeyS'); await expect(cards.first()).toBeFocused();
  await page.keyboard.press('KeyD'); await expect(cards.nth(1)).toBeFocused();
  const cols = await page.evaluate(() => { const c = [...document.querySelectorAll('#gamehallGrid .gameCard')]; const t = c[0].getBoundingClientRect().top; return c.filter((x) => Math.abs(x.getBoundingClientRect().top - t) < 4).length; });
  await page.keyboard.press('KeyS'); await expect(cards.nth(1 + cols)).toBeFocused();
  await page.keyboard.press('ArrowUp'); await expect(cards.nth(1)).toBeFocused();
  await page.keyboard.press('KeyW'); await expect(hall.locator('.gamehallChip[data-cat="all"]')).toBeFocused();
  // the 오목 card: its sheet, 방 만들기 with 오목's own options only, the room
  await hall.locator('.gameCard[data-game="omok"]').click();
  const sheet = page.locator('#gameSheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('#gameSheetName')).toHaveText('오목');
  await expect(sheet.locator('.gameSheetHow li')).toHaveCount(3);
  await expect(sheet.locator('.gameSheetActions button')).toHaveText(['빠른 시작', '방 만들기', 'AI 연습']);
  await sheet.getByRole('button', { name: '방 만들기' }).click();
  await expect(sheet.locator('#omokModeChoices')).toBeVisible();
  await expect(sheet.locator('#baseballDigitChoices')).toBeHidden();
  await expect(sheet.locator('#gostopStakeChoices')).toBeHidden();
  await sheet.locator('#createRoomBtn').click();
  await expect(page.locator('#roomView')).toBeVisible();
  await expect(hall).toBeHidden();
  await expect(page.locator('.lobbyTopGrid #createRoomBtn')).toHaveCount(1); // the form went back home
  await page.locator('#leaveRoomBtn').click();
  await expect(hall).toBeVisible(); // back to choosing a game
  // (v1.10.243 U1 한판마당) the sheet the one start screen: the AI's level as pills there, 「AI 연습」 the round at once (no second
  // start screen), its ✕ back here; the hall's buttons the three kinds -- no old .ghost, the sheet's 50 px and more
  await hall.locator('.gameCard[data-game="connect4"]').click();
  await expect(sheet.locator('.gameSheetChoice[aria-label="AI 난이도"] .hpPill')).toHaveText(['AI 쉬움', 'AI 보통', 'AI 어려움']);
  await sheet.locator('.gameSheetChoice[aria-label="AI 난이도"] .hpPill', { hasText: 'AI 어려움' }).click();
  await expect(sheet.locator('.gameSheetChoice[aria-label="AI 난이도"] .hpPill.on')).toHaveText('AI 어려움');
  // (v1.10.270, CI chromium-13: another test's connect4 room still playing -- the sheet's 공개방 list showed its 「관전하기」, a
  // room row's own small button (the lobby's list too), not one of the hall's; that list left out, any other named)
  expect(await page.locator('#gamehallView .ghost, #gameSheet .ghost').evaluateAll((els) => els.filter((e) => !e.closest('.publicRoomList')).map((e) => `${e.id || e.className}: ${e.textContent.trim().slice(0, 20)}`))).toEqual([]);
  for (const b of await sheet.locator('.gameSheetActions .hpBtn').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(50);
  await sheet.getByRole('button', { name: 'AI 연습' }).click();
  await expect(page.locator('#reflexView .reflexFrame.playing')).toBeVisible(); await expect(page.locator('#reflexMenu')).toBeHidden();
  await page.locator('#reflexQuitBtn').click();
  await expect(hall).toBeVisible();
  // Esc closes a sheet, then leaves for the island where I stood
  await hall.locator('.gameCard[data-game="baseball"]').click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(hall).toBeHidden();
  await expect.poll(() => state(page).then((s) => s?.running)).toBe(true);
  const back = await state(page);
  expect(Math.hypot(back.x - at.x, back.z - at.z)).toBeLessThan(0.5);
  await expect(page.locator('#lobbyModeBtn')).toHaveCount(0);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug?.()?.running)).catch(() => false), { timeout: 60000 }).toBe(true); await expect(page.locator('#plazaStage canvas.plazaCanvas')).toBeVisible(); // (CI 2차: the scene's own shown signal first)
  await expect(page.locator('#lobbyModeBtn')).toHaveCount(0);
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.9.2 광장 V2: 상점의 광장 아바타 탭(헤어·의상·모자, 칭호)과 광장 캐릭터가 같은 모습이고, 장착하면 바로 바뀐다.
test('광장 아바타: 상점에서 산 헤어·의상·모자와 전설 칭호가 광장 캐릭터와 이름표에 바로 나온다', async ({ browser, request }) => {
  test.setTimeout(process.env.CI ? 120000 : 60000); /* (CI 2차: the island's start alone may take 60 s on the runner) */ // a software-rendered 3D page through the shop: 18-29 s on a CI runner, at the default 30 s on a slow one
  const a = await shopper(browser, request, '아바타', 7_000_000);
  const { page } = a;
  await buyAndEquip(request, a, ['avatar_hair_6', 'avatar_outfit_5', 'omok_l1']);
  expect((await post(request, '/api/skins/buy', a.token, { skinId: 'avatar_hat_4' })).status).toBe(200); // owned, not worn yet
  expect((await post(request, '/api/skins/title', a.token, { skinId: 'omok_l1' })).status).toBe(200);
  await islandPage(page);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true); // (CI 2차: up to 60 s on the runner)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().look), { timeout: 8000 }).toEqual({ hair: 'avatar_hair_6', outfit: 'avatar_outfit_5', gender: 'male' }); // v1.10.3: the look carries the chosen body
  expect(await page.evaluate(() => window.PlazaDebug().title)).toBe('천상 바둑');
  expect(await page.evaluate(() => window.PlazaDebug().tag)).toBe(true);

  // v1.10.30 상점가 꾸미기 점포 세분화: 옷가게는 의상과 칭호, 미용실은 헤어, 잡화점은 모자·장식만 판다; 장착하면 바로 바뀐다.
  const dialog = page.locator('#skinShopDialog');
  const visit = async (id, name, count) => {
    const press = await require('./skin-support').intoMall(page, id); // v1.10.92: the shops are the 백화점's sectors
    if (id === 'hair') await press(); // (v1.10.211: hair at a 꾸미기 mirror -- sat, its button)
    else { await expect(page.locator('#plazaHint')).toHaveText(`SPACE · ${name}`); await page.keyboard.press('Space'); }
    await expect(dialog.locator('#skinShopTitle')).toHaveText(name);
    await expect(dialog.locator('.skinTab:not([data-slot])')).toHaveCount(1); await expect(dialog.locator('.skinTab:not([data-slot])')).toHaveAttribute('data-family', 'avatar'); // game skins are sold next door (3-1: the lone tab not shown)
    await expect(dialog.locator('.skinCard')).toHaveCount(count);
  };
  await visit('hair', '미용실', 34); // v1.10.74: +17 original hairstyles
  await expect(dialog.locator('.skinCard')).toContainText(['양갈래 머리']);
  await dialog.locator('#skinShopCloseBtn').click();
  await visit('accessories', '소품 가게', 57 - 12 - 10 + 1); /* v1.10.92 + 포차코 머리장식; B 46 + 산타 모자·루돌프 머리띠; X1 + 털 귀마개; 2026-10-21 변신 옷 정리: IP 12·동물 10 모자 빠짐 */ // v1.10.74: +16 original and 11 character hats
  // v1.10.32: the five accessory slots, a tab each (the hats first)
  await expect(dialog.locator('.skinSlotTabs [role=tab]')).toHaveText(['모자·장식', '망토', '꼬리', '신발', '목걸이']);
  await expect(dialog.locator('.skinCard').filter({ hasText: '왕관' })).toContainText('고급 · 모자·장식');
  await dialog.locator('.skinSlotTabs [role=tab]').filter({ hasText: '망토' }).click();
  await expect(dialog.locator('.skinCard')).toHaveCount(27 - 5); // v1.10.74: +8 original and 5 character capes; B 46 + 눈꽃 망토 (2026-10-21: the 5 character capes gone)
  await expect(dialog.locator('.skinCard').filter({ hasText: '작은 날개 망토' })).toContainText('전설 · 망토');
  await expect(dialog.locator('.skinCard').filter({ hasText: '작은 날개 망토' })).toContainText('400,000P'); // 전설 (v1.10.35)
  await dialog.locator('.skinSlotTabs [role=tab]').filter({ hasText: '모자·장식' }).click();
  await expect(dialog.locator('.skinTitle')).toHaveCount(0); // the title is the clothes shop's
  await dialog.locator('.skinCard').filter({ hasText: '왕관' }).getByRole('button', { name: '장착' }).click();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().look.hat), { timeout: 8000 }).toBe('avatar_hat_4');
  await dialog.locator('#skinShopCloseBtn').click();
  await visit('avatar', '옷가게', 62 - 12 - 10 + 1); /* v1.10.92 + 포차코 의상; B 46 + 산타 옷; X1 + 크리스마스 스웨터; 2026-10-21 변신 옷 정리: IP 12·동물 10 옷 빠짐 */ // v1.10.74: +19 original and 11 character outfits
  await expect(dialog.locator('.skinTitle.selected')).toHaveText('천상 바둑');
  await expect(dialog.locator('.skinTitle.selected')).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.locator('.skinTitle.selected')).toHaveCSS('border-color', 'rgb(138, 106, 74)'); // (문제 기록 1103 11: on the island the shop is paper -- the chosen one its tag line, not the blue ring)
  await dialog.locator('.skinTitle').filter({ hasText: '칭호 없음' }).click();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().title), { timeout: 8000 }).toBe(null);
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.9.3 광장 V3: 다른 접속자의 위치·방향·이름표가 보이고, 방에 들어가면 사라졌다가 돌아오면 다시 보이며, 새로고침해도 다시 보인다.
test('멀티유저 광장: 서로의 캐릭터와 이동이 보이고 입장·퇴장·새로고침이 반영된다', async ({ browser, request }) => {
  test.setTimeout(180000); // two 3D island pages at once (a slow CI runner went past 60 s, v1.10.2)
  const a = await intoPlaza(browser, request, '앨리스');
  const b = await intoPlaza(browser, request, '밥');
  const idOf = (who) => expect.poll(() => who.page.evaluate(() => window.PlazaDebug()?.myId), { timeout: 30000 }) /* (the server's join reply: past 10 s on a busy runner) */.toBeTruthy().then(() => who.page.evaluate(() => window.PlazaDebug().myId));
  const aId = await idOf(a); const bId = await idOf(b);
  const seen = (who, id) => who.page.evaluate((other) => (window.PlazaDebug()?.others || []).find((o) => o.id === other) || null, id);
  await expect.poll(() => seen(b, aId), { timeout: 10000 }).not.toBeNull();
  await expect.poll(() => seen(a, bId), { timeout: 10000 }).not.toBeNull();
  expect((await seen(b, aId)).tag).toBe(true);
  expect(await seen(a, aId)).toBeNull(); // never myself

  // a walks to the shop door: b sees a's character arrive there.
  // a warp, not place(): a walk-check from the spawn would stop at b when b happens to stand on the straight line (v1.9.6 collision)
  const door = await a.page.evaluate(async () => { const d = window.PlazaDebug().doors.records; /* (v1.10.92: the shops are inside the 백화점) */ await window.PlazaWarp(d.x, d.z); return { x: window.PlazaDebug().x, z: window.PlazaDebug().z }; });
  await expect.poll(async () => { const o = await seen(b, aId); return o ? Math.hypot(o.x - door.x, o.z - door.z) : 99; }, { timeout: 10000 }).toBeLessThan(0.5);

  // v1.10.8: a walks down the harbour walk; on b's screen a moves on evenly -- never backward, never faster than a
  // run in a frame (no surge after a late update), and arrives where a stopped
  // (the lane clear of other players first: the server stops a walk at one, plazaSeparate, and sets the walker back)
  await expect.poll(() => a.page.evaluate(([L, keep]) => (window.PlazaDebug()?.others || []).filter((o) => o.id !== keep && Math.abs(o.x - L.x) < 2.5 && o.z > L.z - 2 && o.z < L.z + 12).length, [LANE, bId]), { timeout: 30000 }).toBe(0);
  await a.page.evaluate((p) => window.PlazaWarp(p.x, p.z), LANE);
  await expect.poll(async () => { const o = await seen(b, aId); return o ? Math.hypot(o.x - LANE.x, o.z - LANE.z) : 99; }, { timeout: 10000 }).toBeLessThan(0.5);
  const watching = b.page.evaluate((id) => new Promise((resolve) => { // until a stands still on b's screen again
    const out = []; const start = performance.now(); window.__walkDone = false;
    // (CI 3차: the frame's own time, the one the scene moves the walker by -- performance.now() here comes after that frame's
    // drawing, which varies: a long draw then a short one made a full step look like it took a fraction of a frame, 18 m/s)
    const tick = (now) => {
      const o = (window.PlazaDebug()?.others || []).find((p) => p.id === id); if (o) out.push({ t: now, z: o.z });
      const settled = window.__walkDone && out.length > 2 && Math.abs(out[out.length - 1].z - window.__walkEnd) < 0.05;
      if (!settled && performance.now() - start < 30000) requestAnimationFrame(tick); else resolve(out);
    };
    requestAnimationFrame(tick);
  }), aId);
  await a.page.keyboard.down('KeyS'); // held until a has walked a few steps (a slow runner draws few frames)
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().z), { timeout: 15000 }).toBeGreaterThan(LANE.z + 2);
  await a.page.keyboard.up('KeyS');
  await a.page.waitForTimeout(300);
  const end = await a.page.evaluate(() => window.PlazaDebug().z);
  await b.page.evaluate((z) => { window.__walkEnd = z; window.__walkDone = true; }, end);
  const walked = await watching;
  const steps = walked.slice(1).map((s, i) => ({ dz: s.z - walked[i].z, dt: (s.t - walked[i].t) / 1000 })).filter((s) => s.dt > 0);
  expect(Math.min(...steps.map((s) => s.dz))).toBeGreaterThan(-0.02); // never backward
  /* no surge, over 0.1 s or more (at 60 fps (PW_GPU) one 16 ms frame's own timing read 2.5x; CI's frames are longer than 0.1 s anyway) */
  const spans = walked.map((s, i) => { const j = walked.findIndex((e, k) => k > i && e.t - s.t >= 100); return j < 0 ? null : (walked[j].z - s.z) / ((walked[j].t - s.t) / 1000); }).filter((v) => v != null);
  expect(Math.max(...spans)).toBeLessThan(5.2 * 1.75);
  expect(walked[walked.length - 1].z).toBeCloseTo(end, 1); // b sees a arrive where a stopped

  // a goes into a room: gone from b's plaza; back in the lobby: there again.
  await a.page.evaluate(async () => { const d = window.PlazaDebug().doors.games; await window.PlazaWarp(d.x, d.z); });
  await expect(a.page.locator('#plazaHint')).toHaveText('SPACE · 게임관'); // the next frame marks it as near (a starved runner pressed too early and the window never opened)
  await a.page.keyboard.press('Space');
  await a.page.locator('.gameCard[data-game="omok"]').click(); // v1.10.73: the game hall's screen, 오목's sheet
  await a.page.getByRole('button', { name: '방 만들기' }).click();
  await a.page.locator('#gameSheet #createRoomBtn').click();
  await expect(a.page.locator('#roomView')).toBeVisible();
  await expect.poll(() => seen(b, aId), { timeout: 10000 }).toBeNull();
  await a.page.locator('#leaveRoomBtn').click();
  await a.page.locator('#gamehallBackBtn').click(); // out of the game hall, back on the island
  await expect.poll(() => seen(b, aId), { timeout: 10000 }).not.toBeNull();

  // b reloads (a reconnect): a is still there.
  await b.page.reload();
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true); // (CI 2차: up to 60 s on the runner)
  await expect.poll(() => seen(b, aId), { timeout: 10000 }).not.toBeNull();
  for (const who of [a, b]) await expectNoScriptError(who.page);
  for (const who of [a, b]) await who.context.close();
});

// v1.9.5 주간 챔피언: 지난주 공동 1위 두 사람 모두 광장 이름표에 「챔피언」이 붙고, 다른 사람에게도 같게 보이며, 다시 접속해도 그대로다.
test('광장 챔피언: 공동 1위 둘 다 챔피언 이름표, 다른 사람에게도 보이고 재접속 후에도 유지', async ({ browser, request }) => {
  test.setTimeout(240000); // three 3D pages on a software renderer: 52-96 s on a CI runner already (v1.10.41: more with the town hall)
  const lastWeek = (await serverClock(request)).now - 7 * 24 * 60 * 60 * 1000; /* (466 결정 186 A: the server's clock, not this one) */
  const champs = [];
  for (const label of ['챔피언가', '챔피언나']) {
    const who = await shopper(browser, request, label);
    expect((await post(request, '/api/test/climb/record', who.token, { altitude: 3000, at: lastWeek })).status).toBe(200);
    champs.push(who);
  }
  const plain = await shopper(browser, request, '구경꾼');
  expect((await post(request, '/api/test/climb/record', plain.token, { altitude: 2950, at: lastWeek })).status).toBe(200);
  expect((await post(request, '/api/test/climb/settle', null, { reopen: true })).status).toBe(200); // a retried test settles last week again
  for (const who of [...champs, plain]) {
    await islandPage(who.page);
    await expect.poll(() => who.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true); // three 3D pages on a software renderer (v1.10.41: 60 s, the island grew)
    await who.page.evaluate(() => window.PlazaDebug().halloween.set(false)); // October's night is the Halloween tests'
  }
  const idOf = async (who) => { await expect.poll(() => who.page.evaluate(() => window.PlazaDebug()?.myId), { timeout: 30000 }).toBeTruthy(); return who.page.evaluate(() => window.PlazaDebug().myId); };
  const [idA, idB, idC] = [await idOf(champs[0]), await idOf(champs[1]), await idOf(plain)];
  const seen = (who, id) => who.page.evaluate((other) => (window.PlazaDebug()?.others || []).find((o) => o.id === other) || null, id);
  // everyone sees the two champions marked, and the third not
  for (const [viewer, others] of [[plain, [idA, idB]], [champs[0], [idB]], [champs[1], [idA]]]) {
    for (const id of others) await expect.poll(() => seen(viewer, id).then((o) => o?.champion), { timeout: process.env.CI ? 30000 : 10000 }).toBe(true);
  }
  await expect.poll(() => seen(champs[0], idC).then((o) => o && o.champion), { timeout: 10000 }).toBe(false);
  for (const who of champs) await expect.poll(() => who.page.evaluate(() => window.PlazaDebug().champion), { timeout: 8000 }).toBe(true);
  expect(await plain.page.evaluate(() => window.PlazaDebug().champion)).toBe(false);
  // v1.10.29: the mark sits on its own row under the name (not after it), and a chat bubble goes above the whole tag
  const tag = await champs[0].page.evaluate(() => window.PlazaDebug().tagLayout);
  expect(tag.rows).toEqual({ marks: ['챔피언'], title: false });
  expect((await plain.page.evaluate(() => window.PlazaDebug().tagLayout)).rows).toEqual({ marks: [], title: false });
  await champs[0].page.locator('#plazaStage').focus();
  await champs[0].page.keyboard.press('Enter');
  await champs[0].page.keyboard.type('안녕');
  await champs[0].page.keyboard.press('Enter');
  await expect.poll(() => champs[0].page.evaluate(() => window.PlazaDebug().tagLayout.bubbleBottom), { timeout: 8000 }).toBeGreaterThan(tag.top);
  // the climb window names last week's champions
  await plain.page.evaluate(() => document.getElementById('climbBtn').click());
  await expect(plain.page.locator('#climbChampions')).toContainText('챔피언가');
  await expect(plain.page.locator('#climbChampions')).toContainText('챔피언나');
  await plain.page.keyboard.press('Escape');
  // a reconnect brings it back from the server
  await plain.page.evaluate(() => document.getElementById('climbDialog').close());
  await champs[1].context.close(); // fewer 3D pages while one reloads
  await champs[0].page.reload();
  await expect.poll(() => islandSettled(champs[0].page), { timeout: 60000 }).toBe(true); /* (1.10.326 흔들림 §6: as 439's) */
  await expect.poll(() => champs[0].page.evaluate(() => window.PlazaDebug().champion), { timeout: 8000 }).toBe(true);
  await expect.poll(() => seen(plain, idA).then((o) => o?.champion), { timeout: 10000 }).toBe(true);
  for (const who of [champs[0], plain]) await expectNoScriptError(who.page);
  for (const who of [champs[0], plain]) await who.context.close();
});

// v1.9.6 광장 플레이어 충돌: 정면으로 막히고, 비스듬히 가면 옆으로 미끄러져 지나가며, 둘이 동시에 마주 걸어도
// 통과·순간이동이 없고, 누가 서 있어도 시설 입구는 막히지 않는다. (등반에서는 충돌 없음: climb.spec)
test('광장 충돌: 정면 막힘·대각선 미끄러짐·동시 접근·입구 막힘 없음', async ({ browser, request }) => {
  test.setTimeout(180000); // two 3D pages of the whole island on a software renderer: about 1.8 minutes on a slow CI runner
  const a = await intoPlaza(browser, request, '부딪는A');
  const b = await intoPlaza(browser, request, '부딪는B');
  // SLOW=6 reproduces a slow CI runner (CPU throttling) for this test
  if (process.env.SLOW) for (const who of [a, b]) { const cdp = await who.context.newCDPSession(who.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW) }); }
  const idOf = async (who) => { await expect.poll(() => who.page.evaluate(() => window.PlazaDebug()?.myId), { timeout: 10000 }).toBeTruthy(); return who.page.evaluate(() => window.PlazaDebug().myId); };
  const [aId, bId] = [await idOf(a), await idOf(b)];
  const me = (who) => who.page.evaluate(() => { const d = window.PlazaDebug(); return { x: d.x, z: d.z }; });
  const seen = (who, id) => who.page.evaluate((other) => (window.PlazaDebug()?.others || []).find((o) => o.id === other) || null, id);
  const teleport = (who, x, z) => who.page.evaluate(([px, pz]) => window.PlazaWarp(px, pz), [x, z]);
  const settle = async (who, id, x, z) => expect.poll(async () => { const o = await seen(who, id); return o ? Math.hypot(o.x - x, o.z - z) : 99; }, { timeout: 10000 }).toBeLessThan(0.05);

  // (달마루섬: the same moves on an open part of 대청마당 -- 지금 섬's plaza is round the origin)
  const O = DAL ? { x: 0, z: -75 } : { x: 0, z: 0 }; // (묶음 1: x 20 is under the east long garden now; v1.10.320: x 12 under the 증권거래소 -- the open ground before the fountain, 4.7 m west of it)
  const tp = (who, x, z) => teleport(who, O.x + x, O.z + z); const meR = async (who) => { const m = await me(who); return { x: m.x - O.x, z: m.z - O.z }; };
  const settleR = (who, id, x, z) => settle(who, id, O.x + x, O.z + z);

  // 1) head-on: A walks straight at B and stops at the contact, never inside
  await tp(b, 0, 10); await tp(a, 0, 8.2);
  await settleR(a, bId, 0, 10);
  await a.page.keyboard.down('KeyS'); await a.page.waitForTimeout(1200); await a.page.keyboard.up('KeyS');
  let pa = await meR(a);
  expect(Math.hypot(pa.x, pa.z - 10)).toBeGreaterThan(0.86);
  expect(pa.z).toBeLessThan(10);

  // 2) at an angle: A slides along B and gets past, never closer than the contact
  await tp(a, -0.35, 8.4);
  let closest = 99;
  await a.page.keyboard.down('KeyS'); await a.page.keyboard.down('KeyD');
  for (let i = 0; i < 16; i += 1) { await a.page.waitForTimeout(60); pa = await meR(a); closest = Math.min(closest, Math.hypot(pa.x, pa.z - 10)); }
  await a.page.keyboard.up('KeyS'); await a.page.keyboard.up('KeyD');
  expect(closest).toBeGreaterThan(0.86);
  expect(pa.z).toBeGreaterThan(10.2); // got past B's side
  expect(pa.x).toBeGreaterThan(0.6);

  // 3) both at once, toward each other: no passing through, no jumps
  await tp(a, 0, 8.4); await tp(b, 0, 10.8);
  await settleR(a, bId, 0, 10.8); await settleR(b, aId, 0, 8.4);
  /* (474: per frame in each page, not between reads -- with Rapier on a read takes longer and a 100 ms sample spanned 0.3 s of walking: 1.42 m flagged as a jump) */
  const frameSteps = (who) => who.page.evaluate(() => new Promise((res) => { let last = null; let big = 0; const t0 = performance.now(); const f = () => { const d = window.PlazaDebug(); if (last) big = Math.max(big, Math.hypot(d.x - last[0], d.z - last[1])); last = [d.x, d.z]; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(big); }; requestAnimationFrame(f); }));
  const stepsA = frameSteps(a); const stepsB = frameSteps(b);
  await a.page.keyboard.down('KeyS'); await b.page.keyboard.down('KeyW');
  // what each player sees: my character against the other one as drawn on my screen
  const onScreen = async (who, id) => { const [m, o] = [await me(who), await seen(who, id)]; return o ? Math.hypot(m.x - o.x, m.z - o.z) : 99; };
  let prevA = await meR(a); let prevB = await meR(b); let biggestStep = 0; let nearestSeen = 99;
  for (const until = Date.now() + 2000; Date.now() < until;) { /* (by the clock: 15 reads took 15 s on a slow CI runner -- pressed on that long, the two slid round each other and walked on 65 m) */
    await a.page.waitForTimeout(100);
    const [na, nb] = [await meR(a), await meR(b)];
    nearestSeen = Math.min(nearestSeen, await onScreen(a, bId), await onScreen(b, aId));
    prevA = na; prevB = nb;
  }
  await a.page.keyboard.up('KeyS'); await b.page.keyboard.up('KeyW'); biggestStep = Math.max(await stepsA, await stepsB);
  expect(prevA.z).toBeLessThan(prevB.z); // nobody passed through
  expect(nearestSeen).toBeGreaterThan(0.45); // never drawn inside each other (a glide may briefly close the gap while the server settles)
  expect(biggestStep).toBeLessThan(1.3); // no teleporting back and forth /* (12-21: CI's server correction measured 1.2075 m in one frame on 3 runs -- just over it, no room for a wall walked through) */
  // at rest: comes still (a server correction may still be gliding for a moment on a slow runner), and apart
  let ra = await meR(a);
  await expect.poll(async () => { const now = await meR(a); const moved = Math.hypot(now.x - ra.x, now.z - ra.z); ra = now; return moved; }, { timeout: 5000, intervals: [400] }).toBeLessThan(0.05);
  const rb = await meR(b);
  expect(Math.hypot(ra.x - rb.x, ra.z - rb.z)).toBeGreaterThan(0.5);

  // 4) B stands right in the shop's door: A still reaches the shop and opens it
  const shopDoor = await b.page.evaluate(() => window.PlazaDebug().doors.records); // (v1.10.92: an island door -- the 전적관's)
  await teleport(b, shopDoor.x, shopDoor.z);
  const door = await me(b);
  await settle(a, bId, door.x, door.z);
  await teleport(a, shopDoor.x + 1.5, shopDoor.z + 1.5); // then walk into the doorway B is standing in
  await a.page.evaluate(() => window.PlazaDebug().place('records'));
  await expect(a.page.locator('#plazaHint')).toHaveText('SPACE · 전적관');
  await a.page.keyboard.press('Space');
  await expect(a.page.locator('#plazaDialog')).toBeVisible();
  await a.page.keyboard.press('Escape');
  for (const who of [a, b]) await expectNoScriptError(who.page);
  for (const who of [a, b]) await who.context.close();
});

// v1.10.2 게임 아일랜드 채팅: Enter opens the input right on the island (walking keys type, they do not walk), Enter sends
// through the lobby chat, the message pops up over the sender on both screens, Esc cancels, and the 「채팅」 tab shows
// the conversation in a see-through panel. No facility needed.
test('게임 아일랜드 채팅: Enter 입력·전송, 내 말풍선과 다른 사람 화면 말풍선, 입력 중 이동 없음, Esc 취소, 채팅 탭·투명도', async ({ browser, request }) => {
  test.setTimeout(180000); // two 3D island pages (see the collision test)
  const a = await intoPlaza(browser, request, '말하는A');
  const b = await intoPlaza(browser, request, '듣는B');
  const idOf = async (who) => { await expect.poll(() => who.page.evaluate(() => window.PlazaDebug()?.myId), { timeout: 10000 }).toBeTruthy(); return who.page.evaluate(() => window.PlazaDebug().myId); };
  const aId = await idOf(a);
  await expect.poll(() => b.page.evaluate((id) => (window.PlazaDebug().others || []).some((o) => o.id === id), aId), { timeout: 10000 }).toBe(true);
  const page = a.page;
  await page.locator('#plazaStage').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#islandChatInput')).toBeFocused();
  const before = await state(page);
  await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(300); await page.keyboard.up('ArrowLeft'); // typing, not walking
  await page.keyboard.type('안녕하세요 섬 친구들');
  const during = await state(page);
  expect(Math.hypot(during.x - before.x, during.z - before.z)).toBeLessThan(0.01);
  await page.keyboard.press('Enter');
  await expect(page.locator('#islandChatInput')).toHaveValue(''); await expect(page.locator('#islandChatInput')).toBeFocused(); /* (2a0c2fc9: sent, still open) */
  await page.keyboard.press('Enter'); await expect(page.locator('#islandChatForm')).toBeHidden(); /* (Enter on it empty closes it) */
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().bubble), { timeout: 8000 }).toBe('안녕하세요 섬 친구들');
  await expect.poll(() => b.page.evaluate((id) => (window.PlazaDebug().others || []).find((o) => o.id === id)?.bubble, aId), { timeout: 8000 }).toBe('안녕하세요 섬 친구들');
  // walking works again right after sending
  await page.keyboard.down('KeyW');
  await expect.poll(async () => { const now = await state(page); return Math.hypot(now.x - during.x, now.z - during.z); }, { timeout: 8000 }).toBeGreaterThan(0.2);
  await page.keyboard.up('KeyW');
  // Esc cancels without sending
  await page.keyboard.press('Enter'); await page.keyboard.type('보내지 않을 말'); await page.keyboard.press('Escape');
  await expect(page.locator('#islandChatForm')).toBeHidden();
  // the other screen's tab marks the new message; the panel shows it and fades with the slider
  await expect(b.page.locator('#islandChatTab')).toHaveClass(/unread/);
  await b.page.locator('#islandChatTab').click();
  await expect(b.page.locator('#islandChatPanel')).toBeVisible();
  await expect(b.page.locator('#islandChatMessages')).toContainText('안녕하세요 섬 친구들');
  await expect(b.page.locator('#islandChatMessages')).not.toContainText('보내지 않을 말');
  await b.page.locator('#islandChatOpacity').fill('40');
  await expect.poll(() => b.page.locator('#islandChatPanel').evaluate((el) => getComputedStyle(el).backgroundColor)).toContain('0.4');
  // the bubble goes away after a few seconds
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().bubble), { timeout: 12000 }).toBe(null);
  for (const who of [a, b]) await expectNoScriptError(who.page);
  for (const who of [a, b]) await who.context.close();
});

// F② 채팅 창 옮기기·크기 (gamecenter-notes docs/fish-pad-chat-box-20261026.md): the head drags it, the corner grip sizes it
// (PC and phone alike), as it was after a reload, never off the island, 「↺ 기본 자리」 puts it back
test('게임 아일랜드 채팅 창: 머리로 옮기고 모서리로 크기, 새로고침 뒤 그대로, 화면 밖 못 나감, 기본 자리', async ({ browser, request, isMobile }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '채팅창옮김'); const { page } = a;
  const panel = page.locator('#islandChatPanel'); const box = () => panel.boundingBox();
  const open = async () => { await page.locator('#islandChatTab').click(); await expect(panel).toBeVisible(); };
  const drag = async (sel, dx, dy) => { const r = await page.locator(sel).boundingBox(); const x = r.x + r.width / 2; const y = r.y + r.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2); await page.mouse.move(x + dx, y + dy); await page.mouse.up(); };
  const near = (p, q) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(p[k] - q[k]) < 3);
  await open(); const home = await box();
  await drag('#islandChatGrip', -120, -20); // (smaller first: on a phone it starts the island's width)
  const sized = await box(); expect([Math.round(home.width - sized.width), Math.round(home.height - sized.height)]).toEqual([120, 20]);
  await drag('#islandChatHead strong', 60, 40);
  const moved = await box(); expect(near(moved, { ...sized, x: sized.x + 60, y: sized.y + 40 }), JSON.stringify([sized, moved])).toBe(true);
  await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  await open(); expect(near(await box(), moved), JSON.stringify([moved, await box()])).toBe(true);
  // (사용자 PC 영상 2026-10-29: the window moved and kept, then shut -- Enter put the input line where the window's foot would
  // be, mid-screen; it follows the window only while it is open, else its own place, the bottom's middle)
  if (!isMobile) {
    const form = page.locator('#islandChatForm'); const stage = await page.locator('#plazaStage').boundingBox();
    await page.locator('#islandChatTab').click(); await expect(panel).toBeHidden();
    await page.locator('#plazaStage').focus(); await page.keyboard.press('Enter'); await expect(form).toBeVisible();
    const shut = await form.boundingBox(); expect(Math.abs(shut.x + shut.width / 2 - (stage.x + stage.width / 2)), JSON.stringify([shut, stage])).toBeLessThan(3); expect(shut.y + shut.height).toBeGreaterThan(stage.y + stage.height - 120);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/chat-input-shut.png` });
    await page.keyboard.press('Escape'); await expect(form).toBeHidden();
    await open(); await page.locator('#plazaStage').focus(); await page.keyboard.press('Enter'); await expect(form).toBeVisible();
    const under = await form.boundingBox(); const at = await box(); expect(Math.abs(under.y - (at.y + at.height + 6)), JSON.stringify([under, at])).toBeLessThan(3); expect(Math.abs(under.x - at.x)).toBeLessThan(3);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/chat-input-open.png` });
    await page.keyboard.press('Escape'); await expect(form).toBeHidden();
  }
  await drag('#islandChatHead strong', -2000, -2000); // (held on the island)
  const stage = await page.locator('#plazaStage').boundingBox(); const corner = await box();
  expect([Math.round(corner.x - stage.x), Math.round(corner.y - stage.y)]).toEqual([0, 0]);
  await page.locator('#islandChatHome').click(); expect(near(await box(), home)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('gc.islandChatBox'))).toBe(null);
  await expectNoScriptError(page); await a.context.close();
});

// U 섬 화면 테두리도 종이 (gamecenter-notes docs/island-hud-paper-20261026.md): the island's buttons and notes are paper,
// their text 4.5:1 or better; the chat panel too (its see-through kept)
test('섬 화면 종이: 메뉴·채팅·가방·사진·대회 띠·안내·승강장·소원·꾸미기 단추가 종이색, 글자 대비 4.5 이상', async ({ browser, request }) => {
  test.setTimeout(90000);
  const a = await intoPlaza(browser, request, '종이화면'); const { page } = a;
  const looks = await paperLooks(page, ['gameMenuBtn', 'islandChatTab', 'islandBagTab', 'islandPhotoTab', 'contestBar', 'plazaHint', 'starWishBtn', 'trainMainBtn', 'homeEditBtn']);
  for (const l of looks) { expect(l.paper, JSON.stringify(l)).toBe(true); expect(l.contrast, JSON.stringify(l)).toBeGreaterThanOrEqual(4.5); }
  // (문제 기록 1103 11) the 미션 window's tabs and rows paper too, not the old navy
  await page.evaluate(() => document.getElementById('missionBtn').click()); await expect(page.locator('#missionDialog .missionRow').first()).toBeVisible();
  const navy = await page.evaluate(() => ['.missionTab', '.missionRow'].map((s) => getComputedStyle(document.querySelector(`#missionDialog ${s}`)).backgroundColor.match(/\d+/g).slice(0, 3).map(Number)));
  for (const [r, g, b] of navy) expect(r >= 235 && g >= 215 && b >= 175, String([r, g, b])).toBe(true); // (#fffaf0 or the chosen tab #f0dcb6)
  await page.evaluate(() => document.getElementById('missionDialog').close());
  // (the pictures before 「채팅」·「가방」 widen them: neighbours never overlap)
  for (const [l, r] of [['#gameMenuBtn', '#islandChatTab'], ['#islandBagTab', '#islandPhotoTab']]) { const a1 = await page.locator(l).boundingBox(); const b1 = await page.locator(r).boundingBox(); expect(a1.x + a1.width, `${l} ${r}`).toBeLessThanOrEqual(b1.x); }
  await page.evaluate(() => document.getElementById('islandMessengerTab').classList.remove('hidden'));
  { const a1 = await page.locator('#islandChatTab').boundingBox(); const b1 = await page.locator('#islandMessengerTab').boundingBox(); expect(a1.x + a1.width).toBeLessThanOrEqual(b1.x); }
  await page.evaluate(() => document.getElementById('islandMessengerTab').classList.add('hidden'));
  await page.locator('#islandChatTab').click();
  expect((await page.locator('#islandChatPanel').evaluate((el) => getComputedStyle(el).backgroundColor)).replace(/\s/g, '')).toMatch(/^rgba\(255,246,227,/);
  await expectNoScriptError(page); await a.context.close();
});

// v1.10.2 시점 회전: dragging on the island turns the camera around me, ↑ then walks into the screen (the new view's
// forward), a drag that ends over a facility does not open it, and a plain click still does.
test('게임 아일랜드 시점: 마우스로 끌어 회전, 방향키는 화면 기준, 끌기는 시설을 열지 않고 클릭은 연다', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '돌려보기');
  const { page } = a;
  const box = await page.locator('#plazaStage canvas.plazaCanvas').boundingBox();
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
  expect(await page.evaluate(() => window.PlazaDebug().camYaw)).toBe(0);
  await page.mouse.move(cx, cy); await page.mouse.down();
  for (let k = 1; k <= 10; k += 1) await page.mouse.move(cx - k * 20, cy);
  await page.mouse.up();
  // v1.10.21: the view eases to where the drag left it
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().camYaw), { timeout: 3000 }).toBeGreaterThan(1.2);
  await page.waitForTimeout(400);
  const yaw = await page.evaluate(() => window.PlazaDebug().camYaw);
  expect(yaw).toBeGreaterThan(1.2); expect(yaw).toBeLessThan(2); // 200 px ≈ 1.6 rad
  // the minimap (top right) turns with the view: the way I look stays at its top
  await expect.poll(async () => { const d = await page.evaluate(() => window.PlazaDebug()); return Math.abs(Math.atan2(Math.sin(d.minimap.turn - d.camYaw), Math.cos(d.minimap.turn - d.camYaw))); }, { timeout: 3000 }).toBeLessThan(0.01);
  await expect(page.locator('#plazaStage canvas.islandMinimap')).toBeVisible();
  await expect(page.locator('#plazaDialog')).toBeHidden();
  await expect(page.locator('#skinShopDialog')).toBeHidden();
  // ↑ walks away from the camera: along (-sin yaw, -cos yaw)
  const from = await state(page);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => { const now = await state(page); return Math.hypot(now.x - from.x, now.z - from.z); }, { timeout: 10000 }).toBeGreaterThan(0.6);
  await page.keyboard.up('KeyW');
  const to = await state(page);
  const dx = to.x - from.x; const dz = to.z - from.z; const len = Math.hypot(dx, dz);
  expect((dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / len).toBeGreaterThan(0.9);
  // dragging back the other way brings the usual view back
  await page.mouse.move(cx, cy); await page.mouse.down();
  for (let k = 1; k <= 10; k += 1) await page.mouse.move(cx + k * 20, cy);
  await page.mouse.up();
  await expect.poll(async () => Math.abs(await page.evaluate(() => window.PlazaDebug().camYaw)), { timeout: 3000 }).toBeLessThan(0.05);
  // a plain click on the board (no drag) still opens it
  await page.evaluate(() => window.PlazaDebug().place('board'));
  await page.waitForTimeout(400);
  const board = await page.evaluate(() => window.PlazaDebug().screenOf('board'));
  await page.mouse.click(board.x, board.y);
  await expect(page.locator('#plazaDialogTitle')).toHaveText('게시판');
  await page.locator('#plazaCloseBtn').click();
  // a drag that ends on the board turns the view and does not open it
  await page.mouse.move(board.x + 150, board.y); await page.mouse.down();
  for (let k = 1; k <= 6; k += 1) await page.mouse.move(board.x + 150 - k * 25, board.y);
  await page.mouse.up();
  await page.waitForTimeout(300);
  await expect(page.locator('#plazaDialog')).toBeHidden();
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.21 카메라 회전 확장: W/A/S/D and the mouse turn one shared view -- A/D round my character like dragging, W/S and
// dragging up/down tilt it (v1.10.40: up toward the sky to 45°, down 15°); a held key turns smoothly and stops on release;
// no turning while typing or while a window is open; the camera stays above the ground and out of buildings; the
// arrow keys still walk.
test('게임 아일랜드 카메라: WASD·마우스가 같은 시점을 돌리고, 하늘 쪽 45°·아래 15° 안, 입력창·창이 열린 동안은 무시, 지면·건물 밖', async ({ browser, request }) => {
  test.setTimeout(process.env.CI ? 300000 : 150000); // (CI: the slow runner's frames -- it ran out at 150 s)
  const a = await intoPlaza(browser, request, '카메라');
  const { page } = a;
  const cam = () => page.evaluate(() => { const d = window.PlazaDebug(); return { yaw: d.camYaw, pitch: d.camPitch, max: d.pitchMax, sky: d.skyMax, camera: d.camera }; });
  const hold = async (key, ms) => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); };
  /* (CI 정리 결정 250 A: held until the view gets there -- a slow runner draws few frames in a fixed 0.6 s) */
  const holdUntil = async (key, done) => { await page.keyboard.down(key); try { await expect.poll(async () => done(await cam()), { timeout: 20000 }).toBe(true); } finally { await page.keyboard.up(key); } };
  await page.locator('#plazaStage').focus();
  const start = await cam();
  expect(start.pitch).toBe(0); expect(start.yaw).toBe(0);
  const max = start.max; expect(max).toBeCloseTo((15 * Math.PI) / 180, 5);
  const sky = start.sky; expect(sky).toBeCloseTo((45 * Math.PI) / 180, 5); // v1.10.40 하늘 보기

  // v1.10.62 확대·축소: the wheel moves the camera in (up) and out (down) within its range, and nothing else changes it
  const zoomNow = () => page.evaluate(() => window.PlazaDebug().zoom);
  const [zoomMin, zoomMax] = await page.evaluate(() => window.PlazaDebug().zoomRange);
  const zoom0 = await zoomNow();
  await page.mouse.move(480, 340);
  await page.mouse.wheel(0, -300); await expect.poll(zoomNow).toBeLessThan(zoom0);
  for (let i = 0; i < 20; i += 1) await page.mouse.wheel(0, 400);
  await expect.poll(zoomNow).toBe(zoomMax);
  for (let i = 0; i < 20; i += 1) await page.mouse.wheel(0, -400);
  await expect.poll(zoomNow).toBe(zoomMin);
  await page.evaluate(() => localStorage.removeItem('gc.islandZoom'));
  for (let i = 0; i < 40 && (await zoomNow()) < zoom0; i += 1) await page.mouse.wheel(0, 30); // back near the default for the rest

  // A turns like dragging left (yaw up), D the other way; on release it stops
  await holdUntil('ArrowLeft', (c) => c.yaw > 0.3);
  await page.waitForTimeout(300);
  const afterA = await cam(); expect(afterA.yaw).toBeGreaterThan(0.3);
  await page.waitForTimeout(400);
  expect(Math.abs((await cam()).yaw - afterA.yaw)).toBeLessThan(0.02); // released: no more turning
  await holdUntil('ArrowRight', (c) => c.yaw < afterA.yaw - 0.3); await page.waitForTimeout(300);
  expect((await cam()).yaw).toBeLessThan(afterA.yaw - 0.3);

  // v1.10.40: W looks up toward the sky, never past 45°; S looks down from higher up, never past 15°
  await holdUntil('ArrowUp', (c) => c.pitch < -sky + 0.01); await page.waitForTimeout(300);
  const up = await cam(); expect(up.pitch).toBeLessThan(-sky + 0.01); expect(up.pitch).toBeGreaterThanOrEqual(-sky - 1e-9);
  expect(up.camera.clear).toBeGreaterThan(0.9); // looking at the sky the camera is still above the ground
  await holdUntil('ArrowDown', (c) => c.pitch > max - 0.01); await page.waitForTimeout(300);
  const down = await cam(); expect(down.pitch).toBeGreaterThan(max - 0.01); expect(down.pitch).toBeLessThanOrEqual(max + 1e-9);

  // the mouse moves the same view: dragging up looks up from where the keys left it, with no jump
  const box = await page.locator('#plazaStage canvas.plazaCanvas').boundingBox();
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
  const before = await cam();
  await page.mouse.move(cx, cy); await page.mouse.down();
  for (let k = 1; k <= 8; k += 1) await page.mouse.move(cx - k * 10, cy - k * 10);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const dragged = await cam();
  expect(dragged.pitch).toBeLessThan(before.pitch - 0.15); // 80 px up: toward the sky
  expect(dragged.yaw).toBeGreaterThan(before.yaw + 0.4); // 80 px left
  // and the keys go on from there: sampled while A turns, the view only ever moves on from the dragged angle (the
  // keys' old angle is 0.64 back the other way) and the tilt stays where the drag left it
  let prev = dragged;
  await page.keyboard.down('ArrowLeft');
  for (let k = 0; k < 8; k += 1) {
    await page.waitForTimeout(60); const now = await cam();
    expect(now.yaw).toBeGreaterThanOrEqual(prev.yaw - 0.01); // no jump back to an old angle
    expect(Math.abs(now.pitch - dragged.pitch)).toBeLessThan(0.02);
    prev = now;
  }
  await page.keyboard.up('ArrowLeft'); await page.waitForTimeout(400); /* (the view eases on to the keys' last angle for ~0.3 s: at 60 fps (PW_GPU) the typing check below began inside that glide) */
  expect(prev.yaw).toBeGreaterThan(dragged.yaw);

  // typing a chat message: W/A/S/D are letters, not camera keys
  await page.locator('#plazaStage').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#islandChatInput')).toBeFocused();
  const typing = await cam();
  await page.keyboard.type('wasd');
  await page.waitForTimeout(300);
  expect(await page.locator('#islandChatInput').inputValue()).toBe('wasd');
  const typed = await cam(); expect(Math.abs(typed.yaw - typing.yaw)).toBeLessThan(0.02); expect(Math.abs(typed.pitch - typing.pitch)).toBeLessThan(0.02);
  await page.keyboard.press('Escape');

  // a window open over the island: no camera keys either
  await page.evaluate(() => window.PlazaDebug().place('records')); // (v1.10.92: a window of an island facility)
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 전적관');
  await page.locator('#plazaStage').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#plazaDialog')).toBeVisible();
  const open = await cam();
  await hold('ArrowRight', 500); await hold('ArrowUp', 500); await page.waitForTimeout(200);
  const still = await cam(); expect(Math.abs(still.yaw - open.yaw)).toBeLessThan(0.02); expect(Math.abs(still.pitch - open.pitch)).toBeLessThan(0.02);
  await page.keyboard.press('Escape');
  await expect(page.locator('#skinShopDialog')).toBeHidden();

  // the arrows still walk
  const from = await state(page);
  await page.locator('#plazaStage').focus();
  await page.keyboard.down('KeyW');
  await expect.poll(async () => { const now = await state(page); return Math.hypot(now.x - from.x, now.z - from.z); }, { timeout: 10000 }).toBeGreaterThan(0.5);
  await page.keyboard.up('KeyW');

  // all round the island at the lowest tilt: above gentle ground (문제 기록 7: a cliff or the ridge behind is seen through, the
  // camera not lifted over it); nothing turns see-through out here any more (문제 기록 2회차 1)
  await page.evaluate((m) => window.PlazaDebug().setCamPitch(-m), sky); // looking up at the sky: the camera at its lowest
  const spots = await page.evaluate(() => { const d = window.PlazaDebug(); return Object.entries(d.doors).filter(([k]) => k !== 'den:note').map(([, o]) => [o.x, o.z]); }); /* (478 CI: the day's 쪽지 -- a bench that moves each day, no door) */
  for (const [x, z] of spots) {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      await page.evaluate(([x, z, yaw]) => { const d = window.PlazaDebug(); d.setCamYaw(yaw); d.teleport(x, z); }, [x, z, yaw]);
      const c = (await cam()).camera;
      { const v = await page.evaluate(() => window.PlazaDebug().camDist); expect(v, '줌 거리 그대로 (결정 322)').toBeGreaterThanOrEqual(4); }
      expect((c.clear > 0.9 || c.rise > 3), `${x.toFixed(1)},${z.toFixed(1)} @${yaw} ${JSON.stringify(c)}`).toBe(true);
      expect(c.faded, `${x.toFixed(1)},${z.toFixed(1)} @${yaw}`).toBe(0); // (문제 기록 2회차 1: never see-through on the island)
    }
  }

  // looking back at the game hall from its door: out on the island nothing turns see-through (문제 기록 2회차 1, 2026-10-21)
  await page.evaluate(async (hall) => { const at = window.PlazaDebug().doors.games; await window.PlazaWarp(at.x,at.z); window.PlazaDebug().setCamYaw(Math.atan2(hall.x - at.x, hall.z - at.z)); }, T.SPOTS.games); // (the camera on the hall's side: 지금 섬 north, 달마루섬 east)
  await page.waitForTimeout(600); expect((await cam()).camera.faded).toBe(0);

  // a resized window keeps the tilt in range
  await page.setViewportSize({ width: 820, height: 600 }); await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(300);
  const after = await cam(); expect(after.pitch).toBeLessThanOrEqual(max + 1e-9); expect(after.pitch).toBeGreaterThanOrEqual(-sky - 1e-9);
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.3 첫 접속 성별 선택: a new account is asked once on its first visit to the island (the window cannot be
// dismissed, the character waits), the choice shows on my character and on everyone else's screen, it is not asked
// again, and the server refuses to change it.
test('첫 접속 성별 선택: 처음 한 번만 묻고, 내 캐릭터·다른 사람 화면에 반영, 다시 묻지 않고 바꿀 수 없다', async ({ browser, request }) => {
  test.setTimeout(120000);
  const watcher = await intoPlaza(browser, request, '구경');
  const a = await shopper(browser, request, '새친구', 0, null);
  const { page } = a;
  await islandPage(page);
  await expect(page.locator('#genderDialog')).toBeVisible({ timeout: 30000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#genderDialog')).toBeVisible(); // a choice is needed
  await expect(page.locator('#genderConfirmBtn')).toBeDisabled();
  let settled = await state(page); // (CI 2차: first still -- a just-started island may still be gliding to its spot on a slow runner)
  await expect.poll(async () => { const now = await state(page); const d = Math.hypot(now.x - settled.x, now.z - settled.z); settled = now; return d; }, { timeout: 15000, intervals: [500] }).toBeLessThan(0.005);
  const before = await state(page);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(300); await page.keyboard.up('KeyW');
  expect(Math.hypot((await state(page)).x - before.x, (await state(page)).z - before.z)).toBeLessThan(0.01);
  await page.locator('.genderChoice[data-gender="female"]').click();
  await page.locator('#genderConfirmBtn').click();
  await expect(page.locator('#genderDialog')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().look.gender), { timeout: 8000 }).toBe('female');
  const myId = await page.evaluate(() => window.PlazaDebug().myId);
  await expect.poll(() => watcher.page.evaluate((id) => (window.PlazaDebug().others || []).find((o) => o.id === id)?.look?.gender, myId), { timeout: 10000 }).toBe('female');
  expect((await post(request, '/api/avatar/gender', a.token, { gender: 'male' })).status).toBe(409);
  await page.reload();
  await expect.poll(() => islandSettled(page), { timeout: 30000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().look.gender), { timeout: 8000 }).toBe('female');
  await expect(page.locator('#genderDialog')).toBeHidden();
  for (const who of [a, watcher]) await expectNoScriptError(who.page);
  for (const who of [a, watcher]) await who.context.close();
});

// v1.10.5 기부 동상: last week's donations are closed -- the same total goes to whoever reached it first -- its 1st and
// 2nd stand as statues in the central plaza, its 1st wears 「호구왕」 (on everyone's screen), and the donation box takes
// points (burned) after a second press that names the amount.
test('기부 동상: 지난주 1·2위 동상, 같은 금액은 먼저 도달한 사람이 1위, 1위 호구왕 이름표, 기부함에서 기부하면 포인트 소각', async ({ browser, request }) => {
  test.setTimeout(180000);
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  test.skip(kst.getUTCDay() === 1 && kst.getUTCHours() === 0 && kst.getUTCMinutes() < 31, '월요일 00:00~00:30(KST)은 동상 교체 전');
  const a = await intoPlaza(browser, request, '기부왕', 9_000_000);
  const b = await intoPlaza(browser, request, '기부둘', 9_000_000);
  const gift = 5_000_000 + Math.floor((Date.now() % 1_000_000) / 10) * 10; // bigger than any earlier attempt's (a retry keeps last week's rows)
  const lastWeek = Date.now() - 7 * 24 * 3600 * 1000;
  expect((await post(request, '/api/test/donation/record', a.token, { amount: gift, at: lastWeek })).status).toBe(200);
  await new Promise((r) => setTimeout(r, 30));
  expect((await post(request, '/api/test/donation/record', b.token, { amount: gift, at: lastWeek })).status).toBe(200); // same total, later
  expect((await post(request, '/api/test/donation/settle', null, { reopen: true })).status).toBe(200);
  const idOf = async (who) => { await expect.poll(() => who.page.evaluate(() => window.PlazaDebug()?.myId), { timeout: 10000 }).toBeTruthy(); return who.page.evaluate(() => window.PlazaDebug().myId); };
  const aId = await idOf(a);
  for (const who of [a, b]) await expect.poll(() => who.page.evaluate(() => window.PlazaDebug().statues.filter((s) => s.rank)), { timeout: 10000 }).toEqual([{ rank: 1, name: '기부왕' }, { rank: 2, name: '기부둘' }]); // (a weekend contest winner may stand too)
  const want = DAL ? [4.2, 3] : [2.6, 1.82]; /* (CI #397: the day's 섬 대회 winner's statue (1.56) may stand first -- the donation pair read among the sizes) */
  expect((await a.page.evaluate(() => window.PlazaDebug().statueSizes)).filter((n) => want.includes(n))).toEqual(want); // v1.10.30: a landmark, the 2nd 70% of the 1st (달마루섬: 영웅마루's 14 m and 10 m niches)
  // 문제 기록 10: the statues keep their colours (not one stone); 2회차 7·17: the names on plaques at the plinths' fronts, the
  // same near and far (no name tag seen from everywhere)
  // (v1.10.270, CI chromium-10 four times: 0 colours -- the stones not baked yet (this spec's stand-ins: the drawn body, 4 s
  // after each statue is made). Given longer; a miss says each statue's colours and the statues as the page has them)
  // (v1.10.290 CI chromium-5, three times: [0, 6, 6] -- the day's contest winner's statue, put up first and not of stone, was
  // the first; the donation pair read by their sizes)
  if (DAL) await expect.poll(() => a.page.evaluate((w) => { const d = window.PlazaDebug(); const sizes = d.statueSizes; return Math.min(...d.statueLook().colors.filter((_, i) => w.includes(sizes[i]))); }, want), { timeout: 45000 }).toBeGreaterThan(3)
    .catch(async (error) => { error.message += `\n동상 색: ${JSON.stringify(await a.page.evaluate(() => window.PlazaDebug().statueLook().colors))} · 동상: ${JSON.stringify(await a.page.evaluate(() => window.PlazaDebug().statues))}`; throw error; });
  const plates = async (x, z) => { await a.page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), [x, z]); await a.page.waitForTimeout(400); return a.page.evaluate(() => window.PlazaDebug().statueLook().plates); };
  const nearP = await plates(0, -112); const farP = await plates(0, -10);
  expect(nearP.filter((p) => /위 기부(왕|둘)$/.test(p.text)).length).toBe(2); expect(nearP.every((p) => !p.sprite && p.w > 1)).toBe(true); expect(farP).toEqual(nearP); // (a contest winner's plaque may be there too)
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().hoguking), { timeout: 10000 }).toBe(true);
  expect(await b.page.evaluate(() => window.PlazaDebug().hoguking)).toBe(false);
  await expect.poll(() => b.page.evaluate((id) => (window.PlazaDebug().others || []).find((o) => o.id === id)?.hoguking, aId), { timeout: 10000 }).toBe(true);

  // Each full-size landmark fades and recovers. Staying behind it neither rebuilds sight
  // bounds nor creates more ghost materials (the source materials stay on the other statue).
  for (const spot of DAL ? [] : [{ x: 12, z: 0 }, { x: 5.5, z: 7.5 }]) { // (달마루섬: the statues stand in 영웅마루's niches -- never between the camera and me)
    await a.page.evaluate(async (p) => { const d = window.PlazaDebug(); d.setCamPitch(0); d.setCamYaw(0); await window.PlazaWarp(p.x, p.z); }, spot);
    await expect.poll(() => a.page.evaluate(p => window.PlazaDebug().camera.occlusion.active.some(r => r.x === p.x && r.z === p.z + 5), spot)).toBe(true);
    const samples = await a.page.evaluate(async () => {
      const frames = [];
      for (let i = 0; i < 30; i++) { await new Promise(requestAnimationFrame); frames.push(window.PlazaDebug().camera.occlusion); }
      return frames;
    });
    expect(samples.at(-1).builds).toBe(samples[0].builds);
    expect(samples.slice(-10).map(s => s.materials)).toEqual(Array(10).fill(samples.at(-1).materials));
    await a.page.evaluate(async () => { const d = window.PlazaDebug(); d.setCamYaw(0); await window.PlazaWarp(-10, 0); });
    // The scene clock advances at most 50 ms per rendered frame. Two software WebGL
    // pages need 16 actual frames for the 400 ms hold + 250 ms recovery, not a wall timer.
    await a.page.evaluate(async () => { for (let i = 0; i < 16; i++) await new Promise(requestAnimationFrame); });
    await expect.poll(() => a.page.evaluate(p => window.PlazaDebug().camera.occlusion.active.some(r => r.x === p.x && r.z === p.z + 5), spot), { timeout: 3000 }).toBe(false);
  }

  // the donation box: amount, a second press naming it, then the points are gone (burned) and this week's total shows
  const page = b.page;
  const before = (await get(request, '/api/points', b.token)).data.balance;
  await page.evaluate(async () => { const d = window.PlazaDebug().doors.donate; await window.PlazaWarp(d.x, d.z); window.PlazaDebug().place('donate'); }); // (by it first: on 달마루섬 the other player at the spawn stands on the way)
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 기부');
  await page.keyboard.press('Space');
  await expect(page.locator('#donationDialog')).toBeVisible();
  await expect(page.locator('#donationLast')).toContainText('기부왕');
  await page.locator('#donationDialog [data-add="10000"]').click();
  await page.locator('#donationSubmit').click();
  await expect(page.locator('#donationSubmit')).toHaveText('10,000P 기부 확인'); // nothing is taken by the first press
  // v1.10.6: the server takes the first try but its answer is lost -- the retry is the same request, burned once
  let dropped = false;
  await page.route('**/api/donation', async (route) => {
    if (route.request().method() !== 'POST' || dropped) return route.fallback();
    dropped = true; await route.fetch(); return route.abort('connectionreset');
  });
  await page.locator('#donationSubmit').click();
  await expect.poll(() => dropped).toBe(true);
  await expect(page.locator('#donationSubmit')).toBeEnabled();
  await page.locator('#donationSubmit').click();
  await expect(page.locator('#donationSubmit')).toHaveText('10,000P 기부 확인');
  await page.locator('#donationSubmit').click();
  await expect(page.locator('#donationStatus')).toContainText('10,000P 기부했습니다');
  await expect(page.locator('#donationMine')).toContainText('이번 주 내 기부 10,000P');
  expect((await get(request, '/api/points', b.token)).data.balance).toBe(before - 10_000);
  await page.locator('#donationCloseBtn').click();
  for (const who of [a, b]) await expectNoScriptError(who.page);
  for (const who of [a, b]) await who.context.close();
});

// 5회차 B2 7 (사용자 「낚시왕과 제초왕의 동상도」): the week's kings in two of 영웅마루's empty niches, carved in their colours,
// a plaque 「제 N주 낚시왕 ○○」; a week without one keeps 「곧 새겨질 자리」 (the list as the server sends it)
test('영웅마루 왕 동상: 낚시왕·제초왕이 빈 벽감 둘에, 명판 「제 N주 …왕 ○○」, 왕이 없으면 곧 새겨질 자리', async ({ browser, request }) => {
  test.skip(!DAL, '영웅마루는 달마루섬');
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '왕동상');
  const show = (list) => a.page.evaluate((l) => window.PlazaDebug().showStatues(l, '2026-10-19'), list);
  const look = () => a.page.evaluate(() => window.PlazaDebug().statueLook());
  await show([{ king: 'fishking', week: '2026-10-19', name: '낚시꾼', look: {} }, { king: 'weedking', week: '2026-10-19', name: '김매기', look: {} }]);
  expect(await a.page.evaluate(() => window.PlazaDebug().statues)).toEqual([{ king: 'fishking', name: '낚시꾼' }, { king: 'weedking', name: '김매기' }]);
  expect((await look()).plates.map((p) => p.text)).toEqual(['제 43주 낚시왕 낚시꾼', '제 43주 제초왕 김매기']);
  expect((await look()).emptySigns.slice(3)).toEqual([false, false, true, true]);
  await expect.poll(async () => Math.min(...(await look()).colors), { timeout: 15000 }).toBeGreaterThan(1); // (carved: one stone each)
  await show([]);
  expect((await look()).emptySigns.slice(3)).toEqual([true, true, true, true]);
  await expectNoScriptError(a.page);
  await a.context.close();
});

// v1.10.7 게임 아일랜드 당일 위치: a reload (a new login the same day) starts where I last stood, not at the plaza.
test('당일 위치: 새로고침하면 오늘 마지막으로 서 있던 곳에서 시작한다', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '위치복원');
  const { page } = a;
  const mid = T.walkCurves[1].pts[Math.floor(T.walkCurves[1].pts.length / 2)]; const SPOT = { x: Math.round(mid[0]), z: Math.round(mid[1]) }; // (a walk: the shop street, or 물가 거리)
  await page.evaluate((p) => window.PlazaWarp(p.x, p.z), SPOT);
  await expect.poll(async () => (await get(request, '/api/plaza/spot', a.token)).data.spot, { timeout: 10000 }).toEqual(SPOT);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug?.()?.running)).catch(() => false), { timeout: 60000 }).toBe(true); await expect(page.locator('#plazaStage canvas.plazaCanvas')).toBeVisible(); // (CI 2차: the scene's own shown signal first)
  await expect.poll(() => state(page).then((s) => s?.running), { timeout: 10000 }).toBe(true);
  const at = await state(page);
  expect(Math.hypot(at.x - SPOT.x, at.z - SPOT.z)).toBeLessThan(0.6);
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.10 이벤트 인벤토리: the bag (I or the 「가방」 tab) shows what I carry; the town hall settles trash and found
// wallets, the trader buys herbs, berries and mushrooms -- each takes only its own things.
let islandEventOpen = null; /* (364: an island event this file opened is ended even when its test fails -- the server is shared) */
test.afterEach(async ({ request }) => { if (!islandEventOpen) return; const id = islandEventOpen; islandEventOpen = null; await post(request, '/api/admin/island-events/end', await require('./skin-support').adminToken(request), { id }).catch(() => {}); });
test('가방·관공서·상인: 가방에 쌓이고, 관공서는 쓰레기·지갑만, 상인은 약재만 받아 포인트로 바꾼다', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '가방손님');
  const { page } = a;
  for (const [itemId, qty] of [['trash', 3], ['herb', 2], ['wallet', 1], ['trash', 1], ['fish_goby', 2]]) expect((await post(request, '/api/test/island/give', a.token, { itemId, qty })).status).toBe(200); /* (v1.10.291: and fish -- the 노점 takes them) */
  await page.keyboard.press('KeyI');
  await expect(page.locator('#islandBagDialog')).toBeVisible();
  await bagTabFor(page, 'fish_goby'); await expect(page.locator('#islandBagCount')).toHaveText('2/10'); /* (362: the two gobies a slot each; 430 their own room) */
  await bagTabFor(page, 'trash'); await expect(page.locator('#islandBagCount')).toHaveText('2/10'); /* (기타: the trash's stack and the wallet) */
  await expect(page.locator('#islandBagGrid [data-item="trash"]')).toContainText('×4');
  await page.locator('#islandBagCloseBtn').click();
  const before = (await get(request, '/api/points', a.token)).data.balance;
  await page.evaluate(() => window.PlazaDebug().place('townhall'));
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 관공서 들어가기');
  await page.keyboard.press('Space'); // v1.10.84: in, to the 민원실 -- its counter settles
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().space)).toBe('townhall');
  // A-7: the window opens from its customer's chair -- seated, the camera on the clerk; closing it stands me up
  await page.evaluate(() => { const c = window.IslandTerrain.plazaProps().seats.find((x) => x.id === 'c-civil'); window.PlazaDebug().teleport(c.x, c.z + 1.1); });
  await expect(page.locator('#plazaHint')).toHaveText(/^SPACE · 앉아서 민원 창구 업무( · 단비)?$/); /* (v1.10.283: its clerk named -- none on her resting day) */
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().talkView?.id)).toBe('room:desk');
  /* (1.10.356 골라 팔기: nothing goes till moved -- 「다 옮기기」 all the place takes; the herbs and the goby dim, the 상인's) */
  await expect(page.locator('#islandPlaceSubmit')).toBeDisabled(); await expect(page.locator('.placeItem.no[data-item="herb"] small')).toHaveText('상인에서 받아요');
  await page.locator('#placeAllBtn').click(); await expect(page.locator('#islandPlaceSubmit')).toHaveText('정산 +14,000P');
  await expect(page.locator('#islandPlaceDialog.counterMode .counterSay')).toContainText('정산해 드려요'); // (창 3단계: the clerk's words in a speech bubble)
  await page.locator('#islandPlaceSubmit').click(); await expect(page.locator('#islandPlaceSubmit')).toHaveText('정산할까요? +14,000P'); await page.locator('#islandPlaceSubmit').click(); /* (once more to be sure) */
  await expect(page.locator('#islandPlaceStatus')).toContainText('+14,000P');
  await expect(page.locator('#islandPlaceSubmit')).toBeDisabled();
  expect((await get(request, '/api/points', a.token)).data.balance).toBe(before + 14000); // v1.10.35 단가: 쓰레기 1,000 × 4 + 지갑 10,000
  await page.locator('#islandPlaceCloseBtn').click();
  await expect(page.locator('#islandPlaceDialog .counterSay')).toHaveCount(0); await expect(page.locator('#islandPlaceDialog')).not.toHaveClass(/counterMode/);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().z - window.IslandTerrain.plazaProps().seats.find((x) => x.id === 'c-civil').z)).toBeGreaterThan(0.5); // (stood up, back into the hall -- not behind the desk)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().actLocked)).toBe(false); // (the stand-up motion done)
  // (달마루섬 5단계) the fourth window, 개명 신청: the 작명소's window from its chair
  await page.evaluate(() => { const c = window.IslandTerrain.plazaProps().seats.find((x) => x.id === 'c-rename'); window.PlazaDebug().teleport(c.x, c.z + 1.1); });
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 앉아서 개명 신청 업무 · 다래'); /* (v1.10.288: 다래, the 28th islander, keeps it) */
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().talkView?.id)).toBe('room:rename');
  await expect(page.locator('#namingCurrent')).toContainText('가방손님');
  await expect(page.locator('#namingDialog .counterSay')).toContainText('개명 신청이요'); await expect(page.locator('#namingDialog .counterSay b')).toHaveCount(0); /* (v1.10.288: no role name -- 다래 named over the seat as the others) */
  if (process.env.SHOT_DIR) { await page.locator('#namingCloseBtn').click(); await expect.poll(() => page.evaluate(() => window.PlazaDebug().actLocked)).toBe(false); await page.evaluate(() => { const c = window.IslandTerrain.plazaProps().seats.find((x) => x.id === 'c-rename'); window.PlazaDebug().teleport(c.x, c.z + 2.5); window.PlazaDebug().setCamYaw(0); }); await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOT_DIR}/pc-townhall-rename-clerk.png` }); await page.evaluate(() => { const c = window.IslandTerrain.plazaProps().seats.find((x) => x.id === 'c-rename'); window.PlazaDebug().teleport(c.x, c.z + 1.1); }); await page.keyboard.press('Space'); await expect.poll(() => page.evaluate(() => window.PlazaDebug().talkView?.id)).toBe('room:rename'); }
  await page.locator('#namingCloseBtn').click();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().actLocked)).toBe(false);
  await page.evaluate(() => window.PlazaDebug().place('room:exit'));
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 나가기');
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().space)).toBe('island');
  // (a jump straight after leaving the hall can be put back by the server: again until it holds -- A-7)
  if (DAL) await require('./skin-support').intoMall(page, 'mall:stall'); // (달마루섬: the trader is the 백화점's 노점)
  else await expect.poll(async () => { await page.evaluate(() => window.PlazaDebug().place('trader')); await page.waitForTimeout(1200); return page.evaluate(() => window.PlazaDebug().near); }, { timeout: 30000 }).toBe('trader');
  await expect(page.locator('#plazaHint')).toHaveText(DAL ? 'SPACE · 노점 · 물고기도 받아요' : 'SPACE · 상인');
  /* (364 관리자 섬 이벤트: opened -- the band and the line on the island, 「2배 적용 중」 in the 노점's window, the herbs paid twice) */
  const admin = await require('./skin-support').adminToken(request); const opened = await post(request, '/api/admin/island-events', admin, { kind: 'sell', target: 'item', item: 'herb', mult: 2, minutes: 30, text: '약재 값 2배!' }); expect(opened.status, JSON.stringify(opened.data)).toBe(200); islandEventOpen = opened.data.list.find((e) => e.item === 'herb' && !e.closedAt).id;
  await expect(page.locator('#islandEventBand')).toContainText('약재 값 2배', { timeout: 30000 }); await expect(page.locator('#islandEventLine')).toContainText(/약재 값 2배 · 남은 \d+분/);
  /* (369 사용자 「이벤트 누르면 그 공지창이 뜨게 해」: the chip opens the event's card -- its words and from when to when -- held till 닫기) */
  await page.locator('#islandEventLine .islandEventItem').first().click(); await expect(page.locator('#islandEventBand')).toContainText('약재 값 2배!'); await expect(page.locator('#islandEventBand')).toContainText(/\d{2}:\d{2} ~ \d{2}:\d{2}/);
  await page.waitForTimeout(7500); await expect(page.locator('#islandEventBand')).toBeVisible(); /* (not the 7 s band: held) */ await page.locator('#islandEventBand .islandEventClose').click(); await expect(page.locator('#islandEventBand')).toBeHidden();
  await page.keyboard.press('Space');
  await expect(page.locator('#islandPlaceEvent')).toContainText('약재 값 2배 적용 중');
  /* (1.10.356 골라 팔기: a goby alone moved, back again; then all -- the fish's rows by the herbs. 362: a fish one a slot -- each goby its own row, ×1) */
  await page.locator('.placeItem[data-item="fish_goby"]').first().click(); await expect(page.locator('#islandPlaceList .islandPlaceRow')).toHaveCount(1); await expect(page.locator('#islandPlaceList .islandPlaceRow')).toContainText('망둥어 ×1');
  await page.locator('.islandPlaceRow[data-item="fish_goby"] .placeBack').click(); await expect(page.locator('#islandPlaceList .islandPlaceRow')).toHaveCount(0);
  await page.locator('#placeAllBtn').click(); await expect(page.locator('#islandPlaceList .islandPlaceRow')).toHaveCount(3); await expect(page.locator('#islandPlaceList .islandPlaceRow[data-item="fish_goby"]')).toHaveCount(2);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${test.info().project.name === 'chromium' ? 'pc' : 'phone'}-stall-fish.png` });
  expect(Number((await page.locator('#islandPlaceSubmit').textContent()).replace(/[^0-9]/g, ''))).toBeGreaterThan(8000);
  /* (369 사용자 「잡초 값 3배」 화면: the window's sum is the event's -- the herbs' row 2배 and doubled, the whole what is then paid) */
  await expect(page.locator('.islandPlaceRow[data-item="herb"] .placeEventMult')).toHaveText('🎉 2배'); const previewTotal = Number((await page.locator('#islandPlaceSubmit').textContent()).replace(/[^0-9]/g, ''));
  await page.locator('#islandPlaceSubmit').click(); await page.locator('#islandPlaceSubmit').click(); /* (once more to be sure) */
  await expect(page.locator('#islandPlaceStatus')).toContainText(/^\+[\d,]+P/); /* (a fish is paid by its size -- a few P off the window's guess) */
  const stallPaid = Number((await page.locator('#islandPlaceStatus').textContent()).split('P')[0].replace(/[^0-9]/g, '')); expect(stallPaid).toBeGreaterThan(16000); /* (364: the herbs 4,000 × 2 doubled) */
  expect(stallPaid, '정산 = 미리보기(이벤트 값)').toBe(previewTotal);
  await expect(page.locator('#islandPlaceStatus')).toContainText('이벤트 +8,000P');
  await page.locator('#islandPlaceCloseBtn').click();
  expect((await post(request, '/api/admin/island-events/end', admin, { id: islandEventOpen })).status).toBe(200); islandEventOpen = null;
  await expect(page.locator('#islandEventLine')).toBeHidden({ timeout: 30000 }); /* (ended: off the island's top) */
  await page.locator('#islandBagTab').click();
  await expect(page.locator('#islandBagTabs .bagTab:not(.none)')).toHaveCount(0); /* (430: every kind's room empty) */
  expect((await get(request, '/api/points', a.token)).data.balance).toBe(before + 14000 + stallPaid); // + 약재 4,000 × 2 and the fish
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.11 서버 공용 랜덤 이벤트: the minimap shows 「!」 only for events inside its round view; standing at one shows
// 「SPACE · 줍기」 (or 채집); solving it takes it off every screen at once.
test('일반 자원: 미니맵 ! 없음, 근접 강조·SPACE 채집·다른 화면 소멸', async ({ browser, request }) => {
  test.setTimeout(180000); // two 3D island pages
  const a = await intoPlaza(browser, request, '이벤트손님');
  const b = await intoPlaza(browser, request, '이벤트구경');
  const spotNear = (page, from, min, max) => page.evaluate(({ from, min, max }) => { // somewhere one may stand, min..max away
    const d = window.PlazaDebug();
    for (let r = min; r <= max; r += 0.5) for (let k = 0; k < 24; k += 1) { const x = from.x + Math.cos(k * 0.26) * r; const z = from.z + Math.sin(k * 0.26) * r; if (d.walkable(x, z)) return { x, z }; }
    return null;
  }, { from, min, max });
  // (CI 3차, run 39729416981 #3 both tries: the first open mushroom had nowhere to stand 58-70 m off -- by the coast or the
  // ridge, where the events happened to be that hour. The first open one that has)
  const mushrooms = (await get(request, '/api/test/island/events', a.token)).data.events.filter((e) => e.type.startsWith('mushroom_') && e.state === 'open'); /* (G4b: the six mushrooms on their fixed spots) */
  let target = null; for (const m of mushrooms) if (await spotNear(a.page, m, 58, 70)) { target = m; break; }
  expect(target, `open mushrooms: ${mushrooms.length}`).not.toBeNull();
  const key = `ev:${target.type}:${target.id}`;
  const shownMatchesRange = (page) => page.evaluate(() => { const d = window.PlazaDebug(); return d.minimap.markers === d.markers.filter((m) => Math.hypot(m.x - d.x, m.z - d.z) <= 38).length; });

  // 60 away: the event is known to my screen but not on the minimap
  const far = await spotNear(a.page, target, 58, 70);
  await a.page.evaluate(({ x, z }) => window.PlazaWarp(x, z), far);
  await expect.poll(() => a.page.evaluate((k) => window.PlazaDebug().events.includes(k), key), { timeout: 10000 }).toBe(true);
  await expect.poll(() => shownMatchesRange(a.page), { timeout: 5000 }).toBe(true);
  expect(await a.page.evaluate((t) => window.PlazaDebug().markers.some((m) => Math.hypot(m.x - t.x, m.z - t.z) < 0.01), target)).toBe(false);

  // b watches from nearby; a walks up to it: the 「!」 is on a's minimap and Space solves it
  const watch = await spotNear(b.page, target, 12, 20);
  await b.page.evaluate(({ x, z }) => window.PlazaWarp(x, z), watch);
  await expect.poll(() => b.page.evaluate((k) => window.PlazaDebug().events.includes(k), key), { timeout: 10000 }).toBe(true);
  const close = await spotNear(a.page, target, 0.4, 0.8); // nearer than any weed beside it (the nearest thing is what Space does)
  await a.page.evaluate(({ x, z }) => window.PlazaWarp(x, z), close);
  await expect(a.page.locator('#plazaHint')).toHaveText(/(SPACE · )?[가-힣 ]*버섯 · 채집/, { timeout: 10000 }); /* (G4b: its kind's name -- 빨간 고깔 버섯 ...) */
  expect(await a.page.evaluate(t => window.PlazaDebug().markers.some(m => Math.hypot(m.x-t.x,m.z-t.z)<0.01),target)).toBe(false);
  await expect.poll(() => shownMatchesRange(a.page), { timeout: 5000 }).toBe(true); /* (the minimap's count is its last drawing's: after the warp, as above -- the 대회 천막's mark near since v1.10.305) */
  await a.page.keyboard.press('Space');
  await expect(a.page.locator('#toast, .toast').first()).toBeVisible({ timeout: 15000 }); // after the gathering motion (slower on CI)
  await expect.poll(() => b.page.evaluate((k) => window.PlazaDebug().events.includes(k), key), { timeout: 5000 }).toBe(false);
  await expect.poll(() => a.page.evaluate((k) => window.PlazaDebug().events.includes(k), key), { timeout: 5000 }).toBe(false);
  expect((await get(request, '/api/test/island/events', a.token)).data.events.find(e=>e.id===target.id).state).toBe('growing');
  for (const who of [a, b]) await expectNoScriptError(who.page);
  for (const who of [a, b]) await who.context.close();
});

// v1.10.12 배회 NPC: about ten islanders stroll on every screen, in the same places at the same moment (no packets:
// each screen works out their rounds from the server clock), and they walk.
test('배회 NPC: 10명이 걸어 다니고, 두 화면에서 같은 자리에 보인다', async ({ browser, request }) => {
  test.setTimeout(180000); // two 3D island pages
  /* (461: December's plaza decor blocks ten circles the islanders walk round -- `clear` counted against them; the decor 「끔」 here, 「자동」 at the end) */
  const adm = await adminToken(request); await post(request, '/api/admin/island/decor', adm, { mode: 'off' });
  const a = await intoPlaza(browser, request, '구경꾼하나');
  const b = await intoPlaza(browser, request, '구경꾼둘');
  await post(request, '/api/test/island/free-residents', a.token, {}); // (no resident held by an earlier test's event: they all walk their rounds)
  const islanders = (page) => page.evaluate(() => window.PlazaDebug().wanderers);
  /* (314 CI 2026-11-14 토요일, main too: 11 out -- the roster's day off walks some of the 17; as many as walk today, at least the ten) */
  await expect.poll(async () => (await islanders(a.page)).length, { timeout: 15000 }).toBeGreaterThanOrEqual(10);
  await expect.poll(async () => (await islanders(b.page)).length, { timeout: 15000 }).toBeGreaterThanOrEqual(10);
  await a.page.waitForTimeout(1500); // both have heard the server clock (pose answers)
  // (1.10.355: a person's circle by the door cells -- the same answer as going over every door, at doors' zone edges too)
  { const chk = await a.page.evaluate(() => window.PlazaDebug().doorRadiusCheck(2000)); expect(chk.points).toBeGreaterThan(2000); expect(chk.bad).toBe(0); }
  // Where an islander's round has it is a pure function of the server clock (island-npcs.js `at`), so the two screens
  // show the same places when they agree on that clock. (v1.10.16: comparing the drawn spots directly measured mostly
  // how far apart the two software-rendered pages' last frames were; what is drawn is checked against the round below.)
  const both = await Promise.all([a.page, b.page].map((page) => page.evaluate(() => { const t = window.PlazaDebug().serverNow(); return { t, list: Array.from({ length: 10 }, (_, n) => window.IslandNpcs.at(n, t)) }; })));
  const lag = Math.abs(both[0].t - both[1].t) / 1000; // the two screens' server clocks (and the two reads) a moment apart
  for (let n = 0; n < 10; n += 1) {
    const p = both[0].list[n]; const q = both[1].list[n];
    expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(0.2 + lag * 2); // the same place on the shared round
  }
  const first = await islanders(a.page); await a.page.waitForTimeout(4000); const later = await islanders(a.page);
  expect(first.filter((p, n) => Math.hypot(p.x - later[n].x, p.z - later[n].z) > 1).length).toBeGreaterThan(2); // they walk

  // v1.10.16: over several seconds of real frames, every islander stands on the ground (feet at the terrain or deck
  // height), on standable ground, inside no collision circle, apart from the others and close to its shared round
  const R = await a.page.evaluate(() => window.PlazaDebug().wandererR);
  for (let k = 0; k < 12; k += 1) {
    const list = await islanders(a.page);
    for (const w of list) {
      expect(w.grounded, `n${w.n} 지면`).toBe(true);
      expect(w.walkable, `n${w.n} 설 수 있는 땅`).toBe(true);
      expect(w.clear, `n${w.n} 장애물 밖 (${w.x.toFixed(2)}, ${w.z.toFixed(2)})`).toBe(true);
      if (!w.held && !w.rejoining) expect(w.off, `n${w.n} 경로 근처`).toBeLessThan(5); /* (314 CI: one let go by free-residents walks back to its round -- 25~69 m off on the way, by design) */ /* (v1.10.278: one an island event took during the test stands where it holds them -- CI chromium-8 #427·#428) */
    }
    for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
      expect(Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z), `n${i}·n${j} 겹치지 않음`).toBeGreaterThan(2 * R * 0.9);
    }
    await a.page.waitForTimeout(500);
  }
  // standing right where an islander is: it steps out of my way instead of walking through me -- one the island's request
  // has not taken (v1.10.73: a resident held for a photo or lost-thing request stays at its place by design; picking
  // islander 0 failed whenever the open request held it, as in the 2026-10-11 CI run past midnight -- reproduced at
  // 00:02 and 14:00 KST alike)
  const target = (await islanders(a.page)).find((w) => !w.held);
  await a.page.evaluate(({ x, z }) => window.PlazaDebug().teleport(x, z), target);
  await a.page.waitForTimeout(400);
  const gap = await a.page.evaluate((n) => { const d = window.PlazaDebug(); const w = d.wanderers.find((o) => o.n === n); return { d: Math.hypot(w.x - d.x, w.z - d.z), min: d.wandererR + d.radiusAt(d.x, d.z) }; }, target.n);
  expect(gap.d).toBeGreaterThan(gap.min - 0.05);
  for (const who of [a, b]) await expectNoScriptError(who.page);
  for (const who of [a, b]) await who.context.close(); await post(request, '/api/admin/island/decor', adm, { mode: 'auto' });
});

// v1.10.63 주민 대화 말풍선 + 몰입형 카메라: a resident's words at the bottom, one line at a time (Space), the camera in
// close on the two of us while they talk (a request taken: the two-shot), and back to my own view when it closes
test('주민 대화: 아래 말풍선, Space로 다음 줄, 숫자로 답, 카메라가 다가갔다가 돌아온다', async ({ browser, request }) => {
  test.setTimeout(90000);
  const a = await intoPlaza(browser, request, '말벗');
  const { page } = a;
  const lost = (await post(request, '/api/test/island/lost', a.token, {})).data.event;
  /* (흔들림 3차: the owner may stand by a taxi stop -- within 1 m of its sign the stop is SPACE's: the side furthest from any door) */
  const side = await page.evaluate(([x, z]) => { const D = window.PlazaDebug().doors; let best = [0.8, 0], far = -1; for (const s of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) { const near = Math.min(...Object.values(D).filter((w) => w && w.x != null).map((w) => Math.hypot(w.x - x - s[0], w.z - z - s[1]))); if (near > far) { far = near; best = s; } } return best; }, [lost.npc.x, lost.npc.z]);
  await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [lost.npc.x + side[0], lost.npc.z + side[1]]);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 말 걸기', { timeout: 15000 });
  // the owner is what Space talks to (a walking islander or a facility may come nearer for a moment on CI)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().near), { timeout: 15000 }).toBe(`ev:lost_owner:${lost.id}`);
  await page.waitForTimeout(800); // the camera settles behind me
  const before = await page.evaluate(() => window.PlazaDebug().camera);
  await page.locator('#plazaStage').focus();
  const dialog = page.locator('#plazaDialog');
  // (a resident event's owner takes Space only once it has walked in: a slow runner shows the prompt a little earlier;
  // Space again is ignored once the window is open)
  await expect.poll(async () => { if (!/talkMode/.test(await dialog.getAttribute('class') || '')) await page.keyboard.press('Space'); return /talkMode/.test(await dialog.getAttribute('class') || ''); }, { timeout: 20000, intervals: [1500] }).toBe(true); // after the server answers the talk (slow on CI)
  const box = await dialog.boundingBox(); const view = page.viewportSize();
  expect(box.y + box.height).toBeGreaterThan(view.height - 60); // at the bottom
  expect(box.y).toBeGreaterThan(view.height * 0.4); // the island stays in sight above it
  const lines = page.locator('.lostRequest .lostRequestLine');
  await expect(lines.nth(0)).toBeVisible();
  await expect(page.locator('.lostRequestLine.typing')).toHaveCount(0); // (대화창 새 단장: the first line typed out first -- resident-talk presses through it)
  await expect(lines.nth(1)).toBeHidden();
  await page.keyboard.press('Space');
  await expect(lines.nth(1)).toBeVisible();
  await expect(dialog).toBeVisible(); // that Space was the next line, not the answer
  expect(await page.evaluate(() => window.PlazaDebug().talkView)).toMatchObject({ shot: true });
  // the arrows go round the answers (v1.10.193 대화창 2차: no 닫기 on the bubble -- Esc, 잘 가요 or a tap outside)
  await expect(page.locator('#plazaCloseBtn')).toBeHidden();
  await page.keyboard.press('KeyW'); // (문제 기록 1103 10: W/S as the arrows -- and the character stays)
  await expect(page.locator('.lostRequest button').last()).toBeFocused();
  await page.keyboard.press('KeyS');
  await expect(page.locator('.lostRequest button').first()).toBeFocused();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp');
  await expect(page.locator('.lostRequest button').first()).toBeFocused();
  await page.waitForTimeout(900);
  const during = await page.evaluate(() => window.PlazaDebug().camera);
  expect(Math.hypot(during.x - before.x, during.y - before.y, during.z - before.z)).toBeGreaterThan(2);
  await page.keyboard.press('1'); // the first answer: 찾아볼게요
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().talkView)).toBeNull(); // (474: cleared by the dialog's close event, a task after it hides)
  await expect.poll(async () => { const after = await page.evaluate(() => window.PlazaDebug().camera); return Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z); }, { timeout: 20000 }).toBeLessThan(1.5); /* (흔들림 3차: eased back by frames -- a fixed 1.2 s ran short at a long run's slow end) */
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.73 (IDEAS #bug-event-resident-stuck): a resident taken for a request walks there on the route grid -- from the
// far side of the plaza on October's night (pumpkins out), round the jack-o'-lantern -- and the talk opens on arrival;
// a screen that was paused when the request began (a hidden tab, the game hall) shows them at the place at once
test('이벤트 주민: 광장 반대편에서 길을 찾아 의뢰 자리에 도착하고, 멈췄던 화면은 바로 그 자리에', async ({ browser, request }) => {
  test.setTimeout(150000);
  const a = await intoPlaza(browser, request, '의뢰손님');
  const { page } = a;
  await page.evaluate(() => window.PlazaDebug().halloween.set(true));
  const gap = (n) => page.evaluate((n) => { const d = window.PlazaDebug(); const w = d.wanderers.find((o) => o.n === n); const h = d.residentReservations[n].hold; return h ? Math.hypot(w.x - h.x, w.z - h.z) : null; }, n);
  const lost = (await post(request, '/api/test/island/lost', a.token, {})).data.event;
  expect(lost?.npc).toBeTruthy();
  const n = lost.npc.resident;
  await expect.poll(() => gap(n), { timeout: 15000 }).not.toBeNull();
  await page.evaluate(({ n, x, z, pc, dal }) => { const dx = x - pc.x; const dz = z - pc.z; const r = Math.hypot(dx, dz); window.PlazaDebug().placeWanderer(n, dal ? x - (dx / r) * Math.min(20, r) : pc.x - (dx / r) * 7, dal ? z - (dz / r) * Math.min(20, r) : pc.z - (dz / r) * 7); }, { n, x: lost.npc.x, z: lost.npc.z, pc: PC, dal: DAL }); // (across the plaza's middle from it; 달마루섬 is far bigger -- 20 m from it toward the plaza)
  await expect.poll(() => gap(n), { timeout: 60000, intervals: [1000] }).toBeLessThan(0.05);
  // (by them -- from the side no weed is on: a weed within reach takes SPACE first)
  await expect.poll(async () => {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [lost.npc.x + dx, lost.npc.z + dz]); await page.waitForTimeout(400);
      if (await page.locator('#plazaHint').textContent() === 'SPACE · 말 걸기') return true;
    }
    return false;
  }, { timeout: 30000 }).toBe(true);
  // paused: no frames while the request is taken, then a resident far from its place is drawn right at it
  await page.evaluate(() => { const raf = window.requestAnimationFrame; const held = []; window.__thaw = () => { window.requestAnimationFrame = raf; for (const cb of held.splice(0)) raf(cb); }; window.requestAnimationFrame = (cb) => { held.push(cb); return 0; }; });
  const next = (await post(request, '/api/test/island/lost', a.token, {})).data.event;
  expect(next?.npc).toBeTruthy();
  await page.evaluate(({ n, x, z }) => window.PlazaDebug().placeWanderer(n, x + 30, z), { n: next.npc.resident, x: next.npc.x, z: next.npc.z });
  await expect.poll(() => gap(next.npc.resident), { timeout: 15000 }).not.toBeNull(); // heard while paused
  await page.waitForTimeout(1200);
  const frame = page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
  await page.evaluate(() => window.__thaw()); await frame;
  expect(await gap(next.npc.resident)).toBeLessThan(0.05);
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.32 운반·전달: a lost thing picked up stays in my hands (in front of the chest, the arms holding it) while I stand
// and walk, the other players see it in mine; given back, the owner takes it hand to hand and only then goes
test('운반·전달: 주운 분실물을 들고 걷고, 다른 사람에게도 보이며, 주인이 받아 든 뒤 떠난다', async ({ browser, request }) => {
  test.setTimeout(180000); // (two island pages; a CI runner took past two minutes)
  const a = await intoPlaza(browser, request, '운반꾼');
  const b = await intoPlaza(browser, request, '구경꾼');
  const { page } = a;
  const lost = (await post(request, '/api/test/island/lost', a.token, {})).data.event;
  expect(lost?.npc).toBeTruthy();
  // The event borrows the same resident on both screens: ten walkers, one identity, exact server wait position (CI 2차: before talking to them --
  // still on the way there, the 말 걸기 by them was another islander's)
  // (both near the owner first: an event is sent to those within 90 m, and on 달마루섬 a lost thing's owner may stand
  // farther than that from the plaza -- the reason this was flaky by the hour, not slowness)
  for (const who of [a, b]) await who.page.evaluate(([x, z]) => window.PlazaWarp(x + 6, z), [lost.npc.x, lost.npc.z]);
  for (const who of [a,b]) {
    await expect.poll(()=>who.page.evaluate(id=>{
      const d=window.PlazaDebug(); const actor=d.eventResidents.find(e=>e.key===`ev:lost_owner:${id}`);
      return actor && {n:actor.n,reused:actor.reused,count:d.wanderers.filter((q)=>q.n<window.IslandCast.WALKERS.length).length /* (1.10.326 흔들림 §6: the contest hours' 가락 walks too) */,
        near:Math.hypot(actor.x-d.residentReservations[actor.n].hold.x,actor.z-d.residentReservations[actor.n].hold.z)<.01};
    },lost.id),{timeout:60000}).toEqual({n:lost.npc.resident,reused:true,count:10,near:true}); // (달마루섬 is bigger: the walk there takes longer)
  }
  // v1.10.34 부탁: talking to the owner -- what they lost, and its place on my map from anywhere
  await page.evaluate(([x, z]) => window.PlazaWarp(x + 0.8, z), [lost.npc.x, lost.npc.z]);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 말 걸기', { timeout: 15000 });
  await expect.poll(() => spaceOn(page, `ev:lost_owner:${lost.id}`), { timeout: 15000 }).toBe(true); // (CI 3차: the owner, read and pressed at once)
  await expect(page.locator('#plazaDialogTitle')).toHaveText('분실물 찾아주기');
  await expect(page.locator('.lostRequest')).toContainText('잃어버렸어요');
  await expect(page.locator('.lostRequest')).toContainText('사례 10,000P');
  await page.locator('.lostRequest button').click();
  await expect(page.locator('#plazaDialog')).toBeHidden();
  await expect.poll(() => page.evaluate((id) => window.PlazaDebug().events.includes(`ev:lost_item:${id}`), lost.id), { timeout: 10000 }).toBe(true); // 12-32 away, on my map
  await page.evaluate(([x, z]) => window.PlazaWarp(x + 0.25, z), [lost.x, lost.z]);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 줍기', { timeout: 15000 });
  // (CI 3차, flaky at 1179: SPACE read and pressed at once while the thing is what it reaches -- and again until it is in my
  // hands: a press taken by an islander walking by, or the server's answer missed, is not the end)
  await expect.poll(async () => { if ((await page.evaluate(() => window.PlazaDebug().carry)).mine === lost.id) return true; await spaceOn(page, `ev:lost_item:${lost.id}`); await page.waitForTimeout(1000); return (await page.evaluate(() => window.PlazaDebug().carry)).mine === lost.id; }, { timeout: 30000, intervals: [500] }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().carry), { timeout: 90000 }).toMatchObject({ mine: lost.id, arms: true, held: true, on: 'Chest' /* (on the model, once it is drawn) */, front: true });
  if (process.env.SHOT_DIR) for (const [n, at] of [['front', [1.6, 1.6, 2.6]], ['side', [2.8, 1.5, 0.2]]]) { await page.evaluate((v) => window.PlazaDebug().camNear(v, [0, 1.1, 0]), at); await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOT_DIR}/carry-${n}.png` }); await page.evaluate(() => window.PlazaDebug().camNear(null)); }
  // walking with it
  await page.keyboard.down('KeyW'); await page.waitForTimeout(700); await page.keyboard.up('KeyW');
  expect(await page.evaluate(() => window.PlazaDebug().carry)).toMatchObject({ mine: lost.id, arms: true, held: true, front: true });
  // someone else nearby sees it in my hands
  const here = await page.evaluate(() => ({ x: window.PlazaDebug().x, z: window.PlazaDebug().z }));
  await b.page.evaluate(([x, z]) => window.PlazaWarp(x + 3, z), [here.x, here.z]);
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().carry.others), { timeout: 15000 }).toBe(1);
  // given back: still in my hands a moment, then in the owner's, then the owner goes
  await page.evaluate(([x, z]) => window.PlazaWarp(x + 0.8, z), [lost.npc.x, lost.npc.z]);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 돌려주기', { timeout: 15000 });
  await expect.poll(() => spaceOn(page, `ev:lost_owner:${lost.id}`), { timeout: 15000 }).toBe(true); // (CI 3차: the owner, read and pressed at once)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().carry), { timeout: 10000 }).toMatchObject({ mine: null, arms: false, held: false });
  await expect.poll(() => page.evaluate((id) => window.PlazaDebug().events.includes(`ev:lost_owner:${id}`), lost.id), { timeout: 10000 }).toBe(false);
  // in that order: handed over (Give), held in the owner's hand (Receive) a while, then gone
  const steps = await page.evaluate(() => window.PlazaDebug().lastReturn);
  expect(steps.id).toBe(lost.id);
  expect(steps.steps.map(([name]) => name)).toEqual(['give', 'received', 'gone']);
  expect(steps.steps[1][1]).toBeGreaterThanOrEqual(650); expect(steps.steps[2][1] - steps.steps[1][1]).toBeGreaterThanOrEqual(1200);
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().carry.others), { timeout: 15000 }).toBe(0);
  for(const who of [a,b]) {
    await expect.poll(()=>who.page.evaluate(n=>{
      const d=window.PlazaDebug(),w=d.wanderers.find(w=>w.n===n);
      return {count:d.wanderers.filter((q)=>q.n<window.IslandCast.WALKERS.length).length /* (1.10.326 흔들림 §6: the contest hours' 가락 walks too) */,held:w.held,clear:w.clear,walkable:w.walkable,delay:d.residentReservations[n].delay>0};
    },lost.npc.resident)).toEqual({count:10,held:false,clear:true,walkable:true,delay:true});
    await expectNoScriptError(who.page);
  }
  await expectNoScriptError(page);
  await a.context.close(); await b.context.close();
});

// v1.10.31 잡초 채집: only the nearest weed is offered; Space pulls it in about a second (GatherWeed) and the bag gets
// one; the pulled weed is gone from the island's list. v1.10.40 채집 공통 시스템 (IDEAS 후속 확정 2026-10-07): while
// pulling I stay where I stand -- the arrows do nothing -- and the camera still turns
test('잡초 채집: 가장 가까운 한 포기만, Space 약 1초 뒤 가방 +1, 채집 중에는 제자리(카메라는 회전), 섬에서 사라짐', async ({ browser, request }) => {
  test.setTimeout(90000);
  const a = await intoPlaza(browser, request, '잡초꾼');
  const { page } = a;
  const list = (await get(request, '/api/island/weeds', a.token)).data.weeds; // 1,400 on a fresh island (fewer after other tests pulled some)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().weeds.count), { timeout: 15000 }).toBe(list.length);
  const [id, x, z] = list.find(([, wx, wz]) => Math.hypot(wx, wz) > 30 && Math.hypot(wx - 20, wz - 20) > 5);
  // Stand at the actual weed: the old +0.8m offset could correctly select a nearer coin.
  await page.evaluate(([px, pz]) => window.PlazaWarp(px, pz), [x, z]);
  await expect.poll(() => page.evaluate(([px, pz]) => { const d = window.PlazaDebug(); return Math.hypot(d.x - px, d.z - pz); }, [x, z])).toBeLessThan(0.1);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 잡초 · 뽑기');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().weeds.near)).toBe(`weed:${id}`);
  const pulledId = (await page.evaluate(() => window.PlazaDebug().weeds.near)).slice(5);
  const bagCount = async () => ((await get(request, '/api/island/bag', a.token)).data.items || []).find((e) => e.itemId === 'weed')?.qty || 0;
  let releaseFinish; const finishGate=new Promise(resolve=>{releaseFinish=resolve;});
  await page.route('**/api/island/weed/finish',async route=>{await finishGate;await route.continue();});
  await page.locator('#plazaStage').focus();
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().gather?.kind), { timeout: 5000 }).toBe('weed');
  const from = await state(page); const yaw0 = await page.evaluate(() => window.PlazaDebug().camYaw);
  await page.keyboard.down('KeyW'); await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(400);
  const held = await state(page); const yaw1 = await page.evaluate(() => window.PlazaDebug().camYaw);
  await page.keyboard.up('KeyW'); await page.keyboard.up('ArrowLeft');
  expect(Math.hypot(held.x - from.x, held.z - from.z)).toBeLessThan(0.05); // not a step
  expect(yaw1).toBeGreaterThan(yaw0 + 0.1); // the camera turned
  releaseFinish();
  await expect.poll(bagCount, { timeout: 10000 }).toBe(1); // and the pull went on to the end
  await expect.poll(() => page.evaluate((w) => window.PlazaDebug().weeds.at(w), pulledId)).toBe(null);
  expect((await get(request, '/api/island/weeds', a.token)).data.weeds.some(([w]) => w === pulledId)).toBe(false);
  void id;
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.41 관공서 확장: the mayor stands in the yard's gate; without his leave a step into the yard is put back out at the
// gate (the server), SPACE by him asks once and he lets me in for the rest of the visit, stepping aside
test('관공서 정문 시장: 허가 전에는 마당에 못 들어가고, 말을 걸어 허가받으면 비켜서고 들어갈 수 있다', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '시장손님');
  const { page } = a;
  expect((await post(request, '/api/test/townhall-strict', a.token, {})).status).toBe(200);
  await page.evaluate(() => window.PlazaDebug().halloween.set(false));
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().townhall().pass), { timeout: 10000 }).toBe(false); // the next pose's answer
  const th = await page.evaluate(() => window.PlazaDebug().townhall());
  // straight into the yard (as a hand-made pose would): the server puts me back at the gate
  await page.evaluate(() => window.PlazaDebug().place('townhall'));
  await expect.poll(async () => { const s = await state(page); return Math.hypot(s.x - th.out.x, s.z - th.out.z); }, { timeout: 15000 }).toBeLessThan(0.6);
  // asking the mayor
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 말 걸기 · 마루'); /* (v1.10.281: named as the others) */
  await page.locator('#plazaStage').focus(); await page.keyboard.press('Space');
  // v1.10.45: a click on the hall from out here opens nothing -- only SPACE at its door, in the yard
  await page.evaluate(() => { const T = window.IslandTerrain.TOWNHALL; window.PlazaDebug().setCamYaw(Math.atan2(T.sin, T.cos)); });
  await page.waitForTimeout(500);
  const hallAt = await page.evaluate(() => window.PlazaDebug().screenOf('townhall'));
  await page.mouse.click(hallAt.x, hallAt.y); await page.waitForTimeout(500);
  await expect(page.locator('#islandPlaceDialog')).toBeHidden();
  expect(await page.locator('#plazaStage .plazaCanvas').evaluate((c) => c.style.cursor)).not.toBe('pointer');
  // (v1.10.194 대화창 2차: no 닫기 -- a tap outside the bubble lets the talk go, as Esc (the hall may lie behind the bubble
  // itself: then it stays); talking to him again if it went)
  if (!/talkMode/.test(await page.locator('#plazaDialog').getAttribute('class') || '') || !await page.locator('#plazaDialog').isVisible()) { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); }
  await expect(page.locator('#plazaDialog')).toHaveClass(/talkMode/);
  await page.waitForTimeout(1500); await expect(page.locator('.lostRequestLine.typing')).toHaveCount(0);
  expect(await page.evaluate(() => window.PlazaDebug().townhall().talking)).toBe(true); // (v1.10.196: 마루 stops and turns to the picture while talked to)
  await page.locator('#plazaDialog [data-topic="work"]').click(); /* (297 A: his talk first -- 용무 its third place, then his window's 「용무가 있습니다」) */
  await page.locator('#plazaDialog button.primary', { hasText: '용무가 있습니다' }).click();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().townhall().pass)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().townhall().talking)).toBe(false); // (the talk over: back to his gate's way)
  // 문제 기록 8: the gate stays shut while he is still on his way aside; no October pumpkin on his walk
  expect(await page.evaluate(() => window.PlazaDebug().townhall().solidOpen)).toBe(false);
  expect(await page.evaluate(() => { const t = window.PlazaDebug().townhall(); const pts = [t.gate, t.mid, t.aside]; const near = (p) => pts.some((q, i) => { const r = pts[i + 1]; if (!r) return false; const dx = r.x - q.x; const dz = r.z - q.z; const k = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.z - q.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(p.x - q.x - dx * k, p.z - q.z - dz * k) < 0.8; }); return window.PlazaDebug().halloween.decor().pumpkins?.filter(near).length ?? 0; })).toBe(0);
  // he steps out of the gate, then aside along the outside of the wall: never back inside the yard behind the wall
  const walk = [];
  for (let k = 0; k < 40; k += 1) { walk.push(await page.evaluate(() => { const t = window.PlazaDebug().townhall(); return window.IslandTerrain.townhallLocal(t.mayorAt.x, t.mayorAt.z); })); await page.waitForTimeout(100); }
  const z1 = await page.evaluate(() => window.IslandTerrain.TOWNHALL.yard.z1);
  for (const w of walk) expect(Math.abs(w.lx) < 1.2 || w.lz > z1 + 0.6, JSON.stringify(w)).toBe(true);
  await expect.poll(async () => { const t = await page.evaluate(() => window.PlazaDebug().townhall()); return Math.hypot(t.mayorAt.x - t.aside.x, t.mayorAt.z - t.aside.z); }, { timeout: 15000 }).toBeLessThan(0.1); // he steps aside
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().townhall().solidOpen)).toBe(true); // (and then the gate opens)
  await page.evaluate(() => window.PlazaDebug().place('townhall'));
  await page.waitForTimeout(1500);
  const inside = await page.evaluate(() => { const d = window.PlazaDebug(); return [d.x, d.z]; });
  expect(await page.evaluate(([x, z]) => window.IslandTerrain.inTownhallYard(x, z), inside)).toBe(true);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 관공서 들어가기');
  // (#355 CI, 09:19 KST: a lost thing's owner held in the doorway said 「말 걸기」 -- in a doorway the door, whoever waits there)
  await expect.poll(async () => (await post(request, '/api/test/island/lost', a.token, { at: { x: inside[0], z: inside[1] } })).data.ok, { timeout: 15000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().events.some((k) => k.startsWith('ev:lost_owner:'))), { timeout: 15000 }).toBe(true);
  await page.waitForTimeout(300); await expect(page.locator('#plazaHint')).toHaveText('SPACE · 관공서 들어가기');
  await post(request, '/api/test/island/free-residents', a.token, {});
  // v1.10.45: walking at the hall from the yard stops at the foot of the steps and along the terrace's front, never into it
  // The lowest sky view must also clear the yard walls, pillars and lamps, while retaining the 4m distance floor.
  for (const [lx, lz] of [[0, 11], [-7, 13], [7, 13], [0, 17]]) {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const view = await page.evaluate(([lx, lz, yaw]) => {
        const d = window.PlazaDebug(), p = window.IslandTerrain.townhallWorld(lx, lz);
        d.teleport(p.x, p.z); d.setCamPitch(-d.skyMax); d.setCamYaw(yaw);
        const now = window.PlazaDebug(); return { camera: now.camera, distance: now.camDist };
      }, [lx, lz, yaw]);
      const c = view.camera; // (문제 기록 7: no lift -- a wall or the hall the camera stands in fades instead)
      expect(c.faded, `${lx},${lz}@${yaw}`).toBe(0); // (문제 기록 2회차 1: never see-through on the island)
      expect((c.clear > 0.9 || c.rise > 3), JSON.stringify(c)).toBe(true); expect(view.distance, JSON.stringify(view)).toBeGreaterThanOrEqual(4); /* (결정 322: no pull-in) */
    }
  }
  // (달마루섬: the cliff front -- the walk straight at it, stopped within a body's half-width and its circles' scallop of the front)
  await page.evaluate((DAL) => { const d = window.PlazaDebug(); d.setCamPitch(0); d.setCamYaw(DAL ? window.IslandTerrain.TOWNHALL.ry : 0); }, DAL);
  for (const lx of [0, 4.6, -6.5]) {
    await page.evaluate((x) => { const p = window.IslandTerrain.townhallWorld(x, 9.5); window.PlazaDebug().teleport(p.x, p.z); }, lx);
    // (CI 3차: walked on until stopped, not 1.8 s -- on the slow runner's frames (a frame moves 0.05 s at most) the walk
    // seldom got to the front, so this was seldom tried; drawn faster since this PR it does. Where it stops depends on
    // where along the front's circles it slides: 0.638-0.657 m inside z1 measured (CI 6.6929 three times, run 39724207329;
    // locally 6.702-6.712) -- the old bound 0.65 lay inside that; 0.70 still fails any walk into the hall)
    await page.keyboard.down('KeyW');
    let last = null;
    await expect.poll(async () => { const now = await page.evaluate(() => { const d = window.PlazaDebug(); return window.IslandTerrain.townhallLocal(d.x, d.z); }); const still = last && Math.hypot(now.lx - last.lx, now.lz - last.lz) < 0.002; last = now; return still; }, { timeout: 15000, intervals: [500] }).toBe(true);
    await page.keyboard.up('KeyW');
    const at = await page.evaluate(() => { const d = window.PlazaDebug(); return window.IslandTerrain.townhallLocal(d.x, d.z); });
    expect(at.lz, `${lx}: ${JSON.stringify(at)}`).toBeGreaterThan(DAL ? T.TOWNHALL.body.z1 - 0.7 : Math.abs(at.lx) < 3.3 ? 7.4 : 6.3);
  }
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.42 낚시·도감: SPACE by the water casts (I stay put), the bite shows a 「!」 over the bobber and SPACE pulls the
// server's fish into the bag and the 도감; the bag window's 도감 page shows it among the silhouettes
test('낚시: 물가에서 SPACE로 던지고, 입질 때 당기면 가방·도감에 들어간다', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '낚시꾼');
  const { page } = a;
  expect((await post(request, '/api/test/island/give', a.token, { itemId: 'fishing_rod', qty: 1 })).status).toBe(200); // (사용자 2026-10-18: 낚싯대는 잡화점에서)
  // (the pier's far end: 지금 섬's runs south, 달끝나루 out from the east cape)
  const pierAt = (k, side) => (DAL ? { x: T.PIER.x + T.PIER.ux * k - T.PIER.uz * side, z: T.PIER.z + T.PIER.uz * k + T.PIER.ux * side } : { x: T.PIER.x + side, z: T.PIER.z + k });
  // (234 CI chromium-3: the tourist of a 사진 부탁 stood at the pier's end -- its 「SPACE · 말 걸기」 over the fishing hint, both
  // tries; the spot along the pier furthest from any tourist)
  const tourists = (await (await request.get('/api/test/island/events')).json()).events.filter((e) => e.type === 'photo' && e.npc).map((e) => e.npc);
  const spots = DAL ? [[7, 0], [7, -1.3], [7, 1.3], [9, 0], [9, -1.3], [9, 1.3], [5, -1.3], [3, -1.3]].map(([k, s]) => pierAt(k, s)) : [pierAt(9, 0)];
  const watcher = pierAt(DAL ? 4 : 10, DAL ? 1 : 2.5); // (구경꾼's, below)
  const far = (p) => Math.min(99, ...tourists.map((t) => Math.hypot(t.x - p.x, t.z - p.z)));
  const fishAt = spots.find((p) => far(p) >= 4 && Math.hypot(p.x - watcher.x, p.z - watcher.z) >= 2.5) || spots.reduce((a, p) => (far(p) > far(a) ? p : a));
  await page.evaluate((p) => window.PlazaWarp(p.x, p.z), fishAt);
  const b = await intoPlaza(browser, request, '구경꾼'); // v1.10.89 원격 낚시: someone close by sees it
  await b.page.evaluate((p) => window.PlazaWarp(p.x, p.z), pierAt(DAL ? 4 : 10, DAL ? 1 : 2.5));
  const seen = () => b.page.evaluate(() => window.PlazaDebug().othersActs().find((o) => o.act?.startsWith('fish:'))?.act || null);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().canFish())).toBe(true);
  await page.waitForTimeout(1000); expect(await page.evaluate(() => window.PlazaDebug().near)).not.toBe('fish:spot'); // (206 Q2 5: not in hand, no cast; 1.10.350: and nothing said)
  await require('./skin-support').holdTool(page, 'fishing_rod');
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 낚시', { timeout: 10000 });
  await page.locator('#plazaStage').focus(); await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().fishing()?.phase), { timeout: 10000 }).toMatch(/cast|wait/);
  await expect.poll(seen, { timeout: 10000 }).toMatch(/^fish:(cast|wait)$/);
  const from = await state(page);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(300); await page.keyboard.up('KeyW');
  const still = await state(page); expect(Math.hypot(still.x - from.x, still.z - from.z)).toBeLessThan(0.05); // fishing holds me in place
  // (a long bite on the page, the server's bite just before the pull: one PlazaDebug() call alone took ~2 s on CI, past
  // the server's 2.2 s window)
  // (CI 2차: on a slow runner the cast's own wait can run out before this -- cast again then, until the bite is on)
  await expect.poll(async () => {
    if (!(await page.evaluate(() => window.PlazaDebug().fishing()?.phase))) { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); return 'cast again'; }
    await page.evaluate(() => window.PlazaDebug().fishBiteNow(12)); return page.locator('#plazaHint').textContent();
  }, { timeout: 40000, intervals: [1500] }).toMatch(/^입질! 화살표 \d+개를 순서대로( \(WASD도 돼요\))?$/); // (3회차 4: the arrows pull it in; 1103 10: a PC's W/A/S/D said)
  await expect.poll(seen, { timeout: 5000 }).toBe('fish:reel');
  await page.keyboard.press('Space'); expect(await page.evaluate(() => window.PlazaDebug().fishing()?.phase)).toBe('bite'); // (SPACE no longer pulls)
  // (CI #298: the server's bite last, the arrows pressed right after it -- a page round trip between them took the
  // mackerel's arrow time on a slow runner)
  expect((await post(request, '/api/test/fish/bite', a.token, { species: 'mackerel', slack: 20000 })).data.ok).toBe(true); // (CI #361·#362: the arrows' time runs from their showing -- 4.3 s for a common fish -- and a slow runner's page took ~0.9 s a step to the presses: a test's cast given room; the time itself is island-fishing's unit test)
  const slipped = await pressFishArrows(page, false, true); // (사용자 지시 10/26: a wrong arrow -- all grey again, 「틀렸어요! 처음부터」 -- then the whole row)
  expect(slipped.n).toBeGreaterThanOrEqual(4); expect([slipped.reset, slipped.note]).toEqual([true, true]);
  await expect.poll(seen, { timeout: 8000 }).not.toBe('fish:reel'); // past the reel there (the catch -- a moment's pose a slow page may miss -- or done); the bag below is the server's own catch
  await expect.poll(async () => ((await get(request, '/api/island/bag', a.token)).data.items || []).find((e) => e.itemId === 'fish_mackerel')?.qty || 0, { timeout: 10000 }).toBe(1);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().fishing()), { timeout: 10000 }).toBe(null);
  await expect.poll(seen, { timeout: 8000 }).toBe(null); await b.context.close();
  await page.keyboard.press('KeyI'); await page.locator('#islandDexBtn').click();
  await expect(page.locator('#islandBagCount')).toHaveText(`1/${84 + 5}`); /* v1.10.259 + 16 fish; v1.10.261 + 12 insects; 1.10.378 + 별마루섬's 3 fish and 2 insects */ // v1.10.43: + the 7 photo spots; v1.10.90 + 13 fish; B 47 + 12 insects; v1.10.231 + 13 fish
  await expect(page.locator('.islandDexCell:not(.unfound)')).toHaveText(/고등어/);
  await expectNoScriptError(page);
  await a.context.close();
});

// v1.10.43 기념사진 모드: 「사진」 hides the page around the island and every name tag, holds me in place; 「촬영」 saves a PNG
// and by a photo spot keeps it in the 기념사진 page; Esc leaves
test('기념사진: 사진 모드에서 UI·이름표를 숨기고, 촬영하면 PNG 저장·장소 기록, Esc로 나온다', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '사진가');
  const { page } = a;
  await page.evaluate((p) => window.PlazaWarp(p.x, p.z + 7), PC);
  await page.locator('#islandPhotoTab').click();
  await expect(page.locator('body')).toHaveClass(/photoMode/);
  await expect(page.locator('#photoBar')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().photo().hidden)).toBeGreaterThan(0);
  const from = await state(page);
  await page.locator('#plazaStage').focus(); await page.keyboard.down('KeyW'); await page.waitForTimeout(300); await page.keyboard.up('KeyW');
  const still = await state(page); expect(Math.hypot(still.x - from.x, still.z - from.z)).toBeLessThan(0.05);
  const download = page.waitForEvent('download');
  await page.locator('#photoShootBtn').click();
  expect((await download).suggestedFilename()).toMatch(/^game-island-\d{8}-\d{6}\.png$/);
  await expect(page.locator('.toast')).toContainText(DAL ? '대청마당' : '중앙광장');
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveClass(/photoMode/);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().photo())).toEqual({ on: false, hidden: 0 });
  await page.keyboard.press('KeyI'); await page.locator('#islandPhotoBtn').click();
  await expect(page.locator('#islandBagCount')).toHaveText('1/7');
  await expectNoScriptError(page);
  await a.context.close();
});

test('기념사진: 카운트다운·캡처 대기 취소, 재진입과 접속 종료가 이전 촬영을 저장하지 않는다', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a=await intoPlaza(browser,request,'취소사진');const {page}=a;
  await page.evaluate((p)=>window.PlazaWarp(p.x, p.z + 7), PC);
  let downloads=0;let records=0;
  page.on('download',()=>downloads++);
  page.on('request',r=>{if(r.url().endsWith('/api/island/photo') && r.method()==='POST') records++;});
  for(const close of ['escape','button']) {
    await page.locator('#islandPhotoTab').click();await page.locator('#photoShootBtn').click();
    await expect(page.locator('#photoCount')).toHaveText('3');
    if(close==='escape') await page.keyboard.press('Escape');else await page.locator('#photoCloseBtn').click();
    await expect(page.locator('#photoCount')).toBeHidden();
    await expect.poll(()=>page.evaluate(()=>window.PlazaDebug().photo())).toEqual({on:false,hidden:0});
    await page.waitForTimeout(3200); // the old countdown would have saved after three seconds
    expect(downloads).toBe(0);expect(records).toBe(0);
  }
  await page.evaluate(()=>{
    const canvas=document.querySelector('canvas.plazaCanvas');const original=canvas.toBlob;
    canvas.toBlob=function(callback,type){canvas.toBlob=original;window.releaseCancelledPhoto=()=>callback(new Blob(['cancelled'],{type}));};
  });
  await page.locator('#islandPhotoTab').click();await page.locator('#photoShootBtn').click();
  await expect.poll(()=>page.evaluate(()=>typeof window.releaseCancelledPhoto)).toBe('function');
  await page.keyboard.press('Escape');
  await page.locator('#islandPhotoTab').click();const newDownload=page.waitForEvent('download');
  expect(await page.evaluate(async()=>{
    document.getElementById('photoShootBtn').click();window.releaseCancelledPhoto();await Promise.resolve();
    return !document.getElementById('photoCount').classList.contains('hidden');
  })).toBe(true); // old finally must not release the new countdown/pose; no CDP delay between these actions
  const saved=await newDownload;expect(saved.suggestedFilename()).toMatch(/\.png$/);
  await expect(page.locator('.toast')).toContainText(DAL ? '대청마당' : '중앙광장');
  expect(downloads).toBe(1);expect(records).toBe(1);
  await page.keyboard.press('Escape');
  await page.locator('#islandPhotoTab').click();
  // Photo mode hides the normal header; exercise its real logout handlers while the countdown is pending.
  let releaseLogout;const logoutGate=new Promise(resolve=>{releaseLogout=resolve;});
  await page.route('**/api/logout',async route=>{await logoutGate;await route.continue();});
  await page.evaluate(()=>{document.getElementById('photoShootBtn').click();document.getElementById('logoutBtn').click();document.getElementById('logoutConfirmBtn').click();});
  await page.waitForTimeout(3200);expect(downloads).toBe(1);expect(records).toBe(1);
  releaseLogout();
  await expect(page.locator('#gateView')).toBeVisible();await expect(page.locator('#photoCount')).toBeHidden();
  await expect(page.locator('body')).not.toHaveClass(/photoMode/);
  await page.waitForTimeout(3200);expect(downloads).toBe(1);expect(records).toBe(1);
  await expectNoScriptError(page);await a.context.close();
});

// v1.10.81 기념사진 2버튼 (IDEAS #future-photo-action): 「즉시 촬영」 saves at once and keeps what I am doing (seated here);
// 「포즈 촬영」 waits for it to end (a word, nothing stopped); standing, it is the countdown and PhotoPose as before
test('기념사진 2버튼: 앉은 채 즉시 촬영(자세 유지·카운트다운 없음), 포즈 촬영은 행동 뒤', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '즉시사진'); const { page } = a;
  const seat = await page.evaluate(() => { const d = window.PlazaDebug(); const taken = d.takenSeats(); const note = d.doors['den:note']; return d.seats.find((s) => !taken[s.id] && (!note || Math.hypot(s.x - note.x, s.z - note.z) > 3)); }); /* (CI #570: the 도박장's 「접힌 쪽지」 lies before one bench a day -- that day's first seat took SPACE) */
  await page.evaluate(([x, z, yaw]) => window.PlazaWarp(x + Math.sin(yaw) * 1.2, z + Math.cos(yaw) * 1.2), [seat.x, seat.z, seat.yaw]);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 앉기', { timeout: 10000 });
  await page.locator('#plazaStage').focus(); await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().act().sitting)).toBe(true);
  await page.locator('#islandPhotoTab').click();
  await expect(page.locator('body')).toHaveClass(/photoMode/);
  const download = page.waitForEvent('download');
  await page.locator('#photoNowBtn').click();
  await expect(page.locator('#photoCount')).toBeHidden(); // no countdown
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
  expect(await page.evaluate(() => window.PlazaDebug().act())).toMatchObject({ sitting: true }); // still seated
  await page.locator('#photoShootBtn').click();
  await expect(page.locator('.toast')).toContainText('즉시 촬영');
  await expect(page.locator('#photoCount')).toBeHidden();
  await page.keyboard.press('KeyW'); // the photo mode holds me: still seated
  expect(await page.evaluate(() => window.PlazaDebug().act().sitting)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('body')).not.toHaveClass(/photoMode/);
  await expectNoScriptError(page); await a.context.close();
});

// v1.10.47 공중 관광열차: by a stop's boarding spot SPACE gets on the train standing there (riding on its seat, the other
// screen draws me there too), the hint tells the next stop between stops, and SPACE at the next stop gets off onto its spot
test('관광열차: 정류장에서 타고, 다른 화면에도 열차 위에 보이며, 다음 정류장에서 내린다', async ({ browser, request }) => {
  test.setTimeout(180000);
  const a = await intoPlaza(browser, request, '열차손님', 0, 120000);
  const b = await intoPlaza(browser, request, '열차구경');
  // (either island's timetable: train 1's last stop of a round, S0, and the next, S1 -- 지금 섬 동해안역 then 남서해안역)
  const plan = await a.page.evaluate(() => { const R = window.IslandTrain; const out = []; for (let s = 0; s < R.CYCLE * 2; s += 0.5) { const st = R.timetableAt(1, s * 1000).stop; if (st && (!out.length || out[out.length - 1].st !== st || s - out[out.length - 1].at > 10)) out.push({ at: s, st }); } return { cycle: R.CYCLE, out, names: Object.fromEntries(Object.entries(R.STATIONS).map(([k, v]) => [k, v.name])) }; });
  const k0 = plan.out.filter((x) => x.at < plan.cycle).length - 1; const [A0, A1] = [plan.out[k0], plan.out[k0 + 1]];
  const S0 = A0.st; const S1 = A1.st; const N1 = plan.names[S1]; const round = plan.cycle * 1000;
  const T0 = A0.at - 6; const T1 = A1.at - 6; const MID = A0.at + 6 + (A1.at - A0.at - 6) / 3;
  // Native click honors disabled state. Avoid the multi-frame pointer actionability delay on a software GPU,
  // which can itself consume the entire 4.6s open-door window; the rendered hint is checked before each action.
  const clickDockButton = (button) => button.evaluate(b => b.click());
  // (CI: a slow runner misses the 4.6 s door window between the check and the press -- open it again, press again)
  const inWindow = async (sec, done, press) => expect.poll(async () => {
    if (await done()) return true;
    await shiftTo(sec); await press(); await a.page.waitForTimeout(1500); return done();
  }, { timeout: 90000, intervals: [200] }).toBe(true);
  const riding = () => a.page.evaluate(() => window.PlazaDebug().train().riding?.id ?? null);
  const shiftTo = async (sec) => { const now = Date.now(); const r = await post(request, '/api/test/train-shift', a.token, { ms: Math.ceil(now / round) * round + sec * 1000 - now }); expect(r.status).toBe(200); await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().shift), { timeout: 10000 }).toBe(r.data.trainShift); };
  await shiftTo(T0); // approach the east stop before the open-door window
  const stop = await a.page.evaluate((S0) => window.IslandTrain.stationOf(S0).spot, S0);
  await a.page.evaluate(([x, z]) => window.PlazaWarp(x, z), [stop.x, stop.z]);
  await expect(a.page.locator('#trainMainBtn')).toHaveText('승강장 올라가기', { timeout: 15000 });
  await expect(a.page.locator('#trainMainBtn')).toBeVisible(); await expect(a.page.locator('#plazaHint')).toBeHidden();
  await a.page.locator('#plazaStage').focus(); await a.page.keyboard.press('Space');
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().platform?.station)).toBe(S0);
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().lifting)).toBe(false);
  const beforeWalk = await state(a.page);
  // (CI #389·#391·#392: 300 ms of D was one frame on the runner -- 0.18 m (a frame's step is capped at 50 ms of walking); the key is
  // held until I have moved, a step at the most past it)
  await a.page.locator('#plazaStage').focus(); await a.page.keyboard.down('KeyD');
  try { await expect.poll(async () => { const s = await state(a.page); return Math.hypot(s.x - beforeWalk.x, s.z - beforeWalk.z); }, { timeout: 15000, intervals: [50] }).toBeGreaterThan(.2); } finally { await a.page.keyboard.up('KeyD'); }
  // (CI 3차: the button watched on the page and pressed the moment it says so -- waiting for its text from here and then
  // clicking took the slow runner past the 4.6 s window; the trains keep their own time behind a held one, so the window
  // is waited for, not worked out from the timetable)
  const pressIf = (text) => a.page.locator('#trainMainBtn').evaluate((b, text) => new Promise((done) => { const t0 = performance.now(); const tick = () => { if (b.textContent.includes(text) && !b.hidden && !b.disabled) { b.click(); done(true); } else if (performance.now() - t0 > 15000) done(false); else setTimeout(tick, 50); }; tick(); }), text);
  await inWindow(T0, async () => await riding() === 1, async () => {
    await pressIf('타기 · 관광 열차');
  });
  expect((await a.page.evaluate(() => window.PlazaDebug().train())).y).toBeGreaterThan(2.5); // up on the car's seat over the stream
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().train().othersRiding), { timeout: 15000 }).toBe(1);
  // between stops: the next stop and when, not a key to press
  await shiftTo(MID);
  await expect(a.page.locator('#plazaHint')).toContainText(`다음 정류장 · ${N1}`, { timeout: 15000 });
  await expect(a.page.locator('#plazaHint')).not.toContainText('SPACE');
  await expect(a.page.locator('#plazaHint')).toBeVisible(); await expect(a.page.locator('#trainMainBtn')).toBeHidden();
  await expect(a.page.locator('#trainMainBtn')).toHaveText('');
  // at the southwest stop: off, anywhere inside its walkable platform
  await inWindow(T1, async () => await riding() === null, async () => {
    await pressIf(`내리기 · ${N1}`);
  });
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().lifting)).toBe(false);
  const deck = await a.page.evaluate(() => { const d=window.PlazaDebug(),p=d.train().platform;const q=window.IslandTrain.platformClamp(p.line,p.station,d.x,d.z);return { station:p.station, drift:Math.hypot(q.x-d.x,q.z-d.z),height:q.y,y:d.train().y }; });
  expect(deck.station).toBe(S1);expect(deck.drift).toBeLessThan(.01);expect(deck.y).toBeCloseTo(deck.height,1);
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().train().othersRiding), { timeout: 15000 }).toBe(0);
  await post(request, '/api/test/train-shift', a.token, { ms: 0 });
  await expectNoScriptError(a.page); await expectNoScriptError(b.page);
  await a.context.close(); await b.context.close();
});

// (CI 2차 단축: the menu's ride on its own -- the whole was past three minutes on the CI runner) up at the second stop's
// platform: the menu says when, 타기 only while a train stands there, then off and down again
test('관광열차 메뉴: 승강장에서 시간에 맞춰 타기·내리기·내려가기', async ({ browser, request }) => {
  test.setTimeout(180000);
  const a = await intoPlaza(browser, request, '열차메뉴', 0, 120000);
  // (either island's timetable: train 1's last stop of a round, S0, and the next, S1 -- 지금 섬 동해안역 then 남서해안역)
  const plan = await a.page.evaluate(() => { const R = window.IslandTrain; const out = []; for (let s = 0; s < R.CYCLE * 2; s += 0.5) { const st = R.timetableAt(1, s * 1000).stop; if (st && (!out.length || out[out.length - 1].st !== st || s - out[out.length - 1].at > 10)) out.push({ at: s, st }); } return { cycle: R.CYCLE, out, names: Object.fromEntries(Object.entries(R.STATIONS).map(([k, v]) => [k, v.name])) }; });
  const k0 = plan.out.filter((x) => x.at < plan.cycle).length - 1; const [A0, A1] = [plan.out[k0], plan.out[k0 + 1]];
  const S0 = A0.st; const S1 = A1.st; const N1 = plan.names[S1]; const round = plan.cycle * 1000;
  const T0 = A0.at - 6; const T1 = A1.at - 6; const MID = A0.at + 6 + (A1.at - A0.at - 6) / 3;
  const clickDockButton = (button) => button.evaluate(b => b.click());
  const shiftTo = async (sec) => { const now = Date.now(); const r = await post(request, '/api/test/train-shift', a.token, { ms: Math.ceil(now / round) * round + sec * 1000 - now }); expect(r.status).toBe(200); await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().shift), { timeout: 10000 }).toBe(r.data.trainShift); };
  const stop = await a.page.evaluate((S) => window.IslandTrain.stationOf(S).spot, S1);
  await a.page.evaluate(([x, z]) => window.PlazaWarp(x, z), [stop.x, stop.z]);
  await expect(a.page.locator('#trainMainBtn')).toHaveText('승강장 올라가기', { timeout: 15000 });
  await a.page.locator('#plazaStage').focus(); await a.page.keyboard.press('Space');
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().platform?.station)).toBe(S1);
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().lifting)).toBe(false);
  await shiftTo(T1); // renew the stop window after waiting for the other software-rendered page
  await expect(a.page.locator('#trainMainBtn')).toHaveText('타기 · 관광 열차', { timeout: 15000 });
  await a.page.locator('#trainMenuBtn').click();
  await expect(a.page.getByRole('button', { name: '타기', exact: true })).toBeVisible(); // a PC clock 2 minutes fast: the menu uses the same corrected server clock as the train
  await shiftTo(T1 - 8);
  await expect(a.page.getByRole('button', { name: '타기', exact: true })).toBeDisabled();
  await shiftTo(T1);
  await expect(a.page.getByRole('button', { name: '타기', exact: true })).toBeEnabled({ timeout: 15000 });
  // (CI: a slow runner can miss the 4.6 s door window between the check and the click -- open it again and press again)
  await expect.poll(async () => {
    if (await a.page.evaluate(() => window.PlazaDebug().train().riding?.id) === 1) return 1;
    await shiftTo(T1); const go = a.page.getByRole('button', { name: '타기', exact: true });
    if (!await go.isVisible()) await a.page.locator('#trainMenuBtn').click();
    if (await expect(go).toBeEnabled({ timeout: 15000 }).then(() => true, () => false)) await clickDockButton(go);
    await a.page.waitForTimeout(1500); return a.page.evaluate(() => window.PlazaDebug().train().riding?.id);
  }, { timeout: 60000, intervals: [200] }).toBe(1);
  await shiftTo(T1); await expect(a.page.locator('#trainMainBtn')).toHaveText(`내리기 · ${N1}`, { timeout: 15000 }); const offResponse = a.page.waitForResponse(r => r.url().endsWith('/api/island/train/alight')); await clickDockButton(a.page.locator('#trainMainBtn')); const offResult = await offResponse; expect(await offResult.json()).toMatchObject({ ok: true, stop: S1 });
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().platform?.line)).toBe('tour');
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().lifting)).toBe(false);
  await a.page.locator('#trainMenuBtn').click();
  await a.page.getByRole('button', { name: '내려가기', exact: true }).click();
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().lifting)).toBe(false);
  expect(await a.page.evaluate(() => window.PlazaDebug().train().platform)).toBe(null);
  await post(request, '/api/test/train-shift', a.token, { ms: 0 });
  await expectNoScriptError(a.page);
  await a.context.close();
});

// v1.10.44 앉기·이모트·게임 초대: SPACE by a plaza bench sits (the seat is mine on the server; the other screen draws me
// sitting there), an arrow stands me up; SPACE by another player opens 인사·환호·게임 초대 -- a wave shows on their screen,
// and an invite goes with the room I make
test('앉기·인사·게임 초대: 벤치에 앉고 다른 화면에도 보이며, 인사는 상대 화면에서 재생, 게임 초대가 간다', async ({ browser, request }) => {
  test.setTimeout(180000);
  const a = await intoPlaza(browser, request, '앉는이');
  const b = await intoPlaza(browser, request, '보는이');
  const shopDoor = await a.page.evaluate(() => window.PlazaDebug().doors.accessories);
  const atShop = await post(request, '/api/plaza/state', a.token, { x: shopDoor.x, z: shopDoor.z, yaw: 0, moving: false });
  expect(atShop.status).toBe(200);
  await a.page.evaluate(p => window.PlazaWarp(p.x, p.z), atShop.data);
  // (CI 2차: the hat bought by the API off the island -- with my place on it the server wants the 백화점's 소품 sector, so
  // whether this passed hung on whether the page had reported its place yet; the page puts it back with its next one)
  // (CI 3차: off the island and bought -- again if the page's next place came in between, 409 TOO_FAR, seen locally)
  await expect.poll(async () => { expect((await post(request, '/api/plaza/leave', a.token, {})).status).toBe(200); return (await post(request, '/api/skins/buy', a.token, { skinId: 'avatar_hat_1' })).status; }, { timeout: 15000 }).toBe(200);
  const seat = await a.page.evaluate(() => { const d = window.PlazaDebug(); const taken = d.takenSeats(); const n = d.doors['den:note']; const free = (s) => !(n && Math.hypot(s.x - n.x, s.z - n.z) < 3); /* (478 CI: the day's 접힌 쪽지 on a bench -- its SPACE before the seat's) */ return d.seats.find((s) => !s.room && !taken[s.id] && free(s)); }); // a free plaza bench (another test's sitter may still hold one; the 민원실's seats are far off the island)
  await a.page.evaluate(([x, z, yaw]) => window.PlazaWarp(x + Math.sin(yaw) * 1.2, z + Math.cos(yaw) * 1.2), [seat.x, seat.z, seat.yaw]);
  await expect(a.page.locator('#plazaHint')).toHaveText('SPACE · 앉기', { timeout: 10000 });
  await expect.poll(async () => { // (CI 2차: SPACE when the bench is what it reaches and no motion holds -- again until seated)
    const d = await a.page.evaluate(() => ({ sitting: window.PlazaDebug().act().sitting, near: window.PlazaDebug().near, locked: window.PlazaDebug().actLocked }));
    if (d.sitting) return true; if (d.locked || !(await spaceOn(a.page, 'seat:'))) return false; // (CI 3차: read and pressed at once)
    await a.page.waitForTimeout(800);
    return a.page.evaluate(() => window.PlazaDebug().act().sitting);
  }, { timeout: 30000, intervals: [500] }).toBe(true);
  const aId = await a.page.evaluate(() => window.PlazaDebug().playerId?.() ?? null);
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().othersActs().find((o) => o.act === 'sit')?.seat), { timeout: 15000 }).toBe(seat.id);
  expect(await b.page.evaluate(() => window.PlazaDebug().takenSeats())).toEqual(expect.objectContaining({ [seat.id]: expect.any(String) }));
  // v1.10.45: on the bench's seat, not in it -- lifted on both screens
  await expect.poll(async () => (await a.page.evaluate(() => window.PlazaDebug().act())).lift).toBeCloseTo(0.28, 1); // (CI 2차: settled onto the seat by the sit-down motion)
  expect((await a.page.evaluate(() => window.PlazaDebug().act())).tail).toBe(true); // v1.10.46: a tail tucked while seated
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().othersActs().find((o) => o.act === 'sit')?.lift), { timeout: 10000 }).toBeCloseTo(0.28, 1);
  // Updating the appearance while seated keeps the local pose flag and remote seat claim.
  const equipped = await post(request, '/api/skins/equip', a.token, { skinId: 'avatar_hat_1' });
  expect(equipped.status).toBe(200);
  // The API helper does not run app.js's response handler; forward its actual result through that renderer entry point.
  await a.page.evaluate(avatar => window.PlazaDebug().setAvatar(avatar), equipped.data.avatar);
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().look.hat)).toBe('avatar_hat_1');
  expect(await a.page.evaluate(() => window.PlazaDebug().act())).toMatchObject({ sitting: true, tail: true });
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().othersActs().find(o => o.act === 'sit')?.seat)).toBe(seat.id);
  // (사용자 2026-10-27: Enter to chat while seated -- still seated after the line is sent; a window opened too)
  await a.page.keyboard.press('Enter'); await expect(a.page.locator('#islandChatInput')).toBeFocused();
  await a.page.waitForTimeout(400); expect((await a.page.evaluate(() => window.PlazaDebug().act())).sitting).toBe(true);
  await a.page.keyboard.type('앉아서 한마디'); await a.page.keyboard.press('Enter');
  /* (2a0c2fc9: sent, the box stays open for the next line -- the reply puts the caret back; Enter on it empty closes it. CI #688: the
     check ran while the box was disabled for the send, then the reply took the caret and the W below went into the chat) */
  await expect(a.page.locator('#islandChatInput')).toBeFocused(); await expect(a.page.locator('#islandChatInput')).toHaveValue('');
  await a.page.keyboard.press('Enter'); await expect(a.page.locator('#islandChatInput')).not.toBeFocused(); await a.page.waitForTimeout(400);
  expect((await a.page.evaluate(() => window.PlazaDebug().act())).sitting).toBe(true);
  // an arrow stands me up and frees the seat on both screens
  await a.page.keyboard.down('KeyW'); await a.page.waitForTimeout(300); await a.page.keyboard.up('KeyW');
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().act().sitting)).toBe(false);
  await expect.poll(() => b.page.evaluate(() => Object.keys(window.PlazaDebug().takenSeats()).length), { timeout: 15000 }).toBe(0);
  // beside the other player: 인사 -- (CI 3차, run 39699233302: SPACE reached the 안내 주민 instead, who stands by the spawn
  // where b is; the two meet 8 m or more off her, clear of benches, lamps, buildings and doors)
  const bp = await b.page.evaluate(() => {
    const T = window.IslandTerrain; const d = window.PlazaDebug(); const G = T.VILLAGE.guide; const P = T.plazaProps();
    const gx = G.x - Math.sin(G.yaw) * 1.2; const gz = G.z - Math.cos(G.yaw) * 1.2; const doors = Object.values(d.doors);
    const clear = (x, z) => T.walkable(x, z) && Math.hypot(x - gx, z - gz) > 8 && [...P.benches, ...P.lamps, ...P.seats].every((s) => Math.hypot(s.x - x, s.z - z) > 3.5) // (3회차 13: the gardens' rim seats too -- with the rim's benches and lamps the spot came by one)
      && T.BUILDINGS.every((o) => Math.hypot(o.x - x, o.z - z) > 8) && doors.every((o) => Math.hypot(o.x - x, o.z - z) > 4);
    for (let r = 8; r <= 20; r += 1) for (let k = 0; k < 16; k += 1) { const x = gx + Math.cos((k / 16) * 2 * Math.PI) * r; const z = gz + Math.sin((k / 16) * 2 * Math.PI) * r; if (clear(x, z) && clear(x + 1.3, z)) return { x, z }; }
    return { x: d.x, z: d.z };
  });
  // (CI 2차: an islander walking by comes first for SPACE -- their talk is closed and SPACE pressed again by the player;
  // nor during a motion's hold, when a SPACE goes nowhere)
  // (CI 3차: SPACE read and pressed at once while the player is what it reaches; on failing, what it reached instead)
  let lastNear = null;
  const playerMenu = () => expect.poll(async () => {
    if (await a.page.getByRole('button', { name: '인사', exact: true }).isVisible()) return true;
    if (await a.page.locator('#plazaDialog').isVisible()) { await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(300); }
    const d = await a.page.evaluate(() => { const g = window.PlazaDebug(); return { near: g.near, locked: g.actLocked, x: g.x, z: g.z }; }); lastNear = d;
    if (d.locked) return false;
    if (!d.near?.startsWith('player:')) { await standAt(request, a, bp.x + 1.3, bp.z); return false; }
    if (!(await spaceOn(a.page, 'player:'))) return false;
    await a.page.waitForTimeout(500);
    return a.page.getByRole('button', { name: '인사', exact: true }).isVisible();
  }, { timeout: 45000, intervals: [500] }).toBe(true).catch((error) => { error.message += `\nlast: ${JSON.stringify(lastNear)} b: ${JSON.stringify(bp)}`; throw error; });
  const { standAt } = require('./skin-support');
  await standAt(request, b, bp.x, bp.z); await standAt(request, a, bp.x + 1.3, bp.z); // (CI 2차: the invite is checked on the server's places -- page and server agreeing)
  await playerMenu();
  await a.page.getByRole('button', { name: '인사', exact: true }).click();
  await expect.poll(() => b.page.evaluate(() => window.PlazaDebug().othersActs().some((o) => o.act === 'bow')), { timeout: 15000 }).toBe(true);
  // 게임 초대: the game hall (v1.10.73 its own screen), a game's sheet, a room, and the invite (CI 2차: once the bow is over and the prompt is back -- a SPACE during it went nowhere)
  await playerMenu();
  await a.page.getByRole('button', { name: '게임 초대' }).click();
  await expect(a.page.locator('#gamehallView')).toBeVisible({ timeout: 10000 });
  await a.page.locator('.gameCard[data-game="omok"]').click();
  await a.page.getByRole('button', { name: '방 만들기' }).click();
  await a.page.locator('#gameSheet #createRoomBtn').click();
  await expect(a.page.locator('.toast')).toContainText('초대', { timeout: 15000 });
  await expect.poll(async () => (await get(request, '/api/invitations', b.token)).data.items?.length || 0, { timeout: 15000 }).toBe(1);
  void aId;
  await expectNoScriptError(a.page); await expectNoScriptError(b.page);
  await a.context.close(); await b.context.close();
});


async function appearanceShop(browser, request, label, door, name, outfit = false) {
  const a = await shopper(browser, request, label, 1_000_000);
  if (outfit) await buyAndEquip(request, a, ['avatar_outfit_6']);
  const { page } = a;
  await islandPage(page);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true); // (CI 2차: up to 60 s on the runner)
  const sit = await require('./skin-support').intoMall(page, door); // (v1.10.92: in the 백화점; v1.10.211: face and colour at a 꾸미기 mirror -- sat, its button)
  await sit(); void name;
  await expect(page.locator('#plazaDialog')).toBeVisible();
  return a;
}


test('사진가 이야기: 실제 근접 대화·서버 진행·다음 목적지와 중복 없는 주민',async({browser,request})=>{
  test.setTimeout(90000); // a 3D island page: slower on CI
  const a=await intoPlaza(browser,request,'사진가첫이야기'),{page}=a;
  const PG = T.dalmaru ? T.dalmaru.PLACES.quests.photographer : { x: 12, z: 28 }; await page.evaluate((p)=>window.PlazaWarp(p.x + 0.8, p.z), PG);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 말 걸기');
  await page.locator('#plazaStage').focus();await page.keyboard.press('Space');
  await expect(page.locator('#plazaDialogTitle')).toHaveText('첫 섬 나들이');
  await expect(page.locator('#plazaDialog')).toContainText('메뚜기'); // (3회차 17: 「곤충·물고기 부탁」 -- the insect first)
  await page.locator('#plazaDialog button').filter({hasText:'할게요'}).click();
  await page.locator('#plazaDialog button').filter({hasText:'확인'}).click(); await expect(page.locator('#plazaDialog')).toBeHidden(); // (Q: taken -- the ask again, closed)
  // (CI 흔들림 묶음: the mark comes with the next pose after the server knows the catch -- the test hook puts it in the request's
  // bag at once (questBagNow); the polls get the time the island's pose round takes on a slow machine, not the local 5 s)
  await expect.poll(()=>page.evaluate((pg)=>{const d=window.PlazaDebug();return {mark:d.quests().find(q=>q.id==='questphotomemory')?.mark,position:d.markers.some(m=>Math.abs(m.x-pg.x)<.01&&Math.abs(m.z-pg.z)<.01)};},PG),{timeout:20000}).toEqual({mark:null,position:true});
  expect((await post(request,'/api/test/island/give',a.token,{itemId:'insect_grasshopper',qty:1})).status).toBe(200); // (caught)
  await expect.poll(()=>page.evaluate(()=>window.PlazaDebug().quests().find(q=>q.id==='questphotomemory')?.mark),{timeout:20000}).toBe('ready');
  await page.locator('#plazaStage').focus();await page.keyboard.press('Space');
  await expect(page.locator('#plazaDialog')).toContainText('붕어'); // (then the fish)
  const state=await page.evaluate(()=>{const d=window.PlazaDebug();return {walkers:d.wanderers.filter((w)=>w.n<10).length /* (482 CI, 네온: 13:35~13:50 / 20:35~20:50 the contest tent's 가락 (17) joins the list -- the ten regulars only) */,photoActors:d.quests().filter(q=>['questphotomemory','questphotographer'].includes(q.id)).length};});
  expect(state).toEqual({walkers:10,photoActors:1});
  await expectNoScriptError(page);await a.context.close();
});


test('사진가 기념품: 고정 완료 기록을 별도 사진 탭에서 보고 가방은 비워 둔다',async({browser,request})=>{test.setTimeout(process.env.CI?120000:30000); // (CI: the photo tab's image takes longer on the runner)
  const a=await intoPlaza(browser,request,'첫나들이기록'),{page}=a;
  const Q=require('../../lib/island-quests'),story=Q.STORIES.photomemory;
  const stand=async(p)=>{await page.evaluate(([x,z])=>window.PlazaWarp(x,z),[p.x,p.z]);await post(request,'/api/plaza/state',a.token,{x:p.x,z:p.z,yaw:0});};
  const talk=()=>post(request,'/api/island/event',a.token,{id:'questphotomemory',accept:true}); // (Q: taken with 「할게요!」)
  await stand({x:story.at.x+.8,z:story.at.z});expect((await talk()).status).toBe(200);
  for(const [i,step] of story.steps.entries()) { // (3회차 17: the insect, then the fish, caught and handed over)
    expect((await post(request,'/api/test/island/give',a.token,{itemId:step.item,qty:1})).status).toBe(200);
    expect((await talk()).data.reward).toBe(i===0?3000:19000);
  }
  expect((await get(request,'/api/island/bag',a.token)).data.items).toHaveLength(0);
  await page.locator('#islandBagTab').click();await page.locator('#islandPhotoBtn').click();
  const cell=page.locator('.islandPhotoCell').filter({hasText:'첫 섬 나들이'});
  await expect(cell).toHaveCount(1);await expect(cell.locator('small')).not.toHaveText('');
  await expect(page.locator('#islandBagCount')).toHaveText('0/7'); // v1.10.60: the keepsake shows but the count is of the seven photo spots
  await expect.poll(()=>cell.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
  await expectNoScriptError(page);await a.context.close();
});

// E1 계절 행사 (docs/season-events-design-20261025.md): a festival on -- its stall (its name on the board) and host on
// 대청마당's south side; the host's window (tasks, my stamps), the farm's festival harvest (a stamp), the stall's goods
test('계절 행사: 수확제 기간에 대청마당 가판대·행사 주민, 주민 창(할 일·도장), 밭 수확 도장, 가판대 창', async ({ browser, request, isMobile }) => {
  test.setTimeout(150000);
  test.skip(!DAL, '달마루섬');
  expect((await post(request, '/api/test/festival/clock', null, { at: Date.parse('2026-11-21T12:00:00+09:00') })).status).toBe(200); const admin = await adminToken(request);
  try {
    const a = await intoPlaza(browser, request, isMobile ? '수확제m' : '수확제'); const { page } = a;
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().festival()?.on), { timeout: 20000 }).toBe('harvest-2026');
    expect(await page.evaluate(() => window.PlazaDebug().festival().sign)).toBe('🌾 수확제');
    const P = await page.evaluate(() => window.IslandCalendar.PLACES);
    // the host: the festival's window -- the tasks and my stamps
    // (a new account's guide, or another test's player left standing there, may be nearer: round the host's front until it is the one SPACE is for)
    let turn = 0; const toHost = () => expect.poll(async () => { const a2 = P.host.yaw + [0, 0.5, -0.5, 0.9, -0.9][turn++ % 5]; await page.evaluate(([x, z, a]) => window.PlazaWarp(x + Math.sin(a) * 1.0, z + Math.cos(a) * 1.0), [P.host.x, P.host.z, a2]); await page.waitForTimeout(300); return spaceOn(page, 'fest:host', isMobile); }, { timeout: 20000 }).toBe(true); await toHost();
    const card = page.locator('#festivalCard'); await expect(card).toContainText('수확제'); await expect(card).toContainText('밭 수확'); await expect(card.locator('.festivalStamps')).toHaveText('도장 0개');
    await expect(card).toContainText('섬 대회 참가'); await expect(card).toContainText(/매일 (14:00|6:00~22:00) 섬 대회/); /* (깊은 점검 12-21 #6: an all-day contest's day shows its hours) */ await expect(card).not.toContainText('매주 대회 참가'); /* (381 사용자 결정 14: the daily 섬 대회 in the weekend contests' place) */
    await expect(card.locator('li', { hasText: '요리 대회' }).locator('.festivalBadge').first()).toHaveText('도장 1~3개');
    await card.locator('.festivalTab[data-tab="cook"]').click(); await expect(card.locator('.festivalTheme')).toHaveText('오늘의 주제 · 버섯이 든 요리 (맞으면 +30점)'); /* (381 결정 15: 11-21's theme) */
    await card.locator('.festivalTab[data-tab="tasks"]').click();
    await expect(card.locator('li', { hasText: '밭 수확' }).locator('.festivalTaskHow')).toHaveText('밭에서 SPACE'); await expect(card.locator('li', { hasText: '섬 대회 참가' }).locator('.festivalTaskHow')).not.toContainText('요리 대회');
    await page.locator('#plazaCloseBtn').click();
    // the farm: the festival's harvest, a stamp
    const F = T.FARM; await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [F.x, F.z - 1]);
    const answer = page.waitForResponse((r) => r.url().includes('/api/island/festival/harvest'));
    await expect.poll(() => spaceOn(page, 'fest:harvest', isMobile), { timeout: 15000 }).toBe(true); expect((await answer).status()).toBe(200); /* (#462 local, main too 3 of 3: right after the warp no frame had picked the farm yet) */
    // the stall: its goods, the stamp counted
    await page.evaluate(([x, z, yaw]) => window.PlazaWarp(x - Math.sin(yaw) * 1.6, z - Math.cos(yaw) * 1.6), [P.stall.x, P.stall.z, P.stall.yaw]);
    await expect.poll(() => spaceOn(page, 'fest:stall', isMobile), { timeout: 15000 }).toBe(true);
    await expect(card.locator('.festivalStamps')).toHaveText('도장 1개'); await expect(card.locator('.festivalShop li')).toHaveCount(6);
    /* N4 섬 전체 목표 (the switch on for this, off after): the bar on the tasks tab, my stamp counted; one leftover stamp put in */
    expect((await post(request, '/api/admin/switches', admin, { festGoal: true })).status).toBe(200); await page.locator('#plazaCloseBtn').click(); await toHost();
    const goal = card.locator('.festGoal'); await expect(goal).toContainText('내 몫 1'); await expect(goal.locator('.festGoalSteps span')).toHaveCount(3);
    const given = page.waitForResponse((r) => r.url().includes('/api/island/festival/goal')); await goal.getByRole('button', { name: '넣기' }).click(); expect((await given).status()).toBe(200);
    await expect(card.locator('.festGoal')).toContainText('내 몫 2'); await expect(card.locator('.festivalStamps')).toHaveText('도장 0개');
    await expectNoScriptError(page); await a.context.close();
  } finally { await post(request, '/api/test/festival/clock', null, { at: 0 }); await post(request, '/api/admin/switches', admin, { festGoal: false }); }
});

// v1.10.160 (사용자 「다른 사람이 승강기 탈 때 바로 위로 순간이동해 보여」): someone going up a station's lift is seen riding it
// on another's screen -- their height through the middle for the ride's 1.8 s, the lift's car with them
test('역 승강기: 다른 사람이 타면 내 화면에서도 승강기로 올라가는 모습(순간이동 아님), 칸도 같이', async ({ browser, request }) => {
  test.setTimeout(150000);
  const a = await intoPlaza(browser, request, '승강기손님'); const b = await intoPlaza(browser, request, '승강기구경');
  const S = await a.page.evaluate(() => Object.keys(window.IslandTrain.STATIONS)[0]);
  const at = await a.page.evaluate((S) => ({ spot: window.IslandTrain.stationOf(S).spot, lift: window.IslandTrain.liftOf(S), top: window.IslandTrain.PLATFORMS.find((p) => p.station === S).y }), S);
  await b.page.evaluate(([x, z]) => window.PlazaWarp(x, z), [at.spot.x + 2, at.spot.z + 2]);
  await a.page.evaluate(([x, z]) => window.PlazaWarp(x, z), [at.spot.x, at.spot.z]);
  await expect(a.page.locator('#trainMainBtn')).toHaveText('승강장 올라가기', { timeout: 15000 });
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug()?.myId), { timeout: 30000 }).toBeTruthy(); const aId = await a.page.evaluate(() => window.PlazaDebug().myId);
  await expect.poll(() => b.page.evaluate((id) => window.PlazaDebug().others.some((o) => o.id === id), aId), { timeout: 15000 }).toBe(true);
  // B watches A every 50 ms while A presses
  const watch = b.page.evaluate(([S, id]) => new Promise((done) => { const out = []; const t0 = performance.now(); const tick = () => { const d = window.PlazaDebug(); const o = d.others.find((p) => p.id === id); out.push({ y: o?.y, lifting: o?.lifting, ride: o?.ride, cabin: d.train().cabins[S] }); if (performance.now() - t0 > 6000) done(out); else setTimeout(tick, 50); }; tick(); }), [S, aId]);
  await a.page.locator('#plazaStage').focus(); await a.page.keyboard.press('Space');
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().platform?.station)).toBe(S);
  const seen = await watch; const mid = (y) => y > at.lift.y + 1 && y < at.top - 1;
  expect(seen.some((s) => s.lifting), JSON.stringify(seen.slice(0, 5))).toBe(true);
  // (CI #306, #311, #313: a slow runner drew 0~1 frames in the ride's middle -- the ride itself is read: a jump has none, a
  // ride lasts its 1.8 s and passes the middle heights going up)
  const ride = seen.find((s) => s.ride)?.ride;
  expect(ride?.ms, JSON.stringify(seen.slice(0, 5))).toBeGreaterThanOrEqual(1000);
  expect(ride.ys.every((y, i) => mid(y) && (i === 0 || y > ride.ys[i - 1])), `A의 높이가 중간을 지나감 ${JSON.stringify(ride.ys)}`).toBe(true);
  // (CI #389 chromium-11: the watching page drew no frame in the ride's middle 1.1 s -- the car is set with them each frame they
  // are drawn, so it is checked against the frames drawn: with them at every middle height they were drawn at, and up at the
  // top after the ride when none was)
  // (on a loaded runner the press reached B late and the 6 s watch ended before the ride did -- the end is waited for on B's
  // screen after the watch, not read from the window)
  await expect.poll(() => b.page.evaluate((id) => window.PlazaDebug().others.find((p) => p.id === id)?.y ?? 0, aId), { timeout: 20000 }).toBeGreaterThan(at.top - 0.5); // (up at the end)
  const drawnMid = seen.filter((s) => mid(s.y));
  expect(drawnMid.every((s) => mid(s.cabin)), `칸이 같이 움직임 ${JSON.stringify(drawnMid.map((s) => [s.y, s.cabin]))}`).toBe(true);
  await expect.poll(async () => drawnMid.length > 0 || (await b.page.evaluate((S) => window.PlazaDebug().train().cabins[S], S)) > at.top - 1.5, { timeout: 20000 }).toBe(true); // (칸이 올라감: with them, or up at the top after the ride)
  await expectNoScriptError(a.page); await a.context.close(); await b.context.close();
});
// 7회차 3 (사용자 「구치소를 어느 정도 파고들어갈 수 있어」): walking straight at the 구치소's side walls stops outside its
// floor (assets 67: 9.8 x 7.4 m) -- 0.2 m and more, not between the circles inside it
test('구치소 벽: 옆으로 걸어 들어가도 바닥 사각형 밖에서 멈춤', async ({ browser, request }) => {
  test.setTimeout(120000);
  test.skip(!DAL, '달마루섬');
  const a = await intoPlaza(browser, request, '벽밀기'); const { page } = a;
  const J = await page.evaluate(() => window.IslandTerrain.SPOTS.jail);
  for (const side of [-1, 1]) {
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [J.x + side * 8, J.z + 0.8]);
    await page.evaluate(([x, z]) => window.PlazaDebug().faceTo(x, z), [J.x, J.z + 0.8]);
    await page.locator('#plazaStage').focus(); await page.keyboard.down('KeyW'); await page.waitForTimeout(2500); await page.keyboard.up('KeyW');
    const at = await state(page); expect(Math.abs(at.x - J.x) - 4.9, `${side < 0 ? '서' : '동'}쪽 벽`).toBeGreaterThan(0.2);
  }
  await expectNoScriptError(page); await a.context.close();
});
// 간판 (docs/signboards-design-20261025.md, 사용자 「띄워 놓은 이름을 앞에 간판을 다는 방식으로」): every place with a door has
// its name on a board within 6 m of the door, facing out from the place (read on the way in); each station one by its way
// in -- no floating names (the 구치소: its name on the board over its door, assets 67)
test('간판: 건물마다 문 6 m 안에 이름 간판(밖을 봄), 작은 시설은 간판 없음, 역마다 역 간판', async ({ browser, request }) => {
  test.setTimeout(120000);
  const a = await intoPlaza(browser, request, '간판보기'); const { page } = a;
  const { signs, doors, spots, stations } = await page.evaluate(() => { const d = window.PlazaDebug(); const T = window.IslandTerrain; const R = window.IslandTrain;
    return { signs: d.signboards(), doors: Object.entries(d.doors).filter(([id]) => T.SPOTS[id] && id !== 'jail').map(([id, o]) => ({ id, x: o.x, z: o.z, name: o.name })), spots: T.SPOTS, stations: Object.values(R.STATIONS).map((s) => ({ name: s.name, x: s.entry[0], z: s.entry[1] })) }; });
  const missing = [];
  // (I8-4, 사용자 「간판은 건물에만」: 게시판·안내 지도·기부함·정자·출석대·노점·작명소 책상 have none -- their shape says what they are)
  const SMALL = ['board', 'donation', 'mapboard', 'gazebo', 'npc', 'stall', 'desk'];
  const smallSigned = doors.filter((o) => SMALL.includes(spots[o.id].kind) && signs.some((g) => g.text === o.name && Math.hypot(g.x - o.x, g.z - o.z) < 6)).map((o) => o.id);
  expect(smallSigned).toEqual([]); expect(doors.some((o) => SMALL.includes(spots[o.id].kind))).toBe(true);
  for (const o of doors.filter((d) => !SMALL.includes(spots[d.id].kind))) {
    const s = signs.find((g) => (g.text === o.name || o.name.startsWith(g.text) || ['store', 'townhall'].includes(o.id)) && Math.hypot(g.x - o.x, g.z - o.z) < 6); if (!s) { missing.push(o.id); continue; } // (관공서·백화점: their door says how one goes in)
    const sp = spots[o.id]; const out = [s.x - sp.x, s.z - sp.z]; if (s.fx * out[0] + s.fz * out[1] <= 0) missing.push(`${o.id}(안쪽을 봄)`);
  }
  for (const st of stations) if (!signs.some((g) => g.text === st.name && Math.hypot(g.x - st.x, g.z - st.z) < 4)) missing.push(st.name);
  expect(missing).toEqual([]); expect(doors.length).toBeGreaterThan(8);
  await expectNoScriptError(page); await a.context.close();
});

// 1.10.323 Q1 채석장 (public/plaza/island-quarry.js, assets 129·130): on the ridge, at a rock's mining spot with a 곡괭이 in the bag,
// SPACE (the phone's 상호작용): the pickaxe taken in hand, the swings, a 광석 into the bag; the 「지금 자리」 chip says 채석장
// 1.10.342 4a (98B, review-plan §1-8·§1-14): the crack-light game -- the plan fixed by the test hook, five cracks on the rock's face
// in the picture, each swing a real press at its lit crack (PlazaDebug mineAuto: timed in the page), the rock's main ore
test('채석장: 능선 위 바위 앞에서 곡괭이로 빛나는 금을 맞히면 그 바위의 광석 1개, 지금 자리는 채석장 · 화강암 벽도', async ({ browser, request, isMobile }) => {
  test.setTimeout(180000);
  const a = await intoPlaza(browser, request, isMobile ? '채석장광부m' : '채석장광부'); const { page } = a;
  try {
    const Q = require('../../public/plaza/island-quarry.js'); const Items = require('../../lib/island-items'); const rock = Q.ROCKS[(1 + test.info().retry * 2 + (isMobile ? 1 : 0)) % Q.ROCKS.length]; const s = Q.standOf(rock, 'full', 0); /* (a retry, or the other device, its own full rock) */
    await post(request, '/api/test/island/give', a.token, { itemId: 'pickaxe', qty: 1 });
    await post(request, '/api/test/quarry/plan', a.token, { plan: [{ spot: 0, at: 400 }, { spot: 3, at: 400 }, { spot: 4, at: 400 }], draw: 0.1 }); /* (draw 0.1: its main ore) */
    await page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), [s.x, s.z]);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().placeNow().words), { timeout: 15000 }).toMatch(/^채석장/);
    await page.waitForTimeout(1000); expect(String(await page.evaluate(() => window.PlazaDebug().near))).not.toMatch(/^quarry:/); /* (1.10.350 사용자: the rock only with the pickaxe in hand) */
    await require('./skin-support').holdTool(page, 'pickaxe');
    await expect.poll(() => spaceOn(page, `quarry:${rock.id}:0`, isMobile), { timeout: 20000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug().mine())), { timeout: 15000 }).toBe(true);
    expect(await page.evaluate(() => window.PlazaDebug().mineAuto(true))).toBe(true);
    const game = await page.evaluate(() => window.PlazaDebug().mine()); expect(game.plan.map((p) => p.spot)).toEqual([0, 3, 4]); expect(game.cracks.filter((c) => c.on)).toHaveLength(Q.CRACKS.length); /* (all five in the picture) */
    const name = Items.ITEMS[`ore_${rock.ore}`].name; await expect(page.locator('#toast')).toContainText(`${name} +1`, { timeout: 30000 }); /* (6 s of swings by the clock, then the server's answer -- slow on CI) */
    const bag = (await get(request, '/api/island/bag', a.token)).data; const items = bag.items || bag.bag?.items || [];
    expect(items.filter((e) => e.itemId === `ore_${rock.ore}`).reduce((n, e) => n + e.qty, 0)).toBe(1);
    expect(items.find((e) => e.itemId === 'pickaxe')?.uses).toBe(Q.PICK_USES - 1);
    /* (1.10.355 다듬기: each hit's 쨍! or 완벽!; the result after two -- the third swing not waited for: no game left, the other prompts back) */
    expect(await page.evaluate(() => window.IslandFeel.shown().filter((w) => w.text === '쨍!' || w.text === '완벽!').length)).toBeGreaterThanOrEqual(2);
    await expect.poll(() => page.evaluate(() => document.body.classList.contains('islandMining')), { timeout: 5000 }).toBe(false);
    // 1.10.351 (Codex 341-350 #6): the 화강암 벽 runs the same game (it never started there), its presses timed by the server
    const ws = Q.standOf(Q.WALL, 'full', isMobile ? 2 : 0); await page.waitForTimeout(1500);
    await post(request, '/api/test/quarry/plan', a.token, { plan: [{ spot: 1, at: 400 }, { spot: 2, at: 400 }, { spot: 0, at: 400 }] });
    await page.evaluate(([x, z]) => window.PlazaDebug().teleport(x, z), [ws.x, ws.z]);
    await expect.poll(() => spaceOn(page, `quarry:wall:${isMobile ? 2 : 0}`, isMobile), { timeout: 20000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug().mine())), { timeout: 15000 }).toBe(true);
    expect(await page.evaluate(() => window.PlazaDebug().mineAuto(true))).toBe(true);
    const granite = async () => { const b = (await get(request, '/api/island/bag', a.token)).data; return (b.items || b.bag?.items || []).filter((e) => e.itemId === 'ore_granite').reduce((n, e) => n + e.qty, 0); };
    const g0 = items.filter((e) => e.itemId === 'ore_granite').reduce((n, e) => n + e.qty, 0);
    await expect.poll(granite, { timeout: 30000 }).toBe(g0 + 1);
    await expectNoScriptError(page);
  } finally { await a.context.close(); }
});