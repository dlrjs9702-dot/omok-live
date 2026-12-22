const { test, expect } = require('@playwright/test');

const adminPassword = process.env.PLAYWRIGHT_ADMIN_PASSWORD || 'playwright-test-password';

// v1.10.63 아이디·비밀번호 로그인 (IDEAS 2026-10-11): the first screen signs up (the administrator approves) and logs in;
// 내 계정 → 게임 접속 enters the island; an entry-file account without an id sets one before entering. PC 전용.
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');

let n = 0;
const ip = () => `100.74.${process.pid % 250}.${(++n + Math.floor(Math.random() * 200)) % 250 + 1}`;
async function api(request, route, token, body) {
  const options = { headers: { 'X-Forwarded-For': ip(), ...(token ? { 'X-Session-Token': token } : {}) } };
  const res = body === undefined ? await request.get(route, options) : await request.post(route, { ...options, data: body });
  return { status: res.status(), data: await res.json().catch(() => ({})) };
}

test('회원가입 신청 → 승인 대기 안내 → 관리자 승인 → 로그인 → 내 계정 → 게임 접속', async ({ page, request }) => {
  const id = `e2e_${Date.now().toString(36)}`;
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ip() });
  await page.goto('/');
  await expect(page.locator('[data-account-tab="login"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#adminLoginForm')).toBeVisible(); // the small 관리자 line stays

  await page.locator('[data-account-tab="signup"]').click();
  await page.locator('#signupNameInput').fill('테스트');
  await page.locator('#signupIdInput').fill(id);
  await page.locator('#signupPasswordInput').fill('secret123');
  await page.locator('#signupPasswordConfirm').fill('secret123');
  await page.locator('#signupNicknameInput').fill(`가입${Date.now() % 100000}`);
  await page.getByRole('button', { name: '가입 신청' }).click();
  await expect(page.locator('#accountMessage')).toHaveText('아이디 중복 확인을 먼저 해 주세요.');
  await page.locator('#signupCheckBtn').click();
  await expect(page.locator('#accountMessage')).toContainText('사용할 수 있는 아이디');
  await page.getByRole('button', { name: '가입 신청' }).click();
  await expect(page.locator('#accountMessage')).toContainText('관리자 승인 후');
  await expect(page.locator('#accountLoginForm')).toBeVisible();

  await page.locator('#loginIdInput').fill(id);
  await page.locator('#loginPasswordInput').fill('secret123');
  await page.locator('#accountLoginForm').getByRole('button', { name: '로그인' }).click();
  await expect(page.locator('#accountMessage')).toContainText('승인 대기 중');

  const admin = (await api(request, '/api/admin/login', null, { password: adminPassword })).data.sessionToken;
  const signup = (await api(request, '/api/admin/signups', admin)).data.signups.find((s) => s.loginId === id);
  expect((await api(request, `/api/admin/signups/${signup.id}/approve`, admin, {})).status).toBe(200);

  // v1.10.268 아이디 저장 · 자동 로그인: off at first; turned on, kept on this device
  await expect(page.locator('#loginRemember')).not.toBeChecked(); await expect(page.locator('#loginKeep')).not.toBeChecked();
  await page.locator('#loginRemember').check(); await page.locator('#loginKeep').check();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/pc-login-checks.png` });
  await page.locator('#loginPasswordInput').fill('secret123');
  await page.locator('#accountLoginForm').getByRole('button', { name: '로그인' }).click();
  await expect(page.locator('#accountPanel')).toBeVisible();
  await expect(page.locator('#accountSub')).toHaveText(`아이디 ${id}`);
  await page.reload(); // the login stays in this tab
  await expect(page.locator('#accountPanel')).toBeVisible();
  // a new tab (the app opened again): 내 계정 straight away by the kept login -- the island by 「게임 접속」 once
  const tab = await page.context().newPage(); await tab.setExtraHTTPHeaders({ 'X-Forwarded-For': ip() }); await tab.goto('/');
  await expect(tab.locator('#accountPanel')).toBeVisible({ timeout: 15000 }); await expect(tab.locator('#accountSub')).toHaveText(`아이디 ${id}`);
  // 로그아웃: the kept login ends -- the login screen, only the id filled in
  await tab.locator('#accountLogoutBtn').click(); await expect(tab.locator('#accountLoginForm')).toBeVisible();
  await expect(tab.locator('#loginIdInput')).toHaveValue(id); await expect(tab.locator('#loginPasswordInput')).toHaveValue('');
  const third = await page.context().newPage(); await third.setExtraHTTPHeaders({ 'X-Forwarded-For': ip() }); await third.goto('/');
  await expect(third.locator('#accountLoginForm')).toBeVisible(); await expect(third.locator('#loginIdInput')).toHaveValue(id); await expect(third.locator('#accountPanel')).toBeHidden();
  await third.close(); await tab.close();
  await page.getByRole('button', { name: '게임 접속' }).click();
  await expect(page.locator('#lobbyView')).toBeVisible();
  await expect(page.locator('#gateView')).toBeHidden();
});

test('아이디 없는 입장 파일 계정: 아이디·비밀번호 설정 뒤에만 입장', async ({ browser, request }) => {
  const admin = (await api(request, '/api/admin/login', null, { password: adminPassword })).data.sessionToken;
  const issued = (await api(request, '/api/admin/keys', admin, { label: '설정손님' })).data;
  await api(request, '/api/test/account-setup', null, { keyId: issued.key.id });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ip() });
  await page.setContent(issued.html);
  await expect(page.locator('#accountSetupForm')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#lobbyView')).toBeHidden();
  await expect(page.locator('#accountSetupLead')).toContainText('설정손님님');
  const id = `file_${Date.now().toString(36)}`;
  await page.locator('#setupIdInput').fill(id);
  await page.locator('#setupCheckBtn').click();
  await expect(page.locator('#accountMessage')).toContainText('사용할 수 있는 아이디');
  await page.locator('#setupPasswordInput').fill('filepass1');
  await page.locator('#setupPasswordConfirm').fill('filepass2');
  await page.getByRole('button', { name: '설정하고 로그인' }).click();
  await expect(page.locator('#accountMessage')).toHaveText('비밀번호 확인이 일치하지 않습니다.');
  await page.locator('#setupPasswordConfirm').fill('filepass1');
  await page.getByRole('button', { name: '설정하고 로그인' }).click();
  await expect(page.locator('#accountPanel')).toBeVisible(); // v1.10.190: 내 계정 first, the island by 「게임 접속」
  await expect(page.locator('#accountSub')).toHaveText(`아이디 ${id}`);
  await page.getByRole('button', { name: '게임 접속' }).click();
  await expect(page.locator('#lobbyView')).toBeVisible({ timeout: 15000 });
  const keys = (await api(request, '/api/admin/keys', admin)).data.keys;
  expect(keys.find((k) => k.id === issued.key.id).loginId).toBe(id);
  // v1.10.268 입장 파일 없애기: the same file again, now that it has an id -- no login; the first screen says to log in by the id
  const other = await browser.newContext(); const page2 = await other.newPage();
  await page2.setExtraHTTPHeaders({ 'X-Forwarded-For': ip() });
  await page2.setContent(issued.html);
  await expect(page2.locator('#accountLoginForm')).toBeVisible({ timeout: 15000 });
  await expect(page2.locator('#accountMessage')).toHaveText(`입장 파일은 이제 쓰지 않아요. 아이디로 로그인해 주세요(아이디: ${id.slice(0, 3)}***)`);
  await expect(page2.locator('#accountPanel')).toBeHidden(); await expect(page2.locator('#lobbyView')).toBeHidden();  await context.close();
  await other.close();
});

test('한 기기를 여럿이: 로그아웃하면 메신저 서랍이 비고, 다른 사람이 로그인하면 앞사람의 자동 로그인이 남지 않음', async ({ page, request }) => {
  const admin = (await api(request, '/api/admin/login', null, { password: adminPassword })).data.sessionToken; const stamp = Date.now().toString(36); await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ip() });
  for (const [k, id] of ['a', 'b'].entries()) {
    await api(request, '/api/account/signup', null, { realName: id, loginId: `sh${id}_${stamp}`, password: 'secret123', nickname: `같이${id}${(Date.now() + k) % 100000}` });
    const row = (await api(request, '/api/admin/signups', admin)).data.signups.find((s) => s.loginId === `sh${id}_${stamp}`); await api(request, `/api/admin/signups/${row.id}/approve`, admin, {});
    const key = (await api(request, '/api/admin/keys', admin)).data.keys.find((x) => x.loginId === `sh${id}_${stamp}`); await api(request, `/api/admin/keys/${key.id}/messenger`, admin, { allowed: true });
  }
  const kept = () => page.evaluate(() => localStorage.getItem('gc.messengerDevice') || ''); const frame = () => page.locator('#messengerDrawer iframe').evaluate((f) => [f.getAttribute('src'), f.contentWindow.location.href]);
  const login = async (id, keep) => { await page.locator('#loginKeep').setChecked(keep); await page.locator('#loginIdInput').fill(`sh${id}_${stamp}`); await page.locator('#loginPasswordInput').fill('secret123'); await page.locator('#accountLoginForm').getByRole('button', { name: '로그인' }).click(); await expect(page.locator('#accountSub')).toContainText(`sh${id}_${stamp}`); };
  await page.goto('/'); await login('a', true); await expect.poll(kept).not.toBe(''); const first = await kept();
  await page.locator('#accountMessengerBtn').click(); await expect(page.frameLocator('#messengerDrawer iframe').locator('#mApp')).toBeVisible(); await page.frameLocator('#messengerDrawer iframe').locator('#mCloseEmbed').click();
  await page.locator('#accountLogoutBtn').click(); await expect(page.locator('#accountLoginForm')).toBeVisible(); await expect.poll(frame).toEqual([null, 'about:blank']); expect(await kept()).toBe('');
  // left without logging out: someone else logs in here, not kept -- the first one's kept login is gone, on the device and the server; the 서랍 theirs
  await login('a', true); await expect.poll(kept).not.toBe(''); const second = await kept(); expect(second).not.toBe(first);
  await page.evaluate(() => { sessionStorage.removeItem('gc.account'); localStorage.setItem('gc.autoLogin', ''); }); await page.reload(); await expect(page.locator('#accountLoginForm')).toBeVisible(); expect(await kept()).toBe(second);
  await login('b', false); await expect.poll(kept).toBe(''); expect((await request.post('/api/account/device-login', { headers: { 'X-Forwarded-For': ip(), 'X-Messenger-Device': second }, data: {} })).status()).toBe(401);
  await page.locator('#accountMessengerBtn').click(); await expect(page.frameLocator('#messengerDrawer iframe').locator('#mApp')).toBeVisible();
});

test('서버가 다시 켜졌을 때: 지금 들어와 있는 사람이 이 기기에 이어 둔 사람이면 이어지고, 관리자가 들어와 있으면 첫 화면', async ({ browser, request }) => {
  const admin = (await api(request, '/api/admin/login', null, { password: adminPassword })).data.sessionToken; const id = `re_${Date.now().toString(36)}`;
  await api(request, '/api/account/signup', null, { realName: '가', loginId: id, password: 'secret123', nickname: `다시${Date.now() % 100000}` });
  const row = (await api(request, '/api/admin/signups', admin)).data.signups.find((s) => s.loginId === id); await api(request, `/api/admin/signups/${row.id}/approve`, admin, {});
  for (const who of ['same', 'renamed', 'admin']) {
    const context = await browser.newContext(); const page = await context.newPage(); await page.setExtraHTTPHeaders({ 'X-Forwarded-For': ip() });
    let restart; const when = new Promise((r) => { restart = r; }); // (the server going, as its lobby stream says it -- the server itself stays)
    await page.route('**/api/lobby/events', async (route) => { await when; await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'event: restart\ndata: {"at":1}\n\n' }).catch(() => {}); });
    await page.goto('/'); await page.locator('#loginKeep').check(); await page.locator('#loginIdInput').fill(id); await page.locator('#loginPasswordInput').fill('secret123'); await page.locator('#accountLoginForm').getByRole('button', { name: '로그인' }).click();
    await page.getByRole('button', { name: '게임 접속' }).click(); await expect(page.locator('#lobbyView')).toBeVisible();
    if (who === 'renamed') await page.evaluate(() => { document.body.dataset.label = '바꾸기 전 이름'; }); // (작명소: the page's own data-label stays the old name)
    if (who === 'admin') { // 접속 종료 (not 로그아웃), then the administrator on the same page
      await page.evaluate(() => { document.getElementById('logoutBtn').click(); document.getElementById('logoutConfirmBtn').click(); }); await expect(page.locator('#gateView')).toBeVisible();
      await page.locator('#adminLoginForm input').fill(adminPassword); await page.locator('#adminLoginForm button').click(); await expect(page.locator('#lobbyView')).toBeVisible();
    }
    let entered = 0; page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/guest-entry')) entered += 1; }); const loaded = page.waitForEvent('load', { timeout: 30000 });
    restart(); await loaded; if (who === 'admin') { await expect(page.locator('#gateView')).toBeVisible(); await expect(page.locator('#accountPanel')).toBeVisible(); }
    expect(entered > 0, who).toBe(who !== 'admin'); await context.close();
  }
});
