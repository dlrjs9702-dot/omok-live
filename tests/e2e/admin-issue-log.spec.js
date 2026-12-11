const { test, expect } = require('@playwright/test');
const { shopper, get, post, expectNoScriptError } = require('./skin-support');

const adminPassword = process.env.PLAYWRIGHT_ADMIN_PASSWORD || 'playwright-test-password';

// 관리자 「문제 기록」 (사용자 2026-10-18, docs/admin-issue-log-20261018.md): from the menu over whatever is on screen, the
// words and a kind with the screen, place, device, frame rate, recent errors and a picture; the 관리자 창's card lists,
// changes state and removes them. Not for other accounts. PC 전용.
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');

test('문제 기록: 관리자 메뉴에서 적으면 화면 정보·사진과 저장, 관리자 창에서 상태 바꾸기·지우기, 다른 계정은 없음', async ({ browser, request }) => {
  test.setTimeout(480000); /* (445: the download's cover waited for before the layout tool's clicks) */
  const guest = await shopper(browser, request, '일반계정', 0, 'male');
  expect((await get(request, '/api/admin/issues', guest.token)).status).toBe(403); expect((await get(request, '/api/admin/storage', guest.token)).status).toBe(403); // (v1.10.256 저장 공간: the administrator's only)
  await guest.page.keyboard.press('Escape'); await expect(guest.page.locator('#gameMenuDialog')).toBeVisible();
  await expect(guest.page.locator('#issueLogBtn')).toBeHidden();
  await guest.context.close();

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const page = await context.newPage();
  await page.goto('/'); await page.locator('#adminPassword').fill(adminPassword);
  const [login] = await Promise.all([page.waitForResponse((r) => r.url().endsWith('/api/admin/login')), page.getByRole('button', { name: '관리자로 입장' }).click()]);
  const admin = (await login.json()).sessionToken;
  await post(request, '/api/avatar/gender', admin, { gender: 'female' }); await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload(); // (the island, its first-visit choice made)
  if (!(await page.locator('#lobbyView').isVisible().catch(() => false))) { await page.locator('#adminPassword').fill(adminPassword).catch(() => {}); await page.getByRole('button', { name: '관리자로 입장' }).click().catch(() => {}); }
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  // written over the island: Ctrl+Enter saves
  await page.keyboard.press('Escape'); await page.locator('#issueLogBtn').click();
  await expect(page.locator('#issueDialog')).toBeVisible(); await expect(page.locator('#issueShot')).toBeVisible();
  await page.locator('#issueText').fill('광장 벤치가 공중에 떠 있음'); await page.locator('#issueKind').selectOption('odd');
  await page.locator('#issueText').press('Control+Enter');
  await expect(page.locator('#issueDialog')).toBeHidden();
  const all = (await get(request, '/api/admin/issues', admin)).data.issues; const mine = all.find((i) => i.text === '광장 벤치가 공중에 떠 있음');
  expect(mine).toMatchObject({ kind: 'odd', status: 'open', hasShot: true, version: expect.stringMatching(/^1\.10\./), ctx: { screen: 'island', island: { space: 'island' }, device: { touch: false }, perf: { px: expect.stringMatching(/^\d+x\d+$/), pixelRatio: expect.any(Number), jsMs: expect.any(Number) } } }); /* (313 ㅁ: the screen's weight) */
  expect(mine.shot).toBeUndefined(); // (저장 정리 2026-10-21: the list has no pictures, each one is fetched on its own)
  const shot = (await get(request, `/api/admin/issues/${mine.id}/shot`, admin)).data.shot;
  expect(shot).toMatch(/^data:image\/jpeg;base64,/); expect(shot.length).toBeLessThanOrEqual(60000);
  expect((await get(request, `/api/admin/issues/${mine.id}/shot`, guest.token)).status).toBe(403);
  // 결정 327 기기 점검 (성능 재기와 하나): only in 대청마당 -- there the five places walked, back where I pressed, no quest counted, one record of kind device
  const track = async () => (await post(request, '/api/test/quest/take', admin, { stories: [] })).data.track;
  const press = async () => { await page.keyboard.press('Escape'); await page.locator('#issueLogBtn').click(); await page.locator('#deviceCheckBtn').click(); };
  await page.evaluate(() => window.PlazaWarp(-100, -20)); await press();
  await expect(page.locator('#toast')).toContainText('대청마당에서 눌러 주세요');
  await page.evaluate(() => window.PlazaWarp(1, -80)); await page.waitForTimeout(1500); const before = await track();
  await press(); await expect(page.locator('#issueDialog')).toBeHidden();
  await expect(page.locator('body')).toHaveClass(/deviceChecking/, { timeout: 10000 });
  await expect.poll(() => page.evaluate(() => Math.hypot(window.PlazaDebug().x - 1, window.PlazaDebug().z + 80)), { timeout: 60000 }).toBeGreaterThan(10); /* (off to the five places) */
  await expect(page.locator('body')).not.toHaveClass(/deviceChecking/, { timeout: 150000 });
  expect(await page.evaluate(() => Math.hypot(window.PlazaDebug().x - 1, window.PlazaDebug().z + 80))).toBeLessThan(1); /* (back where I pressed) */
  await expect.poll(async () => (await get(request, '/api/admin/issues', admin)).data.issues.some((i) => i.kind === 'device'), { timeout: 30000 }).toBe(true);
  const dev = (await get(request, '/api/admin/issues', admin)).data.issues.find((i) => i.kind === 'device');
  expect(dev).toMatchObject({ text: expect.stringMatching(/^기기 점검 · 서서 [\d.]+fps · 걸으며 [\d.]+fps · 떨림 /), hasShot: true, version: expect.stringMatching(/^1\.10\./),
    ctx: { check: { gpu: expect.any(String), webgl2: expect.any(Boolean), cores: expect.any(Number), touch: false, screen: { dpr: expect.any(Number) }, rapier: expect.any(Boolean), quality: expect.any(Number), tierChanges: expect.any(Number), stopped: false } } });
  expect(dev.ctx.check.rows.map((w) => w.place)).toEqual(['plaza', 'stop', 'bridge', 'street', 'forest']);
  for (const w of dev.ctx.check.rows.filter((x) => !x.fail)) { expect(w.stand.fps).toBeGreaterThan(0); expect(w.walk.fps).toBeGreaterThan(0); expect(typeof w.walk.shake).toBe('number'); }
  expect(Array.isArray(dev.ctx.errors)).toBe(true);
  await expect(page.locator('#plazaDialog table.perfTable tbody tr')).toHaveCount(5);
  await page.keyboard.press('Escape'); await expect(page.locator('#plazaDialog')).toBeHidden();
  expect(await track()).toEqual(before); /* (no quest step counted on the way) */
  expect((await post(request, '/api/island/check/start', admin, {})).status).toBe(429); /* (once in 10 minutes) */
  // the card: listed, its state changed, removed
  await page.keyboard.press('Escape'); await page.locator('#adminWindowBtn').click();
  // (v1.10.256) the 저장 공간 line: how full against its 1 GB, the biggest opened below
  await expect(page.locator('#adminStorageLine')).toHaveText(/^\d+(\.\d)?% · [\d.]+ [MG]B \/ 1 GB/, { timeout: 15000 });
  await page.locator('#adminTabs [data-tab="status"]').click(); /* (293: its 현황 tab) */
  await page.locator('#adminStorage summary').click(); await expect(page.locator('#adminStorageTables li').first()).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/pc-admin-storage.png` });
  await page.locator('#adminStorage summary').click();
  await page.locator('#issueCard summary').first().click();
  await page.locator('#issueKindFilter').selectOption('device'); await expect(page.locator('.issueItem')).toHaveCount(1); await expect(page.locator('.issueItem summary')).toContainText('[기기 점검]'); /* (312: the admin's list by kind) */
  await page.locator('#issueKindFilter').selectOption('');
  const row = page.locator('.issueItem', { hasText: '광장 벤치가 공중에 떠 있음' });
  await expect(row).toBeVisible(); await row.locator('summary').click();
  await expect(row.locator('img.issueShot')).toBeVisible();
  await row.locator('select').selectOption('doing');
  await expect.poll(async () => (await get(request, '/api/admin/issues', admin)).data.issues.find((i) => i.id === mine.id)?.status).toBe('doing');
  await page.locator('#issueFilter').selectOption('doing');
  await row.locator('summary').click(); await row.getByLabel('답', { exact: true }).fill('고치는 중이에요'); await row.getByRole('button', { name: '답 저장' }).click(); // (1.10.462 결정 171: one line back)
  await expect.poll(async () => (await get(request, '/api/admin/issues', admin)).data.issues.find((i) => i.id === mine.id)?.reply).toBe('고치는 중이에요');
  page.once('dialog', (d) => d.accept());
  await page.locator('.issueItem', { hasText: '광장 벤치가 공중에 떠 있음' }).locator('summary').click();
  await page.locator('.issueItem', { hasText: '광장 벤치가 공중에 떠 있음' }).getByRole('button', { name: '지우기' }).click();
  await expect.poll(async () => (await get(request, '/api/admin/issues', admin)).data.issues.some((i) => i.id === mine.id)).toBe(false);
  expect((await get(request, `/api/admin/issues/${mine.id}/shot`, admin)).status).toBe(404); // (its picture went with it)
  /* (1.10.431 사용자 「이것도 고친거 아냐?」 · 계정 자세히 사진: every inner part of the admin window on the island's paper -- each tab with its groups
     open, the account's panel (and as a phone's bottom sheet), the point grant: each word against what is really behind it >= 4.5, no navy face, the
     account's close the head's ✕) */
  const paperCheck = (sel) => page.evaluate((sel) => {
    const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const root = document.querySelector(sel); const opaque = (c) => !/rgba\(.*,\s*0\)$/.test(c) && c !== 'transparent';
    const bgOf = (e) => { for (let n = e; n && n !== document; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (opaque(c)) return c; } return 'rgb(255, 255, 255)'; };
    const words = [...root.querySelectorAll('h2,h3,h4,p,label,span,strong,small,b,button,summary,td,th,li,legend')].filter((e) => e.offsetParent && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && !e.closest('.presenceBadge,.badge,input,select,textarea'));
    const low = words.map((e) => ({ t: e.textContent.trim().slice(0, 16), r: +ratio(getComputedStyle(e).color, bgOf(e)).toFixed(2) })).filter((w) => w.r < 4.5);
    const NAVY = ['rgb(15, 23, 42)', 'rgb(17, 24, 39)', 'rgb(30, 41, 59)', 'rgb(51, 65, 85)', 'rgb(17, 26, 46)', 'rgb(11, 19, 36)'];
    const navy = [...root.querySelectorAll('*:not(input[type="checkbox"]):not(input[type="radio"])')].filter( /* (a checkbox the browser draws -- its accent, as island-paper-windows) */(e) => e.offsetParent && NAVY.includes(getComputedStyle(e).backgroundColor)).map((e) => e.id || e.className || e.tagName);
    return { low: low.slice(0, 6), navy: navy.slice(0, 6) };
  }, sel);
  const openAll = () => page.evaluate(() => { for (const d of document.querySelectorAll('#plazaDialog .adminTab:not([hidden]) details, #plazaDialog #adminPresencePanel:not(.tabOff) details')) d.open = true; });
  for (const tabName of ['status', 'accounts', 'island', 'economy']) {
    await page.locator(`#adminTabs [data-tab="${tabName}"]`).click(); await openAll(); await page.waitForTimeout(800);
    expect(await paperCheck('#plazaDialog'), tabName).toEqual({ low: [], navy: [] });
  }
  /* (the 섬 운영 groups fold as the others, and stay as they were left: 섬 환경 shut, opened again after the window is shut and opened) */
  await page.locator('#adminTabs [data-tab="island"]').click();
  for (const id of ['islandEnvBox', 'contestBox', 'opsSwitchBox']) await expect(page.locator(`#${id} > summary`)).toBeVisible();
  await page.locator('#islandEnvBox > summary').click(); await expect(page.locator('#islandEnvBox')).not.toHaveAttribute('open', '');
  await page.locator('#plazaCloseBtn').click(); await page.keyboard.press('Escape'); await page.locator('#adminWindowBtn').click(); await page.locator('#adminTabs [data-tab="island"]').click();
  await expect(page.locator('#islandEnvBox')).not.toHaveAttribute('open', ''); await expect(page.locator('#contestBox')).toHaveAttribute('open', '');
  // 계정 자세히: on the paper, its close the head's ✕ (no 「닫기」 word); as a phone's bottom sheet too
  await page.locator('#adminTabs [data-tab="accounts"]').click(); await page.locator('.accountRow').first().click(); await expect(page.locator('#accountDetail')).toBeVisible();
  const closeMark = () => page.evaluate(() => { const b = document.querySelector('#accountDetail .accountDetailHead > button:last-child'); return b ? [b.textContent.trim(), getComputedStyle(b, '::after').content, getComputedStyle(b).fontSize] : null; });
  expect(await closeMark()).toEqual(['닫기', '"✕"', '0px']); expect(await paperCheck('#accountDetail')).toEqual({ low: [], navy: [] });
  await page.setViewportSize({ width: 700, height: 900 }); await page.waitForTimeout(500);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('accountDetail')).position)).toBe('fixed'); expect(await paperCheck('#accountDetail')).toEqual({ low: [], navy: [] });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#accountDetail button', { hasText: '포인트 지급' }).click(); await expect(page.locator('#pointGrantDialog')).toBeVisible();
  expect(await paperCheck('#pointGrantDialog')).toEqual({ low: [], navy: [] });
  /* (1.10.443 ④ A1 섬 배치, 결정 64: the 섬 운영 tab's 섬 배치 -- a bush by me pressed, carried to a free spot beside it (green), put, saved: the saved set
     holds it, everyone sees it after the next start; the page opens again on what is saved) */
  await page.evaluate(() => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); }); await expect(page.locator('#plazaDialog')).toBeHidden();
  const pick = await page.evaluate(() => { const T = window.IslandTerrain; const me = window.PlazaDebug(); const n = T.nature();
    const near = n.bushes.map((b) => ({ b, d: Math.hypot(b.x - me.x, b.z - me.z) })).filter((o) => o.d < 120).sort((p, q) => p.d - q.d);
    for (const { b } of near) for (const [dx, dz] of [[1.5, 0], [0, 1.5], [-1.5, 0], [0, -1.5], [2.5, 0], [0, 2.5]]) { const x = Math.round((b.x + dx) * 100) / 100; const z = Math.round((b.z + dz) * 100) / 100; if (!T.layoutMisfit('bushes', b, x, z)) return { key: T.layoutKey('bushes', b), from: { x: b.x, z: b.z }, to: { x, z } }; }
    return null; });
  expect(pick).toBeTruthy();
  /* (there in hops under 30 m -- a longer jump is a place change, its loading cover over the screen while the models near it stream in) */
  await page.evaluate(async ({ x, z }) => { const d = window.PlazaDebug(); for (let k = 0; k < 40; k += 1) { const dx = x - d.x; const dz = z + 6 - d.z; const L = Math.hypot(dx, dz); if (L < 0.5) break; const s = Math.min(1, 18 / L); d.teleport(d.x + dx * s, d.z + dz * s); await new Promise((r) => setTimeout(r, 300)); } }, pick.from); await page.waitForTimeout(800);
  await page.keyboard.press('Escape'); await page.locator('#adminWindowBtn').click(); await page.locator('#adminTabs [data-tab="island"]').click(); await page.locator('#layoutBox').evaluate((d) => { d.open = true; }); await page.locator('#layoutEditBtn').click();
  await expect(page.locator('#placeBar')).toBeVisible(); await expect(page.locator('#plazaDialog')).toBeHidden();
  const lay = (x, z) => page.evaluate(([a, b]) => window.LayoutTool.screen(a, b), [x, z]); const st = () => page.evaluate(() => window.LayoutTool.state());
  /* (the camera turned till the bush is on the screen and the ground under its screen point is the bush's) */
  await expect.poll(async () => { for (const yaw of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) { await page.evaluate((y) => window.PlazaDebug().setCamYaw(y), yaw); await page.waitForTimeout(500);
    const s = await lay(pick.from.x, pick.from.z); if (!s || s.x < 40 || s.x > 1240 || s.y < 80 || s.y > 640) continue; const g = await page.evaluate(([a, b]) => window.LayoutTool.ground(a, b), [s.x, s.y]); if (g && Math.hypot(g.lx - pick.from.x, g.lz - pick.from.z) < 0.6) return true; } return false; }, { timeout: 20000 }).toBe(true);
  /* (445 CI chromium-4: the game's file download (game-boot's cover) still running over the island -- 113 s here, a fresh context's whole pack;
     its cover takes the canvas's clicks: gone first) */
  await expect(page.locator('#bootView')).toBeHidden({ timeout: 300000 }); /* (446 CI: past 180 s on a busy runner) */
  /* (the place's loading cover gone first -- a 30 m jump brings it) */
  await expect.poll(async () => { const s = await lay(pick.from.x, pick.from.z); return page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [s.x, s.y]); }, { timeout: 30000 }).toBe('CANVAS');
  await expect.poll(async () => { const s = await lay(pick.from.x, pick.from.z); await page.mouse.click(s.x, s.y); await page.waitForTimeout(300); return (await st()).held?.key; }, { timeout: 15000 }).toBe(pick.key);
  await expect.poll(async () => { const s = await lay(pick.to.x, pick.to.z); await page.mouse.move(s.x, s.y, { steps: 3 }); await page.waitForTimeout(250); const h = (await st()).held; return h && Math.hypot(h.x - pick.to.x, h.z - pick.to.z) < 0.4 && !h.why; }, { timeout: 15000 }).toBe(true);
  await page.locator('#placeBar .placePut').click(); await expect.poll(async () => (await st()).moves.map((m) => m.key)).toEqual([pick.key]);
  await expect(page.locator('#placeBar .layoutList button')).toHaveCount(1);
  const [saved] = await Promise.all([page.waitForResponse((r) => r.url().endsWith('/api/admin/layout') && r.request().method() === 'POST'), page.locator('#placeBar .layoutSave').click()]);
  expect(saved.status()).toBe(200);
  const now = (await get(request, '/api/admin/layout', admin)).data; expect(now.saved.rev).toBe(1); expect(now.saved.moves[0].key).toBe(pick.key); expect(now.applied.rev).toBe(0);
  await expect(page.locator('#placeBar')).toBeHidden(); await expect(page.locator('body')).toContainText('다음 재시작 때 모두에게 보여요');
  await expectNoScriptError(page);
  await context.close();
});
