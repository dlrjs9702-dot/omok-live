'use strict';
// 1.10.323 Q1 채석장 (public/plaza/island-quarry.js; notes docs/island-expansion-20261115.md 28A·29B·30A; assets 129·130): the place on
// the ridge, the walk 79 m on from 영웅마루역, the rocks clear of each other with every mining spot standable, the nature cleared; the
// server -- a pickaxe needed, at the spot, the swings' time, an ore and a use of the pickaxe, a rock mined out to its mined look till
// it grows back, a day's count; the week's 손보기 asking 광석 5
// 1.10.342 4a (notes §9, 88A~98B, review-plan §1-8·§1-9): the whole ridge top -- four pieces, 32 rocks each with its main ore, the
// developed look's props clear of the rocks and the mining spots; the crack-light game -- the server's plan, the presses judged (two
// of three, a bonus near the light's middle), a missed set a 작은 돌 and only the pickaxe worn; the ore drawn by the rock's main ore
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot } = require('../test-support/test-server');
const { lifeOptIn, lifeCount } = require('../test-support/life-count');
const Q = require('../public/plaza/island-quarry.js');
const T = require('../public/plaza/island-terrain.js');
const Farm = require('../public/plaza/island-farm.js');
const Items = require('../lib/island-items');
const Ores = require('../lib/island-ores');

