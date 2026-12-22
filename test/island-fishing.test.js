'use strict';
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const F = require('../lib/island-fishing');
const T = require('../public/plaza/island-terrain.js');
const { boot } = require('../test-support/test-server');
const { lifeOptIn, lifeCount } = require('../test-support/life-count');

// v1.10.42 낚시·도감: the odds (60/28/11/1) and about 1,400P a cast; fishing by the water only; a pull in time, never
// before the bite or after it; the fish into the bag and the 도감 once per cast; 도감 titles worn like legend titles.
test('낚시 규칙: 확률·기대값, 물가에서만, 입질 시간 판정, 도감 칭호', () => {
  let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  // v1.10.90: eight tables (river/sea x four seasons); each draws only its own fish, every one of the 21 is somewhere,
  // 대왕 참치 only in summer/autumn seas; a cast pays about 700~1,850P by table, about 1,100P on average
  const evs = []; const seen = new Set();
  for (const water of ['river', 'sea']) for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    const list = F.listFor(water, season, false); let ev = 0; const N = 20000;
    for (let i = 0; i < N; i += 1) { const id = F.draw(rnd, { water, season, night: false }); assert.ok(list.includes(id), `${water} ${season} ${id}`); seen.add(id); ev += F.SPECIES[id].price; }
    assert.ok(ev / N > 650 && ev / N < 1950, `${water} ${season} 기대값 ${ev / N}`); evs.push(ev / N);
    assert.equal(list.includes('giant_tuna'), water === 'sea' && ['summer', 'autumn'].includes(season));
  }
  // (v1.10.231: the four of one water only there; v1.10.259: 50 -- every one somewhere)
  const WATERS = ['sea', 'bay', 'river', 'lake', 'pool']; const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
  for (const [water, id] of [['bay', 'seahorse'], ['pool', 'masu_salmon'], ['lake', 'sturgeon']]) { assert.ok(SEASONS.some((s) => F.listFor(water, s).includes(id)), id); for (const w of WATERS.filter((x) => x !== water)) assert.ok(SEASONS.every((s) => !F.listFor(w, s).includes(id)), `${id} ${w}`); }
  assert.ok(!SEASONS.some((s) => F.listFor('lake', s).includes('crayfish')), '가재는 호수 없음');
  assert.equal(Object.keys(F.SPECIES).length, 53); for (const id of Object.keys(F.SPECIES)) assert.ok(WATERS.some((w) => SEASONS.some((s) => F.listFor(w, s, undefined, 'river').includes(id) || F.listFor(w, s, undefined, 'rock').includes(id))), `${id} 어딘가`);
  // (1.10.378 N2b) 별마루섬's own three: only with its water there -- the creek's two (a river there), 돌돔 by its east rocky shore
  for (const id of ['lenok', 'kumgang_minnow', 'striped_beakperch']) assert.ok(WATERS.every((w) => SEASONS.every((s) => !F.listFor(w, s).includes(id))), `${id}: 별마루섬에서만`);
  assert.ok(F.listFor('river', 'summer', false, 'river').includes('lenok') && F.listFor('sea', 'summer', false, 'rock').includes('striped_beakperch') && !F.listFor('sea', 'summer', false, 'river').includes('striped_beakperch'));
  assert.equal(F.isle2Water('river', 0, 0), null); assert.equal(F.isle2Water('river', 330, 150), 'river'); assert.equal(F.isle2Water('sea', 500, 214), 'rock'); assert.equal(F.isle2Water('sea', 300, 330), null);
  // (사용자 2026-11-03, catch-card 7·8절) every water and season: one big one at least, drawn first at exactly 0.8% (the 1% cap),
  // the rest among the others; seven kinds or more by day, the big one in, the night ones out
  assert.ok(F.BIG_P === 0.008);
  for (const water of WATERS) for (const season of SEASONS) {
    const day = F.listFor(water, season, false); const big = day.filter((x) => F.SPECIES[x].grade === 'big');
    assert.ok(big.length >= 1, `${water} ${season} 대어`); assert.ok(day.length >= 7, `${water} ${season} ${day.length}종`);
    const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
    assert.equal(F.SPECIES[F.draw(seq([0.0079, 0]), { water, season, night: false })].grade, 'big', `${water} ${season} 0.79%`);
    assert.notEqual(F.SPECIES[F.draw(seq([0.0081, 0.999]), { water, season, night: false })].grade, 'big', `${water} ${season} 0.81%`);
  }
  assert.ok(!F.listFor('sea', 'summer', false).includes('squid') && F.listFor('sea', 'summer', true).includes('squid'), '오징어는 밤에만');
  assert.deepEqual([F.isNight(Date.parse('2026-11-03T12:00:00Z')), F.isNight(Date.parse('2026-11-03T03:00:00Z'))], [true, false], '서울 21시 밤, 12시 낮');
  const avg = evs.reduce((a, b) => a + b, 0) / evs.length; assert.ok(avg > 1000 && avg < 1400, `평균 ${avg}`);
  // (달마루섬 5단계) five waters: 윤슬만 the sea's without the open-water fish, 거울호수 the river's without the stream fish,
  // the waterfall pools the river's without the common ones -- every season something, a pool's cast worth more
  const ev = (list) => list.reduce((a, id) => a + F.SPECIES[id].weight * F.SPECIES[id].price, 0) / list.reduce((a, id) => a + F.SPECIES[id].weight, 0);
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    for (const water of ['bay', 'lake', 'pool']) assert.ok(F.listFor(water, season).length >= 2, `${water} ${season}`);
    assert.ok(!F.listFor('bay', season).some((id) => ['giant_tuna', 'mackerel', 'cutlassfish', 'stingray'].includes(id)));
    assert.ok(!F.listFor('lake', season).some((id) => ['pale_chub', 'sweetfish', 'mandarin_fish'].includes(id)));
    assert.ok(ev(F.listFor('pool', season)) > ev(F.listFor('river', season)), `pool ${season}`);
  }
  assert.equal(F.waterAt(T.PIER.x, T.PIER.z), 'sea');
  assert.equal(F.canFish(T.PIER.x, T.PIER.z), true); assert.equal(F.canFish(0, 8), false); assert.equal(F.canFish(30, 30), false);
  const c = { biteAt: 10_000 };
  assert.deepEqual([F.judge(c, 9000), F.judge(c, 10_500), F.judge(c, 10_000 + F.arrowMs(4) + F.LATE_MS + 1)], ['early', 'ok', 'late']);
  // (3회차 4) the arrows by grade, 4 to 12, and the time for them: count x 0.7 s + 1.5 s -- a big one's longer
  assert.deepEqual(['anchovy', 'cutlassfish', 'octopus', 'giant_tuna'].map(F.arrowsFor), [4, 6, 9, 12]);
  assert.equal(F.arrowMs(12), 9900);
  assert.equal(F.judge({ biteAt: 10_000, species: 'giant_tuna' }, 10_000 + 9900), 'ok');
  assert.equal(F.judge({ biteAt: 10_000, species: 'anchovy' }, 10_000 + 9900), 'late');
  assert.deepEqual(F.titlesFor(3), []); assert.deepEqual(F.titlesFor(F.DEX.length).map((t) => t.id), ['dex_title_1', 'dex_title_2', 'dex_title_3', 'dex_title_4']);
  assert.deepEqual(F.titlesFor(18).map((t) => t.id), ['dex_title_1', 'dex_title_2', 'dex_title_3'], '도감 완성은 예전 18개 그대로(이미 받은 사람 유지)');
  // (사용자 지시 10/26) a wrong arrow starts it over: the whole row again from the first, in its time
  const fish = { arrowN: 4, seq: ['up', 'right', 'down', 'left', 'up', 'up', 'up', 'up', 'up', 'up', 'up', 'up'] };
  const at = (dirs, step = 100) => dirs.map((dir, i) => ({ dir, t: i * step }));
  assert.equal(F.judgeArrows(fish, at(['up', 'right', 'left', 'up', 'right', 'down', 'left'])), 'ok', '틀림 뒤 처음부터 맞게');
  assert.equal(F.judgeArrows(fish, at(['up', 'right', 'left', 'down', 'left'])), 'wrong', '틀림 뒤 남은 것만');
  assert.equal(F.judgeArrows(fish, at(['up', 'right', 'up', 'right', 'down', 'left'])), 'ok', '틀린 것이 첫 화살표면 거기서 1');
  assert.equal(F.judgeArrows(fish, at(['up', 'right', 'left', 'up', 'right', 'down', 'left'], 1000)), 'late', '시간 넘김');
});

