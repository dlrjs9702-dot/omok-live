// v1.10.0 게임 아일랜드 지형: the walkable island around the central plaza. A natural coastline (bays, a cape, beaches,
// north cliffs, a harbour with a pier and a breakwater), water that starts at the plaza fountain and winds to the sea in
// four streams with small bridges where the walks cross them, curved walks to each area, hills, woods and a pond.
// Everything is generated once from fixed numbers (no assets, no randomness between visits) so every player walks the
// same island; the map board draws the same shapes. Later land reclamation changes coastR() and the map follows.
import * as THREE from '/vendor/three/three.module.js';
import { seeThrough, SEE_IDS, SEE_CLIFF_IDS } from './see-through.js'; // (1.10.369 §6: the stand-in trees and bushes too)

// v1.10.7: the island's shape lives in island-terrain.js (loaded before the app; the server uses the same file).
const T = globalThis.IslandTerrain;
export const { coastR, PLAZA_R, AREAS, SPOTS, COTTAGES, RESERVED_LOTS, STATUE_SPOTS, SPAWN, walkable, ISLAND_RADIUS, nature } = T;
const { RIVER_WIDE, riverExtra, BUILDINGS, TAU, wrap, smooth, lerp, coastDist, cliffAt, PLAZA_H, POND, STREAMS, STREAM_HALF, streamCurves, walkCurves, streamDist, walkDist, PADS, land, ground, bridges, onBridge, deckAt, bayR, PIER, BREAKWATER } = T;

// v1.10.73 길 3단계: 마을 길 (the hall, the shop street, and the climb and harbour walks within TOWN_R of the plaza),
// 산책로 (the ring, those two walks beyond the town), 오솔길 (the nature area, the gazebo)
const TOWN_R = 32;
const tierAt = (wi, x, z) => walkCurves[wi].tier || (wi <= 1 ? 'town' : wi <= 3 ? (Math.hypot(x, z) < TOWN_R ? 'town' : 'walk') : wi === 5 ? 'walk' : 'trail');
const plazaDist = T.inPlaza ? (x, z) => { const P = T.dalmaru.PLAZA; return Math.max(Math.abs(x - P.x) - P.hw, P.d0 - z, z - P.d1); } : (x, z) => Math.hypot(x, z) - PLAZA_R; // (달마루섬: 대청마당 is a rectangle)
const offPath = (x, z) => plazaDist(x, z) < 0.6 || (!T.inPlaza && Math.hypot(x, z + 44) < 9.4) || onBridge(x, z) || streamDist(x, z) < STREAM_HALF + 0.5 || T.inTownhall(x, z, 0.5);
// (문제 기록 2회차 2 「자전거가 땅을 파고 들어가」: a 마을 길 is paved with 4 cm slabs laid 1 cm over the ground -- one stands on
// them, the bike's wheels too, not 5 cm into them: the height everyone stands at (this module's heightAt) has the paving on)
export const PAVE_TOP = 0.05; const PAVE_LIFT = 0.01;
// 「땅에 칠하는 길」 (gamecenter-notes docs/path-paint-design-20261025.md, terrain-paint-design-20261025.md 1): on 달마루섬 the
// walks are painted into the ground itself (island-paths.js) -- no strips, slabs, discs or planters laid over it any more
// (the pilot north of 대청마당 was approved: 「전보다 낫다」, then 「확인 없이 전체」). 지금 섬 keeps its strips.
export const PAINTED = Boolean(T.dalmaru && globalThis.IslandPaths);
const SEA_PLANE_Y = -0.6; const SHORE_RANGE = 12; // (tools/maps/shore.js: the shore map's ±12 m)
const paveSegs = []; walkCurves.forEach((w, wi) => { const half = Math.max(1, Math.round(w.w - 0.4)) / 2; for (let i = 1; i < w.pts.length; i += 1) { const [ax, az] = w.pts[i - 1]; const [bx, bz] = w.pts[i]; if (tierAt(wi, (ax + bx) / 2, (az + bz) / 2) === 'town') paveSegs.push({ ax, az, bx, bz, half }); } });
export function paveLift(x, z) {
  if (PAINTED) return 0; // (painted: no slabs to stand on)
  for (const s of paveSegs) {
    if (x < Math.min(s.ax, s.bx) - s.half || x > Math.max(s.ax, s.bx) + s.half || z < Math.min(s.az, s.bz) - s.half || z > Math.max(s.az, s.bz) + s.half) continue;
    const dx = s.bx - s.ax; const dz = s.bz - s.az; const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) <= s.half) return offPath(x, z) ? 0 : PAVE_TOP;
  }
  return 0;
}
export const heightAt = (x, z) => T.heightAt(x, z) + paveLift(x, z);

