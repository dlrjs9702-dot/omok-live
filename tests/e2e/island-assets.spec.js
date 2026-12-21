const { test, expect } = require('@playwright/test');
const { shopper, post, get, adminToken, expectNoScriptError, serverClock } = require('./skin-support');
// A separate test type preserves the first character reload failure without tracing every 3D test.
const characterTest = test.extend({ trace: 'retain-on-failure' });

test('채집 중 즉시 세션 종료: 잡초·열매 Promise 취소, 미지급·자원 유지', async ({browser,request}) => {
  test.setTimeout(120000);
  for (const kind of ['weed','resource']) {
    const who=await island(browser,request,`이탈${kind}`,{__only:true});const {page,token}=who;
    const target=kind==='weed' ? (await get(request,'/api/island/weeds',token)).data.weeds.map(([id,x,z])=>({id,x,z}))[0]
      : (await get(request,'/api/test/island/events',token)).data.events.find(e=>e.type==='berry' && e.state==='open');
    // the page warps there itself (no pose in flight, off the plaza first): a jump posted beside the page's own poses ran
    // from the spawn, and the server stops a jump at whoever earlier tests left standing in its way
    // -- and the server has me there (the page's first pose after it) before the action asks it
    const posed=page.waitForResponse(r=>r.url().endsWith('/api/plaza/state') && Math.hypot((r.request().postDataJSON()?.x??1e9)-target.x,(r.request().postDataJSON()?.z??1e9)-target.z)<1 && r.status()===200);
    await page.evaluate(p=>window.PlazaWarp(p.x,p.z),target); await posed;
    await expect(page.locator('#plazaHint')).toContainText(kind==='weed'?'잡초':'나무 열매');
    await page.clock.install();await page.clock.pauseAt(await page.evaluate(()=>Date.now()+10000)); // Browser clock; pause before starting the action, not at a host timestamp that can arrive in the past.
    const started=page.waitForResponse(r=>r.url().endsWith(`/api/island/${kind}/start`));
    const cancelled=page.waitForRequest(r=>r.url().endsWith(`/api/island/${kind}/cancel`),{timeout:10000});
    await page.keyboard.press('Space');const start=await started;expect(start.status(),await start.text()).toBe(200);
    await expect.poll(()=>page.evaluate(()=>window.PlazaDebug().gather?.kind)).toBe(kind);
    // An immediate session end bypasses the modal/frame cancellation path, exercising stop/dispose itself.
    await page.evaluate(()=>document.getElementById('logoutConfirmBtn').click());
    expect((await cancelled).postDataJSON()).toMatchObject(kind==='weed'?{weedId:target.id}:{id:target.id});
    await expect(page.locator('#gateView')).toBeVisible();
    if(kind==='weed') expect((await get(request,'/api/island/weeds',who.admin)).data.weeds.some(([id])=>id===target.id)).toBe(true);
    else expect((await get(request,'/api/test/island/events',who.admin)).data.events.find(e=>e.id===target.id)).toMatchObject({state:'open'});
    await expectNoScriptError(page);await who.context.close();
  }
});

test('열매 직접 수확: 실물 HighLow·PickFruit·원격·완료 대기·이동 재개·재생', async ({browser,request}) => {
  test.setTimeout(180000);
  const {REGISTRY,wardrobeOf}=require('../../public/plaza/island-assets');
  const ids=['character.base','tree.harvest','tree.fruitLayer','prop.harvest.fruit',...wardrobeOf({}).parts,...wardrobeOf({gender:'female'}).parts];
  const registry={__only:true,...Object.fromEntries(ids.map(k=>[k,REGISTRY[k]]))};
  const a=await island(browser,request,'열매가',registry), b=await island(browser,request,'열매나',registry);
  for(const who of [a,b]) await expect.poll(()=>who.page.evaluate(()=>window.PlazaDebug()?.assets.shown?.['character.base']),{timeout:60000}).toBe('model');
  const tree=(await get(request,'/api/test/island/events',a.token)).data.events.find(e=>e.type==='berry' && e.state==='open');
  const key=`ev:berry:${tree.id}`;
  for(const who of [a,b]) await who.page.route('**/api/plaza/state',route=>route.continue({postData:JSON.stringify({...route.request().postDataJSON(),...(who.fixtureAt||{})})}));
  b.fixtureAt={x:tree.x,z:tree.z+3};
  await b.page.evaluate(p=>window.PlazaWarp(p.x,p.z),b.fixtureAt);
  const observer=await post(request,'/api/plaza/state',b.token,{...b.fixtureAt,yaw:0,moving:false});expect(observer.status).toBe(200);
  b.fixtureAt={x:observer.data.x,z:observer.data.z};
  await b.page.evaluate(p=>window.PlazaDebug().teleport(p.x,p.z),observer.data);
  const placeHarvester=async()=>{
    a.fixtureAt={x:tree.x,z:tree.z}; // the server's walkable approach; distance zero selects the fruit rather than a nearer random weed
    await a.page.evaluate(p=>window.PlazaWarp(p.x,p.z),a.fixtureAt);
    const p=await post(request,'/api/plaza/state',a.token,{...a.fixtureAt,yaw:0,moving:false});expect(p.status).toBe(200);
    a.fixtureAt={x:p.data.x,z:p.data.z};await a.page.evaluate(t=>window.PlazaDebug().teleport(t.x,t.z),a.fixtureAt);
  };
  await placeHarvester();
  await expect(a.page.locator('#plazaHint')).toHaveText('SPACE · 나무 열매 · 따기',{timeout:15000});
  for(const who of [a,b]) await expect.poll(()=>who.page.evaluate(k=>window.PlazaDebug().resources().find(r=>r.key===k)?.fruit,key),{timeout:15000}).toBe(true);
  expect(await a.page.evaluate(t=>window.PlazaDebug().markers.some(m=>Math.hypot(m.x-t.x,m.z-t.z)<1),tree)).toBe(false);
  let release;const gate=new Promise(r=>{release=r;});
  // Hold delivery of the answer, not the finish request: the server's 15 s collection
  // lease must not expire merely because software-rendered assertions are slow.
  await a.page.route('**/api/island/resource/finish',async route=>{const response=await route.fetch();await gate;await route.fulfill({response});});
  await b.page.evaluate(() => {
    window.__fruitReactionSeen = false;
    const sample = () => {
      if (window.PlazaDebug()?.othersActs().some(o => o.act === 'pickFruit' && o.clip === 'PickFruit')) window.__fruitReactionSeen = true;
      window.__fruitReactionFrame = requestAnimationFrame(sample);
    };
    sample();
  });
  const startResponse=a.page.waitForResponse(r=>r.url().endsWith('/api/island/resource/start'));
  await a.page.keyboard.press('Space');
  const started=await startResponse; expect(await started.json()).toMatchObject({ok:true,anim:'pickFruit'});
  await expect.poll(()=>a.page.evaluate(()=>window.PlazaDebug().gait),{timeout:10000}).toBe('pickFruit');
  await expect.poll(()=>b.page.evaluate(()=>window.__fruitReactionSeen),{timeout:10000}).toBe(true);
  await b.page.evaluate(() => cancelAnimationFrame(window.__fruitReactionFrame));
  await expect.poll(()=>a.page.evaluate(()=>window.PlazaDebug().gather?.pending),{timeout:10000}).toBe(true);
  const at=await a.page.evaluate(()=>{const d=window.PlazaDebug();return {x:d.x,z:d.z,yaw:d.camYaw};});
  await a.page.keyboard.down('KeyD');await a.page.keyboard.down('ArrowRight');await a.page.waitForTimeout(250);await a.page.keyboard.up('ArrowRight');
  const held=await a.page.evaluate(()=>{const d=window.PlazaDebug();return {x:d.x,z:d.z,yaw:d.camYaw,gait:d.gait};});
  expect(Math.hypot(at.x-held.x,at.z-held.z)).toBeLessThan(.05);expect(held.gait).toBe('pickFruit');expect(Math.abs(held.yaw-at.yaw)).toBeGreaterThan(.05);
  a.fixtureAt=null;release();
  await expect.poll(()=>a.page.evaluate(()=>window.PlazaDebug().gather),{timeout:10000}).toBe(null);
  await expect.poll(()=>a.page.evaluate(()=>window.PlazaDebug().gait),{timeout:5000}).toBe('walk');
  await expect.poll(()=>a.page.evaluate(p=>Math.hypot(window.PlazaDebug().x-p.x,window.PlazaDebug().z-p.z),at),{timeout:5000}).toBeGreaterThan(.2);await a.page.keyboard.up('KeyD');
  for(const who of [a,b]) await expect.poll(()=>who.page.evaluate(k=>window.PlazaDebug().resources().find(r=>r.key===k)?.fruit,key),{timeout:10000}).toBe(false);
  expect((await get(request,'/api/island/bag',a.token)).data.items.find(i=>i.itemId==='berry').qty).toBe(1);
  expect((await post(request,'/api/island/resource/start',a.token,{id:tree.id})).data.error).toBe('EVENT_GONE');
  await post(request,'/api/test/island/events',a.token,{grow:tree.id});
  // Drop the old removal guard only when a newer server generation is visible.
  await a.page.unroute('**/api/island/resource/finish');
  for(const who of [a,b]) await expect.poll(()=>who.page.evaluate(k=>window.PlazaDebug().resources().find(r=>r.key===k)?.fruit,key),{timeout:10000}).toBe(true);
  for(const who of [a,b]){await expectNoScriptError(who.page);await who.context.close();}
});

// Cancellation is a separate real interaction: two High/Low model contexts already
// verify animation/rendering above. Do not spend its remaining global deadline on clock setup.
test('재생된 열매 취소: 새 세대 SPACE·Escape, 서버 자원 유지·추가 지급 없음', async ({browser,request}) => {
  test.setTimeout(120000);
  const who=await island(browser,request,'열매취소',{__only:true});const {page,token}=who;
  const tree=(await get(request,'/api/test/island/events',token)).data.events.find(e=>e.type==='berry' && e.state==='open');
  const key=`ev:berry:${tree.id}`;
  let fixtureAt;
  await page.route('**/api/plaza/state',route=>route.continue({postData:JSON.stringify({...route.request().postDataJSON(),...(fixtureAt||{})})}));
  const approach=async()=>{
    fixtureAt={x:tree.x,z:tree.z};await page.evaluate(p=>window.PlazaWarp(p.x,p.z),fixtureAt);
    const placed=await post(request,'/api/plaza/state',token,{...fixtureAt,yaw:0,moving:false});expect(placed.status).toBe(200);
    fixtureAt={x:placed.data.x,z:placed.data.z};await page.evaluate(p=>window.PlazaDebug().teleport(p.x,p.z),fixtureAt);
  };
  await approach();
  expect((await post(request,'/api/island/resource/start',token,{id:tree.id})).status).toBe(200);
  await new Promise(resolve=>setTimeout(resolve,1850));
  expect((await post(request,'/api/island/resource/finish',token,{id:tree.id,requestId:require('node:crypto').randomUUID()})).status).toBe(200);
  await expect.poll(()=>page.evaluate(k=>window.PlazaDebug().resources().find(r=>r.key===k)?.fruit,key)).toBe(false);
  expect((await post(request,'/api/test/island/events',token,{grow:tree.id})).status).toBe(200);
  await expect.poll(()=>page.evaluate(k=>window.PlazaDebug().resources().find(r=>r.key===k)?.fruit,key)).toBe(true);
  await approach();await expect(page.locator('#plazaHint')).toHaveText('SPACE · 나무 열매 · 따기');
  await page.clock.install();await page.clock.pauseAt(await page.evaluate(()=>Date.now()+10000));
  const started=page.waitForResponse(r=>r.url().endsWith('/api/island/resource/start'));
  await page.keyboard.press('Space');expect((await started).status()).toBe(200);
  await expect.poll(()=>page.evaluate(()=>window.PlazaDebug().gather?.kind)).toBe('resource');
  const cancelled=page.waitForResponse(r=>r.url().endsWith('/api/island/resource/cancel'));
  await page.keyboard.press('Escape');expect((await cancelled).status()).toBe(200);
  await expect.poll(()=>page.evaluate(()=>window.PlazaDebug().gather)).toBe(null);
  expect((await get(request,'/api/island/bag',token)).data.items.find(i=>i.itemId==='berry').qty).toBe(1);
  expect((await get(request,'/api/test/island/events',token)).data.events.find(e=>e.id===tree.id).state).toBe('open');
  await expectNoScriptError(page);await who.context.close();
});

