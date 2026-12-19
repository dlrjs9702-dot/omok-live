'use strict';
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { boot } = require('../test-support/test-server');
const Q = require('../lib/island-quests');
const { heroDoneNotice } = require('../lib/point-events');

// 497 A 변신 완주: the story's last step handed in gives its title (kept) and one line on the board for 3 days; no points
test('변신 완주 소식: 3일 안의 것만, 가장 최근이 머리글', () => {
  const now = Date.UTC(2026, 11, 19);
  assert.equal(heroDoneNotice([{ name: '가', hero: 'ironman', at: now - 4 * 86400000 }], now), null, '3일 지난 것은 없음');
  const ev = heroDoneNotice([{ name: '가', hero: 'ironman', at: now - 86400000 }, { name: '나', hero: 'batman', at: now }], now);
  assert.equal(ev.rewardPoints, 0); assert.match(ev.headline, /나님이 배트맨/); assert.equal(ev.message, '나 · 배트맨, 가 · 아이언맨');
});

test('변신 완주: 마지막 단계를 내면 칭호와 알림판 한 줄, 포인트 없음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'herodone-')); rmAtExit(dir);
  const server = await boot(t, dir, { HERO_DONE_NOTICE: '1' }); const { req } = server;
  assert.equal((await req('/api/admin/island/ability', server.admin, { id: 'shield', on: true })).data.ok, true);
  const sa = await server.enter(await server.issue('방패완주')); assert.ok(sa, server.logs());
  const at = Q.STORIES.cap_shield.at; const stand = () => req('/api/plaza/state', sa, { x: at.x + 1, z: at.z, yaw: 0 });
  await stand(); await new Promise((r) => setTimeout(r, 300)); await stand();
  const before = (await req('/api/points', sa)).data.balance;
  await req('/api/test/quest/take', sa, { stories: ['cap_shield'], step: Q.STORIES.cap_shield.steps.length - 1, count: 3 });
  const said = (await req('/api/island/event', sa, { id: 'questcap_shield' })).data; assert.match(said.say || '', /방패를 던질 수/, JSON.stringify(said));
  const titles = (await req('/api/skins', sa)).data.dexTitles.map((x) => x.id);
  assert.ok(titles.includes('title_hero_captainamerica'), JSON.stringify(titles));
  const ev = (await req('/api/events', sa)).data.events.find((e) => e.id.startsWith('hero_done_'));
  assert.ok(ev, '알림판 한 줄'); assert.match(ev.headline, /방패완주님이 캡틴 아메리카/);
  assert.equal((await req('/api/points', sa)).data.balance, before, '포인트 없음');
  /* (#762 2nd read) finished with its title's save failed: given quietly on a later quest look */
  const sb = await server.enter(await server.issue('방패늦게')); const standB = () => req('/api/plaza/state', sb, { x: at.x + 1, z: at.z, yaw: 0 });
  await standB(); await new Promise((r) => setTimeout(r, 300)); await standB();
  await req('/api/test/quest/take', sb, { stories: ['cap_shield'], step: Q.STORIES.cap_shield.steps.length - 1, count: 3 });
  await req('/api/test/festival/titlefail', server.admin, { n: 1 });
  await req('/api/island/event', sb, { id: 'questcap_shield' });
  const mine = async () => (await req('/api/skins', sb)).data.dexTitles.map((x) => x.id).includes('title_hero_captainamerica');
  assert.match(server.logs(), /완주 기록 실패/, 'the title save failed');
  let got = false; for (let i = 0; i < 30 && !got; i += 1) { await standB(); await new Promise((r) => setTimeout(r, 100)); got = await mine(); }
  assert.ok(got, '다음에 퀘스트를 볼 때 칭호만 채움');
});
