const { test, expect } = require('@playwright/test');
const { shopper, post, get, adminToken, expectNoScriptError, quietContest } = require('./skin-support');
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
  // 1.10.481 캡틴 방패 5단계: the three targets before the station while the step is on; 「방패 던지기」 there (293 A: any time);
  // a throw off a wall that touches a target counts it, one straight at it never -- three -> the step ready. Each target is reachable
  // off a wall from somewhere in the trial's ring (the sweep finds a stand and a way)
  expect((await post(request, '/api/test/quest/take', who.token, { stories: ['cap_shield'], step: 4 })).status).toBe(200);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().shieldInfo().marks), { timeout: 20000 }).toBeGreaterThan(0);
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
  const flat = await post(request, '/api/island/quest/throw', who.token, { story: 'cap_shield', path: [{ x: st0.data.x, z: st0.data.z }, { x: straight.x, z: straight.z }] });
  expect(flat.status, JSON.stringify(flat.data)).toBe(200); expect(flat.data.hit).toEqual([]);
  let last = null;
  for (const [id, aim] of Object.entries(aims)) {
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [aim.x, aim.z]); await page.waitForTimeout(800);
    await expect.poll(async () => (await post(request, '/api/plaza/state', who.token, { x: aim.x, z: aim.z, yaw: 0, moving: false })).status).toBe(200);
    last = await post(request, '/api/island/quest/throw', who.token, { story: 'cap_shield', path: aim.path.map((q) => ({ x: q.x, z: q.z })) });
    expect(last.status, JSON.stringify(last.data)).toBe(200); expect(last.data.hit).toContain(id);
  }
  expect(last.data.done).toBe(true); expect(last.data.track.find((t) => t.story === 'cap_shield').ready).toBe(true);
  await expectNoScriptError(page);
  } finally { await post(request, '/api/test/quest/take', who.token, { stories: ['stationmaster'], open: false }); await who.context.close(); } /* (cap_shield: a fixed story -- this account's own) */
});

// 293 (총괄 12-10): 캡틴 방패 이야기 by talk -- 시장 마루 at the 관공서 gate (the roster on before the page, as live): 📜 부탁 ->
// (396: offered only as that hero -- not wearing it, only a line 「캡틴 아메리카로 변신하고 오면」, no 할게요) taken worn. Before: 'questcap_shield' was refused 400 by the event's id check
test('방패 이야기: 시장 마루에게 말 걸어 받기 — 변신 안 했으면 한 줄만, 변신하면 받음', async ({ browser, request }) => {
  test.setTimeout(240000);
  test.skip(!T.dalmaru, '달마루섬');
  expect((await request.post('/api/test/roster', { data: { on: true } })).ok()).toBe(true);
  try {
    const g = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4);
    const run = async (label, tf) => { /* (one without the transformation, one that bought it before the island -- a buy on the island is at the 의상실 only) */
      const who = await shopper(browser, request, label, tf ? 50000000 : 0, 'male'); const { page } = who;
      if (tf) { const b = await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_captainamerica' }); expect(b.status, JSON.stringify(b.data)).toBe(200); expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_captainamerica' })).status).toBe(200); }
      await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); });
      await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
      await expect.poll(async () => { if (await page.locator('button[data-topic="quest"]:visible').count()) return 1; /* (the talk left open between tries: a warp ends it) */
        const talkTo = page.locator('button:visible', { hasText: '이야기해요' }).first(); if (await talkTo.isVisible().catch(() => false)) { await talkTo.click(); await expect(page.locator('button[data-topic="quest"]:visible').first()).toBeVisible({ timeout: 15000 }); return 1; } /* (its line typed first, then the choices) */
        await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [g.x, g.z]); await page.waitForTimeout(1200); await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); return 0; }, { timeout: 60000, intervals: [1500] }).toBeGreaterThan(0);
      await page.locator('button[data-topic="quest"]:visible').first().click(); const yes = page.locator('button:visible', { hasText: '할게요' }).first();
      if (tf) { await expect(yes).toBeVisible({ timeout: 10000 }); await yes.click(); await expect.poll(async () => ((await post(request, '/api/test/quest/take', who.token, { stories: [] })).data.track || []).some((t) => t.story === 'cap_shield'), { timeout: 15000 }).toBe(true); }
      else { await expect(page.getByText('캡틴 아메리카로 변신하고 오면 부탁할게요').first()).toBeVisible({ timeout: 10000 }); await expect(yes).toHaveCount(0); }
      await expectNoScriptError(page); await who.context.close();
    };
    await run('방패없음', false); await run('방패있음', true);
  } finally { await request.post('/api/test/roster', { data: { on: false } }).catch(() => {}); }
});

