'use strict';

// Cosmetic skins: a points sink that never changes a game's rules or what its board says. This file is the catalog
// (ids, tiers, prices, names) and the small rules around it; how a skin looks lives in public/skin-*.js.
// A skin is bought once per account with points (ledger reason `skin_purchase`, never refunded or traded) -- or, since
// 3-1 꾸미기 창 (사용자 2026-10-19 「선물 허용으로」), bought for someone else (`skin_gift` on the giver: the giver pays,
// the skin is the recipient's own from then on, a note comes to their 우체통; not to oneself, not one they already own,
// never an IP skin or IP transformation (IP_SKIN_IDS: they may be taken back and refunded later), a few a day per giver
// -- economy 'gift:skinPerDay' -- and one request paid once),
// equipped per game and slot, and shown identically to everyone in the room (the server shares each player's
// equipped `skin` and the host's room `theme` in the public room state; clients only draw them).
//
// Confirmed catalog (IDEAS.md 「게임별 스킨 카탈로그」): per official game 5 common (500,000P) + 3 premium
// (1,000,000P) + 2 room themes (1,500,000P) + 1 legend (3,000,000P). Slots: `piece` (common / premium / legend, one
// per game) and `theme` (room theme, one per game, applied from the host's equipped one). A legend takes the `piece`
// slot. The whole catalog is written down here, but a game only sells skins once its art exists (ACTIVE_FAMILIES).
// The five S1 omok material skins (v1.7.30) stay on sale and stay equippable (`legacy`).

// v1.10.35 경제 기준(통합, 사용자 확정 2026-10-06): game skins at about a fifth of before (500,000 / 1,000,000 /
// 1,500,000 / 3,000,000P), so a short visit buys something.
const TIERS = Object.freeze({
  common: Object.freeze({ label: '일반', price: 100_000, slot: 'piece' }),
  premium: Object.freeze({ label: '고급', price: 200_000, slot: 'piece' }),
  theme: Object.freeze({ label: '방 테마', price: 300_000, slot: 'theme' }),
  legend: Object.freeze({ label: '전설', price: 600_000, slot: 'piece' }),
  rare: Object.freeze({ label: '희귀', price: 200_000, slot: 'piece' }), // v1.10.32: character skins only (CHARACTER_PRICES)
});
// v1.9.2 광장 아바타: `hair`, `outfit`, `hat` hold avatar items (family `avatar`); `title` holds the legend skin whose
// name is shown under the player's name in the plaza (only an owned legend can be the title).
// v1.10.32: the 잡화점 accessories -- 모자 / 망토 / 꼬리 / 신발 / 목걸이, one each (IDEAS 「꾸미기 점포 세분화」).
const SLOTS = Object.freeze(['piece', 'theme', 'hair', 'outfit', 'hat', 'title', 'cape', 'tail', 'shoes', 'necklace', 'transform']); // v1.10.91 transform
const AVATAR_SLOTS = Object.freeze({ hair: '헤어', outfit: '의상', hat: '모자·장식', cape: '망토', tail: '꼬리', shoes: '신발', necklace: '목걸이' });

// v1.9.2 광장 아바타 스킨 (IDEAS 「아바타 스킨 상점 판매」; items and prices are Claude's proposal, 2026-10-03).
// Ids are `avatar_<slot>_<n>` by position: never reorder. Prices are lower than game skins (an avatar is worn everywhere).
// v1.10.35: one price list for every character skin, the older items too (CHARACTER_PRICES)
const AVATAR_ITEMS = Object.freeze({
  hair: [['common', '양갈래 머리'], ['common', '곱슬 머리'], ['common', '포니테일'], ['premium', '뾰족 머리'], ['premium', '무지개 머리'], ['legend', '별빛 머리']],
  outfit: [['common', '멜빵바지'], ['common', '줄무늬 티셔츠'], ['premium', '한복 저고리'], ['premium', '우주복'], ['legend', '왕실 망토']],
  hat: [['common', '밀짚모자'], ['common', '고양이 귀'], ['premium', '꽃 화관'], ['premium', '왕관'], ['legend', '천사 후광']],
});