// (2026-10-21 변신 옷 정리: the animal parts are gone -- the same five-part wardrobe now with 스킨 2배 parts)
test('5부위 의상: 남녀 구매·중복 미차감·5부위 착용, 원격 High/Low, 재접속·해제', async ({ browser, request }) => {
  test.setTimeout(process.env.CI ? 300000 : 180000); // (CI 2차: two pages with every wardrobe model and two reloads -- about three minutes on the runner)
  const { REGISTRY, wardrobeOf } = require('../../public/plaza/island-assets');
  const SLOTS = ['outfit', 'hat', 'tail', 'shoes', 'necklace'];
  const SETS = { tide: ['tidal_surveyor', 'tide_compass', 'comet_stream', 'tidal_deck', 'tide_gauge'], coral: ['coral_diver', 'coral_tiara', 'kelp_fan', 'coral_fin', 'coral_branch'] };
  const part = (set, slot) => `wear.x2_${slot}_${SETS[set][SLOTS.indexOf(slot)]}`; const skin = (set, slot) => `avatar_x2_${slot}_${SETS[set][SLOTS.indexOf(slot)]}`;
  const partIds = ['character.base', ...wardrobeOf({}).parts, ...wardrobeOf({gender:'female'}).parts, ...Object.keys(SETS).flatMap((set) => SLOTS.map((slot) => part(set, slot)))];
  const models = Object.fromEntries(Object.keys(REGISTRY).map(id => [id, partIds.includes(id) ? REGISTRY[id] : null]));
  const a = await shopper(browser, request, '다섯부위가', 1000000, 'male');
  const b = await shopper(browser, request, '다섯부위나', 1000000, 'female');
  for (const [who, set] of [[a, 'tide'], [b, 'coral']]) {
    let lastBalance;
    for (const slot of SLOTS) {
      const bought = await post(request, '/api/skins/buy', who.token, { skinId: skin(set, slot) });
      expect(bought.status).toBe(200); lastBalance = bought.data.balance;
      expect((await post(request, '/api/skins/equip', who.token, { skinId: skin(set, slot) })).status).toBe(200);
    }
    const duplicate = await post(request, '/api/skins/buy', who.token, { skinId: skin(set, 'outfit') });
    expect(duplicate.status).toBe(200); expect(duplicate.data.purchased).toBe(false); expect(duplicate.data.balance).toBe(lastBalance);
    await who.page.evaluate(registry => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.testHalloween', 'off'); localStorage.setItem('gc.testIslandAssets',JSON.stringify(registry)); }, models);
    await who.page.reload();
    const worn = SLOTS.map((slot) => part(set, slot));
    await expect.poll(() => who.page.evaluate(() => window.PlazaDebug?.()?.wardrobe), { timeout: 90000 }).toEqual(expect.arrayContaining(worn));
    const asset = await who.page.evaluate((p) => window.PlazaDebug().assets.wearing.find((w) => w.parts.includes(p)), worn[0]);
    expect(asset.meshes.low).toBe(asset.meshes.high);
  }
  await expect.poll(() => a.page.evaluate((p) => window.PlazaDebug().assets.wearing.some((w) => w.parts.includes(p)), part('coral', 'outfit')), { timeout: 30000 }).toBe(true);
  await a.page.evaluate(() => window.PlazaDebug().holdQuality(0));
  // Use a known clear ground approach, and publish it before the local debug warp.
  const far = (await get(request,'/api/test/island/events',b.token)).data.events.find(e=>e.type==='berry' && Math.hypot(e.x,e.z)>50);
  await b.page.evaluate(at=>window.PlazaWarp(at.x,at.z),far); // re-enter there, rather than walking a segment through the other player
  const placed = await post(request,'/api/plaza/state',b.token,{...far,yaw:0,moving:false}); expect(placed.status).toBe(200);
  await b.page.evaluate(at=>window.PlazaDebug().teleport(at.x,at.z),placed.data);
  await expect.poll(() => a.page.evaluate((p) => window.PlazaDebug().assets.wearing.some((w) => w.parts.includes(p) && !w.high), part('coral', 'outfit')), { timeout: 30000 }).toBe(true);
  await a.page.reload();
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug?.()?.wardrobe), { timeout: 90000 }).toEqual(expect.arrayContaining([part('tide', 'outfit'), part('tide', 'hat')]));
  expect((await post(request, '/api/skins/equip', a.token, { game: 'avatar', slot: 'hat', skinId: null })).status).toBe(200);
  await a.page.reload(); // API setup bypasses the shop handler's refreshPlazaAvatar.
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug?.()?.wardrobe), { timeout: 90000 }).toEqual(expect.arrayContaining([part('tide', 'outfit')]));
  expect(await a.page.evaluate(() => window.PlazaDebug().wardrobe)).not.toContain(part('tide', 'hat'));
  for (const who of [a, b]) { await expectNoScriptError(who.page); await who.context.close(); }
});
const { staticGlb, riggedGlb } = require('../../test-support/gltf-fixture.js');

// v1.10.15 고품질 에셋 파이프라인 in the real island: with nothing registered nothing extra is loaded and everything
// stays procedural; a registered model is fetched once however many targets use it and swapped in (structures keep
// their doors and collision, characters play Idle/Walk/Run); a missing or broken model, a disabled entry or a loader
// that cannot load leaves only that target procedural and the island playable. Test entries come from localStorage
// gc.testIslandAssets (automated browsers only); the model files are generated and served by the route below.
test.skip(({ isMobile }) => isMobile, 'PC 전용 검증');
test.describe.configure({ mode: 'default' }); // 3D pages one after another, like plaza.spec

const BOX = '/assets/island/__e2e/box.glb';
const RIG = '/assets/island/__e2e/rig.glb';
const BOX2 = '/assets/island/__e2e/box-winter.glb';
const debug = (page) => page.evaluate(() => { const d = window.PlazaDebug(); return d && { running: d.running, assets: d.assets, doors: d.doors, x: d.x, z: d.z, near: d.near }; });

async function island(browser, request, label, registry, { failLoader = false } = {}) {
  const hits = {};
  const code = [], errors = [], shaderErrors = [];
  const nulls = Object.fromEntries(Object.keys(require('../../public/plaza/island-assets').REGISTRY).map(id => [id, null]));
  const own = registry === 'none' ? nulls : registry?.__only ? (({ __only, ...rest }) => ({ ...nulls, ...rest }))(registry) : registry;
  // Install routes and the selected registry before the first island starts. A full
  // default island followed by a reload doubles setup and competes with the observer.
  const who = await shopper(browser, request, label, 0, 'male', async context => {
    await context.addInitScript(r => {
      if (!/^https?:$/.test(location.protocol)) return; // the guest handoff starts on an opaque about:blank document
      localStorage.removeItem('gc.testClassic');
      if (r && !localStorage.getItem('gc.testIslandAssets')) localStorage.setItem('gc.testIslandAssets', JSON.stringify(r));
    }, own);
    await context.route('**/assets/island/__e2e/**', (route) => {
      const url = new URL(route.request().url()).pathname; hits[url] = (hits[url] || 0) + 1;
      if (url === BOX) return route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: staticGlb() });
      if (url === RIG) return route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: riggedGlb() });
      if (url === BOX2) return route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: staticGlb() });
      if (url.endsWith('broken.glb')) return route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: Buffer.from('glTF but not really') });
      return route.fulfill({ status: 404, body: 'not found' });
    });
    context.on('request', (r) => { if (/asset-loader\.js|\/vendor\/three\/addons\//.test(r.url())) code.push(new URL(r.url()).pathname); });
    if (failLoader) await context.route('**/plaza/asset-loader.js*', (route) => route.fulfill({ status: 500, body: 'no' }));
    context.on('page', page => {
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error' && /THREE|shader|GLSL|WebGLProgram/.test(m.text())) shaderErrors.push(m.text()); });
    });
  });
  const { page } = who;
  // shopper already waits for the lobby, which opens after GameBoot.ready and
  // the asynchronous session request. Check the actual scene, without rechecking it. (CI 2차: first the island's own
  // signal that it is shown -- ISLAND_BOOT_FAILURE on CI was a scene still coming up after 15 s (no failure, lobby still
  // in front); a real start failure still fails here, with its diagnostics)
  try { await expect.poll(() => page.evaluate(() => Boolean(window.PlazaDebug?.()?.running || window.PlazaDiagnostics)).catch(() => false), { timeout: 60000 }).toBe(true); await expect(page.locator('#plazaStage canvas.plazaCanvas')).toBeVisible(); }
  catch (error) {
    console.log('ISLAND_BOOT_FAILURE', await page.evaluate(() => ({
      lobbyHidden: document.getElementById('lobbyView')?.classList.contains('hidden'),
      plazaClasses: document.getElementById('plazaStage')?.className,
      plazaError: document.getElementById('plazaError')?.textContent,
      diagnostics: window.PlazaDiagnostics || null,
      sceneReady: Boolean(window.PlazaDebug?.()), readyState: document.readyState,
    })));
    throw error; // keep the original deadline/failure; no automatic reload or timeout increase
  }
  await expect.poll(() => debug(page).then((d) => d?.running), { timeout: 10000 }).toBe(true);
  return { ...who, hits, code, errors, shaderErrors };
}

// the island still plays: walking, a facility hint, Space opens its window
async function stillPlays(page) {
  const before = await debug(page);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => before.z - (await debug(page)).z, { timeout: 10000 }).toBeGreaterThan(0.3);
  await page.keyboard.up('KeyW');
  await page.evaluate(() => window.PlazaDebug().place('records')); // (v1.10.92: the shops are inside the 백화점 now)
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 전적관');
  await page.keyboard.press('Space');
  await expect(page.locator('#plazaDialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#plazaDialog')).toBeHidden();
}

let proceduralDoors = null;

test('관공서 실물 High/Low: 기단 보정 뒤 주야간 재질 렌더링과 카메라 안전', async ({ browser, request }) => {
  test.setTimeout(120000);
  const { REGISTRY } = require('../../public/plaza/island-assets');
  for (const low of [false, true]) {
    const entry = REGISTRY['facility.townhall'];
    const a = await island(browser, request, low ? '관공서Low' : '관공서High', { __only: true,
      'facility.townhall': { ...entry, url: low ? entry.low.url : entry.url, low: null } });
    await a.page.evaluate(() => { const d = window.PlazaDebug(), p = window.IslandTerrain.townhallWorld(0, 11); d.teleport(p.x, p.z); d.setCamYaw(Math.PI); });
    await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().assets.shown['facility.townhall']), { timeout: 30000 }).toBe('model');
    for (const night of [true, false]) {
      await a.page.evaluate(on => window.PlazaDebug().halloween.set(on), night);
      await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().halloween.on())).toBe(night);
      await a.page.waitForTimeout(300); // compile/render the changed material rather than only inspect loader state
      /* (결정 328: the hall may fade whole when it hides me -- the 2회차 1 「never」 no longer) */
    }
    expect(a.shaderErrors).toEqual([]); expect(a.errors).toEqual([]); await expectNoScriptError(a.page); await a.context.close();
  }
});