// 변신 1차 PR2 배트맨 배트모빌 (결정 304 · 305, 310 A 꺼진 채): 꺼짐이면 안 받음 → 켜고 마루에게 받기(방패 · 시나모롤 다음에요) → 흑요석 · 석탄
// 주고 → (대어 건너뜀) → 별마루섬 깊은 곳 검은 깃털 줍고 다리 문 밖 → (밤 구치소 건너뜀) → 대청마당에서 배트모빌 타고 🏁 출발, 기차역 ·
// 채석장 찍고 돌아오기(18 m씩 1초마다) → 마루에게 알리면 끝, 배트맨 변신이면 어디서나 배트모빌
test('아이언맨 · 슈퍼맨 날기: 엔진 부품 울타리 문 밖, 우레 옆 5초 → 전망대, 바닷가 8 m 20초, 백화점 → 채석장 날기, 입고 날기', async ({ browser, request }) => {
  test.setTimeout(420000); test.skip(!T.dalmaru, '달마루섬');
  const Q = require('../../lib/island-quests.js');
  const admin = await adminToken(request); const sw = (on) => Promise.all(['fly_jet', 'fly_cape'].map((id) => request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id, on } })));
  const tigers = (data) => request.post('/api/test/tigers', { data }); const wasOn = (await (await tigers({})).json()).on;
  const who = await shopper(browser, request, '날기', 50000000, 'male'); const { page } = who;
  const track = async (id) => ((await post(request, '/api/test/quest/take', who.token, { stories: [] })).data.track || []).find((t) => t.story === id && !t.course); /* (497 A 2부: the story's own line, not its record course) */
  const at = (id, step) => post(request, '/api/test/quest/take', who.token, { stories: [id], step });
  const warp = async (x, z, ms = 900) => { await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [x, z]); await page.waitForTimeout(ms); };
  const move = async (x, z, ms = 1000) => { await page.evaluate(([a, b]) => window.PlazaDebug().teleport(a, b), [x, z]); await page.waitForTimeout(ms); };
  const ready = async () => { await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true); };
  const space = async () => { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); };
  const fly = () => page.evaluate(() => window.PlazaDebug().flyInfo());
  const takeOff = async (up = 0) => { await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().carInfo().doors)).includes('fly:toggle'), { timeout: 30000 }).toBe(true); await space(); await expect.poll(async () => (await fly()).on, { timeout: 5000 }).toBe(true);
    if (up) { await page.locator('#plazaStage').focus(); await page.keyboard.down('Space'); await page.waitForTimeout(up); await page.keyboard.up('Space'); } };
  try {
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); });
    const bought = await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_ironman' }); expect(bought.status, JSON.stringify(bought.data)).toBe(200);
    await sw(true); await at('iron_fly', 4); await at('super_fly', 3);
    // 아이언맨 5: the engine part by the swamp -- 안개 chases -- out by the fence gate
    await ready(); await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().fetch?.story || null), { timeout: 30000 }).toBe('iron_fly');
    const E = Q.ENGINE; await expect.poll(async () => { await warp(E.x, E.z + 1.5, 700); return page.evaluate(() => window.PlazaDebug().carInfo().doors); }, { timeout: 30000 }).toContain('fetch:pick');
    await space(); await expect(page.locator('#toast')).toContainText('울타리 문 밖까지', { timeout: 10000 });
    await move(Q.BRIDGE_GATE.x - 14, Q.BRIDGE_GATE.z, 2500); await expect.poll(async () => (await track('iron_fly'))?.ready, { timeout: 15000 }).toBe(true);
    // 슈퍼맨 4: 우레 25 m off for 5 s (held still), then the lookout's 12 m
    expect((await tigers({ on: true, freeze: true, place: { id: 'ure', x: Q.FEATHER.x + 6, z: Q.FEATHER.z } })).ok()).toBe(true);
    await warp(Q.FEATHER.x, Q.FEATHER.z, 6500); expect((await track('super_fly'))?.ready, '5초만 버티고는 아직').toBeFalsy();
    await move(Q.LOOKOUT.x + 3, Q.LOOKOUT.z + 3, 2500); await expect.poll(async () => (await track('super_fly'))?.ready, { timeout: 15000 }).toBe(true);
    await tigers({ freeze: false, on: wasOn });
    // 슈퍼맨 6: 바닷가 8 m up and more for 20 s
    await at('super_fly', 5); await ready(); await expect.poll(async () => (await fly()).quest?.kind || null, { timeout: 30000 }).toBe('soar');
    await warp(Q.BEACH.x, Q.BEACH.z, 1200); await takeOff(3600); expect((await fly()).y).toBeGreaterThan(8);
    await expect.poll(async () => (await fly()).clip, { timeout: 10000 }).toMatch(/^flyCape/); /* (193 B: 슈퍼맨's own flight, not walking in the air) */
    await expect(page.locator('#toast')).toContainText('버텨요', { timeout: 10000 });
    await expect.poll(async () => (await track('super_fly'))?.ready, { timeout: 35000, intervals: [2000] }).toBe(true);
    // 아이언맨 6: up by the 백화점, to the 채석장 never down, under 14 m/s
    await at('iron_fly', 5); await ready(); await expect.poll(async () => (await fly()).quest?.kind || null, { timeout: 30000 }).toBe('reach');
    const A = Q.MALL_FRONT; const B = Q.QUARRY_TOP; await warp(A.x, A.z, 1200); await takeOff(600);
    await expect(page.locator('#toast')).toContainText('🏁 출발', { timeout: 10000 });
    for (let k = 1; k <= 6; k += 1) await move(A.x + ((B.x - A.x) * k) / 6, A.z + ((B.z - A.z) * k) / 6, 900);
    await expect.poll(async () => (await track('iron_fly'))?.ready, { timeout: 15000 }).toBe(true);
    // worn: 아이언맨 flies anywhere outside, not inside the tigers' fence
    const g = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4); await warp(g.x, g.z, 1500); /* (handed in: the story done) */
    await expect.poll(async () => { await post(request, '/api/island/event', who.token, { id: 'questiron_fly' }); return Boolean(await track('iron_fly')); }, { timeout: 30000, intervals: [1500] }).toBe(false);
    const worn = await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_ironman' }); expect(worn.status, JSON.stringify(worn.data)).toBe(200);
    await ready(); await warp(4, -78, 1200); await takeOff(800); expect((await fly()).y).toBeGreaterThan(2);
    await expect.poll(async () => (await fly()).clip, { timeout: 10000 }).toBe('flyJetHover'); /* (193 B: held still -- under 1.5 m/s) */ expect((await fly()).jets, '손발 불꽃').toBe(true);
    await expectNoScriptError(page);
  } finally { await sw(false); await tigers({ freeze: false, on: wasOn }).catch(() => {}); await who.context.close(); }
});

