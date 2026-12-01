// 총알 피하기: 1943 같은 옛날 비행기 슈팅의 반대 — 나는 쏘지 않고, 몰려오는 적 비행기가 쏘는 총알을 피하기만 한다
// · 맞는 곳은 비행기 가운데의 작은 흰 점 하나 (총알 피하기 게임의 약속) · 적 비행기 몸통에 부딪혀도 끝
// · 점수: 버틴 시간(1초 10점) + 총알을 아슬아슬하게 스치면(맞지 않고 가까이) 한 발마다 보너스
// · 적 4종: 전투기(조준 사격 → 3갈래) · 가로지르는 비행기(줄줄이 떨어뜨림) · 포함(멈춰서 원형 사격) · 폭격기(일정 시간마다 · 소용돌이 탄막)
// · 바다 위를 나는 배경: 물결 · 섬 · 옅은 구름(총알을 가리지 않게 비행기 아래로)
import { E } from '../engine.js';
import { clamp, rand, dist } from '../util.js';

// 규칙 숫자 (안내 글 · 시험이 같이 쓴다)
export const BD = {
  perSec: 10, // 1초 버티면 10점
  graze: 5, // 총알을 스치면 한 발마다 +5점
  hitR: 4, // 맞는 판정: 가운데 흰 점의 반지름
  grazeR: 22, // 스침 판정: 가운데에서 이 거리 안을 지나가면
  bossEvery: 45, // 폭격기가 나오는 간격(초)
  inv: 2, // 이어하기 뒤 무적(초)
  sweepT: 15, gunT: 30, spreadT: 20, // 가로지르는 비행기 · 포함 · 3갈래 사격이 나오기 시작하는 시각(보통 기준 초)
  // 난이도: 총알 빠르기 · 적이 나오는 빠르기 배수 · 시작 시각(어려움은 20초 지난 상태로 시작)
  lv: { easy: { speed: 0.8, rate: 0.7, t0: 0 }, normal: { speed: 1, rate: 1, t0: 0 }, hard: { speed: 1.15, rate: 1.25, t0: 20 } },
};
// 비행기가 갈 수 있는 곳: 옆 가장자리 · 바닥에서 조금 띄운다 — 손가락이 화면 끝에서 시작하면 휴대폰 제스처(뒤로 가기 · 홈)가 되어
// 화면이 통째로 밀린다 (제스처 내비게이션 폰 · S25 제보 2026-11-07 · 예전 옆 16 · 바닥 24)
const SIDE = 36, FLOOR = 60;
const C = { bullet: '#FF8A3D', big: '#FF4D6D', glow: '#FFB070', foe: '#6E8C4A', foe2: '#9C7A4C', boss: '#5A5F7A', me: '#E8EEF6' };

let s;

