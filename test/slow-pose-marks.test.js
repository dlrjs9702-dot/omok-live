'use strict';
// P4 (12-17): a slow pose's [slow] line says where it waited -- each step's ms from the start (body, ... work) and the send
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const rmAtExit = require('../test-support/rm-at-exit');
const { boot, sleep } = require('../test-support/test-server');

test('느린 위치 요청: [slow] 줄에 단계별 ms (몸통 받기 · 일 · 보내기), 이름 · 토큰 없음', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'slow-pose-')); rmAtExit(dir);
  const server = await boot(t, dir);
  const me = await server.enter(await server.issue('느린손님'));
  const body = JSON.stringify({ x: 1, z: 1, yaw: 0, moving: false });
  const u = new URL(server.base + '/api/plaza/state');
  await new Promise((done, fail) => {
    const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-Session-Token': me } }, (res) => { res.resume(); res.on('end', done); });
    r.on('error', fail); r.write(body.slice(0, 5)); setTimeout(() => r.end(body.slice(5)), 400); /* (the body comes slowly: a phone's upload) */
  });
  await sleep(200);
  const line = server.logs().split('\n').find((l) => l.startsWith('[slow] POST /api/plaza/state'));
  assert.ok(line, server.logs().slice(-800));
  const m = /at=body:(\d+)\S* .*send:(\d+)/.exec(line); assert.ok(m, line);
  assert.ok(Number(m[1]) >= 350, `몸통 받기에 기다림: ${line}`);
  assert.ok(line.includes('work:'), line);
  assert.ok(!line.includes(me) && !line.includes('느린손님'), '토큰 · 이름 없음');
});