test('변신 이동 능력(432~437) 아이언맨: F로 날기, 관성으로 백화점 → 채석장 시험, 바다 위 날기, 엔진 0이면 빠져 바닷가로', async ({ browser, request, isMobile }) => {
  test.setTimeout(360000); test.skip(!T.dalmaru, '달마루섬');
  const Q = require('../../lib/island-quests.js');
  const admin = await adminToken(request); const sw = (on) => Promise.all([post(request, '/api/admin/switches', admin, { heroMove: on }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'fly_jet', on } })]);
  const who = await shopper(browser, request, '관성', 50000000, 'male'); const { page } = who;
  const track = async (id) => ((await post(request, '/api/test/quest/take', who.token, { stories: [] })).data.track || []).find((t) => t.story === id && !t.course); /* (497 A 2부: the story's own line, not its record course) */
  const warp = async (x, z, ms = 900) => { await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [x, z]); await page.waitForTimeout(ms); };
  const ready = async () => { await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true); };
  const hero = () => page.evaluate(() => window.PlazaDebug().heroInfo());
  const fly = () => page.evaluate(() => window.PlazaDebug().flyInfo());
  const ability = async () => { if (isMobile) await page.locator('#islandAbilityBtn').click(); else { await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyF'); } };
  const up = async (ms) => { await page.locator('#plazaStage').focus(); await page.keyboard.down('Space'); await page.waitForTimeout(ms); await page.keyboard.up('Space'); };
  const takeOff = async () => { await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().carInfo().doors)).includes('fly:toggle'), { timeout: 30000 }).toBe(true); await expect.poll(async () => (await hero()).heroMove, { timeout: 30000 }).toBe(true); await ability(); await expect.poll(async () => (await fly()).on, { timeout: 5000 }).toBe(true); };
  try {
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); localStorage.setItem('gc.ironEngine', '1'); });
    const bought = await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_ironman' }); expect(bought.status, JSON.stringify(bought.data)).toBe(200);
    await sw(true); await post(request, '/api/test/quest/take', who.token, { stories: ['iron_fly'], step: 5 });
    // the trial, flown heavy: up by the 백화점, steered (the keys only turn it, 70° a second) to the 채석장 -- the server's pace at 16 m/s
    await ready(); await expect.poll(async () => (await fly()).quest?.kind || null, { timeout: 30000 }).toBe('reach');
    const A = Q.MALL_FRONT; const B = Q.QUARRY_TOP; await warp(A.x, A.z, 1200);
    await takeOff(); await up(3000); await expect(page.locator('#toast')).toContainText('🏁 출발', { timeout: 10000 });
    let top = 0; let held = false; let w = 0; const way = [{ x: 50, z: -110 }, { x: 48, z: -124 }, B]; /* (round the store's wall west; near a point off the nose: let go, slow, turn -- as a player would) */
    const t0 = Date.now(); for (let k = 0; k < 60 && w === 0 && Date.now() - t0 < 10000; k += 1) { /* (at most 10 s of the trial's real 30 s on keys) */ /* (the first leg flown on the keys -- inertia, its top speed; CI's slow frames would run the whole way past the 30 s) */
      const P = way[w]; const d = await page.evaluate(([bx, bz]) => { const D = window.PlazaDebug(); const want = Math.atan2(bx - D.x, bz - D.z); D.setCamYaw(want - Math.PI); const h = D.heroInfo(); return { ...h, dist: Math.hypot(bx - D.x, bz - D.z), off: h.yaw == null ? 0 : Math.abs(Math.atan2(Math.sin(want - h.yaw), Math.cos(want - h.yaw))) }; }, [P.x, P.z]);
      top = Math.max(top, d.speed); if (d.dist < 6 && w < way.length - 1) w += 1;
      const go = d.off < 0.5 || d.dist > 25 || d.speed < 2; if (go !== held) { if (go) await page.keyboard.down('KeyW'); else await page.keyboard.up('KeyW'); held = go; }
      await page.waitForTimeout(250);
    }
    await page.keyboard.up('KeyW');
    for (const P of way.slice(w)) for (;;) { /* (the rest in 2 m steps every 0.2 s: 10 m/s, inside the server's pace, still up) */
      const d = await page.evaluate(([bx, bz]) => { const D = window.PlazaDebug(); const dx = bx - D.x; const dz = bz - D.z; const n = Math.hypot(dx, dz); if (n > 0.5) D.teleport(D.x + (dx * Math.min(2, n)) / n, D.z + (dz * Math.min(2, n)) / n); return n; }, [P.x, P.z]);
      if (d <= 0.5) break; await page.waitForTimeout(200); }
    await expect.poll(async () => (await track('iron_fly'))?.ready, { timeout: 15000 }).toBe(true);
    // worn: over the sea east of the beach -- no landing there; the engine out, into the water and out at the nearest shore
    const g = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4); await warp(g.x, g.z, 1500);
    await expect.poll(async () => { await post(request, '/api/island/event', who.token, { id: 'questiron_fly' }); return Boolean(await track('iron_fly')); }, { timeout: 30000, intervals: [1500] }).toBe(false);
    const worn = await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_ironman' }); expect(worn.status, JSON.stringify(worn.data)).toBe(200);
    // 439 A: off the quarry's north-west edge (23.5 m down to 1.3 m) -- the height from the sea held, gliding 1 m/s
    await ready(); const C = Q.QUARRY_TOP; await warp(C.x, C.z, 1500); await takeOff(); await up(800);
    await page.evaluate(() => window.PlazaDebug().setCamYaw((2 * Math.PI) / 3)); await page.keyboard.down('KeyW'); /* (heading 300°: W = the camera's yaw + 180°) */
    await expect.poll(() => page.evaluate(([cx, cz]) => Math.hypot(window.PlazaDebug().x - cx, window.PlazaDebug().z - cz), [C.x, C.z]), { timeout: 60000 }).toBeGreaterThan(32); /* (CI's slow frames: game time, not the wall clock) */ await page.keyboard.up('KeyW');
    const off = await fly(); expect(off.on, '절벽 밖으로 날아 나감').toBe(true); expect(off.at, '바다 기준 높이 유지 (발밑 1 m 땅)').toBeGreaterThan(18);
    await ready(); await warp(Q.BEACH.x, Q.BEACH.z, 1500); await takeOff(); await up(800);
    await page.evaluate(() => window.PlazaDebug().setCamYaw(-Math.PI / 2)); await page.keyboard.down('KeyW');
    await expect.poll(async () => { const h = await hero(); top = Math.max(top, h.speed); return h.over && top > 12; }, { timeout: 60000 }).toBe(true); await page.waitForTimeout(1500); await page.keyboard.up('KeyW');
    expect(top, '관성 붙어 16 m/s 가까이 (시험 길 또는 바다 위, 게임 시간)').toBeGreaterThan(12);
    const sea = await hero(); expect(sea.engine, '엔진 줄어듦').toBeLessThan(1); expect((await fly()).at, '바다 위 1 m 넘게').toBeGreaterThan(0.9);
    await expect.poll(async () => (await hero()).speed, { timeout: 40000, message: '손 떼면 밀려 나가 멈춤' }).toBeLessThan(1); /* (4 s of the game's time -- a slow runner's frames longer) */ expect((await hero()).over, '아직 바다 위').toBe(true);
    await ability(); await expect(page.locator('#toast')).toContainText('바다 위에선 내릴 수 없어요', { timeout: 5000 }); expect((await fly()).on).toBe(true);
    await page.evaluate(() => window.PlazaDebug().setEngine(0)); await expect.poll(async () => (await hero()).fall, { timeout: 30000 }).toBe(true);
    await expect(page.locator('#toast')).toContainText('가장 가까운 바닷가', { timeout: 20000 });
    const out = await hero(); expect(out.over, '땅 위').toBe(false); expect((await fly()).on).toBe(false);
    const p = await page.evaluate(() => ({ x: window.PlazaDebug().x, z: window.PlazaDebug().z })); expect(Math.hypot(p.x - Q.BEACH.x, p.z - Q.BEACH.z), '빠진 곳 가까운 바닷가').toBeLessThan(60);
    let why = ''; /* (12-21: on CI a takeoff came in its place -- what the page held at the press) */
    await expect.poll(async () => { if ((await fly()).on) await ability(); const h = await page.evaluate((phone) => { const D = window.PlazaDebug(); D.setEngine(0); const info = D.heroInfo(); if (phone) document.querySelector('#islandAbilityBtn').click(); else document.querySelector('#plazaStage').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', bubbles: true })); return info; }, isMobile); /* (#768 CI: the engine fills on the ground, 1/20 a second -- a slow page's frames between emptying it and a Playwright press put it past 0.05; so emptied and pressed in one go, no frame between) */ why = JSON.stringify({ engine: h.engine, transform: h.transform, trial: h.trial, fall: h.fall, heroMove: h.heroMove }); const t = await page.locator('#toast').textContent(); why += ` -> ${JSON.stringify({ toast: t, on: (await fly()).on })}`; return t; }, { timeout: 30000, intervals: [1500] }).toContain('엔진이 비었어요').catch((error) => { error.message += `\nlast press: ${why}`; throw error; }); /* (improve 10: on the ground it fills 0.05 a second -- a slow CI box's key came after it was past the takeoff's 0.05: emptied and pressed again; a takeoff landed first) */
    // 461 A: 3 m up, a small solid (a lamp, under 1.5 m across) flown over; a building (the museum) still stops me
    const at = () => page.evaluate(() => ({ x: window.PlazaDebug().x, z: window.PlazaDebug().z }));
    const flyAt = async (o, back) => { await ready(); await page.evaluate(() => window.PlazaDebug().setCamYaw(0)); await warp(o.x - back * 30, o.z, 1500); await takeOff(); await up(800);
      const p0 = await at(); await page.keyboard.down('KeyW'); await expect.poll(async () => { const p = await at(); return Math.hypot(p.x - p0.x, p.z - p0.z); }, { timeout: 20000 }).toBeGreaterThan(2); await page.keyboard.up('KeyW');
      const p1 = await at(); const d = Math.hypot(p1.x - p0.x, p1.z - p0.z); const u = { x: (p1.x - p0.x) / d, z: (p1.z - p0.z) / d };
      await page.evaluate(() => window.PlazaDebug().setEngine(1)); await warp(o.x - u.x * back, o.z - u.z * back, 1500); if (!(await fly()).on) { await takeOff(); } await up(800);
      expect((await fly()).y, '땅에서 3 m 넘게').toBeGreaterThan(3); await page.evaluate(() => window.PlazaDebug().setEngine(1)); await page.keyboard.down('KeyW');
      return async () => { const p = await at(); return (p.x - o.x) * u.x + (p.z - o.z) * u.z; }; };
    const s = await page.evaluate(() => window.PlazaDebug().smallSolid(window.PlazaDebug().x, window.PlazaDebug().z, 300)); expect(s, '작은 물체 하나').not.toBeNull();
    let ahead = await flyAt(s, 8); await expect.poll(ahead, { timeout: 30000, message: '가로등 위를 지나감' }).toBeGreaterThan(2); await page.keyboard.up('KeyW');
    const M = await page.evaluate(() => globalThis.IslandTerrain.MUSEUM);
    ahead = await flyAt(M, 16); let near = Infinity; for (let i = 0; i < 50; i += 1) { const q = await at(); near = Math.min(near, Math.hypot(q.x - M.x, q.z - M.z)); await page.waitForTimeout(100); } await page.keyboard.up('KeyW');
    expect(near, '건물은 막힘 (비스듬한 벽을 따라 비껴 갈 뿐, 가운데를 지나지 않음)').toBeGreaterThan(4); /* (improve 8: a slow frame no longer halves the way -- in 5 s he slid off the museum's slanted side and on, ahead of it; e2e trace) */
    await expectNoScriptError(page);
  } finally { await sw(false); await who.context.close(); }
});