test('낚시 서버: 물가에서만 던지고, 입질 때 당기면 가방·도감에 한 번, 이르면 실패, 어부에게 판매, 도감 칭호', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-')); rmAtExit(dir); /* (after the servers stop: test-support/rm-at-exit) */
  const server = await boot(t, dir); const { req } = server;
  const sa = await server.enter(await server.issue('낚시꾼')); assert.ok(sa, server.logs()); await lifeOptIn(req, sa);
  const at = async (x, z) => req('/api/plaza/state', sa, { x, z, yaw: 0, moving: false });
  await at(0, 8);
  assert.equal((await req('/api/island/fish/start', sa, {})).data.error, 'NOT_FISHING_SPOT');
  await at(T.PIER.x, T.PIER.z);
  assert.equal((await req('/api/island/fish/start', sa, {})).data.error, 'NO_ROD', '낚싯대 없이는 안 됨');
  await req('/api/test/island/give', sa, { itemId: 'fishing_rod', qty: 1 });
  const early = (await req('/api/island/fish/start', sa, {})).data; assert.ok(early.biteIn >= 5000 && early.biteIn <= 10000);
  assert.equal((await req('/api/island/fish/finish', sa, { fishId: early.fishId })).data.error, 'FISH_EARLY');
  // (379 B 낚시 손맛: the screen's switch -- off, the cast says so; on, every cast; the bite and the judging as ever)
  assert.equal(early.feel, false, '꺼진 채');
  assert.equal((await req('/api/admin/switches', server.admin, { fishFeel: true })).data.switches.fishFeel, true);
  const felt = (await req('/api/island/fish/start', sa, {})).data; assert.equal(felt.feel, true, '켜면 화면 손맛'); assert.ok(felt.biteIn >= 5000 && felt.biteIn <= 10000);
  assert.equal((await req('/api/island/fish/cancel', sa, { fishId: early.fishId })).status, 200); assert.equal((await req('/api/island/fish/finish', sa, { fishId: felt.fishId })).data.error, 'FISH_EARLY', 'Codex P2 · 569: 앞 낚시의 늦은 놓아 주기 -- 지금 낚시 그대로');
  assert.equal((await req('/api/island/fish/cancel', sa, { fishId: felt.fishId })).status, 200); assert.equal((await req('/api/island/fish/finish', sa, { fishId: felt.fishId })).data.error !== undefined && (await req('/api/island/fish/finish', sa, { fishId: felt.fishId })).data.error !== 'FISH_EARLY', true, '놓아 주면 그 낚시는 끝');
  await req('/api/admin/switches', server.admin, { fishFeel: false });
  // (Codex 검토 #1) the arrows are the server's: the cast's twelve, the fish's first n pressed in order within their time --
  // a wrong one starts it over (사용자 지시 10/26); never finished, or finished after the bar: away
  const press = (seq, n = 12, step = 150) => seq.slice(0, n).map((dir, i) => ({ dir, t: i * step }));
  const wrongWay = { up: 'down', down: 'up', left: 'right', right: 'left' };
  // (as many as the cast told the page -- `arrows`; the test bite may change the fish, never that count)
  const missed = (await req('/api/island/fish/start', sa, {})).data; assert.equal(missed.seq.length, 12); assert.ok(missed.arrows >= 4);
  await req('/api/test/fish/bite', sa, { species: 'anchovy' });
  assert.equal((await req('/api/island/fish/finish', sa, { fishId: missed.fishId, presses: press(missed.seq, missed.arrows - 1) })).data.error, 'FISH_WRONG', '하나 덜 누름');
  const shuffled = (await req('/api/island/fish/start', sa, {})).data; await req('/api/test/fish/bite', sa, { species: 'anchovy' });
  assert.equal((await req('/api/island/fish/finish', sa, { fishId: shuffled.fishId, presses: shuffled.seq.slice(0, shuffled.arrows).map((d, i) => ({ dir: wrongWay[d], t: i * 150 })) })).data.error, 'FISH_WRONG', '틀린 방향만');
  const slow = (await req('/api/island/fish/start', sa, {})).data; await req('/api/test/fish/bite', sa, { species: 'anchovy' });
  assert.equal((await req('/api/island/fish/finish', sa, { fishId: slow.fishId, presses: press(slow.seq, slow.arrows, 2000) })).data.error, 'FISH_LATE', '시간 초과');
  const shaky = (await req('/api/island/fish/start', sa, {})).data; await req('/api/test/fish/bite', sa, { species: 'anchovy' });
  const withSlip = [{ dir: wrongWay[shaky.seq[0]], t: 50 }, ...press(shaky.seq, shaky.arrows).map((p) => ({ ...p, t: p.t + 100 }))]; // (a wrong one first, then the whole row)
  const caughtSizes = []; const slipped = (await req('/api/island/fish/finish', sa, { fishId: shaky.fishId, presses: withSlip })).data; caughtSizes.push(['anchovy', slipped.size]);
  assert.equal(slipped.species, 'anchovy', '틀린 뒤 처음부터 다 누르면 잡힘');
  const cast = (await req('/api/island/fish/start', sa, {})).data;
  await req('/api/test/fish/bite', sa, { species: 'octopus' });
  const concurrent = await Promise.all(Array.from({ length: 4 }, () => req('/api/island/fish/finish', sa, { fishId: cast.fishId, presses: press(cast.seq) })));
  const got = concurrent[0].data;
  for (const reply of concurrent) { assert.equal(reply.status, 200); assert.deepEqual(reply.data, got, '동일 cast 동시 완료는 같은 답·도감 한 번'); }
  assert.deepEqual([got.species, got.name, got.firstTime], ['octopus', '문어', true]); caughtSizes.push(['octopus', got.size]);
  // (v1.10.221 도구 닳기) the misses above wore nothing; two catches (the anchovy after a slip, this one asked at once more than once), two uses
  assert.deepEqual([got.tool?.uses, got.tool?.broke], [28, false]); assert.equal(((await req('/api/island/bag', sa)).data.items || []).find((e) => e.tool === 'fishing_rod').uses, 28);
  assert.deepEqual((await req('/api/island/fish/finish', sa, { fishId: cast.fishId, presses: press(cast.seq) })).data.species, 'octopus', '같은 답');
  const bag = (await req('/api/island/bag', sa)).data.items;
  assert.equal(bag.find((e) => e.itemId === 'fish_octopus')?.qty, 1, '한 마리만');
  assert.equal(bag.find((e) => e.itemId === 'fish_anchovy')?.qty, 1, '흔들림 하나 있던 멸치만');
  const dex = (await req('/api/island/dex', sa)).data;
  assert.equal(dex.found, 2); assert.equal(dex.entries.find((e) => e.id === 'fish_octopus').count, 1);
  assert.equal((await req('/api/skins/title', sa, { skinId: 'dex_title_1' })).status, 409, '도감 4개 전에는 못 씀');
  for (const sp of ['goby', 'mackerel']) { const c2 = (await req('/api/island/fish/start', sa, {})).data; await req('/api/test/fish/bite', sa, { species: sp }); const r2 = (await req('/api/island/fish/finish', sa, { fishId: c2.fishId, presses: press(c2.seq) })).data; assert.equal(r2.species, sp); caughtSizes.push([sp, r2.size]); } // (멸치 above: four kinds)
  const worn = (await req('/api/skins/title', sa, { skinId: 'dex_title_1' })).data; assert.equal(worn.avatar.title, '섬 탐험가');
  const door = require('../public/plaza/island-terrain').facilityDoor('store'); const stall = require('../public/plaza/island-store').sectorPoint('mall:stall'); /* (v1.10.291: fish at the 백화점's 노점, not 물결) */
  await at(door.x, door.z); assert.equal((await req('/api/island/store/enter', sa, {})).status, 200); await at(stall.x, stall.z);
  const before = (await req('/api/points', sa)).data.balance;
  const sold = (await req('/api/island/sell', sa, { place: 'merchant', requestId: 'fish-sale-0001' })).data;
  assert.equal(sold.paid, caughtSizes.reduce((n, [sp, cm]) => n + require('../lib/island-items').fishPrice(`fish_${sp}`, cm), 0), '크기대로 (v1.10.231)'); assert.equal((await req('/api/points', sa)).data.balance, before + sold.paid);
  // v1.10.89 낚시왕: the week of that sale closed -> its 1st holds 낚시왕 (worn in the title slot), once, on the hall
  assert.equal((await req('/api/skins/title', sa, { skinId: 'title_fishking' })).status, 409, '낚시왕 전에는 못 씀');
  const nextWeek = Date.now() + 7 * 24 * 60 * 60 * 1000;
  assert.equal((await req('/api/test/fishking/settle', null, { now: nextWeek, asCurrent: true })).status, 200);
  assert.ok((await req('/api/skins', sa)).data.dexTitles.some((x) => x.id === 'title_fishking'));
  assert.equal((await req('/api/skins/title', sa, { skinId: 'title_fishking' })).data.avatar.title, '낚시왕');
  await req('/api/test/fishking/settle', null, { now: nextWeek, asCurrent: true }); // closed once
  const hall = (await req('/api/island/titles', sa)).data.titles.find((x) => x.id === 'fishking');
  assert.deepEqual([hall.entries.length, hall.entries[0].names, hall.entries[0].mine], [1, ['낚시꾼'], true]); // (its week is this one: the hook only moved the holder)
  assert.ok(await lifeCount(req, sa, 'fish') >= 1, '575: 낚시');
});

