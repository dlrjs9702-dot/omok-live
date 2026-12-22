// 432~438 변신 이동 능력 (사용자 2026-12-15, gamecenter-notes docs/hero-movement-432-438.md): the transforms' moves as numbers and
// steps both the page and the tests use. First numbers -- the user rides them and they are tuned after. Under the heroMove switch
// (off till the device check; the administrator has it). Browser and Node.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HeroMove = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* 아이언맨 (432): 16 m/s in 2 s, 70° a second at most, let go it coasts down 4 m/s² (4 s from the top); the part of the velocity off
     the heading halves each second -- a turn swings out. The engine: 60 s in the air, filled only standing on the ground (20 s) */
  const IRON = Object.freeze({ top: 16, accel: 8, coast: 4, turn: (70 * Math.PI) / 180, slide: 0.5, spin: 2, engineS: 60, fillS: 20, low: 0.2 });
  /* 슈퍼맨 (434): the freest in the air -- 13 m/s in 0.8 s, 200° a second, let go it stops in 0.6 s, no slide (the velocity on the heading); no engine */
  const CAPE = Object.freeze({ top: 13, accel: 13 / 0.8, coast: 13 / 0.6, turn: (200 * Math.PI) / 180, slide: 0, spin: 2 });
  /* 배트맨 (435): the ground's fastest -- 20 m/s in 2.5 s, 90° a second, slides out on a curve; in the swamp it drives on, slower (436 A) */
  const CAR = Object.freeze({ top: 20, accel: 20 / 2.5, coast: 6, turn: Math.PI / 2, slide: 0.5, spin: 2, swamp: 8 });
  /* 캡틴 아메리카 (436): runs 12 m/s anywhere (the tigers' island too, no swamp / slope / crowd slowing), the ability key a dash -- 18 m/s for 1.5 s, once in 5 s */
  const CAP = Object.freeze({ run: 12, dash: 18, dashMs: 1500, everyMs: 5000 });
  const dashOn = (at, now, C = CAP) => now - at < C.dashMs; const dashReady = (at, now, C = CAP) => now - at >= C.everyMs;
  /* 스파이더맨 (437): a swing of T s and D m, its way held -- across the ground D(u - k sin 2πu / 2π): 16 m/s on average, 22 at the
     bottom, 10 at the ends; up from where it starts to the ground + 15 at its end, down through the ground + 2.5 between (the line's
     anchor `rope` over that low point) */
  const SWING = Object.freeze({ T: 3, D: 48, k: 0.375, top: 15, low: 2.5, rope: 18, fall: 9.8 });
  function swingStart(x, z, y, yaw, ground, S = SWING) {
    const hx = Math.sin(yaw); const hz = Math.cos(yaw); const x1 = x + hx * S.D; const z1 = z + hz * S.D; const y1 = ground(x1, z1) + S.top;
    const low = ground(x + (hx * S.D) / 2, z + (hz * S.D) / 2) + S.low; const dip = Math.max(0, (y + y1) / 2 - low);
    return { x, z, y0: y, y1, yaw, dip, anchor: { x: x + (hx * S.D) / 2, z: z + (hz * S.D) / 2, y: Math.max((y + y1) / 2 - dip + S.rope, Math.max(y, y1) + 3) } }; /* (the pivot over both ends too -- a chained swing from high up, or one ending on high ground, never hangs from below) */
  }
  function swingAt(sw, u, S = SWING) {
    const d = S.D * (u - (S.k * Math.sin(2 * Math.PI * u)) / (2 * Math.PI));
    return { x: sw.x + Math.sin(sw.yaw) * d, z: sw.z + Math.cos(sw.yaw) * d, y: sw.y0 + (sw.y1 - sw.y0) * u - sw.dip * Math.sin(Math.PI * u) };
  }
  const SEA_FLOOR = 1; /* (over the sea a flyer stays this far up -- landing there is a fall) */
  /* 439 A 비행 고도 (아이언맨 · 슈퍼맨): a height kept from the sea (absolute y), not the ground's -- rising ground pushes it up to 1 m over
     it (eased, ~0.2 s), SPACE climbs to 12 m over the ground below, over lower ground it holds then glides down 1 m/s to that */
  const ALT = Object.freeze({ top: 12, rise: 3, fall: 4, floor: 1, ease: 0.2, glide: 1 });
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  /* 역분사 멈춤 (사용자 12-21): the reverse key while moving brakes -- to a stop in 0.5 s from the top speed, beyond 150° off the heading */
  const BRAKE = Object.freeze({ s: 0.5, angle: (150 * Math.PI) / 180 });

  /* one frame of a heavy flyer. s = { yaw, speed, vx, vz } (yaw as atan2(x, z)); wish = the way the keys point, or null for none */
  function inertiaStep(s, wish, dt, P = IRON) {
    let { yaw, speed, vx: x0, vz: z0 } = s;
    { const v = Math.hypot(x0, z0); if (v > P.top) { x0 *= P.top / v; z0 *= P.top / v; speed = Math.max(0, x0 * Math.sin(yaw) + z0 * Math.cos(yaw)); } } /* (네온 hero-brake #2: the top lower than it goes -- a slide into the swamp) */
    if (wish != null && speed > 0 && Math.abs(wrap(wish - yaw)) > BRAKE.angle) { /* (사용자 12-21 역분사: the keys the other way while moving -- a hard stop in BRAKE.s, the heading held; stopped, it turns on the spot as hovering) */
      const was = speed; const a = P.top / BRAKE.s; speed = Math.max(0, was - a * dt); const k = speed / was;
      const f = dt > 0 ? (Math.min(dt, was / a) * (1 + k)) / 2 / dt : 0; /* (mx, mz: the frame's mean velocity, to move by -- the same stop at 20 and 144 fps, 네온 hero-brake #1) */
      return { yaw, speed, vx: x0 * k, vz: z0 * k, mx: x0 * f, mz: z0 * f, brake: true };
    }
    if (wish != null) { const d = wrap(wish - yaw); yaw = speed < P.spin ? wish /* (hovering: turns on the spot) */ : wrap(yaw + Math.sign(d) * Math.min(Math.abs(d), P.turn * dt)); speed = Math.min(P.top, speed + P.accel * dt); }
    else speed = Math.max(0, speed - P.coast * dt);
    const hx = Math.sin(yaw); const hz = Math.cos(yaw); const side = (x0 * hz - z0 * hx) * Math.pow(P.slide, dt); /* (along the heading: the speed; across it: what was left, fading) */
    let vx = hx * speed + hz * side; let vz = hz * speed - hx * side;
    const v = Math.hypot(vx, vz); if (v > P.top) { vx *= P.top / v; vz *= P.top / v; speed = Math.max(0, vx * hx + vz * hz); /* (네온 785 #1: the speed along the heading cut with it -- else letting go coasts down from the top, not from what is left) */ } /* (사용자 12-21: a turn or the reverse key added the slide on top of the full speed -- 28 m/s for 아이언맨's 16; never over the top) */
    return { yaw, speed, vx, vz };
  }

  /* one frame of the height: abs = y now, g = the ground (the sea's top over water); climb / down = SPACE / Shift (or the engine out) */
  function altStep(abs, g, dt, climb, down, A = ALT) {
    let a = abs + ((climb ? A.rise : 0) - (down ? A.fall : 0)) * dt;
    const top = g + A.top; if (a > top) a = Math.min(a, Math.max(top, abs - A.glide * dt));
    const floor = g + A.floor; if (!down && a < floor) a += (floor - a) * (1 - Math.exp(-dt / A.ease));
    return Math.max(g, a);
  }

  /* the engine, 0..1: down while flying, up only while standing on the ground, as is otherwise */
  const engineStep = (e, dt, flying, grounded, P = IRON) => (flying ? Math.max(0, e - dt / P.engineS) : grounded ? Math.min(1, e + dt / P.fillS) : e);

  /* the nearest spot ok(x, z) says one may stand on, in rings out from (x, z) -- then 2 m further in along that way if that is ok too */
  function nearestShore(x, z, ok, maxR = 600, step = 2, angles = 48) {
    for (let r = step; r <= maxR; r += step) {
      for (let k = 0; k < angles; k += 1) {
        const a = (k / angles) * Math.PI * 2; const c = Math.cos(a); const s = Math.sin(a);
        if (!ok(x + c * r, z + s * r)) continue;
        const inR = ok(x + c * (r + 2), z + s * (r + 2)) ? r + 2 : r;
        return { x: Math.round((x + c * inR) * 100) / 100, z: Math.round((z + s * inR) * 100) / 100 };
      }
    }
    return null;
  }

  return { IRON, CAPE, CAR, CAP, BRAKE, wrap, dashOn, dashReady, SWING, swingStart, swingAt, SEA_FLOOR, ALT, altStep, inertiaStep, engineStep, nearestShore };
}));
