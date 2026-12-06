'use strict';
// 1.10.470 포인트 · 물건 공용 틀 1단계 (결정 193 A, 총괄 검토 6가지): the P1s most found in the Codex reviews -- 「서버 꺼짐 중간」 (22) and
// 「같은 요청 두 번」 (15) -- answered in one place, on the store's own write-once records (settlements; both stores, no new table):
//   - the same request once: an op's end `op:<kind>:<account>:<requestId>` (the account in the key -- another's id never reads my answer);
//     found, its answer again (`replay`), the work not done twice
//   - stopped half-way: `op_start:` written before the work, with what undoing needs; an op begun and never ended, 10 minutes on, goes to its
//     kind's `settle(rec)` -- which looks at what really happened (in the bag? the points taken?) and undoes only what did not, then the end
//     is written (an op done but stopped before its end record must not be undone: 「차익」)
// `work()` says { final, answer }: final -- an outcome kept (done or refused for good); not final (a store failing for a moment: try again
// with the same id) leaves the op open, for the same id later or the sweep. The sweep runs at start and every 10 minutes; op records older
// than 7 days are dropped.
const ID = /^[A-Za-z0-9-]{8,64}$/;
const STALE_MS = 10 * 60000; const KEEP_MS = 7 * 86400000;
const keyOf = (kind, account, requestId) => `${kind}:${account}:${requestId}`;

// begin: the op written as begun (unless ended before); { done: { answer } | null, end(answer) } -- end() writes its end once (nothing if it
// was ended before). For a handler that answers by itself on many paths: begin before its first write, end on each kept outcome.
async function beginOp(store, { kind, account, requestId, data = null }) {
  if (!ID.test(String(requestId || '')) || !account) throw new TypeError('once-op: request id');
  const id = keyOf(kind, account, requestId);
  const done = await store.settlementOf(`op:${id}`);
  if (!done) await store.markSettlement(`op_start:${id}`, 'op_start', { kind: 'op_start', op: kind, account, requestId, data });
  let ended = Boolean(done);
  return { done: done ? { answer: done.answer ?? null } : null, end: async (answer = null) => { if (ended) return; ended = true; await store.markSettlement(`op:${id}`, 'op', { kind: 'op', op: kind, account, answer }); } };
}
// runOnce: the same with the work inside -- work() -> { final, answer }; a request ended before gets its answer again (replay)
async function runOnce(store, opts, work) {
  const op = await beginOp(store, opts);
  if (op.done && opts.replay !== false) return { again: true, final: true, answer: op.done.answer };
  const out = await work();
  if (out?.final) await op.end(out.answer ?? null);
  return out;
}

// settlers: { [kind]: async (rec) => { ... } } -- rec: { op, account, requestId, data, id }; a kind with none: only its end written (work safe to
// leave as it stopped). A settler that throws leaves the op open for the next sweep.
async function sweepOps(store, settlers, { now = Date.now(), staleMs = STALE_MS, log = () => {} } = {}) {
  let settled = 0;
  for (const rec of await store.pendingOps(staleMs, now)) {
    try {
      const result = settlers[rec.op] ? await settlers[rec.op](rec) : 'none';
      await store.markSettlement(`op:${rec.id}`, 'op', { kind: 'op', op: rec.op, account: rec.account, swept: result ?? 'done' }); settled += 1;
      log(`[once-op] swept ${rec.op} ${result ?? 'done'}`);
    } catch (error) { log(`[once-op] sweep ${rec.op} failed: ${error?.message || error}`); }
  }
  return settled;
}
// the kinds wired in 470 (총괄 검토 1: the real outcome looked at first -- only what did not happen undone; 5: nothing new for the taxi)
//   store.today -- the day's count held, then the buy: bought (its island_buy record there) -> the count stays; not -> given back
//   taxi.ride -- the fare and ticket keep their own records (an unridden ticket rides on the same id; an unended ride resumes once): ended only
//   box.fill / box.release -- one store write each: done or not, nothing between
const settlersFor = (store) => ({
  'store.today': async ({ account, requestId, data }) => {
    if (await store.settlementOf(`island_buy:${account}:${requestId}`)) return 'kept';
    let gave = false;
    await store.questApply(account, 'storetoday', (d) => { const r = d.reqs?.[requestId]; if (d.day !== data?.day || !r || r.id !== data.itemId || r.qty !== data.qty) return null; gave = true; const reqs = { ...d.reqs }; delete reqs[requestId]; return { doc: { day: d.day, n: { ...(d.n || {}), [r.id]: Math.max(0, (d.n?.[r.id] || 0) - r.qty) }, reqs } }; });
    /* (#625 검토: the same id retried and bought between the look and the give-back -- the count put back) */
    if (gave && (await store.settlementOf(`island_buy:${account}:${requestId}`))) { await store.questApply(account, 'storetoday', (d) => { if (d.day !== data.day || d.reqs?.[requestId]) return null; return { doc: { day: d.day, n: { ...(d.n || {}), [data.itemId]: (d.n?.[data.itemId] || 0) + data.qty }, reqs: { ...d.reqs, [requestId]: { id: data.itemId, qty: data.qty } } } }; }); return 'kept'; }
    return gave ? 'undone' : 'none';
  },
  'taxi.ride': async ({ account, requestId }) => ((await store.settlementOf(`taxi:${account}:${requestId}`)) ? 'paid' : 'none'),
});
const pruneOps = (store, { now = Date.now(), keepMs = KEEP_MS } = {}) => store.pruneOps(keepMs, now);

module.exports = { beginOp, runOnce, sweepOps, pruneOps, settlersFor, keyOf, STALE_MS, KEEP_MS };