test('낚시왕 집계: 어디서 팔든 물고기 판 값만, 그 주 안의 것만, 계정별 합계와 마지막 판매 시각', () => {
  const { fishSaleTotals } = require('../lib/point-store'); /* (v1.10.291: the 노점's sales count their fish; 1.10.290's 물결 sales still do) */
  const sale = (userId, sold, at, place = 'merchant') => ({ kind: 'island_sale', place, userId, paid: sold.reduce((n, [, q, p]) => n + q * p, 0), sold: sold.map(([itemId, qty, price]) => ({ itemId, qty, price })), at });
  const rows = fishSaleTotals([sale('a', [['fish_goby', 1, 500]], '2026-10-12T01:00:00.000Z', 'fisher'), sale('a', [['fish_goby', 1, 700], ['herb', 2, 4000]], '2026-10-14T01:00:00.000Z'), sale('b', [['fish_mackerel', 3, 400]], '2026-10-13T01:00:00.000Z'),
    sale('b', [['herb', 2, 4500]], '2026-10-13T02:00:00.000Z'), sale('c', [['fish_goby', 10, 500]], '2026-10-19T00:00:00.000Z'), sale('d', [], '2026-10-13T00:00:00.000Z', 'office')],
    '2026-10-11T15:00:00.000Z', '2026-10-18T15:00:00.000Z');
  assert.deepEqual(rows.sort((x, y) => x.userId.localeCompare(y.userId)), [{ userId: 'a', total: 1200, lastAt: '2026-10-14T01:00:00.000Z' }, { userId: 'b', total: 1200, lastAt: '2026-10-13T01:00:00.000Z' }]);
});

