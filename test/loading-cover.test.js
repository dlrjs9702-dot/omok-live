'use strict';
// 366 로딩 화면 + 관리자 로딩 팁: the cover's rule (steps, the scene ready -- 368 --, ten smooth frames, 20 s; the short one), the tips (only what is in the game,
// switched off, the admin's own -- 60 characters), the API (the list for anyone, the changes for the admin)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const L = require('../public/loading-cover.js');
const Tips = require('../lib/loading-tips');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot } = require('../test-support/test-server');

test('첫 입장 단계(467): 받기 → 모델 → 땅·충돌 준비 → 입장, 단계마다 실제 개수로 나아가고 넷 다 끝나야 걷힘 -- 90초는 안전망만', () => {
  const smooth = Array(10).fill(16); const rough = Array(10).fill(80); const base = { entered: true, boot: { done: 0, total: 100, finished: false }, elapsed: 1000 };
  const st = (o) => L.state({ ...base, ...o });
  assert.deepEqual([st({}).step, st({}).label, st({}).progress], [0, '받기', 0]);
  assert.equal(st({ boot: { done: 50, total: 100, finished: false } }).progress, 0.125, '받기 절반 = 전체의 1/8 (바이트 그대로)');
  assert.deepEqual([st({ boot: { done: 100, total: 100, finished: true } }).step, st({ boot: { done: 100, total: 100, finished: true } }).progress], [1, 0.25], '받기 끝, 장면은 아직: 모델');
  const fin = { boot: { done: 100, total: 100, finished: true }, running: true };
  assert.deepEqual([st({ ...fin, files: 10, mostFiles: 10 }).step, st({ ...fin, files: 10, mostFiles: 10 }).label], [1, '모델']);
  assert.equal(st({ ...fin, files: 5, mostFiles: 10 }).progress, (1 + 0.5) / 4, '모델 절반');
  const ground = { ...fin, files: 0, textures: 4, mostTextures: 8 }; assert.deepEqual([st(ground).step, st(ground).label, st(ground).progress], [2, '땅·충돌 준비', (2 + 0.5) / 4]);
  assert.equal(st({ ...fin, files: 0, textures: 0, compiled: false }).step, 2, '셰이더 첫 굽기 전');
  assert.equal(st({ ...fin, files: 0, textures: 0, compiled: true, physics: true }).step, 2, 'Rapier가 켜져 준비 중이면 땅·충돌 준비에 머묾');
  const ready = { ...fin, files: 0, textures: 0, compiled: true };
  assert.deepEqual([st({ ...ready, frames: rough, readyMs: 1000 }).step, st({ ...ready, frames: rough, readyMs: 1000 }).lift], [3, false], '입장: 느린 장면');
  assert.deepEqual([st({ ...ready, frames: smooth }).step, st({ ...ready, frames: smooth }).lift, st({ ...ready, frames: smooth }).progress], [4, true, 1]);
  assert.equal(st({ ...ready, frames: rough, readyMs: L.SETTLE_MS }).lift, true, '준비 뒤 3초면 장면이 느려도 들어감 (소프트웨어 그리기)');
  assert.equal(st({ ...fin, files: 3, frames: smooth, elapsed: 20000 }).lift, false, '20초(368)에 그냥 걷히지 않음: 준비 전에는 안 들어감');
  const cap = st({ ...fin, files: 3, elapsed: L.CAP_MS }); assert.deepEqual([cap.lift, cap.timedOut], [true, true], '90초: 안전망 (보고됨)');
  assert.equal(L.state({ entered: true, running: true, files: 0, textures: 0, compiled: true, frames: smooth, elapsed: 500 }).step, 4, 'GameBoot 없이(꺼진 캐시)도');
  // the short one (a place change that is not ready): five frames under 100 ms, 8 s at most
  const slowPhone = Array(5).fill(48); assert.equal(L.state({ entered: true, running: true, ready: true, frames: slowPhone, elapsed: 600, short: true }).lift, true, '짧은 덮개: 느린 폰 20 fps도 걷힘');
  assert.equal(L.state({ entered: true, running: true, ready: true, frames: [...Array(4).fill(30), 250], elapsed: 600, short: true }).lift, false, '짧은 덮개: 컴파일 걸림 하나면 기다림');
  assert.equal(L.state({ entered: true, running: true, ready: true, readyMs: 1600, frames: Array(5).fill(370), elapsed: 2500, short: true }).lift, true, '짧은 덮개: 느린 기계(2.7 fps)도 준비 1.5초면 걷힘');
  assert.equal(L.state({ entered: true, running: true, ready: true, readyMs: 1600, frames: Array(10).fill(370), elapsed: 2500 }).lift, false, '첫 입장 덮개는 그대로 부드러운 장면을 기다림');
  assert.equal(L.state({ entered: true, running: true, ready: false, frames: slowPhone, elapsed: 14999, short: true }).lift, false); assert.deepEqual(L.state({ entered: true, running: true, ready: false, elapsed: 15000, short: true }).timedOut, true, '짧은 덮개는 8초면 열어요');
  assert.equal(L.pickTip(['a', 'b'], 'a', () => 0.9), 'b', '같은 팁 두 번 연속 없음'); assert.equal(L.pickTip(['a'], 'a'), 'a');
});