// v1.10.32 캐릭터 스킨 (2026-10-05 skins pack, the common-rig parts; IDEAS 「꾸미기 점포 세분화」 4등급 가격, 사용자
// 확정 2026-10-05): 일반 100,000P / 고급 300,000P / 희귀 700,000P / 전설 1,500,000P, owned for good, worn and taken off
// for free, never bought twice. They follow the items above in each slot (ids continue the numbering, never reorder);
// the older items keep their prices. The tier is the design's: plain shapes common, a clear silhouette or detail
// premium, a striking shape rare, the few that change the whole figure legend. Five designs of the pack were already
// on sale as older items (양갈래·곱슬·포니테일·뾰족 머리, 밀짚모자·꽃 화관·왕관) and are not sold twice; the eyes, nose
// and mouth are 성형외과 designs (FACE_PARTS), never owned items.
// v1.10.35 경제 기준(통합): 일반 50,000 / 고급 100,000 / 희귀 200,000 / 전설 400,000P (were 100,000 / 300,000 / 700,000 /
// 1,500,000P, the older items 200,000 / 500,000 / 1,500,000P). No refund of the difference (사용자 선택 B).
const CHARACTER_PRICES = Object.freeze({ common: 50_000, premium: 100_000, rare: 200_000, legend: 400_000 });
const AVATAR_PRICES = CHARACTER_PRICES;
const CHARACTER_ITEMS = Object.freeze({
  hair: [['common', '짧은 크루컷'], ['common', '옆가르마'], ['common', '단발'], ['premium', '긴 생머리'], ['premium', '올림머리'], ['rare', '땋은 머리']],
  outfit: [['common', '캐주얼 반팔'], ['common', '후드티'], ['premium', '세일러복'], ['premium', '정원사 앞치마'], ['rare', '탐험가 조끼'], ['premium', '짧은 우비'],
    ['legend', '둥근 기사복'], ['rare', '짧은 마법사 로브'], ['rare', '짧은 원피스'], ['common', '스포츠복']],
  hat: [['common', '방울 비니'], ['common', '베레모'], ['common', '챙모자'], ['premium', '중절모'], ['rare', '마법사 모자'], ['rare', '토끼 귀 머리띠'], ['premium', '헤드폰']],
  cape: [['common', '짧은 망토'], ['common', '긴 망토'], ['premium', '후드 망토'], ['premium', '갈라진 망토'], ['premium', '물결 망토'], ['rare', '잎사귀 망토'],
    ['legend', '왕실 망토'], ['rare', '별 장식 망토'], ['legend', '작은 날개 망토'], ['premium', '판초 망토']],
  tail: [['common', '고양이 꼬리'], ['rare', '여우 꼬리'], ['common', '토끼 꼬리'], ['premium', '너구리 꼬리'], ['rare', '다람쥐 꼬리'], ['legend', '작은 용 꼬리'],
    ['premium', '사자 꼬리'], ['common', '강아지 꼬리'], ['rare', '하트 끝 꼬리'], ['premium', '리본 꼬리']],
  shoes: [['common', '운동화'], ['premium', '짧은 부츠'], ['premium', '장화'], ['common', '샌들'], ['common', '로퍼'], ['premium', '리본 구두'], ['premium', '등산화'],
    ['rare', '기사 신발'], ['rare', '털 신발'], ['rare', '동물 슬리퍼']],
  necklace: [['common', '동전 목걸이'], ['premium', '별 목걸이'], ['common', '하트 목걸이'], ['rare', '달 목걸이'], ['legend', '보석 목걸이'], ['common', '잎 목걸이'],
    ['premium', '조개 목걸이'], ['rare', '열쇠 목걸이'], ['premium', '방울 목걸이'], ['rare', '자물쇠 목걸이']],
});
// v1.10.36 할로윈 (2026-10-06 Halloween pack, IDEAS 「10월 할로윈」: sold for good, not only in October; tiers Claude's by
// shape, effect and rarity -- 전설 the vampire suit and the moon-and-stars cape). They follow in each slot (ids continue).
const HALLOWEEN_ITEMS = Object.freeze({
  hair: [['common', '호박잎 단발'], ['premium', '초승달 양쪽 올림머리'], ['premium', '마녀 물결머리'], ['common', '흡혈귀 넘김머리'], ['rare', '유령 구름머리']],
  outfit: [['premium', '호박 축제복'], ['rare', '짧은 마녀 원피스'], ['legend', '흡혈귀 조끼 정장'], ['premium', '포근한 미라복'], ['premium', '유령 물결 튜닉']],
  hat: [['rare', '휘어진 마녀모자'], ['premium', '호박 베레모'], ['common', '박쥐 날개 머리띠'], ['common', '미라 매듭 두건'], ['premium', '꼬마 유령 모자']],
  cape: [['premium', '박쥐 물결 망토'], ['legend', '달과 별 마녀 망토'], ['premium', '유령 꼬리 망토']],
  tail: [['premium', '작은 화살 악마 꼬리'], ['rare', '둥근 도깨비불 꼬리'], ['premium', '호박 덩굴 꼬리']],
  shoes: [['premium', '둥근 말림 마녀 구두'], ['premium', '미라 붕대 부츠'], ['common', '호박 슬리퍼']],
  necklace: [['rare', '호박 랜턴 목걸이'], ['premium', '박쥐 펜던트'], ['premium', '초승달 열쇠 목걸이']],
});
// v1.10.74 스킨 2배 (IDEAS #future-skins-double, Codex assets 27): 112 original avatar parts (ids avatar_x2_<slot>_<name>,
// file wear/x2_<slot>_<name>) in the tiers' usual mix, and 44 character parts (ids avatar_ip_<character>_<slot>, files in
// wear-ip/) -- fan art of outside characters for a non-commercial family game: each carries `ip` (its owner) and
// `character`; never the common tier (an outfit is the character's legend; 쿠로미's hood too). IP_SKINS=off on the
// server leaves them out of the whole catalog -- the shop, the look, rooms -- and anyone wearing one shows the default.
// Before any paid or public release they are deleted and their buyers refunded (IDEAS, 필수).
const { X2_ITEMS, IP_ITEMS, IP_GAME, WINTER_ITEMS } = require('../public/plaza/skins-x2.js'); // the one list (the island's wardrobe reads it too)
const IP_ON = typeof process === 'undefined' || process.env.IP_SKINS !== 'off';
// v1.10.90 IP 스킨 정리 (IDEAS #future-skins-double ③): every character (IP) skin id, kept whether the switch is on or off --
// with IP_SKINS=off the server refunds what each owner paid for them, once, and takes them out of the bags and slots
const IP_SKIN_IDS = [];
// 변신 옷 정리 (사용자 2026-10-21, gamecenter-notes docs/outfit-clipping-20261021.md): the parts that came with each
// transformation (IP 12 x 4, animals 10 x 5) are no longer sold or worn -- the transformation alone stays. Kept here only
// for what they cost (a transformation's price is still its parts' together) and for the refund of their owners.
const RETIRED_PART_IDS = [];
const CharacterTransformations = require('../public/plaza/character-transformations.js');