// v1.10.43 기념사진: a picture by a photo spot is kept once on the account (spot and day, no image); elsewhere nothing;
// the spots are in the 도감 beside the fish and finds
test('기념사진 서버: 장소 근처에서만 기록, 처음 한 번 표시, 도감에 들어간다', async (t) => {
  const PC = T.PLAZA_C || { x: 0, z: 0 }; // (the plaza's middle, either island)
  assert.equal(F.photoSpotAt(PC.x, PC.z + 3).id, 'photo_plaza'); assert.equal(F.photoSpotAt(PC.x + 60, PC.z + 60), null);
  for (const s of F.PHOTO_SPOTS) assert.ok(T.walkable(s.x, s.z), s.name);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'photo-')); rmAtExit(dir); /* (after the servers stop: test-support/rm-at-exit) */
  const server = await boot(t, dir); const { req } = server;
  const sa = await server.enter(await server.issue('사진가')); assert.ok(sa, server.logs());
  await req('/api/plaza/state', sa, { x: PC.x + 40, z: PC.z + 40, yaw: 0, moving: false });
  assert.equal((await req('/api/island/photo', sa, {})).data.spot, null);
  await req('/api/plaza/state', sa, { x: PC.x, z: PC.z + 6, yaw: 0, moving: false });
  const first = (await req('/api/island/photo', sa, {})).data; assert.deepEqual([first.spot.id, first.first], ['photo_plaza', true]);
  assert.equal((await req('/api/island/photo', sa, {})).data.first, false);
  const dex = (await req('/api/island/dex', sa)).data;
  const e = dex.entries.find((x) => x.id === 'photo_plaza'); assert.equal(e.kind, 'photo'); assert.ok(e.first > 0); assert.equal(dex.found, 1);
});

test('거울호수 낚시 (1.10.355 사용자 「고쳐」): 호숫가 자리는 대부분 호수, 강이 드나드는 곳만 강', () => {
  const D = T.dalmaru; assert.ok(D, '달마루섬'); const c = {};
  for (let x = D.LAKE.x - 30; x <= D.LAKE.x + 30; x += 0.5) for (let z = D.LAKE.z - 26; z <= D.LAKE.z + 26; z += 0.5) {
    if (D.lakeDist(x, z) >= 6) continue; const w = T.fishWater(x, z); if (w) c[w] = (c[w] || 0) + 1;
  }
  assert.ok(c.lake >= 280, JSON.stringify(c)); assert.ok((c.river || 0) <= 60, JSON.stringify(c)); /* (2026-11-18: lake 303, river 52 -- the west river in and out) */});