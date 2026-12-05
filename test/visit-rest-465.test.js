'use strict';
// 1.10.465 Codex 452~460 #6 (결정 186): a first visit after weeks away -- the visit before it kept in the upkeep doc (restFrom) till the wear
// up to now is saved; a stop or a failed save in between, and the next look still works the wear out on the old day (휴식 보호), not on today
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { boot } = require('../test-support/test-server');
const { pinClock } = require('../test-support/fake-clock'); const CLOCK = pinClock(); // (466 결정 186: this file and its servers on one fixed day -- not the day it is run)
const T = require('../public/plaza/island-terrain');
const Farm = require('../public/plaza/island-farm');

test('465 오래 쉬고 온 첫 접속: 이전 방문일이 손보기 기록에 남아 있으면 그날로 휴식 보호', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'visit465-')); rmAtExit(dir);
  const server = await boot(t, dir, CLOCK); const { req } = server;
  const home = async (label, lot) => {
    const a = await server.enter(await server.issue(label));
    const key = (await req('/api/admin/keys', server.admin)).data.keys.find((k) => k.label === label);
    await req(`/api/admin/keys/${key.id}/points`, server.admin, { amount: 900000, category: 'other', memo: '시험', requestId: crypto.randomUUID() });
    const d = T.facilityDoor('townhall'); await req('/api/plaza/state', a, { x: d.x, z: d.z, yaw: 0, moving: false });
    assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200); assert.equal((await req('/api/home/apply', a, { lot, roof: 'red' })).status, 200);
    await req('/api/island/townhall/leave', a, {}); await req('/api/test/visit', a, {}); return a;
  };
  const a = await home('쉬다옴', 'lot7'); const b = await home('기록없음', 'lot5');
  // both: a house since six weeks ago, no upkeep done; today's visit noted. a keeps the visit before (the day after its first week began)
  let since = Farm.weekOf(Date.now()); for (let i = 0; i < 6; i += 1) since = Farm.prevWeek(since);
  const doc = { since, levelWeek: since, level: 0 };
  await req('/api/test/home/upkeep-doc', a, { doc: { ...doc, restFrom: since } });
  await req('/api/test/home/upkeep-doc', b, { doc });
  const lots = (await req('/api/home', a)).data.lots; const wear = (lot) => lots.find((l) => l.id === lot).wear;
  assert.equal(wear('lot5'), Farm.WEAR_MAX, '기록 없으면 오늘 방문으로 셈 -- 빠진 주마다');
  assert.ok(wear('lot7') <= 1, `이전 방문일로 휴식 보호 (${wear('lot7')})`);
});