const LATER_ITEMS = Object.freeze(Object.fromEntries(Object.keys(AVATAR_SLOTS).map((slot) => [slot, [...(CHARACTER_ITEMS[slot] || []), ...(HALLOWEEN_ITEMS[slot] || [])]])));

// family -> names. Ids are `<family>_c1..c5`, `_p1..p3`, `_t1..t2`, `_l1` (positions in these lists, never reorder).
const CATALOG = Object.freeze({
  // v1.8.7 (IDEAS 「배경 테마-전설 스킨 대응 구조」): a game may have one legend per room theme. `legend` is then a
  // list (ids `_l1`, `_l2` by position, never reorder: `_l1` is the legend already sold) and `pairs` names each
  // legend's matching theme (theme A ↔ legend A). Games that still have one legend keep the plain string.
  omok: { name: '오목', common: ['냥발석', '태극석', '기어코어', '행성석', '도깨비석', '해바라기석', '단추석', '거북등석', '구름석', '수박석'], premium: ['벚꽃석', '번개핵', '용암핵', '물방울핵', '눈송이핵', '불꽃놀이핵'], theme: ['조선 기원', '별빛 천문대', '바닷속 정원'], legend: ['천상 바둑', '왕실 기보', '심해 진주'],
    pairs: { l1: 't2', l2: 't1', l3: 't3' } }, // v1.10.90 스킨 2배: c6~c10, p4~p6, t3, l3
  connect4: { name: '사목', common: ['로켓칩', '기어칩', '눈알몬스터칩', '별코인', '아케이드 토큰', '도넛칩', '쿠키칩', '레코드판', '무당벌레칩', '주사위칩'], premium: ['플라즈마 코어', '홀로 디스크', '운석 코어', '네온 링', '버블 젤리', '자석 코어'], theme: ['80년대 오락실', '우주 정거장', '오로라 설원'], legend: ['코스믹 커넥트', '픽셀 챔피언', '오로라 크리스탈'],
    pairs: { l1: 't2', l2: 't1', l3: 't3' } },
  yut: { name: '윷놀이', common: ['병아리', '장난감 자동차', '꼬마 도깨비', '조선 무사', '미니 로봇', '펭귄', '꼬마 곰', '개구리', '고양이', '물고기'], premium: ['유령 행렬', '기사단', '소형 우주선', '해적선', '열기구', '꼬마 용', '밤장난 꼬마 마녀'], theme: ['설날 한옥마당', '달나라 윷판', '단풍 산길', '한밤의 마녀 윷판'], legend: ['사방신', '옥토끼 원정대', '호랑이 장군'],
    pairs: { l1: 't1', l2: 't2', l3: 't3' } }, // R5 (gamecenter-notes yut-skin-night-imp-order-20261012.md): p7 밤장난 꼬마 마녀, t4 한밤의 마녀 윷판 (no pair)
  dots: { name: '점과 상자', common: ['대나무', '밧줄', '철도 레일', '쇠사슬', '크레용 획', '리본', '지퍼', '나무 울타리', '털실', '진주 목걸이'], premium: ['전기 케이블', '용암 균열', '레이저 빔', '무지개 길', '얼음 기둥', '꽃 넝쿨'], theme: ['낙서 공책', '사이버 회로판', '밤하늘 지도'], legend: ['회로 지배자', '낙서 마법사', '별자리 지도'],
    pairs: { l1: 't2', l2: 't1', l3: 't3' } },
  bingo: { name: '빙고', common: ['냥발 도장', '왁스 봉인', '조준경', '포커칩', '꽃도장', '하트 스티커', '별 도장', '크레용 동그라미', '체크 표시', '도넛 마커'], premium: ['레이저 마커', '불꽃 인장', '홀로그램 마커', '물감 튀김', '네잎클로버', '반짝 왕관'], theme: ['학교 축제', '카지노 쇼홀', '놀이공원'], legend: ['잭팟 빙고', '축제 응원단', '회전목마'],
    pairs: { l1: 't2', l2: 't1', l3: 't3' } },
  baseball: { name: '숫자야구', common: ['야구 전광판', '형사 수첩', '슬롯머신', '금고 다이얼', '실험실 표본판', '칠판', '전자계산기', '편지지', '나무 간판', '체크 무늬'], premium: ['첩보 터미널', '홀로그램 분석기', '보안 금고', '네온 사인', '타자기', '레트로 TV'], theme: ['야구장 덕아웃', '극비 연구소', '해적선 갑판'], legend: ['마스터 코드', '끝내기 홈런', '보물 지도'],
    pairs: { l1: 't2', l2: 't1', l3: 't3' } },
  pictionary: { name: '그림 맞히기', common: ['왕연필', '통통 크레용', '페인트 붓', '만년필', '스프레이캔', '분필', '형광펜', '사인펜', '점묘 펜', '리본 붓'], premium: ['별빛 펜', '무지개 붓', '마법 깃펜', '하트 펜', '버블 붓', '불꽃 펜'], theme: ['미술교실', '한밤의 화실', '수채화 스케치북'], legend: ['꿈을 그리는 붓', '황금 팔레트', '수채화 붓'],
    pairs: { l1: 't2', l2: 't1', l3: 't3' } },
  twentyquestions: { name: '스무고개', common: ['탐정 메모', '신문기사', '무전기', '연구 표본표', '암호 쪽지', '포스트잇', '도서관 카드', '말풍선', '영수증', '모눈 공책'], premium: ['마법 수정구', '암호 해독기', '홀로그램 질문판', '마법 두루마리', '별빛 편지', '네온 채팅'], theme: ['탐정 사무소', 'TV 퀴즈쇼', '안개 낀 런던'], legend: ['진실의 문', '골든 버저', '명탐정 돋보기'],
    pairs: { l1: 't1', l2: 't2', l3: 't3' } },
  liar: { name: '라이어게임', common: ['탐정 배지', '수배전단', '타로카드', '비밀봉투', '카세트 신분증', '연애편지', '종이비행기', '포춘쿠키', '교실 쪽지', '탐험가 일지'], premium: ['첩보요원 카드', '왕실 가면', '홀로그램 ID', '스파이 무전', '얼음 결정', '황금 초대장'], theme: ['취조실', '가면무도회장', '구미호 숲'], legend: ['무명의 왕', '심문관의 램프', '구미호 가면'],
    pairs: { l1: 't2', l2: 't1', l3: 't3' } },
  davinci: { name: '다빈치 코드', common: ['도미노 석판', '기계식 자물쇠', '룬 석판', '카지노 플라크', '비밀문서 파일', '별자리 패', '나무 블록', '키보드 키', '체스 타일', '조개 패'], premium: ['태엽 암호기', '암호 유리판', '홀로그램 키', '얼음 큐브', '네온 패', '자개 패'], theme: ['르네상스 서재', '거대 금고실', '시계탑 기계실'], legend: ['금단의 암호', '황금 금고', '시계탑 암호'],
    pairs: { l1: 't1', l2: 't2', l3: 't3' } },
  oldmaid: { name: '도둑잡기', common: ['고양이 괴도', '장난감 상자', '신문 수배전단', '몬스터 카드', '카지노 카드', '별무늬 뒷면', '사탕 줄무늬', '부엉이 뒷면', '체크무늬 뒷면', '종이학 뒷면'], premium: ['탐정 파일', '월광 괴도', '야광 카드', '은하 뒷면', '불꽃 뒷면', '얼음 뒷면'], theme: ['고풍 저택', '야간 특급열차', '마술 극장'], legend: ['괴도와 탐정', '야간 특급 승차권', '마술사의 모자'],
    pairs: { l1: 't1', l2: 't2', l3: 't3' } },
  halligalli: { name: '할리갈리', common: ['만화책 카드', '과일상자 카드', '픽셀게임 카드', '스티커북 카드', '몬스터 연구소 카드', '그림책 카드', '레모네이드 카드', '숲속 카드', '젤리 카드', '오락실 티켓'], premium: ['유리 아케이드', '네온 페스티벌', '팝아트 폭발', '얼음 사탕', '무지개 카드', '별빛 카드'], theme: ['과일시장', '한여름 피크닉', '딸기 농장'], legend: ['황금 종 축제', '한여름 수박 축제', '딸기 축제'],
    pairs: { l1: 't1', l2: 't2', l3: 't3' } },
  gostop: { name: '고스톱·맞고', common: ['도깨비 문양', '조선 왕실 인장', '호랑이 민화', '복주머니', '밤까치', '매화 뒷면', '청자 뒷면', '태극 부채', '색동 뒷면', '연꽃 뒷면'], premium: ['자개함', '먹빛 도깨비', '금박 왕실', '단청 뒷면', '쥐불놀이', '눈꽃 한지'], theme: ['조선 사랑방', '달빛 정자', '궁궐 연회장'], legend: ['왕실 화투', '월광 화투', '봉황 화투'],
    pairs: { l1: 't1', l2: 't2', l3: 't3' } },
  othello: { name: '오델로', common: ['왕관 인장', '고양이 발', '톱니기어', '행성 문양', '방패 문장', '음표 인장', '닻 문장', '나뭇잎 문양', '하트 인장', '열쇠 문장'], premium: ['프리즘 코어', '태양·달', '얼음·불꽃', '나침반', '모래시계', '거울 디스크'], theme: ['고전 응접실', '우주의 일식', '정원 미로'], legend: ['일식과 월식', '회중시계', '장미 문장'],
    pairs: { l1: 't2', l2: 't1', l3: 't3' } },
});