test('변신 이동 능력(434) 슈퍼맨: 0.8초에 13 m/s, 제자리 가까이 날카롭게 돌기, 바닷가 8 m 20초 시험, 엔진 없음', async ({ browser, request }) => {
  test.setTimeout(240000); test.skip(!T.dalmaru, '달마루섬');
  const Q = require('../../lib/island-quests.js');
  const admin = await adminToken(request); const sw = (on) => Promise.all([post(request, '/api/admin/switches', admin, { heroMove: on }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'fly_cape', on } })]);
  const who = await shopper(browser, request, '망토', 50000000, 'male'); const { page } = who;
  const track = async (id) => ((await post(request, '/api/test/quest/take', who.token, { stories: [] })).data.track || []).find((t) => t.story === id && !t.course); /* (497 A 2부: the story's own line, not its record course) */
  const warp = async (x, z, ms = 900) => { await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [x, z]); await page.waitForTimeout(ms); };
  const hero = () => page.evaluate(() => window.PlazaDebug().heroInfo());
  const fly = () => page.evaluate(() => window.PlazaDebug().flyInfo());
  try {
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); });
    await sw(true); await post(request, '/api/test/quest/take', who.token, { stories: ['super_fly'], step: 5 });
    await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    await expect.poll(async () => (await fly()).quest?.kind || null, { timeout: 30000 }).toBe('soar'); await expect.poll(async () => (await hero()).heroMove, { timeout: 30000 }).toBe(true);
    await warp(Q.BEACH.x, Q.BEACH.z, 1200); await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().carInfo().doors)).includes('fly:toggle'), { timeout: 30000 }).toBe(true);
    await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyF'); await expect.poll(async () => (await fly()).on, { timeout: 5000 }).toBe(true);
    await page.keyboard.down('Space'); await expect.poll(async () => (await fly()).y, { timeout: 30000, message: '위로' }).toBeGreaterThan(8); await page.keyboard.up('Space'); /* (game height, not 3.5 s of a slow CI clock) */
    expect((await hero()).cape, '슈퍼맨 가벼운 날기').toBe(true);
    // light: 13 m/s fast, a sharp turn with no swing out; held within the trial's 20 m of the beach
    await page.evaluate(() => window.PlazaDebug().setCamYaw(-Math.PI / 2)); await page.keyboard.down('KeyW');
    await expect.poll(async () => (await hero()).speed, { timeout: 30000 }).toBeGreaterThan(12.5); /* (game time: CI's frames are slow) */ await page.keyboard.up('KeyW');
    await expect.poll(async () => (await hero()).speed, { timeout: 20000, message: '손 떼면 금방 멈춤' }).toBe(0);
    await page.evaluate(() => window.PlazaDebug().setCamYaw(Math.PI / 2)); await page.keyboard.down('KeyW');
    await expect.poll(async () => Math.abs(Math.abs((await hero()).yaw) - Math.PI / 2), { timeout: 20000, message: '바로 돎' }).toBeLessThan(0.2); await page.keyboard.up('KeyW');
    await page.evaluate(([a, b]) => window.PlazaDebug().teleport(a, b), [Q.BEACH.x, Q.BEACH.z]); await expect.poll(async () => (await fly()).on, { timeout: 5000 }).toBe(true); expect((await hero()).engine, '엔진 없음 (아이언맨 것 안 줄어듦)').toBeGreaterThan(0.99);
    await expect(page.locator('#heroEngine')).toBeHidden();
    await expect(page.locator('#toast')).toContainText('버텨요', { timeout: 10000 });
    await expect.poll(async () => (await track('super_fly'))?.ready, { timeout: 40000, intervals: [2000] }).toBe(true);
    await expectNoScriptError(page);
  } finally { await sw(false); await who.context.close(); }
});

test('변신 이동 능력(435) 배트맨: F로 타고 내리기, 관성 붙어 20 m/s, 손 떼면 미끄러져 멈춤', async ({ browser, request }) => {
  test.setTimeout(240000); test.skip(!T.dalmaru, '달마루섬');
  const admin = await adminToken(request); const sw = (on) => Promise.all([post(request, '/api/admin/switches', admin, { heroMove: on }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'car', on } })]);
  const who = await shopper(browser, request, '박쥐관성', 50000000, 'male'); const { page } = who;
  const hero = () => page.evaluate(() => window.PlazaDebug().heroInfo()); const car = () => page.evaluate(() => window.PlazaDebug().carInfo().cycling);
  const ability = async () => { await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyF'); };
  try {
    expect((await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_batman' })).status).toBe(200);
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); });
    await sw(true); await post(request, '/api/test/quest/take', who.token, { stories: ['bat_car'], step: 4 }); /* (the lap's car: out without the earlier steps) */
    await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    await expect.poll(async () => (await hero()).heroMove, { timeout: 30000 }).toBe(true);
    const A = { x: 0, z: -60 }; const B = { x: 0, z: 0 }; /* (off the plaza's tree at 0,-84: north up the open way) */
    await expect.poll(async () => { await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [A.x, A.z]); await page.waitForTimeout(800); return page.evaluate(() => window.PlazaDebug().carInfo().doors); }, { timeout: 30000, intervals: [1500] }).toContain('car:toggle');
    await ability(); await expect.poll(car, { timeout: 10000, message: 'F로 탐' }).toBe('bat'); expect((await hero()).car).toBe(true);
    {
      await page.evaluate(([a, b]) => { const D = window.PlazaDebug(); D.setCamYaw(Math.atan2(b.x - a.x, b.z - a.z) - Math.PI); }, [A, B]); await page.keyboard.down('KeyW');
      let top = 0; await expect.poll(async () => { top = Math.max(top, (await hero()).speed); return top; }, { timeout: 40000, message: '관성 붙어 18 넘게 (게임 시간)' }).toBeGreaterThan(18); await page.keyboard.up('KeyW');
      expect(top).toBeLessThanOrEqual(20.01); await expect.poll(async () => (await hero()).speed, { timeout: 30000, message: '손 떼면 미끄러져 멈춤' }).toBeLessThan(0.5);
    }
    await ability(); await expect.poll(car, { timeout: 10000, message: 'F로 내림' }).toBe(null);
    await expectNoScriptError(page);
  } finally { await sw(false); await who.context.close(); }
});

