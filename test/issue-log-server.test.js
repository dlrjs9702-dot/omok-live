'use strict';
const rmAtExit = require('../test-support/rm-at-exit');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');

// 문제 기록 저장 정리 (2026-10-21): the records written before keep their pictures, moved out of the list on the first
// request; solved ones lose the picture after 7 days and go after 30; each change is one `[issue]` server-log line.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PASSWORD = 'issue-test';
const DAY = 86400e3;

test('문제 기록 저장: 옛 기록 사진 옮기기, 해결 7일·30일 정리, 사진은 한 장씩, 로그 한 줄', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'issue-log-'));
  rmAtExit(dir); /* (after the servers stop: test-support/rm-at-exit) */
  const shot = `data:image/jpeg;base64,${'A'.repeat(400)}`; const now = Date.now();
  const old = (id, extra) => ({ id, at: now - 60 * DAY, version: '1.10.110', kind: 'bug', status: 'open', text: `기록 ${id}`, ctx: {}, shot, by: { id: 'admin', label: '관리자' }, ...extra });
  await fs.writeFile(path.join(dir, 'points.json'), JSON.stringify({ accounts: {}, ledger: [], island: { bags: {}, days: {}, world: { issueLog: [
    old('open1'), old('done8', { status: 'done', changedAt: now - 8 * DAY }), old('done40', { status: 'done', changedAt: now - 40 * DAY }), old('noshot', { shot: null }),
  ] } } }));
  const port = await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dir, DATABASE_URL: '', ADMIN_PASSWORD: PASSWORD, NODE_ENV: 'test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; child.stdout.on('data', (d) => { logs += d; }); child.stderr.on('data', (d) => { logs += d; });
  t.after(async () => { if (child.exitCode === null) { child.kill('SIGTERM'); await new Promise((resolve) => { child.once('exit', resolve); setTimeout(resolve, 4000).unref(); }); } });
  await require('../test-support/wait-ready').waitReady(base, child); /* (364: up to 30 s -- the server starts in ~11 s on CI) */
  assert.equal(child.exitCode, null, logs);
  const req = async (route, token, body) => {
    const headers = { 'X-Forwarded-For': '10.77.0.1' }; if (token) headers['X-Session-Token'] = token; if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + route, { method: body === undefined ? 'GET' : 'POST', headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  const admin = (await req('/api/admin/login', null, { password: PASSWORD })).data.sessionToken; assert.ok(admin, logs);

  const list = (await req('/api/admin/issues', admin)).data.issues;
  assert.deepEqual(list.map((i) => [i.id, i.hasShot, 'shot' in i]), [['open1', true, false], ['done8', false, false], ['noshot', false, false]]);
  assert.equal((await req('/api/admin/issues/open1/shot', admin)).data.shot, shot);
  assert.equal((await req('/api/admin/issues/done8/shot', admin)).status, 404);
  const saved = JSON.parse(await fs.readFile(path.join(dir, 'points.json'), 'utf8')).island.world;
  assert.equal(saved['issueShot:open1'], shot); assert.ok(!('issueShot:done8' in saved) && !('issueShot:done40' in saved));
  assert.ok(!JSON.stringify(saved.issueLog).includes('base64'));

  assert.equal((await req('/api/admin/issues', admin, { action: 'add', kind: 'odd', text: '새 기록\n둘째 줄', shot, ctx: { screen: 'island', island: { x: 1, z: 2, space: 'island' } } })).status, 201);
  const added = (await req('/api/admin/issues', admin)).data.issues[0]; assert.equal(added.hasShot, true);
  assert.equal((await req('/api/admin/issues', admin, { action: 'status', id: 'open1', status: 'done' })).status, 200);
  assert.equal((await req('/api/admin/issues', admin, { action: 'delete', id: added.id })).status, 200);
  assert.equal((await req(`/api/admin/issues/${added.id}/shot`, admin)).status, 404);
  await sleep(200);
  const lines = logs.split('\n').filter((l) => l.startsWith('[issue] ')).map((l) => JSON.parse(l.slice(8)));
  assert.deepEqual(lines.map((l) => [l.event, l.id === added.id ? 'new' : l.id]), [['expire', 'done40'], ['add', 'new'], ['status', 'open1'], ['delete', 'new']]);
  assert.equal(lines[1].text, '새 기록 둘째 줄'); assert.ok(!logs.includes('base64'));
  // (2회차: a signed link to the picture -- the open ones once at the start, a new one in its add line; no sign-in, the
  // JPEG; a changed, old or deleted one is a 404)
  const links = logs.split('\n').filter((l) => l.startsWith('[issue-shot-link] ')).map((l) => JSON.parse(l.slice(18)));
  assert.deepEqual(links.map((l) => l.id), ['open1']); assert.equal(lines[1].shot === null, false); assert.equal(lines[2].shot, null);
  const jpeg = await fetch(base + links[0].shot); assert.equal(jpeg.status, 200); assert.equal(jpeg.headers.get('content-type'), 'image/jpeg'); assert.match(jpeg.headers.get('cache-control'), /no-store/);
  assert.deepEqual(Buffer.from(await jpeg.arrayBuffer()), Buffer.from('A'.repeat(400), 'base64'));
  assert.equal((await fetch(base + links[0].shot.replace(/sig=./, (s) => (s.endsWith('0') ? 'sig=1' : 'sig=0')))).status, 404);
  assert.equal((await fetch(base + links[0].shot.replace(/exp=\d+/, 'exp=1000000000'))).status, 404);
  assert.equal((await fetch(base + lines[1].shot)).status, 404, '지운 기록의 사진'); assert.equal((await fetch(base + '/api/issues/shot/open1')).status, 404);
  // (313 A3 「사진 포함해서 문제기록이 안돼」: a busy picture -- 59,000 characters, as much as the screen sends -- with long words and
  // the screen's context: the whole record over 48 KB, taken with its picture, not refused)
  const big = `data:image/jpeg;base64,${'B'.repeat(59000 - 23)}`; const ctx = { screen: 'island', errors: Array.from({ length: 40 }, (_, k) => `오류 ${k} `.repeat(6)) };
  const r = await req('/api/admin/issues', admin, { action: 'add', kind: 'bug', text: '가'.repeat(1000), shot: big, ctx }); assert.equal(r.status, 201);
  assert.equal((await req('/api/admin/issues', admin)).data.issues.find((i) => i.id === r.data.id).hasShot, true);
  // 결정 312 기기 점검: kind 'device' -- its numbers kept (more room: 20 errors), its log line with a bounded check; a bad kind still refused
  const check = { gpu: 'ANGLE (Test GPU)', webgl2: true, maxTextureUnits: 16, maxTextureSize: 8192, cores: 8, deviceMemory: 8, jsHeapMb: 120, screen: { w: 1920, h: 1080, dpr: 1 }, touch: false, quality: 2, rapier: true, fpsAvg: 58.2, fpsMin: 41, over50: 3, loading: { 받기: 1200, 입장: 5400 } };
  const dc = await req('/api/admin/issues', admin, { action: 'add', kind: 'device', text: '기기 점검 · 평균 58.2fps', ctx: { screen: 'island', check, errors: Array.from({ length: 20 }, (_, k) => ({ at: 1, text: `오류 ${k} `.repeat(15) })) } }); assert.equal(dc.status, 201);
  const kept = (await req('/api/admin/issues', admin)).data.issues.find((i) => i.id === dc.data.id); assert.equal(kept.kind, 'device'); assert.equal(kept.ctx.check.gpu, 'ANGLE (Test GPU)'); assert.equal(kept.ctx.errors.length, 20);
  await sleep(200); const dl = logs.split('\n').filter((l) => l.startsWith('[issue] ')).map((l) => JSON.parse(l.slice(8))).find((l) => l.id === dc.data.id);
  assert.deepEqual([dl.kind, dl.check.gpu, dl.check.fpsMin, dl.check.over50, dl.check.screen, dl.check.rapier], ['device', 'ANGLE (Test GPU)', 41, 3, '1920x1080@1', true]);
  assert.equal((await req('/api/admin/issues', admin, { action: 'add', kind: 'nope', text: 'x' })).status, 400);
});