// v1.10.13 환경 비주얼: one way to build the island's static things out of simple parts. Every part (a box, a cone, a
// roof slab...) is placed and coloured, then all of a thing's parts become ONE geometry with vertex colours, drawn with
// one shared material -- a cottage with doors, windows, a chimney and planters is a single draw call, and a tree kind is
// one instanced mesh. Colours are the island's palette (soft, high roughness, no metal).
const _m = new THREE.Matrix4(); const _q = new THREE.Quaternion(); const _e = new THREE.Euler(); const _v = new THREE.Vector3(); const _s = new THREE.Vector3();
// A part: geometry, colour, where (x, y, z), turn (rx, ry, rz), size (sx, sy, sz); `shade` darkens toward the bottom
// ([bottom factor, top factor] over the part's own height) for a soft painted roundness without lights to spare.
export function part(geo, color, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, shade = null } = {}) {
  return { geo, color, matrix: _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)).clone(), shade };
}
export function mergeColored(parts, extra = null) { // `extra`: one more matrix for every part (turning a whole group)
  const ready = []; let count = 0;
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(p.matrix); if (extra) g.applyMatrix4(extra);
    ready.push({ g, p }); count += g.attributes.position.count;
  }
  const pos = new Float32Array(count * 3); const nor = new Float32Array(count * 3); const col = new Float32Array(count * 3);
  const c = new THREE.Color(); let o = 0;
  for (const { g, p } of ready) {
    const P = g.attributes.position; const N = g.attributes.normal; c.set(p.color);
    let y0 = Infinity; let y1 = -Infinity;
    if (p.shade) for (let i = 0; i < P.count; i += 1) { y0 = Math.min(y0, P.getY(i)); y1 = Math.max(y1, P.getY(i)); }
    for (let i = 0; i < P.count; i += 1) {
      const k = (o + i) * 3;
      pos[k] = P.getX(i); pos[k + 1] = P.getY(i); pos[k + 2] = P.getZ(i);
      nor[k] = N.getX(i); nor[k + 1] = N.getY(i); nor[k + 2] = N.getZ(i);
      const f = p.shade ? p.shade[0] + (p.shade[1] - p.shade[0]) * ((P.getY(i) - y0) / ((y1 - y0) || 1)) : 1;
      col[k] = c.r * f; col[k + 1] = c.g * f; col[k + 2] = c.b * f;
    }
    o += P.count; g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

// Shapes shared by every build (made once).
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cone4: new THREE.ConeGeometry(0.5, 1, 4),
  ball: new THREE.SphereGeometry(0.5, 10, 8),
  blob: new THREE.IcosahedronGeometry(0.5, 1),
};
G.cone4.rotateY(Math.PI / 4); // a square pyramid whose sides line up with the walls
// A gable: the triangle under a pitched roof, `span` wide (along z) and `rise` tall, as a 1-thick slab along x.
const gableGeo = (() => { const s = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]); const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-0.5, 0, 0); return g; })();
// A hip roof over 1 x 1 with a ridge of `ridge` (0..1) along x: two trapezoids and two triangles.
function hipGeo(ridge) {
  const r = ridge / 2; const v = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], [-r, 1, 0], [r, 1, 0]];
  const f = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [2, 1, 5], [0, 3, 4]];
  const pos = []; for (const t of f) for (const i of t) pos.push(...v[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
const hipGeos = new Map(); const hip = (ridge) => { const k = Math.round(ridge * 20) / 20; if (!hipGeos.has(k)) hipGeos.set(k, hipGeo(k)); return hipGeos.get(k); };

// A building on level ground: footprint w (x) by d (z, the front faces +z), walls h tall, standing on a stone plinth
// that reaches a little below ground (no gap or buried corner on gentle ground). Options make the variety:
//   roof: 'gable' (ridge across, gables on the sides) | 'front' (ridge front-to-back, gable facing the street) |
//         'hip' | 'flat'; rise, overhang; door (x offset); windows: [[x, yFrac, face]] ('f' front, 'b' back, 'l', 'r');
//   chimney: x; porch: true; shutters: colour; awning: [colour, colour]; planters: true; lamp: true; trim: colour.
export function building(spec) {
  const { w, d, h, wall, roof, roofColor, rise = 1.2, ov = 0.28, door = 0, doorColor = 0x8a5a3b, windows = [], chimney = null, porch = false,
    shutters = null, awning = null, planters = false, lamp = false, trim = 0xfffaf0, plinth = 0xd8cfc0, base = 0.22 } = spec;
  const P = [];
  const top = base + h;
  P.push(part(G.box, plinth, 0, base / 2 - 0.25, 0, { sx: w + 0.3, sy: base + 0.5, sz: d + 0.3 }));
  P.push(part(G.box, wall, 0, base + h / 2, 0, { sx: w, sy: h, sz: d, shade: [0.9, 1.02] }));
  P.push(part(G.box, trim, 0, top - 0.06, 0, { sx: w + 0.08, sy: 0.12, sz: d + 0.08 }));
  // roof
  if (roof === 'gable' || roof === 'front') {
    const along = roof === 'gable'; // ridge along x
    const span = along ? d : w; const len = along ? w : d;
    const hs = span / 2 + ov; const L = Math.hypot(hs, rise); const a = Math.atan2(rise, hs);
    for (const side of [-1, 1]) {
      const c = hs / 2 * side;
      if (along) P.push(part(G.box, roofColor, 0, top + rise / 2 + 0.05, c, { rx: side * a, sx: len + ov * 2, sy: 0.14, sz: L, shade: [0.92, 1.05] }));
      else P.push(part(G.box, roofColor, c, top + rise / 2 + 0.05, 0, { rz: -side * a, sx: L, sy: 0.14, sz: len + ov * 2, shade: [0.92, 1.05] }));
    }
    if (along) P.push(part(gableGeo, wall, 0, top, 0, { sx: w * 0.999, sy: rise, sz: d }));
    else P.push(part(gableGeo, wall, 0, top, 0, { ry: Math.PI / 2, sx: d * 0.999, sy: rise, sz: w }));
  } else if (roof === 'hip') {
    P.push(part(hip(Math.max(0, (w - d) / (w + ov * 2))), roofColor, 0, top, 0, { sx: w + ov * 2, sy: rise, sz: d + ov * 2, shade: [0.92, 1.05] }));
  } else { // flat with a low parapet
    P.push(part(G.box, roofColor, 0, top + 0.1, 0, { sx: w + 0.2, sy: 0.2, sz: d + 0.2 }));
  }
  if (chimney != null) { P.push(part(G.box, 0xb9a48f, chimney, top + rise * 0.75, -d * 0.18, { sx: 0.38, sy: rise * 0.9, sz: 0.38 })); P.push(part(G.box, 0x8f7f70, chimney, top + rise * 1.22, -d * 0.18, { sx: 0.48, sy: 0.08, sz: 0.48 })); }
  // door with a frame and a step
  const fz = d / 2;
  P.push(part(G.box, trim, door, base + 0.78, fz + 0.01, { sx: 1.05, sy: 1.6, sz: 0.06 }));
  P.push(part(G.box, doorColor, door, base + 0.74, fz + 0.04, { sx: 0.85, sy: 1.46, sz: 0.06 }));
  P.push(part(G.ball, 0xf6d36b, door + 0.28, base + 0.75, fz + 0.09, { sx: 0.1, sy: 0.1, sz: 0.1 }));
  P.push(part(G.box, plinth, door, base - 0.05, fz + 0.32, { sx: 1.2, sy: 0.18, sz: 0.5 }));
  if (porch) { // a little roof over the door on two posts
    P.push(part(G.box, roofColor, door, base + 1.82, fz + 0.5, { rx: 0.22, sx: 1.6, sy: 0.1, sz: 1.05 }));
    for (const px of [-0.7, 0.7]) P.push(part(G.cyl, trim, door + px, base + 0.88, fz + 0.88, { sx: 0.09, sy: 1.8, sz: 0.09 }));
  }
  if (awning) for (let k = 0; k < 6; k += 1) P.push(part(G.box, awning[k % 2], -w / 2 + w / 12 + (k * w) / 6, base + h * 0.82, fz + 0.4, { rx: 0.35, sx: w / 6, sy: 0.08, sz: 0.9 }));
  // windows: a white frame, the glass, a cross; shutters on either side if asked
  for (const [wx, yf, face = 'f'] of windows) {
    const wy = base + h * yf;
    const put = (lx, ly, lz, o) => (face === 'f' ? [lx, ly, fz + lz, o] : face === 'b' ? [-lx, ly, -fz - lz, o] : face === 'r' ? [w / 2 + lz, ly, -lx, { ...o, ry: Math.PI / 2 }] : [-w / 2 - lz, ly, lx, { ...o, ry: Math.PI / 2 }]);
    const add = (geo, color, lx, ly, lz, o) => { const [x, y, z, oo] = put(lx, ly, lz, o); P.push(part(geo, color, x, y, z, oo)); };
    add(G.box, trim, wx, wy, 0.01, { sx: 0.74, sy: 0.74, sz: 0.06 });
    add(G.box, 0xa9d8f0, wx, wy, 0.03, { sx: 0.58, sy: 0.58, sz: 0.04 });
    add(G.box, trim, wx, wy, 0.05, { sx: 0.06, sy: 0.58, sz: 0.03 }); add(G.box, trim, wx, wy, 0.05, { sx: 0.58, sy: 0.06, sz: 0.03 });
    add(G.box, trim, wx, wy - 0.4, 0.08, { sx: 0.84, sy: 0.07, sz: 0.16 }); // the sill
    if (shutters) for (const s of [-1, 1]) add(G.box, shutters, wx + s * 0.5, wy, 0.03, { sx: 0.22, sy: 0.72, sz: 0.04 });
    if (planters && face === 'f') { add(G.box, 0xb98b62, wx, wy - 0.52, 0.18, { sx: 0.7, sy: 0.18, sz: 0.24 }); for (let k = 0; k < 3; k += 1) add(G.ball, [0xff9ec7, 0xffe27a, 0xff8f8f][k], wx - 0.22 + k * 0.22, wy - 0.4, 0.2, { sx: 0.16, sy: 0.16, sz: 0.16 }); }
  }
  if (lamp) { P.push(part(G.box, 0x4d4d4d, door + 0.75, base + 1.55, fz + 0.08, { sx: 0.12, sy: 0.24, sz: 0.12 })); P.push(part(G.ball, 0xfff1b8, door + 0.75, base + 1.42, fz + 0.14, { sx: 0.16, sy: 0.2, sz: 0.16 })); }
  return mergeColored(P);
}
// Small outdoor things built the same way: a mailbox, a fence run, a planter, a bench, a sign post.
export function props(list) {
  const P = [];
  for (const [kind, x, z, ry = 0, a = 1] of list) {
    const q = (lx, ly, lz) => [x + Math.cos(ry) * lx + Math.sin(ry) * lz, ly, z - Math.sin(ry) * lx + Math.cos(ry) * lz];
    const at = (geo, color, lx, ly, lz, o = {}) => { const [px, py, pz] = q(lx, ly, lz); P.push(part(geo, color, px, py, pz, { ...o, ry: ry + (o.ry || 0) })); };
    if (kind === 'mailbox') { at(G.box, 0x8a5a3b, 0, 0.45, 0, { sx: 0.1, sy: 0.9, sz: 0.1 }); at(G.box, a === 1 ? 0xe2574c : 0x5fa3d9, 0, 0.98, 0, { sx: 0.26, sy: 0.24, sz: 0.4 }); at(G.box, 0xffd166, 0.15, 1.08, -0.12, { sx: 0.03, sy: 0.16, sz: 0.06 }); }
    else if (kind === 'fence') { const n = Math.max(2, Math.round(a / 0.55)); for (let k = 0; k <= n; k += 1) at(G.box, 0xf3ead8, -a / 2 + (k * a) / n, 0.32, 0, { sx: 0.09, sy: 0.64, sz: 0.09 }); for (const y of [0.24, 0.48]) at(G.box, 0xf3ead8, 0, y, 0, { sx: a, sy: 0.06, sz: 0.05 }); }
    else if (kind === 'planter') { at(G.box, 0xb98b62, 0, 0.18, 0, { sx: 0.8, sy: 0.36, sz: 0.5 }); for (let k = 0; k < 4; k += 1) at(G.ball, [0xff9ec7, 0xffe27a, 0xffffff, 0xc4a5ff][(k + a) % 4], -0.27 + k * 0.18, 0.42, (k % 2) * 0.1 - 0.05, { sx: 0.2, sy: 0.18, sz: 0.2 }); at(G.blob, 0x6fbf5e, 0, 0.4, 0, { sx: 0.7, sy: 0.25, sz: 0.4 }); }
    else if (kind === 'bench') { at(G.box, 0xc58b5a, 0, 0.48, 0, { sx: 1.5, sy: 0.1, sz: 0.48 }); at(G.box, 0xc58b5a, 0, 0.78, -0.22, { sx: 1.5, sy: 0.38, sz: 0.08 }); for (const lx of [-0.6, 0.6]) at(G.box, 0x6b5a4a, lx, 0.24, 0, { sx: 0.09, sy: 0.48, sz: 0.44 }); }
    else if (kind === 'stepstone') at(G.cyl, 0xd8d0c2, 0, 0.03, 0, { sx: 0.7 * a, sy: 0.08, sz: 0.55 * a });
  }
  return P.length ? mergeColored(P) : null;
}

// v1.10.13: the water's pattern -- soft lighter ripples and a few small glints on transparent-free mid blue, drawn once.
function waterTexture() {
  const size = 128; const c = document.createElement('canvas'); c.width = size; c.height = size; const g = c.getContext('2d');
  g.fillStyle = '#74c2e3'; g.fillRect(0, 0, size, size);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 34; k += 1) { // ripples: short soft arcs across the flow
    const x = rnd() * size; const y = rnd() * size; const w = 10 + rnd() * 26;
    g.strokeStyle = `rgba(190, 232, 248, ${0.14 + rnd() * 0.2})`; g.lineWidth = 1.5 + rnd() * 2;
    for (const dy of [0, size, -size]) { g.beginPath(); g.ellipse(x, y + dy, w, 2.5 + rnd() * 2, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
  }
  for (let k = 0; k < 10; k += 1) { const x = rnd() * size; const y = rnd() * size; g.fillStyle = 'rgba(255, 255, 255, 0.6)'; g.beginPath(); g.ellipse(x, y, 2.2, 0.9, 0, 0, Math.PI * 2); g.fill(); } // sun glints
  for (let k = 0; k < 18; k += 1) { const x = rnd() * size; const y = rnd() * size; g.fillStyle = 'rgba(70, 150, 190, 0.25)'; g.beginPath(); g.ellipse(x, y, 8 + rnd() * 10, 3, 0, 0, Math.PI * 2); g.fill(); } // deeper patches
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildIsland(scene, { mat, mesh, solids, assets = null, software = false, pilotTrees = false }) {
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  const builtFrom = new Set(scene.children); const INST_DEPTH = new THREE.MeshDepthMaterial(); /* (1.10.352 무게 ①: what was there before -- the rest is the island's, frozen at the end) */

  // v1.10.29 계절 바닥: the ground follows the four season zones (island-terrain seasonZoneAt / zoneSeason) like the
  // models on it -- each zone's grass and walks take the colours of that season's ground tiles (360 refinement v2
  // ground_tile_<season>: `ground` for grass, `earth` for walks) and move with the zones each day; the neutral plaza
  // keeps the island's own green. Near a zone's edge a vertex mixes the seasons of the ground around it (9 samples
  // within SEASON_BLEND), so the seasons meet in a soft band instead of a line. Only colours change: heights, walks and
  // collision stay as they are. Each painted mesh keeps its base colours and its zone weights (worked out once).
  const SEASON_GROUND = { spring: [0xc0e0a4, 0xddc39c, 0.55, 0.3], summer: [0xacd497, 0xd9be95, 0.35, 0.2], autumn: [0xe9d7a8, 0xd4b890, 0.6, 0.3], winter: [0xeff4fa, 0xe5e7eb, 0.8, 0.55] }; // [ground, earth, ground share, earth share]
  const SEASON_BLEND = 5;
  const painted = []; // { attr, base, weights (5 per vertex: plaza, zones 0-3), kind: [target (0 ground, 1 earth), share] per vertex }
  function seasonal(attr, at, kind) {
    const n = attr.count; const weights = new Float32Array(n * 5); const kinds = new Float32Array(n * 2);
    for (let i = 0; i < n; i += 1) {
      const [x, z] = at(i);
      for (let k = 0; k < 9; k += 1) { const a = (k / 8) * TAU; const r = k === 8 ? 0 : SEASON_BLEND; weights[i * 5 + 1 + T.seasonZoneAt(x + Math.cos(a) * r, z + Math.sin(a) * r)] += 1 / 9; }
      // (문제 기록 「배경이 안 이어져」: the season-less plaza is paved over -- its samples no longer pull the ground just outside
      // it back to plain green; that ground takes its own zone's season up to the paving's edge)
      const zoned = weights[i * 5 + 1] + weights[i * 5 + 2] + weights[i * 5 + 3] + weights[i * 5 + 4]; if (zoned > 0 && weights[i * 5] > 0) { for (let zone = 1; zone <= 4; zone += 1) weights[i * 5 + zone] /= zoned; weights[i * 5] = 0; }
      const [t, share] = kind(i); kinds[i * 2] = t; kinds[i * 2 + 1] = share;
    }
    painted.push({ attr, base: attr.array.slice(), weights, kinds });
  }
  let paintedDay = null;
  const tc = new THREE.Color();
  function setSeasonDay(day, white = false) {
    if (`${day}:${Boolean(white)}` === paintedDay) return;
    paintedDay = `${day}:${Boolean(white)}`;
    const looks = [0, 1, 2, 3].map((zone) => SEASON_GROUND[white ? 'winter' : T.zoneSeason(zone, day)]); /* (1.10.329 화이트 크리스마스: the whole island's ground snowy) */
    const targets = looks.map((l) => [0, 1].map((t) => tc.set(l[t]).toArray()));
    for (const { attr, base, weights, kinds } of painted) {
      const out = attr.array;
      for (let i = 0; i < attr.count; i += 1) {
        const t = kinds[i * 2]; const share = kinds[i * 2 + 1];
        for (let ch = 0; ch < 3; ch += 1) {
          const b = base[i * 3 + ch]; let v = b;
          if (share > 0) for (let zone = 0; zone < 4; zone += 1) { const w = weights[i * 5 + 1 + zone]; if (w) v += w * share * looks[zone][2 + t] * (targets[zone][t][ch] - b); }
          out[i * 3 + ch] = v;
        }
      }
      attr.needsUpdate = true;
    }
  }

  // Terrain: one mesh with vertex colours (grass, sand by the sea, rock on the cliffs).
  // v1.10.73 숲 바닥: how wooded a spot is (the trees within 6 m), for the darker floor and the ground cover
  const treeBuckets = new Map();
  for (const t of nature().trees) { const k = `${Math.floor(t.x / 8)},${Math.floor(t.z / 8)}`; if (!treeBuckets.has(k)) treeBuckets.set(k, []); treeBuckets.get(k).push(t); }
  function forestAt(x, z) {
    let f = 0; const bx = Math.floor(x / 8); const bz = Math.floor(z / 8);
    for (let a = -1; a <= 1; a += 1) for (let b = -1; b <= 1; b += 1) for (const t of treeBuckets.get(`${bx + a},${bz + b}`) || []) { const d = Math.hypot(t.x - x, t.z - z); if (d < 6) f += 1 - d / 6; }
    return Math.min(1, f / 2);
  }
  // B 48 바닥 질감 (assets 48 ground-v1): small repeating grey grains -- grass blades, soil and gravel, sand -- multiplied
  // into the ground's own colours at 35% (the colours, seasons and forest floor stay theirs), by world position; the
  // paths' grass edge is a tufted mask instead of a straight line. Grey set + mask only: about 120 KB on the GPU.
  // (368 로딩 안정화, 사용자 「로딩창 중 다 안정화 되고 넘어가게」): every picture the ground and the plaza paving read comes through one
  // manager -- the scene is ready only once each has arrived (or failed): texturesPending
  const texManager = new THREE.LoadingManager(); const texLoader = new THREE.TextureLoader(texManager); const texCount = { started: 0, ended: 0 };
  { const start = texManager.itemStart.bind(texManager); const end = texManager.itemEnd.bind(texManager); texManager.itemStart = (url) => { texCount.started += 1; start(url); }; texManager.itemEnd = (url) => { texCount.ended += 1; end(url); }; } /* (its own counts are closed in: counted here -- an error ends one too) */
  const groundTex = (() => {
    const loader = texLoader;
    const t = (file, srgb, clampV = false) => { const x = keep(loader.load(`/assets/island/ground-v1/${file}.png`)); x.wrapS = THREE.RepeatWrapping; x.wrapT = clampV ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; x.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return x; }; // (no anisotropic filtering: costly on a software renderer or a weak phone)
    // (1.10.323 땅 질감, assets 135, 사용자 45A: painted grass, sand and soil -- grey round 0.5 -- and a wide mottle (data) that keeps
    // them from repeating; read only on the 높음·중간 tiers (uCheap 0, a GPU), the lowest and a software renderer as before)
    const p = (file, srgb) => { const url = `/assets/island/ground-paint-v1/${file}.webp`; const x = keep(loader.load(window.GameBoot?.assetUrl?.(url) ?? url)); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return x; };
    const g = { grass: t('ground.grass_gray', true), soil: t('ground.soil_gray', true), sand: t('ground.sand_gray', true), grains: t('ground.grains', true) /* (1.10.358: the three in one -- tools/ground-grains.py) */, edge: t('ground.grass_soil_edge_mask', false, true) };
    if (software) return { ...g, grassPaint: g.grass, sandPaint: g.grass, soilPaint: g.grass, snowPaint: g.grass, mottle: g.grass }; /* (never read there: not fetched) */
    return { ...g, grassPaint: p('ground.grass_paint', true), sandPaint: p('ground.sand_paint', true), soilPaint: p('ground.soil_paint', true), snowPaint: p('ground.snow_paint', true) /* (1.10.329: the snowfield's, 135) */, mottle: p('ground.mottle', false) };
  })();
  const GRAIN = 0.5; // how strongly the grains show
  const paintOn = { value: 1 }; // (1.10.323 땅 질감: on; tests and photos may turn it off -- debug groundPaint)
  const rainOn = { value: 0 }; // (땅·길 ④: 0 dry .. 1 raining -- plaza-scene's weather, setRain)
  const grainOn = { value: software ? 0 : GRAIN }; const cheapOn = { value: 0 }; // (none on a software renderer: SwiftShader, llvmpipe -- no GPU) // (0 on the lowest quality tier: a slow device -- or a software renderer -- skips the samples)
  // 섬 땅 지도 그림 (path-paint·terrain-paint 설계, 사용자 「그림 파일로 가자」): the ground's maps, made by
  // tools/maps/build-ground-maps.js and read here -- path-a (inside a walk's edge, its course), path-b (its tier, where walks
  // meet, the gravel round 대청마당), cover-a/b (forest floor, bare earth, sand / rock, darker grass, clover). A walk and what
  // the ground is made of are the ground's own colour there: nothing laid over it to float, sink or flicker.
  const mapTex = (name) => { const t = keep(texLoader.load(window.GameBoot?.assetUrl?.(`/assets/island/ground-v2/${name}.png`) ?? `/assets/island/ground-v2/${name}.png`)); t.flipY = false; t.colorSpace = THREE.NoColorSpace; return t; };
  // (5회차 3: 대청마당's 박석 tile -- the same picture as its paving, for the walks that meet it; x, half width, d0, d1)
  const plazaTile = PAINTED && T.dalmaru ? keep(texLoader.load(`/assets/island/plaza-v1/plaza_pave${software ? '_low' : ''}.webp`)) : null;
  if (plazaTile) { plazaTile.wrapS = plazaTile.wrapT = THREE.RepeatWrapping; plazaTile.colorSpace = THREE.SRGBColorSpace; }
  const plazaBox = new THREE.Vector4(T.dalmaru?.PLAZA.x ?? 0, plazaTile ? T.dalmaru.PLAZA.hw : 0, T.dalmaru?.PLAZA.d0 ?? 0, T.dalmaru?.PLAZA.d1 ?? 0);
  const maps = PAINTED ? { pathA: mapTex('path-a'), pathB: mapTex('path-b'), coverA: mapTex('cover-a'), coverB: mapTex('cover-b'), shore: mapTex('shore'), road: mapTex('road') /* (T1 길 넓히기) */ } : null;
  // (5회차 6, 검토: how fast one goes reads the cover the ground shows -- cover-a's forest floor (R) and sand (B), read once
  // from the loaded picture; null until then)
  let coverPixels = null;
  const coverAt = (x, z) => { const s = T.GROUND.size; const n = coverPixels.n; const i = Math.floor(((x + s / 2) / s) * n); const j = Math.floor(((z + s / 2) / s) * n); if (i < 0 || j < 0 || i >= n || j >= n) return null; const k = (j * n + i) * 4; return { forest: coverPixels.d[k] / 255, sand: coverPixels.d[k + 2] / 255 }; };
  const speedCover = () => { // (not `groundCover`: that is the cover counts below)
    if (coverPixels) return coverAt; const img = maps?.coverA?.image; if (!img?.width) return null;
    try { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); coverPixels = { n: img.width, d: g.getImageData(0, 0, img.width, img.height).data }; } catch { return null; }
    return coverAt;
  };
  // 파도 치는 바닷가 (gamecenter-notes docs/shore-waves-design-20261025.md, 시범 검토 1~3): on every sand beach the sea runs
  // up the sand and back -- by the shore map's distance from the sea's edge, so a steep beach gets the same 1.5-2.5 m run as a
  // flat one; a thin teal film over the sand, lighter at its front; a lace of foam (40 cm, a scalloped front, holes in it)
  // that thins and breaks up as it goes back; the sand it left dark and shining, drying over about four seconds. All from
  // the time (one swell about 7 s, each stretch of beach a little off the next): nothing is remembered.
  const shoreTime = { value: 0 }; const seaShallow = { value: new THREE.Color(0x6fd8d0) };
  const groundNight = { value: 0 }; /* (1.10.438 C2: how night it is for the ground and the sea -- 0 day, 0.5 evening, 1 night; setSeaPhase) */
  const shoreWash = (path) => (path || !maps ? '' : `
{ // 파도
vec3 sh = texture2D(tShore, (vGroundXZ - uPathBox.xy) / uPathBox.z).rgb; float sd = (sh.r * 2.0 - 1.0) * ${SHORE_RANGE.toFixed(1)};
float sandy = smoothstep(0.8, 0.95, sh.b);
if (sandy > 0.0 && sd > -1.5 && sd < 4.0) {
float ph0 = 0.6 * sin(vGroundXZ.x * 0.07 + vGroundXZ.y * 0.05) + 0.3 * sin(vGroundXZ.x * 0.23 - vGroundXZ.y * 0.19);
#define FRONT(t) (-0.4 + 2.6 * pow(0.5 + 0.5 * sin((t) * 0.9 + ph0), 1.5))
float ph = uShoreTime * 0.9 + ph0; float front = FRONT(uShoreTime);
float scallop = 0.14 * sin(vGroundXZ.x * 2.3 + vGroundXZ.y * 1.7) * sin(vGroundXZ.x * 0.9 - vGroundXZ.y * 1.3) + 0.05 * sin(vGroundXZ.x * 7.1 - vGroundXZ.y * 6.3);
float behind = front + scallop - sd; // (metres behind the wash's front: + under it)
float film = smoothstep(0.0, 0.12, behind) * sandy;
float wetAge = 0.0; for (int k = 1; k <= 8; k++) { if (FRONT(uShoreTime - float(k) * 0.5) + scallop > sd) { wetAge = max(wetAge, 1.0 - float(k) / 9.0); } }
gWet = max(film, wetAge) * sandy;
diffuseColor.rgb *= mix(1.0, 0.6, wetAge * (1.0 - film) * sandy);
vec3 filmCol = mix(diffuseColor.rgb * vec3(0.62, 0.86, 0.9), uShallowSea, 0.38) * (1.0 + 0.22 * (1.0 - smoothstep(0.0, 0.7, behind)));
diffuseColor.rgb = mix(diffuseColor.rgb, filmCol, film * 0.85);
bool coming = cos(ph) > 0.0; float width = coming ? 0.42 : 0.24;
float lace = 0.5 + 0.25 * sin(vGroundXZ.x * 19.0 + vGroundXZ.y * 13.0 + uShoreTime * 0.8) + 0.25 * sin(vGroundXZ.y * 23.0 - vGroundXZ.x * 9.0 - uShoreTime * 0.6); // (검토: smaller holes -- close up they read as a leopard's spots)
lace = lace * 0.6 + 0.4 * (0.5 + 0.5 * sin(vGroundXZ.x * 37.0 - vGroundXZ.y * 31.0));
float holes = smoothstep(coming ? 0.28 : 0.5, coming ? 0.4 : 0.62, lace);
float band = step(0.0, behind) * (1.0 - smoothstep(width * 0.55, width, behind));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.99, 1.0), band * holes * sandy * 0.95);
// (1.10.438 다듬기 「밤 만 파도」, notes asset-eyes-1 「만은 얕은 파도에만 빛을 남겨」: at night the lace and the thin film keep a little moonlight of their own)
totalEmissiveRadiance += vec3(0.55, 0.66, 0.82) * (band * holes * 0.5 + film * 0.1) * sandy * uNight;
}
}`);
  // what the ground is made of over the season's grass (the vertex colour): each kind its own colour, the snow lying
  // thick on grass and earth and thin on rock; the edges between kinds broken up a little
  const paintCover = (path) => (path || !maps ? '' : `
{ // 땅 종류
vec2 guv = (vGroundXZ - uPathBox.xy) / uPathBox.z; vec3 ca = texture2D(tCoverA, guv).rgb; vec3 cb = texture2D(tCoverB, guv).rgb; float gravel = texture2D(tPathB, guv).b;
if (uPlazaC.y > 0.0) { float pdC = max(max(abs(vGroundXZ.x - uPlazaC.x) - uPlazaC.y, uPlazaC.z - vGroundXZ.y), vGroundXZ.y - uPlazaC.w); gravel = max(gravel, 1.0 - smoothstep(0.5, 1.4, pdC)); } // (땅·길 ① 4: the gravel apron's map stops ~0.75 m short of 대청마당's paving -- a light grass strip ran between them; the apron now reaches the paving)
float nz = (GRASS(vGroundXZ / 9.0).r / 0.611 - 1.0) * 0.45 + (SAND(vGroundXZ / 2.3).r / 0.701 - 1.0) * 0.18; // (검토 2차 2·3: the grain pictures' own randomness, coarse and fine -- a product of waves made a lattice)
vec3 grass = diffuseColor.rgb; float snow = smoothstep(0.45, 0.7, min(grass.r, min(grass.g, grass.b))); gSnow = snow;
vec3 sandC = uSand; vec3 earthC = uEarth; vec3 forestC = uForest; vec3 gravelC = uGravel;
if (uGrain > 0.0 && uCheap < 0.5 && uPaint > 0.5) { // (1.10.323 땅 질감, assets 135: 높음·중간 -- each painted picture over its 0.5 grey, the wide mottle in place of the 33 m patches; none on the snow)
vec3 mo = texture2D(tMottle, vGroundXZ / 46.0).rgb; float mg = texture2D(tMottle, vGroundXZ / 17.0 + 0.37).g; float bright = mix(0.9, 1.1, 0.6 * mo.r + 0.4 * mg); float half_ = mix(1.0, bright, 0.55);
vec3 soilP = mix(vec3(1.0), texture2D(tSoilPaint, vGroundXZ / 2.4).rgb / 0.5, 0.8);
grass = mix(grass * mix(vec3(1.0), texture2D(tGrassPaint, vGroundXZ / 3.2).rgb / 0.5, 0.85) * bright * mix(vec3(0.95, 1.0, 1.03), vec3(1.05, 1.02, 0.9), mo.b), grass * mix(vec3(1.0), texture2D(tSnowPaint, vGroundXZ / 3.0).rgb / 0.5, 0.8) * mix(bright, 1.0, 0.5), snow); /* (1.10.329: the snow its own painted drifts, 135) */
sandC = uSand * mix(vec3(1.0), texture2D(tSandPaint, vGroundXZ / 2.6).rgb / 0.5, 0.75) * half_;
earthC = uEarth * soilP * half_; forestC = uForest * mix(vec3(1.0), soilP, 0.5) * half_; gravelC = uGravel * soilP * half_;
} else {
float wm = GRASS(vGroundXZ / 33.0).r / 0.611; grass = mix(grass * mix(vec3(1.05, 1.03, 0.9), vec3(0.93, 0.98, 0.95), smoothstep(0.75, 1.25, wm)), grass, snow); // (땅·길 ⑤: the meadow's wide patches, 10~40 m -- a little warmer, a little cooler; none on the snow)
}
#define KIND(w) smoothstep(0.24, 0.72, (w) + nz)
float wet = 1.0 - smoothstep(${(SEA_PLANE_Y + 0.08).toFixed(2)}, ${(SEA_PLANE_Y + 0.45).toFixed(2)}, vWorldY); // (Codex 검토 2차: edges low to high -- reversed is undefined in GLSL)
vec3 col = mix(grass, grass * vec3(0.87, 0.93, 0.84), KIND(cb.g) * (1.0 - 0.6 * snow));
col = mix(col, mix(forestC, grass, 0.75 * snow), KIND(ca.r) * 0.85);
vec2 spq = vGroundXZ * 5.0; float speck = step(0.9, fract(sin(dot(floor(spq), vec2(12.9898, 78.233))) * 43758.5453)) * (1.0 - smoothstep(0.16, 0.3, length(fract(spq) - 0.5))); // (땅·길 ① 8: round dots in their 20 cm cells -- squares read as stone chips on 「낮음」)
col = mix(col, mix(mix(uClover, vec3(0.95, 0.9, 0.95), speck), grass, 0.8 * snow), KIND(cb.b));
col = mix(col, mix(earthC, grass, 0.92 * snow), smoothstep(0.44, 0.56, ca.g + nz)); // (동산 검토: bare earth in crisp patches, no smudge)
col = mix(col, mix(gravelC, grass, 0.7 * snow), KIND(gravel));
col = mix(col, mix(uRock, grass, 0.65 * snow), KIND(cb.r)); // (검토 2차 1: snow on the slopes too, a little less on the rock)
#ifndef FLAT_SHADED
{ // (땅·길 ② 절벽: a face steeper than ~50° is rock by its slope -- the 0.38 m map ran down a 2.5 m face in streaks -- in faint bands by
// height and with a grain seen from the side, the soil picture laid on the face)
float upN = (vec4(normalize(vNormal), 0.0) * viewMatrix).y; float steep = 1.0 - smoothstep(0.52, 0.66, upN);
if (steep > 0.0) { float bands = 0.92 + 0.08 * sin(vWorldY * 2.6 + nz * 5.0) + 0.04 * sin(vWorldY * 7.3 + nz * 9.0); vec3 side = SOIL(vec2(vGroundXZ.x * 0.7 + vGroundXZ.y * 0.7, vWorldY) / 2.2).rgb / 0.319;
vec3 rockC = uRock * 1.08 * bands * mix(vec3(1.0), side, 0.22); col = mix(col, mix(rockC, grass, 0.55 * snow), steep); }
}
#endif
col = mix(col, mix(mix(sandC, uWet, wet), grass, 0.6 * snow * (1.0 - wet)), smoothstep(0.4, 0.58, ca.b + 0.7 * nz)); // (검토 3차 1: the sand's edge a little crisper)
#ifndef FLAT_SHADED
col *= 1.0 - 0.22 * (1.0 - smoothstep(0.82, 0.97, (vec4(normalize(vNormal), 0.0) * viewMatrix).y)); // (동산 검토: a bank's face a little in its own shade, so the steps read)
#endif
diffuseColor.rgb = col; gw = vec2(1.0 - max(max(KIND(ca.g), KIND(cb.r)), max(KIND(gravel), KIND(ca.b))), KIND(ca.b));
}`);
  const CROSS = globalThis.IslandPaths?.crossFrames?.(globalThis.IslandTaxi) || []; const CROSS_N = Math.max(1, CROSS.length); const CROSS_V = Array.from({ length: CROSS_N }, (_, i) => new THREE.Vector4(...(CROSS[i] || [1e5, 1e5, 1, 0]))); /* (1.10.423 다듬기 164: the crossings' straight lines -- the bars) */
  const paintPath = (path) => (path || !maps ? '' : `
{ // 땅에 칠하는 길
vec4 pm = vec4(texture2D(tPathA, (vGroundXZ - uPathBox.xy) / uPathBox.z).rgb, texture2D(tPathB, (vGroundXZ - uPathBox.xy) / uPathBox.z).r);
if (pm.a > 0.15) {
float inside = (pm.r * 2.0 - 1.0) * ${globalThis.IslandPaths.EDGE_RANGE.toFixed(2)}; // metres inside its edge
float fray = (GRASS(vGroundXZ / 5.0).r / 0.611 - 1.0) * 0.3 + (SAND(vGroundXZ / 1.6).r / 0.701 - 1.0) * 0.12; // (검토 3차 1: the grain pictures' randomness -- a product of waves zigzagged the edge)
float cover = smoothstep(-0.08, 0.14, inside + fray); // (검토 ⓪-2: a crisp edge -- on a phone a wide blend read as smudged grass)
float along = atan(pm.b * 2.0 - 1.0, pm.g * 2.0 - 1.0) / 6.2831853 * ${globalThis.IslandPaths.ALONG_PERIOD.toFixed(1)};
vec3 pc = pm.a > 0.9 ? uTown : pm.a > 0.55 ? uWalk : uTrail;
if (pm.a > 0.9) { // flagstones: 1 m along, 0.75 m across, every other row half a stone on
vec2 q = vec2(along, inside / 0.75); float row = floor(q.y); q.x += 0.5 * mod(row, 2.0);
vec2 f = fract(q); float h = fract(sin(dot(vec2(floor(q.x), row), vec2(12.9898, 78.233))) * 43758.5453);
float joint = smoothstep(0.0, 0.07, min(f.x, 1.0 - f.x)) * smoothstep(0.0, 0.09, min(f.y, 1.0 - f.y));
float jn = texture2D(tPathB, (vGroundXZ - uPathBox.xy) / uPathBox.z).g;
if (jn > 0.01) { // (검토 ⓪-1) where walks meet: irregular stones with no course (cells 0.9 m), blending into the walks' courses
vec2 vp = vGroundXZ / 0.9; vec2 ip = floor(vp); vec2 fp = fract(vp); float d1 = 8.0; float d2 = 8.0; vec2 idm = ip;
for (int yy = -1; yy <= 1; yy++) for (int xx = -1; xx <= 1; xx++) { vec2 g = vec2(float(xx), float(yy)); vec2 o = fract(sin(vec2(dot(ip + g, vec2(127.1, 311.7)), dot(ip + g, vec2(269.5, 183.3)))) * 43758.5453); vec2 r = g + 0.15 + 0.7 * o - fp; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; idm = ip + g; } else if (d < d2) { d2 = d; } }
float vj = smoothstep(0.0, 0.09, sqrt(d2) - sqrt(d1)); float vh = fract(sin(dot(idm, vec2(12.9898, 78.233))) * 43758.5453);
h = mix(h, vh, jn); joint = mix(joint, vj, jn);
}
pc *= (0.9 + 0.14 * h) * mix(0.7, 1.0, joint);
// (문제 기록 5회차 3 「길과 광장이 너무 달라 보여」: a town walk near 대청마당 is laid in its own 박석 -- the plaza's tile, on
// the plaza's grid -- fading to the walk's flagstones from 4 m to 12 m out)
float pd = max(max(abs(vGroundXZ.x - uPlazaC.x) - uPlazaC.y, uPlazaC.z - vGroundXZ.y), vGroundXZ.y - uPlazaC.w);
float wp = uPlazaC.y > 0.0 ? 1.0 - smoothstep(4.0, 12.0, pd) : 0.0;
if (wp > 0.0) pc = mix(pc, texture2D(tPlaza, vec2(vGroundXZ.x - (uPlazaC.x - uPlazaC.y), uPlazaC.w - vGroundXZ.y) / 6.0).rgb, wp);
}
if (uGrain > 0.0 && uCheap < 0.5) pc *= mix(vec3(1.0), SOIL(vGroundXZ / 1.4).rgb / 0.319, uGrain * (pm.a > 0.9 ? 0.35 : 0.9));
if (pm.a <= 0.9) { // (땅·길 ③: an earth walk's gravel -- dots in 14 cm cells, some light some dark -- and a darker rim at its edge)
vec2 gq = vGroundXZ * 7.0; float gh = fract(sin(dot(floor(gq), vec2(41.3, 289.1))) * 43758.5453); float gdot = step(0.84, gh) * (1.0 - smoothstep(0.14, 0.32, length(fract(gq) - 0.5)));
pc = mix(pc, pc * (gh > 0.92 ? 1.16 : 0.8), gdot * 0.85); pc *= mix(0.84, 1.0, smoothstep(0.02, 0.4, inside));
}
diffuseColor.rgb = mix(diffuseColor.rgb, pc, cover);
}
// T1 길 넓히기 (island-paths buildRoadMap): the taxi road over the walks -- two lanes (asphalt, a yellow line down the middle,
// white edge lines, a 건널목's white bars), a kerb, a walk of pavers each side to 3.9 m
vec3 rd = texture2D(tRoad, (vGroundXZ - uPathBox.xy) / uPathBox.z).rgb;
if (rd.g > 0.05) {
float off = (rd.r * 2.0 - 1.0) * ${globalThis.IslandPaths.ROAD_RANGE.toFixed(1)}; float ao = abs(off);
// (1.10.436 문제 기록 66460bba: where two roads' sides meet told opposite ways (a T's one inner corner, a round end past its middle) the filtered
// R reads near 0 away from any middle -- a squiggle of asphalt and yellow over the kerb and the walk. There the four texels' own distances, filtered:
// a road's real middle has them all under ~0.8 m (0.58 m cells), such a meeting over 1.2 and well over the filtered -- out to the kerb, its blur too)
// (1.10.437: everywhere on the road -- where the sides agree the two are the same; read only up to 2.5 the kerb and the walk's edge kept a jag
// across the meeting -- and from 0.9: a round end's middle line past its end, 1.0 ~ 1.2 there)
{ ivec2 rs = textureSize(tRoad, 0); vec2 ru = (vGroundXZ - uPathBox.xy) / uPathBox.z * vec2(rs) - 0.5; ivec2 r0 = ivec2(floor(ru)); vec2 rf = ru - floor(ru); ivec2 rm = rs - 1;
float a00 = abs(texelFetch(tRoad, clamp(r0, ivec2(0), rm), 0).r * 2.0 - 1.0); float a10 = abs(texelFetch(tRoad, clamp(r0 + ivec2(1, 0), ivec2(0), rm), 0).r * 2.0 - 1.0);
float a01 = abs(texelFetch(tRoad, clamp(r0 + ivec2(0, 1), ivec2(0), rm), 0).r * 2.0 - 1.0); float a11 = abs(texelFetch(tRoad, clamp(r0 + ivec2(1, 1), ivec2(0), rm), 0).r * 2.0 - 1.0);
float af = mix(mix(a00, a10, rf.x), mix(a01, a11, rf.x), rf.y) * ${globalThis.IslandPaths.ROAD_RANGE.toFixed(1)}; ao = mix(ao, af, smoothstep(0.9, 1.2, af)); }
// (1.10.438 C2 ④ 문제 기록 c057bfa1 「길/모래/바다 경계가 자로 자른 듯」: the walk's outer edge broken a little -- a paver short here, sand drifted
// over there -- not cut along a ruler)
float jag = SAND(vGroundXZ / 0.9).r / 0.701 - 1.0; float jag2 = SAND(vGroundXZ / 2.3 + 0.37).r / 0.701 - 1.0; float edgeAt = 3.84 + 0.16 * jag + 0.08 * jag2;
float rc = smoothstep(0.35, 0.75, rd.g) * (1.0 - smoothstep(edgeAt - 0.04, edgeAt + 0.04, ao));
if (rc > 0.0) {
vec3 col;
if (ao < 2.3) {
col = vec3(0.40, 0.41, 0.43) * (0.94 + 0.12 * SAND(vGroundXZ / 1.1).r);
// (1.10.404 issue 9748abea: crosswalk stripe ends sharp -- its 0.4 m fade was under one 0.58 m map cell, blurred; thresholded)
float zb = smoothstep(0.46, 0.54, rd.b);
// (1.10.423 다듬기 164: the bars measured across the nearest crossing's straight line -- straight from walk to walk on a turning road too)
float across = off; if (zb > 0.0) { float bd = 1e12; for (int i = 0; i < ${CROSS_N}; i++) { vec2 cd = vGroundXZ - uCross[i].xy; float dd = dot(cd, cd); if (dd < bd) { bd = dd; across = dot(cd, uCross[i].zw); } } }
float zebra = zb * (1.0 - smoothstep(2.0, 2.06, ao)) * smoothstep(0.42, 0.47, abs(fract(across / 0.9) - 0.5) * 2.0 - 0.0);
// (1.10.435: a T's mouth -- B ${(globalThis.IslandPaths.MOUTH / 255).toFixed(2)}, under a crossing's -- plain asphalt: no middle or edge line there)
float mo = smoothstep(0.06, 0.12, rd.b) * (1.0 - smoothstep(0.38, 0.46, rd.b)); float lines = (1.0 - zb) * (1.0 - mo);
col = mix(col, vec3(0.94, 0.93, 0.89), max(zebra, lines * (1.0 - smoothstep(0.05, 0.08, abs(ao - 2.1)))));
col = mix(col, vec3(0.96, 0.78, 0.26), lines * (1.0 - smoothstep(0.06, 0.09, ao)));
} else if (ao < 2.45) { col = vec3(0.80, 0.78, 0.74); }
else {
vec2 q = vGroundXZ / 0.5; vec2 f = fract(q); float h = fract(sin(dot(floor(q), vec2(12.9898, 78.233))) * 43758.5453);
col = vec3(0.86, 0.80, 0.72) * (0.92 + 0.1 * h) * mix(0.78, 1.0, smoothstep(0.0, 0.08, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))));
// (1.10.438 C2 ① 「돌바닥이 밤에도 환하고 평평해 떠 보임」: a darker edging along its outer side -- it sits in the ground, not on it; ④ the sand drifted
// over its last half metre, more in some places)
col *= mix(1.0, 0.8, smoothstep(3.3, 3.78, ao));
col = mix(col, diffuseColor.rgb, smoothstep(3.25, 3.85, ao) * clamp(0.35 + 0.8 * jag2, 0.0, 0.7));
}
// (① at night the pale walk and kerb dimmer than the asphalt -- under the moon they shone over the grass; lamps' pools light them again)
col *= mix(1.0, ao < 2.3 ? 0.86 : 0.62, uNight);
diffuseColor.rgb = mix(diffuseColor.rgb, col, rc);
}
}
}`);
  // (N1 새 섬: `own` -- another ground's maps and their square { x0, z0, size }: the same shader, its own pictures)
  /* (f7349bc3 땅 투명: the ground's materials, built again under a new program key when one did not link -- plaza-scene's onShaderError, as going
     in and out of a building did; groundBreak: the test's one broken build) */
  const groundMats = []; let groundGen = 0; let groundBreak = false;
  const groundRebuild = () => { groundGen += 1; for (const m of groundMats) m.needsUpdate = true; return groundGen; };
  const grained = (material, path, own = null) => {
    const M = own?.maps || maps; const box = own?.box ? new THREE.Vector3(own.box.x0, own.box.z0, own.box.size) : new THREE.Vector3(-SIZE / 2, -SIZE / 2, SIZE);
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { tGrains: { value: groundTex.grains } /* (1.10.358: grass, soil and sand in one -- phones' 16 texture units) */, tEdge: { value: groundTex.edge }, uGrain: grainOn, uCheap: cheapOn,
        ...(maps && !path ? { tGrassPaint: { value: groundTex.grassPaint }, tSandPaint: { value: groundTex.sandPaint }, tSoilPaint: { value: groundTex.soilPaint }, tSnowPaint: { value: groundTex.snowPaint }, tMottle: { value: groundTex.mottle }, uPaint: paintOn } : {}),
        uPathBox: { value: box }, uTown: { value: new THREE.Color(TIER_COLOR.town) }, uWalk: { value: new THREE.Color(TIER_COLOR.walk) }, uTrail: { value: new THREE.Color(TIER_COLOR.trail) },
        ...(maps ? { tPlaza: { value: plazaTile }, uPlazaC: { value: own ? new THREE.Vector4(0, 0, 0, 0) : plazaBox }, tPathA: { value: M.pathA }, tPathB: { value: M.pathB }, tRoad: { value: M.road }, uCross: { value: CROSS_V }, tCoverA: { value: M.coverA }, tCoverB: { value: M.coverB }, tShore: { value: M.shore }, uShoreTime: shoreTime, uShallowSea: seaShallow, uNight: groundNight } : {}),
        uForest: { value: new THREE.Color(0x6f8a4c) }, uEarth: { value: new THREE.Color(0x9c8a74) }, uGravel: { value: new THREE.Color(0xd6cbb2) }, uRock: { value: new THREE.Color(0xb7ad9e) },
        uSand: { value: new THREE.Color(0xf1dfae) }, uWet: { value: new THREE.Color(0xd8c48f) }, uClover: { value: new THREE.Color(0x7fb35a) }, uRain: rainOn });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
attribute vec2 aGround; varying vec2 vGround; varying vec2 vGroundXZ; varying float vWorldY;`).replace('#include <begin_vertex>', `#include <begin_vertex>
vGround = aGround; vGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz; vWorldY = (modelMatrix * vec4(transformed, 1.0)).y;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D tGrains;
#define GRASS(uv) vec3(texture2D(tGrains, (uv) * 0.25).r)
#define SOIL(uv) vec3(texture2D(tGrains, (uv)).g)
#define SAND(uv) vec3(texture2D(tGrains, (uv) * 0.125).b)
 uniform sampler2D tEdge; uniform float uGrain; uniform float uCheap; varying vec2 vGround; varying vec2 vGroundXZ; varying float vWorldY;
uniform vec3 uPathBox; uniform vec3 uTown; uniform vec3 uWalk; uniform vec3 uTrail;${maps ? ' uniform sampler2D tPlaza; uniform vec4 uPlazaC; uniform sampler2D tPathA; uniform sampler2D tPathB; uniform sampler2D tRoad; uniform vec4 uCross[' + CROSS_N + ']; uniform sampler2D tCoverA; uniform sampler2D tCoverB; uniform sampler2D tShore; uniform float uShoreTime; uniform vec3 uShallowSea; uniform float uNight;' : ''}
uniform vec3 uForest; uniform vec3 uEarth; uniform vec3 uGravel; uniform vec3 uRock; uniform vec3 uSand; uniform vec3 uWet; uniform vec3 uClover; uniform float uRain;${maps && !path ? ' uniform sampler2D tGrassPaint; uniform sampler2D tSandPaint; uniform sampler2D tSoilPaint; uniform sampler2D tSnowPaint; uniform sampler2D tMottle; uniform float uPaint;' : ''}`).replace('#include <color_fragment>', `#include <color_fragment>
vec2 gw = vGround; float gWet = 0.0; float gSnow = 0.0; // (the grass and the sand share, for the grains: the vertex's, or the cover map's; how wet: 파도)${paintCover(path)}
if (uGrain > 0.0) {
vec3 gGrass = GRASS(vGroundXZ / 2.4).rgb / 0.611; // (each over its own mean: the colours keep their brightness, only the grain shows)${path ? `
float gCover = texture2D(tEdge, vGround).a; // the path: x along it, y across (1 at its grass edge)
diffuseColor.rgb *= mix(vec3(1.0), mix(SOIL(vGroundXZ / 1.4).rgb / 0.319, gGrass, gCover), uGrain);
diffuseColor.a *= 1.0 - 0.85 * gCover * step(0.001, vGround.y); // the island's grass shows through in tufts
}` : `
vec3 gGrain = mix(vec3(1.0), gGrass, 0.6); // (5회차 1: the lowest tier keeps this one grain -- one sample -- not a flat colour)
if (uCheap < 0.5) gGrain = ${maps ? 'mix(vec3(1.0), mix(mix(vec3(1.0), gGrass, gw.x), SAND(vGroundXZ / 1.4).rgb / 0.701, gw.y), uPaint > 0.5 ? 0.0 : 1.0); /* (1.10.323: 높음·중간 -- the painted ground in its place; 1.10.329 the snow painted too: no old grain) */' : 'mix(mix(vec3(1.0), gGrass, gw.x), SAND(vGroundXZ / 1.4).rgb / 0.701, gw.y);'}
diffuseColor.rgb *= mix(vec3(1.0), gGrain, uGrain);
}`}${paintPath(path)}${shoreWash(path)}
diffuseColor.rgb *= 1.0 - 0.26 * uRain; gWet = max(gWet, 0.6 * uRain); // (땅·길 ④ 비: the ground wet -- darker and shining; colour only, nothing reflected)`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.28, gWet);'); // (파도: wet sand shines)
    };
    const compile = material.onBeforeCompile; material.onBeforeCompile = (shader, r) => { compile(shader, r); if (groundBreak) { groundBreak = false; shader.fragmentShader += '\n#error ground-test\n'; } };
    material.customProgramCacheKey = () => (path ? 'ground-path' : 'ground') + (groundGen ? `#${groundGen}` : ''); groundMats.push(material);
    return material;
  };
  const SIZE = T.GROUND?.size ?? 250; const SEG = T.GROUND?.seg ?? 125; // (달마루섬 미리보기: its own, larger ground)
  const geo = keep(new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG)); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position; const colors = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(0x9fd67f); const grass2 = new THREE.Color(0x8cc96c); const sand = new THREE.Color(0xf1dfae);
  const rock = new THREE.Color(0xb7ad9e); const wet = new THREE.Color(0xd8c48f); const c = new THREE.Color();
  const grassy = new Float32Array(pos.count); // v1.10.29: how much of a vertex is grass (the season paints that part)
  const grains = new Float32Array(pos.count * 2); // B 48: the grass and the sand share of a vertex (its grains)
  const forestFloor = new THREE.Color(0x6f8a4c); // v1.10.73 숲 바닥: darker, mossy ground under the trees
  // 문제 기록 1 「배경이 안 이어져」 (사진: 대청마당 박석이 곧은 선으로 끝나고 바로 겨울 눈 바닥): a gravel apron round the
  // paving, 1.5 m sure and then ragged out to about 4 m, the season painting it only a little -- paving, gravel, the season
  const PLZ = T.dalmaru?.PLAZA; const gravel = new THREE.Color(0xd6cbb2);
  const apronAt = (x, z) => { if (!PLZ) return 0; const out = Math.hypot(Math.max(0, Math.abs(x - PLZ.x) - PLZ.hw), Math.max(0, PLZ.d0 - z, z - PLZ.d1)); return out <= 0 || z < PLZ.d0 ? 0 : 1 - smooth(1.5, 3.4 + 1.1 * Math.sin(x * 0.83) * Math.cos(z * 0.67), out); };
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i); const z = pos.getZ(i); const h = ground(x, z); pos.setY(i, h);
    const cd = coastDist(x, z); const cliff = cliffAt(x, z); let g = 1; let sd = 0;
    c.copy(grass).lerp(grass2, 0.5 + 0.5 * Math.sin(x * 0.21 + z * 0.17) * Math.cos(z * 0.13));
    if (maps) { colors.set([c.r, c.g, c.b], i * 3); grassy[i] = 1; grains[i * 2] = 1; grains[i * 2 + 1] = 0; continue; } // (달마루섬: the season's grass only -- the cover map paints the rest)
    const woods = forestAt(x, z); if (woods > 0) c.lerp(forestFloor, 0.55 * woods);
    const apron = apronAt(x, z); if (apron > 0) { c.lerp(gravel, 0.85 * apron); g *= 1 - 0.8 * apron; }
    if (cd < 8 && cliff < 0.5) { const a = smooth(8, 4, cd); c.lerp(cd < 2.5 ? wet : sand, a); g *= 1 - a; sd = a; }
    if (cliff > 0.4 && cd < 4) { const a = smooth(4, 1, cd); c.lerp(rock, a); g *= 1 - a; sd *= 1 - a; }
    if (h < -0.4) { c.copy(wet); g = 0; sd = 1; }
    colors.set([c.r, c.g, c.b], i * 3); grassy[i] = g; grains[i * 2] = g; grains[i * 2 + 1] = sd;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3)); geo.setAttribute('aGround', new THREE.BufferAttribute(grains, 2)); geo.computeVertexNormals();
  seasonal(geo.attributes.color, (i) => [pos.getX(i), pos.getZ(i)], (i) => [0, grassy[i]]);
  // (N1 새 섬: the cells within 14 m of its coast are its own ground's -- left out of this one, none drawn twice)
  const keepCells = (g, seg, half, x0, z0, keep) => { const idx = g.index.array; const out = []; const st = (half * 2) / seg; for (let iz = 0; iz < seg; iz += 1) for (let ix = 0; ix < seg; ix += 1) { if (!keep(x0 + (ix + 0.5) * st, z0 + (iz + 0.5) * st)) continue; const o = (iz * seg + ix) * 6; for (let k = 0; k < 6; k += 1) out.push(idx[o + k]); } g.setIndex(out); };
  if (T.isle2Cell) keepCells(geo, SEG, SIZE / 2, -SIZE / 2, -SIZE / 2, (x, z) => !T.isle2Cell(x, z));
  const terrain = new THREE.Mesh(geo, keep(grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), false)));
  terrain.receiveShadow = true; scene.add(terrain);
  // N1 새 섬 (notes island-expansion §8): its ground -- the same 2.5 m lattice and shader, its own maps (isle2-*); under a root
  // of its own the scene puts in and out (isle2: setIsle2)
  const G2 = T.GROUND2; const maps2 = maps && G2 ? { pathA: mapTex('isle2-path-a'), pathB: mapTex('isle2-path-b'), coverA: mapTex('isle2-cover-a'), coverB: mapTex('isle2-cover-b'), shore: mapTex('isle2-shore'), road: mapTex('isle2-road') } : null;
  const isle2Root = new THREE.Group(); isle2Root.name = 'isle2'; if (maps2) scene.add(isle2Root);  if (maps2) {
    const g2 = keep(new THREE.PlaneGeometry(G2.size, G2.size, G2.seg, G2.seg)); g2.rotateX(-Math.PI / 2); g2.translate(G2.x0 + G2.size / 2, 0, G2.z0 + G2.size / 2);
    const p2 = g2.attributes.position; const col2 = new Float32Array(p2.count * 3); const gr2 = new Float32Array(p2.count * 2);
    for (let i = 0; i < p2.count; i += 1) { const x = p2.getX(i); const z = p2.getZ(i); p2.setY(i, ground(x, z)); c.copy(grass).lerp(grass2, 0.5 + 0.5 * Math.sin(x * 0.21 + z * 0.17) * Math.cos(z * 0.13)); col2.set([c.r, c.g, c.b], i * 3); gr2[i * 2] = 1; }
    g2.setAttribute('color', new THREE.BufferAttribute(col2, 3)); g2.setAttribute('aGround', new THREE.BufferAttribute(gr2, 2)); g2.computeVertexNormals();
    seasonal(g2.attributes.color, (i) => [p2.getX(i), p2.getZ(i)], () => [0, 1]);
    keepCells(g2, G2.seg, G2.size / 2, G2.x0, G2.z0, (x, z) => T.isle2Cell(x, z));
    const t2 = new THREE.Mesh(g2, keep(grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), false, { maps: maps2, box: G2 })));
    t2.receiveShadow = true; t2.name = 'isle2-ground'; isle2Root.add(t2);
  }
  // (N1 E7 멀리 모양: the island in one piece seen from 110~160 m off -- a 10 m mesh of its land, sand by the shore, rock where
  // steep, the wood as a raised canopy (its trees about 5 m) over the rest; one draw)
  const isle2Far = (() => {
    if (!maps2) return null; const D = T.dalmaru; const N = 31; const st = G2.size / (N - 1);
    const fg = keep(new THREE.PlaneGeometry(G2.size, G2.size, N - 1, N - 1)); fg.rotateX(-Math.PI / 2); fg.translate(G2.x0 + G2.size / 2, 0, G2.z0 + G2.size / 2);
    const fp = fg.attributes.position; const fc = new Float32Array(fp.count * 3); const fcol = new THREE.Color();
    for (let i = 0; i < fp.count; i += 1) {
      const x = fp.getX(i); const z = fp.getZ(i); const cd = D.newIsleCoast(x, z); const h = ground(x, z); const steep = D.slopeAt(x, z) > 0.9; const wood = cd > 6 && !steep;
      fp.setY(i, cd < -1 ? Math.min(h, -1.2) : h + (wood ? 4.5 : 0)); fcol.set(cd < 3 ? 0xe8d6a6 : steep ? 0xa89f90 : wood ? 0x5f8f4c : 0x8cc96c); fc.set([fcol.r, fcol.g, fcol.b], i * 3);
    }
    fg.setAttribute('color', new THREE.BufferAttribute(fc, 3)); fg.computeVertexNormals();
    keepCells(fg, N - 1, G2.size / 2, G2.x0, G2.z0, (x, z) => T.dalmaru.newIsleCoast(x, z) > -st);
    const m = new THREE.Mesh(fg, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }))); m.name = 'isle2-far'; m.visible = false; scene.add(m); return m;
  })();
  /* (1.10.416 S4 결정 166A: from the lookout tower's deck the main island far off -- its ground the terrain's own (drawn always), its woods one canopy
     over it: a 10 m mesh, 4.5 m over the ground where three trees stand within 8 m, else under it (hidden); one draw, shown only from the deck) */
  const mainFar = (() => {
    if (!maps2) return null; const S = T.GROUND?.size || 590; const N = Math.round(S / 10) + 1; const x0 = -S / 2;
    const grid = new Map(); for (const t of T.nature?.().trees || []) { if (Math.abs(t.x) > S / 2 || Math.abs(t.z) > S / 2 || t.x > 285) continue; const k = `${Math.floor(t.x / 8)},${Math.floor(t.z / 8)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); }
    const woods = (x, z) => { let n = 0; const cx = Math.floor(x / 8); const cz = Math.floor(z / 8); for (let i = cx - 1; i <= cx + 1; i += 1) for (let j = cz - 1; j <= cz + 1; j += 1) for (const t of grid.get(`${i},${j}`) || []) if (Math.hypot(t.x - x, t.z - z) < 8) n += 1; return n; };
    const g = keep(new THREE.PlaneGeometry(S, S, N - 1, N - 1)); g.rotateX(-Math.PI / 2); g.translate(x0 + S / 2, 0, x0 + S / 2);
    const p = g.attributes.position; let any = 0; for (let i = 0; i < p.count; i += 1) { const x = p.getX(i); const z = p.getZ(i); const w = T.coastDist(x, z) > 2 && woods(x, z) >= 3; if (w) any += 1; p.setY(i, Math.max(ground(x, z), T.dalmaru?.SEA ?? -0.6) + (w ? 4.5 : -1.5)); }
    if (!any) return null; g.computeVertexNormals();
    const m = new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ color: 0x4f7f42, roughness: 1 }))); m.name = 'main-far'; m.visible = false; m.userData.keepFar = true; scene.add(m); return m;
  })();

  // Sea and the pond and streams (flat water a little under the banks).
  // v1.10.13 흐르는 물: the streams carry a soft pattern of light ripples and a few sun glints that drifts from the
  // plaza out to the sea (the texture's offset, moved each frame -- no simulation, no reflections). The fountain's
  // channels share it; the pond drifts very slowly.
  const flowTex = keep(waterTexture()); flowTex.wrapS = THREE.RepeatWrapping; flowTex.wrapT = THREE.RepeatWrapping;
  const water = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: flowTex, roughness: 0.55, metalness: 0 }));
  const pondTex = keep(flowTex.clone()); pondTex.needsUpdate = true; pondTex.repeat.set(2.5, 2.5);
  const pondWater = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, map: pondTex, roughness: 0.55, metalness: 0 }));
  // (N1 새 섬 개울: its water a ribbon down its bed -- 0.45 m over the bed's middle, a little wider than the water's own width
  // so it meets the banks; never under the sea's face at the mouth; the streams' flowing picture along it)
  if (maps2 && T.dalmaru?.CREEK) {
    const C = T.dalmaru.CREEK; const pts = []; for (let i = 1; i < C.pts.length; i += 1) { const [ax, az] = C.pts[i - 1]; const [bx, bz] = C.pts[i]; const L = Math.hypot(bx - ax, bz - az); for (let s = 0; s < L; s += 1) pts.push([ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L]); } pts.push(C.pts.at(-1));
    const half = C.w / 2 + 0.35; const P = []; const U = []; const I = []; let along = 0;
    pts.forEach(([x, z], k) => { const [px, pz] = pts[Math.max(0, k - 1)]; const [nx, nz] = pts[Math.min(pts.length - 1, k + 1)]; const l = Math.hypot(nx - px, nz - pz) || 1; const ox = -(nz - pz) / l * half; const oz = (nx - px) / l * half; if (k) along += Math.hypot(x - pts[k - 1][0], z - pts[k - 1][1]);
      const y = T.creekWaterY ? T.creekWaterY(x, z) : Math.max(ground(x, z) + 0.45, -0.6 + 0.03); P.push(x + ox, y, z + oz, x - ox, y, z - oz); U.push(0, along / 4, 1, along / 4); if (k) { const a = (k - 1) * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }); /* (wound to face up) */
    const cg = keep(new THREE.BufferGeometry()); cg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); cg.setIndex(I); cg.computeVertexNormals();
    const cw = new THREE.Mesh(cg, water); cw.name = 'isle2-creek'; cw.receiveShadow = true; isle2Root.add(cw);
  }
  const sea = new THREE.Mesh(keep(new THREE.PlaneGeometry(1300, 1300)), mat(0x6cbfe2, { roughness: 0.3 })); // (N1 새 섬: 900 -> 1,300 -- its east end x 516 and the fog's 130 m past it)
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.6; sea.receiveShadow = true; scene.add(sea);
  // (파도 시범 검토 3~5) the sea by the shore map: clear teal and half seen through where it is shallow, the open sea's own
  // colour a couple of metres down (by the time of day: blue by day, navy-violet in the evening, deep navy at night); lines
  // of ripple coming in to the beach; the faintest ripple everywhere, its glints making a path of the sun (orange in the
  // evening) or the moon on the water
  const seaDeep = { value: new THREE.Color(0x3aa0d0) }; const seaGlow = { value: new THREE.Color(0xfff2d0) }; const sunDir = { value: new THREE.Vector3(-0.4, 0.8, 0.35) }; const seaSelf = { value: 0 }; const seaLines = { value: 1 }; const seaClear = { value: 0.45 }; let seaSun = null; const seaRipple = { value: 1 }; let seaLinesOn = 1; // (움직임 줄이기: the lines and the glinting ripple off -- see step)
  if (maps) {
    sea.material = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, transparent: true })); // (its own: mat() hands out shared ones)
    sea.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { tShore: { value: maps.shore }, uPathBox: { value: new THREE.Vector3(-SIZE / 2, -SIZE / 2, SIZE) }, uShallowSea: seaShallow, uDeepSea: seaDeep, uGlow: seaGlow, uSunDir: sunDir, uShoreTime: shoreTime, uSelfLit: seaSelf, uLines: seaLines, uRipple: seaRipple, uNight: groundNight, uLake: { value: T.dalmaru?.LAKE ? new THREE.Vector4(T.dalmaru.LAKE.x, T.dalmaru.LAKE.z, T.dalmaru.LAKE.rx, T.dalmaru.LAKE.rz) : new THREE.Vector4(0, 0, 0, 0) }, uClear: seaClear, tNoise: { value: groundTex.grass },
        ...(maps2 ? { tShore2: { value: maps2.shore }, uPathBox2: { value: new THREE.Vector3(G2.x0, G2.z0, G2.size) } } : {}) });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSeaXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeaXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>${maps2 ? '\nuniform sampler2D tShore2; uniform vec3 uPathBox2;' : ''}\nuniform sampler2D tShore; uniform vec3 uPathBox; uniform vec3 uShallowSea; uniform vec3 uDeepSea; uniform vec3 uGlow; uniform vec3 uSunDir; uniform float uShoreTime; uniform float uSelfLit; uniform float uLines; uniform float uRipple; uniform float uClear; uniform float uNight; uniform vec4 uLake; uniform sampler2D tNoise; varying vec2 vSeaXZ;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec2 suv = (vSeaXZ - uPathBox.xy) / uPathBox.z; vec3 sh = (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) ? texture2D(tShore, suv).rgb : vec3(0.0, 1.0, 0.0);
${maps2 ? `vec2 suv2 = (vSeaXZ - uPathBox2.xy) / uPathBox2.z; if (!(suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0) && suv2.x > 0.0 && suv2.x < 1.0 && suv2.y > 0.0 && suv2.y < 1.0) sh = texture2D(tShore2, suv2).rgb; // (N1 새 섬's shore, past the ground's square)` : ''}
float sd = (sh.r * 2.0 - 1.0) * ${SHORE_RANGE.toFixed(1)}; float shallow = 1.0 - smoothstep(0.0, 0.7, sh.g); // (0..2.1 m)
if (uLake.z > 0.0) shallow = mix(shallow, 0.2, 1.0 - smoothstep(0.85, 1.15, length((vSeaXZ - uLake.xy) / uLake.zw))); // (491 ⑤ 거울호수: deep water's blue, not the shallows' see-through teal over its green bed -- as the minimap)
diffuseColor.rgb = mix(uDeepSea, uShallowSea, shallow); diffuseColor.a = mix(1.0, uClear, shallow);
float ln = texture2D(tNoise, vSeaXZ / 7.0 + vec2(uShoreTime * 0.004, 0.0)).r / 0.611; float ln2 = texture2D(tNoise, vSeaXZ / 2.9).r / 0.611; // (검토 2차 6: broken, of changing width, fewer, fainter further out)
float lines = pow(0.5 + 0.5 * sin(sd * 1.3 + uShoreTime * 1.5 + 0.8 * sin(vSeaXZ.x * 0.11 + vSeaXZ.y * 0.07)), mix(7.0, 18.0, clamp(ln2 - 0.6, 0.0, 1.0))) * smoothstep(0.7, 1.15, ln) /* (1.10.438 C2 ⑤: on more of the shore, still broken -- was 0.95 ~ 1.2, a few patches cut short) */ * pow(smoothstep(-9.0, -1.5, sd), 1.5) * (1.0 - smoothstep(-1.2, 0.0, sd)) * uLines;
diffuseColor.rgb += 0.16 * lines * vec3(0.9, 1.0, 1.0);
totalEmissiveRadiance += lines * uNight * vec3(0.5, 0.62, 0.8) * 0.15; // (1.10.438 밤 만 파도: the shallow lines lit at night -- the bay's light there, not on the name tags)`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec2 p = vSeaXZ; float t = uShoreTime;
vec2 slope = uRipple * 0.035 * vec2(cos(p.x * 0.9 + p.y * 0.4 + t * 1.1), cos(p.y * 1.1 - p.x * 0.3 + t * 0.9)) + uRipple * 0.02 * vec2(cos(p.x * 2.3 - p.y * 1.7 - t * 1.7), cos(p.y * 2.6 + p.x * 1.2 + t * 1.4));
normal = normalize(normal + (viewMatrix * vec4(-slope.x, 0.0, -slope.y, 0.0)).xyz); }`)
        .replace('#include <lights_fragment_begin>', `{ vec3 r = reflect(normalize(-vViewPosition), normal); vec3 s = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
totalEmissiveRadiance += uGlow * pow(max(dot(r, s), 0.0), 60.0) * 1.4 + diffuseColor.rgb * uSelfLit; } // (the evening's and night's sea keeps its own colour under the dim warm light)
#include <lights_fragment_begin>`);
    };
    sea.material.customProgramCacheKey = () => 'sea-shore';
  }
  // the time of day's sea (plaza-scene: when the light changes) -- and the sun it follows
  const SEA_PHASE = { morning: [0x4aa8d2, 0x78d6cc, 0xffe2b8], day: [0x3aa0d0, 0x6fd8d0, 0xfff2d0], evening: [0x334180, 0x1f7480, 0xff8a3c, 0.3, 0.45], /* (검토 3차 2: a step lighter, the shallows a deep teal -- more of its own light, so the warm dusk does not turn it olive) */ night: [0x101b3a, 0x1b4352, 0x9fb8ff, 0.15, 0.5] /* (438 밤 만 파도: its lines 0.3 -> 0.5) */ };
  function setSeaPhase(phase, sun) { const c = SEA_PHASE[phase] || SEA_PHASE.day; seaDeep.value.set(c[0]); seaShallow.value.set(c[1]); seaGlow.value.set(c[2]); seaSelf.value = c[3] || 0; seaLinesOn = c[4] ?? 1; seaClear.value = phase === 'evening' || phase === 'night' ? 0.78 : 0.45; /* (the sand under it lit by the dusk read olive) */ seaSun = sun || null; groundNight.value = phase === 'night' ? 1 : phase === 'evening' ? 0.5 : 0; }
  const pond = new THREE.Mesh(keep(new THREE.CircleGeometry(POND.r + 0.6, 40)), pondWater);
  pond.rotation.x = -Math.PI / 2; pond.position.set(POND.x, land(POND.x, POND.z) - 0.45, POND.z); scene.add(pond);
  const ribbon = (pts, width, yOf, material, lift = 0) => { // a flat strip along a line, following the ground
    const v = []; const idx = [];
    const uv = []; let run = 0; // v1.10.13: u across, v along (every 6 units one texture length) -- the flow follows it
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l; const nz = dx / l; const [x, z] = pts[i]; const y = yOf(x, z) + lift; const wd = typeof width === 'function' ? width(x, z) : width; // v1.10.47: a width along the line
      if (i) run += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      v.push(x + nx * wd / 2, y, z + nz * wd / 2, x - nx * wd / 2, y, z - nz * wd / 2);
      uv.push(0, run / 6, 1, run / 6);
      if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } // counter-clockwise from above
    }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; scene.add(m); return m;
  };
  for (const s of streamCurves) ribbon(s.filter(([x, z]) => coastDist(x, z) > -1.5), (x, z) => (STREAM_HALF + riverExtra(x, z)) * 2 + 0.6, T.streamWaterHeight, water); // ends where it meets the sea
  // In the plaza the fountain's water runs out along shallow channels toward each stream.
  for (const s of STREAMS) {
    const [ex, ez] = s[0]; const a = Math.atan2(ez, ex);
    ribbon([[Math.cos(a) * 3.2, Math.sin(a) * 3.2], [Math.cos(a) * 10, Math.sin(a) * 10], [ex, ez]], 0.7, (x, z) => land(x, z), water, 0.05);
  }

  // Walks: sandy paths over the grass (not drawn on bridges), the paved plaza and the paved square before the hall.
  // v1.10.13: each walk a band whose middle is the path colour and whose sides blend into the grass and sink to the
  // ground (no flat board with a cut edge), with a faint mottling along it; the areas differ a little in colour --
  // pale paving to the hall, warm stone on the shop street, earth up the hill and in the woods, sand to the harbour.
  const paveMat = mat(0xf3e6c8);
  // (the three tiers -- tierAt above -- one colour each)
  const TIER_COLOR = { town: 0xe7e1d3, walk: 0xe6d8bd, trail: 0xcdb48c };
  const pathMat = keep(grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), true));
  const grassEdge = new THREE.Color(0xa7d483);
  const plazaPaving = new THREE.Color(0xf3e6c8);
  const pathStrip = (pts, width, base) => {
    const v = []; const col = []; const idx = []; const gr = []; let along = 0; const c0 = new THREE.Color(base); const cm = new THREE.Color(); const ce = new THREE.Color(); const cols = 4;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0]; const dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l; const nz = dx / l; const [x, z] = pts[i]; if (i) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      const mottle = 0.94 + 0.08 * Math.sin(x * 0.7 + z * 0.4) * Math.cos(z * 0.53 - x * 0.2);
      const plazaBlend = 1 - smooth(-1, 6, plazaDist(x, z));
      const halfWidth = width / 2 * (1 + 0.35 * plazaBlend);
      cm.copy(c0).multiplyScalar(mottle).lerp(plazaPaving, plazaBlend);
      ce.copy(cm).lerp(grassEdge, 0.55 * (1 - plazaBlend));
      for (const [o, c] of [[-(halfWidth + 0.35), ce], [-(halfWidth - 0.25), cm], [halfWidth - 0.25, cm], [halfWidth + 0.35, ce]]) {
        const px = x + nx * o; const pz = z + nz * o; v.push(px, T.meshGroundHeight(px, pz) + 0.008, pz); col.push(c.r, c.g, c.b); gr.push(along / 3, c === ce ? 1 - plazaBlend : 0); // (B 48: the edge mask's x along, y across)
      }
      if (i) for (let k = 0; k < cols - 1; k += 1) { const p = (i - 1) * cols + k; const n = i * cols + k; idx.push(p, n + 1, n, p, p + 1, n + 1); }
    }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aGround', new THREE.Float32BufferAttribute(gr, 2)); g.setIndex(idx); g.computeVertexNormals();
    seasonal(g.attributes.color, (i) => [v[i * 3], v[i * 3 + 2]], (i) => (i % cols === 0 || i % cols === cols - 1 ? [0, 0.55] : [1, 1])); // v1.10.29: edges are half grass
    const m = new THREE.Mesh(g, pathMat); m.receiveShadow = true; scene.add(m); return m;
  };
  // (지금 섬 only: on 달마루섬 the walks are painted from the ground's maps -- island-paths.js paintedWalks, the same network)
  const strip = (pts, width, tier) => { if (!maps) pathStrip(pts, width, TIER_COLOR[tier]); };
  for (const [wi, w] of walkCurves.entries()) {
    let run = []; let tier = null;
    const flush = () => { if (run.length > 1) strip(run, tier === 'trail' ? w.w * 0.6 : w.w, tier); run = run.slice(-1); };
    for (const p of w.pts) {
      // (문제 기록 3회차 19 「보이는 각도에 따라 흙이 보이기도 하고 아니기도」: a walk's band ran on under 대청마당's paving and the
      // hall's yard, the two fighting for the same height -- it ends 0.2 m under their rim)
      if (onBridge(p[0], p[1]) || streamDist(p[0], p[1]) < STREAM_HALF + 0.4 || plazaDist(p[0], p[1]) < -0.2 || T.inTownhall(p[0], p[1], -0.2)) { flush(); run = []; continue; }
      const t = tierAt(wi, p[0], p[1]); if (tier && t !== tier) flush(); tier = t; run.push(p);
    }
    flush();
  }
  // v1.10.13: every building off the plaza gets a short path from its door to the nearest walk (doors no longer open
  // onto bare grass a few steps away from the path), in that walk's colour.
  for (const b of BUILDINGS) {
    if (b.kind === 'cottage' || b.kind === 'hall' || b.kind === 'facade' || plazaDist(b.x, b.z) < 3) continue; // cottages have stepping stones; the hall its square
    const dx = b.face[0] - b.x; const dz = b.face[1] - b.z; const l = Math.hypot(dx, dz) || 1;
    const door = [b.x + (dx / l) * 2.4, b.z + (dz / l) * 2.4];
    let best = null;
    walkCurves.forEach((w, wi) => w.pts.forEach(([x, z]) => { const d = Math.hypot(x - door[0], z - door[1]); if (!best || d < best.d) best = { d, x, z, wi, w: w.w }; }));
    if (!best || best.d < best.w / 2 + 0.6 || best.d > 9) continue;
    const end = [best.x - ((best.x - door[0]) / best.d) * (best.w / 2 - 0.3), best.z - ((best.z - door[1]) / best.d) * (best.w / 2 - 0.3)];
    const n = Math.max(2, Math.ceil(Math.hypot(end[0] - door[0], end[1] - door[1]) / 0.8));
    const pts = Array.from({ length: n + 1 }, (_, k) => [door[0] + ((end[0] - door[0]) * k) / n, door[1] + ((end[1] - door[1]) * k) / n]);
    if (pts.some(([x, z]) => streamDist(x, z) < STREAM_HALF + 0.4)) continue;
    strip(pts, 1.7, tierAt(best.wi, best.x, best.z));
  }
  // (문제 기록 3회차 20 「길이랑 마당이 따로 놀아」: the 게임관 stood 3 m off 대청마당 across the grass, its square apart -- a hall
  // by the terrace walks onto it: a paved way from its door to the paving's edge, 0.3 m under it)
  if (T.inPlaza) for (const [id] of Object.entries(T.SPOTS).filter(([, x]) => x.kind === 'hall')) {
    const door = T.facilityDoor(id); const P = T.dalmaru.PLAZA; if (!door) continue;
    const s = T.SPOTS[id]; const fl = Math.hypot(s.face[0] - s.x, s.face[1] - s.z) || 1; const d = { x: door.x - ((s.face[0] - s.x) / fl) * 1.5, z: door.z - ((s.face[1] - s.z) / fl) * 1.5 }; // (from its steps' foot)
    const ex = Math.max(P.x - P.hw + 0.3, Math.min(P.x + P.hw - 0.3, d.x)); const ez = Math.max(P.d0 + 0.3, Math.min(P.d1 - 0.3, d.z)); const l = Math.hypot(ex - d.x, ez - d.z);
    if (l < 0.5 || l > 8) continue;
    const n = Math.max(2, Math.ceil(l / 0.8)); strip(Array.from({ length: n + 1 }, (_, k) => [d.x + ((ex - d.x) * k) / n, d.z + ((ez - d.z) * k) / n]), 3.2, 'town');
  }
  const disc = (x, z, r, material, lift = 0.04, seg = 48) => { const m = new THREE.Mesh(keep(new THREE.CircleGeometry(r, seg)), material); m.rotation.x = -Math.PI / 2; m.position.set(x, land(x, z) + lift, z); m.receiveShadow = true; scene.add(m); return m; };
  if (T.inPlaza) { // 대청마당 (달마루섬): one paved terrace, a band round the fountain
    // (묶음 1, assets 59: 박석 -- one 6 m tile repeated over it; the disc, ring, kerbs, channels and gardens are plaza-scene's)
    const P = T.dalmaru.PLAZA; const tex = keep(texLoader.load(`/assets/island/plaza-v1/plaza_pave${software ? '_low' : ''}.webp`));
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set((P.hw * 2) / 6, (P.d1 - P.d0) / 6);
    const paveMat2 = keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    paveMat2.onBeforeCompile = (sh) => { /* (땅·길 ③: the one 6 m tile no longer reads as a grid -- a wide mottle (the grass picture over ~16 m) and a little moss in the darker joints where it is greener; ④ wet in the rain) */
      Object.assign(sh.uniforms, { tMottle: { value: groundTex.grass }, uRain: rainOn, tStone: { value: groundTex.sandPaint }, tTone: { value: groundTex.mottle }, uGrain: grainOn, uCheap: cheapOn, uPaint: paintOn });
      /* (1.10.337 사용자 112A 「마당에 쓰는 대리석이 좀 이질감」: the stones given a grain, each its own shade and hue, and darker toward the
         joints -- as 323's painted grass and soil (assets 135's sand picture round its 0.5 grey, the wide mottle), on the same tiers:
         높음·중간 with a GPU; the lowest and a software renderer as before) */
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMottle; uniform float uRain; uniform sampler2D tStone; uniform sampler2D tTone; uniform float uGrain; uniform float uCheap; uniform float uPaint;').replace('#include <map_fragment>', '#include <map_fragment>\n{ float m = texture2D(tMottle, vMapUv / 2.7).r / 0.611; float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); float joint = 1.0 - smoothstep(0.3, 0.5, lum);\nif (uGrain > 0.0 && uCheap < 0.5 && uPaint > 0.5) { vec2 w = vMapUv * 6.0; vec3 grain = texture2D(tStone, w / 1.1).rgb / 0.5; vec3 to = texture2D(tTone, w / 1.7).rgb; float edge = 1.0 - smoothstep(0.36, 0.62, lum);\ndiffuseColor.rgb *= mix(vec3(1.0), grain, 0.5) * mix(0.9, 1.08, to.r) * mix(vec3(1.03, 1.0, 0.95), vec3(0.96, 0.99, 1.03), to.g) * (1.0 - 0.16 * edge); }\nfloat mm = smoothstep(0.75, 1.25, m); diffuseColor.rgb *= 0.86 + 0.2 * mm; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.86, 0.6), joint * smoothstep(0.55, 0.9, mm) * 0.8); diffuseColor.rgb *= 1.0 - 0.22 * uRain; }').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, 0.6 * uRain);');
    };
    paveMat2.customProgramCacheKey = () => 'plaza-pave-337';
    const pave = new THREE.Mesh(keep(new THREE.PlaneGeometry(P.hw * 2, P.d1 - P.d0)), paveMat2); pave.rotation.x = -Math.PI / 2; pave.position.set(P.x, P.h + 0.03, (P.d0 + P.d1) / 2); pave.receiveShadow = true; scene.add(pave);
  } else {
  disc(0, 0, PLAZA_R, paveMat, 0.03, 64);
  const rim = new THREE.Mesh(keep(new THREE.RingGeometry(PLAZA_R - 0.4, PLAZA_R, 64)), mat(0xe2cfa6)); rim.rotation.x = -Math.PI / 2; rim.position.y = PLAZA_H + 0.045; scene.add(rim);
  disc(0, -44, 9, paveMat, 0.05);
  const band = (x, z, r0, r1, color, lift) => { const m = new THREE.Mesh(keep(new THREE.RingGeometry(r0, r1, 64)), mat(color)); m.rotation.x = -Math.PI / 2; m.position.set(x, land(x, z) + lift, z); m.receiveShadow = true; scene.add(m); };
  band(0, 0, 6.6, 7.1, 0xe6d3ab, 0.04); band(0, 0, 11.3, 11.7, 0xe6d3ab, 0.04); band(0, 0, 3.6, 4.1, 0xd9c49a, 0.04); // paving rings
  band(0, -44, 3, 3.5, 0xd9c49a, 0.06); band(0, -44, 6.8, 7.2, 0xe6d3ab, 0.06);
  disc(0, -44, 1.6, mat(0x6aa9e8), 0.065, 32); // an inlaid emblem in front of the hall
  }

  // Bridges: an arched wooden deck with rails.
  // v1.10.29: the bridge model (prop.bridge) is fitted to each bridge's logical deck -- its length 2 x half, its width w
  // and its arch deckAt (what feet walk on, island-terrain): every vertex keeps its height above the model's own deck
  // (BRIDGE.top, the model's plank tops, about 0.57 in the middle to 0.32 at the ends) on top of the game's.
  const plank = mat(0xc58b5a); const post = mat(0x8a5a3b);
  const BRIDGE_SCALE = 1; // prop.bridge's scale (island-assets.js; 111 yard-v2 bridge_arch, made at our size)
  /* (111: measured on bridge_arch -- planks 0.752 m in the middle down to 0.13 at the deck's ends ±2.08 m, within 1 cm of the
     curve; posts and rails 0.92~1.2 m out) */
  const BRIDGE = { half: 2.08, side: 1.06, top: (x) => 0.752 - 0.148 * x * x }; // the model: deck ends, post line, plank tops
  for (const b of bridges) {
    const g = new THREE.Group(); g.position.set(b.x, 0, b.z); g.rotation.y = Math.atan2(b.ux, b.uz); scene.add(g);
    const visual = new THREE.Group(); g.add(visual);
    for (let k = -5; k <= 5; k += 1) {
      const u = (k / 5) * b.half; const y = deckAt({ b, u }) - 0.08;
      const p = mesh(keep(new THREE.BoxGeometry(b.w, 0.16, (b.half * 2) / 11 + 0.05)), plank, 0, y, u, visual); p.rotation.x = -Math.atan(-0.7 * u / (b.half * b.half));
    }
    for (const side of [-1, 1]) for (let k = -2; k <= 2; k += 1) {
      const u = (k / 2) * (b.half - 0.2); mesh(keep(new THREE.CylinderGeometry(0.08, 0.09, 0.9, 8)), post, side * (b.w / 2 - 0.1), deckAt({ b, u }) + 0.4, u, visual);
    }
    const r0 = deckAt({ b, u: -b.half }); const r1 = deckAt({ b, u: b.half }); // (2회차 4: a bridge whose ends meet different banks slopes, its rails with it)
    for (const side of [-1, 1]) { const rail = mesh(keep(new THREE.BoxGeometry(0.1, 0.1, Math.hypot(b.half * 2, r1 - r0))), post, side * (b.w / 2 - 0.1), Math.max(b.deck, (r0 + r1) / 2) + 0.9, 0, visual); rail.rotation.x = -Math.atan2(r1 - r0, b.half * 2); rail.castShadow = false; }
    if (b.model) { // (달마루섬 윤슬다리: its own model, whose arched deck is the one walked on -- deckAt)
      const h = new THREE.Group(); h.position.set(b.x, b.base, b.z); h.rotation.y = Math.atan2(-b.uz, b.ux); h.scale.x = b.high || b.ownLength ? 1 : (b.half * 2) / 50; scene.add(h); /* (408: 별마루다리's 171 model at its own 61.75 m) */
      /* (1.10.389 N3-a, assets 133: the high one at its own 56 m; its last 2 m eased onto the banks as deckAt is -- the model bent there to it) */
      if (b.high) h.userData.fit = (v) => { const u = Math.max(-b.half, Math.min(b.half, v.x)); v.y += deckAt({ b, u }) - b.base - b.modelTop(u); };
      /* (its ramps' guarded sides over land (dalmaru-island rampGuards): stand-in walls under the rails, each run one box -- the model's side arches stand there) */
      if (b.model) for (const s of [-1, 1]) { /* (396: the low model bridges' guarded sides too) */
        /* (411: in the bridge's own frame -- u along it, v across, the river one slantwise) */
        const uOf = (o) => (o.x - b.x) * b.ux + (o.z - b.z) * b.uz; const vOf = (o) => -(o.x - b.x) * b.uz + (o.z - b.z) * b.ux; const at = (u, v) => [b.x + b.ux * u - b.uz * v, b.z + b.uz * u + b.ux * v];
        const us = (T.structureSolids?.() || []).filter((o) => o.guard && Math.abs(uOf(o)) <= b.half + 1 && Math.sign(vOf(o)) === s).map(uOf).sort((p, q) => p - q);
        for (let i = 0; i < us.length;) { let j = i; while (j + 1 < us.length && us[j + 1] - us[j] < 0.6) j += 1;
          const gv = b.guard || 3.25; /* (407: the wide one's guards at 4.35) */
          const u0 = Math.max(-b.half, us[i] - 0.4); const u1 = Math.min(b.half, us[j] + 0.4); const top = Math.max(deckAt({ b, u: u0 }), deckAt({ b, u: u1 })); const foot = Math.min(ground(...at(u0, s * gv)), ground(...at(u1, s * gv))) - 0.2;
          mesh(keep(new THREE.BoxGeometry(0.5, top - foot, u1 - u0)), post, -s * gv, (top + foot) / 2, (u0 + u1) / 2, visual); i = j + 1; }
      }
      /* (1.10.407 결정 67-3 A, notes bridges-two-way §3: the taxi road's yellow middle line on the deck in code, not in the model -- the road
         paint's colour and 0.15 m width, 1.2 cm over the planks as walked (deckAt), pushed forward so it never flickers with them) */
      if (b.lane) { const pos = []; const idx = []; const n = Math.ceil(b.half * 4);
        for (let i = 0; i <= n; i += 1) { const u = -b.half + (2 * b.half * i) / n; const y = deckAt({ b, u }) + 0.012; pos.push(-0.075, y, u, 0.075, y, u); if (i < n) idx.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3); }
        const geo = keep(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        const line = mesh(geo, mat(new THREE.Color().setRGB(0.96, 0.78, 0.26).getHex(), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 0, 0, 0, g); line.castShadow = false; line.name = 'bridge_lane_line'; }
      assets?.attach(b.model, h, visual); continue;
    }
    // in the bridge's frame (z along it, the entry turns the model's length onto z and sizes it by `scale`)
    g.userData.fit = (v) => {
      const zm = v.z / BRIDGE_SCALE; const u = Math.max(-b.half, Math.min(b.half, zm * (b.half / BRIDGE.half)));
      v.set(v.x * ((b.w / 2) / (BRIDGE.side * BRIDGE_SCALE)), v.y - BRIDGE_SCALE * BRIDGE.top(zm) + deckAt({ b, u }), (zm * b.half) / BRIDGE.half);
    };
    assets?.attach('prop.bridge', g, visual);
  }

  // Harbour: pier on posts, a few boats, the breakwater and its lighthouse. (달마루섬 미리보기: not there -- 달끝나루 comes in step 2)
  const pier = new THREE.Group(); pier.position.set(PIER.x, 0, PIER.z); pier.rotation.y = Math.atan2(PIER.ux, PIER.uz); scene.add(pier);
  pier.visible = !T.dalmaru; /* (361 문제 기록 c114b222 「다리가 깜빡여」, 에셋 151: on 달마루섬 its own 달끝나루 model (plaza-scene) stands on the same PIER, its deck the same 0.69 -- two decks in one plane for 20 m; the old one not drawn there) */
  const pierDeck = mesh(keep(new THREE.BoxGeometry(PIER.w, 0.2, PIER.half * 2)), plank, 0, PIER.deck - 0.1, 0, pier);
  const pierPosts = new THREE.Group(); pier.add(pierPosts);
  for (let u = -PIER.half + 1; u <= PIER.half; u += 3) for (const s of [-1, 1]) mesh(keep(new THREE.CylinderGeometry(0.14, 0.14, 2.2, 8)), post, s * (PIER.w / 2 - 0.15), -0.6, u, pierPosts);
  // v1.10.29: the pier's planked deck model (2 x 2.375, its top 0.245 over its base) in segments along the pier, its top
  // on the deck the game walks on (PIER.deck), and a post model for each procedural post, its cap a little over the deck
  if (assets) {
    const n = Math.round((PIER.half * 2) / 2.375); const len = (PIER.half * 2) / n;
    for (let k = 0; k < n; k += 1) { const seg = new THREE.Group(); seg.position.set(0, PIER.deck - 0.245, -PIER.half + (k + 0.5) * len); seg.scale.set(PIER.w / 2, 1, len / 2.375); pier.add(seg); assets.attach('prop.pierDeck', seg, pierDeck); }
    for (const p of pierPosts.children) { const h = new THREE.Group(); h.position.set(p.position.x, PIER.deck + 0.25 - 1.88, p.position.z); pier.add(h); assets.attach('prop.pierPost', h, pierPosts); }
  }
  const bw = new THREE.Group(); bw.position.set(BREAKWATER.x, 0, BREAKWATER.z); bw.rotation.y = Math.atan2(BREAKWATER.ux, BREAKWATER.uz); scene.add(bw);
  mesh(keep(new THREE.BoxGeometry(BREAKWATER.w, 1.6, BREAKWATER.half * 2)), mat(0xc9c2b6), 0, BREAKWATER.deck - 0.8, 0, bw);
  for (let u = -BREAKWATER.half; u <= BREAKWATER.half; u += 2.2) for (const s of [-1, 1]) { const st = mesh(keep(new THREE.DodecahedronGeometry(0.7)), mat(0xb3ab9d), s * (BREAKWATER.w / 2 + 0.3), -0.3, u + s * 0.6, bw); st.rotation.set(u, s, u * 0.5); }
  const lh = new THREE.Group(); lh.position.set(0, BREAKWATER.deck, BREAKWATER.half - 1.3); bw.add(lh);
  for (let k = 0; k < 4; k += 1) mesh(keep(new THREE.CylinderGeometry(0.95 - k * 0.12, 1.05 - k * 0.12, 1.5, 18)), mat(k % 2 ? 0xe8443c : 0xffffff), 0, 0.75 + k * 1.5, 0, lh);
  mesh(keep(new THREE.CylinderGeometry(0.75, 0.75, 0.9, 14)), mat(0xfff3c2, { emissive: 0xffe08a, emissiveIntensity: 0.7 }), 0, 6.45, 0, lh);
  mesh(keep(new THREE.ConeGeometry(0.95, 0.9, 14)), mat(0xe8443c), 0, 7.35, 0, lh);
  solids.push({ x: BREAKWATER.x + BREAKWATER.ux * (BREAKWATER.half - 1.3), z: BREAKWATER.z + BREAKWATER.uz * (BREAKWATER.half - 1.3), r: 1.2 });
  const boats = [];
  for (const [bx, bz, col] of [[-6, bayR + 6, 0xff8a65], [14, bayR + 12, 0x5fb0ff], [-12, bayR + 15, 0xffd23f]]) {
    const boat = new THREE.Group(); boat.position.set(bx, -0.55, bz); boat.rotation.y = bx * 0.2; scene.add(boat);
    const hull = mesh(keep(new THREE.CylinderGeometry(0.9, 0.55, 0.7, 12, 1, false, 0, Math.PI)), mat(col), 0, 0.2, 0, boat); hull.rotation.set(Math.PI / 2, 0, Math.PI / 2); hull.scale.set(1, 2.6, 1);
    mesh(keep(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6)), post, 0, 1.3, 0.3, boat);
    const sail = mesh(keep(new THREE.PlaneGeometry(1, 1.4)), mat(0xfffaf0, { side: THREE.DoubleSide }), 0.02, 1.5, -0.2, boat); sail.rotation.y = Math.PI / 2;
    boats.push(boat);
  }

  // Instanced nature: trees, flowers, rocks, fence posts. Placement is fixed (seeded) and keeps walks, water, the
  // plaza and every building clear.
  // v1.10.11: where the trees, flowers, bushes, rocks, fence posts and lamps stand comes from island-terrain.js (the
  // server keeps events clear of them too)
  const { trees, flowers, bushes, tufts, rocks, posts, lampSpots } = nature();
  const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const v3 = new THREE.Vector3(); const sc = new THREE.Vector3(); const tint = new THREE.Color();
  // One instanced mesh per square of the island (CELL units), so whatever is off screen (or outside the shadow area
  // around the player) is skipped as a whole instead of drawing every tree on the island every frame. `color(item)`
  // gives each copy its own slight tint (one draw call, no two trees exactly alike).
  // v1.10.13: the island's small nature (trees, bushes, flowers, grass, stones) is not instanced but baked: every copy
  // of every kind in a CELL square goes into one static mesh (one for things that cast shadows, one for the rest), with
  // its tint in the vertex colours -- a few dozen draw calls for the whole island's greenery instead of one per kind
  // per square. Still culled square by square when off screen.
  const baked = new Map(); // `${cx},${cz},${shadow}` -> [{ geometry, matrix, color }]
  const bakedParent = new Map(); // (N1: a 새 섬 square's baked mesh -> its group)
  // v1.10.17: a list given a `target` (registry ids, e.g. ['nature.tree.round', 'nature.tree']) that has a model to load
  // is kept apart and handed to `assets.batch`, which shows the model for its copies near the player (asset-loader.js).
  // v1.10.18: such a list is not baked but drawn as one InstancedMesh per square (its tint per copy) -- the same one draw
  // call per square -- so the loader can take single copies out of it: the near ones become models, the rest stay.
  // Placement, sizes and turns are exactly the procedural ones, so where things stand, the circles round them and the
  // islanders' routes stay as they were.
  const groups = []; // { target, cells: [{ x, z, parent, procedural: [InstancedMesh], matrices, colors, shadow }] }
  // v1.10.29 `extra`: [[geometry, material, shadow]] more procedural meshes drawn with the same matrices (a lamp's bulb,
  // its geometry already lifted onto the pole) -- a model replaces all of them together.
  // N1 새 섬 (notes island-expansion §8-4, 164A): what stands on it (marked isle2) goes into a group of its own per parent and
  // 60 m square under the island's root -- shown only near it, and a square past the fog (180 m) not drawn (isle2View)
  const isle2Cells = new Map(); // `${parent.id},${cx},${cz}` -> { group, x, z }
  const isle2Cell = (parent, x, z) => {
    const cx = Math.floor(x / 60); const cz = Math.floor(z / 60); const key = `${parent.id},${cx},${cz}`; let c = isle2Cells.get(key);
    if (!c) { const group = new THREE.Group(); group.name = 'isle2-cell'; (parent === scene ? isle2Root : parent).add(group); c = { group, x: (cx + 0.5) * 60, z: (cz + 0.5) * 60, inner: parent !== scene }; isle2Cells.set(key, c); }
    return c.group;
  };
  /* (one list per kind as before -- the model loader's lists the same; a 새 섬 item's square under its group: `where`) */
  /* (1.10.369 §9 무게: 별마루섬's thick wood in 40 m batches -- a 60 m one just touching the view or the sun's shadow box was drawn whole, twice; 30 m was over the 316 draw count) */
  const instanced = (geometry, material, list, place, opts = {}) => instancedOne(geometry, material, list, place, maps2 && list.some((it) => it.isle2) ? { ...opts, cell: Math.min(opts.cell ?? 40, 40), where: (it) => (it.isle2 ? isle2Cell(opts.parent || scene, it.x, it.z) : null) } : opts);
  const instancedOne = (geometry, material, list, place, { shadow = true, cell = 40, color = null, target = null, extra = [], parent = scene, where = null } = {}) => { // v1.10.73 parent: a group shown by quality
    if (!list.length) return;
    /* (검토 369 #5: the hole round me only on the trees and bushes -- the loader's own list; rocks, flowers, grass and the far clumps plain, no `discard`) */
    if (material === natureMat && target && [].concat(target).some((id) => SEE_IDS.test(id))) material = natureSee;
    else if (material === natureMat && target && [].concat(target).some((id) => SEE_CLIFF_IDS.test(id))) material = natureCliffSee; /* (380: the stand-in cliffs by SEE.cliff) */
    const g = target && assets?.wants(target) ? { target, cells: [] } : null;
    if ((material === natureMat || material === natureSee) && !g) {
      for (const item of list) {
        place(item, 0);
        const own = where?.(item); const key = `${material === natureSee ? 'see:' : ''}${Math.floor(item.x / cell)},${Math.floor(item.z / cell)},${shadow ? 1 : 0}${own ? `,${own.uuid}` : ''}`; /* (N1: 새 섬's into its own square's group) */ if (own) bakedParent.set(key, own);
        if (!baked.has(key)) baked.set(key, []);
        baked.get(key).push({ geometry, matrix: m4.clone(), color: color ? color(item, tint).clone() : null });
      }
      return;
    }
    keep(geometry);
    const cells = new Map(); const cellParent = new Map();
    for (const item of list) { const own = where?.(item); const key = `${Math.floor(item.x / cell)},${Math.floor(item.z / cell)}${own ? `,${own.uuid}` : ''}`; if (!cells.has(key)) { cells.set(key, []); cellParent.set(key, own || parent); } cells.get(key).push(item); }
    for (const [key, items] of cells) {
      const parentNow = cellParent.get(key);
      const im = new THREE.InstancedMesh(geometry, material, items.length);
      const matrices = []; const colors = [];
      items.forEach((item, i) => {
        place(item, i); im.setMatrixAt(i, m4);
        if (color) { const c = color(item, tint); im.setColorAt(i, c); colors.push(c.clone()); }
        matrices.push(m4.clone());
      });
      im.computeBoundingSphere(); im.castShadow = shadow; im.receiveShadow = true; if (shadow && !(material.alphaTest > 0)) im.customDepthMaterial = INST_DEPTH; /* (1.10.352 §9-1: the batches' own shadow-depth material) */ parentNow.add(im);
      const more = extra.map(([geo, mat2, cast]) => { keep(geo); const e = new THREE.InstancedMesh(geo, mat2, items.length); matrices.forEach((mm, i) => e.setMatrixAt(i, mm)); e.computeBoundingSphere(); e.castShadow = cast; parentNow.add(e); return e; });
      if (g) { const [cx, cz] = key.split(',').map(Number); g.cells.push({ x: (cx + 0.5) * cell, z: (cz + 0.5) * cell, parent: parentNow, procedural: [im, ...more], matrices, colors: color ? colors : null, shadow }); }
    }
    if (g) groups.push(g);
  };
  const setM = (x, y, z, s, sy = s, ry = 0) => { q.setFromAxisAngle(v3.set(0, 1, 0), ry); m4.compose(v3.set(x, y, z), q, sc.set(s, sy, s)); };
  // v1.10.13 환경 비주얼: a few kinds of each thing, each kind one merged shape (island.js `part`/`mergeColored`) with
  // soft top-to-bottom shading, every copy turned, sized and tinted a little differently. Which kind stands where comes
  // from its position (not the seeded placement), so trees stay where they were -- their circles, events and the
  // islanders' paths are unchanged.
  const hash = (x, z, k = 0) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
  const natureMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  const natureSee = keep(seeThrough(natureMat)); /* (1.10.369 §6: the hole round me -- the trees' and bushes' copy, instancedOne picks it by target) */
  const natureCliffSee = keep(seeThrough(natureMat, 'rock')); /* (380: the cliffs' -- by SEE.cliff) */
  // (문제 기록 3회차 8: the scattered pieces on the ground as drawn -- the 2 m mesh, not the formula, which on the ridge's slopes
  // stood metres off it -- and the small ones only where they sit: T.settledSpot)
  const onMesh = (x, z) => T.meshGroundHeight(x, z); const settled = (p) => T.settledSpot(p.x, p.z);
  const SH = [0.72, 1.06]; // shaded underside, sunlit top
  const trunk = (h, r, color = 0x9b6b47) => part(new THREE.CylinderGeometry(r * 0.75, r, h, 7), color, 0, h / 2, 0, { shade: [0.75, 1] });
  const crown = (geo, color, x, y, z, s, sy = s) => part(geo, color, x, y, z, { sx: s, sy, sz: s, shade: SH });
  const SPH = new THREE.SphereGeometry(0.5, 8, 6); const CONE = new THREE.ConeGeometry(0.5, 1, 7);
  const TREE_KINDS = [ // [name, share, parts]
    ['round', 0.3, [trunk(1.5, 0.27), crown(SPH, 0x76c267, 0, 2.05, 0, 2.5, 2.2), crown(SPH, 0x86cf74, 0.45, 2.75, 0.25, 1.7, 1.5)]],
    ['tiered', 0.18, [trunk(1.6, 0.25), crown(SPH, 0x6fbd62, 0, 1.85, 0, 2.6, 1.6), crown(SPH, 0x7fc86d, -0.1, 2.6, 0.05, 2.0, 1.4), crown(SPH, 0x93d47e, 0.05, 3.2, 0, 1.25, 1.0)]],
    ['pine', 0.16, [trunk(1.1, 0.22, 0x8a5f40), crown(CONE, 0x4f9e63, 0, 1.6, 0, 2.3, 1.7), crown(CONE, 0x5aab6c, 0, 2.45, 0, 1.8, 1.5), crown(CONE, 0x67b876, 0, 3.2, 0, 1.25, 1.3)]],
    ['tall', 0.12, [trunk(2.0, 0.2), crown(SPH, 0x6cbf66, 0, 3.0, 0, 1.7, 3.0)]],
    ['blossom', 0.06, [trunk(1.4, 0.24, 0x8f5f45), crown(SPH, 0xf6b8cf, 0, 2.05, 0, 2.4, 2.0), crown(SPH, 0xfbd0de, -0.4, 2.7, 0.2, 1.5, 1.3)]],
    ['fruit', 0.06, [trunk(1.4, 0.26), crown(SPH, 0x6fbf5e, 0, 2.05, 0, 2.4, 2.1), ...[[0.9, 1.7, 0.6], [-0.7, 2.3, 0.8], [0.3, 2.6, -0.95], [-0.9, 1.8, -0.4]].map(([x, y, z]) => crown(SPH, 0xf2994a, x, y, z, 0.26))]],
    ['sapling', 0.08, [trunk(0.9, 0.11), crown(SPH, 0x8ad27a, 0, 1.15, 0, 0.95, 0.9)]],
    ['stump', 0.04, [part(new THREE.CylinderGeometry(0.42, 0.5, 0.45, 9), 0xa9774f, 0, 0.22, 0, { shade: [0.8, 1] }), part(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 9), 0xe8c99a, 0, 0.455, 0), crown(SPH, 0x7cbf5c, 0.55, 0.12, 0.2, 0.45, 0.3)]],
  ];
  // v1.10.77: the kind comes from island-terrain (one rule with the server's fruit trees); a fruit-kind tree that is not
  // a harvest tree (no free spot at its trunk) is drawn plain, so no tree shows fruit that cannot be picked
  const kindOf = (t) => { const name = globalThis.IslandTerrain.treeKind(t); const k = TREE_KINDS.findIndex(([n]) => n === name); return name === 'fruit' ? 0 : Math.max(0, k); };
  // 묶음 5 각진 자연물 (assets 63): about a third of the round, tiered, pine and young trees stand as the angular ones (its
  // place, size and turn as before -- the circle round it and the islanders' routes the same; the tall and the blossom
  // stay, each season keeping every kind), never two of a kind side by side as a rule of the hash
  const ANGULAR_TREES = ['block', 'stack', 'spire'];
  const angularTree = (t) => ['round', 'tiered', 'pine', 'sapling'].includes(globalThis.IslandTerrain.treeKind(t)) && hash(t.x, t.z, 40) < 0.34 ? ANGULAR_TREES[Math.min(2, Math.floor(hash(t.x, t.z, 41) * 3))] : null;
  const byParent = (every) => [[every, scene]];
  // v1.10.29: stumps come in two models (short, tall), each stump's from its place
  TREE_KINDS.forEach(([name, , parts], k) => {
    const every = trees.filter((t) => kindOf(t) === k && !angularTree(t) && !globalThis.IslandTerrain.harvestTrees().some(h => h.x === t.x && h.z === t.z));
    const geo = mergeColored(parts);
    for (const [all, parent] of byParent(every)) { /* (v1.10.310: the pilot patch's trees are the island's again) */
      const splits = name === 'stump' ? [0, 1].map((v) => [all.filter((t) => (hash(t.x, t.z, 18) < 0.5 ? 0 : 1) === v), [`nature.tree.stump.${v}`, 'nature.tree.stump', 'nature.tree']]) : [[all, [`nature.tree.${name}`, 'nature.tree']]];
      for (const [list, target] of splits) {
        if (!list.length) continue;
        instanced(geo, natureMat, list, (t) => setM(t.x, onMesh(t.x, t.z) - 0.05, t.z, t.s * (0.9 + hash(t.x, t.z, 1) * 0.2), t.s * (0.85 + hash(t.x, t.z, 2) * 0.35), t.yaw ?? hash(t.hx ?? t.x, t.hz ?? t.z, 3) * TAU),
          { cell: 60, color: (t, c) => c.setHSL(0.02 * (hash(t.x, t.z, 4) - 0.5), 0.12, 0.9 + hash(t.x, t.z, 5) * 0.14), target, parent });
      }
    }
  });
  const facet = (geo, color, x, y, z, s, sy = s) => part(geo, color, x, y, z, { sx: s, sy, sz: s, shade: SH });
  const BOX = new THREE.BoxGeometry(1, 1, 1); const OCT = new THREE.OctahedronGeometry(0.5, 0);
  const ANGULAR_STAND = { block: [trunk(1.6, 0.22), facet(BOX, 0x6fae4f, 0, 2.6, 0, 2.2, 1.9)], stack: [trunk(1.4, 0.2), facet(BOX, 0xc0504d, 0, 2.0, 0, 1.6, 0.9), facet(BOX, 0xd0645a, 0, 2.9, 0, 1.2, 0.9)], spire: [trunk(1.2, 0.18), facet(OCT, 0x4f8f5a, 0, 2.7, 0, 1.4, 3.2)] };
  for (const name of ANGULAR_TREES) {
    const every = trees.filter((t) => angularTree(t) === name && !globalThis.IslandTerrain.harvestTrees().some(h => h.x === t.x && h.z === t.z)); if (!every.length) continue;
    const geo = mergeColored(ANGULAR_STAND[name]);
    for (const [list, parent] of byParent(every)) {
      if (!list.length) continue;
      instanced(geo, natureMat, list, (t) => setM(t.x, onMesh(t.x, t.z) - 0.05, t.z, t.s * (0.9 + hash(t.x, t.z, 1) * 0.2), t.s * (0.85 + hash(t.x, t.z, 2) * 0.35), t.yaw ?? hash(t.hx ?? t.x, t.hz ?? t.z, 3) * TAU),
        { cell: 60, color: (t, c) => c.setHSL(0.02 * (hash(t.x, t.z, 4) - 0.5), 0.12, 0.9 + hash(t.x, t.z, 5) * 0.14), target: [`angular.tree_${name}`], parent });
    }
  }
  /* (v1.10.316 렉 줄이기 2차 ④: the 36 fruit trees one instanced batch a square, as the island's other trees -- they were
     36 models of their own; picking goes by harvestTrees()' spots, as before) */
  instanced(mergeColored(TREE_KINDS[0][2]), natureMat, globalThis.IslandTerrain.harvestTrees(), (t) => setM(t.x, ground(t.x, t.z), t.z, 1, 1, t.yaw), { target: 'tree.harvest' });
  for (const t of trees) solids.push({ nature: true, x: t.x, z: t.z, r: globalThis.IslandTerrain.harvestTrees().some(h => h.x === t.x && h.z === t.z) ? 0.5 * t.s : 0.75 * t.s }); // (문제 기록 13: a fruit tree's trunk, not 0.2 -- one walked into it)

  // Flowers: one mesh, each a little bloom with its colour per copy.
  const flowerColors = [0xff9ec7, 0xffe27a, 0xffffff, 0xc4a5ff, 0xff8f8f];
  const bloom = mergeColored([part(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 4), 0x5f9e4f, 0, 0.11, 0), part(new THREE.SphereGeometry(0.5, 6, 3), 0xffffff, 0, 0.24, 0, { sx: 0.24, sy: 0.14, sz: 0.24 })]);
  // v1.10.29: each colour its own model (nature.flower.<colour>: tulip, daisy, wildflowers, lavender, poppy), never one
  // model tinted -- a tint would colour the leaves too. Without models the five lists bake together as one did.
  for (let k = 0; k < flowerColors.length; k += 1) {
    instanced(bloom, natureMat, flowers.filter((f) => f.c === k && settled(f)), (f) => setM(f.x, onMesh(f.x, f.z), f.z, 0.8 + hash(f.x, f.z) * 0.5, undefined, hash(f.z, f.x) * TAU), { shadow: false, cell: 60, color: (f, c) => c.set(flowerColors[f.c]), target: [`nature.flower.${k}`, 'nature.flower'] });
  }
  // Bushes: round clusters of a few blobs (two shapes), darker underneath, each tinted a little.
  const BUSH_KINDS = [
    [crown(SPH, 0x6fbf5e, 0, 0.42, 0, 1.6, 1.05), crown(SPH, 0x7cc86a, 0.55, 0.35, 0.25, 1.05, 0.8), crown(SPH, 0x83cf6c, -0.5, 0.32, -0.15, 0.95, 0.7)],
    [crown(SPH, 0x66b85a, 0, 0.36, 0, 1.3, 0.85), crown(SPH, 0x74c463, 0.6, 0.3, 0, 1.0, 0.7), crown(SPH, 0x7cc86a, -0.55, 0.28, 0.2, 0.95, 0.65), crown(SPH, 0x8ad27a, 0.05, 0.62, 0.1, 0.8, 0.55)],
  ];
  const bushKind = (b) => { const h = hash(b.x, b.z, 6); return h < 0.34 ? 0 : h < 0.67 ? 1 : 2; }; // (묶음 5: the third the angular bush)
  instanced(mergeColored([facet(OCT, 0x6fae4f, 0, 0.5, 0, 1.3, 1.1), facet(BOX, 0x7cbc5c, 0.35, 0.35, 0.1, 0.7, 0.6)]), natureMat, bushes.filter((b) => bushKind(b) === 2),
    (b) => setM(b.x, onMesh(b.x, b.z) - 0.04, b.z, b.s * 0.95, b.s * (0.8 + hash(b.x, b.z, 7) * 0.3), b.yaw ?? hash(b.hx ?? b.x, b.hz ?? b.z, 8) * TAU), { cell: 60, color: (b, c) => c.setHSL(0.02 * (hash(b.x, b.z, 9) - 0.5), 0.1, 0.88 + hash(b.x, b.z, 10) * 0.16), target: ['angular.bush'] });
  BUSH_KINDS.forEach((parts, k) => instanced(mergeColored(parts), natureMat, bushes.filter((b) => bushKind(b) === k),
    (b) => setM(b.x, onMesh(b.x, b.z) - 0.04, b.z, b.s * 0.95, b.s * (0.8 + hash(b.x, b.z, 7) * 0.3), b.yaw ?? hash(b.hx ?? b.x, b.hz ?? b.z, 8) * TAU), { cell: 60, color: (b, c) => c.setHSL(0.02 * (hash(b.x, b.z, 9) - 0.5), 0.1, 0.88 + hash(b.x, b.z, 10) * 0.16), target: [`nature.bush.${k}`, 'nature.bush'] }));
  for (const b of bushes) solids.push({ nature: true, x: b.x, z: b.z, r: 0.75 * b.s });
  // Grass: small clumps of soft blades (not spikes), lighter at the tips.
  const blade = (rx, rz, h) => part(new THREE.ConeGeometry(0.05, h, 3, 1, true), 0x7cbf5c, Math.sin(rz) * h * 0.25, h / 2, -Math.sin(rx) * h * 0.25, { rx, rz, shade: [0.7, 1.15] });
  const clump = keep(mergeColored([blade(0, 0, 0.42), blade(0.35, 0.3, 0.34), blade(-0.3, -0.35, 0.32)]));
  // v1.10.31 잡초 채집: the island's tufts are the weeds now -- drawn by the scene from the server's list (pulled ones
  // gone, new ones grown at midnight), with this shape when the weed model is not there (plaza-scene setWeeds)
  void tufts;

  const pebble = keep(mergeColored([part(new THREE.IcosahedronGeometry(1, 0), 0xffffff, 0, 0, 0, { shade: [0.8, 1.05] })])); // white, tinted per copy
  // v1.10.20: three rock shapes for models (round, wide, tall), each rock's from its place; without models the three
  // lists bake together exactly as one did
  // v1.10.32 해안 돌: about half the rocks on the beaches (not the cliffs) are a low cluster of shore stones (04 pack),
  // lying along the shoreline, in the same places -- nothing new to walk round
  const shoreStones = T.rockKind ? (r) => T.rockKind(r) === 'shore' /* (G4a: the terrain says which rock is which -- what blocks follows it) */ : (r) => (T.dalmaru ? coastDist(r.x, r.z) < 4 : cliffAt(r.x, r.z) < 0.4) && hash(r.x, r.z, 31) < 0.5; // (달마루섬 6회차 1: the rocks at the water are the rocky shore's now)
  // 묶음 5: the purple crystal heap at three places (the inland rocks lowest by their hash), and some inland rocks angular
  const inland = rocks.filter((r) => !shoreStones(r)); const crystals = new Set(inland.slice().sort((a, b) => hash(a.x, a.z, 43) - hash(b.x, b.z, 43)).slice(0, 3));
  const ANGULAR_ROCKS = ['rock_lump', 'rock_small', 'rock_block'];
  const angularRock = T.rockKind ? (r) => (/^rock_/.test(T.rockKind(r)) ? T.rockKind(r) : null) : (r) => (crystals.has(r) ? 'rock_stack' : hash(r.x, r.z, 41) < 0.3 ? ANGULAR_ROCKS[Math.min(2, Math.floor(hash(r.x, r.z, 42) * 3))] : null);
  for (const name of [...ANGULAR_ROCKS, 'rock_stack']) instanced(pebble, natureMat, inland.filter((r) => angularRock(r) === name && settled(r)), (r) => setM(r.x, onMesh(r.x, r.z) + (name === 'rock_stack' ? 0 : 0.1), r.z, r.s, r.s * 0.7, r.yaw ?? r.r),
    { cell: 60, color: (r, c) => c.set(name === 'rock_stack' ? 0x9b7fd6 : name === 'rock_block' ? 0xd99a9a : 0xb8b0a4), target: [`angular.${name}`] });
  for (let k = 0; k < 3; k += 1) {
    instanced(pebble, natureMat, rocks.filter((r) => settled(r) && !shoreStones(r) && !angularRock(r) && Math.min(2, Math.floor(hash(r.x, r.z, 17) * 3)) === k), (r) => setM(r.x, onMesh(r.x, r.z) + 0.1, r.z, r.s, r.s * 0.7, r.yaw ?? r.r),
      { cell: 60, color: (r, c) => c.set(0xb8b0a4).offsetHSL(0, 0, (hash(r.x, r.z, 13) - 0.5) * 0.12), target: [`nature.rock.${k}`, 'nature.rock'] });
  }
  instanced(pebble, natureMat, rocks.filter(shoreStones), (r) => setM(r.x, onMesh(r.x, r.z) + 0.1, r.z, r.s, r.s * 0.7, -(Math.atan2(r.z, r.x) + Math.PI / 2)),
    { cell: 60, color: (r, c) => c.set(0xb8b0a4).offsetHSL(0, 0, (hash(r.x, r.z, 13) - 0.5) * 0.12), target: ['nature.shoreStones', 'nature.rock.1', 'nature.rock'] });
  if (T.rockBlocks) for (const r of rocks) if (settled(r) && T.rockBlocks(r)) solids.push({ nature: true, x: r.x, z: r.z, r: 0.8 * r.s }); // (G4a 사용자 「바위들은 뚫고 지나가지 못하게」: all but the pebble and the shore's low stones)
  instanced(new THREE.CylinderGeometry(0.08, 0.1, 1, 6), post, posts, (p) => setM(p.x, onMesh(p.x, p.z) + 0.5, p.z, 1));
  // 묶음 5: reeds on the river's and the lake's banks (decoration -- nothing to walk round), cliff pieces on the cliff
  // edges facing the sea (walked round: there is no going over the edge anyway)
  const Dm = T.dalmaru;
  const seeCliffs = []; /* (380 「건물, 절벽 등에만」: the coast's cliff models, seen through when one hides me) */
  if (Dm?.riverDist) {
    const reeds = []; const cliffs = [];
    for (let x = -160; x < 160; x += 2) for (let z = -160; z < 200; z += 2) {
      if (coastDist(x, z) < 3 || walkDist(x, z) < 1.4 || onBridge(x, z) || hash(x, z, 44) > 0.4) continue;
      const r = Dm.riverDist(x, z); const l = Dm.lakeDist(x, z); if ((r > 0.2 && r < 1.6) || (l > 0.2 && l < 1.6)) reeds.push({ x: x + (hash(x, z, 45) - 0.5), z: z + (hash(x, z, 46) - 0.5), k: Math.min(3, Math.floor(hash(x, z, 47) * 4)) });
    }
    for (let a = 0; a < TAU; a += TAU / 220) {
      for (let rad = 60; rad < 200; rad += 1.5) { const x = Math.cos(a) * rad; const z = Math.sin(a) * rad; const cd = coastDist(x, z); if (cd > 1.2 && cd < 2.6 && cliffAt(x, z) > 0.7 && walkDist(x, z) > 3 && !cliffs.some((c) => Math.hypot(c.x - x, c.z - z) < 14)) { cliffs.push({ x, z, yaw: -a + Math.PI / 2, k: cliffs.length % 2 }); break; } }
    }
    const reedGeo = mergeColored([part(new THREE.CylinderGeometry(0.02, 0.03, 0.55, 4), 0x7a9a4a, 0, 0.27, 0), part(new THREE.CylinderGeometry(0.02, 0.03, 0.45, 4), 0x86a656, 0.08, 0.22, 0.04)]);
    for (let k = 0; k < 4; k += 1) instanced(reedGeo, natureMat, reeds.filter((r) => r.k === k), (r) => setM(r.x, onMesh(r.x, r.z) - 0.02, r.z, 1, 1, hash(r.x, r.z, 48) * TAU), { shadow: false, cell: 60, target: [`angular.grass_${'abcd'[k]}`] });
    for (let k = 0; k < 2; k += 1) instanced(mergeColored([facet(BOX, 0x8f8a7c, 0, 0.8, 0, 2.4, 1.6)]), natureMat, cliffs.filter((c) => c.k === k), (c) => setM(c.x, ground(c.x, c.z) - 0.2, c.z, 1, 1, c.yaw), { cell: 60, target: [`angular.cliff_${'ab'[k]}`] });
    for (const c of cliffs) solids.push({ nature: true, x: c.x, z: c.z, r: 1.2 });
    for (const c of cliffs) seeCliffs.push({ x: c.x, z: c.z, y: ground(c.x, c.z) - 0.2 }); /* (380) */
  }
  // (1.10.337 문제 기록 11-16 A2·A3: no cover on 대청마당's paving -- its rectangle, the fountain's disc and its walks --, in the 관공서
  // yard, or in the quarry's dug ground -- the wild flowers below, the season's drifts and the ground cover alike)
  const bareGround = (x, z) => Boolean(T.inPlaza?.(x, z, 1.5)) || Boolean(T.inTownhall?.(x, z, 2)) || Boolean(globalThis.IslandQuarry?.inArea?.(x, z, 2))
    || (T.roadDist ? T.roadDist(x, z) < T.ROAD.half + 0.4 : false); /* (T1 고침, 문제 기록 11-18 「도로, 인도 위에도 흔들리는 풀들」: none on the taxi road's lanes and walks) */
  // G4a (assets 112): fallen logs and palms (blocking: the terrain's rounds), tall grass and lily pads / lotus (walked
  // through, on the water) -- where the terrain scattered them; each a plain stand-in until its model is in
  const N4 = nature(); /* (not G: the shared shapes) */
  if (N4.logs) {
    const bark = 0x8a6a48; const moss = 0x6f9a4f;
    const LOG_GEO = [[part(new THREE.CylinderGeometry(0.2, 0.2, 1.8, 7), bark, 0, 0.2, 0, { rz: Math.PI / 2 })], [part(new THREE.CylinderGeometry(0.21, 0.21, 1.8, 7), moss, 0, 0.21, 0, { rz: Math.PI / 2 })],
      [part(new THREE.CylinderGeometry(0.2, 0.2, 2.0, 7), moss, 0, 0.2, 0, { rz: Math.PI / 2 }), part(new THREE.CylinderGeometry(0.15, 0.15, 0.9, 6), moss, 0.3, 0.17, 0.3, { rz: Math.PI / 2, ry: -0.8 })]];
    LOG_GEO.forEach((parts, k) => instanced(mergeColored(parts), natureMat, N4.logs.filter((l) => l.kind === k && settled(l)), (l) => setM(l.x, onMesh(l.x, l.z), l.z, 1, 1, l.yaw), { cell: 60, target: [`nature.log.${k}`] }));
    for (const l of N4.logs) if (settled(l)) for (const o of T.logRounds(l)) solids.push({ nature: true, ...o });
    const palmGeo = mergeColored([part(new THREE.CylinderGeometry(0.13, 0.22, 4.4, 7), 0x9a7a55, 0, 2.2, 0), crown(SPH, 0x5fae4f, 0, 4.6, 0, 2.6, 0.7)]);
    for (let k = 0; k < 3; k += 1) instanced(palmGeo, natureMat, N4.palms.filter((p) => p.kind === k && settled(p)), (p) => setM(p.x, onMesh(p.x, p.z), p.z, p.s, p.s, p.yaw), { cell: 60, target: [`nature.palm.${k}`] });
    for (const p of N4.palms) if (settled(p)) solids.push({ nature: true, x: p.x, z: p.z, r: 0.3 * p.s });
    /* (1.10.337 문제 기록 11-16 B1 사용자 111A 「장식용 풀이 … 그냥 잡초로 보이는데」: the tall grass clumps read as weeds one cannot pull -- in
       their places small wild flowers, low and plainly no weed (the weeds alone look like one); off the quarry and the paving as the cover) */
    const WILD = ['nature.flower.2', 'nature.flower.1', 'nature.flower.4'];
    const wildStand = keep(mergeColored([part(new THREE.CylinderGeometry(0.015, 0.02, 0.22, 4), 0x6f9a4f, 0, 0.11, 0), part(new THREE.SphereGeometry(0.07, 6, 5), 0xf2e6a0, 0, 0.24, 0)]));
    for (let k = 0; k < 3; k += 1) instanced(wildStand, natureMat, N4.grass.filter((g) => g.kind === k && settled(g) && !bareGround(g.x, g.z)), (g) => setM(g.x, onMesh(g.x, g.z), g.z, Math.min(1, g.s) * 0.85, Math.min(1, g.s) * 0.85, g.yaw), { shadow: false, cell: 60, target: [WILD[k]] });
    // v1.10.310 덩굴 (assets 112): hung down the steep faces (island-vines.js, tools/vine-spots.js: 총괄 #460 -- along the face, x2.2,
    // a few side by side) -- strands and drapes; the stand-in a thin green sheet of the model's size (its origin at the bottom, its
    // face +z out over the drop, its top tilted back toward the face)
    const vines = globalThis.IslandVines?.SPOTS || []; const vineTurn = new THREE.Euler();
    [['strands', 0.26, 1.6], ['drape', 2.4, 0.76]].forEach(([kind, w, h], k) => instanced(mergeColored([part(new THREE.BoxGeometry(w, h, 0.04), 0x4f8a3f, 0, h / 2, 0)]), natureMat, vines.filter((v) => v[0] === kind).map(([, x, y, z, yaw, tilt, s]) => ({ x, y, z, yaw, tilt, s })),
      (v) => { q.setFromEuler(vineTurn.set(-v.tilt, v.yaw, 0, 'YXZ')); m4.compose(v3.set(v.x, v.y, v.z), q, sc.set(v.s, v.s, v.s)); }, { shadow: false, cell: 60, target: [`nature.vine.${k}`] }));
    const padGeo = mergeColored([part(new THREE.CylinderGeometry(0.45, 0.45, 0.03, 9), 0x5f9e4f, 0, 0.015, 0)]);
    for (let k = 0; k < 4; k += 1) instanced(padGeo, natureMat, N4.lilies.filter((l) => l.kind === k), (l) => setM(l.x, T.streamWaterHeight(l.x, l.z) + 0.01, l.z, 1, 1, l.yaw), { shadow: false, cell: 60, target: [k < 2 ? `water.lily.${k}` : `water.lotus.${k - 2}`] });
  }
  // 1.10.367 N1b 별마루섬 숲 (notes docs/byeolmaru-forest-n1b-20261118.md, assets 156): where the terrain put them (dalmaru-island
  // nature().forest) -- the big trees, mossy rocks and fallen logs (blocking: forest156.js's circles), the ferns (walked through,
  // gone past 25 m), 별지기 느티 (40 m; its stand-in its trunk, crown and root boxes) -- each a plain stand-in until its model is in;
  // seen from afar (멀리 모양) the wood as clumps over the far mesh's canopy, 별지기 느티 a picture standing out of it
  const F156 = globalThis.Forest156; const FOREST = N4.forest;
  if (F156 && FOREST) {
    const bark = 0x7a5638; const DEG = Math.PI / 180;
    const FOREST_STAND = {
      tree_big_fir: [trunk(4, 0.55, bark), crown(CONE, 0x3f7f55, 0, 6, 0, 6.2, 6), crown(CONE, 0x4a8c5f, 0, 9.2, 0, 4.6, 5), crown(CONE, 0x56996a, 0, 12, 0, 3, 4.2)],
      tree_big_pine: [trunk(8, 0.5, 0xa0583a), crown(SPH, 0x4f8a50, 0, 9, 0, 7, 2.6), crown(SPH, 0x5a965a, 1.5, 11.2, 0.8, 4.5, 2)],
      tree_big_oak: [trunk(5, 1.08, bark), crown(SPH, 0x5f9e4f, 0, 8, 0, 10.5, 7), crown(SPH, 0x6aab58, 1.5, 10, 1, 6, 4)],
      rock_mossy_a: [facet(OCT, 0x8f8a7c, 0, 0.55, 0, 2.0, 1.3)],
      rock_mossy_b: [facet(OCT, 0x8f8a7c, -0.55, 0.45, -0.05, 1.9, 0.9), facet(OCT, 0x8a8576, 0.8, 0.4, 0.15, 1.5, 0.8)],
      log_fallen_big: [part(new THREE.CylinderGeometry(0.55, 0.6, 7.2, 8), 0x7a5a3c, 0, 0.55, 0, { rz: Math.PI / 2 })],
      log_fallen_mid: [part(new THREE.CylinderGeometry(0.4, 0.42, 4.4, 8), 0x7a5a3c, 0, 0.4, 0, { rz: Math.PI / 2 })],
      fern_wide: [crown(CONE, 0x4f9a4a, 0, 0.3, 0, 1.6, 0.6)], fern_tall: [crown(CONE, 0x4f9a4a, 0, 0.45, 0, 1.0, 0.9)],
    };
    const lowest = (o) => Math.min(...F156.circlesAt(o.kind, o.x, o.z, o.yaw, o.s).map((c) => onMesh(c.x, c.z))); /* (a rock or log on a slope: down to its lowest round -- none of it in the air) */
    for (const [kind, parts] of Object.entries(FOREST_STAND)) {
      const list = [...FOREST.big, ...FOREST.mossy, ...FOREST.fallen, ...FOREST.ferns].filter((o) => o.kind === kind); const fern = kind.startsWith('fern'); const low = kind.startsWith('rock') || kind.startsWith('log');
      instanced(mergeColored(parts), natureMat, list, (o) => setM(o.x, (low ? lowest(o) : onMesh(o.x, o.z)) - (fern ? 0.02 : 0.1), o.z, o.s, o.s, o.yaw), { shadow: !fern, cell: 60, target: [`forest.${kind}`] });
    }
    const A = FOREST.ancient;
    if (A) {
      const boxes = F156.ANCIENT_BOXES.map(([x, z, len, w, y0, y1, yaw]) => part(new THREE.BoxGeometry(len, Math.max(0.2, y1 - y0), w), 0x6f4f34, x, (y0 + y1) / 2, z, { ry: -yaw * DEG }));
      const stand = [part(new THREE.CylinderGeometry(2.5, F156.ANCIENT_TRUNK_R, 18, 10), 0x6f4f34, 0, 9, 0, { shade: [0.75, 1] }), crown(SPH, 0x5c9a4c, 0, 28, 0, 34, 17), crown(SPH, 0x68a756, 4, 34, -3, 20, 10), ...boxes];
      instanced(mergeColored(stand), natureMat, [A], (o) => setM(o.x, onMesh(o.x, o.z), o.z, 1, 1, o.yaw), { cell: 60, target: ['forest.tree_ancient'] });
    }
    for (const o of [...FOREST.big, ...FOREST.mossy, ...FOREST.fallen]) for (const c of F156.circlesAt(o.kind, o.x, o.z, o.yaw, o.s)) solids.push({ nature: true, ...c });
    if (A) for (const c of F156.circlesAt('tree_ancient', A.x, A.z, A.yaw, 1)) solids.push({ nature: true, ...c });
    if (isle2Far) { /* (멀리 모양: a clump every ~40 m of the wood, off the camp ground, the peak's top and the tree's own place) */
      const D2 = T.dalmaru; const I2 = D2.NEW_ISLE; const clumps = [];
      for (let x = G2.x0 + 20; x < G2.x0 + G2.size; x += 40) for (let z = G2.z0 + 20; z < G2.z0 + G2.size; z += 40) {
        const cx = x + (hash(x, z, 61) - 0.5) * 16; const cz = z + (hash(x, z, 62) - 0.5) * 16;
        if (D2.newIsleCoast(cx, cz) < 14 || D2.slopeAt(cx, cz) > 0.9 || Math.hypot(cx - I2.camp.x, cz - I2.camp.z) < I2.camp.r + 10 || Math.hypot(cx - I2.peak.x, cz - I2.peak.z) < 14 || (A && Math.hypot(cx - A.x, cz - A.z) < 22)) continue;
        clumps.push({ x: cx, z: cz, k: Math.min(2, Math.floor(hash(cx, cz, 63) * 3)), yaw: hash(cx, cz, 64) * TAU, s: 0.9 + hash(cx, cz, 65) * 0.3 });
      }
      const onFar = { shadow: false, cell: 400, where: () => isle2Far };
      ['conifer', 'broad', 'mixed'].forEach((name, k) => instancedOne(mergeColored([crown(SPH, [0x4a7f4f, 0x5f8f4c, 0x557f4a][k], 0, 5, 0, 20, 10)]), natureMat, clumps.filter((c) => c.k === k), (c) => setM(c.x, ground(c.x, c.z) + 2, c.z, c.s, c.s, c.yaw), { ...onFar, target: [`forest.clump_${name}`] }));
      if (A) instancedOne(mergeColored([crown(SPH, 0x5c9a4c, 0, 28, 0, 34, 17), part(new THREE.CylinderGeometry(2.5, 3.5, 20, 6), 0x6f4f34, 0, 10, 0)]), natureMat, [A], (o) => setM(o.x, ground(o.x, o.z), o.z, 1, 1, o.yaw), { ...onFar, target: ['forest.tree_ancient_far'] });
    }
  }
  // 1.10.375 N2a-1 별마루섬's still pieces (isle2-props.js, made by tools/isle2-props.cjs; assets 136 · 152 · 152c · 157): the fence round the island and
  // its people's gate, the corner posts, the camp's fire / benches / stools, 우레's rock, the swamps' reeds and 152c's pieces, 157's spring cave -- each
  // a stand-in box of what blocks (its circles inside: dalmaru-walk) until its model comes; the swamps' mud drawn here, laid on the ground
  const P2 = globalThis.Isle2Props;
  if (P2 && maps2) {
    /* (1.10.396 문제 기록 5218e442 · 1bca464b 「목책을 뚫고 지나감」, 검토 isle2-fence-bridge-whale: 별마루섬's pieces were drawn, never in my
       solids -- the fence, its corners, the cave, the camp, the rock, the signs block me now as they block the tigers' ground) */
    for (const c of P2.solids()) solids.push({ nature: true, ...c });
    const B = P2.BOXES; const WOOD = 0x8a6440; const STONE = 0x8f8a7c;
    const box = (kind, color) => { const [w, h, d, zc] = B[kind]; return mergeColored([part(new THREE.BoxGeometry(w, h, d), color, 0, h / 2, zc)]); };
    const rows = (list, kind, k) => list.filter((a) => a[3] === k).map(([x, z, yaw]) => ({ x, z, yaw, isle2: true }));
    const onGround = (o) => setM(o.x, onMesh(o.x, o.z), o.z, 1, 1, o.yaw || 0);
    P2.FENCE_KINDS.forEach((kind, k) => {
      if (kind === 'fence_gate' || kind === 'fence_gate_wide' || kind === 'fence_gate_road' || /^fence_wicket/.test(kind)) return; /* (1.10.377: the gate on its own in plaza-scene -- its leaf opens as one comes near; 394 the wide one too; 413 · 415 the camp's and the lookout's wickets) */
      const geo = kind === 'fence_stonewall_tall' ? mergeColored([part(new THREE.BoxGeometry(2.4, 2.5, 0.66), STONE, 0, 1.25, 0), part(new THREE.BoxGeometry(0.84, 2.9, 0.84), STONE, 1.2, 1.45, 0)]) /* (1.10.415 assets 175: the wall and its pillar at +x -- over their circles) */ : kind === 'fence_gate' ? mergeColored([part(new THREE.BoxGeometry(0.24, 2.42, 0.24), WOOD, -1.08, 1.21, 0), part(new THREE.BoxGeometry(0.24, 2.42, 0.24), WOOD, 1.08, 1.21, 0), part(new THREE.BoxGeometry(2.4, 0.16, 0.2), WOOD, 0, 2.34, 0)]) : box(kind, k === 3 ? STONE : WOOD);
      instanced(geo, natureMat, rows(P2.FENCE, kind, k), onGround, { cell: 60, target: [`byeolmaru.${kind}`] });
    });
    instanced(box('fence_corner', WOOD), natureMat, P2.CORNERS.map(([x, z]) => ({ x, z, isle2: true })), onGround, { cell: 60, target: ['byeolmaru.fence_corner'] });
    /* (결정 87: the terminal yard's end posts -- where its tall palisade meets the low outer fence; 총괄: a stout round log like the palisade's, its
       point on top and one lashing band -- a flat box read as a black board) */
    if (P2.YARD_POSTS) instanced(mergeColored([part(new THREE.CylinderGeometry(0.25, 0.27, 3.5, 12), WOOD, 0, 1.75, 0), part(new THREE.ConeGeometry(0.25, 0.45, 12), WOOD, 0, 3.725, 0), part(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 12), 0xb8a06a, 0, 2.5, 0)]), natureMat, P2.YARD_POSTS.map(([x, z]) => ({ x, z, isle2: true })), onGround, { cell: 60 });
    P2.CAMP_KINDS.forEach((kind, k) => instanced(box(kind, kind === 'campfire' ? 0x6f5a48 : WOOD), natureMat, rows(P2.CAMP, kind, k), onGround, { cell: 60, target: [`newisle.${kind}`] }));
    if (P2.ROCK) instanced(box('tiger_rock', STONE), natureMat, [{ x: P2.ROCK[0], z: P2.ROCK[1], yaw: P2.ROCK[2], isle2: true }], (o) => setM(o.x, onMesh(o.x, o.z) - (P2.ROCK[3] || 0), o.z, 1, 1, o.yaw) /* (448: sunk -- isle2-props ROCK[3]) */, { cell: 60, target: ['byeolmaru.tiger_rock'] });
    if (P2.SIGN) instanced(box('sign_tiger', 0xc9a26b), natureMat, [{ x: P2.SIGN[0], z: P2.SIGN[1], yaw: P2.SIGN[2], isle2: true }], onGround, { cell: 60, target: ['byeolmaru.sign_tiger'] }); /* (호랑이 출몰 -- outside the gate, beside the walk) */
    P2.REED_KINDS.forEach((kind, k) => instanced(mergeColored([crown(CONE, 0x6f8f3f, 0, 0.6, 0, 0.7, 1.2)]), natureMat, rows(P2.REEDS, kind, k), onGround, { shadow: false, cell: 60, target: [`byeolmaru.${kind}`] }));
    P2.DECO_KINDS.forEach((kind, k) => { const lily = kind.startsWith('swamp_lily');
      instanced(kind === 'swamp_stones' ? box(kind, STONE) : mergeColored([crown(SPH, lily ? 0x5f9a4a : 0x7a8f45, 0, lily ? 0.02 : 0.3, 0, 0.8, lily ? 0.06 : 0.6)]), natureMat, rows(P2.DECO, kind, k),
        (o) => setM(o.x, onMesh(o.x, o.z) + (lily ? 0.045 : 0), o.z, 1, 1, o.yaw), { shadow: kind === 'swamp_stones', cell: 60, target: [`byeolmaru.${kind}`] }); });
    { const C = P2.CAVE; const y = T.creekWaterY ? T.creekWaterY(C.x, C.z) : onMesh(C.x, C.z); /* (its origin the creek's first water -- 157 README) */
      instanced(mergeColored(P2.CAVE_BOXES.map((b) => part(new THREE.BoxGeometry(b.w, b.h, b.d), STONE, b.x, b.y, b.z))), natureMat, [{ x: C.x, z: C.z, yaw: C.yaw, isle2: true }], (o) => setM(o.x, y, o.z, 1, 1, o.yaw), { cell: 60, target: ['spring.cave'] }); }
    // the swamps' mud (152's own is a ring laid on the ground -- drawn here the same way: its outline, the ground under each point + 3 cm, soft at its rim)
    const mud = keep(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    P2.SWAMPS.forEach(([sx, sz], i) => {
      const ol = P2.SWAMP_OUTLINES[i]; const RINGS = [[0, 0.16, 1], [0.45, 0.16, 1], [0.7, 0.03, 1], [1, 0.03, 0]]; /* (share of the way out, lift, alpha) */ const pos = []; const col = []; const idx = [];
      const MUD = new THREE.Color(0x4f5530); const POOL = new THREE.Color(0x2f3f38);
      RINGS.forEach(([f, lift, a], r) => ol.forEach(([ox, oz]) => { const x = sx + (ox - sx) * f; const z = sz + (oz - sz) * f; pos.push(x, onMesh(x, z) + 0.03 + (r < 2 ? 0.015 : 0), z); const c = r < 2 ? POOL : MUD; col.push(c.r, c.g, c.b, a); }));
      const n = ol.length; for (let r = 0; r < RINGS.length - 1; r += 1) for (let k = 0; k < n; k += 1) { const a = r * n + k; const b = r * n + ((k + 1) % n); idx.push(a, a + n, b, b, a + n, b + n); }
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals();
      if (g.attributes.normal.getY(n) < 0) { for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]]; g.setIndex(idx); g.computeVertexNormals(); } /* (the outline's turn either way: facing up) */
      const m = new THREE.Mesh(g, mud); m.receiveShadow = true; m.renderOrder = 1; isle2Cell(scene, sx, sz).add(m);
    });
  }

  // The edges of the walks and the stream banks: a soft scatter of pebbles, grass and a few flowers instead of a cut
  // line (decoration only -- nothing here is walked around). Spaced from each curve, so they follow every walk.
  const edgeStones = []; const edgeTiles = []; const edgeSeason = []; const edgeFlowers = [];
  const busy = (x, z) => T.inTownhall(x, z, 2) || Math.hypot(x, z) < PLAZA_R + 1.5 || Math.hypot(x, z + 44) < 10 || onBridge(x, z) || BUILDINGS.some((s) => Math.hypot(x - s.x, z - s.z) < 4.5);
  const along = (pts, step, fn) => { let acc = 0; for (let i = 1; i < pts.length; i += 1) { const [x0, z0] = pts[i - 1]; const [x1, z1] = pts[i]; const l = Math.hypot(x1 - x0, z1 - z0); acc += l; if (acc < step) continue; acc = 0; fn(x1, z1, (x1 - x0) / (l || 1), (z1 - z0) / (l || 1), i); } };
  // v1.10.73: the walks' own edges are the path tiers below (the stream banks keep their soft scatter)
  // (달마루섬: its rivers -- straight runs, cut into half-metre points -- the scatter on the bank's top, past its cut)
  const banks = T.dalmaru ? T.dalmaru.RIVERS.map((r) => ({ half: r.w / 2 + 2.05, rock: r.w / 2 - 0.6, pts: r.pts.slice(1).flatMap(([x1, z1], k) => { const [x0, z0] = r.pts[k]; const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.5)); return Array.from({ length: n }, (_, j) => [x0 + ((x1 - x0) * (j + 1)) / n, z0 + ((z1 - z0) * (j + 1)) / n]); }) }))
    : streamCurves.map((pts) => ({ pts, half: STREAM_HALF, rock: 0.75 }));
  banks.forEach(({ pts: st, half }, si) => along(st, 1.1, (x, z, dx, dz, i) => {
    if (coastDist(x, z) < 3) return;
    for (const side of [-1, 1]) {
      const h = hash(x, z + side, si + 7); const off = half + 0.35 + hash(x, z, i) * 0.7; const px = x - dz * off * side; const pz = z + dx * off * side;
      if (busy(px, pz) || walkDist(px, pz) < 0.3 || (T.dalmaru && !walkable(px, pz))) continue;
      if (h < 0.35) edgeStones.push({ x: px, z: pz, s: 0.14 + hash(px, pz) * 0.18 });
      else if (h < 0.6) {
        if (hash(px, pz, 37) < 0.06) edgeSeason.push({ x: px, z: pz, s: 0.18, r: -Math.atan2(dz, dx), v: 2 });
        else edgeStones.push({ x: px, z: pz, s: 0.16 });
      }
      else if (h < 0.8) edgeFlowers.push({ x: px, z: pz, c: Math.floor(h * 50) % 5 });
    }
  }));
  const bendRocks = [];
  banks.forEach(({ pts: st, rock }) => { for (let i = 6; i < st.length - 6; i += 3) { // (rock: how far out from the middle, on the outer bank)
    const [ax, az] = st[i - 3]; const [bx, bz] = st[i]; const [cx, cz] = st[i + 3];
    const turn = Math.abs(wrap(Math.atan2(cz - bz, cx - bx) - Math.atan2(bz - az, bx - ax)));
    if (turn < 0.16 || coastDist(bx, bz) < 4 || bendRocks.some((r) => Math.hypot(r.x - bx, r.z - bz) < 12) || bridges.some((b) => Math.hypot(b.x - bx, b.z - bz) < 5)) continue;
    const l = Math.hypot(cx - ax, cz - az) || 1; const side = wrap(Math.atan2(cz - bz, cx - bx) - Math.atan2(bz - az, bx - ax)) > 0 ? -1 : 1; // the outer bank
    bendRocks.push({ x: bx - ((cz - az) / l) * rock * side, z: bz + ((cx - ax) / l) * rock * side, s: 0.32 + hash(bx, bz) * 0.15, along: -Math.atan2(cz - az, cx - ax) });
  } });
  // v1.10.32 강둑 돌: the stones on the outer bank of each bend are the made bank stones (04 pack), along the stream
  const bedAt = (T.dalmaru ? ground : land); // (달마루섬: the river's own bed)
  instanced(pebble, natureMat, bendRocks, (r) => setM(r.x, Math.max(-0.58, bedAt(r.x, r.z) - 0.45) + 0.05, r.z, r.s, r.s * 0.7, r.along), { cell: 60, color: (r, c) => c.set(0xb8b0a4), target: 'nature.riverBank' });
  const foam = keep(new THREE.MeshStandardMaterial({ color: 0xe9f7ff, roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false }));
  const foamInst = keep(foam.clone()); /* (1.10.353 §9 ⓐ: the bend rocks' batched rings their own -- shared with the falls' plain rings, its program was picked again twice a frame; its opacity follows foam's in step) */
  // 달마루섬 5단계 폭포: at each pool a sheet from the ridge's lip (the steepest way up from the pool) down to its water,
  // the river's water texture running down it, foam where it lands and a little spray
  let fallTex = null; const falls = [];
  if (T.dalmaru) {
    fallTex = keep(flowTex.clone()); fallTex.needsUpdate = true; fallTex.repeat.set(1.5, 3);
    const fallMat = keep(new THREE.MeshStandardMaterial({ color: 0xe6f6ff, map: fallTex, roughness: 0.3, metalness: 0, transparent: true, opacity: 0.88, side: THREE.DoubleSide, forceSinglePass: true })); /* (1.10.353 §9 ⓐ: both faces in one pass -- three.js draws a two-sided see-through material back then front, picking its program again twice a frame) */
    /* (1.10.377 N2a 157 개울 샘 동굴 README: its water the creek's own, darkened inside by its COLOR_0 -- flowing with the creek; its falling water and foam
       the falls' -- the loader swaps them in by the file's names) */
    const caveWater = keep(water.clone()); caveWater.vertexColors = true; assets?.setSwapMaterials?.({ water: caveWater, water_fall: fallMat, water_foam: foam });
    const sprayMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, transparent: true, opacity: 0.35, depthWrite: false }));
    const puffGeo = keep(new THREE.SphereGeometry(0.7, 10, 8)); const ringGeo = keep(new THREE.RingGeometry(1.2, 2.6, 24).rotateX(-Math.PI / 2)); const SEA_Y = T.dalmaru.SEA;
    const pondMat = keep(new THREE.MeshStandardMaterial({ color: 0x7ec8e8, map: fallTex, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.9 }));
    for (const F of T.dalmaru.FALLS) { // (the fall's way and lip: dalmaru-terrain FALLS, the pond over it with them -- 2회차 18)
      const p = F.pool; const { ux, uz, lip } = F; const top = F.pond.y - 0.03; const vx = -uz; /* (the sheet starts at the pond's water) */ const vz = ux; const hw = p.hw || 2.2; const foot = p.r - 1.2; const big = hw / 2.2;
      const pond = new THREE.Mesh(keep(new THREE.CircleGeometry(F.pond.r + 0.25, 28).rotateX(-Math.PI / 2)), pondMat); pond.position.set(F.pond.x, F.pond.y, F.pond.z); pond.name = 'headPond'; scene.add(pond); // (the sheet in front of the cliff, from where it has risen all the way -- from p.r + 3.4 it lay inside the steep face)
      const pos = []; for (const [d, y] of [[foot, SEA_Y + 0.02], [lip, top + 0.05]]) for (const side of [-1, 1]) pos.push(p.x + ux * d + vx * hw * side, y, p.z + uz * d + vz * hw * side);
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); g.setIndex([0, 1, 2, 2, 1, 3]); g.computeVertexNormals();
      const sheet = new THREE.Mesh(g, fallMat); sheet.name = 'waterfall'; scene.add(sheet);
      const ring = new THREE.Mesh(ringGeo, foam); ring.position.set(p.x + ux * (foot - 1), SEA_Y + 0.03, p.z + uz * (foot - 1)); ring.scale.set(big, 1, big); scene.add(ring);
      const n = Math.round(big); const puffs = []; for (let k = -n; k <= n; k += 1) { const m = new THREE.Mesh(puffGeo, sprayMat); m.position.set(p.x + ux * (foot - 0.8) + vx * k * 1.3, SEA_Y + 0.5, p.z + uz * (foot - 0.8) + vz * k * 1.3); m.userData.s = Math.sqrt(big); scene.add(m); puffs.push(m); }
      falls.push({ sheet, puffs });
    }
  }
  instanced(new THREE.RingGeometry(0.85, 1.25, 16).rotateX(-Math.PI / 2), foamInst, bendRocks, (r) => setM(r.x, Math.max(-0.58, bedAt(r.x, r.z) - 0.45) + 0.02, r.z, r.s * 1.1, 1, r.x), { shadow: false, cell: 60 });
  instanced(pebble, natureMat, edgeStones, (r) => setM(r.x, onMesh(r.x, r.z) + 0.02, r.z, r.s, r.s * 0.55, r.x * 3), { shadow: false, cell: 60, color: (r, c) => c.set(0xcfc6b6).offsetHSL(0, 0, (hash(r.x, r.z, 14) - 0.5) * 0.14) });
  // v1.10.73 마을 환경정비사업 ① 길 3단계 (IDEAS #future-path-tiers): laid along each walk's one centre line instead of the
  // random kerb tiles, pebbles and flowers -- 마을 길 (the hall, the shop street, and the walks within TOWN_R of the plaza):
  // marble slabs with a terrazzo slab here and there and a continuous marble border on both sides; 산책로 (the ring and
  // the walks beyond the town): an edge band that breaks into the grass; 오솔길 (the nature area, the gazebo): stepping
  // stones. A junction outside the plaza is one round disc; where the town's walk turns into a 산책로 a pair of planters
  // marks the way in. Decoration only: nothing here is walked round (the kerbs' old rule).
  const pathParts = { slab: [], terrazzo: [], border: [], edge: [], step: [], disc: [], planter: [] };
  const opening = (wi, x, z, pad) => walkCurves.some((o, oi) => oi !== wi && o.pts.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < o.w / 2 + pad)); // another walk joins here
  // junctions: where one walk meets another outside the plaza (joins and crossings), one disc each
  walkCurves.forEach((w, wi) => w.pts.forEach(([x, z]) => {
    if (offPath(x, z) || PAINTED || pathParts.disc.some((d) => Math.hypot(d.x - x, d.z - z) < 7)) return; // (painted: no disc)
    const other = walkCurves.findIndex((o, oi) => oi > wi && o.pts.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 0.9));
    if (other >= 0) pathParts.disc.push({ x, z, town: tierAt(wi, x, z) === 'town' || tierAt(other, x, z) === 'town' });
  }));
  const buskDisc = T.dalmaru?.PLACES.busk ? [{ x: T.dalmaru.PLACES.busk.x, z: T.dalmaru.PLACES.busk.z, s: 1.2 }] : []; // (거리 악단 자리: a town disc 6 m across)
  const nearDisc = (x, z, r) => pathParts.disc.some((d) => Math.hypot(d.x - x, d.z - z) < r);
  walkCurves.forEach((w, wi) => {
    let s = 0; let n = 0; let was = null;
    for (let i = 1; i < w.pts.length; i += 1) {
      const [x0, z0] = w.pts[i - 1]; const [x1, z1] = w.pts[i]; const l = Math.hypot(x1 - x0, z1 - z0); if (!l) continue;
      const dx = (x1 - x0) / l; const dz = (z1 - z0) / l; const r = -Math.atan2(dz, dx);
      for (; s <= l; s += 0.9, n += 1) {
        const x = x0 + dx * s; const z = z0 + dz * s; const tier = tierAt(wi, x, z);
        if (was && was !== tier && (was === 'town' || tier === 'town')) for (const side of [-1, 1]) { const o = w.w / 2 + 0.9; pathParts.planter.push({ x: x - dz * o * side, z: z + dx * o * side, r }); }
        was = tier;
        if (offPath(x, z) || PAINTED || nearDisc(x, z, 2.2)) continue; // (painted: no slabs)
        if (tier === 'town') {
          const cols = Math.max(1, Math.round(w.w - 0.4)); // 3.2 m: three 1 m slabs and the borders
          for (let c = 0; c < cols; c += 1) {
            const o = c - (cols - 1) / 2; const px = x - dz * o; const pz = z + dx * o;
            (c === (cols >> 1) && n % 8 === 4 ? pathParts.terrazzo : pathParts.slab).push({ x: px, z: pz, r: r + (hash(pz, px, 4) < 0.5 ? 0 : Math.PI), v: Math.floor(hash(px, pz, 5) * 2) }); // two slabs, either way round
          }
          for (const side of [-1, 1]) {
            const o = cols / 2 + 0.15; const px = x - dz * o * side; const pz = z + dx * o * side;
            if (!opening(wi, px, pz, 0.4) && walkable(px, pz)) pathParts.border.push({ x: px, z: pz, r });
          }
        } else if (tier === 'walk') {
          for (const side of [-1, 1]) {
            const o = w.w / 2 + 0.05; const px = x - dz * o * side; const pz = z + dx * o * side;
            if (!opening(wi, px, pz, 0.3) && walkable(px, pz)) pathParts.edge.push({ x: px, z: pz, r: side > 0 ? r : r + Math.PI, v: Math.floor(hash(px, pz, 6) * 2) });
          }
        } else {
          const o = (hash(x, z, 8) - 0.5) * 0.5; pathParts.step.push({ x: x - dz * o, z: z + dx * o, r: hash(x, z, 9) * TAU, v: Math.floor(hash(x, z, 7) * 2), s: 0.92 + hash(z, x, 3) * 0.16 });
        }
      }
      s -= l;
    }
  });
  // (달마루섬: a walk is one tier end to end -- the planters mark a 산책로 or 오솔길 where it leaves a town walk, 4.2 m in)
  if (T.dalmaru && !PAINTED) walkCurves.forEach((w, wi) => { if (w.tier === 'town') return; for (const end of [0, w.pts.length - 1]) {
    const [ex, ez] = w.pts[end]; if (!walkCurves.some((o, oi) => oi !== wi && o.tier === 'town' && o.pts.some(([ox, oz]) => Math.hypot(ox - ex, oz - ez) < o.w / 2 + 0.9))) continue;
    const [nx, nz] = w.pts[end ? Math.max(0, end - 4) : Math.min(w.pts.length - 1, 4)]; const l = Math.hypot(nx - ex, nz - ez) || 1; const dx = (nx - ex) / l; const dz = (nz - ez) / l;
    const x = ex + dx * 4.2; const z = ez + dz * 4.2; // (past the junction's disc: none within 3.4 of one)
    for (const side of [-1, 1]) { const o = w.w / 2 + 0.9; const px = x - dz * o * side; const pz = z + dx * o * side; if (walkable(px, pz)) pathParts.planter.push({ x: px, z: pz, r: -Math.atan2(dz, dx) }); }
  } });
  const onGround = (x, z) => T.meshGroundHeight(x, z);
  // (문제 기록 2회차 3 「길이 군데군데 파인 곳이 많아」: laid flat at its middle's height, a 1 m slab on a slope had its
  // uphill half under the grass -- each piece now leans with the ground under it, PAVE_LIFT over it)
  const tilt = new THREE.Quaternion(); const yawQ = new THREE.Quaternion(); const nUp = new THREE.Vector3(); const Y = new THREE.Vector3(0, 1, 0);
  // (a 5 m disc: its slope read 1 m apart, and raised by the most the ground rises over that plane within its round)
  const placeFlat = (lift, { e = 0.5, round = 0 } = {}) => (p) => {
    const g0 = onGround(p.x, p.z); const gx = (onGround(p.x + e, p.z) - onGround(p.x - e, p.z)) / (2 * e); const gz = (onGround(p.x, p.z + e) - onGround(p.x, p.z - e)) / (2 * e);
    let over = 0; for (let k = 0; round && k < 32; k += 1) for (const f of [0.5, 1]) { const x = p.x + Math.cos((k / 32) * TAU) * round * f; const z = p.z + Math.sin((k / 32) * TAU) * round * f; over = Math.max(over, onGround(x, z) - g0 - gx * (x - p.x) - gz * (z - p.z)); }
    tilt.setFromUnitVectors(Y, nUp.set(-gx, 1, -gz).normalize()); yawQ.setFromAxisAngle(Y, p.r ?? 0); q.copy(tilt).multiply(yawQ);
    const s = p.s ?? 1; m4.compose(v3.set(p.x, g0 + PAVE_LIFT + lift + over, p.z), q, sc.set(s, 1, s));
  };
  // Without a piece's model (switched off, not registered) nothing stands in: the walk strips above already show each
  // tier's colour, and thousands of merged stand-ins slowed the island's start on a software-rendered runner
  const none = keep(mergeColored([part(G.box, 0xe9e3d5, 0, -0.5, 0, { sx: 0.01, sy: 0.01, sz: 0.01 })])); // under the ground
  const PATH_CELL = 120; // big cells: the pieces are many and flat, so fewer draws matter more than finer culling
  const lay = (id, list, place, { shadow = false, parent = scene } = {}) => { if (list.length && assets?.wants(id)) instanced(none, natureMat, list, place, { shadow, cell: PATH_CELL, target: id, parent }); };
  // ponytail: two variants of each (of the made three or four) -- each variant is a draw per cell; add more if the
  // pattern reads repetitive on a real GPU
  for (let k = 0; k < 2; k += 1) lay(`path.town.slab.${'ab'[k]}`, pathParts.slab.filter((p) => p.v === k), placeFlat(0));
  lay('path.town.terrazzo.a', pathParts.terrazzo, placeFlat(0));
  lay('path.town.border.straight', pathParts.border, placeFlat(0));
  for (let k = 0; k < 2; k += 1) lay(`path.walk.edge.${'ac'[k]}`, pathParts.edge.filter((p) => p.v === k), placeFlat(0));
  for (let k = 0; k < 2; k += 1) lay(`path.trail.step.${'ab'[k]}`, pathParts.step.filter((p) => p.v === k), placeFlat(0));
  const onDisc = placeFlat(0.01, { e: 1, round: 2.5 });
  lay('path.junction.disc.town', pathParts.disc.filter((d) => d.town), onDisc);
  lay('path.junction.disc.town', buskDisc, placeFlat(0.02, { e: 1.5, round: 3 })); // (over the walk's slabs where it meets them)
  lay('path.junction.disc.walk', pathParts.disc.filter((d) => !d.town), onDisc);
  lay('path.gate.planter', pathParts.planter.filter((p) => walkable(p.x, p.z) && !offPath(p.x, p.z) && !nearDisc(p.x, p.z, 3.4)), placeFlat(0), { shadow: true });
  instanced(bloom, natureMat, edgeFlowers, (f) => setM(f.x, onMesh(f.x, f.z), f.z, 0.5, undefined, f.x), { shadow: false, cell: 60, color: (f, c) => c.set(flowerColors[f.c]) });

  const nm = new THREE.Matrix3(); const pv = new THREE.Vector3(); const nv = new THREE.Vector3();
  for (const [key, copies] of baked) {
    let count = 0; for (const c of copies) count += c.geometry.attributes.position.count;
    const pos = new Float32Array(count * 3); const nor = new Float32Array(count * 3); const col = new Float32Array(count * 3);
    let o = 0;
    for (const { geometry, matrix, color } of copies) {
      const P = geometry.attributes.position.array; const N = geometry.attributes.normal.array; const C = geometry.attributes.color.array;
      nm.getNormalMatrix(matrix);
      const r = color ? color.r : 1; const g = color ? color.g : 1; const b = color ? color.b : 1;
      for (let i = 0; i < P.length; i += 3) {
        pv.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(matrix); nv.set(N[i], N[i + 1], N[i + 2]).applyMatrix3(nm).normalize();
        pos[o] = pv.x; pos[o + 1] = pv.y; pos[o + 2] = pv.z; nor[o] = nv.x; nor[o + 1] = nv.y; nor[o + 2] = nv.z;
        col[o] = C[i] * r; col[o + 1] = C[i + 1] * g; col[o + 2] = C[i + 2] * b; o += 3;
      }
    }
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, key.startsWith('see:') ? natureSee : natureMat); m.castShadow = key.split(',')[2] === '1'; m.receiveShadow = true; (bakedParent.get(key) || scene).add(m);
  }

  // Lamps along the main walks, benches beside them.
  // v1.10.29: placed on the ground (the pole and the bulb lifted in their geometry), so the lamp model (prop.lamp, the
  // plaza's too) can take their place
  const lampBulb = mat(0xfff3c2, { emissive: 0xffe08a, emissiveIntensity: 0.6 }); // v1.10.38: orange in October (plaza-scene)
  instanced(new THREE.CylinderGeometry(0.08, 0.11, 2.6, 8).translate(0, 1.3, 0), mat(0x4d6b5c), lampSpots, (p) => setM(p.x, onMesh(p.x, p.z), p.z, 1),
    { target: 'prop.lamp', extra: [[new THREE.SphereGeometry(0.24, 12, 9).translate(0, 2.72, 0), lampBulb, false]] });
  for (const p of lampSpots) solids.push({ nature: true, x: p.x, z: p.z, r: 0.3 }); // (instanced like the trees: mapCheck counts them as drawn)
  // v1.10.29 지면 레이어: low flat drifts of the zone's season -- spring petals, summer clover, autumn leaves, winter
  // snow (deco.layer.*: three shapes) -- on level open grass inside the zones only (not the plaza, walks, water, banks,
  // shores, bridges, building yards or the pond), from fixed spots. Decoration: nothing to walk round or pick up.
  // Without a model nothing is drawn (the procedural stand-in is a speck under the ground).
  const LAYERS = ['sparse', 'cluster', 'edge'];
  if (assets && LAYERS.some((v) => assets.wants(`deco.layer.${v}`))) {
    const spots = [];
    for (let gx = -120; gx <= 120; gx += 7) for (let gz = -120; gz <= 120; gz += 7) {
      const x = gx + (hash(gx, gz, 21) - 0.5) * 5; const z = gz + (hash(gz, gx, 22) - 0.5) * 5;
      if (hash(x, z, 23) > 0.42 || Math.hypot(x, z) < T.SEASON_NEUTRAL_R + 3 || !walkable(x, z) || coastDist(x, z) < 7 || cliffAt(x, z) > 0.2) continue; /* (검토 2차 3: off the sand -- the cover map's sand reaches about 6 m in) */
      if (walkDist(x, z) < 3.5 || streamDist(x, z) < STREAM_HALF + 2 || onBridge(x, z) || BUILDINGS.some((b) => Math.hypot(x - b.x, z - b.z) < 6) || Math.hypot(x - POND.x, z - POND.z) < POND.r + 3) continue;
      if (bareGround(x, z)) continue; /* (1.10.337 문제 기록 11-16 A2·A3: not on 대청마당's paving, the 관공서 yard, nor the quarry) */
      const h = ground(x, z); if ([[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([dx, dz]) => Math.abs(ground(x + dx, z + dz) - h) > 0.12)) continue; // level ground only
      spots.push({ x, z, v: Math.min(2, Math.floor(hash(x, z, 24) * 3)), r: hash(x, z, 25) * TAU });
    }
    const speck = keep(mergeColored([part(G.box, 0x9fd67f, 0, -0.5, 0, { sx: 0.01, sy: 0.01, sz: 0.01 })]));
    spots.push(...edgeSeason);
    const layerY = pilotTrees ? 0.09 : 0.005; /* (v1.10.284 G1: over the grass's ground sheet (2.5 cm up, pulled forward at a low angle) -- else it hid the petals and snow) */
    LAYERS.forEach((v, k) => instanced(speck, natureMat, spots.filter((p) => p.v === k), (p) => setM(p.x, onMesh(p.x, p.z) + layerY, p.z, p.s ?? 1, p.s ?? 1, p.r), { shadow: false, cell: 60, target: `deco.layer.${v}` }));
  }
  let coverCount = null;
  // v1.10.73 마을 환경정비사업 ② 땅 다듬기 (IDEAS #future-ground-cover): by quality tier -- 0 the ground's colours only
  // (the woods' floor is painted darker under the trees above), 1 + flat cover (open grass: its zone's season --
  // petals, clover, leaves, snow; under the trees: moss), 2 + low plants near the woods (ferns, shrubs, flower clumps).
  // Never a tuft of grass (the weeds you pull look like that). Off the walks, water, banks, shores, yards, the plaza and
  // the pond, on level ground, from fixed spots; decoration only. With the models off nothing is drawn.
  const coverFlat = new THREE.Group(); const coverLow = new THREE.Group(); scene.add(coverFlat, coverLow);
  const COVER = ['ground.season', 'ground.moss', 'ground.fern', 'ground.shrub', 'ground.flowers'];
  if (assets && COVER.some((id) => assets.wants(id))) {
    const flat = { season: [], moss: [] }; const low = { fern: [], shrub: [], flowers: [] };
    for (let gx = -118; gx <= 118; gx += 3.5) for (let gz = -118; gz <= 118; gz += 3.5) {
      const x = gx + (hash(gx, gz, 41) - 0.5) * 2.6; const z = gz + (hash(gz, gx, 42) - 0.5) * 2.6;
      if (Math.hypot(x, z) < T.SEASON_NEUTRAL_R + 3 || !walkable(x, z) || coastDist(x, z) < 7 || cliffAt(x, z) > 0.2) continue;
      if (walkDist(x, z) < 3 || streamDist(x, z) < STREAM_HALF + 1.6 || onBridge(x, z) || T.inTownhall(x, z, 2) || BUILDINGS.some((b) => Math.hypot(x - b.x, z - b.z) < 6) || Math.hypot(x - POND.x, z - POND.z) < POND.r + 2.5) continue;
      if (bareGround(x, z)) continue; /* (1.10.337 A2·A3) */
      const h = ground(x, z); if ([[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([dx, dz]) => Math.abs(ground(x + dx, z + dz) - h) > 0.12)) continue;
      const woods = forestAt(x, z); const r = hash(x, z, 43) * TAU; const s = 0.85 + hash(z, x, 44) * 0.4; const k = hash(x, z, 45);
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.3)) continue; // not on a trunk
      // (1.10.348 문제 기록 11-17 「이것도 너무 잡초같은데」: the fern / shrub cover is 109's plant_low, a fan of leaves like the
      // weeds -- and weeds grow in the woods' grass too (IslandWeeds.fits keeps only off a tree's round). Only right under a tree
      // (within 2.4 m of its trunk, in the woods' heart) it stays; elsewhere the low clover clump or flat moss)
      const underTree = woods > 0.5 && trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2.4);
      if (woods > 0.25) {
        if (k < 0.5) flat.moss.push({ x, z, r, s: s * 1.3 });
        else if (k < 0.78) (underTree ? low.fern : low.flowers).push({ x, z, r, s });
        else if (k < 0.88) (underTree ? low.shrub : flat.moss).push({ x, z, r, s: underTree ? s * 0.9 : s * 1.3 });
      } else if (k < 0.45) flat.season.push({ x, z, r, s: s * 1.2 });
      else if (k < 0.52 && woods > 0.05) low.flowers.push({ x, z, r, s });
    }
    const speck = keep(mergeColored([part(G.box, 0x9fd67f, 0, -0.5, 0, { sx: 0.01, sy: 0.01, sz: 0.01 })])); // under the ground: nothing without a model
    const lay = (list, id, parent) => instanced(speck, natureMat, list, (p) => setM(p.x, onMesh(p.x, p.z) + (parent === coverFlat && pilotTrees ? 0.09 : 0.005), p.z, p.s, p.s, p.r), { shadow: false, cell: PATH_CELL, target: id, parent }); /* (v1.10.284 G1: the flat ones over the grass's ground sheet, as the season's layers) */
    lay(flat.season, 'ground.season', coverFlat); lay(flat.moss, 'ground.moss', coverFlat);
    lay(low.fern, 'ground.fern', coverLow); lay(low.shrub, 'ground.shrub', coverLow); lay(low.flowers, 'ground.flowers', coverLow);
    coverCount = { season: flat.season.length, moss: flat.moss.length, fern: low.fern.length, shrub: low.shrub.length, flowers: low.flowers.length, ferns: low.fern.slice(0, 40).map((p) => [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10]) /* (1.10.348: where they stay -- photos) */ };
  }
  const setCoverQuality = (tier) => { coverFlat.visible = tier >= 1; coverLow.visible = tier >= 2; grainOn.value = software ? 0 : GRAIN; cheapOn.value = tier >= 1 ? 0 : 1; }; // (B 48: the grain from tier 1; 5회차 1: tier 0 one cheap grain)
  for (const g of groups) assets.batch(g.target, [...g.cells.values()]);

  // v1.10.29 원경 (섬 밖 원경 결정 2026-10-05): far land, mountain ridges, a peak, a glacier and ice floes out at sea, well
  // past the coast (about 300-330 from the plaza) so they never stand in front of the island or its buildings; they
  // only rise over the horizon, pale with distance (the entries' haze). Not land anyone can reach.
  const FAR = [['sea.glacier', 0, -320], ['sea.floe', -80, -280], ['sea.floe', 85, -272], ['sea.ridgeSoft', 235, -225], ['sea.coastLong', ...(T.GROUND2 ? [330, -95] : [318, 75])] /* (N1: off 새 섬's north-west shore -- 7 m from it at (318, 75)) */,
    ['sea.coastCove', -215, 245], ['sea.peak', -300, 95], ['sea.ridgeRugged', -305, -115]];
  const farHolders = []; // (N1: never culled -- they stand past the fog by design)
  for (const [id, x, z] of FAR) {
    const holder = new THREE.Group(); holder.position.set(x, -1.1, z); holder.rotation.y = Math.atan2(-x, -z); holder.userData.keepFar = true; scene.add(holder); farHolders.push(holder); // its length across the view
    assets?.attach(id, holder, new THREE.Group());
  }

  // The map board's picture: the island as it is (coast, water, walks, areas) and where I am.
  // The island's shapes (sea, shore, grass, walks, water, plaza, harbour, bridges) at a scale `s` around a centre.
  // 달마루섬 미리보기: the new island's map drawn once from its ground (1 dot per 2 m): sand by the sea, grass, the cliff
  // rock, fresh water -- then its walks, 대청마당 and bridges on top
  // (N1 새 섬: out to x 530 and z 385 -- its part, past x 200, a dot per 2 m: the island's own 1 m kept, the first draw short)
  let landImage = null; const LAND_NX = T.GROUND2 ? 730 : 400; const LAND_NZ = T.GROUND2 ? 585 : 500;
  function dalmaruLand() {
    if (landImage) return landImage;
    const D = T.dalmaru; const N = LAND_NX; const NZ = LAND_NZ; const cv = document.createElement('canvas'); /* (창 2단계 검토: 1 m a pixel, drawn smoothed -- the coast no longer in steps; v1.10.230 down to z 300, the 울타리 마을 in it) */ cv.width = N; cv.height = NZ; const g = cv.getContext('2d'); const img = g.createImageData(N, NZ);
    const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    const SEA_C = rgb(0x7fcbe9); const SAND = rgb(0xf1dfae); const GRASS = rgb(0x9fd67f); const ROCK = rgb(0xb7ad9e); const FRESH = rgb(0x5fb4e0); const FOREST = rgb(0x84bf6a);
    const cliffs = new Uint8Array(200 * 200); for (let j = 0; j < 200; j += 1) for (let i = 0; i < 200; i += 1) cliffs[j * 200 + i] = cliffAt(-200 + i * 2 + 1, -200 + j * 2 + 1) > 0.5 ? 1 : 0; // (the cliffs on the old 2 m grid: the costly part, as before)
    const at = (x, z) => { const cd = D.coastDist(x, z); return cd < 0 ? SEA_C : D.isWater(x, z) ? FRESH : x < 200 && z < 200 && cliffs[Math.min(199, Math.floor((z + 200) / 2)) * 200 + Math.min(199, Math.floor((x + 200) / 2))] ? ROCK : cd < 4 ? SAND : D.newIsleCoast?.(x, z) > 0 && D.slopeAt(x, z) > 0.9 ? ROCK : D.newIsleCoast?.(x, z) > 4 ? FOREST : GRASS; };
    for (let j = 0; j < NZ; j += 1) for (let i = 0; i < N; i += 1) {
      const x = -200 + i + 0.5; const z = -200 + j + 0.5;
      if (x > 200 && (i % 2 || j % 2)) { img.data.copyWithin((j * N + i) * 4, (((j >> 1) << 1) * N + ((i >> 1) << 1)) * 4, (((j >> 1) << 1) * N + ((i >> 1) << 1)) * 4 + 4); continue; } /* (past x 200 a dot per 2 m: the even one's colour) */
      img.data.set([...at(x, z), 255], (j * N + i) * 4);
    }
    g.putImageData(img, 0, 0); landImage = cv; return cv;
  }
  function drawGround(ctx, w, h, X, Z, s) {
    ctx.fillStyle = '#7fcbe9'; ctx.fillRect(-2 * w, -2 * h, 5 * w, 5 * h); // the sea (wide enough for a turned minimap)
    if (T.MAP === 'dalmaru') {
      ctx.imageSmoothingEnabled = true; ctx.drawImage(dalmaruLand(), X(-200), Z(-200), LAND_NX * s, LAND_NZ * s);
      for (const wk of walkCurves) { ctx.beginPath(); wk.pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z)))); ctx.strokeStyle = '#e8d2a2'; ctx.lineWidth = (wk.w + 1) * s; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); }
      const P = T.dalmaru.PLAZA; ctx.fillStyle = '#f3e6c8'; ctx.fillRect(X(P.x - P.hw), Z(P.d0), P.hw * 2 * s, (P.d1 - P.d0) * s); ctx.strokeStyle = '#c9b48a'; ctx.lineWidth = 2; ctx.strokeRect(X(P.x - P.hw), Z(P.d0), P.hw * 2 * s, (P.d1 - P.d0) * s);
      for (const b of bridges) { ctx.beginPath(); ctx.moveTo(X(b.x - b.ux * b.half), Z(b.z - b.uz * b.half)); ctx.lineTo(X(b.x + b.ux * b.half), Z(b.z + b.uz * b.half)); ctx.strokeStyle = '#b07a4f'; ctx.lineWidth = b.w * s; ctx.stroke(); }
      return;
    }
    const shore = (grow) => { ctx.beginPath(); for (let i = 0; i <= 180; i += 1) { const a = (i / 180) * TAU; const R = coastR(a) + grow; const px = X(Math.cos(a) * R); const pz = Z(Math.sin(a) * R); if (i) ctx.lineTo(px, pz); else ctx.moveTo(px, pz); } ctx.closePath(); };
    shore(0); ctx.fillStyle = '#f1dfae'; ctx.fill();
    shore(-5); ctx.fillStyle = '#9fd67f'; ctx.fill();
    const line = (pts, width, color) => { ctx.beginPath(); pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z)))); ctx.strokeStyle = color; ctx.lineWidth = width * s; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); };
    for (const wk of walkCurves) line(wk.pts, wk.w + 1, '#e8d2a2');
    for (const st of streamCurves) line(st, STREAM_HALF * 2 + 1, '#5fb4e0');
    line(RIVER_WIDE.pts, RIVER_WIDE.half * 2 - 2, '#5fb4e0'); // v1.10.47 the widened reach by the inner river stop
    ctx.beginPath(); ctx.arc(X(POND.x), Z(POND.z), POND.r * s, 0, TAU); ctx.fillStyle = '#5fb4e0'; ctx.fill();
    ctx.beginPath(); ctx.arc(X(0), Z(0), PLAZA_R * s, 0, TAU); ctx.fillStyle = '#f3e6c8'; ctx.fill(); ctx.strokeStyle = '#c9b48a'; ctx.lineWidth = 2; ctx.stroke();
    line([[PIER.x - PIER.ux * PIER.half, PIER.z - PIER.uz * PIER.half], [PIER.x + PIER.ux * PIER.half, PIER.z + PIER.uz * PIER.half]], PIER.w, '#b07a4f');
    line([[BREAKWATER.x - BREAKWATER.ux * BREAKWATER.half, BREAKWATER.z - BREAKWATER.uz * BREAKWATER.half], [BREAKWATER.x + BREAKWATER.ux * BREAKWATER.half, BREAKWATER.z + BREAKWATER.uz * BREAKWATER.half]], BREAKWATER.w, '#a39b8e');
    for (const b of bridges) line([[b.x - b.ux * b.half, b.z - b.uz * b.half], [b.x + b.ux * b.half, b.z + b.uz * b.half]], b.w, '#b07a4f');
    const train = globalThis.IslandTrain;
    if (train) {
      for (const [id, L] of Object.entries(train.LINES)) {
        const { xs, zs } = L.route; const pts = []; for (let i = 0; i < xs.length; i += 4) pts.push([xs[i], zs[i]]);
        ctx.setLineDash([3 * s, 2 * s]); line(pts, 1.6, id === 'outer' ? 'rgba(70,140,210,.85)' : 'rgba(220,160,55,.85)'); ctx.setLineDash([]);
      }
      for (const st of Object.values(train.STATIONS)) { ctx.beginPath(); ctx.arc(X(st.entry[0]), Z(st.entry[1]), Math.max(3, 2.6 * s), 0, TAU); ctx.fillStyle = '#2f6fc0'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
  }
  // (문제 기록 3회차 14 「안내 지도가 너무 지저분해. 크게 확대해서 볼 수 있게」) `view` { zoom, x, z }: closer in round a point
  // (the 안내 지도 window: wheel, drag, pinch). The names stay one size however close, each above its dot -- below,
  // right or left of it when that is taken, left out when all are (closer in, there is room). Returns the scale and centre it drew at.
  function drawMap(ctx, w, h, me, view = {}) {
    /* (N1 새 섬 (notes island-expansion §8-1): the board 760 m across with it -- x -230..530, z -200..385, its middle (150, 92)) */
    const DAL = T.MAP === 'dalmaru'; const WIDE = DAL && T.GROUND2; const DAL_SPAN = WIDE ? 585 : 470;
    const zoom = view.zoom || 1; const cx = view.x ?? (WIDE ? 150 : 0); const cz = view.z ?? (DAL ? (WIDE ? 92 : 45) : 0); const u = Math.min(w, h);
    const s = (WIDE ? Math.min(w / 760, h / DAL_SPAN) : u / (DAL ? DAL_SPAN : 236)) * zoom; /* (Codex 361~370 #17: the board 760 m wide, 585 m tall -- a tall phone's whole view cut 87 m off each side by the shorter edge's 585) */ /* (달마루섬: about twice across; v1.10.230 the 울타리 마을 south of the ring in it too -- 470 across, its middle 45 m south) */ const X = (x) => w / 2 + (x - cx) * s; const Z = (z) => h / 2 + (z - cz) * s;
    drawGround(ctx, w, h, X, Z, s);
    const font = (k) => `800 ${Math.round(u / k)}px Pretendard, "Malgun Gothic", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const taken = []; const free = (x, y, bw, bh) => !taken.some((r) => Math.abs(r.x - x) < (r.w + bw) / 2 && Math.abs(r.y - y) < (r.h + bh) / 2);
    const label = (text, px, pz, k, color, off) => {
      ctx.font = font(k); const bw = ctx.measureText(text).width + u / 60; const bh = u / k * 1.3;
      const side = bw / 2 + off * 0.7;
      const at = [[px, pz - off], [px, pz + off], [px + side, pz], [px - side, pz]].find(([x, y]) => free(x, y, bw, bh)); if (!at) return;
      const [x, y] = at; taken.push({ x, y, w: bw, h: bh });
      ctx.lineWidth = u / 110; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
    };
    const dots = [...Object.values(AREAS), ...(WIDE ? isle2MapPlaces() : [])].map((a) => [X(a.x), Z(a.z), a.label]);
    for (const [px, pz] of dots) { ctx.beginPath(); ctx.arc(px, pz, u / 70, 0, TAU); ctx.fillStyle = '#5b4632'; ctx.fill(); }
    if (me) { // mine first: never the one left out
      const mx = X(me.x); const mz = Z(me.z);
      if (Number.isFinite(me.yaw)) { /* (1.10.370 전체 지도: the way I face, an arrow out of my dot -- the map's +x right, +z down) */
        const fx = Math.sin(me.yaw); const fz = Math.cos(me.yaw); const r = u / 46; const tip = r * 2.3; const side = r * 0.95;
        ctx.beginPath(); ctx.moveTo(mx + fx * tip, mz + fz * tip); ctx.lineTo(mx - fz * side, mz + fx * side); ctx.lineTo(mx + fz * side, mz - fx * side); ctx.closePath();
        ctx.fillStyle = '#e8443c'; ctx.fill(); ctx.lineWidth = u / 160; ctx.strokeStyle = '#fff'; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(mx, mz, u / 46, 0, TAU); ctx.fillStyle = '#e8443c'; ctx.fill(); ctx.lineWidth = u / 160; ctx.strokeStyle = '#fff'; ctx.stroke();
      taken.push({ x: mx, y: mz, w: u / 23, h: u / 23 }); label('현재 위치', mx, mz, 34, '#b3261e', u / 22);
    }
    for (const [px, pz] of dots) taken.push({ x: px, y: pz, w: u / 35, h: u / 35 }); // (no name over another's dot)
    for (const [px, pz, text] of dots) label(text, px, pz, 30, '#3d2f22', u / 24);
    return { s, x: cx, z: cz, zoom };
  }
  /* (1.10.370 전체 지도: 별마루섬's own names on the board only -- 캠핑장, 전망대 봉우리, its creek and 별마루다리; not areas: where-am-I is as before) */
  let isle2Places = null;
  function isle2MapPlaces() {
    if (isle2Places) return isle2Places; const D = T.dalmaru; const I = D.NEW_ISLE; const N = D.NAMES || {}; const out = [];
    if (I?.camp) out.push({ x: I.camp.x, z: I.camp.z, label: N.camp || '캠핑장' });
    if (I?.peak) out.push({ x: I.peak.x, z: I.peak.z, label: N.peak || '전망대 봉우리' });
    const C = D.CREEK?.pts; if (C?.length) { const [x, z] = C[Math.floor(C.length / 2)]; out.push({ x, z, label: N.creek || '개울' }); }
    const br = bridges.find((b) => b.isle2); if (br) out.push({ x: br.x, z: br.z, label: N.newBridge || '별마루다리' });
    if (T.DOCK2) out.push({ x: T.DOCK2.x + 4, z: T.DOCK2.z, label: N.isle2Dock || '부두 · 부두 문' }); /* (1.10.389 N3-a: the dock and its gate, 9 m apart -- one name) */
    isle2Places = out; return out;
  }

  // v1.10.2 미니맵: the ground around me (about 80 m across), turned with the camera so the way I look is always up,
  // the places nearby with upright short names, my position, and a small 「N」 on the rim pointing north. `markers`
  // ({ x, z }) are drawn as 「!」 -- kept for nearby events later.
  const MINI_RANGE = 40;
  function drawMinimap(ctx, size, me, viewYaw, places = [], markers = []) {
    const s = size / (MINI_RANGE * 2); const c = size / 2;
    const fx = -Math.sin(viewYaw); const fz = -Math.cos(viewYaw); // where the camera looks, on the ground
    const turn = -Math.PI / 2 - Math.atan2(fz, fx); // rotate the map so that direction points up
    const cos = Math.cos(turn); const sin = Math.sin(turn);
    const at = (x, z) => { const dx = (x - me.x) * s; const dz = (z - me.z) * s; return [c + dx * cos - dz * sin, c + dx * sin + dz * cos]; };
    ctx.save(); ctx.clearRect(0, 0, size, size);
    ctx.beginPath(); ctx.arc(c, c, c - 2, 0, TAU); ctx.clip();
    ctx.save(); ctx.translate(c, c); ctx.rotate(turn);
    drawGround(ctx, size, size, (x) => (x - me.x) * s, (z) => (z - me.z) * s, s);
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(size / 15)}px Pretendard, "Malgun Gothic", system-ui, sans-serif`;
    const labels = [];
    /* (491 ②: a name only inside the round map, clear of the N and of the 「!」s -- else the dot alone) */
    const nAt = [c + Math.cos(-Math.PI / 2 + turn) * (c - 13), c + Math.sin(-Math.PI / 2 + turn) * (c - 13)];
    const marks = markers.filter((m) => Math.hypot(m.x - me.x, m.z - me.z) <= MINI_RANGE - 2).map((m) => at(m.x, m.z));
    const fits = (lx, ly, lw, lh) => [[lx - lw / 2, ly - lh / 2], [lx + lw / 2, ly - lh / 2], [lx - lw / 2, ly + lh / 2], [lx + lw / 2, ly + lh / 2]].every(([x, y]) => Math.hypot(x - c, y - c) < c - 7)
      && [nAt, ...marks].every(([x, y]) => Math.abs(x - lx) > lw / 2 + size / 18 || Math.abs(y - ly) > lh / 2 + size / 18);
    for (const p of places) {
      if (Math.hypot(p.x - me.x, p.z - me.z) > MINI_RANGE * 1.1) continue;
      const [px, pz] = at(p.x, p.z);
      ctx.beginPath(); ctx.arc(px, pz, size / 45, 0, TAU); ctx.fillStyle = '#5b4632'; ctx.fill();
      const lw = ctx.measureText(p.name).width; const lh = (size / 15) * 2; // (묶음 1: by each name's own width and a stroked line's height -- 「관공서」 and 「말 걸기」 touched)
      if (labels.some(([lx, lz, w]) => Math.abs(lx - px) < (w + lw) / 2 + 4 && Math.abs(lz - pz) < lh)) continue; // the dot only when names would overlap
      if (!fits(px, pz - size / 18, lw + 4, size / 15 + 4)) continue;
      labels.push([px, pz, lw]);
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.strokeText(p.name, px, pz - size / 18); ctx.fillStyle = '#3d2f22'; ctx.fillText(p.name, px, pz - size / 18);
    }
    ctx.font = `900 ${Math.round(size / 9)}px Pretendard, "Malgun Gothic", system-ui, sans-serif`;
    let shown = 0;
    for (const m of markers) { // v1.10.11 events: a red 「!」, only for what lies inside this round map (never beyond it)
      if (Math.hypot(m.x - me.x, m.z - me.z) > MINI_RANGE - 2) continue;
      shown += 1;
      const [mx, mz] = at(m.x, m.z);
      ctx.beginPath(); ctx.arc(mx, mz, size / 18, 0, TAU); ctx.fillStyle = '#e8443c'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText('!', mx, mz + 1);
    }
    // me: the view always points up
    ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, size * 0.3, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(c, c - size * 0.075); ctx.lineTo(c - size * 0.045, c + size * 0.04); ctx.lineTo(c + size * 0.045, c + size * 0.04); ctx.closePath();
    ctx.fillStyle = '#e8443c'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
    // (U 섬 화면 종이: a thick paper rim with a thin brown line, as the island's notes)
    ctx.beginPath(); ctx.arc(c, c, c - 4, 0, TAU); ctx.lineWidth = 7; ctx.strokeStyle = '#fff6e3'; ctx.stroke();
    ctx.beginPath(); ctx.arc(c, c, c - 1, 0, TAU); ctx.lineWidth = 1.5; ctx.strokeStyle = '#8a6a4a'; ctx.stroke();
    const north = -Math.PI / 2 + turn; const nx = c + Math.cos(north) * (c - 13); const nz = c + Math.sin(north) * (c - 13); // north on the rim
    ctx.beginPath(); ctx.arc(nx, nz, 10, 0, TAU); ctx.fillStyle = 'rgba(255,250,240,.95)'; ctx.fill();
    ctx.font = `900 ${Math.round(size / 13)}px Pretendard, "Malgun Gothic", system-ui, sans-serif`; ctx.fillStyle = '#b3261e'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, nz + 1);
    return { turn, shown };
  }

  // N1 새 섬 넣고 빼기 (notes island-expansion §3·§8-4): by how far the camera is off its coast -- all of it within 110 m (out at
  // 125), its one-piece far shape within 160 m (out at 170), else nothing; with all of it in, a 60 m square more than 180 m off
  // (in the fog) not drawn. `scale`: the quality's (a phone's lowest 0.6); returns the state
  let isle2State = 'none'; let isle2At = null; let isle2FogFar = null; let isle2WoodNow = 0;
  const ISLE2_RING = [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12], [8.5, 8.5], [-8.5, 8.5], [8.5, -8.5], [-8.5, -8.5]];
  function isle2View(x, z, scale = 1) {
    if (!maps2) { isle2FogFar = null; isle2WoodNow = 0; return 'none'; }
    const off = -T.dalmaru.newIsleCoast(x, z); const FULL = 110 * scale; const FAR = 160;
    const next = off < (isle2State === 'full' ? FULL + 15 : FULL) ? 'full' : off < (isle2State === 'none' ? FAR : FAR + 10) ? 'far' : 'none';
    const moved = !isle2At || Math.hypot(x - isle2At.x, z - isle2At.z) > 4 || isle2At.scale !== scale; /* (a quality changed where I stand: its cut and fog now) */
    if (next === isle2State && !moved) return next;
    isle2State = next; isle2At = { x, z, scale };
    isle2Root.visible = next === 'full'; if (isle2Far) isle2Far.visible = next === 'far';
    /* (a square's half diagonal; 1.10.369 §9 무게: the lowest tier the nearer, and in the wood (숲속, 오솔길) nearer still -- its canopy hides what is farther.
       검토 369 #4: how much wood, from nine points within 12 m -- no jump at a zone's edge; on the lowest tier the fog ends where every square is
       still drawn (a 40 m square's half diagonal 28.3 m under the 43), fading over its last 15 m -- no square popping in the clear past the cut) */
    const wood = ISLE2_RING.filter(([dx, dz]) => ['deep', 'trail'].includes(T.isle2Zone?.(x + dx, z + dz))).length / ISLE2_RING.length;
    const cut = scale < 1 ? 130 - 60 * wood : 180 - 30 * wood; for (const c of isle2Cells.values()) c.group.visible = next === 'full' && Math.hypot(c.x - x, c.z - z) < cut + 43;
    isle2FogFar = next === 'full' && scale < 1 ? Math.round(cut + 14) : null; isle2WoodNow = next === 'full' ? wood : 0; /* (1.10.371 §3: the wood's light and air -- forest-air.js) */
    return next;
  }
  for (const o of [isle2Root, isle2Far, terrain, sea]) if (o) o.userData.keepFar = true; // (N1: plaza-scene's far cull leaves these to isle2View)
  function step(clock, lessMotion = false) {
    // (움직임 줄이기: the water never stops -- half as fast, a swell twice as long -- only the flicker goes: the ripple lines and
    // the glinting wobble of the sea; 사용자 「파도가 전혀 안 움직여」, a device with reduced motion had it all still)
    if (lessMotion) clock *= 0.5; seaLines.value = lessMotion ? 0 : seaLinesOn; seaRipple.value = lessMotion ? 0 : 1;
    flowTex.offset.y = -clock * 0.16; shoreTime.value = clock; if (seaSun) sunDir.value.subVectors(seaSun.position, seaSun.target.position).normalize(); /* (파도: the wash and the sea's ripple -- still with 움직임 줄이기) */ if (fallTex) { fallTex.offset.y = clock * 0.9; falls.forEach((w) => w.puffs.forEach((m, k) => m.scale.setScalar((m.userData.s || 1) * (0.8 + 0.25 * Math.sin(clock * 3 + k * 2.1))))); } foam.opacity = 0.45 + Math.sin(clock * 2.2) * 0.12; foamInst.opacity = foam.opacity; pondTex.offset.set(clock * 0.006, clock * 0.004); boats.forEach((b, i) => { b.position.y = -0.55 + Math.sin(clock * 1.3 + i) * 0.06; b.rotation.z = Math.sin(clock * 0.9 + i * 2) * 0.05; }); }
  // 1.10.352 무게 ① (gpu-weak-audit §4 ①: 6,586 still objects' matrices made each frame): what this built is frozen -- its local
  // matrix made once (matrixAutoUpdate false; the world matrices still follow a parent). Not the boats nor the falls' puffs (step
  // moves them); things attached later (models in the holders) keep their own updates
  const moving = new Set([...boats, ...falls.flatMap((w) => w.puffs)]); const frozen = [];
  for (const top of scene.children) if (!builtFrom.has(top)) top.traverse((o) => { if (moving.has(o)) return; o.updateMatrix(); o.matrixAutoUpdate = false; frozen.push(o); });
  for (const m of moving) m.traverse((o) => { o.matrixAutoUpdate = true; });
  const frozenMoved = () => { const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const m = new THREE.Matrix4(); let bad = 0; for (const o of frozen) { if (o.matrixAutoUpdate) continue; m.compose(o.position, o.quaternion, o.scale); if (!m.equals(o.matrix)) { m.decompose(p, q, s); if (p.distanceTo(o.position) > 1e-4 || s.distanceTo(o.scale) > 1e-4 || Math.abs(q.dot(o.quaternion)) < 0.99999) bad += 1; } } return { frozen: frozen.filter((o) => !o.matrixAutoUpdate).length, moved: bad }; };
  function dispose() { disposables.forEach((d) => d.dispose?.()); }
  return { groundHeal: groundRebuild, groundBreakOnce: () => { groundBreak = true; groundRebuild(); } /* (f7349bc3) */, groundRunnable: (r) => groundMats.every((m) => r.properties.get(m).currentProgram?.diagnostics?.runnable !== false), frozenMoved /* (1.10.352 무게 ①: the debug's check) */, texturesPending: () => Math.max(0, texCount.started - texCount.ended) /* (368) */, setGroundPaint: (on) => { paintOn.value = on ? 1 : 0; } /* (1.10.323 땅 질감) */, seeCliffs /* (380: the coast's cliffs -- where they stand, for the line from the camera to me) */, groundMaps: () => maps /* (v1.10.284 G1: where grass grows -- the pilot reads these pictures once) */, setRain: (v) => { rainOn.value = Math.max(0, Math.min(1, Number(v) || 0)); }, /* (땅·길 ④) */ speedCover, waterMotion: () => ({ flow: flowTex.offset.toArray(), pond: pondTex.offset.toArray(), foam: foam.opacity, falls: falls.length, fall: fallTex ? fallTex.offset.y : null, shore: shoreTime.value, lines: seaLines.value, ripple: seaRipple.value }), groundCover: () => ({ ...coverCount, flat: coverFlat.visible, low: coverLow.visible }), setQuality: setCoverQuality, edgeDecor: { painted: PAINTED, stones: edgeStones.length, tiles: pathParts.border.length, paths: Object.fromEntries(Object.entries(pathParts).map(([k, v]) => [k, v.length])), flowers: edgeFlowers.length, seasonal: edgeSeason.length, grass: 0 }, drawMap, drawMinimap, step, isle2View, isle2FogFar: () => isle2FogFar, isle2Wood: () => isle2WoodNow, setMainFar: (on) => { if (mainFar) mainFar.visible = Boolean(on); } /* (1.10.416 S4 166A) */, mainFarShown: () => Boolean(mainFar?.visible), isle2Info: () => ({ state: isle2State, cells: isle2Cells.size, shown: [...isle2Cells.values()].filter((c) => c.group.visible).length, root: isle2Root.visible, far: Boolean(isle2Far?.visible) }), setSeaPhase, dispose, setSeasonDay, lampBulb, weedGeometry: clump, natureMaterial: natureMat, bridges: bridges.map(({ x, z, ux, uz, half, w }) => ({ x, z, ux, uz, half, w })), pier: { x: PIER.x, z: PIER.z, half: PIER.half } };
}
