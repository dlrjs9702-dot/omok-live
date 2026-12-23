'use strict';

// v1.7.15 common point-reward events. An event is only this definition: the server alone decides whether
// it is open (its own clock), which account may claim it and how many points it pays; the client only
// sends the event id. Claiming goes through PointStore.claimEvent (one ledger row + one claim record per
// account and event id, in one atomic write), so a new time-limited point event is one more entry below.
//
// To add an event: append an object to EVENTS (id, title, headline, message, rewardPoints, startAt, endAt,
// buttonLabel, note, successMessage; optional `teaser`: one extra line shown large in the popup). Keep past events in the list: after `endAt` they simply stop being
// offered and can no longer be claimed, and the points and ledger rows already paid stay untouched.

const { EVENT_REWARD_MAX } = require('./point-store');

const EVENTS = [
  {
    id: 'admin_leave_2026_09_30',
    title: '관리자 연가 기념 이벤트',
    headline: '오늘은 관리자가 연가입니다!',
    message: '연가 기념으로 모든 이용자에게 100,000P를 드립니다.',
    rewardPoints: 100_000,
    startAt: '2026-09-30T00:00:00+09:00', // Asia/Seoul, inclusive
    endAt: '2026-10-01T00:00:00+09:00', // exclusive
    buttonLabel: '100,000P 받기',
    note: '오늘 하루 · 계정당 1회',
    successMessage: '연가 기념 포인트를 받았습니다!',
    teaser: '님들은 일하심? ㅋㅋ',
    active: true,
  },
  {
    id: 'skin_launch_2026_10_01',
    title: '스킨 등록 기념 이벤트',
    headline: '스킨 상점이 열렸습니다!',
    message: '스킨 등록 기념으로 모든 이용자에게 200,000P를 드립니다.',
    rewardPoints: 200_000,
    startAt: '2026-10-01T00:00:00+09:00', // Asia/Seoul, inclusive
    endAt: '2026-10-02T00:00:00+09:00', // exclusive
    buttonLabel: '200,000P 받기',
    note: '오늘 하루 · 계정당 1회',
    successMessage: '스킨 등록 기념 포인트를 받았습니다!',
    active: true,
  },
  // 545 (사용자 결정 2026-12-21, rule 330): the new player body everyone's by default -- one notice, the deploy day 05:00 and 3 days
  {
    id: 'new_body_2026_12',
    notice: true,
    title: '새 캐릭터 몸',
    headline: '모든 플레이어가 새 몸으로 바뀌었어요!',
    message: '남자 · 여자 몸이 새로 생겼어요. 새 몸에 입을 옷은 준비 중이에요. 원래 몸이 좋으면 메뉴의 「원래 몸으로 돌아가기」를 눌러요.',
    rewardPoints: 0,
    startAt: '2026-12-21T05:00:00+09:00', /* Asia/Seoul, inclusive */
    endAt: '2026-12-24T05:00:00+09:00', /* exclusive */
    buttonLabel: '확인',
    note: '새 캐릭터 몸 · 3일 동안 알림',
    successMessage: '새 몸으로 즐겁게 놀아요!',
    active: true,
  },
  // 455 (사용자 결정 2026-12-16, rule 330): the five transforms' moves on for everyone -- one notice, the deploy day 05:00 and 3 days
  {
    id: 'hero_move_on_2026_12',
    notice: true,
    title: '변신하면 이제 진짜로 달려요',
    headline: '다섯 변신이 저마다의 몸놀림을 얻었어요!',
    message: '캡틴은 돌진, 아이언맨은 엔진 비행, 슈퍼맨은 바다 위 비행, 배트모빌은 미끄러지기, 스파이더맨은 줄 그네(F · 폰 「능력」). 낚시 손맛 · 섬 전체 목표도 함께 열려요.',
    rewardPoints: 0,
    startAt: '2026-12-17T05:00:00+09:00', /* Asia/Seoul, inclusive */
    endAt: '2026-12-20T05:00:00+09:00', /* exclusive */
    buttonLabel: '확인',
    note: '변신 이동 능력 · 3일 동안 알림',
    successMessage: '즐거운 변신 되세요!',
    active: true,
  },
  // 422 A (사용자 결정 2026-12-15, rule 330): the transform stories' night parts gone -- one notice, the deploy day and 3 days after
  {
    id: 'hero_no_night_2026_12',
    notice: true,
    title: '변신 이야기 밤 조건 없어짐',
    headline: '배트맨 · 아이언맨 · 슈퍼맨 · 스파이더맨 이야기를 이제 낮에도 할 수 있어요!',
    message: '밤에만 하던 단계가 별마루섬 일로 바뀌었어요. 안개 몰래 다가가기 · 빛나는 불씨 돌 찾기 · 바닷가 별 조각 셋 모으기 · 은실 타래 하나 더. 하던 이야기와 받은 능력은 그대로예요.',
    rewardPoints: 0,
    startAt: '2026-12-15T00:00:00+09:00', // Asia/Seoul, inclusive
    endAt: '2026-12-19T00:00:00+09:00', // exclusive
    buttonLabel: '확인',
    note: '변신 이야기 · 3일 동안 알림',
    successMessage: '즐거운 변신 되세요!',
    active: true,
  },
  // v1.10.33 (사용자 지시 2026-10-06): a notice without points (`notice`: nothing to claim, the button only closes it);
  // the price is the town hall's (lib/island-items.js PRICE_BOOSTS, the same day)
  {
    id: 'weed_request_2026_10_06',
    notice: true,
    title: '섬 제초 요청',
    headline: '섬에 풀이 너무 많이 자랐습니다!',
    message: '관공서에서 제초를 부탁드립니다. 뽑은 잡초를 관공서로 가져와 주세요. 오늘 하루는 잡초를 평소의 3배로 정산해 드립니다.', // v1.10.35: the price moved (200P → 600P today)
    rewardPoints: 0,
    startAt: '2026-10-06T00:00:00+09:00', // Asia/Seoul, inclusive
    endAt: '2026-10-07T00:00:00+09:00', // exclusive
    buttonLabel: '확인',
    note: '오늘 하루 · 잡초 3배',
    successMessage: '제초를 부탁드립니다!',
    active: true,
  },
  // v1.10.35 경제 개편 (사용자 확정 2026-10-06): every entry shows it for a few days -- the points went to 0 with this
  // release, prices came down, the island pays more and without a daily limit
  {
    id: 'economy_reset_2026_10',
    notice: true,
    title: '아일랜드 경제 개편',
    headline: '포인트가 초기화되고 가격이 크게 내렸습니다',
    message: '모든 포인트를 0P로 초기화했습니다(스킨·외형은 그대로). 캐릭터 스킨 5만P부터, 염색 5천P, 성형 3만P로 내렸고, 섬 생활 보상은 올리고 하루 한도를 없앴습니다.',
    rewardPoints: 0,
    startAt: '2026-10-06T00:00:00+09:00', // Asia/Seoul, inclusive
    endAt: '2026-10-10T00:00:00+09:00', // exclusive
    buttonLabel: '확인',
    note: '포인트 초기화 · 가격 인하 · 생활 보상 한도 없음',
    successMessage: '새 경제로 즐겨 주세요!',
    active: true,
  },
  // 512 · 514 B 베타 공개 (사용자 결정 12-20): objects' real heights and falling on for everyone, the new body to try from the menu -- 330's one notice, deploy day 05:00, 3 days
  {
    id: 'beta_open_2026_12_21',
    notice: true,
    title: '물건 높이 · 떨어지기 켰어요',
    headline: '물건 높이 · 떨어지기를 바로 켰어요, 어색하면 피드백 주세요',
    message: '의자 · 바위 같은 물건이 실제 높이로 막히고, 높은 곳에서는 떨어져요.',
    rewardPoints: 0,
    startAt: '2026-12-21T05:00:00+09:00', // Asia/Seoul, inclusive
    endAt: '2026-12-24T05:00:00+09:00', // exclusive
    buttonLabel: '확인',
    note: '물건 높이 · 떨어지기 · 3일 동안 알림',
    successMessage: '피드백 기다릴게요!',
    active: true,
  },
  // 583 · 기획-229 「부적록 접속」 on (rule 330): goes out only once the server's BUJEOK_HOME is set -- the day it is on, and 3 days
  {
    id: 'bujeok_open_2026_12',
    notice: true,
    title: '부적록 접속이 열렸어요',
    headline: '섬 아이디 그대로 부적록에 들어가요!',
    message: '로그인한 뒤 「내 계정」에서 「게임 접속」 아래의 「부적록 접속」을 눌러요.',
    rewardPoints: 0,
    startAt: '2026-12-23T00:00:00+09:00', // Asia/Seoul, inclusive
    endAt: '2026-12-26T05:00:00+09:00', // exclusive
    buttonLabel: '확인',
    note: '부적록 접속 · 3일 동안 알림',
    successMessage: '부적록에서 만나요!',
    active: true,
  },
];