// Games whose skin art is drawn (family name -> the game types that share it). 오목 2vs2 shares the 오목 skins.
const ACTIVE_FAMILIES = Object.freeze({ omok: ['omok', 'omok2v2'], connect4: ['connect4', 'orbit4'] /* (달무리 사목 wears the 사목 chips -- 결정 59-7 A) */, othello: ['othello'], yut: ['yut'], dots: ['dots'], bingo: ['bingo'], baseball: ['baseball'], pictionary: ['pictionary'], twentyquestions: ['twentyquestions'], liar: ['liar'], davinci: ['davinci'], oldmaid: ['oldmaid'], halligalli: ['halligalli'], gostop: ['gostop'] });
const FAMILY_OF_GAME = Object.freeze(Object.fromEntries(Object.entries(ACTIVE_FAMILIES).flatMap(([family, games]) => games.map(game => [game, family]))));
const FAMILY_NAMES = Object.freeze({ ...Object.fromEntries(Object.keys(ACTIVE_FAMILIES).map(family => [family, CATALOG[family].name])), avatar: '광장 아바타' });

const LEGACY = [
  { id: 'omok_common_obsidian', family: 'omok', tier: 'common', name: '흑요석과 진주', legacy: true },
  { id: 'omok_common_jade', family: 'omok', tier: 'common', name: '비취와 백옥', legacy: true },
  { id: 'omok_common_amber', family: 'omok', tier: 'common', name: '호박과 수정', legacy: true },
  { id: 'omok_common_porcelain', family: 'omok', tier: 'common', name: '청화 자기', legacy: true },
  { id: 'omok_common_bronze', family: 'omok', tier: 'common', name: '청동과 은', legacy: true },
];

