'use strict';

// v1.10.37 연계 퀘스트 1단계 (IDEAS 「게임 아일랜드 연계 퀘스트(주민 부탁 이야기)」, 사용자 확정 2026-10-06): an islander's
// request in a few steps, each made of what the island already has -- weeds pulled, trash picked up, a thing brought
// from the bag, a place visited. Talking to the islander takes a step on (and pays it when it is done); the next step
// is asked at once. Each story once a week (Monday 00:00 Asia/Seoul). Pure: the server feeds what happened and keeps the
// document (lib/point-store.js questApply); only what the server confirmed counts.
const T = require('../public/plaza/island-terrain');
// 달마루섬 (5단계): the givers' and the places' spots from dalmaru-terrain PLACES.quests -- 지금 섬's below
const S = T.dalmaru?.PLACES.quests || { photographer: { x: 12, z: 28 }, gardener: { x: 5.5, z: 39 }, flowers: { x: 47, z: 38.3 }, fisher: { x: 6.5, z: 69 }, pierEnd: { x: 5, z: 92 },
  station: { x: -83.1, z: 69.73 }, stonesBank: { x: 15, z: 18.6 }, kid: { x: -5, z: 19.5 }, pumpkin: { x: 0, z: 5.5 } };
const STATION = T.dalmaru ? '초승역' : '남서해안역'; const BRIDGE = T.dalmaru ? '윤슬다리' : '개울 다리';
// (문제 기록 3회차 17 「사진 찍기 퀘스트는 가서 말 걸면 끝나는 느낌」, 사용자 결정 10/22: 「곤충·물고기 부탁」) the photographer
// asks for an insect, then a fish, to photograph -- caught (the net swung, the arrows at the bite) and handed over. Ones the
// island has somewhere every day (its zones turn through the seasons): 메뚜기 at any hour, 붕어 in every river season.
const I = require('./island-insects'); const F = require('./island-fishing');
const catchSteps = (insect, insectAsk, fish, fishAsk) => Object.freeze([
  Object.freeze({ kind: 'give', item: `insect_${insect}`, need: 1, reward: 3000, ask: insectAsk, label: I.SPECIES[insect].name }),
  Object.freeze({ kind: 'give', item: `fish_${fish}`, need: 1, reward: 4000, ask: fishAsk, label: F.SPECIES[fish].name }),
]);
// 206 구경 C안 (사용자 「c 안으로 가자」, gamecenter-notes docs/interact-quests-20261029.md 2-1): a visit is done by a small task
// there, not by walking in. A pick (the colour, the fallen one, the book): the server draws it when the step is taken and keeps
// it in the doc, the screen's choice checked against it. A timing (the boat, the beat, the lamp): the screen judges it, the
// server only the time from its start and the place. Nothing by sound; no new models.
const V = T.VILLAGE || {}; const PIER = S.pierEnd;
const at = (p, dx = 0, dz = 0) => Object.freeze({ x: Math.round((p.x + dx) * 100) / 100, z: Math.round((p.z + dz) * 100) / 100 });
const before = (p, d, side) => at(p, Math.sin(p.yaw) * d + Math.cos(p.yaw) * side, Math.cos(p.yaw) * d - Math.sin(p.yaw) * side); // (side + : its right as seen facing it)
const STONES_FAR = at({ x: 2 * V.stones.x - S.stonesBank.x, z: 2 * V.stones.z - S.stonesBank.z }); // (the bank across, the crossing's mirror)
const COLORS = Object.freeze({ red: '빨간', yellow: '노란', white: '하얀', pink: '분홍', purple: '보라' });
const BOOKS = Object.freeze(['바다 생물 도감', '별자리 이야기', '섬 요리책', '나무 이름 사전', '등대지기의 노래']);
const TASK = Object.freeze({
  flowers: Object.freeze({ type: 'pick', pool: Object.keys(COLORS), spots: Object.freeze([at(S.flowers, 0, 2), at(S.flowers, 2.5, 0), at(S.flowers, 0, -2)]), r: 2.5, say: '향긋해요. 꽃님께 전해야지.' }),
  pier: Object.freeze({ type: 'timed', at: at(PIER), r: 4, minMs: 5000, say: '잘 다녀오세요!' }),
  scarecrow: Object.freeze({ type: 'pick', show: true /* (the fallen one is seen -- to find, not to guess) */, spots: Object.freeze([at(T.FARM, -3, -2.5), at(T.FARM, 3, -2.5)]), r: 2.5, say: '다시 반듯하게 섰어요. 밭이 멀쩡해요.' }),
  mural: Object.freeze({ type: 'order', spots: Object.freeze([before(V.mural, 2.2, -1.6), before(V.mural, 2.2, 0), before(V.mural, 2.2, 1.6)]), r: 2, say: '색이 딱 맞네요.' }),
  station: Object.freeze({ type: 'train', at: at(S.station), r: 5, stop: 'W', say: '시간표가 잘 붙었어요.' }),
  busk: Object.freeze({ type: 'timed', at: before(V.busk, 2.5, 0), r: 4.5, minMs: 3000, say: '앵콜!' }),
  lamp: Object.freeze({ type: 'timed', at: at(V.lamps?.[1] || S.pumpkin), r: 4, minMs: 2000, say: '반짝! 불이 환하게 들어왔어요.' }),
  stones: Object.freeze({ type: 'cross', from: at(S.stonesBank), to: STONES_FAR, r: 2.5, minMs: 1500, say: '단단해요. 잘 놓였어요.' }),
  books: Object.freeze({ type: 'pick', pool: BOOKS, at: at(V.bookcart || S.photographer), r: 3, say: '새 책이 꽂혔어요.' }),
  pumpkin: Object.freeze({ type: 'knock', at: at(S.pumpkin), r: 3, times: 3, gapMs: 400, say: '통통 소리가 나요.' }),
  candy: Object.freeze({ type: 'candy', basket: at(S.gardener, 1.2, 0), door: at(S.gardener, -1.2, 0), r: 2.5, say: '할머니 몫 두고 가요.' }),
});
const ThrowHit = require('../public/plaza/throw-hit');
const IslandItems = require('./island-items');
const HOVER_MS = 3000; const FLOAT_MS = 4200; /* (변신 1차 시나모롤: the trial's 3 s aloft; a float's whole length -- up, drifting down -- so a claimed one is never longer) */
const RHYTHM_NEED = 9000; /* (변신 1차: 비트 탭 쉬움 -- the village's own step asks 6,000; 총괄 to set it from the records) */
/* 변신 1차 PR2 배트맨 (notes ability-quests-20261207 §배트맨, 결정 304 · 305): the feather deepest in 별마루섬 from its bridge gate
   (farthest open tiger ground, 12 m in from the fence); the lap 대청마당 -> 역 앞 -> 채석장 입구 -> 대청마당 -- the residents' paths
   measured 1,026 m, at 18 m/s 57 s, x 1.3 = 75 s */
const CAR_SPEED = 18; const FEATHER = Object.freeze({ x: 503, z: 241 }); const BRIDGE_GATE = Object.freeze({ x: 228.23, z: 225.65 });
const LAP = Object.freeze([Object.freeze({ x: 0, z: -84 }), Object.freeze({ x: -88.3, z: 140.3 }), Object.freeze({ x: 58, z: -110 }), Object.freeze({ x: 0, z: -84 })]); const LAP_MS = 75000;
const JAIL_YARD = Object.freeze({ x: -66.4, z: -68.7 });
/* 변신 1차 PR3 슈퍼맨 · 아이언맨 날기 (결정 207 A · 208 A: 땅에서 12 m, 305: 18 m/s보다 느리게) -- the places the stories ask for */
const FLY_MAX = 12; const FLY_SPEED = 14;
/* (432~438 변신 이동 능력, the heroMove switch on: a trial flown at the transform's own top -- 아이언맨 16, 거미줄 22 at a swing's foot) */
const FLY_TOP = Object.freeze({ iron_fly: 16, super_fly: FLY_SPEED, spider_web: 22 });
const ENGINE = Object.freeze({ x: 324, z: 136 }); /* (늪 가장자리, the fence gate 131 m off) */ const PLAZA_NIGHT = Object.freeze({ x: 0, z: -78 });
const MALL_FRONT = Object.freeze({ x: 67.1, z: -95.8 }); /* (9 m out from its door -- the door's SPACE not in the way of 「🦸 날기」) */ const QUARRY_TOP = Object.freeze({ x: 72.2, z: -130.3 }); /* (채석장 표지판, 23 m up) */
const LOOKOUT = Object.freeze({ x: 393, z: 212 }); /* 변신 1차 PR4 스파이더맨: 봉우리 동쪽 바위 틈 (out of the peak's safe ring, 우레's ground), 툇마루 가로등 길's first and last lamp */ const SILK = Object.freeze({ x: 404, z: 223 }); const WEB_FROM = Object.freeze({ x: -114.7, z: 239.3 }); const WEB_TO = Object.freeze({ x: 113.7, z: 239.3 }); const BEACH = Object.freeze({ x: 92, z: 139 }); /* (12 m off the water -- the shore's fishing SPACE not in the way of 「🦸 날기」) */
const webAt = (x, z) => Math.abs(z - WEB_FROM.z) < 14 && x > WEB_FROM.x - 10 && x < WEB_TO.x + 10; /* (PR4: the web holds on the lamp street only; 422 A: at any hour) */
/* 422 A 밤 조건 없애기: each night step's own first part (`pre`) -- done once (run.pre), then the step as before; the step's place in the story never moves.
   One who had already met the old night part keeps it (give_at: run.seen; the web's run: its count). 'find': things on 별마루섬 picked up by walking onto
   them, the server's place -- one's own of `spots` (need of them, by the account), glowing within `glow` m; `lose`: that tiger's catch drops those picked */