test('채석장 자리: 네 조각 안 바위 40개(광석 차등), 캐는 자리 모두 설 수 있음, 79 m 길, 자연물 없음, 막힘', () => {
  assert.equal(Q.AREA.length, 4); assert.equal(Q.ROCKS.length, 40);
  const per = {}; for (const r of Q.ROCKS) per[r.ore] = (per[r.ore] || 0) + 1;
  assert.deepEqual(per, { granite: 8, clay: 7, coal: 6, iron: 5, copper: 3, silver: 1, crystal: 1, gold: 1, sandstone: 3, tin: 2, jade: 2, obsidian: 1 }, '88A 바위 수 + 366 광석 개편 2 (사암 3·주석 2·옥 2·흑요석 1)');
  let walk = 0; for (let i = 1; i < Q.WALK.length; i += 1) walk += Math.hypot(Q.WALK[i].x - Q.WALK[i - 1].x, Q.WALK[i].z - Q.WALK[i - 1].z);
  assert.ok(walk > 74 && walk < 84, `길 ${walk.toFixed(1)} m`); assert.ok(T.walkDist(Q.WALK.at(-1).x, Q.WALK.at(-1).z) < 0, '길이 채석장까지');
  const solids = T.structureSolids();
  for (const r of Q.ROCKS) {
    assert.ok(Q.inArea(r.x, r.z), `${r.id} 채석장 안`); assert.ok(T.heightAt(r.x, r.z) > 19, `${r.id} 절벽 위`);
    for (const o of Q.ROCKS) if (o !== r) assert.ok(Math.hypot(o.x - r.x, o.z - r.z) > 5, `${r.id}·${o.id} 떨어짐`);
    for (let i = 0; i < Q.spotCount(r); i += 1) for (const stage of ['full', 'mined']) {
      const s = Q.standOf(r, stage, i); assert.ok(T.walkable(s.x, s.z), `${r.id} ${stage} ${i} 설 수 있음`);
      assert.ok(solids.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > o.r), `${r.id} ${stage} ${i} 막힘 밖`);
      const tip = { x: s.x + Math.sin(s.yaw) * 1.0 - Math.cos(s.yaw) * 0.08, z: s.z + Math.cos(s.yaw) * 1.0 + Math.sin(s.yaw) * 0.08 }; assert.ok(Math.hypot(tip.x - s.S.x, tip.z - s.S.z) < 0.01, '곡괭이 끝이 그 자리에');
    }
  }
  const mined = Q.standOf(Q.ROCKS[0], 'mined', 0); const full = Q.standOf(Q.ROCKS[0], 'full', 0); assert.ok(Math.hypot(mined.x - full.x, mined.z - full.z) > 0.08, '캔 뒤 자리는 안쪽');
  const n = T.nature(); for (const k of ['trees', 'bushes', 'rocks', 'logs']) assert.equal((n[k] || []).filter((p) => Q.inArea(p.x, p.z)).length, 0, `${k} 치움`);
  assert.equal(solids.filter((s) => s.quarry).length, 40, '바위 막힘');
  // the props: every one's circles in the solids, clear of the rocks; the rail's buffers solid, its pieces walked over
  assert.equal(Q.PROPS.length, 64); assert.equal(Q.RAIL.length, 67);
  const props = solids.filter((s) => s.quarryProp); assert.ok(props.length > 100, `소품 막힘 ${props.length}`);
  for (const p of props) for (const r of Q.ROCKS) assert.ok(Math.hypot(p.x - r.x, p.z - r.z) > p.r + Q.SOLIDS[r.kind].r, `${p.quarryProp}·${r.id} 겹치지 않음`);
  for (const p of [...Q.PROPS, ...Q.RAIL]) { assert.ok(T.walkable(p.x, p.z) && T.heightAt(p.x, p.z) > 19, `${p.model} (${p.x}, ${p.z}) 능선 위`); if (!/^bench_face/.test(p.model)) assert.ok(Q.inArea(p.x, p.z, 4), `${p.model} (${p.x}, ${p.z}) 채석장 곁`); }
  // the four pieces: the waterfall's pond outside, the seam between two pieces no edge
  assert.equal(Q.inArea(122.5, -79), false, '폭포 머리 연못 밖'); const at = (a, r) => [Math.cos((a * Math.PI) / 180) * r, Math.sin((a * Math.PI) / 180) * r];
  assert.ok(Q.edgeDist(...at(320, 155)) > 3, '가운데·폭포 목 이음은 가장자리 아님'); assert.ok(Math.abs(Q.edgeDist(...at(320, 140))) < 0.5, '진짜 가장자리');
  assert.equal(Q.deckLift(Q.DECK.x, Q.DECK.z), 0.45, '전망 발판 위'); assert.ok(T.heightAt(Q.DECK.x, Q.DECK.z) > T.heightAt(Q.DECK.x + 3, Q.DECK.z) + 0.2, '발판 높이로 섬');
  // the items: the eight ores (흔함 200P -- 화강암 50P since 1.10.350 사용자 182 --, 보통 300P at the merchant; the rare ones not his), the 곡괭이, the week's 손보기 화강암 5
  assert.equal(Items.ITEMS.ore.name, '광석'); assert.equal(Items.TOOL_KIND.pickaxe, 'pickaxe'); assert.equal(Items.TOOL_USES.pickaxe, 40); assert.ok(Items.QUICK_KINDS.includes('pickaxe'));
  assert.deepEqual(Ores.ORES.map((o) => `${o.id}:${Items.ITEMS[`ore_${o.id}`].at}:${Items.ITEMS[`ore_${o.id}`].price}`), ['granite:merchant:20', 'clay:merchant:370', 'sandstone:merchant:370', 'coal:merchant:550', 'iron:merchant:550', 'copper:merchant:550', 'tin:merchant:550', 'silver:merchant:1380', 'crystal:merchant:1610', 'jade:merchant:1610', 'gold:merchant:3680', 'obsidian:merchant:3680']); /* (362 광석 값 사용자 1A: the merchant buys them all; 366 광석 개편 2 「낚시랑 맞춰」; 379 결정 8 A x0.46) */
  assert.deepEqual(Ores.GEMS.map((g) => `${g.id}:${Items.ITEMS[`gem_${g.id}`].at}:${Items.ITEMS[`gem_${g.id}`].price}:${Boolean(Items.ITEMS[`gem_${g.id}`].shop)}`), ['moonstone:merchant:23000:false', 'ruby:merchant:46000:false', 'sapphire:merchant:46000:false', 'emerald:merchant:46000:false'], '366 보석: 상인만 사고 잡화점은 안 팜');
  { const E = require('../lib/economy'); assert.equal(E.value('ore:shopMul'), 3); assert.deepEqual(['stone', 'ore_granite', 'ore_clay', 'ore_iron', 'ore_gold'].map((id) => E.shopOrePrice(id)), [300, 60, 1110, 1650, 11040], '잡화점은 상인 값의 3배'); assert.equal(Items.ITEMS.stone.price, 100); }
  assert.equal(Farm.upkeepNeed(1).ore, 5); assert.equal(Farm.upkeepNeed(4).ore, 10); assert.equal(Farm.UPKEEP_NAMES.ore, '화강암'); assert.deepEqual(Farm.UPKEEP_ITEMS.ore, ['ore_granite', 'ore']);
});

