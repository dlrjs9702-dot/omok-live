// 질주 레이싱 규칙 · 코스 · 운전 · AI — 앱과 서버가 같이 쓴다 (server/shared/racing-core.js와 같은 파일 · 2026-11-08)
// · 혼자 할 때: racing.js가 이 파일의 drive · aiInput · collide로 판을 돌린다 (그리기 · 소리는 racing.js)
// · 온라인 2~4명: 서버가 newOnline · stepOnline으로 판을 돌리고 초당 20번 snapshot을 보낸다 · 앱은 조작(왼쪽 · 오른쪽 · 브레이크)만 보낸다
// · 소리 · 화면 효과는 여기 없다: 일이 생기면 s.fx의 함수를 부른다 (서버는 s.fx가 없다)
// · 차 · 코스 · 이름은 모두 우리 것 (실제 자동차 회사 · 실제 서킷 · 다른 게임의 캐릭터 · 아이템 · 코스를 가져오지 않는다)

const TAU = Math.PI * 2;
export const STEP = 10;
// 규칙 숫자 (안내 글 · 시험이 같이 쓴다)
export const RACE = {
  laps: 3,
  vmax: 560, // 길 위 최고 속도 (단위/초)
  acc: 430, // 가속
  turn: 2.7, // 꺾는 빠르기 (라디안/초)
  grip: 9, drift: 5.5, // 달리는 방향이 차가 향한 쪽을 따라가는 빠르기 (보통 · 드리프트 중 — 작을수록 옆으로 더 미끄러짐)
  driftHold: 0.28, // 이만큼 꾹 누르고 있으면 드리프트 (빠를 때)
  boost: [{ need: 0.5, t: 0.55, kick: 110 }, { need: 1.1, t: 0.95, kick: 170 }], // 드리프트를 오래 할수록 센 부스트 (1단 노랑 · 2단 빨강 불꽃 — 다른 게임과 겹치지 않는 색)
  boostMax: 1.3, // 부스트 중 최고 속도 배수
  pad: 0.7, // 화살표 판 부스트 시간(초)
  grass: 0.5, kerb: 0.92, // 잔디 · 연석 위 최고 속도 배수
  kerbW: 14, wall: 95, // 연석 폭 · 길 가장자리에서 타이어 벽까지
  carR: 17, // 차끼리 부딪히는 반지름
  cutW: 60, cutWall: 34, dirt: 0.84, // 지름길 흙길: 폭 · 흙길 가장자리에서 벽까지 · 흙 위 최고 속도 배수 (2026-11-11)
  timeout: 240, // 이 시간 안에 못 들어오면 기록 없이 끝
  wait: 30, // 온라인: 첫 차가 들어오고 이만큼 지나면 끝 (남은 차는 지나간 거리로 순위)
  // 난이도: 코스 · AI 빠르기(최고 속도 배수) · 코너 솜씨 · 실수 · 지름길을 쓸 확률(바퀴마다 · 지름길이 있는 코스에서만)
  lv: {
    easy: { track: 'park', ai: [0.8, 0.83, 0.86], grip: 0.85, err: 0.5, cut: 0 },
    normal: { track: 'harbor', ai: [0.88, 0.91, 0.94], grip: 0.95, err: 0.25, cut: 0.35 },
    hard: { track: 'ridge', ai: [0.95, 0.98, 1.0], grip: 1.05, err: 0.1, cut: 0.85 },
  },
};
// 코스 (점을 부드럽게 이은 고리 · 시계 반대 방향도 섞임) — w: 길 폭 · pads: 화살표 판 [바퀴 중 위치 0~1, 옆 위치 -1~1] · theme: 풍경
// park · harbor · ridge는 난이도 코스(기록 · 랭킹 · 지름길 없음) · 나머지는 자유 주행 · 온라인 코스 (2026-11-08 사용자 "맵도 여러가지" · 11-11 네 곳 더)
// cuts: 지름길 [들어가는 곳, 나오는 곳] (바퀴 중 위치 0~1 · 코너 안쪽 길 가장자리끼리 흙길로 잇는다 · 출발선을 건너지 않음)
export const TRACKS = {
  park: { name: '공원 순환로', theme: 'park', w: 132, pts: [[0, 0], [520, -70], [1040, 0], [1360, 320], [1380, 820], [1140, 1180], [720, 1270], [320, 1140], [0, 1260], [-380, 1120], [-500, 720], [-380, 300]], pads: [[0.12, 0], [0.58, -0.4]] },
  harbor: { name: '항구 서킷', theme: 'harbor', w: 112, pts: [[0, 0], [620, -110], [1160, 80], [1320, 520], [1000, 800], [620, 760], [470, 1020], [720, 1320], [1140, 1400], [1180, 1800], [640, 1960], [0, 1860], [-340, 1480], [-170, 1100], [-430, 720], [-380, 260]], pads: [[0.06, 0.3], [0.5, 0], [0.8, -0.3]] },
  ridge: { name: '산등성이 코스', theme: 'ridge', w: 96, pts: [[0, 0], [460, -160], [900, -20], [1100, 360], [880, 700], [1040, 1010], [1420, 980], [1600, 1280], [1420, 1620], [990, 1600], [740, 1880], [260, 1980], [-220, 1800], [-200, 1380], [-540, 1140], [-620, 640], [-310, 290]], pads: [[0.04, 0], [0.36, 0.3], [0.7, -0.3]] },
  city: { name: '도심 야경', theme: 'city', tier: 2, desc: '밤의 도심 거리', w: 110, pts: [[0, 0], [700, 0], [1060, 80], [1220, 380], [1180, 800], [1360, 1100], [1300, 1500], [900, 1660], [420, 1600], [160, 1360], [-240, 1320], [-420, 980], [-260, 620], [-320, 260]], pads: [[0.05, 0.2], [0.42, -0.3], [0.78, 0]], cuts: [[0.305,0.589]] },
  desert: { name: '사막 협곡', theme: 'desert', tier: 2, desc: '붉은 바위 사이 넓은 커브', w: 120, pts: [[0, 0], [620, -200], [1220, -100], [1620, 300], [1720, 900], [1420, 1400], [920, 1500], [620, 1200], [200, 1300], [-300, 1500], [-720, 1220], [-740, 600], [-420, 200]], pads: [[0.1, 0], [0.47, 0.3], [0.83, -0.3]], cuts: [[0.625,0.863]] },
  snow: { name: '설원 코스', theme: 'snow', tier: 3, desc: '눈 덮인 숲길', w: 104, pts: [[0, 0], [520, -100], [920, 100], [1040, 500], [760, 820], [860, 1160], [1240, 1300], [1280, 1760], [820, 1960], [320, 1820], [20, 1520], [-400, 1460], [-620, 1060], [-460, 660], [-260, 300]], pads: [[0.07, 0], [0.4, -0.3], [0.74, 0.3]], cuts: [[0.036,0.288]] },
  beach: { name: '해변 일주', theme: 'beach', tier: 1, desc: '바다를 끼고 도는 해안', w: 126, pts: [[0, 0], [820, -60], [1420, 150], [1720, 620], [1520, 1080], [1020, 1180], [720, 1480], [200, 1580], [-320, 1380], [-520, 900], [-360, 400]], pads: [[0.08, 0], [0.38, 0.3], [0.68, -0.3]], cuts: [[0.222,0.494]] },
  // 2026-11-11 새 코스 4개 (자유 주행 · 온라인) — 기존 풍경을 쓰는 새 배치 · 모두 코너 안쪽을 가로지르는 지름길(흙길)이 하나씩
  lake: { name: '호숫가 순환로', theme: 'park', tier: 2, desc: '호수를 끼고 도는 넓은 길', w: 124, pts: [[0, 0], [600, -60], [1150, 40], [1500, 380], [1560, 860], [1300, 1180], [880, 1140], [600, 860], [300, 900], [180, 1260], [-200, 1420], [-560, 1240], [-640, 780], [-420, 360]], pads: [[0.06, 0], [0.55, 0.3]], cuts: [[0.192, 0.454]] },
  canyon: { name: '협곡 지그재그', theme: 'desert', tier: 3, desc: '바위 협곡의 S자 커브', w: 114, pts: [[0, 0], [560, -120], [1080, 0], [1240, 400], [960, 680], [1060, 1000], [1420, 1080], [1540, 1480], [1160, 1780], [640, 1700], [360, 1400], [-40, 1480], [-420, 1280], [-480, 860], [-260, 600], [-320, 260]], pads: [[0.04, 0], [0.5, -0.3]], cuts: [[0.066, 0.309]] },
  alpine: { name: '눈꽃 고개', theme: 'snow', tier: 3, desc: '높은 눈길 고개의 긴 커브', w: 100, pts: [[0, 0], [480, -140], [960, -80], [1260, 260], [1100, 660], [700, 720], [520, 1040], [760, 1380], [1200, 1460], [1300, 1880], [880, 2120], [360, 2020], [100, 1660], [-300, 1560], [-560, 1180], [-420, 760], [-160, 420]], pads: [[0.05, 0], [0.45, 0.3]], cuts: [[0.712, 0.932]] },
  docks: { name: '부두 순환로', theme: 'harbor', tier: 2, desc: '컨테이너 부두를 도는 길', w: 110, pts: [[0, 0], [700, -40], [1200, 120], [1380, 520], [1180, 900], [1300, 1260], [1080, 1600], [560, 1640], [180, 1420], [-260, 1500], [-560, 1180], [-500, 700], [-220, 380]], pads: [[0.07, 0], [0.62, -0.3]], cuts: [[0.327, 0.602]] },
  // 2026-11-11 코스 난이도 4단계(tier 1 쉬움 · 2 보통 · 3 어려움 · 4 전문가)에 맞춰 만든 새 코스 16개 — 생성기로 만들고 겹침 · 벽 간격 · 코너 반지름 · AI 완주를 확인한 것만 (모두 지름길 하나)
  meadow: { name: '들판 순환로', theme: 'autumn', tier: 1, desc: '단풍 든 들판을 크게 도는 길', w: 132, pts: [[920, -30], [740, 420], [160, 710], [-420, 660], [-930, 450], [-1150, -110], [-980, -540], [-240, -700], [390, -640], [720, -490]], pads: [[0.31, 0], [0.625, 0.3], [0.845, -0.3]], cuts: [[0.387, 0.687]] },
  sandbar: { name: '모래톱 일주', theme: 'beach', tier: 1, desc: '파도 소리 들리는 완만한 해안', w: 138, pts: [[950, -130], [670, 420], [10, 830], [-380, 690], [-840, 330], [-740, -170], [-340, -740], [30, -780], [820, -630]], pads: [[0.135, 0], [0.357, 0.3], [0.767, -0.3]], cuts: [[0.353, 0.625]] },
  portloop: { name: '항구 둘레길', theme: 'harbor', tier: 1, desc: '부두를 따라 도는 넓은 길', w: 138, pts: [[780, -80], [900, 500], [170, 930], [-200, 870], [-620, 420], [-810, 10], [-770, -660], [-470, -940], [390, -850], [760, -690]], pads: [[0.198, 0], [0.419, 0.3], [0.815, -0.3]], cuts: [[0.5, 0.785]] },
  snowpark: { name: '눈밭 놀이길', theme: 'snow', tier: 1, desc: '눈 덮인 공원을 도는 쉬운 길', w: 140, pts: [[990, -10], [860, 470], [410, 860], [-210, 840], [-520, 720], [-940, 350], [-790, -340], [-590, -820], [-120, -880], [340, -780], [840, -690]], pads: [[0.276, 0], [0.526, 0.3], [0.768, -0.3]], cuts: [[0.526, 0.793]] },
  sunset: { name: '노을 시가지', theme: 'city', tier: 2, desc: '불빛 켜진 거리의 긴 커브', w: 120, pts: [[1090, -110], [800, 530], [550, 740], [-40, 1100], [-400, 830], [-600, 230], [-930, -100], [-910, -560], [-360, -630], [80, -760], [660, -1000], [1070, -530]], pads: [[0.184, 0], [0.404, 0.3], [0.772, -0.3]], cuts: [[0.156, 0.417]] },
  dunes: { name: '붉은 사구', theme: 'desert', tier: 2, desc: '모래 언덕 사이 굽이진 길', w: 120, pts: [[1170, -80], [1020, 690], [530, 940], [-100, 500], [-850, 880], [-1100, 480], [-1040, -160], [-580, -840], [-80, -730], [490, -930], [790, -660]], pads: [[0.365, 0], [0.613, 0.3], [0.922, -0.3]], cuts: [[0.036, 0.27]] },
  pinehill: { name: '솔숲 고갯길', theme: 'ridge', tier: 2, desc: '소나무 숲을 넘는 언덕길', w: 114, pts: [[860, 30], [810, 600], [630, 990], [160, 1180], [-410, 1170], [-860, 790], [-1030, 300], [-570, -260], [-660, -860], [-260, -1070], [180, -1280], [610, -980], [840, -660]], pads: [[0.088, 0], [0.501, 0.3], [0.837, -0.3]], cuts: [[0.577, 0.815]] },
  breakwater: { name: '방파제 서킷', theme: 'harbor', tier: 2, desc: '방파제 위를 달리는 S자 길', w: 114, pts: [[700, -70], [560, 240], [510, 750], [300, 1100], [-480, 850], [-710, 640], [-1310, 380], [-1160, -290], [-950, -560], [-250, -640], [210, -1020], [690, -790], [900, -480]], pads: [[0.083, 0], [0.389, 0.3], [0.652, -0.3]], cuts: [[0.055, 0.303]] },
  icevalley: { name: '얼음 계곡', theme: 'snow', tier: 3, desc: '좁은 계곡의 급커브', w: 100, pts: [[960, 30], [1000, 490], [820, 930], [300, 980], [-90, 1190], [-400, 1060], [-790, 820], [-930, 330], [-620, -100], [-840, -790], [-590, -1210], [-120, -1180], [430, -1210], [500, -590], [840, -410]], pads: [[0.316, 0], [0.551, 0.3], [0.848, -0.3]], cuts: [[0.515, 0.74]] },
  rockmaze: { name: '바위 미로', theme: 'desert', tier: 3, desc: '바위 사이를 꺾어 도는 길', w: 98, pts: [[1060, -60], [640, 390], [450, 610], [300, 1100], [-180, 1190], [-590, 1180], [-760, 790], [-1190, 330], [-1270, -300], [-830, -890], [-550, -1290], [-200, -1170], [200, -950], [900, -1090], [1120, -540]], pads: [[0.06, 0], [0.572, 0.3], [0.811, -0.3]], cuts: [[0.128, 0.341]] },
  alley: { name: '골목 질주', theme: 'city', tier: 3, desc: '좁은 골목의 연속 커브', w: 104, pts: [[1100, 70], [1130, 530], [810, 710], [410, 1080], [-230, 1090], [-600, 780], [-550, 420], [-760, 100], [-1100, -120], [-1000, -620], [-630, -890], [-60, -990], [230, -660], [740, -800], [920, -350]], pads: [[0.144, 0], [0.665, 0.3], [0.911, -0.3]], cuts: [[0.445, 0.68]] },
  ridges: { name: '능선 S자', theme: 'autumn', tier: 3, desc: '단풍 든 능선을 따라 이어지는 S자', w: 104, pts: [[930, -10], [1040, 720], [490, 810], [110, 1110], [-420, 1130], [-420, 360], [-1200, 300], [-1110, -160], [-600, -480], [-380, -1170], [60, -1240], [590, -1050], [930, -540]], pads: [[0.134, 0], [0.453, 0.3], [0.682, -0.3]], cuts: [[0.302, 0.49]] },
  cliff: { name: '벼랑 끝 고개', theme: 'ridge', tier: 4, desc: '좁은 길과 연속 헤어핀', w: 86, pts: [[1220, 100], [1090, 510], [990, 890], [540, 1030], [-60, 730], [-330, 980], [-920, 850], [-1010, 540], [-810, 60], [-1200, -410], [-820, -790], [-460, -1030], [30, -720], [220, -640], [360, -380], [1070, -440]], pads: [[0.211, 0], [0.619, 0.3], [0.872, -0.3]], cuts: [[0.508, 0.723]] },
  hairpin: { name: '빙판 헤어핀', theme: 'snow', tier: 4, desc: '미끄러운 눈길의 급한 머리핀', w: 88, pts: [[1220, 90], [1110, 480], [880, 600], [490, 890], [-80, 800], [-180, 420], [-520, 410], [-850, 220], [-910, 30], [-570, -220], [-720, -650], [-480, -940], [-40, -1040], [270, -430], [750, -610], [1110, -340]], pads: [[0.12, 0], [0.469, 0.3], [0.743, -0.3]], cuts: [[0.093, 0.311]] },
  neon: { name: '네온 미로', theme: 'city', tier: 4, desc: '좁고 꺾임 많은 밤거리', w: 88, pts: [[1100, -60], [1200, 430], [810, 630], [500, 920], [210, 1200], [-170, 740], [-500, 870], [-770, 590], [-550, 200], [-940, -80], [-1000, -280], [-830, -730], [-380, -590], [-150, -640], [130, -640], [410, -630], [710, -610], [1020, -480]], pads: [[0.173, 0], [0.546, 0.3], [0.839, -0.3]], cuts: [[0.125, 0.33]] },
  needle: { name: '협곡 바늘길', theme: 'desert', tier: 4, desc: '바늘처럼 좁은 협곡 길', w: 92, pts: [[660, 20], [660, 260], [590, 560], [650, 970], [180, 1300], [-200, 820], [-700, 1040], [-950, 970], [-1360, 420], [-1320, 80], [-1350, -400], [-640, -470], [-510, -1000], [-250, -1250], [140, -1390], [490, -720], [660, -510], [670, -270]], pads: [[0.228, 0], [0.597, 0.3], [0.87, -0.3]], cuts: [[0.711, 0.917]] },
};
export const COURSES = Object.keys(TRACKS); // 온라인에서 고를 수 있는 코스
// 혼자 할 때 자유 주행 코스 (기록 · 랭킹 없음) · 단계 순 — tier: 1 쉬움(넓고 완만) · 2 보통 · 3 어려움 · 4 전문가(좁고 머리핀 같은 급커브)
export const FREE = ['beach', 'meadow', 'sandbar', 'portloop', 'snowpark', 'desert', 'city', 'lake', 'docks', 'sunset', 'dunes', 'pinehill', 'breakwater', 'snow', 'canyon', 'alpine', 'icevalley', 'rockmaze', 'alley', 'ridges', 'cliff', 'hairpin', 'neon', 'needle'];
export const TIER_NAME = { 1: '쉬움', 2: '보통', 3: '어려움', 4: '전문가' };

