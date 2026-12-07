'use strict';
const fs2 = require('node:fs');
// 1.10.457 게임관 별 3개 (lib/solo-stars.js, 결정 133~139 A): stars from my records (old ones counted the first time), 10 · 25 · 40 a title and a yard decor
// once each, no points; a 「너무 빠름」 clear none
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');
const Stars = require('../lib/solo-stars');
const F = require('../public/plaza/island-furniture');
const Y = require('../public/plaza/island-yard');
const C = require('../public/plaza/island-calendar');

test('457 별 기준 · 단계 · 장식 · 칭호', () => {
  assert.equal(Stars.GAMES.length, 21); assert.equal(Stars.starsAll({}).max, 63); /* (460 H2: 21 games) */
  for (const t of Stars.TIERS) { assert.ok(F.good(t.decor), t.decor); assert.ok(Y.shapeOf(t.decor), t.decor); assert.equal(C.titleOf(t.title)?.name, t.name); }
  assert.deepEqual(Stars.TIERS.map((t) => [t.at, t.name]), [[10, '별 줍는 사람'], [25, '별을 모으는 사람'], [40, '별빛 수집가']]);
  for (const [id, sc] of Object.entries(Stars.SCORE)) { const at = Array.isArray(sc) ? sc : sc.at; assert.equal(at.length, 3, id); assert.ok(Array.isArray(sc) ? at[0] < at[1] && at[1] < at[2] : at[0] > at[1] && at[1] > at[2], id); }
});

test('457 별 서버: 지난 기록도 한 번에, 10개에 칭호 · 장식 한 번, 포인트 없음, 너무 빠른 기록은 별 없음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stars-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('별모으기'));
  const rec = (game, level, ms) => req('/api/test/solo/record', a, { game, level, ms });
  const stars = async () => (await req('/api/solo/stars', a)).data;
  let s = await stars(); assert.deepEqual([s.total, s.max, s.tiers.map((x) => x.got)], [0, 63, [false, false, false]]);
  const bal0 = (await req('/api/points', a)).data.balance;
  // records kept before -- counted at the first look: whack 600 (3), reaction 250 ms (2), sudoku easy + hard (2), a too-fast normal (0)
  await rec('whack', 'normal', 600); await rec('reaction', 'normal', 250); await rec('sudoku', 'easy', 20000); await rec('sudoku', 'normal', 5000); await rec('sudoku', 'hard', 90000);
  s = await stars(); assert.deepEqual([s.games.whack, s.games.reaction, s.games.sudoku, s.total], [3, 2, 2, 7]);
  // three more: 10 -- 「별 줍는 사람」 and the 작은 별 등, once
  await rec('colorfind', 'normal', 30); s = await stars(); assert.equal(s.total, 10); assert.deepEqual(s.tiers.map((x) => x.got), [true, false, false]);
  await stars();
  const owned = (await req('/api/island/furniture/mine', a)).data.pieces.filter((p) => p.id === 'yard_starlight_lamp__plain'); assert.equal(owned.length, 1, '장식 한 번');
  const titles = (await req('/api/skins', a)).data; assert.ok(JSON.stringify(titles).includes('title_star_1'), '칭호');
  const mail = (await req('/api/island/mail', a)).data.letters.find((l) => l.from === 'gamehall' && l.text.includes('별 10개')); assert.ok(mail); assert.match(mail.text, /작은 별 등이 창고에/);
  assert.equal((await req('/api/points', a)).data.balance, bal0, '포인트 없음');
});

test('465 Codex 452~460 #1: 별 장식을 벼룩시장에 맡긴 뒤 별을 다시 열어도 장식이 또 생기지 않음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stars-flea-')); rmAtExit(dir);
  let server = await boot(t, dir); let { req } = server; const aKey = await server.issue('별장식팔기');
  let a = await server.enter(aKey);
  const rec = (game, level, ms) => req('/api/test/solo/record', a, { game, level, ms });
  await rec('whack', 'normal', 600); await rec('reaction', 'normal', 250); await rec('sudoku', 'easy', 20000); await rec('sudoku', 'normal', 5000); await rec('sudoku', 'hard', 90000); await rec('colorfind', 'normal', 30);
  assert.equal((await req('/api/solo/stars', a)).data.total, 10);
  const lamp = () => req('/api/island/furniture/mine', a).then((r) => r.data.pieces.filter((p) => p.id === 'yard_starlight_lamp__plain'));
  /* (475 Codex 461-470 a-3: given before 465 -- no trophyClaims entry -- and then put up: still not given again) */
  await server.stop(); { const pFile = path.join(dir, 'points.json'); const raw = JSON.parse(fs2.readFileSync(pFile, 'utf8')); const ks = Object.keys(raw.island.world).filter((k) => k.startsWith('trophyClaims:')); assert.ok(ks.length); for (const k of ks) delete raw.island.world[k]; fs2.writeFileSync(pFile, JSON.stringify(raw)); }
  server = await boot(t, dir); ({ req } = server); a = await server.enter(aKey);
  const [piece] = await lamp(); assert.ok(piece);
  const listed = await req('/api/island/flea/list', a, { requestId: require('node:crypto').randomUUID(), uid: piece.uid, price: 1000 });
  if (listed.status === 200) { await req('/api/solo/stars', a); assert.equal((await lamp()).length, 0, '맡긴 장식이 다시 생기지 않음'); }
  else assert.equal(listed.data.error, 'FLEA_NOT_SELLABLE');
});

test('465 Codex 452~460 #7: 너무 빠른 최단 기록이 있어도 다음 정상 완료로 그 난이도 별', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stars-fast-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('빠른기록'));
  const rec = (game, level, ms) => req('/api/test/solo/record', a, { game, level, ms });
  await rec('sudoku', 'normal', 5000); assert.equal((await req('/api/solo/stars', a)).data.games.sudoku, 0, '너무 빠름: 별 없음');
  await rec('sudoku', 'normal', 40000); assert.equal((await req('/api/solo/stars', a)).data.games.sudoku, 1, '느려도 정상 완료면 별');
});
