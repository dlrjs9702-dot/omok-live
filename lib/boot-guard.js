'use strict';
// 보안 2차 (sec-checklist-20261211): #25 a test server only on a local or test database; #12 a store that has a database never
// falls back to its JSON file -- it tries again and then the server stops (an old JSON file let old tokens back in)

function testDbOk(url) {
  if (!url) return true;
  try { const u = new URL(url); return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname) || /(^|[/_-])test([_-]|$)/i.test(u.pathname); /* (a word: not latest, contest) */ } catch { return false; }
}

async function initWithRetry(init, { tries = 3, waitMs = 2000, name = '저장소' } = {}) {
  for (let i = 1; ; i += 1) {
    try { return await init(); } catch (err) {
      console.error(`${name} PostgreSQL 연결 실패 (${i}/${tries}):`, err.message);
      if (i >= tries) throw new Error(`${name}: PostgreSQL 연결 실패 -- JSON으로 바꾸지 않고 멈춤`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

module.exports = { testDbOk, initWithRetry };
