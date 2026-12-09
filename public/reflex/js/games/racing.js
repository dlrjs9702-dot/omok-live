// 질주 레이싱 — 위에서 내려다보는 3바퀴 레이스 (한판마당 자체 기획 · 2026-11-07)
// · 차 · 코스 · 이름은 모두 우리 것 (실제 자동차 회사 · 실제 서킷 · 다른 게임의 캐릭터 · 아이템 · 코스를 가져오지 않는다)
// · 화면이 내 차 뒤에서 따라 돌아서 화면 왼쪽 · 오른쪽이 언제나 차의 왼쪽 · 오른쪽 — 왼쪽 · 오른쪽을 누르는 것만으로 운전한다
// · 가속은 저절로 · 양쪽을 함께 누르면 브레이크 · 빠를 때 한쪽을 꾹 누르고 있으면 미끄러지며 도는 드리프트 → 손을 떼면 부스트
// · 코스 밖 잔디는 느리고 더 바깥은 타이어 벽 · 노란 화살표 판을 밟으면 부스트
// · 나 + AI 3대 · 3바퀴 · 기록 = 완주 시간(빠를수록 좋은 기록) · 난이도마다 코스와 AI 빠르기가 다르다
// · 2026-11-08 퀄리티: 코스마다 다른 풍경(공원 · 항구 · 산등성이) · 높이 있는 물건을 기울여 그리는 가짜 입체 · 새 경주차
//   엔진 · 타이어 소리 · 속도계 · 속도선 · 추월 표시 · 골인 깃발 — 그림 · 소리만 바뀌었다 (달리는 규칙 · AI · 기록 기준은 그대로)
import { E } from '../engine.js';
import { clamp } from '../util.js';
/* (게임 아일랜드 1.10.460: 1인칭 없음 -- racing-fp.js 안 가져옴, 지름길 흙길 색만 옮김) */ const DIRT = { park: '#A9875A', harbor: '#9D8A70', ridge: '#A07548', city: '#5E554B', desert: '#B97A4C', snow: '#B5ABA0', beach: '#C2A070', autumn: '#9C6F42' };

import { STEP, RACE, TRACKS, FREE, TIER_NAME, wrapA, buildTrack, nearest, newCar, drive, coast, aiInput, collide, placeOf } from './racing-core.js';
export { RACE, TRACKS, buildTrack, aiInput, nearest } from './racing-core.js'; // 시험 · 홍보 영상이 이 파일에서 꺼내 쓴다

const TAU = Math.PI * 2;
// 차 색: 몸 · 어두운 쪽 · 헬멧
const COLORS = [['#FF5A4E', '#B8201A', '#FFFFFF'], ['#3D8BFF', '#1A4FB0', '#FFD23F'], ['#FFC93D', '#B88600', '#2A2D3A'], ['#3DDC97', '#16915A', '#FFFFFF']];

/* ---------- 풍경 (코스마다 · 2026-11-08) ---------- */
// 공원: 줄무늬 잔디 · 둥근 나무 · 꽃밭 · 연못 / 항구: 바다 위 부두 · 컨테이너 · 배 / 산등성이: 마른 풀 · 소나무 · 바위
// 높이 있는 물건(나무 · 관중석 · 컨테이너 · 출발 문 · 타이어 더미)은 화면 가운데에서 바깥쪽으로 조금 기울여 그려 입체처럼 보이게 한다
const THEME = {
  park: { g: ['#3E984E', '#46A457'], blade: ['#348743', '#4CB05E', '#3A9249', '#5ABA68'], sand: ['#DCC48E', '#B89C66'], stripe: true },
  harbor: { g: ['#9A9EA4', '#8F949A'], blade: ['#80858B', '#B3B7BD', '#8C9096', '#A6AAB0'], sand: ['#CFC7B4', '#A89F8A'], verge: ['#469652', '#54A75F'], sea: true, concrete: true, edge: '#3F454D' },
  ridge: { g: ['#7D9045', '#738641'], blade: ['#66783A', '#9AAC5C', '#71833F', '#A6AE64'], sand: ['#C9935F', '#9E6E44'], patch: true },
  // 2026-11-08 새 코스: 도심(밤) · 사막 · 설원 · 해변
  city: { g: ['#3B404B', '#363B45'], blade: ['#30343D', '#454A55', '#3B404A', '#4C515C'], sand: ['#5C616C', '#4B505A'], verge: ['#2F6B3E', '#377A47'], concrete: true, night: true },
  desert: { g: ['#DCAB6B', '#D3A060'], blade: ['#C79254', '#E6B97E', '#CF9B5C', '#EDC48E'], sand: ['#C7865A', '#A8683F'], patch: true },
  snow: { g: ['#EEF3F8', '#E4EBF3'], blade: ['#D3DDE8', '#FFFFFF', '#DAE3ED', '#C8D4E1'], sand: ['#C3CDD8', '#A9B6C4'] },
  beach: { g: ['#EBD3A0', '#E4CB96'], blade: ['#D9BD86', '#F4E2B8', '#E0C68F', '#F7E7C4'], sand: ['#D8BC84', '#C2A46C'], sea: true, edge: '#CDB27C' },
  // 2026-11-12 가을 단풍: 누렇게 익은 풀밭 · 단풍나무 (나무 v 3 ~ 5)
  autumn: { g: ['#A08A3C', '#A99442'], blade: ['#8C7832', '#C2A957', '#97823A', '#CDB463'], sand: ['#D7B47E', '#B08D5B'], patch: true },
};
const CAMH = 760; // 화면을 내려다보는 눈의 높이 (높이 있는 물건이 기울어지는 정도)
/** 자유 주행 코스 설명 (설명 창) */
const freeNote = (id) => `자유 주행 · ${TIER_NAME[TRACKS[id].tier]} · ${TRACKS[id].desc}${TRACKS[id].cuts?.length ? ' · 지름길 하나' : ''} · 기록 · 랭킹에 남지 않아요 (AI 빠르기는 고른 난이도)`;
// 코스: 위 줄에서 단계(기록 코스 · 쉬움 · 보통 · 어려움 · 전문가)를 고르고, 아래 줄에서 그 단계의 코스를 고른다 (play.js 옵션 groups)
const COURSE_OPT = { id: 'course', ai: true, title: '코스', def: 'lv', items: [['lv', '기록 코스'], ...FREE.map((id) => [id, TRACKS[id].name])],
  groups: [['lv', '기록 코스'], ['t1', TIER_NAME[1]], ['t2', TIER_NAME[2]], ['t3', TIER_NAME[3]], ['t4', TIER_NAME[4]]],
  groupOf: Object.fromEntries(FREE.map((id) => [id, 't' + TRACKS[id].tier])),
  note: { lv: '쉬움은 공원 · 보통은 항구 · 어려움은 산등성이 코스 — 기록 · 랭킹에 남아요', ...Object.fromEntries(FREE.map((id) => [id, freeNote(id)])) } };
