'use strict';

// Game Center points: an in-game virtual currency only (never bought, sold, cashed out or sent
// between users). Every balance change is a ledger row carrying balance before/after, and every
// grant or settlement carries an idempotency key, so a retried request, a duplicate SSE-triggered
// finish or two tabs claiming attendance at once can never move points twice. Balances never go
// below zero: a loser pays at most what they hold and the winner receives exactly what was paid.

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { validateMatch } = require('./match-records');
const { newDay, RETIRED, migrateRetired, applyMatch: applyMissionMatch, rewardKey, dayView, missionById, weekStart, newWeek, applyWeekMatch, weekView } = require('./missions');
const IslandItems = require('./island-items'); // v1.10.10 게임 아일랜드 이벤트 인벤토리
const Economy = require('./economy'); // (경제 점검 ⑥: the bank's tiers, the attendance and climbing pay)
const IslandPlants = require('./island-plants'); // B 45 꽃·나무 심기
const IslandFishing = require('./island-fishing'); // v1.10.42 도감
const { dailyClimbReward, climbWeekOf, competitionRanking, weeklyPrize, PLACES_FROM } = require('./climb');

// v1.10.35 경제 기준(통합, 사용자 확정 2026-10-06): a new account starts at 0P (it was 100,000P). A store can be given
// another opening balance (the test server keeps 100,000P so its shop tests can buy).
const INITIAL_GRANT = 0;
// v1.10.35: every balance, admins' too, goes to 0P once, when the release that brings the new prices starts. The ledger
// row of each account (reason `economy_reset`, balance before → 0) is the record of what was there. Points owed later
// (a week's climb prize) are still paid when due. A marker keeps it to one time, so later accounts are never touched.
const ECONOMY_RESET = 'economy_reset_2026_10_v1';
// 478 연말 특사 (결정 226 A · 질문 1 A): once, the 체납 that came before 454 (휴식 보호, live 2026-12-01) forgiven -- the debt
// less every day's tax since that day (no record says when a debt grew: what could have come after 454 always stays)
const PARDON_454 = 'pardon_454_v1'; const PARDON_SINCE = '2026-12-01';
const pardonOf = (debt, taxSince) => Math.max(0, debt - taxSince);
/* (네온 #633: only a bill old enough to be owed by now counts -- issued day + 3 due, owed from the day after; a newer one can not be in the debt) */
const pardonCutoff = (now) => new Date(Date.parse(`${kstDate(now)}T00:00:00Z`) - (TAX_DUE_DAYS + 1) * 86400000).toISOString().slice(0, 10);
// 경제 점검 ⑥-C (사용자 2026-10-25 「둘 다 낮추기」): the day's attendance is the economy table's (30,000), and a day that
// makes 7, 14, ... in a row pays the streak's extra too (20,000) -- the stamp card's big stamp
const dayBefore = (date) => new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
function attendanceStreak(dates, date) { let n = 0; for (let d = date; dates.has(d) && n < 3660; d = dayBefore(d)) n += 1; return n; }
const attendanceAmount = (streak) => Economy.value('attendance:daily') + (streak > 0 && streak % 7 === 0 ? Economy.value('attendance:streak7') : 0);
const attendancePrefix = (userId) => `attendance:${userId}:`;
// 경제 점검 ⑥-E (관리자 「경제」): the points held now (wallets, deposits -- a deposit as last counted), the in and out of
// the last days by Seoul day and reason (the ledger: a deposit's interest is no ledger row, it shows in the deposits), the
// ten holding most
function economyStatsView(accounts, flows, extra = {}) {
  const sum = (k) => accounts.reduce((n, a) => n + a[k], 0);
  // (v1.10.322 경제 로그: what is held, as numbers only -- the middle, the 90th and 99th of a hundred, the most, the ten most together;
  // a day's interest on every deposit now, as the deposits pay it -- no ledger row of its own)
  const totals = accounts.map((a) => a.balance + a.deposit).sort((a, b) => a - b); const at = (q) => (totals.length ? totals[Math.min(totals.length - 1, Math.floor(q * totals.length))] : 0);
  const holdings = { p50: at(0.5), p90: at(0.9), p99: at(0.99), max: totals.length ? totals[totals.length - 1] : 0, top10: totals.slice(-10).reduce((n, v) => n + v, 0) };
  return { wallets: sum('balance'), deposits: sum('deposit'), accounts: accounts.length, holdings, interestDay: accounts.reduce((n, a) => n + bankInterest(a.deposit), 0), ...extra,
    flows: flows.sort((a, b) => b.day.localeCompare(a.day) || (b.in + b.out) - (a.in + a.out)),
    top: accounts.map((a) => ({ ...a, total: a.balance + a.deposit })).sort((a, b) => b.total - a.total).slice(0, 10) };
}
const attendanceDatesOf = (keys, userId) => keys.filter((k) => k.startsWith(attendancePrefix(userId))).map((k) => k.slice(attendancePrefix(userId).length)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
// v1.7.3 common game points: a general game's entry fee (per player per game), the share of that
// pool burned (the rest goes to the winners), the share burned from a self-settling game's real
// transfer (Go-Stop), and the admin grant unit/limits.
const ENTRY_FEE = 1_000;
const ENTRY_BURN_PERCENT = 20;
const SETTLEMENT_BURN_PERCENT = 10;
const ADMIN_GRANT_UNIT = 10_000;
const ADMIN_GRANT_MAX = 10_000_000;
const NICKNAME_FEE = 30_000; // v1.10.9 작명소 (IDEAS 「작명소」): one change of nickname; v1.10.35 경제 기준 100,000 → 30,000
const NICKNAME_COOLDOWN_MS = 24 * 60 * 60 * 1000; // and then none for 24 hours
const DONATION_MAX = 1_000_000_000; // v1.10.6: one donation's upper bound (API and store share it)
const ADMIN_GRANT_CATEGORIES = ['event', 'reward', 'correction', 'other'];
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000; // Asia/Seoul has no DST

function kstDate(now = Date.now()) {
  return new Date(Number(now) + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
}

function validUserId(userId) {
  return typeof userId === 'string' && /^(guest:[0-9a-f-]{36}|admin)$/i.test(userId);
}

function assertUser(userId) {
  if (!validUserId(userId)) throw new TypeError('Invalid point account');
}

function validateSettlement(raw) {
  if (!raw || typeof raw.settlementId !== 'string' || !raw.settlementId || raw.settlementId.length > 200) throw new TypeError('Invalid settlement id');
  if (typeof raw.gameType !== 'string' || !/^[a-z0-9]+$/.test(raw.gameType)) throw new TypeError('Invalid settlement game');
  if (!Array.isArray(raw.transfers)) throw new TypeError('Invalid settlement transfers');
  const transfers = raw.transfers.map((item) => {
    assertUser(item?.from); assertUser(item?.to);
    const amount = Number(item.amount);
    if (!Number.isSafeInteger(amount) || amount < 0) throw new TypeError('Invalid settlement amount');
    if (item.from === item.to) throw new TypeError('Self transfer');
    return { from: item.from, to: item.to, amount, key: item.key ? String(item.key).slice(0, 80) : null };
  });
  // `summary` is the engine's own result (score, multipliers, 박) kept with the settlement row; `match`
  // is the finished-match record, written in the same database transaction when the store can.
  let summary = null;
  if (raw.summary !== undefined && raw.summary !== null) {
    const text = JSON.stringify(raw.summary);
    if (typeof raw.summary !== 'object' || text.length > 16_000) throw new TypeError('Invalid settlement summary');
    summary = JSON.parse(text);
  }
  const match = raw.match ? validateMatch(raw.match) : null;
  if (match && raw.matchId && match.id !== String(raw.matchId)) throw new TypeError('Settlement match mismatch');
  const burnPercent = raw.burnPercent === undefined ? 0 : Number(raw.burnPercent);
  if (!Number.isInteger(burnPercent) || burnPercent < 0 || burnPercent >= 100) throw new TypeError('Invalid burn percent');
  return { settlementId: raw.settlementId, matchId: raw.matchId ? String(raw.matchId).slice(0, 200) : null, gameType: raw.gameType, transfers, summary, match, burnPercent };
}

// The winner of a transfer receives the paid amount minus the burned share (floored, so any
// fractional point is burned too). Points are never created: paid = credited + burned.
function creditAfterBurn(paid, burnPercent) {
  return burnPercent ? Math.floor(paid * (100 - burnPercent) / 100) : paid;
}

function validId(raw, prefix) {
  if (typeof raw !== 'string' || !raw.startsWith(prefix) || raw.length > 200) throw new TypeError('Invalid point event id');
  return raw;
}

function validateEntry(raw) {
  const entryId = validId(raw?.entryId, 'game-entry:');
  if (typeof raw.gameType !== 'string' || !/^[a-z0-9]+$/.test(raw.gameType)) throw new TypeError('Invalid entry game');
  const participants = [...new Set(raw.participants || [])];
  participants.forEach(assertUser);
  if (participants.length < 1) throw new TypeError('Invalid entry participants');
  const fee = Number(raw.fee ?? ENTRY_FEE);
  if (!Number.isSafeInteger(fee) || fee <= 0) throw new TypeError('Invalid entry fee');
  return { entryId, gameType: raw.gameType, matchId: raw.matchId ? String(raw.matchId).slice(0, 200) : null, participants, fee };
}

// Pure: splits a finished game's entry pool. The burned part is ENTRY_BURN_PERCENT of the pool plus
// whatever cannot be split evenly among the winners (whole points only).
function entryPayout(entry, winners, burnPercent = ENTRY_BURN_PERCENT) {
  const paidIn = new Set(entry.participants);
  const eligible = [...new Set(winners)].filter(id => paidIn.has(id));
  const reward = Math.floor(entry.pool * (100 - burnPercent) / 100);
  const each = eligible.length ? Math.floor(reward / eligible.length) : 0;
  const paid = each * eligible.length;
  return { winners: eligible, reward, each, paid, burned: entry.pool - paid };
}

function validateGrant(raw) {
  const grantId = validId(raw?.grantId, 'admin-grant:');
  assertUser(raw.userId);
  const amount = Number(raw.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount % ADMIN_GRANT_UNIT !== 0 || amount > ADMIN_GRANT_MAX) throw new RangeError('Invalid grant amount');
  if (!ADMIN_GRANT_CATEGORIES.includes(raw.category)) throw new RangeError('Invalid grant category');
  const memo = typeof raw.memo === 'string' ? raw.memo.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return { grantId, userId: raw.userId, amount, category: raw.category, memo };
}

// v1.7.15 common event reward: one claim per account and event id. The claim id doubles as the ledger
// idempotency key and the settlement id, so two concurrent or repeated requests can only ever pay once.
const EVENT_REWARD_MAX = 10_000_000;

function eventClaimId(eventId, userId) { return `event:${eventId}:${userId}`; }

// v1.10.91 주민 호감도: [{ n (an islander), delta (1..10), daily (once a Seoul day) }]
const AFFINITY_MAX = 999;
function validateAffinity(userId, day, changes) {
  assertUser(userId);
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new RangeError('Invalid day');
  if (!Array.isArray(changes) || changes.length > 5) throw new RangeError('Invalid affinity change');
  return changes.map((c) => { if (!Number.isInteger(c?.n) || c.n < 0 || c.n > 99 || !Number.isInteger(c.delta) || c.delta < 1 || c.delta > 10) throw new RangeError('Invalid affinity change'); return { n: c.n, delta: c.delta, daily: c.daily === true }; });
}

// v1.10.92 잡화점: a purchase off the shelf (the server's price per item) and one good taken out to use
// (465 #4: a retried buy is the stored one only for the same account, thing and count)
const sameBuy = (r, plan) => r?.kind === 'island_buy' && r.userId === plan.userId && r.itemId === plan.itemId && Number(r.qty) === plan.qty;
function validateIslandBuy(raw) {
  assertUser(raw?.userId);
  if (typeof raw.requestId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(raw.requestId)) throw new TypeError('Invalid buy request');
  const def = IslandItems.ITEMS[raw.itemId]; if (!def?.good && !(raw.shopOre === true && (def?.shop || (raw.today === true && def && !def.good)))) throw new RangeError('Not a good'); /* (456: the day's 열매 · 버섯 too -- the server picks them) */ /* (362: the 잡화점 sells the materials too -- `shop: true`) */
  const qty = Number(raw.qty); const unit = Number(raw.unit);
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > (raw.shopOre === true ? 99 : 20) /* (1.10.370 개수 칸: the 잡화점's materials up to 99) */ || !Number.isSafeInteger(unit) || unit < 1 || unit > (raw.shopOre === true ? 10000000 : 100000) /* (Codex 361~370 #12: the economy page may price an ore so the 잡화점 asks past 100,000P -- its own range) */) throw new RangeError('Invalid buy');
  const toolKind = IslandItems.TOOL_KIND[raw.itemId] || null; if (toolKind && qty !== 1) throw new RangeError('Invalid buy'); // (v1.10.221: a tool one at a time, TOOL_MAX of a kind -- counted inside the buy)
  return { userId: raw.userId, itemId: raw.itemId, qty, total: qty * unit, name: def.name, claimId: `island_buy:${raw.userId}:${raw.requestId}`, toolKind, /* (465 Codex 452~460 #4: the account's own key -- two accounts' same id were one buy) */ bought: raw.shopOre === true && !def.good }; /* (364: the 잡화점's materials marked 「산 것」 -- an event never pays more for them) */
}
// B 45 심기: a seed or sapling of mine into the ground at x, z (the shared rules, lib/island-plants.js); fertilizer on a plant
function validatePlant(raw) {
  const use = validateIslandUse(raw); const k = IslandPlants.KINDS[raw.itemId]; if (!k) throw new RangeError('Not a seed');
  const x = Number(raw.x); const z = Number(raw.z); const at = Number(raw.at); if (![x, z, at].every(Number.isFinite)) throw new RangeError('Invalid spot');
  return { ...use, kind: k.kind, color: k.color, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, at, id: `p${crypto.createHash('sha1').update(use.claimId).digest('hex').slice(0, 20)}`, same: (r) => r.kind === 'island_plant' && r.itemId === raw.itemId };
}
function validateFertilize(raw) {
  const use = validateIslandUse({ ...raw, itemId: 'fertilizer' }); const at = Number(raw.at);
  if (typeof raw.plantId !== 'string' || !/^p[A-Za-z0-9-]{1,40}$/.test(raw.plantId) || !Number.isFinite(at)) throw new RangeError('Invalid plant');
  return { ...use, plantId: raw.plantId, at, same: (r) => r.kind === 'island_fertilize' && r.plant === raw.plantId };
}
const plantRefusal = (plan, plants) => {
  if (plants.length >= IslandPlants.ISLAND_MAX) return 'full';
  if (plants.filter((p) => p.owner === plan.userId).length >= IslandPlants.PER_ACCOUNT) return 'mine';
  return IslandPlants.refuse(plan.kind, plan.x, plan.z, plants) ? 'spot' : null;
};
function validateBagOrder(raw) {
  assertUser(raw?.userId);
  if (raw.sort === true) return { userId: raw.userId, sort: true };
  if (!Array.isArray(raw.ids) || raw.ids.length > IslandItems.PICK_MAX /* (430: every kind's room, the old boxes' too) */ ||!raw.ids.every((id) => typeof id === 'string' && id.length <= 200)) throw new TypeError('Invalid bag order');
  return { userId: raw.userId, ids: raw.ids.slice() };
}
function validateBoxFill(raw) { // v1.10.297 가방에서 옮기기
  assertUser(raw?.userId); if (!IslandItems.BOXES.includes(raw.kind)) throw new TypeError('Invalid box');
  return { userId: raw.userId, kind: raw.kind };
}
function validateRelease(raw) { // v1.10.297 놓아주기
  assertUser(raw?.userId);
  if (typeof raw.entryId !== 'string' || !raw.entryId || raw.entryId.length > 200) throw new TypeError('Invalid release');
  return { userId: raw.userId, entryId: raw.entryId };
}
// 요청 번호: a request's own key carries the account that asks -- two accounts' same id are two requests -- and the server's own ids (`own`: an
// errand's, a resident's gift, a tank's, a bait's) sit where no page can write one (a page's id has no colon). `oldId`: the key of before 1.10.626,
// read for its own account only, so one asked again across the deploy is not done twice. `same`: the thing asked for is the one done then --
// else the answer is `used`, nothing done
const askIds = (kind, raw, what) => {
  const own = raw.own !== undefined; const id = own ? raw.own : raw.requestId;
  if (typeof id !== 'string' || !(own ? /^[A-Za-z0-9-]{8,90}$/ : /^[A-Za-z0-9-]{8,64}$/).test(id)) throw new TypeError(`Invalid ${what} request`);
  return { claimId: `${kind}:${raw.userId}:${own ? 'own:' : ''}${id}`, oldId: `${kind}:${id}` };
};
const USED = Object.freeze({ applied: false, reason: 'used' });
// (what a use by one of the server's own ids took, or null)
async function ownUse(store, userId, own) { const ids = askIds('island_use', { userId, own }, 'use'); const r = (await store.settlementOf(ids.claimId)) || (await store.settlementOf(ids.oldId)); return r?.kind === 'island_use' && r.userId === userId ? r : null; }
const askedIn = (settlements, plan) => settlements[plan.claimId] || (settlements[plan.oldId]?.userId === plan.userId ? settlements[plan.oldId] : null);
function validateIslandUse(raw) {
  assertUser(raw?.userId); const ids = askIds('island_use', raw, 'use');
  if (!IslandItems.ITEMS[raw.itemId]?.good && !((raw.keep === true || raw.resident === true) && IslandItems.itemDef(raw.itemId) && (raw.resident === true || /^(fish|insect)_/.test(raw.itemId)))) throw new RangeError('Not a good'); // (묶음 4: a fish or an insect kept in a house's tank; R3 ⑥: a thing given to an islander)
  return { userId: raw.userId, itemId: raw.itemId, ...ids, same: (r) => r.kind === 'island_use' && (raw.own !== undefined || r.itemId === raw.itemId) }; /* (an own id's: the item taken then is told -- its caller finishes with that one) */
}
// v1.10.92 선물 포장지: one of a thing from my bag to another account's, a gift wrap of mine used for it (both bags at once)
function validateIslandGift(raw) {
  assertUser(raw?.userId); assertUser(raw?.to);
  if (raw.userId === raw.to) throw new RangeError('A gift to oneself');
  const ids = askIds('island_gift', raw, 'gift'); if (raw.mail === true) ids.claimId += ':mail'; /* (a parcel: never the gift handed over by the same id) */
  const def = IslandItems.ITEMS[raw.itemId]; if (!def || def.unique || raw.itemId === 'gift_wrap') throw new RangeError('Not giftable');
  return { userId: raw.userId, to: raw.to, itemId: raw.itemId, ...ids, entryId: `island_gift:${crypto.createHash('sha1').update(ids.claimId).digest('hex').slice(0, 20)}` /* (in the other's bag: not the giver's account) */, same: (r) => r.to === raw.to && r.itemId === raw.itemId };
}
// (1.10.344 Codex 331~340 P2-6: whether the one taken was a 「산 것」 -- its mark goes with it, into a tank or as a gift)
const boughtUnits = (bag, itemId) => (bag || []).filter((e) => e.itemId === itemId && e.meta?.bought).reduce((n, e) => n + (e.qty || 1), 0);
function giftBags(mine, theirs, plan) {
  const noWrap = takeOne(mine, 'gift_wrap'); if (!noWrap) return { reason: 'no-wrap' };
  const size = IslandItems.pickSize(noWrap, plan.itemId); const left = takeOne(noWrap, plan.itemId); if (!left) return { reason: 'missing' }; // (v1.10.231: a fish goes with its size, the smallest)
  const bought = boughtUnits(noWrap, plan.itemId) > boughtUnits(left, plan.itemId); const meta = size === null && !bought ? null : { ...(size === null ? {} : { size }), ...(bought ? { bought: true } : {}) };
  const got = IslandItems.addToBag(theirs, plan.itemId, 1, plan.entryId, meta, IslandItems.capOf(plan.to)); if (!got) return { reason: 'full' };
  return { mine: left, theirs: got };
}
const takeOne = (entries, itemId) => IslandItems.takeFromBag(entries, itemId, 1);
/* 1.10.432 가방 버리기 (사용자 결정 92): `qty` of one entry gone for good -- never a lost thing (분실물 · 지갑) nor what an errand under way
   asks for (`keep`, the server's); a fish's own sizes, a tool's uses and 「산 것」 kept in `gone` so the 10 s 되돌리기 gives back the very same */
const KEEP_ALWAYS = new Set(['lost', 'wallet']);
function validateIslandDiscard(raw) {
  assertUser(raw?.userId);
  const release = raw.release === true; const ids = askIds(release ? 'island_release' : 'island_discard', raw, 'discard');
  if (typeof raw.entryId !== 'string' || !raw.entryId || raw.entryId.length > 200) throw new TypeError('Invalid bag entry');
  if (!Number.isSafeInteger(raw.qty) || raw.qty < 1 || raw.qty > IslandItems.WEED_STACK) throw new RangeError('Invalid discard quantity');
  const undoMs = raw.undoMs === undefined ? 10000 : Number(raw.undoMs);
  if (!Number.isSafeInteger(undoMs) || undoMs < 1000 || undoMs > 60000) throw new RangeError('Invalid undo window');
  const now = Number.isFinite(raw.now) ? Math.floor(raw.now) : Date.now();
  return { userId: raw.userId, requestId: raw.requestId, entryId: raw.entryId, qty: raw.qty, release, undoMs, now, keep: new Set((Array.isArray(raw.keep) ? raw.keep : []).filter((s) => typeof s === 'string')), ...ids };
}
function validateDiscardUndo(raw) {
  assertUser(raw?.userId);
  if (typeof raw.undo !== 'string' || !/^[A-Za-z0-9-]{8,80}$/.test(raw.undo)) return null;
  const now = Number.isFinite(raw.now) ? Math.floor(raw.now) : Date.now();
  return { userId: raw.userId, undo: raw.undo, now, undoKey: `island_discard_undo:${raw.undo}`, giveKey: `island_give:discard-undo:${raw.undo}` };
}
function discardPlan(entries, plan) {
  const e = entries.find((x) => x.entryId === plan.entryId); if (!e) return { reason: 'missing' };
  if (plan.release && !IslandItems.boxFor(e.itemId)) return { reason: 'missing' };
  if (!plan.release && (KEEP_ALWAYS.has(e.itemId) || plan.keep.has(e.itemId))) return { reason: 'keep', itemId: e.itemId };
  const t = plan.qty <= e.qty ? IslandItems.takeEntry(entries, plan.entryId, plan.qty) : null; if (!t) return { reason: 'qty' };
  const m = e.meta || {}; const meta = { ...(t.sizes ? { sizes: t.sizes } : {}), ...(m.bought ? { bought: true } : {}), ...(Number.isFinite(m.uses) ? { uses: m.uses } : {}) };
  return { keep: t.keep, gone: { itemId: e.itemId, qty: plan.qty, meta: Object.keys(meta).length ? meta : null, ...(t.sizes && t.keep.some((x) => x.entryId === e.entryId) ? { entryId: e.entryId } : {}) } };
}
/* (1.10.461 Codex P1-7: a fish taken from an old bag's lot that is still there goes back into that lot -- no new place, so two such undos at a full
   section both fit; otherwise as before (a new place, within undoRestoreCap)) */
function undoIntoLot(bag, gone) {
  if (!gone?.entryId || !gone.meta?.sizes?.length) return null;
  const i = bag.findIndex((x) => x.entryId === gone.entryId && x.itemId === gone.itemId && Array.isArray(x.meta?.sizes)); if (i < 0) return null;
  const out = bag.map((x) => ({ ...x })); const e = out[i]; const sizes = [...e.meta.sizes, ...gone.meta.sizes];
  out[i] = { ...e, qty: sizes.length, meta: { ...e.meta, sizes } }; return out;
}
/* (1.10.433 Codex P1-6: during the undo window, an account already over its section's default cap -- e.g. 12/10 fish from 429 -- keeps room up to its pre-discard slot count so immediate undo never loses the item) */
/* (1.10.434 Codex P2-14: count unexpired, unused discarded tools of the same kind so discard -> buy -> undo can never exceed TOOL_MAX) */
function toolIdsForKind(toolKind) { return Object.entries(IslandItems.TOOL_KIND).filter(([, k]) => k === toolKind).map(([id]) => id); }
/* (1.10.443 Codex 433~440 #17: `keys` -- the file store's own short list of undo records still open, not every settlement it ever kept) */
function pendingToolCount(settlements, userId, toolKind, now, keys = null) {
  let n = 0;
  for (const s of keys ? [...keys].map((k) => settlements[k]) : Object.values(settlements || {})) {
    if (s?.kind === 'island_discard_undo' && s.userId === userId && !s.used && Number(s.until) >= now && IslandItems.TOOL_KIND[s.gone?.itemId] === toolKind) n += Number(s.gone?.qty) || 1;
  }
  return n;
}
/* (1.10.443 Codex 433~440 #4: the room an undo may use -- (a) the most this section held before any discard of this account's within the window (used or
   not: two tabs each throwing one of 12/10 fish, undone in turn, the second sees 12, not its own 11); (b) a discard that freed no place -- one of an old
   bag's two-fish lot -- still needs one back: what it needs beyond what it freed (`afterUsed`, kept since 443; an older record as before)) */
function undoRestoreCap(userId, rec, peers = []) {
  const cap = IslandItems.capOf(userId); const section = rec.section || IslandItems.sectionOf(rec.gone.itemId);
  const extraFish = Math.max(0, (rec.gone.meta?.sizes?.length || 1) - 1);
  const beforeUsed = Number(rec.beforeUsed) || 0; const most = Math.max(beforeUsed, ...peers.filter((p) => (p.section || IslandItems.sectionOf(p.gone?.itemId)) === section).map((p) => Number(p.beforeUsed) || 0));
  const unfreed = Number.isFinite(Number(rec.afterUsed)) ? Math.max(0, 1 + extraFish - (beforeUsed - Number(rec.afterUsed))) : extraFish;
  return Number.isFinite(cap[section]) ? { ...cap, [section]: Math.max(cap[section], most + unfreed) } : cap;
}
const UNDO_PEER_MS = 60000; // (the longest undo window a discard may have)
// a questApply's `take` -- one or a list (1.10.348), each from what the one before left: null if any is missing
const takeAll = (bag, take) => [].concat(take).reduce((b, t) => (!b ? null : t.entryId ? IslandItems.takeEntry(b, t.entryId, t.qty)?.keep || null : IslandItems.takeFromBag(b, t.itemId, t.qty, t.largest, t.caught, t.minCm || 0)), bag); // (v1.10.231: a fish, the smallest)

function validateEventClaim(raw) {
  if (typeof raw?.eventId !== 'string' || !/^[a-z0-9_]{3,60}$/.test(raw.eventId)) throw new RangeError('Invalid event id');
  assertUser(raw.userId);
  const amount = Number(raw.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > EVENT_REWARD_MAX) throw new RangeError('Invalid event reward');
  const title = typeof raw.title === 'string' ? raw.title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return { eventId: raw.eventId, userId: raw.userId, amount, title, claimId: eventClaimId(raw.eventId, raw.userId) };
}

// v1.7.16 mission progress input, one per account and finished match (see lib/missions.js).
function validateMissionInput(raw) {
  assertUser(raw?.userId);
  if (typeof raw.matchId !== 'string' || !raw.matchId || raw.matchId.length > 180) throw new TypeError('Invalid match id');
  if (typeof raw.gameType !== 'string' || !/^[a-z0-9]+$/.test(raw.gameType)) throw new TypeError('Invalid game type');
  if (!['win', 'loss', 'draw'].includes(raw.result)) throw new TypeError('Invalid match result');
  const opponents = [...new Set((Array.isArray(raw.opponents) ? raw.opponents : []).filter(validUserId))].filter(id => id !== raw.userId).slice(0, 8);
  return { userId: raw.userId, matchId: raw.matchId, gameType: raw.gameType, result: raw.result, soleWinner: Boolean(raw.soleWinner), clean: Boolean(raw.clean), opponents, friendly: Boolean(raw.friendly) };
}

function missionSettlement({ claimId, reward, userId, before, after, at }) {
  return { kind: 'mission_reward', settlementId: claimId, gameType: 'mission', at, userId, amount: reward.amount, balanceBefore: before, balanceAfter: after,
    summary: { kind: 'mission_reward', reason: reward.reason, title: reward.title } };
}

const MISSION_KEEP_MS = 8 * 24 * 60 * 60 * 1000; // covers a whole week document (day key `w:<Monday>`)
const missionDayOf = key => key.replace(/^w:/, ''); // sortable date part of a day / week key

// v1.7.17 achievements: one payout per account and achievement id (same claim/idempotency scheme as events).
const ACHIEVEMENT_REWARD_MAX = 50_000;

function achievementClaimId(id, userId) { return `achievement:${id}:${userId}`; }

function validateAchievementGrant(userId, raw) {
  assertUser(userId);
  if (!Array.isArray(raw) || raw.length > 100) throw new TypeError('Invalid achievement list');
  const seen = new Set();
  return raw.map((item) => {
    if (typeof item?.id !== 'string' || !/^[a-z0-9_]{3,60}$/.test(item.id) || seen.has(item.id)) throw new RangeError('Invalid achievement id');
    seen.add(item.id);
    const amount = Number(item.amount);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > ACHIEVEMENT_REWARD_MAX) throw new RangeError('Invalid achievement reward');
    const title = typeof item.title === 'string' ? item.title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    return { id: item.id, title, amount, claimId: achievementClaimId(item.id, userId) };
  });
}

function achievementSettlement({ plan, userId, before, after, at }) {
  return { kind: 'achievement_reward', settlementId: plan.claimId, gameType: 'achievement', at, userId, achievementId: plan.id, amount: plan.amount,
    balanceBefore: before, balanceAfter: after, summary: { kind: 'achievement_reward', achievementId: plan.id, title: plan.title } };
}

// v1.7.30 skins: one purchase per account and skin (the claim id is also the ledger idempotency key and settlement
// id), paid in full from the balance (never below zero), owned for good, equipped per game and slot. The catalog
// (which skin exists, its price, which slot it fits) is checked by the server before the store is called.
const SKIN_SLOTS = ['piece', 'theme', 'hair', 'outfit', 'hat', 'title', 'cape', 'tail', 'shoes', 'necklace', 'transform']; // v1.10.91 transform // v1.9.2: avatar slots (lib/skins.js SLOTS); v1.10.32 accessories
const SKIN_PRICE_MAX = 10_000_000;

function skinClaimId(skinId, userId) { return `skin:${skinId}:${userId}`; }

function validateSkinPurchase(raw) {
  assertUser(raw?.userId);
  if (typeof raw.skinId !== 'string' || !/^[a-z0-9_]{3,60}$/.test(raw.skinId)) throw new RangeError('Invalid skin id');
  const price = Number(raw.price);
  if (!Number.isSafeInteger(price) || price <= 0 || price > SKIN_PRICE_MAX) throw new RangeError('Invalid skin price');
  const title = typeof raw.title === 'string' ? raw.title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  return { userId: raw.userId, skinId: raw.skinId, price, title, claimId: skinClaimId(raw.skinId, raw.userId) };
}

// 3-1 스킨 선물: the giver pays, the recipient owns it (its ownership claim is the recipient's -- they are never charged for it later)
function validateSkinGift(raw) {
  const plan = validateSkinPurchase(raw);
  assertUser(raw?.to);
  if (raw.to === raw.userId) throw new RangeError('A gift is for someone else');
  return { ...plan, to: raw.to, claimId: skinClaimId(raw.skinId, raw.to) };
}

// v1.10.42 도감: one find of a known entry
function validateDex(raw) {
  assertUser(raw?.userId);
  if (!IslandFishing.DEX_IDS.has(raw.entry)) throw new RangeError('Invalid dex entry');
  return { userId: raw.userId, entry: raw.entry };
}
function validateSkinEquip(raw) {
  assertUser(raw?.userId);
  if (typeof raw.game !== 'string' || !/^[a-z0-9]{2,30}$/.test(raw.game)) throw new RangeError('Invalid skin game');
  if (!SKIN_SLOTS.includes(raw.slot)) throw new RangeError('Invalid skin slot');
  if (raw.skinId !== null && (typeof raw.skinId !== 'string' || !/^[a-z0-9_]{3,60}$/.test(raw.skinId))) throw new RangeError('Invalid skin id');
  return { userId: raw.userId, game: raw.game, slot: raw.slot, skinId: raw.skinId, free: raw.free === true }; // v1.10.42 free: a 도감 title (checked by the server, never owned)
}

function validateTransformation(raw) {
  assertUser(raw?.userId);
  const { transformationById, transformationModeAllowed } = require('./skins');
  const character = transformationById(raw.characterId);
  if (!character) throw new RangeError('Invalid transformation character');
  if (!transformationModeAllowed(character, raw.mode)) throw new RangeError('Invalid transformation mode');
  return { userId: raw.userId, character, mode: raw.mode, slot: `transformation_${character.id}` };
}

function transformationRefusal(plan, owned, avatar) { // v1.10.91: the transformation owned and chosen (not the parts worn)
  const tf = require('./skins').transformSkinId(plan.character.id);
  if (!owned.has(tf)) return 'not-owned';
  if (avatar?.transform !== tf) return 'incomplete';
  return null;
}

// v1.10.30 성형외과·염색사 (IDEAS 「꾸미기 점포 세분화」「염색사」, 사용자 확정 2026-10-05): a paid change of one look
// slot -- a face part (`face_eyes|face_nose|face_mouth` = a design) or the colour of one owned dyeable item
// (`dye_<item id>` = a palette colour; null puts the item's own colour back, which costs the same). Charged per change,
// never kept as an owned item; once per request (a retry returns the first result). Values are checked by the server
// against its catalogue; the store keeps the payment and the slot together.
const LOOK_KINDS = ['surgery', 'dye'];
function validateLook(raw) {
  assertUser(raw?.userId);
  const ids = askIds('look', raw, 'look');
  if (!LOOK_KINDS.includes(raw.kind)) throw new RangeError('Invalid look kind');
  const slotOk = raw.kind === 'surgery' ? /^face_(eyes|nose|mouth)$/.test(raw.slot)
    : /^dye_(avatar_[a-z]+_\d{1,2}|base_hair|eyes|skin)$/.test(raw.slot)
      || (typeof raw.slot === 'string' && raw.slot.startsWith('dye_avatar_x2_') && require('./skins').DYEABLE.has(raw.slot.slice(4))); // v1.10.74: only catalogued, dyeable original additions
  if (typeof raw.slot !== 'string' || !slotOk) throw new RangeError('Invalid look slot');
  if (raw.value !== null && (typeof raw.value !== 'string' || !/^[a-z0-9_]{2,40}$/.test(raw.value))) throw new RangeError('Invalid look value');
  if (raw.kind === 'surgery' && raw.value === null) throw new RangeError('A face part needs a design');
  // v1.10.35: a dye back to the own colour is free (경제 기준 통합); everything else costs something
  if (!Number.isSafeInteger(raw.price) || raw.price < (raw.kind === 'dye' && raw.value === null ? 0 : 1)) throw new RangeError('Invalid look price');
  return { userId: raw.userId, requestId: raw.requestId, kind: raw.kind, slot: raw.slot, value: raw.value, price: raw.price, title: String(raw.title || '').slice(0, 40), ...ids, same: (r) => r.look === raw.kind && r.slot === raw.slot && (r.value ?? null) === raw.value };
}
// v1.10.31 잡초 채집·주간 생활활동 (IDEAS 「잡초 채집」「포인트 경제·생활 보상」, 사용자 확정 2026-10-05).
// Weeds: the island's tufts (`w<index>`) and those grown back at 00:00 Asia/Seoul (`g<day>-<n>`); one pulled weed goes
// in the bag once per request and is gone for everyone. The weeds' state is one document (day, pulled ids, grown ones,
// pulled since the last regrowth) -- where new ones grow is the server's (terrain), the store keeps it with the pulls.
// A week (Monday 00:00 Asia/Seoul) of LIFE_WEEK_GOAL server-confirmed life activities (weeds, finds, NPC events) pays
// LIFE_WEEK_BONUS once per account and week.
const LIFE_WEEK_GOAL = 10;
const LIFE_WEEK_BONUS = 50_000;
const WEED_ID = /^(w\d{1,5}|g\d{4,6}-\d{1,5})$/;
function validateWeedPull(raw) {
  assertUser(raw?.userId);
  const ids = askIds('weed', raw, 'weed');
  if (typeof raw.weedId !== 'string' || !WEED_ID.test(raw.weedId)) throw new RangeError('Invalid weed');
  return { userId: raw.userId, requestId: raw.requestId, weedId: raw.weedId, ...ids, same: (r) => r.weedId === raw.weedId };
}
function validateWeedRoll(raw) {
  if (typeof raw?.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day)) throw new RangeError('Invalid weed day');
  if (!Array.isArray(raw.grown) || raw.grown.some((g) => !WEED_ID.test(g?.id) || !Number.isFinite(g.x) || !Number.isFinite(g.z))) throw new RangeError('Invalid grown weeds');
  const wilt = raw.wilt || []; if (!Array.isArray(wilt) || wilt.some((id) => !WEED_ID.test(id))) throw new RangeError('Invalid wilted weeds'); // v1.10.90
  return { day: raw.day, grown: raw.grown.map(({ id, x, z }) => ({ id, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 })), wilt };
}
const emptyWeeds = () => ({ day: null, removed: {}, added: [], pulled: 0 });
const weedActive = (state, id) => (id.startsWith('w') ? !state.removed[id] : state.added.some((g) => g.id === id));
// the weeds' state after one pulled: { next } (or null when that weed is not there)
function pullFrom(state, id) {
  if (!weedActive(state, id)) return null;
  const next = { ...state, removed: { ...state.removed }, added: state.added.slice(), pulled: state.pulled + 1 };
  if (id.startsWith('w')) next.removed[id] = true; else next.added = next.added.filter((g) => g.id !== id);
  return next;
}
// a new day: the weeds pulled since the last one grow back where the server chose (once per day)
function rollWeeds(state, plan) {
  if (state.day !== null && plan.day <= state.day) return null;
  // v1.10.90 잡초 총량: some may wilt away too (the island had more than the day's target); the day's pull count is kept
  const gone = new Set(plan.wilt || []); const removed = { ...state.removed }; for (const id of gone) if (id.startsWith('w')) removed[id] = true;
  const added = (state.day === null ? state.added : [...state.added, ...plan.grown]).filter((g) => !gone.has(g.id));
  return { ...state, day: plan.day, removed, added, pulled: state.day === null ? state.pulled : 0, last: state.day === null ? state.last || null : { day: state.day, pulled: state.pulled } };
}
class WeedRefused extends Error {
  constructor(reason, extra = {}) { super(reason); this.reason = reason; this.extra = extra; }
}