test('변신 이동 능력(436) 캡틴: 달리기 12, 달리다 F로 돌진 18 (5초에 한 번), 호랑이 섬 안쪽에서도', async ({ browser, request }) => {
  test.setTimeout(240000); test.skip(!T.dalmaru, '달마루섬');
  const admin = await adminToken(request); const sw = (on) => post(request, '/api/admin/switches', admin, { heroMove: on });
  const who = await shopper(browser, request, '방패달리기', 50000000, 'male'); const { page } = who;
  const hero = () => page.evaluate(() => window.PlazaDebug().heroInfo());
  try {
    await captain(request, who); /* (improve 4: the run and dash once the shield is his) */
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); });
    await sw(true); await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    await expect.poll(async () => (await hero()).cap, { timeout: 30000 }).toBe(true);
    const run = async (x, z) => { await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [x, z]); await page.waitForTimeout(1500); await page.locator('#plazaStage').focus(); await page.keyboard.down('Shift'); await page.keyboard.down('KeyW'); };
    const stop = async () => { await page.keyboard.up('KeyW'); await page.keyboard.up('Shift'); };
    await run(0, -60); await expect.poll(async () => (await hero()).pace, { timeout: 10000, message: '달리기 12' }).toBe(12);
    await page.keyboard.press('KeyF'); const d = await hero(); expect(d.dash, '달리다 F = 돌진').toBe(true); expect(d.pace).toBe(18);
    await expect.poll(async () => (await hero()).dash, { timeout: 10000, message: '1.5초 뒤 끝' }).toBe(false);
    await page.keyboard.press('KeyF'); expect((await hero()).dash, '5초 안엔 다시 안 됨').toBe(false); await stop();
    // inside the tigers' fence, where the other transforms are off: still 12
    const g = await page.evaluate(() => { const P = globalThis.Isle2Props; const [x, z] = P.SWAMPS[0]; return { x: x + 9, z }; });
    await run(g.x, g.z); await expect.poll(async () => (await hero()).pace, { timeout: 10000, message: '호랑이 섬 안쪽도 12' }).toBe(12); await stop();
    await expectNoScriptError(page);
  } finally { await sw(false); await who.context.close(); }
});

test('변신 이동 능력(437) 스파이더맨: F로 줄 쏴 그네(가장 낮을 때 22 m/s, 방향 고정), 이어 쏘기, 줄 없으면 떨어져 착지, 벽 넘기', async ({ browser, request }) => {
  test.setTimeout(240000); test.skip(!T.dalmaru, '달마루섬');
  const admin = await adminToken(request); const sw = (on) => Promise.all([post(request, '/api/admin/switches', admin, { heroMove: on }), request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'web', on } })]);
  const who = await shopper(browser, request, '줄타기', 50000000, 'female'); const { page } = who;
  const hero = () => page.evaluate(() => window.PlazaDebug().heroInfo()); const fly = () => page.evaluate(() => window.PlazaDebug().flyInfo());
  const F = async () => { await page.locator('#plazaStage').focus(); await page.keyboard.press('KeyF'); };
  try {
    expect((await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_spiderman' })).status).toBe(200);
    expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_spiderman' })).status).toBe(200);
    await sw(true); expect((await post(request, '/api/test/quest/grant', who.token, {})).status).toBe(200);
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); });
    await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    // the 백화점's wall west of 67.9,-101.3 (#735's known one) -- a swing goes over it
    await page.evaluate(() => window.PlazaWarp(50, -96)); await page.waitForTimeout(1500);
    await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().carInfo().doors)).includes('fly:toggle'), { timeout: 30000, message: '섬 어디서나 (툇마루 거리 밖)' }).toBe(true);
    await page.evaluate(() => window.PlazaDebug().setCamYaw(-Math.PI / 2)); /* (the way: +x, east) */
    /* (#782 CI: a swing is 3 s by the clock, and the first seconds after the start draw a frame a second or slower without a GPU -- F once the hero is
       drawn and five frames in a row took under 0.7 s; the second F pressed in the page the frame past 0.4, not five round trips later) */
    await page.evaluate(() => new Promise((done) => { const t0 = performance.now(); let last = t0; let calm = 0; const look = () => { const t = performance.now(); calm = t - last < 700 && window.PlazaDebug().body211().model ? calm + 1 : 0; last = t; if (calm >= 5 || t - t0 > 90000) done(); else requestAnimationFrame(look); }; requestAnimationFrame(look); }));
    const x0 = await page.evaluate(() => window.PlazaDebug().x); let maxY = 0;
    const second = page.evaluate(() => new Promise((done) => { const t0 = performance.now(); let turned = false; const look = () => {
      const D = window.PlazaDebug(); const h = D.heroInfo(); if (h.spin && !turned) { turned = true; D.setCamYaw(Math.PI); } /* (turned mid-swing: the way held till the next line) */
      if (h.swing > 0.4) { const mid = { x: D.x, z: D.z }; for (const type of ['keydown', 'keyup']) document.getElementById('plazaStage').dispatchEvent(new KeyboardEvent(type, { code: 'KeyF', key: 'f', bubbles: true })); done({ mid, swing: h.swing, next: window.PlazaDebug().heroInfo().next }); }
      else if (performance.now() - t0 > 40000) done({ turned, swing: h.swing }); else requestAnimationFrame(look); }; look(); }));
    await F(); const shot = await second; expect(shot, 'F = 줄, 이어 쏘기 = 다음 줄').toMatchObject({ next: true }); expect(shot.mid.x - x0, '동쪽으로 계속 (방향 고정)').toBeGreaterThan(15); expect(Math.abs(shot.mid.z + 96), '돌려도 안 꺾임').toBeLessThan(3);
    await expect.poll(async () => { const f = await fly(); maxY = Math.max(maxY, f.y); return (await hero()).next; }, { timeout: 40000, intervals: [100] }).toBe(false); /* (the next swing begun: the camera's way then) */
    const trace = []; await expect.poll(async () => { const f = await fly(); const h = await hero(); maxY = Math.max(maxY, f.y); trace.push(`${h.swing}:${f.y}:${f.at}`); return f.on; }, { timeout: 60000, intervals: [100], message: '줄 없으면 떨어져 착지' }).toBe(false);
    expect(maxY, `그네 끝 땅+15 가까이 ${trace.join(' ')}`).toBeGreaterThan(10);
    await expectNoScriptError(page);
  } finally { await sw(false); await who.context.close(); }
});

