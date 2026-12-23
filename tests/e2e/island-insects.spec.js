const { test, expect } = require('@playwright/test');
const { shopper, get, post, standAt, expectNoScriptError, spaceOn, adminToken, bagTabFor } = require('./skin-support');
const T = require('../../public/plaza/island-terrain.js');
const Together = require('../../lib/island-together');

// 묶음 5 보이는 곤충 (gamecenter-notes docs/insects-visible-20261020.md): the insects are out on the island where they live,
// the same ones for everyone; walked up to with a 잠자리채, SPACE (the phone: the hint) catches one into the bag and the
// 도감 and it is gone on every screen; run at, it flies off for everyone; at the museum's door a kind is given once for
// the whole island with my name. PC and phone.
// (v1.10.240 3b) the insects' clock held for the test -- a new layout (every 10 minutes, at night or rain) never comes in
// between a pick and its catch (CI: 「the insect gone on the other screen」 on a layout's turn); let go after, whatever the end
test.afterEach(async ({ request }) => { await request.post('/api/test/insects/hold', { data: { on: false } }).catch(() => {}); if (dayAdmin) await request.post('/api/admin/island/time', { headers: { 'X-Session-Token': dayAdmin }, data: { mode: 'auto' } }).catch(() => {}); });
// (1.10.327, CI 323·326 03:4x KST: at night the layout is the few night insects -- one left drawn with no spot by it, every try
// for 40 s) the island's day held for the test, its layout the day's
let dayAdmin = null;
test('보이는 곤충: 모두에게 같은 곤충, 걸어서 다가가 잡으면 가방·도감·다른 화면에서도 사라짐, 달아남, 박물관 기증', async ({ browser, request, isMobile }) => {
  test.setTimeout(240000);
  dayAdmin = await adminToken(request); expect((await request.post('/api/admin/island/time', { headers: { 'X-Session-Token': dayAdmin }, data: { mode: 'day' } })).ok()).toBe(true);
  expect((await request.post('/api/test/insects/hold', { data: { on: true } })).ok()).toBe(true);
  const a = await shopper(browser, request, isMobile ? '곤충박사m' : '곤충박사', 0, 'male');
  const b = await shopper(browser, request, isMobile ? '곤충구경m' : '곤충구경', 0, 'female');
  for (const who of [a, b]) { await who.page.evaluate(() => localStorage.removeItem('gc.testClassic')); await who.page.reload(); await expect.poll(() => who.page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true); }
  const { page } = a;
  // CI 3차 후속: the layout is the server's 10 minutes' (lib/island-insects EPOCH_MS) -- and again when the day's seasons,
  // the night or the rain change -- so an insect picked at the start was gone by the catch when a new layout came in
  // between (KST midnight: main and locally, 'last: gone'), and one picked by a free spot ignoring the other insects had
  // none once they were counted ('no spot'). Each pick is from the server's list now, by the spot the catch stands on.
  const insectsNow = async () => (await get(request, '/api/island/insects', a.token)).data.list || [];
  // a free spot by an insect (on the ground, off the trees) with every other insect half a metre farther than it -- so
  // SPACE reaches that one (CI 3차: a snail crawling by the 매미 took it for 40 s, run 39699233302)
  // (CI #324: in October a 사탕 주머니 on the grass by the spot took SPACE -- 「사탕 주머니 · 줍기」, never the swing, every try:
  // the island's events, read fresh each try, kept out of the server's reach (lib/island-events REACH 3) of the spot too)
  let events = [];
  const eventsNow = async () => (await get(request, '/api/test/island/events', a.token)).data.events || [];
  const by = (list, t, rs = [1.2, 1.5, 1.8]) => { for (const r of rs) for (let k = 0; k < 12; k += 1) { const x = t.x + Math.cos(k / 2) * r; const z = t.z + Math.sin(k / 2) * r; if (T.walkable(x, z) && T.walkDist(x, z) > 0.5 && !T.natureSolids().some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 0.5) && list.every((o) => o.id === t.id || Math.hypot(o.x - x, o.z - z) > r + 0.5) && events.every((e) => Math.hypot(e.x - x, e.z - z) > 3.2)) return { x, z }; } return null; };
  const pick = (list, not = null) => { const t = list.find((o) => o.id !== not && by(list, o)); return t && { ...t, spot: by(list, t) }; };
  // the same insects on both screens (the server's layout, as it is now)
  expect((await insectsNow()).length).toBeGreaterThan(3); expect((await get(request, '/api/island/insects', a.token)).data.next).toBeGreaterThan(0);
  await expect.poll(async () => { const ids = (await insectsNow()).map((o) => o.id).sort().join(); return (await b.page.evaluate(() => window.PlazaDebug().insectList())).sort().join() === ids; }, { timeout: 20000 }).toBe(true);
  // no net: it says so (and the prompt is a plain line)
  expect((await post(request, '/api/island/insect/catch', a.token, { id: pick(await insectsNow()).id })).data.error).toBe('NO_BUGNET');
  expect((await post(request, '/api/test/island/give', a.token, { itemId: 'bugnet', qty: 1 })).status).toBe(200);
  await page.keyboard.press('KeyI'); await bagTabFor(page, 'bugnet'); await page.locator('.islandBagSlot[data-item="bugnet"]').click(); await page.locator('#islandBagGrid button', { hasText: '들기' }).first().click(); /* (v1.10.195: the slot picked, its bubble) */ // (3회차 22: the net in hand -- SPACE swings it)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().heldTool())).toBe('bugnet');
  // too far: no
  let target = pick(await insectsNow());
  expect((await post(request, '/api/island/insect/catch', a.token, { id: target.id })).data.error).toBe('TOO_FAR');
  // walked up to: SPACE catches it -- the bag, the 도감, gone on the other screen
  await standAt(request, a, target.spot.x, target.spot.z);
  // (CI: the insect flew or crawled out of reach between the hint read here and the tap; stood by the page's drawn places
  // the server then said TOO_FAR (run 39702592847). Each try: the server's places now -- another insect when that one is
  // gone (a new layout) -- its spot, SPACE (the phone: the hint) only when that insect is what it reaches -- in one call --
  // and the server's answer; again until it is 200)
  let last = null; let caught = null; let missed = false; const passed = new Set(); /* (1.10.396 CI mobile-2 20:00 KST: two snow scorpionflies on trunks, no spot within a metre of either -- it went back and forth between the two for 40 s; every one missed is passed over) */
  // (CI #278: a flyer went out of the swing's fan in the 450 ms before the net comes down on the slow runner, every try --
  // the crawlers and those on a trunk first, as island-tool-swing, and another one after a miss)
  /* (#793 CI, 13:30 KST: a slow runner spent its 40 s on one with no spot within a metre of where it is drawn -- those last) */
  const slow = (b) => (!by([b], b, [0.6, 0.8, 1.0]) ? 3 : /^dragonfly/.test(b.species) ? 2 : /^butterfly|firefly/.test(b.species) ? 1 : 0);
  // (CI #325: the page's frames seconds long -- the catch's answer (200) came after a try's 5 s wait, the next try then went
  // for another insect, every try: an answer from the page is kept whenever it comes)
  const answers = []; page.on('response', (r) => { if (r.url().includes('/api/island/insect/catch')) answers.push(r); });
  await expect.poll(async () => {
    const late = answers.find((r) => r.status() === 200);
    if (late) { caught = JSON.parse(await late.text()); target = { ...target, id: late.request().postDataJSON()?.id || caught.id }; return 200; }
    events = await eventsNow();
    const now = await insectsNow(); const t = now.find((o) => o.id === target.id);
    if (missed || slow(target) > 0) { if (missed) passed.add(target.id); const next = pick([...now].filter((o) => !passed.has(o.id)).sort((p, q) => slow(p) - slow(q))); if (next) target = next; missed = false; }
    else if (!t || !by(now, t)) { const next = pick(now); if (!next) return (last = 'no insect with a spot'); last = `${target.id} ${t ? 'no spot' : 'gone'} -> ${next.id}`; target = next; }
    const at = by(now, target); if (!at) return (last = `${target.id} no spot`);
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [at.x, at.z]); await page.waitForTimeout(400);
    // (3회차 22: the net swung -- a 1.5 m fan before me, round where the insect is drawn: under a metre from that, facing it)
    const drawn = await page.evaluate((id) => { const d = window.PlazaDebug(); d.holdInsects(true); return d.insectsDrawn().find((b) => b.id === id); }, target.id); /* (475: held still from aim to swing) */ if (!drawn) return (last = 'not drawn');
    const here = { ...target, x: drawn.x, z: drawn.z };
    const close = by(now.map((o) => (o.id === target.id ? here : o)), here, [0.8]) || by([here], here, [0.6, 0.8, 1.0]); // (another insect near: the swing takes the nearest in its fan -- the answer says which)
    if (!close) { missed = true; return (last = `${target.id} no spot near the drawn insect`); } // (CI #298: that one, every try for 40 s -- another one next)
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [close.x, close.z]);
    /* (294: the card stays till I end it -- no test hold needed) */ // (the card kept up till the test acts: CI #409's slow phone closed it -- and the show -- before the insect's model came; photos: both lights)
    const answer = page.waitForResponse((r) => r.url().includes('/api/island/insect/catch'), { timeout: 10000 }) /* (CI #362: a slow runner's page took ~4.5 s from SPACE to the catch) */.catch(() => null);
    await page.evaluate((id) => { const d = window.PlazaDebug(); const b = d.insectsDrawn().find((q) => q.id === id); if (b) d.faceTo(b.x, b.z); }, target.id);
    if (!(await spaceOn(page, 'tool:swing', isMobile))) { last = await page.locator('#plazaHint').textContent(); return last; }
    if (process.env.SHOT_DIR) { await page.waitForFunction(() => (window.PlazaDebug().netState().log || []).slice(-1)[0] === 'twist', null, { timeout: 4000 }).then(() => page.waitForTimeout(250)).then(() => page.screenshot({ path: `${process.env.SHOT_DIR}/${isMobile ? 'phone' : 'pc'}-net-bag.png` })).catch(() => {}); await page.waitForFunction(() => (window.PlazaDebug().netState().log || []).slice(-1)[0] === 'peek', null, { timeout: 4000 }).then(() => page.waitForTimeout(450)).then(() => page.screenshot({ path: `${process.env.SHOT_DIR}/${isMobile ? 'phone' : 'pc'}-net-peek.png` })).catch(() => {}); } // (v1.10.260: the bag closed, the peek)
    const r = await answer; const text = r ? await r.text().catch(() => '') : ''; last = r ? `${r.status()} ${text}` : `no answer ${target.species} ${JSON.stringify(await page.evaluate(() => window.PlazaDebug().lastSwing()))}`; missed = !r;
    if (r?.status() === 200) { caught = JSON.parse(text); const id = r.request().postDataJSON()?.id; if (id) target = { ...target, id }; } // (the one the swing took)
    return r?.status() ?? 'no answer';
  }, { timeout: 40000, intervals: [300] }).toBe(200).catch((error) => { error.message += `\nlast: ${last}`; throw error; });
  expect((await post(request, '/api/island/insect/catch', a.token, { id: target.id })).data).toEqual(caught); // (the same catch again: the same answer)
  // (v1.10.257 자랑 장면, assets 97) the first of its kind held out, pinched -- the net moved to the left hand; Esc ends it
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().showOff()?.phase || null), { timeout: 8000 }).toBe('hold');
  expect((await page.evaluate(() => window.PlazaDebug().netState().log)).slice(-3)).toEqual([expect.stringMatching(/^(down|side|jump)$/), 'twist', 'peek']); // (v1.10.260: swung, the bag closed, peeked into -- then held out)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().showOff()?.netLeft), { timeout: 3000 }).toBe(true);
  await expect(page.locator('#catchCard')).toBeVisible({ timeout: 5000 }); await expect(page.locator('#catchCard .catchRibbon').first()).toHaveText(/새 친구!|드문 곤충!/);
  await page.evaluate(() => window.PlazaDebug().showKeep()); /* (and past its 6 s) */
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().showOff()?.size || 0), { timeout: 15000 }).toBeGreaterThanOrEqual(0.2); /* (CI #409: a slow runner's model load) */ // (총괄 #408: big enough to see)
  if (process.env.SHOT_DIR) { await page.evaluate(() => window.PlazaDebug().showKeep()); for (const t of ['night', 'day']) { await page.evaluate((m) => window.PlazaDebug().setTime(m), t); await page.waitForTimeout(t === 'night' ? 500 : 1200); await expect.poll(() => page.evaluate(() => window.PlazaDebug().showOff()?.clip || null), { timeout: 5000 }).toBe('ShowInsectHold'); /* (259: the hold, not a restart after the light changed) */ await page.screenshot({ path: `${process.env.SHOT_DIR}/${isMobile ? 'phone' : 'pc'}-insect-show-${t}.png` }); } await page.evaluate(() => { window.PlazaDebug().setTime('auto'); localStorage.removeItem('gc.testCatchHold'); }); }
  await page.keyboard.press('Escape'); await expect.poll(() => page.evaluate(() => window.PlazaDebug().showOff()), { timeout: 3000 }).toBe(null); await expect(page.locator('#catchCard')).toBeHidden();
  const itemId = `insect_${caught.species}`; // (the species the server gave: a layout redone for the day's seasons keeps the places, not always the kinds)
  await expect.poll(async () => (await get(request, '/api/island/bag', a.token)).data.items.some((e) => e.itemId === itemId), { timeout: 10000 }).toBe(true);
  expect((await get(request, '/api/island/dex', a.token)).data.entries.find((e) => e.id === itemId).count).toBeGreaterThan(0);
  await expect.poll(() => b.page.evaluate((id) => window.PlazaDebug().insectList().includes(id), target.id), { timeout: 15000 }).toBe(false);
  // run at (the server is told by the page): off it goes -- v1.10.260: landing on another place of its kind, the same on every
  // screen (a snail only hides; none free: gone as before)
  const other = pick(await insectsNow(), target.id); await standAt(request, a, other.spot.x, other.spot.z);
  const scared = await post(request, '/api/island/insect/scare', a.token, { id: other.id }); expect(scared.status).toBe(200);
  if (scared.data.moved) {
    expect(Math.hypot(scared.data.moved.x - other.x, scared.data.moved.z - other.z)).toBeGreaterThanOrEqual(3);
    await expect.poll(async () => (await insectsNow()).find((o) => o.id === other.id)?.x, { timeout: 5000 }).toBe(scared.data.moved.x);
    await expect.poll(() => b.page.evaluate((id) => window.PlazaDebug().insectSpot(id)?.x, other.id), { timeout: 15000 }).toBe(scared.data.moved.x);
  } else if (!scared.data.hid) {
    await expect.poll(() => b.page.evaluate((id) => window.PlazaDebug().insectList().includes(id), other.id), { timeout: 15000 }).toBe(false);
    expect((await post(request, '/api/island/insect/catch', a.token, { id: other.id })).data.error).toBe('BUG_GONE');
  }
  // v1.10.260 곤충 손맛 (docs/insect-catch-improve-20261107.md 1절), where it was (no one by me): SPACE held, the net aims
  // (NetReady); let go, it swings -- met nothing, the stumble (NetMiss). PC; a phone by its photos (258 rule)
  if (!isMobile) {
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [other.spot.x, other.spot.z]); await page.waitForTimeout(400);
    await page.locator('#plazaStage').focus(); await page.keyboard.down('Space');
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().netState()), { timeout: 5000 }).toMatchObject({ aiming: true, pose: 'ready', act: 'net:ready' });
    if (process.env.SHOT_DIR) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT_DIR}/pc-net-ready.png` }); await page.keyboard.down('KeyW'); await expect.poll(() => page.evaluate(() => window.PlazaDebug().netState().pose)).toBe('sneak'); await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT_DIR}/pc-net-sneak.png` }); await page.keyboard.up('KeyW'); }
    await page.keyboard.up('Space');
    if (process.env.SHOT_DIR) { await page.waitForTimeout(450); await page.screenshot({ path: `${process.env.SHOT_DIR}/pc-net-miss.png` }); }
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().lastSwing()?.kind || null), { timeout: 5000 }).toMatch(/^(down|side|jump)$/);
    if (!(await page.evaluate(() => window.PlazaDebug().lastSwing().hit))) await expect.poll(() => page.evaluate(() => window.PlazaDebug().netState().log.slice(-1)[0]), { timeout: 5000 }).toBe('miss');
  }
  // (총괄 #410 photos, close: the three swings each at its hit, a fluttering insect in the closed bag by night and by day, a
  // miss's dust with the insect's Alert; a phone aiming with its button held)
  if (process.env.SHOT_DIR) {
    const snap = (n) => page.screenshot({ path: `${process.env.SHOT_DIR}/${isMobile ? 'phone' : 'pc'}-${n}.png` });
    if (!isMobile) {
      await page.waitForTimeout(1500);
      for (const kind of ['down', 'side', 'jump']) {
        await page.evaluate(() => window.PlazaDebug().camNear([2.6, 1.4, -0.4], [0, 1.0, -0.6])); await page.waitForTimeout(900);
        await page.evaluate((k) => window.PlazaDebug().netTry(k), kind); await page.waitForTimeout(kind === 'jump' ? 500 : 420); await snap(`swing-${kind}`); await page.waitForTimeout(3300);
      }
      expect(await page.evaluate(() => window.PlazaDebug().netState().bagShown)).toEqual({ open: true, closed: false }); // (v1.10.261 총괄: one look at a time from the start)
      for (const [t, sp] of [['night', 'butterfly_swallowtail'], ['day', 'butterfly_swallowtail'], ['day', 'rhinoceros_beetle'], ['day', 'dragonfly_emperor']]) {
        await page.evaluate((m) => window.PlazaDebug().setTime(m), t); expect(await page.evaluate((s) => window.PlazaDebug().netDemo(s), sp)).toBe(true); await page.evaluate(() => window.PlazaDebug().camNear([0.9, 0.35, -0.7], 'bag')); await page.waitForTimeout(1200);
        expect(await page.evaluate(() => window.PlazaDebug().netState().bagShown)).toEqual({ open: false, closed: true }); await snap(`bag-${t}-${sp}`); await page.waitForTimeout(3100);
      }
      await page.evaluate(() => window.PlazaDebug().setTime('auto'));
      const near = pick(await insectsNow()); if (near) { await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [near.spot.x, near.spot.z]); await page.evaluate(([x, z]) => window.PlazaDebug().faceTo(x, z), [near.x, near.z]); await page.waitForTimeout(800);
        await page.evaluate(() => window.PlazaDebug().camNear([3.4, 2.0, 1.6], [0, 0.9, -1.0])); await page.waitForTimeout(900); await page.evaluate(() => window.PlazaDebug().missDemo()); await page.waitForTimeout(250); await snap('miss-alert'); }
      // (v1.10.261 photos: the new kinds where they live -- a water strider on its bank's water, a silk moth round a lamp by
      // night, a springtail in the grass; each put at a real spot of its kind, this screen only)
      const I = require('../../lib/island-insects'); const Terr = require('../../public/plaza/island-terrain.js'); const spots = I.spotsOf(Terr);
      for (const [sp, type, t, cam] of [['water_strider', 'shore', 'day', [1.6, 1.3, 0.4]], ['moth_silk', 'lamp', 'night', [2.2, 2.4, 1.6]], ['snow_springtail', 'grass', 'day', [1.4, 1.1, 0.6]], ['longhorn_giant', 'tree', 'day', [1.6, 1.9, 0.8]]]) {
        const s = spots.filter((x) => x.type === type).sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z))[0]; if (!s) continue;
        await page.evaluate((m) => window.PlazaDebug().setTime(m), t); await page.evaluate((b) => window.PlazaDebug().insectDemo(b), { species: sp, name: I.SPECIES[sp].name /* (#411 검토: the hint's name) */, type, x: s.x, z: s.z, ...(s.r ? { r: s.r } : {}), ...(s.wx !== undefined ? { wx: s.wx, wz: s.wz } : {}) });
        const stand = type === 'shore' ? { x: s.x - s.wx * 0.8, z: s.z - s.wz * 0.8 } : { x: s.x + 1.6, z: s.z + 0.4 }; await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [stand.x, stand.z]); await page.evaluate(([x, z]) => window.PlazaDebug().faceTo(x, z), [s.x + (s.wx || 0), s.z + (s.wz || 0)]);
        await page.evaluate(([c, l]) => window.PlazaDebug().camNear(c, l), [cam, [0, type === 'lamp' ? 2.0 : type === 'tree' ? 1.5 : 0.3, -1.4]]); await page.waitForTimeout(2500); await snap(`new-${sp}`);
        const close = { shore: [[0.2, 0.75, -0.5], [0, 0.05, -1.7]], lamp: [[1.0, 2.7, -0.6], [0, 2.3, -1.6]] }[type]; /* (#411 검토: the strider and the moth close) */
        if (close) { await page.evaluate(([c, l]) => window.PlazaDebug().camNear(c, l), close); await page.waitForTimeout(1200); await snap(`near-${sp}`); }
      }
      await page.evaluate(() => { window.PlazaDebug().setTime('auto'); window.PlazaDebug().camNear(null); });
      await page.evaluate(() => window.PlazaDebug().camNear(null));
    }
  }
  if (isMobile) { /* (CI 정리 결정 251 A, 네온: the phone keeps its touch part -- the rest of the flow once, on PC) */ // (the phone's aim and cancel: out of the photo run, in CI too -- the photo alone under SHOT_DIR)
    await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [other.spot.x, other.spot.z]); await page.waitForTimeout(600);
    await page.locator('#islandActBtn').dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true }); await expect.poll(() => page.evaluate(() => window.PlazaDebug().netState().aiming), { timeout: 5000 }).toBe(true);
    if (process.env.SHOT_DIR) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT_DIR}/phone-net-aim.png` }); }
    await page.locator('#islandActBtn').dispatchEvent('pointercancel', { pointerId: 1 });
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().netState().aiming), { timeout: 3000 }).toBe(false); // (총괄 #410: a cancelled touch ends the aim, no swing)
  }
  // 박물관 (v1.10.231: in its hall, at the curator's desk -- the page left on the island, the server keeps me where it put me):
  // not outside; once per kind, with my name
  expect((await post(request, '/api/island/museum/donate', a.token, { itemId })).status).toBe(409);
  const door = Together.museumDoor(T.MUSEUM); await standAt(request, a, door.x, door.z);
  expect((await post(request, '/api/island/museum/enter', a.token, {})).status).toBe(200);
  { const desk = require('../../public/plaza/island-museum.js'); const w = desk.world(desk.TALK.lx, desk.TALK.lz); await post(request, '/api/plaza/state', a.token, { x: w.x, z: w.z, yaw: 0, moving: false }); }
  expect((await post(request, '/api/island/museum/donate', a.token, { itemId: 'bugnet' })).status).toBe(400);
  const before = (await get(request, '/api/island/museum', a.token)).data.exhibits.find((x) => x.id === itemId).by; // (the island's museum: an earlier run may have given this kind)
  const given = await post(request, '/api/island/museum/donate', a.token, { itemId });
  if (before) expect(given.data.error).toBe('ALREADY_SHOWN');
  else { expect(given.status).toBe(200); expect((await get(request, '/api/island/museum', a.token)).data.exhibits.find((x) => x.id === itemId).by).toBe(isMobile ? '곤충박사m' : '곤충박사'); }
  await expectNoScriptError(page);
  await a.context.close(); await b.context.close();
});
