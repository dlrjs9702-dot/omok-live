const { test, expect } = require('@playwright/test');
const { shopper, post, expectNoScriptError, quietContest } = require('./skin-support');
quietContest(test); // (466: no contest toast over the ones waited for)
const T = require('../../public/plaza/island-terrain.js');
const Train = require('../../public/plaza/island-train.js');
test.skip(({ isMobile }) => isMobile, 'PC 실행이 같은 확인을 함 (v1.10.269 시험 정리: docs/test-audit-20261107.md)');

// v1.10.233 (문제 기록 11-03, 총괄): 철이's 2단계 「초승역 다음 열차 세기」 -- its place was the station lift's door, whose
// prompt (2.6 m) always took the 이름판's (2.4 m): the step could never be done. Now 3.6 m off it: by the 이름판 its prompt,
// the minutes written and the step done; at the lift's door the lift's prompt as before. PC and phone; SHOT_DIR a photo.
test('철이 2단계: 초승역 이름판 앞에서 「다음 열차 세기」가 뜨고 답을 붙이면 통과, 승강기 안내는 그대로', async ({ browser, request, isMobile }) => {
  test.setTimeout(240000);
  test.skip(!T.dalmaru, '달마루섬');
  const who = await shopper(browser, request, isMobile ? '시간표m' : '시간표', 0, 'male'); const { page } = who;
  await page.evaluate((real) => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); if (real) localStorage.setItem('gc.testRealView', '1'); else localStorage.setItem('gc.testIslandAssets', JSON.stringify(Object.fromEntries(Object.keys(window.IslandAssets.REGISTRY).map((id) => [id, null])))); }, Boolean(process.env.SHOT_DIR));
  const took = await post(request, '/api/test/quest/take', who.token, { stories: ['stationmaster'], visit: true, open: true }); expect(took.status).toBe(200); // (철이 is not in the tests' week: opened for this test; before the island loads, its 부탁 drawn from the start)
  try {
  expect(took.data.track.some((t) => t.story === 'stationmaster')).toBe(true);
  await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
  const spot = T.dalmaru.PLACES.quests.station; const entry = Train.STATIONS.W.entry;
  expect(Math.hypot(spot.x - entry[0], spot.z - entry[1])).toBeGreaterThan(3.2);
  const hintAt = async (x, z, text) => expect.poll(async () => { await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [x, z]); await page.waitForTimeout(1200); return page.locator('#plazaHint').textContent(); }, { timeout: 60000, intervals: [1000] }).toContain(text);
  await hintAt(spot.x, spot.z, '역 이름판 · 다음 열차 세기');
  if (process.env.SHOT_DIR) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOT_DIR}/${isMobile ? 'phone' : 'pc'}-station-board.png` }); }
  if (isMobile) await page.locator('#plazaHint').tap(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); }
  const input = page.locator('input.visitMinutes'); await expect(input).toBeVisible({ timeout: 10000 });
  // (문제 기록 1103 8) read on the board under the name: 「다음 열차 · ○○선 N분 뒤」 (or 곧 도착)
  const board = await page.evaluate(() => window.PlazaDebug().trainBoards().find((b) => b.id === 'W')?.text); expect(board).toMatch(/^다음 열차 · .+ (\d+분 뒤|곧 도착)$/);
  const minutes = Number(board.match(/(\d+)분 뒤$/)?.[1] || 0);
  await input.fill(String(minutes)); await page.locator('.visitChoices button', { hasText: '붙이기' }).click();
  await expect(page.locator('#toast')).toContainText('시간표가 잘 붙었어요', { timeout: 10000 });
  // the lift's prompt at its door, as before
  await hintAt(entry[0], entry[1], '승강기');
  // 1.10.481 캡틴 방패 5단계: the three targets before the station while the step is on; 「방패 던지기」 there at night (the tests' night);
  // a throw off a wall that touches a target counts it, one straight at it never -- three -> the step ready. Each target is reachable
  // off a wall from somewhere in the trial's ring (the sweep finds a stand and a way)
  expect((await post(request, '/api/test/quest/take', who.token, { stories: ['cap_shield'], step: 4 })).status).toBe(200);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().shieldInfo().marks), { timeout: 20000 }).toBeGreaterThan(0);
  await page.evaluate(() => window.PlazaDebug().shieldNight(true));
  const trial = await page.evaluate(() => window.PlazaDebug().shieldInfo().trial);
  await hintAt(trial.spot.x + 3, trial.spot.z - 3, '방패 던지기');
  await hintAt(entry[0], entry[1], '승강기'); /* (review.mjs #635: the throw only when nothing else is in reach -- the lift's door still its own) */
  const aims = await page.evaluate((T) => { const d = window.PlazaDebug(); const out = {};
    for (const t of T.targets) for (let ring = 4; ring <= 16 && !out[t.id]; ring += 4) for (let a = 0; a < 16 && !out[t.id]; a += 1) { const x = T.spot.x + Math.sin(a * Math.PI / 8) * ring; const z = T.spot.z + Math.cos(a * Math.PI / 8) * ring;
      for (let k = 0; k < 72; k += 1) { const p = d.throwPath('shield', k * Math.PI / 36, x, z); if (p.path.length > 2 && window.ThrowHit.hits(p.path.slice(1), [t], 'shield').length && !window.ThrowHit.hits(p.path.slice(0, 2), [t], 'shield').length) { out[t.id] = { x, z, path: p.path }; break; } } }
    return out; }, trial);
  expect(Object.keys(aims).sort(), JSON.stringify(Object.keys(aims))).toEqual(trial.targets.map((t) => t.id).sort());
  const straight = trial.targets[0]; await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [trial.spot.x, trial.spot.z]); await page.waitForTimeout(800); /* (the page's own next place: here too) */
  const st0 = await post(request, '/api/plaza/state', who.token, { x: trial.spot.x, z: trial.spot.z, yaw: 0, moving: false });
  const flat = await post(request, '/api/island/quest/throw', who.token, { story: 'cap_shield', path: [{ x: st0.data.x, z: st0.data.z }, { x: straight.x, z: straight.z }], testNight: true });
  expect(flat.status, JSON.stringify(flat.data)).toBe(200); expect(flat.data.hit).toEqual([]);
  let last = null;
  for (const [id, aim] of Object.entries(aims)) {
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [aim.x, aim.z]); await page.waitForTimeout(800);
    await expect.poll(async () => (await post(request, '/api/plaza/state', who.token, { x: aim.x, z: aim.z, yaw: 0, moving: false })).status).toBe(200);
    last = await post(request, '/api/island/quest/throw', who.token, { story: 'cap_shield', path: aim.path.map((q) => ({ x: q.x, z: q.z })), testNight: true });
    expect(last.status, JSON.stringify(last.data)).toBe(200); expect(last.data.hit).toContain(id);
  }
  expect(last.data.done).toBe(true); expect(last.data.track.find((t) => t.story === 'cap_shield').ready).toBe(true);
  await expectNoScriptError(page);
  } finally { await post(request, '/api/test/quest/take', who.token, { stories: ['stationmaster'], open: false }); await who.context.close(); } /* (cap_shield: a fixed story -- this account's own) */
});