test('배트맨 배트모빌: 스위치, 마루에게 받기, 깃털 들고 다리 문 밖, 배트모빌 한 바퀴', async ({ browser, request }) => {
  test.setTimeout(600000 /* (the lap up to three times) */); test.skip(!T.dalmaru, '달마루섬');
  const Q = require('../../lib/island-quests.js');
  const admin = await adminToken(request); const sw = (on) => request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'car', on } });
  expect((await request.post('/api/test/roster', { data: { on: true } })).ok()).toBe(true);
  const who = await shopper(browser, request, '박쥐차', 50000000, 'male'); const { page } = who;
  const track = async () => ((await post(request, '/api/test/quest/take', who.token, { stories: [] })).data.track || []).find((t) => t.story === 'bat_car' && !t.course); /* (497 A 2부: the story's own line, not its record course) */
  const warp = async (x, z, ms = 900) => { await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [x, z]); await page.waitForTimeout(ms); };
  const move = async (x, z, ms = 1000) => { await page.evaluate(([a, b]) => window.PlazaDebug().teleport(a, b), [x, z]); await page.waitForTimeout(ms); }; /* (on the island without leaving it -- PlazaWarp leaves and comes back, which drops the feather and the lap) */
  const ready = async () => { await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true); };
  const space = async () => { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); };
  try {
    expect((await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_batman' })).status).toBe(200);
    expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_batman' })).status, '396: 변신해야 받음').toBe(200);
    const g = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4); const talk = (accept) => post(request, '/api/island/event', who.token, { id: 'questbat_car', ...(accept ? { accept: true } : {}) });
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); });
    await ready(); expect((await talk(true)).status, '꺼져 있으면 안 받음').toBe(409);
    expect((await sw(true)).ok()).toBe(true);
    await expect.poll(async () => { if (await page.locator('button[data-topic="quest"]:visible', { hasText: '배트맨' }).count()) return 1;
      const later = page.locator('button:visible', { hasText: '다음에요' }).first(); if (await later.isVisible().catch(() => false)) { await later.click(); return 0; }
      const talkTo = page.locator('button:visible', { hasText: '이야기해요' }).first(); if (await talkTo.isVisible().catch(() => false)) { await talkTo.click(); return 0; }
      await warp(g.x, g.z, 1200); await space(); return 0; }, { timeout: 120000, intervals: [1500] }).toBeGreaterThan(0);
    await page.locator('button[data-topic="quest"]:visible', { hasText: '배트맨' }).first().click(); await page.locator('button:visible', { hasText: '할게요' }).first().click();
    await expect.poll(async () => Boolean(await track()), { timeout: 15000 }).toBe(true); await page.keyboard.press('Escape');
    await warp(g.x, g.z, 1500); await post(request, '/api/test/island/give', who.token, { itemId: 'ore_obsidian', qty: 3 }); await post(request, '/api/test/island/give', who.token, { itemId: 'ore_coal', qty: 10 });
    await expect.poll(async () => { await talk(false); return (await track())?.label; }, { timeout: 30000, intervals: [1500] }).toMatch(/대왕오징어/);
    await post(request, '/api/test/quest/take', who.token, { stories: ['bat_car'], step: 2 }); /* (the big squid: the fishing tests' own) */
    // 3: the feather deep in 별마루섬 -- picked up, out by the bridge gate
    await ready(); await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().fetch?.spot || null), { timeout: 30000 }).not.toBeNull();
    const F = Q.FEATHER; await expect.poll(async () => { await warp(F.x, F.z + 1.5, 700); return page.evaluate(() => window.PlazaDebug().carInfo().doors); }, { timeout: 30000 }).toContain('fetch:pick');
    await space(); await expect(page.locator('#toast')).toContainText('다리 문 밖까지', { timeout: 10000 });
    expect((await track()).fetch.carry).toBe(true);
    await move(Q.BRIDGE_GATE.x - 14, Q.BRIDGE_GATE.z, 2500);
    await expect.poll(async () => (await track())?.ready, { timeout: 15000 }).toBe(true);
    await warp(g.x, g.z, 1500); await expect.poll(async () => { await talk(false); return (await track())?.label; }, { timeout: 30000, intervals: [1500] }).toMatch(/안개 몰래/); /* (422 A: the step's own first part) */
    await post(request, '/api/test/quest/take', who.token, { stories: ['bat_car'], step: 4 }); /* (안개 → 구치소: the unit test's) */
    // 5: on the car at 대청마당, 🏁 -- 기차역, 채석장, back, 18 m a second
    await ready(); await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().lap?.ms || 0), { timeout: 30000 }).toBe(Q.LAP_MS);
    const P = Q.LAP; await warp(P[0].x + 4, P[0].z + 6, 1200);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().doors), { timeout: 15000 }).toContain('car:toggle');
    await space(); await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().cycling), { timeout: 5000 }).toBe('bat');
    await expect.poll(async () => { const c = await page.evaluate(() => window.PlazaDebug().carInfo()); return [c.wheels >= 4, c.clip]; }, { timeout: 20000 }).toEqual([true, 'carDrive']); /* (193 A: its own car, four wheels apart, CarDrive at the yoke) */
    const N = require('../../public/plaza/island-npcs.js'); const stops = [{ x: 4, z: -78 }, { x: -88.3, z: 140.3 }, { x: 55, z: -105 }, { x: 0, z: -80 }]; /* (the residents' paths: round the yards -- the car is off in someone else's) */
    const way = [stops[0], ...stops.slice(1).flatMap((to, i) => [...(N.findPath(stops[i], to) || []), to])]; const marks = []; /* (every 17 m along the whole way -- 20 m/s, under the server's 22.5) */
    for (let i = 1, left = 0; i < way.length; i += 1) { const a = way[i - 1]; const b = way[i]; const d = Math.hypot(b.x - a.x, b.z - a.z); let u = 17 - left; while (u <= d) { marks.push({ x: a.x + ((b.x - a.x) * u) / d, z: a.z + ((b.z - a.z) * u) / d }); u += 17; } left = d - (u - 17); }
    marks.push(stops[3]);
    let lapDone = false; /* (CI 시간 2차: #685 chromium-3 three times -- a slow page's marks bunched as it caught up, LAP_FAST, or ran past 75 s, LAP_LATE; the client's lap ends at the start anyway, so the lap again, at most three) */
    for (let lapTry = 0; lapTry < 3 && !lapDone; lapTry += 1) {
    if (lapTry) await move(stops[3].x, stops[3].z, 1500);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().doors), { timeout: 15000 }).toContain('lap:start');
    await space(); await expect(page.locator('#toast')).toContainText('🏁 출발', { timeout: 10000 });
    const t0 = Date.now(); let tPrev = t0; /* (CI: each mark at its own time from the start -- a slow page's own time inside it, never added on: 60 marks, 51 s of the 75) */
    for (const [i, q] of marks.entries()) { const wait = Math.max(780 - (Date.now() - tPrev), t0 + (i + 1) * 850 - Date.now(), 0); await page.waitForTimeout(wait); tPrev = Date.now(); await move(q.x, q.z, 0); /* (never under 780 ms a mark: 21.8 m/s, under the server's 22.5 even catching up) */ if (i % 10 === 9 && q !== stops[3]) expect(await page.evaluate(() => window.PlazaDebug().carInfo().cycling), JSON.stringify(q)).toBe('bat'); }
    lapDone = await expect.poll(async () => (await track())?.ready, { timeout: 15000 }).toBe(true).then(() => true, () => false); /* (the server's count; the trial's car then off -- 시험이 끝나) */
    }
    expect(lapDone, '세 번 안에 한 바퀴').toBe(true);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().cycling), { timeout: 15000 }).toBe(null);
    await warp(g.x, g.z, 1500); await expect.poll(async () => { await talk(false); return Boolean(await track()); }, { timeout: 30000, intervals: [1500] }).toBe(false);
    // worn: 배트모빌 anywhere outside
    expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_batman' })).status).toBe(200);
    await ready(); await warp(P[0].x + 4, P[0].z + 6, 1200);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().doors), { timeout: 30000 }).toContain('car:toggle');
    await expectNoScriptError(page);
  } finally { await sw(false); await request.post('/api/test/roster', { data: { on: false } }).catch(() => {}); await who.context.close(); }
});

