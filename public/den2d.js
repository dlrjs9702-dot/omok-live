// D2 도박장 2D 게임 창 (assets 190, 결정 159A · 160): one canvas over the table's window -- the felt, the game's picture, the
// frame (9-slice 64); the server's outcome played on it (the slot's reels, the cup and its dice, the wheel and its ball, the
// card turned). Pictures only: what is won is the server's, as before.
(function () {
  'use strict';
  const BASE = '/assets/island/den-2d/';
  const A = {
    common: { window_frame: [0, 0, 720, 900], felt_tile: [722, 0, 512, 512], chip_blue: [622, 902, 96, 96], chip_cream: [720, 902, 96, 96], chip_green: [818, 902, 96, 96], chip_red: [916, 902, 96, 96] },
    slot: { reel_strip: [0, 0, 150, 900], slot_cabinet: [152, 0, 640, 520], payline_glow: [0, 902, 600, 60], sparkle: [1706, 0, 64, 64] },
    dice: { cup_0: [0, 0, 260, 300], cup_1: [262, 0, 260, 300], cup_2: [524, 0, 260, 300], ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`die_${n}`, [786 + 122 * (n - 1), 0, 120, 120]])), ...Object.fromEntries([0, 1, 2, 3].map((k) => [`die_roll_${k}`, [1518 + 122 * k, 0, 120, 120]])) },
    roulette: { wheel: [0, 0, 600, 600], turret: [602, 0, 240, 240], ball: [844, 0, 40, 40] },
    cards: { card_back: [0, 0, 200, 290], card_face: [202, 0, 200, 290], ...Object.fromEntries([0, 1, 2, 3, 4].map((k) => [`card_turn_${k}`, [404 + 202 * k, 0, 200, 290]])), suit_club: [1414, 0, 64, 64], suit_diamond: [1480, 0, 64, 64], suit_heart: [1546, 0, 64, 64], suit_spade: [1612, 0, 64, 64] },
  };
  const imgs = {};
  const img = (g) => { if (!imgs[g]) { const i = new Image(); i.src = `${BASE}${g}.png`; imgs[g] = i; } return imgs[g]; };
  const SHEET = { slots: 'slot', dice: 'dice', roulette: 'roulette', hilo: 'cards' };
  const W = 600; const H = 380; // (the drawing's own size; the canvas fills its width)
  const RANK = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const SUIT = ['spade', 'heart', 'club', 'diamond']; // (odd ranks red, as the 3D table's card)
  const ease = (k) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

  function open(game, state = {}) {
    const canvas = document.createElement('canvas'); canvas.className = 'denView'; canvas.dataset.game = game; canvas.width = W * 2; canvas.height = H * 2;
    const g = canvas.getContext('2d'); g.scale(2, 2);
    const sheet = SHEET[game]; img('common'); img(sheet);
    const put = (grp, name, x, y, w, h) => { const r = A[grp][name]; const i = img(grp === 'common' ? 'common' : sheet); if (!i.complete || !i.naturalWidth) return; g.drawImage(i, r[0], r[1], r[2], r[3], x, y, w ?? r[2], h ?? r[3]); };
    let felt = null;
    const view = { game, anim: null, shown: state.shown || 7, reels: [0, 1, 2], dice: [1, 2, 3], n: 0, wheel: 0, done: 0 };
    function frame() { // 9-slice 64 (corners kept, edges stretched), drawn at half size
      const i = img('common'); if (!i.complete || !i.naturalWidth) return; const [fx, fy, fw, fh] = A.common.window_frame; const s = 64; const d = 32;
      const cols = [[0, s, 0, d], [s, fw - 2 * s, d, W - 2 * d], [fw - s, s, W - d, d]]; const rows = [[0, s, 0, d], [s, fh - 2 * s, d, H - 2 * d], [fh - s, s, H - d, d]];
      for (const [sx, sw, dx, dw] of cols) for (const [sy, sh, dy, dh] of rows) if (!(sw === fw - 2 * s && sh === fh - 2 * s)) g.drawImage(i, fx + sx, fy + sy, sw, sh, dx, dy, dw, dh);
    }
    function back() {
      const i = img('common');
      if (!felt && i.complete && i.naturalWidth) { const c = document.createElement('canvas'); const [x, y, w, h] = A.common.felt_tile; c.width = w; c.height = h; c.getContext('2d').drawImage(i, x, y, w, h, 0, 0, w, h); felt = g.createPattern(c, 'repeat'); }
      g.fillStyle = felt || '#1d4a35'; g.save(); g.scale(0.5, 0.5); g.fillRect(0, 0, W * 2, H * 2); g.restore();
    }
    // the games, at time t (ms since the play began; null: at rest)
    function slots(t) {
      const cw = 350; const ch = 284; const cx = (W - cw) / 2; const cy = 28; const k = cw / 640; // (the cabinet's reel windows, in its own px)
      const wins = [[82, 160, 140, 240], [250, 160, 140, 240], [418, 160, 140, 240]];
      wins.forEach(([wx, wy, ww, wh], r) => {
        const stop = 1000 + 400 * r; const sym = view.reels[r]; const cell = ww * k; // (a symbol's height drawn = the window's width)
        let off = (75 + 150 * sym) / 150 * cell; // (the symbol's middle at the window's middle)
        if (t != null && t < stop) off += (1 - ease(t / stop)) * cell * 6 * (3 + r);
        const x = cx + wx * k; const y = cy + wy * k; const h = wh * k; const strip = cell * 6;
        g.save(); g.beginPath(); g.rect(x, y, cell, h); g.clip();
        let top = y + h / 2 - (off % strip); while (top > y) top -= strip;
        for (let yy = top; yy < y + h; yy += strip) put('slot', 'reel_strip', x, yy, cell, strip);
        g.restore();
      });
      put('slot', 'slot_cabinet', cx, cy, cw, ch);
      const win = t == null || t > 1900; const r = view.reels;
      if (win && r[0] === r[1] && r[1] === r[2]) {
        put('slot', 'payline_glow', cx + 30 * k, cy + (280 - 30) * k, 580 * k, 60 * k);
        if (t != null) for (let s = 0; s < 6; s += 1) { const a = (t / 300 + s) % 6; put('slot', 'sparkle', cx + 40 + s * 60, cy + 20 + Math.sin(a) * 15, 32, 32); }
        if (t != null) for (let s = 0; s < 10; s += 1) { const k = Math.min(1, Math.max(0, (t - 1900 - s * 60) / 600)); if (k > 0) put('common', ['chip_red', 'chip_blue', 'chip_cream', 'chip_green'][s % 4], W / 2 - 13 + (s - 4.5) * 44 * k, cy + ch - 40 + k * 52, 26, 26); } /* (a big win: the chips spill out of the tray) */
      }
    }
    function dice(t) {
      const cupAt = [90, 110, 150, 173];
      if (t != null && t < 650) { const f = Math.floor(t / 110) % 4; put('dice', ['cup_1', 'cup_2', 'cup_1', 'cup_2'][f], ...cupAt); return; }
      const lift = t == null ? 1 : ease((t - 650) / 250); put('dice', 'cup_0', cupAt[0], cupAt[1] - 60 * lift, cupAt[2], cupAt[3]);
      view.dice.forEach((v, i) => { const x = 300 + i * 80; const y = 140 + (i % 2) * 40; const rolling = t != null && t < 1050; put('dice', rolling ? `die_roll_${Math.floor(t / 70 + i) % 4}` : `die_${v}`, x, y, 64, 64); });
    }
    function roulette(t) {
      const size = 300; const x = (W - size) / 2; const y = 30; const c = [x + size / 2, y + size / 2]; const pocket = (2 * Math.PI) / 19;
      const turn = t == null ? 0 : (1 - ease(t / 2500)) * Math.PI * 6; const w = view.wheel + turn;
      g.save(); g.translate(...c); g.rotate(w); put('roulette', 'wheel', -size / 2, -size / 2, size, size); put('roulette', 'turret', -60, -60, 120, 120); g.restore();
      const end = w + (view.n + 0.5) * pocket; // (pocket k: clockwise from 12 o'clock -- the canvas's angle is clockwise too)
      const ballA = t == null ? end : end - (1 - ease(t / 2500)) * Math.PI * 10; const rr = (t == null || t > 2200 ? 175 : 248 - 73 * ease((t - 1700) / 500)) * (size / 600);
      put('roulette', 'ball', c[0] + rr * Math.sin(ballA) - 10, c[1] - rr * Math.cos(ballA) - 10, 20, 20);
    }
    function card(x, y, rank) {
      put('cards', 'card_face', x, y, 120, 174); g.fillStyle = rank % 2 ? '#a31f2b' : '#1d1d24'; g.font = '700 22px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(RANK[rank] || '?', x + 12, y + 30);
      g.textAlign = 'right'; g.fillText(RANK[rank] || '?', x + 108, y + 160); put('cards', `suit_${SUIT[rank % 4]}`, x + 36, y + 63, 48, 48);
    }
    function hilo(t) {
      const L = [170, 60]; const R = [310, 60];
      card(...L, view.shown);
      if (t == null) { put('cards', 'card_back', ...R, 120, 174); return; }
      const f = Math.floor((t - 200) / 90); if (t < 200 || f < 0) put('cards', 'card_back', ...R, 120, 174); else if (f < 5) put('cards', `card_turn_${f}`, ...R, 120, 174); else card(...R, view.next);
    }
    const GAMES = { slots, dice, roulette, hilo };
    function draw(now) {
      const t = view.anim ? Math.max(0, now - view.anim) : null; /* (a frame's time may be a hair before play()'s performance.now()) */ canvas.dataset.frames = Number(canvas.dataset.frames || 0) + 1; g.clearRect(0, 0, W, H); back(); GAMES[game](t); frame();
      if (view.anim && t > view.done) { view.anim = null; if (game === 'roulette') view.wheel = (view.wheel % (2 * Math.PI)); if (game === 'hilo') view.shown = view.next; requestAnimationFrame(draw); } /* (one more frame at rest: the card turned becomes the one shown) */
      if (view.anim || !view.ready) requestAnimationFrame(draw);
    }
    // the pictures may come a moment after: drawn again once they are in
    Promise.all(['common', sheet].map((n) => (img(n).complete ? null : new Promise((ok) => { img(n).addEventListener('load', ok, { once: true }); img(n).addEventListener('error', ok, { once: true }); })))).then(() => { view.ready = true; requestAnimationFrame(draw); });
    requestAnimationFrame(draw);
    return {
      canvas,
      ms: { slots: 2100, dice: 1050, roulette: 2500, hilo: 750 }[game],
      play(o) { // (the server's outcome)
        if (game === 'slots') view.reels = o.reels.slice(); if (game === 'dice') view.dice = o.dice.slice(); if (game === 'roulette') view.n = o.n; if (game === 'hilo') { view.shown = o.shown ?? view.shown; view.next = o.next; }
        view.done = this.ms + (game === 'slots' && o.reels[0] === o.reels[1] && o.reels[1] === o.reels[2] ? 1100 : 0); view.anim = performance.now(); requestAnimationFrame(draw);
      },
      busy: () => Boolean(view.anim),
    };
  }
  globalThis.DenView = { open };
})();
