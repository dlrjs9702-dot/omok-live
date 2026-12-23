const { test, expect } = require('@playwright/test');
const { shopper, post, expectNoScriptError } = require('./skin-support');

// 1.10.390 N3-b 자연 구역 탐방선 (notes docs/n3-plan-20261120.md §4-2, 사용자 결정 37): the one flow -- SPACE by 배 타는 곳's float boards
// (free), the boat holds, crosses under the high 윤슬다리 and lets me off on 별마루섬 부두's float; 별마루섬 then has three, one goes back
// empty and it ends two and two. The crossing four times quicker in the tests (/api/test/boats). Rules: unit island-boat. PC 전용.
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');
test('탐방선: 배 타는 곳에서 타기 → 곧 출발 → 다리 밑으로 건너 → 별마루섬 부두에 내림 → 빈 배 하나 돌아가 2척 / 2척', async ({ browser, request }) => {
  test.setTimeout(240000);
  const a = await shopper(browser, request, '뱃손님', 0, 'female'); const { page, token } = a;
  expect((await post(request, '/api/test/boats', token, { scale: 4 })).status).toBe(200);
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().boats().state?.boats?.length || 0), { timeout: 30000 }).toBe(4);
  const shown = () => page.evaluate(() => window.PlazaDebug().boats());
  // the boats drawn at their berths: two at each dock
  await page.evaluate(() => window.PlazaDebug().teleport(0, 1.5)); await page.waitForTimeout(3500); /* (1.10.395 Codex 7: a leap onto the float counts as there after 3 s) */
  { const s = await shown(); const near = s.shown.filter((b) => b.visible && [-6.5, 2.5].some((bx) => Math.hypot(b.x - bx, b.z - 5.75) < 1)); expect(near.length).toBe(2); } /* (1.10.409 assets 172: the two boarding berths along the wide float) */
  // SPACE on the float: aboard, the hint 「내리기 · 곧 출발」
  await expect.poll(async () => { await page.evaluate(() => window.PlazaDebug().teleport(0, 1.5)); return page.locator('#plazaHint').textContent(); }, { timeout: 15000 }).toContain('타기');
  const walked0 = (await shown()).walkedOn; /* (before SPACE: the walk to the gate is under a second) */
  await page.locator('#plazaStage').focus(); await page.keyboard.press('Space');
  await expect.poll(async () => (await shown()).mine, { timeout: 15000 }).not.toBeNull();
  const mine = (await shown()).mine;
  // crossing: the boat leaves the dock and passes under the bridge; I sit on its seat
  /* (1.10.435 문제 기록 9fc80a32: walked on from the float -- then seated in it; the hat away from the gate, back once off) */
  let under = false; let far = 0; let sailed = 0; let hatOff = 0;
  await expect.poll(async () => { const s = await page.evaluate(() => { const d = window.PlazaDebug(); return { ...d.boats(), me: { x: d.x, z: d.z } }; }); const b = s.shown.find((x) => x.id === mine.id); /* (one look: the boat and me in the same frame) */
    if (s.hatOff) hatOff += 1;
    if (b?.x != null && s.mine && Math.hypot(b.x - 59.35, b.z - 140) < 20) under = true; /* (#650 CI: seen walking or not, within island-boat.js BRIDGE.r -- 12 m was 0.73 s) */ if (b?.x != null && s.mine && !s.walking) { far = Math.max(far, Math.hypot(s.me.x - b.x, s.me.z - b.z)); if (s.state.boats.find((x) => x.id === mine.id)?.phase === 'sail') sailed += 1; }
    return s.mine; }, { timeout: 60000, intervals: [100] }).toBeNull();
  expect((await shown()).walkedOn - walked0, 'walked on through the gate').toBe(1); /* (CI 정리 결정 250 A: the game's own count -- a slow runner looked 3 times) */ expect(hatOff, 'the hat away aboard').toBeGreaterThan(0); expect((await shown()).hatOff, 'the hat back once off').toBe(false);
  expect(sailed, 'seen crossing').toBeGreaterThan(3);
  expect(under, 'under the high bridge').toBe(true); expect(far, 'seated in it').toBeLessThan(2.5);
  // off on 별마루섬 부두 -- 409 결정 75: on its arm, by the unloading berth
  await expect.poll(() => page.evaluate(() => { const d = window.PlazaDebug(); const e = window.IslandBoat.exitOf('byeol', 2); return Math.hypot(d.x - e.x, d.z - e.z) < 3; }), { timeout: 15000 }).toBe(true);
  // quiet: two and two again (the third at 별마루섬 went back empty, and backed into the outer boarding berth there)
  await expect.poll(async () => { const s = (await shown()).state; return ['dal', 'byeol'].map((d) => s.boats.filter((b) => b.at === d && b.phase === 'docked').length).join('/'); }, { timeout: 60000 }).toBe('2/2');
  // 12-22 검토: hidden while it crosses (the page's frames stopped, its poses go on) -- let off on the float, not left standing on the water; frames back, still there
  await expect.poll(async () => { await page.evaluate(() => window.PlazaDebug().teleport(0, 1.5)); return page.locator('#plazaHint').textContent(); }, { timeout: 30000 }).toContain('타기');
  await page.locator('#plazaStage').focus(); await page.keyboard.press('Space');
  await expect.poll(async () => { const s = await shown(); return !s.walking && s.mine && s.state.boats.find((b) => b.id === s.mine.id)?.phase; }, { timeout: 60000, intervals: [100] }).toBe('sail');
  await page.evaluate(() => { const real = window.requestAnimationFrame; const kept = []; window.requestAnimationFrame = (f) => kept.push(f); window.__seen = () => { window.requestAnimationFrame = real; for (const f of kept) real(f); }; });
  await expect.poll(async () => (await shown()).mine, { timeout: 60000 }).toBeNull();
  const stands = () => page.evaluate(() => { const d = window.PlazaDebug(); const e = window.IslandBoat.exitOf('byeol', 2); return { ground: window.IslandTerrain.walkable(d.x, d.z), off: +Math.hypot(d.x - e.x, d.z - e.z).toFixed(1) }; });
  { const s = await stands(); expect(s.ground, JSON.stringify(s)).toBe(true); expect(s.off).toBeLessThan(3); }
  await page.evaluate(() => window.__seen()); await page.waitForTimeout(1500); expect((await stands()).ground).toBe(true);
  await expectNoScriptError(page); await a.context.close();
});