// 묶음 2 가구점: a plain charge -- { userId, claimId (furniture:...), price, title }; what was bought is kept by the caller
function validateCharge(raw) {
  assertUser(raw?.userId);
  if (typeof raw.claimId !== 'string' || !/^(furniture|petshop|home|bag|taxi|taxipass|resident_bet|market|xmas_tree):[A-Za-z0-9:_-]{4,100}$/.test(raw.claimId)) throw new TypeError('Invalid charge'); /* (1.10.325: market -- the 크리스마스 마켓's snacks; 1.10.327 taxipass: a day's taxi pass, its claim the account and the Seoul day) */
  const price = Number(raw.price); if (!Number.isSafeInteger(price) || price < 0 || price > 100_000_000) throw new RangeError('Invalid charge price');
  const title = typeof raw.title === 'string' ? raw.title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) : '';
  const kind = raw.claimId.split(':')[0]; const credit = raw.credit === true; if (credit && kind !== 'resident_bet') throw new TypeError('Invalid credit'); // (v1.10.278 주민 내기: a stake's 2x or its return paid in, once, as its own ledger reason)
  /* (1.10.433 Codex P1-9: taxi single-fare ticket binds route + price + unused flag in the settlement itself) */
  let meta = null;
  if (kind === 'taxi' && raw.meta && typeof raw.meta === 'object') {
    const from = typeof raw.meta.from === 'string' ? raw.meta.from.slice(0, 40) : '';
    const to = typeof raw.meta.to === 'string' ? raw.meta.to.slice(0, 40) : '';
    if (from && to) meta = { from, to, used: false };
  }
  return { userId: raw.userId, claimId: raw.claimId, price, title, kind, credit, meta }; // (furniture | petshop: 묶음 2-2 | bag: v1.10.195 가방 늘리기 | taxi: v1.10.271 섬 택시 | resident_bet: v1.10.278)
}
function validateGrowBox(raw) {
  assertUser(raw?.userId);
  const kind = String(raw?.kind || ''); if (!IslandItems.BOXES.includes(kind)) throw new RangeError('Invalid box');
  const to = Number(raw?.to); if (!IslandItems.BOX_GROW.includes(to)) throw new RangeError('Invalid box size');
  const price = Number(raw?.price); if (!Number.isSafeInteger(price) || price < 0 || price > 100_000_000) throw new RangeError('Invalid charge price');
  const title = typeof raw.title === 'string' ? raw.title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) : '';
  return { userId: raw.userId, kind, to, price, title, claimId: `bag:${kind}box:${to}:${raw.userId}` };
}
function validateYardWeedPull(raw) {
  assertUser(raw?.owner); assertUser(raw?.userId);
  if (typeof raw.claimId !== 'string' || !/^[A-Za-z0-9:_-]{8,100}$/.test(raw.claimId)) throw new TypeError('Invalid island claim');
  if (typeof raw.weedId !== 'string' || !raw.weedId || raw.weedId.length > 80) throw new TypeError('Invalid yard weed');
  return { owner: raw.owner, userId: raw.userId, weedId: raw.weedId, claimId: `island_give:${raw.claimId}`, entryId: `weed:${raw.claimId.slice(-12)}` };
}
const BOX_CLAIM_RE = /^bag:(fish|insect|gather|material)box:(50|100|200):(.+)$/;
class LookRefused extends Error {
  constructor(balance) { super('insufficient'); this.balance = balance; }
}

// v1.10.3 첫 접속 성별: chosen once per account and never changed (kept with the avatar slots as avatar/gender).
const GENDERS = ['male', 'female'];
function validateGender(raw) {
  assertUser(raw?.userId);
  if (!GENDERS.includes(raw.gender)) throw new RangeError('Invalid gender');
  return { userId: raw.userId, gender: raw.gender };
}

// v1.10.5 기부 동상 (IDEAS 「기부 동상」, 사용자 확정 2026-10-03·04): points given at the central plaza are burned at
// once. A week (Monday 00:00 Asia/Seoul) is ranked by its total; the same total is ordered by who reached it first
// (no shared places). When a week is closed its 1st and 2nd become the plaza statues and its 1st holds 「호구왕」 for a week.
function validateDonation(raw) {
  assertUser(raw?.userId);
  const ids = askIds('donation', raw, 'donation');
  if (typeof raw.amount !== 'number' || !Number.isSafeInteger(raw.amount) || raw.amount < 1 || raw.amount > DONATION_MAX) throw new RangeError('Invalid donation amount');
  return { userId: raw.userId, requestId: raw.requestId, amount: raw.amount, name: String(raw.name || '').slice(0, 24), ...ids, same: (r) => r.amount === raw.amount };
}
function donationRanking(rows) {
  return rows.filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total || String(a.at).localeCompare(String(b.at)) || a.userId.localeCompare(b.userId))
    .map((row, i) => ({ userId: row.userId, name: row.name, total: row.total, at: row.at, rank: i + 1 }));
}
// v1.10.7 게임 아일랜드 당일 위치: the last island spot of an account and the Asia/Seoul day it was taken. Only that
// day's spot is used (the next day starts at the central plaza); the server checks it is somewhere one may stand.
function validatePlazaSpot(raw) {
  assertUser(raw?.userId);
  if (typeof raw.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day)) throw new TypeError('Invalid plaza day');
  if (![raw.x, raw.z].every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1000)) throw new RangeError('Invalid plaza spot');
  return { userId: raw.userId, day: raw.day, x: Math.round(raw.x * 100) / 100, z: Math.round(raw.z * 100) / 100 };
}
// v1.10.9 작명소: a paid nickname change, once per request. Format and uniqueness are the server's (it holds every
// nickname); the store keeps the payment, the 24-hour wait and the name it was for, all in one step.
function validateNickname(raw) {
  assertUser(raw?.userId);
  if (typeof raw.requestId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(raw.requestId)) throw new TypeError('Invalid nickname request');
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 40) throw new RangeError('Invalid nickname');
  return { userId: raw.userId, requestId: raw.requestId, name: raw.name, claimId: `nickname:${raw.requestId}` };
}
// v1.10.10 이벤트 인벤토리: a thing put in a bag (once per claim) and a bag emptied at a place (once per request).
function validateIslandGive(raw) {
  assertUser(raw?.userId);
  if (typeof raw.claimId !== 'string' || !/^[A-Za-z0-9:_-]{8,100}$/.test(raw.claimId)) throw new TypeError('Invalid island claim');
  if (!IslandItems.itemDef(raw.itemId)) throw new RangeError('Invalid island item');
  const qty = raw.qty ?? 1;
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > (IslandItems.itemDef(raw.itemId).stack || IslandItems.STACK_MAX)) throw new RangeError('Invalid island quantity'); /* (432: a weed stack's 999 given back whole) */
  const meta = raw.meta && typeof raw.meta === 'object' ? JSON.parse(JSON.stringify(raw.meta)) : null;
  const dexEntry = raw.dexEntry ?? null;
  if (dexEntry && (dexEntry !== raw.itemId || !IslandFishing.DEX_IDS.has(dexEntry))) throw new RangeError('Invalid item dex entry');
  const note = typeof raw.note === 'string' ? raw.note.slice(0, 60) : null; // (달마루섬 이사: 「달마루섬 이사 돌려받기」 -- a return, not a find: no life activity)
  const wear = raw.wear == null ? null : String(raw.wear); if (wear && !Object.values(IslandItems.TOOL_KIND).includes(wear)) throw new RangeError('Invalid tool'); // (v1.10.221: the catch's tool worn in the same claim)
  return { userId: raw.userId, claimId: `island_give:${raw.claimId}`, itemId: raw.itemId, qty, meta, dexEntry, entryId: `${raw.itemId}:${raw.claimId.slice(-12)}`, note, quiet: raw.quiet === true, wear, requireTool: raw.requireTool === true };
}
function validateIslandSell(raw) {
  assertUser(raw?.userId);
  const ids = askIds('island_sell', raw, 'island');
  if (raw.place !== 'office' && raw.place !== 'merchant') throw new RangeError('Invalid island place'); // (v1.10.291 사용자 「물결 말고」: no 어부 any more -- fish at the 백화점's 노점, `fish`)
  const activeLost = Array.isArray(raw.activeLost) ? raw.activeLost.map(String) : null;
  const takes = raw.place === 'merchant' && raw.fish === true ? ['merchant', 'fisher'] : raw.place;
  // (1.10.356 골라 팔기: only these -- [{ entryId, qty }], 64 at most; none given: all the place takes, as before)
  let pick = null; if (raw.pick != null) { if (!Array.isArray(raw.pick) || !raw.pick.length || raw.pick.length > IslandItems.PICK_MAX /* (Codex 361~370 #11) */) throw new RangeError('Invalid pick'); pick = raw.pick.map((p) => ({ entryId: String(p?.entryId || '').slice(0, 80), qty: Math.floor(Number(p?.qty)) })); if (pick.some((p) => !p.entryId || !Number.isSafeInteger(p.qty) || p.qty < 1 || p.qty > 9999)) throw new RangeError('Invalid pick'); }
  // (364 관리자 섬 이벤트: the server's own { itemId: ×1.5~3 } for this sale -- anything else dropped)
  let mults = null; if (raw.mults && typeof raw.mults === 'object') { mults = {}; for (const [id, m] of Object.entries(raw.mults).slice(0, 400)) { const v = Number(m); if (IslandItems.ITEMS[id] && Number.isFinite(v) && v > 1 && v <= 3) mults[id] = v; } }
  return { userId: raw.userId, place: raw.place, takes, ...ids, same: (r) => r.place === raw.place, activeLost, pick, mults };
}
// v1.10.11 공용 이벤트: points paid at once (a coin, a photo, a returned lost thing), once per event, within the daily limit.
// v1.10.37 지뢰찾기: the server's own numbers for one cleared game
const SOLO_GAMES = new Set(['minesweeper', 'whack', 'reaction', 'colorfind', 'numbers', 'rhythm', 'stairs', 'sudoku', 'nonogram', 'hashi', 'circuit', 'klondike', 'freecell', 'spider', 'lightup', 'slide', 'blockpuzzle', 'apple10', 'watermelon' /* (H1 한판마당 혼자 퍼즐 5) */, 'bullets', 'racing' /* (479: H2's two were never here -- every finished round answered TRY_LATER) */]);
function validateSolo(raw) {
  assertUser(raw?.userId);
  if (typeof raw.gameId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(raw.gameId)) throw new TypeError('Invalid solo game');
  if (!SOLO_GAMES.has(raw.game) || !/^[a-z]{3,16}$/.test(raw.level || '')) throw new RangeError('Invalid solo level');
  if (!Number.isSafeInteger(raw.ms) || raw.ms < 0 || !Number.isSafeInteger(raw.points) || raw.points < 0 || raw.points > 100_000) throw new RangeError('Invalid solo result');
  // v1.10.68 순발력 게임: `ms` is the game's score (higher: a bigger one is the better record); `daily` caps the points an
  // account gets from these games in a Seoul day (the points beyond the cap are not paid, the round still counts);
  // v1.10.70: a cap of its own for another group of games is named in the day ('cards:2026-10-13')
  const daily = raw.daily == null ? null : { day: String(raw.daily.day), cap: raw.daily.cap };
  if (daily && (!/^(?:[a-z]{1,12}:)?\d{4}-\d{2}-\d{2}$/.test(daily.day) || !Number.isSafeInteger(daily.cap) || daily.cap < 0)) throw new RangeError('Invalid solo day');
  const week = raw.week == null ? null : String(raw.week); // (v1.10.250 기록의 탑: the week it counts in -- its Monday, Seoul)
  if (week && !/^\d{4}-\d{2}-\d{2}$/.test(week)) throw new RangeError('Invalid solo week');
  return { userId: raw.userId, claimId: `solo:${raw.gameId}`, game: raw.game, level: raw.level, ms: raw.ms, points: raw.points, title: String(raw.title || '').slice(0, 40), higher: raw.higher === true, daily, week };
}
// v1.10.61 두 세계 영웅전: a finished run as the game reports it (no points ride on it); only an account's best per board is kept
function validateHerosurvRun(raw) {
  assertUser(raw?.userId);
  if (typeof raw.board !== 'string' || !/^[a-z0-9-]{1,32}$/.test(raw.board)) throw new TypeError('Invalid board');
  if (!Number.isSafeInteger(raw.score) || raw.score < 0 || raw.score > 1e12) throw new RangeError('Invalid score');
  if (!Number.isSafeInteger(raw.durationMs) || raw.durationMs < 0 || raw.durationMs > 864e5) throw new RangeError('Invalid duration');
  const meta = {};
  for (const [k, v] of Object.entries(raw.meta && typeof raw.meta === 'object' ? raw.meta : {}).slice(0, 16)) {
    if (/^[A-Za-z]{1,16}$/.test(k) && (typeof v === 'boolean' || Number.isSafeInteger(v) || typeof v === 'string')) meta[k] = typeof v === 'string' ? v.slice(0, 24) : v;
  }
  return { userId: raw.userId, board: raw.board, name: String(raw.name || '').slice(0, 24), score: raw.score, durationMs: raw.durationMs, meta };
}
function validateIslandReward(raw) {
  assertUser(raw?.userId);
  if (typeof raw.claimId !== 'string' || !/^[A-Za-z0-9:_-]{8,100}$/.test(raw.claimId)) throw new TypeError('Invalid island claim');
  if (!Number.isSafeInteger(raw.amount) || raw.amount < 1 || raw.amount > 100_000) throw new RangeError('Invalid island reward');
  const take = raw.takeEventId == null ? null : String(raw.takeEventId);
  return { userId: raw.userId, claimId: `island_reward:${raw.claimId}`, amount: raw.amount, title: String(raw.title || '').slice(0, 40), take };
}
class IslandRefused extends Error {
  constructor(reason, extra = {}) { super(reason); this.reason = reason; this.extra = extra; }
}
class NicknameRefused extends Error {
  constructor(reason, extra) { super(reason); this.reason = reason; this.extra = extra; }
}
class DonationInsufficient extends Error {
  constructor(balance) { super('insufficient'); this.balance = balance; }
}

class SkinInsufficient extends Error {
  constructor(balance) { super('Insufficient points for skin'); this.balance = balance; }
}

class InsufficientPoints extends Error {
  constructor(ids) { super('Insufficient points'); this.insufficient = ids; }
}

// Pure: applies each requested transfer in order against the payer's remaining balance.
function capTransfers(transfers, balances) {
  const remaining = new Map(Object.entries(balances).map(([id, value]) => [id, Number(value) || 0]));
  return transfers.map((item) => {
    const available = remaining.get(item.from) || 0;
    const paid = Math.max(0, Math.min(item.amount, available));
    remaining.set(item.from, available - paid);
    remaining.set(item.to, (remaining.get(item.to) || 0) + paid);
    return { ...item, requested: item.amount, paid, capped: paid < item.amount };
  });
}

// v1.10.85 관공서 예금 창구 (사용자 2026-10-17: 하루 4%, 이자 상한 없음, 입출금 제한 없음, 대출 없음): what is deposited is
// kept apart from the wallet; each Seoul midnight it grows by 4% of itself (whole points, compounding), worked out when it
// is next looked at for every midnight passed since. Bounded only by what a number can safely hold.
// 경제 점검 ⑥-A (사용자 2026-10-25 「작은 예금은 손해 없게」, economy-audit-20261025): the day's interest by tiers of the
// deposit -- up to 500,000P 3% (as the tax: a small deposit never shrinks), from there to 5,000,000P 1.5%, past it
// 0.5% -- each part at its own rate (경제 값 bank:*, ‰ a day; a deposit no longer grows without end)
const bankTiers = () => [[Economy.value('bank:tier1'), Economy.value('bank:rate1')], [Economy.value('bank:tier2'), Economy.value('bank:rate2')], [Infinity, Economy.value('bank:rate3')]];
function bankInterest(deposit) {
  let from = 0; let paid = 0;
  for (const [upTo, permille] of bankTiers()) { paid += Math.max(0, Math.min(deposit, upTo) - from) * permille / 1000; from = Math.max(from, upTo); }
  return Math.floor(paid);
}
// what the 예금 window shows: the tiers (up to, % a day) and tomorrow's interest on this deposit
const bankTerms = (deposit) => ({ tiers: bankTiers().map(([upTo, permille]) => ({ upTo: Number.isFinite(upTo) ? upTo : null, percent: permille / 10 })), tomorrow: bankInterest(Math.max(0, Math.floor(Number(deposit) || 0))) });
const dayGap = (from, to) => (from && to ? Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000)) : 0);
// (사용자 2026-10-18: 7일 이상 안 들어오면 이자 없음) a midnight 7 or more days after the account was last in pays nothing;
// the visit day is kept per account (noteVisit), and an account never seen since the rule began counts from VISIT_SINCE
const VISIT_GAP = 7; const VISIT_SINCE = '2026-10-18';
function bankAccrue(deposit, fromDay, today, visitDay = null) {
  let d = Math.max(0, Math.floor(Number(deposit) || 0)); const n = dayGap(fromDay, today);
  const paid = visitDay ? Math.max(0, Math.min(n, Math.round((Date.parse(visitDay + 'T00:00:00Z') - Date.parse(fromDay + 'T00:00:00Z')) / 86400000) + VISIT_GAP - 1)) : n;
  for (let k = paid; k > 0 && d > 0 && d < Number.MAX_SAFE_INTEGER; k -= 1) d = Math.min(Number.MAX_SAFE_INTEGER, d + bankInterest(d));
  return d;
}
// 1.10.330 경제 첫 손보기 (사용자 75A): the interest a deposit gets is no ledger row (the ledger is the wallet's) -- what is added
// is summed by the Seoul day it is added on (interestPaid, kept with the deposits; the [economy] line's yesterday)
function accrueOn(draft, a, day) {
  const before = a.deposit || 0; const after = bankAccrue(before, a.depositDay || day, day, a.visitDay || VISIT_SINCE);
  if (after > before) { draft.interestPaid ||= {}; draft.interestPaid[day] = (draft.interestPaid[day] || 0) + after - before; }
  a.deposit = after; a.depositDay = day; return after;
}
// improve 6 (네온 G1): the tax paid out of a deposit -- like the interest, no ledger row (the ledger is the wallet's): summed by the Seoul
// day it is paid on (depositTax), so the [economy] line's deposits add up
/* (3-2 · 총괄 12-20) the day's tax as figured, before the 200,000 cap -- the PG store's tax_days.tax summed: what was asked for that day */
function taxIssuedOn(draft, day, amount) { if (amount > 0) { draft.taxIssued ||= {}; draft.taxIssued[day] = (draft.taxIssued[day] || 0) + amount; } }
function depositTaxOn(draft, day, amount) { if (amount > 0) { draft.depositTax ||= {}; draft.depositTax[day] = (draft.depositTax[day] || 0) + amount; } }
const bankKey = (userId, requestId) => `bank:${userId}:${requestId}`;
// v1.10.86 주민세 (사용자 2026-10-17): each day, 3% of what one has (wallet + deposit), at least 20,000P -- from the wallet
// first, then the deposit; what neither covers is owed (체납). The owed amount is paid at the town hall's counter.
// (사용자 2026-10-17 추가: 체납은 최대 200,000P까지 -- 그 위로는 쌓이지 않는다; 모든 계정에서 걷는다)
const TAX_RATE = 0.03; const TAX_MIN = 20000; const TAX_DEBT_MAX = 200000;
function taxSplit(balance, deposit, assetsForRate = balance + deposit) {
  const tax = Math.max(TAX_MIN, Math.floor(Math.max(0, assetsForRate) * TAX_RATE));
  const fromWallet = Math.min(balance, tax); const fromDeposit = Math.min(deposit, tax - fromWallet);
  return { tax, fromWallet, fromDeposit, owed: tax - fromWallet - fromDeposit };
}
// 주민세 고지서 (gamecenter-notes docs/tax-bill-design-20261025.md, 사용자 「고지서 + 창구 납부」): the day's tax is no longer
// taken -- a bill is issued, paid at the 세금 창구 by its due day (issued + 3 days); one past it is owed (체납) from the next
// midnight (사용자 2026-10-25: no 자동이체 -- nothing is ever taken by itself). Bills and 체납 together stay
// within TAX_DEBT_MAX (the day's bill smaller, none at the cap).
const TAX_DUE_DAYS = 3;
// 1.10.454 휴식 보호 (결정 117 A): away more than 3 days -- from the 4th day after the last visit no day's bill and no bill turned 체납
// (what is owed stays as it was; the day is still claimed, so nothing is billed for it on the way back)
const REST_AFTER = 3;
const restingOn = (visitDay, day) => dayGap(visitDay || VISIT_SINCE, day) > REST_AFTER;
const restDayOf = (visitDay) => kstDate(Date.parse(`${visitDay || VISIT_SINCE}T12:00:00+09:00`) + (REST_AFTER + 1) * 86400000);
const taxDueOf = (day) => kstDate(Date.parse(`${day}T12:00:00+09:00`) + TAX_DUE_DAYS * 86400000);
function taxIssue(balance, deposit, debt, pending) {
  const { tax } = taxSplit(balance, deposit);
  return { tax, fromWallet: 0, fromDeposit: 0, bill: Math.min(tax, Math.max(0, TAX_DEBT_MAX - debt - pending)) };
}
// the day interest has been counted to never goes back (a request from before midnight arriving after one from after it
// must not count that midnight again -- Codex review); a move that would pass a safe number on either side is refused
const bankDay = (stored, today) => (stored && stored > today ? stored : today);
const bankRefused = (amount, balance, deposit) => ((amount > 0 ? balance < amount : deposit < -amount) ? 'insufficient'
  : (amount > 0 ? deposit + amount : balance - amount) > Number.MAX_SAFE_INTEGER ? 'limit' : null);
function ledgerRow({ userId, before, delta, reason, matchId = null, gameType = null, settlementId = null, key = null, at }) {
  return { id: crypto.randomUUID(), userId, at, balanceBefore: before, delta, balanceAfter: before + delta,
    reason, matchId, gameType, settlementId, idempotencyKey: key };
}

function settlementMode(summary) {
  if (summary?.mode === 'matgo' || summary?.mode === 'gostop') return summary.mode;
  if (summary?.kind === 'win' && Array.isArray(summary.losers)) {
    if (summary.losers.length === 1) return 'matgo';
    if (summary.losers.length === 2) return 'gostop';
  }
  if (summary?.kind === 'forfeit') {
    const seats = new Set([...(summary.forfeiting || []), ...(summary.winners || [])].map(String));
    if (seats.size === 2) return 'matgo';
    if (seats.size === 3) return 'gostop';
  }
  return null;
}

function summarizeSettlementRows(rows, limit = 5) {
  const max = Math.max(1, Math.min(20, Number(limit) || 5));
  const grouped = new Map();
  for (const row of rows) {
    if (!row?.settlementId) continue;
    let item = grouped.get(row.settlementId);
    if (!item) {
      item = {
        settlementId: row.settlementId,
        at: row.at,
        gameType: row.gameType,
        mode: settlementMode(row.settlementSummary),
        delta: 0,
        balanceAfter: Number(row.balanceAfter) || 0,
      };
      grouped.set(row.settlementId, item);
    }
    item.delta += Number(row.delta) || 0;
  }
  return [...grouped.values()].slice(0, max);
}


const HISTORY_DEFAULT_LIMIT = 30;
const HISTORY_MAX_LIMIT = 50;

function historyLimit(raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 1) return HISTORY_DEFAULT_LIMIT;
  return Math.min(HISTORY_MAX_LIMIT, Math.floor(value));
}

// `before` is the opaque cursor handed out as `nextBefore` (the ledger sequence of the oldest row shown).
function historyCursor(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) throw new TypeError('Invalid history cursor');
  return value;
}

// Only what the lobby needs to explain a row: no ledger/idempotency/account ids, no other player's data.
function historyItem(row, summary, seq) {
  const bonus = summary?.kind === 'bonus';
  if (summary?.kind === 'admin_grant') {
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: summary.category || null, memo: summary.memo || null };
  }
  if (summary?.kind === 'skin_gift') { // 3-1: a skin bought for someone (the giver's row)
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'skin_gift', memo: summary.title || null };
  }
  if (summary?.kind === 'skin_purchase') { // a skin purchase shows the skin's name
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'skin', memo: summary.title || null };
  }
  if (summary?.kind === 'achievement_reward') { // achievements show their own title
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'achievement', memo: summary.title || null };
  }
  if (summary?.kind === 'mission_reward') { // mission / first-win payouts show their own title
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'mission', memo: summary.title || null };
  }
  if (summary?.kind === 'island') { // v1.10.10 게임 아일랜드: where the things were handed in (v1.10.31: or the week's life bonus)
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'island', memo: summary.title || null };
  }
  if (summary?.kind === 'look') { // v1.10.30 성형외과·염색사: what was changed
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'look', memo: summary.title || null };
  }
  if (summary?.kind === 'nickname') { // v1.10.9 작명소: the name it was for
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'nickname', memo: summary.title || null };
  }
  if (summary?.kind === 'donation') { // v1.10.5 기부: which week it counted for
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'donation', memo: summary.title || null };
  }
  if (summary?.kind === 'climb_reward') { // v1.9.4 등반 도전: the altitude the payout was for
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'climb', memo: summary.title || null };
  }
  if (summary?.kind === 'event_reward') { // the event's own name is what the lobby shows
    return { seq, at: row.at, delta: Number(row.delta), balanceBefore: Number(row.balanceBefore), balanceAfter: Number(row.balanceAfter),
      reason: row.reason, gameType: null, mode: null, detail: 'event', memo: summary.title || null };
  }
  return {
    seq,
    at: row.at,
    delta: Number(row.delta),
    balanceBefore: Number(row.balanceBefore),
    balanceAfter: Number(row.balanceAfter),
    reason: row.reason,
    gameType: row.gameType || null,
    mode: row.gameType === 'gostop' ? settlementMode(summary) : null,
    detail: bonus ? summary.reason || null : summary?.kind === 'forfeit' ? 'forfeit' : null,
  };
}

function historyPage(items, limit) {
  const more = items.length > limit;
  const page = more ? items.slice(0, limit) : items;
  return { items: page, hasMore: more, nextBefore: more ? page[page.length - 1].seq : null };
}

// v1.9.4 상시 등반 도전: one finished climb (`climbId`, made by the server when the climb started) is recorded once;
// its altitude is whatever the server's own simulation says, never a client number.
function validateClimbRecord(raw) {
  assertUser(raw?.userId);
  if (typeof raw.climbId !== 'string' || !/^[a-z0-9-]{8,60}$/.test(raw.climbId)) throw new TypeError('Invalid climb id');
  const altitude = Number(raw.altitude);
  if (typeof raw.altitude !== 'number' || !Number.isInteger(altitude) || altitude < 0 || altitude > 3000) throw new RangeError('Invalid altitude');
  return { userId: raw.userId, climbId: raw.climbId, altitude, name: String(raw.name || '').slice(0, 24) };
}
function climbOutcome({ plan, date, week, day, weekBest, delta, balance, at }) {
  return { kind: 'climb_reward', settlementId: `climb_end:${plan.climbId}`, gameType: 'climb', userId: plan.userId, at, amount: delta,
    altitude: plan.altitude, date, week, best: day.best, paid: day.paid, delta, weekBest, balance,
    summary: { kind: 'climb_reward', title: `${plan.altitude.toLocaleString('ko-KR')}m 기록` } };
}

// v1.9.5 주간 등반 랭킹: a closed week's ranking (competition ranking: 1, 1, 3), every player's prize at their rank
// (ties each get the full prize, ranks past 20 nothing) and the week's champions (everyone at rank 1).
function climbWeekPlan(week, rows) {
  const ranking = competitionRanking(rows);
  const payouts = ranking.map((row) => ({ userId: row.userId, name: row.name, rank: row.rank, best: row.best, amount: weeklyPrize(row.rank, { entrants: ranking.length }) })).filter((p) => p.amount > 0); /* (498 A: the entrants counted) */
  return { week, ranking: ranking.slice(0, 50).map(({ userId, name, rank, best }) => ({ userId, name, rank, best })), champions: ranking.length < PLACES_FROM ? [] : ranking.filter((row) => row.rank === 1).map((row) => row.userId) /* (498 A 2차 읽기: under three, no statue or title -- as the island contest) */, payouts };
}
const climbRankSettlement = ({ week, payout, before, after, at }) => ({ kind: 'climb_weekly_rank', settlementId: `climb_rank:${week}:${payout.userId}`, gameType: 'climb', at, userId: payout.userId,
  amount: payout.amount, balanceBefore: before, balanceAfter: after, summary: { kind: 'climb_reward', title: `${week} 주 ${payout.rank}위 · ${payout.best.toLocaleString('ko-KR')}m` } });

// v1.10.89 칭호 명예의 전당: a closed week's title holders as recorded then -- 챔피언 (등반, ties share it) and 호구왕
// (기부 1위), with the name each had that week (the ranking rows keep it; never an account id on the board)
// v1.10.89 낚시왕: each account's total paid by the harbour fisherman in [from, to) and when its last sale was (ties: the
// earlier one reached its total first). v1.10.291 (fish at the 백화점's 노점, not 물결): the fish's own worth in any sale
// (its `sold` rows whose id is fish_*), wherever sold
const fishWorth = (r) => (Array.isArray(r?.sold) ? r.sold : []).reduce((n, s) => n + (String(s?.itemId).startsWith('fish_') && !s.bought /* (1.10.340: a bought one not the 낚시왕's) */ ? (Number(s.qty) || 0) * (Number(s.price) || 0) : 0), 0);
function fishSaleTotals(records, fromIso, toIso) {
  const by = new Map();
  for (const r of records) {
    if (r?.kind !== 'island_sale' || !(r.at >= fromIso && r.at < toIso)) continue;
    const worth = fishWorth(r); if (!(worth > 0)) continue;
    const row = by.get(r.userId) || { userId: r.userId, total: 0, lastAt: r.at };
    row.total += worth; if (r.at > row.lastAt) row.lastAt = r.at; by.set(r.userId, row);
  }
  return [...by.values()];
}

// v1.10.90 잡초 게시판: each account's weeds pulled and handed in (town hall) in [from, to), with the last time each grew
function weedTotals(records, fromIso, toIso) {
  const pulls = new Map(); const submits = new Map();
  const add = (map, userId, n, at) => { const row = map.get(userId) || { userId, total: 0, lastAt: at }; row.total += n; if (at > row.lastAt) row.lastAt = at; map.set(userId, row); };
  for (const r of records) {
    if (!(r?.at >= fromIso && r.at < toIso)) continue;
    if (r.kind === 'island_weed') add(pulls, r.userId, 1, r.at);
    else if (r.kind === 'island_sale' && r.place === 'office') { const n = (r.sold || []).filter((x) => x.itemId === 'weed').reduce((t, x) => t + x.qty, 0); if (n) add(submits, r.userId, n, r.at); }
  }
  return { pulls: [...pulls.values()], submits: [...submits.values()] };
}

function titleWeekOf(key, r, at) {
  const [kind, week] = key.split(':'); if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(week || '')) return null;
  const nameOf = (id) => (r.ranking || []).find((row) => row.userId === id)?.name || '게스트';
  if (kind === 'climb_week') return { title: 'champion', week, at, holders: (r.champions || []).map((id) => ({ id, name: nameOf(id) })) };
  if (kind === 'fishking_week' || kind === 'weedking_week') { const h = r.holder ?? r.fishking; return { title: kind.replace('_week', ''), week, at, holders: h ? [{ id: h, name: nameOf(h) }] : [] }; }
  return { title: 'hoguking', week, at, holders: r.hoguking ? [{ id: r.hoguking, name: nameOf(r.hoguking) }] : [] };
}

class JsonPointStore {
  constructor(filePath, { initialGrant = INITIAL_GRANT } = {}) {
    this.filePath = filePath;
    this.initialGrant = initialGrant;
    this.data = { accounts: {}, ledger: [], keys: {}, settlements: {}, missions: {}, skins: { owned: {}, equipped: {} }, climb: { days: {}, weeks: {} }, donation: { weeks: {} }, plaza: { spots: {} }, nicknames: {}, island: { bags: {}, days: {} }, quests: {}, solo: {}, soloDaily: {}, dex: {}, herosurv: {} };
    this.queue = Promise.resolve();
    this.cache = new Map();
  }

