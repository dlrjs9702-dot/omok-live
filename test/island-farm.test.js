'use strict';
// v1.10.318 마당 농사 F1 + 집 손보기 (public/plaza/island-farm.js; gamecenter-notes docs/yard-farming-20261109.md, docs/gather-must-ideas-
// 20261114.md 사용자 1A 2A 3B): the rules -- a cell's stages and compost, the week's owing by house size, 허름함 after a week missed,
// the yard's weeds a few a day; and the server -- beds by yard level, sow / feed / harvest into the bag, the 손보기 상자 (what is
// owed of each kind, the week's 보답 once, 허름함 gone), 재료로 쓰기, a yard weed pulled by anyone, the week's letter.
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { boot } = require('../test-support/test-server');
const { pinClock } = require('../test-support/fake-clock'); const CLOCK = pinClock(); // (466 결정 186: this file and its servers on one fixed day -- not the day it is run)
const Farm = require('../public/plaza/island-farm');
const Y = require('../public/plaza/island-yard');
const H = require('../public/plaza/island-home');
const T = require('../public/plaza/island-terrain');
const HOUR = 3600000;

test('마당 농사 규칙: 단계 4개(시간의 1/3마다), 퇴비 뒤 두 배, 집 크기별 손보기 양, 한 주 빠지면 허름함, 마당 잡초 하루 3포기·최대 12', () => {
  const c = { crop: 'carrot', at: 0 }; // (12 h)
  assert.deepEqual([0, 4, 8, 12, 99].map((h) => Farm.stageOf(c, h * HOUR)), [0, 1, 2, 3, 3]);
  /* time left: whole minutes rounded up, never 「60분」 */
  assert.deepEqual([10 * HOUR + 59.5 * 60000, 2 * HOUR, 61000, 5000].map(Farm.leftWord), ['11시간', '2시간', '2분', '1분']);
  assert.equal(Farm.leftWord(3 * HOUR + 5 * 60000), '3시간 5분');
  assert.equal(Farm.stageOf({ ...c, fed: 2 * HOUR }, 7 * HOUR - 1), 2); // (composted at 2 h: 2 h + 5 h twice = 12 h -- ripe at 7 h)
  assert.equal(Farm.ripeAt({ ...c, fed: 2 * HOUR }), 7 * HOUR);
  assert.equal(Farm.stageOf({ ...c, fed: 2 * HOUR }, 7 * HOUR), 3);
  assert.deepEqual(Farm.upkeepNeed(1), { weed: 30, twig: 10, stone: 5, ore: 5 }); assert.deepEqual(Farm.upkeepNeed(3), { weed: 45, twig: 15, stone: 8, ore: 8 }); assert.deepEqual(Farm.upkeepNeed(4), { weed: 60, twig: 20, stone: 10, ore: 10 }); // (1.10.323: 광석 5 a week, the house's size as the rest)
  const mon = Date.parse('2026-11-16T00:00:00+09:00'); assert.equal(Farm.weekOf(mon), '2026-11-16'); assert.equal(Farm.weekOf(mon - 1), '2026-11-09');
  assert.equal(Farm.upkeepState({ since: '2026-11-16' }, 2, mon + HOUR).shabby, false, '첫 주는 빚 없음');
  assert.equal(Farm.upkeepState({ since: '2026-11-09' }, 2, mon + HOUR).shabby, true, '지난주 안 냄');
  assert.equal(Farm.upkeepState({ since: '2026-11-09', done: ['2026-11-09'] }, 2, mon + HOUR).shabby, false, '지난주 냄');
  assert.equal(Farm.upkeepState({ since: '2026-11-02', done: ['2026-11-16'] }, 2, mon + HOUR).shabby, false, '이번 주 다 내면 바로 깨끗 (1.10.348 전 기록: 첫 판정)');
  // 1.10.348 4b: each owed week not done one step down from where it was counted (to 부서짐), a week done holds it; repair asks 81A
  const wk = (s) => Farm.wearOf(s, mon + HOUR);
  assert.deepEqual([wk({ since: '2026-10-26', levelWeek: '2026-10-26', level: 0 }).level, wk({ since: '2026-11-09', levelWeek: '2026-11-09', level: 0 }).level, wk({ since: '2026-11-02', levelWeek: '2026-11-02', level: 1, done: ['2026-11-09'] }).level], [3, 1, 2], '빠진 주마다 한 단계, 낸 주는 그대로, 부서짐까지');
  assert.equal(wk({ since: '2026-11-02', levelWeek: '2026-11-16', level: 2 }).level, 2, '이번 주는 아직 안 셈');
  /* (1.10.454 휴식 보호, 결정 117 A: away from 11-03 -- rest from 11-07: the weeks of 10-26 (its step 11-02) wears, 11-02 · 11-09 (steps 11-09 · 11-16) don't) */
  { const s = { since: '2026-10-26', levelWeek: '2026-10-26', level: 0 }; assert.equal(Farm.wearOf(s, mon + HOUR, '2026-11-07').level, 1); assert.equal(Farm.wearOf(s, mon + HOUR, '2026-11-20').level, 3, '쉬기 전 주는 그대로 셈'); assert.equal(Farm.wearOf(s, mon + HOUR, '2026-11-07').levelWeek, '2026-11-16'); }
  // (총괄 2026-11-17, 사용자 「압류 처분은 새 섬 이후로」: 4c 전에는 부서짐이 끝 -- 몇 주를 더 빠져도, 저장된 단계가 4여도 압류 없음)
  const long = wk({ since: '2026-06-01', levelWeek: '2026-06-01', level: 3 }); assert.equal(long.level, Farm.WEAR_MAX); assert.equal(Farm.WEAR_MAX, 3); assert.equal(Farm.decayOf(long.level), 'broken', '부서짐에 머묾');
  assert.equal(wk({ since: '2026-06-01', levelWeek: '2026-11-16', level: 4 }).level, 3, '저장된 4도 부서짐으로'); assert.equal(Farm.WEAR.length, 4, '압류 이름 없음');
  assert.deepEqual(Farm.repairNeed(1), { items: { twig: 10, stone: 10 }, points: 0 }); assert.deepEqual(Farm.repairNeed(2), { items: { granite: 10, iron: 3, twig: 10 }, points: 0 }, '새 섬 전: 통나무 대신 나뭇가지 두 배');
  assert.deepEqual(Farm.repairNeed(3), { items: { granite: 20, iron: 10, twig: 20 }, points: 20000 }); assert.equal(Farm.repairNeed(0), null);
  const box = [-5, 5, -5, 5]; const free = () => true;
  const a = Farm.growYardWeeds([], 'lot1', '2026-11-14', '2026-11-16', box, free); assert.equal(a.length, 6);
  assert.deepEqual(a, Farm.growYardWeeds([], 'lot1', '2026-11-14', '2026-11-16', box, free), '같은 날 같은 자리');
  assert.equal(Farm.growYardWeeds(a, 'lot1', '2026-11-16', '2026-11-30', box, free).length, Farm.YARD_WEEDS.MAX);
});