function definitions() {
  const list = []; const retired = [];
  for (const family of Object.keys(ACTIVE_FAMILIES)) {
    const c = CATALOG[family];
    c.common.forEach((name, i) => list.push({ id: `${family}_c${i + 1}`, family, tier: 'common', name }));
    c.premium.forEach((name, i) => list.push({ id: `${family}_p${i + 1}`, family, tier: 'premium', name }));
    const pairOf = {}; // legend <-> theme, both directions
    for (const [legend, theme] of Object.entries(c.pairs || {})) { pairOf[`${family}_${legend}`] = `${family}_${theme}`; pairOf[`${family}_${theme}`] = `${family}_${legend}`; }
    c.theme.forEach((name, i) => list.push({ id: `${family}_t${i + 1}`, family, tier: 'theme', name, pair: pairOf[`${family}_t${i + 1}`] || null }));
    [].concat(c.legend).forEach((name, i) => list.push({ id: `${family}_l${i + 1}`, family, tier: 'legend', name, pair: pairOf[`${family}_l${i + 1}`] || null }));
    list.push(...LEGACY.filter(skin => skin.family === family));
  }
  for (const slot of Object.keys(AVATAR_SLOTS)) {
    const older = AVATAR_ITEMS[slot] || [];
    older.forEach(([tier, name], i) => list.push({ id: `avatar_${slot}_${i + 1}`, family: 'avatar', tier, name, slot, price: AVATAR_PRICES[tier], slotLabel: AVATAR_SLOTS[slot] }));
    LATER_ITEMS[slot].forEach(([tier, name], i) => list.push({ id: `avatar_${slot}_${older.length + i + 1}`, family: 'avatar', tier, name, slot, price: CHARACTER_PRICES[tier], slotLabel: AVATAR_SLOTS[slot] }));
  }
  // v1.10.49: permanent individual animal parts; existing numeric product ids never move.
  for (const [animal, name] of Object.entries({ cat: '고양이', dog: '강아지', sheep: '양', rabbit: '토끼', bear: '곰', panda: '판다', fox: '여우', hamster: '햄스터', pig: '돼지', cow: '젖소' })) {
    for (const slot of ['outfit', 'hat', 'tail', 'shoes', 'necklace']) {
      const tier = slot === 'outfit' || slot === 'hat' ? 'premium' : 'common';
      retired.push({ id: `avatar_animal_${animal}_${slot}`, family: 'avatar', tier, name: `${name} ${slot === 'hat' ? '모자' : AVATAR_SLOTS[slot]}`, slot, price: CHARACTER_PRICES[tier], slotLabel: AVATAR_SLOTS[slot] });
    }
  }
  // v1.10.74 스킨 2배 (X2_ITEMS, IP_ITEMS above)
  for (const [slot, items] of Object.entries(X2_ITEMS)) for (const [tier, name, slug] of items) list.push({ id: `avatar_x2_${slot}_${slug}`, family: 'avatar', tier, name, slot, price: CHARACTER_PRICES[tier], slotLabel: AVATAR_SLOTS[slot] });
  // B 46 겨울 축제 의상 (WINTER_ITEMS): ordinary avatar parts at the tiers' usual prices
  for (const [slot, tier, name, file] of WINTER_ITEMS) list.push({ id: `avatar_winter_${file.slice(5)}`, family: 'avatar', tier, name, slot, price: CHARACTER_PRICES[tier], slotLabel: AVATAR_SLOTS[slot] });
  const IP_NAMES = Object.fromEntries(IP_ITEMS.map(([character, label]) => [character, label]));
  // a character's legend piece and its room theme in the same game are a pair (as every legend has one)
  const hasIp = (family, character, tier) => IP_GAME.some(([f, c, t]) => f === family && c === character && t === tier);
  for (const [family, character, tier] of IP_GAME) IP_SKIN_IDS.push(`${family}_${tier === 'theme' ? 'ipt' : 'ip'}_${character}`); // v1.10.90: every IP id, on or off
  for (const [character, , , parts] of IP_ITEMS) for (const [slot] of parts) IP_SKIN_IDS.push(`avatar_ip_${character}_${slot}`);
  if (IP_ON) for (const [family, character, tier, ip] of IP_GAME) {
    const other = tier === 'theme' ? (hasIp(family, character, 'legend') ? `${family}_ip_${character}` : null) : tier === 'legend' && hasIp(family, character, 'theme') ? `${family}_ipt_${character}` : null;
    list.push({ id: `${family}_${tier === 'theme' ? 'ipt' : 'ip'}_${character}`, family, tier, name: `${IP_NAMES[character]}${tier === 'theme' ? ' 테마' : ''}`, ip, character: IP_NAMES[character], ...(other ? { pair: other } : {}) });
  }
  for (const [character, , , parts] of IP_ITEMS) if (parts.length) IP_SKIN_IDS.push(`avatar_tf_${character}`); // v1.10.91: the character's transformation too
  if (IP_ON) for (const [character, label, ip, parts] of IP_ITEMS) for (const [slot, tier, name] of parts) retired.push({ id: `avatar_ip_${character}_${slot}`, family: 'avatar', tier, name, slot, price: CHARACTER_PRICES[tier], slotLabel: AVATAR_SLOTS[slot], ip, character: label });
  // v1.10.91 변신 따로 판매 (사용자 2026-10-18, IDEAS #future-transform-npc A안): a full-body transformation is its own item
  // (slot `transform`, sold by the 변신 NPC), at the price of its parts together; wearing the parts no longer transforms
  for (const c of CharacterTransformations.characters) {
    const parts = Object.entries(c.items).map(([slot, id]) => retired.find((s) => s.id === id && s.slot === slot));
    if (!parts.length || parts.some((p) => !p)) continue; // (an IP character switched off)
    list.push({ id: transformSkinId(c.id), family: 'avatar', tier: 'legend', name: `${c.label} 변신`, slot: 'transform', slotLabel: '변신', transform: c.id,
      price: parts.reduce((n, p) => n + p.price, 0), ...(parts[0].ip ? { ip: parts[0].ip, character: parts[0].character } : {}) });
  }
  if (!RETIRED_PART_IDS.length) for (const c of CharacterTransformations.characters) RETIRED_PART_IDS.push(...Object.values(c.items));
  return list;
}
function transformSkinId(characterId) { return `avatar_tf_${String(characterId).replace(/-/g, '_')}`; }