const TEXT_LIMITS = { title: 40, headline: 60, message: 120, buttonLabel: 24, note: 40, successMessage: 60, teaser: 40 };
const OPTIONAL_TEXT = new Set(['teaser']);

function text(raw, field) {
  const value = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  if (!value || value.length > TEXT_LIMITS[field]) throw new RangeError(`Invalid event ${field}`);
  return value;
}

function time(raw, field) {
  const value = Date.parse(raw);
  if (typeof raw !== 'string' || !/[zZ]|[+-]\d\d:\d\d$/.test(raw) || !Number.isFinite(value)) throw new RangeError(`Invalid event ${field}`);
  return value;
}

// Throws on a malformed definition, so a typo fails at startup/test time instead of paying wrong points.
function validateEvent(raw) {
  if (typeof raw?.id !== 'string' || !/^[a-z0-9_]{3,60}$/.test(raw.id)) throw new RangeError('Invalid event id');
  const rewardPoints = raw.rewardPoints;
  const notice = raw.notice === true; // v1.10.33: a notice pays nothing and cannot be claimed
  if (notice ? rewardPoints !== 0 : (!Number.isSafeInteger(rewardPoints) || rewardPoints <= 0 || rewardPoints > EVENT_REWARD_MAX)) throw new RangeError('Invalid event reward');
  const startMs = time(raw.startAt, 'startAt');
  const endMs = time(raw.endAt, 'endAt');
  if (endMs <= startMs) throw new RangeError('Event must end after it starts');
  if (typeof raw.active !== 'boolean') throw new TypeError('Event active flag must be a boolean');
  const event = { id: raw.id, rewardPoints, startAt: raw.startAt, endAt: raw.endAt, active: raw.active, ...(notice ? { notice } : {}) };
  for (const field of Object.keys(TEXT_LIMITS)) {
    if (OPTIONAL_TEXT.has(field) && (raw[field] === undefined || raw[field] === null)) continue;
    event[field] = text(raw[field], field);
  }
  return Object.freeze(event);
}