/** (x, y)가 흙길 가운데 선에서 r 안인지 */
const nearCut = (T, x, y, r) => (T.cuts || []).some((K) => { for (let q = 0; q < K.n; q += 2) if ((K.x[q] - x) ** 2 + (K.y[q] - y) ** 2 < r * r) return true; return false; });
let EYE = { x: 0, y: 0 };
/** 높이 h인 곳이 화면에 보이는 자리 (화면 가운데에서 멀수록 · 높을수록 바깥으로) */
const up = (x, y, h) => { const f = h / (CAMH - h); return [x + (x - EYE.x) * f, y + (y - EYE.y) * f]; };
const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16), t = f < 0 ? 0 : 255, p = Math.abs(f), ch = (x) => Math.round(x + (t - x) * p); return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`; };
function poly(c, pts) { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }
/** 바닥 무늬 (코스 풍경마다 한 번) */
const PAT = {};
function pats(c, theme) {
  if (PAT[theme]) return PAT[theme];
  const th = THEME[theme] || THEME.park;
  let a = 99;
  const R = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  const mk = (sz, fn) => { const cv = document.createElement('canvas'); cv.width = cv.height = sz; const g = cv.getContext('2d'); fn(g, sz); return c.createPattern(cv, 'repeat'); };
  const lawn = (cols, blades, stripe, patch) => (g, z) => {
    g.fillStyle = cols[0]; g.fillRect(0, 0, z, z);
    if (stripe) { g.fillStyle = cols[1]; g.fillRect(0, 0, z / 2, z); }
    if (patch) for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? 'rgba(150,120,60,.18)' : 'rgba(60,80,30,.16)'; g.beginPath(); g.ellipse(R() * z, R() * z, 20 + R() * 30, 12 + R() * 18, R() * 3, 0, TAU); g.fill(); }
    for (let i = 0; i < 520; i++) { g.fillStyle = blades[i % blades.length]; g.globalAlpha = 0.5; g.fillRect(R() * z, R() * z, 2, 3 + R() * 4); }
    if (patch) for (let i = 0; i < 26; i++) { g.globalAlpha = 0.7; g.fillStyle = R() < 0.5 ? '#8E8676' : '#A39B8A'; g.beginPath(); g.arc(R() * z, R() * z, 1 + R() * 2, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
  };
  const P = {
    ground: th.concrete ? mk(256, (g, z) => {
      g.fillStyle = th.g[0]; g.fillRect(0, 0, z, z);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 3 === 0) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(i * 64, j * 64, 64, 64); }
      g.strokeStyle = 'rgba(60,64,70,.35)'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 4; i++) { g.moveTo(i * 64, 0); g.lineTo(i * 64, z); g.moveTo(0, i * 64); g.lineTo(z, i * 64); } g.stroke();
      for (let i = 0; i < 700; i++) { const v = R() < 0.5 ? 120 : 175; g.fillStyle = `rgba(${v},${v + 3},${v + 8},.4)`; g.fillRect(R() * z, R() * z, 1.5, 1.5); }
      for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(50,50,55,.12)'; g.beginPath(); g.ellipse(R() * z, R() * z, 10 + R() * 18, 6 + R() * 10, R() * 3, 0, TAU); g.fill(); }
    }) : mk(256, lawn(th.g, th.blade, th.stripe, th.patch)),
    sand: mk(128, (g, z) => {
      g.fillStyle = th.sand[0]; g.fillRect(0, 0, z, z);
      for (let i = 0; i < 380; i++) { g.fillStyle = R() < 0.5 ? th.sand[1] : 'rgba(255,255,255,.35)'; g.globalAlpha = 0.6; g.beginPath(); g.arc(R() * z, R() * z, 0.8 + R() * 1.6, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
    }),
    asphalt: mk(128, (g, z) => {
      g.fillStyle = '#55585E'; g.fillRect(0, 0, z, z);
      for (let i = 0; i < 900; i++) { const v = R() < 0.5 ? 66 : 108; g.fillStyle = `rgba(${v},${v + 2},${v + 6},.55)`; g.fillRect(R() * z, R() * z, 1.5, 1.5); }
      for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(30,30,34,.12)'; g.beginPath(); g.ellipse(R() * z, R() * z, 14 + R() * 20, 6 + R() * 10, R() * 3, 0, TAU); g.fill(); }
    }),
  };
  if (th.verge) P.verge = mk(256, lawn(th.verge, ['#3C8A47', '#5AB466', '#418F4C', '#62BC6E'], false, false));
  if (th.sea) P.sea = mk(192, (g, z) => {
    g.fillStyle = '#1E6CA2'; g.fillRect(0, 0, z, z);
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? 'rgba(10,50,90,.25)' : 'rgba(60,140,200,.18)'; g.beginPath(); g.ellipse(R() * z, R() * z, 30 + R() * 40, 16 + R() * 20, R() * 3, 0, TAU); g.fill(); }
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) { const x = R() * z, y = R() * z, w = 6 + R() * 12; g.strokeStyle = R() < 0.25 ? 'rgba(255,255,255,.55)' : 'rgba(120,190,235,.6)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y - 4, x + w, y); g.stroke(); }
  });
  return (PAT[theme] = P);
}
/** 위에서 본 나무 · 소나무 · 덤불 그림 (한 번 그려 두고 붙인다 — 빛은 늘 왼쪽 위에서) */
const SPR = {};
function sprite(key, fn) {
  if (SPR[key]) return SPR[key];
  const S = 168, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'); g.translate(S / 2, S / 2); g.scale(S / 104, S / 104); fn(g);
  return (SPR[key] = cv);
}
function canopy(light, mid, dark, seed) {
  return (g) => {
    let a = seed;
    const R = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    const b = [[0, 0, 30]];
    for (let i = 0; i < 7; i++) { const an = (i / 7) * TAU + R() * 0.4; b.push([Math.cos(an) * 22, Math.sin(an) * 22, 17 + R() * 7]); }
    g.fillStyle = dark; for (const [x, y, r] of b) { g.beginPath(); g.arc(x, y, r + 2.5, 0, TAU); g.fill(); }
    for (const [x, y, r] of b) { const gr = g.createRadialGradient(x - r * 0.45, y - r * 0.45, r * 0.1, x, y, r); gr.addColorStop(0, light); gr.addColorStop(0.65, mid); gr.addColorStop(1, dark); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.14)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-14 + R() * 18, -14 + R() * 18, 3 + R() * 4, 0, TAU); g.fill(); }
  };
}
function star(g, r, n, k = 0.62) { g.beginPath(); for (let i = 0; i < n * 2; i++) { const an = (i / (n * 2)) * TAU, rr = i % 2 ? r * k : r; i ? g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr) : g.moveTo(Math.cos(an) * rr, Math.sin(an) * rr); } g.closePath(); }
const pineLayer = (col, dark) => (g) => { g.fillStyle = dark; star(g, 50, 9); g.fill(); g.fillStyle = col; star(g, 44, 9, 0.66); g.fill(); g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(-10, -10, 16, 0, TAU); g.fill(); };
const pineSnow = (col, dark) => (g) => { g.fillStyle = dark; star(g, 50, 9); g.fill(); g.fillStyle = col; star(g, 44, 9, 0.66); g.fill(); g.fillStyle = '#F4F8FC'; g.rotate(0.17); star(g, 34, 9, 0.5); g.fill(); g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(-8, -8, 12, 0, TAU); g.fill(); };
const palmTop = (g) => {
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; g.save(); g.rotate(a); g.fillStyle = i % 2 ? '#3E9A45' : '#4FB257'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(22, -12, 50, 0); g.quadraticCurveTo(22, 12, 0, 0); g.fill(); g.strokeStyle = 'rgba(20,70,30,.6)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(2, 0); g.lineTo(46, 0); g.stroke(); g.restore(); }
  g.fillStyle = '#6B4A2A'; g.beginPath(); g.arc(0, 0, 7, 0, TAU); g.fill(); g.fillStyle = '#8A5A2A'; for (const [x, y] of [[-4, -3], [3, -4], [0, 4]]) { g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill(); }
};
const umbTop = (a, b) => (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 48, (i / 8) * TAU, ((i + 1) / 8) * TAU); g.closePath(); g.fill(); } g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(-12, -12, 18, 0, TAU); g.fill(); g.fillStyle = '#EEE'; g.beginPath(); g.arc(0, 0, 4, 0, TAU); g.fill(); };
/** 길 가장자리 선 · 타이어 더미 자리 (코스마다 한 번) */
function edges(T) {
  const off = (o) => { const xs = new Float32Array(T.n), ys = new Float32Array(T.n); for (let i = 0; i < T.n; i++) { xs[i] = T.x[i] - T.ty[i] * o; ys[i] = T.y[i] + T.tx[i] * o; } return [xs, ys]; };
  const h = T.w / 2, o = h + RACE.wall + 12, tires = [];
  // 타이어 더미: 30마다 하나 · 급한 코너 안쪽처럼 선이 꼬이는 곳은 건너뛴다 · 다섯 개마다 빨강 · 하양 띠
  for (let i = 0; i < T.n; i += 3) for (const sg of [-1, 1]) { if (1 - sg * T.k[i] * o < 0.35) continue; tires.push([T.x[i] - T.ty[i] * o * sg, T.y[i] + T.tx[i] * o * sg, Math.floor(i / 15) % 2]); }
  const keep = tires.filter(([x, y]) => !nearCut(T, x, y, RACE.cutW / 2 + RACE.cutWall + 14));
  for (const K of T.cuts || []) for (let q = 0; q < K.n; q += 3) for (const sg of [-1, 1]) {
    const o = K.w / 2 + RACE.cutWall + 8, x = K.x[q] - K.ty[q] * o * sg, y = K.y[q] + K.tx[q] * o * sg;
    let bd = Infinity; for (let i = 0; i < T.n; i += 2) bd = Math.min(bd, (T.x[i] - x) ** 2 + (T.y[i] - y) ** 2);
    if (Math.sqrt(bd) > h + RACE.kerbW + 40) keep.push([x, y, Math.floor(q / 5) % 2]);
  }
  return { L: off(-h + 5), R: off(h - 5), tires: keep };
}
/** 화면 근처 코스 점 구간들 [처음, 끝] — 긴 코스 전체를 매 장면 그리지 않게 (끝은 한 바퀴를 넘어갈 수 있다 · 2026-11-08) */
function runsOf(T, cx, cy, m) {
  const out = [];
  let st = -1;
  for (let i = 0; i < T.n; i++) {
    const near = Math.abs(T.x[i] - cx) < m && Math.abs(T.y[i] - cy) < m;
    if (near && st < 0) st = i;
    else if (!near && st >= 0) { out.push([st, i]); st = -1; }
  }
  if (st >= 0) { if (out.length && out[0][0] === 0) out[0] = [st, T.n + out[0][1]]; else out.push([st, T.n]); }
  return out.map(([a, b]) => [a - 1, b + 1]);
}
function vpath(c, xs, ys, runs, n) { c.beginPath(); for (const [a, b] of runs) for (let i = a; i <= b; i++) { const j = ((i % n) + n) % n; if (i === a) c.moveTo(xs[j], ys[j]); else c.lineTo(xs[j], ys[j]); } }
function path(c, xs, ys, close = true) { c.beginPath(); c.moveTo(xs[0], ys[0]); for (let i = 1; i < xs.length; i++) c.lineTo(xs[i], ys[i]); if (close) c.closePath(); }
/** 풍경 물건 자리 (코스에서 떨어진 곳 · 늘 같게) */
function scenery(T) {
  const th = T.theme;
  let a = 1234567 + T.n * 7;
  const R = () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < T.n; i++) { minX = Math.min(minX, T.x[i]); maxX = Math.max(maxX, T.x[i]); minY = Math.min(minY, T.y[i]); maxY = Math.max(maxY, T.y[i]); }
  const nearI = (x, y) => { let bd = Infinity, bi = 0; for (let i = 0; i < T.n; i += 2) { const d = (T.x[i] - x) ** 2 + (T.y[i] - y) ** 2; if (d < bd) { bd = d; bi = i; } } return [nearCut(T, x, y, RACE.cutW / 2 + RACE.cutWall + 60) ? 0 : Math.sqrt(bd), bi]; };
  const half = T.w / 2, far = half + RACE.wall + 42, tall = [], decal = [], boats = [];
  const roomy = (x, y, r, list = tall) => list.every((o) => Math.hypot(o.x - x, o.y - y) > (o.r + r) * 0.8);
  const rnd = (m) => [minX - m + R() * (maxX - minX + m * 2), minY - m + R() * (maxY - minY + m * 2)];
  const land = half + RACE.wall + 150;
  const boatsIn = () => { for (let t = 0; t < 900 && boats.length < 7; t++) { const [x, y] = rnd(700), [d] = nearI(x, y); if (d < land + 170 || d > land + 520 || boats.some((b) => Math.hypot(b.x0 - x, b.y0 - y) < 280)) continue; boats.push({ x0: x, y0: y, a: R() * TAU, len: 46 + R() * 34, col: ['#F2F2F2', '#E8403A', '#FFC93D', '#3D8BFF'][(R() * 4) | 0], ph: R() * TAU, sp: 0.06 + R() * 0.05 }); } };
  const rockAt = (x, y, r, h, o = {}) => { const n = 6 + ((R() * 3) | 0), pts = []; for (let k = 0; k < n; k++) { const an = (k / n) * TAU, rr = r * (0.75 + R() * 0.4); pts.push([Math.cos(an) * rr, Math.sin(an) * rr]); } tall.push({ kind: 'rock', x, y, r, h, pts, light: R() < 0.5, ...o }); };
  if (th === 'city') { // 빌딩 (어두운 벽 · 불 켜진 창문)
    const COLS = ['#3E4558', '#4A4660', '#36434F', '#4F4740', '#3F4A55', '#55493F'];
    for (let t = 0; t < 5000 && tall.length < 120; t++) {
      const [x, y] = rnd(500), [d, i] = nearI(x, y), hw = 24 + R() * 26, hd = 20 + R() * 20, r = Math.hypot(hw, hd);
      if (d < far + r || d > 720 || !roomy(x, y, r * 0.9)) continue;
      const col = COLS[(R() * COLS.length) | 0];
      tall.push({ kind: 'box', bld: true, x, y, r, hw, hd, h: 46 + R() * 64, ang: Math.atan2(T.ty[i], T.tx[i]), roof: shade(col, 0.12), rib: shade(col, -0.15), s1: shade(col, -0.15), s2: shade(col, -0.35), seed: (R() * 997) | 0 });
    }
  } else if (th === 'desert') { // 붉은 바위 언덕 · 선인장 · 돌
    for (let t = 0; t < 2600 && tall.length < 110; t++) {
      const [x, y] = rnd(520), [d] = nearI(x, y), k = R(), mesa = k < 0.22, cactus = !mesa && k < 0.78, r = mesa ? 34 + R() * 34 : cactus ? 10 + R() * 5 : 9 + R() * 10;
      if (d < far + (mesa ? r : 0) || d > 620 || !roomy(x, y, r)) continue;
      if (cactus) tall.push({ kind: 'cactus', x, y, r, h: 32 + R() * 26, arm: R() < 0.75, ang: R() * TAU });
      else rockAt(x, y, r, mesa ? 36 + R() * 38 : 6 + r * 0.6, mesa ? { side: '#A9603E', top: '#D08657', ts: 0.86 } : { side: '#B8865A', top: '#D7A97A' });
    }
  } else if (th === 'snow') { // 눈 덮인 소나무 · 바위 · 눈사람
    for (let t = 0; t < 2600 && tall.length < 150; t++) {
      const [x, y] = rnd(520), [d] = nearI(x, y), k = R(), r = k < 0.12 ? 12 + R() * 14 : k < 0.2 ? 11 : 20 + R() * 16;
      if (d < far || d > 580 || !roomy(x, y, r)) continue;
      if (k < 0.12) rockAt(x, y, r, 8 + r * 0.6, { side: '#7E8794', top: '#F2F6FA' });
      else if (k < 0.2) { if (d < 420) tall.push({ kind: 'snowman', x, y, r: 12, h: 36, hat: ['#2A2D3A', '#C0392B', '#2E6FC8'][(R() * 3) | 0] }); }
      else tall.push({ kind: 'pine', x, y, r, h: 44 + R() * 34, v: 2 });
    }
  } else if (th === 'beach') { // 모래사장 위 야자수 · 파라솔 · 바다 위 배
    for (let t = 0; t < 2600 && tall.length < 60; t++) {
      const [x, y] = rnd(400), [d] = nearI(x, y), umb = R() < 0.4, r = umb ? 16 : 26 + R() * 10;
      if (d < far || d > land - 24 || !roomy(x, y, r)) continue;
      if (umb) tall.push({ kind: 'umbrella', x, y, r, h: 18, v: (R() * 3) | 0 });
      else tall.push({ kind: 'palm', x, y, r, h: 50 + R() * 26, lx: (R() - 0.5) * 30, ly: (R() - 0.5) * 30 });
    }
    boatsIn();
  } else if (th === 'harbor') {
    const CONT = ['#C8402E', '#2E6FC8', '#E0A21F', '#3A9A5B', '#8A4FC8', '#E06A2E', '#7A8088'];
    for (let t = 0; t < 3000 && tall.length < 80; t++) {
      const [x, y] = rnd(400), [d, i] = nearI(x, y);
      if (d < far + 26 || d > land - 34 || !roomy(x, y, 36)) continue;
      const col = CONT[(R() * CONT.length) | 0], h = R() < 0.3 ? 46 : 23;
      tall.push({ kind: 'box', x, y, r: 36, hw: 32, hd: 13, h, ang: Math.atan2(T.ty[i], T.tx[i]) + (R() < 0.2 ? Math.PI / 2 : 0), roof: shade(col, 0.06), rib: shade(col, -0.2), s1: shade(col, -0.25), s2: shade(col, -0.45) });
    }
    boatsIn();
  } else if (th === 'ridge') {
    for (let t = 0; t < 2600 && tall.length < 170; t++) {
      const [x, y] = rnd(520), [d] = nearI(x, y);
      if (d < far || d > 580) continue;
      const rock = R() < 0.2, r = rock ? 12 + R() * 16 : 20 + R() * 16;
      if (!roomy(x, y, r)) continue;
      if (rock) rockAt(x, y, r, 8 + r * 0.6);
      else tall.push({ kind: 'pine', x, y, r, h: 44 + R() * 34, v: (R() * 2) | 0 });
    }
  } else {
    for (let t = 0; t < 2600 && tall.length < 130; t++) {
      const [x, y] = rnd(520), [d] = nearI(x, y);
      if (d < far || d > 560) continue;
      const bush = R() < 0.22, r = bush ? 13 + R() * 8 : 22 + R() * 16;
      if (!roomy(x, y, r)) continue;
      tall.push({ kind: bush ? 'bush' : 'tree', x, y, r, h: bush ? 9 : 40 + R() * 26, v: ((R() * 3) | 0) + (th === 'autumn' ? 3 : 0) });
    }
    // 연못 (안쪽 넓은 빈터) · 꽃밭
    for (let t = 0; t < 1400 && decal.filter((q) => q.kind === 'pond').length < 2; t++) {
      const [x, y] = rnd(0), [d] = nearI(x, y);
      if (d < 330) continue;
      const rx = Math.min(170, d - 210), ry = rx * (0.55 + R() * 0.25);
      if (rx < 90 || decal.some((q) => Math.hypot(q.x - x, q.y - y) < q.rx + rx + 60)) continue;
      const lily = []; for (let k = 0; k < 5; k++) { const an = R() * TAU, dd = R() * 0.7; lily.push([Math.cos(an) * rx * dd, Math.sin(an) * ry * dd, 5 + R() * 4]); }
      decal.push({ kind: 'pond', x, y, rx, ry, rot: R() * 3, lily });
      for (let i = tall.length - 1; i >= 0; i--) { const o = tall[i]; if (((o.x - x) / (rx + 30)) ** 2 + ((o.y - y) / (ry + 30)) ** 2 < 1.3) tall.splice(i, 1); }
    }
    for (let t = 0; t < 1200 && decal.length < 16; t++) {
      const [x, y] = rnd(300), [d] = nearI(x, y);
      if (d < far || d > 420 || !roomy(x, y, 26) || decal.some((q) => Math.hypot(q.x - x, q.y - y) < (q.rx || 26) + 30)) continue;
      const dots = []; for (let k = 0; k < 14; k++) { const an = R() * TAU, dd = Math.sqrt(R()) * 18; dots.push([Math.cos(an) * dd, Math.sin(an) * dd, ['#FF6F9A', '#FFE27A', '#FFFFFF', '#B57BFF', '#FF8A3D'][(R() * 5) | 0]]); }
      decal.push({ kind: 'bed', x, y, r: 24, dots });
    }
  }
  // 관중석: 출발선 옆 (다른 구간이 없는 쪽 · 세 층)
  let stand = null;
  for (const sg of [-1, 1]) {
    const i0 = 8, len = 28, o0 = half + RACE.wall + 34, dep = 72;
    let ok = true;
    for (let q = -len / 2; q <= len / 2 && ok; q += 2) { const i = (i0 + q + T.n) % T.n; for (const o of [o0, o0 + dep]) { const x = T.x[i] - T.ty[i] * o * sg, y = T.y[i] + T.tx[i] * o * sg; if (nearI(x, y)[0] < o - 16) ok = false; } }
    if (!ok) continue;
    const at = (q, o) => { const i = (i0 + q + T.n) % T.n; return [T.x[i] - T.ty[i] * o * sg, T.y[i] + T.tx[i] * o * sg]; };
    const tiers = [2, 1, 0].map((j) => {
      const oi = o0 + (j * dep) / 3, oo = o0 + ((j + 1) * dep) / 3, h = 9 + j * 10, pts = [];
      for (let q = -len / 2; q <= len / 2; q += 2) pts.push(at(q, oi));
      for (let q = len / 2; q >= -len / 2; q -= 2) pts.push(at(q, oo));
      const crowd = [];
      for (let q = -len / 2 + 0.6; q < len / 2; q += 0.85) for (const f of [0.3, 0.72]) { const [x, y] = at(q, oi + (oo - oi) * f); crowd.push([x, y, (R() * 6) | 0, R() * TAU]); }
      return { h, pts, crowd, seat: ['#3D8BFF', '#FF5A4E', '#FFC93D'][j] };
    });
    const [cx, cy] = at(0, o0 + dep / 2);
    stand = { tiers, x: cx, y: cy, r: 160 };
    for (let q = tall.length - 1; q >= 0; q--) { const o = tall[q]; if (tiers.some((tt) => tt.pts.some(([x, y]) => Math.hypot(o.x - x, o.y - y) < o.r + 30))) tall.splice(q, 1); }
    break;
  }
  const [p0, p1] = [-1, 1].map((sg) => { const o = half + RACE.wall + 26; return [T.x[0] - T.ty[0] * o * sg, T.y[0] + T.tx[0] * o * sg]; });
  return { tall, decal, boats, stand, gantry: { p0, p1, nx: T.tx[0], ny: T.ty[0] }, box: [minX, minY, maxX, maxY] };
}
const CROWD = ['#FF6B6B', '#FFD23F', '#4FC3FF', '#FFFFFF', '#7DFFB0', '#FF9ECF'];

/* ---------- 게임 ---------- */
const net = () => (E.online?.kind === 'party' ? E.online : null);
const NOIN = { steer: 0, brake: true };
let s;
export default {
  id: 'racing', name: '질주 레이싱', cat: 'action',
  color: '#FF5A4E', c2: '#FFC93D', c3: '#2A2D3A',
  tagline: '드리프트로 부스트를 모아 AI 차들을 제치고 1등으로 들어오세요',
  howto: [['drag', '화면 왼쪽 · 오른쪽을 누르면 그쪽으로 꺾어요 · 가속은 저절로 · 양쪽을 함께 누르면 브레이크 (PC: ← → · ↓)'], ['bolt', '빠를 때 한쪽을 꾹 누르고 있으면 드리프트 · 손을 떼면 부스트 (오래 미끄러질수록 세져요)'], ['flag', '3바퀴를 가장 빨리 · 잔디는 느리고 노란 화살표 판은 부스트']],
  bg: '#2E7D3E',
  levels: true, levelLegacy: 'normal', hudLabel: '기록', /* (게임 아일랜드 1.10.460: a time, not 「점수」 -- 총괄 photo review) */
  /* (게임 아일랜드 1.10.460: 혼자만 -- 온라인 2~4명은 H4) */
  /* (게임 아일랜드 1.10.460: 위에서 보기 · 기록 코스만 -- 1인칭 · 자유 코스 없음) */
  levelNote: '쉬움: 넓은 공원 코스 · 느긋한 AI · 어려움: 좁은 산길 코스 · 빠른 AI — 난이도마다 코스와 기록 · 랭킹이 따로예요',
  get _s() { return s; }, // 자동 시험용
  /** 방 화면의 코스 이름 */
  courseName(id) { return id === 'random' ? '무작위' : TRACKS[id]?.name || id; },
  /** 방 화면의 코스 묶음: 단계(1~4) · 기록 코스와 무작위는 0 */
  courseTier(id) { return TRACKS[id]?.tier || 0; },

  /** 한 판의 공통 상태 */
  base(T) { return { track: T, edge: null, scene: null, cars: [], cd: 3.4, time: 0, clock: 0, done: false, endT: 0, place: 0, ptr: new Map(), cam: null, skid: [], parts: [], popT: 0, bumpT: 0, lastLap: 0, best: null, msg: null, sub: null, pop: null, lastPlace: 0, conf: [], eng: null, fx: null, laps: RACE.laps, free: false, net: false }; },
  init() {
    s?.eng?.stop?.(); // 다시 하기: 지난 판 엔진 소리 정리
    const o = net();
    if (o) return this.netInit(o);
    const L = RACE.lv[E.level] || RACE.lv.normal, pick = E.opts?.course, free = FREE.includes(pick), T = buildTrack(TRACKS[free ? pick : L.track]);
    s = this.base(T); s.L = L; s.free = free;
    s.tip = E.best == null; // 처음 하는 사람: 출발 신호부터 처음 누를 때까지 누를 곳을 크게 (tapZones)
    for (let i = 0; i < 4; i++) {
      const c = newCar(T, i, i === 0 ? 3 : i - 1);
      if (i) { c.skill = L.ai[i - 1]; c.ai = { lane: (i - 2) * T.w * 0.12, err: L.err, grip: L.grip, wob: 0, base: L.ai[i - 1], cutP: L.cut || 0 }; }
      s.cars.push(c);
    }
    this.ready();
  },
  ready() {
    s.me ??= s.cars[0];
    s.cam = { x: s.me.x, y: s.me.y, a: s.me.a, z: E.W / 470, kick: 0 };
    s.fx = this.fxs();
  },
  layout() {},
  /** 소리 · 진동 · 효과 (내 차 일만 소리) */
  fxs() {
    return {
      boost: (c, lv) => { this.puff(c, lv === 2 ? '#FF4D4D' : '#FFD23F', 14); if (c === s.me) { E.sfx.point?.(); E.sfx.whoosh?.(lv); E.haptic('medium'); s.cam.kick = lv === 2 ? 1 : 0.6; s.msg = { t: lv === 2 ? '부스트!!' : '부스트!', at: s.time }; } },
      cut: (c) => { if (c === s.me) { E.sfx.whoosh?.(1); E.haptic('light'); s.msg = { t: '지름길!', at: s.time }; } },
      pad: (c) => { if (c === s.me) { E.sfx.graze?.(); E.sfx.whoosh?.(1); E.haptic('light'); s.cam.kick = Math.max(s.cam.kick, 0.5); } },
      wall: (c, v, nx, ny) => {
        const x = c.x + nx * 14, y = c.y + ny * 14;
        for (let i = 0; i < 10; i++) { const an = Math.atan2(-ny, -nx) + (Math.random() - 0.5) * 2.4, sp = 120 + Math.random() * 260; s.parts.push({ x, y, vx: Math.cos(an) * sp + c.vx * 0.4, vy: Math.sin(an) * sp + c.vy * 0.4, life: 0, max: 0.3 + Math.random() * 0.2, kind: 'spark', r: 2 }); }
        for (let i = 0; i < 3; i++) s.parts.push({ x, y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, life: 0, max: 0.8, kind: 'smoke', r: 7 });
        if (c === s.me) { E.sfx.thud?.(Math.min(1, v / 300)); E.haptic(v > 220 ? 'medium' : 'light'); E.shake(Math.min(6, v / 70)); }
      },
      bump: (a, b, v) => {
        if ((a !== s.me && b !== s.me) || s.bumpT > 0) return;
        E.sfx.thud?.(Math.min(1, v / 300)); E.haptic('light'); E.shake(2); s.bumpT = 0.3;
        for (let q = 0; q < 8; q++) s.parts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.5) * 300, life: 0, max: 0.3, kind: 'spark', r: 2 });
      },
    };
  },
  puff(c, col, n) { for (let i = 0; i < n; i++) s.parts.push({ x: c.x - Math.cos(c.a) * 24, y: c.y - Math.sin(c.a) * 24, vx: -Math.cos(c.a) * 140 + (Math.random() - 0.5) * 150, vy: -Math.sin(c.a) * 140 + (Math.random() - 0.5) * 150, life: 0, max: 0.45, kind: 'flame', col, r: 3 + Math.random() * 3.5 }); },

  /* ---------- 입력: 화면 왼쪽 · 오른쪽 ---------- */
  down(x, y, id) { s.ptr.set(id, x < E.W / 2 ? -1 : 1); s.touched = true; E.acted?.(); },
  move() {},
  up(x, y, id) { s.ptr.delete(id); },
  cancel(id) { if (id == null) s.ptr.clear(); else s.ptr.delete(id); },
  input() {
    const K = E.keys || {};
    let l = K.ArrowLeft || K.a || K.A, r = K.ArrowRight || K.d || K.D, b = K.ArrowDown || K.s || K.S;
    for (const v of s.ptr.values()) { if (v < 0) l = true; else r = true; }
    if (l && r) b = true;
    return { steer: b && l && r ? 0 : (r ? 1 : 0) - (l ? 1 : 0), brake: !!b };
  },

  /* ---------- 진행 ---------- */
  /* (465 Codex 452~460 #15: the race on the real time -- a slow frame (15 FPS) was cut to 1/30 s and the record clock ran at half speed;
     now the time since the last frame (a pause or a hidden tab: the engine's own step) is run in steps of 1/30 s at most) */
  resume() { s.lastNow = null; }, /* (485 Codex B9: a pause's time is no driving -- the first frame after it is the engine's step) */
  update(dt) {
    const now = performance.now(); const gap = s.lastNow == null ? dt : (now - s.lastNow) / 1000; s.lastNow = now;
    let left = gap > 0 && gap <= 1 ? gap : dt; /* (475 Codex 461-470 b-8: a slow phone's 0.3 s frames are real time too -- only a pause or a hidden tab, seconds long, the engine's step) */
    while (left > 1e-6) { const d = Math.min(left, 1 / 30); this.step(d); left -= d; }
  },
  step(dt) {
    if (s.net) return this.netUpdate(dt);
    this.effects(dt);
    if (s.cd > 0) return this.countdown(dt, s.cd - dt);
    s.clock += dt; if (!s.done) s.time += dt;
    const me = s.me;
    for (const c of s.cars) {
      if (c.doneT != null && c !== me) { coast(s, c, dt); continue; }
      let inp;
      if (c === me) inp = s.done ? NOIN : this.input();
      else {
        // 고무줄: 나보다 너무 앞서면 조금 늦추고 많이 뒤처지면 조금 빠르게 (어려움은 약하게)
        const gap = c.dist - me.dist, band = E.level === 'hard' ? 0.02 : 0.04;
        c.skill = c.ai.base * (gap > 350 ? 1 - band : gap < -450 ? 1 + band : 1);
        inp = aiInput(s, c);
      }
      drive(s, c, inp, dt);
      if (c === me && !s.done && inp.steer) E.acted?.();
    }
    collide(s);
    for (const c of s.cars) if (c !== me && c.doneT == null && Math.floor(c.dist / s.track.L) >= s.laps) c.doneT = s.clock;
    this.myLaps();
    if (!s.done && s.time > RACE.timeout) { s.done = true; E.end(null, { score: null, delay: 0.6, title: '시간이 다 됐어요', stats: [['지난 바퀴', `${Math.max(0, Math.floor(me.dist / s.track.L))}/${s.laps}`]] }); }
    if (s.done && s.endT > 0) { s.endT -= dt; if (s.endT <= 0) this.report(); }
    this.camera(dt, false);
    this.sound();
    this.hud();
  },
  /** 출발 신호 (빨강 셋 → 초록) */
  countdown(dt, next) {
    const before = Math.ceil(s.cd);
    s.cd = next;
    if (Math.ceil(s.cd) !== before && s.cd > 0 && before <= 3) E.sfx.light?.(false);
    if (s.cd <= 0 && before > 0) { E.sfx.light?.(true); E.haptic('light'); }
    this.camera(dt, true);
    this.sound();
    this.hud();
  },
  /** 내 바퀴 · 골인 · 순위 바뀜 (혼자 · 온라인 같이) */
  myLaps() {
    const me = s.me, lap = Math.floor(me.dist / s.track.L);
    // 온라인은 서버가 골인을 알려 준 뒤에만 (앱 예측이 먼저 넘어도 서버의 차는 아직 결승선 앞일 수 있다 — 여기서 브레이크를 걸면 서버에서 결승선 앞에 멈췄다)
    if (!s.done && (s.net ? me.doneT != null : lap >= s.laps)) { me.doneT ??= s.time; this.finish(); }
    else if (!s.done && lap > s.lastLap && lap < s.laps) {
      const lt = s.time - me.lapAt; me.laps.push(lt); me.lapAt = s.time; s.lastLap = lap;
      const isBest = s.best != null && lt < s.best;
      s.best = s.best == null ? lt : Math.min(s.best, lt);
      E.sfx.score?.(); s.msg = { t: lap === s.laps - 1 ? '마지막 바퀴!' : `${lap + 1}바퀴째`, at: s.time };
      s.sub = { t: isBest ? `가장 빠른 바퀴! ${lt.toFixed(2)}초` : `지난 바퀴 ${lt.toFixed(2)}초`, at: s.time, best: isBest };
      if (lap === s.laps - 1) { E.flash('#FFE27A', 0.18); E.haptic('medium'); }
    }
    // 순위가 바뀌면 순위 옆에 ▲ ▼ (추월하면 소리)
    if (!s.done) {
      const p = this.placeOf(me);
      if (s.lastPlace && p !== s.lastPlace && s.time > 1.5 && s.time - (s.pop?.at ?? -9) > 0.5) {
        s.pop = { t: p < s.lastPlace ? `▲ ${p}등` : `▼ ${p}등`, col: p < s.lastPlace ? '#7DFFB0' : '#FF8A8A', at: s.time };
        if (p < s.lastPlace) { E.sfx.rotate?.(); E.haptic('light'); }
      }
      s.lastPlace = p;
    }
  },
  /** 엔진 소리: 빠르기를 기어 다섯 단으로 나눠 단마다 소리가 올라갔다 내려간다 · 드리프트는 타이어 끌리는 소리 */
  sound() {
    s.eng ??= E.sfx.engine?.() || { set() {}, stop() {} };
    const me = s.me, v = Math.hypot(me.vx, me.vy) / RACE.vmax;
    let gear = 0, rpm;
    if (s.cd > 0) rpm = 0.12 + (s.cd < 2.6 ? 0.28 * Math.max(0, Math.sin((3.4 - s.cd) * 7)) : 0);
    else {
      const G = [0, 0.2, 0.42, 0.66, 0.9, 1.35];
      while (gear < 4 && v > G[gear + 1]) gear++;
      rpm = clamp((v - G[gear]) / (G[gear + 1] - G[gear]), 0, 1) * 0.85 + 0.12;
    }
    const screech = s.cd > 0 ? 0 : me.drift ? 0.9 : me.surf !== 'grass' && Math.abs(me.slide || 0) > 120 && v > 0.3 ? 0.45 : 0;
    s.eng.set({ rpm, gear, load: s.done ? 0.15 : me.brk ? 0.3 : 1, screech, boost: me.boostT > 0 ? 1 : 0 });
  },
  /** 지금 순위 (1부터) */
  placeOf(c) { return placeOf(s, c); },
  finish() {
    s.done = true; s.place = this.placeOf(s.me); s.endT = 1.6;
    const lt = s.time - s.me.lapAt; s.me.laps.push(lt); s.best = s.best == null ? lt : Math.min(s.best, lt);
    s.place === 1 ? (E.sfx.win?.(), E.haptic('success')) : E.sfx.clear?.();
    s.msg = { t: s.place === 1 ? '1등으로 골인!' : `${s.place}등으로 골인`, at: s.time };
    s.sub = null;
    // 꽃가루 (1등이면 많이)
    const n = s.place === 1 ? 90 : 30, cols = ['#FF5A4E', '#FFD23F', '#3D8BFF', '#3DDC97', '#FFFFFF', '#FF9ECF'];
    for (let i = 0; i < n; i++) s.conf.push({ x: Math.random() * E.W, y: E.top - Math.random() * E.H * 0.5, vx: (Math.random() - 0.5) * 80, vy: 120 + Math.random() * 160, r: Math.random() * TAU, vr: (Math.random() - 0.5) * 10, w: 5 + Math.random() * 5, h: 3 + Math.random() * 4, col: cols[i % cols.length] });
  },
  report() {
    if (s.net) return; // 온라인: 서버가 알려 준 결과로 끝낸다 (netFinish)
    const ms = Math.round(s.time * 1000), f = (t) => t.toFixed(2) + '초';
    const stats = [['완주 시간', f(s.time)], ['순위', `${s.place}등 / 4대`], ['가장 빠른 바퀴', f(s.best ?? s.time)], ['코스', s.track.name]];
    if (s.free) return E.end(null, { score: null, delay: 0.2, title: s.place === 1 ? '자유 주행 1등이에요' : `자유 주행 ${s.place}등이에요`, stats: [...stats, ['기록', '자유 주행은 기록 · 랭킹에 남지 않아요']] });
    E.end(s.place === 1 ? 'win' : null, { score: ms, delay: 0.2, title: s.place === 1 ? '1등! 우승이에요' : `${s.place}등으로 완주했어요`, stats });
  },

  /* ---------- 온라인 (서버가 판을 돌린다 · 내 차는 바로 움직여 보이고 서버 위치로 조금씩 맞춘다 · 다른 차는 받은 상태를 지연만큼 앞으로) ---------- */
  netInit(o) {
    const st = o.st, T = buildTrack(TRACKS[st.course] || TRACKS.park), sn = st.snap;
    s = this.base(T);
    Object.assign(s, { net: true, laps: st.laps || RACE.laps, course: st.course, hist: [], last: null, sentKey: '', sentAt: 0, over: false, cd: sn.cd ?? 3 });
    sn.c.forEach((e, i) => { const c = newCar(T, i, 0); this.netPut(c, e, true); c.nick = o.players[i] && !o.players[i].bot ? o.players[i].nick : ''; s.cars.push(c); });
    s.me = s.cars[o.you];
    this.ready();
  },
  /** 받은 상태 하나를 차에 (처음이면 코스 위 자리를 처음부터 찾는다) */
  netPut(c, e, first) {
    c.x = e[0]; c.y = e[1]; c.a = e[2]; c.vx = e[3]; c.vy = e[4]; c.steer = e[5]; c.drift = e[6] || false; c.charge = e[7]; c.boostT = e[8]; c.boostLv = e[9]; c.brk = !!e[10];
    if (e[12] >= 0) c.doneT = e[12] / 1000;
    const T = s.track;
    if (first) { let bi = 0, bd = Infinity; for (let i = 0; i < T.n; i++) { const d = (T.x[i] - c.x) ** 2 + (T.y[i] - c.y) ** 2; if (d < bd) { bd = d; bi = i; } } c.idx = bi; }
    else c.idx = nearest(T, c.x, c.y, c.idx, 40);
    const i = c.idx, rx = c.x - T.x[i], ry = c.y - T.y[i], d = -rx * T.ty[i] + ry * T.tx[i], out = Math.abs(d) - T.w / 2;
    c.prog = i * STEP + rx * T.tx[i] + ry * T.ty[i]; c.dist = e[11];
    c.surf = out < 0 ? 'road' : out < RACE.kerbW ? 'kerb' : 'grass';
    const sp = Math.hypot(c.vx, c.vy);
    c.slide = sp > 1 ? sp * Math.sin(wrapA(c.a - Math.atan2(c.vy, c.vx))) : 0;
  },
  netUpdate(dt) {
    const o = net();
    if (!o) return;
    for (const ev of o.take()) if (ev.type === 'load') return this.netInit(o);
    o.rtEv.splice(0);
    if (o.result) return this.netFinish(o.result);
    this.effects(dt);
    const now = performance.now(), last = o.snaps[o.snaps.length - 1], me = s.me;
    if (last && last !== s.last) { s.last = last; this.netApply(last, now, o); }
    // 다른 차: 마지막 상태 + 그 뒤 지난 시간(왕복의 절반 포함)만큼 앞으로 → 부드럽게 따라감
    if (last) {
      const age = Math.min(0.25, (now - last.at + (o.rtt ?? 80) / 2) / 1000);
      last.c.forEach((e, i) => {
        const c = s.cars[i];
        if (!c || c === me) return;
        const moving = e[12] < 0, tx = e[0] + (moving ? e[3] * age : 0), ty = e[1] + (moving ? e[4] * age : 0), k = Math.hypot(tx - c.x, ty - c.y) > 120 ? 1 : Math.min(1, dt * 14);
        const px = c.x + (tx - c.x) * k, py = c.y + (ty - c.y) * k, pa = c.a + wrapA(e[2] - c.a) * k;
        this.netPut(c, e, false);
        c.x = px; c.y = py; c.a = pa; c.idx = nearest(s.track, c.x, c.y, c.idx, 40);
      });
    }
    // 출발 신호 (서버 시계)
    if (last && (last.cd > 0 || s.cd > 0)) {
      const cd = Math.max(0, last.cd - (now - last.at) / 1000);
      this.countdown(dt, cd);
      if (cd > 0) return;
    }
    s.clock += dt;
    if (last && !s.done) s.time = Math.max(s.time, last.tm + (now - last.at) / 1000);
    // 내 차: 바로 움직이고 조작을 서버에 보낸다 (바뀌면 곧바로 · 그대로면 0.5초마다)
    const inp = s.done ? NOIN : this.input();
    drive(s, me, inp, dt);
    this.bumpMe();
    s.hist.push({ at: now, x: me.x, y: me.y });
    while (s.hist.length && now - s.hist[0].at > 1500) s.hist.shift();
    const m = { s: inp.steer, b: inp.brake ? 1 : 0 }, key = `${m.s},${m.b}`;
    if (key !== s.sentKey || now - s.sentAt >= 500) { s.sentKey = key; s.sentAt = now; o.input(m); }
    if (inp.steer && !s.done) E.acted?.();
    this.myLaps();
    this.camera(dt, false);
    this.sound();
    this.hud();
  },
  /** 새 상태를 받았을 때: 내 위치를 서버 쪽으로 조금씩 (서버 위치는 왕복 지연만큼 전의 내 위치와 비교) */
  netApply(p, now, o) {
    const me = s.me, e = p.c[me.k];
    if (!e) return;
    if (e[12] >= 0) me.doneT = e[12] / 1000;
    if (p.cd > 0) { this.netPut(me, e, false); s.hist = []; return; } // 출발 전: 서버 자리 그대로
    const t = now - (o.rtt ?? 80);
    let h = null;
    for (const x of s.hist) { if (x.at > t) break; h = x; }
    const px = h ? h.x : me.x, py = h ? h.y : me.y, ex = e[0] - px, ey = e[1] - py, d = Math.hypot(ex, ey);
    if (d > 90) { const dist = me.dist; this.netPut(me, e, false); me.dist = Math.max(dist, e[11]); s.hist = []; } // 크게 어긋남 (부딪힘 · 오래 끊김) → 서버 자리로
    else if (d > 2) {
      const cx = ex * 0.18, cy = ey * 0.18;
      me.x += cx; me.y += cy;
      for (const x of s.hist) { x.x += cx; x.y += cy; }
      me.vx += (e[3] - me.vx) * 0.08; me.vy += (e[4] - me.vy) * 0.08; me.a += wrapA(e[2] - me.a) * 0.08;
    }
  },
  /** 내 차가 다른 차와 겹치면 나만 밀어낸다 (진짜 부딪힘은 서버가 정하고 위치를 맞춰 준다) */
  bumpMe() {
    const me = s.me, R2 = RACE.carR * 2;
    for (const c of s.cars) {
      if (c === me) continue;
      const dx = me.x - c.x, dy = me.y - c.y, d = Math.hypot(dx, dy);
      if (d >= R2 || d < 1e-3) continue;
      const nx = dx / d, ny = dy / d, rv = (me.vx - c.vx) * nx + (me.vy - c.vy) * ny;
      me.x += nx * (R2 - d) * 0.5; me.y += ny * (R2 - d) * 0.5;
      if (rv < 0) { me.vx -= nx * rv * 0.6; me.vy -= ny * rv * 0.6; if (-rv > 60) s.fx.bump(me, c, -rv); }
    }
  },
  netFinish(r) {
    if (s.over) return;
    s.over = true;
    const o = net(), st = r.st || o.st;
    if (r.winner == null || !st?.pl) { E.end('loss', { delay: 0.6, net: true, title: '판이 끝났어요', stats: [] }); return; }
    const pl = st.pl[o.you], ft = st.ft[o.you], out = pl === 1 ? 'win' : 'loss';
    if (!s.done) { if (pl === 1) E.sfx.win?.(); else E.sfx.clear?.(); }
    E.end(out, { delay: s.done ? 0.6 : 1.2, net: true, title: pl === 1 ? '1등! 우승이에요' : ft >= 0 ? `${pl}등으로 완주했어요` : `${pl}등 · 다 돌기 전에 끝났어요`, stats: [['순위', `${pl}등 / ${st.pl.length}대`], ['완주 시간', ft >= 0 ? (ft / 1000).toFixed(2) + '초' : '-'], ['코스', s.track.name]] });
  },
  /** 온라인 결과 화면의 한 줄 (play.js showPartyResult) */
  partyScore(st, i) { return 10 - (st.pl?.[i] ?? 9); },
  partyLine(st, i) { return st.ft?.[i] >= 0 ? `${st.pl[i]}등 · ${(st.ft[i] / 1000).toFixed(2)}초` : `${st.pl?.[i] ?? '-'}등 · ${st.lap?.[i] ?? 0}/${st.laps}바퀴`; },
  /** 바퀴 자국 · 연기 · 흙 · 불꽃 · 바퀴 무늬 · 꽃가루 */
  effects(dt) {
    s.bumpT -= dt;
    for (const p of s.parts) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    s.parts = s.parts.filter((p) => p.life < p.max);
    for (const q of s.conf) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx += Math.sin(q.r * 2) * 30 * dt; q.r += q.vr * dt; }
    s.conf = s.conf.filter((q) => q.y < E.H + 20);
    s.cam.kick = Math.max(0, s.cam.kick - dt * 1.8);
    if (s.cd > 0) return;
    for (const c of s.cars) {
      const sl = Math.abs(c.slide || 0), sp = Math.hypot(c.vx, c.vy);
      c.roll = (c.roll + sp * dt * 0.5) % 1000;
      const rear = [[-15, -12], [-15, 12]].map(([ox, oy]) => [c.x + Math.cos(c.a) * ox - Math.sin(c.a) * oy, c.y + Math.sin(c.a) * ox + Math.cos(c.a) * oy]);
      if ((c.drift || sl > 90) && c.surf !== 'grass' && sp > 120) {
        rear.forEach(([x, y], w) => { const last = c['sk' + w]; if (last) s.skid.push([last[0], last[1], x, y]); c['sk' + w] = [x, y]; });
        if (s.skid.length > 900) s.skid.splice(0, s.skid.length - 900);
        if (Math.random() < 0.65) { const [x, y] = rear[Math.random() < 0.5 ? 0 : 1]; s.parts.push({ x, y, vx: (Math.random() - 0.5) * 40 - c.vx * 0.08, vy: (Math.random() - 0.5) * 40 - c.vy * 0.08, life: 0, max: 0.8, kind: 'smoke', r: 6 }); }
      } else { c.sk0 = null; c.sk1 = null; }
      if (c.surf === 'grass' && sp > 150 && Math.random() < 0.5) { const [x, y] = rear[Math.random() < 0.5 ? 0 : 1]; s.parts.push({ x, y, vx: -c.vx * 0.2 + (Math.random() - 0.5) * 70, vy: -c.vy * 0.2 + (Math.random() - 0.5) * 70, life: 0, max: 0.55, kind: 'dirt', r: 2.5 + Math.random() * 2 }); }
      if (c.boostT > 0 && Math.random() < 0.85) this.puff(c, c.boostLv === 2 ? '#FF4D4D' : '#FFD23F', 1);
    }
  },
  camera(dt, still) {
    const me = s.me, cam = s.cam, sp = Math.hypot(me.vx, me.vy);
    const k = still ? 1 : Math.min(1, dt * 7), ka = still ? 1 : Math.min(1, dt * 4.5);
    cam.x += (me.x + me.vx * 0.18 - cam.x) * k; cam.y += (me.y + me.vy * 0.18 - cam.y) * k;
    cam.a += wrapA(me.a - cam.a) * ka;
    cam.z += ((E.W / 470) * (1 - 0.12 * Math.min(1, sp / RACE.vmax) - 0.07 * cam.kick) - cam.z) * Math.min(1, dt * 3);
  },
  hud() {
    const me = s.me, lap = clamp(Math.floor(me.dist / s.track.L) + 1, 1, s.laps), o = s.net ? net() : null;
    E.hud({ center: `${s.time.toFixed(1)}초`, right: o?.rtt != null ? `${lap}/${s.laps}바퀴 · ${Math.round(o.rtt)}ms` : `${lap}/${s.laps}바퀴` });
  },

  /* ---------- 그리기 ---------- */
  draw(c) {
    if (false) { drawFP(c, s, { RACE, COLORS, CROWD, edges, scenery, placeOf: (car) => this.placeOf(car) }); this.overlay(c, true); return; }
    const T = s.track, TH = THEME[T.theme] || THEME.park, P = pats(c, T.theme), cam = s.cam, me = s.me, z = cam.z, cx = E.W / 2, cy = E.top + (E.bottom - E.top) * 0.7;
    s.edge ??= edges(T); s.scene ??= scenery(T);
    const SC = s.scene, rot = cam.a + Math.PI / 2, ey = (E.top + E.bottom) / 2 - cy;
    EYE = { x: cam.x - (ey * Math.sin(rot)) / z, y: cam.y + (ey * Math.cos(rot)) / z }; // 화면 가운데가 보는 경기장 자리
    c.save();
    c.translate(cx, cy); c.rotate(-rot); c.scale(z, z); c.translate(-cam.x, -cam.y);
    const view = Math.hypot(E.W, E.H) / z, R0 = Math.hypot(E.W / 2, Math.max((E.top + E.bottom) / 2, E.H - (E.top + E.bottom) / 2)) / z;
    const vis = (x, y, m = 0) => (x - EYE.x) ** 2 + (y - EYE.y) ** 2 < (R0 + m) ** 2; // 화면에 들어오는 원 안만 그린다
    const E2 = s.edge, half = T.w / 2, RS = runsOf(T, EYE.x, EYE.y, R0 + 420), vp = (xs = T.x, ys = T.y) => vpath(c, xs, ys, RS, T.n);
    const dash = (pat) => { c.setLineDash(pat); for (const r of RS) { vpath(c, T.x, T.y, [r], T.n); c.lineDashOffset = r[0] * STEP; c.stroke(); } c.setLineDash([]); c.lineDashOffset = 0; };
    c.lineJoin = 'round'; c.lineCap = 'round';
    // 바닥: 항구는 바다 위 부두(콘크리트) + 길가 잔디 · 나머지는 잔디
    if (TH.sea) {
      P.sea.setTransform?.(new DOMMatrix().translateSelf((s.clock * 10) % 192, (s.clock * 4) % 192));
      c.fillStyle = P.sea; c.fillRect(EYE.x - R0, EYE.y - R0, R0 * 2, R0 * 2);
      for (const b of SC.boats) this.boat(c, b, vis);
      const land = T.w + (RACE.wall + 150) * 2;
      vp();
      c.strokeStyle = `rgba(230,245,255,${(0.28 + Math.sin(s.clock * 1.8) * 0.08).toFixed(3)})`; c.lineWidth = land + 30; c.stroke();
      c.strokeStyle = TH.edge || '#3F454D'; c.lineWidth = land + 12; c.stroke();
      c.strokeStyle = P.ground; c.lineWidth = land; c.stroke();
      path(c, T.x, T.y); c.fillStyle = P.ground; c.fill(); // 코스 안쪽은 모두 부두
      if (P.verge) { vp(); c.strokeStyle = P.verge; c.lineWidth = T.w + (RACE.wall + 24) * 2; c.stroke(); }
    } else {
      c.fillStyle = P.ground; c.fillRect(EYE.x - R0, EYE.y - R0, R0 * 2, R0 * 2);
      if (P.verge) { vp(); c.strokeStyle = P.verge; c.lineWidth = T.w + (RACE.wall + 24) * 2; c.stroke(); }
    }
    for (const d of SC.decal) if (vis(d.x, d.y, 190)) (d.kind === 'pond' ? this.pond(c, d) : this.bed(c, d));
    // 지름길 흙길 (코스 길보다 먼저 그려 입구 · 출구가 길 아래로 이어지게 · 2026-11-11)
    for (const K of T.cuts || []) {
      const mq = K.n >> 1;
      if (!vis(K.x[mq], K.y[mq], K.L / 2 + 160)) continue;
      c.beginPath(); c.moveTo(K.x[0], K.y[0]); for (let q = 1; q < K.n; q++) c.lineTo(K.x[q], K.y[q]);
      c.strokeStyle = 'rgba(40,28,14,.22)'; c.lineWidth = K.w + RACE.cutWall * 2; c.stroke();
      c.strokeStyle = shade(DIRT[T.theme] || DIRT.park, -0.18); c.lineWidth = K.w + 8; c.stroke();
      c.strokeStyle = DIRT[T.theme] || DIRT.park; c.lineWidth = K.w; c.stroke();
      c.strokeStyle = 'rgba(70,48,24,.28)'; c.lineWidth = 3; c.setLineDash([18, 12]); // 바퀴 자국 두 줄
      for (const o of [-K.w * 0.22, K.w * 0.22]) { c.beginPath(); for (let q = 0; q < K.n; q++) { const x = K.x[q] - K.ty[q] * o, y = K.y[q] + K.tx[q] * o; if (q) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); }
      c.setLineDash([]);
      for (const q of [Math.min(K.n - 1, 7), Math.min(K.n - 1, 9)]) { // 입구 화살표
        c.save(); c.translate(K.x[q], K.y[q]); c.rotate(Math.atan2(K.ty[q], K.tx[q]));
        c.fillStyle = 'rgba(255,210,63,.85)'; c.beginPath(); c.moveTo(-6, -14); c.lineTo(6, 0); c.lineTo(-6, 14); c.lineTo(-1, 0); c.closePath(); c.fill(); c.restore();
      }
    }
    // 모래 · 연석 · 아스팔트 · 가장자리 흰 선 · 가운데 점선
    vp(); c.strokeStyle = P.sand; c.lineWidth = T.w + RACE.kerbW * 2 + 70; c.stroke();
    c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = T.w + RACE.kerbW * 2 + 4; c.stroke();
    c.strokeStyle = '#F4F4F4'; c.lineWidth = T.w + RACE.kerbW * 2; c.stroke();
    c.lineCap = 'butt'; c.strokeStyle = '#E8403A'; dash([22, 22]); c.lineCap = 'round';
    vp(); c.strokeStyle = P.asphalt; c.lineWidth = T.w; c.stroke();
    c.strokeStyle = 'rgba(30,30,36,.16)'; c.lineWidth = T.w * 0.42; c.stroke(); // 많이 달린 가운데 길은 조금 어둡게
    for (const [xs, ys] of [E2.L, E2.R]) { vp(xs, ys); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2.5; c.stroke(); }
    c.strokeStyle = 'rgba(255,230,140,.5)'; c.lineWidth = 3; dash([26, 30]);
    // 출발 · 골인선 (체크무늬) · 출발 자리
    c.save(); c.translate(T.x[0], T.y[0]); c.rotate(Math.atan2(T.ty[0], T.tx[0]));
    const q = T.w / 8;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#111' : '#FFF'; c.fillRect(-q + j * q, -half + i * q, q, q); }
    c.restore();
    for (let slot = 0; slot < 4; slot++) { const back = 50 + Math.floor(slot / 2) * 70, side = (slot % 2 ? 1 : -1) * T.w * 0.24, i = (T.n - Math.round(back / STEP)) % T.n; c.save(); c.translate(T.x[i] - T.ty[i] * side, T.y[i] + T.tx[i] * side); c.rotate(Math.atan2(T.ty[i], T.tx[i])); c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(18, -16); c.lineTo(28, -16); c.lineTo(28, 16); c.lineTo(18, 16); c.stroke(); c.restore(); }
    // 화살표 판
    for (const p of T.pads) {
      if (!vis(p.x, p.y, 50)) continue;
      c.save(); c.translate(p.x, p.y); c.rotate(p.a);
      c.fillStyle = 'rgba(40,30,0,.55)'; E.rr(-32, -28, 64, 56, 9); c.fill();
      c.strokeStyle = 'rgba(255,210,63,.7)'; c.lineWidth = 2; c.stroke();
      for (let i = 0; i < 3; i++) { const ph = ((s.clock * 3 + i / 3) % 1); c.globalAlpha = 0.4 + 0.6 * (1 - ph); c.fillStyle = '#FFD23F'; c.beginPath(); const ox = -18 + i * 14; c.moveTo(ox, -18); c.lineTo(ox + 12, 0); c.lineTo(ox, 18); c.lineTo(ox + 6, 18); c.lineTo(ox + 18, 0); c.lineTo(ox + 6, -18); c.fill(); }
      c.globalAlpha = 1; c.restore();
    }
    // 바퀴 자국
    c.strokeStyle = 'rgba(22,22,26,.34)'; c.lineWidth = 4.5; c.lineCap = 'butt'; c.beginPath();
    for (const [x1, y1, x2, y2] of s.skid) { c.moveTo(x1, y1); c.lineTo(x2, y2); }
    c.stroke(); c.lineCap = 'round';
    // 흙 · 연기 (차 아래)
    for (const p of s.parts) {
      if (p.kind !== 'smoke' && p.kind !== 'dirt') continue;
      const f = p.life / p.max;
      c.globalAlpha = (1 - f) * (p.kind === 'smoke' ? 0.42 : 0.85); c.fillStyle = p.kind === 'smoke' ? '#EDEDED' : '#7A5A30';
      c.beginPath(); c.arc(p.x, p.y, p.r * (p.kind === 'smoke' ? 1 + f * 3 : 1), 0, TAU); c.fill();
    }
    c.globalAlpha = 1;
    // 밤 (도심): 땅을 어둡게 · 가로등 불빛 웅덩이
    if (TH.night) {
      c.fillStyle = 'rgba(6,10,34,.42)'; c.fillRect(EYE.x - R0, EYE.y - R0, R0 * 2, R0 * 2);
      c.save(); c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < T.n; i += 34) {
        const sg = (i / 34) % 2 ? 1 : -1, o = T.w / 2 + 8, x = T.x[i] - T.ty[i] * o * sg, y = T.y[i] + T.tx[i] * o * sg;
        if (!vis(x, y, 140)) continue;
        const g = c.createRadialGradient(x, y, 4, x, y, 130); g.addColorStop(0, 'rgba(255,214,140,.32)'); g.addColorStop(1, 'rgba(255,214,140,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, 130, 0, TAU); c.fill();
      }
      c.restore();
    }
    // 타이어 더미 (낮은 기둥 · 윗면에 빨강 · 하양 띠)
    c.lineCap = 'round';
    for (const [x, y, band] of E2.tires) {
      if (!vis(x, y, 20)) continue;
      const [tx, ty] = up(x, y, 14);
      c.strokeStyle = '#1B1B20'; c.lineWidth = 19; c.beginPath(); c.moveTo(x, y); c.lineTo(tx, ty); c.stroke();
      c.fillStyle = '#2C2C33'; c.beginPath(); c.arc(tx, ty, 9.5, 0, TAU); c.fill();
      c.strokeStyle = band ? '#E8403A' : '#F2F2F2'; c.lineWidth = 3; c.beginPath(); c.arc(tx, ty, 7, 0, TAU); c.stroke();
      c.fillStyle = '#0E0E12'; c.beginPath(); c.arc(tx, ty, 3.6, 0, TAU); c.fill();
    }
    // 높이 있는 물건의 그림자 (땅 위 · 해는 늘 왼쪽 위)
    c.fillStyle = 'rgba(0,0,0,.2)';
    const tall = SC.tall.filter((o) => vis(o.x, o.y, o.r + 50));
    for (const o of tall) this.shadow(c, o);
    const standOn = SC.stand && vis(SC.stand.x, SC.stand.y, 220);
    if (standOn) for (const t of SC.stand.tiers) { c.fillStyle = 'rgba(0,0,0,.16)'; poly(c, t.pts.map(([x, y]) => [x + t.h * 0.35, y + t.h * 0.45])); c.fill(); }
    // 차 (내 차는 맨 위)
    const order = [...s.cars].sort((a, b) => (a === me) - (b === me));
    for (const car of order) this.car(c, car);
    if (TH.night) { // 전조등
      c.save(); c.globalCompositeOperation = 'lighter';
      for (const car of s.cars) {
        if (!vis(car.x, car.y, 200)) continue;
        c.save(); c.translate(car.x, car.y); c.rotate(car.a);
        const g = c.createLinearGradient(24, 0, 190, 0); g.addColorStop(0, 'rgba(255,248,210,.42)'); g.addColorStop(1, 'rgba(255,248,210,0)');
        c.fillStyle = g; c.beginPath(); c.moveTo(24, -9); c.lineTo(190, -62); c.lineTo(190, 62); c.lineTo(24, 9); c.closePath(); c.fill();
        c.restore();
      }
      c.restore();
    }
    // 불꽃 · 부스트 · 쇠 불똥
    c.lineCap = 'round';
    for (const p of s.parts) {
      if (p.kind === 'smoke' || p.kind === 'dirt') continue;
      const f = p.life / p.max;
      c.globalAlpha = 1 - f;
      if (p.kind === 'spark') { c.strokeStyle = f < 0.4 ? '#FFF4C0' : '#FFB347'; c.lineWidth = 2; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); c.stroke(); continue; }
      c.fillStyle = p.col; c.beginPath(); c.arc(p.x, p.y, p.r * (1 - f * 0.5), 0, TAU); c.fill();
      if (f < 0.35) { c.fillStyle = '#FFFBE0'; c.beginPath(); c.arc(p.x, p.y, p.r * 0.45, 0, TAU); c.fill(); }
    }
    c.globalAlpha = 1;
    // 높이 있는 물건 (먼 것부터) · 관중석 · 출발 문
    for (const o of tall) o.d2 = (o.x - EYE.x) ** 2 + (o.y - EYE.y) ** 2;
    tall.sort((a, b) => b.d2 - a.d2);
    for (const o of tall) this.prop(c, o);
    if (standOn) this.stand(c, SC.stand);
    const G0 = SC.gantry; if (vis((G0.p0[0] + G0.p1[0]) / 2, (G0.p0[1] + G0.p1[1]) / 2, 260)) this.gantry(c, G0);
    c.restore();
    this.overlay(c);
  },
  /** 바다 위 작은 배 (느리게 오가며 물살) */
  boat(c, b, vis) {
    const ph = s.clock * b.sp + b.ph, x = b.x0 + Math.cos(b.a) * Math.sin(ph) * 120, y = b.y0 + Math.sin(b.a) * Math.sin(ph) * 120;
    if (!vis(x, y, 100)) return;
    const a = b.a + (Math.cos(ph) < 0 ? Math.PI : 0), L = b.len, sp = Math.abs(Math.cos(ph));
    c.save(); c.translate(x, y); c.rotate(a);
    c.strokeStyle = `rgba(255,255,255,${(0.25 + sp * 0.35).toFixed(3)})`; c.lineWidth = 3; c.beginPath(); c.moveTo(-L * 0.5, -L * 0.12); c.lineTo(-L * 1.4, -L * 0.42); c.moveTo(-L * 0.5, L * 0.12); c.lineTo(-L * 1.4, L * 0.42); c.stroke();
    c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.ellipse(4, 5, L * 0.52, L * 0.2, 0, 0, TAU); c.fill();
    c.fillStyle = b.col; c.beginPath(); c.moveTo(L * 0.55, 0); c.quadraticCurveTo(L * 0.2, -L * 0.22, -L * 0.45, -L * 0.18); c.lineTo(-L * 0.45, L * 0.18); c.quadraticCurveTo(L * 0.2, L * 0.22, L * 0.55, 0); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = '#F4F1E8'; E.rr(-L * 0.25, -L * 0.1, L * 0.32, L * 0.2, 3); c.fill();
    c.fillStyle = '#5FA8D8'; c.fillRect(L * 0.02, -L * 0.07, L * 0.04, L * 0.14);
    c.restore();
  },
  pond(c, p) {
    c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
    c.fillStyle = '#CDBB8C'; c.beginPath(); c.ellipse(0, 0, p.rx + 9, p.ry + 9, 0, 0, TAU); c.fill();
    const g = c.createRadialGradient(-p.rx * 0.3, -p.ry * 0.3, 4, 0, 0, Math.max(p.rx, p.ry));
    g.addColorStop(0, '#74C8EA'); g.addColorStop(1, '#2E7EB0');
    c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, p.rx, p.ry, 0, 0, TAU); c.fill();
    c.strokeStyle = '#FFFFFF'; c.lineWidth = 2;
    for (let i = 0; i < 5; i++) { const ph = (s.clock * 0.35 + i * 0.2) % 1, x = -p.rx * 0.55 + i * p.rx * 0.24, y = -p.ry * 0.45 + ((i * 37) % 7) * p.ry * 0.12; c.globalAlpha = Math.sin(ph * Math.PI) * 0.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 16, y); c.stroke(); }
    c.globalAlpha = 1;
    for (const [lx, ly, lr] of p.lily) { c.fillStyle = '#4FA35A'; c.beginPath(); c.moveTo(lx, ly); c.arc(lx, ly, lr, 0.5, TAU - 0.1); c.closePath(); c.fill(); }
    c.restore();
  },
  bed(c, d) {
    c.fillStyle = 'rgba(0,0,0,.15)'; c.beginPath(); c.arc(d.x + 3, d.y + 4, d.r + 3, 0, TAU); c.fill();
    c.fillStyle = '#A8A39C'; c.beginPath(); c.arc(d.x, d.y, d.r + 3, 0, TAU); c.fill();
    c.fillStyle = '#6B4A2E'; c.beginPath(); c.arc(d.x, d.y, d.r, 0, TAU); c.fill();
    for (const [x, y, col] of d.dots) { c.fillStyle = '#3E9A4E'; c.beginPath(); c.arc(d.x + x, d.y + y + 1.5, 3.4, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(d.x + x, d.y + y, 2.6, 0, TAU); c.fill(); }
  },
  shadow(c, o) {
    const k = o.h * 0.42;
    c.fillStyle = 'rgba(0,0,0,.2)';
    if (o.kind === 'box') { const ca = Math.cos(o.ang), sa = Math.sin(o.ang); poly(c, [[-o.hw, -o.hd], [o.hw, -o.hd], [o.hw, o.hd], [-o.hw, o.hd]].map(([u, v]) => [o.x + u * ca - v * sa + k * 0.8, o.y + u * sa + v * ca + k])); c.fill(); }
    else { c.beginPath(); c.ellipse(o.x + k * 0.6, o.y + k * 0.75, o.r * 0.95, o.r * 0.85, 0, 0, TAU); c.fill(); }
  },
  /** 높이 있는 물건 하나 */
  prop(c, o) {
    if (o.kind === 'tree' || o.kind === 'bush') {
      const V = [['#8BD86E', '#3E9A45', '#1C5A2C'], ['#A8D85A', '#5E9A2E', '#2E5A1A'], ['#7ACB8A', '#2F8A55', '#164A32'], ['#FFC15E', '#E07A2A', '#8A3A12'], ['#FF8A5C', '#C9402A', '#6E1E14'], ['#F6D365', '#C9962A', '#6E4A12']][o.v];
      if (o.kind === 'tree') { const [tx, ty] = up(o.x, o.y, o.h * 0.5); c.strokeStyle = '#5A3E26'; c.lineWidth = 6; c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(tx, ty); c.stroke(); }
      const [x, y] = up(o.x, o.y, o.h), r = (o.r * CAMH) / (CAMH - o.h);
      c.drawImage(SPR['tree' + o.v] || sprite('tree' + o.v, canopy(V[0], V[1], V[2], 11 + o.v * 7)), x - r, y - r, r * 2, r * 2);
      if (o.kind === 'bush' && o.v === 0) { c.fillStyle = '#FF7AA2'; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x - r * 0.3 + i * r * 0.3, y - r * 0.2 + (i % 2) * r * 0.4, 2.2, 0, TAU); c.fill(); } }
    } else if (o.kind === 'pine') {
      const L = o.v === 2 ? [['#2E5E46', '#163626'], ['#3A6E54', '#1E4232'], ['#4C8468', '#28503C']] : o.v ? [['#2F6B3A', '#163A20'], ['#3E8048', '#1E4A28'], ['#579A5C', '#2A5A30']] : [['#2C5E3C', '#123222'], ['#3A7550', '#1A4230'], ['#4E9068', '#225238']], mk = o.v === 2 ? pineSnow : pineLayer;
      const [bx, by] = up(o.x, o.y, o.h * 0.15); c.strokeStyle = '#4A3420'; c.lineWidth = 5; c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(bx, by); c.stroke();
      [[0.3, 1], [0.6, 0.72], [0.88, 0.44]].forEach(([hf, sf], i) => { const [x, y] = up(o.x, o.y, o.h * hf), r = o.r * sf * (CAMH / (CAMH - o.h * hf)); c.drawImage(SPR[`pine${o.v}${i}`] || sprite(`pine${o.v}${i}`, mk(L[i][0], L[i][1])), x - r, y - r, r * 2, r * 2); });
      const [x, y] = up(o.x, o.y, o.h); c.fillStyle = o.v ? '#6FAE6A' : '#62A27A'; c.beginPath(); c.arc(x, y, 2.5, 0, TAU); c.fill();
    } else if (o.kind === 'rock') {
      const ts = o.ts || 0.72, base = o.pts.map(([u, v]) => [o.x + u, o.y + v]), top = o.pts.map(([u, v]) => up(o.x + u * ts, o.y + v * ts, o.h));
      c.fillStyle = o.side || (o.light ? '#857F77' : '#76716B');
      for (let i = 0; i < base.length; i++) { const j = (i + 1) % base.length; poly(c, [base[i], base[j], top[j], top[i]]); c.fill(); }
      c.fillStyle = o.top || (o.light ? '#B5AFA6' : '#A39D95'); poly(c, top); c.fill();
      c.strokeStyle = 'rgba(40,36,32,.35)'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.arc(top[0][0] * 0.4 + top[3][0] * 0.6 - o.r * 0.15, top[0][1] * 0.4 + top[3][1] * 0.6 - o.r * 0.15, o.r * 0.22, 0, TAU); c.fill();
    } else if (o.kind === 'cactus') {
      const [tx, ty] = up(o.x, o.y, o.h), [mx, my] = up(o.x, o.y, o.h * 0.5);
      c.lineCap = 'round'; c.strokeStyle = '#2E7A3C'; c.lineWidth = 10; c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(tx, ty); c.stroke();
      if (o.arm) for (const sg of [-1, 1]) { const ax = o.x + Math.cos(o.ang) * 11 * sg, ay = o.y + Math.sin(o.ang) * 11 * sg, [a1x, a1y] = up(ax, ay, o.h * 0.5 + sg * 4), [a2x, a2y] = up(ax, ay, o.h * 0.78 + sg * 4); c.lineWidth = 7; c.beginPath(); c.moveTo(mx, my); c.lineTo(a1x, a1y); c.lineTo(a2x, a2y); c.stroke(); }
      c.strokeStyle = '#4FA35A'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(o.x - 1.5, o.y - 1.5); c.lineTo(tx - 1.5, ty - 1.5); c.stroke();
      c.fillStyle = '#3E9A4A'; c.beginPath(); c.arc(tx, ty, 5.5, 0, TAU); c.fill(); c.fillStyle = '#FF7AA2'; c.beginPath(); c.arc(tx, ty, 2, 0, TAU); c.fill();
    } else if (o.kind === 'palm') {
      const [mx, my] = up(o.x + o.lx * 0.5, o.y + o.ly * 0.5, o.h * 0.55), [tx, ty] = up(o.x + o.lx, o.y + o.ly, o.h), r = (o.r * CAMH) / (CAMH - o.h);
      c.lineCap = 'round'; c.strokeStyle = '#8A6238'; c.lineWidth = 7; c.beginPath(); c.moveTo(o.x, o.y); c.quadraticCurveTo(mx, my, tx, ty); c.stroke();
      c.drawImage(SPR.palm || sprite('palm', palmTop), tx - r, ty - r, r * 2, r * 2);
    } else if (o.kind === 'umbrella') {
      const [tx, ty] = up(o.x, o.y, o.h), r = o.r * (CAMH / (CAMH - o.h)), U = [['#FF5A4E', '#FFFFFF'], ['#3D8BFF', '#FFFFFF'], ['#FFC93D', '#FF7A3D']][o.v];
      c.strokeStyle = '#DDD'; c.lineWidth = 2; c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(tx, ty); c.stroke();
      c.drawImage(SPR['umb' + o.v] || sprite('umb' + o.v, umbTop(U[0], U[1])), tx - r, ty - r, r * 2, r * 2);
    } else if (o.kind === 'snowman') {
      for (const [h, r] of [[8, 11], [20, 8], [30, 6]]) { const [x, y] = up(o.x, o.y, h), g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.2, x, y, r); g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#C9D6E6'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
      const [hx, hy] = up(o.x, o.y, 36), [nx, ny] = up(o.x + 5, o.y + 3, 30); c.fillStyle = o.hat; c.beginPath(); c.arc(hx, hy, 4.5, 0, TAU); c.fill(); c.fillStyle = '#FF8A3D'; c.beginPath(); c.arc(nx, ny, 1.8, 0, TAU); c.fill();
    } else if (o.kind === 'box') {
      const ca = Math.cos(o.ang), sa = Math.sin(o.ang), base = [[-o.hw, -o.hd], [o.hw, -o.hd], [o.hw, o.hd], [-o.hw, o.hd]].map(([u, v]) => [o.x + u * ca - v * sa, o.y + u * sa + v * ca]), top = base.map(([x, y]) => up(x, y, o.h));
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, mx = (base[i][0] + base[j][0]) / 2, my = (base[i][1] + base[j][1]) / 2; if ((mx - o.x) * (EYE.x - mx) + (my - o.y) * (EYE.y - my) <= 0) continue; c.fillStyle = i % 2 ? o.s2 : o.s1; poly(c, [base[i], base[j], top[j], top[i]]); c.fill(); }
      if (o.bld) { this.windows(c, o, base, top); c.fillStyle = o.roof; poly(c, top); c.fill(); this.roofTop(c, o, top); return; }
      c.fillStyle = o.roof; poly(c, top); c.fill();
      c.strokeStyle = o.rib; c.lineWidth = 1.6; c.beginPath();
      for (let k = 1; k < 9; k++) { const f = k / 9, ax = top[0][0] + (top[1][0] - top[0][0]) * f, ay = top[0][1] + (top[1][1] - top[0][1]) * f, bx = top[3][0] + (top[2][0] - top[3][0]) * f, by = top[3][1] + (top[2][1] - top[3][1]) * f; c.moveTo(ax, ay); c.lineTo(bx, by); }
      c.stroke();
      if (o.h > 30) { c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1.5; const m = base.map(([x, y]) => up(x, y, o.h / 2)); c.beginPath(); c.moveTo(m[0][0], m[0][1]); c.lineTo(m[1][0], m[1][1]); c.lineTo(m[2][0], m[2][1]); c.stroke(); }
    }
  },
  /** 빌딩 옆면의 창문 (눈 쪽을 보는 면만 · 늘 같은 창에 불이 켜짐) */
  windows(c, o, base, top) {
    const lit = [], dark = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, mx = (base[i][0] + base[j][0]) / 2, my = (base[i][1] + base[j][1]) / 2;
      if ((mx - o.x) * (EYE.x - mx) + (my - o.y) * (EYE.y - my) <= 0) continue;
      const len = Math.hypot(base[j][0] - base[i][0], base[j][1] - base[i][1]), nc = Math.max(2, Math.floor(len / 15)), nr = Math.max(2, Math.floor(o.h / 15));
      for (let r = 1; r < nr; r++) for (let k = 1; k < nc; k++) {
        const u = k / nc, v = r / nr, bx = base[i][0] + (base[j][0] - base[i][0]) * u, by = base[i][1] + (base[j][1] - base[i][1]) * u, tx = top[i][0] + (top[j][0] - top[i][0]) * u, ty = top[i][1] + (top[j][1] - top[i][1]) * u;
        const h = Math.sin((o.seed + i * 31 + r * 7 + k * 13) * 12.9898) * 43758.5453;
        (h - Math.floor(h) < 0.55 ? lit : dark).push([bx + (tx - bx) * v, by + (ty - by) * v]);
      }
    }
    c.fillStyle = '#FFE39A'; c.beginPath(); for (const [x, y] of lit) c.rect(x - 1.8, y - 1.8, 3.6, 3.6); c.fill();
    c.fillStyle = 'rgba(15,20,35,.6)'; c.beginPath(); for (const [x, y] of dark) c.rect(x - 1.8, y - 1.8, 3.6, 3.6); c.fill();
  },
  /** 빌딩 옥상: 테두리 · 실외기 · 빨간 경고등 */
  roofTop(c, o, top) {
    c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 2; poly(c, top); c.stroke();
    const cx = (top[0][0] + top[2][0]) / 2, cy = (top[0][1] + top[2][1]) / 2;
    c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(cx - 9, cy - 6, 10, 8); c.fillRect(cx + 4, cy + 2, 8, 7);
    if (o.h > 80) { c.fillStyle = Math.sin(s.clock * 3 + o.seed) > 0 ? '#FF4040' : '#7A2020'; c.beginPath(); c.arc(top[0][0], top[0][1], 2.5, 0, TAU); c.fill(); }
  },
  /** 관중석 (높은 층부터) · 관중은 출렁인다 */
  stand(c, st) {
    for (const t of st.tiers) {
      const top = t.pts.map(([x, y]) => up(x, y, t.h));
      c.fillStyle = '#5E636C';
      for (let i = 0; i < t.pts.length; i++) { const j = (i + 1) % t.pts.length; poly(c, [t.pts[i], t.pts[j], top[j], top[i]]); c.fill(); }
      c.fillStyle = '#B9BDC5'; poly(c, top); c.fill();
      c.globalAlpha = 0.55; c.fillStyle = t.seat; c.fill(); c.globalAlpha = 1;
      for (let k = 0; k < CROWD.length; k++) {
        c.fillStyle = CROWD[k]; c.beginPath();
        for (const [x, y, col, ph] of t.crowd) { if (col !== k) continue; const [px, py] = up(x, y, t.h + 4 + Math.max(0, Math.sin(s.clock * 7 + ph)) * 3); c.moveTo(px + 4.2, py); c.arc(px, py, 4.2, 0, TAU); }
        c.fill();
      }
    }
  },
  /** 출발 문: 길 양쪽 기둥 + 위를 가로지르는 띠 · 출발 신호등 */
  gantry(c, g) {
    const H = 70, [a0, a1] = [g.p0, g.p1], t0 = up(a0[0], a0[1], H), t1 = up(a1[0], a1[1], H);
    c.lineCap = 'round';
    for (const [b, t] of [[a0, t0], [a1, t1]]) { c.strokeStyle = '#2E323A'; c.lineWidth = 9; c.beginPath(); c.moveTo(b[0], b[1]); c.lineTo(t[0], t[1]); c.stroke(); }
    const w = 9, nx = g.nx * w, ny = g.ny * w, bar = [up(a0[0] - nx, a0[1] - ny, H), up(a1[0] - nx, a1[1] - ny, H), up(a1[0] + nx, a1[1] + ny, H), up(a0[0] + nx, a0[1] + ny, H)];
    c.fillStyle = '#23262D'; poly(c, bar); c.fill();
    for (let i = 0; i < 12; i++) { const f0 = i / 12, f1 = (i + 1) / 12, A = (f, s2) => [bar[s2][0] + (bar[s2 + 1][0] - bar[s2][0]) * f, bar[s2][1] + (bar[s2 + 1][1] - bar[s2][1]) * f]; if (i % 2) continue; const p = [A(f0, 0), A(f1, 0)], q2 = [[bar[3][0] + (bar[2][0] - bar[3][0]) * f1, bar[3][1] + (bar[2][1] - bar[3][1]) * f1], [bar[3][0] + (bar[2][0] - bar[3][0]) * f0, bar[3][1] + (bar[2][1] - bar[3][1]) * f0]]; c.fillStyle = '#F2F2F2'; poly(c, [...p, ...q2]); c.fill(); }
    const lit = s.cd > 0 ? Math.min(3, 4 - Math.ceil(s.cd)) : 3, go = s.cd <= 0;
    for (let i = 0; i < 3; i++) { const f = 0.35 + i * 0.15, x = t0[0] + (t1[0] - t0[0]) * f, y = t0[1] + (t1[1] - t0[1]) * f; c.fillStyle = go ? '#3DDC97' : i < lit ? '#FF4D4D' : '#3A3A44'; c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill(); }
  },
  /** 차 한 대 (위에서 본 바퀴 드러난 경주차 · 앞바퀴가 꺾이고 바퀴 무늬가 흐른다 · 브레이크 등) */
  car(c, car) {
    const [body, dark, helm] = COLORS[car.k];
    // 그림자 (해는 늘 왼쪽 위)
    c.save(); c.translate(car.x + 4, car.y + 6); c.rotate(car.a); c.fillStyle = 'rgba(0,0,0,.3)'; E.rr(-25, -14, 50, 28, 10); c.fill(); c.restore();
    c.save(); c.translate(car.x, car.y); c.rotate(car.a);
    // 바퀴 (뒤가 더 넓다)
    for (const [x, y, front] of [[-14, -13, 0], [-14, 13, 0], [13, -12.5, 1], [13, 12.5, 1]]) {
      c.save(); c.translate(x, y); if (front) c.rotate(car.steer * 0.45);
      const tw = front ? 11 : 13, th = front ? 6.5 : 8;
      c.fillStyle = '#141418'; E.rr(-tw / 2, -th / 2, tw, th, 2.4); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 1; c.beginPath();
      for (let q = 0; q < 3; q++) { const xx = -tw / 2 + 1 + ((q * (tw - 2)) / 3 + car.roll) % (tw - 2); c.moveTo(xx, -th / 2 + 1); c.lineTo(xx, th / 2 - 1); }
      c.stroke();
      c.restore();
    }
    // 바퀴와 몸을 잇는 막대
    c.strokeStyle = '#2A2A30'; c.lineWidth = 2; c.beginPath(); c.moveTo(13, -12); c.lineTo(8, -4); c.moveTo(13, 12); c.lineTo(8, 4); c.moveTo(-14, -12); c.lineTo(-10, -8); c.moveTo(-14, 12); c.lineTo(-10, 8); c.stroke();
    // 앞 날개 · 뒤 날개
    c.fillStyle = dark; E.rr(20, -13, 5, 26, 2); c.fill();
    c.fillStyle = body; E.rr(21, -12, 3, 24, 1.5); c.fill();
    c.fillStyle = '#1E2028'; E.rr(-28, -14, 7, 28, 2); c.fill();
    c.fillStyle = body; E.rr(-27, -13, 4, 26, 1.5); c.fill();
    c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(-26.5, -12, 1.2, 24);
    // 몸 (뾰족한 코 · 옆구리 · 꼬리)
    const g = c.createLinearGradient(0, -11, 0, 11); g.addColorStop(0, dark); g.addColorStop(0.32, body); g.addColorStop(0.5, shade(body, 0.22)); g.addColorStop(0.68, body); g.addColorStop(1, dark);
    c.fillStyle = g; c.beginPath();
    c.moveTo(25, 0); c.quadraticCurveTo(24, -3, 16, -3.8); c.lineTo(7, -5); c.quadraticCurveTo(3, -10.5, -3, -10.5); c.lineTo(-14, -10); c.quadraticCurveTo(-18, -9, -20, -5.5); c.lineTo(-23, -4);
    c.lineTo(-23, 4); c.lineTo(-20, 5.5); c.quadraticCurveTo(-18, 9, -14, 10); c.lineTo(-3, 10.5); c.quadraticCurveTo(3, 10.5, 7, 5); c.lineTo(16, 3.8); c.quadraticCurveTo(24, 3, 25, 0);
    c.fill(); c.strokeStyle = shade(dark, -0.25); c.lineWidth = 1.2; c.stroke();
    // 옆구리 흰 줄 · 코 번호판
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-14, -7.5); c.lineTo(-2, -8); c.moveTo(-14, 7.5); c.lineTo(-2, 8); c.stroke();
    c.fillStyle = '#FFFFFF'; c.beginPath(); c.arc(13, 0, 3.4, 0, TAU); c.fill();
    c.fillStyle = dark; c.fillRect(12.4, -2, 1.3, 4);
    // 운전석 · 헬멧
    c.fillStyle = '#15171D'; c.beginPath(); c.ellipse(-1, 0, 6.5, 4.6, 0, 0, TAU); c.fill();
    const hg = c.createRadialGradient(-2.2, -1.2, 0.5, -1.5, 0, 4); hg.addColorStop(0, '#FFFFFF'); hg.addColorStop(0.4, helm); hg.addColorStop(1, shade(helm === '#FFFFFF' ? '#C8CCD4' : helm, -0.3));
    c.fillStyle = hg; c.beginPath(); c.arc(-1.5, 0, 3.8, 0, TAU); c.fill();
    c.fillStyle = 'rgba(20,24,34,.85)'; c.beginPath(); c.ellipse(0.8, 0, 1.4, 2.6, 0, 0, TAU); c.fill();
    // 엔진 덮개 · 공기 구멍
    c.fillStyle = shade(body, -0.18); E.rr(-15, -2.6, 9, 5.2, 2.4); c.fill();
    c.fillStyle = '#1C1E24'; c.beginPath(); c.ellipse(-6.5, 0, 1.6, 2.2, 0, 0, TAU); c.fill();
    // 브레이크 등
    if (car.brk && Math.hypot(car.vx, car.vy) > 20) { c.fillStyle = 'rgba(255,40,40,.35)'; c.beginPath(); c.arc(-29, 0, 7, 0, TAU); c.fill(); c.fillStyle = '#FF3B3B'; c.fillRect(-30, -2, 2.5, 4); }
    c.restore();
    // 드리프트 불꽃 (모은 만큼 노랑 → 빨강 · 뒷바퀴에서 튐)
    if (car.drift && car.charge >= RACE.boost[0].need) {
      const col = car.charge >= RACE.boost[1].need ? '#FF4D4D' : '#FFD23F';
      c.lineCap = 'round';
      for (const oy of [-13, 13]) {
        const x = car.x + Math.cos(car.a) * -18 - Math.sin(car.a) * oy, y = car.y + Math.sin(car.a) * -18 + Math.cos(car.a) * oy;
        c.globalAlpha = 0.35; c.fillStyle = col; c.beginPath(); c.arc(x, y, 8 + Math.random() * 3, 0, TAU); c.fill();
        c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = 2;
        for (let i = 0; i < 3; i++) { const an = car.a + Math.PI + (Math.random() - 0.5) * 1.8, l = 8 + Math.random() * 10; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); c.stroke(); }
        c.fillStyle = '#FFFBE0'; c.beginPath(); c.arc(x, y, 2.5, 0, TAU); c.fill();
      }
    }
    // 부스트 불꽃 (뒤로 길게 · 가운데 하얗게)
    if (car.boostT > 0) {
      c.save(); c.translate(car.x, car.y); c.rotate(car.a);
      const len = 22 + Math.random() * 14, col = car.boostLv === 2 ? '#FF4D4D' : '#FFD23F';
      for (const oy of [-5, 5]) {
        const fg = c.createLinearGradient(-29, 0, -29 - len, 0); fg.addColorStop(0, '#FFFFFF'); fg.addColorStop(0.3, col); fg.addColorStop(1, 'rgba(255,120,40,0)');
        c.fillStyle = fg; c.beginPath(); c.moveTo(-29, oy - 4.5); c.quadraticCurveTo(-29 - len * 0.6, oy - 3, -29 - len, oy); c.quadraticCurveTo(-29 - len * 0.6, oy + 3, -29, oy + 4.5); c.fill();
      }
      c.restore();
    }
  },
  /** 테두리 있는 글자 */
  label(c, str, x, y, size, color) {
    E.text(str, x, y, size, 'rgba(0,0,0,0)', 900);
    c.lineJoin = 'round'; c.strokeStyle = 'rgba(10,15,30,.8)'; c.lineWidth = Math.max(3, size * 0.2); c.strokeText(str, x, y);
    c.fillStyle = color; c.fillText(str, x, y);
  },
  /** 누를 곳 안내: 화면 왼쪽 · 오른쪽 반쪽에 반투명 칸과 화살표 (휴대폰) · 화살표 키 (PC) */
  tapZones(c) {
    const y = E.H * 0.58, h = Math.min(170, E.bottom - y - 70), w = E.W / 2 - 18;
    if (h < 60) return;
    const touch = !!globalThis.matchMedia?.('(pointer: coarse)')?.matches;
    c.save();
    c.globalAlpha = 0.85 + 0.15 * Math.sin(s.clock * 5);
    for (const side of [-1, 1]) {
      const x = side < 0 ? 12 : E.W / 2 + 6;
      c.fillStyle = 'rgba(8,12,28,.42)'; E.rr(x, y, w, h, 18); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2; c.setLineDash([8, 6]); E.rr(x, y, w, h, 18); c.stroke(); c.setLineDash([]);
      E.text(side < 0 ? '◀' : '▶', x + w / 2, y + h / 2 - 14, 34, '#fff', 900);
      E.text(touch ? (side < 0 ? '여기 누르면 왼쪽' : '여기 누르면 오른쪽') : (side < 0 ? '← 키 = 왼쪽' : '→ 키 = 오른쪽'), x + w / 2, y + h / 2 + 22, 13, '#fff', 800);
    }
    c.restore();
  },
  /** 화면 위 글자: 부스트 빛 · 순위 · 작은 지도 · 출발 신호 · 속도계 · 드리프트 게이지 · 알림 · 골인 깃발 */
  overlay(c, fp = false) {
    const me = s.me, T = s.track, top = E.top + 6;
    // 부스트 중: 화면 가장자리가 불꽃 색으로 빛남
    if (me.boostT > 0 && !s.done) {
      const a = Math.min(1, me.boostT * 3) * (me.boostLv === 2 ? 0.3 : 0.2), g = c.createRadialGradient(E.W / 2, E.H * 0.62, Math.min(E.W, E.H) * 0.3, E.W / 2, E.H * 0.62, Math.max(E.W, E.H) * 0.72);
      g.addColorStop(0, 'rgba(255,200,60,0)'); g.addColorStop(1, me.boostLv === 2 ? `rgba(255,77,77,${a.toFixed(3)})` : `rgba(255,210,63,${a.toFixed(3)})`);
      c.fillStyle = g; c.fillRect(0, 0, E.W, E.H);
    }
    // 순위
    const place = s.done ? s.place : this.placeOf(me);
    c.fillStyle = 'rgba(0,0,0,.45)'; E.rr(10, top, 74, 46, 12); c.fill();
    E.text(`${place}`, 34, top + 25, 30, place === 1 ? '#FFE27A' : '#fff', 900);
    E.text(`/4등`, 62, top + 28, 13, 'rgba(255,255,255,.85)', 800);
    if (s.pop && s.time - s.pop.at < 1.3) { const p = (s.time - s.pop.at) / 1.3; c.globalAlpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1; E.text(s.pop.t, 92, top + 23 - p * 8, 15, s.pop.col, 900, 'left'); c.globalAlpha = 1; }
    // 작은 지도 (북쪽 위 고정)
    const [x0, y0, x1, y1] = s.scene.box, mw = 92, mh = 104, sc = Math.min((mw - 12) / (x1 - x0), (mh - 12) / (y1 - y0)), mx = E.W - mw - 10, my = top;
    const ox = mx + (mw - (x1 - x0) * sc) / 2, oy = my + (mh - (y1 - y0) * sc) / 2;
    if (!s.mini || s.mini.d !== (E.dpr || 1)) {
      const d = E.dpr || 1, cv = document.createElement('canvas'), g = cv.getContext('2d'), ex = ox - mx, ey = oy - my;
      cv.width = Math.ceil(mw * d); cv.height = Math.ceil(mh * d); g.scale(d, d);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.roundRect(0, 0, mw, mh, 12); g.fill();
      g.beginPath(); for (let i = 0; i < T.n; i += 4) { const px = ex + (T.x[i] - x0) * sc, py = ey + (T.y[i] - y0) * sc; if (i) g.lineTo(px, py); else g.moveTo(px, py); } g.closePath();
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
      g.fillStyle = '#fff'; g.fillRect(ex + (T.x[0] - x0) * sc - 1.5, ey + (T.y[0] - y0) * sc - 4, 3, 8);
      for (const K of T.cuts || []) { g.beginPath(); for (let q = 0; q < K.n; q += 3) { const px = ex + (K.x[q] - x0) * sc, py = ey + (K.y[q] - y0) * sc; if (q) g.lineTo(px, py); else g.moveTo(px, py); } g.strokeStyle = 'rgba(232,190,120,.9)'; g.lineWidth = 2; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]); }
      s.mini = cv; cv.d = d;
    }
    c.drawImage(s.mini, mx, my, mw, mh);
    for (const car of [...s.cars].reverse()) { c.fillStyle = COLORS[car.k][0]; c.beginPath(); c.arc(ox + (car.x - x0) * sc, oy + (car.y - y0) * sc, car === me ? 4.5 : 3.2, 0, TAU); c.fill(); if (car === me) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); } }
    // 남의 차 위 순위 (화면 좌표로)
    const cam = s.cam, cx = E.W / 2, cy = E.top + (E.bottom - E.top) * 0.7, rot = -cam.a - Math.PI / 2, cs = Math.cos(rot), sn = Math.sin(rot);
    for (const car of s.cars) {
      if (car === me || s.cd > 0 || fp) continue;
      const dx = (car.x - cam.x) * cam.z, dy = (car.y - cam.y) * cam.z, sx = cx + dx * cs - dy * sn, sy = cy + dx * sn + dy * cs;
      if (sx < -20 || sx > E.W + 20 || sy < E.top || sy > E.bottom) continue;
      const mx2 = cx + (me.x - cam.x) * cam.z * cs - (me.y - cam.y) * cam.z * sn, my2 = cy + (me.x - cam.x) * cam.z * sn + (me.y - cam.y) * cam.z * cs;
      c.globalAlpha = Math.hypot(sx - mx2, sy - 32 - my2) < 34 ? 0.3 : 1; // 내 차를 가리면 흐리게
      c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(sx, sy - 31, 11.5, 0, TAU); c.fill();
      c.fillStyle = COLORS[car.k][0]; c.beginPath(); c.arc(sx, sy - 32, 10, 0, TAU); c.fill();
      c.fillStyle = COLORS[car.k][0]; c.beginPath(); c.moveTo(sx - 4, sy - 24); c.lineTo(sx + 4, sy - 24); c.lineTo(sx, sy - 19); c.fill();
      E.text(String(this.placeOf(car)), sx, sy - 31.5, 12, '#fff', 900);
      c.globalAlpha = 1;
    }
    // 출발 신호 (빨강 3개 → 초록)
    if (s.cd > 0 || s.time < 0.9) {
      const lit = s.cd > 0 ? Math.min(3, 4 - Math.ceil(s.cd)) : 3, go = s.cd <= 0, w = 186, h = 62, x = E.W / 2 - w / 2, y = E.H * 0.26;
      c.fillStyle = 'rgba(16,16,22,.88)'; E.rr(x, y, w, h, 16); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.15)'; c.lineWidth = 2; c.stroke();
      for (let i = 0; i < 3; i++) {
        const on = go || i < lit, col = go ? '#3DDC97' : '#FF4D4D', lx = x + 38 + i * 55, ly = y + h / 2;
        if (on) { c.fillStyle = go ? 'rgba(61,220,151,.3)' : 'rgba(255,77,77,.3)'; c.beginPath(); c.arc(lx, ly, 24, 0, TAU); c.fill(); }
        c.fillStyle = on ? col : '#33333C'; c.beginPath(); c.arc(lx, ly, 17, 0, TAU); c.fill();
        if (on) { c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(lx - 5, ly - 5, 5, 0, TAU); c.fill(); }
      }
      const pop = s.cd > 0 ? 1 + (Math.ceil(s.cd) - s.cd) * 0.25 : 1 + Math.max(0, 0.3 - s.time);
      this.label(c, go ? '출발!' : String(Math.ceil(s.cd)), E.W / 2, y + h + 40, (go ? 40 : 46) * pop, go ? '#7DFFB0' : '#FFFFFF');
    }
    // 속도계 (아래 왼쪽)
    {
      const kmh = Math.round(Math.hypot(me.vx, me.vy) * 0.32), gx = 52, gy = E.bottom - 60, gr = 33, f = Math.min(1, Math.hypot(me.vx, me.vy) / (RACE.vmax * RACE.boostMax)), a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.arc(gx, gy, gr + 8, 0, TAU); c.fill();
      c.lineCap = 'round'; c.lineWidth = 6; c.strokeStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.arc(gx, gy, gr, a0, a1); c.stroke();
      c.strokeStyle = me.boostT > 0 ? (me.boostLv === 2 ? '#FF4D4D' : '#FFD23F') : '#7DE3FF'; c.beginPath(); c.arc(gx, gy, gr, a0, a0 + (a1 - a0) * Math.max(0.01, f)); c.stroke();
      E.text(String(kmh), gx, gy - 2, 21, '#fff', 900);
      E.text('km/h', gx, gy + 16, 9, 'rgba(255,255,255,.7)', 800);
    }
    // 드리프트 게이지 (아래 가운데)
    if (me.drift) {
      const w = 150, h = 13, x = E.W / 2 - w / 2, y = E.bottom - 72, f = Math.min(1, me.charge / RACE.boost[1].need), lv = me.charge >= RACE.boost[1].need ? 2 : me.charge >= RACE.boost[0].need ? 1 : 0;
      c.fillStyle = 'rgba(0,0,0,.5)'; E.rr(x - 3, y - 3, w + 6, h + 6, 9); c.fill();
      c.fillStyle = lv === 2 ? '#FF4D4D' : lv ? '#FFD23F' : '#CCCCCC'; E.rr(x, y, Math.max(h, w * f), h, 6.5); c.fill();
      if (lv === 2) { c.globalAlpha = 0.3 + Math.sin(s.clock * 20) * 0.2; c.fillStyle = '#fff'; E.rr(x, y, w, h, 6.5); c.fill(); c.globalAlpha = 1; }
      c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(x + w * (RACE.boost[0].need / RACE.boost[1].need), y, 2, h);
      this.label(c, lv ? '손을 떼면 부스트!' : '드리프트 중', E.W / 2, y - 15, 14, lv === 2 ? '#FFB0A8' : lv ? '#FFE27A' : '#FFFFFF');
    }
    if (me.wrong > 0.6 && !s.done) { c.fillStyle = 'rgba(200,30,30,.8)'; E.rr(E.W / 2 - 84, E.H * 0.36, 168, 42, 12); c.fill(); E.text('반대 방향!', E.W / 2, E.H * 0.36 + 21, 19, '#fff', 900); }
    // 알림 (바퀴 · 부스트 · 골인) + 아랫줄 (지난 바퀴 시간)
    if (s.msg && s.time - s.msg.at < 1.5) {
      const p = (s.time - s.msg.at) / 1.5, pop = 1 + Math.max(0, 0.25 - p) * 1.6;
      c.globalAlpha = p > 0.7 ? 1 - (p - 0.7) / 0.3 : 1;
      this.label(c, s.msg.t, E.W / 2, E.H * 0.44 - p * 18, 28 * pop, '#FFE27A');
      c.globalAlpha = 1;
    }
    if (s.sub && s.time - s.sub.at < 2.2) { const p = (s.time - s.sub.at) / 2.2; c.globalAlpha = p > 0.75 ? 1 - (p - 0.75) / 0.25 : 1; this.label(c, s.sub.t, E.W / 2, E.H * 0.44 + 30, 15, s.sub.best ? '#7DFFB0' : '#FFFFFF'); c.globalAlpha = 1; }
    // 처음 하는 사람: 출발 신호부터 처음 누를 때까지(출발 뒤 최대 6초) 화면 양쪽에 누를 곳 (2026-11-12 운영 숫자: 시작 22판 중 8판이 10초 안에 그만둠 · 5판은 한 번도 안 누름)
    if (s.tip && !s.done && !s.touched && (s.cd > 0 || s.time < 6)) this.tapZones(c);
    if (s.cd <= 0 && s.time < 5 && !s.done) this.label(c, '왼쪽 · 오른쪽을 눌러 꺾기 · 꾹 누르면 드리프트', E.W / 2, E.bottom - 116, 13, 'rgba(255,255,255,.95)');
    // 골인: 흔들리는 체크 깃발 · 꽃가루
    if (s.done && s.place) {
      const fw = 120, fh = 72, fx0 = E.W / 2 - fw / 2, fy0 = E.H * 0.18, n = 8, m = 5, cw = fw / n, ch = fh / m;
      c.strokeStyle = '#D8D8D8'; c.lineWidth = 4; c.beginPath(); c.moveTo(fx0 - 4, fy0 - 6); c.lineTo(fx0 - 4, fy0 + fh + 40); c.stroke();
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const wv = Math.sin(s.clock * 8 - i * 0.7) * 5 * (i / n); c.fillStyle = (i + j) % 2 ? '#111' : '#FFF'; c.fillRect(fx0 + i * cw, fy0 + j * ch + wv, cw + 0.5, ch + 0.5); }
    }
    for (const q of s.conf) { c.save(); c.translate(q.x, q.y); c.rotate(q.r); c.fillStyle = q.col; c.fillRect(-q.w / 2, -q.h / 2, q.w, q.h * Math.abs(Math.cos(q.r * 1.7))); c.restore(); }
  },
};