test('캐기 판정: 빛 창 + 여유 300 ms, 가운데 ±150 ms 보너스, 세 번 중 두 번 · 광석 확률(94B) · 다시 차는 시간', () => {
  const rock = Q.ROCKS.find((r) => r.ore === 'gold'); assert.equal(Q.lightOf(rock), 600); assert.equal(Q.lightOf(Q.ROCKS[0]), 1000); assert.equal(Q.lightOf(Q.ROCKS.find((r) => r.ore === 'crystal')), 800);
  assert.equal(Q.regrowOf(rock), 12 * 3600000); assert.equal(Q.regrowOf(Q.ROCKS[0]), 3 * 3600000); assert.equal(Q.regrowOf(Q.ROCKS.find((r) => r.ore === 'silver')), 6 * 3600000);
  let k = 7; const rnd = () => { k = (k * 9301 + 49297) % 233280; return k / 233280; };
  const plan = Q.planOf(rock, rnd); assert.equal(plan.length, Q.ROUNDS);
  for (const p of plan) { assert.ok(p.spot >= 0 && p.spot < Q.CRACKS.length); assert.ok(p.at + p.light + Q.GRACE_MS < Q.ROUND_MS, '한 번 안에 끝남'); }
  assert.deepEqual(Q.judge(plan, plan.map((p) => ({ spot: p.spot, ms: p.light / 2 }))), { hits: 3, bonus: 3, done: true });
  assert.deepEqual(Q.judge(plan, plan.map((p) => ({ spot: p.spot, ms: p.light + Q.GRACE_MS }))), { hits: 3, bonus: 0, done: true }, '여유 300 ms');
  assert.equal(Q.judge(plan, plan.map((p) => ({ spot: p.spot, ms: p.light + Q.GRACE_MS + 1 }))).hits, 0, '너무 늦음');
  assert.equal(Q.judge(plan, plan.map((p) => ({ spot: p.spot, ms: -1 }))).hits, 0, '빛 전');
  assert.equal(Q.judge(plan, plan.map((p) => ({ spot: (p.spot + 1) % Q.CRACKS.length, ms: p.light / 2 }))).hits, 0, '다른 금');
  assert.deepEqual(Q.judge(plan, [{ spot: plan[0].spot, ms: 10 }, null, { spot: plan[2].spot, ms: 500 }]), { hits: 2, bonus: 0, done: true }, '두 번이면 광석');
  assert.equal(Q.judge(plan, [{ spot: plan[0].spot, ms: 10 }]).done, false, '한 번은 부스러기');
  // 379 바위마다 고르게 (사용자 「바위마다 나오는 것 고르게 분포해. 기대값이 비슷하게」): every rock a piece's worth the same -- the island's average as
  // it was (1,184 P; a bonus 1,403; the event's rise) -- its own ore its share by tier (the most on a 흔함·보통 rock), every ore the most on its own
  // rock, every tier on every rock
  const kinds = [...new Set(Q.ROCKS.map((r) => r.ore))];
  const share = (main, bonus = false, up = 1) => { const c = {}; for (let i = 0; i < 1000; i += 1) { const o = Ores.drawOre(main, (i + 0.5) / 1000, bonus, up); c[o] = (c[o] || 0) + 1; } return c; };
  for (const k of kinds) {
    for (const [b, up, want] of [[false, 1, Ores.EV_BASE], [true, 1, Ores.EV_BONUS], [false, 2, Ores.targetOf(false, 2)], [true, 3, Ores.targetOf(true, 3)]]) assert.ok(Math.abs(Ores.oreWorth(k, b, up) - want) < want * 0.01, `${k} ${b} ${up}: ${Ores.oreWorth(k, b, up)}`);
    const s = share(k); assert.ok(Math.abs(s[k] - Ores.OWN[Ores.oreOf(k).tier] * 1000) <= 1, `${k} ${s[k]}`);
    if (Ores.oreOf(k).tier <= 1) assert.ok(Object.entries(s).every(([id, n]) => id === k || n < s[k]), `${k}: 가장 많이`);
    for (let tier = 0; tier <= 3; tier += 1) assert.ok(Ores.ORES.filter((o) => o.tier === tier).some((o) => s[o.id] > 0), `${k}: ${tier} 단계도`);
  }
  for (const o of Ores.ORES) { const own = Ores.oreTable(o.id).find(([id]) => id === o.id)[1]; for (const k of kinds) if (k !== o.id) assert.ok(Ores.oreTable(k).find(([id]) => id === o.id)[1] < own, `${o.id}: ${k}보다 제 바위에서 많이`); }
  assert.ok(Ores.oreWorth('coal', false, 2) > Ores.oreWorth('coal') && Math.abs(Ores.oreWorth('coal', false, 10) - Ores.oreWorth('coal', false, 2.5)) < 1, '이벤트: 위 단계 50 %에서 멈춤');
  assert.ok(Math.abs(Ores.targetOf(false, 2) / Ores.EV_BASE - 1443.4 / 1184) < 0.002 && Math.abs(Ores.targetOf(true, 1) / Ores.EV_BASE - 1403 / 1184) < 0.002, '보너스·이벤트 비율 그대로');
  // 보석 (379: every rock alike) 달빛석 0.5 %, 루비·사파이어·에메랄드 5 ‱ each; a bonus 1.5 % / 14 ‱
  const gems = (main, bonus, mult = 1) => { const c = {}; for (let i = 0; i < 100000; i += 1) { const g = Ores.drawGem(main, (i + 0.5) / 100000, bonus, mult); if (g) c[g] = (c[g] || 0) + 1; } return c; };
  for (const k of ['granite', 'coal', 'silver', 'obsidian']) { assert.deepEqual(gems(k, false), { moonstone: 500, ruby: 50, sapphire: 50, emerald: 50 }, k); assert.deepEqual(gems(k, true), { moonstone: 1500, ruby: 140, sapphire: 140, emerald: 140 }, `${k} bonus`); }
  assert.deepEqual(gems('silver', false, 2), { moonstone: 1000, ruby: 100, sapphire: 100, emerald: 100 }, '이벤트 배수');
  assert.equal(Ores.drawGem('gold', 0.00005, false, 1, { moonstone: [0, 0], ruby: [0, 0], sapphire: [0, 0], emerald: [1, 1] }), 'emerald', '경제 표의 ‱');
  // 366 「캐기 한 번 ≈ 낚시 한 번(약 1,400P)」: one piece's merchant value, gems in -- 379: every rock the same, as often as each grows back as before
  const worth = (main) => { let s = 0; const N = 4000; let gp = 0; let gv = 0; for (const g of Ores.GEMS) { gp += g.pm / (g.per || 1000); gv += (g.pm / (g.per || 1000)) * g.price; }
    for (let i = 0; i < N; i += 1) s += Items.ITEMS[`ore_${Ores.drawOre(main, (i + 0.5) / N)}`].price; return gv + (1 - gp) * (s / N); };
  const even = Q.ROCKS.reduce((n, r) => n + worth(r.ore), 0) / Q.ROCKS.length; let tw = 0; let w = 0; for (const r of Q.ROCKS) { const k = 1 / Ores.regrowOf(r.ore); tw += k * worth(r.ore); w += k; }
  assert.ok(Math.abs(even - tw / w) < 5, `바위 고르게 ${Math.round(even)}P`); assert.ok(Q.ROCKS.every((r) => Math.abs(worth(r.ore) - tw / w) < tw / w * 0.1), '±10 %'); assert.ok(Math.abs(tw / w - 725) < 15, `맞힌 한 조각 ${Math.round(tw / w)}P`);
  // 379 결정 8 A: a mining about 600 P with a fifth missed for a 작은 돌 -- every rock
  for (const k of kinds) { const m = 0.8 * worth(k) + 0.2 * Items.ITEMS.stone.price; assert.ok(Math.abs(m - 600) < 60, `${k} 캐기 한 번 ${Math.round(m)}P`); }
});