test('길가 장식과 실물 4계절 회전', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const { REGISTRY } = require('../../public/plaza/island-assets');
  const a = await island(browser, request, '길가', { __only: true, 'deco.layer.edge': REGISTRY['deco.layer.edge'] });
  const sample = () => a.page.evaluate(() => {
    const d = window.PlazaDebug(); return { environment: d.environment, quality: d.quality, batches: d.assets.batches };
  });
  await expect.poll(sample).toMatchObject({ environment: { edgeDecor: { grass: 0 } } });
  const before = await sample(); if (!before.environment.edgeDecor.painted) expect(before.environment.edgeDecor.tiles).toBeGreaterThan(0); /* (painted walks: no border pieces) */
  expect(before.environment.edgeDecor.flowers).toBeGreaterThan(0); expect(before.environment.edgeDecor.seasonal).toBeGreaterThan(0);
  await expect.poll(async () => (await sample()).batches.find(b => b.ids.includes('deco.layer.edge'))?.placed).toBe(true);
  for (const day of [0, 1]) { /* (v1.10.270 시험 정리: one turn -- the seasons' order round the zones is island-calendar's unit tests') */
    await a.page.evaluate(day => window.PlazaDebug().setSeasonDay(day), day);
    await expect.poll(async () => {
      const batch = (await sample()).batches.find(b => b.ids.includes('deco.layer.edge'));
      return Object.values(batch?.zones || {}).every(z => z.url?.includes(`layer_${z.look}_edge.glb`));
    }).toBe(true);
  }
  await expectNoScriptError(a.page); expect(a.errors).toEqual([]); await a.context.close();
});

test('동작 줄이기의 정적 환경과 배경 탭 화질 표본 격리', async ({ browser, request }) => {
  test.setTimeout(90000); // a 3D island page: 16~24 s on CI, near the 30 s default
  const a = await island(browser, request, '정적환경', { __only: true });
  const sample = () => a.page.evaluate(() => {
    const d = window.PlazaDebug(); return { environment: d.environment, quality: d.quality };
  });
  await a.page.emulateMedia({ reducedMotion: 'reduce' });
  // (사용자 「파도가 전혀 안 움직여」: the water never stops, only slower -- the ripple lines and the glinting wobble off)
  await expect.poll(async () => {
    const { environment } = await sample();
    return { calmWater: environment.water.lines === 0 && environment.water.ripple === 0, bodyScale: environment.ambient.bodyScale };
  }).toEqual({ calmWater: true, bodyScale: 1 });
  const shore = (await sample()).environment.water.shore;
  await expect.poll(async () => (await sample()).environment.water.shore).toBeGreaterThan(shore + 0.2);
  // the menu's 「끔」 over the device's setting: lines and ripple back
  await a.page.evaluate(() => window.PlazaDebug().setMotionMode('off'));
  await expect.poll(async () => (await sample()).environment.water.ripple).toBe(1);
  await a.page.evaluate(() => window.PlazaDebug().setMotionMode('auto'));
  await expect.poll(async () => (await sample()).environment.water.ripple).toBe(0);
  // (v1.10.290 6: 자동 stepping says so once a day; the counts 문제 기록 sends)
  await a.page.evaluate(() => { localStorage.setItem('gc.testQualityNote', '1'); localStorage.removeItem('gc.qualityNote'); const D = window.PlazaDebug(); D.holdQuality(2); D.holdQuality(null); D.autoTier(1); /* (from 「높음」, whatever 자동 did before) */ });
  await expect(a.page.locator('#toast')).toContainText('「중간」으로 바꿨어요');
  expect(await a.page.evaluate(() => { window.PlazaDebug().autoTier(0); const d = window.PlazaDebug(); return { changes: d.qualityChanges >= 2, note: localStorage.getItem('gc.qualityNote')?.length }; })).toEqual({ changes: true, note: 10 });
  { // (v1.10.314 렉 줄이기: ☰ 「그리기 해상도」 -- a fixed share of the pixels, kept on this device; 자동 by the tier again)
    const pick = (v) => a.page.evaluate((v) => { const s = document.getElementById('renderScaleSelect'); s.value = v; s.dispatchEvent(new Event('change')); }, v);
    const ratio = () => a.page.evaluate(() => window.PlazaDebug().perf().pixelRatio);
    await a.page.evaluate(() => window.PlazaDebug().holdQuality(2)); const full = await ratio();
    await pick('70'); await expect.poll(ratio).toBeCloseTo(full * 0.7, 2); expect(await a.page.evaluate(() => localStorage.getItem('gc.renderScale'))).toBe('70');
    await pick('auto'); await expect.poll(ratio).toBeCloseTo(full, 2);
  }
  const before = await a.page.evaluate(() => {
    const d = window.PlazaDebug(); d.holdQuality(2); d.holdQuality(null);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'));
    return d.environment;
  });
  await a.page.clock.install();
  for (let i = 0; i < 4; i++) await a.page.clock.fastForward(1000);
  const after = await sample(); expect(after.quality).toBe(2);
  expect(after.environment.ambient).toEqual(before.ambient); // (not the water: it keeps moving, slowly, with 움직임 줄이기 too)
  await a.page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await expectNoScriptError(a.page); expect(a.errors).toEqual([]); await a.context.close();
});

test('동작 줄이기에서도 수동 시점과 이동 유지', async ({ browser, request }) => {
  test.setTimeout(90000); // a 3D island page: 16~24 s on CI, near the 30 s default
  const a = await island(browser, request, '정적입력', { __only: true });
  await a.page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().environment.ambient.bodyScale)).toBe(1);
  await a.page.clock.install();
  // (439: the frames right after install still carry the real clock's last time -- run the fake one first, or the press can land
  // before the loop is on it and the view never moves: 1 in 4~8 locally, main too)
  await a.page.clock.runFor(300);
  await a.page.locator('#plazaStage').focus();
  const before = await a.page.evaluate(() => { const d = window.PlazaDebug(); return { pitch: d.camPitch, x: d.x, z: d.z }; });
  await a.page.keyboard.down('ArrowUp'); await a.page.clock.runFor(400); await a.page.keyboard.up('ArrowUp'); /* (439: runFor, every frame in the 400 ms -- fastForward fired each one once: two or three steps under load, 0.12 m) */
  const camera = await a.page.evaluate(() => { const d = window.PlazaDebug(); return { pitch: d.camPitch, goal: d.pitchGoal }; });
  expect(camera.pitch).toBeLessThan(before.pitch); expect(camera.pitch).toBe(camera.goal);
  await a.page.keyboard.down('KeyW'); await a.page.clock.runFor(400); await a.page.keyboard.up('KeyW');
  expect(await a.page.evaluate(p => { const d = window.PlazaDebug(); return Math.hypot(d.x - p.x, d.z - p.z); }, before)).toBeGreaterThan(0.2);
  await expectNoScriptError(a.page); expect(a.errors).toEqual([]); await a.context.close();
});

test('동일 URL 에셋: 변경된 크기·회전·그림자 재적용, 늦은 이전 선택 배제, 다운로드 재사용', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const a = await island(browser, request, '변환', { __only: true });
  await a.page.evaluate(async url => {
    const THREE = await import('/vendor/three/three.module.js');
    const { createIslandAssets } = await import('/plaza/asset-loader.js');
    const root = new THREE.Group(), holder = new THREE.Group(), procedural = new THREE.Group();
    root.add(holder); holder.add(procedural);
    const registry = { probe: { url, scale: 1, rotationY: 0, shadows: true } };
    const loader = createIslandAssets({ registry }); loader.attach('probe', holder, procedural);
    window.__attachmentProbe = { holder, procedural, registry, loader };
  }, BOX);
  const pose = () => a.page.evaluate(() => {
    const p = window.__attachmentProbe, o = p.holder.children.find(c => c !== p.procedural);
    let shadows = false; o?.traverse(m => { if (m.isMesh && m.castShadow) shadows = true; });
    return o ? { scale: o.scale.x, turn: o.rotation.y, shadows, fallback: p.procedural.visible } : null;
  });
  await expect.poll(pose).toMatchObject({ scale: 1, turn: 0, shadows: true, fallback: false });
  await a.page.evaluate(() => {
    const p = window.__attachmentProbe;
    p.registry.probe = { ...p.registry.probe, scale: 1.4, rotationY: 0.5 }; p.loader.setDay(1);
    p.registry.probe = { ...p.registry.probe, scale: 0.7, rotationY: 1.2, shadows: false }; p.loader.setDay(2);
  });
  await expect.poll(pose).toMatchObject({ scale: 0.7, turn: 1.2, shadows: false, fallback: false });
  expect(a.hits[BOX]).toBe(1);
  await a.page.evaluate(() => { window.__attachmentProbe.loader.dispose(); delete window.__attachmentProbe; });
  expect(a.errors).toEqual([]); await a.context.close();
});

test('등록 없음: 로더를 받지 않고 모든 대상이 코드 생성형, 섬은 그대로 동작한다', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const a = await island(browser, request, '에셋없음', 'none');
  const d = await debug(a.page);
  expect(d.assets).toMatchObject({ registered: [], loader: 'none' });
  expect(a.code).toEqual([]); // neither the loader module nor GLTFLoader was fetched
  proceduralDoors = d.doors;
  await stillPlays(a.page);
  expect(a.errors).toEqual([]);
  await expectNoScriptError(a.page);
  await a.context.close();
});