const EMBER_SPOTS = Object.freeze([Object.freeze({ x: 292.4, z: 189 }) /* (늪 가장자리) */, Object.freeze({ x: 399, z: 212 }) /* (봉우리) */, Object.freeze({ x: 470, z: 265 }) /* (깊은 숲) */]);
const STAR_SPOTS = Object.freeze([[362.6, 362], [345.9, 362.2], [328.9, 360.7], [312.6, 355.8], [282.7, 339.3], [269.9, 328]].map(([x, z]) => Object.freeze({ x, z }))); /* (별마루섬 남쪽 바닷가, 우레의 땅) */
const seedOf = (who) => { let h = 2166136261; for (const c of String(who || '')) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const findSpots = (pre, who) => { const n = pre.spots.length; const s = seedOf(who) % n; const gap = Math.max(1, Math.floor(n / pre.need)); return Array.from({ length: pre.need }, (_, k) => ({ ...pre.spots[(s + k * gap) % n], k: (s + k * gap) % n })); };
const metOld = (step, st) => (step.kind === 'give_at' ? Boolean(st.run?.seen) : st.count >= step.need);
const liveStep = (story, st) => { const step = story.steps[st.step]; return !step?.pre || st.run?.pre || metOld(step, st) ? step : { ...step.pre, isPre: true, base: step }; };
const WHACK_NEED = 630; /* (481: 결정 211 ⑤ -- 두더지 보통, 총괄 12-08: personal bests 30/50/70/90 % = 600/600/626/644, top 660 -> 630, about the top 30 %) */
const BIG_TRIES = 10; const BIG_EASE = 0.9; /* (결정 211 ②: ten of that fish caught on this step and none big enough -- 10 % off) */
/* (481) 캡틴's three targets before 초승역 -- each reachable off a wall from the ring (station-quest e2e sweeps for it) */
const TARGETS = Object.freeze([[-6, 7], [0, 9], [6, 7]].map(([dx, dz], k) => Object.freeze({ id: `t${k}`, x: S.station.x + dx, z: S.station.z + dz, r: 0.6 })));
const STORIES = Object.freeze({
  photographer: Object.freeze({name:'빛나',keeper:'photographer',at:Object.freeze({...S.photographer}),bonus:15000,
    steps:catchSteps('ladybird','무당벌레를 가까이서 찍어 보고 싶어요. 꽃이나 풀에서 한 마리만 잡아다 주시겠어요? (잠자리채를 들고 휘둘러요)','goby','예쁘게 찍혔어요! 이번엔 바다의 망둥어요. 한 마리 낚아다 주세요.'),thanks:'섬의 생물 사진첩이 채워졌어요. 고마워요!'}),
  photomemory: Object.freeze({name:'첫 섬 나들이',keeper:'photographer',fixed:true,at:Object.freeze({...S.photographer}),bonus:15000,
    steps:catchSteps('grasshopper','섬의 생물을 사진에 담고 있어요. 풀밭의 메뚜기 한 마리만 잡아다 주시겠어요? (가방에서 잠자리채를 들고 휘둘러요)','crucian_carp','고마워요! 다음은 강의 붕어예요. 물가에서 한 마리 낚아다 주세요.'),memory:'memory_island',thanks:'함께한 나들이를 기념사진으로 남겼어요!'}),
  granny: Object.freeze({
    name: '꽃님', at: Object.freeze({ ...S.gardener }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'weed', need: 20, reward: 2000, ask: '새싹아, 잡초가 너무 많이 자랐구나. 잡초 20포기만 뽑아 주겠니?', label: '잡초' }),
      Object.freeze({ kind: 'give', item: 'berry', need: 5, reward: 3000, ask: '고맙다, 새싹아! 나무 열매 5개를 가져다주면 잼을 만들어 볼게.', label: '나무 열매' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ ...S.flowers }), r: 4, reward: 2000, ask: '새싹아, 강가에 {pick} 꽃이 피었다던데, 찾아서 냄새 좀 맡아 보고 와 주렴.', label: '강가 {pick} 꽃 냄새 맡기', task: TASK.flowers }),
    ]),
    thanks: '새싹아, 덕분에 정원이 환해졌구나. 정말 고마워!', /* (449: 꽃님's 「새싹아」) */
  }),
  fisher: Object.freeze({
    name: '물결', at: Object.freeze({ ...S.fisher }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'beach_trash', need: 5, reward: 2000, ask: '바닷가에 쓰레기가 많아요. 해안 쓰레기 5개를 주워 주시겠어요?', label: '해안 쓰레기' }),
      Object.freeze({ kind: 'give', item: 'mushroom', need: 3, reward: 3000, ask: '깨끗해졌네요! 미끼로 쓸 버섯 3개만 구해 주세요.', label: '버섯' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ ...S.pierEnd }), r: 3.5, reward: 2000, ask: '이제 출항이에요. 부두 끝에서 배가 멀어질 때까지 손 흔들어 배웅해 주세요!', label: '부두 끝 배웅하기', task: TASK.pier }),
    ]),
    thanks: '배웅 고마워요! 좋은 고기 많이 잡아 올게요.',
  }),
  // v1.10.80 농부 × 두더지 잡기 (IDEAS #future-island-minigames): the first story with a game in it -- the step is done by a
  // round of 두더지 잡기 the server paid (lib/reflex.js judge 'ok') at or over `need` points, any level. Every week; who
  // helped this week (the game step done) also grows the shared field (server islandFarm).
  farmer: Object.freeze({
    name: '한들', at: Object.freeze({ x: T.FARM.farmer.x, z: T.FARM.farmer.z }), bonus: 15000, always: true,
    steps: Object.freeze([
      Object.freeze({ kind: 'minigame', game: 'whack', level: 'easy', need: 200, reward: 3000, ask: '두더지가 밭을 망치고 있어요~ 잡아 주세요! (두더지 잡기 200점 이상)', label: '두더지 잡기 200점' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ x: T.FARM.x, z: T.FARM.z }), r: 4.5, reward: 4000, ask: '덕분에 살았어요! 그런데 밭 허수아비 하나가 넘어졌대요. 찾아서 세워 주세요.', label: '넘어진 허수아비 세우기', task: TASK.scarecrow }),
    ]),
    thanks: '이번 주 밭은 걱정 없겠어요. 정말 고마워요!',
  }),
  // v1.10.93 마을 주민 미니게임 퀘스트 2단계 (IDEAS #future-island-minigames, assets 39): the farmer's frame for three more --
  // a round of an existing game at the goal, then a look at what it changed; every week, and each week's helpers together
  // change the island for everyone (the mural fills in, the stage plays). `lower`: a time, the lower the better.
  painter: Object.freeze({
    name: '고은', at: Object.freeze({ x: T.VILLAGE.painter.x, z: T.VILLAGE.painter.z }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'minigame', game: 'colorfind', level: 'easy', need: 12, reward: 3000, ask: '벽화 물감 색이 헷갈려요. 다른 색을 찾아 주세요! (다른 색 찾기 12점 이상)', label: '다른 색 찾기 12점' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ x: T.VILLAGE.mural.x, z: T.VILLAGE.mural.z }), r: 4, reward: 4000, ask: '덕분에 색이 맞았어요! 벽화 앞 반짝이는 곳 셋을 왼쪽부터 차례로 가까이 봐 주세요.', label: '벽화 반짝이 차례로 보기', task: TASK.mural }),
    ]),
    thanks: '이번 주 벽화는 섬 사람들이 같이 그린 거예요. 고마워요!',
  }),
  stationmaster: Object.freeze({
    name: '철이', at: Object.freeze({ x: T.VILLAGE.stationmaster.x, z: T.VILLAGE.stationmaster.z }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'minigame', game: 'numbers', level: 'easy', need: 40000, lower: true, reward: 3000, ask: '열차 시간표 번호가 뒤죽박죽이에요. 순서대로 정리해 주세요! (숫자 터치 40초 안에)', label: '숫자 터치 40초' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ ...S.station }), r: 5, reward: 4000, ask: `시간표가 맞았어요! ${STATION} 이름판에서 다음 열차가 몇 분 뒤에 오는지 세어 봐 주세요. 열차를 타면 금방이에요.`, label: `${STATION} 다음 열차 시간 세기`, task: TASK.station }),
    ]),
    thanks: '열차가 시간표대로 다녀요. 정말 고마워요!',
  }),
  busker: Object.freeze({
    name: '가락', at: Object.freeze({ x: T.VILLAGE.busker.x, z: T.VILLAGE.busker.z }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'minigame', game: 'rhythm', level: 'easy', need: 6000, reward: 3000, ask: '오늘 공연 박자를 맞춰 볼래요? (비트 탭 6,000점 이상)', label: '비트 탭 6,000점' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ x: T.VILLAGE.busk.x, z: T.VILLAGE.busk.z }), r: 4.5, reward: 4000, ask: '박자가 딱 맞았어요! 무대 앞에서 빛나는 고리에 맞춰 세 번 박수 쳐 주세요.', label: '박자 맞춰 박수 치기', task: TASK.busk }),
    ]),
    thanks: '관객이 있으니 신나게 연주했어요. 고마워요!',
  }),
  // A2b: three more with the puzzles (오늘의 문제 쉬움 -- the same for everyone that day; `puzzle`: solved today already counts)
  electrician: Object.freeze({
    name: '반디', at: Object.freeze({ x: T.VILLAGE.electrician.x, z: T.VILLAGE.electrician.z }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'minigame', game: 'circuit', level: 'easy', need: 1, puzzle: true, reward: 3000, ask: '관공서 가는 길 가로등이 꺼졌어요. 회로를 이어 주실래요? (오늘의 회로 연결 쉬움)', label: '오늘의 회로 연결 쉬움' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ x: T.VILLAGE.lamps[1].x, z: T.VILLAGE.lamps[1].z }), r: 4, reward: 4000, ask: '불이 들어왔어요! 길가 가로등이 깜빡이다 환해지는 순간을 잡아 주세요.', label: '가로등 환해질 때 잡기', task: TASK.lamp }),
    ]),
    thanks: '이번 주 가로등은 섬 사람들이 같이 고친 거예요. 고마워요!',
  }),
  builder: Object.freeze({
    name: '바위', at: Object.freeze({ x: T.VILLAGE.builder.x, z: T.VILLAGE.builder.z }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'minigame', game: 'hashi', level: 'easy', need: 1, puzzle: true, reward: 3000, ask: '개울에 징검돌을 놓으려는데 어디에 놓을지 헷갈려요. 다리 잇기로 길을 찾아 주세요! (오늘의 다리 잇기 쉬움)', label: '오늘의 다리 잇기 쉬움' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ ...S.stonesBank }), r: 4.5 /* (the bank by the stones) */, reward: 4000, ask: '길이 보여요! 첫 징검돌에서 시작해 맞은편 둑까지 건너 봐 주세요.', label: '징검돌 건너기', task: TASK.stones }),
    ]),
    thanks: '징검돌이 하나씩 늘어 가요. 다들 고마워요!',
  }),
  librarian: Object.freeze({
    name: '한결', at: Object.freeze({ x: T.VILLAGE.librarian.x, z: T.VILLAGE.librarian.z }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'minigame', game: 'nonogram', level: 'easy', need: 1, puzzle: true, reward: 3000, ask: '책 표지 그림이 지워졌어요. 네모로직으로 그림을 되찾아 주실래요? (오늘의 네모로직 쉬움)', label: '오늘의 네모로직 쉬움' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ x: T.VILLAGE.bookcart.x, z: T.VILLAGE.bookcart.z }), r: 3.5, reward: 4000, ask: '그림이 돌아왔어요! 책 수레에 「{pick}」이 꽂혔는지 찾아봐 주세요.', label: '책 수레에서 「{pick}」 찾기', task: TASK.books }),
    ]),
    thanks: '책 수레가 가득 찼어요. 고마워요!', /* (449: 한결 해요체) */
  }),
  // A2c 정자 할아버지 × AI 대전: a game room against the server's AI (game `ai_<room game>`, lib/room-ai.js) -- the
  // server plays the AI and decides the winner, a win at any level counts (qty: 1 쉬움 · 2 보통 · 3 어려움)
  grandpa: Object.freeze({
    name: '느티', at: Object.freeze({ x: T.VILLAGE.grandpa.x, z: T.VILLAGE.grandpa.z }), bonus: 15000,
    steps: Object.freeze([
      Object.freeze({ kind: 'minigame', game: 'ai_omok', level: 'easy', need: 1, ai: true, reward: 3000, ask: '오목 한 판 두겠소? 정자 바둑판 상대를 이기면 인정하리다. (AI 오목 이기기)', label: 'AI 오목 이기기' }),
      Object.freeze({ kind: 'minigame', game: 'ai_othello', level: 'easy', need: 1, ai: true, reward: 4000, ask: '제법이오! 이번엔 오델로요. 판을 뒤집어 보시오. (AI 오델로 이기기)', label: 'AI 오델로 이기기' }),
    ]),
    thanks: '허허, 오랜만에 손맛 좋은 대국이었소. 또 오시오!', /* (449: 느티 하오체) */
  }),
  // v1.10.39 섬 전체 할로윈 (IDEAS, 사용자 확정 2026-10-07): a costumed kid by the plaza, October only (Asia/Seoul)
  kid: Object.freeze({
    name: '콩이', at: Object.freeze({ ...S.kid }), bonus: 15000, month: 9,
    steps: Object.freeze([
      Object.freeze({ kind: 'give', item: 'candy', need: 3, reward: 3000, ask: '사탕 바구니를 채우고 싶어요! 섬에 떨어진 사탕 주머니 3개만 모아 주세요.', label: '사탕 주머니' }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ ...S.pumpkin }), r: 3.5, reward: 2000, ask: '와, 가득 찼다! 광장 큰 호박을 세 번 톡톡 두드려 봐요.', label: '큰 호박 세 번 두드리기', task: TASK.pumpkin }),
      Object.freeze({ kind: 'visit', spot: Object.freeze({ ...S.gardener }), r: 4, reward: 2000, ask: '사탕을 정원사 할머니께도 나눠 드리고 싶어요. 할머니 댁 바구니에 사탕 하나 넣고 문을 두드려 주세요!', label: '바구니에 사탕 넣고 문 두드리기', task: TASK.candy }),
    ]),
    thanks: '해피 할로윈! 같이 다녀 줘서 고마워요!',
  }),
  /* 1.10.481 변신 능력 이야기 1 (결정 207~211 · 229 A, notes docs/ability-quests-20261207.md): 캡틴 아메리카 -- the 의상실's counter
     (백화점 2층, that day's keeper) tells it; each step in the words of the islander who asks it; no points (209 A), the shield
     thrown for good at the end (ability). Only what one got oneself (bought ones never count); only with the transformation owned. */
  cap_shield: Object.freeze({
    name: '캡틴 아메리카 방패', fixed: true, post: 'gate', ability: 'shield', transform: 'captainamerica', bonus: 0,
    /* (사용자 12-10: 시장 마루가 줌 -- the 관공서 gate where 마루 stands, the server's TOWNHALL_GATE_OUT; the steps and one's progress as they were) */
    at: Object.freeze((() => { const p = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4); return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 }; })()),
    steps: Object.freeze([
      Object.freeze({ kind: 'give', items: Object.freeze([Object.freeze({ item: 'ore_tin', need: 6 }), Object.freeze({ item: 'gem_sapphire', need: 1 })]), caught: true, need: 7, reward: 0, ask: '마루: "섬을 지키는 방패라니, 좋습니다. 주석 여섯에 가운데 박을 사파이어 하나면 되겠습니다." (직접 캔 주석 광석 6 · 사파이어 1)', label: '주석 광석 6 · 사파이어 1' }),
      Object.freeze({ kind: 'give_big', items: Object.freeze([Object.freeze({ item: 'fish_golden_carp', minCm: 95 }), Object.freeze({ item: 'fish_taimen', minCm: 120 })]), need: 1, reward: 0, ask: '노을: "황금 잉어 비늘이 둥근 방패처럼 반짝인단다. 95 넘는 걸 구해 오렴." (황금 잉어 95cm↑ 또는 자치 120cm↑, 직접 낚은 것)', label: '황금 잉어 95cm↑ · 자치 120cm↑' }),
      Object.freeze({ kind: 'minigame', game: 'whack', level: 'normal', need: WHACK_NEED, reward: 0, ask: `김우성: "방패는 반사 신경입니다. 튀어나오는 족족 막으십시오." (두더지 잡기 ${WHACK_NEED}점 이상)`, label: `두더지 잡기 ${WHACK_NEED}점` }),
      Object.freeze({ kind: 'tiger_chase', need: 1, reward: 0, ask: '하람: "도망 말고 버티는 이야기를 쓰고 싶어요. 호랑이가 포기할 때까지 25초만요." (별마루섬 울타리 안에서 쫓기다 안 잡히고 버티기, 안전한 곳에 들어가면 다시)', label: '호랑이에게 25초 버티기' }),
      Object.freeze({ kind: 'trial_hit', need: 3, spot: Object.freeze({ ...S.station }), r: 30, targets: TARGETS, reward: 0, ask: `철이: "${STATION} 앞에 표적을 세워 뒀어요. 벽 맞고 돌아오게 해서 맞히셔야 해요." (역 앞 표적 3개를 벽에 한 번 튕긴 방패로)`, label: '역 앞 표적 3개' }),
    ]),
    thanks: '이제 캡틴 아메리카로 변신하면 방패를 던질 수 있어요!',
  }),
  /* (문제 기록 97b5b65e 「얘는 능력을 빼자」: 시나모롤 귀 날기 taken out -- the look only; a doc's old cin_float no longer a story, so no 'float') */
  /* 변신 1차 PR2 배트맨 (결정 304 · 305): 배트모빌 -- the same frame (마루 at the gate, caught only, the transformation owned) */
  bat_car: Object.freeze({
    name: '배트맨 배트모빌', fixed: true, post: 'gate', ability: 'car', transform: 'batman', bonus: 0,
    at: Object.freeze((() => { const p = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4); return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 }; })()),
    steps: Object.freeze([
      Object.freeze({ kind: 'give', items: Object.freeze([Object.freeze({ item: 'ore_obsidian', need: 3 }), Object.freeze({ item: 'ore_coal', need: 10 })]), caught: true, need: 13, reward: 0, ask: '누리: "흠, 내 추리로는 밤의 탐정에겐 검은 차가 필요하단 말이지. 흑요석 셋, 석탄 열이네." (직접 캔 흑요석 3 · 석탄 10)', label: '흑요석 3 · 석탄 10' }),
      Object.freeze({ kind: 'give_big', items: Object.freeze([Object.freeze({ item: 'fish_giant_squid', minCm: 300 }), Object.freeze({ item: 'fish_dotdom', minCm: 160 }), Object.freeze({ item: 'fish_giant_tuna', minCm: 230 })]), need: 1, reward: 0, ask: '물결: "대왕오징어 먹물이면 차가 새까매지죠. 300 넘는 놈이어야 해요." (대왕오징어 300cm↑ · 돗돔 160cm↑ · 대왕 참치 230cm↑, 직접 낚은 것)', label: '대왕오징어 300cm↑' }),
      Object.freeze({ kind: 'tiger_fetch', need: 1, spot: FEATHER, r: 3, gate: BRIDGE_GATE, tigers: Object.freeze(['ure', 'angae']), reward: 0, ask: '누리: "흠, 섬 가장 깊은 곳에 검은 깃털이 있다는 말이지. 줍는 순간 호랑이 둘이 다 깰 걸세. 문 밖까지 달리게!" (별마루섬 깊은 곳 검은 깃털 → 다리 문 밖, 잡히면 깃털 제자리)', label: '검은 깃털 들고 다리 문 밖' }),
      Object.freeze({ kind: 'give_at', items: Object.freeze([Object.freeze({ item: 'gem_moonstone', need: 1 })]), caught: true, need: 1, spot: JAIL_YARD, r: 4.5, pre: Object.freeze({ kind: 'tiger_near', need: 1, tiger: 'angae', near: 10, ms: 3000, spot: BRIDGE_GATE, r: 12, label: '안개 몰래 3초 → 다리 문 밖' }), reward: 0, ask: '김우성: "박쥐는 그림자처럼 움직이지요. 별마루섬 안개 곁에 몰래 붙었다 다리 문으로 빠져나온 뒤, 달빛석으로 구치소 신호를 켜십시오." (별마루섬 안개 10 m 안에 3초 몰래 → 안 잡히고 다리 문 밖 → 구치소 앞마당에 달빛석 들고 가기, 안은 안 돼요)', label: '구치소 앞 · 달빛석 1' }),
      Object.freeze({ kind: 'trial_lap', need: 1, points: LAP, r: 14, ms: LAP_MS, reward: 0, ask: '바람이: "편지 배달보다 빠를 수 있어요? 대청마당에서 기차역, 채석장 찍고 돌아와 봐요!" (배트모빌로 75초 안에 한 바퀴)', label: '배트모빌 한 바퀴 75초' }),
    ]),
    thanks: '이제 배트맨으로 변신하면 배트모빌을 탈 수 있어요!',
  }),
  /* 변신 1차 PR3 아이언맨 (notes ability-quests §아이언맨): 손발 불꽃으로 날기 -- 5단계 the feather's chase with one tiger (안개), out by the fence gate */
  iron_fly: Object.freeze({
    name: '아이언맨 날기', fixed: true, post: 'gate', ability: 'fly_jet', transform: 'ironman', bonus: 0,
    at: Object.freeze((() => { const p = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4); return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 }; })()),
    steps: Object.freeze([
      Object.freeze({ kind: 'give', items: Object.freeze([Object.freeze({ item: 'ore_iron', need: 8 }), Object.freeze({ item: 'ore_gold', need: 2 })]), caught: true, need: 10, reward: 0, ask: '바위: "철갑옷은 망치질부터예요. 채석장에서 직접 캔 철광석 여덟, 금 광석 둘 가져와 봐요." (직접 캔 철광석 8 · 금 광석 2)', label: '철광석 8 · 금 광석 2' }),
      Object.freeze({ kind: 'minigame', game: 'nonogram', level: 'normal', need: 1, puzzle: true, reward: 0, ask: '한결: "기록실에 갑옷 설계도가 반쯤 지워져 있어요. 칸을 채워서 되살려 주세요." (오늘의 네모로직 보통 풀기)', label: '네모로직 보통' }),
      Object.freeze({ kind: 'give_big', items: Object.freeze([Object.freeze({ item: 'fish_sturgeon', minCm: 150 }), Object.freeze({ item: 'fish_king_catfish', minCm: 160 })]), need: 1, reward: 0, ask: '물결: "철갑상어 등딱지는 진짜 갑옷 같거든요. 150 넘는 놈이라야 판으로 써요." (철갑상어 150cm↑ 또는 왕메기 160cm↑, 직접 낚은 것)', label: '철갑상어 150cm↑' }),
      Object.freeze({ kind: 'give_at', items: Object.freeze([Object.freeze({ item: 'gem_ruby', need: 1 })]), caught: true, need: 1, spot: PLAZA_NIGHT, r: 4.5, pre: Object.freeze({ kind: 'find', need: 1, spots: EMBER_SPOTS, r: 2, glow: 8, thing: '불씨 돌', label: '별마루섬 불씨 돌 찾기' }), reward: 0, ask: '이솔: "가슴 불꽃엔 불씨가 있어야 해요. 별마루섬 어딘가에 빛나는 불씨 돌이 숨어 있대요. 찾으면 루비 들고 대청마당으로 와요." (별마루섬 늪가 · 봉우리 · 깊은 숲 중 한 곳의 불씨 돌 줍기, 가까이 가면 빛나요 → 대청마당 가운데에 루비 들고 가기)', label: '대청마당 · 루비 1' }),
      Object.freeze({ kind: 'tiger_fetch', need: 1, spot: ENGINE, r: 3, gate: BRIDGE_GATE, exit: 'fence', tigers: Object.freeze(['angae']), thing: '녹슨 엔진 부품', reward: 0, ask: '해송: "허허, 내 옛 배 엔진 부품이 늪가에 굴러가 있다네. 안개 몰래 문 밖까지만 들고 나오게." (늪가 엔진 부품 → 울타리 문 밖, 안개가 쫓아요, 잡히면 제자리)', label: '엔진 부품 들고 울타리 문 밖' }),
      Object.freeze({ kind: 'trial_reach', need: 1, from: MALL_FRONT, to: QUARRY_TOP, r: 8, ms: 30000, reward: 0, ask: '빛나: "첫 비행은 제가 찍을게요! 백화점 앞에서 떠서 채석장까지 한 번도 내려오지 마세요." (백화점 앞에서 날아올라 30초 안에 채석장 표지판까지, 땅에 안 닿기)', label: '백화점 앞 → 채석장 날기' }),
    ]),
    thanks: '이제 아이언맨으로 변신하면 날 수 있어요!',
  }),
  /* 변신 1차 PR3 슈퍼맨 (notes ability-quests §슈퍼맨): 망토로 날기 -- 4단계 by 우레 5 s then to the lookout uncaught */
  super_fly: Object.freeze({
    name: '슈퍼맨 날기', fixed: true, post: 'gate', ability: 'fly_cape', transform: 'superman', bonus: 0,
    at: Object.freeze((() => { const p = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4); return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 }; })()),
    steps: Object.freeze([
      Object.freeze({ kind: 'give', items: Object.freeze([Object.freeze({ item: 'ore_crystal', need: 6 })]), caught: true, need: 6, reward: 0, ask: '한결: "옛 기록에 하늘을 난 사람은 늘 맑은 수정을 품었대요. 여섯 개면 망토 실을 꼴 수 있어요." (직접 캔 수정 6)', label: '수정 6' }),
      Object.freeze({ kind: 'give_big', items: Object.freeze([Object.freeze({ item: 'fish_salmon', minCm: 85 }), Object.freeze({ item: 'fish_snakehead', minCm: 85 })]), need: 1, reward: 0, ask: '해송: "연어는 물살을 거슬러 뛰어오르지. 그 힘이 망토에 들어가야 뜨는 걸세." (연어 85cm↑ 또는 가물치 85cm↑, 직접 낚은 것)', label: '연어 85cm↑' }),
      Object.freeze({ kind: 'minigame', game: 'hashi', level: 'normal', need: 1, puzzle: true, reward: 0, ask: '느티: "하늘에도 길이 있소. 섬과 섬을 남김없이 이어 보시오." (오늘의 다리 잇기 보통 풀기)', label: '다리 잇기 보통' }),
      Object.freeze({ kind: 'tiger_near', need: 1, tiger: 'ure', near: 25, ms: 5000, spot: LOOKOUT, r: 12, reward: 0, ask: '가람: "슈퍼맨은 무서운 거 앞에서 안 도망가잖아! 우레 옆에서 5초 버티고 전망대로 뛰어!" (별마루섬에서 우레 25 m 안에 5초 → 안 잡히고 전망대 12 m 안까지)', label: '우레 옆 5초 → 전망대' }),
      Object.freeze({ kind: 'give_at', items: Object.freeze([Object.freeze({ item: 'gem_moonstone', need: 1 })]), caught: true, need: 1, spot: LOOKOUT, r: 4.5, pre: Object.freeze({ kind: 'find', need: 3, spots: STAR_SPOTS, r: 2, glow: 8, lose: 'ure', thing: '별 조각', label: '별마루섬 바닷가 별 조각 3' }), reward: 0, ask: '이솔: "망토는 별빛을 먹어야 펴져요. 별마루섬 바닷가에 떨어진 별 조각 셋을 모아서, 전망대에서 달빛석과 함께 하늘에 비춰 줘요." (별마루섬 남쪽 바닷가 별 조각 3개 줍기, 우레에게 잡히면 주운 조각을 잃어요 → 별마루 전망대에 달빛석 들고 가기)', label: '전망대 · 달빛석 1' }),
      Object.freeze({ kind: 'trial_soar', need: 1, spot: BEACH, r: 20, min: 8, ms: 20000, reward: 0, ask: '해송: "바다 위에서 20초만 떠 있어 보게. 발밑 말고 수평선을 보게나." (달마루 바닷가에서 땅에서 8 m 넘게 20초)', label: '바닷가 8 m 위 20초' }),
    ]),
    thanks: '이제 슈퍼맨으로 변신하면 날 수 있어요!',
  }),
  /* 변신 1차 PR4 스파이더맨 (notes ability-quests §스파이더맨, 329 B): 거미줄 매달리기 -- 4단계 the silk's chase with 우레 alone, out by the bridge gate
     (총괄 12-11 A, as 304); 5단계 from the street's first lamp to its last, never down (422 A: any hour, one more silk first) */
  spider_web: Object.freeze({
    name: '스파이더맨 거미줄', fixed: true, post: 'gate', ability: 'web', transform: 'spiderman', bonus: 0,
    at: Object.freeze((() => { const p = T.townhallWorld(0, T.TOWNHALL.yard.z1 + 1.4); return { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 }; })()),
    steps: Object.freeze([
      Object.freeze({ kind: 'give', items: Object.freeze([Object.freeze({ item: 'ore_silver', need: 5 }), Object.freeze({ item: 'gem_sapphire', need: 1 })]), caught: true, need: 6, reward: 0, ask: '고은: "거미줄은 은빛이어야 예뻐요. 은 다섯, 눈에 박을 파란 사파이어 하나요." (직접 캔 은 광석 5 · 사파이어 1)', label: '은 광석 5 · 사파이어 1' }),
      Object.freeze({ kind: 'give', any: true, items: Object.freeze([Object.freeze({ item: 'insect_snow_scorpionfly', need: 1 }), Object.freeze({ item: 'insect_butterfly_swallowtail', need: 2 }), Object.freeze({ item: 'insect_jewel_beetle', need: 1 }), Object.freeze({ item: 'insect_hawkmoth_hummingbird', need: 1 })]), caught: true, need: 1, reward: 0, ask: '가람: "거미는 벌레 박사야! 눈 위를 톡톡 뛰는 눈밑들이 잡아 와!" (직접 잡은 눈밑들이 1 — 봄 호랑나비 2 · 여름 비단벌레 1 · 가을 꼬리박각시 1도 돼요)', label: '눈밑들이 1 (철마다 다른 벌레)' }),
      Object.freeze({ kind: 'give_big', items: Object.freeze([Object.freeze({ item: 'fish_giant_octopus', minCm: 150 }), Object.freeze({ item: 'fish_sunfish', minCm: 190 })]), need: 1, reward: 0, ask: '물결: "다리 여덟 개로 바위에 착 붙는 거, 거미랑 똑같죠." (대왕문어 150cm↑ 또는 개복치 190cm↑)', label: '대왕문어 150cm↑' }),
      Object.freeze({ kind: 'tiger_fetch', need: 1, spot: SILK, r: 3, gate: BRIDGE_GATE, tigers: Object.freeze(['ure']), thing: '은실 타래', reward: 0, ask: '빛나: "봉우리 바위 틈에 은실 타래가 걸려 있어요. 줍는 순간 우레가 깰 거예요. 다리 문 밖까지 달려요!" (봉우리 동쪽 바위 틈 은실 타래 → 우레를 피해 다리 문 밖까지)', label: '은실 타래 들고 다리 문 밖까지' }),
      Object.freeze({ kind: 'trial_reach', need: 1, from: WEB_FROM, to: WEB_TO, r: 8, ms: 60000, pre: Object.freeze({ kind: 'tiger_fetch', need: 1, spot: SILK, r: 3, gate: BRIDGE_GATE, tigers: Object.freeze(['ure']), thing: '은실 타래', label: '은실 타래 하나 더 → 다리 문 밖' }), reward: 0, ask: '반디: "줄이 길어야 끝 등까지 가요. 봉우리 은실 타래를 하나만 더 가져와 줘요. 그다음 첫 등부터 끝 등까지 매달려 가 봐요." (봉우리 은실 타래 하나 더 → 우레를 피해 다리 문 밖 → 툇마루 거리 서쪽 끝 가로등에서 동쪽 끝까지 60초 안에, 땅에 안 닿기)', label: '가로등 길 끝까지 매달리기' }),
    ]),
    thanks: '이제 스파이더맨으로 변신하면 거미줄로 매달릴 수 있어요!',
  }),
});
const seoulMonth = (ms) => new Date(ms + 9 * 3600 * 1000).getUTCMonth();
// a story with `month` is out only in that month (Asia/Seoul; 9 = October)
const WEEK_MS = 7*86400000;
const ROTATION_START = Date.parse('2026-10-05T00:00:00+09:00'); // keep the already-open launch week intact
const WEEKLY = [['granny','fisher'],['fisher','photographer'],['photographer','granny']];
// v1.10.93: one of the village's residents each week (their project that week: the mural, the lamps, the stage, the stepping
// stones, the timetable, the book cart) -- one a week keeps the weekly total as planned
const VILLAGE = ['painter', 'electrician', 'busker', 'builder', 'stationmaster', 'librarian', 'grandpa']; // (A2c: the grandpa's matches)
// ISLAND_QUEST_WEEK (tests only): the rotation held at one week, so a test of a story does not depend on today's week
const TEST_OPEN = new Set(); // (tests only, /api/test/quest/take open: a story of another week this week too -- taken out again after)
const openForTest = (id, on = true) => { if (on) TEST_OPEN.add(id); else TEST_OPEN.delete(id); };
const weeklyStories = (now=Date.now()) => {
  const fixed=process.env.ISLAND_QUEST_WEEK;
  const n=fixed!=null&&fixed!==''?Number(fixed):Math.floor((now-ROTATION_START)/WEEK_MS);
  return [...WEEKLY[((n%WEEKLY.length)+WEEKLY.length)%WEEKLY.length], ...(seoulMonth(now)===9?['kid']:[]), ...Object.keys(STORIES).filter((id) => STORIES[id].always), VILLAGE[((n%VILLAGE.length)+VILLAGE.length)%VILLAGE.length], ...TEST_OPEN];
};
// (v1.10.215 근무표 C1, 총괄 ④: on a Sunday 반디 keeps the station -- 철이's 부탁 shut that day, open again on Monday)
const isOpen = (id, now = Date.now()) => Boolean(STORIES[id]) &&
  (STORIES[id].fixed || weeklyStories(now).includes(id)) && !(id === 'stationmaster' && !TEST_OPEN.has(id) && new Date(now + 9 * 3600 * 1000).getUTCDay() === 0); /* (v1.10.270: opened for a test -- open on a Sunday too; station-quest failed every Sunday KST) */