test('채석장 서버: 곡괭이·자리·캐기 → 주 광석 · 곡괭이 닳음 · 못 맞히면 작은 돌만 · 다 캐면 캔 모습 → 다시 자람', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'quarry-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const a = await server.enter(await server.issue('광부'));
  const rock = Q.ROCKS[0]; const stand = Q.standOf(rock, 'full', 0);
  const v0 = (await req('/api/island/quarry', a)).data; assert.equal(v0.rocks.length, 40); assert.ok(v0.rocks.every((r) => r.left === Q.ORE_PER_ROCK && r.stage === 'full')); assert.deepEqual(v0.daily, { n: 0, max: null }); /* (379: no cap) */ assert.equal(v0.rocks[0].ore, 'granite');
  await req('/api/plaza/state', a, { x: stand.x, z: stand.z, yaw: stand.yaw, moving: false });
  assert.equal((await req('/api/island/quarry/start', a, { rock: rock.id, spot: 0 })).data.error, 'NO_PICKAXE');
  await req('/api/test/island/give', a, { itemId: 'pickaxe', qty: 1 }); await lifeOptIn(req, a);
  await req('/api/plaza/state', a, { x: stand.x + 5, z: stand.z, yaw: 0, moving: false });
  assert.equal((await req('/api/island/quarry/start', a, { rock: rock.id, spot: 0 })).data.error, 'TOO_FAR');
  const mine = async (press, draw = null, gem = null) => {
    await req('/api/plaza/state', a, { x: stand.x, z: stand.z, yaw: stand.yaw, moving: false });
    if (draw !== null) await req('/api/test/quarry/plan', a, { draw, ...(gem !== null ? { gem } : {}) });
    const s = await req('/api/island/quarry/start', a, { rock: rock.id, spot: 0 }); assert.equal(s.status, 200, JSON.stringify(s.data)); assert.equal(s.data.ms, Q.MINE_MS); assert.equal(s.data.plan.length, Q.ROUNDS); assert.equal(s.data.ore, 'granite');
    const t0 = Date.now(); const taps = s.data.plan.map((p) => ({ spot: p.spot, ms: 200 })); /* (1.10.351: the page's list at finish is not read -- a forged one) */
    const rid = crypto.randomUUID(); assert.equal((await req('/api/island/quarry/finish', a, { rock: rock.id, spot: 0, taps, requestId: rid })).data.error, 'COLLECT_TOO_SOON');
    if (press) await pressTimed(s.data.plan, t0);
    await new Promise((r) => setTimeout(r, Math.max(0, t0 + Q.MINE_MS - Date.now())));
    const f = await req('/api/island/quarry/finish', a, { rock: rock.id, spot: 0, taps, requestId: rid }); assert.equal(f.status, 200, JSON.stringify(f.data));
    assert.deepEqual((await req('/api/island/quarry/finish', a, { rock: rock.id, spot: 0, taps, requestId: rid })).data, f.data, '같은 요청은 한 번'); return f.data;
  };
  // 1.10.351 (Codex 341-350 P1): each press sent when it happens, 200 ms into its light
  const pressTimed = async (plan, t0) => { for (const [k, p] of plan.entries()) { await new Promise((r) => setTimeout(r, Math.max(0, t0 + k * Q.ROUND_MS + p.at + 200 - Date.now()))); assert.equal((await req('/api/island/quarry/tap', a, { round: k, spot: p.spot, ms: 200 })).status, 200); } };
  const miss = await mine(false); assert.equal(miss.ore, 0); assert.equal(miss.itemId, 'stone'); assert.equal(miss.left, Q.ORE_PER_ROCK, '바위 그대로'); assert.equal(miss.worn.uses, Items.TOOL_USES.pickaxe - 1, '곡괭이만 닳음');
  assert.equal((await req('/api/island/quarry', a)).data.daily.n, 1, '362 Codex P1 #1: 작은 돌도 하루 한도에 셈(일부러 놓쳐 남기기 막음)'); assert.equal(miss.daily.n, 1);
  const f1 = await mine(true, 0.1); assert.equal(f1.ore, 1); assert.equal(f1.itemId, 'ore_granite'); assert.equal(f1.name, '화강암'); assert.equal(f1.hits, 3); assert.equal(f1.left, Q.ORE_PER_ROCK, '379: 바위는 줄지 않음'); assert.equal(f1.worn.uses, Items.TOOL_USES.pickaxe - 2); assert.equal(f1.daily.n, 2);
  /* (379 사용자 「이것도 없애」: a rock never empties -- mined again and again, always full, its state never kept) */
  const f2 = await mine(true, 0.82); assert.equal(f2.itemId, `ore_${Ores.drawOre(rock.ore, 0.82, f2.bonus > 0)}`, '379: 그 바위의 고른 표대로'); assert.notEqual(f2.itemId, `ore_${rock.ore}`, '0.82: 제 광석 몫 밖'); assert.deepEqual([f2.left, f2.stage], [Q.ORE_PER_ROCK, 'full']);
  assert.equal(await lifeCount(req, a, 'ore', 2), 2, '575: 광석이 나온 두 번만');
  const bag = (await req('/api/island/bag', a)).data; const items = bag.bag?.items || bag.items || []; const count = (id) => items.filter((e) => e.itemId === id).reduce((n, e) => n + e.qty, 0);
  assert.equal(count('ore_granite'), 1); assert.equal(count(f2.itemId), 1); assert.equal(count('stone'), 1);
  assert.ok((await req('/api/island/quarry', a)).data.rocks.every((r) => r.stage === 'full' && r.left === Q.ORE_PER_ROCK), '모든 바위 늘 가득');
  { /* (383 Codex 371~380 #1: two finishes at once (a retry crossing the first) -- one judgement, one payment; a press after its finish is not kept) */
    await req('/api/plaza/state', a, { x: stand.x, z: stand.z, yaw: stand.yaw, moving: false });
    const s = await req('/api/island/quarry/start', a, { rock: rock.id, spot: 0 }); assert.equal(s.status, 200, JSON.stringify(s.data)); await new Promise((r) => setTimeout(r, Q.MINE_MS + 60));
    const before = { stone: count('stone') }; const both = await Promise.all([0, 1].map(() => req('/api/island/quarry/finish', a, { rock: rock.id, spot: 0, requestId: crypto.randomUUID() })));
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], JSON.stringify(both.map((r) => r.data)));
    assert.equal((await req('/api/island/quarry/tap', a, { round: 2, spot: s.data.plan[2].spot, ms: 200 })).status, 409, '끝난 뒤 누름은 안 받음');
    const b2 = (await req('/api/island/bag', a)).data; const after = (b2.bag?.items || b2.items || []).filter((e) => e.itemId === 'stone').reduce((n, e) => n + e.qty, 0); const ores = (b2.bag?.items || b2.items || []).filter((e) => /^(ore|gem)_/.test(e.itemId)).reduce((n, e) => n + e.qty, 0);
    assert.equal(after, before.stone + 1, '작은 돌 하나만'); assert.equal(ores, 2, '광석은 그대로(f1·f2)'); }
  { /* (383 Codex 371~380 #10: two at the same spot at once -- one starts, the other is told it is taken) */
    const b = await server.enter(await server.issue('광부둘')); await req('/api/test/island/give', b, { itemId: 'pickaxe', qty: 1 });
    for (const w of [a, b]) await req('/api/plaza/state', w, { x: stand.x, z: stand.z, yaw: stand.yaw, moving: false });
    const both = await Promise.all([a, b].map((w) => req('/api/island/quarry/start', w, { rock: rock.id, spot: 0 })));
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], JSON.stringify(both.map((r) => r.data))); assert.ok(both.some((r) => r.data.error === 'SPOT_BUSY'));
    for (const w of [a, b]) await req('/api/island/quarry/cancel', w, { rock: rock.id, spot: 0 }); }
  // 366 광석 개편 2: a gem instead of the ore -- the first of each its card (once an account), the island told
  const g1 = await mine(true, 0.1, 0.001); assert.equal(g1.itemId, 'gem_moonstone'); assert.equal(g1.gem, 'moonstone'); assert.equal(g1.name, '달빛석');
  assert.deepEqual(g1.firstGem, { id: 'moonstone', title: '첫 달빛석이에요!', line: require('../lib/gem-cards.json').moonstone.line, card: '/assets/items/cards/gem_moonstone_card.webp' });
  const g2 = await mine(true, 0.1, 0.001); assert.equal(g2.itemId, 'gem_moonstone'); assert.equal(g2.firstGem, undefined, '두 번째는 카드 없음');
  assert.equal((await mine(true, 0.1)).itemId, 'ore_granite', '정한 광석 뽑기에는 보석 없음');
  // 369 검토 #2 (사용자 A): 「채석 위 단계」 ×3 raises the ore's stage only -- a gem draw that the event would have tripled (moonstone 1.5 % with the
  // bonus, 0.02 under ×3) stays no gem
  const ev = await req('/api/admin/island-events', server.admin, { kind: 'catch', target: 'quarry_up', mult: 3, minutes: 30, text: '채석 위 단계 3배' }); assert.equal(ev.status, 200, JSON.stringify(ev.data));
  const between = g2.bonus > 0 ? 0.03 : 0.01; /* (the same presses as g2: moonstone 15‰ with the bonus or 5‰ without -- ×3 45‰ / 15‰; a draw between) */
  const gx = await mine(true, 0.1, between); assert.equal(gx.gem, undefined, `이벤트가 있어도 보석 확률 그대로 (보너스 ${gx.bonus})`); assert.match(gx.itemId, /^ore_/);
  // 1.10.350 화강암 벽 (사용자 182): granite only, never empty, outside the day's count -- the rocks shut at DAILY, the wall not
  assert.deepEqual([Q.DAILY, Q.ORE_PER_ROCK], [60, 8], '사용자 2026-11-17: 하루 60 · 366 바위 8');
  await req('/api/test/quarry/set', a, { daily: Q.DAILY }); await req('/api/plaza/state', a, { x: stand.x, z: stand.z, yaw: stand.yaw, moving: false });
  { const s = await req('/api/island/quarry/start', a, { rock: rock.id, spot: 0 }); assert.notEqual(s.data.error, 'DAILY_CAP', '379 사용자 「광석 캐기 제한을 없애고」: 하루 한도 없음'); /* (its pull let finish: the wall's below) */
    if (s.status === 200) { await new Promise((r) => setTimeout(r, Q.MINE_MS + 60)); await req('/api/island/quarry/finish', a, { rock: rock.id, spot: 0, taps: [], requestId: crypto.randomUUID() }); } }
  const nRocks = (await req('/api/island/quarry', a)).data.daily.n; /* (the day's count still kept -- the wall outside it) */
  const ws = Q.standOf(Q.WALL, 'full', 1); const wallMine = async (how = 'press') => { await req('/api/plaza/state', a, { x: ws.x, z: ws.z, yaw: ws.yaw, moving: false }); await req('/api/test/quarry/plan', a, { draw: 0.99 }); const s = await req('/api/island/quarry/start', a, { rock: 'wall', spot: 1 }); assert.equal(s.status, 200, JSON.stringify(s.data)); assert.equal(s.data.ore, 'granite'); const t0 = Date.now(); const taps = s.data.plan.map((p) => ({ spot: p.spot, ms: 200 }));
    if (how === 'press') await pressTimed(s.data.plan, t0); await new Promise((r) => setTimeout(r, Math.max(0, t0 + Q.MINE_MS - Date.now())));
    if (how === 'late') for (const [k, p] of s.data.plan.entries()) await req('/api/island/quarry/tap', a, { round: k, spot: p.spot, ms: 200 }); /* (the plan's taps all sent at the end, as Codex's forge) */
    const f = await req('/api/island/quarry/finish', a, { rock: 'wall', spot: 1, taps, requestId: crypto.randomUUID() }); assert.equal(f.status, 200, JSON.stringify(f.data)); return f.data; };
  const oresBefore = await lifeCount(req, a, 'ore');
  const w1 = await wallMine(); assert.equal(w1.itemId, 'ore_granite', '벽은 화강암만 (확률 0.99에도)'); assert.equal(w1.wall, true); assert.equal(w1.left, null); assert.equal(w1.daily.n, nRocks, '벽은 셈에 안 들어감');
  assert.equal(await lifeCount(req, a, 'ore', oresBefore + 1), oresBefore + 1, '575: 화강암 벽도 하나');
  const w2 = await wallMine(); assert.equal(w2.itemId, 'ore_granite', '비지 않음');
  // 1.10.351 Codex 341-350: the plan's taps made up and sent at the end -- a miss (P1); a miss at the wall gives nothing (#5)
  const bagOf = async () => { const b = (await req('/api/island/bag', a)).data; return (b.bag?.items || b.items || []).filter((e) => e.itemId === 'stone').reduce((n, e) => n + e.qty, 0); };
  const stones = await bagOf(); const forged = await wallMine('late'); assert.equal(forged.ore, 0, '끝에 몰아 보낸 타격은 늦음'); assert.ok(forged.hits < Q.HITS_NEEDED, `hits ${forged.hits}`); /* (only the last swing's can still fit the trip's allowance) */
  const missed = await wallMine('none'); assert.equal(missed.ore, 0); assert.equal(missed.itemId, null, '벽에서 못 맞히면 작은 돌 없음'); assert.equal(await bagOf(), stones, '작은 돌 그대로');
  { // (1.10.355 「두 번 맞히면 바로 결과」: after the server's own two timed hits, the finish before the swings' end -- one is not enough)
    await req('/api/plaza/state', a, { x: ws.x, z: ws.z, yaw: ws.yaw, moving: false }); const s = await req('/api/island/quarry/start', a, { rock: 'wall', spot: 1 }); assert.equal(s.status, 200, JSON.stringify(s.data)); const t0 = Date.now();
    await pressTimed(s.data.plan.slice(0, 1), t0); assert.equal((await req('/api/island/quarry/finish', a, { rock: 'wall', spot: 1, requestId: crypto.randomUUID() })).data.error, 'COLLECT_TOO_SOON', '한 번은 아직');
    await new Promise((r) => setTimeout(r, Math.max(0, t0 + Q.ROUND_MS + s.data.plan[1].at + 200 - Date.now()))); assert.equal((await req('/api/island/quarry/tap', a, { round: 1, spot: s.data.plan[1].spot, ms: 200 })).status, 200);
    const early = await req('/api/island/quarry/finish', a, { rock: 'wall', spot: 1, requestId: crypto.randomUUID() }); assert.equal(early.status, 200, JSON.stringify(early.data)); assert.equal(early.data.ore, 1); assert.ok(Date.now() - t0 < Q.MINE_MS - 300, '끝나기 전에 결과');
  }
});