test('등록 + 성공: 같은 모델은 여러 대상이 써도 한 번만 받고, 구조물은 문·충돌을 그대로 두고, 캐릭터는 Idle/Walk/Run을 재생한다', async ({ browser, request }) => {
  test.setTimeout(90000); // a 3D island page with models: 25-30 s on a CI runner, near the 30 s default
  const a = await island(browser, request, '에셋성공', {
    __only: true,
    'facility.townhall': { url: BOX, scale: 2 },
    'cottage': { url: BOX, lod: [{ url: BOX, distance: 40 }] },
    'character.player': { url: RIG, animations: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
  });
  const { page } = a;
  await expect.poll(async () => (await debug(page)).assets.shown, { timeout: 10000 })
    .toMatchObject({ 'facility.townhall': 'model', cottage: 'model', 'character.player': 'model' });
  const d = await debug(page);
  expect(d.assets.loader).toBe('ready');
  expect(d.assets.files).toMatchObject({ [BOX]: 'loaded', [RIG]: 'loaded' });
  expect(a.hits).toEqual({ [BOX]: 1, [RIG]: 1 }); // one download each: the town hall, the cottages (two LOD levels) and me
  expect(d.assets.lods).toBe(require('../../public/plaza/island-terrain.js').COTTAGES.length); // (지금 섬 9, 달마루섬 10)
  expect(a.code).toEqual(expect.arrayContaining(['/plaza/asset-loader.js', '/vendor/three/addons/loaders/GLTFLoader.js', '/vendor/three/addons/utils/SkeletonUtils.js']));
  if (proceduralDoors) expect(d.doors).toEqual(proceduralDoors); // doors (and with them interaction) are the game's, not the model's

  // my character: Idle standing, Walk while the arrow is held, back to Idle -- through the mixer, cross-faded
  const gait = () => page.evaluate(() => window.PlazaDebug().gait);
  await expect.poll(gait).toBe('idle');
  await page.keyboard.down('KeyW');
  await expect.poll(gait).toBe('walk');
  await page.keyboard.up('KeyW');
  await expect.poll(gait).toBe('idle');
  await stillPlays(page);
  expect(a.errors).toEqual([]);
  await expectNoScriptError(page);
  await a.context.close();
});

test('실패·비활성화: 없는 파일·손상된 파일·꺼진 등록은 그 대상만 코드 생성형으로 남고 섬은 계속 동작한다', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const a = await island(browser, request, '에셋실패', {
    __only: true,
    'facility.townhall': { url: '/assets/island/__e2e/missing.glb' },
    'facility.store': { url: '/assets/island/__e2e/broken.glb' }, // (v1.10.92: the 백화점's building)
    'facility.records': { url: BOX, enabled: false },
    'cottage': { url: BOX },
  });
  const { page } = a;
  await expect.poll(async () => (await debug(page)).assets.shown, { timeout: 10000 })
    .toMatchObject({ 'facility.townhall': 'procedural', 'facility.store': 'procedural', cottage: 'model' });
  const files = (await debug(page)).assets.files;
  expect(files[BOX]).toBe('loaded');
  expect(files['/assets/island/__e2e/missing.glb']).toMatch(/^failed/);
  expect(files['/assets/island/__e2e/broken.glb']).toMatch(/^failed/);
  expect(a.hits['/assets/island/__e2e/missing.glb']).toBe(1); // tried once, not again and again
  await stillPlays(page);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

test('로더 자체를 받지 못해도 모든 대상이 코드 생성형으로 남고 섬은 계속 동작한다', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const a = await island(browser, request, '로더실패', { 'facility.townhall': { url: BOX } }, { failLoader: true });
  await expect.poll(async () => (await debug(a.page)).assets.loader, { timeout: 10000 }).toBe('failed');
  expect(a.hits).toEqual({});
  await stillPlays(a.page);
  await a.context.close();
});

// v1.10.17 nature and plaza props
// v1.10.28: with a model, every copy at every distance is the model (no procedural copies left); without a Low file
// (here it is missing) the full model is used far away too
test('자연물 묶음: 같은 모델 1회 다운로드로 수십 그루를 기존 자리·회전·크기에 배치하고, 모든 거리에서 모델(Low 없으면 High), 실패한 종류는 코드 생성형, 소품도 교체된다', async ({ browser, request }) => {
  test.setTimeout(90000); // (CI 2차: the island's start alone may take up to 60 s on a busy runner)
  const a = await island(browser, request, '자연물', {
    __only: true,
    'nature.tree.round': { url: BOX, scale: 1.5, low: { url: '/assets/island/__e2e/missing-low.glb' } },
    'nature.flower': { url: BOX, scale: 0.2 },
    'nature.bush': { url: '/assets/island/__e2e/missing-bush.glb' },
    'prop.bench': { url: BOX },
  });
  const { page } = a;
  const batches = async () => (await debug(page)).assets.batches || [];
  await expect.poll(async () => (await batches()).filter((b) => b.placed).length, { timeout: 15000 }).toBeGreaterThanOrEqual(2);
  const list = await batches();
  const tree = list.find((b) => b.ids[0] === 'nature.tree.round');
  expect(tree.placed).toBe(true);
  expect(tree.copies).toBeGreaterThan(20); // every round tree on the island
  expect(tree.parts).toBe(1); // a plain-coloured model: flattened into one part, one draw call per square
  expect(tree.procedural).toBe(0); // no copy is drawn procedural, near or far
  expect(tree.low).toBe(null); // the Low file failed: High everywhere
  // next to one of them (the model distance shrinks on a slow machine's lower quality tiers)
  await page.evaluate(([x, z]) => window.PlazaDebug().teleport(x + 1.5, z + 1.5), tree.at);
  await expect.poll(async () => (await batches()).find((b) => b.ids[0] === 'nature.tree.round').near).toBeGreaterThan(0);
  const flowers = list.filter((b) => b.ids.includes('nature.flower')); // v1.10.29: one list per colour, all on the general entry here
  expect(flowers.length).toBe(5);
  for (const f of flowers) expect(f.placed).toBe(true);
  for (const bush of list.filter((b) => b.ids[0].startsWith('nature.bush'))) expect(bush.placed).toBe(false); // missing file: procedural
  const shown = (await debug(page)).assets.shown;
  expect(shown['nature.bush']).toBe('procedural');
  expect(shown['prop.bench']).toBe('model');
  expect(a.hits[BOX]).toBe(1); // trees, flowers and the four benches share one download
  if (proceduralDoors) expect((await debug(page)).doors).toEqual(proceduralDoors);
  await stillPlays(page);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

// v1.10.27 게임 아일랜드 4계절 동시 존재·일일 회전: every copy shows its zone's season today; the next day every season
// is one zone further clockwise (the files stay the same, each fetched once); a season without a file leaves that
// zone's copies procedural; back to automatic, the day is the server clock's
test('계절 구역: 구역마다 그날의 계절 파일, 다음 날은 시계방향으로 한 구역씩 이동, 파일 없는 계절은 코드 생성형', async ({ browser, request }) => {
  test.setTimeout(process.env.CI ? 120000 : 60000); /* (CI 2차: the island's start alone may take 60 s on the runner) */
  // one bush model alone (the whole registry is the next test's) -- bushes stand in every zone (3회차 8: the round rocks,
  // only on settled ground now, are in two zones that do not touch, and one zone clockwise had nothing to compare)
  const a = await island(browser, request, '계절', { __only: true, 'nature.bush.0': { seasons: { spring: BOX, winter: BOX2 }, scale: 0.6 } });
  const { page } = a;
  await page.evaluate(() => window.PlazaDebug().halloween.set(false)); // v1.10.41: rocks only -- October's decor would slow a software-rendered runner
  const rock = async () => ((await debug(page)).assets.batches || []).find((b) => b.ids[0] === 'nature.bush.0');
  await expect.poll(async () => (await debug(page)).assets.loader, { timeout: 15000 }).toBe('ready');
  const expectDay = async (day) => {
    await page.evaluate((d) => window.PlazaDebug().setSeasonDay(d), day);
    await expect.poll(async () => (await debug(page)).assets.day).toBe(day);
    await expect.poll(async () => (await rock())?.placed).toBe(true);
    const zones = (await rock()).zones;
    const looks = await page.evaluate((d) => [-1, 0, 1, 2, 3].map((zone) => window.IslandTerrain.zoneSeason(zone, d) || window.AssetPipeline.NEUTRAL_LOOK), day);
    expect(Object.keys(zones).length).toBeGreaterThanOrEqual(3); // bushes all round the island
    for (const [zone, z] of Object.entries(zones)) {
      expect(z.look).toBe(looks[Number(zone) + 1]);
      expect(z.url).toBe(z.look === 'spring' ? BOX : z.look === 'winter' ? BOX2 : null); // no file: procedural
    }
    return zones;
  };
  const day0 = 20736;
  const first = await expectDay(day0);
  if (first[0]) expect(first[0].look).toBe('spring');
  const next = await expectDay(day0 + 1);
  for (const zone of [0, 1, 2, 3]) if (first[zone] && next[(zone + 1) % 4]) expect(next[(zone + 1) % 4].look).toBe(first[zone].look); // one zone clockwise
  const cycle = await expectDay(day0 + 4); // back where it started
  for (const zone of Object.keys(first)) expect(cycle[zone].look).toBe(first[zone].look);
  expect(a.hits[BOX]).toBe(1); expect(a.hits[BOX2]).toBe(1); // each file once, however often the day changes
  // back to the automatic day: the server clock's Seoul date
  await page.evaluate(() => window.PlazaDebug().setSeasonDay(null));
  const today = await page.evaluate(() => window.PlazaDebug().seasonDay());
  await expect.poll(async () => (await debug(page)).assets.day).toBe(today);
  await stillPlays(page);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

// v1.10.32 해상 볼거리: a boat crossing out at sea, gulls wheeling over the water, dolphins leaping -- all past the
// coast (never on the island), placed where the default camera shows them
test('해상 볼거리: 바다의 배, 바다 위 갈매기 떼, 돌고래 — 섬과 플레이 영역 밖, 기본 시점 화면 안', async ({ browser, request }) => {
  test.setTimeout(240000);
  const a = await island(browser, request, '바다구경', { __only: true, 'sea.boat': { url: BOX }, 'sea.gull': { url: BOX }, 'sea.dolphin': { url: BOX }, 'sea.splash': { url: BOX } });
  const { page } = a;
  await expect.poll(async () => (await debug(page)).assets.loader, { timeout: 30000 }).toBe('ready');
  // on the east beach, the open sea before it (the harbour is south); 달마루섬: the east arm's outer beach, looking out to sea
  await page.evaluate((DAL) => { if (!DAL) return window.PlazaWarp(98, 0); window.PlazaWarp(142.5, 82.2); window.PlazaDebug().setCamYaw(-2.012); }, Boolean(require('../../public/plaza/island-terrain.js').dalmaru));
  const sights = () => page.evaluate(() => ({ at: window.PlazaDebug().sea.at(), me: { x: window.PlazaDebug().x, z: window.PlazaDebug().z } }));
  const out = (p) => page.evaluate(([x, z]) => window.IslandTerrain.coastDist(x, z), [p.x, p.z]);
  for (const kind of ['boat', 'gulls', 'dolphins']) {
    await expect.poll(() => page.evaluate((k) => window.PlazaDebug().sea.show(k) || window.PlazaDebug().sea.active().includes(k), kind), { timeout: 20000 }).toBe(true);
  }
  await expect.poll(async () => { const s = await sights(); return ['boat', 'gulls', 'dolphins'].every((k) => (s.at[k] || []).length > 0); }, { timeout: 20000 }).toBe(true);
  const { at, me } = await sights();
  for (const p of at.boat) { expect(Math.hypot(p.x - me.x, p.z - me.z)).toBeGreaterThan(15); expect(await out(p)).toBeLessThan(-4); }
  for (const p of at.gulls) { expect(p.y).toBeGreaterThan(2); expect(await out(p)).toBeLessThan(0); }
  for (const p of at.dolphins) { expect(Math.hypot(p.x - me.x, p.z - me.z)).toBeGreaterThan(14); expect(await out(p)).toBeLessThan(-5); }
  const inPicture = await page.evaluate((list) => list.map(([x, y, z]) => window.PlazaDebug().sea.inPicture(x, y, z)), [...at.boat, ...at.gulls, ...at.dolphins].map((p) => [p.x, p.y, p.z]));
  expect(inPicture.filter(Boolean).length).toBeGreaterThan(0); // chosen where the default picture shows the sea (the gulls wheel in and out of it)
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/sea.png` });
  await page.evaluate(() => window.PlazaDebug().setCamYaw(0)); // (the arrows walk screen-relative)
  await stillPlays(page);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

// v1.10.32 겨울 지붕 눈: the houses and facilities standing in today's winter zone wear snow on their roofs (the made
// snowcap of their roof's kind, laid over that roof), the others none; the next day winter is one zone further and the
// snow goes with it
test('겨울 지붕 눈: 그날 겨울 구역의 집·시설만 지붕 모양에 맞춘 눈, 다음 날 구역 회전에 따라 이동', async ({ browser, request }) => {
  test.setTimeout(240000);
  const a = await island(browser, request, '지붕눈', null);
  const { page } = a;
  await expect.poll(async () => (await debug(page)).assets.loader, { timeout: 30000 }).toBe('ready');
  const roofs = async () => (await debug(page)).assets.attaches.filter((x) => x.snow !== undefined);
  const check = async (day) => {
    await page.evaluate((d) => window.PlazaDebug().setSeasonDay(d), day);
    await expect.poll(async () => { const w = (await roofs()).filter((r) => r.look === 'winter'); return w.length > 0 && w.every((r) => ['flat', 'gable', 'round'].includes(r.snow)); }, { timeout: 90000 }).toBe(true); // the buildings in first
    const list = await roofs();
    expect(list.filter((r) => r.look === 'winter').length).toBeGreaterThan(0);
    for (const r of list.filter((x) => x.look !== 'winter')) expect(['none', 'hidden']).toContain(r.snow);
    return list;
  };
  // (the first day from 20736 whose winter zone and the next day's both hold buildings -- 달마루섬's stand in two zones of four)
  const day0 = await page.evaluate(() => { const t = window.IslandTerrain; const b = [...t.COTTAGES, ...Object.values(t.SPOTS)]; const w = (d) => b.some((x) => t.zoneSeason(t.seasonZoneAt(x.x, x.z), d) === 'winter'); for (let d = 20736; d < 20744; d += 1) if (w(d) && w(d + 1)) return d; return 20736; }); // any day: 20736 % 4 === 0, zone k shows season k (north spring, east summer, south autumn, west winter)
  const first = await check(day0);
  const kinds = new Set(first.filter((r) => r.look === 'winter').map((r) => r.snow));
  const next = await check(day0 + 1);
  const winterOf = (list) => new Set(list.filter((r) => r.look === 'winter').map((r) => r.zone));
  expect([...winterOf(next)]).toEqual([...winterOf(first)].map((z) => (z + 1) % 4)); // one zone clockwise
  expect(next.some((r) => r.snow === 'hidden')).toBe(true); // yesterday's winter roofs let go of theirs
  void kinds;
  if (process.env.SHOT_DIR) { // the village in its winter, for whoever runs this locally
    const shot = await page.evaluate((d0) => { const t = window.IslandTerrain; const c = t.COTTAGES[2]; for (let d = d0; d < d0 + 4; d += 1) if (t.zoneSeason(t.seasonZoneAt(c.x, c.z), d) === 'winter') return { d, x: c.x, z: c.z }; return null; }, day0);
    await page.evaluate((d) => window.PlazaDebug().setSeasonDay(d), shot.d);
    await page.evaluate(([x, z]) => window.PlazaWarp(x - 2, z - 9), [shot.x, shot.z]); await page.waitForTimeout(6000);
    await page.screenshot({ path: `${process.env.SHOT_DIR}/roof-snow.png` });
  }
  await stillPlays(page);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

// v1.10.18/19 the registered models, as players get them, from the game resource pack (Cache Storage), once each.
// v1.10.27: all four seasons are on the island at once -- the trees and shrubs of every season are loaded, the gazebo
// shows its zone's season, the plaza's benches and flower beds (neutral) the plain summer files
test('운영 등록부: 사계절 나무·관목이 모두 쓰이고, 정자는 그 구역의 계절, 광장 소품은 중립(여름) 파일, 섬은 그대로 동작한다', async ({ browser, request }) => {
  test.setTimeout(240000); // every island model (all four seasons, High and Low) on a software renderer, then a whale's breach
  /* (12-01: in December the winter decor's files come in too -- the island's decor held 「off」 here, back to 「auto」 after) */
  const admin = await adminToken(request); expect((await post(request, '/api/admin/island/decor', admin, { mode: 'off' })).status).toBe(200);
  try {
  const a = await island(browser, request, '운영모델', null);
  const { page } = a;
  // 관리실: admins only; the whale only now and then (below); a wardrobe part only on whoever wears it, a find's prop only
  // where that find is, the pulled weed only in a hand; native transformations only after a complete set (native-assets.spec)
  const ids = (await page.evaluate(() => Object.keys(window.IslandAssets.REGISTRY))).filter((id) => id !== 'facility.admin' && id !== 'character.player211' /* (211: only with ?body=211) */ && id !== 'character.player226' && id !== 'character.player228' && !id.startsWith('wear226.') /* (545: this spec on the old body -- the new one in new-body-226.spec) */ && id !== 'nature.bush' /* (G2: both bush kinds their own entries now -- the general one only a fallback) */ && !id.startsWith('land.') /* (113: registered, placed in G4a/G4b) */ && !id.startsWith('ground.tallgrass.') /* (1.10.337 사용자 111A: registered, no longer placed -- small wild flowers in their places) */ && !id.startsWith('pilot.') /* (v1.10.275 그래픽 시범: off in tests) */ && !/^(furn|shop|pet|petshop|bike|shield|home|insect|jail|museum|event|gather|harvest|story|xmas|snow|snowman|newyear|roof|den|decay|bug)./.test(id) /* (1.10.348: decay, bug -- only on a worn house) */ && !id.startsWith('mall.') /* (v1.10.211: the 백화점's floors -- inside, and the roof) */ && !id.startsWith('project.') && !id.startsWith('yard.') /* (v1.10.225: a yard's pieces only where one is placed) */ /* (v1.10.222: a project's pieces only at its works or open -- island-projects.spec) */ && !/^character.walker.[a-z_]+_(work|off)$/.test(id) /* (204: detective_oh's two looks too) */ && id !== 'character.farmer' /* (v1.10.213: the islanders' two looks -- at posts in rooms, this week's stories, the day off from the roster; the farmer's old model only if 한들's is not there) */ /* (E1: the festival's stall and goods show only during a festival, the trophies in houses; X1: the Christmas pieces too) */ && !['mall.floor2', 'mall.elevator', 'mall.floor2_sign', 'sign.wall' /* (간판: indoors only) */, 'sign.post' /* (I8-4 간판은 건물에만: the small places' post board -- none on the island now) */, 'together.pet_ditto', 'character.warden'].includes(id) /* (R4: the jail's room and its warden, inside) */ /* (묶음 2·2-2: the 가구점's and the 펫샵's, inside the 백화점; 3회차 21 메타몽: walks only with its owner) */ && !['sea.whale', 'sea.splash', 'sea.boat', 'sea.gull', 'sea.dolphin', 'halloween.candyBag', 'halloween.candyBasket', 'quest.fishing_rod', 'quest.watering_can', 'quest.camera_bag', 'farm.mallet', 'stocks.room' /* (v1.10.320: the 증권거래소's room, inside -- island-stocks.spec) */, 'byeolmaru.tiger', 'byeolmaru.tiger_angae' /* (1.10.376: the tigers, near 별마루섬 only -- island-tigers.spec) */, 'newisle.campfire', 'newisle.log_bench', 'newisle.log_stool' /* (1.10.423 결정 80 A: the camp's old middle set taken out -- placed nowhere now) */].includes(id) && !id.startsWith('farm.crop.') /* (v1.10.318: crops only in a yard's 텃밭 -- yard.spec) */ && !id.startsWith('quarry.') && !id.startsWith('ore.') /* (1.10.342: the ores in the hand -- not drawn yet) */ && !id.startsWith('star.') && !id.startsWith('gem.') /* (366: the gems in the hand) */ /* (366: the star fragments in the bag, the star furniture -- placed by a player in a house) */ /* (1.10.323: the ridge's 채석장, far from the start -- quarry in plaza.spec) */ && !id.startsWith('tree.harvest.') && !id.startsWith('tree.fruitLayer.') && !id.startsWith('prop.harvest.') && !id.startsWith('wear.') && !id.startsWith('character.transform.') && !id.startsWith('prop.event.') && !id.startsWith('fx.') /* (v1.10.260: the net's effects, only as it swings) */ && !id.startsWith('emote.') /* (v1.10.263: the marks, only over one who emotes) */ && !id.startsWith('npc_face.') /* (v1.10.264: an islander's expression pieces, only on its head) */ &&!id.startsWith('struct.') && !id.startsWith('fish') && !id.startsWith('good.') && !id.startsWith('village.') && !id.startsWith('winter.') && !id.startsWith('townhall3.') && !id.startsWith('plant.') /* (B 45: only where someone planted) */ && !id.startsWith('together.') && id !== 'character.guide' /* (B 47: on a birthday, at the 우체통, with the guide, the insects, the museum and pets) */ && !id.startsWith('character.clerk_') /* (B 44: inside the 민원실 only) */ /* (B 46: December or the administrator's switch only) */ && !['painter', 'stationmaster', 'busker', 'electrician', 'builder', 'librarian', 'gazebo_grandpa'].map((n) => 'character.' + n).includes(id) /* (v1.10.93: with the week's resident story only, village-quests.test) */ && !['mall.interior', 'character.storekeeper', 'character.transformer', ...['shop', 'avatar', 'faces', 'hair', 'accessories', 'dye'].map((f) => 'facility.' + f)].includes(id)); /* (v1.10.92: the shops, their keepers and the goods are inside the 백화점 -- shown once one walks in, general-store.spec) */ // Harvest is preregistered; held quest tools use the character socket, not an environmental attach.
  if (!require('../../public/plaza/island-terrain.js').dalmaru) for (let k = ids.length - 1; k >= 0; k -= 1) if (ids[k].startsWith('dalmaru.') || ids[k].startsWith('plaza.')) ids.splice(k, 1); // (달마루섬's own models: placed only on it -- 대청마당's paving too)
  // (달마루섬: its cliff fronts are shown as facility.townhall/store, their aliases; the 작명소 and the trader are indoors --
  // the 개명 신청 window and the 백화점's 노점, built on the way in; 묶음 1: 대청마당 has gardens, no planters)
  if (require('../../public/plaza/island-terrain.js').dalmaru) for (const id of ['plaza.band_ring' /* (345 네모 배치: no ring round the disc) */, 'seollal.bok_pouch', 'seollal.hanbok_rack', 'seollal.kite_deco', 'seollal.tteokguk_table' /* (344 A 설날 가게 물건: home decor bought in 설날 only -- none set out on the island) */, 'dalmaru.bridge_yunseul_high' /* (1.10.407: the wide one stands there now) */, 'dalmaru.bridge_yunseul' /* (1.10.412 L3: the west one wide too) */,'byeolmaru.fence_gate_wide' /* (1.10.408: the road gate stands there now) */, 'dalmaru.dock_boat' /* (1.10.409: the wide dock at both) */, 'dalmaru.facade_townhall', 'dalmaru.facade_mall', 'facility.naming', 'facility.trader', 'prop.planter', 'plaza.garden_long' /* (1.10.437 34141e35: both long gardens bare now -- 기록의 탑 on one, the 벼룩시장 board on the other) */]) { const k = ids.indexOf(id); if (k >= 0) ids.splice(k, 1); }
  // (「땅에 칠하는 길」: painted walks lay no path pieces -- only 대청마당's busking disc)
  if (await page.evaluate(() => window.PlazaDebug().environment.edgeDecor.painted)) for (let k = ids.length - 1; k >= 0; k -= 1) if (ids[k].startsWith('path.') && ids[k] !== 'path.junction.disc.town') ids.splice(k, 1);
  await expect.poll(async () => { const s = (await debug(page))?.assets?.shown || {}; return Object.fromEntries(ids.map((id) => [id, s[id]])); }, { timeout: 60000 }).toEqual(Object.fromEntries(ids.map((id) => [id, 'model']))); // (by id: a miss names itself)
  const d = await debug(page);
  expect(d.assets.day).toBe(await page.evaluate(() => window.PlazaDebug().seasonDay()));
  const files = Object.entries(d.assets.files).filter(([url]) => url.startsWith('/assets/island/'));
  await expect.poll(async () => Object.entries((await debug(page)).assets.files).filter(([url, state]) => url.startsWith('/assets/island/') && state !== 'loaded').length, { timeout: 60000 }).toBe(0); // v1.10.32: some come later (a winter roof's snowcap)
  // (v1.10.213 주민 근무표 A: 꽃님's and 물결's own models carry their watering can and rod -- quest.watering_can and
  // quest.fishing_rod are put in a hand only if those models are not there)
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    for (const kind of ['tree_round', 'tree_twin', 'tree_poplar', 'bush_round']) { /* (G2 assets 109: each season's own file, no far one -- 사용자 「로우 모델 넣지 마」) */
      expect(files.some(([url]) => url === `/assets/island/nature109/${season}/${kind}.glb`), `${season} ${kind}`).toBe(true);
    }
    expect(files.some(([url]) => url.startsWith('/assets/island/nature109/') && url.endsWith('_low.glb') && !url.endsWith('/plant_low.glb') /* (the ground cover's 「low plant」, its name) */ && !/\/flower_(daisy_yellow|daisy|lavender|red)_low\.glb$/.test(url) /* (316 assets 122: the four flowers' far files) */), `${season} no G2 low`).toBe(false);
  }
  const gazebo = d.assets.attaches.find((x) => x.ids.includes('facility.chat'));
  expect(gazebo.zone).toBeGreaterThanOrEqual(0);
  expect(gazebo.url).toContain(`/${gazebo.look}/gazebo_${gazebo.look}_v1.glb`);
  for (const prop of d.assets.attaches.filter((x) => (x.ids.includes('prop.bench') || x.ids.includes('prop.planter')) && x.zone !== 3)) { // (v1.10.230: 툇마루섬's little gardens take the isle's season)
    expect(prop.zone).toBe(-1); expect(prop.look).toBe('summer'); // the neutral plaza
  }
  { const benches = d.assets.batches.find((x) => x.ids.includes('prop.bench')); /* (316 ④: the plaza's benches one batch now -- the same rule, per zone) */
    expect(benches?.copies).toBeGreaterThan(0);
    for (const [zone, z] of Object.entries(benches.zones)) if (zone !== '3') { expect(zone).toBe('-1'); expect(z.look).toBe('summer'); } }
  // v1.10.29: each flower colour its own model in every season; the bridges and yard fences take their zone's season
  // Terrain changes can leave a colour absent in one zone. Check every placed colour's actual seasonal H/L pair.
  const flowers = d.assets.batches.filter((batch) => batch.ids[0].startsWith('nature.flower.'));
  expect(new Set(flowers.map((b) => b.ids[0])).size).toBe(5); /* (1.10.337 111A: the wild flowers where the tall grass stood -- more batches of three of the colours) */
  const FLOWER = ['flower_tulip', 'flower_daisy_yellow', 'flower_daisy', 'flower_lavender', 'flower_red']; /* (G2 assets 109: a colour each, its season's file, no far one) */
  for (const batch of flowers) for (const zone of Object.values(batch.zones)) {
    const colour = Number(batch.ids[0].split('.').pop());
    expect(zone.url, batch.ids[0]).toBe(`/assets/island/nature109/${zone.look}/${FLOWER[colour]}.glb`);
    expect(zone.low).toBe(colour === 0 ? null : `/assets/island/nature109/${zone.look}/${FLOWER[colour]}_low.glb`); /* (316 assets 122: the daisies, lavender and poppy have a far file; the tulip not) */
    expect(files.some(([url, state]) => url === zone.url && state === 'loaded')).toBe(true);
  }
  const bridges = d.assets.attaches.filter((x) => x.ids.includes('prop.bridge'));
  expect(bridges.length).toBe(await page.evaluate(() => { const B = window.IslandTerrain.bridges; return (typeof B === 'function' ? B() : B).filter((b) => !b.model).length; })); // (지금 섬 4; 달마루섬 2 -- 윤슬다리 is its own model)
  for (const b of bridges) expect(b.url).toBe(`/assets/island/yard-v2/${b.look}/bridge_arch.glb`); /* (111 assets: the arch bridge, its zone's season) */
  expect(d.assets.attaches.filter((x) => x.ids.includes('prop.fence')).length).toBeGreaterThanOrEqual(18); // two runs per cottage
  // Island files of every season are kept once the first entry's fill is done (468: after the entry, GameBoot.fill -- waited
  // for to the end, not loosened); complete transformations are fetched when worn.
  await page.waitForFunction(() => window.GameBoot.filled().done, null, { timeout: 180_000 });
  const cached = await page.evaluate(async () => {
    const pointer = await caches.match('/active', { cacheName: 'gc-res:meta' }); const { cache } = await pointer.json();
    return (await (await caches.open(cache)).keys()).map((r) => new URL(r.url).pathname).filter((p) => p.startsWith('/assets/island/'));
  });
  // All four seasons/colours remain available offline, including files not used by today's placement.
  for (const season of ['spring', 'summer', 'autumn', 'winter']) for (const f of FLOWER) expect(cached).toContain(`/assets/island/nature109/${season}/${f}.glb`); /* (G2: assets 109's flowers) */
  const manifest = await page.evaluate(() => window.GameBoot.manifest);
  const requiredGroups = new Set([...(manifest.required || ['core']), ...(manifest.after || [])]); /* (468: before the entry or right after it) */
  const islandAssets = manifest.assets.filter(asset => asset.url.startsWith('/assets/island/'));
  const requiredIsland = islandAssets.filter(asset => requiredGroups.has(asset.group || 'core')).map(asset => asset.url);
  expect(requiredIsland.length).toBeGreaterThan(0);
  /* (12-01: in December the first frames, before the island's decor arrives, take the winter decor -- 'island.later' files, cached once used) */
  expect(cached.filter((p) => !p.startsWith('/assets/island/winter-v1/')).sort()).toEqual(requiredIsland.slice().sort());
  const transformations = require('../../tools/assets/transformation-choices-import.json');
  const transformationPaths = transformations.files.map(file => '/assets/island/' + file.out);
  expect(new Set(transformationPaths).size).toBe(transformations.GLBs);
  // v1.10.92 포차코 (assets 42): imported with the other models (island-models.json), in the same optional group
  for (const e of require('../../tools/assets/island-models.json').files.filter((e) => e.out.startsWith('characters/ip-characters/pochacco'))) transformationPaths.push('/assets/island/' + e.out, '/assets/island/' + e.out.replace(/\.glb$/, '_low.glb'));
  const optionalTransformations = islandAssets.filter(asset => asset.group === 'island.transformations');
  expect(optionalTransformations.map(asset => asset.url).sort()).toEqual(transformationPaths.slice().sort());
  for (const asset of optionalTransformations) {
    expect(requiredGroups.has(asset.group), asset.url + ' stays optional').toBe(false);
    expect(cached, asset.url + ' is not downloaded before a set is worn').not.toContain(asset.url);
  }
  for (const [url] of files) expect(cached).toContain(url);
  const KEEP_PARTS = { 'spring.cave': 4, 'byeolmaru.sign_tiger': 2 }; /* (1.10.375 N2a-1: the cave's stone and its three see-through water pieces, kept apart; 376: 152e's board and its picture) */
  for (const b of d.assets.batches) {
    expect(b.placed).toBe(true); expect(b.parts, b.ids[0]).toBe(b.ids[0].startsWith('halloween.') ? b.parts : (KEEP_PARTS[b.ids[0]] ?? 1)); // v1.10.39: the Halloween decor keeps its glowing material apart (not flattened)
    expect(b.procedural).toBe(0); // the island never turns procedural with distance
    expect(b.near + b.far).toBe(b.copies); // every copy drawn exactly once (High or Low), no doubles
  }
  if (proceduralDoors) expect(d.doors).toEqual(proceduralDoors);
  // v1.10.29: the falling flakes are ready for every season that has them, and a whale breaches once (LoopOnce) with a
  // splash where it breaks the surface and where it falls back, then is gone
  expect(d.assets.ambient.kinds.sort()).toEqual(['autumn', 'spring', 'winter']);
  await page.evaluate(() => { const p = window.PlazaDebug(); if (window.IslandTerrain.dalmaru) { p.teleport(142.5, 82.2); p.setCamYaw(-2.012); } else { p.teleport(-70, 75); p.setCamYaw(Math.PI * 0.75); } }); // (달마루섬: the east arm's outer beach -- -70, 75 is 윤슬만)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().whale()), { timeout: 5000 }).toBe(true);
  // the clip runs on the scene's clock (a frame counts at most 0.05 s), so on a slow software-rendered runner its 6 s take longer
  await expect.poll(async () => (await debug(page)).assets.played, { timeout: 90000 }).toEqual({ 'sea.whale': 1, 'sea.splash': 2 });
  await expect.poll(async () => (await debug(page)).assets.playing, { timeout: 30000 }).toBe(0);
  await page.evaluate(() => window.PlazaDebug().setCamYaw(0)); // the arrows walk screen-relative
  await stillPlays(page);
  expect(a.errors).toEqual([]);
  await a.context.close();
  } finally { await post(request, '/api/admin/island/decor', admin, { mode: 'auto' }); }
});

// v1.10.28 섬 전체 High/Low LOD (사용자 결정 2026-10-05): the registered models as players get them -- near the player a
// tree is the full model, far away the same design simplified (never the procedural look), and the switch has a band
test('High/Low LOD: 가까운 나무는 High, 먼 나무는 같은 디자인의 Low, 경계에는 히스테리시스, 생성형으로 돌아가지 않는다', async ({ browser, request }) => {
  test.setTimeout(process.env.CI ? 120000 : 60000); /* (CI 2차: the island's start alone may take 60 s on the runner) */
  /* (G2 사용자 「로우 모델 넣지 마」: the island's nature has no Low now -- the switch, still the houses' and others', tried on
     the round tree given a stand-in far file) */
  const n109 = (f) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `/assets/island/nature109/${s}/${f}.glb`]));
  const a = await island(browser, request, 'LOD', { 'nature.tree.round': { seasons: n109('tree_round'), low: { seasons: n109('tree_twin') }, near: 35 } });
  const { page } = a;
  await page.evaluate(() => window.PlazaDebug().halloween.set(false)); // v1.10.39: trees only -- October's decor and bats would slow a software-rendered runner
  const tree = async () => ((await debug(page)).assets.batches || []).find((b) => b.ids[0] === 'nature.tree.round');
  await expect.poll(async () => (await tree())?.placed, { timeout: 30000 }).toBe(true);
  const t = await tree();
  expect(t.low).toMatch(/nature109\/[a-z]+\/tree_twin\.glb$/);
  await page.evaluate(() => window.PlazaDebug().holdQuality(2)); // a slow test machine must not change the distances mid-way
  const near = async () => page.evaluate(() => { const d = window.PlazaDebug(); return window.AssetPipeline.lodDistance(35, d.quality, true); }); /* (v1.10.290: 1.5x, a tree casts shadows -- 35 m at least) */
  // the player stands `dist` east of the first round tree
  const standAt = async (dist) => { await page.evaluate(([x, z, dd]) => window.PlazaDebug().teleport(x + dd, z), [...t.at, dist]); await page.waitForTimeout(250); };
  await standAt(2);
  await expect.poll(async () => (await tree()).first).toBe('high');
  await standAt((await near()) + 1.5); // past `near` but inside the band: stays High
  await expect.poll(async () => (await tree()).first).toBe('high');
  await standAt((await near()) * 1.1 + 3); // past the band: Low
  await expect.poll(async () => (await tree()).first).toBe('low');
  await standAt((await near()) + 1.5); // back inside the band from far: stays Low
  await expect.poll(async () => (await tree()).first).toBe('low');
  await standAt((await near()) - 2); // inside `near`: High again
  await expect.poll(async () => (await tree()).first).toBe('high');
  // across the island everything stays the model (High near, Low far), never procedural, never drawn twice
  for (const b of (await debug(page)).assets.batches) {
    expect(b.procedural).toBe(0);
    expect(b.near + b.far).toBe(b.copies);
  }
  const all = await tree();
  expect(all.far).toBeGreaterThan(0); expect(all.near).toBeGreaterThan(0);
  { const bushes = (await debug(page)).assets.batches.filter((b) => b.placed && b.ids.some((id) => /^(nature|angular)\.bush/.test(id))); /* (G2 덤불: past 60 m none drawn -- `far` the hidden ones; no Low file) */
    expect(bushes.length).toBeGreaterThan(0); expect(bushes.reduce((n, b) => n + b.far, 0)).toBeGreaterThan(0); for (const b of bushes) expect(b.low).toBe(null); }
  // v1.10.290: the cross-fade (the tests' drawing switches at once) -- on, walking off: some copies on their way, then none
  { const fade = async () => (await debug(page)).assets.fade; const before = (await fade()).started; await page.evaluate(() => window.PlazaDebug().lodFade(true));
    await standAt((await near()) * 1.1 + 3); await expect.poll(async () => (await fade()).started, { timeout: 15000 }).toBeGreaterThan(before);
    await expect.poll(async () => (await fade()).fading, { timeout: 15000 }).toBe(0); await expect.poll(async () => (await tree()).first).toBe('low');
    expect(await page.evaluate(() => window.PlazaDebug().assets.fillSame())).toBe(0); /* (Codex 281~290 #2: after a fade every batch as its own matrix makes it -- not the last one update() set) */
    await page.evaluate(() => window.PlazaDebug().lodFade(false)); }
  expect(a.errors).toEqual([]);
  await a.context.close();
});

// Independent common-avatar scenarios: prepare the saved look through the existing classic API path, then boot
// one island per case. Recreating the entire software-rendered world four times hid these assertions behind one
// shared timeout on CI. Clothing changes within a running island use the real wardrobe UI without another reload.
async function commonCharacter(browser, request, label, check) {
  const who = await shopper(browser, request, label, 2_000_000, 'female', async context => {
    await context.addInitScript(() => {
      if (!/^https?:$/.test(location.protocol) || localStorage.getItem('gc.testCommonPrepared')) return;
      localStorage.setItem('gc.testClassic', '1');
      localStorage.setItem('gc.testCommonPrepared', '1');
    });
  });
  const { page } = who;
  // Look payments use a globally unique ledger request key. Each retry creates a new account.
  const lookRequest = () => require('node:crypto').randomUUID();
  const bootFailures = [];
  page.on('pageerror', error => bootFailures.push({ script: error.message }));
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/api/') && response.status() >= 400) bootFailures.push({ path, status: response.status() });
  });
  const ready = async () => {
    await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
    try {
      await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 30000 }).toBe(true);
    } catch (error) {
      console.log('CHARACTER_BOOT_FAILURE', { failures: bootFailures, state: await page.evaluate(() => ({
        sessionSaved: Boolean(sessionStorage.getItem('gameCenterGuestSession')),
        gateVisible: !document.getElementById('gateView').classList.contains('hidden'),
        toast: document.getElementById('toast').textContent,
        sceneReady: Boolean(window.PlazaDebug?.()),
      })) });
      throw error;
    }
  };
  try {
    await check({ ...who, ready, lookRequest });
    await expectNoScriptError(page);
  } finally { await who.context.close(); }
}

characterTest('공통 캐릭터: 여성 기본형 모듈 조립과 이름표 높이', async ({ browser, request }) => {
  test.setTimeout(180000);
  await commonCharacter(browser, request, '공통기본형', async ({ page, ready }) => {
    await ready();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().wardrobe), { timeout: 90000 }).toEqual(['wear.face_eyes_cheeks', 'wear.hair_long', 'wear.female_shirt', 'wear.short_skirt', 'wear.shoes']);
    // The name tag stands just over the worn model's head (it was a fixed 2.53 over the feet).
    const tag = await page.evaluate(() => window.PlazaDebug().tagLayout);
    expect(tag.headTop).toBeGreaterThan(1.4); expect(tag.headTop).toBeLessThan(2.4);
    expect(tag.bottom - tag.headTop).toBeGreaterThan(0.05); expect(tag.bottom - tag.headTop).toBeLessThan(0.25);
  });
});

characterTest('공통 캐릭터: 기본 헤어·눈·피부 염색 저장과 실제 모델 색', async ({ browser, request }) => {
  test.setTimeout(180000);
  await commonCharacter(browser, request, '공통기본염색', async ({ page, token, ready, lookRequest }) => {
    for (const [itemId, color] of [['base_hair', 'c05'], ['eyes', 'c22'], ['skin', 's09']]) expect((await post(request, '/api/avatar/dye', token, { itemId, color, requestId: lookRequest() })).status).toBe(200);
    await ready();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().look), { timeout: 30000 }).toMatchObject({ hairColor: '#e2c27a', eyeColor: '#34507e', skinColor: '#b07a4d' });
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().wornColors), { timeout: 90000 }).toMatchObject({ hair: '#e2c27a', eyes: '#34507e', skin: '#b07a4d' });
  });
});

characterTest('공통 캐릭터: 구매 헤어·성형·아이템 염색 복원과 무지개 헤어 즉시 교체', async ({ browser, request }) => {
  test.setTimeout(180000);
  await commonCharacter(browser, request, '공통헤어성형', async ({ page, token, ready, lookRequest }) => {
    for (const id of ['avatar_hair_1', 'avatar_hair_5']) expect((await post(request, '/api/skins/buy', token, { skinId: id })).status).toBe(200);
    expect((await post(request, '/api/skins/equip', token, { skinId: 'avatar_hair_1' })).status).toBe(200);
    expect((await post(request, '/api/avatar/surgery', token, { part: 'eyes', design: 'heart', requestId: lookRequest() })).status).toBe(200);
    expect((await post(request, '/api/avatar/dye', token, { itemId: 'avatar_hair_1', color: 'c12', requestId: lookRequest() })).status).toBe(200);
    await ready();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().wardrobe), { timeout: 90000 }).toEqual(['wear.hair_twin_tail', 'wear.female_shirt', 'wear.short_skirt', 'wear.shoes', 'wear.eyes_heart']);
    expect(await page.evaluate(() => window.PlazaDebug().look.dye)).toEqual({ avatar_hair_1: '#eda3b8' });
    // The remade rainbow part replaces the current hair on this same live skeleton, retaining the heart eyes.
    await page.keyboard.press('Escape'); await page.locator('#myInfoBtn').click();
    const equipped = page.waitForResponse(response => new URL(response.url()).pathname === '/api/skins/equip' && response.request().method() === 'POST');
    await page.locator('#myInfoSkinBody button[data-skin="avatar_hair_5"]').click();
    expect((await equipped).status()).toBe(200);
    await page.locator('#myInfoCloseBtn').click();
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().wardrobe), { timeout: 90000 }).toEqual(['wear.hair_rainbow', 'wear.female_shirt', 'wear.short_skirt', 'wear.shoes', 'wear.eyes_heart']);
  });
});

// v1.10.32 캐릭터 조합 맞춤: the parts that meet where they are worn give way, from their own shapes -- the beanie's crown
// over the curls (cover), the moon pendant out over the robe's front, the long cape draped over the robe's skirt (shift),
// the ribbon tail out of the cape's cloth (slab); the boots replace the plain shoes and the robe the shirt and skirt; every
// High mesh has its Low one (a far character changes model, never loses a part); the five accessory slots at once
test('조합 맞춤: 모자-헤어 덮기, 목걸이·망토 밀어내기, 꼬리-망토, 액세서리 5칸 동시 장착, High/Low 짝', async ({ browser, request }) => {
  test.setTimeout(180000);
  const who = await shopper(browser, request, '조합맞춤', 5_000_000, 'female');
  const { page, token } = who;
  const items = ['avatar_hair_2', 'avatar_outfit_13', 'avatar_hat_6', 'avatar_cape_2', 'avatar_tail_10', 'avatar_shoes_2', 'avatar_necklace_4'];
  for (const id of items) {
    expect((await post(request, '/api/skins/buy', token, { skinId: id })).status).toBe(200);
    expect((await post(request, '/api/skins/equip', token, { skinId: id })).status).toBe(200);
  }
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 30000 }).toBe(true);
  const worn = ['wear.face_eyes_cheeks', 'wear.hair_curly', 'wear.outfit_robe', 'wear.hat_beanie', 'wear.cape_long', 'wear.tail_ribbon', 'wear.shoes_boots', 'wear.necklace_moon'];
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().wardrobe), { timeout: 90000 }).toEqual(worn);
  const mine = await page.evaluate((list) => window.PlazaDebug().assets.wearing.find((w) => JSON.stringify(w.parts) === JSON.stringify(list)), worn);
  expect(mine.fitted).toEqual({ 'wear.hair_curly': ['cover'], 'wear.cape_long': ['shift'], 'wear.tail_ribbon': ['slab'], 'wear.necklace_moon': ['shift'] });
  expect(mine.meshes.low).toBe(mine.meshes.high);
  expect(await page.evaluate(() => Object.keys(window.PlazaDebug().look).filter((k) => ['hat', 'cape', 'tail', 'shoes', 'necklace'].includes(k)).sort())).toEqual(['cape', 'hat', 'necklace', 'shoes', 'tail']);
  if (process.env.SHOT_DIR) { // a look for whoever runs this locally (front, then from behind)
    const box = await page.locator('#plazaStage canvas.plazaCanvas').boundingBox();
    const clip = { x: box.x + box.width / 2 - 110, y: box.y + box.height / 2 - 40, width: 220, height: 260 };
    await page.screenshot({ path: `${process.env.SHOT_DIR}/combo-back.png`, clip });
    await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(1650); await page.keyboard.up('ArrowLeft'); await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.SHOT_DIR}/combo-front.png`, clip });
  }
  // v1.10.32 운반 on the common character: the lost thing's model on the chest joint, the arms laid over
  const lost = (await post(request, '/api/test/island/lost', token, {})).data.event;
  // Select the actual dropped object at distance zero; an offset can correctly select a nearer random weed.
  await page.evaluate(([x, z]) => window.PlazaWarp(x, z), [lost.x, lost.z]);
  await expect.poll(() => page.evaluate(p => { const d = window.PlazaDebug(); return Math.hypot(d.x - p.x, d.z - p.z); }, lost)).toBeLessThan(0.1);
  await expect(page.locator('#plazaHint')).toHaveText('SPACE · 줍기', { timeout: 15000 });
  await page.locator('#plazaStage').focus(); await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().carry), { timeout: 60000 }).toMatchObject({ mine: lost.id, arms: true, held: true, on: 'Chest' }); // its model may still be coming on a slow runner
  if (process.env.SHOT_DIR) {
    const box = await page.locator('#plazaStage canvas.plazaCanvas').boundingBox();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${process.env.SHOT_DIR}/carry.png`, clip: { x: box.x + box.width / 2 - 110, y: box.y + box.height / 2 - 40, width: 220, height: 260 } });
  }
  // taking a slot off puts the base back (no shoes bought: the plain ones)
  expect((await post(request, '/api/skins/equip', token, { game: 'avatar', slot: 'shoes', skinId: null })).status).toBe(200);
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.wardrobe), { timeout: 90000 })
    .toEqual(['wear.face_eyes_cheeks', 'wear.hair_curly', 'wear.shoes', 'wear.outfit_robe', 'wear.hat_beanie', 'wear.cape_long', 'wear.tail_ribbon', 'wear.necklace_moon']);
  await expectNoScriptError(page);
  await who.context.close();
});

// v1.10.36 10월 할로윈 (사용자 확정 2026-10-06): October (Asia/Seoul) is night on the island -- the sky, the fog, the light,
// the windows' glass lit -- and the fountain gives its place to the pedestal and the jack-o'-lantern (the 2026-10-06 pack's
// models, glowing inside, an orange light on what is near); the rest of the year the day and the fountain come back. The
// Halloween clothes are worn like any character skin.
test('10월 할로윈: 밤 조명·창문 불빛, 분수 자리에 단상과 잭오랜턴(빛), 할로윈 옷 착용, 10월이 아니면 원래대로', async ({ browser, request }) => {
  test.setTimeout(180000);
  const who = await shopper(browser, request, '할로윈', 2_000_000, 'female');
  const { page, token } = who;
  for (const id of ['avatar_outfit_17', 'avatar_hat_13', 'avatar_cape_12']) {
    expect((await post(request, '/api/skins/buy', token, { skinId: id })).status).toBe(200);
    expect((await post(request, '/api/skins/equip', token, { skinId: id })).status).toBe(200);
  }
  await page.evaluate(() => localStorage.removeItem('gc.testClassic')); await page.reload();
  await expect.poll(() => page.evaluate(() => window.PlazaDebug?.()?.running), { timeout: 30000 }).toBe(true);
  await page.evaluate(() => window.PlazaDebug().halloween.set(true)); // (A5: the decorations no longer bring the night -- set below)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().halloween.on()), { timeout: 15000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => { const D = window.PlazaDebug(); D.setTime('night'); D.setWeather('clear'); return D.halloween.background(); }), { timeout: 15000 }).toBe(0x0d1630); // (again until the page's own first time and weather reads are in)
  expect(await page.evaluate(() => window.PlazaDebug().halloween.fountain())).toBe(false);
  await expect.poll(() => page.evaluate(() => { const s = window.PlazaDebug().assets.shown; return [s['landmark.halloween.pedestal'], s['landmark.halloween.lantern']]; }), { timeout: 90000 }).toEqual(['model', 'model']);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().halloween.glows()), { timeout: 30000 }).toBeGreaterThan(1); // the model's own glow joined
  expect(await page.evaluate(() => window.PlazaDebug().halloween.candle())).toBeGreaterThan(20);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().halloween.glass().lit), { timeout: 60000 }).toBeGreaterThan(0);
  // v1.10.38 섬 전체 할로윈: jack-o'-lanterns along the walks and at the doors, scarecrows, strings, lamps orange, the sky
  const decor = await page.evaluate(() => window.PlazaDebug().halloween.decor());
  expect(decor.shown).toBe(true);
  expect(decor.kinds.pumpkinA + decor.kinds.pumpkinB).toBeGreaterThan(40);
  expect([decor.kinds.stack > 9, decor.kinds.scarecrow > 3, decor.kinds.hay > 3, decor.kinds.cauldron > 1, decor.kinds.bunting > 10, decor.kinds.lights > 2]).toEqual([true, true, true, true, true, true]);
  expect([decor.wisps > 10, decor.bats > 10, decor.moon]).toEqual([true, true, true]);
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().halloween.decor().shades), { timeout: 60000 }).toBe(true); // over the lamp models
  // v1.10.39: the Codex decor pack in place of the stand-ins, the bats beating their wings
  await expect.poll(() => page.evaluate(() => { const s = window.PlazaDebug().assets.shown; return ['pumpkinA', 'pumpkinB', 'stack', 'hay', 'scarecrow', 'cauldron', 'broom', 'bunting', 'lights'].map((k) => s[`halloween.${k}`]); }), { timeout: 90000 }).toEqual(Array(9).fill('model'));
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().halloween.decor().batsFlapping), { timeout: 60000 }).toBe(15);
  expect(await page.evaluate(() => window.PlazaDebug().halloween.decor().batPoseLevels)).toBe(2);
  // v1.10.46: drawn instanced (body, two wings), flying a straight way across and on -- never hanging in one place
  expect((await page.evaluate(() => window.PlazaDebug().halloween.decor())).batInstanced).toBeGreaterThanOrEqual(2);
  await page.evaluate(() => window.PlazaDebug().halloween.launchBats());
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().halloween.decor().batsFlying), { timeout: 15000 }).toBe(15);
  const ways = (await page.evaluate(() => window.PlazaDebug().halloween.decor().flights)).filter((f) => f.on);
  expect(ways.length).toBe(3);
  for (const f of ways) expect(Math.hypot(f.dir.x, f.dir.z)).toBeCloseTo(1, 3);
  await page.evaluate(() => window.PlazaDebug().halloween.launchBats({ x: 250, z: 250 }));
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().halloween.decor().batsLow), { timeout: 15000 }).toBe(15);
  if (new Date((await serverClock(request)).now + 9 * 3600000).getUTCMonth() === 9) /* (466: the server's month) */ await expect.poll(() => page.evaluate(() => window.PlazaDebug().quests().map((q) => q.id)), { timeout: 30000 }).toContain('questkid'); // the costumed kid's request (October -- the server's month; the decor above is set by hand any month)
  await expect.poll(() => page.evaluate(() => window.PlazaDebug().wardrobe), { timeout: 90000 }).toEqual(expect.arrayContaining(['wear.outfit_hw_witch', 'wear.hat_hw_witch', 'wear.cape_hw_moon']));
  // the rest of the year: the day and the fountain back
  /* (12-01: in December the winter tree stands on the fountain's spot -- the island's decor held 「off」 for this part, back to 「auto」 after) */
  const admin = await adminToken(request); expect((await post(request, '/api/admin/island/decor', admin, { mode: 'off' })).status).toBe(200);
  try {
    await page.evaluate(() => { window.PlazaDebug().halloween.set(false); window.PlazaDebug().setTime('day'); });
    await expect.poll(() => page.evaluate(() => window.PlazaDebug().halloween.on()), { timeout: 15000 }).toBe(false);
    await expect.poll(() => page.evaluate(() => [window.PlazaDebug().halloween.fountain(), window.PlazaDebug().halloween.background(), window.PlazaDebug().halloween.glass().lit, window.PlazaDebug().halloween.decor().shown]), { timeout: 15000 }).toEqual([true, 0xbfe6ff, 0, false]);
  } finally { await post(request, '/api/admin/island/decor', admin, { mode: 'auto' }); }
  await expectNoScriptError(page);
  await who.context.close();
});

// Real train models: both LOD door mixers, shared carriage files, platform swap and the riding clip contract.
test('관광열차 실물: 4객차·2승강장 High/Low 로드와 문 열기·닫기', async ({ browser, request }) => {
  test.setTimeout(120000);
  const { REGISTRY } = require('../../public/plaza/island-assets.js');
  const a = await island(browser, request, '열차모델', { __only: true, 'train.car': REGISTRY['train.car'], 'train.platform': REGISTRY['train.platform'] });
  await a.page.evaluate(() => window.PlazaDebug().halloween.set(false));
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().cars.every((c) => c.model)), { timeout: 30000 }).toBe(true);
  expect(await a.page.evaluate(() => window.PlazaDebug().train().cars.map((c) => ({ mixers: c.mixers, wheels: c.wheels })))).toEqual([{ mixers: 2, wheels: 8 }, { mixers: 2, wheels: 8 }, { mixers: 2, wheels: 8 }, { mixers: 2, wheels: 8 }]);
  const d = await debug(a.page); expect(d.assets.shown).toMatchObject({ 'train.car': 'model', 'train.platform': 'model' });
  expect(d.assets.files).toMatchObject({ '/assets/island/train-v1/train_carriage.glb': 'loaded', '/assets/island/train-v1/train_carriage_low.glb': 'loaded', '/assets/island/train-v1/train_platform.glb': 'loaded', '/assets/island/train-v1/train_platform_low.glb': 'loaded' });
  // (either island's timetable: train 1's last stop of a round, S0, then the next, S1 -- 지금 섬 동해안역 then 남서해안역)
  const plan = await a.page.evaluate(() => { const R = window.IslandTrain; const out = []; for (let s = 0; s < R.CYCLE * 2; s += 0.5) { const st = R.timetableAt(1, s * 1000).stop; if (st && (!out.length || out[out.length - 1].st !== st || s - out[out.length - 1].at > 10)) out.push({ at: s, st }); } return { cycle: R.CYCLE, out }; });
  const k0 = plan.out.filter((x) => x.at < plan.cycle).length - 1; const [A0, A1] = [plan.out[k0], plan.out[k0 + 1]]; const round = plan.cycle * 1000;
  const shift = async (sec) => { const now = Date.now(); await post(request, '/api/test/train-shift', a.token, { ms: Math.ceil(now / round) * round + sec * 1000 - now }); };
  await shift(A0.at + 1);
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().cars.find((c) => c.id === 1).opened), { timeout: 12000 }).toBe(true);
  const st = await a.page.evaluate((S) => window.IslandTrain.stationOf(S).spot, A0.st);
  await a.page.evaluate(([x, z]) => window.PlazaWarp(x, z), [st.x, st.z]);
  await a.page.evaluate((S) => { const p=window.IslandTrain.stationOf(S).spot,l=window.IslandTrain.liftOf(S);window.PlazaDebug().setCamYaw(Math.atan2(p.x-l.x,p.z-l.z)); }, A0.st);
  await a.page.screenshot({ path: require('node:path').join(test.info().outputDir, 'train-station.png') });
  await a.page.evaluate(() => window.PlazaDebug().overview(true));
  await a.page.screenshot({ path: require('node:path').join(test.info().outputDir, 'train-route-overview.png') });
  await shift(A1.at + 1);
  const south = await a.page.evaluate((S) => window.IslandTrain.stationOf(S).spot, A1.st);
  await a.page.evaluate(([x,z]) => { window.PlazaDebug().overview(false); window.PlazaWarp(x,z); }, [south.x,south.z]);
  await a.page.evaluate((S) => { const p=window.IslandTrain.stationOf(S).spot,l=window.IslandTrain.liftOf(S);window.PlazaDebug().setCamYaw(Math.atan2(p.x-l.x,p.z-l.z)); }, A1.st);
  await a.page.screenshot({ path: require('node:path').join(test.info().outputDir, 'train-south-station.png') });
  await shift(A0.at + 6 + (A1.at - A0.at - 6) / 3);
  await expect.poll(() => a.page.evaluate(() => window.PlazaDebug().train().cars.find((c) => c.id === 1).opened), { timeout: 12000 }).toBe(false);
  await post(request, '/api/test/train-shift', a.token, { ms: 0 }); expect(a.errors).toEqual([]); await expectNoScriptError(a.page); await a.context.close();
});

test('늦은 캐릭터 실물: 앉은 자세·꼬리 복구와 Low 없는 고양이 귀 이름표 높이', async ({ browser, request }) => {
  test.setTimeout(process.env.CI ? 120000 : 30000); // (CI 2차: the default 30 s is less than the island's own start on the CI runner; the waits inside are on states)
  const a = await island(browser, request, '늦은착장', { __only: true });
  let release; const gate = new Promise(resolve => { release = resolve; }); let arrived;
  const requested = new Promise(resolve => { arrived = resolve; });
  await a.page.route('**/body_core.glb?appearanceProbe=1', async route => { arrived(); await gate; await route.continue(); });
  await a.page.evaluate(async () => {
    const THREE = await import('/vendor/three/three.module.js');
    const { createIslandAssets } = await import('/plaza/asset-loader.js');
    const { REGISTRY, wardrobeOf } = window.IslandAssets;
    const parent = new THREE.Group(), root = new THREE.Group(), body = new THREE.Group(); parent.add(root); root.add(body);
    const c = { root, body, player: true }; const errors = [];
    const loader = createIslandAssets({ registry: REGISTRY, assetUrl: url => `${url}?appearanceProbe=1`, onError: (id, e) => errors.push(`${id}:${e.message}`) });
    window.__lateWear = { c, loader, errors };
    loader.wear(c, wardrobeOf({ hat: 'avatar_hat_2', tail: 'avatar_tail_1' }));
  });
  await requested;
  await a.page.evaluate(() => { window.__lateWear.c.tailTucked = true; }); release();
  const ready = () => a.page.evaluate(() => ({ clip: window.__lateWear.c.anim?.clip, errors: window.__lateWear.errors }));
  await expect.poll(ready, { timeout: 30000 }).toEqual({ clip: 'SitIdle', errors: [] });
  const sample = await a.page.evaluate(() => {
    const { c, loader } = window.__lateWear; loader.tick(0.2, 0, 0);
    let tucked = 0; c.assetRoot.traverse(m => { if (m.userData.sit && m.geometry === m.userData.sit) tucked++; });
    const ears = c.headTop; c.tuckTail(false); c.anim.release();
    return { ears, tucked, tail: c.tailTucked };
  });
  expect(sample.ears).toBeGreaterThan(2.2); // actual body 2.059, hair 2.098, cat ears 2.255: omission must fail expect(sample.tucked).toBeGreaterThan(0); expect(sample.tail).toBe(false);
  await a.page.evaluate(() => window.__lateWear.loader.dispose());
  expect(a.errors).toEqual([]); await expectNoScriptError(a.page); await a.context.close();
});

// v1.10.73 마을 환경정비사업 (IDEAS #future-village-renewal): the path tiers are laid (marble border, edge bands, stepping
// stones, junction discs) and the ground cover follows the quality tier -- 0 nothing, 1 flat cover, 2 + low plants
test('마을 환경정비사업: 길 3단계 조각이 깔리고, 땅 장식은 화질 0·1·2에 따라 없음·납작·입체까지', async ({ browser, request }) => {
  test.setTimeout(180000);
  const a = await island(browser, request, '정비확인', null);
  const { page } = a;
  const env = () => page.evaluate(() => window.PlazaDebug().environment);
  const first = await env();
  expect(first.edgeDecor.paths).toMatchObject({ slab: expect.any(Number), border: expect.any(Number), edge: expect.any(Number), step: expect.any(Number), disc: expect.any(Number) });
  // (「땅에 칠하는 길」: on 달마루섬 the walks are painted into the ground -- no pieces laid; 지금 섬 lays them)
  for (const k of ['slab', 'terrazzo', 'border', 'edge', 'step', 'disc', 'planter']) if (first.edgeDecor.painted) expect(first.edgeDecor.paths[k], k).toBe(0); else expect(first.edgeDecor.paths[k], k).toBeGreaterThan(0);
  expect(first.groundCover.season).toBeGreaterThan(50); expect(first.groundCover.fern).toBeGreaterThan(10);
  for (const [tier, flat, low] of [[0, false, false], [1, true, false], [2, true, true]]) {
    await page.evaluate((t) => window.PlazaDebug().holdQuality(t), tier);
    expect(await env().then((e) => [e.groundCover.flat, e.groundCover.low]), `화질 ${tier}`).toEqual([flat, low]);
  }
  await expectNoScriptError(page);
  await a.context.close();
});
