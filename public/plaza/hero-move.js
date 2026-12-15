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
  const IRON = Object.freeze({ top: 16, accel: 8, coast: 4, turn: (70 * Math.PI) / 180, slide: 0.5, engineS: 60, fillS: 20, low: 0.2 });
  const SEA_FLOOR = 1; /* (over the sea a flyer stays this far up -- landing there is a fall) */
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  /* one frame of a heavy flyer. s = { yaw, speed, vx, vz } (yaw as atan2(x, z)); wish = the way the keys point, or null for none */
  function inertiaStep(s, wish, dt, P = IRON) {
    let { yaw, speed } = s;
    if (wish != null) { const d = wrap(wish - yaw); yaw = wrap(yaw + Math.sign(d) * Math.min(Math.abs(d), P.turn * dt)); speed = Math.min(P.top, speed + P.accel * dt); }
    else speed = Math.max(0, speed - P.coast * dt);
    const tx = Math.sin(yaw) * speed; const tz = Math.cos(yaw) * speed; const k = Math.pow(P.slide, dt);
    return { yaw, speed, vx: tx + (s.vx - tx) * k, vz: tz + (s.vz - tz) * k };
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

  return { IRON, SEA_FLOOR, inertiaStep, engineStep, nearestShore };
}));