test('마당 농사·집 손보기 서버: 텃밭 개수(마당 단계) · 심기·퇴비·거두기 · 손보기 상자(종류별·보답 한 번·허름함) · 재료로 쓰기 · 마당 잡초 뽑기 · 주간 쪽지', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'farm-')); rmAtExit(dir);
  const server = await boot(t, dir, CLOCK); const { req } = server;
  const a = await server.enter(await server.issue('농사주인')); const b = await server.enter(await server.issue('이웃손님'));
  await req('/api/test/visit', a, {}); /* (in today, as the lobby's stream notes it -- else away: 454 휴식 보호 holds the wear) */
  const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === '농사주인');
  await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 500000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
  const stand = (who, x, z) => req('/api/plaza/state', who, { x, z, yaw: 0, moving: false });
  const give = (itemId, qty) => req('/api/test/island/give', a, { itemId, qty });
  const count = async (who, itemId) => ((await req('/api/island/bag', who)).data.bag?.items || (await req('/api/island/bag', who)).data.items || []).filter((e) => e.itemId === itemId).reduce((n, e) => n + (e.qty || 1), 0);
  const lot = Y.lotById('lot6');
  const door = T.facilityDoor('townhall'); await stand(a, door.x, door.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200);
  assert.equal((await req('/api/home/apply', a, { lot: lot.id, roof: 'red' })).status, 200);
  const ex = T.roomWorld(T.TOWNHALL_ROOM.exit.lx, T.TOWNHALL_ROOM.exit.lz); await stand(a, ex.x, ex.z); await req('/api/island/townhall/leave', a, {});
  // beds: two in a first yard, the third refused
  const beds = (await req('/api/test/home/furniture', a, { ids: [0, 1, 2].map(() => Y.goodId('farm_bed')) })).data.pieces;
  const spots = []; const box = Y.boxOf(lot, 1, 1);
  for (let lz = box[2] + 1.5; lz < box[3] - 1; lz += 0.5) for (let lx = box[0] + 1.5; lx < box[1] - 1.5; lx += 0.5) { const p = { uid: 'q', id: Y.goodId('farm_bed'), x: Y.snap(lx), z: Y.snap(lz), rot: 0 }; if (!Y.placeError(p, [], lot, 1, 1) && spots.every((s) => Math.abs(s.x - p.x) > 3 || Math.abs(s.z - p.z) > 2.2)) spots.push(p); }
  assert.ok(spots.length >= 3, '텃밭 자리 셋');
  const inYard = Y.world(lot, spots[0].x, spots[0].z - 1.4); await stand(a, inYard.x, inYard.z);
  for (let k = 0; k < 2; k += 1) { const r = await req('/api/home/yard', a, { uid: beds[k].uid, x: spots[k].x, z: spots[k].z, rot: 0 }); assert.equal(r.status, 200, JSON.stringify(r.data)); }
  assert.equal((await req('/api/home/yard', a, { uid: beds[2].uid, x: spots[2].x, z: spots[2].z, rot: 0 })).data.error, 'TOO_MANY_BEDS', '처음 마당은 텃밭 둘');
  // sow, compost, harvest
  await give('seed_carrot', 2); await give('compost', 1);
  const farm = (body) => req('/api/home/farm', a, { uid: beds[0].uid, ...body });
  let r = await farm({ slot: 0, action: 'plant', seed: 'seed_carrot' }); assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await farm({ slot: 0, action: 'plant', seed: 'seed_carrot' })).data.error, 'TAKEN');
  assert.equal((await farm({ slot: 1, action: 'plant', seed: 'seed_corn' })).data.error, 'MISSING');
  assert.equal((await farm({ slot: 0, action: 'harvest' })).data.error, 'NOT_RIPE');
  assert.equal((await farm({ slot: 0, action: 'feed', item: 'compost' })).status, 200); assert.equal((await farm({ slot: 0, action: 'feed', item: 'compost' })).data.error, 'FED');
  assert.equal((await farm({ slot: 1, action: 'plant', seed: 'seed_carrot' })).status, 200);
  await req('/api/test/home/farm-time', a, { ms: 13 * HOUR });
  r = await farm({ slot: 0, action: 'harvest' }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.qty, 3);
  assert.equal(await count(a, 'crop_carrot'), 3); assert.equal((await farm({ slot: 0, action: 'harvest' })).data.error, 'EMPTY');
  assert.equal((await req('/api/home/yard', a, { uid: beds[0].uid, remove: true })).data.error, 'BED_GROWING', '자라는 텃밭은 못 치움');
  { const view = (await req('/api/home', b)).data.lots.find((l) => l.id === lot.id); assert.equal(view.farm[beds[0].uid][1].crop, 'carrot', '이웃 화면에도 작물'); assert.equal(view.farm[beds[0].uid][0], null); }
  // (Codex 311-320 #4) the same cell of two beds sown at once: each its own crop, each harvested with its crops
  await give('seed_carrot', 2);
  const both = await Promise.all(beds.slice(0, 2).map((bd) => req('/api/home/farm', a, { uid: bd.uid, slot: 2, action: 'plant', seed: 'seed_carrot' }))); assert.ok(both.every((x) => x.status === 200), JSON.stringify(both.map((x) => x.data)));
  assert.notEqual(both[0].data.cell.id, both[1].data.cell.id, '텃밭마다 다른 작물 번호');
  await req('/api/test/home/farm-time', a, { ms: 13 * HOUR });
  for (const bd of beds.slice(0, 2)) { const h = await req('/api/home/farm', a, { uid: bd.uid, slot: 2, action: 'harvest' }); assert.equal(h.status, 200, JSON.stringify(h.data)); }
  assert.equal(await count(a, 'crop_carrot'), 9, '두 텃밭 모두 수확물');
  // the 손보기 상자: away from it no; each kind as much as owed; the week's 보답 once
  const B = H.upkeepBoxOf(lot, 1);
  assert.equal((await req('/api/home/upkeep', a, { action: 'give', itemId: 'weed' })).data.error, 'TOO_FAR');
  await stand(a, B.x, B.z + 0.8);
  await give('weed', 40); await give('branch', 6); await give('twig', 6); await give('stone', 5); await give('ore', 5); /* (1.10.323: 광석 too) */ assert.equal((await req('/api/home/upkeep', a, { action: 'give', itemId: 'ore' })).data.put, 5);
  r = await req('/api/home/upkeep', a, { action: 'give', itemId: 'weed' }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.put, 30);
  assert.equal((await req('/api/home/upkeep', a, { action: 'give', itemId: 'weed' })).data.error, 'ENOUGH'); assert.equal(await count(a, 'weed'), 10);
  assert.equal((await req('/api/home/upkeep', a, { action: 'give', itemId: 'branch' })).data.put, 6); assert.equal((await req('/api/home/upkeep', a, { action: 'give', itemId: 'twig' })).data.put, 4);
  const before = (await req('/api/points', a)).data.balance;
  r = await req('/api/home/upkeep', a, { action: 'give', itemId: 'stone' }); assert.equal(r.data.upkeep.done, true); assert.equal(r.data.reward, 10000);
  assert.equal((await req('/api/points', a)).data.balance - before, 10000, '한 주 보답');
  // weeks missed (1.10.348: two -- 낡음): worn for everyone, a letter each step, the week's letter; the week done holds it; 고치기 takes it up
  await req('/api/test/home/farm-time', a, { weeks: 2 });
  { const seen = (await req('/api/home', b)).data.lots.find((l) => l.id === lot.id); assert.equal(seen.shabby, true, '허름함'); assert.equal(seen.wear, 2, '두 주 빠져 낡음'); }
  assert.ok((await req('/api/island/mail', a)).data.letters.some((l) => l.id.startsWith('wear-') && l.text.includes('「낡음」')), '단계 내려간 편지');
  assert.ok((await req('/api/island/mail', a)).data.letters.some((l) => l.id === `upkeep-${Farm.weekOf(Date.now())}` && l.text.includes('잡초 30')), '주간 쪽지');
  await give('weed', 30); await give('branch', 10); await give('stone', 5); await give('ore', 5);
  for (const itemId of ['weed', 'branch', 'stone', 'ore']) { const g = await req('/api/home/upkeep', a, { action: 'give', itemId }); assert.equal(g.status, 200, `${itemId} ${JSON.stringify(g.data)}`); }
  assert.equal((await req('/api/home', b)).data.lots.find((l) => l.id === lot.id).wear, 2, '이번 주를 다 내도 지금 단계 그대로 (1.10.348)');
  assert.equal((await req('/api/home/upkeep', a, { action: 'repair' })).data.error, 'REPAIR_MISSING');
  await give('ore_granite', 10); await give('ore_iron', 3); await give('branch', 20); await give('stone', 10);
  r = await req('/api/home/upkeep', a, { action: 'repair' }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.to, '허름함'); assert.equal(await count(a, 'ore_iron'), 0);
  r = await req('/api/home/upkeep', a, { action: 'repair' }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.to, '깨끗함');
  assert.equal((await req('/api/home', b)).data.lots.find((l) => l.id === lot.id).shabby, false, '고치면 깨끗'); assert.equal((await req('/api/home/upkeep', a, { action: 'repair' })).data.error, 'HOUSE_CLEAN');
  // 재료로 쓰기: weeds into compost, stones into stepping stones (the 가구 창고)
  await give('weed', 3); r = await req('/api/home/upkeep', a, { action: 'craft', recipe: 'compost' }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(await count(a, 'compost'), 1);
  assert.equal((await req('/api/home/upkeep', a, { action: 'craft', recipe: 'stepping_stones' })).data.error, 'MISSING');
  await give('stone', 6); r = await req('/api/home/upkeep', a, { action: 'craft', recipe: 'stepping_stones' }); assert.equal(r.data.good, Y.goodId('stepping_stones'));
  await give('stone', 6); const r2 = await req('/api/home/upkeep', a, { action: 'craft', recipe: 'stepping_stones' }); assert.equal(r2.status, 200, JSON.stringify(r2.data)); assert.notEqual(r2.data.uid, r.data.uid, '만들 때마다 하나씩');
  assert.equal(r2.data.owed, undefined, '빚진 것 없이 바로 받음');
  // (366 별 가구: two kinds in one recipe -- both needed, both taken)
  await give('star_fragment', 10); assert.equal((await req('/api/home/upkeep', a, { action: 'craft', recipe: 'star_rug' })).data.error, 'MISSING', '반짝이 없으면 못 만듦');
  await give('star_fragment_shiny', 1); const rug = await req('/api/home/upkeep', a, { action: 'craft', recipe: 'star_rug' }); assert.equal(rug.status, 200, JSON.stringify(rug.data)); assert.equal(rug.data.good, 'star_rug__plain');
  assert.equal(await count(a, 'star_fragment'), 0); assert.equal(await count(a, 'star_fragment_shiny'), 0);
  // the yard's weeds: two days, six; a neighbour pulls one
  await req('/api/test/home/farm-time', a, { days: 2 });
  const weeds = (await req('/api/home', b)).data.lots.find((l) => l.id === lot.id).weeds; assert.equal(weeds.length, 6);
  const w = Y.world(lot, weeds[0].lx, weeds[0].lz); await stand(b, w.x + 0.5, w.z);
  r = await req('/api/home/yard/weed', b, { lot: lot.id, id: weeds[0].id }); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.left, 5);
  assert.equal((await req('/api/home/yard/weed', b, { lot: lot.id, id: weeds[0].id })).data.error, 'GONE'); assert.equal(await count(b, 'weed'), 1);
  // (576: the owner hears who helped -- one letter a day, its count written over; my own pull says nothing)
  const help = async (n) => { for (let i = 0; i < 40; i += 1) { const l = (await req('/api/island/mail', a)).data.letters.filter((x) => x.id.startsWith('yard-help-')); if (l.length && l[0].text.includes(`${n}포기`)) return l; await new Promise((ok) => setTimeout(ok, 50)); } return []; };
  { const l = await help(1); assert.equal(l.length, 1); assert.match(l[0].text, /이웃손님님 1포기$/); assert.equal(l[0].fromName, '내 마당'); await req('/api/island/mail/read', a, { id: l[0].id }); }
  const pull = async (who, k) => { const p = Y.world(lot, weeds[k].lx, weeds[k].lz); await stand(who, p.x + 0.5, p.z); return (await req('/api/home/yard/weed', who, { lot: lot.id, id: weeds[k].id })).status; };
  assert.equal(await pull(a, 1), 200); assert.equal(await pull(b, 2), 200); { const l = await help(2); assert.equal(l.length, 1, '하루 한 통'); assert.match(l[0].text, /이웃손님님 2포기$/); assert.equal(l[0].read, false, '더 뽑으면 다시 새 편지'); }
});