/* ---------- 코스 만들기 ---------- */
const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
export const wrapA = (a) => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 점들을 부드러운 고리로 → STEP 간격 점 · 방향 · 굽은 정도(곡률) · 누적 거리 */
export function buildTrack(def) {
  const P = def.pts, m = P.length, dense = [];
  for (let i = 0; i < m; i++) {
    const p0 = P[(i - 1 + m) % m], p1 = P[i], p2 = P[(i + 1) % m], p3 = P[(i + 2) % m];
    for (let k = 0; k < 40; k++) { const t = k / 40; dense.push([cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t)]); }
  }
  // 같은 간격으로 다시 찍기
  const xs = [], ys = [];
  let carry = 0;
  for (let i = 0; i < dense.length; i++) {
    const [ax, ay] = dense[i], [bx, by] = dense[(i + 1) % dense.length], seg = Math.hypot(bx - ax, by - ay);
    let d = carry;
    while (d < seg) { const t = d / seg; xs.push(ax + (bx - ax) * t); ys.push(ay + (by - ay) * t); d += STEP; }
    carry = d - seg;
  }
  const n = xs.length, T = { name: def.name, theme: def.theme || 'park', w: def.w, n, L: n * STEP, x: new Float32Array(xs), y: new Float32Array(ys), tx: new Float32Array(n), ty: new Float32Array(n), k: new Float32Array(n), pads: [] };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, h = (i - 1 + n) % n, dx = xs[j] - xs[h], dy = ys[j] - ys[h], l = Math.hypot(dx, dy) || 1; T.tx[i] = dx / l; T.ty[i] = dy / l; }
  for (let i = 0; i < n; i++) { const j = (i + 2) % n, h = (i - 2 + n) % n; T.k[i] = wrapA(Math.atan2(T.ty[j], T.tx[j]) - Math.atan2(T.ty[h], T.tx[h])) / (4 * STEP); }
  for (const [f, side] of def.pads || []) { const i = Math.round(f * n) % n; T.pads.push({ i, d: side * def.w * 0.3, x: T.x[i] - T.ty[i] * side * def.w * 0.3, y: T.y[i] + T.tx[i] * side * def.w * 0.3, a: Math.atan2(T.ty[i], T.tx[i]) }); }
  T.cuts = (def.cuts || []).map(([fa, fb]) => cutOf(T, Math.round(fa * n), Math.round(fb * n)));
  return T;
}
/** 가장 가까운 코스 점 (지난번 자리 근처만 찾는다 → 다른 구간으로 건너뛰지 않음) */
export function nearest(T, x, y, i0, win = 30) {
  let best = i0, bd = Infinity;
  for (let q = -win; q <= win; q++) { const i = (i0 + q + T.n) % T.n, d = (T.x[i] - x) ** 2 + (T.y[i] - y) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
/** 코스 위 자리: 몇 번째 점 · 옆으로 떨어진 거리(왼쪽 -) · 바퀴 안 거리 */
export function where(T, c) {
  const i = c.idx, rx = c.x - T.x[i], ry = c.y - T.y[i];
  return { d: -rx * T.ty[i] + ry * T.tx[i], s: i * STEP + rx * T.tx[i] + ry * T.ty[i] };
}

/* ---------- 지름길 (흙길 · 2026-11-11) ---------- */
// 코너 안쪽 길 가장자리의 두 점(ia → ib)을 부드러운 3차 곡선으로 잇는다. 들어가고 나올 때는 길 방향에서 안쪽으로 약 25도.
// 흙길 위에서는 코스 벽 대신 흙길 양옆 벽이 있고, 바퀴 진행은 흙길에서 간 비율만큼 코스 점(ia → ib)으로 센다 → 거리가 줄어든 만큼 빨리 돈다.
const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
function cutOf(T, ia, ib) {
  let turn = 0; for (let q = ia; q < ib; q++) turn += T.k[q % T.n] * STEP;
  const side = turn > 0 ? 1 : -1, off = side * (T.w / 2 - 6);
  const ax = T.x[ia] - T.ty[ia] * off, ay = T.y[ia] + T.tx[ia] * off, bx = T.x[ib] - T.ty[ib] * off, by = T.y[ib] + T.tx[ib] * off;
  const L = Math.hypot(bx - ax, by - ay), [d1x, d1y] = rot(T.tx[ia], T.ty[ia], side * 0.45), [d2x, d2y] = rot(T.tx[ib], T.ty[ib], -side * 0.45);
  const p1x = ax + d1x * L * 0.34, p1y = ay + d1y * L * 0.34, p2x = bx - d2x * L * 0.34, p2y = by - d2y * L * 0.34;
  const raw = []; for (let k = 0; k <= 200; k++) { const t = k / 200, u = 1 - t; raw.push([u * u * u * ax + 3 * u * u * t * p1x + 3 * u * t * t * p2x + t * t * t * bx, u * u * u * ay + 3 * u * u * t * p1y + 3 * u * t * t * p2y + t * t * t * by]); }
  const xs = [raw[0][0]], ys = [raw[0][1]];
  let carry = 0;
  for (let k = 1; k < raw.length; k++) {
    const [px, py] = raw[k - 1], [qx, qy] = raw[k], seg = Math.hypot(qx - px, qy - py);
    let d = STEP - carry;
    while (d <= seg) { const t = d / seg; xs.push(px + (qx - px) * t); ys.push(py + (qy - py) * t); d += STEP; }
    carry = seg - (d - STEP);
  }
  xs.push(bx); ys.push(by);
  const m = xs.length, K = { ia, ib, span: ib - ia, side, w: RACE.cutW, n: m, L: (m - 1) * STEP, x: new Float32Array(xs), y: new Float32Array(ys), tx: new Float32Array(m), ty: new Float32Array(m) };
  for (let i = 0; i < m; i++) { const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1), dx = xs[b] - xs[a], dy = ys[b] - ys[a], l = Math.hypot(dx, dy) || 1; K.tx[i] = dx / l; K.ty[i] = dy / l; }
  return K;
}
/** 흙길에서 가장 가까운 점 (지난번 자리 근처만) */
function cutNear(K, x, y, q0, win) {
  let best = q0, bd = Infinity;
  for (let q = Math.max(0, q0 - win); q <= Math.min(K.n - 1, q0 + win); q++) { const d = (K.x[q] - x) ** 2 + (K.y[q] - y) ** 2; if (d < bd) { bd = d; best = q; } }
  return best;
}
const cutSide = (K, q, x, y) => -(x - K.x[q]) * K.ty[q] + (y - K.y[q]) * K.tx[q];
/** 차가 지름길 위인지 (들어가기 · 따라가기 · 나오기) → 흙길 또는 null · c.cut 번호 · c.ck 흙길 점 · c.cd 옆 거리 */
export function cutAt(s, T, c) {
  const cuts = T.cuts;
  if (!cuts?.length) return null;
  if (c.cut >= 0) {
    const K = cuts[c.cut];
    c.ck = cutNear(K, c.x, c.y, c.ck, 8); c.cd = cutSide(K, c.ck, c.x, c.y);
    if (c.ck < K.n * 0.3 || c.ck > K.n * 0.7) { // 입구 · 출구 쪽에서 코스 길 위로 올라왔으면 코스로 돌아간다 (가운데에서는 흙길 벽이 막는다)
      const i = nearest(T, c.x, c.y, (K.ia + Math.round((c.ck / (K.n - 1)) * K.span)) % T.n, 30), w = where(T, { idx: i, x: c.x, y: c.y });
      if (Math.abs(w.d) - T.w / 2 < RACE.kerbW * 0.5) { c.cut = -1; c.idx = i; return null; }
    }
    if (Math.abs(c.cd) > K.w / 2 + RACE.cutWall + 80) { c.cut = -1; c.idx = nearest(T, c.x, c.y, c.idx, 80); return null; } // 크게 벗어남 (안전장치)
    return K;
  }
  for (let k = 0; k < cuts.length; k++) {
    const K = cuts[k], atA = Math.abs(c.idx - K.ia) < 16, atB = Math.abs(c.idx - K.ib) < 16;
    if (!atA && !atB) continue;
    const q = cutNear(K, c.x, c.y, atA ? 0 : K.n - 1, 12), d = cutSide(K, q, c.x, c.y);
    if (Math.abs(d) > K.w / 2) continue;
    const w = where(T, c);
    if (Math.abs(w.d) - T.w / 2 < RACE.kerbW * 0.5) continue; // 아직 코스 길 위 (흙길 입구가 길 가장자리에 붙어 있다)
    c.cut = k; c.ck = q; c.cd = d;
    s.fx?.cut?.(c);
    return K;
  }
  return null;
}

/* ---------- 차 움직임 ---------- */
/** 차 하나: k 차 번호(색) · slot 출발 자리 (출발선 뒤 두 줄 2 × 2) */
export function newCar(T, k, slot) {
  const back = 50 + Math.floor(slot / 2) * 70, side = (slot % 2 ? 1 : -1) * T.w * 0.24, i = (T.n - Math.round(back / STEP)) % T.n;
  const x = T.x[i] - T.ty[i] * side, y = T.y[i] + T.tx[i] * side, a = Math.atan2(T.ty[i], T.tx[i]);
  return { k, x, y, a, cut: -1, ck: 0, cd: 0, vx: 0, vy: 0, steer: 0, idx: i, prog: i * STEP, dist: i * STEP - T.L, hold: 0, holdDir: 0, drift: false, charge: 0, boostT: 0, boostLv: 0, padT: 0, surf: 'road', hitT: 0, doneT: null, lapAt: 0, laps: [], wrong: 0, skill: 1, ai: null, spin: 0, roll: 0, brk: false };
}
/** 한 대를 dt만큼: inp = { steer -1~1, brake } */
export function drive(s, c, inp, dt) {
  const T = s.track;
  c.hitT = Math.max(0, c.hitT - dt); c.padT = Math.max(0, c.padT - dt); c.boostT = Math.max(0, c.boostT - dt);
  if (c.boostT <= 0) c.boostLv = 0;
  // 꺾기 (손을 갑자기 바꿔도 부드럽게)
  c.steer += (inp.steer - c.steer) * Math.min(1, dt * 10);
  c.brk = !!inp.brake;
  const vf = Math.hypot(c.vx, c.vy); // 드리프트 판단은 실제 빠르기로 (옆으로 미끄러지는 중에도)
  // 드리프트: 빠를 때 한쪽을 꾹 → 시작 · 손을 떼거나 반대로 꺾으면 끝 + 모은 만큼 부스트
  const dir = Math.sign(Math.round(inp.steer));
  if (dir && dir === c.holdDir) c.hold += dt; else { c.hold = dir ? dt : 0; c.holdDir = dir; }
  if (!c.drift && dir && c.hold > RACE.driftHold && vf > RACE.vmax * 0.55 && c.surf !== 'grass' && !inp.brake) { c.drift = dir; c.charge = 0; }
  if (c.drift && (dir !== c.drift || vf < RACE.vmax * 0.35 || inp.brake)) {
    const lv = vf >= RACE.vmax * 0.35 && !inp.brake ? (c.charge >= RACE.boost[1].need ? 2 : c.charge >= RACE.boost[0].need ? 1 : 0) : 0;
    if (lv) { const B = RACE.boost[lv - 1], k = (vf + B.kick) / (vf || 1); c.boostT = Math.max(c.boostT, B.t); c.boostLv = Math.max(c.boostLv, lv); c.vx = Math.cos(c.a) * vf * k; c.vy = Math.sin(c.a) * vf * k; s.fx?.boost?.(c, lv); }
    c.drift = false; c.charge = 0;
  }
  const turn = RACE.turn * c.steer * Math.max(0.25, Math.min(1, Math.max(0, vf) / 200)) * (c.drift ? 1.32 : 1); // 아주 느려도 조금은 꺾인다 (벽에 박힌 뒤 빠져나오게)
  c.a = wrapA(c.a + turn * dt);
  // 달리는 방향은 차가 향한 쪽을 천천히 따라간다 (드리프트 중에는 더 천천히 → 옆으로 미끄러지며 돈다) · 속도는 거의 그대로
  let sp = Math.hypot(c.vx, c.vy), va = sp > 1 ? Math.atan2(c.vy, c.vx) : c.a;
  const follow = c.drift ? RACE.drift : c.surf === 'grass' ? 6 : c.surf === 'dirt' ? 7.5 : RACE.grip;
  va += wrapA(c.a - va) * Math.min(1, follow * dt);
  const slip = wrapA(c.a - va);
  if (c.drift) c.charge += dt * (Math.abs(slip) > 0.12 ? 1 : 0.5);
  // 가속 · 브레이크 · 최고 속도
  const boosting = c.boostT > 0, surfK = c.surf === 'grass' ? RACE.grass : c.surf === 'kerb' ? RACE.kerb : c.surf === 'dirt' ? RACE.dirt : 1;
  const vmax = RACE.vmax * c.skill * surfK * (boosting ? RACE.boostMax : 1);
  if (inp.brake) sp = Math.max(0, sp - 700 * dt);
  else if (sp < vmax) sp = Math.min(vmax, sp + RACE.acc * (boosting ? 1.8 : 1) * (c.surf === 'grass' ? 0.6 : c.surf === 'dirt' ? 0.85 : 1) * Math.max(0.3, Math.cos(slip)) * dt);
  else sp = Math.max(vmax, sp - (c.surf === 'grass' ? 820 : c.surf === 'dirt' ? 420 : 260) * dt);
  sp = Math.max(0, sp - (Math.abs(c.steer) * 45 * (sp / RACE.vmax) + (c.drift ? 30 : 0) + Math.abs(Math.sin(slip)) * 90) * dt); // 꺾을 때 · 옆으로 미끄러질 때 조금 느려짐
  c.vx = Math.cos(va) * sp; c.vy = Math.sin(va) * sp;
  c.x += c.vx * dt; c.y += c.vy * dt;
  c.slide = sp * Math.sin(slip);
  // 코스 위 자리 · 바닥 · 타이어 벽 (지름길 흙길 위에서는 흙길 기준 · 2026-11-11)
  const K = cutAt(s, T, c);
  let w;
  if (K) {
    const q = c.ck, d = c.cd, hw = K.w / 2;
    c.surf = Math.abs(d) < hw ? 'dirt' : 'grass';
    if (Math.abs(d) > hw + RACE.cutWall) { // 흙길 양옆 벽
      const nx = -K.ty[q] * Math.sign(d), ny = K.tx[q] * Math.sign(d), pen = Math.abs(d) - hw - RACE.cutWall;
      c.x -= nx * pen; c.y -= ny * pen;
      const vn = c.vx * nx + c.vy * ny;
      if (vn > 0) { c.vx -= vn * 1.35 * nx; c.vy -= vn * 1.35 * ny; c.vx *= 0.82; c.vy *= 0.82; if (vn > 80) s.fx?.wall?.(c, vn, nx, ny); }
    }
    c.idx = (K.ia + Math.round((q / (K.n - 1)) * K.span)) % T.n; // 흙길에서 간 비율만큼 코스 점으로
    w = { d: 0, s: c.idx * STEP };
  } else {
    let out;
    c.idx = nearest(T, c.x, c.y, c.idx);
    w = where(T, c);
    const half = T.w / 2;
    out = Math.abs(w.d) - half;
    c.surf = out < 0 ? 'road' : out < RACE.kerbW ? 'kerb' : 'grass';
    if (out > RACE.wall) {
      const nx = -T.ty[c.idx] * Math.sign(w.d), ny = T.tx[c.idx] * Math.sign(w.d), pen = out - RACE.wall;
      c.x -= nx * pen; c.y -= ny * pen;
      const vn = c.vx * nx + c.vy * ny;
      if (vn > 0) { c.vx -= vn * 1.35 * nx; c.vy -= vn * 1.35 * ny; c.vx *= 0.82; c.vy *= 0.82; if (vn > 80) s.fx?.wall?.(c, vn, nx, ny); }
      w = where(T, c);
    }
    // 벽에 붙어 거의 멈췄으면 코스 방향으로 저절로 돌려 준다 (정면으로 박히면 빠져나오지 못하던 것 · 2026-11-08)
    if (out > RACE.wall - 6 && Math.hypot(c.vx, c.vy) < 80) c.a = wrapA(c.a + wrapA(Math.atan2(T.ty[c.idx], T.tx[c.idx]) - c.a) * Math.min(1, dt * 3));
  }
  // 화살표 판
  if (c.padT <= 0 && c.cut < 0) for (const p of T.pads) {
    const di = Math.abs(((c.idx - p.i + T.n * 1.5) % T.n) - T.n / 2);
    if (di < 4 && Math.abs(w.d - p.d) < 34) { c.boostT = Math.max(c.boostT, RACE.pad); c.boostLv = Math.max(c.boostLv, 1); c.padT = 1; s.fx?.pad?.(c); }
  }
  // 바퀴 진행 (출발선을 넘을 때마다 바퀴 수가 오른다 · 뒤로 가면 줄어든다)
  let ds = w.s - c.prog;
  if (ds < -T.L / 2) ds += T.L; else if (ds > T.L / 2) ds -= T.L;
  c.prog = w.s; c.dist += ds;
  const tx = K ? K.tx[c.ck] : T.tx[c.idx], ty = K ? K.ty[c.ck] : T.ty[c.idx], forward = c.vx * tx + c.vy * ty;
  c.wrong = forward < -60 || (Math.hypot(c.vx, c.vy) > 60 && Math.cos(c.a) * tx + Math.sin(c.a) * ty < -0.4) ? c.wrong + dt : 0;
}
/** 들어온 차는 천천히 멈춘다 */
export function coast(s, c, dt) { const sp = Math.hypot(c.vx, c.vy), k = Math.max(0, sp - 200 * dt) / (sp || 1); c.vx *= k; c.vy *= k; c.x += c.vx * dt; c.y += c.vy * dt; c.idx = nearest(s.track, c.x, c.y, c.idx); }
/** AI 운전: 앞쪽 코스를 보고 코너 안쪽으로 · 코너 앞에서 속도를 줄인다 */
export function aiInput(s, c) {
  const T = s.track, n = T.n, j = c.idx, sp = Math.hypot(c.vx, c.vy), A = c.ai;
  if (T.cuts?.length) { const ci = aiCut(s, c, T, sp, A); if (ci) return ci; }
  const look = Math.round((80 + sp * 0.3) / STEP), k = (j + look) % n, kc = T.k[(j + look + 6) % n];
  const lane = clamp(A.lane + Math.sign(kc) * Math.min(1, Math.abs(kc) * 300) * T.w * 0.28, -T.w * 0.36, T.w * 0.36);
  const px = T.x[k] - T.ty[k] * lane, py = T.y[k] + T.tx[k] * lane;
  const da = wrapA(Math.atan2(py - c.y, px - c.x) - c.a);
  A.wob += (Math.random() - 0.5) * 0.6;
  A.wob *= 0.9;
  const steer = clamp(da * 2.8 + A.wob * A.err, -1, 1);
  let vt = RACE.vmax * c.skill;
  const lat = 1000 * A.grip;
  for (let q = 3; q < 50; q += 3) { const kk = Math.abs(T.k[(j + q) % n]); if (kk > 2e-4) vt = Math.min(vt, Math.sqrt(lat / kk) + q * STEP * 0.85); }
  return { steer, brake: sp > vt + 25 };
}
/** AI 지름길: 흙길 위면 흙길을 따라가고, 들어갈 곳이 다가오면 (이번 바퀴에 쓰기로 했으면) 입구로 꺾는다 → 조작 또는 null */
function aiCut(s, c, T, sp, A) {
  const go = (K, q) => {
    const px = K.x[q], py = K.y[q], da = wrapA(Math.atan2(py - c.y, px - c.x) - c.a);
    A.wob += (Math.random() - 0.5) * 0.6; A.wob *= 0.9;
    return { steer: clamp(da * 2.8 + A.wob * A.err * 0.5, -1, 1), brake: sp > RACE.vmax * c.skill * RACE.dirt + 60 };
  };
  if (c.cut >= 0) { const K = T.cuts[c.cut]; return go(K, Math.min(K.n - 1, c.ck + Math.round((70 + sp * 0.2) / STEP))); }
  const look = Math.round((80 + sp * 0.3) / STEP), lap = Math.floor(c.dist / T.L);
  for (let k = 0; k < T.cuts.length; k++) {
    const K = T.cuts[k], ahead = K.ia - c.idx;
    if (ahead < -2 || ahead > look + 12) continue;
    A.cutAt ??= {};
    if (A.cutAt[k] !== lap) { A.cutAt[k] = lap; A.cutGo = Math.random() < (A.cutP || 0); }
    if (A.cutGo && ahead <= look) return go(K, Math.min(K.n - 1, Math.max(6, look - ahead)));
  }
  return null;
}
/** 차끼리 부딪힘 (밀어내고 튕김) · 세게 부딪히면 s.fx.bump(a, b, 세기) */
export function collide(s) {
  const cs = s.cars, R2 = RACE.carR * 2;
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d >= R2 || d < 1e-3) continue;
    const nx = dx / d, ny = dy / d, pen = (R2 - d) / 2;
    a.x -= nx * pen; a.y -= ny * pen; b.x += nx * pen; b.y += ny * pen;
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rv < 0) { const im = -rv * 0.6; a.vx -= nx * im; a.vy -= ny * im; b.vx += nx * im; b.vy += ny * im; }
    if (-rv > 60) s.fx?.bump?.(a, b, -rv);
  }
}
/** 지금 순위 (1부터): 먼저 들어온 차 → 많이 달린 차 */
export function placeOf(s, c) { let p = 1; for (const o of s.cars) if (o !== c && ((o.doneT != null && (c.doneT == null || o.doneT < c.doneT)) || (o.doneT == null && c.doneT == null && o.dist > c.dist))) p++; return p; }

