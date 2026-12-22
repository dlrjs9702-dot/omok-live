'use strict';
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { boot } = require('../test-support/test-server');

// the administrator's login: 5 tries an address (an IPv6 home's /64 is one), 60 wrong in all -- the second never for a network someone has logged in from
test('관리자 로그인 제한: 주소마다 5번(IPv6는 앞 네 묶음), 모르는 주소는 틀린 것 모두 60번, 로그인한 적 있는 주소는 남의 시도에 안 막힘', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'admin-limit-')); rmAtExit(dir);
  const server = await boot(t, dir); const right = 'look-test'; const wrong = 'not-it-secret';
  const post = async (route, ip, body) => (await fetch(server.base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(body) })).status;
  const login = (ip, password) => post('/api/admin/login', ip, { password });
  const k = await server.issue('집손님'); await server.req('/api/test/login-id', server.admin, { keyId: k.id, loginId: 'home_guest' });
  assert.equal(await post('/api/account/login', '2001:db8:7:7::5', { loginId: 'home_guest', password: 'secret123' }), 200);
  for (let i = 0; i < 5; i += 1) assert.equal(await login(`2001:db8:1:2::${i + 1}`, wrong), 403);
  assert.equal(await login('2001:db8:1:2:aaaa:bbbb:cccc:dddd', right), 429, '같은 집'); assert.equal(await login('2001:db8:1:3::1', right), 200, '다른 집');
  const many = await Promise.all(Array.from({ length: 70 }, (_, i) => login(`10.2.0.${i + 1}`, wrong)));
  assert.equal(many.filter((r) => r === 403).length, 55, '틀린 것 모두 60번까지');
  assert.equal(await login('10.3.0.1', right), 429, '모르는 주소'); assert.equal(await login('2001:db8:7:7:1:2:3:4', right), 200, '계정으로 들어온 적 있는 집');
  const logs = server.logs(); assert.match(logs, /\[admin\] 로그인 실패 · 최근 15분 60번/); for (const s of [wrong, right, '10.2.0.1', '2001:db8']) assert.ok(!logs.includes(s), '비밀번호 · 주소는 기록에 없음');
});
