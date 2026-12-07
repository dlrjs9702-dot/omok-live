'use strict';
// 1.10.469 이용 수 세기 (결정 194 A): day sums by feature -- people once each, times every time; the line never carries who
const test = require('node:test');
const assert = require('node:assert/strict');
const { createUsage, routeFeature, CLIENT_FEATURES } = require('../lib/usage-count');

test('이용 수: 기능별 사람 수(한 번씩) · 횟수, 로그 줄에는 합계만', () => {
  const u = createUsage();
  u.hit('ride.taxi', 'guest:aaaa1111'); u.hit('ride.taxi', 'guest:aaaa1111'); u.hit('ride.taxi', 'guest:bbbb2222'); u.hit('island.fish', 'guest:aaaa1111');
  u.hit('login.id', '203.0.113.9'); u.hit('', 'x');
  assert.deepEqual(u.summary(), { 'island.fish': { people: 1, times: 1 }, 'login.id': { people: 1, times: 1 }, 'ride.taxi': { people: 2, times: 3 } });
  const line = u.line('2026-12-07', '1.10.469');
  assert.match(line, /^\[usage\] \{"day":"2026-12-07","version":"1\.10\.469","features":\{/);
  assert.doesNotMatch(line, /guest:|aaaa1111|203\.0\.113/);
  u.reset(); assert.deepEqual(u.summary(), {});
});

test('이용 수: 세는 경로와 화면이 알리는 기능', () => {
  assert.equal(routeFeature('POST', '/api/island/taxi/call'), 'ride.taxi');
  assert.equal(routeFeature('GET', '/api/island/taxi/call'), null);
  for (const [path, f] of [['/api/island/boat/board', 'ride.boat'], ['/api/island/train/board', 'ride.train'], ['/api/island/flea/list', 'flea.list'], ['/api/island/flea/buy', 'flea.buy'],
    ['/api/account/login', 'login.id'], ['/island/guest-entry', 'login.file'], ['/api/island/fish/finish', 'island.fish'], ['/api/island/insect/catch', 'island.insect'],
    ['/api/island/stocks/order', 'island.stocks'], ['/api/island/bank', 'island.bank']]) assert.equal(routeFeature('POST', path), f, path);
  assert.deepEqual([...CLIENT_FEATURES], ['theme.light']);
});

test('이용 수: server.js가 세는 곳에 붙어 있다 (판 게임 · 메신저 · 자전거 · 잿빛 원정 · 영웅전 · 하루 한 번 줄)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  for (const needle of ["usage.hit(sticker ? 'messenger.sticker' : ids.length ? 'messenger.photo' : 'messenger.chat'", "usage.hit('ride.bike'", "usage.hit('game.rpg.enter'", "usage.hit('game.herosurv'", 'const id = `game.${room.gameType', 'console.log(usage.line(clientLoggedDay', 'UsageCount.routeFeature(req.method, pathname)']) assert.ok(src.includes(needle), needle);
  /* (475 Codex 461-470 a-18: a login counted by the account that logged in -- id, device and file -- not the address) */
  assert.ok(src.includes('usage.hit(feature, res.usageWho || usageOf')); assert.equal(src.split('res.usageWho = key.id').length - 1, 3);
});
