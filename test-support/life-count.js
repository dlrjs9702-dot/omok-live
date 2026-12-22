'use strict';
// 575 주간 생활활동 in a server test: the weeks counted from January 2026 (required before the boot, whose env takes process.env), the account
// opted in to missions, and one kind's count this week (counted just after the answer: asked again for up to 2 s).
process.env.LIFE_WEEK_FROM = '2026-01-05';
const lifeOptIn = (req, session) => req('/api/test/missions', session, { ids: ['win3', 'variety3', 'clean1'] });
async function lifeCount(req, session, kind, want = 1) {
  let n = 0;
  for (let i = 0; i < 20 && n < want; i += 1) { if (i) await new Promise((r) => setTimeout(r, 100)); n = (await req('/api/missions', session)).data.weekly?.life?.counts[kind] || 0; }
  return n;
}
module.exports = { lifeOptIn, lifeCount };
