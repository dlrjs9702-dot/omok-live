'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');

const freePort = require('../test-support/free-port'); // v1.10.77: one port per test, never shared across parallel files

async function serverFixture(t) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'host-reconnect-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir,
      DATABASE_URL: '', ADMIN_PASSWORD: 'host-reconnect-test', NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', data => logs += data.toString());
  child.stderr.on('data', data => logs += data.toString());
  t.after(async () => {
    child.kill('SIGTERM');
    await new Promise(resolve => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(resolve, 2000).unref();
    });
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  let ready = false;
  await require('../test-support/wait-ready').waitReady(base, child); ready = true; /* (364: up to 30 s -- the server starts in ~11 s on CI) */
  assert.ok(ready, logs);

  async function req(route, token, body, method = 'POST') {
    const headers = {};
    if (token) headers['X-Session-Token'] = token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + route, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data };
  }

  const login = await req('/api/admin/login', null, { password: 'host-reconnect-test' });
  assert.equal(login.status, 200);
  const admin = login.data.sessionToken;

  async function enter(key) {
    const response = await fetch(base + '/guest-entry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: key }).toString(),
    });
    assert.equal(response.status, 200);
    return (await response.text()).match(/data-session="([^"]+)"/)[1];
  }

  async function guest(label) {
    const issued = await req('/api/admin/keys', admin, { label });
    assert.equal(issued.status, 201);
    const key = issued.data.html.match(/name="token" value="([^"]+)"/)[1];
    return { key, session: await enter(key) };
  }

  return { base, req, enter, guest };
}

// v1.9.10: a waiting room nobody else is in is not entered by itself when the entry file is opened again -- that visit
// starts on Game Island (it used to drop people into an old omok room). Joining the room again still gives the host role back.
test('a guest host of an empty waiting room starts on Game Island, and joining it again keeps host-only setup', { timeout: 65000 }, async t => {
  const { req, enter, guest } = await serverFixture(t);
  const host = await guest('방장');
  const created = await req('/api/rooms', host.session, { gameType: 'bingo' });
  assert.equal(created.status, 201);
  const roomCode = created.data.state.me.roomCode;

  assert.equal((await req('/api/session/release', null, { sessionToken: host.session })).status, 200);
  host.session = await enter(host.key);
  assert.equal((await req('/api/room', host.session, undefined, 'GET')).data.state, null);

  assert.equal((await req('/api/rooms/join', host.session, { code: roomCode })).status, 200);
  const restored = await req('/api/room', host.session, undefined, 'GET');
  assert.equal(restored.data.state.me.isHost, true);
  assert.equal(restored.data.state.me.roomCode, roomCode);
  assert.equal(restored.data.state.game.status, 'selecting');
  assert.equal((await req('/api/room/set-bingo-target', host.session, { targetLines: 2 })).status, 200);
});

test('a guest host comes straight back to a waiting room where someone is still waiting', { timeout: 65000 }, async t => {
  const { req, enter, guest } = await serverFixture(t);
  const host = await guest('방장');
  const friend = await guest('친구');
  const created = await req('/api/rooms', host.session, { gameType: 'bingo' });
  const roomCode = created.data.state.me.roomCode;
  assert.equal((await req('/api/rooms/join', friend.session, { code: roomCode })).status, 200);

  assert.equal((await req('/api/session/release', null, { sessionToken: host.session })).status, 200);
  host.session = await enter(host.key);
  const restored = (await req('/api/room', host.session, undefined, 'GET')).data.state;
  assert.equal(restored.me.isHost, true);
  assert.equal(restored.me.roomCode, roomCode);
});

test('host and player seats reconnect in a non-numbered game, preserving server-side roles', { timeout: 65000 }, async t => {
  const { req, enter, guest } = await serverFixture(t);
  const host = await guest('방장');
  const player = await guest('플레이어');
  const created = await req('/api/rooms', host.session, { gameType: 'omok', visibility: 'public' });
  assert.equal(created.status, 201);
  const roomId = (await req('/api/rooms/public', player.session, undefined, 'GET')).data.rooms[0].id;
  assert.equal((await req('/api/rooms/public/join', player.session, { roomId })).status, 200);
  assert.equal((await req('/api/room/choose-role', host.session, { choice: 'black' })).status, 200);
  assert.equal((await req('/api/room/choose-role', player.session, { choice: 'white' })).status, 200);

  assert.equal((await req('/api/session/release', null, { sessionToken: host.session })).status, 200);
  host.session = await enter(host.key);
  const restoredHost = (await req('/api/room', host.session, undefined, 'GET')).data.state;
  assert.equal(restoredHost.me.isHost, true);
  assert.equal(restoredHost.me.seat, 'black');

  assert.equal((await req('/api/session/release', null, { sessionToken: player.session })).status, 200);
  player.session = await enter(player.key);
  const restoredPlayer = (await req('/api/room', player.session, undefined, 'GET')).data.state;
  assert.equal(restoredPlayer.me.isHost, false);
  assert.equal(restoredPlayer.me.seat, 'white');
});