test('채석장 타격 시각 (1.10.351 Codex P1): 서버가 받은 시각과 맞는 것만', () => {
  const plan = [{ spot: 1, at: 400, light: 1000 }, { spot: 2, at: 500, light: 1000 }];
  assert.deepEqual(Q.tapAt(plan, 0, { spot: 1, ms: 200 }, 400 + 200 + 80), { spot: 1, ms: 200, bonusMs: 200 }, '오간 시간 80 ms');
  assert.equal(Q.tapAt(plan, 0, { spot: 1, ms: 500 }, 6000).late, true, '끝나고 보낸 것');
  assert.equal(Q.tapAt(plan, 1, { spot: 2, ms: 500 }, 2000 + 500 + 100).late, true, '서버보다 이른 주장');
  assert.equal(Q.judge(plan, [Q.tapAt(plan, 0, { spot: 1, ms: 500 }, 6000), Q.tapAt(plan, 1, { spot: 2, ms: 500 }, 6000)]).hits, 0);
  assert.equal(Q.tapAt(plan, 5, { spot: 1, ms: 1 }, 1), null);
  // 362 Codex 351-360 P1 #2: a press 1.5 s after the light's middle told as its middle (500) -- judged at the server's time less a trip
  const forged = Q.tapAt(plan, 0, { spot: 1, ms: 500 }, 400 + 500 + 1500); assert.equal(forged.bonusMs, 1500 - Q.LAG_ALLOW + 500); assert.deepEqual([Q.judge(plan, [forged, null]).hits, Q.judge(plan, [forged, null]).bonus], [1, 0], '맞기는 하지만 보너스 아님(느린 폰의 정직한 타격도 맞음)');
  assert.equal(Q.judge(plan, [Q.tapAt(plan, 0, { spot: 1, ms: 500 }, 400 + 500 + 200), null]).bonus, 1, '오간 시간 200 ms 정직한 가운데는 보너스');
});

