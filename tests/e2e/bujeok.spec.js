const { test, expect } = require('@playwright/test');

const adminPassword = process.env.PLAYWRIGHT_ADMIN_PASSWORD || 'playwright-test-password';
const HOME = 'https://bujeok.geonmaru.net/'; const STATE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
let n = 0; const ip = () => `100.83.${process.pid % 250}.${(++n + Math.floor(Math.random() * 200)) % 250 + 1}`;

// 583 부적록 들어가기 (/bujeok): sent here by the sister game (its address answered by the test) -- the island's login, straight back in the same
// window with a ticket; the next time, or on a device kept logged in, without the login; 「부적록으로 돌아가기」 goes back with none. The whole
// form in view on a phone upright and at 740 x 360 (the sister game's app is locked on its side).
test('부적록 들어가기: 섬 로그인 → 입장권을 들고 같은 창에서 돌아감, 다음에는 저절로, 돌아가기', async ({ browser, request }, info) => {
  const api = async (route, body, headers = {}) => { const o = { headers: { 'X-Forwarded-For': ip(), ...headers } }; return (body === undefined ? await request.get(route, o) : await request.post(route, { ...o, data: body })).json(); };
  const admin = { 'X-Session-Token': (await api('/api/admin/login', { password: adminPassword })).sessionToken }; const loginId = `bj${Date.now().toString(36)}${info.project.name.length}`; const nickname = `부적${Date.now() % 100000}`;
  await api('/api/account/signup', { realName: '가나다', loginId, password: 'secret123', nickname }); const row = (await api('/api/admin/signups', undefined, admin)).signups.find((s) => s.loginId === loginId); await api(`/api/admin/signups/${row.id}/approve`, {}, admin);
  const visit = async () => { const context = await browser.newContext({ ...(info.project.use || {}), extraHTTPHeaders: { 'X-Forwarded-For': ip() } }); await context.route(`${HOME}**`, (r) => r.fulfill({ contentType: 'text/html', body: '<h1>부적록</h1>' })); return context; };
  const back = async (page, mark) => { await page.waitForURL((u) => u.href.startsWith(`${HOME}#${mark}=`)); return page.url().split(`#${mark}=`)[1]; };

  const context = await visit(); const page = await context.newPage(); await page.goto(`/bujeok#state=${STATE}`); const all = ['#loginId', '#loginPw', '#enter', '#back'];
  await expect(page.locator('#loginId')).toBeFocused();
  for (const size of [{ width: 740, height: 360 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(size); for (const id of all) { await expect(page.locator(id)).toBeInViewport({ ratio: 1 }); expect((await page.locator(id).boundingBox()).height).toBeGreaterThanOrEqual(44); }
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/bujeok-${size.width}.png` });
  }
  await page.setViewportSize({ width: 740, height: 360 }); await page.locator('#loginId').fill(loginId); await page.locator('#loginPw').fill('wrong-password'); await page.locator('#enter').click();
  await expect(page.locator('#why')).toHaveText('아이디 또는 비밀번호가 올바르지 않습니다.'); for (const id of [...all, '#why']) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/bujeok-wrong.png` });
  await page.locator('#loginPw').fill('secret123'); await page.locator('#enter').click();
  const claims = JSON.parse(Buffer.from((await back(page, 'ticket')).split('.')[1], 'base64url')); expect(claims).toMatchObject({ iss: 'island', aud: 'bujeokrok', name: nickname, state: STATE });
  // again in this window: no login; an address without the game's mark: back with none
  await page.goto(`/bujeok#state=${STATE}`); await back(page, 'ticket'); await page.goto('/bujeok'); expect(await back(page, 'no')).toBe('later');
  await context.close();

  // a device kept logged in (자동 로그인): straight through
  const { deviceToken } = await api('/api/account/login', { loginId, password: 'secret123', keepGame: true, device: 'e2e', deviceKind: 'pc' }); const kept = await visit(); await kept.addInitScript((d) => { try { localStorage.setItem('gc.messengerDevice', d); if (!location.search) localStorage.setItem('gc.autoLogin', '1'); else localStorage.removeItem('gc.autoLogin'); } catch {} }, deviceToken);
  const p2 = await kept.newPage(); await p2.goto(`/bujeok?off=1#state=${STATE}`); await expect(p2.locator('#loginId')).toBeFocused(); /* (자동 로그인 off: asked) */ await p2.goto(`/bujeok#state=${STATE}`); await back(p2, 'ticket'); await kept.close();
  // 「부적록으로 돌아가기」
  const third = await visit(); const p3 = await third.newPage(); await p3.goto(`/bujeok#state=${STATE}`); await p3.locator('#back').click(); expect(await back(p3, 'no')).toBe('cancel'); await third.close();
});

// 기획-229: 「부적록 접속」 on 내 계정, under 「게임 접속」 -- a browser: this window; the installed app (display-mode standalone): a new one. The sister
// game sends them to /bujeok: no login in this tab or on a device kept logged in, once more in a new window without 자동 로그인.
test('「부적록 접속」: 브라우저는 같은 창, 받아 둔 앱은 새 창 — 자동 로그인을 켠 기기는 그대로 이어짐', async ({ browser, request }, info) => {
  const api = async (route, body, headers = {}) => { const o = { headers: { 'X-Forwarded-For': ip(), ...headers } }; return (body === undefined ? await request.get(route, o) : await request.post(route, { ...o, data: body })).json(); };
  const admin = { 'X-Session-Token': (await api('/api/admin/login', { password: adminPassword })).sessionToken }; const loginId = `bl${Date.now().toString(36)}${info.project.name.length}`;
  await api('/api/account/signup', { realName: '가나다', loginId, password: 'secret123', nickname: `접속${Date.now() % 100000}` }); const row = (await api('/api/admin/signups', undefined, admin)).signups.find((s) => s.loginId === loginId); await api(`/api/admin/signups/${row.id}/approve`, {}, admin);
  { // the address not set (as the live server until it is switched on: the page with none): 「게임 접속」 there, no link to the sister game
    const context = await browser.newContext({ ...(info.project.use || {}), extraHTTPHeaders: { 'X-Forwarded-For': ip() } }); const page = await context.newPage();
    await page.route((u) => u.pathname === '/', async (r) => { const got = await r.fetch(); const html = await got.text(); expect(html).toContain(`data-bujeok="${HOME}"`); await r.fulfill({ response: got, body: html.replace(`data-bujeok="${HOME}"`, 'data-bujeok=""') }); });
    await page.goto('/'); await page.locator('#loginIdInput').fill(loginId); await page.locator('#loginPasswordInput').fill('secret123'); await page.locator('#accountLoginForm').getByRole('button', { name: '로그인' }).click();
    await expect(page.locator('#accountPlayBtn')).toBeVisible(); await expect(page.locator('#accountBujeokLink')).toBeHidden(); await context.close();
  }
  for (const [app, keep] of [[false, false], [true, true], [true, false]]) {
    const context = await browser.newContext({ ...(info.project.use || {}), extraHTTPHeaders: { 'X-Forwarded-For': ip() } }); await context.route(`${HOME}**`, (r) => r.fulfill({ contentType: 'text/html', body: '<h1>부적록</h1>' }));
    if (app) await context.addInitScript(() => { const real = window.matchMedia.bind(window); window.matchMedia = (q) => (q === '(display-mode: standalone)' ? Object.assign(new EventTarget(), { matches: true, media: q, addListener() {}, removeListener() {} }) : real(q)); });
    const page = await context.newPage(); await page.goto('/'); const link = page.locator('#accountBujeokLink'); await expect(page.locator('#accountLoginForm')).toBeVisible(); await expect(link).toBeHidden();
    await page.locator('#loginIdInput').fill(loginId); await page.locator('#loginPasswordInput').fill('secret123'); if (keep) await page.locator('#loginKeep').check();
    await page.locator('#accountLoginForm').getByRole('button', { name: '로그인' }).click(); await expect(link).toBeVisible(); await expect(link).toHaveText('부적록 접속');
    const [play, box] = [await page.locator('#accountPlayBtn').boundingBox(), await link.boundingBox()]; expect(box.y).toBeGreaterThan(play.y); expect(box.height).toBeGreaterThanOrEqual(40); expect(box.height).toBeLessThanOrEqual(play.height); expect(Math.abs(box.width - play.width)).toBeLessThan(1);
    if (process.env.SHOT_DIR && !app) { await expect(page.locator('#bootView')).toBeHidden({ timeout: 120000 }); await page.screenshot({ path: `${process.env.SHOT_DIR}/bujeok-link-${info.project.name}.png` }); }
    const opened = app ? context.waitForEvent('page') : null; await link.click(); const there = app ? await opened : page;
    await there.waitForURL(`${HOME}?from=island`); expect(context.pages().length).toBe(app ? 2 : 1); if (app) await expect(page.locator('#accountPanel')).toBeVisible();
    await there.goto(`/bujeok#state=${STATE}`);
    if (app && !keep) await expect(there.locator('#loginId')).toBeFocused(); else await there.waitForURL((u) => u.href.startsWith(`${HOME}#ticket=`));
    await context.close();
  }
});
