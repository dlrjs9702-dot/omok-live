const { test, expect } = require('@playwright/test');
const { shopper, get, post, expectNoScriptError } = require('./skin-support');
const T = require('../../public/plaza/island-terrain.js');

// B 47 함께하는 섬 ① 생일 (IDEAS #future-birthday): a birthday set for today puts up the plaza's corner with the name,
// pays its gift once, wears 「생일 주인공」 for the day, and others nearby cheer once a day each; ② 우체통 (#future-mailbox):
// a letter (and a parcel, the gift wrap's rule) to anyone, sent at the 우체통, waiting in their box. PC 전용 (the same
// windows on a phone).
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');

test('생일·우체통: 오늘 생일이면 광장 장식·선물 한 번·칭호, 옆 사람 축하 하루 한 번, 우체통 편지와 소포', async ({ browser, request }) => {
  test.setTimeout(180000);
  { const m = (Date.now() + 9 * 3600000) % 86400000; test.skip(m > 86400000 - 120000 || m < 120000, '461: 서울 자정 앞뒤 2분은 오늘 날짜가 바뀌는 때'); }
  const a = await shopper(browser, request, '생일손님', 100000, 'female');
  const b = await shopper(browser, request, '편지손님', 100000, 'male');
  for (const w of [a, b]) {
    await w.page.evaluate(() => localStorage.removeItem('gc.testClassic')); await w.page.reload();
    await expect.poll(() => w.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
  }
  const today = new Date(Date.now() + 9 * 3600000); const month = today.getUTCMonth() + 1; const day = today.getUTCDate();
  expect((await post(request, '/api/island/birthday', a.token, { month: 13, day: 1 })).status).toBe(400);
  expect((await post(request, '/api/island/birthday', a.token, { month, day })).status).toBe(200);
  const first = (await get(request, '/api/island/birthday', a.token)).data; const again = (await get(request, '/api/island/birthday', a.token)).data;
  expect([first.gift, again.gift, first.mine.month]).toEqual([1000, 0, month]);
  for (const w of [a, b]) await expect.poll(() => w.page.evaluate(() => window.PlazaDebug().together()), { timeout: 45000 }) /* (CI 2차: two island pages on the runner -- each check slow) */.toMatchObject({ birthday: true, names: expect.arrayContaining(['생일손님']), mailbox: true });
  // 축하하기: by her side, once a day
  const at = (w) => w.page.evaluate(() => { const d = window.PlazaDebug(); return { x: d.x, z: d.z }; });
  const stand = (w, x, z) => require('./skin-support').standAt(request, w, x, z); // (until page and server agree)
  const aId = await a.page.evaluate(() => window.PlazaDebug().myId); const spot = await at(a); await stand(b, spot.x - 2, spot.z); // (2 m west: clear of her and of the guide resident east of the spawn, within the cheer's 4 m)
  const cheer = await post(request, '/api/island/birthday/cheer', b.token, { plazaId: aId }); expect(cheer.status).toBe(200);
  expect(cheer.data.count).toBe(1);
  expect((await post(request, '/api/island/birthday/cheer', b.token, { plazaId: aId })).status).toBe(409);
  expect((await get(request, '/api/island/birthday', a.token)).data.mine.cheers).toBe(1);
  // 우체통: not away from it; a letter with a parcel (a wrap used), waiting unread in her box, the thing in her bag
  for (const [itemId, qty] of [['gift_wrap', 1], ['bait', 1]]) expect((await post(request, '/api/test/island/give', b.token, { itemId, qty })).status).toBe(200);
  const letter = (extra = {}) => ({ to: a.id, text: '생일 축하해요!', requestId: crypto.randomUUID(), ...extra });
  expect((await post(request, '/api/island/mail/send', b.token, letter())).status).toBe(409);
  await b.page.bringToFront(); // (a background page sends its old place late)
  const M = T.VILLAGE.mailbox; await stand(b, M.x - Math.sin(M.yaw) * 1.1, M.z - Math.cos(M.yaw) * 1.1);
  const empty = await post(request, '/api/island/mail/send', b.token, letter({ text: '' })); expect(empty.status, JSON.stringify(empty.data)).toBe(400);
  expect((await post(request, '/api/island/mail/send', b.token, letter({ itemId: 'bait' }))).status).toBe(200);
  const box = (await get(request, '/api/island/mail', a.token)).data;
  expect([box.unread, box.letters[0].fromName, box.letters[0].text, box.letters[0].itemName]).toEqual([1, '편지손님', '생일 축하해요!', expect.any(String)]);
  expect((await get(request, '/api/island/bag', a.token)).data.items.some((e) => e.itemId === 'bait')).toBe(true);
  expect((await get(request, '/api/island/bag', b.token)).data.items.some((e) => e.itemId === 'gift_wrap')).toBe(false);
  expect((await post(request, '/api/island/mail/read', a.token, { id: box.letters[0].id })).status).toBe(200);
  expect((await get(request, '/api/island/mail', a.token)).data.unread).toBe(0);
  // her box at the 우체통 (R3 ⑥): his letter 「님」 with 답장, which picks him to write to; an islander I am close to writes
  // too -- the name as it is, 「· 주민」, no 답장
  for (const d of [8, 8]) expect((await post(request, '/api/test/affinity', a.token, { n: 1, delta: d })).status).toBe(200); // 친한 사이
  await a.page.bringToFront(); await stand(a, M.x - Math.sin(M.yaw) * 1.1, M.z - Math.cos(M.yaw) * 1.1);
  await expect.poll(() => require('./skin-support').spaceOn(a.page, 'mailbox'), { timeout: 15000 }).toBe(true);
  const rows = a.page.locator('#plazaDialog .mailLetter');
  const his = rows.filter({ hasText: '편지손님님' }); const theirs = rows.filter({ hasText: '· 주민' });
  await expect(his).toHaveCount(1); await expect(theirs).toHaveCount(1);
  await expect(theirs.locator('strong')).not.toContainText('님 ·'); await expect(theirs.getByRole('button', { name: '답장' })).toBeHidden();
  await his.getByRole('button', { name: '답장' }).click();
  await expect(a.page.locator('#plazaDialog select[aria-label="받는 사람"] option:checked')).toHaveText('편지손님');
  await expect(a.page.locator('#plazaDialog textarea[aria-label="편지 내용"]')).toBeFocused();
  // her window: the letter in the box
  await a.page.evaluate((p) => window.PlazaDebug().teleport(p.x, p.z), T.PLAZA_C || { x: 0, z: 0 });
  for (const w of [a, b]) await expectNoScriptError(w.page);
  await post(request, '/api/island/birthday', a.token, { clear: true });
  for (const w of [a, b]) await w.context.close();
});