const SKINS = Object.freeze(definitions().map((def) => {
  if (!/^[a-z0-9_]{3,60}$/.test(def.id)) throw new RangeError(`Invalid skin id ${def.id}`);
  const tier = TIERS[def.tier];
  if (!tier || !FAMILY_NAMES[def.family]) throw new RangeError(`Invalid skin ${def.id}`);
  return Object.freeze({ ...def, slot: def.slot || tier.slot, price: def.price || tier.price, tierLabel: tier.label });
}));
if (new Set(SKINS.map(skin => skin.id)).size !== SKINS.length) throw new RangeError('Duplicate skin id');
const BY_ID = new Map(SKINS.map(skin => [skin.id, skin]));

const skinById = id => BY_ID.get(String(id)) || null;
const familyOf = gameType => FAMILY_OF_GAME[gameType] || null;

// Body choices are free preferences for existing full sets, never another owned item. Catalog availability
// also excludes disabled IP characters, even when an account retains older equipped rows for them.
function transformationById(id) {
  if (typeof id !== 'string') return null;
  const character = CharacterTransformations.characters.find(c => c.id === id);
  return character && skinById(transformSkinId(character.id))?.slot === 'transform' ? character : null; // (its own item; the parts are gone, 2026-10-21)
}

function transformationModeAllowed(character, mode) {
  return (mode === 'current' || mode === 'native') && Boolean(character && Object.hasOwn(character.variants || {}, mode));
}

// What the shop shows: grouped by game family, in catalog order. Prices come from here only, never from a client.
function catalogView() {
  return Object.keys(FAMILY_NAMES).map(family => ({
    family, name: FAMILY_NAMES[family],
    // `pair`: the matching room theme of a legend (and the legend of a theme), for a "recommended set" in the shop.
    skins: SKINS.filter(skin => skin.family === family && skin.slot !== 'transform').map( /* (v1.10.91: transformations at the 변신 NPC) */({ id, name, tier, tierLabel, slot, price, pair, slotLabel, ip }) => ({ id, name, tier, tierLabel, slot, price, ...(pair ? { pair } : {}), ...(slotLabel ? { slotLabel } : {}), ...(ip ? { ip } : {}) })), // v1.10.74 ip: a character skin's owner
  }));
}

