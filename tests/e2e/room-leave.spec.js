const { test, expect } = require('@playwright/test');
const { shopper, post, get } = require('./skin-support');

// 12-22 검토: 「나가기」 pressed with the connection down went nowhere -- the server kept them in the room and their lobby never came back online
test('인터넷이 끊긴 순간 누른 「나가기」도 다시 이어지면 나가진다', async ({ browser, request }) => {
  const { context, page, token } = await shopper(browser, request, '끊김나가기');
  expect((await post(request, '/api/rooms', token, { gameType: 'omok', ai: 'easy' })).status).toBe(201);
  await page.reload(); await expect(page.locator('#roomView')).toBeVisible({ timeout: 30000 });
  await context.setOffline(true);
  await page.locator('#leaveRoomBtn').click(); await expect(page.locator('#lobbyView')).toBeVisible();
  expect((await get(request, '/api/room', token)).data.state).not.toBeNull(); // (the server has not heard)
  await context.setOffline(false);
  await expect.poll(async () => (await get(request, '/api/room', token)).data.state, { timeout: 15000 }).toBeNull();
  await expect(page.locator('#lobbyConnectionBadge')).toHaveText('온라인', { timeout: 15000 });
  await context.close();
});