  async init() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const data = JSON.parse(await fs.readFile(this.filePath, 'utf8'));
      if (!data || typeof data.accounts !== 'object' || !Array.isArray(data.ledger)) throw new Error('포인트 저장소 형식이 올바르지 않습니다.');
      this.data = { accounts: data.accounts, ledger: data.ledger, keys: data.keys || {}, settlements: data.settlements || {}, missions: data.missions || {}, skins: data.skins || { owned: {}, equipped: {} }, climb: data.climb || { days: {}, weeks: {} }, donation: data.donation || { weeks: {} }, plaza: data.plaza || { spots: {} }, nicknames: data.nicknames || {}, island: data.island || { bags: {}, days: {} }, quests: data.quests || {}, solo: data.solo || {}, soloDaily: data.soloDaily || {}, dex: data.dex || {}, herosurv: data.herosurv || {} };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error; // never silently reset balances
      await fs.writeFile(this.filePath, JSON.stringify(this.data), { flag: 'wx', mode: 0o600 });
    }
    for (const [id, account] of Object.entries(this.data.accounts)) this.cache.set(id, account.balance);
    await this.resetEconomy();
  }

  // v1.10.35: see ECONOMY_RESET
  async resetEconomy() {
    if (this.data.keys[ECONOMY_RESET]) return { applied: false };
    return this.#mutate((draft, at) => {
      let accounts = 0;
      for (const [userId, account] of Object.entries(draft.accounts)) {
        draft.ledger.push(ledgerRow({ userId, before: account.balance, delta: account.balance ? -account.balance : 0, reason: 'economy_reset', key: `${ECONOMY_RESET}:${userId}`, at }));
        draft.keys[`${ECONOMY_RESET}:${userId}`] = true;
        account.balance = 0; account.updatedAt = at; accounts += 1;
      }
      draft.keys[ECONOMY_RESET] = true;
      return { changed: true, value: { applied: true, accounts } };
    });
  }

  // One mutation at a time, persisted (temp file + rename) before it is visible in memory.
  #mutate(fn) {
    const run = this.queue.catch(() => {}).then(async () => {
      const draft = structuredClone(this.data);
      const result = fn(draft, new Date().toISOString());
      if (result?.changed === false) return result.value;
      const temp = `${this.filePath}.${process.pid}.tmp`;
      try {
        await fs.writeFile(temp, JSON.stringify(draft), { mode: 0o600 });
        await fs.rename(temp, this.filePath);
      } catch (error) {
        await fs.rm(temp, { force: true }).catch(() => {});
        throw error;
      }
      this.data = draft;
      for (const [id, account] of Object.entries(draft.accounts)) this.cache.set(id, account.balance);
      return result.value;
    });
    this.queue = run;
    return run;
  }

  #ensure(draft, userId, at) {
    if (draft.accounts[userId]) return false;
    draft.accounts[userId] = { balance: this.initialGrant, createdAt: at, updatedAt: at };
    const key = `initial:${userId}`;
    draft.keys[key] = true;
    if (this.initialGrant > 0) draft.ledger.push(ledgerRow({ userId, before: 0, delta: this.initialGrant, reason: 'initial_grant', key, at }));
    return true;
  }

  async ensureAccount(userId) {
    assertUser(userId);
    if (this.data.accounts[userId]) return { balance: this.data.accounts[userId].balance, created: false };
    return this.#mutate((draft, at) => {
      const created = this.#ensure(draft, userId, at);
      return { changed: created, value: { balance: draft.accounts[userId].balance, created } };
    });
  }

  async getAccount(userId, now = Date.now()) {
    const { balance } = await this.ensureAccount(userId);
    await this.queue.catch(() => {});
    const date = kstDate(now);
    return { balance: this.data.accounts[userId]?.balance ?? balance, attendance: { date, claimed: Boolean(this.data.keys[`attendance:${userId}:${date}`]) } };
  }

  // v1.10.86 주민세: the day of one account, once per day (its deposit's interest counted to that day first) -- 고지서: the
  // bills past their due day owed (체납), then the day's bill
  async taxCollect(userId, day) {
    assertUser(userId); const key = `tax:${userId}:${day}`;
    return this.#mutate((draft, at) => {
      this.#ensure(draft, userId, at); const a = draft.accounts[userId];
      if (draft.keys[key]) return { changed: false, value: { applied: false, debt: a.taxDebt || 0, bills: a.taxBills || [] } };
      accrueOn(draft, a, bankDay(a.depositDay, day));
      if (restingOn(a.visitDay, day)) { draft.keys[key] = 'rest'; return { value: { applied: false, rest: true, debt: a.taxDebt || 0, bills: a.taxBills || [] } }; } /* (454 휴식 보호) */
      const bills = a.taxBills || []; const overdue = bills.filter((b) => b.due < day).reduce((n, b) => n + b.amount, 0);
      const open = bills.filter((b) => b.due >= day); a.taxDebt = Math.min(TAX_DEBT_MAX, (a.taxDebt || 0) + overdue);
      const t = taxIssue(a.balance, a.deposit, a.taxDebt, open.reduce((n, b) => n + b.amount, 0));
      if (t.fromWallet) draft.ledger.push(ledgerRow({ userId, before: a.balance, delta: -t.fromWallet, reason: 'resident_tax', key, at }));
      a.balance -= t.fromWallet; a.deposit -= t.fromDeposit; depositTaxOn(draft, day, t.fromDeposit); taxIssuedOn(draft, day, t.tax); a.taxBills = t.bill > 0 ? [...open, { day, amount: t.bill, due: taxDueOf(day) }] : open; a.updatedAt = at; draft.keys[key] = true;
      return { value: { applied: true, ...t, overdue, balance: a.balance, deposit: a.deposit, debt: a.taxDebt, bills: a.taxBills } };
    });
  }
  // 고지서: my unpaid bills (oldest first) and what is owed
  async taxBills(userId) {
    assertUser(userId); await this.queue.catch(() => {}); const a = this.data.accounts[userId] || {};
    return { bills: [...(a.taxBills || [])], debt: a.taxDebt || 0 };
  }
  // 고지서 납부 at the 세금 창구: the bills asked (`days`; null: all of them) and the 체납 too (`debt`) -- the whole sum from the
  // wallet, then the deposit, or nothing ('insufficient'); once per request id
  async taxBillPay(userId, requestId, now = Date.now(), { days = null, debt = false } = {}) {
    assertUser(userId); const key = `taxbill:${userId}:${requestId}`; const today = kstDate(now);
    return this.#mutate((draft, at) => {
      this.#ensure(draft, userId, at); const a = draft.accounts[userId];
      accrueOn(draft, a, bankDay(a.depositDay, today));
      const bills = a.taxBills || []; const pick = bills.filter((b) => !days || days.includes(b.day));
      const owe = pick.reduce((n, b) => n + b.amount, 0) + (debt ? a.taxDebt || 0 : 0);
      const view = (extra) => ({ value: { ...extra, balance: a.balance, deposit: a.deposit, debt: a.taxDebt || 0, bills: a.taxBills || [] } });
      if (draft.keys[key]) return view({ applied: false, paid: 0 });
      if (!owe) return view({ applied: false, paid: 0, reason: 'none' });
      if (a.balance + (a.deposit || 0) < owe) return view({ applied: false, paid: 0, reason: 'insufficient' });
      const fromWallet = Math.min(a.balance, owe);
      if (fromWallet) draft.ledger.push(ledgerRow({ userId, before: a.balance, delta: -fromWallet, reason: 'tax_payment', key, at }));
      a.balance -= fromWallet; a.deposit -= owe - fromWallet; depositTaxOn(draft, kstDate(now), owe - fromWallet); a.taxBills = bills.filter((b) => !pick.includes(b)); if (debt) a.taxDebt = 0; a.updatedAt = at; draft.keys[key] = true;
      return view({ applied: true, paid: owe });
    });
  }
  async taxLastDay() { await this.queue.catch(() => {}); let last = null; for (const k of Object.keys(this.data.keys || {})) { const m = /^tax:.*:(\d{4}-\d{2}-\d{2})$/.exec(k); if (m && (!last || m[1] > last)) last = m[1]; } return last; }
  async pardonOldDebt(now = Date.now()) {
    const cutoff = pardonCutoff(now);
    return this.#mutate((draft) => {
      draft.island ||= { bags: {}, days: {} }; const world = (draft.island.world ||= {}); if (world[PARDON_454]) return { changed: false, value: { applied: false } };
      let accounts = 0; let forgiven = 0; const cleared = [];
      for (const [id, a] of Object.entries(draft.accounts)) {
        if (!(a.taxDebt > 0)) continue;
        /* ponytail: the JSON store keeps no day's tax amount -- any taxed day since counts as the whole cap (dev/test only; prod is Postgres) */
        const taxSince = Object.entries(draft.keys).some(([k, v]) => v !== 'rest' && k.startsWith(`tax:${id}:`) && k.slice(-10) >= PARDON_SINCE && k.slice(-10) <= cutoff) ? TAX_DEBT_MAX : 0; /* (a 454 rest day: no tax) */
        const off = pardonOf(a.taxDebt, taxSince); if (!off) continue;
        a.taxDebt -= off; accounts += 1; forgiven += off; if (!a.taxDebt) cleared.push(id);
      }
      world[PARDON_454] = { at: new Date().toISOString(), accounts, forgiven };
      return { value: { applied: true, accounts, forgiven, cleared } };
    });
  }
  async taxDebts() { await this.queue.catch(() => {}); return Object.fromEntries(Object.entries(this.data.accounts).filter(([, a]) => a.taxDebt > 0).map(([id, a]) => [id, a.taxDebt])); }
  // paying what is owed: from the wallet first, then the deposit, as much as there is; once per request id
  async taxPay(userId, requestId, now = Date.now()) {
    assertUser(userId); const key = `taxpay:${userId}:${requestId}`; const today = kstDate(now);
    return this.#mutate((draft, at) => {
      this.#ensure(draft, userId, at); const a = draft.accounts[userId];
      accrueOn(draft, a, bankDay(a.depositDay, today));
      const debt = a.taxDebt || 0;
      if (draft.keys[key] || !debt) return { value: { applied: false, paid: 0, balance: a.balance, deposit: a.deposit, debt } };
      const fromWallet = Math.min(a.balance, debt); const fromDeposit = Math.min(a.deposit, debt - fromWallet);
      if (!fromWallet && !fromDeposit) return { value: { applied: false, paid: 0, balance: a.balance, deposit: a.deposit, debt } };
      if (fromWallet) draft.ledger.push(ledgerRow({ userId, before: a.balance, delta: -fromWallet, reason: 'tax_payment', key, at }));
      a.balance -= fromWallet; a.deposit -= fromDeposit; depositTaxOn(draft, kstDate(now), fromDeposit); a.taxDebt = debt - fromWallet - fromDeposit; a.updatedAt = at; draft.keys[key] = true;
      return { value: { applied: true, paid: fromWallet + fromDeposit, balance: a.balance, deposit: a.deposit, debt: a.taxDebt } };
    });
  }
  // v1.10.85 예금: the wallet, the deposit (its interest brought up to today) and today's rate
  async bankView(userId, now = Date.now()) {
    assertUser(userId); const today = kstDate(now);
    return this.#mutate((draft, at) => {
      const created = this.#ensure(draft, userId, at); const a = draft.accounts[userId];
      const before = a.deposit || 0; const beforeDay = a.depositDay; const day = bankDay(a.depositDay, today); const deposit = accrueOn(draft, a, day);
      const changed = created || deposit !== before || beforeDay !== day;
      return { changed, value: { balance: a.balance, deposit } };
    });
  }
  // (1.10.454) the last day the account came in (null never since the rule)
  async visitDayOf(userId) { assertUser(userId); await this.queue.catch(() => {}); return this.data.accounts[userId]?.visitDay || null; }
  // the account came in today: its deposit first counted up to today on the old visit day, then the visit day moved
  async noteVisit(userId, now = Date.now()) {
    assertUser(userId); const today = kstDate(now);
    return this.#mutate((draft, at) => {
      this.#ensure(draft, userId, at); const a = draft.accounts[userId];
      if (a.visitDay === today) return { changed: false, value: today };
      accrueOn(draft, a, bankDay(a.depositDay, today));
      const was = a.visitDay || null; a.visitDay = today; return { value: was }; /* (454: the day before this visit) */
    });
  }
  // amount > 0 puts that much from the wallet in, < 0 takes it out; once per request id
  async bankMove(userId, amount, requestId, now = Date.now()) {
    assertUser(userId); const today = kstDate(now); const key = bankKey(userId, requestId);
    if (!Number.isSafeInteger(amount) || amount === 0) throw new RangeError('Invalid bank amount');
    return this.#mutate((draft, at) => {
      this.#ensure(draft, userId, at); const a = draft.accounts[userId];
      accrueOn(draft, a, bankDay(a.depositDay, today));
      if (draft.keys[key]) return { value: { applied: false, balance: a.balance, deposit: a.deposit } };
      const refused = bankRefused(amount, a.balance, a.deposit);
      if (refused) return { value: { applied: false, reason: refused, balance: a.balance, deposit: a.deposit } };
      draft.ledger.push(ledgerRow({ userId, before: a.balance, delta: -amount, reason: amount > 0 ? 'bank_deposit' : 'bank_withdraw', key, at }));
      a.balance -= amount; a.deposit += amount; a.updatedAt = at; draft.keys[key] = true;
      return { value: { applied: true, balance: a.balance, deposit: a.deposit } };
    });
  }

  // (창 2단계 출석 도장 카드) the days of a month (YYYY-MM, Seoul) attended: their day numbers
  async attendanceDays(userId, month) {
    assertUser(userId); await this.queue.catch(() => {});
    const prefix = `attendance:${userId}:${month}-`;
    return Object.keys(this.data.keys).filter((k) => k.startsWith(prefix)).map((k) => Number(k.slice(prefix.length))).filter(Number.isInteger).sort((a, b) => a - b);
  }
  // (경제 점검 ⑥-E) the 관리자 「경제」 card's numbers
  async economyStats(days = 14, now = Date.now()) {
    await this.queue.catch(() => {});
    const since = now - days * 86400000; const flows = {};
    for (const r of this.data.ledger) {
      const t = typeof r.at === 'number' ? r.at : Date.parse(r.at); if (!(t >= since)) continue;
      const f = (flows[`${kstDate(t)}|${r.reason}`] ||= { day: kstDate(t), reason: r.reason, in: 0, out: 0 }); if (r.delta > 0) f.in += r.delta; else f.out -= r.delta;
    }
    // (v1.10.321) the accounts whose points moved in the last 7 days; the tax still owed: open bills, debt
    const week = now - 7 * 86400000; const active7 = new Set(this.data.ledger.filter((r) => (typeof r.at === 'number' ? r.at : Date.parse(r.at)) >= week).map((r) => r.userId)).size;
    const acc = Object.values(this.data.accounts); const tax = { bills: acc.reduce((n, a) => n + (a.taxBills || []).reduce((m, b) => m + (b.amount || 0), 0), 0), debt: acc.reduce((n, a) => n + (a.taxDebt > 0 ? a.taxDebt : 0), 0) };
    const fromDay = kstDate(since); const interestPaid = Object.fromEntries(Object.entries(this.data.interestPaid || {}).filter(([d]) => d >= fromDay)); /* (1.10.330) */ const depositTax = Object.fromEntries(Object.entries(this.data.depositTax || {}).filter(([d]) => d >= fromDay)); /* (improve 6) */ const taxIssued = Object.fromEntries(Object.entries(this.data.taxIssued || {}).filter(([d]) => d >= fromDay)); /* (3-2) */
    return economyStatsView(Object.entries(this.data.accounts).map(([userId, a]) => ({ userId, balance: a.balance || 0, deposit: a.deposit || 0 })), Object.values(flows), { active7, tax, interestPaid, depositTax, taxIssued });
  }
  // (293 관리자 계정 탭) every account's points, wallet and deposit together -- { userId: points }
  async holdings() { await this.queue.catch(() => {}); return Object.fromEntries(Object.entries(this.data.accounts).map(([userId, a]) => [userId, (a.balance || 0) + (a.deposit || 0)])); }
  // (경제 점검 ⑥-C) every day attended, 'YYYY-MM-DD' -- the streak's
  async attendanceDates(userId) {
    assertUser(userId); await this.queue.catch(() => {});
    return attendanceDatesOf(Object.keys(this.data.keys), userId);
  }

  async claimAttendance(userId, now = Date.now()) {
    assertUser(userId);
    const date = kstDate(now);
    const key = `attendance:${userId}:${date}`;
    return this.#mutate((draft, at) => {
      const created = this.#ensure(draft, userId, at);
      if (draft.keys[key]) return { changed: created, value: { granted: false, balance: draft.accounts[userId].balance, date } };
      const account = draft.accounts[userId];
      const streak = attendanceStreak(new Set([...attendanceDatesOf(Object.keys(draft.keys), userId), date]), date); const amount = attendanceAmount(streak);
      draft.ledger.push(ledgerRow({ userId, before: account.balance, delta: amount, reason: 'daily_attendance', key, at }));
      account.balance += amount;
      account.updatedAt = at;
      draft.keys[key] = true;
      return { value: { granted: true, amount, streak, balance: account.balance, date } };
    });
  }

  async settle(raw) {
    const plan = validateSettlement(raw);
    return this.#mutate((draft, at) => {
      if (draft.settlements[plan.settlementId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.settlementId] } };
      for (const item of plan.transfers) { this.#ensure(draft, item.from, at); this.#ensure(draft, item.to, at); }
      const ids = [...new Set(plan.transfers.flatMap(item => [item.from, item.to]))];
      const balances = Object.fromEntries(ids.map(id => [id, draft.accounts[id].balance]));
      const results = capTransfers(plan.transfers, balances).map(item => ({ ...item, credited: creditAfterBurn(item.paid, plan.burnPercent) }))
        .map(item => ({ ...item, burned: item.paid - item.credited }));
      for (const item of results) {
        if (!item.paid) continue;
        for (const [userId, delta, reason] of [[item.from, -item.paid, 'game_loss'], [item.to, item.credited, 'game_win']]) {
          if (!delta) continue;
          const account = draft.accounts[userId];
          draft.ledger.push(ledgerRow({ userId, before: account.balance, delta, reason, matchId: plan.matchId, gameType: plan.gameType, settlementId: plan.settlementId, at }));
          account.balance += delta;
          account.updatedAt = at;
        }
      }
      const record = { settlementId: plan.settlementId, matchId: plan.matchId, gameType: plan.gameType, at, transfers: results, summary: plan.summary,
        burnPercent: plan.burnPercent, burned: results.reduce((sum, item) => sum + item.burned, 0),
        balancesBefore: balances, balances: Object.fromEntries(ids.map(id => [id, draft.accounts[id].balance])) };
      draft.settlements[plan.settlementId] = record;
      return { value: { applied: true, ...record } };
    });
  }

  // One game's entry fee from every seated player at once, or from nobody: if anyone is short the
  // whole charge is refused (nothing is written) and the short accounts are reported.
  async chargeEntry(raw) {
    const plan = validateEntry(raw);
    return this.#mutate((draft, at) => {
      if (draft.settlements[plan.entryId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.entryId] } };
      for (const id of plan.participants) this.#ensure(draft, id, at);
      const balances = Object.fromEntries(plan.participants.map(id => [id, draft.accounts[id].balance]));
      const insufficient = plan.participants.filter(id => balances[id] < plan.fee);
      if (insufficient.length) return { changed: false, value: { applied: false, insufficient } };
      for (const id of plan.participants) {
        const account = draft.accounts[id];
        draft.ledger.push(ledgerRow({ userId: id, before: account.balance, delta: -plan.fee, reason: 'game_entry', matchId: plan.matchId, gameType: plan.gameType, settlementId: plan.entryId, at }));
        account.balance -= plan.fee;
        account.updatedAt = at;
      }
      const record = { kind: 'entry', settlementId: plan.entryId, matchId: plan.matchId, gameType: plan.gameType, at, fee: plan.fee,
        participants: plan.participants, pool: plan.fee * plan.participants.length, closed: null, summary: { kind: 'entry', fee: plan.fee },
        balancesBefore: balances, balances: Object.fromEntries(plan.participants.map(id => [id, draft.accounts[id].balance])) };
      draft.settlements[plan.entryId] = record;
      return { value: { applied: true, ...record } };
    });
  }

  // Pays a finished game's pool to its winners (or burns it). Exactly once per entry, and never
  // after the same entry was refunded.
  async settleEntry({ resultId, entryId, winners = [], burnPercent = ENTRY_BURN_PERCENT }) {
    validId(resultId, 'game-result:'); validId(entryId, 'game-entry:');
    const winnerIds = [...new Set(winners)].filter(validUserId);
    return this.#mutate((draft, at) => {
      if (draft.settlements[resultId]) return { changed: false, value: { applied: false, ...draft.settlements[resultId] } };
      const entry = draft.settlements[entryId];
      if (entry?.kind !== 'entry' || entry.closed) return { changed: false, value: { applied: false, closed: entry?.closed || null } };
      const split = entryPayout(entry, winnerIds, burnPercent);
      for (const id of split.winners) {
        if (!split.each) break;
        const account = draft.accounts[id];
        draft.ledger.push(ledgerRow({ userId: id, before: account.balance, delta: split.each, reason: 'game_reward', matchId: entry.matchId, gameType: entry.gameType, settlementId: resultId, at }));
        account.balance += split.each;
        account.updatedAt = at;
      }
      entry.closed = resultId;
      const record = { kind: 'result', settlementId: resultId, entryId, matchId: entry.matchId, gameType: entry.gameType, at, pool: entry.pool,
        burnPercent, ...split, summary: { kind: 'result', pool: entry.pool, each: split.each, burned: split.burned },
        balances: Object.fromEntries(split.winners.map(id => [id, draft.accounts[id].balance])) };
      draft.settlements[resultId] = record;
      return { value: { applied: true, ...record } };
    });
  }

  // A game the system could not finish: every paid entry fee goes back, once, unless it was paid out.
  async refundEntry({ refundId, entryId, reason = 'system' }) {
    validId(refundId, 'game-refund:'); validId(entryId, 'game-entry:');
    return this.#mutate((draft, at) => {
      if (draft.settlements[refundId]) return { changed: false, value: { applied: false, ...draft.settlements[refundId] } };
      const entry = draft.settlements[entryId];
      if (entry?.kind !== 'entry' || entry.closed) return { changed: false, value: { applied: false, closed: entry?.closed || null } };
      for (const id of entry.participants) {
        const account = draft.accounts[id];
        draft.ledger.push(ledgerRow({ userId: id, before: account.balance, delta: entry.fee, reason: 'game_refund', matchId: entry.matchId, gameType: entry.gameType, settlementId: refundId, at }));
        account.balance += entry.fee;
        account.updatedAt = at;
      }
      entry.closed = refundId;
      const record = { kind: 'refund', settlementId: refundId, entryId, matchId: entry.matchId, gameType: entry.gameType, at, fee: entry.fee,
        participants: entry.participants, summary: { kind: 'refund', reason: String(reason).slice(0, 40) } };
      draft.settlements[refundId] = record;
      return { value: { applied: true, ...record } };
    });
  }

  // Test-only helper (server exposes it under NODE_ENV=test): spend down to `balance`.
  async testSpendTo(userId, balance) {
    assertUser(userId);
    return this.#mutate((draft, at) => {
      this.#ensure(draft, userId, at);
      const account = draft.accounts[userId];
      const target = Math.max(0, Math.min(account.balance, Math.floor(Number(balance) || 0)));
      draft.ledger.push(ledgerRow({ userId, before: account.balance, delta: target - account.balance, reason: 'test_spend', at }));
      account.balance = target;
      return { value: { balance: target } };
    });
  }

  async openEntries() {
    await this.queue.catch(() => {});
    return Object.values(this.data.settlements).filter(item => item.kind === 'entry' && !item.closed).map(item => item.settlementId);
  }

  // Operator grant: whole amount, no burn, recorded with its reason; once per grant id.
  async adminGrant(raw) {
    const plan = validateGrant(raw);
    return this.#mutate((draft, at) => {
      if (draft.settlements[plan.grantId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.grantId] } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      const before = account.balance;
      draft.ledger.push(ledgerRow({ userId: plan.userId, before, delta: plan.amount, reason: 'admin_grant', settlementId: plan.grantId, key: plan.grantId, at }));
      account.balance += plan.amount;
      account.updatedAt = at;
      const record = { kind: 'admin_grant', settlementId: plan.grantId, gameType: 'admin', at, userId: plan.userId, amount: plan.amount,
        balanceBefore: before, balanceAfter: account.balance, summary: { kind: 'admin_grant', category: plan.category, memo: plan.memo } };
      draft.settlements[plan.grantId] = record;
      return { value: { applied: true, ...record } };
    });
  }

  // Event reward: the whole amount, no burn, once per account and event id. The claim record, the ledger
  // row and the balance change are written together (one persisted mutation), never one without the others.
  async claimEvent(raw) {
    const plan = validateEventClaim(raw);
    return this.#mutate((draft, at) => {
      if (draft.settlements[plan.claimId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.claimId] } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      const before = account.balance;
      draft.ledger.push(ledgerRow({ userId: plan.userId, before, delta: plan.amount, reason: 'event_reward', settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance += plan.amount;
      account.updatedAt = at;
      const record = { kind: 'event_reward', settlementId: plan.claimId, gameType: 'event', at, userId: plan.userId, eventId: plan.eventId, amount: plan.amount,
        balanceBefore: before, balanceAfter: account.balance, summary: { kind: 'event_reward', eventId: plan.eventId, title: plan.title } };
      draft.settlements[plan.claimId] = record;
      return { value: { applied: true, ...record } };
    });
  }

  // Which of these events this account has already claimed (read-only).
  async claimedEvents(userId, eventIds) {
    assertUser(userId);
    await this.queue.catch(() => {});
    return eventIds.filter(id => this.data.settlements[eventClaimId(id, userId)]);
  }

  // v1.7.16 daily missions. The day document (three missions, counters, what is done) is created on first
  // touch and kept for a week; progress and payouts are written together in one persisted mutation.
  async missions(userId, now = Date.now()) {
    assertUser(userId);
    const date = kstDate(now);
    const week = weekStart(date);
    const key = `${userId}|${date}`;
    const weekKey = `${userId}|w:${week}`;
    await this.queue.catch(() => {});
    if (!this.data.missions[key] || !this.data.missions[weekKey] || this.data.missions[key].ids.some(id => RETIRED.has(id) && !this.data.missions[key].done[id])) {
      await this.#mutate((draft) => {
        draft.missions ||= {};
        const oldest = kstDate(now - MISSION_KEEP_MS);
        for (const old of Object.keys(draft.missions)) if (old.startsWith(`${userId}|`) && missionDayOf(old.split('|')[1]) < oldest) delete draft.missions[old];
        draft.missions[key] ||= newDay(userId, date);
        migrateRetired(draft.missions[key]);
        draft.missions[weekKey] ||= newWeek(week);
        return { value: null };
      });
    }
    return { ...dayView(this.data.missions[key]), weekly: weekView(this.data.missions[weekKey]) };
  }

  async recordMissionMatch(raw, now = Date.now()) {
    const input = validateMissionInput(raw);
    const date = kstDate(now);
    return this.#mutate((draft, at) => {
      draft.missions ||= {};
      const week = weekStart(date);
      const doc = (draft.missions[`${input.userId}|${date}`] ||= newDay(input.userId, date));
      migrateRetired(doc);
      const weekDoc = (draft.missions[`${input.userId}|w:${week}`] ||= newWeek(week));
      const plan = applyMissionMatch(doc, input, at);
      const weekPlan = plan.capped ? { changed: false, rewards: [] } : applyWeekMatch(weekDoc, input, at); // (G-포인트: a capped friendly game)
      if (!plan.changed && !weekPlan.changed) return { changed: false, value: { applied: false, rewards: [], progress: [], view: dayView(doc), weekly: weekView(weekDoc) } };
      this.#ensure(draft, input.userId, at);
      const account = draft.accounts[input.userId];
      const paid = [];
      for (const reward of [...plan.rewards, ...weekPlan.rewards]) {
        const claimId = rewardKey(reward, date, input.userId);
        if (draft.settlements[claimId]) continue; // never pay the same mission/day twice
        const before = account.balance;
        draft.ledger.push(ledgerRow({ userId: input.userId, before, delta: reward.amount, reason: reward.reason, settlementId: claimId, key: claimId, at }));
        account.balance += reward.amount;
        account.updatedAt = at;
        draft.settlements[claimId] = missionSettlement({ claimId, reward, userId: input.userId, before, after: account.balance, at });
        paid.push(reward);
      }
      return { value: { applied: true, rewards: paid, progress: plan.progress, balance: account.balance, view: dayView(doc), weekly: weekView(weekDoc) } };
    });
  }

  // Test-only (NODE_ENV=test): set this week's counters (to reach a weekly target without playing 20 games).
  async testSetWeekly(userId, counters, now = Date.now()) {
    assertUser(userId);
    const week = weekStart(kstDate(now));
    return this.#mutate((draft) => {
      draft.missions ||= {};
      const doc = (draft.missions[`${userId}|w:${week}`] ||= newWeek(week));
      doc.counters = { played: Number(counters.played) || 0, wins: Number(counters.wins) || 0, games: (Array.isArray(counters.games) ? counters.games : []).filter(g => /^[a-z0-9]+$/.test(g)) };
      return { value: weekView(doc) };
    });
  }

  // Test-only (NODE_ENV=test): deal a chosen set of missions for today.
  async testSetMissions(userId, ids, now = Date.now()) {
    assertUser(userId);
    if (!ids.every(id => missionById(id))) throw new RangeError('Unknown mission');
    const date = kstDate(now);
    return this.#mutate((draft) => {
      draft.missions ||= {};
      const doc = (draft.missions[`${userId}|${date}`] ||= newDay(userId, date));
      doc.ids = ids;
      return { value: dayView(doc) };
    });
  }

  // v1.7.17 achievements: pay each not-yet-paid achievement once, all in one persisted mutation.
  async grantAchievements(userId, raw) {
    const plans = validateAchievementGrant(userId, raw);
    return this.#mutate((draft, at) => {
      const fresh = plans.filter(plan => !draft.settlements[plan.claimId]);
      if (!fresh.length) return { changed: false, value: { granted: [], balance: draft.accounts[userId]?.balance ?? null } };
      this.#ensure(draft, userId, at);
      const account = draft.accounts[userId];
      for (const plan of fresh) {
        const before = account.balance;
        draft.ledger.push(ledgerRow({ userId, before, delta: plan.amount, reason: 'achievement', settlementId: plan.claimId, key: plan.claimId, at }));
        account.balance += plan.amount;
        draft.settlements[plan.claimId] = achievementSettlement({ plan, userId, before, after: account.balance, at });
      }
      account.updatedAt = at;
      return { value: { granted: fresh.map(({ id, title, amount }) => ({ id, title, amount })), balance: account.balance } };
    });
  }

  // v1.7.30 skins (see the notes above validateSkinPurchase). One persisted mutation per purchase: the balance,
  // the ledger row, the settlement record and the ownership are written together or not at all.
  async skinState(userId) {
    assertUser(userId);
    await this.queue.catch(() => {});
    return { owned: Object.keys(this.data.skins.owned[userId] || {}), equipped: structuredClone(this.data.skins.equipped[userId] || {}) };
  }

  async buySkin(raw) {
    const plan = validateSkinPurchase(raw);
    return this.#mutate((draft, at) => {
      draft.skins ||= { owned: {}, equipped: {} };
      const owned = (draft.skins.owned[plan.userId] ||= {});
      if (owned[plan.skinId]) return { changed: false, value: { applied: false, reason: 'owned', balance: draft.accounts[plan.userId]?.balance ?? null } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      if (account.balance < plan.price) return { changed: false, value: { applied: false, reason: 'insufficient', balance: account.balance, price: plan.price } };
      const before = account.balance;
      draft.ledger.push(ledgerRow({ userId: plan.userId, before, delta: -plan.price, reason: 'skin_purchase', settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance -= plan.price;
      account.updatedAt = at;
      owned[plan.skinId] = { at, price: plan.price };
      draft.settlements[plan.claimId] = { kind: 'skin_purchase', settlementId: plan.claimId, gameType: 'skin', at, userId: plan.userId, amount: plan.price,
        balanceBefore: before, balanceAfter: account.balance, summary: { kind: 'skin_purchase', skinId: plan.skinId, title: plan.title } };
      return { value: { applied: true, balance: account.balance } };
    });
  }

  // 3-1 스킨 선물 -> { applied, balance } or { applied: false, reason: 'owned' | 'insufficient' }
  async giftSkin(raw) {
    const plan = validateSkinGift(raw);
    return this.#mutate((draft, at) => {
      draft.skins ||= { owned: {}, equipped: {} };
      const theirs = (draft.skins.owned[plan.to] ||= {});
      if (theirs[plan.skinId]) return { changed: false, value: { applied: false, reason: 'owned', balance: draft.accounts[plan.userId]?.balance ?? null } };
      this.#ensure(draft, plan.userId, at); this.#ensure(draft, plan.to, at);
      const account = draft.accounts[plan.userId];
      if (account.balance < plan.price) return { changed: false, value: { applied: false, reason: 'insufficient', balance: account.balance, price: plan.price } };
      const before = account.balance;
      draft.ledger.push(ledgerRow({ userId: plan.userId, before, delta: -plan.price, reason: 'skin_gift', settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance -= plan.price; account.updatedAt = at;
      theirs[plan.skinId] = { at, price: plan.price, from: plan.userId };
      draft.settlements[plan.claimId] = { kind: 'skin_gift', settlementId: plan.claimId, gameType: 'skin', at, userId: plan.userId, to: plan.to, amount: plan.price,
        balanceBefore: before, balanceAfter: account.balance, summary: { kind: 'skin_gift', skinId: plan.skinId, title: plan.title } };
      return { value: { applied: true, balance: account.balance } };
    });
  }

  // skinId null takes the slot's skin off. Only a skin the account owns can be equipped.
  // v1.10.3: { ok, gender, chosen } -- `chosen` is false when the account had already chosen (that choice stays).
  async setAvatarGender(raw) {
    const plan = validateGender(raw);
    return this.#mutate((draft) => {
      draft.skins ||= { owned: {}, equipped: {} };
      const slots = ((draft.skins.equipped[plan.userId] ||= {}).avatar ||= {});
      if (slots.gender) return { changed: false, value: { ok: true, gender: slots.gender, chosen: false, equipped: structuredClone(draft.skins.equipped[plan.userId]) } };
      slots.gender = plan.gender;
      return { value: { ok: true, gender: plan.gender, chosen: true, equipped: structuredClone(draft.skins.equipped[plan.userId]) } };
    });
  }

  // v1.10.90 IP 스킨 정리: each owner of these skins gets back what they paid (ledger `ip_skin_refund`, once per skin and
  // owner), the skins leave the bag and any slot. Run again, it finds nothing and pays nothing.
  // v1.10.91 변신 따로 판매 A안 (사용자 2026-10-18): whoever owns every part of a set gets its transformation (free, once);
  // whoever wears the whole set now keeps being transformed (the transformation chosen). sets: [{ tf, items: {slot: id} }]
  async grantTransformations(sets) {
    return this.#mutate((draft, at) => {
      draft.skins ||= { owned: {}, equipped: {} }; const granted = [];
      for (const [userId, owned] of Object.entries(draft.skins.owned)) for (const s of sets) {
        if (owned[s.tf] || !Object.values(s.items).every((id) => owned[id])) continue;
        owned[s.tf] = { at, price: 0, granted: true }; granted.push({ userId, tf: s.tf });
        const avatar = draft.skins.equipped[userId]?.avatar;
        if (avatar && !avatar.transform && Object.entries(s.items).every(([slot, id]) => avatar[slot] === id)) avatar.transform = s.tf;
      }
      return { changed: granted.length > 0, value: { granted } };
    });
  }

  async refundSkins(skinIds, reason = 'ip_skin_refund') { // (변신 옷 정리 2026-10-21: `outfit_retire_refund`)
    const ids = new Set(skinIds);
    return this.#mutate((draft, at) => {
      draft.skins ||= { owned: {}, equipped: {} }; const refunded = [];
      for (const [userId, owned] of Object.entries(draft.skins.owned)) for (const [skinId, rec] of Object.entries(owned)) {
        if (!ids.has(skinId)) continue;
        const key = `${reason}:${skinId}:${userId}`; const price = Math.max(0, Number(rec?.price) || 0);
        if (!draft.keys[key]) {
          this.#ensure(draft, userId, at); const account = draft.accounts[userId];
          if (price) { draft.ledger.push(ledgerRow({ userId, before: account.balance, delta: price, reason, key, at })); account.balance += price; account.updatedAt = at; }
          draft.keys[key] = true; refunded.push({ userId, skinId, price });
        }
        delete owned[skinId];
      }
      for (const games of Object.values(draft.skins.equipped)) for (const slots of Object.values(games)) for (const [slot, id] of Object.entries(slots)) if (ids.has(id)) delete slots[slot];
      return { value: { refunded } };
    });
  }

  // (334 A 점검용 변신 옷) the admin's device check: outfits owned free -- no points, no ledger; returns the ones newly owned
  async grantFreeSkins(userId, skinIds) {
    assertUser(userId);
    return this.#mutate((draft, at) => {
      draft.skins ||= { owned: {}, equipped: {} }; const owned = (draft.skins.owned[userId] ||= {}); const added = [];
      for (const id of skinIds) if (!owned[id]) { owned[id] = { at, price: 0 }; added.push(id); }
      return added.length ? { value: added } : { changed: false, value: added };
    });
  }
  // ... and taken back: those outfits off the account (worn ones too)
  async removeSkins(userId, skinIds) {
    assertUser(userId); const ids = new Set(skinIds);
    return this.#mutate((draft) => {
      const owned = draft.skins?.owned[userId]; if (!owned) return { changed: false, value: true };
      for (const id of [...ids]) { if (owned[id] && !owned[id].price) delete owned[id]; else ids.delete(id); } /* (Codex 521~530 A1: only those given free -- one bought meanwhile stays) */
      for (const slots of Object.values(draft.skins.equipped[userId] || {})) for (const [slot, id] of Object.entries(slots)) if (ids.has(id)) delete slots[slot];
      return { value: true };
    });
  }

  async equipSkin(raw) {
    const plan = validateSkinEquip(raw);
    return this.#mutate((draft) => {
      draft.skins ||= { owned: {}, equipped: {} };
      if (plan.skinId && !plan.free && !draft.skins.owned[plan.userId]?.[plan.skinId]) return { changed: false, value: { ok: false, reason: 'not-owned' } };
      const slots = ((draft.skins.equipped[plan.userId] ||= {})[plan.game] ||= {});
      if (plan.skinId) slots[plan.slot] = plan.skinId; else delete slots[plan.slot];
      return { value: { ok: true, equipped: structuredClone(draft.skins.equipped[plan.userId]) } };
    });
  }

  async setAvatarTransformation(raw) {
    const plan = validateTransformation(raw);
    return this.#mutate((draft) => {
      const equipped = draft.skins?.equipped[plan.userId] || {};
      const owned = new Set(Object.keys(draft.skins?.owned[plan.userId] || {}));
      const reason = transformationRefusal(plan, owned, equipped.avatar);
      if (reason) return { changed: false, value: { ok: false, reason } };
      if (equipped.avatar[plan.slot] === plan.mode) return { changed: false, value: { ok: true, equipped: structuredClone(equipped) } };
      equipped.avatar[plan.slot] = plan.mode;
      return { value: { ok: true, equipped: structuredClone(equipped) } };
    });
  }

  async grantedAchievements(userId, ids) {
    assertUser(userId);
    await this.queue.catch(() => {});
    return ids.filter(id => this.data.settlements[achievementClaimId(id, userId)]);
  }

  cachedBalance(userId) { return this.cache.has(userId) ? this.cache.get(userId) : null; }

  // v1.9.4 상시 등반 도전 (JSON): today's best and what it has paid, this week's best.
  async climbStatus(userId, now) {
    assertUser(userId);
    await this.queue.catch(() => {});
    const date = kstDate(now); const week = climbWeekOf(now);
    const day = this.data.climb?.days?.[`${userId}|${date}`] || { best: 0, paid: 0 };
    return { date, week, today: { best: day.best, paid: day.paid }, weekBest: this.data.climb?.weeks?.[`${week}|${userId}`]?.best || 0 };
  }

  // Record one finished climb: raise today's best (paying only the difference of the day's total) and this week's best.
  // `now` is the one time captured for this finish; the same climb id is never recorded twice.
  async recordClimb(raw, now) {
    const plan = validateClimbRecord(raw);
    const date = kstDate(now); const week = climbWeekOf(now);
    const endKey = `climb_end:${plan.climbId}`;
    return this.#mutate((draft, at) => {
      draft.climb ||= { days: {}, weeks: {} };
      if (draft.settlements[endKey]) return { changed: false, value: { applied: false, ...draft.settlements[endKey] } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      const day = (draft.climb.days[`${plan.userId}|${date}`] ||= { best: 0, paid: 0 });
      let delta = 0;
      if (plan.altitude > day.best) {
        const total = dailyClimbReward(plan.altitude);
        const key = `climb_daily:${plan.userId}:${date}:${total}`;
        if (total > day.paid && !draft.keys[key]) {
          delta = total - day.paid;
          draft.ledger.push(ledgerRow({ userId: plan.userId, before: account.balance, delta, reason: 'climb_daily', gameType: 'climb', settlementId: endKey, key, at }));
          account.balance += delta; account.updatedAt = at; draft.keys[key] = true;
        }
        day.best = plan.altitude; day.paid = Math.max(day.paid, total);
      }
      const weekRow = (draft.climb.weeks[`${week}|${plan.userId}`] ||= { userId: plan.userId, best: 0, name: plan.name, at });
      if (plan.altitude > weekRow.best) Object.assign(weekRow, { best: plan.altitude, name: plan.name || weekRow.name, at });
      const outcome = climbOutcome({ plan, date, week, day, weekBest: weekRow.best, delta, balance: account.balance, at });
      draft.settlements[endKey] = outcome;
      return { value: { applied: true, ...outcome } };
    });
  }

  // Everyone's best of a week (name as of their best), for the ranking.
  async climbWeekRows(week) {
    await this.queue.catch(() => {});
    return Object.entries(this.data.climb?.weeks || {}).filter(([key]) => key.startsWith(`${week}|`)).map(([, row]) => ({ ...row }));
  }

  // v1.9.5: weeks that ended and still wait for their ranking prizes.
  async climbUnsettledWeeks(currentWeek) {
    await this.queue.catch(() => {});
    const weeks = new Set(Object.keys(this.data.climb?.weeks || {}).map((key) => key.split('|')[0]));
    return [...weeks].filter((week) => week < currentWeek && !this.data.settlements[`climb_week:${week}`]).sort();
  }

  // Close a week once: pay each ranked player once (ledger key per week and account) and remember the champions.
  async settleClimbWeek(week) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(week))) throw new RangeError('Invalid week');
    const weekKey = `climb_week:${week}`;
    return this.#mutate((draft, at) => {
      if (draft.settlements[weekKey]) return { changed: false, value: { applied: false, ...draft.settlements[weekKey] } };
      const rows = Object.entries(draft.climb?.weeks || {}).filter(([key]) => key.startsWith(`${week}|`)).map(([, row]) => ({ ...row }));
      const plan = climbWeekPlan(week, rows);
      for (const payout of plan.payouts) {
        const key = `climb_rank:${week}:${payout.userId}`;
        if (draft.keys[key]) continue;
        this.#ensure(draft, payout.userId, at);
        const account = draft.accounts[payout.userId]; const before = account.balance;
        draft.ledger.push(ledgerRow({ userId: payout.userId, before, delta: payout.amount, reason: 'climb_weekly_rank', gameType: 'climb', settlementId: key, key, at }));
        account.balance += payout.amount; account.updatedAt = at; draft.keys[key] = true;
        draft.settlements[key] = climbRankSettlement({ week, payout, before, after: account.balance, at });
      }
      draft.settlements[weekKey] = { kind: 'climb_week', settlementId: weekKey, gameType: 'climb', at, ...plan };
      return { value: { applied: true, ...draft.settlements[weekKey] } };
    });
  }

  // Test-only (NODE_ENV=test): open a settled week again so a retried test can settle it with its own records. The
  // per-account payout keys stay, so nobody is paid twice.
  async testReopenClimbWeek(week) {
    return this.#mutate((draft) => { delete draft.settlements[`climb_week:${week}`]; return { value: true }; });
  }

  // v1.10.5 기부 (JSON): burn the points once per request and add them to this week's total.
  async donate(raw, now) {
    const plan = validateDonation(raw);
    const week = climbWeekOf(now);
    return this.#mutate((draft, at) => {
      draft.donation ||= { weeks: {} };
      const prior = askedIn(draft.settlements, plan); if (prior) return { changed: false, value: plan.same(prior) ? { applied: false, ...prior } : USED };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      if (account.balance < plan.amount) return { changed: false, value: { applied: false, reason: 'insufficient', balance: account.balance } };
      draft.ledger.push(ledgerRow({ userId: plan.userId, before: account.balance, delta: -plan.amount, reason: 'donation', settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance -= plan.amount; account.updatedAt = at;
      const row = (draft.donation.weeks[`${week}|${plan.userId}`] ||= { userId: plan.userId, total: 0, name: plan.name, at });
      Object.assign(row, { total: row.total + plan.amount, name: plan.name || row.name, at });
      const record = { kind: 'donation', settlementId: plan.claimId, gameType: 'donation', at, userId: plan.userId, amount: plan.amount, week, total: row.total,
        balanceBefore: account.balance + plan.amount, balanceAfter: account.balance, summary: { kind: 'donation', title: `${week} 주` } };
      draft.settlements[plan.claimId] = record;
      return { value: { applied: true, ...record, balance: account.balance } };
    });
  }

  // v1.10.30 성형외과·염색사 (JSON): { applied, balance, equipped } or { applied: false, reason: 'insufficient' }.
  async chargeLook(raw) {
    const plan = validateLook(raw);
    return this.#mutate((draft, at) => {
      const prior = askedIn(draft.settlements, plan); if (prior) return { changed: false, value: plan.same(prior) ? { applied: false, ...prior } : USED };
      draft.skins ||= { owned: {}, equipped: {} };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      if (account.balance < plan.price) return { changed: false, value: { applied: false, reason: 'insufficient', balance: account.balance } };
      const before = account.balance;
      if (plan.price > 0) draft.ledger.push(ledgerRow({ userId: plan.userId, before, delta: -plan.price, reason: plan.kind, settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance -= plan.price; account.updatedAt = at;
      const slots = ((draft.skins.equipped[plan.userId] ||= {}).avatar ||= {});
      if (plan.value) slots[plan.slot] = plan.value; else delete slots[plan.slot];
      const record = { kind: 'look', look: plan.kind, settlementId: plan.claimId, gameType: plan.kind, at, userId: plan.userId, slot: plan.slot, value: plan.value,
        balanceBefore: before, balanceAfter: account.balance, summary: { kind: 'look', title: plan.title } };
      draft.settlements[plan.claimId] = record;
      return { value: { applied: true, ...record, balance: account.balance, equipped: structuredClone(draft.skins.equipped[plan.userId]) } };
    });
  }

  // v1.10.283 (Codex 271~280 #1·#2): whether a claim was applied -- a forgotten bet's refund asks before giving back
  async hasClaim(claimId) { return Boolean(this.data.settlements[String(claimId)]); }
  async hasKey(key) { return Boolean(this.data.keys[String(key)]); } /* (a paid order's key: the same order again told PAID before anything else) */

  // 묶음 2 가구점 (JSON): { applied, balance } once per claim, or { applied: false, reason: 'insufficient' }
  async charge(raw) {
    const plan = validateCharge(raw);
    return this.#mutate((draft, at) => {
      if (draft.settlements[plan.claimId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.claimId] } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId]; const delta = plan.credit ? plan.price : -plan.price; /* (v1.10.278: a credit -- a bet's payout -- adds) */
      if (!plan.credit && account.balance < plan.price) return { changed: false, value: { applied: false, reason: 'insufficient', balance: account.balance } };
      const before = account.balance;
      if (plan.price > 0) draft.ledger.push(ledgerRow({ userId: plan.userId, before, delta, reason: plan.kind, settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance += delta; account.updatedAt = at;
      const record = { kind: plan.kind, settlementId: plan.claimId, gameType: plan.kind, at, userId: plan.userId, price: plan.price, balanceBefore: before, balanceAfter: account.balance, summary: { kind: plan.kind, title: plan.title }, ...(plan.meta || {}) };
      draft.settlements[plan.claimId] = record;
      return { value: { applied: true, ...record, balance: account.balance } };
    });
  }

  // 1.10.433 Codex P1-9 (JSON): consume a paid taxi ticket once (unused -> used), matching route, price, user, and window
  async useTaxiTicket({ userId, claimId, from, to, price, now = Date.now(), maxAgeMs = 600000 }) {
    assertUser(userId);
    return this.#mutate((draft, at) => {
      const rec = draft.settlements[String(claimId)];
      if (!rec || rec.kind !== 'taxi' || rec.userId !== userId || rec.used !== false || rec.from !== from || rec.to !== to || rec.price !== price) {
        return { changed: false, value: { applied: false } };
      }
      const atMs = Number.isFinite(Number(rec.at)) ? Number(rec.at) : Date.parse(String(rec.at));
      if (!Number.isFinite(atMs) || now - atMs >= maxAgeMs) return { changed: false, value: { applied: false } };
      rec.used = true; rec.usedAt = at;
      return { value: { applied: true } };
    });
  }

  // 1.10.433 Codex P1-7 (JSON): charge and expand boxSlots in one atomic write
  async growBox(raw) {
    const plan = validateGrowBox(raw);
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {}, world: {} }; draft.island.world ||= {};
      const all = draft.island.world.boxSlots || {};
      const cur = Number(all[plan.userId]?.[plan.kind]) || 0;
      const nextSlots = Math.max(cur, plan.to);
      if (draft.settlements[plan.claimId]) {
        if (nextSlots > cur) draft.island.world.boxSlots = { ...all, [plan.userId]: { ...(all[plan.userId] || {}), [plan.kind]: nextSlots } };
        return { changed: nextSlots > cur, value: { applied: false, already: true, slots: nextSlots, balance: draft.accounts[plan.userId]?.balance ?? null } };
      }
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      if (account.balance < plan.price) return { changed: false, value: { applied: false, reason: 'insufficient', balance: account.balance } };
      const before = account.balance;
      if (plan.price > 0) draft.ledger.push(ledgerRow({ userId: plan.userId, before, delta: -plan.price, reason: 'bag', settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance -= plan.price; account.updatedAt = at;
      draft.settlements[plan.claimId] = { kind: 'bag', settlementId: plan.claimId, gameType: 'bag', at, userId: plan.userId, price: plan.price, balanceBefore: before, balanceAfter: account.balance, summary: { kind: 'bag', title: plan.title } };
      draft.island.world.boxSlots = { ...all, [plan.userId]: { ...(all[plan.userId] || {}), [plan.kind]: nextSlots } };
      return { value: { applied: true, slots: nextSlots, balance: account.balance } };
    });
  }
  async paidBoxClaims() {
    await this.queue.catch(() => {});
    const out = [];
    for (const id of Object.keys(this.data.settlements || {})) { const m = BOX_CLAIM_RE.exec(id); if (m) out.push({ kind: m[1], to: Number(m[2]), userId: m[3] }); }
    return out;
  }

  // v1.10.9 작명소 (JSON): { applied, changedAt, name } or { applied: false, reason: 'cooldown' (until) | 'insufficient' }.
  async chargeNickname(raw, now) {
    const plan = validateNickname(raw);
    return this.#mutate((draft, at) => {
      draft.nicknames ||= {};
      const previousRequest = draft.settlements[plan.claimId];
      if (previousRequest && (previousRequest.userId !== plan.userId || previousRequest.name !== plan.name)) return { changed: false, value: { applied: false, reason: 'request' } };
      if (previousRequest && !previousRequest.refunded) return { changed: false, value: { applied: false, ...previousRequest } };
      const attempt = (previousRequest?.attempt || (previousRequest ? 1 : 0)) + 1;
      const last = draft.nicknames[plan.userId];
      if (last && now - Date.parse(last.changedAt) < NICKNAME_COOLDOWN_MS) return { changed: false, value: { applied: false, reason: 'cooldown', until: new Date(Date.parse(last.changedAt) + NICKNAME_COOLDOWN_MS).toISOString() } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      if (account.balance < NICKNAME_FEE) return { changed: false, value: { applied: false, reason: 'insufficient', balance: account.balance } };
      draft.ledger.push(ledgerRow({ userId: plan.userId, before: account.balance, delta: -NICKNAME_FEE, reason: 'nickname', settlementId: plan.claimId, key: attempt === 1 ? plan.claimId : `${plan.claimId}:charge:${attempt}`, at }));
      account.balance -= NICKNAME_FEE; account.updatedAt = at;
      const changedAt = new Date(now).toISOString();
      const record = { kind: 'nickname', settlementId: plan.claimId, gameType: 'nickname', at, userId: plan.userId, name: plan.name, changedAt, previous: last || null, attempt, pending: true,
        balanceBefore: account.balance + NICKNAME_FEE, balanceAfter: account.balance, summary: { kind: 'nickname', title: plan.name } };
      draft.settlements[plan.claimId] = record;
      draft.nicknames[plan.userId] = { changedAt, name: plan.name };
      return { value: { applied: true, ...record, balance: account.balance } };
    });
  }

  // The change could not be finished (the nickname was not saved): the points and the previous wait come back.
  async refundNickname(raw) {
    const plan = validateNickname(raw);
    return this.#mutate((draft, at) => {
      const record = draft.settlements[plan.claimId];
      if (!record || record.refunded || record.pending !== true || record.userId !== plan.userId) return { changed: false, value: false }; /* (487 보안 고침 #22: only a change not yet done) */
      const account = draft.accounts[plan.userId];
      draft.ledger.push(ledgerRow({ userId: plan.userId, before: account.balance, delta: NICKNAME_FEE, reason: 'nickname_refund', settlementId: plan.claimId, key: (record.attempt || 1) === 1 ? `${plan.claimId}:refund` : `${plan.claimId}:refund:${record.attempt}`, at }));
      account.balance += NICKNAME_FEE; account.updatedAt = at;
      record.refunded = true; record.pending = false;
      if (record.previous) draft.nicknames[plan.userId] = record.previous; else delete draft.nicknames[plan.userId];
      return { value: true };
    });
  }

  async completeNickname(raw) {
    const plan = validateNickname(raw);
    return this.#mutate(draft => {
      const record = draft.settlements[plan.claimId];
      if (!record || record.refunded || record.userId !== plan.userId || record.name !== plan.name) return { changed: false, value: false };
      if (!record.pending) return { changed: false, value: true };
      record.pending = false;
      return { value: true };
    });
  }

  async pendingNicknameRequests() {
    await this.queue.catch(() => {});
    return Object.values(this.data.settlements).filter(r => r.kind === 'nickname' && r.pending === true && !r.refunded).map(r => ({ ...r }));
  }

  async nicknameRequest(requestId) {
    await this.queue.catch(() => {});
    const record = this.data.settlements[`nickname:${requestId}`];
    return record && !record.refunded ? { ...record } : null;
  }

  async nicknameState(userId) {
    assertUser(userId);
    await this.queue.catch(() => {});
    const last = this.data.nicknames?.[userId];
    return last ? { changedAt: last.changedAt, until: new Date(Date.parse(last.changedAt) + NICKNAME_COOLDOWN_MS).toISOString() } : null;
  }

  // v1.10.31 주간 생활활동 (JSON): one more completed activity this week; the bonus at the goal, once (its points).
  #lifeActivity(draft, userId, now, at) {
    const week = weekStart(kstDate(now)); const key = `${week}|${userId}`;
    draft.island.weeks ||= {};
    const w = (draft.island.weeks[key] ||= { count: 0, paid: false });
    w.count += 1;
    if (w.count < LIFE_WEEK_GOAL || w.paid) return 0;
    w.paid = true;
    this.#ensure(draft, userId, at);
    const account = draft.accounts[userId]; const claimId = `islandweek:${week}:${userId}`;
    draft.ledger.push(ledgerRow({ userId, before: account.balance, delta: LIFE_WEEK_BONUS, reason: 'island_week_bonus', settlementId: claimId, key: claimId, at }));
    account.balance += LIFE_WEEK_BONUS; account.updatedAt = at;
    draft.settlements[claimId] = { kind: 'island_week_bonus', settlementId: claimId, at, userId, amount: LIFE_WEEK_BONUS, week,
      balanceBefore: account.balance - LIFE_WEEK_BONUS, balanceAfter: account.balance, summary: { kind: 'island', title: `주간 생활활동 ${LIFE_WEEK_GOAL}회` } };
    return LIFE_WEEK_BONUS;
  }

  async islandWeek(userId, now) {
    assertUser(userId);
    await this.queue.catch(() => {});
    const w = this.data.island?.weeks?.[`${weekStart(kstDate(now))}|${userId}`];
    return { count: w?.count || 0, goal: LIFE_WEEK_GOAL, bonus: LIFE_WEEK_BONUS, paid: Boolean(w?.paid) };
  }

  // v1.10.31 잡초 (JSON)
  async islandWeeds() {
    await this.queue.catch(() => {});
    return structuredClone(this.data.island?.weeds || emptyWeeds());
  }
  // 달마루섬 이사: the new island's own weeds from now (its tufts, none pulled or grown yet); today's count of pulls stays
  async islandWeedReset() { return this.#mutate((draft) => { draft.island ||= { bags: {}, days: {} }; const w = draft.island.weeds || emptyWeeds(); draft.island.weeds = { ...emptyWeeds(), day: w.day, pulled: w.pulled }; return { value: true }; }); }

  // v1.10.90 섬 환경 (관리자): a small named value of the island (the time of day)
  async worldValue(key) { await this.queue.catch(() => {}); return structuredClone(this.data.island?.world?.[key] ?? null); }
  async worldValues(keys) { await this.queue.catch(() => {}); return Object.fromEntries(keys.map((k) => [k, structuredClone(this.data.island?.world?.[k] ?? null)])); } // 300
  async setWorldValue(key, value) { return this.#mutate((draft) => { draft.island ||= { bags: {}, days: {} }; (draft.island.world ||= {})[key] = structuredClone(value); return { value: true }; }); }
  // 1.10.353 (Codex 341-350 #8): several world values in one save -- all or none
  async setWorldValues(entries) { return this.#mutate((draft) => { draft.island ||= { bags: {}, days: {} }; draft.island.world ||= {}; for (const [key, value] of Object.entries(entries)) draft.island.world[key] = structuredClone(value); return { value: true }; }); }
  // 583: a value made once -- kept as it is if there is one already; answers with the one kept
  async worldValueOnce(key, value) { return this.#mutate((draft) => { draft.island ||= { bags: {}, days: {} }; const w = draft.island.world ||= {}; if (w[key] != null) return { changed: false, value: structuredClone(w[key]) }; w[key] = structuredClone(value); return { value: structuredClone(value) }; }); }
  async deleteWorldValue(key) { return this.#mutate((draft) => { if (draft.island?.world) delete draft.island.world[key]; return { value: true }; }); }
  // v1.10.91 주민 호감도: one account's points with each islander ({ [n]: points }); `daily` changes count once a Seoul day
  async affinityOf(userId) { assertUser(userId); await this.queue.catch(() => {}); const out = {}; for (const [k, v] of Object.entries(this.data.island?.affinity || {})) { const [u, n] = k.split('|'); if (u === userId) out[n] = v.points; } return out; }
  // 1.10.350 (사용자 184A): a resident's points lowered -- `amount` (1~10), never below 0; the day's talk mark kept
  async affinityTake(userId, n, amount) {
    assertUser(userId); const take = Math.floor(Number(amount) || 0); if (!Number.isInteger(n) || n < 0 || n > 99 || take < 1 || take > 10) throw new RangeError('Invalid affinity change');
    return this.#mutate((draft) => {
      draft.island ||= { bags: {}, days: {} }; const aff = (draft.island.affinity ||= {}); const rec = aff[`${userId}|${n}`]; if (rec) rec.points = Math.max(0, rec.points - take);
      const out = {}; for (const [k, v] of Object.entries(aff)) { const [u, m] = k.split('|'); if (u === userId) out[m] = v.points; }
      return { value: out };
    });
  }
  async affinityAdd(userId, day, changes) {
    const plan = validateAffinity(userId, day, changes);
    return this.#mutate((draft) => {
      draft.island ||= { bags: {}, days: {} }; const aff = (draft.island.affinity ||= {});
      for (const c of plan) { const rec = (aff[`${userId}|${c.n}`] ||= { points: 0, lastTalk: null }); if (c.daily && rec.lastTalk === day) continue; rec.points = Math.min(AFFINITY_MAX, rec.points + c.delta); if (c.daily) rec.lastTalk = day; }
      const out = {}; for (const [k, v] of Object.entries(aff)) { const [u, n] = k.split('|'); if (u === userId) out[n] = v.points; }
      return { value: out };
    });
  }

  async islandWeedRoll(raw) {
    const plan = validateWeedRoll(raw);
    return this.#mutate((draft) => {
      draft.island ||= { bags: {}, days: {} };
      const next = rollWeeds(draft.island.weeds || emptyWeeds(), plan);
      if (!next) return { changed: false, value: structuredClone(draft.island.weeds) };
      draft.island.weeds = next;
      return { value: structuredClone(next) };
    });
  }

  async islandPullWeed(raw, now) {
    const plan = validateWeedPull(raw);
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      const bag = draft.island.bags[plan.userId] || [];
      const prior = askedIn(draft.settlements, plan); if (prior) return { changed: false, value: plan.same(prior) ? { applied: false, ...prior, bag: IslandItems.bagView(bag, Date.now(), null, IslandItems.capOf(plan.userId)) } : USED };
      const next = pullFrom(draft.island.weeds || emptyWeeds(), plan.weedId);
      if (!next) return { changed: false, value: { applied: false, reason: 'gone', bag: IslandItems.bagView(bag, Date.now(), null, IslandItems.capOf(plan.userId)) } };
      const filled = IslandItems.addToBag(bag, 'weed', 1, 'weed', null, IslandItems.capOf(plan.userId));
      if (!filled) return { changed: false, value: { applied: false, reason: 'full', bag: IslandItems.bagView(bag, Date.now(), null, IslandItems.capOf(plan.userId)) } };
      draft.island.weeds = next; draft.island.bags[plan.userId] = filled;
      const bonus = this.#lifeActivity(draft, plan.userId, now, at);
      draft.settlements[plan.claimId] = { kind: 'island_weed', settlementId: plan.claimId, at, userId: plan.userId, weedId: plan.weedId };
      return { value: { applied: true, weedId: plan.weedId, bonus, bag: IslandItems.bagView(filled, Date.now(), null, IslandItems.capOf(plan.userId)), balance: draft.accounts[plan.userId]?.balance ?? null } };
    });
  }

  // v1.10.10 이벤트 인벤토리 (JSON) ----------------------------------------------------------------------------
  async islandBag(userId, activeLost = null) {
    assertUser(userId);
    await this.queue.catch(() => {});
    return IslandItems.bagView(structuredClone(this.data.island?.bags?.[userId] || []), Date.now(), activeLost, IslandItems.capOf(userId));
  }

  // Put something in a bag, once per claim: { applied, bag } or { applied: false, reason: 'full' }.
  async islandBuy(raw) {
    const plan = validateIslandBuy(raw);
    const now = Number.isFinite(raw?.now) ? Math.floor(raw.now) : Date.now();
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      if (draft.settlements[plan.claimId] && !sameBuy(draft.settlements[plan.claimId], plan)) return { changed: false, value: { applied: false, reason: 'mismatch' } };
      if (draft.settlements[plan.claimId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.claimId], bag: IslandItems.bagView(draft.island.bags[plan.userId] || [], Date.now(), null, IslandItems.capOf(plan.userId)) } };
      this.#ensure(draft, plan.userId, at); const account = draft.accounts[plan.userId];
      if (plan.toolKind && IslandItems.toolCount(draft.island.bags[plan.userId] || [], plan.toolKind) + pendingToolCount(draft.settlements, plan.userId, plan.toolKind, now, this.undoKeysOpen(draft.settlements, now)) >= IslandItems.TOOL_MAX) return { changed: false, value: { applied: false, reason: 'max' } };
      if (account.balance < plan.total) return { changed: false, value: { applied: false, reason: 'insufficient', balance: account.balance } };
      const next = IslandItems.addToBag(draft.island.bags[plan.userId] || [], plan.itemId, plan.qty, plan.claimId, plan.bought ? { bought: true } : null, IslandItems.capOf(plan.userId));
      if (!next) return { changed: false, value: { applied: false, reason: 'full', bag: IslandItems.bagView(draft.island.bags[plan.userId] || [], Date.now(), null, IslandItems.capOf(plan.userId)) } };
      draft.island.bags[plan.userId] = next;
      draft.ledger.push(ledgerRow({ userId: plan.userId, before: account.balance, delta: -plan.total, reason: 'island_buy', settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance -= plan.total; account.updatedAt = at;
      const record = { kind: 'island_buy', settlementId: plan.claimId, at, userId: plan.userId, itemId: plan.itemId, qty: plan.qty, amount: plan.total, balance: account.balance, summary: { kind: 'island_buy', title: `잡화점 · ${plan.name} ${plan.qty}개` } };
      draft.settlements[plan.claimId] = record;
      return { value: { applied: true, ...record, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }
  async islandGift(raw) {
    const plan = validateIslandGift(raw);
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      const prior = askedIn(draft.settlements, plan); if (prior) return { changed: false, value: plan.same(prior) ? { applied: false, already: true } : USED };
      const r = giftBags(draft.island.bags[plan.userId] || [], draft.island.bags[plan.to] || [], plan);
      if (r.reason) return { changed: false, value: { applied: false, reason: r.reason } };
      draft.island.bags[plan.userId] = r.mine; draft.island.bags[plan.to] = r.theirs;
      draft.settlements[plan.claimId] = { kind: 'island_gift', at, userId: plan.userId, to: plan.to, itemId: plan.itemId };
      return { value: { applied: true, bag: IslandItems.bagView(r.mine, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }
  async islandPlants() { await this.queue.catch(() => {}); return (this.data.island?.plants || []).map((p) => ({ ...p })); }
  // 달마루섬 이사: the plants taken up (their owners have them back as seeds first -- server.js dalmaruMoveIn)
  async islandClearPlants(ids) { const gone = new Set(ids); return this.#mutate((draft) => { if (!draft.island?.plants) return { changed: false, value: 0 }; const before = draft.island.plants.length; draft.island.plants = draft.island.plants.filter((p) => !gone.has(p.id)); return { value: before - draft.island.plants.length }; }); }
  async islandPlant(raw) {
    const plan = validatePlant(raw);
    return this.#mutate((draft) => {
      draft.island ||= { bags: {}, days: {} }; const plants = (draft.island.plants ||= []);
      const prior = askedIn(draft.settlements, plan); if (prior) return { changed: false, value: plan.same(prior) ? { applied: false, already: true } : USED };
      const why = plantRefusal(plan, plants); if (why) return { changed: false, value: { applied: false, reason: why } };
      const next = takeOne(draft.island.bags[plan.userId] || [], plan.itemId); if (!next) return { changed: false, value: { applied: false, reason: 'missing' } };
      const plant = { id: plan.id, owner: plan.userId, kind: plan.kind, color: plan.color, x: plan.x, z: plan.z, plantedAt: plan.at, fertilizedAt: null };
      draft.island.bags[plan.userId] = next; plants.push(plant); draft.settlements[plan.claimId] = { kind: 'island_plant', userId: plan.userId, itemId: plan.itemId, plant: plant.id };
      return { value: { applied: true, plant: { ...plant }, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }
  async islandFertilize(raw) {
    const plan = validateFertilize(raw);
    return this.#mutate((draft) => {
      draft.island ||= { bags: {}, days: {} }; const plant = (draft.island.plants || []).find((p) => p.id === plan.plantId);
      const prior = askedIn(draft.settlements, plan); if (prior) return { changed: false, value: plan.same(prior) ? { applied: false, already: true } : USED };
      if (!plant) return { changed: false, value: { applied: false, reason: 'gone' } };
      if (plant.fertilizedAt) return { changed: false, value: { applied: false, reason: 'done' } };
      const next = takeOne(draft.island.bags[plan.userId] || [], 'fertilizer'); if (!next) return { changed: false, value: { applied: false, reason: 'missing' } };
      draft.island.bags[plan.userId] = next; plant.fertilizedAt = plan.at; draft.settlements[plan.claimId] = { kind: 'island_fertilize', userId: plan.userId, plant: plant.id };
      return { value: { applied: true, plant: { ...plant }, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }
  // v1.10.195 가방 내 순서: the order given (every entry once) or 정리 (sort) -- the account's own
  async islandBagOrder(raw) {
    const plan = validateBagOrder(raw);
    return this.#mutate((draft) => {
      draft.island ||= { bags: {}, days: {} };
      const bag = draft.island.bags[plan.userId] || []; const next = plan.sort ? IslandItems.sortBag(bag) : IslandItems.reorderBag(bag, plan.ids);
      if (!next) return { changed: false, value: { applied: false, reason: 'stale', bag: IslandItems.bagView(bag, Date.now(), null, IslandItems.capOf(plan.userId)) } };
      draft.island.bags[plan.userId] = next;
      return { value: { applied: true, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }

  /* (443 Codex #17: the undo records not yet used nor past -- read once from the file, kept up as discards are made, dropped once done) */
  undoKeysOpen(settlements, now) {
    if (!this.undoKeyList) this.undoKeyList = new Set(Object.keys(settlements).filter((k) => k.startsWith('island_discard_undo:')));
    for (const k of this.undoKeyList) { const s = settlements[k]; if (!s || s.used || Number(s.until) < now) this.undoKeyList.delete(k); }
    return this.undoKeyList;
  }
  async islandUse(raw) {
    const plan = validateIslandUse(raw);
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      const s = askedIn(draft.settlements, plan); if (s && !plan.same(s)) return { changed: false, value: USED }; if (s) { return { changed: false, value: { applied: false, already: true, userId: s.userId, at: s.at, itemId: s.itemId ?? null /* (443 Codex #3) */, bought: Boolean(s.bought), size: Number.isFinite(s.size) ? s.size : null } }; } /* (1.10.353 Codex 341-350 #10: a retry gets where it came from) */
      const before = draft.island.bags[plan.userId] || []; const size = IslandItems.pickSize(before, plan.itemId); const next = takeOne(before, plan.itemId); /* (Codex 361~370 #1: a fish's own length goes with it -- the tank's) */
      if (!next) return { changed: false, value: { applied: false, reason: 'missing' } };
      const bought = boughtUnits(before, plan.itemId) > boughtUnits(next, plan.itemId);
      draft.island.bags[plan.userId] = next; draft.settlements[plan.claimId] = { kind: 'island_use', at, userId: plan.userId, itemId: plan.itemId, bought, ...(size === null ? {} : { size }) };
      return { value: { applied: true, bought, size, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }
  // 1.10.432 가방 버리기 · 1.10.433 Codex P1-1·P1-3·P1-6: one request once -- bag, claim, and persistent undo token (with pre-discard slot count) written together
  async islandDiscard(raw) {
    const plan = validateIslandDiscard(raw);
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      const before = draft.island.bags[plan.userId] || []; const view = (b) => IslandItems.bagView(b, Date.now(), null, IslandItems.capOf(plan.userId));
      const existing = askedIn(draft.settlements, plan);
      if (existing) {
        const undoRec = existing.undo ? draft.settlements[`island_discard_undo:${existing.undo}`] : null;
        return { changed: false, value: { applied: false, already: true, gone: existing.gone, undo: existing.undo || null, until: existing.until || 0, undone: Boolean(undoRec?.used), bag: view(before) } };
      }
      const out = discardPlan(before, plan); if (out.reason) return { changed: false, value: { applied: false, reason: out.reason, ...(out.itemId ? { itemId: out.itemId } : {}), bag: view(before) } };
      const section = IslandItems.sectionOf(out.gone.itemId); const beforeUsed = IslandItems.usedIn(before, section);
      const undo = crypto.randomUUID(); const until = plan.now + plan.undoMs;
      draft.island.bags[plan.userId] = out.keep;
      draft.settlements[plan.claimId] = { kind: plan.release ? 'island_release' : 'island_discard', at, atMs: plan.now, userId: plan.userId, gone: out.gone, undo, until };
      draft.settlements[`island_discard_undo:${undo}`] = { kind: 'island_discard_undo', at, atMs: plan.now, until, userId: plan.userId, gone: out.gone, section, beforeUsed, afterUsed: IslandItems.usedIn(out.keep, section) /* (443 #4) */, used: false, release: plan.release }; this.undoKeyList?.add(`island_discard_undo:${undo}`); /* (443 #17) */
      return { value: { applied: true, gone: out.gone, undo, until, undone: false, bag: view(out.keep) } };
    });
  }
  async islandDiscardUndo(raw) {
    const plan = validateDiscardUndo(raw); if (!plan) return { applied: false, reason: 'gone' };
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      const rec = draft.settlements[plan.undoKey];
      if (!rec || rec.userId !== plan.userId || rec.used || plan.now > rec.until || draft.settlements[plan.giveKey]) return { changed: false, value: { applied: false, reason: 'gone' } };
      const before = draft.island.bags[plan.userId] || []; const view = (b) => IslandItems.bagView(b, Date.now(), null, IslandItems.capOf(plan.userId));
      const peers = Object.values(draft.settlements).filter((s) => s !== rec && s?.kind === 'island_discard_undo' && s.userId === plan.userId && Math.abs(Number(s.atMs) - Number(rec.atMs)) <= UNDO_PEER_MS); /* (443 #4) */ const next = undoIntoLot(before, rec.gone) || IslandItems.addToBag(before, rec.gone.itemId, rec.gone.qty, `discard-undo:${plan.undo.slice(-12)}`, rec.gone.meta, undoRestoreCap(plan.userId, rec, peers)); /* (461 P1-7) */
      if (!next) return { changed: false, value: { applied: false, reason: 'full', itemId: rec.gone.itemId, bag: view(before) } };
      draft.island.bags[plan.userId] = next;
      rec.used = true; rec.undoneAt = plan.now;
      draft.settlements[plan.giveKey] = { kind: 'island_give', settlementId: plan.giveKey, at, userId: plan.userId, itemId: rec.gone.itemId, qty: rec.gone.qty, dex: null, worn: null, note: rec.release ? '놓아주기 되돌리기' : '버리기 되돌리기' };
      return { value: { applied: true, gone: rec.gone, release: Boolean(rec.release), bag: view(next) } };
    });
  }
  // v1.10.297 놓아주기: one entry out of its box (물고기 통·곤충 채집통) -- nothing paid, the 도감 keeps it; only one in a box
  // 가방에서 옮기기 (총괄 #447): the bag's own fish / insects into their box, as far as it has room
  async islandBoxFill(raw) {
    const plan = validateBoxFill(raw);
    return this.#mutate((draft) => {
      draft.island ||= { bags: {}, days: {} };
      const out = IslandItems.fillBox(draft.island.bags[plan.userId] || [], plan.kind, IslandItems.capOf(plan.userId)); if (!out) return { changed: false, value: { applied: false } };
      draft.island.bags[plan.userId] = out.entries;
      return { value: { applied: true, moved: out.moved, bag: IslandItems.bagView(out.entries, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }
  // 362 사용자 3A: an account's old fish stacks split, one fish a slot (IslandItems.splitFish) -- again on the same bag nothing
  async islandFishSplit(userId) {
    assertUser(userId);
    return this.#mutate((draft) => {
      const out = IslandItems.splitFish(draft.island?.bags?.[userId] || [], IslandItems.capOf(userId)); if (!out) return { changed: false, value: null };
      draft.island.bags[userId] = out.entries; return { value: { split: out.split, toBox: out.toBox, left: out.left } };
    });
  }
  async fishStackOwners() { await this.queue.catch(() => {}); return Object.entries(this.data.island?.bags || {}).filter(([, b]) => (b || []).some((e) => !IslandItems.inBox(e) && IslandItems.fishOf(e.itemId) && e.qty > 1)).map(([u]) => u); }
  async islandRelease(raw) {
    return this.islandDiscard({ ...raw, qty: raw?.qty === undefined ? 1 : raw.qty, requestId: raw?.requestId === undefined ? crypto.randomUUID() : raw.requestId, release: true });
  }
  // 1.10.433 Codex P1-8 (JSON): remove a yard weed and give it to the puller's bag in one atomic write
  async pullYardWeed(raw, now = Date.now()) {
    const plan = validateYardWeedPull(raw);
    return this.#mutate((draft, at) => {
      draft.quests ||= {}; draft.island ||= { bags: {}, days: {} };
      const qkey = `${plan.owner}|upkeep`; const doc = draft.quests[qkey] || {};
      const list = doc.weeds?.list || [];
      if (!list.some((x) => x.id === plan.weedId) || draft.settlements[plan.claimId]) return { changed: false, value: { applied: false, reason: 'gone' } };
      const bag = draft.island.bags[plan.userId] || [];
      const nextBag = IslandItems.addToBag(bag, 'weed', 1, plan.entryId, null, IslandItems.capOf(plan.userId));
      if (!nextBag) return { changed: false, value: { applied: false, reason: 'full', bag: IslandItems.bagView(bag, Date.now(), null, IslandItems.capOf(plan.userId)) } };
      const nextDoc = { ...doc, weeds: { ...doc.weeds, list: list.filter((x) => x.id !== plan.weedId) } };
      draft.quests[qkey] = nextDoc;
      draft.island.bags[plan.userId] = nextBag;
      const bonus = this.#lifeActivity(draft, plan.userId, now, at);
      draft.settlements[plan.claimId] = { kind: 'island_give', settlementId: plan.claimId, at, userId: plan.userId, itemId: 'weed', qty: 1, dex: null, worn: null };
      return { value: { applied: true, doc: nextDoc, bonus, bag: IslandItems.bagView(nextBag, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }

  async islandGive(raw, now = Date.now()) {
    const plan = validateIslandGive(raw);
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      if (draft.settlements[plan.claimId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.claimId], bag: IslandItems.bagView(draft.island.bags[plan.userId] || [], Date.now(), null, IslandItems.capOf(plan.userId)) } };
      let next = IslandItems.addToBag(draft.island.bags[plan.userId] || [], plan.itemId, plan.qty, plan.entryId, plan.meta, IslandItems.capOf(plan.userId));
      if (!next) return { changed: false, value: { applied: false, reason: 'full', bag: IslandItems.bagView(draft.island.bags[plan.userId] || [], Date.now(), null, IslandItems.capOf(plan.userId)) } };
      const wore = plan.wear ? IslandItems.wearTool(next, plan.wear) : null;
      if (plan.requireTool && !wore) return { changed: false, value: { applied: false, reason: 'no-tool', bag: IslandItems.bagView(draft.island.bags[plan.userId] || [], Date.now(), null, IslandItems.capOf(plan.userId)) } };
      if (wore) next = wore.entries; const worn = wore?.worn || null; // (v1.10.221 · 1.10.434 Codex P2-12)
      draft.island.bags[plan.userId] = next;
      // v1.10.31: a find counts as a life activity (a lost thing counts once, when it is given back: islandReward)
      const bonus = plan.itemId === 'lost' || plan.quiet ? 0 : this.#lifeActivity(draft, plan.userId, now, at);
      let dex = null;
      if (plan.dexEntry) {
        draft.dex ||= {};
        const rec = (draft.dex[`${plan.userId}|${plan.dexEntry}`] ||= { count: 0, first: Date.parse(at) || now });
        rec.count += 1;
        dex = { entry: plan.dexEntry, count: rec.count, first: rec.count === 1 };
      }
      draft.settlements[plan.claimId] = { kind: 'island_give', settlementId: plan.claimId, at, userId: plan.userId, itemId: plan.itemId, qty: plan.qty, dex, worn, ...(plan.note ? { note: plan.note } : {}) };
      return { value: { applied: true, bonus, dex, worn, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }

  // Hand in everything a place takes (as far as today's limit allows), once per request.
  async islandSell(raw, now) {
    const plan = validateIslandSell(raw);
    const day = kstDate(now);
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      const prior = askedIn(draft.settlements, plan); if (prior) return { changed: false, value: !plan.same(prior) ? USED : { applied: false, ...prior, bag: IslandItems.bagView(draft.island.bags[plan.userId] || [], Date.now(), null, IslandItems.capOf(plan.userId)) } };
      const earned = draft.island.days[`${day}|${plan.userId}`] || 0;
      const result = plan.pick ? IslandItems.sellPicked(draft.island.bags[plan.userId] || [], plan.pick, plan.takes, earned, plan.activeLost, now, undefined, plan.mults) : IslandItems.sellAt(draft.island.bags[plan.userId] || [], plan.takes, earned, plan.activeLost, now, undefined, plan.mults); /* (1.10.356 골라 팔기) */
      if (!result.paid) return { changed: false, value: { applied: false, reason: result.capped ? 'cap' : 'nothing', bag: IslandItems.bagView(draft.island.bags[plan.userId] || [], Date.now(), null, IslandItems.capOf(plan.userId)) } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      draft.ledger.push(ledgerRow({ userId: plan.userId, before: account.balance, delta: result.paid, reason: 'island_sale', settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance += result.paid; account.updatedAt = at;
      draft.island.bags[plan.userId] = result.keep;
      draft.island.days[`${day}|${plan.userId}`] = earned + result.paid - result.uncappedPaid; // v1.10.31: weeds are outside the daily limit
      const record = { kind: 'island_sale', settlementId: plan.claimId, at, userId: plan.userId, place: plan.place, paid: result.paid, sold: result.sold, capped: result.capped,
        balanceBefore: account.balance - result.paid, balanceAfter: account.balance, summary: { kind: 'island', title: `${IslandItems.PLACES[plan.place]} ${plan.place === 'office' ? '정산' : '판매'}` }, ...(result.extra ? { extra: result.extra, extraBy: result.extraBy || {} } : {}) /* (383 Codex 371~380 #16: an event's extra kept with the sale -- a retry hands it back for the event's total) */ };
      draft.settlements[plan.claimId] = record;
      return { value: { applied: true, ...record, extra: result.extra || 0, extraBy: result.extraBy || {} /* (364) */, balance: account.balance, bag: IslandItems.bagView(result.keep, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }

  // Points for an event, once per claim, within today's limit; `take` also removes the lost thing of that event from the
  // bag (returning it to its owner) -- the reward only when it is there.
  // v1.10.37 연계 퀘스트: one account's quest document for a week, changed by `fn(doc, bag)` (lib/island-quests.js talk /
  // note) in one step with what it pays (reason `quest`, once per key) and what it takes from the bag
  async questApply(userId, week, fn) {
    assertUser(userId);
    return this.#mutate((draft, at) => {
      draft.quests ||= {};
      const key = `${userId}|${week}`; const doc = draft.quests[key] || {};
      const bag = draft.island?.bags?.[userId] || [];
      const out = fn(doc, bag);
      if (!out || out.error || out.doc === doc) return { changed: false, value: out || null };
      if(out.memoryEntry && !IslandFishing.MEMORY_IDS.has(out.memoryEntry)) throw new RangeError('Invalid quest keepsake');
      let keep = bag;
      if (out.take) { keep = takeAll(bag, out.take); if (!keep) return { changed: false, value: { error: 'MISSING' } }; } /* (1.10.348: a list of takes too -- the repair's kinds) */ /* (1.10.339 entryId: 벼룩시장's one entry) */ // (v1.10.231 largest: the museum's, the biggest of that fish)
      else if (Array.isArray(out.bagNext)) keep = out.bagNext.map((e) => ({ ...e })); /* (1.10.386 마당 창고: the bag as `fn` made it from this very bag -- things in and out in the same step) */
      this.#ensure(draft, userId, at);
      const account = draft.accounts[userId];
      if (out.cost > 0) { // (v1.10.320 섬 주식: points taken in the same step -- once per key, never below 0)
        if (draft.keys[out.payKey]) return { changed: false, value: { error: 'PAID' } };
        if (account.balance < out.cost) return { changed: false, value: { error: 'POINTS' } };
        draft.keys[out.payKey] = true;
        draft.ledger.push(ledgerRow({ userId, before: account.balance, delta: -out.cost, reason: out.reason || 'quest', key: out.payKey, at }));
        account.balance -= out.cost; account.updatedAt = at;
      }
      if (out.reward > 0) {
        if (draft.keys[out.payKey]) return { changed: false, value: { error: 'PAID' } };
        draft.keys[out.payKey] = true;
        draft.ledger.push(ledgerRow({ userId, before: account.balance, delta: out.reward, reason: out.reason || 'quest', key: out.payKey, at }));
        account.balance += out.reward; account.updatedAt = at;
      }
      (draft.island ||= { bags: {}, days: {} }).bags[userId] = keep;
      if(out.memoryEntry) {
        if(!IslandFishing.MEMORY_IDS.has(out.memoryEntry)) throw new RangeError('Invalid quest keepsake');
        draft.dex ||= {}; draft.dex[`${userId}|${out.memoryEntry}`] ||= {count:1,first:typeof at==='number'?at:Date.parse(at)};
      }
      draft.quests[key] = out.doc;
      return { value: { ...out, balance: account.balance, bag: IslandItems.bagView(keep, Date.now(), null, IslandItems.capOf(userId)) } };
    });
  }
  async questDoc(userId, week) {
    await this.queue.catch(() => {});
    return { doc: this.data.quests?.[`${userId}|${week}`] || {}, bag: this.data.island?.bags?.[userId] || [] };
  }
  // v1.10.320 섬 주식: every account's document of a kind (the weekly ranking, who holds a company going away)
  async questAll(week) {
    await this.queue.catch(() => {});
    return Object.entries(this.data.quests || {}).filter(([key]) => key.endsWith(`|${week}`)).map(([key, doc]) => ({ userId: key.slice(0, -week.length - 1), doc }));
  }
  // v1.10.80 농부 밭: the accounts past a story's first step in a week (who helped), in the order of their ids
  async questHelpers(week, story) {
    await this.queue.catch(() => {});
    return Object.entries(this.data.quests || {}).filter(([key, doc]) => key.endsWith(`|${week}`) && (doc?.[story]?.step || 0) >= 1).map(([key]) => key.slice(0, -week.length - 1)).sort();
  }
  async questHelpersOf(week, stories) { // (387 P1: several stories' helpers in one read -- { story: [ids] })
    const out = {}; for (const s of stories) out[s] = await this.questHelpers(week, s); return out;
  }

  // v1.10.37 지뢰찾기: a cleared board -- its points (reason `solo_game`, once per game) and the best time and clears per
  // level; a clear worth nothing (too fast to trust) still counts as a clear and a time
  async soloClear(raw) {
    const plan = validateSolo(raw);
    return this.#mutate((draft, at) => {
      draft.solo ||= {};
      if (draft.settlements[plan.claimId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.claimId] } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId]; const before = account.balance;
      let today = null;
      if (plan.daily) {
        draft.soloDaily ||= {};
        const dayKey = `${plan.userId}|${plan.daily.day}`; const paid = draft.soloDaily[dayKey] || 0;
        plan.points = Math.min(plan.points, Math.max(0, plan.daily.cap - paid));
        today = draft.soloDaily[dayKey] = paid + plan.points;
      }
      if (plan.points > 0) {
        draft.ledger.push(ledgerRow({ userId: plan.userId, before, delta: plan.points, reason: 'solo_game', settlementId: plan.claimId, key: plan.claimId, at }));
        account.balance += plan.points; account.updatedAt = at;
      }
      const rec = (draft.solo[`${plan.userId}|${plan.game}|${plan.level}`] ||= { best: null, clears: 0 });
      const newBest = rec.best === null || (plan.higher ? plan.ms > rec.best : plan.ms < rec.best); if (newBest) { rec.best = plan.ms; rec.at = at; } rec.clears += 1;
      let weekBest = null; if (plan.week) { draft.soloWeek ||= {}; const wk = (draft.soloWeek[`${plan.week}|${plan.userId}|${plan.game}|${plan.level}`] ||= { best: null, at: null });
        if (wk.best === null || (plan.higher ? plan.ms > wk.best : plan.ms < wk.best)) { wk.best = plan.ms; wk.at = at; } weekBest = wk.best; }
      const record = { kind: 'solo', settlementId: plan.claimId, at, userId: plan.userId, game: plan.game, level: plan.level, ms: plan.ms, points: plan.points,
        balanceBefore: before, balanceAfter: account.balance, best: rec.best, clears: rec.clears, newBest, today, week: plan.week, weekBest, summary: { kind: 'solo', title: plan.title } };
      draft.settlements[plan.claimId] = record;
      return { value: { applied: true, ...record, balance: account.balance } };
    });
  }
  // v1.10.42 도감: an account's finds (an entry id from lib/island-fishing.js DEX) -- how many and since when
  async dexNote(raw) {
    const plan = validateDex(raw);
    return this.#mutate((draft, at) => {
      draft.dex ||= {};
      const rec = (draft.dex[`${plan.userId}|${plan.entry}`] ||= { count: 0, first: typeof at === 'number' ? at : Date.parse(at) || Date.now() }); rec.count += 1; // epoch ms, as PostgreSQL keeps it
      return { value: { entry: plan.entry, count: rec.count, first: rec.count === 1 } };
    });
  }
  async dexOf(userId) {
    await this.queue.catch(() => {});
    const out = {};
    for (const [key, rec] of Object.entries(this.data.dex || {})) { const [u, entry] = key.split('|'); if (u === userId) out[entry] = { ...rec }; }
    return out;
  }
  // (v1.10.250 기록의 탑) one board's rows -- the week's (week given) or the all-time records: { userId, best, at }, unsorted
  async soloLeaders({ game, level, week = null }) {
    await this.queue.catch(() => {});
    const out = [];
    if (week) { for (const [key, r] of Object.entries(this.data.soloWeek || {})) { const [w, u, g, l] = key.split('|'); if (w === week && g === game && l === level && r.best !== null) out.push({ userId: u, best: r.best, at: r.at ? Date.parse(r.at) || Number(r.at) || 0 : 0 }); } }
    else { for (const [key, r] of Object.entries(this.data.solo || {})) { const [u, g, l] = key.split('|'); if (g === game && l === level && r.best !== null) out.push({ userId: u, best: r.best, at: r.at ? Date.parse(r.at) || Number(r.at) || 0 : 0 }); } }
    return out;
  }
  async soloRecords(userId) {
    await this.queue.catch(() => {});
    const out = {};
    for (const [key, rec] of Object.entries(this.data.solo || {})) { const [u, game, level] = key.split('|'); if (u === userId) (out[game] ||= {})[level] = { best: rec.best, clears: rec.clears }; } /* (as PostgreSQL's: its `at` is the ranking's) */
    return out;
  }
  async soloDailyPaid(userId, day) {
    await this.queue.catch(() => {});
    return this.data.soloDaily?.[`${userId}|${day}`] || 0;
  }
  // v1.10.61 두 세계 영웅전: keep the run only if it beats the account's best on that board; the name follows the latest run
  async herosurvRun(raw) {
    const plan = validateHerosurvRun(raw);
    return this.#mutate((draft, at) => {
      draft.herosurv ||= {};
      const key = `${plan.board}|${plan.userId}`;
      const old = draft.herosurv[key];
      const personalBest = !old || plan.score > old.score;
      draft.herosurv[key] = personalBest ? { name: plan.name, score: plan.score, durationMs: plan.durationMs, meta: plan.meta, at } : { ...old, name: plan.name };
      return { value: { personalBest } };
    });
  }
  // every account's best on a board, best first (ties: who got there first)
  async herosurvBoard(board) {
    await this.queue.catch(() => {});
    return Object.entries(this.data.herosurv || {}).filter(([key]) => key.startsWith(`${board}|`))
      .map(([key, rec]) => ({ userId: key.slice(board.length + 1), ...rec }))
      .sort((a, b) => b.score - a.score || String(a.at).localeCompare(String(b.at)));
  }

  async islandReward(raw, now) {
    const plan = validateIslandReward(raw);
    const day = kstDate(now);
    return this.#mutate((draft, at) => {
      draft.island ||= { bags: {}, days: {} };
      if (draft.settlements[plan.claimId]) return { changed: false, value: { applied: false, ...draft.settlements[plan.claimId] } };
      const bag = draft.island.bags[plan.userId] || [];
      const keep = plan.take ? bag.filter((e) => !(e.itemId === 'lost' && e.meta?.eventId === plan.take)) : bag;
      if (plan.take && keep.length === bag.length) return { changed: false, value: { applied: false, reason: 'missing' } };
      const earned = draft.island.days[`${day}|${plan.userId}`] || 0;
      if (earned + plan.amount > IslandItems.DAILY_CAP) return { changed: false, value: { applied: false, reason: 'cap' } };
      this.#ensure(draft, plan.userId, at);
      const account = draft.accounts[plan.userId];
      draft.ledger.push(ledgerRow({ userId: plan.userId, before: account.balance, delta: plan.amount, reason: 'island_reward', settlementId: plan.claimId, key: plan.claimId, at }));
      account.balance += plan.amount; account.updatedAt = at;
      draft.island.bags[plan.userId] = keep;
      draft.island.days[`${day}|${plan.userId}`] = earned + plan.amount;
      const record = { kind: 'island_reward', settlementId: plan.claimId, at, userId: plan.userId, amount: plan.amount,
        balanceBefore: account.balance - plan.amount, balanceAfter: account.balance, summary: { kind: 'island', title: plan.title } };
      draft.settlements[plan.claimId] = record;
      const bonus = this.#lifeActivity(draft, plan.userId, now, at); // v1.10.31
      return { value: { applied: true, ...record, bonus, balance: draft.accounts[plan.userId].balance, bag: IslandItems.bagView(keep, Date.now(), null, IslandItems.capOf(plan.userId)) } };
    });
  }

  // Test-only (NODE_ENV=test): empty a bag.
  async testClearIsland(userId) {
    return this.#mutate((draft) => { draft.island ||= { bags: {}, days: {} }; delete draft.island.bags[userId]; for (const key of Object.keys(draft.island.days)) if (key.endsWith(`|${userId}`)) delete draft.island.days[key]; for (const key of Object.keys(draft.island.weeks || {})) if (key.endsWith(`|${userId}`)) delete draft.island.weeks[key]; return { value: true }; });
  }

  // v1.10.7 당일 위치 (JSON): one write for every spot that changed since the last save.
  async savePlazaSpots(list) {
    const plans = list.map(validatePlazaSpot);
    if (!plans.length) return 0;
    return this.#mutate((draft) => {
      draft.plaza ||= { spots: {} };
      for (const p of plans) draft.plaza.spots[p.userId] = { day: p.day, x: p.x, z: p.z };
      return { value: plans.length };
    });
  }

  async plazaSpot(userId) {
    assertUser(userId);
    await this.queue.catch(() => {});
    const spot = this.data.plaza?.spots?.[userId];
    return spot ? { ...spot } : null;
  }

  async donationWeekRows(week) {
    await this.queue.catch(() => {});
    return Object.entries(this.data.donation?.weeks || {}).filter(([key]) => key.startsWith(`${week}|`)).map(([, row]) => ({ ...row }));
  }

  async donationUnsettledWeeks(currentWeek) {
    await this.queue.catch(() => {});
    const weeks = new Set(Object.keys(this.data.donation?.weeks || {}).map((key) => key.split('|')[0]));
    return [...weeks].filter((week) => week < currentWeek && !this.data.settlements[`donation_week:${week}`]).sort();
  }

  // Close a week once. `statues` are the server's snapshot of the top two (rank, name, look) taken when it closed.
  async settleDonationWeek(week, statues) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(week))) throw new RangeError('Invalid week');
    const weekKey = `donation_week:${week}`;
    return this.#mutate((draft, at) => {
      if (draft.settlements[weekKey]) return { changed: false, value: { applied: false, ...draft.settlements[weekKey] } };
      const ranking = donationRanking(Object.entries(draft.donation?.weeks || {}).filter(([key]) => key.startsWith(`${week}|`)).map(([, row]) => ({ ...row })));
      const result = { kind: 'donation_week', settlementId: weekKey, gameType: 'donation', at, week, hoguking: ranking[0]?.userId || null,
        ranking: ranking.slice(0, 10).map(({ userId, name, total, rank }) => ({ userId, name, total, rank })), statues: statues || [] };
      draft.settlements[weekKey] = result;
      return { value: { applied: true, ...result } };
    });
  }

  async testReopenDonationWeek(week) {
    return this.#mutate((draft) => { delete draft.settlements[`donation_week:${week}`]; return { value: true }; });
  }

  async donationWeekResult(week) {
    await this.queue.catch(() => {});
    const result = this.data.settlements[`donation_week:${week}`];
    return result ? structuredClone({ week, hoguking: result.hoguking, ranking: result.ranking, statues: result.statues }) : null;
  }

  // v1.10.89 칭호 명예의 전당: every closed week's titles as they were recorded when it closed (oldest first)
  async titleWeeks() {
    await this.queue.catch(() => {});
    return Object.entries(this.data.settlements).filter(([key]) => /^(climb|donation|fishking|weedking)_week:/.test(key)).map(([key, r]) => titleWeekOf(key, r, r.at)).filter(Boolean).sort((a, b) => a.week.localeCompare(b.week));
  }

  // v1.10.89 낚시왕: what the harbour fisherman paid each account between two times, read from the sale records
  async fishSalesWeek(fromIso, toIso) {
    await this.queue.catch(() => {});
    return fishSaleTotals(Object.values(this.data.settlements), fromIso, toIso);
  }
  // v1.10.90 잡초 게시판: weeds pulled (the pull records) and handed in at the town hall (the 민원 sales' weeds) between two
  // times, by account, with when each last added
  async weedStats(fromIso, toIso) {
    await this.queue.catch(() => {});
    return weedTotals(Object.values(this.data.settlements), fromIso, toIso);
  }
  // a weekly title's result, kept once under `key` (a second close keeps the first)
  async settleTitleWeek(key, result) {
    return this.#mutate((draft, at) => {
      if (draft.settlements[key]) return { changed: false, value: { applied: false, ...structuredClone(draft.settlements[key]) } };
      draft.settlements[key] = { ...structuredClone(result), at };
      return { value: { applied: true, ...structuredClone(draft.settlements[key]) } };
    });
  }
  async markSettlement(key, _gameType, result) { return this.settleTitleWeek(key, result); }
  async settlementOf(key) { await this.queue.catch(() => {}); const r = this.data.settlements[key]; return r ? structuredClone(r) : null; }
  // 1.10.470 공용 틀 (lib/once-op.js): ops begun (op_start:) with no end (op:), older than staleMs -- and the op records past keepMs dropped
  async pendingOps(staleMs, now = Date.now(), limit = 100) {
    await this.queue.catch(() => {}); const out = [];
    for (const [k, r] of Object.entries(this.data.settlements)) {
      if (!k.startsWith('op_start:') || this.data.settlements[`op:${k.slice(9)}`] || now - Date.parse(r.at) < staleMs) continue;
      out.push({ ...structuredClone(r), id: k.slice(9) }); if (out.length >= limit) break;
    }
    return out;
  }
  async pruneOps(keepMs, now = Date.now()) {
    return this.#mutate((draft) => { let n = 0; for (const [k, r] of Object.entries(draft.settlements)) if ((k.startsWith('op_start:') || k.startsWith('op:')) && now - Date.parse(r.at) >= keepMs) { delete draft.settlements[k]; n += 1; } return n ? { value: n } : { changed: false, value: 0 }; });
  }

  // The champions of a closed week (empty until it is settled).
  async climbWeekResult(week) {
    await this.queue.catch(() => {});
    const result = this.data.settlements[`climb_week:${week}`];
    return result ? { week, champions: [...result.champions], ranking: result.ranking.map((row) => ({ ...row })) } : null;
  }

  async ledger(userId, limit = 50) {
    await this.queue.catch(() => {});
    return this.data.ledger.filter(row => row.userId === userId).slice(-limit).reverse();
  }

  // Read-only: newest first, `limit` rows per page, continued with the `nextBefore` cursor.
  async history(userId, { limit, before } = {}) {
    assertUser(userId);
    const max = historyLimit(limit);
    const cursor = historyCursor(before);
    await this.queue.catch(() => {});
    const items = [];
    const rows = this.data.ledger;
    for (let index = (cursor ? Math.min(cursor - 1, rows.length) : rows.length) - 1; index >= 0 && items.length <= max; index -= 1) {
      const row = rows[index];
      if (row.userId !== userId) continue;
      items.push(historyItem(row, row.settlementId ? this.data.settlements[row.settlementId]?.summary : null, index + 1));
    }
    return historyPage(items, max);
  }

  async recentSettlements(userId, gameType = 'gostop', limit = 5) {
    assertUser(userId);
    await this.queue.catch(() => {});
    const rows = this.data.ledger
      .filter(row => row.userId === userId && row.gameType === gameType && row.settlementId)
      .slice().reverse()
      .map((row) => {
        const settlement = this.data.settlements[row.settlementId] || null;
        return {
          ...row,
          balanceAfter: Number(settlement?.balances?.[userId] ?? row.balanceAfter),
          settlementSummary: settlement?.summary || null,
        };
      });
    return summarizeSettlementRows(rows, limit);
  }
}

// 300 (다): a SELECT whose connection never came (pg-pool's connect timeout -- nothing reached the DB) asked once more;
// anything else, writes above all, never twice
const CONNECT_TIMEOUT = /timeout exceeded when trying to connect/;
const retryRead = (query) => async (text, ...rest) => {
  try { return await query(text, ...rest); } catch (error) {
    if (!CONNECT_TIMEOUT.test(error?.message || '') || !/^\s*SELECT\b/i.test(typeof text === 'string' ? text : text?.text || '')) throw error;
    return query(text, ...rest);
  }
};

// 보안 #17: one account's quest writes one after another -- many at once held every pooled connection on the same row's lock
// and the whole server waited (with lock_timeout 3 s on the pool for the rest)
function serialByKey() {
  const tails = new Map();
  return (key, fn) => {
    const prev = tails.get(key) || Promise.resolve(); const run = prev.catch(() => {}).then(fn); const tail = run.catch(() => {}); tails.set(key, tail);
    tail.then(() => { if (tails.get(key) === tail) tails.delete(key); }); return run;
  };
}

class PostgresPointStore {
  constructor(connectionString, { initialGrant = INITIAL_GRANT } = {}) {
    this.initialGrant = initialGrant;
    const { Pool } = require('pg');
    const ssl = !/localhost|127\.0\.0\.1|\.internal(?::|\/|$)/i.test(connectionString);
    /* (300 (다), the 11-10 07:35 timeouts: a page's join reads every house lot at once into these 3 connections; pg closed
       idle ones after 10 s, so a minute after the start the pool was empty, and the queue's wait counts in the 10 s
       connect limit -- kept 5 minutes now, warmed before listening, and a read whose connection never came tried once
       more) */
    this.pool = require('./db-pool')(new Pool({ connectionString, ssl: ssl ? { rejectUnauthorized: false } : false, max: 3, connectionTimeoutMillis: 10000, idleTimeoutMillis: 5 * 60 * 1000, statement_timeout: 10000, query_timeout: 12000, lock_timeout: 3000 })); /* (보안 #17) */
    this.oneAt = serialByKey();
    this.pool.query = retryRead(this.pool.query.bind(this.pool));
    this.cache = new Map(); this.dbReady = false;
  }

  // 300 (다): SELECT 1 on every connection; a few tries, then on without it (false: /ready 503 until a later one works)
  async warm({ tries = 6, wait = 2000 } = {}) {
    for (let k = 0; k < tries; k += 1) {
      try { await Promise.all([1, 2, 3].map(() => this.pool.query('SELECT 1'))); this.dbReady = true; return true; } catch (error) { console.warn(`[db-warm] ${k + 1}/${tries} ${error.message}`); }
      if (k + 1 < tries) await new Promise((r) => setTimeout(r, wait));
    }
    return false;
  }

  // Additive, idempotent migration: new tables only; nothing existing is altered or dropped.
  async init() {
    await this.#initTables();
    await this.pool.query(`CREATE TABLE IF NOT EXISTS bank_deposits (
      user_id text PRIMARY KEY REFERENCES point_accounts(user_id),
      deposit bigint NOT NULL DEFAULT 0 CHECK (deposit >= 0),
      day text NOT NULL
    )`); // v1.10.85 예금
    await this.pool.query(`CREATE TABLE IF NOT EXISTS bank_interest_days (
      day text PRIMARY KEY,
      paid bigint NOT NULL DEFAULT 0
    )`); // 1.10.330 (사용자 75A): the interest added to deposits, by the Seoul day it is added on
    await this.pool.query(`CREATE TABLE IF NOT EXISTS bank_tax_days (
      day text PRIMARY KEY,
      paid bigint NOT NULL DEFAULT 0
    )`); // improve 6 (네온 G1): the tax paid out of deposits, by the Seoul day it is paid on
    await this.pool.query(`CREATE TABLE IF NOT EXISTS bank_visits (
      user_id text PRIMARY KEY,
      day text NOT NULL
    )`); // 7일 이상 안 들어오면 이자 없음: the last day the account came in (new table)
    await this.pool.query(`CREATE TABLE IF NOT EXISTS tax_debts (
      user_id text PRIMARY KEY REFERENCES point_accounts(user_id),
      debt bigint NOT NULL DEFAULT 0 CHECK (debt >= 0)
    )`); // v1.10.86 주민세
    await this.pool.query(`CREATE TABLE IF NOT EXISTS tax_days (
      user_id text NOT NULL REFERENCES point_accounts(user_id),
      day text NOT NULL,
      tax bigint NOT NULL,
      PRIMARY KEY (user_id, day)
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS tax_bills (
      user_id text NOT NULL REFERENCES point_accounts(user_id),
      day text NOT NULL,
      amount bigint NOT NULL CHECK (amount > 0),
      due text NOT NULL,
      PRIMARY KEY (user_id, day)
    )`); // 주민세 고지서
  }
  async #initTables() {
    await this.pool.query(`CREATE TABLE IF NOT EXISTS point_accounts (
      user_id text PRIMARY KEY,
      balance bigint NOT NULL CHECK (balance >= 0),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS point_ledger (
      id uuid PRIMARY KEY,
      user_id text NOT NULL REFERENCES point_accounts(user_id),
      created_at timestamptz NOT NULL DEFAULT now(),
      balance_before bigint NOT NULL CHECK (balance_before >= 0),
      delta bigint NOT NULL,
      balance_after bigint NOT NULL CHECK (balance_after >= 0),
      reason text NOT NULL,
      match_id text,
      game_type text,
      settlement_id text,
      idempotency_key text UNIQUE,
      CHECK (balance_after = balance_before + delta)
    )`);
    await this.pool.query('CREATE INDEX IF NOT EXISTS point_ledger_user_idx ON point_ledger (user_id, created_at)');
    // v1.7.0: insertion order for the lobby history. Rows of one settlement share created_at (transaction
    // time), so paging needs a real sequence. Additive: existing rows are backfilled, nothing is rewritten.
    await this.pool.query('ALTER TABLE point_ledger ADD COLUMN IF NOT EXISTS seq bigserial');
    await this.pool.query('CREATE INDEX IF NOT EXISTS point_ledger_user_seq_idx ON point_ledger (user_id, seq DESC)');
    await this.pool.query(`CREATE TABLE IF NOT EXISTS point_settlements (
      settlement_id text PRIMARY KEY,
      match_id text,
      game_type text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      result jsonb NOT NULL
    )`);
    await this.pool.query("CREATE INDEX IF NOT EXISTS point_settlements_op_idx ON point_settlements (game_type, created_at) WHERE game_type IN ('op_start', 'op')"); /* (1.10.470 공용 틀: pendingOps / pruneOps -- a small partial index) */
    /* (serverperf 2·3: openEntries every minute, islandBuy's pending undo -- each read the whole table; the same words as their WHERE, or the index is not used) */
    await this.pool.query("CREATE INDEX IF NOT EXISTS point_settlements_open_idx ON point_settlements (created_at) WHERE result->>'kind' = 'entry' AND (result->>'closed') IS NULL");
    await this.pool.query("CREATE INDEX IF NOT EXISTS point_settlements_undo_idx ON point_settlements ((result->>'userId')) WHERE settlement_id LIKE 'island_discard_undo:%'");
    // v1.7.30 skins: what an account owns (once, for good) and what it has equipped per game and slot.
    await this.pool.query(`CREATE TABLE IF NOT EXISTS skin_owned (
      user_id text NOT NULL,
      skin_id text NOT NULL,
      price bigint NOT NULL,
      acquired_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, skin_id)
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS skin_equipped (
      user_id text NOT NULL,
      game text NOT NULL,
      slot text NOT NULL,
      skin_id text NOT NULL,
      PRIMARY KEY (user_id, game, slot)
    )`);
    // v1.9.4 상시 등반 도전: a day's best and what it paid, a week's best per account.
    await this.pool.query(`CREATE TABLE IF NOT EXISTS climb_days (
      user_id text NOT NULL,
      day text NOT NULL,
      best integer NOT NULL CHECK (best BETWEEN 0 AND 3000),
      paid bigint NOT NULL CHECK (paid >= 0),
      PRIMARY KEY (user_id, day)
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS climb_weeks (
      week text NOT NULL,
      user_id text NOT NULL,
      best integer NOT NULL CHECK (best BETWEEN 0 AND 3000),
      name text NOT NULL DEFAULT '',
      reached_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (week, user_id)
    )`);
    // v1.10.5 기부 동상: each account's total of a week and when it reached that total (earlier wins a tie).
    await this.pool.query(`CREATE TABLE IF NOT EXISTS donation_weeks (
      week text NOT NULL,
      user_id text NOT NULL,
      total bigint NOT NULL CHECK (total >= 0),
      name text NOT NULL DEFAULT '',
      reached_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (week, user_id)
    )`);
    // v1.10.7 게임 아일랜드 당일 위치: the last island spot of each account and its Asia/Seoul day (one row per account).
    await this.pool.query(`CREATE TABLE IF NOT EXISTS plaza_spots (
      user_id text PRIMARY KEY,
      day text NOT NULL,
      x real NOT NULL,
      z real NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    // v1.10.10 이벤트 인벤토리: what each account carries (one row per stack or unique item) and what the island paid it
    // each Asia/Seoul day (the daily limit).
    await this.pool.query(`CREATE TABLE IF NOT EXISTS island_bags (
      user_id text NOT NULL,
      entry_id text NOT NULL,
      item_id text NOT NULL,
      qty integer NOT NULL CHECK (qty > 0),
      meta jsonb,
      PRIMARY KEY (user_id, entry_id)
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS island_days (
      user_id text NOT NULL,
      day text NOT NULL,
      earned bigint NOT NULL CHECK (earned >= 0),
      PRIMARY KEY (user_id, day)
    )`);
    // v1.10.31 잡초 채집·주간 생활활동: the weeds' one state document, and each account's life activities per week
    await this.pool.query(`CREATE TABLE IF NOT EXISTS island_world (
      key text PRIMARY KEY,
      value jsonb NOT NULL
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS resident_affinity (
      user_id text NOT NULL,
      resident integer NOT NULL,
      points integer NOT NULL DEFAULT 0,
      last_talk text,
      PRIMARY KEY (user_id, resident)
    )`); // v1.10.91 주민 호감도 (new table)
    await this.pool.query(`CREATE TABLE IF NOT EXISTS island_plants (
      id text PRIMARY KEY,
      owner text NOT NULL,
      kind text NOT NULL CHECK (kind IN ('flower', 'tree')),
      color text,
      x double precision NOT NULL,
      z double precision NOT NULL,
      planted_at bigint NOT NULL,
      fertilized_at bigint
    )`); // B 45 꽃·나무 심기 (new table)
    await this.pool.query(`CREATE TABLE IF NOT EXISTS island_weeks (
      user_id text NOT NULL,
      week text NOT NULL,
      count integer NOT NULL CHECK (count >= 0),
      paid boolean NOT NULL DEFAULT false,
      PRIMARY KEY (user_id, week)
    )`);
    // v1.10.9 작명소: each account's last paid nickname change (the 24-hour wait counts from it).
    await this.pool.query(`CREATE TABLE IF NOT EXISTS nickname_changes (
      user_id text PRIMARY KEY,
      name text NOT NULL,
      changed_at timestamptz NOT NULL
    )`);
    // v1.7.16 daily missions: one small JSON document per account and Asia/Seoul day.
    await this.pool.query(`CREATE TABLE IF NOT EXISTS mission_days (
      user_id text NOT NULL,
      day text NOT NULL,
      doc jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, day)
    )`);
    // v1.10.37 연계 퀘스트 (one document per account and week) and 혼자 게임 records (best time and clears per level)
    await this.pool.query(`CREATE TABLE IF NOT EXISTS quest_weeks (
      user_id text NOT NULL,
      week text NOT NULL,
      doc jsonb NOT NULL,
      PRIMARY KEY (user_id, week)
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS solo_records (
      user_id text NOT NULL,
      game text NOT NULL,
      level text NOT NULL,
      best_ms bigint NOT NULL,
      clears integer NOT NULL,
      PRIMARY KEY (user_id, game, level)
    )`);
    // v1.10.250 기록의 탑: each week's best per account, game and level, and when it was set (the earlier leads a tie)
    await this.pool.query(`CREATE TABLE IF NOT EXISTS solo_weekly (
      week text NOT NULL,
      user_id text NOT NULL,
      game text NOT NULL,
      level text NOT NULL,
      best_ms bigint NOT NULL,
      at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (week, game, level, user_id)
    )`);
    await this.pool.query('ALTER TABLE solo_records ADD COLUMN IF NOT EXISTS best_at timestamptz');
    // v1.10.68 순발력 게임: the points paid from them per account and Seoul day (the daily cap)
    await this.pool.query(`CREATE TABLE IF NOT EXISTS solo_daily (
      user_id text NOT NULL,
      day text NOT NULL,
      paid bigint NOT NULL,
      PRIMARY KEY (user_id, day)
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS herosurv_best (
      board text NOT NULL,
      user_id text NOT NULL,
      name text NOT NULL,
      score bigint NOT NULL,
      duration_ms integer NOT NULL,
      meta jsonb NOT NULL,
      at timestamptz NOT NULL,
      PRIMARY KEY (board, user_id)
    )`);
    await this.pool.query(`CREATE TABLE IF NOT EXISTS island_dex (
      user_id text NOT NULL,
      entry text NOT NULL,
      count integer NOT NULL,
      first_at bigint NOT NULL,
      PRIMARY KEY (user_id, entry)
    )`);
    await this.resetEconomy();
  }

  // v1.10.35: see ECONOMY_RESET -- one transaction: the marker row is claimed first, so two starting instances never
  // both reset; every account with points gets its ledger row and goes to 0
  async resetEconomy() {
    const result = await this.#tx(async (client) => {
      const claim = await client.query(`INSERT INTO island_world (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING RETURNING key`, [ECONOMY_RESET, JSON.stringify({ at: new Date().toISOString() })]);
      if (claim.rowCount === 0) return { applied: false };
      const rows = (await client.query('SELECT user_id, balance FROM point_accounts ORDER BY user_id FOR UPDATE')).rows;
      for (const r of rows) {
        await this.#insertLedger(client, { userId: r.user_id, before: Number(r.balance), delta: -Number(r.balance), reason: 'economy_reset', key: `${ECONOMY_RESET}:${r.user_id}` });
        await client.query('UPDATE point_accounts SET balance = 0, updated_at = now() WHERE user_id = $1', [r.user_id]);
      }
      await client.query(`UPDATE island_world SET value = $2::jsonb WHERE key = $1`, [ECONOMY_RESET, JSON.stringify({ at: new Date().toISOString(), accounts: rows.length })]);
      return { applied: true, accounts: rows.length };
    });
    if (result.applied) this.cache.clear();
    return result;
  }

  async #tx(fn) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const value = await fn(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async #ensure(client, userId) {
    const inserted = await client.query(`INSERT INTO point_accounts (user_id, balance) VALUES ($1, $2)
      ON CONFLICT (user_id) DO NOTHING RETURNING balance`, [userId, this.initialGrant]);
    if (inserted.rowCount === 1) {
      if (this.initialGrant > 0) await client.query(`INSERT INTO point_ledger (id, user_id, balance_before, delta, balance_after, reason, idempotency_key)
        VALUES ($1, $2, 0, $3, $3, 'initial_grant', $4)`, [crypto.randomUUID(), userId, this.initialGrant, `initial:${userId}`]);
      return true;
    }
    return false;
  }

  async #lockBalances(client, ids) {
    const rows = await client.query('SELECT user_id, balance FROM point_accounts WHERE user_id = ANY($1::text[]) ORDER BY user_id FOR UPDATE', [ids]);
    return Object.fromEntries(rows.rows.map(row => [row.user_id, Number(row.balance)]));
  }

  async ensureAccount(userId) {
    assertUser(userId);
    return this.#tx(async (client) => {
      const created = await this.#ensure(client, userId);
      const balance = (await this.#lockBalances(client, [userId]))[userId];
      this.cache.set(userId, balance);
      return { balance, created };
    });
  }

  async getAccount(userId, now = Date.now()) {
    const { balance } = await this.ensureAccount(userId);
    const date = kstDate(now);
    const claimed = await this.pool.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [`attendance:${userId}:${date}`]);
    return { balance, attendance: { date, claimed: claimed.rowCount === 1 } };
  }

  async attendanceDays(userId, month) { // (창 2단계 출석 도장 카드)
    assertUser(userId); const prefix = `attendance:${userId}:${month}-`;
    const rows = await this.pool.query("SELECT idempotency_key FROM point_ledger WHERE user_id = $1 AND reason = 'daily_attendance' AND idempotency_key LIKE $2", [userId, `${prefix.replace(/[%_\\]/g, '\\$&')}%`]);
    return rows.rows.map((r) => Number(r.idempotency_key.slice(prefix.length))).filter(Number.isInteger).sort((a, b) => a - b);
  }
  async economyStats(days = 14, now = Date.now()) { // (경제 점검 ⑥-E) the 관리자 「경제」 card's numbers
    const accounts = (await this.pool.query('SELECT a.user_id, a.balance, COALESCE(b.deposit, 0) AS deposit FROM point_accounts a LEFT JOIN bank_deposits b USING (user_id)')).rows
      .map((r) => ({ userId: r.user_id, balance: Number(r.balance), deposit: Number(r.deposit) }));
    const rows = (await this.pool.query(`SELECT to_char(created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS day, reason, SUM(GREATEST(delta, 0))::bigint AS inflow, SUM(GREATEST(-delta, 0))::bigint AS outflow
      FROM point_ledger WHERE created_at >= $1 GROUP BY 1, 2`, [new Date(now - days * 86400000)])).rows;
    const active7 = Number((await this.pool.query('SELECT COUNT(DISTINCT user_id) AS n FROM point_ledger WHERE created_at >= $1', [new Date(now - 7 * 86400000)])).rows[0]?.n || 0); // (v1.10.321: see the JSON store)
    const t = (await this.pool.query('SELECT (SELECT COALESCE(SUM(amount), 0) FROM tax_bills)::bigint AS bills, (SELECT COALESCE(SUM(debt), 0) FROM tax_debts WHERE debt > 0)::bigint AS debt')).rows[0] || {};
    const paid = (await this.pool.query('SELECT day, paid FROM bank_interest_days WHERE day >= $1', [kstDate(now - days * 86400000)])).rows; /* (1.10.330) */
    const taxed = (await this.pool.query('SELECT day, paid FROM bank_tax_days WHERE day >= $1', [kstDate(now - days * 86400000)])).rows; /* (improve 6) */
    const issued = (await this.pool.query('SELECT day, SUM(tax)::bigint AS tax FROM tax_days WHERE day >= $1 GROUP BY day', [kstDate(now - days * 86400000)])).rows; /* (3-2: see the JSON store) */
    return economyStatsView(accounts, rows.map((r) => ({ day: r.day, reason: r.reason, in: Number(r.inflow), out: Number(r.outflow) })), { active7, tax: { bills: Number(t.bills || 0), debt: Number(t.debt || 0) }, interestPaid: Object.fromEntries(paid.map((r) => [r.day, Number(r.paid)])), depositTax: Object.fromEntries(taxed.map((r) => [r.day, Number(r.paid)])), taxIssued: Object.fromEntries(issued.filter((r) => Number(r.tax) > 0).map((r) => [r.day, Number(r.tax)])) });
  }
  async holdings() { // (293: see the JSON store)
    const rows = (await this.pool.query('SELECT a.user_id, a.balance + COALESCE(b.deposit, 0) AS points FROM point_accounts a LEFT JOIN bank_deposits b USING (user_id)')).rows;
    return Object.fromEntries(rows.map((r) => [r.user_id, Number(r.points)]));
  }
  async attendanceDates(userId, client = this.pool) { // (경제 점검 ⑥-C) every day attended, 'YYYY-MM-DD'
    assertUser(userId);
    const rows = await client.query("SELECT idempotency_key FROM point_ledger WHERE user_id = $1 AND reason = 'daily_attendance' AND idempotency_key LIKE $2", [userId, `${attendancePrefix(userId).replace(/[%_\\]/g, '\\$&')}%`]);
    return attendanceDatesOf(rows.rows.map((r) => r.idempotency_key), userId);
  }

  // v1.10.85 예금 (see the JSON store): the account row locked, the deposit brought up to today in the same transaction
  async #bankRow(client, userId, today) {
    await this.#ensure(client, userId);
    const balance = (await this.#lockBalances(client, [userId]))[userId];
    const row = (await client.query('SELECT deposit, day FROM bank_deposits WHERE user_id = $1', [userId])).rows[0];
    const visit = (await client.query('SELECT day FROM bank_visits WHERE user_id = $1', [userId])).rows[0]?.day || VISIT_SINCE;
    const day = bankDay(row?.day, today); const deposit = bankAccrue(row ? Number(row.deposit) : 0, row?.day || day, day, visit);
    if (row && deposit > Number(row.deposit)) await client.query('INSERT INTO bank_interest_days (day, paid) VALUES ($1, $2) ON CONFLICT (day) DO UPDATE SET paid = bank_interest_days.paid + $2', [day, deposit - Number(row.deposit)]); /* (1.10.330: see accrueOn) */
    await client.query(`INSERT INTO bank_deposits (user_id, deposit, day) VALUES ($1, $2, $3)
      ON CONFLICT (user_id) DO UPDATE SET deposit = $2, day = $3`, [userId, deposit, day]);
    return { balance, deposit };
  }
  async visitDayOf(userId) { assertUser(userId); return (await this.pool.query('SELECT day FROM bank_visits WHERE user_id = $1', [userId])).rows[0]?.day || null; } /* (454) */
  async noteVisit(userId, now = Date.now()) {
    assertUser(userId); const today = kstDate(now);
    return this.#tx(async (client) => {
      await this.#bankRow(client, userId, today); // (counted on the old visit day first)
      const was = (await client.query('SELECT day FROM bank_visits WHERE user_id = $1 FOR UPDATE', [userId])).rows[0]?.day || null; /* (454: the day before this visit) */
      await client.query('INSERT INTO bank_visits (user_id, day) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET day = $2', [userId, today]);
      return was;
    });
  }
  async bankView(userId, now = Date.now()) {
    assertUser(userId);
    return this.#tx(async (client) => ({ ...(await this.#bankRow(client, userId, kstDate(now))) }));
  }
  // v1.10.86 주민세 (see the JSON store): the day claimed first (one per account and day), all in one transaction
  async taxCollect(userId, day) {
    assertUser(userId); const key = `tax:${userId}:${day}`;
    return this.#tx(async (client) => {
      const { balance, deposit } = await this.#bankRow(client, userId, day);
      const debtWas = Number((await client.query('SELECT debt FROM tax_debts WHERE user_id = $1 FOR UPDATE', [userId])).rows[0]?.debt || 0);
      const rest = restingOn((await client.query('SELECT day FROM bank_visits WHERE user_id = $1', [userId])).rows[0]?.day, day); /* (454 휴식 보호: the day claimed, no tax) */
      const claimed = await client.query('INSERT INTO tax_days (user_id, day, tax) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING day', [userId, day, rest ? 0 : taxSplit(balance, deposit).tax]);
      if (!claimed.rowCount || rest) return { applied: false, ...(rest && claimed.rowCount ? { rest: true } : {}), debt: debtWas, bills: await this.#bills(client, userId) };
      // (고지서: the bills past their due day owed first, then the day's bill -- see the JSON store)
      const overdue = (await client.query('DELETE FROM tax_bills WHERE user_id = $1 AND due < $2 RETURNING amount', [userId, day])).rows.reduce((n, r) => n + Number(r.amount), 0);
      const debt = Math.min(TAX_DEBT_MAX, debtWas + overdue);
      const pending = (await this.#bills(client, userId)).reduce((n, b) => n + b.amount, 0);
      const t = taxIssue(balance, deposit, debt, pending);
      if (t.fromWallet) { await this.#insertLedger(client, { userId, before: balance, delta: -t.fromWallet, reason: 'resident_tax', key }); await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, balance - t.fromWallet]); }
      if (t.fromDeposit) { await client.query('UPDATE bank_deposits SET deposit = deposit - $2 WHERE user_id = $1', [userId, t.fromDeposit]); await this.#depositTax(client, day, t.fromDeposit); }
      if (t.bill > 0) await client.query('INSERT INTO tax_bills (user_id, day, amount, due) VALUES ($1, $2, $3, $4)', [userId, day, t.bill, taxDueOf(day)]);
      await client.query('INSERT INTO tax_debts (user_id, debt) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET debt = $2', [userId, debt]);
      this.cache.set(userId, balance - t.fromWallet);
      return { applied: true, ...t, overdue, balance: balance - t.fromWallet, deposit: deposit - t.fromDeposit, debt, bills: await this.#bills(client, userId) };
    });
  }
  async #depositTax(client, day, amount) { await client.query('INSERT INTO bank_tax_days (day, paid) VALUES ($1, $2) ON CONFLICT (day) DO UPDATE SET paid = bank_tax_days.paid + $2', [day, amount]); } /* (improve 6) */
  async #bills(client, userId, lock = false) { return (await client.query(`SELECT day, amount, due FROM tax_bills WHERE user_id = $1 ORDER BY day${lock ? ' FOR UPDATE' : ''}`, [userId])).rows.map((r) => ({ day: r.day, amount: Number(r.amount), due: r.due })); }
  async taxBills(userId) {
    assertUser(userId);
    return this.#tx(async (client) => ({ bills: await this.#bills(client, userId), debt: Number((await client.query('SELECT debt FROM tax_debts WHERE user_id = $1', [userId])).rows[0]?.debt || 0) }));
  }
  async taxBillPay(userId, requestId, now = Date.now(), { days = null, debt = false } = {}) {
    assertUser(userId); const key = `taxbill:${userId}:${requestId}`;
    return this.#tx(async (client) => {
      const { balance, deposit } = await this.#bankRow(client, userId, kstDate(now));
      const owed = Number((await client.query('SELECT debt FROM tax_debts WHERE user_id = $1 FOR UPDATE', [userId])).rows[0]?.debt || 0);
      const bills = await this.#bills(client, userId, true); const pick = bills.filter((b) => !days || days.includes(b.day));
      const owe = pick.reduce((n, b) => n + b.amount, 0) + (debt ? owed : 0);
      const view = (extra, after = {}) => ({ ...extra, balance: after.balance ?? balance, deposit: after.deposit ?? deposit, debt: after.debt ?? owed, bills: after.bills ?? bills });
      if ((await client.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [key])).rowCount) return view({ applied: false, paid: 0 });
      if (!owe) return view({ applied: false, paid: 0, reason: 'none' });
      if (balance + deposit < owe) return view({ applied: false, paid: 0, reason: 'insufficient' });
      const fromWallet = Math.min(balance, owe);
      await this.#insertLedger(client, { userId, before: balance, delta: -fromWallet, reason: 'tax_payment', key }); // (always: the request's once-only mark)
      if (fromWallet) await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, balance - fromWallet]);
      if (owe > fromWallet) { await client.query('UPDATE bank_deposits SET deposit = deposit - $2 WHERE user_id = $1', [userId, owe - fromWallet]); await this.#depositTax(client, kstDate(now), owe - fromWallet); }
      if (pick.length) await client.query('DELETE FROM tax_bills WHERE user_id = $1 AND day = ANY($2::text[])', [userId, pick.map((b) => b.day)]);
      if (debt && owed) await client.query('UPDATE tax_debts SET debt = 0 WHERE user_id = $1', [userId]);
      this.cache.set(userId, balance - fromWallet);
      return view({ applied: true, paid: owe }, { balance: balance - fromWallet, deposit: deposit - (owe - fromWallet), debt: debt ? 0 : owed, bills: bills.filter((b) => !pick.includes(b)) });
    });
  }
  async taxLastDay() { return (await this.pool.query('SELECT max(day) AS day FROM tax_days')).rows[0]?.day || null; }
  async pardonOldDebt(now = Date.now()) {
    const cutoff = pardonCutoff(now);
    return this.#tx(async (client) => {
      const claim = await client.query('INSERT INTO island_world (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING RETURNING key', [`world:${PARDON_454}`, JSON.stringify({ at: new Date().toISOString() })]);
      if (!claim.rowCount) return { applied: false };
      const rows = (await client.query(`SELECT d.user_id, d.debt, COALESCE((SELECT SUM(t.tax) FROM tax_days t WHERE t.user_id = d.user_id AND t.day >= $1 AND t.day <= $2), 0)::bigint AS since
        FROM tax_debts d WHERE d.debt > 0 ORDER BY d.user_id FOR UPDATE`, [PARDON_SINCE, cutoff])).rows;
      let accounts = 0; let forgiven = 0; const cleared = [];
      for (const r of rows) { const off = pardonOf(Number(r.debt), Number(r.since)); if (!off) continue; await client.query('UPDATE tax_debts SET debt = debt - $2 WHERE user_id = $1', [r.user_id, off]); accounts += 1; forgiven += off; if (off === Number(r.debt)) cleared.push(r.user_id); }
      await client.query('UPDATE island_world SET value = $2::jsonb WHERE key = $1', [`world:${PARDON_454}`, JSON.stringify({ at: new Date().toISOString(), accounts, forgiven })]);
      return { applied: true, accounts, forgiven, cleared };
    });
  }
  async taxDebts() { return Object.fromEntries((await this.pool.query('SELECT user_id, debt FROM tax_debts WHERE debt > 0')).rows.map((r) => [r.user_id, Number(r.debt)])); }
  async taxPay(userId, requestId, now = Date.now()) {
    assertUser(userId); const key = `taxpay:${userId}:${requestId}`;
    return this.#tx(async (client) => {
      const { balance, deposit } = await this.#bankRow(client, userId, kstDate(now));
      const debt = Number((await client.query('SELECT debt FROM tax_debts WHERE user_id = $1 FOR UPDATE', [userId])).rows[0]?.debt || 0);
      if (!debt || (await client.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [key])).rowCount) return { applied: false, paid: 0, balance, deposit, debt };
      const fromWallet = Math.min(balance, debt); const fromDeposit = Math.min(deposit, debt - fromWallet);
      if (!fromWallet && !fromDeposit) return { applied: false, paid: 0, balance, deposit, debt };
      await this.#insertLedger(client, { userId, before: balance, delta: -fromWallet, reason: 'tax_payment', key }); // (always: the request's once-only mark, a deposit-only payment too -- Codex review)
      if (fromWallet) await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, balance - fromWallet]);
      if (fromDeposit) { await client.query('UPDATE bank_deposits SET deposit = deposit - $2 WHERE user_id = $1', [userId, fromDeposit]); await this.#depositTax(client, kstDate(now), fromDeposit); }
      await client.query('UPDATE tax_debts SET debt = $2 WHERE user_id = $1', [userId, debt - fromWallet - fromDeposit]);
      this.cache.set(userId, balance - fromWallet);
      return { applied: true, paid: fromWallet + fromDeposit, balance: balance - fromWallet, deposit: deposit - fromDeposit, debt: debt - fromWallet - fromDeposit };
    });
  }
  async bankMove(userId, amount, requestId, now = Date.now()) {
    assertUser(userId); const key = bankKey(userId, requestId);
    if (!Number.isSafeInteger(amount) || amount === 0) throw new RangeError('Invalid bank amount');
    return this.#tx(async (client) => {
      const { balance, deposit } = await this.#bankRow(client, userId, kstDate(now));
      if ((await client.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [key])).rowCount) return { applied: false, balance, deposit };
      const refused = bankRefused(amount, balance, deposit);
      if (refused) return { applied: false, reason: refused, balance, deposit };
      await this.#insertLedger(client, { userId, before: balance, delta: -amount, reason: amount > 0 ? 'bank_deposit' : 'bank_withdraw', key });
      await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, balance - amount]);
      await client.query('UPDATE bank_deposits SET deposit = $2 WHERE user_id = $1', [userId, deposit + amount]);
      this.cache.set(userId, balance - amount);
      return { applied: true, balance: balance - amount, deposit: deposit + amount };
    });
  }

  async claimAttendance(userId, now = Date.now()) {
    assertUser(userId);
    const date = kstDate(now);
    const key = `attendance:${userId}:${date}`;
    return this.#tx(async (client) => {
      await this.#ensure(client, userId);
      const balance = (await this.#lockBalances(client, [userId]))[userId];
      const exists = await client.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [key]);
      if (exists.rowCount) { this.cache.set(userId, balance); return { granted: false, balance, date }; }
      const streak = attendanceStreak(new Set([...(await this.attendanceDates(userId, client)), date]), date); const amount = attendanceAmount(streak);
      await client.query(`INSERT INTO point_ledger (id, user_id, balance_before, delta, balance_after, reason, idempotency_key)
        VALUES ($1, $2, $3, $4, $5, 'daily_attendance', $6)`, [crypto.randomUUID(), userId, balance, amount, balance + amount, key]);
      await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, balance + amount]);
      this.cache.set(userId, balance + amount);
      return { granted: true, amount, streak, balance: balance + amount, date };
    });
  }

  async settle(raw) {
    const plan = validateSettlement(raw);
    return this.#tx(async (client) => {
      // Claim the settlement id first: a concurrent duplicate blocks here, then sees the row.
      const claim = await client.query(`INSERT INTO point_settlements (settlement_id, match_id, game_type, result)
        VALUES ($1, $2, $3, '{}'::jsonb) ON CONFLICT (settlement_id) DO NOTHING RETURNING settlement_id`, [plan.settlementId, plan.matchId, plan.gameType]);
      if (claim.rowCount === 0) {
        const existing = await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [plan.settlementId]);
        return { applied: false, ...(existing.rows[0]?.result || {}) };
      }
      const ids = [...new Set(plan.transfers.flatMap(item => [item.from, item.to]))];
      for (const id of ids) await this.#ensure(client, id);
      const balances = await this.#lockBalances(client, ids);
      const results = capTransfers(plan.transfers, balances).map(item => ({ ...item, credited: creditAfterBurn(item.paid, plan.burnPercent) }))
        .map(item => ({ ...item, burned: item.paid - item.credited }));
      const current = { ...balances };
      for (const item of results) {
        if (!item.paid) continue;
        for (const [userId, delta, reason] of [[item.from, -item.paid, 'game_loss'], [item.to, item.credited, 'game_win']]) {
          if (!delta) continue;
          const before = current[userId];
          await client.query(`INSERT INTO point_ledger (id, user_id, balance_before, delta, balance_after, reason, match_id, game_type, settlement_id)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [crypto.randomUUID(), userId, before, delta, before + delta, reason, plan.matchId, plan.gameType, plan.settlementId]);
          current[userId] = before + delta;
        }
      }
      for (const id of ids) await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [id, current[id]]);
      const record = { settlementId: plan.settlementId, matchId: plan.matchId, gameType: plan.gameType, at: new Date().toISOString(), transfers: results, summary: plan.summary,
        burnPercent: plan.burnPercent, burned: results.reduce((sum, item) => sum + item.burned, 0), balancesBefore: balances, balances: current };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.settlementId, JSON.stringify(record)]);
      // The match history row commits (or rolls back) together with the ledger and settlement rows.
      if (plan.match) {
        const table = await client.query("SELECT to_regclass('game_match_history') AS name");
        if (table.rows[0]?.name) {
          await client.query(`INSERT INTO game_match_history (match_id, game_type, played_at, outcomes) VALUES ($1, $2, $3, $4::jsonb)
            ON CONFLICT (match_id) DO NOTHING`, [plan.match.id, plan.match.gameType, plan.match.at, JSON.stringify(plan.match.outcomes)]);
        }
      }
      for (const id of ids) this.cache.set(id, current[id]);
      return { applied: true, ...record };
    });
  }

  async #insertLedger(client, { userId, before, delta, reason, matchId = null, gameType = null, settlementId = null, key = null }) {
    await client.query(`INSERT INTO point_ledger (id, user_id, balance_before, delta, balance_after, reason, match_id, game_type, settlement_id, idempotency_key)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [crypto.randomUUID(), userId, before, delta, before + delta, reason, matchId, gameType, settlementId, key]);
  }

  async hasKey(key) { return (await this.pool.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [String(key)])).rowCount > 0; }
  async hasClaim(claimId) { return (await this.pool.query('SELECT 1 FROM point_settlements WHERE settlement_id = $1', [String(claimId)])).rowCount > 0; } // (v1.10.283: applied claims only -- a refused charge rolls its claim back)

  async #claim(client, id, matchId, gameType) {
    const claim = await client.query(`INSERT INTO point_settlements (settlement_id, match_id, game_type, result)
      VALUES ($1, $2, $3, '{}'::jsonb) ON CONFLICT (settlement_id) DO NOTHING RETURNING settlement_id`, [id, matchId, gameType]);
    if (claim.rowCount === 1) return null;
    const existing = await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [id]);
    return { applied: false, ...(existing.rows[0]?.result || {}) };
  }

  // a request's own (askIds): null when new (its place taken), else what was done then -- under the key of before too, for its own account
  async #asked(client, plan, gameType) {
    const old = (await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [plan.oldId])).rows[0]?.result; /* (ponytail: a read more a request; away once 1.10.626 is weeks old) */
    return old?.userId === plan.userId ? { applied: false, ...old } : this.#claim(client, plan.claimId, null, gameType);
  }

  async chargeEntry(raw) {
    const plan = validateEntry(raw);
    try {
      return await this.#tx(async (client) => {
        const existing = await this.#claim(client, plan.entryId, plan.matchId, plan.gameType);
        if (existing) return existing;
        for (const id of plan.participants) await this.#ensure(client, id);
        const balances = await this.#lockBalances(client, plan.participants);
        const insufficient = plan.participants.filter(id => balances[id] < plan.fee);
        if (insufficient.length) throw new InsufficientPoints(insufficient); // rolls back the claim too
        const current = { ...balances };
        for (const id of plan.participants) {
          await this.#insertLedger(client, { userId: id, before: current[id], delta: -plan.fee, reason: 'game_entry', matchId: plan.matchId, gameType: plan.gameType, settlementId: plan.entryId });
          current[id] -= plan.fee;
          await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [id, current[id]]);
        }
        const record = { kind: 'entry', settlementId: plan.entryId, matchId: plan.matchId, gameType: plan.gameType, at: new Date().toISOString(), fee: plan.fee,
          participants: plan.participants, pool: plan.fee * plan.participants.length, closed: null, summary: { kind: 'entry', fee: plan.fee }, balancesBefore: balances, balances: current };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.entryId, JSON.stringify(record)]);
        for (const id of plan.participants) this.cache.set(id, current[id]);
        return { applied: true, ...record };
      });
    } catch (error) {
      if (error instanceof InsufficientPoints) return { applied: false, insufficient: error.insufficient };
      throw error;
    }
  }

  // Payout and refund both lock the entry row first, so exactly one of them can close it.
  async #closeEntry(client, entryId) {
    const row = await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1 FOR UPDATE', [entryId]);
    const entry = row.rows[0]?.result;
    return entry?.kind === 'entry' ? entry : null;
  }

  async settleEntry({ resultId, entryId, winners = [], burnPercent = ENTRY_BURN_PERCENT }) {
    validId(resultId, 'game-result:'); validId(entryId, 'game-entry:');
    const winnerIds = [...new Set(winners)].filter(validUserId);
    return this.#tx(async (client) => {
      const entry = await this.#closeEntry(client, entryId);
      if (!entry || entry.closed) {
        const done = await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [resultId]);
        return { applied: false, ...(done.rows[0]?.result || {}), closed: entry?.closed || null };
      }
      const existing = await this.#claim(client, resultId, entry.matchId, entry.gameType);
      if (existing) return existing;
      const split = entryPayout(entry, winnerIds, burnPercent);
      const balances = split.winners.length ? await this.#lockBalances(client, split.winners) : {};
      for (const id of split.winners) {
        if (!split.each) break;
        await this.#insertLedger(client, { userId: id, before: balances[id], delta: split.each, reason: 'game_reward', matchId: entry.matchId, gameType: entry.gameType, settlementId: resultId });
        balances[id] += split.each;
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [id, balances[id]]);
      }
      const record = { kind: 'result', settlementId: resultId, entryId, matchId: entry.matchId, gameType: entry.gameType, at: new Date().toISOString(), pool: entry.pool,
        burnPercent, ...split, summary: { kind: 'result', pool: entry.pool, each: split.each, burned: split.burned }, balances };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [resultId, JSON.stringify(record)]);
      await client.query(`UPDATE point_settlements SET result = jsonb_set(result, '{closed}', to_jsonb($2::text)) WHERE settlement_id = $1`, [entryId, resultId]);
      for (const id of split.winners) this.cache.set(id, balances[id]);
      return { applied: true, ...record };
    });
  }

  async refundEntry({ refundId, entryId, reason = 'system' }) {
    validId(refundId, 'game-refund:'); validId(entryId, 'game-entry:');
    return this.#tx(async (client) => {
      const entry = await this.#closeEntry(client, entryId);
      if (!entry || entry.closed) return { applied: false, closed: entry?.closed || null };
      const existing = await this.#claim(client, refundId, entry.matchId, entry.gameType);
      if (existing) return existing;
      const balances = await this.#lockBalances(client, entry.participants);
      for (const id of entry.participants) {
        await this.#insertLedger(client, { userId: id, before: balances[id], delta: entry.fee, reason: 'game_refund', matchId: entry.matchId, gameType: entry.gameType, settlementId: refundId });
        balances[id] += entry.fee;
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [id, balances[id]]);
      }
      const record = { kind: 'refund', settlementId: refundId, entryId, matchId: entry.matchId, gameType: entry.gameType, at: new Date().toISOString(), fee: entry.fee,
        participants: entry.participants, summary: { kind: 'refund', reason: String(reason).slice(0, 40) } };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [refundId, JSON.stringify(record)]);
      await client.query(`UPDATE point_settlements SET result = jsonb_set(result, '{closed}', to_jsonb($2::text)) WHERE settlement_id = $1`, [entryId, refundId]);
      for (const id of entry.participants) this.cache.set(id, balances[id]);
      return { applied: true, ...record };
    });
  }

  async testSpendTo(userId, balance) {
    assertUser(userId);
    return this.#tx(async (client) => {
      await this.#ensure(client, userId);
      const before = (await this.#lockBalances(client, [userId]))[userId];
      const target = Math.max(0, Math.min(before, Math.floor(Number(balance) || 0)));
      await this.#insertLedger(client, { userId, before, delta: target - before, reason: 'test_spend' });
      await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, target]);
      this.cache.set(userId, target);
      return { balance: target };
    });
  }

  async openEntries() {
    const rows = await this.pool.query(`SELECT settlement_id FROM point_settlements
      WHERE result->>'kind' = 'entry' AND (result->>'closed') IS NULL ORDER BY created_at`);
    return rows.rows.map(row => row.settlement_id);
  }

  async adminGrant(raw) {
    const plan = validateGrant(raw);
    return this.#tx(async (client) => {
      const existing = await this.#claim(client, plan.grantId, null, 'admin');
      if (existing) return existing;
      await this.#ensure(client, plan.userId);
      const before = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
      await this.#insertLedger(client, { userId: plan.userId, before, delta: plan.amount, reason: 'admin_grant', settlementId: plan.grantId, key: plan.grantId });
      await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, before + plan.amount]);
      const record = { kind: 'admin_grant', settlementId: plan.grantId, gameType: 'admin', at: new Date().toISOString(), userId: plan.userId, amount: plan.amount,
        balanceBefore: before, balanceAfter: before + plan.amount, summary: { kind: 'admin_grant', category: plan.category, memo: plan.memo } };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.grantId, JSON.stringify(record)]);
      this.cache.set(plan.userId, before + plan.amount);
      return { applied: true, ...record };
    });
  }

  // Same contract as the JSON store: the claim row (unique settlement id), the ledger row (unique
  // idempotency key) and the balance update commit in one transaction; a concurrent second claim waits
  // on the unique claim row and then returns the stored result without paying.
  async claimEvent(raw) {
    const plan = validateEventClaim(raw);
    return this.#tx(async (client) => {
      const existing = await this.#claim(client, plan.claimId, null, 'event');
      if (existing) return existing;
      await this.#ensure(client, plan.userId);
      const before = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
      await this.#insertLedger(client, { userId: plan.userId, before, delta: plan.amount, reason: 'event_reward', settlementId: plan.claimId, key: plan.claimId });
      await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, before + plan.amount]);
      const record = { kind: 'event_reward', settlementId: plan.claimId, gameType: 'event', at: new Date().toISOString(), userId: plan.userId, eventId: plan.eventId, amount: plan.amount,
        balanceBefore: before, balanceAfter: before + plan.amount, summary: { kind: 'event_reward', eventId: plan.eventId, title: plan.title } };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
      this.cache.set(plan.userId, before + plan.amount);
      return { applied: true, ...record };
    });
  }

  async claimedEvents(userId, eventIds) {
    assertUser(userId);
    if (!eventIds.length) return [];
    const rows = await this.pool.query('SELECT settlement_id FROM point_settlements WHERE settlement_id = ANY($1::text[])', [eventIds.map(id => eventClaimId(id, userId))]);
    const claimed = new Set(rows.rows.map(row => row.settlement_id));
    return eventIds.filter(id => claimed.has(eventClaimId(id, userId)));
  }

  // v1.7.16 daily missions (same contract as the JSON store). The account row lock serializes one account's
  // matches; the day document, the payout ledger rows (unique idempotency key / settlement id) and the
  // balance commit in one transaction.
  async #missionDay(client, userId, day, initial = () => newDay(userId, day)) {
    await client.query('INSERT INTO mission_days (user_id, day, doc) VALUES ($1, $2, $3::jsonb) ON CONFLICT (user_id, day) DO NOTHING', [userId, day, JSON.stringify(initial())]);
    return (await client.query('SELECT doc FROM mission_days WHERE user_id = $1 AND day = $2 FOR UPDATE', [userId, day])).rows[0].doc;
  }

  #missionWeek(client, userId, week) { return this.#missionDay(client, userId, `w:${week}`, () => newWeek(week)); }

  async #saveMissionDay(client, userId, day, doc) {
    await client.query('UPDATE mission_days SET doc = $3::jsonb, updated_at = now() WHERE user_id = $1 AND day = $2', [userId, day, JSON.stringify(doc)]);
  }

  async missions(userId, now = Date.now()) {
    assertUser(userId);
    const date = kstDate(now);
    const week = weekStart(date);
    return this.#tx(async (client) => {
      await client.query("DELETE FROM mission_days WHERE user_id = $1 AND regexp_replace(day, '^w:', '') < $2", [userId, kstDate(now - MISSION_KEEP_MS)]);
      const doc = await this.#missionDay(client, userId, date);
      if (migrateRetired(doc)) await this.#saveMissionDay(client, userId, date, doc);
      return { ...dayView(doc), weekly: weekView(await this.#missionWeek(client, userId, week)) };
    });
  }

  async recordMissionMatch(raw, now = Date.now()) {
    const input = validateMissionInput(raw);
    const date = kstDate(now);
    return this.#tx(async (client) => {
      await this.#ensure(client, input.userId);
      let balance = (await this.#lockBalances(client, [input.userId]))[input.userId];
      const week = weekStart(date);
      const doc = await this.#missionDay(client, input.userId, date);
      migrateRetired(doc);
      const weekDoc = await this.#missionWeek(client, input.userId, week);
      const now2 = new Date().toISOString();
      const plan = applyMissionMatch(doc, input, now2);
      const weekPlan = plan.capped ? { changed: false, rewards: [] } : applyWeekMatch(weekDoc, input, now2); // (G-포인트: a capped friendly game)
      if (!plan.changed && !weekPlan.changed) return { applied: false, rewards: [], progress: [], view: dayView(doc), weekly: weekView(weekDoc) };
      if (plan.changed) await this.#saveMissionDay(client, input.userId, date, doc);
      if (weekPlan.changed) await this.#saveMissionDay(client, input.userId, `w:${week}`, weekDoc);
      const paid = [];
      for (const reward of [...plan.rewards, ...weekPlan.rewards]) {
        const claimId = rewardKey(reward, date, input.userId);
        if (await this.#claim(client, claimId, null, 'mission')) continue; // already paid
        const before = balance;
        await this.#insertLedger(client, { userId: input.userId, before, delta: reward.amount, reason: reward.reason, settlementId: claimId, key: claimId });
        balance += reward.amount;
        const record = missionSettlement({ claimId, reward, userId: input.userId, before, after: balance, at: new Date().toISOString() });
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [claimId, JSON.stringify(record)]);
        paid.push(reward);
      }
      if (paid.length) await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [input.userId, balance]);
      this.cache.set(input.userId, balance);
      return { applied: true, rewards: paid, progress: plan.progress, balance, view: dayView(doc), weekly: weekView(weekDoc) };
    });
  }

  async testSetWeekly(userId, counters, now = Date.now()) {
    assertUser(userId);
    const week = weekStart(kstDate(now));
    return this.#tx(async (client) => {
      const doc = await this.#missionWeek(client, userId, week);
      doc.counters = { played: Number(counters.played) || 0, wins: Number(counters.wins) || 0, games: (Array.isArray(counters.games) ? counters.games : []).filter(g => /^[a-z0-9]+$/.test(g)) };
      await this.#saveMissionDay(client, userId, `w:${week}`, doc);
      return weekView(doc);
    });
  }

  async testSetMissions(userId, ids, now = Date.now()) {
    assertUser(userId);
    if (!ids.every(id => missionById(id))) throw new RangeError('Unknown mission');
    const date = kstDate(now);
    return this.#tx(async (client) => {
      const doc = await this.#missionDay(client, userId, date);
      doc.ids = ids;
      await client.query('UPDATE mission_days SET doc = $3::jsonb, updated_at = now() WHERE user_id = $1 AND day = $2', [userId, date, JSON.stringify(doc)]);
      return dayView(doc);
    });
  }

  // Same contract as the JSON store: every claim row (unique settlement id), ledger row (unique idempotency key)
  // and the balance update commit in one transaction; an achievement another request already paid is skipped.
  async grantAchievements(userId, raw) {
    const plans = validateAchievementGrant(userId, raw);
    return this.#tx(async (client) => {
      await this.#ensure(client, userId);
      let balance = (await this.#lockBalances(client, [userId]))[userId];
      const granted = [];
      for (const plan of plans) {
        if (await this.#claim(client, plan.claimId, null, 'achievement')) continue;
        const before = balance;
        await this.#insertLedger(client, { userId, before, delta: plan.amount, reason: 'achievement', settlementId: plan.claimId, key: plan.claimId });
        balance += plan.amount;
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId,
          JSON.stringify(achievementSettlement({ plan, userId, before, after: balance, at: new Date().toISOString() }))]);
        granted.push({ id: plan.id, title: plan.title, amount: plan.amount });
      }
      if (granted.length) await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, balance]);
      this.cache.set(userId, balance);
      return { granted, balance };
    });
  }

  // v1.7.30 skins, same contract as the JSON store. The unique settlement id makes a second purchase of the same
  // skin a no-op (also under concurrency); the balance check happens under the account row lock, and an
  // unaffordable purchase rolls the whole transaction back (nothing is claimed, charged or owned).
  async skinState(userId) {
    assertUser(userId);
    const owned = await this.pool.query('SELECT skin_id FROM skin_owned WHERE user_id = $1 ORDER BY acquired_at, skin_id', [userId]);
    const equipped = await this.pool.query('SELECT game, slot, skin_id FROM skin_equipped WHERE user_id = $1', [userId]);
    const map = {};
    for (const row of equipped.rows) (map[row.game] ||= {})[row.slot] = row.skin_id;
    return { owned: owned.rows.map(row => row.skin_id), equipped: map };
  }

  async buySkin(raw) {
    const plan = validateSkinPurchase(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        if ((await client.query('SELECT 1 FROM skin_owned WHERE user_id = $1 AND skin_id = $2', [plan.userId, plan.skinId])).rowCount) return { applied: false, reason: 'owned', balance }; // (theirs some other way -- a grant, a gift)
        if (await this.#claim(client, plan.claimId, null, 'skin')) return { applied: false, reason: 'owned', balance };
        if (balance < plan.price) throw new SkinInsufficient(balance);
        await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: -plan.price, reason: 'skin_purchase', settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance - plan.price]);
        await client.query('INSERT INTO skin_owned (user_id, skin_id, price) VALUES ($1, $2, $3)', [plan.userId, plan.skinId, plan.price]);
        const record = { kind: 'skin_purchase', settlementId: plan.claimId, gameType: 'skin', at: new Date().toISOString(), userId: plan.userId, amount: plan.price,
          balanceBefore: balance, balanceAfter: balance - plan.price, summary: { kind: 'skin_purchase', skinId: plan.skinId, title: plan.title } };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        this.cache.set(plan.userId, balance - plan.price);
        return { applied: true, balance: balance - plan.price };
      });
    } catch (error) {
      if (error instanceof SkinInsufficient) return { applied: false, reason: 'insufficient', balance: error.balance, price: plan.price };
      throw error;
    }
  }

  async giftSkin(raw) {
    const plan = validateSkinGift(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId); await this.#ensure(client, plan.to);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        if ((await client.query('SELECT 1 FROM skin_owned WHERE user_id = $1 AND skin_id = $2', [plan.to, plan.skinId])).rowCount) return { applied: false, reason: 'owned', balance }; // (theirs some other way -- a grant)
        if (await this.#claim(client, plan.claimId, null, 'skin')) return { applied: false, reason: 'owned', balance };
        if (balance < plan.price) throw new SkinInsufficient(balance);
        await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: -plan.price, reason: 'skin_gift', settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance - plan.price]);
        await client.query('INSERT INTO skin_owned (user_id, skin_id, price) VALUES ($1, $2, $3)', [plan.to, plan.skinId, plan.price]);
        const record = { kind: 'skin_gift', settlementId: plan.claimId, gameType: 'skin', at: new Date().toISOString(), userId: plan.userId, to: plan.to, amount: plan.price,
          balanceBefore: balance, balanceAfter: balance - plan.price, summary: { kind: 'skin_gift', skinId: plan.skinId, title: plan.title } };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        this.cache.set(plan.userId, balance - plan.price);
        return { applied: true, balance: balance - plan.price };
      });
    } catch (error) {
      if (error instanceof SkinInsufficient) return { applied: false, reason: 'insufficient', balance: error.balance, price: plan.price };
      throw error;
    }
  }

  async setAvatarGender(raw) {
    const plan = validateGender(raw);
    return this.#tx(async (client) => {
      const inserted = await client.query(`INSERT INTO skin_equipped (user_id, game, slot, skin_id) VALUES ($1, 'avatar', 'gender', $2)
        ON CONFLICT (user_id, game, slot) DO NOTHING`, [plan.userId, plan.gender]);
      const rows = await client.query('SELECT game, slot, skin_id FROM skin_equipped WHERE user_id = $1', [plan.userId]);
      const map = {};
      for (const row of rows.rows) (map[row.game] ||= {})[row.slot] = row.skin_id;
      return { ok: true, gender: map.avatar?.gender, chosen: inserted.rowCount === 1, equipped: map };
    });
  }

  async grantTransformations(sets) { // v1.10.91 (see the JSON store)
    return this.#tx(async (client) => {
      const granted = [];
      for (const s of sets) {
        const parts = Object.values(s.items);
        const users = (await client.query(`SELECT user_id FROM skin_owned WHERE skin_id = ANY($1::text[]) GROUP BY user_id HAVING count(DISTINCT skin_id) = $2
          AND user_id NOT IN (SELECT user_id FROM skin_owned WHERE skin_id = $3)`, [parts, parts.length, s.tf])).rows.map((r) => r.user_id);
        for (const userId of users) {
          await client.query('INSERT INTO skin_owned (user_id, skin_id, price) VALUES ($1, $2, 0) ON CONFLICT DO NOTHING', [userId, s.tf]); granted.push({ userId, tf: s.tf });
          const worn = (await client.query(`SELECT slot, skin_id FROM skin_equipped WHERE user_id = $1 AND game = 'avatar'`, [userId])).rows; const on = Object.fromEntries(worn.map((r) => [r.slot, r.skin_id]));
          if (!on.transform && Object.entries(s.items).every(([slot, id]) => on[slot] === id)) await client.query(`INSERT INTO skin_equipped (user_id, game, slot, skin_id) VALUES ($1, 'avatar', 'transform', $2) ON CONFLICT DO NOTHING`, [userId, s.tf]);
        }
      }
      return { granted };
    });
  }

  async refundSkins(skinIds, reason = 'ip_skin_refund') { // v1.10.90 IP 스킨 정리 (see the JSON store)
    return this.#tx(async (client) => {
      const rows = (await client.query('SELECT user_id, skin_id, price FROM skin_owned WHERE skin_id = ANY($1::text[]) ORDER BY user_id, skin_id FOR UPDATE', [skinIds])).rows; const refunded = [];
      for (const r of rows) {
        const price = Math.max(0, Number(r.price) || 0); const key = `${reason}:${r.skin_id}:${r.user_id}`;
        if ((await client.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [key])).rowCount) continue; // refunded once already (a skin bought again stays a sale)
        await this.#ensure(client, r.user_id); const balance = (await this.#lockBalances(client, [r.user_id]))[r.user_id];
        if (price) { await this.#insertLedger(client, { userId: r.user_id, before: balance, delta: price, reason, key }); await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [r.user_id, balance + price]); this.cache.set(r.user_id, balance + price); }
        refunded.push({ userId: r.user_id, skinId: r.skin_id, price });
      }
      await client.query('DELETE FROM skin_owned WHERE skin_id = ANY($1::text[])', [skinIds]);
      await client.query('DELETE FROM skin_equipped WHERE skin_id = ANY($1::text[])', [skinIds]);
      return { refunded };
    });
  }

  async grantFreeSkins(userId, skinIds) { // (334 A 점검용 변신 옷, see the JSON store)
    assertUser(userId);
    const r = await this.pool.query('INSERT INTO skin_owned (user_id, skin_id, price) SELECT $1, unnest($2::text[]), 0 ON CONFLICT (user_id, skin_id) DO NOTHING RETURNING skin_id', [userId, skinIds]);
    return r.rows.map((row) => row.skin_id);
  }
  async removeSkins(userId, skinIds) {
    assertUser(userId);
    return this.#tx(async (client) => {
      const gone = (await client.query('DELETE FROM skin_owned WHERE user_id = $1 AND skin_id = ANY($2::text[]) AND price = 0 RETURNING skin_id', [userId, skinIds])).rows.map((r) => r.skin_id); /* (Codex 521~530 A1: only those given free) */
      await client.query('DELETE FROM skin_equipped WHERE user_id = $1 AND skin_id = ANY($2::text[])', [userId, gone]);
      return true;
    });
  }

  async equipSkin(raw) {
    const plan = validateSkinEquip(raw);
    return this.#tx(async (client) => {
      if (plan.game === 'avatar') { // serialize full-set checks with avatar equip/unequip and paid look edits
        await this.#lockBalances(client, [plan.userId]);
      }
      if (plan.skinId) {
        const owns = plan.free ? { rowCount: 1 } : await client.query('SELECT 1 FROM skin_owned WHERE user_id = $1 AND skin_id = $2', [plan.userId, plan.skinId]);
        if (!owns.rowCount) return { ok: false, reason: 'not-owned' };
        await client.query(`INSERT INTO skin_equipped (user_id, game, slot, skin_id) VALUES ($1, $2, $3, $4)
          ON CONFLICT (user_id, game, slot) DO UPDATE SET skin_id = EXCLUDED.skin_id`, [plan.userId, plan.game, plan.slot, plan.skinId]);
      } else {
        await client.query('DELETE FROM skin_equipped WHERE user_id = $1 AND game = $2 AND slot = $3', [plan.userId, plan.game, plan.slot]);
      }
      const rows = await client.query('SELECT game, slot, skin_id FROM skin_equipped WHERE user_id = $1', [plan.userId]);
      const map = {};
      for (const row of rows.rows) (map[row.game] ||= {})[row.slot] = row.skin_id;
      return { ok: true, equipped: map };
    });
  }

  async setAvatarTransformation(raw) {
    const plan = validateTransformation(raw);
    return this.#tx(async (client) => {
      await this.#lockBalances(client, [plan.userId]);
      const owned = await client.query('SELECT skin_id FROM skin_owned WHERE user_id = $1', [plan.userId]);
      const rows = await client.query('SELECT game, slot, skin_id FROM skin_equipped WHERE user_id = $1', [plan.userId]);
      const equipped = {};
      for (const row of rows.rows) (equipped[row.game] ||= {})[row.slot] = row.skin_id;
      const reason = transformationRefusal(plan, new Set(owned.rows.map(row => row.skin_id)), equipped.avatar);
      if (reason) return { ok: false, reason };
      await client.query(`INSERT INTO skin_equipped (user_id, game, slot, skin_id) VALUES ($1, 'avatar', $2, $3)
        ON CONFLICT (user_id, game, slot) DO UPDATE SET skin_id = EXCLUDED.skin_id`, [plan.userId, plan.slot, plan.mode]);
      equipped.avatar[plan.slot] = plan.mode;
      return { ok: true, equipped };
    });
  }

  async grantedAchievements(userId, ids) {
    assertUser(userId);
    if (!ids.length) return [];
    const rows = await this.pool.query('SELECT settlement_id FROM point_settlements WHERE settlement_id = ANY($1::text[])', [ids.map(id => achievementClaimId(id, userId))]);
    const paid = new Set(rows.rows.map(row => row.settlement_id));
    return ids.filter(id => paid.has(achievementClaimId(id, userId)));
  }

  cachedBalance(userId) { return this.cache.has(userId) ? this.cache.get(userId) : null; }

  // v1.9.4 상시 등반 도전 (PostgreSQL): same rules as the JSON store, one transaction per finished climb.
  async climbStatus(userId, now) {
    assertUser(userId);
    const date = kstDate(now); const week = climbWeekOf(now);
    const day = await this.pool.query('SELECT best, paid FROM climb_days WHERE user_id = $1 AND day = $2', [userId, date]);
    const weekRow = await this.pool.query('SELECT best FROM climb_weeks WHERE week = $1 AND user_id = $2', [week, userId]);
    return { date, week, today: { best: Number(day.rows[0]?.best || 0), paid: Number(day.rows[0]?.paid || 0) }, weekBest: Number(weekRow.rows[0]?.best || 0) };
  }

  async recordClimb(raw, now) {
    const plan = validateClimbRecord(raw);
    const date = kstDate(now); const week = climbWeekOf(now);
    const endKey = `climb_end:${plan.climbId}`;
    return this.#tx(async (client) => {
      const existing = await this.#claim(client, endKey, null, 'climb');
      if (existing) return existing;
      await this.#ensure(client, plan.userId);
      let balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
      await client.query('INSERT INTO climb_days (user_id, day, best, paid) VALUES ($1, $2, 0, 0) ON CONFLICT DO NOTHING', [plan.userId, date]);
      const row = (await client.query('SELECT best, paid FROM climb_days WHERE user_id = $1 AND day = $2 FOR UPDATE', [plan.userId, date])).rows[0];
      const day = { best: Number(row.best), paid: Number(row.paid) };
      let delta = 0;
      if (plan.altitude > day.best) {
        const total = dailyClimbReward(plan.altitude);
        if (total > day.paid) {
          delta = total - day.paid;
          await this.#insertLedger(client, { userId: plan.userId, before: balance, delta, reason: 'climb_daily', gameType: 'climb', settlementId: endKey, key: `climb_daily:${plan.userId}:${date}:${total}` });
          balance += delta;
          await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance]);
        }
        day.best = plan.altitude; day.paid = Math.max(day.paid, total);
        await client.query('UPDATE climb_days SET best = $3, paid = $4 WHERE user_id = $1 AND day = $2', [plan.userId, date, day.best, day.paid]);
      }
      const raised = (await client.query(`INSERT INTO climb_weeks (week, user_id, best, name) VALUES ($1, $2, $3, $4)
        ON CONFLICT (week, user_id) DO UPDATE SET best = EXCLUDED.best, name = EXCLUDED.name, reached_at = now() WHERE climb_weeks.best < EXCLUDED.best
        RETURNING best`, [week, plan.userId, plan.altitude, plan.name])).rows[0];
      const weekBest = raised ? Number(raised.best) : Number((await client.query('SELECT best FROM climb_weeks WHERE week = $1 AND user_id = $2', [week, plan.userId])).rows[0].best);
      this.cache.set(plan.userId, balance);
      const outcome = climbOutcome({ plan, date, week, day, weekBest, delta, balance, at: new Date().toISOString() });
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [endKey, JSON.stringify(outcome)]);
      return { applied: true, ...outcome };
    });
  }

  async climbWeekRows(week) {
    const rows = await this.pool.query('SELECT user_id, best, name, reached_at FROM climb_weeks WHERE week = $1', [week]);
    return rows.rows.map((row) => ({ userId: row.user_id, best: Number(row.best), name: row.name, at: row.reached_at?.toISOString?.() || row.reached_at }));
  }

  async climbUnsettledWeeks(currentWeek) {
    const rows = await this.pool.query(`SELECT DISTINCT w.week FROM climb_weeks w WHERE w.week < $1
      AND NOT EXISTS (SELECT 1 FROM point_settlements s WHERE s.settlement_id = 'climb_week:' || w.week) ORDER BY w.week`, [currentWeek]);
    return rows.rows.map((row) => row.week);
  }

  async settleClimbWeek(week) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(week))) throw new RangeError('Invalid week');
    const weekKey = `climb_week:${week}`;
    return this.#tx(async (client) => {
      const existing = await this.#claim(client, weekKey, null, 'climb');
      if (existing) return existing;
      const rows = (await client.query('SELECT user_id, best, name, reached_at FROM climb_weeks WHERE week = $1', [week])).rows
        .map((row) => ({ userId: row.user_id, best: Number(row.best), name: row.name, at: row.reached_at?.toISOString?.() || row.reached_at }));
      const plan = climbWeekPlan(week, rows);
      const at = new Date().toISOString();
      for (const payout of plan.payouts) {
        const key = `climb_rank:${week}:${payout.userId}`;
        if (await this.#claim(client, key, null, 'climb')) continue; // already paid
        await this.#ensure(client, payout.userId);
        const before = (await this.#lockBalances(client, [payout.userId]))[payout.userId];
        await this.#insertLedger(client, { userId: payout.userId, before, delta: payout.amount, reason: 'climb_weekly_rank', gameType: 'climb', settlementId: key, key });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [payout.userId, before + payout.amount]);
        this.cache.set(payout.userId, before + payout.amount);
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [key, JSON.stringify(climbRankSettlement({ week, payout, before, after: before + payout.amount, at }))]);
      }
      const result = { kind: 'climb_week', settlementId: weekKey, gameType: 'climb', at, ...plan };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [weekKey, JSON.stringify(result)]);
      return { applied: true, ...result };
    });
  }

  async donate(raw, now) {
    const plan = validateDonation(raw);
    const week = climbWeekOf(now);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const existing = await this.#asked(client, plan, 'donation');
        if (existing) return plan.same(existing) ? existing : USED;
        if (balance < plan.amount) throw new DonationInsufficient(balance); // rolls the claim back: the same request may come again
        await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: -plan.amount, reason: 'donation', settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance - plan.amount]);
        const row = (await client.query(`INSERT INTO donation_weeks (week, user_id, total, name) VALUES ($1, $2, $3, $4)
          ON CONFLICT (week, user_id) DO UPDATE SET total = donation_weeks.total + EXCLUDED.total, name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE donation_weeks.name END, reached_at = now()
          RETURNING total`, [week, plan.userId, plan.amount, plan.name])).rows[0];
        const at = new Date().toISOString();
        const record = { kind: 'donation', settlementId: plan.claimId, gameType: 'donation', at, userId: plan.userId, amount: plan.amount, week, total: Number(row.total),
          balanceBefore: balance, balanceAfter: balance - plan.amount, summary: { kind: 'donation', title: `${week} 주` } };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        this.cache.set(plan.userId, balance - plan.amount);
        return { applied: true, ...record, balance: balance - plan.amount };
      });
    } catch (error) {
      if (error instanceof DonationInsufficient) return { applied: false, reason: 'insufficient', balance: error.balance };
      throw error;
    }
  }

  // v1.10.30 성형외과·염색사 (PostgreSQL): the payment and the look slot in one transaction, once per request.
  async chargeLook(raw) {
    const plan = validateLook(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const existing = await this.#asked(client, plan, plan.kind);
        if (existing) return plan.same(existing) ? existing : USED;
        if (balance < plan.price) throw new LookRefused(balance); // rolls the claim back
        if (plan.price > 0) await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: -plan.price, reason: plan.kind, settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance - plan.price]);
        if (plan.value) await client.query(`INSERT INTO skin_equipped (user_id, game, slot, skin_id) VALUES ($1, 'avatar', $2, $3)
          ON CONFLICT (user_id, game, slot) DO UPDATE SET skin_id = EXCLUDED.skin_id`, [plan.userId, plan.slot, plan.value]);
        else await client.query("DELETE FROM skin_equipped WHERE user_id = $1 AND game = 'avatar' AND slot = $2", [plan.userId, plan.slot]);
        const record = { kind: 'look', look: plan.kind, settlementId: plan.claimId, gameType: plan.kind, at: new Date().toISOString(), userId: plan.userId, slot: plan.slot, value: plan.value,
          balanceBefore: balance, balanceAfter: balance - plan.price, summary: { kind: 'look', title: plan.title } };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        const rows = await client.query('SELECT game, slot, skin_id FROM skin_equipped WHERE user_id = $1', [plan.userId]);
        const equipped = {}; for (const row of rows.rows) (equipped[row.game] ||= {})[row.slot] = row.skin_id;
        this.cache.set(plan.userId, balance - plan.price);
        return { applied: true, ...record, balance: balance - plan.price, equipped };
      });
    } catch (error) {
      if (error instanceof LookRefused) return { applied: false, reason: 'insufficient', balance: error.balance };
      throw error;
    }
  }

  // 묶음 2 가구점 (PostgreSQL): the same charge in one transaction
  async charge(raw) {
    const plan = validateCharge(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const existing = await this.#claim(client, plan.claimId, null, plan.kind);
        if (existing) return existing;
        const delta = plan.credit ? plan.price : -plan.price; /* (v1.10.278: a credit -- a bet's payout -- adds) */
        if (!plan.credit && balance < plan.price) throw new LookRefused(balance); // rolls the claim back
        if (plan.price > 0) await this.#insertLedger(client, { userId: plan.userId, before: balance, delta, reason: plan.kind, settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance + delta]);
        const record = { kind: plan.kind, settlementId: plan.claimId, gameType: plan.kind, at: new Date().toISOString(), userId: plan.userId, price: plan.price, balanceBefore: balance, balanceAfter: balance + delta, summary: { kind: plan.kind, title: plan.title }, ...(plan.meta || {}) };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        this.cache.set(plan.userId, balance + delta);
        return { applied: true, ...record, balance: balance + delta };
      });
    } catch (error) {
      if (error instanceof LookRefused) return { applied: false, reason: 'insufficient', balance: error.balance };
      throw error;
    }
  }

  // 1.10.433 Codex P1-9 (PostgreSQL): see the JSON store
  async useTaxiTicket({ userId, claimId, from, to, price, now = Date.now(), maxAgeMs = 600000 }) {
    assertUser(userId);
    return this.#tx(async (client) => {
      const row = (await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1 FOR UPDATE', [String(claimId)])).rows[0];
      const rec = row?.result;
      if (!rec || rec.kind !== 'taxi' || rec.userId !== userId || rec.used !== false || rec.from !== from || rec.to !== to || rec.price !== price) return { applied: false };
      const atMs = Number.isFinite(Number(rec.at)) ? Number(rec.at) : Date.parse(String(rec.at));
      if (!Number.isFinite(atMs) || now - atMs >= maxAgeMs) return { applied: false };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [String(claimId), JSON.stringify({ ...rec, used: true, usedAt: new Date().toISOString() })]);
      return { applied: true };
    });
  }

  // 1.10.433 Codex P1-7 (PostgreSQL): charge and boxSlots expansion in one transaction
  async growBox(raw) {
    const plan = validateGrowBox(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        await client.query("INSERT INTO island_world (key, value) VALUES ('world:boxSlots', '{}'::jsonb) ON CONFLICT (key) DO NOTHING");
        const all = (await client.query("SELECT value FROM island_world WHERE key = 'world:boxSlots' FOR UPDATE")).rows[0]?.value || {};
        const cur = Number(all[plan.userId]?.[plan.kind]) || 0;
        const nextSlots = Math.max(cur, plan.to);
        const existing = await this.#claim(client, plan.claimId, null, 'bag');
        if (existing) {
          if (nextSlots > cur) {
            const updated = { ...all, [plan.userId]: { ...(all[plan.userId] || {}), [plan.kind]: nextSlots } };
            await client.query("UPDATE island_world SET value = $1::jsonb WHERE key = 'world:boxSlots'", [JSON.stringify(updated)]);
          }
          return { applied: false, already: true, slots: nextSlots, balance };
        }
        if (balance < plan.price) throw new LookRefused(balance);
        if (plan.price > 0) await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: -plan.price, reason: 'bag', settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance - plan.price]);
        const record = { kind: 'bag', settlementId: plan.claimId, gameType: 'bag', at: new Date().toISOString(), userId: plan.userId, price: plan.price, balanceBefore: balance, balanceAfter: balance - plan.price, summary: { kind: 'bag', title: plan.title } };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        const updated = { ...all, [plan.userId]: { ...(all[plan.userId] || {}), [plan.kind]: nextSlots } };
        await client.query("UPDATE island_world SET value = $1::jsonb WHERE key = 'world:boxSlots'", [JSON.stringify(updated)]);
        this.cache.set(plan.userId, balance - plan.price);
        return { applied: true, slots: nextSlots, balance: balance - plan.price };
      });
    } catch (error) {
      if (error instanceof LookRefused) return { applied: false, reason: 'insufficient', balance: error.balance };
      throw error;
    }
  }
  async paidBoxClaims() {
    const rows = (await this.pool.query("SELECT settlement_id FROM point_settlements WHERE settlement_id LIKE 'bag:%box:%'")).rows;
    const out = [];
    for (const r of rows) { const m = BOX_CLAIM_RE.exec(r.settlement_id); if (m) out.push({ kind: m[1], to: Number(m[2]), userId: m[3] }); }
    return out;
  }

  // v1.10.9 작명소 (PostgreSQL): the payment, the wait and the name in one transaction, once per request.
  async chargeNickname(raw, now) {
    const plan = validateNickname(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const existing = await this.#claim(client, plan.claimId, null, 'nickname');
        if (existing && (existing.userId !== plan.userId || existing.name !== plan.name)) return { applied: false, reason: 'request' };
        if (existing && !existing.refunded) return existing;
        const attempt = (existing?.attempt || (existing ? 1 : 0)) + 1;
        const lastRow = (await client.query('SELECT name, changed_at FROM nickname_changes WHERE user_id = $1 FOR UPDATE', [plan.userId])).rows[0];
        const last = lastRow ? { name: lastRow.name, changedAt: new Date(lastRow.changed_at).toISOString() } : null;
        if (last && now - Date.parse(last.changedAt) < NICKNAME_COOLDOWN_MS) throw new NicknameRefused('cooldown', { until: new Date(Date.parse(last.changedAt) + NICKNAME_COOLDOWN_MS).toISOString() });
        if (balance < NICKNAME_FEE) throw new NicknameRefused('insufficient', { balance }); // rolls the claim back
        await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: -NICKNAME_FEE, reason: 'nickname', settlementId: plan.claimId, key: attempt === 1 ? plan.claimId : `${plan.claimId}:charge:${attempt}` });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance - NICKNAME_FEE]);
        const changedAt = new Date(now).toISOString();
        await client.query(`INSERT INTO nickname_changes (user_id, name, changed_at) VALUES ($1, $2, $3)
          ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name, changed_at = EXCLUDED.changed_at`, [plan.userId, plan.name, changedAt]);
        const record = { kind: 'nickname', settlementId: plan.claimId, gameType: 'nickname', at: new Date().toISOString(), userId: plan.userId, name: plan.name, changedAt, previous: last, attempt, pending: true,
          balanceBefore: balance, balanceAfter: balance - NICKNAME_FEE, summary: { kind: 'nickname', title: plan.name } };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        this.cache.set(plan.userId, balance - NICKNAME_FEE);
        return { applied: true, ...record, balance: balance - NICKNAME_FEE };
      });
    } catch (error) {
      if (error instanceof NicknameRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }

  async refundNickname(raw) {
    const plan = validateNickname(raw);
    return this.#tx(async (client) => {
      const row = (await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1 FOR UPDATE', [plan.claimId])).rows[0];
      const record = row?.result;
      if (!record?.kind || record.refunded || record.pending !== true || record.userId !== plan.userId) return false; /* (487 #22) */
      const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
      await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: NICKNAME_FEE, reason: 'nickname_refund', settlementId: plan.claimId, key: (record.attempt || 1) === 1 ? `${plan.claimId}:refund` : `${plan.claimId}:refund:${record.attempt}` });
      await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance + NICKNAME_FEE]);
      if (record.previous) await client.query('UPDATE nickname_changes SET name = $2, changed_at = $3 WHERE user_id = $1', [plan.userId, record.previous.name, record.previous.changedAt]);
      else await client.query('DELETE FROM nickname_changes WHERE user_id = $1', [plan.userId]);
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify({ ...record, refunded: true, pending: false })]);
      this.cache.set(plan.userId, balance + NICKNAME_FEE);
      return true;
    });
  }

  async completeNickname(raw) {
    const plan = validateNickname(raw);
    return this.#tx(async client => {
      const record = (await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1 FOR UPDATE', [plan.claimId])).rows[0]?.result;
      if (!record || record.refunded || record.userId !== plan.userId || record.name !== plan.name) return false;
      if (record.pending) await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify({ ...record, pending: false })]);
      return true;
    });
  }

  async pendingNicknameRequests() {
    return (await this.pool.query("SELECT result FROM point_settlements WHERE game_type = 'nickname' AND result->>'pending' = 'true' AND COALESCE(result->>'refunded', 'false') = 'false'")).rows.map(row => row.result);
  }

  async nicknameRequest(requestId) {
    const row = (await this.pool.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [`nickname:${requestId}`])).rows[0];
    return row?.result?.kind === 'nickname' && !row.result.refunded ? row.result : null;
  }

  async nicknameState(userId) {
    assertUser(userId);
    const row = (await this.pool.query('SELECT changed_at FROM nickname_changes WHERE user_id = $1', [userId])).rows[0];
    if (!row) return null;
    const changedAt = new Date(row.changed_at).toISOString();
    return { changedAt, until: new Date(Date.parse(changedAt) + NICKNAME_COOLDOWN_MS).toISOString() };
  }

  // v1.10.31 주간 생활활동 (PostgreSQL): `balance` is the account's locked balance; returns the bonus paid (0 or the bonus).
  async #lifeActivity(client, userId, now, balance) {
    const week = weekStart(kstDate(now));
    const row = (await client.query(`INSERT INTO island_weeks (user_id, week, count) VALUES ($1, $2, 1)
      ON CONFLICT (user_id, week) DO UPDATE SET count = island_weeks.count + 1 RETURNING count, paid`, [userId, week])).rows[0];
    if (Number(row.count) < LIFE_WEEK_GOAL || row.paid) return 0;
    const claimId = `islandweek:${week}:${userId}`;
    if (await this.#claim(client, claimId, null, 'island')) return 0;
    await client.query('UPDATE island_weeks SET paid = true WHERE user_id = $1 AND week = $2', [userId, week]);
    await this.#insertLedger(client, { userId, before: balance, delta: LIFE_WEEK_BONUS, reason: 'island_week_bonus', settlementId: claimId, key: claimId });
    await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, balance + LIFE_WEEK_BONUS]);
    const record = { kind: 'island_week_bonus', settlementId: claimId, at: new Date().toISOString(), userId, amount: LIFE_WEEK_BONUS, week,
      balanceBefore: balance, balanceAfter: balance + LIFE_WEEK_BONUS, summary: { kind: 'island', title: `주간 생활활동 ${LIFE_WEEK_GOAL}회` } };
    await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [claimId, JSON.stringify(record)]);
    this.cache.set(userId, balance + LIFE_WEEK_BONUS);
    return LIFE_WEEK_BONUS;
  }

  async islandWeek(userId, now) {
    assertUser(userId);
    const row = (await this.pool.query('SELECT count, paid FROM island_weeks WHERE user_id = $1 AND week = $2', [userId, weekStart(kstDate(now))])).rows[0];
    return { count: Number(row?.count || 0), goal: LIFE_WEEK_GOAL, bonus: LIFE_WEEK_BONUS, paid: Boolean(row?.paid) };
  }

  // v1.10.31 잡초 (PostgreSQL): the one state row is the lock, so a weed is pulled once however many pull it at once
  async #weeds(client, lock = false) {
    const row = (await client.query(`SELECT value FROM island_world WHERE key = 'weeds'${lock ? ' FOR UPDATE' : ''}`)).rows[0];
    if (row) return row.value;
    if (lock) { await client.query(`INSERT INTO island_world (key, value) VALUES ('weeds', $1::jsonb) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(emptyWeeds())]); return this.#weeds(client, true); }
    return emptyWeeds();
  }

  async islandWeeds() { return this.#weeds(this.pool); }
  async islandWeedReset() { return this.#tx(async (client) => { const w = await this.#weeds(client, true); await client.query(`UPDATE island_world SET value = $1::jsonb WHERE key = 'weeds'`, [JSON.stringify({ ...emptyWeeds(), day: w.day, pulled: w.pulled })]); return true; }); } // 달마루섬 이사
  async worldValue(key) { return (await this.pool.query('SELECT value FROM island_world WHERE key = $1', [`world:${key}`])).rows[0]?.value ?? null; } // v1.10.90
  async worldValues(keys) { const out = Object.fromEntries(keys.map((k) => [k, null])); for (const r of (await this.pool.query('SELECT key, value FROM island_world WHERE key = ANY($1)', [keys.map((k) => `world:${k}`)])).rows) out[r.key.slice(6)] = r.value ?? null; return out; } // 300: many at once, one query
  async affinityOf(userId) { assertUser(userId); const out = {}; for (const r of (await this.pool.query('SELECT resident, points FROM resident_affinity WHERE user_id = $1', [userId])).rows) out[r.resident] = r.points; return out; } // v1.10.91
  // 1.10.350 (사용자 184A): a resident's points lowered -- `amount` (1~10), never below 0
  async affinityTake(userId, n, amount) {
    assertUser(userId); const take = Math.floor(Number(amount) || 0); if (!Number.isInteger(n) || n < 0 || n > 99 || take < 1 || take > 10) throw new RangeError('Invalid affinity change');
    await this.pool.query('UPDATE resident_affinity SET points = GREATEST(0, points - $3) WHERE user_id = $1 AND resident = $2', [userId, n, take]);
    const out = {}; for (const r of (await this.pool.query('SELECT resident, points FROM resident_affinity WHERE user_id = $1', [userId])).rows) out[r.resident] = r.points; return out;
  }
  async affinityAdd(userId, day, changes) {
    const plan = validateAffinity(userId, day, changes);
    return this.#tx(async (client) => {
      for (const c of plan) {
        const row = (await client.query('SELECT points, last_talk FROM resident_affinity WHERE user_id = $1 AND resident = $2 FOR UPDATE', [userId, c.n])).rows[0];
        if (c.daily && row?.last_talk === day) continue;
        await client.query(`INSERT INTO resident_affinity (user_id, resident, points, last_talk) VALUES ($1, $2, $3, $4)
          ON CONFLICT (user_id, resident) DO UPDATE SET points = LEAST($5, resident_affinity.points + $6), last_talk = COALESCE($4, resident_affinity.last_talk)
          WHERE $4::text IS NULL OR resident_affinity.last_talk IS DISTINCT FROM $4` /* (a daily one counts once, even two at once: Codex) */, [userId, c.n, Math.min(AFFINITY_MAX, c.delta), c.daily ? day : null, AFFINITY_MAX, c.delta]);
      }
      const out = {}; for (const r of (await client.query('SELECT resident, points FROM resident_affinity WHERE user_id = $1', [userId])).rows) out[r.resident] = r.points; return out;
    });
  }
  async setWorldValue(key, value) { await this.pool.query('INSERT INTO island_world (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [`world:${key}`, JSON.stringify(value)]); return true; }
  // 1.10.353 (Codex 341-350 #8): several world values in one transaction -- all saved or none
  async setWorldValues(entries) { return this.#tx(async (client) => { for (const [key, value] of Object.entries(entries)) await client.query('INSERT INTO island_world (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [`world:${key}`, JSON.stringify(value)]); return true; }); }
  // 583 (see the JSON store): servers started at once -- one's insert stands, every one reads that
  async worldValueOnce(key, value) { await this.pool.query('INSERT INTO island_world (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING', [`world:${key}`, JSON.stringify(value)]); return this.worldValue(key); }
  async deleteWorldValue(key) { await this.pool.query('DELETE FROM island_world WHERE key = $1', [`world:${key}`]); return true; } // (문제 기록 사진 정리)

  async islandWeedRoll(raw) {
    const plan = validateWeedRoll(raw);
    return this.#tx(async (client) => {
      const state = await this.#weeds(client, true);
      const next = rollWeeds(state, plan);
      if (!next) return state;
      await client.query(`UPDATE island_world SET value = $1::jsonb WHERE key = 'weeds'`, [JSON.stringify(next)]);
      return next;
    });
  }

  async islandPullWeed(raw, now) {
    const plan = validateWeedPull(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const state = await this.#weeds(client, true);
        const existing = await this.#asked(client, plan, 'island'); if (existing && !plan.same(existing)) return USED;
        const entries = await this.#bagRows(client, plan.userId);
        if (existing) return { ...existing, bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) };
        const next = pullFrom(state, plan.weedId);
        if (!next) throw new WeedRefused('gone', { bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) }); // rolls the claim back
        const filled = IslandItems.addToBag(entries, 'weed', 1, 'weed', null, IslandItems.capOf(plan.userId));
        if (!filled) throw new WeedRefused('full', { bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) });
        await client.query(`UPDATE island_world SET value = $1::jsonb WHERE key = 'weeds'`, [JSON.stringify(next)]);
        await this.#writeBag(client, plan.userId, filled);
        const bonus = await this.#lifeActivity(client, plan.userId, now, balance);
        const record = { kind: 'island_weed', settlementId: plan.claimId, at: new Date().toISOString(), userId: plan.userId, weedId: plan.weedId };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        return { applied: true, weedId: plan.weedId, bonus, bag: IslandItems.bagView(filled, Date.now(), null, IslandItems.capOf(plan.userId)), balance: balance + bonus };
      });
    } catch (error) {
      if (error instanceof WeedRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }

  // v1.10.10 이벤트 인벤토리 (PostgreSQL): the account row is the lock for its bag, so two pick-ups never both fit.
  async #bagRows(client, userId) {
    const rows = (await client.query('SELECT entry_id, item_id, qty, meta FROM island_bags WHERE user_id = $1 ORDER BY ctid', [userId])).rows;
    return rows.map((r) => ({ entryId: r.entry_id, itemId: r.item_id, qty: Number(r.qty), meta: r.meta || null }));
  }

  async #writeBag(client, userId, entries) {
    await client.query('DELETE FROM island_bags WHERE user_id = $1', [userId]);
    for (const e of entries) await client.query('INSERT INTO island_bags (user_id, entry_id, item_id, qty, meta) VALUES ($1, $2, $3, $4, $5::jsonb)', [userId, e.entryId, e.itemId, e.qty, e.meta ? JSON.stringify(e.meta) : null]);
  }

  async islandBag(userId, activeLost = null) {
    assertUser(userId);
    const rows = (await this.pool.query('SELECT entry_id, item_id, qty, meta FROM island_bags WHERE user_id = $1 ORDER BY ctid', [userId])).rows;
    return IslandItems.bagView(rows.map((r) => ({ entryId: r.entry_id, itemId: r.item_id, qty: Number(r.qty), meta: r.meta || null })), Date.now(), activeLost, IslandItems.capOf(userId));
  }

  async islandBuy(raw) { // v1.10.92 (see the JSON store)
    const plan = validateIslandBuy(raw);
    const now = Number.isFinite(raw?.now) ? Math.floor(raw.now) : Date.now();
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const existing = await this.#claim(client, plan.claimId, null, 'island');
        const entries = await this.#bagRows(client, plan.userId);
        if (existing && !sameBuy(existing, plan)) return { applied: false, reason: 'mismatch' };
        if (existing) return { applied: false, ...existing, bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) };
        if (plan.toolKind) {
          const pending = Number((await client.query("SELECT COALESCE(SUM(COALESCE((result->'gone'->>'qty')::int, 1)), 0) AS n FROM point_settlements WHERE settlement_id LIKE 'island_discard_undo:%' AND result->>'userId' = $1 AND COALESCE((result->>'used')::boolean, false) = false AND COALESCE((result->>'until')::bigint, 0) >= $2 AND result->'gone'->>'itemId' = ANY($3::text[])", [plan.userId, now, toolIdsForKind(plan.toolKind)])).rows[0]?.n || 0);
          if (IslandItems.toolCount(entries, plan.toolKind) + pending >= IslandItems.TOOL_MAX) throw new IslandRefused('max', {}); // (the account row locked: two buys at once wait their turn; 434 P2-14 includes pending undo)
        }
        if (balance < plan.total) throw new IslandRefused('insufficient', { balance });
        const next = IslandItems.addToBag(entries, plan.itemId, plan.qty, plan.claimId, plan.bought ? { bought: true } : null, IslandItems.capOf(plan.userId));
        if (!next) throw new IslandRefused('full', { bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) });
        await this.#writeBag(client, plan.userId, next);
        await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: -plan.total, reason: 'island_buy', settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance - plan.total]); this.cache.set(plan.userId, balance - plan.total);
        const record = { kind: 'island_buy', settlementId: plan.claimId, at: new Date().toISOString(), userId: plan.userId, itemId: plan.itemId, qty: plan.qty, amount: plan.total, balance: balance - plan.total, summary: { kind: 'island_buy', title: `잡화점 · ${plan.name} ${plan.qty}개` } };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        return { applied: true, ...record, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }
  async islandGift(raw) { // v1.10.92 (see the JSON store)
    const plan = validateIslandGift(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId); await this.#ensure(client, plan.to); await this.#lockBalances(client, [plan.userId, plan.to]);
        const prior = await this.#asked(client, plan, 'island'); if (prior) return plan.same(prior) ? { applied: false, already: true } : USED;
        const r = giftBags(await this.#bagRows(client, plan.userId), await this.#bagRows(client, plan.to), plan);
        if (r.reason) throw new IslandRefused(r.reason, {});
        await this.#writeBag(client, plan.userId, r.mine); await this.#writeBag(client, plan.to, r.theirs);
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify({ kind: 'island_gift', userId: plan.userId, to: plan.to, itemId: plan.itemId })]);
        return { applied: true, bag: IslandItems.bagView(r.mine, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }
  async islandClearPlants(ids) { if (!ids.length) return 0; return (await this.pool.query('DELETE FROM island_plants WHERE id = ANY($1::text[])', [ids])).rowCount; } // 달마루섬 이사
  async islandPlants() {
    const { rows } = await this.pool.query('SELECT id, owner, kind, color, x, z, planted_at, fertilized_at FROM island_plants ORDER BY planted_at LIMIT 1000');
    return rows.map((r) => ({ id: r.id, owner: r.owner, kind: r.kind, color: r.color, x: Number(r.x), z: Number(r.z), plantedAt: Number(r.planted_at), fertilizedAt: r.fertilized_at === null ? null : Number(r.fertilized_at) }));
  }
  async islandPlant(raw) {
    const plan = validatePlant(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId); await this.#lockBalances(client, [plan.userId]);
        await client.query('LOCK TABLE island_plants IN SHARE ROW EXCLUSIVE MODE'); // (two plantings at once still keep their distance)
        const prior = await this.#asked(client, plan, 'island'); if (prior) return plan.same(prior) ? { applied: false, already: true } : USED;
        const plants = (await client.query('SELECT owner, kind, x, z FROM island_plants')).rows.map((r) => ({ owner: r.owner, kind: r.kind, x: Number(r.x), z: Number(r.z) }));
        const why = plantRefusal(plan, plants); if (why) throw new IslandRefused(why, {});
        const next = takeOne(await this.#bagRows(client, plan.userId), plan.itemId); if (!next) throw new IslandRefused('missing', {});
        await this.#writeBag(client, plan.userId, next);
        await client.query('INSERT INTO island_plants (id, owner, kind, color, x, z, planted_at) VALUES ($1, $2, $3, $4, $5, $6, $7)', [plan.id, plan.userId, plan.kind, plan.color, plan.x, plan.z, plan.at]);
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify({ kind: 'island_plant', userId: plan.userId, itemId: plan.itemId, plant: plan.id })]);
        return { applied: true, plant: { id: plan.id, owner: plan.userId, kind: plan.kind, color: plan.color, x: plan.x, z: plan.z, plantedAt: plan.at, fertilizedAt: null }, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) { if (error instanceof IslandRefused) return { applied: false, reason: error.reason }; throw error; }
  }
  async islandFertilize(raw) {
    const plan = validateFertilize(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId); await this.#lockBalances(client, [plan.userId]);
        const prior = await this.#asked(client, plan, 'island'); if (prior) return plan.same(prior) ? { applied: false, already: true } : USED;
        const row = (await client.query('SELECT id, owner, kind, color, x, z, planted_at, fertilized_at FROM island_plants WHERE id = $1 FOR UPDATE', [plan.plantId])).rows[0];
        if (!row) throw new IslandRefused('gone', {}); if (row.fertilized_at !== null) throw new IslandRefused('done', {});
        const next = takeOne(await this.#bagRows(client, plan.userId), 'fertilizer'); if (!next) throw new IslandRefused('missing', {});
        await this.#writeBag(client, plan.userId, next);
        await client.query('UPDATE island_plants SET fertilized_at = $2 WHERE id = $1', [plan.plantId, plan.at]);
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify({ kind: 'island_fertilize', userId: plan.userId, plant: plan.plantId })]);
        return { applied: true, plant: { id: row.id, owner: row.owner, kind: row.kind, color: row.color, x: Number(row.x), z: Number(row.z), plantedAt: Number(row.planted_at), fertilizedAt: plan.at }, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) { if (error instanceof IslandRefused) return { applied: false, reason: error.reason }; throw error; }
  }
  async islandBagOrder(raw) { // v1.10.195 (see the JSON store)
    const plan = validateBagOrder(raw);
    return this.#tx(async (client) => {
      await this.#ensure(client, plan.userId); await this.#lockBalances(client, [plan.userId]); // (the account row locks its bag)
      const bag = await this.#bagRows(client, plan.userId); const next = plan.sort ? IslandItems.sortBag(bag) : IslandItems.reorderBag(bag, plan.ids);
      if (!next) return { applied: false, reason: 'stale', bag: IslandItems.bagView(bag, Date.now(), null, IslandItems.capOf(plan.userId)) };
      await this.#writeBag(client, plan.userId, next);
      return { applied: true, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) };
    });
  }

  async islandUse(raw) {
    const plan = validateIslandUse(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId); await this.#lockBalances(client, [plan.userId]); // (the account row locks its bag)
        const existing = await this.#asked(client, plan, 'island'); if (existing && !plan.same(existing)) return USED; if (existing) return { applied: false, already: true, userId: existing.userId, at: existing.at, itemId: existing.itemId ?? null /* (443 Codex #3) */, bought: Boolean(existing.bought), size: Number.isFinite(existing.size) ? existing.size : null }; /* (1.10.353 Codex #10: kept with the claim) */
        const before = await this.#bagRows(client, plan.userId); const size = IslandItems.pickSize(before, plan.itemId); const next = takeOne(before, plan.itemId); /* (Codex 361~370 #1: the fish's own length) */
        if (!next) throw new IslandRefused('missing', {});
        const bought = boughtUnits(before, plan.itemId) > boughtUnits(next, plan.itemId);
        await this.#writeBag(client, plan.userId, next);
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify({ kind: 'island_use', at: new Date().toISOString(), userId: plan.userId, itemId: plan.itemId, bought, ...(size === null ? {} : { size }) })]);
        return { applied: true, bought, size, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }
  async islandDiscard(raw) { // 1.10.432 가방 버리기 · 1.10.433 Codex P1-1·P1-3·P1-6 (see the JSON store)
    const plan = validateIslandDiscard(raw); const view = (b) => IslandItems.bagView(b, Date.now(), null, IslandItems.capOf(plan.userId));
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId); await this.#lockBalances(client, [plan.userId]);
        const before = await this.#bagRows(client, plan.userId);
        const existing = await this.#asked(client, plan, 'island');
        if (existing) {
          const undoRec = existing.undo ? (await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [`island_discard_undo:${existing.undo}`])).rows[0]?.result : null;
          return { applied: false, already: true, gone: existing.gone, undo: existing.undo || null, until: existing.until || 0, undone: Boolean(undoRec?.used), bag: view(before) };
        }
        const out = discardPlan(before, plan); if (out.reason) throw new IslandRefused(out.reason, { ...(out.itemId ? { itemId: out.itemId } : {}), bag: view(before) }); /* (rolls the claim back) */
        const section = IslandItems.sectionOf(out.gone.itemId); const beforeUsed = IslandItems.usedIn(before, section);
        const undo = crypto.randomUUID(); const until = plan.now + plan.undoMs; const at = new Date().toISOString();
        await this.#writeBag(client, plan.userId, out.keep);
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify({ kind: plan.release ? 'island_release' : 'island_discard', at, atMs: plan.now, userId: plan.userId, gone: out.gone, undo, until })]);
        await client.query("INSERT INTO point_settlements (settlement_id, game_type, result) VALUES ($1, 'island', $2::jsonb)", [`island_discard_undo:${undo}`, JSON.stringify({ kind: 'island_discard_undo', at, atMs: plan.now, until, userId: plan.userId, gone: out.gone, section, beforeUsed, afterUsed: IslandItems.usedIn(out.keep, section) /* (443 #4) */, used: false, release: plan.release })]);
        return { applied: true, gone: out.gone, undo, until, undone: false, bag: view(out.keep) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }
  async islandDiscardUndo(raw) { // 1.10.433 Codex P1-1·P1-3·P1-6 (PostgreSQL)
    const plan = validateDiscardUndo(raw); if (!plan) return { applied: false, reason: 'gone' };
    const view = (b) => IslandItems.bagView(b, Date.now(), null, IslandItems.capOf(plan.userId));
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId); await this.#lockBalances(client, [plan.userId]);
        const row = (await client.query('SELECT result FROM point_settlements WHERE settlement_id = $1 FOR UPDATE', [plan.undoKey])).rows[0];
        const rec = row?.result;
        if (!rec || rec.userId !== plan.userId || rec.used || plan.now > rec.until) return { applied: false, reason: 'gone' };
        const existingGive = await this.#claim(client, plan.giveKey, null, 'island');
        if (existingGive) return { applied: false, reason: 'gone' };
        const before = await this.#bagRows(client, plan.userId);
        const peers = (await client.query("SELECT result FROM point_settlements WHERE settlement_id LIKE 'island_discard_undo:%' AND settlement_id <> $1 AND result->>'userId' = $2 AND ABS((result->>'atMs')::bigint - $3::bigint) <= $4", [plan.undoKey, plan.userId, Math.round(Number(rec.atMs) || 0), UNDO_PEER_MS])).rows.map((r) => r.result); /* (443 #4) */ const next = undoIntoLot(before, rec.gone) || IslandItems.addToBag(before, rec.gone.itemId, rec.gone.qty, `discard-undo:${plan.undo.slice(-12)}`, rec.gone.meta, undoRestoreCap(plan.userId, rec, peers)); /* (461 P1-7) */
        if (!next) throw new IslandRefused('full', { itemId: rec.gone.itemId, bag: view(before) });
        await this.#writeBag(client, plan.userId, next);
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.undoKey, JSON.stringify({ ...rec, used: true, undoneAt: plan.now })]);
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.giveKey, JSON.stringify({ kind: 'island_give', settlementId: plan.giveKey, at: new Date().toISOString(), userId: plan.userId, itemId: rec.gone.itemId, qty: rec.gone.qty, dex: null, worn: null, note: rec.release ? '놓아주기 되돌리기' : '버리기 되돌리기' })]);
        return { applied: true, gone: rec.gone, release: Boolean(rec.release), bag: view(next) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }
  async islandBoxFill(raw) { // 가방에서 옮기기 (see the JSON store)
    const plan = validateBoxFill(raw);
    return this.#tx(async (client) => {
      await this.#ensure(client, plan.userId); await this.#lockBalances(client, [plan.userId]);
      const out = IslandItems.fillBox(await this.#bagRows(client, plan.userId), plan.kind, IslandItems.capOf(plan.userId)); if (!out) return { applied: false };
      await this.#writeBag(client, plan.userId, out.entries);
      return { applied: true, moved: out.moved, bag: IslandItems.bagView(out.entries, Date.now(), null, IslandItems.capOf(plan.userId)) };
    });
  }
  async islandFishSplit(userId) { // 362 (see the JSON store)
    assertUser(userId);
    return this.#tx(async (client) => {
      await this.#lockBalances(client, [userId]);
      const out = IslandItems.splitFish(await this.#bagRows(client, userId), IslandItems.capOf(userId)); if (!out) return null;
      await this.#writeBag(client, userId, out.entries); return { split: out.split, toBox: out.toBox, left: out.left };
    });
  }
  async fishStackOwners() { return (await this.pool.query("SELECT DISTINCT user_id FROM island_bags WHERE item_id LIKE 'fish\\_%' AND qty > 1 AND (meta IS NULL OR meta->>'box' IS NULL)")).rows.map((r) => r.user_id); }
  async islandRelease(raw) { // v1.10.297 놓아주기 · 1.10.433 Codex P1-3 (see the JSON store)
    return this.islandDiscard({ ...raw, qty: raw?.qty === undefined ? 1 : raw.qty, requestId: raw?.requestId === undefined ? crypto.randomUUID() : raw.requestId, release: true });
  }
  // 1.10.433 Codex P1-8 (PostgreSQL): remove a yard weed and give it to the puller's bag in one transaction
  async pullYardWeed(raw, now = Date.now()) {
    const plan = validateYardWeedPull(raw);
    const ids = [...new Set([plan.owner, plan.userId])].sort();
    try {
      return await this.#tx(async (client) => {
        for (const id of ids) await this.#ensure(client, id);
        const balances = await this.#lockBalances(client, ids);
        await client.query("INSERT INTO quest_weeks (user_id, week, doc) VALUES ($1, 'upkeep', '{}'::jsonb) ON CONFLICT (user_id, week) DO NOTHING", [plan.owner]);
        const doc = (await client.query("SELECT doc FROM quest_weeks WHERE user_id = $1 AND week = 'upkeep' FOR UPDATE", [plan.owner])).rows[0]?.doc || {};
        const list = doc.weeds?.list || [];
        if (!list.some((x) => x.id === plan.weedId)) throw new IslandRefused('gone', {});
        const existing = await this.#claim(client, plan.claimId, null, 'island');
        if (existing) throw new IslandRefused('gone', {});
        const entries = await this.#bagRows(client, plan.userId);
        const nextBag = IslandItems.addToBag(entries, 'weed', 1, plan.entryId, null, IslandItems.capOf(plan.userId));
        if (!nextBag) throw new IslandRefused('full', { bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) });
        const nextDoc = { ...doc, weeds: { ...doc.weeds, list: list.filter((x) => x.id !== plan.weedId) } };
        await this.#writeBag(client, plan.userId, nextBag);
        await client.query("UPDATE quest_weeks SET doc = $2::jsonb WHERE user_id = $1 AND week = 'upkeep'", [plan.owner, JSON.stringify(nextDoc)]);
        const record = { kind: 'island_give', settlementId: plan.claimId, at: new Date().toISOString(), userId: plan.userId, itemId: 'weed', qty: 1, dex: null, worn: null };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        const bonus = await this.#lifeActivity(client, plan.userId, now, balances[plan.userId]);
        return { applied: true, doc: nextDoc, bonus, bag: IslandItems.bagView(nextBag, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }

  async islandGive(raw, now = Date.now()) {
    const plan = validateIslandGive(raw);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const existing = await this.#claim(client, plan.claimId, null, 'island');
        const entries = await this.#bagRows(client, plan.userId);
        if (existing) return { ...existing, bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) };
        let next = IslandItems.addToBag(entries, plan.itemId, plan.qty, plan.entryId, plan.meta, IslandItems.capOf(plan.userId));
        if (!next) throw new IslandRefused('full', { bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) });
        const wore = plan.wear ? IslandItems.wearTool(next, plan.wear) : null;
        if (plan.requireTool && !wore) throw new IslandRefused('no-tool', { bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) });
        if (wore) next = wore.entries; const worn = wore?.worn || null; // (v1.10.221 · 1.10.434 Codex P2-12)
        await this.#writeBag(client, plan.userId, next);
        let dex = null;
        if (plan.dexEntry) {
          const row = (await client.query(`INSERT INTO island_dex (user_id, entry, count, first_at) VALUES ($1, $2, 1, $3)
            ON CONFLICT (user_id, entry) DO UPDATE SET count = island_dex.count + 1 RETURNING count`, [plan.userId, plan.dexEntry, now])).rows[0];
          dex = { entry: plan.dexEntry, count: Number(row.count), first: Number(row.count) === 1 };
        }
        const record = { kind: 'island_give', settlementId: plan.claimId, at: new Date().toISOString(), userId: plan.userId, itemId: plan.itemId, qty: plan.qty, dex, worn, ...(plan.note ? { note: plan.note } : {}) };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        const bonus = plan.itemId === 'lost' || plan.quiet ? 0 : await this.#lifeActivity(client, plan.userId, now, balance); // v1.10.31
        return { applied: true, bonus, dex, worn, bag: IslandItems.bagView(next, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }

  async islandSell(raw, now) {
    const plan = validateIslandSell(raw);
    const day = kstDate(now);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const existing = await this.#asked(client, plan, 'island'); if (existing && !plan.same(existing)) return USED;
        const entries = await this.#bagRows(client, plan.userId);
        if (existing) return { ...existing, bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) };
        const earned = Number((await client.query('SELECT earned FROM island_days WHERE user_id = $1 AND day = $2', [plan.userId, day])).rows[0]?.earned || 0);
        const result = plan.pick ? IslandItems.sellPicked(entries, plan.pick, plan.takes, earned, plan.activeLost, now, undefined, plan.mults) : IslandItems.sellAt(entries, plan.takes, earned, plan.activeLost, now, undefined, plan.mults); /* (1.10.356 골라 팔기) */
        if (!result.paid) throw new IslandRefused(result.capped ? 'cap' : 'nothing', { bag: IslandItems.bagView(entries, Date.now(), null, IslandItems.capOf(plan.userId)) }); // rolls the claim back
        await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: result.paid, reason: 'island_sale', settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance + result.paid]);
        await this.#writeBag(client, plan.userId, result.keep);
        await client.query(`INSERT INTO island_days (user_id, day, earned) VALUES ($1, $2, $3)
          ON CONFLICT (user_id, day) DO UPDATE SET earned = island_days.earned + EXCLUDED.earned`, [plan.userId, day, result.paid - result.uncappedPaid]); // v1.10.31: weeds outside the limit
        const record = { kind: 'island_sale', settlementId: plan.claimId, at: new Date().toISOString(), userId: plan.userId, place: plan.place, paid: result.paid, sold: result.sold, capped: result.capped,
          balanceBefore: balance, balanceAfter: balance + result.paid, summary: { kind: 'island', title: `${IslandItems.PLACES[plan.place]} ${plan.place === 'office' ? '정산' : '판매'}` }, ...(result.extra ? { extra: result.extra, extraBy: result.extraBy || {} } : {}) /* (383 Codex #16) */ };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        this.cache.set(plan.userId, balance + result.paid);
        return { applied: true, ...record, extra: result.extra || 0, extraBy: result.extraBy || {} /* (364) */, balance: balance + result.paid, bag: IslandItems.bagView(result.keep, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }

  // v1.10.37 연계 퀘스트 (PostgreSQL): see the JSON store -- the document row locked, the bag, the payment, in one transaction
  async questApply(userId, week, fn) { assertUser(userId); return this.oneAt(userId, () => this.#questApply(userId, week, fn)); }
  async #questApply(userId, week, fn) {
    assertUser(userId);
    try {
      const result = await this.#tx(async (client) => {
        await this.#ensure(client, userId);
        const balance = (await this.#lockBalances(client, [userId]))[userId];
        await client.query(`INSERT INTO quest_weeks (user_id, week, doc) VALUES ($1, $2, '{}'::jsonb) ON CONFLICT (user_id, week) DO NOTHING`, [userId, week]);
        const doc = (await client.query('SELECT doc FROM quest_weeks WHERE user_id = $1 AND week = $2 FOR UPDATE', [userId, week])).rows[0].doc || {};
        const bag = await this.#bagRows(client, userId);
        const out = fn(doc, bag);
        if (!out || out.error || out.doc === doc) throw new IslandRefused('none', { value: out || null });
        if(out.memoryEntry && !IslandFishing.MEMORY_IDS.has(out.memoryEntry)) throw new RangeError('Invalid quest keepsake');
        let keep = bag;
        if (out.take) { keep = takeAll(bag, out.take); if (!keep) throw new IslandRefused('none', { value: { error: 'MISSING' } }); await this.#writeBag(client, userId, keep); }
        else if (Array.isArray(out.bagNext)) { keep = out.bagNext.map((e) => ({ ...e })); await this.#writeBag(client, userId, keep); } /* (1.10.386 마당 창고: see the JSON store) */
        let after = balance;
        if (out.cost > 0) { // (v1.10.320 섬 주식: see the JSON store)
          const dup = await client.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [out.payKey]);
          if (dup.rowCount) throw new IslandRefused('none', { value: { error: 'PAID' } });
          if (balance < out.cost) throw new IslandRefused('none', { value: { error: 'POINTS' } });
          await this.#insertLedger(client, { userId, before: balance, delta: -out.cost, reason: out.reason || 'quest', key: out.payKey });
          after = balance - out.cost;
          await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, after]);
        }
        if (out.reward > 0) {
          const dup = await client.query('SELECT 1 FROM point_ledger WHERE idempotency_key = $1', [out.payKey]);
          if (dup.rowCount) throw new IslandRefused('none', { value: { error: 'PAID' } });
          await this.#insertLedger(client, { userId, before: balance, delta: out.reward, reason: out.reason || 'quest', key: out.payKey });
          after = balance + out.reward;
          await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [userId, after]);
        }
        if(out.memoryEntry) {
          if(!IslandFishing.MEMORY_IDS.has(out.memoryEntry)) throw new RangeError('Invalid quest keepsake');
          await client.query(`INSERT INTO island_dex(user_id,entry,count,first_at) VALUES($1,$2,1,$3)
            ON CONFLICT(user_id,entry) DO NOTHING`,[userId,out.memoryEntry,Date.now()]);
        }
        await client.query('UPDATE quest_weeks SET doc = $3::jsonb WHERE user_id = $1 AND week = $2', [userId, week, JSON.stringify(out.doc)]);
        return { ...out, balance: after, bag: IslandItems.bagView(keep, Date.now(), null, IslandItems.capOf(userId)) };
      });
      // Invalidate only after commit: failed keepsake writes must not publish an uncommitted balance.
      // A following points read repopulates it, without an older concurrent commit overwriting a newer cache.
      if(result?.reward>0 || result?.cost>0) this.cache.delete(userId);
      return result;
    } catch (error) {
      if (error instanceof IslandRefused && error.reason === 'none') return error.extra.value;
      throw error;
    }
  }
  async questAll(week) { // v1.10.320: see the JSON store
    return (await this.pool.query('SELECT user_id, doc FROM quest_weeks WHERE week = $1 ORDER BY user_id', [week])).rows.map((r) => ({ userId: r.user_id, doc: r.doc || {} }));
  }
  async questHelpers(week, story) { // v1.10.80: see the JSON store
    return (await this.pool.query("SELECT user_id FROM quest_weeks WHERE week = $1 AND COALESCE((doc->$2->>'step')::int, 0) >= 1 ORDER BY user_id", [week, story])).rows.map((r) => r.user_id);
  }
  async questHelpersOf(week, stories) { // (387 P1: one query for several stories -- see the JSON store)
    const out = Object.fromEntries(stories.map((s) => [s, []]));
    for (const r of (await this.pool.query("SELECT user_id, ARRAY(SELECT s FROM unnest($2::text[]) AS s WHERE COALESCE((doc->s->>'step')::int, 0) >= 1) AS took FROM quest_weeks WHERE week = $1 ORDER BY user_id", [week, stories])).rows) for (const s of r.took || []) out[s]?.push(r.user_id);
    return out;
  }
  async questDoc(userId, week) {
    const row = (await this.pool.query('SELECT doc FROM quest_weeks WHERE user_id = $1 AND week = $2', [userId, week])).rows[0];
    const bag = (await this.pool.query('SELECT entry_id, item_id, qty, meta FROM island_bags WHERE user_id = $1 ORDER BY ctid', [userId])).rows.map((r) => ({ entryId: r.entry_id, itemId: r.item_id, qty: Number(r.qty), meta: r.meta || null }));
    return { doc: row?.doc || {}, bag };
  }

  // v1.10.37 지뢰찾기 (PostgreSQL): see the JSON store
  async soloClear(raw) {
    const plan = validateSolo(raw);
    return this.#tx(async (client) => {
      await this.#ensure(client, plan.userId);
      const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
      const existing = await this.#claim(client, plan.claimId, null, 'solo');
      if (existing) return existing;
      let today = null;
      if (plan.daily) { // the balance lock above keeps one account's rounds in line
        const paid = Number((await client.query('SELECT paid FROM solo_daily WHERE user_id = $1 AND day = $2', [plan.userId, plan.daily.day])).rows[0]?.paid || 0);
        plan.points = Math.min(plan.points, Math.max(0, plan.daily.cap - paid));
        today = paid + plan.points;
        await client.query(`INSERT INTO solo_daily (user_id, day, paid) VALUES ($1, $2, $3) ON CONFLICT (user_id, day) DO UPDATE SET paid = EXCLUDED.paid`, [plan.userId, plan.daily.day, today]);
      }
      if (plan.points > 0) {
        await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: plan.points, reason: 'solo_game', settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance + plan.points]);
        this.cache.set(plan.userId, balance + plan.points);
      }
      const old = (await client.query('SELECT best_ms FROM solo_records WHERE user_id = $1 AND game = $2 AND level = $3 FOR UPDATE', [plan.userId, plan.game, plan.level])).rows[0];
      const rec = (await client.query(`INSERT INTO solo_records (user_id, game, level, best_ms, clears, best_at) VALUES ($1, $2, $3, $4, 1, now())
        ON CONFLICT (user_id, game, level) DO UPDATE SET best_ms = CASE WHEN $5 THEN GREATEST(solo_records.best_ms, EXCLUDED.best_ms) ELSE LEAST(solo_records.best_ms, EXCLUDED.best_ms) END,
        best_at = CASE WHEN (CASE WHEN $5 THEN EXCLUDED.best_ms > solo_records.best_ms ELSE EXCLUDED.best_ms < solo_records.best_ms END) THEN now() ELSE solo_records.best_at END,
        clears = solo_records.clears + 1 RETURNING best_ms, clears`, [plan.userId, plan.game, plan.level, plan.ms, plan.higher])).rows[0];
      const wk = plan.week ? (await client.query(`INSERT INTO solo_weekly (week, user_id, game, level, best_ms) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (week, game, level, user_id) DO UPDATE SET at = CASE WHEN (CASE WHEN $6 THEN EXCLUDED.best_ms > solo_weekly.best_ms ELSE EXCLUDED.best_ms < solo_weekly.best_ms END) THEN now() ELSE solo_weekly.at END,
        best_ms = CASE WHEN $6 THEN GREATEST(solo_weekly.best_ms, EXCLUDED.best_ms) ELSE LEAST(solo_weekly.best_ms, EXCLUDED.best_ms) END RETURNING best_ms`, [plan.week, plan.userId, plan.game, plan.level, plan.ms, plan.higher])).rows[0] : null;
      const record = { kind: 'solo', settlementId: plan.claimId, at: new Date().toISOString(), userId: plan.userId, game: plan.game, level: plan.level, ms: plan.ms, points: plan.points,
        balanceBefore: balance, balanceAfter: balance + plan.points, best: Number(rec.best_ms), clears: Number(rec.clears), newBest: !old || (plan.higher ? plan.ms > Number(old.best_ms) : plan.ms < Number(old.best_ms)), today, week: plan.week, weekBest: wk ? Number(wk.best_ms) : null, summary: { kind: 'solo', title: plan.title } };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
      return { applied: true, ...record, balance: balance + plan.points };
    });
  }
  // v1.10.42 도감 (PostgreSQL): see the JSON store
  async dexNote(raw) {
    const plan = validateDex(raw);
    const row = (await this.pool.query(`INSERT INTO island_dex (user_id, entry, count, first_at) VALUES ($1, $2, 1, $3)
      ON CONFLICT (user_id, entry) DO UPDATE SET count = island_dex.count + 1 RETURNING count`, [plan.userId, plan.entry, Date.now()])).rows[0];
    return { entry: plan.entry, count: Number(row.count), first: Number(row.count) === 1 };
  }
  async dexOf(userId) {
    const out = {};
    for (const r of (await this.pool.query('SELECT entry, count, first_at FROM island_dex WHERE user_id = $1', [userId])).rows) out[r.entry] = { count: Number(r.count), first: Number(r.first_at) };
    return out;
  }
  async soloLeaders({ game, level, week = null }) {
    const rows = week ? (await this.pool.query('SELECT user_id, best_ms, at FROM solo_weekly WHERE week = $1 AND game = $2 AND level = $3', [week, game, level])).rows
      : (await this.pool.query('SELECT user_id, best_ms, best_at AS at FROM solo_records WHERE game = $1 AND level = $2', [game, level])).rows;
    return rows.map((r) => ({ userId: r.user_id, best: Number(r.best_ms), at: r.at ? new Date(r.at).getTime() : 0 }));
  }
  async soloRecords(userId) {
    const out = {};
    for (const r of (await this.pool.query('SELECT game, level, best_ms, clears FROM solo_records WHERE user_id = $1', [userId])).rows) (out[r.game] ||= {})[r.level] = { best: Number(r.best_ms), clears: Number(r.clears) };
    return out;
  }
  async soloDailyPaid(userId, day) {
    return Number((await this.pool.query('SELECT paid FROM solo_daily WHERE user_id = $1 AND day = $2', [userId, day])).rows[0]?.paid || 0);
  }
  // v1.10.61 두 세계 영웅전 (PostgreSQL): see the JSON store
  async herosurvRun(raw) {
    const plan = validateHerosurvRun(raw);
    // the comparison is inside the upsert, so two first runs at once still keep the higher score
    const personalBest = (await this.pool.query(`INSERT INTO herosurv_best (board, user_id, name, score, duration_ms, meta, at) VALUES ($1, $2, $3, $4, $5, $6::jsonb, now())
      ON CONFLICT (board, user_id) DO UPDATE SET name = EXCLUDED.name, score = EXCLUDED.score, duration_ms = EXCLUDED.duration_ms, meta = EXCLUDED.meta, at = EXCLUDED.at
      WHERE EXCLUDED.score > herosurv_best.score`, [plan.board, plan.userId, plan.name, plan.score, plan.durationMs, JSON.stringify(plan.meta)])).rowCount === 1;
    if (!personalBest) await this.pool.query('UPDATE herosurv_best SET name = $3 WHERE board = $1 AND user_id = $2', [plan.board, plan.userId, plan.name]);
    return { personalBest };
  }
  async herosurvBoard(board) {
    return (await this.pool.query('SELECT user_id, name, score, duration_ms, meta, at FROM herosurv_best WHERE board = $1 ORDER BY score DESC, at ASC', [board])).rows
      .map((r) => ({ userId: r.user_id, name: r.name, score: Number(r.score), durationMs: Number(r.duration_ms), meta: r.meta, at: new Date(r.at).toISOString() }));
  }

  async islandReward(raw, now) {
    const plan = validateIslandReward(raw);
    const day = kstDate(now);
    try {
      return await this.#tx(async (client) => {
        await this.#ensure(client, plan.userId);
        const balance = (await this.#lockBalances(client, [plan.userId]))[plan.userId];
        const existing = await this.#claim(client, plan.claimId, null, 'island');
        if (existing) return existing;
        const entries = await this.#bagRows(client, plan.userId);
        const keep = plan.take ? entries.filter((e) => !(e.itemId === 'lost' && e.meta?.eventId === plan.take)) : entries;
        if (plan.take && keep.length === entries.length) throw new IslandRefused('missing');
        const earned = Number((await client.query('SELECT earned FROM island_days WHERE user_id = $1 AND day = $2', [plan.userId, day])).rows[0]?.earned || 0);
        if (earned + plan.amount > IslandItems.DAILY_CAP) throw new IslandRefused('cap');
        await this.#insertLedger(client, { userId: plan.userId, before: balance, delta: plan.amount, reason: 'island_reward', settlementId: plan.claimId, key: plan.claimId });
        await client.query('UPDATE point_accounts SET balance = $2, updated_at = now() WHERE user_id = $1', [plan.userId, balance + plan.amount]);
        if (plan.take) await this.#writeBag(client, plan.userId, keep);
        await client.query(`INSERT INTO island_days (user_id, day, earned) VALUES ($1, $2, $3)
          ON CONFLICT (user_id, day) DO UPDATE SET earned = island_days.earned + EXCLUDED.earned`, [plan.userId, day, plan.amount]);
        const record = { kind: 'island_reward', settlementId: plan.claimId, at: new Date().toISOString(), userId: plan.userId, amount: plan.amount,
          balanceBefore: balance, balanceAfter: balance + plan.amount, summary: { kind: 'island', title: plan.title } };
        await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [plan.claimId, JSON.stringify(record)]);
        this.cache.set(plan.userId, balance + plan.amount);
        const bonus = await this.#lifeActivity(client, plan.userId, now, balance + plan.amount); // v1.10.31
        return { applied: true, ...record, bonus, balance: balance + plan.amount + bonus, bag: IslandItems.bagView(keep, Date.now(), null, IslandItems.capOf(plan.userId)) };
      });
    } catch (error) {
      if (error instanceof IslandRefused) return { applied: false, reason: error.reason, ...error.extra };
      throw error;
    }
  }

  async testClearIsland(userId) {
    await this.pool.query('DELETE FROM island_bags WHERE user_id = $1', [userId]);
    await this.pool.query('DELETE FROM island_days WHERE user_id = $1', [userId]);
    await this.pool.query('DELETE FROM island_weeks WHERE user_id = $1', [userId]);
    return true;
  }

  // v1.10.7 당일 위치 (PostgreSQL): every changed spot in one statement.
  async savePlazaSpots(list) {
    const plans = list.map(validatePlazaSpot);
    if (!plans.length) return 0;
    await this.pool.query(`INSERT INTO plaza_spots (user_id, day, x, z)
      SELECT * FROM unnest($1::text[], $2::text[], $3::real[], $4::real[])
      ON CONFLICT (user_id) DO UPDATE SET day = EXCLUDED.day, x = EXCLUDED.x, z = EXCLUDED.z, updated_at = now()`,
    [plans.map((p) => p.userId), plans.map((p) => p.day), plans.map((p) => p.x), plans.map((p) => p.z)]);
    return plans.length;
  }

  async plazaSpot(userId) {
    assertUser(userId);
    const row = (await this.pool.query('SELECT day, x, z FROM plaza_spots WHERE user_id = $1', [userId])).rows[0];
    return row ? { day: row.day, x: Math.round(Number(row.x) * 100) / 100, z: Math.round(Number(row.z) * 100) / 100 } : null;
  }

  async donationWeekRows(week) {
    const rows = await this.pool.query('SELECT user_id, total, name, reached_at FROM donation_weeks WHERE week = $1', [week]);
    return rows.rows.map((row) => ({ userId: row.user_id, total: Number(row.total), name: row.name, at: row.reached_at?.toISOString?.() || row.reached_at }));
  }

  async donationUnsettledWeeks(currentWeek) {
    const rows = await this.pool.query(`SELECT DISTINCT w.week FROM donation_weeks w WHERE w.week < $1
      AND NOT EXISTS (SELECT 1 FROM point_settlements s WHERE s.settlement_id = 'donation_week:' || w.week) ORDER BY w.week`, [currentWeek]);
    return rows.rows.map((row) => row.week);
  }

  async settleDonationWeek(week, statues) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(week))) throw new RangeError('Invalid week');
    const weekKey = `donation_week:${week}`;
    return this.#tx(async (client) => {
      const existing = await this.#claim(client, weekKey, null, 'donation');
      if (existing) return existing;
      const ranking = donationRanking((await client.query('SELECT user_id, total, name, reached_at FROM donation_weeks WHERE week = $1', [week])).rows
        .map((row) => ({ userId: row.user_id, total: Number(row.total), name: row.name, at: row.reached_at?.toISOString?.() || row.reached_at })));
      const result = { kind: 'donation_week', settlementId: weekKey, gameType: 'donation', at: new Date().toISOString(), week, hoguking: ranking[0]?.userId || null,
        ranking: ranking.slice(0, 10).map(({ userId, name, total, rank }) => ({ userId, name, total, rank })), statues: statues || [] };
      await client.query('UPDATE point_settlements SET result = $2::jsonb WHERE settlement_id = $1', [weekKey, JSON.stringify(result)]);
      return { applied: true, ...result };
    });
  }

  async testReopenDonationWeek(week) {
    await this.pool.query('DELETE FROM point_settlements WHERE settlement_id = $1', [`donation_week:${week}`]);
    return true;
  }

  async donationWeekResult(week) {
    const result = (await this.pool.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [`donation_week:${week}`])).rows[0]?.result;
    return result && Array.isArray(result.ranking) ? { week, hoguking: result.hoguking || null, ranking: result.ranking, statues: result.statues || [] } : null;
  }

  async titleWeeks() { // v1.10.89 칭호 명예의 전당
    const rows = (await this.pool.query("SELECT settlement_id, result, created_at FROM point_settlements WHERE settlement_id LIKE 'climb_week:%' OR settlement_id LIKE 'donation_week:%' OR settlement_id LIKE 'fishking_week:%' OR settlement_id LIKE 'weedking_week:%'")).rows;
    return rows.map((r) => titleWeekOf(r.settlement_id, r.result, r.created_at?.toISOString?.() || r.created_at)).filter(Boolean).sort((a, b) => a.week.localeCompare(b.week));
  }

  async fishSalesWeek(fromIso, toIso) { // v1.10.89 낚시왕: see the JSON store
    const rows = (await this.pool.query(`SELECT s.result->>'userId' AS user_id, sum((e->>'qty')::bigint * (e->>'price')::bigint) AS total, max(s.result->>'at') AS last_at
      FROM point_settlements s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.result->'sold') = 'array' THEN s.result->'sold' ELSE '[]'::jsonb END) e
      WHERE s.game_type = 'island' AND s.result->>'kind' = 'island_sale' AND left(e->>'itemId', 5) = 'fish_' AND coalesce(e->>'bought', '') <> 'true' AND s.result->>'at' >= $1 AND s.result->>'at' < $2 GROUP BY 1 HAVING sum((e->>'qty')::bigint * (e->>'price')::bigint) > 0`, [fromIso, toIso])).rows; /* (v1.10.291: fish sold anywhere -- see fishSaleTotals) */
    return rows.map((r) => ({ userId: r.user_id, total: Number(r.total), lastAt: r.last_at }));
  }
  async weedStats(fromIso, toIso) { // v1.10.90 (see the JSON store)
    const [pulls, submits] = await Promise.all([
      this.pool.query(`SELECT result->>'userId' AS user_id, count(*) AS total, max(result->>'at') AS last_at FROM point_settlements
        WHERE game_type = 'island' AND result->>'kind' = 'island_weed' AND result->>'at' >= $1 AND result->>'at' < $2 GROUP BY 1`, [fromIso, toIso]),
      this.pool.query(`SELECT result->>'userId' AS user_id, sum((s->>'qty')::bigint) AS total, max(result->>'at') AS last_at FROM point_settlements, jsonb_array_elements(result->'sold') s
        WHERE game_type = 'island' AND result->>'kind' = 'island_sale' AND result->>'place' = 'office' AND s->>'itemId' = 'weed' AND result->>'at' >= $1 AND result->>'at' < $2 GROUP BY 1`, [fromIso, toIso]),
    ]);
    const rows = (q) => q.rows.map((r) => ({ userId: r.user_id, total: Number(r.total), lastAt: r.last_at }));
    return { pulls: rows(pulls), submits: rows(submits) };
  }
  async settleTitleWeek(key, result) {
    const row = (await this.pool.query("INSERT INTO point_settlements (settlement_id, game_type, result) VALUES ($1, 'title', $2::jsonb) ON CONFLICT (settlement_id) DO NOTHING RETURNING result", [key, JSON.stringify({ ...result, at: new Date().toISOString() })])).rows[0];
    return row ? { applied: true, ...row.result } : { applied: false, ...(await this.settlementOf(key)) };
  }
  async markSettlement(key, gameType, result) {
    const row = (await this.pool.query('INSERT INTO point_settlements (settlement_id, game_type, result) VALUES ($1, $2, $3::jsonb) ON CONFLICT (settlement_id) DO NOTHING RETURNING result', [key, String(gameType || 'island'), JSON.stringify({ ...result, at: new Date().toISOString() })])).rows[0];
    return row ? { applied: true, ...row.result } : { applied: false, ...(await this.settlementOf(key)) };
  }
  async settlementOf(key) { return (await this.pool.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [key])).rows[0]?.result || null; }
  // 1.10.470 공용 틀 (see the JSON store): by game_type 'op_start' / 'op' (point_settlements_op_idx), the end looked up by its key
  async pendingOps(staleMs, now = Date.now(), limit = 100) {
    const { rows } = await this.pool.query("SELECT s.settlement_id, s.result FROM point_settlements s WHERE s.game_type = 'op_start' AND s.created_at < $1::timestamptz AND NOT EXISTS (SELECT 1 FROM point_settlements d WHERE d.settlement_id = 'op:' || substr(s.settlement_id, 10)) ORDER BY s.created_at LIMIT $2", [new Date(now - staleMs).toISOString(), limit]);
    return rows.map((row) => ({ ...row.result, id: row.settlement_id.slice(9) }));
  }
  async pruneOps(keepMs, now = Date.now()) {
    return (await this.pool.query("DELETE FROM point_settlements WHERE game_type IN ('op_start', 'op') AND created_at < $1::timestamptz", [new Date(now - keepMs).toISOString()])).rowCount;
  }

  async climbWeekResult(week) {
    const row = (await this.pool.query('SELECT result FROM point_settlements WHERE settlement_id = $1', [`climb_week:${week}`])).rows[0];
    const result = row?.result;
    return result && Array.isArray(result.champions) ? { week, champions: result.champions, ranking: result.ranking || [] } : null;
  }

  async ledger(userId, limit = 50) {
    const rows = await this.pool.query(`SELECT id, user_id, created_at, balance_before, delta, balance_after, reason, match_id, game_type, settlement_id, idempotency_key
      FROM point_ledger WHERE user_id = $1 ORDER BY seq DESC LIMIT $2`, [userId, limit]); // insertion order (rows of one transaction share created_at)
    return rows.rows.map(row => ({ id: row.id, userId: row.user_id, at: row.created_at?.toISOString?.() || row.created_at,
      balanceBefore: Number(row.balance_before), delta: Number(row.delta), balanceAfter: Number(row.balance_after), reason: row.reason,
      matchId: row.match_id, gameType: row.game_type, settlementId: row.settlement_id, idempotencyKey: row.idempotency_key }));
  }

  async history(userId, { limit, before } = {}) {
    assertUser(userId);
    const max = historyLimit(limit);
    const cursor = historyCursor(before);
    const rows = await this.pool.query(`SELECT l.seq, l.created_at, l.balance_before, l.delta, l.balance_after, l.reason, l.game_type, s.result -> 'summary' AS summary
      FROM point_ledger l LEFT JOIN point_settlements s ON s.settlement_id = l.settlement_id
      WHERE l.user_id = $1 AND ($2::bigint IS NULL OR l.seq < $2::bigint)
      ORDER BY l.seq DESC LIMIT $3`, [userId, cursor, max + 1]);
    return historyPage(rows.rows.map(row => historyItem({
      at: row.created_at?.toISOString?.() || row.created_at, delta: row.delta, balanceBefore: row.balance_before,
      balanceAfter: row.balance_after, reason: row.reason, gameType: row.game_type,
    }, row.summary, Number(row.seq))), max);
  }

  async recentSettlements(userId, gameType = 'gostop', limit = 5) {
    assertUser(userId);
    const max = Math.max(1, Math.min(20, Number(limit) || 5));
    const rows = await this.pool.query(`SELECT l.id, l.created_at, l.delta, l.balance_after, l.game_type, l.settlement_id, s.result
      FROM point_ledger l
      LEFT JOIN point_settlements s ON s.settlement_id = l.settlement_id
      WHERE l.user_id = $1 AND l.game_type = $2 AND l.settlement_id IS NOT NULL
      ORDER BY l.created_at DESC, l.id DESC LIMIT $3`, [userId, gameType, max * 4]);
    return summarizeSettlementRows(rows.rows.map(row => ({
      id: row.id, at: row.created_at?.toISOString?.() || row.created_at, delta: Number(row.delta),
      balanceAfter: Number(row.result?.balances?.[userId] ?? row.balance_after), gameType: row.game_type, settlementId: row.settlement_id,
      settlementSummary: row.result?.summary || null,
    })), max);
  }
}

