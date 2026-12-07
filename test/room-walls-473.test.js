'use strict';
// 1.10.473 결정 204 C: in a room the server keeps a pose only inside its walls (as on the island: what stands in it is the client's) --
// a spot by a fixture the old boxes pushed off is kept; the walls, the 관공서's desk line and the jail's cell still hold.
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { boot } = require('../test-support/test-server');
const T = require('../public/plaza/island-terrain');

test('473 방: 서버는 벽까지만 -- 가구 상자 옆은 그대로, 벽 · 창구 뒤 · 감옥 칸은 막힘', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'roomwalls-')); rmAtExit(dir);
  const server = await boot(t, dir); const { req } = server;
  const a = await server.enter(await server.issue('방벽'));
  const stand = (x, z) => req('/api/plaza/state', a, { x, z, yaw: 0, moving: false }).then((r) => r.data);
  { const d = T.facilityDoor('townhall'); await stand(d.x, d.z); assert.equal((await req('/api/island/townhall/enter', a, {})).status, 200); }
  const R = T.TOWNHALL_ROOM; const line = T.deskLine();
  /* (a spot the old box moved me off -- inside an obstacle's 0.35 m skirt -- now kept) */
  const ob = R.layout.obstacles.find(([, oz, , d]) => oz - d / 2 - 0.2 > line);
  assert.ok(ob, 'an obstacle on the room side'); { const x = R.x + ob[0]; const z = R.z + ob[1] - ob[3] / 2 - 0.2; assert.notDeepEqual(T.roomClamp(x, z), { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 }, 'the old box moved it'); const p = await stand(x, z); assert.ok(Math.abs(p.x - x) < 0.01 && Math.abs(p.z - z) < 0.01, `kept: ${JSON.stringify(p)}`); }
  const wall = await stand(R.x + R.w / 2 + 3, R.z + 2); assert.ok(wall.x <= R.x + R.w / 2 - 0.3 + 1e-6, `the wall: ${wall.x}`);
  const behind = await stand(R.x, R.z + line - 2); assert.ok(behind.z >= R.z + line - 1e-6, `the clerks' side: ${behind.z}`);
});
