'use strict';

// v1.10.91 경제 값 관리 (IDEAS #future-admin-console ②, 사용자 2026-10-18 「경제 수치 열 수 있게」): the values the
// administrator may change without a deploy -- what the island pays for things, the islanders' errands (G-포인트: the
// solo games pay nothing any more -- their reward rows are gone; a value saved for one is dropped on load). Each has its code default and a range; a change is kept on the server (worldValue 'economy') with who/when/
// before, and can be put back. Everything else stays in code (the ledger, the bank, the tax, quest steps).
// ponytail: module-level overrides, one server process; reloaded from the store at start and on each change
const Items = require('./island-items');

const LIFE = ['weed', 'trash', 'herb', 'berry', 'mushroom', 'harvest', 'candy'];
const range = (def) => ({ min: 1, max: Math.max(10, def * 10) });
/* (383 Codex 371~380 #11: a gem's chance per 10000 (379: 루비·사파이어·에메랄드) its own key -- an administrator's old ‰ value (rare rocks only) is not
   read as ‱ on every rock; it stays the 379 default till set again) */
const gemKey = (g, bonus = false) => `gem${g.per === 10000 ? '10k' : ''}:${g.id}${bonus ? ':bonus' : ''}`;
const DEFS = Object.freeze([
  ...LIFE.map((id) => ({ key: `item:${id}`, group: '생활 자원 판매가', label: Items.ITEMS[id].name, def: Items.ITEMS[id].price })),
  ...Object.keys(Items.ITEMS).filter((id) => id.startsWith('fish_')).map((id) => ({ key: `item:${id}`, group: '물고기 판매가', label: Items.ITEMS[id].name, def: Items.ITEMS[id].price })),
  { key: 'fish:sizeMin', group: '물고기 판매가', label: '크기 가장 작은 끝 값(%)', def: 80 }, // v1.10.231 물고기 크기: the price by size, the average 100
  { key: 'fish:sizeMax', group: '물고기 판매가', label: '크기 가장 큰 끝 값(%)', def: 130 },
  ...Items.GOODS.map((id) => ({ key: `good:${id}`, group: '잡화점 가격', label: Items.ITEMS[id].name, def: Items.ITEMS[id].buy })), // v1.10.92
  // (362 광석 값, 사용자 1A: what the merchant pays each ore, and the 잡화점's times-that for selling them -- notes gather-must-ideas 끝)
  ...require('./island-ores').ORES.map((o) => ({ key: `ore:${o.id}`, group: '광석 값', label: `${o.name} (상인이 사는 값)`, def: o.price })),
  { key: 'ore:shopMul', group: '광석 값', label: '잡화점 파는 값 = 상인 값 × (배)', def: require('./island-ores').SHOP_MUL },
  // (1.10.456 「오늘의 물건」, 사용자 결정 「전부 추천」: the day's materials at the merchant's price times this, each up to this many a person a day)
  { key: 'store:todayMul', group: '광석 값', label: '오늘의 물건 재료 값 = 상인 값 × (배)', def: 2 }, { key: 'store:todayMax', group: '광석 값', label: '오늘의 물건 한 사람 하루 (개, 물건마다)', def: 20 },
  // (366 광석 개편 2: what the merchant pays each gem, and their chances a piece in ‰ -- plain and on a bonus hit)
  ...require('./island-ores').GEMS.flatMap((g) => [{ key: `item:gem_${g.id}`, group: '보석', label: `${g.name} (상인이 사는 값)`, def: g.price }, { key: gemKey(g), group: '보석', label: `${g.name} 나올 확률(${g.per === 10000 ? '‱' : '‰'}, 한 조각에)${g.rare && g.per !== 10000 ? ' · 드묾 이상 바위만' : ''}`, def: g.pm }, { key: gemKey(g, true), group: '보석', label: `${g.name} 나올 확률(${g.per === 10000 ? '‱' : '‰'}, 반짝일 때 맞히면)`, def: g.bonusPm }]), /* (379: 루비·사파이어·에메랄드 in ‱, every rock) */
  // (366 별 조각, notes star-wish-20261118: what the merchant pays, and how often a wish brings the shiny one)
  { key: 'item:star_fragment', group: '별 조각', label: '별 조각 (상인이 사는 값)', def: 3000 },
  { key: 'item:star_fragment_shiny', group: '별 조각', label: '반짝이는 별 조각 (상인이 사는 값)', def: 30000 },
  { key: 'star:shinyPct', group: '별 조각', label: '소원이 반짝이는 별 조각일 확률(%)', def: 10 },
  { key: 'errand:find', group: '주민 심부름 보상', label: '사람 찾기', def: 2000 },
  ...require('../public/plaza/island-projects').PROJECTS.map((p) => ({ key: `project:${p.id}`, group: '섬 가꾸기 사업 목표', label: p.name, def: p.goal })), // v1.10.222
  { key: 'errand:deliver', group: '주민 심부름 보상', label: '물건 전하기', def: 1500 },
  { key: 'errand:far', group: '주민 심부름 보상', label: '먼 주민 거리 한 단계마다 더함(최대 2단계)', def: 500 }, // (묶음 1 멀리 심부름)
  { key: 'errand:buy', group: '주민 심부름 보상', label: '사다 주기(물건값에 더함)', def: 1500 }, // v1.10.92
  { key: 'errand:material', group: '주민 심부름 보상', label: '재료 부탁(재료 상인 값에 더함)', def: 2000 }, // 366
  // 묶음 2 가구점 (docs/furniture-shop-20261019.md): by rarity, the always-on-sale ones, and how many a day one person buys
  // 묶음 4 내 집 (docs/my-home-20261020.md): the house (about five days of a player's earnings), a floor, wallpaper or roof changed
  // 묶음 4-2: the 오두막 first (about two days' earnings), made a 작은 집 later (about five)
  { key: 'home:price_1', group: '내 집', label: '오두막 값(한 번에)', def: 20000 },
  { key: 'home:price_2', group: '내 집', label: '집 넓히기(작은 집)', def: 50000 },
  { key: 'home:price_3', group: '내 집', label: '집 넓히기(큰 집)', def: 100000 }, // (묶음 4-2 3단계: 약 10일치 벌이)
  { key: 'home:price_4', group: '내 집', label: '집 넓히기(2층 큰 집)', def: 200000 }, // (R8 4단계: 약 20일치 벌이, 제안)
  { key: 'home:style', group: '내 집', label: '바닥·벽지·지붕 바꾸기', def: 1000 },
  { key: 'home:ext:scale', group: '내 집', label: '집 꾸미기 재료 배수', def: 1 }, /* (1.10.450 결정 29: the dye amounts × this, rounded up) */
  { key: 'furniture:common', group: '가구점', label: '흔함 가구', def: 3000 },
  { key: 'furniture:uncommon', group: '가구점', label: '보통 가구', def: 6000 },
  { key: 'furniture:rare', group: '가구점', label: '드묾 가구', def: 15000 },
  { key: 'furniture:base', group: '가구점', label: '늘 파는 가구', def: 1000 },
  { key: 'furniture:perDay', group: '가구점', label: '한 사람 하루 구매 수(전시품)', def: 3 },
  { key: 'furniture:reform', group: '가구점', label: '가구 리폼(색 바꾸기) 한 번', def: 3000 }, // v1.10.226
  // v1.10.225 마당 꾸미기 (docs/yard-20261102.md): the 「마당」 shelf's twelve, and the yard made bigger at the 관공서
  ...Object.entries({ fence_wood: 2000, fence_stone: 3000, fence_flower: 4000, stepping_stones: 3000, garden_light: 6000, birdhouse: 7000, flowerbed: 8000, planter_box: 8000, mailbox: 9000, bench: 10000, lantern_stone: 12000, arch: 20000, farm_bed: 10000,
    /* v1.10.319 111b 새 마당 물건 25 (notes docs/yard-111b-prices-20261110.md, 총괄 승인) */
    wooden_pin: 1000, spade: 2000, pebbles: 2000, fence_veg_b: 2500, fence_veg_a: 3000, watering_can: 3000, bucket: 3000, wooden_box: 3000, milk_can: 4000, water_jar: 4000,
    gate_stick: 5000, fence_lattice: 5000, ladder: 5000, barrel: 5000, duck: 5000, gate_plank: 6000, wall_brick_high: 6000, hay_bale: 6000, log_bench: 8000, farm_sign: 8000,
    gate_iron: 9000, hand_cart: 12000, stall_awning: 20000, fountain: 30000, greenhouse_small: 40000 })
    .map(([shape, def]) => ({ key: `yard:${shape}`, group: '마당', label: require('../public/plaza/island-furniture').good(`yard_${shape}__plain`).name, def })),
  { key: 'yard:price_2', group: '마당', label: '마당 넓히기 1', def: 100000 },
  { key: 'yard:price_3', group: '마당', label: '마당 넓히기 2', def: 200000 },
  // 1.10.386 마당 창고 (사용자 결정 19: 「10만 > 30만 > 50만 > 100만」): building it (20 slots), then 40, 60, 100
  { key: 'storehouse:price_1', group: '마당', label: '마당 창고 짓기 (20칸)', def: 100000 },
  { key: 'storehouse:price_2', group: '마당', label: '마당 창고 넓히기 (40칸)', def: 300000 },
  { key: 'storehouse:price_3', group: '마당', label: '마당 창고 넓히기 (60칸)', def: 500000 },
  { key: 'storehouse:price_4', group: '마당', label: '마당 창고 넓히기 (100칸)', def: 1000000 },
  { key: 'gift:skinPerDay', group: '선물', label: '스킨 선물 하루 횟수(보내는 사람)', def: 5 }, // 3-1 스킨 선물 (사용자 2026-10-19)
  // 문제 기록 3회차 21 (사용자 결정 10/22 「기존 펫 가격대」): the counter's pets -- a transformation small, 메타몽
  { key: 'pet:transform_animal', group: '펫샵', label: '변신 펫(동물)', def: 8000 },
  { key: 'pet:transform_ip', group: '펫샵', label: '변신 펫(캐릭터)', def: 12000 },
  { key: 'pet:ditto', group: '펫샵', label: '메타몽', def: 12000 },
  // v1.10.195 가방 늘리기 (docs/bag-redesign-20261027.md 7): bought once for good at the 잡화점
  { key: 'bag:24', group: '가방', label: '가방 24칸으로 늘리기', def: 50000 },
  { key: 'bag:32', group: '가방', label: '가방 32칸으로 늘리기', def: 150000 },
  // v1.10.297 물고기 통·곤충 채집통 (notes docs/fish-keepnet-20261109.md, 사용자 확정), once each at the 잡화점 -- 362 (사용자 1A): 50 -> 100 -> 200
  /* (1.10.430 인벤토리 2차 결정 2A: 채집 바구니 · 재료 상자 the same steps and prices) */
  ...[['keepnet', '물고기 통'], ['bugbox', '곤충 채집통'], ['basket', '채집 바구니'], ['matbox', '재료 상자']].flatMap(([k, name]) => [[50, 300000], [100, 800000], [200, 2000000]].map(([n, def]) => ({ key: `${k}:${n}`, group: '가방', label: `${name} ${n}칸`, def }))),
  // R2 호감도 = 보상 (사용자 2026-10-22): a level reached, once per islander; a friendly asker's errand pays a little more
  { key: 'affinity:known', group: '주민 호감도', label: '아는 사이가 되면(주민마다 한 번)', def: 2000 },
  { key: 'affinity:close', group: '주민 호감도', label: '친한 사이가 되면(주민마다 한 번, 가구 하나와 함께)', def: 5000 },
  { key: 'affinity:closeErrand', group: '주민 호감도', label: '친한 주민 심부름 보상(%)', def: 110 },
  { key: 'affinity:bestieErrand', group: '주민 호감도', label: '단짝 주민 심부름 보상(%)', def: 120 },
  { key: 'taxi:fare', group: '섬 택시', label: '택시 기본료(한 번)', def: 1000 }, // (v1.10.271; 1.10.327 사용자: everyone pays, a home or not)
  { key: 'taxi:dayPass', group: '섬 택시', label: '택시 하루 자유이용권(그날 0~24시)', def: 8000 }, // (1.10.327; 1.10.392 N4-b 결정 40 A: 5,000 -> 8,000)
  { key: 'taxi:per100', group: '섬 택시', label: '택시 요금(길 100 m마다, 가까운 100 m로)', def: 250 }, // (1.10.392 N4-b 결정 40 A · n4-plan §5-5: by the road's length)
  { key: 'taxi:minFare', group: '섬 택시', label: '택시 가장 적은 요금', def: 500 }, // (1.10.392)
  // v1.10.318 마당 농사·집 손보기 (public/plaza/island-farm.js): the crops and the small stone as sold, the week's 보답
  ...Object.keys(Items.ITEMS).filter((id) => id.startsWith('crop_') || id === 'stone').map((id) => ({ key: `item:${id}`, group: '마당 농사 판매가', label: Items.ITEMS[id].name, def: Items.ITEMS[id].price })),
  { key: 'upkeep:reward', group: '내 집', label: '집 손보기 한 주 다 넣은 보답', def: 10000 },
  { key: 'affinity:talkDaily', group: '주민 호감도', label: '대화 나무에서 오르는 호감도(주민마다 하루 최대)', def: 2 }, // (v1.10.266 총괄 검토: +1 a fitting reply, this many a day at most; the day's first talk +1 apart)
  // v1.10.278 주민 내기 (notes docs/resident-bets-design-20261025.md 「2026-11-08 갱신」): its 호감도 apart from the talks'; light stakes
  { key: 'affinity:betDaily', group: '주민 호감도', label: '내기로 오르는 호감도(주민마다 하루, 이기든 지든)', def: 1 },
  { key: 'bet:dailyWinMax', group: '주민 내기', label: '하루 딴 돈 최대(순이익, 모든 내기 합)', def: 30000 },
  { key: 'bet:scoreStakeMax', group: '주민 내기', label: '점수 내기 판돈 최대', def: 5000 },
  { key: 'bet:stakeMax', group: '주민 내기', label: '대국 내기 판돈 최대', def: 10000 },
  // 경제 점검 ⑥ (economy-audit-20261025, 사용자 2026-10-25): the deposit's tiers (‰ a day: 30 = 3%), the climbing prizes
  // (lowered), the attendance (lowered, and a 7-day streak's extra)
  { key: 'bank:tier1', group: '예금 이자', label: '첫 구간 끝(P)', def: 500000 },
  { key: 'bank:rate1', group: '예금 이자', label: '첫 구간 이자(‰/일)', def: 30 },
  { key: 'bank:tier2', group: '예금 이자', label: '둘째 구간 끝(P)', def: 5000000 },
  { key: 'bank:rate2', group: '예금 이자', label: '둘째 구간 이자(‰/일)', def: 5 }, // (1.10.330 사용자 75A: 15 -> 5 -- 1.5% -> 0.5% a day)
  { key: 'bank:rate3', group: '예금 이자', label: '그 위 이자(‰/일)', def: 1 }, // (1.10.330 사용자 75A: 5 -> 1 -- 0.5% -> 0.1% a day)
  { key: 'climb:week1', group: '등반 상', label: '주간 1위', def: 200000 },
  { key: 'climb:week2', group: '등반 상', label: '주간 2위', def: 150000 },
  { key: 'climb:week3', group: '등반 상', label: '주간 3위', def: 100000 },
  { key: 'climb:week4', group: '등반 상', label: '주간 4~20위', def: 30000 },
  { key: 'climb:dailyMax', group: '등반 상', label: '하루 최대(정상 3,000m)', def: 30000 },
  { key: 'attendance:daily', group: '출석', label: '하루 출석', def: 30000 },
  { key: 'attendance:streak7', group: '출석', label: '7일 연속 그날 더', def: 20000 },
  // E1 매주 대회 (사용자 2026-10-25 A안: 토 낚시·일 곤충, 트로피·칭호에 더해 포인트는 작게, 참가는 도장)
  { key: 'contest:1', group: '매주 대회 상', label: '그날 1등', def: 10000 },
  { key: 'contest:2', group: '매주 대회 상', label: '그날 2등', def: 6000 },
  { key: 'contest:3', group: '매주 대회 상', label: '그날 3등', def: 3000 },
].map((d) => Object.freeze({ ...d, ...range(d.def) })));
const BY_KEY = new Map(DEFS.map((d) => [d.key, d]));
let overrides = {};

