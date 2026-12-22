const { test, expect } = require('@playwright/test');
const { post } = require('./skin-support');
const { paperLooks } = require('./island-paper');

// v1.10.62 모바일 아일랜드 (IDEAS 2026-10-11): on a touch-only phone the island opens (no classic lobby), a stick walks,
// the hint near a facility is the button that does what Space does, and the chat tab opens the input. 모바일 전용.
test.skip(({ isMobile }) => !isMobile, '모바일 전용 검증');
test.use({ deviceScaleFactor: 2.75 }); // (287 A ④: the phone run is at 1 -- these touch controls at a real Pixel 5's density)

const adminPassword = process.env.PLAYWRIGHT_ADMIN_PASSWORD || 'playwright-test-password';
const state = (page) => page.evaluate(() => { const d = window.PlazaDebug(); return d && { x: d.x, z: d.z, near: d.near }; });

test('모바일 아일랜드: 조이스틱으로 걷고, 근처 안내를 눌러 시설 창을 열고, 채팅 탭으로 입력한다', async ({ page, request }) => {
  test.setTimeout(90000); // one software-rendered 3D page
  const admin = (await post(request, '/api/admin/login', null, { password: adminPassword })).data.sessionToken;
  const issued = (await post(request, '/api/admin/keys', admin, { label: '모바일섬' })).data;
  await Promise.all([page.waitForURL(/\/guest-entry$/), page.setContent(issued.html)]);
  const token = JSON.parse(await page.evaluate(() => sessionStorage.getItem('gameCenterGuestSession'))).token;
  await post(request, '/api/avatar/gender', token, { gender: 'female' });
  await page.locator('#lobbyView').waitFor({ state: 'visible' });
  await page.evaluate(() => { // the island itself, light: no 3D models (as in plaza.spec)
    localStorage.removeItem('gc.testClassic');
    localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null]))));
    localStorage.setItem('gc.testSlowNote', 'force'); localStorage.setItem('gc.testHint', '1'); // (1.10.322 U1·U4: shown in tests only when asked)
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
  await page.evaluate(() => window.PlazaDebug().halloween.set(false));
  await expect(page.locator('#islandStick')).toBeVisible();
  // (1.10.322 U4) the first days' band: the phone's keys, and 조작법 opens the card with this phone's column first
  await expect(page.locator('#controlsHint')).toContainText('막대 걷기');
  await page.locator('#controlsHint').getByRole('button', { name: '조작법' }).tap();
  await expect(page.locator('.controlsCard .controlsCol h3').first()).toHaveText('폰 (지금 기기)'); expect(await page.evaluate(() => { const d = document.getElementById('plazaDialog'); return d.scrollWidth <= d.clientWidth; })).toBe(true);
  await page.locator('#plazaCloseBtn').tap(); /* (349 A: the window's own 닫기 only) */
  await page.locator('#controlsHint').getByRole('button', { name: '조작 안내 띠 닫기' }).tap(); await expect(page.locator('#controlsHint')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('gc.hintClosed'))).toBe('1');

  // (12-22) the page scrolled by a phone's keyboard stays while something is written, and goes back when the box is left -- or its
  // keyboard shut with the box still picked (Android's back)
  expect(await page.evaluate(async () => {
    const wait = () => new Promise((r) => setTimeout(r, 250)); const out = []; const at = async () => { await wait(); out.push(Math.round(scrollY)); };
    const tall = document.createElement('div'); tall.style.height = '3000px'; const box = document.createElement('input'); box.style.cssText = 'position:fixed;top:0;left:0'; document.body.append(tall, box);
    scrollTo(0, 60); await at(); box.focus({ preventScroll: true }); scrollTo(0, 60); await at(); box.blur(); await at();
    box.focus({ preventScroll: true }); scrollTo(0, 60); await at(); visualViewport.dispatchEvent(new Event('resize')); await at();
    tall.remove(); box.remove(); return out;
  })).toEqual([0, 60, 0, 60, 0]);

  // a thumb on the stick, pushed up: the character walks, and stops when it lets go
  const box = await page.locator('#islandStick').boundingBox();
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const before = await state(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - 50, id: 1 }] });
  await expect.poll(async () => { const s = await state(page); return Math.hypot(s.x - before.x, s.z - before.z); }).toBeGreaterThan(1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const stopped = await state(page);
  await page.waitForTimeout(500);
  const later = await state(page);
  expect(Math.hypot(later.x - stopped.x, later.z - stopped.z)).toBeLessThan(0.3);

  // by the board the hint names it (no key to press) and tapping it opens the board
  const door = await page.evaluate(() => window.PlazaDebug().doors.board);
  await page.evaluate(async (d) => window.PlazaWarp(d.x, d.z + 1.5), door);
  await expect(page.locator('#plazaHint')).toHaveText('게시판');
  await page.locator('#plazaHint').tap();
  await expect(page.locator('#plazaDialogTitle')).toHaveText('게시판');
  expect(await page.evaluate(() => { const d = document.getElementById('plazaDialog'); return d.scrollWidth <= d.clientWidth; })).toBe(true);
  await page.locator('#plazaCloseBtn').tap();

  // two fingers on the island: apart brings the camera in, together takes it out, and the view does not turn meanwhile
  const view = () => page.evaluate(() => { const d = window.PlazaDebug(); return { zoom: d.zoom, yaw: d.camYaw }; });
  const pinch = async (from, to) => {
    const y = 300; const cx2 = page.viewportSize().width / 2; /* (v1.10.267: at 420 a finger came down on the 😊, now over 걷기 -- the island above the controls) */
    const at = (s) => [{ x: cx2 - s, y, id: 1 }, { x: cx2 + s, y, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(from)[0]] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    for (let i = 1; i <= 6; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 6) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const before0 = await view();
  await pinch(40, 110);
  const closer = await view();
  expect(closer.zoom).toBeLessThan(before0.zoom); expect(closer.yaw).toBe(before0.yaw);
  await pinch(110, 40);
  expect((await view()).zoom).toBeGreaterThan(closer.zoom);

  // no Enter on a phone: the chat tab opens the input
  await page.locator('#islandChatTab').tap();
  await expect(page.locator('#islandChatInput')).toBeFocused();

  // no Esc on a phone: the ☰ button opens the menu (v1.10.63)
  await page.locator('#gameMenuBtn').tap();
  await expect(page.locator('#gameMenuDialog')).toBeVisible();
  await expect(page.locator('#logoutBtn')).toBeVisible();
  await page.locator('#gameMenuCloseBtn').tap();
  await expect(page.locator('#gameMenuDialog')).toBeHidden();

  // turned sideways and back: the whole island stays on the screen (no scrolling), the stick and the map on it
  const viewport = page.viewportSize();
  for (const size of [{ width: viewport.height, height: viewport.width }, viewport]) {
    await page.setViewportSize(size);
    await expect.poll(() => page.evaluate(() => {
      const bottom = (id) => document.getElementById(id).getBoundingClientRect().bottom;
      return document.documentElement.scrollHeight <= innerHeight && document.scrollingElement.scrollHeight <= innerHeight && bottom('plazaStage') <= innerHeight && bottom('islandStick') <= innerHeight;
    })).toBe(true);
  }
  // (1.10.322 폰 화면 밀림: a phone's 100vh can be 56 px over the screen -- not here in emulation, so the rules themselves: body as
  // tall as the screen (100dvh), the canvas's drags never the page's)
  expect(await page.evaluate(() => ({ body: Math.round(parseFloat(getComputedStyle(document.body).minHeight)) === innerHeight, touch: getComputedStyle(document.querySelector('.plazaStage canvas.plazaCanvas')).touchAction }))).toEqual({ body: true, touch: 'none' });
  // (1.10.322 U1) the slow-device note (forced here: a test's own speed says nothing) -- 최대한 가볍게 sets 낮음 + 60 % at once, once a device
  await expect(page.locator('#slowNote')).toBeVisible({ timeout: 30000 });
  await page.locator('#slowNote').getByRole('button', { name: '최대한 가볍게' }).tap(); await expect(page.locator('#slowNote')).toHaveCount(0);
  expect(await page.evaluate(() => [localStorage.getItem('gc.quality'), localStorage.getItem('gc.renderScale'), Boolean(localStorage.getItem('gc.slowNote')), window.PlazaDebug().placeNow().words.length > 0])).toEqual(['0', '60', true, true]);
});

// v1.10.67 조이스틱 위치·크기 (사용자 2026-10-12): 메뉴 → 환경설정 → 「조이스틱 위치·크기」, drag the stick, size it, 완료;
// kept after a reload; 기본값 puts it back. Nothing walks while adjusting.
test('모바일 조이스틱: 위치 옮기기·크기 바꾸기, 새로고침 뒤 유지, 기본값으로 되돌리기', async ({ page, request }) => {
  test.setTimeout(90000);
  const admin = (await post(request, '/api/admin/login', null, { password: adminPassword })).data.sessionToken;
  const issued = (await post(request, '/api/admin/keys', admin, { label: '조이스틱조정' })).data;
  await Promise.all([page.waitForURL(/\/guest-entry$/), page.setContent(issued.html)]);
  await post(request, '/api/avatar/gender', JSON.parse(await page.evaluate(() => sessionStorage.getItem('gameCenterGuestSession'))).token, { gender: 'male' });
  await page.locator('#lobbyView').waitFor({ state: 'visible' });
  await page.evaluate(() => {
    localStorage.removeItem('gc.testClassic');
    localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null]))));
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
  const stick = page.locator('#islandStick');
  const start = await stick.boundingBox();
  await page.locator('#gameMenuBtn').click();
  await page.locator('#stickEditBtn').click();
  await expect(page.locator('#stickEditBar')).toBeVisible();

  const before = await page.evaluate(() => { const d = window.PlazaDebug(); return { x: d.x, z: d.z }; });
  const cdp = await page.context().newCDPSession(page);
  const cx = start.x + start.width / 2; const cy = start.y + start.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + 120, y: cy - 150, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const moved = await stick.boundingBox();
  expect(moved.x - start.x).toBeGreaterThan(100);
  expect(start.y - moved.y).toBeGreaterThan(130);
  const after = await page.evaluate(() => { const d = window.PlazaDebug(); return { x: d.x, z: d.z }; });
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.2); // adjusting, not walking

  await page.locator('#stickSizeInput').fill('160');
  await expect.poll(async () => Math.round((await stick.boundingBox()).width)).toBe(160);
  // dragged against the left edge, the whole stick stays on the screen (Codex review)
  const big = await stick.boundingBox();
  const stage = await page.locator('#plazaStage').boundingBox();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: big.x + big.width / 2, y: big.y + big.height / 2, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 2, y: big.y + big.height / 2, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const edge = await stick.boundingBox();
  expect(edge.x).toBeGreaterThanOrEqual(stage.x);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: edge.x + edge.width / 2, y: edge.y + edge.height / 2, id: 3 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: big.x + big.width / 2, y: big.y + big.height / 2, id: 3 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.locator('#stickDoneBtn').click();
  await expect(page.locator('#stickEditBar')).toBeHidden();
  const moved2 = await stick.boundingBox();

  await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
  const kept = await stick.boundingBox();
  expect(Math.round(kept.width)).toBe(160);
  expect(Math.abs(kept.x + kept.width / 2 - (moved2.x + moved2.width / 2))).toBeLessThan(4);

  await page.locator('#gameMenuBtn').click();
  await page.locator('#stickEditBtn').click();
  await page.locator('#stickResetBtn').click();
  await page.locator('#stickDoneBtn').click();
  const reset = await stick.boundingBox();
  expect(Math.round(reset.width)).toBe(Math.round(start.width));
  expect(Math.abs(reset.x - start.x)).toBeLessThan(2);
});