test('383 총괄 #534: 느린 폰은 게임이 뜬 때부터 늦음을 셈, 끝에 몰아 보낸 가짜는 한 판만, 한 누름은 한 판', () => {
  const plan = Q.planOf({ ore: 'clay' }, () => 0.5).map((r, i) => ({ ...r, spot: i })); /* (three rounds, light 1000, each at 500) */
  assert.ok(Q.LAG_MAX === 2000 && Q.SHOWN_MAX === 2500, '늦음 허용은 2 s 그대로');
  /* (a slow phone: its game shown 1.2 s after the start, its press's request 1.5 s on the way -- 2.7 s behind the start, 1.5 s behind the showing) */
  const since = plan[0].at + 300 + 1200 + 1500; const slow = Q.tapAt(plan, 0, { spot: 0, ms: 300 }, since, since - 1200);
  assert.equal(slow.late, undefined, '게임이 뜬 때부터면 맞음'); assert.deepEqual([Q.judge(plan, [slow, null, null]).hits, Q.judge(plan, [slow, null, null]).bonus], [1, 0], '보너스는 시작 기준(그대로)');
  assert.equal(Q.tapAt(plan, 0, { spot: 0, ms: 300 }, since).late, true, '게임 표시 신호가 없으면 예전처럼 늦음');
  assert.equal(Q.tapAt(plan, 0, { spot: 0, ms: 300 }, since, since + 5000).late, true, '신호는 시작보다 이르게 셀 수 없음');
  assert.equal(Q.tapAt(plan, 1, { spot: 1, ms: 900 }, 2000 + plan[1].at + 300, 2000 + plan[1].at + 300 - 1500).late, true, '서버 시작보다 이른 주장은 신호와 상관없이 늦음');
  /* (Codex 341-350 P1 kept: the plan's presses made up and all sent at the six seconds' end -- by the start, or by a word of showing as late as it
     counts (2.5 s) -- whatever ms they claim, only the last round can fit) */
  for (const at of [350, 500, 650]) for (const shownAt of [0, 1200, Q.SHOWN_MAX]) for (const ms of [0, 200, 650, 1300]) {
    const p = plan.map((r) => ({ ...r, at })); const arrive = shownAt + Q.MINE_MS;
    const end = p.map((r, k) => Q.tapAt(p, k, { spot: r.spot, ms }, arrive, arrive - shownAt));
    assert.ok(Q.judge(p, end).hits <= 1, `끝에 몰아 보냄 at ${at} shown ${shownAt} ms ${ms}`);
  }
  /* (총괄: the word of showing held back on purpose -- 2.5 s, or 4 s (counted as 2.5) -- and the list sent at the end after it: one round at most;
     the time won by holding the word is the word's own wait, no more) */
  for (const at of [350, 500, 650]) for (const word of [Q.SHOWN_MAX, 4000]) for (const ms of [0, 200, 650, 1300]) {
    const p = plan.map((r) => ({ ...r, at })); const shownAt = Math.min(word, Q.SHOWN_MAX); const arrive = word + Q.MINE_MS;
    const end = p.map((r, k) => Q.tapAt(p, k, { spot: r.spot, ms }, arrive, arrive - shownAt));
    assert.ok(Q.judge(p, end).hits <= 1, `신호 미룸 ${word} at ${at} ms ${ms}`);
  }
  /* (one press one round: a round's first kept, as server.js /api/island/quarry/tap -- a second for the same round thrown away; a press for round 0
     reaching the server in round 1's time is round 0's) */
  const presses = [null, null, null]; const keep = (k, tap) => { if (!presses[k]) presses[k] = tap; };
  keep(0, { spot: 0, ms: 300, arrive: since }); keep(0, { spot: 0, ms: 310, arrive: since + 20 });
  assert.equal(Math.floor((since - 1200) / Q.ROUND_MS), 1, '도착은 1판 시간');
  const taps = presses.map((p, k) => p && Q.tapAt(plan, k, p, p.arrive, p.arrive - 1200));
  assert.deepEqual(Q.judge(plan, taps), { hits: 1, bonus: 0, done: false }, '한 누름 한 판');
});