const value = (key) => overrides[key] ?? BY_KEY.get(key)?.def ?? null;
const priceOf = (itemId) => (String(itemId).startsWith('ore_') ? overrides[`ore:${String(itemId).slice(4)}`] : overrides[`item:${itemId}`]) ?? null; // (null: the item's own price; 362: an ore's by `ore:<id>`)
// (362) what the 잡화점 asks for a stone or an ore: what the merchant pays it, times `ore:shopMul`
const shopOrePrice = (itemId, mulKey = 'ore:shopMul') => { const base = priceOf(itemId) ?? (Items.ITEMS[itemId]?.price || Items.ITEMS[itemId]?.worth || 0); return Math.round(base * value(mulKey)); }; /* (456: 'store:todayMul' the day's) */
function load(saved) { overrides = {}; for (const [k, v] of Object.entries(saved?.values || {})) if (BY_KEY.has(k) && valid(k, v)) overrides[k] = v; }
const valid = (key, v) => { const d = BY_KEY.get(key); return Boolean(d) && Number.isSafeInteger(v) && v >= d.min && v <= d.max; };
// a change: { key: number | null (back to the default) } -> the next saved document, or { error, key }
function change(saved, changes, by, at) {
  const values = { ...(saved?.values || {}) }; const history = [...(saved?.history || [])];
  const entries = Object.entries(changes || {});
  if (!entries.length || entries.length > DEFS.length) return { error: 'EMPTY' };
  for (const [key, v] of entries) {
    if (!BY_KEY.has(key)) return { error: 'UNKNOWN', key };
    if (v !== null && !valid(key, v)) return { error: 'RANGE', key };
  }
  for (const [key, v] of entries) {
    const before = values[key] ?? BY_KEY.get(key).def; const after = v ?? BY_KEY.get(key).def;
    if (before === after && (v === null) === !(key in values)) continue;
    if (v === null) delete values[key]; else values[key] = v;
    history.unshift({ at, by, key, label: `${BY_KEY.get(key).group} · ${BY_KEY.get(key).label}`, before, after });
  }
  if (['bank:tier1', 'bank:tier2'].some((k) => k in changes) && (values['bank:tier1'] ?? BY_KEY.get('bank:tier1').def) > (values['bank:tier2'] ?? BY_KEY.get('bank:tier2').def)) return { error: 'RANGE', key: 'bank:tier1' }; /* (the deposit's first tier ends before the second) */
  return { saved: { values, history: history.slice(0, 200) } };
}
// what the administrator sees (383 Codex 371~380 #11: the value in use -- a saved one out of its range now is not, so not shown as set)
const view = (saved) => ({ defs: DEFS.map((d) => { const v = saved?.values?.[d.key]; const ok = v !== undefined && valid(d.key, v); return { ...d, value: ok ? v : d.def, changed: ok }; }), history: saved?.history || [] });

const isSet = (key) => key in overrides; // (1.10.330: the administrator's saved value in use, not the default -- the [economy] line's rates)
module.exports = { DEFS, value, priceOf, shopOrePrice, load, change, view, valid, isSet, gemKey };