// v1.10.84 조작 배치 (사용자 2026-10-17): the right hand has 상호작용 · 걷기 · 뛰기 by default (the stick on the left); each is
// dragged and sized like the stick (the one touched last takes the slider), kept after a reload, and 기본값 puts all back.
// 걷기 tapped switches 느리게/보통; 뛰기 runs while held.
test('모바일 조작 배치: 오른손 상호작용·걷기·뛰기 기본 배치, 옮기기·크기·유지, 걷기 전환·뛰기 누르는 동안', async ({ page, request }) => {
  test.setTimeout(90000);
  const admin = (await post(request, '/api/admin/login', null, { password: adminPassword })).data.sessionToken;
  const issued = (await post(request, '/api/admin/keys', admin, { label: '조작배치' })).data;
  await Promise.all([page.waitForURL(/\/guest-entry$/), page.setContent(issued.html)]);
  await post(request, '/api/avatar/gender', JSON.parse(await page.evaluate(() => sessionStorage.getItem('gameCenterGuestSession'))).token, { gender: 'male' });
  await page.locator('#lobbyView').waitFor({ state: 'visible' });
  await page.evaluate(() => {
    localStorage.removeItem('gc.testClassic');
    localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null]))));
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
  const W = page.viewportSize().width;
  const box = async (id) => page.locator(id).boundingBox();
  const stick = await box('#islandStick');
  expect(stick.x + stick.width / 2).toBeLessThan(W / 2); // left hand
  for (const id of ['#islandActBtn', '#islandWalkBtn', '#islandRunBtn']) { const b = await box(id); expect(b.x + b.width / 2, id).toBeGreaterThan(W / 2); } // right hand
  // (v1.10.267 총괄, 폴드 사진: 😊 sat on 🚲) no two controls over each other -- a phone, a Fold shut and open, with a bike and
  // without; the open Fold's photo
  const overlaps = () => page.evaluate(() => {
    const els = [...document.querySelectorAll('#islandStick, .islandCtl')].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden'); const r = els.map((e) => [e.id, e.getBoundingClientRect()]); const out = [];
    for (let i = 0; i < r.length; i += 1) for (let j = i + 1; j < r.length; j += 1) { const [a, p] = r[i]; const [b, q] = r[j]; if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) out.push(`${a}×${b}`); }
    return { shown: r.map(([id]) => id), out };
  });
  const size0 = page.viewportSize();
  for (const [w, h] of [[375, 812], [412, 915], [904, 1100]]) {
    await page.setViewportSize({ width: w, height: h });
    { /* (v1.10.281: no 🚲 button -- 😊 where it was) */
      await page.waitForTimeout(150);
      const o = await overlaps(); expect(o.shown, `${w}×${h}`).toEqual(expect.arrayContaining(['islandStick', 'islandActBtn', 'islandEmoteBtn'])); expect(o.out, `${w}×${h}`).toEqual([]);
      if (process.env.SHOT_DIR && w === 904) await page.screenshot({ path: `${process.env.SHOT_DIR}/fold-open-controls.png` });
    }
  }
  await page.setViewportSize(size0);

  // 걷기: a tap switches to 느리게 and back; 뛰기: runs while held
  await page.locator('#islandWalkBtn').tap();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().pace)).toBe('slow');
  await expect(page.locator('#islandWalkBtn')).toHaveText('느리게');
  await page.locator('#islandWalkBtn').tap();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().pace)).toBe('walk');
  const cdp = await page.context().newCDPSession(page);
  const run = await box('#islandRunBtn');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: run.x + run.width / 2, y: run.y + run.height / 2, id: 7 }] });
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().pace)).toBe('run');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().pace)).toBe('walk');

  // 조작 배치: 상호작용 dragged to the left and made bigger
  await page.locator('#gameMenuBtn').click();
  await page.locator('#stickEditBtn').click();
  await expect(page.locator('#stickEditBar')).toBeVisible();
  const act = await box('#islandActBtn');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: act.x + act.width / 2, y: act.y + act.height / 2, id: 8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: act.x + act.width / 2 - 120, y: act.y + act.height / 2 - 100, id: 8 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('#stickEditBar')).toContainText('상호작용');
  await page.locator('#stickSizeInput').fill('110');
  await expect.poll(async () => Math.round((await box('#islandActBtn')).width)).toBe(110);
  const moved = await box('#islandActBtn');
  expect(act.x - moved.x).toBeGreaterThan(80);
  await page.locator('#stickDoneBtn').click();
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
  const kept = await box('#islandActBtn');
  expect(Math.round(kept.width)).toBe(110);
  expect(Math.abs(kept.x + kept.width / 2 - (moved.x + moved.width / 2))).toBeLessThan(4);
  await page.locator('#gameMenuBtn').click();
  await page.locator('#stickEditBtn').click();
  await page.locator('#stickResetBtn').click();
  await page.locator('#stickDoneBtn').click();
  const back = await box('#islandActBtn');
  expect(Math.abs(back.x - act.x)).toBeLessThan(2); expect(Math.round(back.width)).toBe(Math.round(act.width));
});