// v1.10.30 성형외과·염색사 (IDEAS 「꾸미기 점포 세분화」「염색사」「포인트 경제」, 사용자 확정 2026-10-05).
// 성형: one face part changed to one of the common-rig designs (2026-10-05 skins pack, eyes / nose / mouth, 10 each),
// 300,000P each time -- not an owned item. 염색: one owned, dyeable look item recoloured from the shared palette (or back
// to its own colour, the same price), 50,000P per item each time. At v1.10.30 clothes and game skins were not dyed; only the items
// drawn by a common-rig model with a dye material are dyeable (DYEABLE, public/plaza/island-assets.js `wear.*`).
// v1.10.35 경제 기준(통합): 성형 30,000P (was 300,000), 염색 5,000P (was 50,000) and going back to the item's own colour is free
const SURGERY_OPEN = false; // 565 A (사용자 2026-12-22): the designs are the old face's -- closed until some are drawn for the new one; a face bought before stays saved
const SURGERY_FEE = 30_000;
const DYE_FEE = 5_000;
const FACE_PARTS = Object.freeze({
  eyes: [['oval', '둥근 세로눈'], ['dot', '작은 점눈'], ['wide', '넓은 눈'], ['sleepy', '졸린 반달눈'], ['smile', '웃는 초승달눈'], ['wink', '윙크'], ['almond', '아몬드눈'], ['sparkle', '별빛눈'], ['heart', '하트눈'], ['bold', '굵은 눈썹눈']],
  nose: [['button', '단추 코'], ['tiny', '작은 점코'], ['round', '둥근 코'], ['triangle', '삼각 코'], ['bean', '콩알 코'], ['bridge', '짧은 콧대'], ['upturned', '들린 코'], ['soft_square', '둥근 네모 코'], ['animal', '작은 동물 코'], ['freckles', '주근깨 코']],
  mouth: [['smile', '작은 미소'], ['wide_smile', '넓은 미소'], ['straight', '일자 입'], ['open', '놀란 입'], ['cheer', '활짝 웃음'], ['cat', '고양이 입'], ['pout', '삐죽 입'], ['tooth', '앞니 미소'], ['tongue', '장난 입'], ['dimples', '보조개 미소']],
});
const FACE_LABELS = Object.freeze({ eyes: '눈', nose: '코', mouth: '입' });
// about 24 calm colours that suit the island (no neon): naturals, greys, browns, then the main hues
const DYE_PALETTE = Object.freeze([
  ['c01', '먹색', '#2b2522'], ['c02', '짙은 갈색', '#4a3022'], ['c03', '밤색', '#6e4630'], ['c04', '밀색', '#b98a55'], ['c05', '금발', '#e2c27a'], ['c06', '은회색', '#b9b8b4'],
  ['c07', '흰색', '#f2efe8'], ['c08', '회색', '#7d7a76'], ['c09', '와인', '#7a2d3a'], ['c10', '벽돌', '#b4513d'], ['c11', '산호', '#e98a76'], ['c12', '분홍', '#eda3b8'],
  ['c13', '살구', '#f1b67c'], ['c14', '귤색', '#e58c3a'], ['c15', '겨자', '#d0a93a'], ['c16', '레몬', '#efd56a'], ['c17', '연두', '#a8c96a'], ['c18', '숲색', '#4f7c4a'],
  ['c19', '민트', '#8fcdb6'], ['c20', '청록', '#3e8a8c'], ['c21', '하늘', '#8ec0e4'], ['c22', '남색', '#34507e'], ['c23', '라벤더', '#b5a3d6'], ['c24', '보라', '#6c4a8c'],
].map(([id, name, hex]) => Object.freeze({ id, name, hex })));
// v1.10.59: owned outfits use their main colour channel; other dyeable items retain their existing channels.
const DYEABLE = Object.freeze(new Set(['avatar_hair_1', 'avatar_hair_2', 'avatar_hair_3', 'avatar_hair_4', 'avatar_hat_1', 'avatar_hat_2', 'avatar_hat_3', 'avatar_hat_4',
  ...SKINS.filter((skin) => skin.family === 'avatar' && skin.slot === 'outfit' && !skin.ip).map((skin) => skin.id), // v1.10.74: not a character's
  ...Object.entries(LATER_ITEMS).filter(([slot]) => slot !== 'outfit').flatMap(([slot, items]) => items.map((_, i) => `avatar_${slot}_${(AVATAR_ITEMS[slot] || []).length + i + 1}`)),
  ...Object.entries(X2_ITEMS).filter(([slot]) => slot !== 'necklace').flatMap(([slot, items]) => items.map(([, , slug]) => `avatar_x2_${slot}_${slug}`))]
  .filter((id) => !['avatar_winter_outfit_santa', 'avatar_winter_outfit_xmas_sweater', 'avatar_hat_15'].includes(id)))); // (12-22: the 산타 옷, the sweater and the bat headband have their colours in the model itself -- a dye changed nothing, the fee gone) v1.10.74: necklaces have only fixed materials; other originals use primary (characters keep their colours)
// v1.10.35 염색 대상 확장 (IDEAS 「머리·눈·피부색」, 사용자 확정 2026-10-06): the base hair (when no hair item is worn),
// the eyes (the colour of whichever eyes are on, apart from their shape) and the skin -- nothing to own, the same fee.
// The skin has its own natural tones instead of the 24 colours.
const BODY_DYES = Object.freeze({ base_hair: '기본 머리', eyes: '눈', skin: '피부' });
const SKIN_TONES = Object.freeze([
  ['s01', '우윳빛', '#fff0e0'], ['s02', '밝은 복숭아', '#fde3cc'], ['s03', '장밋빛', '#f6d3c6'], ['s04', '살구빛', '#f4cfaa'], ['s05', '올리브빛', '#e6d0a8'], ['s06', '밀빛', '#ebbd93'],
  ['s07', '황갈색', '#dca679'], ['s08', '구릿빛', '#c98f60'], ['s09', '갈색', '#b07a4d'], ['s10', '짙은 갈색', '#93623d'], ['s11', '초콜릿', '#764c30'], ['s12', '짙은 초콜릿', '#5b3924'],
].map(([id, name, hex]) => Object.freeze({ id, name, hex })));
const bodyDyeColor = (target, id) => (target === 'skin' ? SKIN_TONES : DYE_PALETTE).find((c) => c.id === id) || null;
const faceDesign = (part, design) => (FACE_PARTS[part] || []).find(([d]) => d === design) || null;
const dyeColor = (id) => DYE_PALETTE.find((c) => c.id === id) || null;

// Profile badges: one per legend skin an account owns (shown in 내 전적 / 다른 플레이어 조회).
function badgesOf(ownedIds) {
  const owned = new Set(ownedIds);
  return SKINS.filter(skin => skin.tier === 'legend' && skin.family !== 'avatar' && owned.has(skin.id)).map(skin => ({ family: skin.family, game: FAMILY_NAMES[skin.family], name: skin.name }));
}

