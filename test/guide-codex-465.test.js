'use strict';
// 1.10.465 Codex 452~460 #9 (결정 186): the 첫날 안내's 출석 · 낚싯대 · 물고기 steps by the server's records -- the order alone never pays the 2,000P
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');
const Together = require('../lib/island-together');

test('465 첫날 안내: 출석 · 낚싯대 · 물고기는 서버 기록으로 확인, 순서만으로는 보상 없음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'guide465-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('첫날손님'));
  const guide = (body) => req('/api/island/guide', a, body);
  const bal = async () => (await req('/api/points', a)).data.balance;
  assert.equal((await guide({ restart: true })).data.step, 0);
  await guide({ done: 'move' }); await guide({ done: 'camera' });
  assert.equal((await guide({ done: 'attend' })).data.step, 2, '출석 안 하면 그대로');
  assert.equal((await req('/api/points/attendance', a, {})).status, 200);
  assert.equal((await guide({ done: 'attend' })).data.step, 3, '오늘 출석 -- 다음');
  assert.equal((await guide({ done: 'rod' })).data.step, 3, '낚싯대 없으면 그대로');
  await req('/api/test/island/give', a, { itemId: 'fishing_rod', qty: 1 });
  assert.equal((await guide({ done: 'rod' })).data.step, 4);
  assert.equal((await guide({ done: 'fish' })).data.step, 4, '물고기 잡은 적 없으면 그대로');
  await req('/api/test/island/give', a, { itemId: 'fish_mackerel', qty: 1, meta: { size: 30 } }); assert.equal((await guide({ done: 'fish' })).data.step, 4, '받은 물고기는 잡은 것이 아님 (475 a-16)');
  await req('/api/test/island/give', a, { itemId: 'fish_goby', qty: 1, meta: { size: 8 }, dex: true });
  assert.equal((await guide({ done: 'fish' })).data.step, 5);
  const b0 = await bal(); await guide({ done: 'games' }); const end = (await guide({ done: 'menu' })).data;
  assert.deepEqual([end.done, end.gift, (await bal()) - b0], [true, Together.GUIDE_GIFT, Together.GUIDE_GIFT]);
  // 576 ⑦: the account's first day; a notice of what changed before it was made is not for it, one after is
  assert.equal(end.firstDay, true);
  const note = (id, startAt) => req('/api/test/events', a, { event: { id, notice: true, rewardPoints: 0, title: '바뀐 것', headline: '바뀌었어요', message: '내용', buttonLabel: '확인', note: '바뀐 것', successMessage: '확인', startAt, endAt: '2099-01-01T00:00:00+09:00', active: true } });
  const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 23) + '+09:00';
  assert.equal((await note('changed_before', '2026-10-01T00:00:00+09:00')).status, 200); assert.equal((await note('changed_after', now)).status, 200);
  assert.deepEqual((await req('/api/events', a)).data.events.map((e) => e.id), ['changed_after']);
});