const scopeOf = id => STORIES[id]?.fixed ? 'fixed' : 'week';
// One visible actor per keeper. The fixed introduction comes before that keeper's weekly follow-up.
function visibleStories(doc,now=Date.now()) {
  return Object.keys(STORIES).filter(id=>isOpen(id,now) &&
    (id!=='photographer' || storyState(doc,'photomemory').done) &&
    (id!=='photomemory' || !storyState(doc,'photomemory').done || !isOpen('photographer',now)));
}
const TALK_R = 3.2; // how close to an islander a talk counts

const fresh = () => ({ step: 0, taken: false, count: 0, done: false, v: 2 });
// a visit's pick drawn as the step is taken -> { options, answer } (the screen gets the options, never the answer)
function drawPick(step, rnd = Math.random) {
  const t = step?.task; if (!t || t.type !== 'pick') return null;
  const n = t.spots ? t.spots.length : 3; const pool = t.pool ? [...t.pool] : null;
  if (pool) for (let i = pool.length - 1; i > 0; i -= 1) { const j = Math.floor(rnd() * (i + 1)) % (i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return { options: pool ? pool.slice(0, n) : null, answer: Math.floor(rnd() * n) % n };
}
const pickName = (step, pick) => (pick?.options ? (step.task === TASK.flowers ? COLORS[pick.options[pick.answer]] : pick.options[pick.answer]) : '');
const askOf = (step, st) => String(step?.ask || '').replace('{pick}', pickName(step, st?.pick));
// (3회차 17) the photo requests' old steps are gone: one under way from before them (no `v`) counts as done -- what it paid
// stays paid
const REWORKED = new Set(['photographer', 'photomemory']);
const storyState = (doc, id) => { const st = doc?.[id]; return st && REWORKED.has(id) && st.taken && !st.done && st.v !== 2 ? { ...st, done: true } : st || fresh(); };
const have = (bag, item, caught = false) => (bag || []).filter((e) => e.itemId === item && !(caught && e.meta?.bought)).reduce((n, e) => n + e.qty, 0);
/* (481 give_big) a fish's sizes in the bag at or over cm (caught ones: a bought one never) */
const bigOf = (bag, item, cm) => (bag || []).filter((e) => e.itemId === item && !e.meta?.bought).flatMap((e) => IslandItems.sizesOf(e) || []).filter((s) => s >= cm).length; /* (485 Codex A11: the sizes as the bag shows them -- an old fish with none, its middle size) */
const minCmOf = (o, st) => Math.floor(o.minCm * ((st?.tries || 0) >= BIG_TRIES ? BIG_EASE : 1));
// how far the current step is (a thing to bring counts what is in the bag now)
function progress(id, st, bag) {
  const step = STORIES[id].steps[st.step];
  if (!step) return null;
  { const live = liveStep(STORIES[id], st); if (live.isPre) return { count: live.kind === 'find' ? (st.run?.found || []).length : 0, need: live.kind === 'find' ? live.need : 1, ready: false }; } /* (422 A: its first part -- never handed in) */
  const count = step.kind === 'give_at' ? (st.run?.seen ? step.items.reduce((n, o) => n + Math.min(o.need, have(bag, o.item, step.caught)), 0) : 0) : step.kind === 'give' && step.any ? (step.items.some((o) => have(bag, o.item, step.caught) >= o.need) ? 1 : 0) /* (PR4: one of them) */ : step.kind === 'give' ? (step.items ? step.items.reduce((n, o) => n + Math.min(o.need, have(bag, o.item, step.caught)), 0) : Math.min(step.need, have(bag, step.item))) : step.kind === 'give_big' ? Math.min(step.need, step.items.reduce((n, o) => n + bigOf(bag, o.item, minCmOf(o, st)), 0)) : st.count;
  const need = step.kind === 'visit' || step.kind === 'minigame' ? 1 : step.need;
  return { count, need, ready: count >= need };
}
// what the islander shows over their head: 'new' (yellow star), 'ready' (green check), or nothing while it is under way
/* (396: a hero's story offered only to one as that hero -- `worn` the transform worn now; undefined: not checked) */
const HERO_AS = Object.freeze({ captainamerica: '캡틴 아메리카로', batman: '배트맨으로', ironman: '아이언맨으로', superman: '슈퍼맨으로', spiderman: '스파이더맨으로' });
const heroWaits = (id, st, worn) => Boolean(STORIES[id]?.transform) && !st.taken && !st.done && worn !== undefined && worn !== STORIES[id].transform;
function markOf(id, st, bag, worn) {
  if (st.done) return null;
  if (!st.taken) return heroWaits(id, st, worn) ? null : 'new';
  return progress(id, st, bag).ready ? 'ready' : null;
}
// the one-line tracker and where the step points on the map
function trackOf(id, st, bag, who = null) {
  if (st.done || !st.taken) return null;
  const story = STORIES[id]; const step = liveStep(story, st); const p = progress(id, st, bag);
  const finds = step.kind === 'find' ? findSpots(step, who).filter((o) => !(st.run?.found || []).includes(o.k)) : null; /* (422 A: one's own things not yet picked up) */
  const task = step.task && !p.ready ? { ...step.task, id: Object.keys(TASK).find((k) => TASK[k] === step.task), say: undefined, options: st.pick?.options || null, run: st.run || null, ...(step.task.show ? { shown: st.pick?.answer ?? 0 } : {}) } : null;
  /* (f8a81ca1: several things to bring -- each one's own count, 「주석 광석 6/6 · 사파이어 0/1」, the names from the label) */
  const names = step.kind === 'give' && !step.any && step.items?.length > 1 ? String(step.label).split(' · ').map((x) => x.replace(/\s*\d+$/, '')) : null;
  const parts = names && names.length === step.items.length ? step.items.map((o, k) => `${names[k]} ${Math.min(o.need, have(bag, o.item, step.caught))}/${o.need}`).join(' · ') : null;
  return { ...(parts ? { parts } : {}), story: id, name: story.name, label: String(step.label).replace('{pick}', pickName(step, st.pick) || '').replace('  ', ' ').replace('「」 ', ''), /* (206: the colour, the book asked -- on the card too) */ count: p.count, need: p.need, ready: p.ready,
    to: p.ready ? story.at : finds ? (finds[0] ? { x: finds[0].x, z: finds[0].z } : null) : step.kind === 'visit' || step.kind === 'trial_hit' || step.kind === 'trial_hover' || step.kind === 'tiger_fetch' || step.kind === 'tiger_near' || step.kind === 'trial_soar' || (step.kind === 'give_at' && !st.run?.seen) ? step.spot : step.kind === 'trial_lap' ? step.points[0] : step.kind === 'trial_reach' ? step.from : null, ...(task ? { task } : {}), ...(step.kind === 'trial_hit' && !p.ready ? { trial: { targets: step.targets, hit: st.run?.hit || [], spot: step.spot, r: step.r } } : {}), ...(step.kind === 'trial_hover' && !p.ready ? { hover: { spot: step.spot, r: step.r, ms: step.ms } } : {}), ...(step.kind === 'tiger_fetch' && !p.ready ? { fetch: { spot: step.spot, r: step.r, thing: step.thing || '검은 깃털' } } : {}), ...((step.kind === 'trial_reach' || step.kind === 'trial_soar') && !p.ready ? { flight: step.kind === 'trial_reach' ? { kind: 'reach', from: step.from, to: step.to, r: step.r, ms: step.ms } : { kind: 'soar', from: step.spot, r: step.r, min: step.min, ms: step.ms } } : {}), ...(step.kind === 'trial_lap' && !p.ready ? { lap: { points: step.points, r: step.r, ms: step.ms } } : {}), ...(finds ? { find: { thing: step.thing, spots: finds.map(({ x, z }) => ({ x, z })), r: step.r, glow: step.glow } } : {}) };
}
// something happened on the island: a weed pulled, an event solved (its type), where the player stands
const LEVEL_RANK = { easy: 0, normal: 1, hard: 2, hell: 3 };
function note(doc, what, { qty = 1, x = null, z = null, now = Date.now(), scope = null, level = null, bag = null, only = null, who = null } = {}) {
  let changed = false; const next = { ...(doc || {}) };
  for (const [id, story] of Object.entries(STORIES)) {
    if (scope && scopeOf(id)!==scope) continue; if (only && id !== only) continue; /* (PR3 검토 P2: one story's run -- the engine part never fills the feather's step) */
    const st = storyState(doc, id); if (st.done || !st.taken || !isOpen(id, now)) continue;
    const step = liveStep(story, st);
    if (step.isPre) { /* (422 A: the step's first part -- done once, then the step as before) */
      if (step.kind === 'find') { if (what === 'at') { const got = st.run?.found || []; const hit = findSpots(step, who).find((o) => !got.includes(o.k) && Math.hypot(x - o.x, z - o.z) <= step.r); if (hit) { const found = [...got, hit.k]; next[id] = { ...st, run: found.length >= step.need ? { pre: true } : { found } }; changed = true; } } }
      else if (step.kind === what) { next[id] = { ...st, run: { pre: true } }; changed = true; }
      continue;
    }
    if (step.kind === 'minigame') { // what: `minigame:<game>`, qty: the round's score
      if (what === `minigame:${step.game}` && st.count < 1 && (step.level == null || step.level === 'easy' || (LEVEL_RANK[level] ?? -1) >= LEVEL_RANK[step.level]) && (step.lower ? qty <= step.need : qty >= step.need)) { next[id] = { ...st, count: 1 }; changed = true; }
    } else if (step.kind === 'visit') {
      if (!step.task && what === 'at' && st.count < 1 && Math.hypot(x - step.spot.x, z - step.spot.z) <= step.r) { next[id] = { ...st, count: 1 }; changed = true; } // (206: a task's visit by its task)
    } else if (step.kind === 'give_at') { /* (변신 1차: there with the thing, then handed in; 422 A: no night) */
      if (what === 'at' && !st.run?.seen && Math.hypot(x - step.spot.x, z - step.spot.z) <= step.r && bag && step.items.every((o) => have(bag, o.item, step.caught) >= o.need)) { /* (검토 P3: with it in the bag, then) */ next[id] = { ...st, run: { seen: true } }; changed = true; }
    } else if (step.kind === 'give_big') { /* (what: `fish:<species>` -- a try toward 결정 211 ②'s ease) */
      if (step.items.some((o) => o.item === `fish_${String(what).slice(5)}`) && String(what).startsWith('fish:') && (st.tries || 0) < BIG_TRIES) { next[id] = { ...st, tries: (st.tries || 0) + 1 }; changed = true; }
    } else if (step.kind === what && st.count < step.need) { next[id] = { ...st, count: Math.min(step.need, st.count + qty) }; changed = true; }
  }
  return changed ? next : null;
}
// talking to an islander standing near them: take the first step, or hand in a done one (its reward, the things it asked
// for out of the bag) and take the next -- the bonus with the last. -> { doc, reward, take, say } | { error }
// Q 부탁 받기 (docs/quest-accept-complete-20261026.md): a story not under way is only offered (`offer`) until `accept`
// (「할게요!」); the steps after the first follow on as before
/* what a handed-in step takes from the bag (481: several things, caught only; the big fish -- the smallest big enough) */
function takeOf(step, st, bag) {
  if (step.kind === 'give_big') { for (const o of step.items) { const cm = minCmOf(o, st); if (bigOf(bag, o.item, cm)) return { itemId: o.item, qty: 1, minCm: cm, caught: true }; } return null; }
  if (step.kind !== 'give' && step.kind !== 'give_at') return null;
  if (step.any) { const o = step.items.find((x) => have(bag, x.item, step.caught) >= x.need); return o ? [{ itemId: o.item, qty: o.need, caught: Boolean(step.caught) }] : null; } /* (PR4: the first one had) */
  return step.items ? step.items.map((o) => ({ itemId: o.item, qty: o.need, caught: Boolean(step.caught) })) : { itemId: step.item, qty: step.need };
}
function talk(doc, id, bag, pos, now = Date.now(), accept = false, rnd = Math.random, worn = undefined) {
  const story = STORIES[id];
  if (!story || !isOpen(id, now)) return { error: 'NO_STORY' };
  if (!pos || Math.hypot(pos.x - story.at.x, pos.z - story.at.z) > TALK_R) return { error: 'TOO_FAR' };
  const st = storyState(doc, id);
  if (st.done) return { doc, reward: 0, take: null, say: story.thanks, step: null, done:true };
  if (heroWaits(id, st, worn)) return { doc, reward: 0, take: null, say: `${HERO_AS[story.transform] || '그 영웅으로'} 변신하고 오면 부탁할게요!`, step: st.step, needTransform: story.transform }; /* (396: one already under way goes on as it is) */
  if (!st.taken && !accept) { const pick = st.pick || drawPick(story.steps[st.step], rnd); return { doc: pick && !st.pick ? { ...doc, [id]: { ...st, pick } } : doc, reward: 0, take: null, say: askOf(story.steps[st.step], { pick }), step: st.step, offer: true }; }
  if (!st.taken) { const pick = st.pick || drawPick(story.steps[st.step], rnd); return { doc: { ...doc, [id]: { ...st, taken: true, count: 0, v: 2, ...(pick ? { pick } : {}) } }, reward: 0, take: null, say: askOf(story.steps[st.step], { pick }), step: st.step, accepted: true }; }
  const step = story.steps[st.step]; const p = progress(id, st, bag);
  if (!p.ready) return { doc, reward: 0, take: null, say: askOf(step, st), step: st.step, waiting: true };
  const last = st.step === story.steps.length - 1;
  const nextPick = last ? null : drawPick(story.steps[st.step + 1], rnd);
  const after = last ? { step: st.step + 1, taken: false, count: 0, done: true, v: 2 } : { step: st.step + 1, taken: true, count: 0, done: false, v: 2, ...(nextPick ? { pick: nextPick } : {}) };
  return { doc: { ...doc, [id]: after }, reward: step.reward + (last ? story.bonus : 0), take: takeOf(step, st, bag),
    memoryEntry: last ? story.memory || null : null,
    say: last ? story.thanks : askOf(story.steps[st.step + 1], { pick: nextPick }), step: st.step, paid: true, done: last };
}

// 206: a visit's task, one act at a time, where I stand -- 'choose' (a pick, the train's minutes), 'start'/'finish' (a timing,
// the crossing), 'tap' (the mural in order, the pumpkin's knocks), 'basket'/'door' (the candy). trainIn(stop, now): minutes
// to the next train there (the server's own timetable)
function visitAct(doc, id, act, input, pos, now = Date.now(), bag = [], { trainIn = () => null } = {}) {
  const story = STORIES[id]; if (!story || !isOpen(id, now)) return { error: 'NO_STORY' };
  const st = storyState(doc, id); const step = story.steps[st.step]; const t = step?.task;
  if (st.done || !st.taken || step?.kind !== 'visit' || !t) return { error: 'NO_TASK' };
  if (st.count >= 1) return { error: 'VISIT_DONE' };
  const near = (p, r = t.r) => Boolean(pos) && Math.hypot(pos.x - p.x, pos.z - p.z) <= r;
  const done = () => ({ doc: { ...doc, [id]: { ...st, count: 1, run: null } }, done: true, say: t.say });
  const run = (r) => ({ doc: { ...doc, [id]: { ...st, run: r } }, done: false });
  const choice = Number(input?.choice);
  if (t.type === 'pick') {
    if (act !== 'choose' || !Number.isInteger(choice) || choice < 0 || choice >= (t.spots ? t.spots.length : 3)) return { error: 'BAD_VISIT' };
    if (!near(t.spots ? t.spots[choice] : t.at)) return { error: 'TOO_FAR' };
    return choice === st.pick?.answer ? done() : { error: 'VISIT_WRONG' };
  }
  if (t.type === 'train') {
    if (act !== 'choose' || !Number.isFinite(choice)) return { error: 'BAD_VISIT' }; if (!near(t.at)) return { error: 'TOO_FAR' };
    const m = trainIn(t.stop, now); return m != null && Math.abs(choice - m) <= 1 ? done() : { error: 'VISIT_WRONG' };
  }
  if (t.type === 'timed' || t.type === 'cross') {
    const from = t.type === 'cross' ? t.from : t.at; const to = t.type === 'cross' ? t.to : t.at;
    if (act === 'start') return near(from) ? run({ at: now }) : { error: 'TOO_FAR' };
    if (act !== 'finish') return { error: 'BAD_VISIT' };
    if (!Number.isFinite(st.run?.at)) return { error: 'VISIT_NOT_STARTED' };
    if (!near(to)) return { error: 'TOO_FAR' };
    return now - st.run.at >= t.minMs ? done() : { error: 'VISIT_TOO_SOON' };
  }
  if (t.type === 'order') {
    const k = st.run?.k || 0; if (act !== 'tap' || choice !== k) return k && act === 'tap' ? { ...run({ k: 0 }), error: 'VISIT_WRONG' } : { error: 'VISIT_WRONG' };
    if (!near(t.spots[k])) return { error: 'TOO_FAR' };
    return k + 1 >= t.spots.length ? done() : run({ k: k + 1 });
  }
  if (t.type === 'knock') {
    if (act !== 'tap') return { error: 'BAD_VISIT' }; if (!near(t.at)) return { error: 'TOO_FAR' };
    const k = st.run?.k || 0; if (k && now - st.run.at < t.gapMs) return { error: 'VISIT_TOO_SOON' };
    return k + 1 >= t.times ? done() : run({ k: k + 1, at: now });
  }
  if (t.type === 'candy') {
    if (act === 'basket') { if (st.run?.basket) return { error: 'VISIT_DONE_PART' }; if (!near(t.basket)) return { error: 'TOO_FAR' }; if (!have(bag, 'candy')) return { error: 'NO_CANDY' }; return { ...run({ basket: true }), take: { itemId: 'candy', qty: 1 } }; }
    if (act !== 'door') return { error: 'BAD_VISIT' }; if (!st.run?.basket) return { error: 'VISIT_NOT_STARTED' };
    return near(t.door) ? done() : { error: 'TOO_FAR' };
  }
  return { error: 'BAD_VISIT' };
}

// 481 시험(trial_hit): a throw at night by the spot -- its path (ThrowHit.check: by the thrower, its length, its bounces);
// a target counts when touched after at least one bounce; three different ones -> the step done
function trialThrow(doc, id, path, pos, now = Date.now()) {
  const story = STORIES[id]; if (!story || !isOpen(id, now)) return { error: 'NO_STORY' };
  const st = storyState(doc, id); const step = story.steps[st.step];
  if (st.done || !st.taken || step?.kind !== 'trial_hit') return { error: 'NO_TASK' };
  if (st.count >= step.need) return { error: 'VISIT_DONE' };
  if (!pos || Math.hypot(pos.x - step.spot.x, pos.z - step.spot.z) > step.r) return { error: 'TOO_FAR' };
  const bad = ThrowHit.check(path, 'shield', pos); if (bad) return { error: bad };
  const got = new Set(st.run?.hit || []); const fresh = ThrowHit.hits(path.slice(1), step.targets, 'shield').filter((h) => !got.has(h.id)).map((h) => h.id); /* (the legs after the first bounce: a touch there is after one) */
  for (const t of fresh) got.add(t);
  const hit = [...got]; return { doc: { ...doc, [id]: { ...st, count: Math.min(step.need, hit.length), run: { hit } } }, hit, fresh, done: hit.length >= step.need };
}
// 변신 1차 시험(trial_hover): one float on the stage held its ms (and never longer than a float can be); where I stand by the server
function trialHover(doc, id, ms, pos, now = Date.now()) {
  const story = STORIES[id]; if (!story || !isOpen(id, now)) return { error: 'NO_STORY' };
  const st = storyState(doc, id); const step = story.steps[st.step];
  if (st.done || !st.taken || step?.kind !== 'trial_hover') return { error: 'NO_TASK' };
  if (st.count >= step.need) return { error: 'VISIT_DONE' };
  if (!pos || Math.hypot(pos.x - step.spot.x, pos.z - step.spot.z) > step.r) return { error: 'TOO_FAR' };
  const held = Number(ms); if (!Number.isFinite(held) || held > FLOAT_MS + 300) return { error: 'BAD_HOVER' };
  if (held < step.ms) return { error: 'TOO_SHORT' };
  return { doc: { ...doc, [id]: { ...st, count: step.need } }, done: true };
}
// 변신 1차 배트맨: the step under way, if it is this kind (the server's fetch and lap)
function stepOf(doc, id, kind, now = Date.now()) { const story = STORIES[id]; if (!story || !isOpen(id, now)) return null; const st = storyState(doc, id); if (st.done || !st.taken) return null; const step = liveStep(story, st); return step?.kind === kind && (step.isPre || st.count < step.need) ? step : null; } /* (422 A: its first part while that is owed) */
/* (422 A: caught by `tiger` -- the things picked up for a 'find' first part that loses them, dropped) -> doc | null */
function findLose(doc, tiger) { let next = null; for (const [id, story] of Object.entries(STORIES)) { const st = storyState(doc, id); if (st.done || !st.taken) continue; const step = liveStep(story, st); if (step.isPre && step.kind === 'find' && step.lose === tiger && (st.run?.found || []).length) (next ||= { ...doc })[id] = { ...st, run: { found: [] } }; } return next; }
// the lap, one pose at a time ({ at, next, last: { x, z, t } } -> the run on | { done } | { error }): in its time, never faster than the car
// (x 1.25 and 10 m, the whole way so far), each point in turn within r
// never faster than `speed` (x 1.25): the whole way so far against the time since the start (+10 m -- poses bunched on the way never look like
// a jump), and from each pose of the last 5 s (+20 m; 검토 P2: time stood still is not saved up for a jump later) -> { dist, trail } | { error }
function paceOf(run, p, now, speed, error) {
  const dist = (run.dist || 0) + (run.last ? Math.hypot(p.x - run.last.x, p.z - run.last.z) : 0);
  if (dist > speed * 1.25 * ((now - run.at) / 1000) + 10) return { error };
  const trail = [...(run.trail || []), ...(run.last ? [run.last] : [])].filter((q) => now - q.t <= 5000);
  if (trail.some((q) => Math.hypot(p.x - q.x, p.z - q.z) > speed * 1.25 * ((now - q.t) / 1000) + 20)) return { error };
  return { dist, trail };
}
function lapCheck(run, step, p, now, speed = CAR_SPEED) {
  if (now - run.at > step.ms) return { error: 'LAP_LATE' };
  const pace = paceOf(run, p, now, speed, 'LAP_FAST'); if (pace.error) return pace;
  const q = step.points[run.next]; const next = Math.hypot(p.x - q.x, p.z - q.z) <= step.r ? run.next + 1 : run.next;
  if (next >= step.points.length) return { done: true };
  return { ...run, next, ...pace, last: { x: p.x, z: p.z, t: now } };
}
// 변신 1차 PR3 날기 시험, one pose at a time (`p.fly`: the height off the ground the server took): reach -- off the ground the whole way, to
// the goal in time; soar -- `min` up and more within r for ms on end (2 min to do it in)
const SOAR_GAP = 10000; /* (a standing pose comes every 3 s; 깊은 점검 12-21 #13: room for a slow phone or a late answer -- two missed poses (a 9 s gap), not one) */
function flightCheck(run, step, p, now, speed = FLY_SPEED) {
  const pace = paceOf(run, p, now, speed, 'FLY_FAST'); if (pace.error) return pace;
  if (step.kind === 'trial_reach') {
    if (now - run.at > step.ms) return { error: 'FLY_LATE' }; if (!(p.fly > 0.3)) return { error: 'FLY_TOUCHED' };
    if (Math.hypot(p.x - step.to.x, p.z - step.to.z) <= step.r) return { done: true };
    return { ...run, ...pace, last: { x: p.x, z: p.z, t: now } };
  }
  if (now - run.at > 120000) return { error: 'FLY_LATE' };
  /* (improve 9 · Codex 11: a gap over SOAR_GAP ms since the last pose is not known to have been aloft -- counted from now again) */
  const gap = run.last?.t != null && now - run.last.t > SOAR_GAP;
  const up = p.fly >= step.min && Math.hypot(p.x - step.spot.x, p.z - step.spot.z) <= step.r; const since = up ? (gap ? now : (run.since ?? now)) : null;
  if (since != null && now - since >= step.ms) return { done: true };
  return { ...run, ...pace, since, last: { x: p.x, z: p.z, t: now } };
}
/* 497 A 2부 (개선 17 · 페이블 ①-3) 주간 기록 코스: a transformation story done, its last trial again -- as fast as one can, this week's
   best kept, its 1st of the week a title (no points). The same checks as the trial (time, speed, place, off the ground) */
const COURSE_KIND = Object.freeze({ bat_car: 'trial_lap', iron_fly: 'trial_reach', spider_web: 'trial_reach' });
const COURSES = Object.freeze(Object.keys(COURSE_KIND));
function courseOf(doc, id, now = Date.now()) {
  const kind = COURSE_KIND[id]; if (!kind || !isOpen(id, now) || !storyState(doc, id).done) return null;
  return STORIES[id].steps.find((s) => s.kind === kind) || null;
}
/* the tracker's line for one (best: this week's ms or null) */
function courseTrack(id, best) {
  const step = STORIES[id] && COURSE_KIND[id] ? STORIES[id].steps.find((s) => s.kind === COURSE_KIND[id]) : null; if (!step) return null;
  return { story: id, name: `${STORIES[id].name} 기록 코스`, label: best ? `이번 주 내 최고 ${(best / 1000).toFixed(1)}초` : '이번 주 기록에 도전', count: 0, need: 1, ready: false, course: true,
    to: step.kind === 'trial_lap' ? step.points[0] : step.from,
    ...(step.kind === 'trial_lap' ? { lap: { points: step.points, r: step.r, ms: step.ms } } : { flight: { kind: 'reach', from: step.from, to: step.to, r: step.r, ms: step.ms } }) };
}
/* a time in: the week's best kept (weeks before keepFrom dropped) -> doc | null (not better) */
function courseBest(doc, week, keepFrom, id, ms, at) {
  if (!COURSE_KIND[id] || !(ms > 0)) return null; const cur = doc?.weeks?.[week]?.[id]; if (cur && cur.ms <= ms) return null;
  const weeks = Object.fromEntries(Object.entries(doc?.weeks || {}).filter(([w]) => w >= keepFrom));
  return { ...doc, weeks: { ...weeks, [week]: { ...(weeks[week] || {}), [id]: { ms: Math.round(ms), at } } } };
}
// the abilities a quest document has opened (481: 캡틴's shield)
/* 결정 334 A 관리자 점검용 능력: the five hero stories as done on the admin's own account, what they were kept aside (adminTest) -- taken back
   exactly; no points, no items (the state only). null, not deleted: the server's cache merges the doc it gets back */
const TEST_ABILITIES = Object.freeze(['shield', 'fly_jet', 'fly_cape', 'car', 'web']); /* (97b5b65e: 캡틴 in 시나모롤's place -- the five with abilities) */
const TEST_STORIES = Object.freeze(Object.keys(STORIES).filter((id) => TEST_ABILITIES.includes(STORIES[id].ability)));
function adminGrant(doc, skins = []) { /* (12-12 사용자 「관리자 계정에서 돈이 없어서 변신 시험을 못 하겠어」) skins = the transformation outfits given free with it, taken back on revoke */
  if (doc?.adminTest) return null;
  const next = { ...(doc || {}), adminTest: { ...Object.fromEntries(TEST_STORIES.map((id) => [id, doc?.[id] ?? null])), skins: [...skins] } };
  for (const id of TEST_STORIES) next[id] = { ...fresh(), taken: true, done: true, step: STORIES[id].steps.length };
  return next;
}
function adminRevoke(doc) {
  if (!doc?.adminTest) return null;
  const next = { ...doc, adminTest: null }; for (const id of TEST_STORIES) if (id in doc.adminTest) next[id] = doc.adminTest[id] ?? null; /* (97b5b65e: only what that grant kept aside -- one given before 캡틴 joined leaves its shield alone) */
  return next;
}
const abilitiesOf = (doc) => Object.entries(STORIES).filter(([id, s]) => s.ability && storyState(doc, id).done).map(([, s]) => s.ability);

// (Q 「그만둘래요」) a story under way let go: back to waiting to be asked at the step it was on (what was paid stays paid)
function drop(doc, id) {
  const st = storyState(doc, id);
  if (!STORIES[id] || st.done || !st.taken) return null;
  return { ...doc, [id]: { ...st, taken: false, count: 0, v: 2 } };
}

module.exports = { COURSES, courseOf, courseTrack, courseBest, liveStep, findSpots, findLose, EMBER_SPOTS, STAR_SPOTS, adminGrant, adminRevoke, TEST_STORIES, webAt, SILK, WEB_FROM, WEB_TO, flightCheck, FLY_MAX, FLY_SPEED, FLY_TOP, ENGINE, MALL_FRONT, QUARRY_TOP, LOOKOUT, BEACH, PLAZA_NIGHT, stepOf, lapCheck, CAR_SPEED, FEATHER, BRIDGE_GATE, LAP, LAP_MS, JAIL_YARD, trialHover, HOVER_MS, FLOAT_MS, RHYTHM_NEED, trialThrow, abilitiesOf, TARGETS, WHACK_NEED, BIG_TRIES, openForTest, weeklyStories, visibleStories, scopeOf, STORIES, TALK_R, isOpen, storyState, markOf, trackOf, note, talk, drop, progress, TASK, COLORS, BOOKS, drawPick, askOf, visitAct };
