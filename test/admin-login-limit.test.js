'use strict';
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { boot } = require('../test-support/test-server');

// the administrator's login: 5 wrong an address (an IPv6 /64 as one), 60 in all -- and a device that has been in before is never kept out by others
test('관리자 로그인 제한: 주소마다 5번(IPv6는 /64), 전체 60번, 들어온 적 있는 기기는 남의 시도에 안 막힘, 실패는 횟수만 기록', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'admin-limit-')); rmAtExit(dir);
  const server = await boot(t, dir);
  const login = async (ip, password, device) => { const r = await fetch(`${server.base}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ password, ...(device ? { device } : {}) }) }); return { status: r.status, data: await r.json() }; };
  const right = 'look-test'; const wrong = 'not-it-secret';
  const first = await login('10.1.0.1', right); assert.equal(first.status, 200); const device = first.data.device; assert.ok(device);
  assert.equal((await login('10.1.0.1', right, device)).data.device, undefined, '아는 기기는 새로 안 줌');
  for (let i = 0; i < 5; i += 1) assert.equal((await login(`2001:db8:1:2::${i + 1}`, wrong)).status, 403);
  assert.equal((await login('2001:db8:1:2:aaaa:bbbb:cccc:dddd', right)).status, 429, '같은 /64는 한 주소');
  assert.equal((await login('2001:db8:1:3::1', right)).status, 200, '다른 집은 괜찮음');
  for (let i = 0; i < 4; i += 1) assert.equal((await login('10.1.0.9', wrong)).status, 403);
  assert.equal((await login('10.1.0.9', right)).status, 200, '맞히면 그 주소의 횟수를 지움'); assert.equal((await login('10.1.0.9', wrong)).status, 403);
  const many = await Promise.all(Array.from({ length: 80 }, (_, i) => login(`10.2.0.${i + 1}`, wrong)));
  assert.equal(many.filter((r) => r.status === 403).length, 50, '모두 60번까지'); assert.equal((await login('10.3.0.1', right)).status, 429);
  assert.equal((await login('10.3.0.2', right, device)).status, 200, '들어온 적 있는 기기는 그대로'); assert.equal((await login('10.3.0.3', right, 'made-up-device-token')).status, 429, '지어낸 기기는 아님');
  for (let i = 0; i < 10; i += 1) assert.equal((await login(`10.4.0.${i + 1}`, wrong, device)).status, 403); assert.equal((await login('10.4.0.99', right, device)).status, 429, '아는 기기도 10번까지');
  const logs = server.logs(); assert.match(logs, /\[admin\] 로그인 실패 · 최근 15분 60번/); for (const s of [wrong, right, '10.2.0.1', device]) assert.ok(!logs.includes(s), '비밀번호 · 주소 · 기기는 기록에 없음');
});
