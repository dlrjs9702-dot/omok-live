'use strict';
// 보안 2차 작은 고침 묶음 (notes docs/sec-checklist-20261211.md): #25 #12 #10 #26 #34
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { testDbOk, initWithRetry } = require('../lib/boot-guard');
const { createAccessStore, JsonAccessStore } = require('../lib/access-store');

test('#25 시험 서버는 로컬 · 시험 DB에서만 켜짐', () => {
  for (const u of ['', 'postgres://a:b@localhost:5432/x', 'postgres://a:b@127.0.0.1/x', 'postgres://a:b@db.example.com/omok_test']) assert.equal(testDbOk(u), true, u);
  for (const u of ['postgres://a:b@db.example.com/live', 'postgres://a:b@db.example.com/latest', 'postgres://a:b@db.example.com/contest', 'not a url']) assert.equal(testDbOk(u), false, u);
  const r = spawnSync(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: 'postgres://a:b@db.example.com/live', PORT: '0' }, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 1); assert.match(r.stderr, /보안 #25/);
});

test('#12 DB가 있으면 실패해도 JSON으로 안 바뀜: 다시 해 보고 멈춤', async () => {
  let n = 0; await assert.rejects(initWithRetry(async () => { n += 1; throw new Error('down'); }, { waitMs: 1 }), /JSON으로 바꾸지 않고/); assert.equal(n, 3);
  n = 0; assert.equal(await initWithRetry(async () => { n += 1; if (n < 2) throw new Error('blip'); return 'ok'; }, { waitMs: 1 }), 'ok', '한 번 끊겨도 다시 붙음');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sec12-'));
  await assert.rejects(createAccessStore({ dataDir: dir, databaseUrl: 'postgres://a:b@127.0.0.1:1/x' }));
  assert.equal(fs.existsSync(path.join(dir, 'access-keys.json')), false, 'JSON 파일을 만들지 않음');
});

test('#10 데이터 파일은 주인만 읽음 (0o600)', { skip: process.platform === 'win32' }, async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sec10-')), 'access-keys.json');
  await new JsonAccessStore(f).init(); assert.equal(fs.statSync(f).mode & 0o777, 0o600);
});

test('#26 영웅 순위판은 서버 허용 목록만 · #34 reflex 배너는 글로 넣음', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(src, /if \(HEROSURV_BOARDS\.has\(m\[1\]\) && herosurvLatest !== m\[1\]\)/);
  const eng = fs.readFileSync(path.join(__dirname, '..', 'public/reflex/js/engine.js'), 'utf8');
  assert.doesNotMatch(eng, /bannerEl\.innerHTML = icon\(ic\) \+ text/); assert.match(eng, /bannerEl\.append\(String\(text\)\)/);
});

test('#17 한 계정의 쓰기는 하나씩 (다른 계정은 안 기다림) · 풀에 lock_timeout 3초', async () => {
  const { serialByKey } = require('../lib/point-store'); const one = serialByKey(); const log = []; let open = 0, most = 0;
  const job = (k, ms, fail) => one(k, async () => { open += 1; most = Math.max(most, open); log.push(`${k}+`); await new Promise((r) => setTimeout(r, ms)); log.push(`${k}-`); open -= 1; if (fail) throw new Error('x'); return k; });
  const out = await Promise.allSettled([job('a', 30, true), job('a', 5), job('b', 5)]);
  assert.deepEqual(out.map((r) => r.status), ['rejected', 'fulfilled', 'fulfilled'], '앞이 실패해도 뒤는 함');
  assert.ok(log.indexOf('a-') < log.lastIndexOf('a+'), '같은 계정은 하나 끝나고 다음'); assert.ok(log.indexOf('b-') < log.indexOf('a-'), '다른 계정은 안 기다림');
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'lib/point-store.js'), 'utf8'), /lock_timeout: 3000/);
});

test('공지 날짜: 앞날이 없음 (1.10.388~505가 2027로 적혀 있었음) · G1 말 걸기 두 번이면 두 번째는 아무것도 안 바꿈', () => {
  const list = require('../lib/release-announcements');
  const late = list.filter((r) => Date.parse(r.publishedAt) > Date.now() + 2 * 86400000).map((r) => r.key); assert.deepEqual(late, []);
  const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
  assert.match(app, /if \(residentBusy\) \{ talkWorkNext = null; return 'busy'; \}[^\n]*\n\s*talkWork = talkWorkNext; talkWorkNext = null; talkSeq \+= 1;/);
  assert.match(app, /talkResident\(n\)\.then\(\(r\) => \{ if \(r !== 'busy' && /);
});