test('기다리는 카드(467 d): 오늘의 섬 · 할 일 · 주민 · 도감 · 명예 · 조작법 · 그새 바뀐 것, 로그인 전에는 할 일 · 명예 빠짐, 말할 것 없는 카드는 없음', () => {
  const d = { today: { festival: null, next: { name: '연말 카운트다운' }, weather: 'rain', contest: { name: '반응속도', start: Date.parse('2026-12-06T14:00:00+09:00'), phase: 'soon' } },
    resident: { name: '누리', line: '안녕!' }, dex: { name: '멸치', line: '떼 물고기', where: '바다' }, notices: [{ title: '고친 것들' }, { title: '집 공사' }], me: { errands: ['a', 'b', 'c', 'd'], streak: 3, titles: ['낚시왕'] } };
  const all = L.cards(d, { personal: true, controls: 'WASD 걷기' });
  assert.deepEqual(all.map((c) => c.kind), ['today', 'todo', 'resident', 'dex', 'honor', 'controls', 'news']);
  assert.deepEqual(all[0].lines, ['다음 행사: 연말 카운트다운', '날씨: 비', '대회: 14:00 반응속도']);
  assert.equal(all[1].lines.length, 3, '할 일 3개'); assert.deepEqual(all[4].lines, ['연속 출석 3일', '칭호: 낚시왕']);
  assert.deepEqual(L.cards(d, { personal: false, controls: 'x' }).map((c) => c.kind), ['today', 'resident', 'dex', 'controls', 'news'], '로그인 전: 개인 카드 없음');
  assert.deepEqual(L.cards(null, { controls: '막대 걷기' }).map((c) => c.kind), ['controls'], '데이터가 없어도 조작법은');
  assert.deepEqual(L.cards({ me: { errands: [], streak: 0, titles: [] } }, { personal: true }).map((c) => c.kind), [], '빈 할 일 · 명예는 안 보임');
});

test('카드 API(467): 로그인 없이는 공개 카드만, 로그인하면 내 할 일 · 연속 출석 · 칭호, 아무것도 쓰지 않음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'loading-cards-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server; const guest = await server.enter(await server.issue('카드'));
  const pub = await req('/api/island/loading-cards'); assert.equal(pub.status, 200, JSON.stringify(pub.data));
  assert.ok(['clear', 'rain', 'rainbow'].includes(pub.data.today.weather)); assert.ok(pub.data.resident.name && pub.data.resident.line); assert.ok(pub.data.dex.name && pub.data.dex.line);
  assert.equal(pub.data.notices.length, 2); assert.ok(!/^\[업데이트\]|^v1\./.test(pub.data.notices[0].title), pub.data.notices[0].title); assert.equal(pub.data.me, undefined, '개인 정보 없음');
  const mine = (await req('/api/island/loading-cards', guest)).data; assert.deepEqual(Object.keys(mine.me).sort(), ['errands', 'streak', 'titles']); assert.ok(Array.isArray(mine.me.errands));
  assert.equal((await req('/api/points/attendance/month', guest)).data.days?.length ?? 0, 0, '카드가 출석을 찍지 않음');
});

test('로딩 팁: 기능이 있는 것만, 끈 것 빼고, 내 팁(60자) 추가·고치기·끄기·지우기, 기본 팁은 켜고 끄기만', () => {
  const shown = Tips.shown({}); assert.ok(shown.length >= 50 && shown.length < Tips.DEFAULTS.length, '기능을 기다리는 팁은 빠짐');
  for (const t of Tips.DEFAULTS.filter((x) => x.needs && !Tips.LIVE.has(x.needs))) assert.ok(!shown.includes(t.text), t.text);
  let doc = Tips.change({}, { id: 'd0', on: false }).doc; assert.ok(!Tips.shown(doc).includes(Tips.DEFAULTS[0].text));
  assert.equal(Tips.change(doc, { add: '가'.repeat(61) }).error, 'TEXT'); doc = Tips.change(doc, { add: '  새 팁이에요  ' }).doc; const own = doc.own[0]; assert.equal(own.text, '새 팁이에요'); assert.ok(Tips.shown(doc).includes('새 팁이에요'));
  doc = Tips.change(doc, { id: own.id, text: '고친 팁' }).doc; assert.ok(Tips.shown(doc).includes('고친 팁'));
  doc = Tips.change(doc, { id: own.id, on: false }).doc; assert.ok(!Tips.shown(doc).includes('고친 팁'));
  assert.equal(Tips.change(doc, { id: 'd1', text: 'x' }).error, 'DEFAULT'); assert.equal(Tips.change(doc, { id: 'd1', remove: true }).error, 'DEFAULT');
  doc = Tips.change(doc, { id: own.id, remove: true }).doc; assert.equal(doc.own.length, 0); assert.equal(Tips.change(doc, { id: 'nope', on: true }).error, 'NO_TIP');
  const view = Tips.adminView(doc); assert.equal(view.defaults.length, Tips.DEFAULTS.length); assert.equal(view.defaults[0].on, false); assert.ok(view.defaults.some((t) => t.waiting));
});

test('로딩 팁 API: 목록은 누구나, 바꾸기는 관리자만, 저장하면 바로 목록에', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'loading-tips-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req, admin } = server; const guest = await server.enter(await server.issue('손님'));
  const before = (await req('/api/island/loading-tips', guest)).data.tips; assert.ok(before.length >= 50);
  assert.ok([401, 403].includes((await req('/api/admin/loading-tips', guest, { add: '몰래' })).status));
  const added = await req('/api/admin/loading-tips', admin, { add: '관리자가 쓴 팁' }); assert.equal(added.status, 200, JSON.stringify(added.data)); assert.equal(added.data.own[0].text, '관리자가 쓴 팁');
  assert.ok((await req('/api/island/loading-tips', guest)).data.tips.includes('관리자가 쓴 팁'));
  assert.equal((await req('/api/admin/loading-tips', admin, { add: '가'.repeat(61) })).data.error, 'BAD_TIP');
});