function validateEvents(list) {
  const events = list.map(validateEvent);
  if (new Set(events.map(event => event.id)).size !== events.length) throw new RangeError('Duplicate event id');
  return Object.freeze(events);
}

// 'inactive' (switched off) | 'upcoming' | 'open' | 'ended'
function eventStatus(event, now = Date.now()) {
  if (!event.active) return 'inactive';
  if (now < Date.parse(event.startAt)) return 'upcoming';
  if (now >= Date.parse(event.endAt)) return 'ended';
  return 'open';
}

// What the lobby may see: display text and the reward, never anything the client could use to pay itself.
function publicEvent(event, claimed) {
  const { id, title, headline, message, rewardPoints, buttonLabel, note, successMessage, startAt, endAt, teaser, notice } = event;
  return { id, title, headline, message, rewardPoints, buttonLabel, note, successMessage, startAt, endAt, ...(teaser ? { teaser } : {}), ...(notice ? { notice: true } : {}), claimed: Boolean(claimed) };
}

/* 변신 5종 켜기 (결정 330 · 331, 12-12 총괄 A): the five abilities' notice -- shown 3 days from the moment all five switches were first on
   (kept once on the server, so off and on again never starts it over); 330's 「배포날 05:00」 read as that moment */
const HERO_ABILITIES = Object.freeze(['shield', 'fly_jet', 'fly_cape', 'car', 'web']); /* (97b5b65e: 캡틴's shield -- on from the start -- in 시나모롤's place) */
const heroesAllOn = (sw) => HERO_ABILITIES.every((id) => Boolean(sw?.[id]));
const HERO_NOTICE_MS = 3 * 86400000;
const heroesOnAtNext = (prev, sw, now) => (Number.isFinite(prev) && prev > 0 ? prev : heroesAllOn(sw) ? now : null); /* (the first moment kept: off and on again never moves it) */
function heroesNotice(onAt) {
  if (!Number.isFinite(onAt) || onAt <= 0) return null;
  return validateEvent({
    id: 'heroes_open', notice: true, title: '새 변신 능력 다섯 가지',
    headline: '캡틴 아메리카 · 아이언맨 · 슈퍼맨 · 배트맨 · 스파이더맨이 능력을 얻었어요!',
    message: '관공서 앞 마루에게 변신 이야기를 받아 끝내면 날기 · 배트모빌 · 거미줄을 쓸 수 있어요. 캡틴 방패도 더 세졌어요.',
    rewardPoints: 0, startAt: new Date(onAt).toISOString(), endAt: new Date(onAt + HERO_NOTICE_MS).toISOString(),
    buttonLabel: '확인', note: '새 변신 능력 · 3일 동안 알림', successMessage: '즐거운 변신 되세요!', active: true,
  });
}