/* ---------- 온라인 (서버가 돌린다) ---------- */
const AI_ON = [0.9, 0.92, 0.94, 0.91]; // 온라인 빈자리 AI 빠르기 (보통쯤)
/** 새 온라인 판: n자리 · opt.course('random' 또는 코스 이름) · opt.laps(시험용) · bots[i] 처음부터 AI인 자리 */
export function newOnline(n, opt = {}, bots = []) {
  const course = COURSES.includes(opt.course) ? opt.course : COURSES[Math.floor(Math.random() * COURSES.length)];
  const T = buildTrack(TRACKS[course]), slots = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; } // 출발 자리는 무작위
  const s = { online: true, course, track: T, cars: [], cd: 3.4, clock: 0, first: null, laps: opt.laps > 0 ? opt.laps : RACE.laps, ev: [], over: false, fx: null };
  for (let i = 0; i < n; i++) {
    const c = newCar(T, i, slots[i]);
    c.ai = { lane: ((i % 3) - 1) * T.w * 0.12, err: 0.22, grip: 0.95, wob: 0, cutP: 0.5 };
    c.bot = !!bots[i]; c.auto = c.bot; c.skill = c.bot ? AI_ON[i % 4] : 1; c.in = { steer: 0, brake: false };
    s.cars.push(c);
  }
  return s;
}
/** 앱이 보낸 조작 { s: -1 · 0 · 1 (왼쪽 · 오른쪽), b: 1 (브레이크) } → 무언가 눌렀으면 true (자리 비움 판단) */
export function setInput(c, m) {
  if (!c || !m) return false;
  const st = m.s === 1 ? 1 : m.s === -1 ? -1 : 0, br = m.b === 1;
  c.in = { steer: br && !st ? 0 : st, brake: br };
  return !!(st || br);
}
/** 온라인 한 칸: 사람 자리는 받은 조작 · 빈자리(나감 · 끊김 · 자리 비움)는 AI → 끝났으면 true */
export function stepOnline(s, dt) {
  s.clock += dt;
  for (const c of s.cars) {
    if (c.doneT != null) { coast(s, c, dt); continue; }
    if (c.auto && !c.bot) c.skill = 0.94; // 사람 자리를 AI가 이어 달릴 때
    else if (!c.auto) c.skill = 1;
    drive(s, c, c.auto ? aiInput(s, c) : c.in || { steer: 0, brake: false }, dt);
  }
  collide(s);
  for (const c of s.cars) if (c.doneT == null && Math.floor(c.dist / s.track.L) >= s.laps) { c.doneT = s.clock; if (s.first == null) s.first = s.clock; s.ev.push(['F', c.k, Math.round(c.doneT * 1000)]); }
  const live = s.cars.filter((c) => !c.bot && !c.auto);
  return (live.length > 0 && live.every((c) => c.doneT != null)) || (s.first != null && s.clock - s.first > RACE.wait) || s.clock > RACE.timeout;
}
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
/** 모두에게 보낼 상태: c = [x, y, 향한 쪽, vx, vy, 꺾기, 드리프트, 모은 양, 부스트 남은 시간, 부스트 단계, 브레이크, 달린 거리, 들어온 시간(ms · 안 들어왔으면 -1)] */
export function snapshot(s) {
  return { t: 'ps', tm: r2(s.clock), cd: r1(Math.max(0, s.cd || 0)), c: s.cars.map((c) => [Math.round(c.x), Math.round(c.y), r2(c.a), Math.round(c.vx), Math.round(c.vy), r1(c.steer), c.drift || 0, r1(c.charge), r1(c.boostT), c.boostLv, c.brk ? 1 : 0, Math.round(c.dist), c.doneT == null ? -1 : Math.round(c.doneT * 1000)]) };
}
/** 판 정보 (시작 · 결과): 코스 · 바퀴 수 · 순위 · 들어온 시간 · 지난 바퀴 */
export const view = (s) => ({ course: s.course, laps: s.laps, pl: s.cars.map((c) => placeOf(s, c)), ft: s.cars.map((c) => (c.doneT == null ? -1 : Math.round(c.doneT * 1000))), lap: s.cars.map((c) => Math.max(0, Math.min(s.laps, Math.floor(c.dist / s.track.L)))), snap: snapshot(s) });
/** 1등 자리 번호 */
export const winnerOf = (s) => s.cars.findIndex((c) => placeOf(s, c) === 1);
