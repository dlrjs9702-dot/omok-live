const { test, expect } = require('@playwright/test');

// 561 A: ?fps at the end of the address shows the frames box (average fps, 1 % low, memory) -- without it, nothing
test('?fps를 붙이면 프레임 상자가 나오고, 없으면 안 나온다', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(1500);
  await expect(page.locator('#fpsBox')).toHaveCount(0);
  await page.goto('/?fps');
  await expect(page.locator('#fpsBox')).toContainText('fps', { timeout: 10000 });
  await expect(page.locator('#fpsBox')).toContainText('메모리');
});