// v1.9.2: an account's plaza look -- the avatar items it wears and the name of the legend it chose as its title.
function avatarLookOf(equipped) {
  const mine = equipped?.avatar || {};
  const look = {};
  for (const slot of Object.keys(AVATAR_SLOTS)) { const skin = skinById(mine[slot]); if (skin?.family === 'avatar' && skin.slot === slot) look[slot] = skin.id; }
  if (mine.gender === 'male' || mine.gender === 'female') look.gender = mine.gender; // v1.10.3: the base body chosen on first entry
  // v1.10.30: the face (성형) and the colour of each worn dyeable item (염색)
  const face = {};
  for (const part of Object.keys(FACE_PARTS)) { const design = String(mine[`face_${part}`] || '').replace(`${part}_`, ''); if (faceDesign(part, design)) face[part] = design; }
  if (Object.keys(face).length) look.face = face;
  const dye = {};
  for (const slot of Object.keys(AVATAR_SLOTS)) { const id = look[slot]; const color = id && DYEABLE.has(id) && dyeColor(mine[`dye_${id}`]); if (color) dye[id] = color.hex; }
  if (Object.keys(dye).length) look.dye = dye;
  const hairColor = bodyDyeColor('base_hair', mine.dye_base_hair); if (hairColor) look.hairColor = hairColor.hex;
  const eyeColor = bodyDyeColor('eyes', mine.dye_eyes); if (eyeColor) look.eyeColor = eyeColor.hex;
  const skinColor = bodyDyeColor('skin', mine.dye_skin); if (skinColor) look.skinColor = skinColor.hex;
  const tf = skinById(mine.transform); if (tf?.transform && tf.slot === 'transform') look.transform = tf.transform; // v1.10.91: the chosen transformation
  const transformationModes = {};
  for (const character of CharacterTransformations.characters) {
    const mode = mine[`transformation_${character.id}`];
    if (transformationById(character.id) && transformationModeAllowed(character, mode)) transformationModes[character.id] = mode;
  }
  if (Object.keys(transformationModes).length) look.transformationModes = transformationModes;
  const title = skinById(mine.title);
  const dexTitle = require('./island-fishing').dexTitle(mine.title) || require('./island-affinity').titleOf(mine.title) || require('../public/plaza/island-calendar').titleOf(mine.title); // v1.10.42 도감 칭호 · R2 단짝 · E1 행사 (checked when worn)
  return { look, title: dexTitle ? dexTitle.name : title?.tier === 'legend' && title.family !== 'avatar' ? title.name : null };
}

// v1.10.227 주간 신상 (gamecenter-notes docs/weekly-new-20261102.md, 사용자 「10종으로」): the rare and legend look items
// (not the Halloween or winter sets, not a character's (IP), not a transformation) are sold ten a week -- two a slot at most,
// two legends at most, none of last week's ten; the rest of them hidden in the shops that week (owned ones stay worn)
const HALLOWEEN_IDS = new Set(Object.keys(AVATAR_SLOTS).flatMap((slot) => (HALLOWEEN_ITEMS[slot] || []).map((_, i) => `avatar_${slot}_${(AVATAR_ITEMS[slot] || []).length + (CHARACTER_ITEMS[slot] || []).length + i + 1}`)));
const WEEKLY_POOL = Object.freeze(SKINS.filter((s) => s.family === 'avatar' && AVATAR_SLOTS[s.slot] && (s.tier === 'rare' || s.tier === 'legend') && !s.ip && !s.id.startsWith('avatar_winter_') && !HALLOWEEN_IDS.has(s.id)).map((s) => s.id));
const WEEKLY_COUNT = 10;
const weeklyPicks = new Map();
function weeklySkins(week) {
  const w = Math.trunc(Number(week) || 0); if (weeklyPicks.has(w)) return weeklyPicks.get(w);
  const last = w > 0 ? weeklySkins(w - 1) : []; // (week by week from 0: each kept once worked out)
  const rnd = require('../public/plaza/island-furniture').seeded(`new:skins:${w}`); const pool = WEEKLY_POOL.filter((id) => !last.includes(id));
  for (let i = pool.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const out = []; const bySlot = {}; let legends = 0;
  for (const id of pool) {
    if (out.length >= WEEKLY_COUNT) break; const s = BY_ID.get(id);
    if ((bySlot[s.slot] || 0) >= 2 || (s.tier === 'legend' && legends >= 2)) continue;
    out.push(id); bySlot[s.slot] = (bySlot[s.slot] || 0) + 1; if (s.tier === 'legend') legends += 1;
  }
  const done = Object.freeze(out); weeklyPicks.set(w, done); return done;
}
module.exports = { WEEKLY_POOL, WEEKLY_COUNT, weeklySkins, IP_SKIN_IDS, RETIRED_PART_IDS, IP_ON, TIERS, SLOTS, CHARACTER_PRICES, AVATAR_SLOTS, SKINS, CATALOG, ACTIVE_FAMILIES, FAMILY_NAMES, skinById, familyOf, catalogView, badgesOf, avatarLookOf,
  SURGERY_OPEN, SURGERY_FEE, DYE_FEE, FACE_PARTS, FACE_LABELS, DYE_PALETTE, DYEABLE, BODY_DYES, SKIN_TONES, bodyDyeColor, faceDesign, dyeColor,
  transformationById, transformationModeAllowed, transformSkinId };
