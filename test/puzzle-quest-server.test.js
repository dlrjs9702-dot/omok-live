'use strict';
process.env.ISLAND_QUEST_WEEK = '1'; // the electrician's week (lib/island-quests.js VILLAGE)
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { boot } = require('../test-support/test-server');
const { pinClock } = require('../test-support/fake-clock'); const CLOCK = pinClock(); // (466 결정 186: this file and its servers on one fixed day -- not the day it is run)
const Q = require('../lib/island-quests');
const PuzzleDaily = require('../lib/puzzle-daily');

// A2b 마을 주민 × 퍼즐: the electrician's step is today's 회로 연결 (쉬움) -- a right answer sent counts, and one solved
// earlier today (in the game hall) counts as soon as the step is taken
test('전기 담당 부탁: 오늘의 회로 연결 쉬움을 풀면 단계 완료, 먼저 풀어 둔 날은 받자마자 완료', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pzquest-')); rmAtExit(dir); /* (after the servers stop: test-support/rm-at-exit) */
  const server = await boot(t, dir, CLOCK); const { req } = server;
  const at = Q.STORIES.electrician.at;
  const date = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const sol = await PuzzleDaily.answer('circuit', 'easy', date);
  const helper = async (label) => {
    const sa = await server.enter(await server.issue(label)); assert.ok(sa, server.logs());
    const stand = () => req('/api/plaza/state', sa, { x: at.x + 1, z: at.z, yaw: 0 });
    await stand(); await new Promise((r) => setTimeout(r, 300)); await stand();
    const solve = () => req('/api/solo/puzzle/finish', sa, { game: 'circuit', level: 'easy', score: 60000, proof: { date, sol, v: 1 } });
    return { sa, talk: () => req('/api/island/event', sa, { id: 'questelectrician', accept: true }), /* (Q: 「할게요!」) */ solve };
  };
  const a = await helper('회로도움');
  const asked = (await a.talk()).data;
  assert.match(asked.say, /회로/); assert.deepEqual(asked.minigame, { game: 'circuit', level: 'easy', goal: null, puzzle: true });
  assert.equal((await a.solve()).data.ok, true);
  await new Promise((r) => setTimeout(r, 300));
  const paid = (await a.talk()).data;
  assert.equal(paid.reward, 3000, JSON.stringify(paid)); assert.equal(paid.minigame, null);

  const b = await helper('먼저풂');
  assert.equal((await b.solve()).data.ok, true); // in the game hall, before the story
  const took = (await b.talk()).data;
  assert.equal(took.minigame, null); assert.match(took.say, /벌써 풀었/);
  assert.equal((await b.talk()).data.reward, 3000);
});

// 2a043d7e: 아이언맨 날기 2단계는 오늘의 네모로직 '보통' -- 푼 기록이 단계 수준(보통)과 함께 와야 채워져요
// (풀고 나서 말 걸기, 먼저 풀어 두고 말 걸기 둘 다)
test('아이언맨 날기: 네모로직 보통을 풀면 단계 완료, 먼저 풀어 둔 날은 말 걸자마자 완료', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pzquest-')); rmAtExit(dir);
  const server = await boot(t, dir, CLOCK); const { req } = server;
  assert.equal((await req('/api/admin/island/ability', server.admin, { id: 'fly_jet', on: true })).data.ok, true);
  const at = Q.STORIES.iron_fly.at;
  const date = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const sol = await PuzzleDaily.answer('nonogram', 'normal', date);
  const line = async (sa) => (await req('/api/test/quest/take', sa, { stories: [] })).data.track.find((x) => x.story === 'iron_fly');
  const player = async (label) => {
    const sa = await server.enter(await server.issue(label)); assert.ok(sa, server.logs());
    const stand = () => req('/api/plaza/state', sa, { x: at.x + 1, z: at.z, yaw: 0 });
    await stand(); await new Promise((r) => setTimeout(r, 300)); await stand();
    return { sa, solve: () => req('/api/solo/puzzle/finish', sa, { game: 'nonogram', level: 'normal', score: 200000, proof: { date, sol, v: 1 } }),
      take: () => req('/api/test/quest/take', sa, { stories: ['iron_fly'], step: 1 }), talk: () => req('/api/island/event', sa, { id: 'questiron_fly' }) };
  };
  const a = await player('네모아이언');
  await a.take(); assert.equal((await line(a.sa)).ready, false);
  assert.equal((await a.solve()).data.ok, true);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await line(a.sa)).ready, true, '풀고 나면 네모로직 단계가 채워짐');

  const b = await player('먼저네모');
  assert.equal((await b.solve()).data.ok, true); // 게임관에서 먼저
  await b.take(); assert.equal((await line(b.sa)).ready, false);
  const said = (await b.talk()).data; assert.equal(said.minigame, null, JSON.stringify(said));
  assert.equal(said.finished?.title, '아이언맨 날기 · 네모로직 보통', '먼저 푼 날은 말 걸자마자 넘어감'); assert.match(said.say, /철갑상어/);
});