// F② 채팅 창 옮기기·크기 (gamecenter-notes docs/fish-pad-chat-box-20261026.md): with a finger -- the grip sizes it, the head
// moves it, as it was after a reload, never off the island, 「↺ 기본 자리」 puts it back
test('모바일 채팅 창: 손가락으로 모서리 크기·머리 옮기기, 새로고침 뒤 그대로, 화면 밖 못 나감, 기본 자리', async ({ page, request }) => {
  test.setTimeout(90000);
  const admin = (await post(request, '/api/admin/login', null, { password: adminPassword })).data.sessionToken;
  const issued = (await post(request, '/api/admin/keys', admin, { label: '채팅창손가락' })).data;
  await Promise.all([page.waitForURL(/\/guest-entry$/), page.setContent(issued.html)]);
  await post(request, '/api/avatar/gender', JSON.parse(await page.evaluate(() => sessionStorage.getItem('gameCenterGuestSession'))).token, { gender: 'female' });
  await page.locator('#lobbyView').waitFor({ state: 'visible' });
  await page.evaluate(() => {
    localStorage.removeItem('gc.testClassic');
    localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null]))));
  });
  await page.reload();
  const running = () => expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 60000 }).toBe(true);
  await running();
  const panel = page.locator('#islandChatPanel'); const box = () => panel.boundingBox();
  const open = async () => { await page.locator('#islandChatTab').tap(); await expect(panel).toBeVisible(); };
  const cdp = await page.context().newCDPSession(page);
  const drag = async (sel, dx, dy) => { const r = await page.locator(sel).boundingBox(); const x = r.x + r.width / 2; const y = r.y + r.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 3 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx / 2, y: y + dy / 2, id: 3 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy, id: 3 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const near = (p, q) => ['x', 'y', 'width', 'height'].every((k) => Math.abs(p[k] - q[k]) < 3);
  await open(); const home = await box();
  await drag('#islandChatGrip', -100, -30); // (smaller first: it starts the island's width)
  const sized = await box(); expect([Math.round(home.width - sized.width), Math.round(home.height - sized.height)]).toEqual([100, 30]);
  await drag('#islandChatHead strong', 50, 60);
  const moved = await box(); expect(near(moved, { ...sized, x: sized.x + 50, y: sized.y + 60 }), JSON.stringify([sized, moved])).toBe(true);
  await page.reload(); await running();
  await open(); expect(near(await box(), moved), JSON.stringify([moved, await box()])).toBe(true);
  await drag('#islandChatHead strong', 900, 1500); // (held on the island)
  const stage = await page.locator('#plazaStage').boundingBox(); const corner = await box();
  expect([Math.round(stage.x + stage.width - corner.x - corner.width), Math.round(stage.y + stage.height - corner.y - corner.height)]).toEqual([0, 0]);
  await page.locator('#islandChatHome').tap(); expect(near(await box(), home)).toBe(true);
  // U 섬 화면 종이 (docs/island-hud-paper-20261026.md): the phone's buttons and controls are paper, their text 4.5:1 or better
  const looks = await paperLooks(page, ['gameMenuBtn', 'islandChatTab', 'islandBagTab', 'islandPhotoTab', 'plazaHint', 'islandActBtn', 'islandWalkBtn', 'islandRunBtn', 'islandStick']);
  for (const l of looks) { expect(l.paper, JSON.stringify(l)).toBe(true); if (l.id !== 'islandStick') expect(l.contrast, JSON.stringify(l)).toBeGreaterThanOrEqual(4.5); }
  for (const id of ['#islandActBtn', '#islandWalkBtn', '#islandRunBtn']) { const b = await page.locator(id).boundingBox(); expect(Math.min(b.width, b.height), id).toBeGreaterThanOrEqual(44); }
  { const b1 = await page.locator('#islandBagTab').boundingBox(); const p1 = await page.locator('#islandPhotoTab').boundingBox(); expect(b1.x + b1.width).toBeLessThanOrEqual(p1.x); } // (neighbours apart)
  // (v1.10.263 감정 표현) the 😊 (44 px, clear of the others) opens the 16 as a 4 x 4 grid inside the screen; a tap outside closes it
  { const e = await page.locator('#islandEmoteBtn').boundingBox(); expect(Math.min(e.width, e.height)).toBeGreaterThanOrEqual(44);
    for (const id of ['#islandActBtn', '#islandWalkBtn', '#islandRunBtn']) { const o = await page.locator(id).boundingBox(); expect(o.x >= e.x + e.width || o.x + o.width <= e.x || o.y >= e.y + e.height || o.y + o.height <= e.y, id).toBe(true); }
    await page.locator('#islandEmoteBtn').tap(); await expect(page.locator('#emoteWheel.grid')).toBeVisible(); await expect(page.locator('.emoteCell')).toHaveCount(16);
    const g = await page.locator('#emoteWheel .emoteRing').boundingBox(); const W = page.viewportSize().width; expect(g.x).toBeGreaterThanOrEqual(0); expect(g.x + g.width).toBeLessThanOrEqual(W);
    const cells = await page.locator('.emoteCell').evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.top), r.width >= 44 && r.height >= 44]; })); expect(new Set(cells.map((c) => c[0])).size).toBe(4); expect(cells.every((c) => c[1])).toBe(true);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/phone-emote-grid.png` });
    await page.locator('#emoteWheel').dispatchEvent('pointerdown'); await expect(page.locator('#emoteWheel')).toBeHidden(); } /* (a tap on the backdrop, outside the grid) */
});
