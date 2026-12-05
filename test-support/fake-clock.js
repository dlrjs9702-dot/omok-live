'use strict';
// 1.10.466 (결정 186 ④): a test pinned to a fixed time -- this process's clock and its server's (boot env, TEST_SERVER_CLOCK in
// server.js) the same, running on from there; a test that read today now reads the pinned day, whatever day it is run.
//   const { pinClock, PIN_AT } = require('../test-support/fake-clock'); const CLOCK = pinClock(); ... boot(t, dir, CLOCK)
// PIN_AT: a plain Wednesday noon in Seoul -- no festival, no winter or Halloween decor, no contest window, the day phase.
// The check that a pinned test does not care what day it is: FAKE_REAL_SHIFT=<ms> with NODE_OPTIONS=--require <this file>
// moves the "real" clock itself in every process (the server's too) -- the test must pass the same.
const PIN_AT = Date.parse('2026-11-11T12:00:00+09:00');
function shifted(Base, shift) { return class extends Base { constructor(...a) { super(...(a.length ? a : [Base.now() + shift])); } static now() { return Base.now() + shift; } }; }
if (Number(process.env.FAKE_REAL_SHIFT) && !globalThis.__fakeRealDone) { globalThis.__fakeRealDone = true; globalThis.Date = shifted(Date, Number(process.env.FAKE_REAL_SHIFT)); }
function pinClock(at = PIN_AT) {
  const shift = at - Date.now(); globalThis.Date = shifted(Date, shift);
  return { TEST_SERVER_CLOCK: '1', TEST_SERVER_CLOCK_SHIFT: String(shift) };
}
module.exports = { pinClock, PIN_AT };