test('스파이더맨 거미줄: 은실 타래 들고 다리 문 밖, 하나 더 가져온 뒤 거미줄은 가로등 길에서 언제나', async ({ browser, request }) => {
  test.setTimeout(300000); test.skip(!T.dalmaru, '달마루섬');
  const Q = require('../../lib/island-quests.js');
  const admin = await adminToken(request); const sw = (on) => request.post('/api/admin/island/ability', { headers: { 'X-Session-Token': admin }, data: { id: 'web', on } });
  const who = await shopper(browser, request, '거미줄', 50000000, 'male'); const { page } = who;
  const track = async () => ((await post(request, '/api/test/quest/take', who.token, { stories: [] })).data.track || []).find((t) => t.story === 'spider_web' && !t.course); /* (497 A 2부: the story's own line, not its record course) */
  const warp = async (x, z, ms = 900) => { await page.evaluate(([a, b]) => window.PlazaWarp(a, b), [x, z]); await page.waitForTimeout(ms); };
  const move = async (x, z, ms = 1000) => { await page.evaluate(([a, b]) => window.PlazaDebug().teleport(a, b), [x, z]); await page.waitForTimeout(ms); };
  const ready = async () => { await page.reload(); await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true); };
  const space = async () => { await page.locator('#plazaStage').focus(); await page.keyboard.press('Space'); };
  try {
    expect((await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_spiderman' })).status).toBe(200);
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); });
    await sw(true); await post(request, '/api/test/quest/take', who.token, { stories: ['spider_web'], step: 3 });
    // 4: the silk by the peak -- 우레 alone chases -- out by the bridge gate
    await ready(); await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().fetch?.story || null), { timeout: 30000 }).toBe('spider_web');
    const S = Q.SILK; const silk = async () => { await expect.poll(async () => { await warp(S.x, S.z + 1.5, 700); return page.evaluate(() => window.PlazaDebug().carInfo().doors); }, { timeout: 30000 }).toContain('fetch:pick');
      await space(); await expect(page.locator('#toast')).toContainText('다리 문 밖까지', { timeout: 10000 }); };
    await silk(); await move(Q.BRIDGE_GATE.x - 14, Q.BRIDGE_GATE.z, 2500); await expect.poll(async () => (await track())?.ready, { timeout: 15000 }).toBe(true);
    // 5 (422 A): one more silk out by the bridge gate first, then the web on 툇마루's street at any hour, never off the street
    await post(request, '/api/test/quest/take', who.token, { stories: ['spider_web'], step: 4 }); await ready();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().carInfo().fetch?.story || null), { timeout: 30000 }).toBe('spider_web'); const doors = () => page.evaluate(() => window.PlazaDebug().carInfo().doors);
    await warp(Q.WEB_FROM.x + 2, Q.WEB_FROM.z - 3, 1500); expect(await doors(), '은실 하나 더 전에는 없음').not.toContain('fly:toggle');
    await silk(); await move(Q.BRIDGE_GATE.x - 14, Q.BRIDGE_GATE.z, 2500); await ready();
    await expect.poll(async () => (await page.evaluate(() => window.PlazaDebug().flyInfo())).quest?.kind || null, { timeout: 30000 }).toBe('reach');
    await expect.poll(async () => { await warp(Q.WEB_FROM.x + 2, Q.WEB_FROM.z - 3, 1500); return doors(); }, { timeout: 20000 }).toContain('fly:toggle');
    await warp(0, -78, 1500); expect(await doors()).not.toContain('fly:toggle');
    await expectNoScriptError(page);
  } finally { await sw(false); await who.context.close(); }
});

/* (improve 3: the shield one's own, worn -- the trial's throws hit no one) */
const captain = async (request, who) => { expect((await post(request, '/api/skins/buy', who.token, { skinId: 'avatar_tf_captainamerica' })).status).toBe(200); expect((await post(request, '/api/skins/equip', who.token, { skinId: 'avatar_tf_captainamerica' })).status).toBe(200); expect((await post(request, '/api/test/quest/take', who.token, { stories: ['cap_shield'], done: true })).status).toBe(200); };

test('남에게도 보이기(331): 다른 사람이 던진 방패가 내 화면에서도 날아가고, 엉뚱한 길은 서버가 버림', async ({ browser, request }) => {
  test.skip(!T.dalmaru, '달마루섬');
  const me = await shopper(browser, request, '보는이', 0, 'male'); const other = await shopper(browser, request, '던진이', 50000000, 'female'); const { page } = me; await captain(request, other);
  try {
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); }); await page.reload();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    await page.evaluate(() => window.PlazaWarp(4, -78)); await page.waitForTimeout(1500);
    const thr = (n, far = 0) => ({ n, ms: 900, path: [{ x: 6, z: -78 }, { x: 6, z: -68 + far }, { x: 6, z: -78 }] });
    await post(request, '/api/plaza/state', other.token, { x: 6, z: -78, yaw: 0, moving: false });
    const thrown = async () => ((await get(request, '/api/test/plaza-snapshot', me.token)).data.players || []).filter((q) => q.thr).length;
    await post(request, '/api/plaza/state', other.token, { x: 6, z: -78, yaw: 0, moving: false, thr: thr(1, -200) }); expect(await thrown(), '45 m 넘는 길은 버림').toBe(0);
    await post(request, '/api/plaza/state', other.token, { x: 6, z: -78, yaw: 0, moving: false, thr: thr(2) }); expect(await thrown(), '(improve 3 · Codex 6) 서버가 받기 전 던지기는 안 보냄').toBe(0);
    const judged = async (n) => { const r = await post(request, '/api/island/shield/throw', other.token, { path: thr(n).path, back: 1, n }); expect(r.status, JSON.stringify(r.data)).toBe(200); };
    await page.waitForTimeout(900); await judged(2);
    await expect.poll(async () => { await post(request, '/api/plaza/state', other.token, { x: 6, z: -78, yaw: 0, moving: false, thr: thr(2) }); return thrown(); }, { message: '서버가 남에게 보냄', timeout: 10000 }).toBe(1); /* (678 검토 P3: 던진이's own page may send a pose without the throw in between) */
    await expect.poll(async () => { const n = Date.now() % 100000; await page.waitForTimeout(900); await judged(n); /* (the server's 850 ms between throws) */ await post(request, '/api/plaza/state', other.token, { x: 6, z: -78, yaw: 0, moving: false, thr: thr(n) }); return page.evaluate(() => window.PlazaDebug().shieldInfo().flying); }, { timeout: 20000, intervals: [1000] }).toBeGreaterThan(0);
    await expectNoScriptError(page);
  } finally { await me.context.close(); await other.context.close(); }
});