// 12-22 검토: a room left by 「나가기」 (an AI's, still playing) drew its host back at the next login; dropped mid-match still comes back
test('a room the host left does not draw them back at the next login; one dropped out of mid-match does', { timeout: 65000 }, async t => {
  const { req, enter, guest } = await serverFixture(t); const host = await guest('방장');
  const room = async () => (await req('/api/room', host.session, undefined, 'GET')).data.state;
  const play = async () => { assert.equal((await req('/api/rooms', host.session, { gameType: 'omok', ai: 'easy' })).status, 201); assert.equal((await req('/api/room/choose-role', host.session, { choice: 'black' })).status, 200); assert.equal((await room()).game.status, 'playing'); };
  const again = async () => { assert.equal((await req('/api/session/release', null, { sessionToken: host.session })).status, 200); host.session = await enter(host.key); };
  await play(); assert.equal((await req('/api/room/leave', host.session, {})).status, 200); await again();
  assert.equal(await room(), null);
  await play(); await again(); /* (the old room, first in the list, is not the one) */
  assert.equal((await room()).me.seat, 'black'); assert.equal((await room()).me.isHost, true);
});

// 12-22 검토: the host's own buttons (다음 라운드, 끝내기) went with a host who left
test('the host leaving hands the room to someone still in it, seated first; coming back they are a guest of it', { timeout: 65000 }, async t => {
  const { req, enter, guest } = await serverFixture(t);
  const [host, watcher, player] = [await guest('방장'), await guest('구경꾼'), await guest('앉은이')];
  const code = (await req('/api/rooms', host.session, { gameType: 'bingo' })).data.state.me.roomCode;
  for (const who of [watcher, player]) assert.equal((await req('/api/rooms/join', who.session, { code })).status, 200);
  assert.equal((await req('/api/room/choose-role', player.session, { choice: '2' })).status, 200);
  assert.equal((await req('/api/room/leave', host.session, {})).status, 200);
  const me = async (who) => (await req('/api/room', who.session, undefined, 'GET')).data.state?.me;
  assert.equal((await me(player)).isHost, true); assert.equal((await me(player)).roomCode, code); assert.equal((await me(watcher)).isHost, false);
  assert.equal((await req('/api/room/set-bingo-target', player.session, { targetLines: 2 })).status, 200);
  assert.equal((await req('/api/session/release', null, { sessionToken: host.session })).status, 200); host.session = await enter(host.key);
  assert.equal(await me(host), undefined); /* (on the island, not back in the room they left) */
  assert.equal((await req('/api/rooms/join', host.session, { code })).status, 200); assert.equal((await me(host)).isHost, false);
});

// 12-22 검토 B: the other one dropped for a moment as the host left: nobody to hand it to then -- the first one back is the host, never the one who left
test('the host leaving while the other is dropped: whoever comes back first is the host', { timeout: 65000 }, async t => {
  const { base, req, enter, guest } = await serverFixture(t); const [host, other] = [await guest('방장'), await guest('끊긴이')];
  const code = (await req('/api/rooms', host.session, { gameType: 'bingo' })).data.state.me.roomCode;
  assert.equal((await req('/api/rooms/join', other.session, { code })).status, 200);
  const events = async (who) => { const page = new AbortController(); const res = await fetch(`${base}/api/room/events`, { headers: { 'X-Session-Token': who.session }, signal: page.signal }); assert.equal(res.status, 200); res.body.getReader().read().catch(() => {}); return page; };
  const seen = async () => (await req('/api/room', host.session, undefined, 'GET')).data.state.participants.some((p) => p.label === '끊긴이');
  (await events(other)).abort(); for (let i = 0; i < 100 && await seen(); i++) await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(await seen(), false);
  assert.equal((await req('/api/room/leave', host.session, {})).status, 200);
  const back = await events(other); t.after(() => back.abort());
  const me = (await req('/api/room', other.session, undefined, 'GET')).data.state.me; assert.deepEqual([me.isHost, me.roomCode], [true, code]);
  assert.equal((await req('/api/session/release', null, { sessionToken: host.session })).status, 200); host.session = await enter(host.key);
  assert.equal((await req('/api/room', host.session, undefined, 'GET')).data.state, null);
});

test('the host making another room leaves the old one: its seat free, its host someone there', { timeout: 65000 }, async t => {
  const { req, guest } = await serverFixture(t); const [host, other] = [await guest('방장'), await guest('남은이')];
  const code = (await req('/api/rooms', host.session, { gameType: 'omok' })).data.state.me.roomCode;
  assert.equal((await req('/api/rooms/join', other.session, { code })).status, 200);
  assert.equal((await req('/api/room/choose-role', host.session, { choice: 'black' })).status, 200);
  assert.equal((await req('/api/rooms', host.session, { gameType: 'omok', players: 2, ai: '없는 AI' })).status, 400); /* (refused: still in the old one) */
  const old = async (who) => (await req('/api/room', who.session, undefined, 'GET')).data.state;
  assert.equal((await old(host)).me.roomCode, code); assert.equal((await old(host)).me.seat, 'black');
  const made = await req('/api/rooms', host.session, { gameType: 'omok' }); assert.equal(made.status, 201);
  assert.notEqual(made.data.state.me.roomCode, code);
  assert.deepEqual([(await old(other)).me.isHost, (await old(other)).players.black], [true, null]);
  assert.equal((await req('/api/room/choose-role', other.session, { choice: 'white' })).status, 200);
  assert.equal((await old(other)).game.status, 'selecting'); /* (nobody across the board: no match, no entry taken) */
});