export default {
  id: 'bullets', name: '총알 피하기', cat: 'action',
  color: '#3D8BFF', c2: '#1BC6B4', c3: '#0B2A5E',
  tagline: '적 비행기가 쏘는 총알을 끝까지 피하세요',
  howto: [['drag', '화면 아무 곳이나 드래그하면 비행기가 따라 움직여요'], ['avoid', '총알에 비행기 가운데 흰 점이 맞으면 끝 · 적 비행기에 부딪혀도 끝'], ['bolt', '총알을 아슬아슬하게 스치면 보너스 점수 · 45초마다 폭격기가 나타나요']],
  bg: '#0B3D6E',
  levels: true, levelLegacy: 'normal',
  levelNote: '쉬움: 총알이 느리고 적이 천천히 나와요 · 어려움: 총알이 빠르고 처음부터 적이 많아요 — 난이도마다 최고 기록과 랭킹이 따로예요',
  get _s() { return s; }, // 자동 시험용

  init() {
    s = { L: BD.lv[E.level] || BD.lv.normal, x: E.W / 2, y: E.bottom - 110, bullets: [], foes: [], acc: 0, graze: 0, bosses: 0, inv: 0, dead: false,
      next: { fighter: 1.0, sweep: 6, gun: 8 }, bossAt: BD.bossEvery, waves: [], isles: [], clouds: [], spark: [], muzzle: [], trail: [] };
    for (let i = 0; i < 40; i++) s.waves.push({ x: rand(0, E.W), y: rand(0, E.H), w: rand(10, 26) });
    for (let i = 0; i < 2; i++) s.isles.push(this.isle(rand(0, E.H)));
    for (let i = 0; i < 4; i++) s.clouds.push(this.cloud(rand(0, E.H)));
    if (s.L.t0) s.bossAt = BD.bossEvery - (s.L.t0 % BD.bossEvery);
  },
  layout() { s.x = clamp(s.x, SIDE, E.W - SIDE); s.y = clamp(s.y, E.top + 60, E.bottom - FLOOR); },
  isle(y) { return { x: rand(30, E.W - 30), y, r: rand(28, 60), seed: Math.random() * 9 }; },
  cloud(y) { return { x: rand(-40, E.W + 40), y, r: rand(40, 80), a: rand(0.08, 0.15) }; },

  move(x, y, dx, dy, id) {
    if (id !== E.pointer.id) return;
    s.x = clamp(s.x + dx * 1.25, SIDE, E.W - SIDE);
    s.y = clamp(s.y + dy * 1.25, E.top + 60, E.bottom - FLOOR);
  },

  tt() { return s.L.t0 + E.t; },
  /** 총알 빠르기 배수 (시간이 지날수록 조금씩 · 상한 있음) */
  spd() { return s.L.speed * Math.min(1.6, 1 + this.tt() / 150); },
  // 이어하기: 화면의 총알과 가까운 적을 치우고 잠깐 무적
  noRevive() { /* (게임 아일랜드 1.10.460: 이어하기 없음) */
    for (const b of s.bullets) if (Math.random() < 0.3) E.burst(b.x, b.y, C.bullet, 2, 90, 2);
    s.bullets = []; s.foes = s.foes.filter((f) => f.kind === 'boss' || dist(f.x, f.y, s.x, s.y) > 160);
    s.dead = false; s.inv = BD.inv;
    E.flash('#7FD3FF', 0.25); E.sfx.goal();
  },

  shoot(x, y, ang, v, big = false) {
    const sp = v * this.spd();
    s.bullets.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, r: big ? 7 : 5, big, grazed: false });
    if (s.muzzle.length < 40) s.muzzle.push({ x, y, t: 0.09 });
  },
  aim(x, y) { return Math.atan2(s.y - y, s.x - x); },

  spawn(kind) {
    const tt = this.tt();
    if (kind === 'fighter') {
      s.foes.push({ kind, x: rand(30, E.W - 30), y: E.top - 30, vx: rand(-30, 30), vy: rand(110, 150), r: 15, fire: rand(0.5, 0.9), shots: tt > BD.spreadT ? 2 : 1, spread: tt > BD.spreadT && Math.random() < 0.6 });
    } else if (kind === 'sweep') {
      const left = Math.random() < 0.5;
      s.foes.push({ kind, x: left ? -30 : E.W + 30, y: rand(E.top + 70, E.top + E.H * 0.3), vx: (left ? 1 : -1) * rand(120, 160), vy: 0, r: 15, fire: 0.4 });
    } else if (kind === 'gun') {
      s.foes.push({ kind, x: rand(70, E.W - 70), y: E.top - 40, vx: 0, vy: 90, r: 24, stop: rand(E.top + 90, E.top + 160), stay: 3.6, fire: 0.6, rot: rand(0, 6) });
    } else if (kind === 'boss') {
      s.foes.push({ kind, x: E.W / 2, y: E.top - 70, vx: 0, vy: 60, r: 40, stop: E.top + 120, stay: 9, fire: 1, rot: 0, aimT: 1.5 });
      E.banner('폭격기 출현!', 'bolt', 1500); E.sfx.beep?.();
    }
  },

  update(dt) {
    const k = E.keys, slow = k.Shift ? 0.45 : 1;
    if (s.inv > 0) s.inv -= dt;
    if (k.ArrowLeft || k.a) s.x -= 380 * slow * dt;
    if (k.ArrowRight || k.d) s.x += 380 * slow * dt;
    if (k.ArrowUp || k.w) s.y -= 380 * slow * dt;
    if (k.ArrowDown || k.s) s.y += 380 * slow * dt;
    this.layout();

    // 배경: 물결 · 섬 · 구름이 아래로 흐른다 (멀리 있는 것일수록 느리게)
    for (const w of s.waves) { w.y += 40 * dt; if (w.y > E.H + 10) { w.y = -10; w.x = rand(0, E.W); } }
    for (const i of s.isles) if ((i.y += 55 * dt) > E.H + i.r * 2) Object.assign(i, this.isle(-i.r * 2 - rand(0, 300)));
    for (const c of s.clouds) if ((c.y += 120 * dt) > E.H + c.r * 2) Object.assign(c, this.cloud(-c.r * 2 - rand(0, 200)));

    // 점수: 1초 버틸 때마다 10점 (0.1초마다 올리면 점수 칸이 쉬지 않고 튄다)
    s.acc += dt;
    while (s.acc >= 1) { s.acc -= 1; E.add(BD.perSec); }
    E.hud({ right: Math.floor(E.t) + '초' });

    // 적 나오기
    const tt = this.tt(), boss = s.foes.some((f) => f.kind === 'boss');
    s.next.fighter -= dt * s.L.rate * (boss ? 0.5 : 1);
    if (s.next.fighter <= 0) { this.spawn('fighter'); s.next.fighter = Math.max(0.4, 1.1 - tt * 0.013); }
    if (tt > BD.sweepT) { s.next.sweep -= dt * s.L.rate; if (s.next.sweep <= 0) { this.spawn('sweep'); s.next.sweep = rand(5.5, 8.5); } }
    if (tt > BD.gunT && !boss) { s.next.gun -= dt * s.L.rate; if (s.next.gun <= 0) { this.spawn('gun'); s.next.gun = rand(9, 13); } }
    s.bossAt -= dt;
    if (s.bossAt <= 0) { this.spawn('boss'); s.bossAt = BD.bossEvery; }

    // 적 움직이기 · 쏘기
    for (const f of s.foes) {
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.kind === 'fighter') {
        f.fire -= dt;
        if (f.fire <= 0 && f.shots > 0 && f.y > E.top + 20) {
          f.shots--; f.fire = 0.9;
          const a = this.aim(f.x, f.y);
          if (f.spread) for (const o of [-0.26, 0, 0.26]) this.shoot(f.x, f.y + 10, a + o, 165);
          else this.shoot(f.x, f.y + 10, a, 185);
        }
        if (f.y > E.H + 40) f.gone = true;
      } else if (f.kind === 'sweep') {
        f.fire -= dt;
        if (f.fire <= 0 && f.x > 10 && f.x < E.W - 10) { f.fire = 0.38; this.shoot(f.x, f.y + 8, Math.PI / 2 + (s.x - f.x) * 0.0006, 150); }
        if (f.x < -50 || f.x > E.W + 50) f.gone = true;
      } else {
        // 포함 · 폭격기: 자리까지 내려와 머물며 쏘고, 시간이 다 되면 위로 떠난다
        if (f.vy > 0 && f.y >= f.stop) { f.y = f.stop; f.vy = 0; }
        if (f.vy === 0) {
          f.stay -= dt; f.fire -= dt;
          if (f.kind === 'gun' && f.fire <= 0) {
            f.fire = 1.15; f.rot += 0.35;
            const n = 12;
            for (let i = 0; i < n; i++) this.shoot(f.x, f.y, f.rot + (i / n) * Math.PI * 2, 120);
          }
          if (f.kind === 'boss') {
            if (f.fire <= 0) { f.fire = 0.16; f.rot += 0.42; for (const o of [0, Math.PI]) this.shoot(f.x, f.y + 10, f.rot + o, 135, true); }
            f.aimT -= dt;
            if (f.aimT <= 0) { f.aimT = 2; const a = this.aim(f.x, f.y); for (const o of [-0.4, -0.2, 0, 0.2, 0.4]) this.shoot(f.x, f.y + 20, a + o, 175); }
          }
          if (f.stay <= 0) f.vy = -70;
        }
        if (f.vy < 0 && f.y < E.top - 80) { f.gone = true; if (f.kind === 'boss') s.bosses++; }
      }
    }
    s.foes = s.foes.filter((f) => !f.gone);

    // 총알 움직이기 · 스침 · 맞음
    const safe = s.inv > 0 || s.dead;
    for (const b of s.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < -20 || b.x > E.W + 20 || b.y < E.top - 60 || b.y > E.H + 20) { b.gone = true; continue; }
      if (safe) continue;
      const d = dist(b.x, b.y, s.x, s.y);
      if (d < BD.hitR + b.r * 0.8) return this.die();
      if (!b.grazed && d < BD.grazeR + b.r) {
        b.grazed = true; s.graze++;
        E.add(BD.graze, s.x + 14, s.y - 18, '#9EF0FF');
        s.spark.push({ x: (b.x + s.x) / 2, y: (b.y + s.y) / 2, t: 0.25 });
        E.sfx.graze?.();
      }
    }
    s.bullets = s.bullets.filter((b) => !b.gone);
    for (const p of s.spark) p.t -= dt;
    s.spark = s.spark.filter((p) => p.t > 0);
    for (const m of s.muzzle) m.t -= dt;
    s.muzzle = s.muzzle.filter((m) => m.t > 0);
    // 비행운: 내 비행기 날개 끝에서 흰 줄이 흘러 내려감
    for (const p of s.trail) { p.y += 260 * dt; p.t -= dt; }
    if (!s.dead) s.trail.push({ x: s.x - 15, y: s.y + 6, t: 0.35 }, { x: s.x + 15, y: s.y + 6, t: 0.35 });
    s.trail = s.trail.filter((p) => p.t > 0);
    if (!safe) for (const f of s.foes) if (dist(f.x, f.y, s.x, s.y) < f.r * 0.7 + 6) return this.die();
  },

  die() {
    s.dead = true;
    E.burst(s.x, s.y, '#FFD35C', 40, 420, 5); E.burst(s.x, s.y, '#fff', 20, 260, 3);
    E.shake(16); E.flash('#FF5A79', 0.3); E.sfx.hit(); E.haptic('heavy');
    E.end(null, { stats: [['버틴 시간', E.t.toFixed(1) + '초'], ['스친 총알', s.graze + '발'], ['지나간 폭격기', s.bosses + '대']] });
  },

  // ---------- 그리기 ----------
  plane(c, x, y, sz, col, down, kind) {
    // 위에서 본 프로펠러 비행기 (down: 아래쪽을 보고 날아옴) · 프로펠러가 돈다
    c.save(); c.translate(x, y); if (down) c.rotate(Math.PI);
    const k = sz / 16, dark = 'rgba(0,0,0,.28)';
    c.fillStyle = 'rgba(0,0,0,.22)';
    c.beginPath(); c.ellipse(7 * k, 12 * k, 17 * k, 7 * k, 0, 0, 6.283); c.fill();
    // 날개 · 꼬리 · 몸통
    c.fillStyle = col;
    c.beginPath(); c.moveTo(-18 * k, -1 * k); c.quadraticCurveTo(0, -4 * k, 18 * k, -1 * k); c.lineTo(16 * k, 5 * k); c.lineTo(-16 * k, 5 * k); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-7.5 * k, 11 * k); c.lineTo(7.5 * k, 11 * k); c.lineTo(6 * k, 15.5 * k); c.lineTo(-6 * k, 15.5 * k); c.closePath(); c.fill();
    E.rr(-3 * k, -15 * k, 6 * k, 31 * k, 3 * k); c.fill();
    c.fillStyle = dark; c.fillRect(-16 * k, 3 * k, 32 * k, 2 * k);
    if (kind === 'boss' || kind === 'gun') {
      for (const ex of kind === 'boss' ? [-11, -5, 5, 11] : [-8, 8]) {
        c.fillStyle = dark; E.rr((ex - 2) * k, -7 * k, 4 * k, 10 * k, 2 * k); c.fill();
        c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.2 * k; const a = E.t * 40 + ex;
        c.beginPath(); c.moveTo((ex - Math.cos(a) * 4) * k, -8 * k - Math.sin(a) * 0.8 * k); c.lineTo((ex + Math.cos(a) * 4) * k, -8 * k + Math.sin(a) * 0.8 * k); c.stroke();
      }
    }
    // 날개 표시 (적: 빨간 원 · 나: 파란 별)
    if (down) { c.fillStyle = '#E8364F'; for (const wx of [-11, 11]) { c.beginPath(); c.arc(wx * k, 1.6 * k, 2.6 * k, 0, 6.283); c.fill(); } }
    else { c.fillStyle = '#3D7BFF'; for (const wx of [-11, 11]) { c.beginPath(); c.arc(wx * k, 1.6 * k, 2.8 * k, 0, 6.283); c.fill(); } c.fillStyle = '#fff'; for (const wx of [-11, 11]) { c.beginPath(); c.arc(wx * k, 1.6 * k, 1.1 * k, 0, 6.283); c.fill(); } }
    // 조종석
    c.fillStyle = down ? '#2B3A4A' : '#7FD3FF'; c.beginPath(); c.ellipse(0, -5 * k, 2.2 * k, 3.4 * k, 0, 0, 6.283); c.fill();
    // 프로펠러 (돌아가는 두 날)
    const a = E.t * 46 + x * 0.1;
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.6 * k;
    c.beginPath(); c.moveTo(-Math.cos(a) * 6 * k, -16.5 * k - Math.sin(a) * k); c.lineTo(Math.cos(a) * 6 * k, -16.5 * k + Math.sin(a) * k); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.ellipse(0, -16.5 * k, 6.5 * k, 1.8 * k, 0, 0, 6.283); c.fill();
    c.restore();
  },

  draw(c) {
    // 바다
    const g = c.createLinearGradient(0, 0, 0, E.H); g.addColorStop(0, '#0B3D6E'); g.addColorStop(1, '#0E5A8A');
    c.fillStyle = g; c.fillRect(0, 0, E.W, E.H);
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 2;
    for (const w of s.waves) { c.beginPath(); c.moveTo(w.x, w.y); c.quadraticCurveTo(w.x + w.w / 2, w.y - 4, w.x + w.w, w.y); c.stroke(); }
    for (const i of s.isles) {
      c.fillStyle = '#E3C98A'; c.beginPath(); c.ellipse(i.x, i.y, i.r * 1.15, i.r * 0.85, i.seed, 0, 6.283); c.fill();
      c.fillStyle = '#4E9A4A'; c.beginPath(); c.ellipse(i.x, i.y, i.r * 0.9, i.r * 0.62, i.seed, 0, 6.283); c.fill();
      c.fillStyle = '#3C7D3A'; c.beginPath(); c.ellipse(i.x + i.r * 0.2, i.y - i.r * 0.1, i.r * 0.4, i.r * 0.3, i.seed, 0, 6.283); c.fill();
    }
    // 구름 (옅게 · 비행기와 총알 아래로 흘러감 — 총알을 가리지 않게)
    for (const cl of s.clouds) {
      c.fillStyle = `rgba(255,255,255,${cl.a})`;
      for (const [ox, oy, rr] of [[0, 0, 1], [-0.6, 0.15, 0.7], [0.6, 0.2, 0.75], [0.1, -0.35, 0.6]]) { c.beginPath(); c.arc(cl.x + ox * cl.r, cl.y + oy * cl.r, rr * cl.r, 0, 6.283); c.fill(); }
    }
    // 비행운
    for (const p of s.trail) { c.globalAlpha = (p.t / 0.35) * 0.45; c.fillStyle = '#fff'; c.fillRect(p.x - 1, p.y, 2, 9); }
    c.globalAlpha = 1;
    // 적
    for (const f of s.foes) {
      const col = f.kind === 'boss' ? C.boss : f.kind === 'gun' ? C.foe2 : C.foe;
      this.plane(c, f.x, f.y, f.kind === 'boss' ? 58 : f.kind === 'gun' ? 34 : 20, col, true, f.kind);
      if (f.kind === 'sweep') { c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(f.x - 20, f.y - 1, 40, 2); }
    }
    // 총알
    for (const m of s.muzzle) { c.globalAlpha = m.t / 0.09; E.glow(m.x, m.y, 16, '#FFE27A', 0.9); }
    c.globalAlpha = 1;
    for (const b of s.bullets) {
      // 맞는 크기(b.r)보다 조금 크게 그려서 잘 보이게
      const R = b.r * 1.35;
      E.glow(b.x, b.y, R * 3, b.big ? C.big : C.glow, 0.6);
      c.fillStyle = b.big ? C.big : C.bullet; c.beginPath(); c.arc(b.x, b.y, R, 0, 6.283); c.fill();
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = '#FFF6E6'; c.beginPath(); c.arc(b.x, b.y, R * 0.45, 0, 6.283); c.fill();
    }
    for (const p of s.spark) { c.globalAlpha = p.t / 0.25; E.glow(p.x, p.y, 14, '#9EF0FF', 0.9); }
    c.globalAlpha = 1;
    // 내 비행기 + 맞는 곳(흰 점) · 무적이면 깜빡임
    if (!s.dead && !(s.inv > 0 && Math.floor(s.inv * 10) % 2)) {
      this.plane(c, s.x, s.y, 21, C.me, false, 'me');
      c.strokeStyle = 'rgba(255,90,121,.9)'; c.lineWidth = 2;
      c.beginPath(); c.arc(s.x, s.y, BD.hitR + 2.5, 0, 6.283); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x, s.y, BD.hitR, 0, 6.283); c.fill();
    }
  },
};