async function createPointStore({ dataDir, databaseUrl, initialGrant }) {
  // Like match history: with a database configured, never fall back to a local file.
  const options = initialGrant === undefined ? {} : { initialGrant };
  const store = databaseUrl ? new PostgresPointStore(databaseUrl, options) : new JsonPointStore(path.join(dataDir, 'points.json'), options);
  await store.init();
  return store;
}

module.exports = { ownUse, serialByKey, pardonOf, PARDON_SINCE, retryRead, fishSaleTotals,weedTotals, taxSplit, taxIssue, taxDueOf, TAX_DUE_DAYS, REST_AFTER, restingOn, restDayOf, TAX_RATE, TAX_MIN, TAX_DEBT_MAX, bankAccrue, bankInterest, bankTerms, attendanceStreak, attendanceAmount, VISIT_GAP, donationRanking, createPointStore, JsonPointStore, PostgresPointStore, capTransfers, creditAfterBurn, entryPayout, kstDate, validUserId, summarizeSettlementRows, HISTORY_DEFAULT_LIMIT, HISTORY_MAX_LIMIT, INITIAL_GRANT,
  ENTRY_FEE, ENTRY_BURN_PERCENT, SETTLEMENT_BURN_PERCENT, ADMIN_GRANT_UNIT, ADMIN_GRANT_MAX, ADMIN_GRANT_CATEGORIES, EVENT_REWARD_MAX, DONATION_MAX, NICKNAME_FEE, NICKNAME_COOLDOWN_MS, eventClaimId };