test('캡틴 방패 강화(332): 던진 방패가 다른 사람에 맞으면 1초 멈춤, 그 뒤 5초는 다시 안 걸림, 길은 서버가 확인', async ({ browser, request }) => {
  test.skip(!T.dalmaru, '달마루섬');
  const me = await shopper(browser, request, '맞는이', 0, 'male'); const cap = await shopper(browser, request, '캡틴', 50000000, 'female'); const { page } = me;
  let far = null;
  try {
    await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); localStorage.setItem('gc.testRealView', '1'); }); await page.reload();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 90000 }).toBe(true);
    await page.evaluate(() => window.PlazaWarp(6, -72)); await page.waitForTimeout(1500);
    await captain(request, cap); /* (improve 3: before, the trial's step -- its throws no longer hit anyone) */
    expect((await post(request, '/api/island/shield/throw', (await shopper(browser, request, '시험중', 0, 'male').then(async (s) => { far = s; await post(request, '/api/test/quest/take', s.token, { stories: ['cap_shield'], step: 4 }); await post(request, '/api/plaza/state', s.token, { x: 6, z: -78, yaw: 0, moving: false }); return s; })).token, { path: [{ x: 6, z: -78 }, { x: 6, z: -60 }] })).status, '(improve 3 · Codex 5) 시험 중 방패는 남에게 안 닿음').toBe(409); await post(request, '/api/plaza/state', far.token, { x: 40, z: -40, yaw: 0, moving: false }); /* (improve 10: the shield stops at the first it reaches -- this one stood where it starts) */ await far.context.close(); far = null;
    const stand = () => post(request, '/api/plaza/state', cap.token, { x: 6, z: -78, yaw: 0, moving: false });
    const throwAt = (path, back) => post(request, '/api/island/shield/throw', cap.token, { path, ...(back != null ? { back } : {}) });
    await stand(); await expect.poll(async () => (await get(request, '/api/test/plaza-snapshot', me.token)).data.players?.length || 0, { timeout: 15000 }).toBeGreaterThan(1);
    expect((await throwAt([{ x: 30, z: -78 }, { x: 30, z: -60 }])).status, '던진 사람 옆에서 시작').toBe(400);
    expect((await post(request, '/api/island/shield/throw', me.token, { path: [{ x: 6, z: -72 }, { x: 6, z: -60 }] })).status, '방패 없는 사람').toBe(409);
    const at = (await get(request, '/api/test/plaza-snapshot', me.token)).data.players.find((q) => Math.hypot(q.x - 6, q.z + 72) < 3); expect(at, '맞을 사람이 서 있음').toBeTruthy();
    const aim = (px, pz) => { const dx = px - 6; const dz = pz + 78; const L = Math.hypot(dx, dz) || 1; return { x: 6 + (dx / L) * 20, z: -78 + (dz / L) * 20 }; };
    /* (CI 3회 실패: another one further along the shield's way -- the first it reaches is the one hit, as on a shared test server) */
    far = await shopper(browser, request, '뒤쪽', 0, 'male'); await post(request, '/api/plaza/state', far.token, { x: (6 + at.x) / 2 + (at.x - 6) * 0.9, z: (-78 + at.z) / 2 + (at.z + 78) * 0.9, yaw: 0, moving: false });
    const stuns0 = await page.evaluate(() => window.PlazaDebug().stunCount()); /* (CI 흔들림: the stun counted, not watched in its 1 s -- a slow page's timer missed it) */
    const r = await throwAt([{ x: 6, z: -78 }, aim(at.x, at.z), { x: 6, z: -78 }], 1); expect(r.status, JSON.stringify(r.data)).toBe(200);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().stunCount()), { timeout: 8000, intervals: [100] }).toBeGreaterThan(stuns0);
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().stunned()), { timeout: 3000, intervals: [100] }).toBe(false);
    await page.waitForTimeout(200); await stand(); expect((await throwAt([{ x: 6, z: -78 }, aim(at.x, at.z)])).status).toBe(200);
    await page.waitForTimeout(2500); expect(await page.evaluate(() => window.PlazaDebug().stunned()), '5초 동안은 다시 안 걸림').toBe(false);
    expect((await throwAt([{ x: 6, z: -78 }, { x: 6, z: -50 }])).status, '0.9초 간격').toBe(200); expect((await throwAt([{ x: 6, z: -78 }, { x: 6, z: -50 }])).status).toBe(429);
    // a fruit tree hit: its fruit into the thrower's bag (the picking's own claim) -- the tree then growing, a second shield finds nothing
    const trees = (await get(request, '/api/test/island/events', cap.token)).data.events.filter((e) => e.tree && e.state === 'open');
    test.skip(!trees.length, '열매 나무가 지금 없음'); const tr = trees[0]; const d = Math.hypot(tr.tree.x - tr.x, tr.tree.z - tr.z) || 1; const ux = (tr.tree.x - tr.x) / d; const uz = (tr.tree.z - tr.z) / d;
    await page.waitForTimeout(1000); /* (CI: the captain's own page sent its place between ours and the throw -- 400, not from here: placed and thrown again) */
    await expect.poll(async () => { await post(request, '/api/plaza/state', cap.token, { x: tr.x, z: tr.z, yaw: 0, moving: false }); return (await throwAt([{ x: tr.x, z: tr.z }, { x: tr.x + ux * (d + 0.2), z: tr.z + uz * (d + 0.2) }, { x: tr.x, z: tr.z }], 1)).status; }, { timeout: 15000, intervals: [1000] }).toBe(200);
    await expect.poll(async () => (await get(request, '/api/test/island/events', cap.token)).data.events.find((e) => e.id === tr.id)?.state || 'gone', { timeout: 6000 }).not.toBe('open');
    await expectNoScriptError(page);
  } finally { await me.context.close(); await cap.context.close(); await far?.context.close(); }
});