/* (415 B 행사 언덕 켬: 330's one notice -- from the first moment the hill is open (switch on, in christmas/winter), kept once, 3 days) */
function hillNotice(onAt) {
  if (!Number.isFinite(onAt) || onAt <= 0) return null;
  return validateEvent({
    id: 'fest_hill_open', notice: true, title: '행사 언덕이 열렸어요',
    headline: '달마루섬 동쪽, 잔치마루 옆에 썰매 언덕이 생겼어요!',
    message: '높이 7 m 언덕을 썰매로 쭉 내려가 보세요. 언덕 아래 눈밭에서 눈사람도 굴리고 꾸밀 수 있어요. 크리스마스와 겨울방학 동안만 열려요.',
    rewardPoints: 0, startAt: new Date(onAt).toISOString(), endAt: new Date(onAt + HERO_NOTICE_MS).toISOString(),
    buttonLabel: '확인', note: '행사 언덕 · 3일 동안 알림', successMessage: '즐거운 썰매 되세요!', active: true,
  });
}

/* 497 A 변신 완주 소식: one row on the board for whoever finished a transformation's story in the last 3 days -- the newest in its
   headline, the rest after it; no points. list = [{ name, hero, at }] oldest first */
const HERO_NAME = Object.freeze({ captainamerica: '캡틴 아메리카', batman: '배트맨', ironman: '아이언맨', superman: '슈퍼맨', spiderman: '스파이더맨' });
function heroDoneNotice(list, now = Date.now()) {
  const recent = (list || []).filter((e) => e && HERO_NAME[e.hero] && now - e.at < HERO_NOTICE_MS && e.at <= now);
  if (!recent.length) return null;
  const last = recent[recent.length - 1]; const who = (e) => String(e.name || '섬 주민').slice(0, 12);
  let message = ''; for (const e of recent.slice().reverse()) { const line = `${who(e)} · ${HERO_NAME[e.hero]}`; if ((message ? `${message}, ${line}` : line).length > 120) break; message = message ? `${message}, ${line}` : line; }
  return validateEvent({
    id: `hero_done_${Math.floor(last.at / 1000)}` /* (#762 review P3: a new finish a new id -- one confirmed before shows again) */, notice: true, title: '변신 완주 소식', headline: `${who(last)}님이 ${HERO_NAME[last.hero]} 이야기를 끝냈어요!`, message,
    rewardPoints: 0, startAt: new Date(recent[0].at).toISOString(), endAt: new Date(last.at + HERO_NOTICE_MS).toISOString(),
    buttonLabel: '확인', note: '변신 완주 · 3일 동안 알림', successMessage: '축하해요!', active: true,
  });
}

module.exports = { EVENTS: validateEvents(EVENTS), validateEvent, validateEvents, eventStatus, publicEvent, HERO_ABILITIES, heroesAllOn, heroesOnAtNext, heroesNotice, hillNotice, HERO_NAME, heroDoneNotice };
