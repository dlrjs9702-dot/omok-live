// v1.8.8 3D 광장 로비 V1: a small daytime village square that is the lobby's hub. Self-made primitive models only,
// no external assets. Kept apart from the RPG scene (public/rpg/rpg-scene.js): the two share Three.js, nothing else.
// The scene knows facility ids and names only; what a facility opens is the caller's `onInteract(id)`.
import * as THREE from '/vendor/three/three.module.js';
import './remote-motion.js'; // an older page may not include the classic dependency script
import { buildIsland, building, props, part, mergeColored, heightAt, walkable, SPOTS, COTTAGES, STATUE_SPOTS, RESERVED_LOTS, SPAWN, PLAZA_R } from './island.js';
import { createForestAir } from './forest-air.js'; // (1.10.371 §3 숲의 빛·공기)
import { createTigerView } from './tigers-view.js'; // (1.10.376 N2a-2 별마루섬 호랑이)
import { halloweenDecor } from './island-halloween.js';
import { townhallYard } from './island-townhall.js';
import { trainScene } from './island-train-scene.js';
import { taxiScene } from './island-taxi-scene.js';
import { pilotScene } from './island-pilot-scene.js';
import { createOcclusion } from './occlusion.js';
import { cameraEase, cameraSkyAim } from './camera-motion.js';
import { SEE } from './see-through.js'; // (1.10.369 §6 가려도 내 캐릭터 보이기)
import { RAPIER_URL, wantRapier, createRapierWalk, BAND } from './rapier-walk.js'; // (1.10.464 Rapier 시험판: the engine itself only when asked)

const TAU = Math.PI * 2;
// v1.10.79 이동 3단계 (assets 36): 느리게 걷기 1.0 / 걷기 4.2 / 뛰기 6.2 units per second. Shift (or the phone's 걸음
// button) tapped switches the two walks; held 0.3 s it runs until let go, then the walk it was comes back.
const SPEED = 4.2; const SLOW_SPEED = 1; const RUN_SPEED = 6.2; const RUN_HOLD_MS = 300;
const REACH = 2.4; // how close to a facility's door counts as "near"
// v1.9.6 player collision (plaza only): every character is the same circle at its feet on the ground (hair, capes and
// halos do not make it bigger). Close to a facility's door the circle shrinks so a crowd can never block an entrance.
const PLAYER_R = 0.45;
const DOOR_PLAYER_R = 0.28;
const DOOR_ZONE = 2.6;
const SEPARATE_STEP = 0.06; // already overlapping (network lag): drift apart this much per frame, never a jump
// v1.10.16: the procedural character's soles are this far above its root (leg pivot 0.5, capsule bottom 0.085); the
// walking islanders are lowered by it so their feet are on the ground, not just their root.
const FOOT_LIFT = 0.085;
// v1.10.8: how other people move on my screen (an interpolation buffer and a follower; public/plaza/remote-motion.js,
// directly imported too, so an older page can load the current scene)
const { createTrack, createFollower } = globalThis.RemoteMotion;
const IslandNpcs = globalThis.IslandNpcs; // v1.10.12 배회 NPC (public/plaza/island-npcs.js)
// v1.10.15 고품질 에셋 파이프라인 (public/plaza/asset-pipeline.js, island-assets.js; loaded before the app)
const AssetPipeline = globalThis.AssetPipeline;
// The registered island models, plus -- in automated browser tests only, like gc.testClassic -- entries a test puts in
// localStorage gc.testIslandAssets (null removes a registered one).
function islandAssetRegistry() {
  const registry = { ...(globalThis.IslandAssets?.REGISTRY || {}) };
  try { if (navigator.webdriver) Object.assign(registry, JSON.parse(localStorage.getItem('gc.testIslandAssets') || '{}')); } catch {}
  return registry;
}

// v1.10.23 Mac Chrome 구형 로비 노출 수정: the island's WebGL renderer, made more forgivingly, and a failure that says
// why. A context is first asked for with the island's preferred settings, then -- if that fails (some GPUs and
// drivers, e.g. a Mac switching graphics, refuse a particular setting) -- with Chrome's defaults, then without
// antialiasing on the low-power GPU. Each try that fails leaves no context behind, and there are at most three.
// Errors carry a `code` for the caller (app.js shows its error screen, never the classic lobby, and reports it):
//   webgl-unavailable  the browser gives no WebGL2 at all (hardware acceleration off, GPU blocked)
//   webgl-context      WebGL2 exists but no context with any of the settings
//   init               the island failed while being built
// CI 3차: automated tests draw the island lighter -- no antialiasing, half the pixels. Headless Chrome draws WebGL in
// software and composites it by reading every frame back (GLES2::ReadPixels): the page's main thread waits out the whole
// frame, 0.5 s here and seconds on the CI runner, and a test's page.evaluate waited behind it (the bicycle stairs poll
// past 10 s). Off: 0.48 -> 0.33 s a frame, then half the pixels 0.17 s. Only navigator.webdriver; people see no change.
const TEST_DRAW = typeof navigator !== 'undefined' && Boolean(navigator.webdriver);
const RENDERER_TRIES = [
  { antialias: true, powerPreference: 'high-performance' },
  { antialias: true },
  { antialias: false, powerPreference: 'low-power' },
];
const coded = (error, code, extra = {}) => Object.assign(error instanceof Error ? error : new Error(String(error)), { code: error?.code || code, ...extra });
function createRenderer() {
  let gpu = '';
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) throw coded(new Error('WebGL2 unavailable'), 'webgl-unavailable');
  try { const ext = probe.getExtension('WEBGL_debug_renderer_info'); gpu = String(probe.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER) || ''); } catch {}
  probe.getExtension('WEBGL_lose_context')?.loseContext(); // give the probe's context back before asking for the real one
  const errors = [];
  for (const [attempt, options] of RENDERER_TRIES.entries()) {
    try { return { renderer: new THREE.WebGLRenderer(TEST_DRAW ? { ...options, antialias: false } : options), attempt, gpu }; } catch (error) { errors.push(error?.message || String(error)); }
  }
  throw coded(new Error(`WebGL context: ${errors.join(' | ')}`), 'webgl-context', { gpu });
}

export function createPlaza(host, options) {
  const made = createRenderer();
  try { return buildPlaza(host, options, made); } catch (error) {
    made.renderer.dispose(); made.renderer.domElement.remove();
    throw coded(error, 'init', { gpu: made.gpu });
  }
}

function buildPlaza(host, { facilities, onInteract, onNear, blocked, startAt }, made) {
  const { renderer } = made;
  // 1.10.340 깜빡임 (notes flicker-signs-20261116 §2): a board's letters 2 mm before its model's face lost to it in depth past ~58 m
  // (a banded, flickering sign) -- drawn a few depth steps nearer, as the residents' faces (#414), wherever the board stands
  const SIGN_PUSH = Object.freeze({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, TEST_DRAW ? 0.5 : 1.5)); // (automated tests: 0.5 -- the CI runner draws in software, TEST_DRAW; a phone profile is 2.75)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true; // (R4: the 구치소 room's front wall, cut away before the camera)
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'plazaCanvas';
  host.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  /* (1.10.439 ④ 폰 실측, notes docs/phone-perf-20261128: the scene never moves -- composed every frame it marked itself changed, and so made all
     16,000 things under it work out their place again each frame (a fifth of a phone's frame, three's updateMatrixWorld · multiplyMatrices). Now
     only what moved, and what is under it) */
  scene.matrixAutoUpdate = false;
  /* (439: and a top-level thing hidden -- 새 섬 from the main island (4,600 things), a season's decor off, what farCull hid -- not walked for its place
     each frame (three walks every child whatever its flags); worked out once when first met, and again in full when it shows. Its own update kept
     (a camera's inverse, a skinned mesh's bind)) */
  scene.addEventListener('childadded', ({ child }) => { if (child.userData.mwWrapped) return; child.userData.mwWrapped = true; const own = child.updateMatrixWorld;
    child.updateMatrixWorld = function (force) { const u = this.userData; if (!this.visible && u.mwOnce) { u.mwHid = true; return; } const f = force || u.mwHid === true; u.mwHid = false; u.mwOnce = true; own.call(this, f); }; });
  scene.background = new THREE.Color(0xbfe6ff);
  scene.fog = new THREE.Fog(0xd7efff, 70, 175); // far enough that the climbing tower reads from the plaza
  // v1.10.29: the camera reaches VIEW_FAR so the far scenery at sea (haze, no fog: asset-loader) shows over the
  // horizon; the island itself still fades into the fog by 175 exactly as before
  const VIEW_FAR = 420;
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, VIEW_FAR);

  const hemi = new THREE.HemisphereLight(0xfff4dc, 0x8cc970, 1.05); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 1.75);
  /* (1.10.371 N1b §3 숲의 빛·공기: forest-air.js; the time of day's light kept (setIsland) and the wood's tint laid over it here) */
  const forestAir = createForestAir({ scene, T: globalThis.IslandTerrain, groundAt: (x, z) => heightAt(x, z) });
  const lightBase = { sky: new THREE.Color(0xfff4dc), hemi: 1.05, sun: 1.75, fog: new THREE.Color(0xd7efff), phase: 'day', indoor: false }; let lightWood = -1;
  const sunDirNow = new THREE.Vector3(); const WOOD_SKY = new THREE.Color(); const WOOD_FOG = new THREE.Color();
  function woodLight() {
    const w = forestAir.tint(); if (lightBase.indoor || Math.abs(w.wood - lightWood) < 0.004) return; lightWood = w.wood;
    hemi.color.copy(lightBase.sky).lerp(WOOD_SKY.set(w.sky), w.skyK); hemi.intensity = lightBase.hemi * w.hemiK; sun.intensity = lightBase.sun * w.sunK;
    scene.fog.color.copy(lightBase.fog).lerp(WOOD_FOG.set(forestAir.FOREST_FOG[lightBase.phase] ?? forestAir.FOREST_FOG.day), w.fogK);
  }
  sun.position.set(-9, 18, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 80 }); // follows the player
  sun.shadow.bias = -0.0006;
  const SUN_OFF = new THREE.Vector3(-9, 18, 8); const SUN_U = new THREE.Vector3().crossVectors(SUN_OFF, new THREE.Vector3(0, 1, 0)).normalize(); const SUN_V = new THREE.Vector3().crossVectors(SUN_U, SUN_OFF).normalize(); // across the light
  scene.add(sun); scene.add(sun.target);

  const mats = new Map(); // one material per colour
  const mat = (color, extra = {}) => {
    const key = `${color}:${JSON.stringify(extra)}`;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra }));
    return mats.get(key);
  };
  // (Codex 검토 5차 P3-6) what was made for one thing -- its geometry, a material not one of the shared mat()s -- let go with it
  const disposeOwn = (root) => root?.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); const shared = new Set(mats.values()); for (const m of [].concat(o.material)) if (!shared.has(m)) m.dispose(); });
  const mesh = (geometry, material, x = 0, y = 0, z = 0, parent = scene) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const solids = []; // {x, z, r}: what the character walks around
  // v1.10.15: a target registered in island-assets.js swaps its procedural look for its model once that has loaded;
  // unregistered, switched off or failed targets keep the procedural one. Nothing registered (now) loads nothing.
  const assets = AssetPipeline.createLazyAssets({
    registry: islandAssetRegistry(), off: window.GameBoot?.manifest?.assetsOff || [],
    importLoader: () => import('./asset-loader.js'),
    // v1.10.27: the season day (island-terrain.js seasonDay: every zone's season), corrected to the server clock below
    options: { assetUrl: (path) => window.GameBoot?.assetUrl(path) ?? path, walkSpeed: SPEED, tier: 2, day: globalThis.IslandTerrain.seasonDay(Date.now()), fade: !TEST_DRAW /* (v1.10.290: the High/Low cross-fade; the tests switch at once) */ },
  });
  /* (1.10.376 N2a-2 별마루섬 호랑이: tigers-view.js -- the server's two, drawn near 별마루섬; the far files on the lowest quality) */
  const tigerView = createTigerView({ scene, assets, heightAt: (x, z) => heightAt(x, z), serverNow: () => Date.now() + serverOffset, lowFiles: () => quality < 1 });
  const vcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }); // v1.10.13: every merged build (island.js)
  const STONE = new THREE.CylinderGeometry(0.5, 0.5, 1, 9);

  // v1.9.2 avatar parts: the 3D model of every avatar item (ids are lib/skins.js's), added onto a character.
  // ponytail: one hand-built part per item; a data-driven part kit is worth it only past a few dozen items
  const tint = (part, color) => { part.traverse((o) => { if (o.isMesh) o.material = mat(color); }); };
  const AVATAR_PARTS = {
    avatar_hair_1: (c) => { tint(c.hairCap, 0x7a4a2a); for (const s of [-1, 1]) { const t = mesh(new THREE.SphereGeometry(0.17, 14, 10), mat(0x7a4a2a), s * 0.55, -0.15, -0.05, c.head); t.scale.y = 1.6; mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(0xff7aa2), s * 0.5, 0.08, -0.02, c.head); } },
    avatar_hair_2: (c) => { tint(c.hairCap, 0x2b1d14); for (let i = 0; i < 12; i += 1) { const a = (i / 12) * TAU; mesh(new THREE.SphereGeometry(0.17, 12, 10), mat(0x2b1d14), Math.cos(a) * 0.45, 0.32 + Math.sin(i * 1.7) * 0.06, Math.sin(a) * 0.4 - 0.05, c.head); } },
    avatar_hair_3: (c) => { tint(c.hairCap, 0xc0703a); const tail = mesh(new THREE.CapsuleGeometry(0.11, 0.42, 6, 10), mat(0xc0703a), 0, 0.05, -0.58, c.head); tail.rotation.x = 0.5; mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(0xffd23f), 0, 0.26, -0.5, c.head); },
    avatar_hair_4: (c) => { tint(c.hairCap, 0x2f3b52); for (let i = 0; i < 7; i += 1) { const a = (i / 7) * TAU; const cone = mesh(new THREE.ConeGeometry(0.1, 0.4, 8), mat(0x2f3b52), Math.cos(a) * 0.3, 0.55, Math.sin(a) * 0.3 - 0.05, c.head); cone.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); } },
    avatar_hair_5: (c) => { c.hairCap.visible = false; [0xff6b6b, 0xffd23f, 0x6be38a, 0x5fb0ff, 0xb48aff].forEach((col, i) => { const seg = mesh(new THREE.SphereGeometry(0.56, 24, 14, (i / 5) * TAU, TAU / 5, 0, Math.PI * 0.55), mat(col), 0, 0.04, -0.03, c.head); seg.rotation.x = -0.25; }); },
    avatar_hair_6: (c) => { tint(c.hairCap, 0x2a2a6a); const back = mesh(new THREE.SphereGeometry(0.5, 22, 14), mat(0x2a2a6a), 0, -0.22, -0.28, c.head); back.scale.set(1.08, 1.25, 0.6); /* long hair falling behind */ for (let i = 0; i < 6; i += 1) { const a = (i / 6) * TAU; mesh(new THREE.OctahedronGeometry(0.06), mat(0xffe28a, { emissive: 0xffd24a, emissiveIntensity: 0.9 }), Math.cos(a) * 0.5, 0.35 + (i % 2) * 0.12, Math.sin(a) * 0.45 - 0.05, c.head); } },
    avatar_outfit_1: (c) => { c.setShirt(0xfff6dc); mesh(new THREE.CylinderGeometry(0.33, 0.36, 0.34, 18), mat(0x3f74c8), 0, 0.62, 0, c.body); for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.07, 0.42, 0.06), mat(0x3f74c8), s * 0.17, 0.92, 0.27, c.body); },
    avatar_outfit_2: (c) => { c.setShirt(0xffffff); for (let k = 0; k < 3; k += 1) { const ring = mesh(new THREE.TorusGeometry(0.335, 0.035, 8, 26), mat(0xff6b6b), 0, 0.66 + k * 0.14, 0, c.body); ring.rotation.x = Math.PI / 2; ring.scale.y = 0.85; } },
    avatar_outfit_3: (c) => { c.setShirt(0xffd6e0); mesh(new THREE.ConeGeometry(0.52, 0.55, 20, 1, true), mat(0x5a8fd8, { side: THREE.DoubleSide }), 0, 0.55, 0, c.body); mesh(new THREE.BoxGeometry(0.06, 0.28, 0.04), mat(0xe83c5a), 0.08, 0.86, 0.3, c.body); },
    avatar_outfit_4: (c) => { c.setShirt(0xe8edf5); mesh(new THREE.BoxGeometry(0.26, 0.2, 0.08), mat(0xff8a3d), 0, 0.85, 0.28, c.body); mesh(new THREE.BoxGeometry(0.36, 0.28, 0.2), mat(0xd0d6e2), 0, 0.88, -0.32, c.body); const ring = mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 24), mat(0xb8c2d4), 0, 1.12, 0, c.body); ring.rotation.x = Math.PI / 2; },
    avatar_outfit_5: (c) => { c.setShirt(0xfff6dc); const cape = mesh(new THREE.PlaneGeometry(0.8, 0.9, 4, 4), mat(0xb8243a, { side: THREE.DoubleSide }), 0, 0.72, -0.32, c.body); cape.rotation.x = 0.18; c.cape = cape; const collar = mesh(new THREE.TorusGeometry(0.3, 0.07, 8, 24), mat(0xffd23f, { metalness: 0.4, roughness: 0.4 }), 0, 1.12, 0, c.body); collar.rotation.x = Math.PI / 2; },
    avatar_hat_1: (c) => { mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.05, 28), mat(0xe8c56a), 0, 0.42, 0, c.head); mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.32, 22), mat(0xe8c56a), 0, 0.6, 0, c.head); mesh(new THREE.CylinderGeometry(0.505, 0.505, 0.08, 22), mat(0xe83c5a), 0, 0.5, 0, c.head); },
    avatar_hat_2: (c) => { for (const s of [-1, 1]) { const ear = mesh(new THREE.ConeGeometry(0.17, 0.34, 4), mat(0x4a3326), s * 0.33, 0.55, 0, c.head); ear.rotation.z = -s * 0.3; const inner = mesh(new THREE.ConeGeometry(0.09, 0.2, 4), mat(0xffb3c8), s * 0.33, 0.52, 0.06, c.head); inner.rotation.z = -s * 0.3; } },
    avatar_hat_3: (c) => { const cols = [0xff8fb8, 0xffd23f, 0xffffff, 0xb48aff, 0x7be0a0]; for (let i = 0; i < 10; i += 1) { const a = (i / 10) * TAU; mesh(new THREE.SphereGeometry(0.09, 10, 8), mat(cols[i % 5]), Math.cos(a) * 0.45, 0.38, Math.sin(a) * 0.45, c.head); } },
    avatar_hat_4: (c) => { const gold = mat(0xffd23f, { metalness: 0.5, roughness: 0.35 }); mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 20, 1, true), gold, 0, 0.55, 0, c.head); for (let i = 0; i < 5; i += 1) { const a = (i / 5) * TAU; mesh(new THREE.ConeGeometry(0.07, 0.18, 6), gold, Math.cos(a) * 0.28, 0.72, Math.sin(a) * 0.28, c.head); } mesh(new THREE.SphereGeometry(0.06, 10, 8), mat(0xe83c5a), 0, 0.56, 0.3, c.head); },
    avatar_hat_5: (c) => { const halo = mesh(new THREE.TorusGeometry(0.36, 0.05, 10, 32), mat(0xffe28a, { emissive: 0xffd24a, emissiveIntensity: 1.1 }), 0, 0.8, 0, c.head); halo.rotation.x = Math.PI / 2; halo.castShadow = false; c.halo = halo; },
  };

  // Name tag over a character: the nickname (with a small gold 「챔피언」 mark for this week's climbing champion,
  // v1.9.5) and, on its own line, the title (a legend's name). Small and layered so both fit without a banner.
  // v1.10.5: 「호구왕」 (this week's top donor) is a second small mark, in its own colour.
  // v1.10.29 (사용자 결정 2026-10-05): the marks (챔피언, 호구왕) are no longer after the name but on their own row right
  // under it, side by side; the title's row comes below them. The tag stands on its bottom edge (sprite centre at the
  // bottom), so a taller tag grows upward and never into the head; the chat bubble goes on top of it (say()).
  // v1.10.35 (사용자 2026-10-06 「이름표·말풍선이 위로 쏠림」): the tag stands just over the top of the head -- the model's
  // own height once it is worn (a hat counted), the procedural one's before -- and the chat bubble just over the tag.
  // It was a fixed 2.53 over the feet, well over the common character's head, with the bubble 0.25 higher again.
  const TAG_GAP = 0.12;
  const FAR_TAG = 45; // v1.10.37: past this a player's chat bubble is not drawn (the name tag is)
  function fitTag(c) {
    if (!c?.tag) return;
    c.tag.position.y = c.headTop + TAG_GAP;
    if (c.bubble) c.bubble.position.y = bubbleY(c);
  }
  const bubbleY = (c) => (c.tag ? c.tag.position.y + c.tag.scale.y : c.headTop) + 0.08 + c.bubble.scale.y / 2; // over the whole tag (it stands on its bottom)
  // v1.10.34: an event visitor's mark -- a yellow star with 「!」, nothing like a player's name tag (the owner of a lost
  // thing wore a 「?」 tag that read as someone logged in)
  // v1.10.37 연계 퀘스트: a request to report back -- a green round mark with 「✓」 (the yellow star is a new request)
  function makeCheckMark() {
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
    const c = canvas.getContext('2d');
    c.beginPath(); c.arc(64, 66, 52, 0, TAU); c.fillStyle = '#4ade80'; c.fill(); c.lineWidth = 6; c.strokeStyle = '#15803d'; c.stroke();
    c.beginPath(); c.moveTo(38, 68); c.lineTo(57, 87); c.lineTo(92, 46); c.lineWidth = 13; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#ffffff'; c.stroke();
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
    sprite.center.set(0.5, 0); sprite.scale.set(0.75, 0.75, 1); sprite.renderOrder = 2; sprite.userData.mark = 'check';
    return sprite;
  }
  function makeStarMark() {
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
    const c = canvas.getContext('2d');
    c.beginPath();
    for (let k = 0; k < 10; k += 1) { const r = k % 2 ? 26 : 58; const a = -Math.PI / 2 + (k * Math.PI) / 5; c.lineTo(64 + Math.cos(a) * r, 68 + Math.sin(a) * r); }
    c.closePath(); c.fillStyle = '#facc15'; c.fill(); c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = '#a16207'; c.stroke();
    c.fillStyle = '#4a2a00'; c.font = '900 52px Pretendard, "Malgun Gothic", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', 64, 72);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
    sprite.center.set(0.5, 0); sprite.scale.set(0.75, 0.75, 1); sprite.renderOrder = 2; sprite.userData.mark = 'star';
    return sprite;
  }
  function makeTag(name, title, champion = false, hoguking = false, delinquent = false, away = false) {
    const pills = (delinquent ? [{ text: '체납자', from: '#ef4444', to: '#7f1d1d', ink: '#ffffff' }] // v1.10.86: over every other title while owing
      : [champion && { text: '챔피언', from: '#ffd86b', to: '#f0b429', ink: '#4a2a00' }, hoguking && { text: '호구왕', from: '#c4a5ff', to: '#8b5cf6', ink: '#ffffff' }].filter(Boolean))
      .concat(away ? [{ text: '자리 비움', from: '#9ca3af', to: '#4b5563', ink: '#ffffff' }] : []); /* (380: away a minute) */
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 104 + (pills.length ? 58 : 0) + (title ? 64 : 0);
    const c = canvas.getContext('2d'); c.textAlign = 'center'; c.textBaseline = 'middle';
    const font = (px) => `800 ${px}px Pretendard, "Malgun Gothic", system-ui, sans-serif`;
    c.font = font(54); const nameW = Math.min(440, c.measureText(name).width);
    const total = Math.min(504, nameW + 48);
    c.fillStyle = 'rgba(30,24,20,.62)'; c.beginPath(); c.roundRect((512 - total) / 2, 8, total, 88, 44); c.fill();
    c.fillStyle = '#ffffff'; c.fillText(name, 256, 54, nameW);
    let y = 104;
    if (pills.length) {
      c.font = font(34); for (const p of pills) p.w = c.measureText(p.text).width + 34;
      let left = (512 - (pills.reduce((n, p) => n + p.w, 0) + 12 * (pills.length - 1))) / 2;
      for (const p of pills) {
        const g = c.createLinearGradient(left, 0, left + p.w, 0); g.addColorStop(0, p.from); g.addColorStop(1, p.to);
        c.fillStyle = g; c.beginPath(); c.roundRect(left, y + 2, p.w, 48, 24); c.fill();
        c.fillStyle = p.ink; c.fillText(p.text, left + p.w / 2, y + 27);
        left += p.w + 12;
      }
      y += 58;
    }
    if (title) { const t = `\u300a${title}\u300b`; c.font = font(38); c.fillStyle = '#ffd86b'; c.strokeStyle = 'rgba(40,28,10,.85)'; c.lineWidth = 7; c.strokeText(t, 256, y + 30, 480); c.fillText(t, 256, y + 30, 480); }
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
    sprite.center.set(0.5, 0); sprite.scale.set(2.2, (2.2 * canvas.height) / 512, 1); sprite.renderOrder = 2;
    sprite.userData.rows = { marks: pills.map((p) => p.text), title: Boolean(title) }; // tests: what the rows under the name hold
    return sprite;
  }
  // v1.10.2 말풍선: a chat message over its sender for a few seconds (both lines wrap at the bubble's width).
  const BUBBLE_MS = 5500;
  // (1.10.353 재사용 ②: one canvas, texture and sprite a character, drawn again for each line -- the canvas as tall as three lines,
  // the texture showing its top `h` (repeat/offset); before, a new canvas, texture and GPU upload a line, thrown away 5.5 s later)
  const BUBBLE_H = 60 + 3 * 50; let bubbleMeasure = null;
  function bubbleOf(c, text, ring = null) {
    let k = c.bubbleKit;
    if (!k) {
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = BUBBLE_H; const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, depthTest: false, transparent: true })); sprite.renderOrder = 3; k = c.bubbleKit = { canvas, texture, sprite };
    }
    const h = drawBubble(k.canvas, text, ring); k.texture.repeat.set(1, h / BUBBLE_H); k.texture.offset.set(0, 1 - h / BUBBLE_H); k.texture.needsUpdate = true;
    k.sprite.scale.set(2.6, (2.6 * h) / 512, 1); k.sprite.material.opacity = 1; k.sprite.visible = true;
    k.sprite.userData = { text: String(text), until: performance.now() + BUBBLE_MS, kit: true }; return k.sprite;
  }
  // a bubble off its character: a kit's kept for the next line, any other thrown away
  function dropBubble(b) { if (!b) return; if (b.userData?.kit) b.parent?.remove(b); else disposeTag(b); }
  function drawBubble(canvas, text, ring) { // -> the height drawn, from the canvas's top
    const font = '700 40px Pretendard, "Malgun Gothic", system-ui, sans-serif';
    const c0 = (bubbleMeasure ||= document.createElement('canvas').getContext('2d')); c0.font = font;
    const lines = []; let line = ''; let cut = false;
    for (const ch of String(text)) {
      if (c0.measureText(line + ch).width > 420 && line) { lines.push(line); line = ''; if (lines.length === 3) { cut = true; break; } }
      line += ch;
    }
    if (!cut && line) lines.push(line);
    if (cut) lines[2] = `${lines[2].slice(0, -1)}…`; // three lines at most (7회차 2: about 30 letters -- the islanders' bubble lines are kept that short)
    const width = Math.min(480, Math.max(...lines.map((l) => c0.measureText(l).width)) + 56); const H = 60 + lines.length * 50;
    const c = canvas.getContext('2d'); c.clearRect(0, 0, canvas.width, canvas.height); const left = (512 - width) / 2; const bodyH = H - 26;
    c.fillStyle = 'rgba(255,255,255,.96)'; c.strokeStyle = 'rgba(60,48,36,.35)'; c.lineWidth = 3;
    c.beginPath(); c.roundRect(left, 4, width, bodyH, 26); c.moveTo(244, bodyH + 2); c.lineTo(256, H - 4); c.lineTo(270, bodyH + 2); c.fill(); c.stroke();
    c.fillStyle = '#2b2220'; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
    lines.forEach((l, i) => c.fillText(l, 256, 4 + bodyH / 2 - (lines.length - 1) * 25 + i * 50)); // v1.10.45: centred in the body (it sat 12 px high)
    if (ring !== null) { const rx = left + width - 14; c.lineWidth = 7; c.strokeStyle = 'rgba(60,48,36,.18)'; c.beginPath(); c.arc(rx, 22, 15, 0, Math.PI * 2); c.stroke(); c.strokeStyle = ring > 0.3 ? '#3f8f5a' : '#c0392b'; c.beginPath(); c.arc(rx, 22, 15, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, ring)); c.stroke(); }
    return H;
  }
  function say(c, text) {
    if (!c) return;
    dropBubble(c.bubble);
    c.bubble = bubbleOf(c, text);
    c.bubble.position.y = bubbleY(c);
    c.root.add(c.bubble); startTalk(c, text); /* (v1.10.287) */
  }
  function stepBubble(c, now) {
    const b = c?.bubble; if (!b) return;
    const left = b.userData.until - now;
    if (left <= 0) { dropBubble(b); c.bubble = null; return; }
    b.material.opacity = Math.min(1, left / 600);
  }
  const disposeTag = (tag) => { if (!tag) return; tag.material.map.dispose(); tag.material.dispose(); tag.parent?.remove(tag); };
  /* (380 자리 비움: one away drawn see-through -- each material's one see-through copy, shared; a mesh dressed anew while away (a tool, far look) gets its own
     on the next snapshot, and back only where my copy is still on) */
  const awayGhosts = new WeakMap();
  const awayGhost = (src) => { let g = awayGhosts.get(src); if (!g) { g = src.clone(); g.transparent = true; g.opacity = 0.38 * (src.opacity ?? 1); g.depthWrite = true; awayGhosts.set(src, g); } return g; };
  const awayLook = (c, on) => c.root.traverse((m) => {
    if (!m.isMesh) return; const u = m.userData;
    if (on) { if (u.awayMat && m.material === u.awayMat) return; u.awayOf = m.material; u.awayMat = Array.isArray(m.material) ? m.material.map(awayGhost) : awayGhost(m.material); m.material = u.awayMat; }
    else if (u.awayMat) { if (m.material === u.awayMat) m.material = u.awayOf; u.awayOf = null; u.awayMat = null; }
  });
  const disposeCharacter = (c) => { assets.release(c); disposeTag(c.tag); dropBubble(c.bubble); if (c.bubbleKit) { disposeTag(c.bubbleKit.sprite); c.bubbleKit = null; } c.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); c.root.parent?.remove(c.root); };


  // v1.10.0 게임 아일랜드: the island itself (terrain, sea, streams, bridges, walks, woods, harbour) comes from island.js;
  // here is the raised central plaza: the fountain whose water runs off into the streams, benches, lamps, flower beds
  // and the two empty plinths kept for the donation statues.
  // v1.10.275 그래픽 시범 (docs/graphics-pilot-20261107.md): one grass patch drawn richer (island-pilot-scene.js, below) --
  // not in tests unless asked (gc.testPilot); v1.10.276 its trees too, so the island leaves them out
  const pilotAsked = (() => { try { return localStorage.getItem('gc.testPilot') === '1'; } catch { return false; } })();
  const pilotOn = globalThis.IslandTerrain.MAP === 'dalmaru' && Boolean(globalThis.IslandPilot) && (!TEST_DRAW || pilotAsked);
  const island = buildIsland(scene, { mat, mesh, solids, assets, software: /swiftshader|llvmpipe|softpipe|software/i.test(made.gpu || ''), pilotTrees: pilotOn }); // (B 48: no ground grain without a GPU)
  // v1.10.29: a season day moves the models (assets) and the ground's colours (island) together
  let seasonDayNow = globalThis.IslandTerrain.seasonDay(Date.now()); let whiteNow = false; /* (1.10.329 화이트 크리스마스: every zone's winter look, drawn only) */
  const setSeasonDay = (day) => { seasonDayNow = day; assets.setDay(day, whiteNow); island.setSeasonDay(day, whiteNow); };
  island.setSeasonDay(seasonDayNow);
  const PLAZA_C = globalThis.IslandTerrain.PLAZA_C || { x: 0, z: 0 }; // (달마루섬: 대청마당's middle)
  const PH = heightAt(PLAZA_C.x, PLAZA_C.z);
  // 달마루섬 미리보기 (dalmaru-island.js): the new island with its walks and buildings, but what the server places --
  // the islanders, events, statues, plants, other players -- and the train, the old town hall's yard and the seasons'
  // decorations stay away until the server has the new island too (step 5)
  const fountain = new THREE.Group(); fountain.position.set(PLAZA_C.x, PH, PLAZA_C.z); scene.add(fountain);
  mesh(new THREE.CylinderGeometry(2.9, 3.1, 0.6, 44), mat(0xeae3d6), 0, 0.3, 0, fountain);
  mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.1, 44), mat(0x86d0f0, { roughness: 0.45 }), 0, 0.56, 0, fountain); // v1.10.13: no metal shine
  mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.5, 20), mat(0xeae3d6), 0, 1.2, 0, fountain);
  mesh(new THREE.CylinderGeometry(1.1, 0.6, 0.35, 28), mat(0xf1ebe0), 0, 1.95, 0, fountain);
  mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 28), mat(0x86d0f0, { roughness: 0.45 }), 0, 2.1, 0, fountain);
  for (let k = 0; k < 4; k += 1) { // a spout on the rim over each channel
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const spout = mesh(new THREE.BoxGeometry(0.5, 0.18, 0.7), mat(0xd9d0c0), Math.cos(a) * 3, 0.5, Math.sin(a) * 3, fountain); spout.rotation.y = -a;
  }
  const drops = [];
  for (let i = 0; i < 8; i += 1) {
    const d = mesh(new THREE.SphereGeometry(0.12, 10, 8), mat(0xc8ecff, { roughness: 0.1, transparent: true, opacity: 0.85 }), 0, 2.3, 0, fountain);
    d.castShadow = false; d.userData.phase = i / 8; drops.push(d);
  }
  solids.push({ x: PLAZA_C.x, z: PLAZA_C.z, r: 3.4 }); // (the fountain)
  const oldFountain = fountain.children.filter((c) => !drops.includes(c)); let dropTop = 2.3; // (v1.10.222: the new one in its place -- its water a little higher)
  let fountainWater = null; /* (1.10.423 164 ②: the renovated fountain's water -- { g, parts: { ripple, ripple_top, jet } } once in) */
  function stepFountainWater(t) { // (the ripple 1 -> 1.12 and its sheen in and out over 2 s, the top ripple half a beat behind; the jet up and down 3 cm)
    const P = fountainWater?.parts; if (!P || !fountainWater.g.parent || lessMotion?.matches) return; const k = (ph) => 0.5 - 0.5 * Math.cos((t / 2 + ph) * TAU);
    for (const [o, ph] of [[P.ripple, 0], [P.ripple_top, 0.5]]) if (o) { const s = 1 + 0.12 * k(ph); o.scale.set(s, 1, s); o.traverse((m) => { if (!m.isMesh) return; const mm = m.material; if (mm && !Array.isArray(mm)) { mm.userData.o0 ??= mm.opacity; mm.opacity = Math.min(1, mm.userData.o0 * (1 - 0.3 * k(ph)) * (night ? 1.4 : 1)); /* (at night its rim a little brighter -- 164 「밤 빛」) */ } }); }
    if (P.jet) P.jet.position.y = P.jet.userData.y0 + Math.sin(t * 4.8) * 0.03;
  }
  // v1.10.36 10월 할로윈 (IDEAS, 사용자 확정 2026-10-06): all October (Asia/Seoul) the island is at night -- the sky, the
  // fog and the light; the seasons, their zones and the plaza stay as they are -- and the fountain gives its place to a
  // pedestal with a jack-o'-lantern bigger than it, lit from inside (an orange light on what is near, a slow candle
  // flicker; held still when the PC asks for less motion). Its footprint is the fountain's, so walking is unchanged.
  // The 2026-10-06 Halloween pack's models (landmark.halloween.*) replace the stand-in drawn here.
  const halloween = new THREE.Group(); halloween.position.set(PLAZA_C.x, PH, PLAZA_C.z); halloween.visible = false; scene.add(halloween); // (on the fountain's place)
  const pedestal = new THREE.Group(); halloween.add(pedestal);
  const pedestalLook = new THREE.Group(); pedestal.add(pedestalLook);
  mesh(new THREE.CylinderGeometry(3.05, 3.17, 1.05, 40), mat(0x4a3f52), 0, 0.525, 0, pedestalLook);
  const lantern = new THREE.Group(); lantern.position.y = 1.05; lantern.rotation.y = Math.PI; halloween.add(lantern); // its face (model front -z) toward the plaza's way in
  const lanternLook = new THREE.Group(); lantern.add(lanternLook);
  const pumpkin = mesh(new THREE.SphereGeometry(2.9, 32, 20), mat(0xe8782a), 0, 2.45, 0, lanternLook); pumpkin.scale.set(1.18, 0.82, 1.1);
  mesh(new THREE.CylinderGeometry(0.28, 0.4, 0.9, 10), mat(0x5d7a3a), 0, 4.75, 0, lanternLook);
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8a1f, emissiveIntensity: 1.6, roughness: 1 });
  for (const [x, y, sx, sy] of [[-1, 3, 0.55, 0.5], [1, 3, 0.55, 0.5], [0, 1.85, 1.5, 0.4]]) { const cut = mesh(new THREE.SphereGeometry(1, 12, 8), glowMat, x, y, -3.0, lanternLook); cut.scale.set(sx, sy, 0.12); cut.castShadow = false; }
  const lanternGlows = [glowMat]; // the model's own `glow` material joins when it comes (lights the cut face)
  assets.attach('landmark.halloween.pedestal', pedestal, pedestalLook);
  assets.attach('landmark.halloween.lantern', lantern, lanternLook, (entry) => { if (!entry) return; lantern.traverse((o) => { for (const m of [].concat(o.material || [])) { if (m.name === 'glow' && !lanternGlows.includes(m)) { m.emissive?.set(0xff8a1f); lanternGlows.push(m); } if (m.name === 'accent') { m.emissive?.set(0x5a2206); m.emissiveIntensity = 0.7; } } }); }); // the shell lit a little from inside
  const candle = new THREE.PointLight(0xff9a3c, 0, 26, 1.6); candle.position.set(0, 3.6, 0); halloween.add(candle);
  // (메뉴 「움직임 줄이기」, this device's: 'auto' follows the device's reduced-motion setting, 'on'/'off' whatever it says)
  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)'); let motionMode = 'auto';
  const lessMotion = { get matches() { return motionMode === 'on' || (motionMode !== 'off' && Boolean(motionQuery?.matches)); } };
  const setMotionMode = (mode) => { motionMode = mode === 'on' || mode === 'off' ? mode : 'auto'; };
  const DAY = { background: 0xbfe6ff, fog: 0xd7efff, sky: 0xfff4dc, ground: 0x8cc970, hemi: 1.05, sun: 0xfff0d2, sunI: 1.75 };
  const NIGHT = { background: 0x0d1630, fog: 0x231a3d, sky: 0x6a5fa8, ground: 0x23304a, hemi: 0.6, sun: 0x9fb4ff, sunI: 0.55 }; // v1.10.38: a purple haze
  // v1.10.90 섬 시간대 (IDEAS #future-admin-console ①, 사용자 확정): morning, day, evening and night, by Seoul's clock
  // (자동) or held at one by the administrator; Halloween's decorations follow October alone, its purple only tints the night
  const LIGHTS = {
    morning: { background: 0xffd9c2, fog: 0xffe6d6, sky: 0xffe1c7, ground: 0x9cc77a, hemi: 0.95, sun: 0xffc9a0, sunI: 1.35 },
    day: DAY,
    evening: { background: 0xf29a73, fog: 0xe8a58c, sky: 0xffb08a, ground: 0x6a6a5a, hemi: 0.8, sun: 0xff9a5c, sunI: 1.0 },
    night: { background: 0x0b1530, fog: 0x16233f, sky: 0x5a6fa8, ground: 0x1f2c44, hemi: 0.6, sun: 0x9fb4ff, sunI: 0.55 },
  };
  const phaseAt = (ms) => { const h = new Date(ms + 9 * 3600000).getUTCHours(); return h >= 6 && h < 10 ? 'morning' : h >= 10 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'evening' : 'night'; };
  let timeMode = 'auto'; let lightKey = null; let decorOn = null; let phase = 'day';
  let night = null; let halloweenOverride = null;
  const uplightBeams = []; // (v1.10.224 야경 조명: the lights' beams and their glow on the ground, at night only)
  const wayLights = []; let wayDark = false; /* (1.10.399 에셋 검사 2회차 「밤 승선구·다리 입구 빛」: drawn pools at night -- their own list, the uplights' count kept) */
  // (R3 ③ 주민의 하루) the islanders walk the round of the island's time of day as the server has it -- its held mode
  // (walkTime: from the server only; a test's look at another hour changes the light, not where they are)
  let walkTime = 'auto';
  IslandNpcs?.setPhaseOf?.((ms) => (walkTime === 'auto' ? phaseAt(ms) : walkTime));
  const lampModel = () => PROPS.lamps.length > 0 && assets.shownOf('prop.lamp') === 'model'; /* (316 ④: one batch now -- its state, not a stand-in's) */ // v1.10.38: the lamp model stands in place of the stand-in
  const isHalloween = globalThis.IslandTerrain.isHalloween; // October, Asia/Seoul
  function setIsland(halloweenOn, now) {
    // (every few seconds) the decorations, then the light of this time of day
    phase = previewTime || (halloweenOverride != null ? (halloweenOverride ? 'night' : 'day') : timeMode === 'auto' ? phaseAt(now) : timeMode); /* (1.10.332: a preview's own time of day, this screen only) */
    if (decorOn !== halloweenOn) { decorOn = halloweenOn; halloween.visible = halloweenOn; decor.setOn(halloweenOn); }
    const winterOn = !halloweenOn && (Boolean(xmasPreview) || decorMode === 'winter' || (decorMode === 'auto' && globalThis.IslandTerrain.isWinterFest(now))); setWinter(winterOn);
    setMarket(winterOn && (Boolean(xmasPreview) || decorMode === 'winter' || globalThis.IslandTerrain.isXmasMarket(now))); /* (결정 189 A: the market shut at 1/1 01:00, the decor on to March) */ /* (1.10.332: a preview's decor, this screen only) */
    fountain.visible = !halloweenOn && !winterOn; // (the pumpkin or the tree stands on the fountain's spot)
    const dark = phase === 'night'; const lit = dark || phase === 'evening'; const wet = weatherKind === 'rain' && !indoors; const key = `${phase}:${halloweenOn}:${wet}`;
    if (lightKey === key) return; lightKey = key; night = dark;
    const L = dark && halloweenOn ? NIGHT : LIGHTS[phase];
    scene.background.set(L.background); scene.fog.color.set(L.fog);
    hemi.color.set(L.sky); hemi.groundColor.set(L.ground); hemi.intensity = L.hemi;
    sun.color.set(L.sun); sun.intensity = L.sunI;
    island.setSeaPhase?.(phase, sun); // (파도: the sea's own colours by the time of day, the sun's or moon's path on it)
    if (wet) { const grey = new THREE.Color(0x6b7785); scene.background.lerp(grey, 0.45); scene.fog.color.lerp(grey, 0.45); hemi.intensity *= 0.66; sun.intensity *= 0.4; } // A4 날씨: a grey, dim rainy sky
    if (indoors && !openSky) { scene.background.set(0x000000); scene.fog.color.set(0x000000); } // (문제 기록 3회차 18 「밖은 그냥 검은 화면으로」; v1.10.211 the roof: the sky)
    lightBase.sky.copy(hemi.color); lightBase.hemi = hemi.intensity; lightBase.sun = sun.intensity; lightBase.fog.copy(scene.fog.color); lightBase.phase = phase; lightBase.indoor = indoors && !openSky; lightWood = -1; /* (1.10.371 §3: the time of day's light, the wood's tint over it -- woodLight) */
    candle.intensity = halloweenOn ? (dark ? 38 : 12) : 0;
    assets.setNight(dark); for (const b of uplightBeams) b.visible = Boolean(dark); /* (v1.10.224) */ wayDark = Boolean(dark); for (const w of wayLights) w.visible = wayDark; /* (399) */
    // v1.10.38: in October every lamp glows orange; the lamps are lit from the evening on
    for (const m of [...lamps.map((l) => l.material), island.lampBulb]) { m.color.set(halloweenOn ? 0xffc27a : 0xfff3c2); m.emissive.set(halloweenOn ? 0xff8a1f : 0xffe08a); }
    island.lampBulb.emissiveIntensity = lit ? 1.6 : 0.6;
    yard.setNight(dark);
  }
  // A4 날씨 (lib/island-weather.js): the server's kind for everyone -- rain (snow in the winter zone, by where I stand) as
  // falling particles round me (fewer on a lower quality tier), a rainbow arc over the north sea for half an hour after
  let weatherKind = 'clear'; let weatherFx = null;
  // (bugs 9, 사용자 2026-10-19 「실내에서 눈이나 비가 와」) indoors -- the 민원실, the 백화점, and any room to come (달마루섬's
  // cliff fronts, my house): every space but the island, set in one place (setSpace) -- no rain, snow, falling leaves,
  // rainbow or rainy sky in there
  let indoors = false; let openSky = false;
  function setWeather(kind) { if (!['clear', 'rain', 'rainbow'].includes(kind) || kind === weatherKind) return; weatherKind = kind; lightKey = null; halloweenCheckedAt = -Infinity; island.setRain?.(kind === 'rain' ? 1 : 0); /* (땅·길 ④: the ground wet while it rains) */ }
  function prepareWeather() {
    if (weatherFx) return weatherFx;
    const N = 900; const make = (color, size) => { const g = new THREE.BufferGeometry(); const pos = new Float32Array(N * 3); for (let i = 0; i < N; i += 1) { pos[i * 3] = (Math.random() - 0.5) * 44; pos[i * 3 + 1] = Math.random() * 22; pos[i * 3 + 2] = (Math.random() - 0.5) * 44; } g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.75, depthWrite: false, fog: false })); p.frustumCulled = false; p.visible = false; scene.add(p); return p; };
    const bow = { visible: false };
    // rain: short streaks (two points a drop); snow: soft flakes
    const streaks = () => { const g = new THREE.BufferGeometry(); const pos = new Float32Array(N * 6); for (let i = 0; i < N; i += 1) { const x = (Math.random() - 0.5) * 44; const y = Math.random() * 22; const z = (Math.random() - 0.5) * 44; pos.set([x, y, z, x + 0.04, y + 0.7, z], i * 6); } g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc9dcff, transparent: true, opacity: 0.55, depthWrite: false, fog: false })); l.frustumCulled = false; l.visible = false; scene.add(l); return l; };
    weatherFx = { rain: streaks(), snow: make(0xffffff, 0.32), bow, N };
    { const dot = document.createElement('canvas'); dot.width = dot.height = 32; const g = dot.getContext('2d'); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.85)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32);
      const m = weatherFx.snow.material; m.map = new THREE.CanvasTexture(dot); m.size = 0.42; m.opacity = 0.9;
      m.onBeforeCompile = (s) => { /* (1.10.331 총괄 #480 사진: a flake right before the camera was a big blurred blob -- fading out within 0.8~3 m of it, never over 24 px) */
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vNear;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvNear = smoothstep(0.8, 3.0, -mvPosition.z); gl_PointSize = min(gl_PointSize, 24.0);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vNear;').replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.a *= vNear;');
      };
      m.needsUpdate = true; } /* (1.10.329: round soft flakes -- the whole island's snow, not squares) */
    return weatherFx;
  }
  // 1.10.329 크리스마스 눈 (notes christmas-boost M1; IslandCalendar.snowOf): the festival's evenings and nights a light snow over
  // the whole island, the 24th and 25th all day and the island drawn in its winter look -- by the festival's clock (a test's too);
  // xmasSnowSet: a photo's or a test's own ('light' | 'white' | 'none')
  let festSky = null; let xmasSnowSet = null;
  // 1.10.332 관리자 크리스마스 미리 보기 (총괄: 「12-19 전에 미리 보고 들어 보기, 다른 사람 화면은 그대로」): on this screen only -- the
  // winter decor (tree, market, houses' dressing, the music box), the snow, the tree's lighting and the time of day as they will be;
  // nothing sent anywhere. 'decor' | 'evening' (the first evening: snow, the countdown) | 'night' (lit) | 'white' | null
  let xmasPreview = null; let previewTime = null;
  function setXmasPreview(mode) {
    const P = { decor: [null, 'lit', 'day'], evening: ['light', 'count', 'evening'], night: ['light', 'lit', 'night'], white: ['white', 'lit', 'day'], eve: ['white', 'lit', 'night'] }[mode] || null;
    xmasPreview = P ? mode : null; xmasSnowSet = P ? P[0] || 'none' : null; treeLightSet = P ? P[1] : null; previewTime = P ? P[2] : null; sleighSet = mode === 'eve' || null; /* (1.10.333: the 24th's night, the sleigh up) */
    whiteCheckedAt = -Infinity; halloweenCheckedAt = -Infinity; lightKey = null; return xmasPreview;
  }
  const festNow = () => Date.now() + (festSky?.offset || 0);
  const xmasSnow = () => (xmasSnowSet ? (xmasSnowSet === 'none' ? null : xmasSnowSet) : globalThis.IslandCalendar?.snowOf?.(festSky?.fest, festNow()) || null);
  function stepWeather(dt) {
    const fest = xmasSnow();
    if (weatherKind === 'clear' && !weatherFx && !fest) return;
    const fx = prepareWeather(); const p = me.root.position;
    if (indoors) { fx.rain.visible = false; fx.snow.visible = false; document.getElementById('plazaRainbow')?.classList.remove('on'); return; }
    const snowy = Boolean(fest) || (weatherKind === 'rain' && globalThis.IslandTerrain.seasonAt(p.x, p.z, Date.now() + serverOffset) === 'winter');
    fx.rain.visible = weatherKind === 'rain' && !snowy; fx.snow.visible = snowy; fx.bow.visible = false; document.getElementById('plazaRainbow')?.classList.toggle('on', weatherKind === 'rainbow'); // (the camera looks down: the rainbow is a band over the top of the view)
    const pts = fx.rain.visible ? fx.rain : fx.snow.visible ? fx.snow : null; if (!pts) return;
    const count = Math.round(([200, 450, fx.N][quality] ?? fx.N) * (fest === 'light' && weatherKind !== 'rain' ? 0.45 : 1)); const per = snowy ? 1 : 2; pts.geometry.setDrawRange(0, count * per); /* (1.10.329: the evening's snow lighter) */
    pts.position.set(p.x, p.y, p.z); const a = pts.geometry.attributes.position.array; const fall = snowy ? 1.6 : 18; const t = performance.now() / 1000;
    for (let i = 0; i < count * per; i += 1) { a[i * 3 + 1] -= fall * dt; if (snowy) a[i * 3] += Math.sin(t + i) * 0.4 * dt; }
    for (let d = 0; d < count; d += 1) { const k = d * per * 3 + 1; if (a[k] < -1) for (let j = 0; j < per; j += 1) a[k + j * 3] += 22; }
    pts.geometry.attributes.position.needsUpdate = true;
  }
  // A5 관리자: the season arrangement held (a day) or turning (null), and the event decorations by date or by hand -- the
  // decorations no longer bring the night with them (that is the time of day's)
  let decorMode = 'auto';
  function setIslandLook({ seasonHold: day = null, decor = 'auto' } = {}) {
    if (['auto', 'halloween', 'winter', 'off'].includes(decor) && decor !== decorMode) { decorMode = decor; halloweenCheckedAt = -Infinity; }
    const held = Number.isInteger(day) ? day : null; if (held !== seasonHold) { seasonHold = held; if (held !== null && seasonOverride === null) setSeasonDay(held); else seasonCheckedAt = -Infinity; }
  }
  // B 46 겨울 축제: built the first time it is shown -- the tree and its base on the fountain's spot, the props where the
  // pack's layout puts them (plaza ground), the snow on every plaza bench and lamp (in the prop's own frame, its 0.85)
  let winterFx = null; let winterOn = false;
  function setWinter(on) {
    if (on === winterOn) return; winterOn = on;
    if (on && !winterFx) {
      const group = new THREE.Group(); group.position.set(PLAZA_C.x, PH, PLAZA_C.z); scene.add(group); const overlays = []; // (the plaza's middle)
      const put = (file, x, y, z, ry = 0, parent = group, s = 1) => { const root = new THREE.Group(); root.position.set(x, y, z); root.rotation.y = ry; root.scale.setScalar(s); parent.add(root); const stand = new THREE.Group(); root.add(stand); assets.attach(`winter.${file}`, root, stand); return root; };
      put('landmark_winter_base', 0, 0, 0); const tree = put('landmark_winter_tree', 0, 0.12, 0);
      for (const [f, x, y, z, ry] of [['snowman_classic', -8, 0, -6, 0], ['snowman_little', -9.7, 0, -6.5, 0], ['sleigh', 8, 0, 5.5, -0.6], ['candy_cane', -9, 0, 5.8, 0], ['candy_cane', 9, 0, -6, 0], ['snow_pile_round', -9, 0, -7.8, 0], ['snow_pile_long', 9, 0, 7, 0], ['gift_box_red', 8, 0, 4, 0], ['gift_box_green', 9.1, 0, 4.2, 0.3], ['gift_box_blue', 7.4, 0, 5.3, -0.2]]) put(f, x, y, z, ry); // (the pack's garland, wreath and string lights hang on a rail this plaza does not have: left out -- the lamps' own ribbons say it)
      /* (491 확인: fitted to 111's bench_path -- its back at -z, the seat's top 0.5 m, the back's 1.18; the snow's back at its +z, turned round, taller) */
      for (const h of benchHolders) { const o = put('bench_snow', 0, 0.5, 0.085, Math.PI, h, 0.85); o.scale.y = 1.13; overlays.push(o); }
      for (const h of lampHolders) overlays.push(put('lamp_winter', 0, 1.5025 * 0.85, -0.14 * 0.85, 0, h, 0.85));
      /* 1.10.483 광장 크리스마스 (assets 192 xmas-v4, 결정 242 A+): six more pieces off the ways in and the walk round the fountain (r 10.4~16.9: out past it, diagonal); what
         blocks: the gift tower, the big snowman, the two deer, the arch's two posts (the garland hangs between two ring lamps; the snow bank on the west long garden --
         lie on the long gardens). [file, x, y, z, yaw] in the plaza group; circles [x, z, r] in the piece's frame */
      const XMAS_PLAZA = [['garland', 0, 2.7, 11.09, 0, [], 9.18 / 8.04], ['arch', 0, 0, 27, 0, [[-1.8, 0, 0.32], [1.8, 0, 0.32]]], ['gift_tower', -15, 0, 13, 0.6, [[0, 0.1, 1.15]]], ['snowman_big', 13, 0, -15, -0.6, [[0, 0, 0.85]]],
        ['reindeer_lights', 15, 0, 13, -0.8, [[-0.75, 0, 0.6], [0.75, 0, 0.6]]], ['snow_bank', -18, 0.35, 18, 0, []]];
      const xmasSolids = [];
      for (const [fl, x, y, z, ry, circles, sx = 1] of XMAS_PLAZA) {
        const root = new THREE.Group(); root.userData.noPhysics = true; /* (483: its circles block -- 36k triangles made Rapier shapes took the first entry's 땅·충돌 준비 to 40 s on CI) */ root.position.set(x, y, z); root.rotation.y = ry; root.scale.x = sx; /* (the garland's ends a · b on the two north ring lamps, 9.18 m apart) */ group.add(root); const stand = new THREE.Group(); root.add(stand);
        for (const [cx, cz, r] of circles) mesh(new THREE.CylinderGeometry(r, r, 1.6, 12), mat(0xd8262c), cx, 0.8, cz, stand); /* (stand-ins: what blocks, drawn) */
        assets.attach(`xmas.plaza.${fl}`, root, stand);
        const c = Math.cos(ry); const sn = Math.sin(ry); for (const [cx, cz, r] of circles) xmasSolids.push({ x: PLAZA_C.x + x + cx * c + cz * sn, z: PLAZA_C.z + z - cx * sn + cz * c, r });
      }
      winterFx = { group, overlays, tree, xmasSolids }; if (treeOrn.view) setTreeOrnaments(treeOrn.view); /* (483: ornaments waiting for the tree) */
    }
    if (winterFx) { winterFx.group.visible = on; for (const o of winterFx.overlays) o.visible = on; setGridSolids('xmas:plaza', on ? winterFx.xmasSolids : []); /* (483) */ }
    for (const g of [...houseDress]) dressHouse(g); /* (1.10.331 M2: the houses' dressing) */
  }
  // 1.10.483 광장 트리 장식 (결정 242 A+, assets 192): the ornaments players hung, at the tree's places (IslandTree.PLACES, the model's
  // frame -- the High/Low swap keeps them), 1.8x (총괄 192 ①); `orn_color` cloned per ornament; at night a faint glow of their own colour (②)
  const treeOrn = { group: null, key: '', glows: [], view: null };
  function setTreeOrnaments(view) {
    treeOrn.view = view || null; const key = JSON.stringify(view?.slots || {}); if (key === treeOrn.key && (treeOrn.group || !winterFx?.tree)) return;
    if (!winterFx?.tree) return; treeOrn.key = key; const TR = globalThis.IslandTree; if (!TR) return;
    if (treeOrn.group) { for (const r of treeOrn.group.children) assets.detach(r); treeOrn.group.parent?.remove(treeOrn.group); for (const r of treeOrn.group.children) disposeOwn(r.children[0]); for (const m of treeOrn.glows) m.dispose(); } treeOrn.glows = []; /* (#637 네온: the models' shared buffers let go, not disposed -- only the stand-ins and my cloned colours) */
    const g = new THREE.Group(); g.userData.noPhysics = true; /* (hung on the tree: not walls) */ winterFx.tree.add(g); treeOrn.group = g;
    for (const [n, o] of Object.entries(view?.slots || {})) {
      const p = TR.placeOf(Number(n)); if (p.length < 7) continue; const hex = o.color || (o.kind === 'star_small' ? '#e6b13c' : '#d8262c');
      const root = new THREE.Group(); root.position.set(p[0], p[1], p[2]); root.quaternion.set(p[3], p[4], p[5], p[6]); root.scale.setScalar(TR.SCALE); root.userData.treeOrn = { n: Number(n), name: o.name, kind: o.kind }; g.add(root);
      const stand = new THREE.Group(); root.add(stand); mesh(new THREE.SphereGeometry(0.09, 10, 8), mat(new THREE.Color(hex).getHex()), 0, -0.1, 0, stand);
      assets.attach(`xmas.orn.${o.kind}`, root, stand, (entry) => { if (!entry) return; root.traverse((m) => { if (!m.isMesh) return; const mm = [].concat(m.material)[0];
        if (mm?.name === 'orn_color' && o.color) { m.material = mm.clone(); m.material.color.set(o.color); m.material.emissive?.set(o.color); m.material.userData.nightGlow = o.kind === 'bulb' ? 0.9 : 0.22; treeOrn.glows.push(m.material); }
        else if (mm?.name === 'orn_color') { m.material = mm.clone(); m.material.emissive?.copy(m.material.color); m.material.userData.nightGlow = 0.22; treeOrn.glows.push(m.material); }
        else if (mm?.name === 'glow') { m.material = mm.clone(); m.material.emissive?.set(0xffe08a); m.material.userData.nightGlow = 1.2; treeOrn.glows.push(m.material); } }); });
    }
  }
  // 1.10.338 대청마당 눈 덮개 (사용자 131A): on the 화이트 크리스마스 days (24·25, or the preview) a thin snow over the paving -- one sheet,
  // its cover a picture made here: thinner on the walk round the fountain and the four ways in (trodden), none over the fountain's
  // water, the channels and the gardens -- and snow on the plaza tree's upward faces (its benches and lamps have theirs all December)
  let plazaSnow = null; const treeSnow = { value: 0 };
  function setPlazaSnow(on) {
    const T = globalThis.IslandTerrain; const P = T.dalmaru?.PLAZA; if (!P) return;
    if (on && !plazaSnow) {
      const W = P.hw * 2; const D = P.d1 - P.d0; const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * D) / W); const g = c.getContext('2d'); const k = c.width / W;
      const px = (x) => (x - (P.x - P.hw)) * k; const pz = (z) => (z - P.d0) * k; /* (the plane's +v is the world's -z: drawn flipped below) */
      g.fillStyle = '#a3a3a3'; g.fillRect(0, 0, c.width, c.height); /* (thin: the stones show through) */ let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 900; i += 1) { g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.3})`; g.beginPath(); g.arc(rnd() * c.width, rnd() * c.height, (0.4 + rnd() * 1.6) * k, 0, Math.PI * 2); g.fill(); } /* (drifts) */
      const C = T.PLAZA_C || { x: 0, z: -84 }; const trod = 'rgba(0,0,0,0.6)'; g.filter = `blur(${(0.9 * k).toFixed(1)}px)`; /* (soft edges to the trodden ways) */
      g.strokeStyle = trod; g.lineWidth = 6.5 * k; g.beginPath(); g.arc(px(C.x), pz(C.z), 13.6 * k, 0, Math.PI * 2); g.stroke(); /* (the walk round the fountain, between the disc and the outer band) */
      g.fillStyle = trod; g.fillRect(px(C.x - 2.6), 0, 5.2 * k, c.height); g.fillRect(0, pz(C.z - 2.6), c.width, 5.2 * k); /* (the ways in: north-south, east-west) */
      for (let i = 0; i < 500; i += 1) { const a = rnd() * Math.PI * 2; const r = 10 + rnd() * 7.5; g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(px(C.x + Math.cos(a) * r), pz(C.z + Math.sin(a) * r), 0.12 * k, 0.2 * k, a, 0, Math.PI * 2); g.fill(); } /* (footprints) */
      g.filter = 'none'; g.fillStyle = '#000'; g.beginPath(); g.arc(px(C.x), pz(C.z), 3.7 * k, 0, Math.PI * 2); g.fill(); /* (the fountain's basin, the tree's foot) */
      const V = T.paving?.() || { channels: [], gardens: [] };
      for (const ch of V.channels) { g.save(); g.translate(px(ch.x), pz(ch.z)); g.rotate(-(ch.yaw || 0)); const w = ch.end ? 2 : 4; const d = ch.end ? 2 : 1.3; g.fillRect((-w / 2) * k, (-d / 2) * k, w * k, d * k); g.restore(); }
      for (const gd of V.gardens) { if (gd.kind === 'round') { g.beginPath(); g.arc(px(gd.x), pz(gd.z), 3.1 * k, 0, Math.PI * 2); g.fill(); } else g.fillRect(px(gd.x - 5.1), pz(gd.z - 1.9), 10.2 * k, 3.8 * k); }
      const tex = new THREE.CanvasTexture(c); textures.push(tex); tex.flipY = false;
      const m = new THREE.MeshLambertMaterial({ color: 0xf4f7fb, transparent: true, alphaMap: tex, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); const sheet = new THREE.Mesh(new THREE.PlaneGeometry(W, D), snowMat(m));
      sheet.rotation.x = -Math.PI / 2; sheet.scale.y = -1; /* (faces up; the mirror puts its v along +z as the picture's rows) */ sheet.position.set(P.x, P.h + 0.1, (P.d0 + P.d1) / 2); sheet.receiveShadow = true; sheet.renderOrder = 1; scene.add(sheet);
      plazaSnow = { sheet };
    }
    if (plazaSnow) plazaSnow.sheet.visible = Boolean(on); treeSnow.value = on ? 1 : 0;
    if (on && winterFx?.tree) { winterFx.tree.traverse((o) => { if (!o.isMesh) return; for (const mm of [].concat(o.material || [])) { if (!mm || mm.name === 'glow' || mm.userData.snowTop) continue; mm.userData.snowTop = true; const prev = mm.onBeforeCompile; mm.onBeforeCompile = (sh, r) => { prev?.call(mm, sh, r); sh.uniforms.uTreeSnow = treeSnow; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvUp = normalize(mat3(modelMatrix) * objectNormal).y;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTreeSnow; varying float vUp;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.97, 1.0), uTreeSnow * smoothstep(0.45, 0.85, vUp) * 0.85);'); }; mm.customProgramCacheKey = () => `${mm.uuid}-treesnow`; mm.needsUpdate = true; } }); } /* (its upward faces, the bulbs (glow) left lit) */
  }
  // 1.10.329 트리 점등식 (notes christmas-boost M5; IslandCalendar.lightingOf): the plaza tree's bulbs (its `glow` material) dark
  // until the festival's first evening at 18:00 -- the last hour a countdown on a board where the year's last night has its own
  // (PLACES.board: not up then) -- then lit with a flash, twinkling at night; tests and photos set it (treeLightSet)
  let treeLight = null; let treeLightSet = null; let treeGlow = null; let lightBoard = null; let treeFlash = 0;
  function stepTreeLights() {
    const Cal = globalThis.IslandCalendar; const today = Cal?.dayOf?.(festNow()) || ''; const year = String(Number(today.slice(0, 4)) - (['01', '02'].includes(today.slice(5, 7)) ? 1 : 0)); const fest = Cal?.FESTIVALS?.find((f) => f.lighting && f.start.startsWith(year)) || null; /* (478: this winter's -- 1~2월 the December before's, 네온 #633) */
    const L = treeLightSet ? { state: treeLightSet, left: treeLightSet === 'count' ? 15 * 60000 : 0 } : Cal?.lightingOf?.(fest, festNow()) || null;
    if (treeLight?.state && treeLight.state !== 'lit' && L?.state === 'lit') treeFlash = 2.5; /* (the moment: a flash, then the twinkle) */
    treeLight = winterOn ? L : null; treeGlow = null; /* (found again: the High model in after the Low) */
  }
  function stepTreeGlow(dt) {
    setLightBoard(treeLight?.state === 'count' ? (treeLight.at ? treeLight.at - festNow() : treeLight.left) : null);
    if (!winterFx?.tree || !treeLight) return;
    if (!treeGlow?.length) { treeGlow = []; winterFx.tree.traverse((o) => { for (const m of [].concat(o.material || [])) if (m?.name === 'glow' && !treeGlow.includes(m)) treeGlow.push(m); }); if (!treeGlow.length) return; }
    treeFlash = Math.max(0, treeFlash - dt); const t = performance.now() / 1000;
    const k = treeLight.state !== 'lit' ? 0 : treeFlash > 0 ? 1 + 2 * treeFlash : night && !lessMotion?.matches ? 0.75 + 0.35 * Math.sin(t * 2.3) + 0.15 * Math.sin(t * 5.1) : 1;
    for (const m of treeGlow) m.emissiveIntensity = k;
  }
  // 1.10.333 M6 산타 썰매 (assets 127, IslandCalendar.sleighOf): on the 24th from 21:00 the sleigh round the island in the sky --
  // 105 m out, 40 m up (drawn 1.8x), a lap every two minutes on the festival's clock (every screen the same); its `Fly`, and `Wave` -- 산타's
  // hand -- while it passes over me; a preview (sleighSet) for the 관리실's and the tests' look
  let sleigh = null; let sleighSet = null; const SLEIGH_R = 105; const SLEIGH_Y = 40; /* (over the coast's inside, clear of the highest ground's 23.5 m) */
  function stepSleigh(dt) {
    const year = globalThis.IslandCalendar?.dayOf?.(festNow()).slice(0, 4); const fest = globalThis.IslandCalendar?.FESTIVALS?.find((f) => f.sleigh && f.start.startsWith(year)) || globalThis.IslandCalendar?.FESTIVALS?.find((f) => f.sleigh) || null; /* (478: this year's; the preview's any) */
    const S = sleighSet ? { k: (performance.now() / fest?.sleigh.lapMs || 0) % 1 } : globalThis.IslandCalendar?.sleighOf?.(fest, festNow()) || null;
    const on = Boolean(S) && mySpace === 'island' && !indoors;
    if (!on) { if (sleigh) sleigh.root.visible = false; return; }
    if (!sleigh) {
      const c = { root: new THREE.Group(), mixer: null, actions: {}, want: 'Fly', now: null, gone: false,
        play(name) { c.want = name; if (!c.mixer || c.now === name) return; const next = c.actions[name] || c.actions.Fly; if (!next) return; next.reset().fadeIn(0.3).play(); c.actions[c.now]?.fadeOut(0.3); c.now = name; } };
      scene.add(c.root); assets.creature(['xmas.santa_sleigh'], c); sleigh = c;
    }
    const a = S.k * TAU; const x = Math.sin(a) * SLEIGH_R; const z = -Math.cos(a) * SLEIGH_R; sleigh.root.visible = true;
    sleigh.root.position.set(x, SLEIGH_Y + Math.sin(a * 3) * 2, z); sleigh.root.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)); /* (its -Z along the way round) */
    const m = me.root.position; sleigh.play(Math.hypot(m.x - x, m.z - z) < 45 ? 'Wave' : 'Fly'); sleigh.mixer?.update(dt);
  }
  function setLightBoard(left) {
    const P = globalThis.IslandCalendar?.PLACES;
    if (left == null || !P?.board) { if (lightBoard) { lightBoard.root.visible = false; lightBoard.ring.r = 0; } return; }
    if (!lightBoard) {
      const root = new THREE.Group(); root.position.set(P.board.x, heightAt(P.board.x, P.board.z), P.board.z); root.rotation.y = P.board.yaw; scene.add(root);
      const fb = new THREE.Group(); mesh(new THREE.BoxGeometry(2.1, 2.55, 0.4), mat(0x24305e), 0, 1.275, 0, fb); root.add(fb); assets.attach('newyear.countdown_board', root, fb);
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 340; const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.9), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, ...SIGN_PUSH })); face.position.set(0, 1.6, -0.082); face.rotation.y = Math.PI; root.add(face); /* (the X2 board's FACE) */
      const ring = { x: P.board.x, z: P.board.z, r: 0 }; solids.push(ring); lightBoard = { root, canvas, tex, ring, text: null };
    }
    lightBoard.root.visible = true; lightBoard.ring.r = 1.2;
    const s = Math.max(0, Math.ceil(left / 1000)); const text = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; if (text === lightBoard.text) return; lightBoard.text = text;
    const g = lightBoard.canvas.getContext('2d'); const W = 640; const H = 340; g.fillStyle = '#16213e'; g.fillRect(0, 0, W, H); g.strokeStyle = '#d9b45a'; g.lineWidth = 10; g.strokeRect(10, 10, W - 20, H - 20);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f6e3b0'; g.font = '900 150px Pretendard, "Malgun Gothic", system-ui, sans-serif'; g.fillText(text, W / 2, H * 0.43, W - 60);
    g.font = '800 46px Pretendard, "Malgun Gothic", system-ui, sans-serif'; g.fillStyle = '#d9b45a'; g.fillText('🎄 트리 점등까지', W / 2, H * 0.82, W - 60); lightBoard.tex.needsUpdate = true;
  }
  // 1.10.325 크리스마스 마켓 (notes christmas-boost-20261115 P1, plaza-relayout 54A, assets 124; IslandCalendar.PLACES.market): with the
  // winter decor, three stalls east of the contest tent facing the fountain -- the name on each FACE, their counters solid
  // (124 solids), SPACE at the `buy` spot buys its snack (app.js) -- and the snack in a hand (mine or anyone's) while it lasts
  var marketFx = null; /* (var: setWinter may run before this line -- setIsland's first call) */
  function setMarket(on) {
    const M = globalThis.IslandCalendar?.PLACES?.market; if (!M) return;
    const MARKET_CIRCLES = [[-0.65, -0.27, 0.43], [0, -0.27, 0.43], [0.65, -0.27, 0.43], [-1.05, 0.52, 0.09], [1.05, 0.52, 0.09]]; /* (124 solids: the counter, the back posts) */
    if (on && !marketFx) {
      const group = new THREE.Group(); scene.add(group); const added = [];
      for (const m of M) {
        const h = new THREE.Group(); h.position.set(m.x, heightAt(m.x, m.z), m.z); h.rotation.y = m.yaw; group.add(h);
        const f = new THREE.Group(); mesh(new THREE.BoxGeometry(2.26, 0.9, 0.9), mat(0x9a6b45), 0, 0.45, -0.26, f); h.add(f); assets.attach(`xmas.market.${m.id}`, h, f);
        const c = document.createElement('canvas'); c.width = 352; c.height = 80; const g = c.getContext('2d'); g.fillStyle = '#f4ead2'; g.fillRect(0, 0, 352, 80); g.fillStyle = '#7a2a22'; g.font = 'bold 54px Pretendard, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m.name, 176, 44);
        const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; textures.push(tex);
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.15), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, ...SIGN_PUSH })); plate.position.set(0, 2.46, -0.693); plate.rotation.y = Math.PI; h.add(plate); /* (124 FACE: (0, 2.46), 0.66 x 0.15, its front z -0.691) */
        const co = Math.cos(m.yaw); const si = Math.sin(m.yaw); for (const [cx, cz, r] of MARKET_CIRCLES) added.push({ x: m.x + cx * co + cz * si, z: m.z - cx * si + cz * co, r, market: true });
      }
      marketFx = { group, solids: added };
    }
    if (!marketFx) return;
    marketFx.group.visible = on;
    for (const s of marketFx.solids) { const i = solids.indexOf(s); if (on && i < 0) solids.push(s); else if (!on && i >= 0) solids.splice(i, 1); }
    for (const m of M) { const key = `market:${m.id}`; if (on) doors[key] = { x: m.x - Math.sin(m.yaw) * 1.13, z: m.z - Math.cos(m.yaw) * 1.13, name: `${m.name} 사기 · ${m.price}P`, ...(m === M[1] ? { mapName: '크리스마스 마켓' } : {}) }; else delete doors[key]; }
  }
  const SNACK_HOLD = { key: 'xmasSnack', bone: 'Hand.R', at: [0.012, -0.045, -0.108], rot: [-0.30, 0, 0] }; /* (assets 124 hold.json) */
  function snackLook(c, id) { assets.letGo(c, 'xmasSnack'); if (id) assets.hold(c, `xmas.snack.${id}`, 0, SNACK_HOLD); }
  let mySnack = null;
  function setMySnack(id) { const next = id || null; if (next === mySnack) return; mySnack = next; snackLook(me, next); }
  // B 45 꽃·나무 심기: each plant at its spot as its stage's model (a flower's colour from the bud on), the fertilizer's mark
  // by it; a stage that changed swaps the model in place (the server's list, refreshed by the page)
  const plants = new Map(); // id -> { root, key, data }
  const plantModel = (p) => (p.kind === 'tree' ? `plant.tree_stage${p.stage}` : p.stage < 2 ? `plant.flower_stage${p.stage}` : `plant.flower_stage${p.stage}_${p.color}`);
  function setPlants(list) {
    const seen = new Set();
    for (const p of Array.isArray(list) ? list : []) {
      seen.add(p.id); const key = `${plantModel(p)}:${p.fertilized}`; const had = plants.get(p.id); if (had?.key === key) { had.data = p; continue; }
      if (had) scene.remove(had.root);
      const root = new THREE.Group(); root.position.set(p.x, heightAt(p.x, p.z), p.z); root.rotation.y = (p.x * 7.3 + p.z * 3.1) % (Math.PI * 2); scene.add(root);
      const stand = new THREE.Group(); const h = p.kind === 'tree' ? [0.4, 1, 2, 4.9][p.stage] : [0.04, 0.17, 0.32, 0.39][p.stage];
      mesh(new THREE.CylinderGeometry(p.kind === 'tree' ? 0.12 * (p.stage + 1) : 0.15, 0.18, h, 8), mat(p.kind === 'tree' ? 0x4f8a3c : ({ red: 0xe04848, yellow: 0xf2c94c, white: 0xf5f5f0, pink: 0xf48fb1, purple: 0x9b6bd6 })[p.color] || 0x6aa84f), 0, h / 2, 0, stand);
      root.add(stand); assets.attach(plantModel(p), root, stand);
      if (p.fertilized) { const mark = new THREE.Group(); mark.position.y = p.kind === 'flower' ? 0.037 : 0; root.add(mark); assets.attach('plant.fertilized_mark', mark, new THREE.Group()); }
      plants.set(p.id, { root, key, data: p });
    }
    for (const [id, had] of plants) if (!seen.has(id)) { scene.remove(had.root); plants.delete(id); }
  }
  const nearestPlant = (r = 2) => { const p = me.root.position; let best = null; let bd = r; for (const { data } of plants.values()) { const d = Math.hypot(data.x - p.x, data.z - p.z); if (d < bd) { bd = d; best = data; } } return best; };
  function setTimeMode(mode) { if (['auto', 'morning', 'day', 'evening', 'night'].includes(mode)) { timeMode = mode; halloweenCheckedAt = -Infinity; } }
  const PROPS = globalThis.IslandTerrain.plazaProps(); // v1.10.16: placed in island-terrain.js, shared with the islanders' routes
  // v1.10.17: each plaza prop is a gameplay holder (place, facing; its circle is the shared plazaProps one) with its
  // procedural look in a `visual` group, which a registered model (prop.bench / prop.lamp / prop.planter) replaces
  const benchHolders = []; const lampHolders = []; // (B 46: the winter overlays sit on these)
  const propHolder = (x, z, ry = 0) => { const holder = new THREE.Group(); holder.position.set(x, PH, z); holder.rotation.y = ry; scene.add(holder); return holder; };
  // v1.10.316 렉 줄이기 2차 ④: the plaza's benches, lamps and planters (and 물가 거리's rails, lamps, benches) were a model
  // each -- now one instanced batch per 40 m square and kind, as the island's trees. `look` is the stand-in, built once:
  // each of its meshes one instanced mesh of every copy (shown only without a model). Their seats, circles and the
  // winter overlays' holders stay apart, as before.
  // (1.10.353 gpu-weak-audit §9 ⓐ: the stand-ins' shared colours (mat()) are drawn by plain meshes too -- a batch draws a twin of
  // its material, one a material, else its program is picked again at each switch, twice a frame; as asset-loader's instTwinOf)
  const batchTwins = new Map();
  const batchTwin = (m) => { if (!m || Array.isArray(m)) return m; let t = batchTwins.get(m); if (!t) { t = m.clone(); t.onBeforeCompile = m.onBeforeCompile; batchTwins.set(m, t); } return t; };
  function propBatch(id, spots, look, shadow = true, size = 40) {
    if (!spots.length) return [];
    look.updateMatrixWorld(true); const parts = []; look.traverse((o) => { if (o.isMesh) parts.push(o); });
    const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const up = new THREE.Vector3(0, 1, 0); const one = new THREE.Vector3(1, 1, 1);
    const squares = new Map();
    for (const s of spots) { const k = `${Math.floor(s.x / size)},${Math.floor(s.z / size)}`; if (!squares.has(k)) squares.set(k, []); squares.get(k).push(m.compose(new THREE.Vector3(s.x, s.y, s.z), s.pitch ? q.setFromEuler(new THREE.Euler(s.pitch, s.yaw || 0, 0, 'YXZ')) : q.setFromAxisAngle(up, s.yaw || 0), one).clone()); } /* (1.10.342 `pitch`: the quarry's rail pieces tilted as the ground runs) */
    const cells = [...squares.values()].map((matrices) => {
      const procedural = parts.map((o) => { const im = new THREE.InstancedMesh(o.geometry.clone().applyMatrix4(o.matrixWorld), batchTwin(o.material), matrices.length); matrices.forEach((mm, i) => im.setMatrixAt(i, mm)); im.castShadow = o.castShadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); return im; });
      const x = matrices.reduce((n, mm) => n + mm.elements[12], 0) / matrices.length; const z = matrices.reduce((n, mm) => n + mm.elements[14], 0) / matrices.length;
      return { x, z, parent: scene, procedural, matrices, colors: null, shadow };
    });
    assets.batch(id, cells); return cells;
  }
  const benchSpots = []; const lampSpots = []; const bedSpots = [];
  for (const b of PROPS.benches) { // benches facing the fountain, clear of the channels
    const yaw = b.yaw ?? Math.atan2(PLAZA_C.x - b.x, PLAZA_C.z - b.z); // (문제 기록 ①: its own facing, the one its seat has -- not the old island's middle)
    solids.push({ ...b, batch: true }); benchHolders.push(propHolder(b.x, b.z, yaw)); benchSpots.push({ x: b.x, y: PH, z: b.z, yaw });
  }
  { const look = new THREE.Group();
    mesh(new THREE.BoxGeometry(1.7, 0.12, 0.55), mat(0xc58b5a), 0, 0.5, 0, look);
    mesh(new THREE.BoxGeometry(1.7, 0.45, 0.1), mat(0xc58b5a), 0, 0.8, -0.25, look);
    for (const x of [-0.7, 0.7]) mesh(new THREE.BoxGeometry(0.1, 0.5, 0.5), mat(0x6b5a4a), x, 0.25, 0, look);
    propBatch('prop.bench', benchSpots, look); }
  const lamps = [];
  for (const lamp of PROPS.lamps) { solids.push({ ...lamp, batch: true }); lampHolders.push(propHolder(lamp.x, lamp.z)); lampSpots.push({ x: lamp.x, y: PH, z: lamp.z, yaw: 0 }); }
  { const look = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.6, 10), mat(0x4d6b5c), 0, 1.3, 0, look);
    const bulb = mesh(new THREE.SphereGeometry(0.26, 16, 12), mat(0xfff3c2, { emissive: 0xffe08a, emissiveIntensity: 0.6 }), 0, 2.75, 0, look);
    for (const cell of propBatch('prop.lamp', lampSpots, look)) lamps.push(cell.procedural[look.children.indexOf(bulb)]); } // (the stand-in bulbs: lit at night, orange in October)
  /* (1.10.423 다듬기 164 「밤 빛」: a soft pool of light on the ground under each lamp at night -- as the 관공서 yard's, one batch for all) */
  const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#ffffff'); r.addColorStop(0.45, '#8a8a8a'); r.addColorStop(1, '#000000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })(); /* (soft: bright under the lamp, gone at its edge; 64 px, one for the scene's life) */
  /* (1.10.438 C2 ② 문제 기록 c057bfa1 「가로등이 길가가 아니라 잔디 안쪽이라 길 위에 빛이 없음」: the walks' and the taxi road's lamps (island nature
     lampSpots: 4.45 m from a road's middle, just off its walk) and 물가 거리's too -- a pool of 2.8 m reaches over the walk to the near lane) */
  const poolAt = [...PROPS.lamps, ...(globalThis.IslandTerrain.nature?.().lampSpots || []), ...(globalThis.IslandTerrain.WATERFRONT?.lamps || [])];
  const lampPools = new THREE.InstancedMesh(new THREE.CircleGeometry(2.8, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd9a0, map: poolTex, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), Math.max(1, poolAt.length));
  poolAt.forEach((l, i) => lampPools.setMatrixAt(i, new THREE.Matrix4().makeTranslation(l.x, heightAt(l.x, l.z) + 0.06, l.z))); lampPools.count = poolAt.length;
  lampPools.computeBoundingSphere(); lampPools.visible = false; lampPools.renderOrder = 1; lampPools.castShadow = false; lampPools.receiveShadow = false; scene.add(lampPools);
  const flowerColors = [0xff9ec7, 0xffe27a, 0xffffff, 0xc4a5ff, 0xff8f8f];
  for (const bed of PROPS.beds) { // beds along the plaza rim, between the walks and channels
    solids.push({ ...bed, batch: true }); bedSpots.push({ x: bed.x, y: PH, z: bed.z, yaw: Math.atan2(PLAZA_C.x - bed.x, PLAZA_C.z - bed.z) }); // v1.10.20: facing the fountain (a planter model lies along the rim)
  }
  { const look = new THREE.Group();
    mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.3, 20), mat(0xb98b62), 0, 0.15, 0, look);
    mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 20), mat(0x6b4f3a), 0, 0.31, 0, look);
    for (let k = 0; k < 9; k += 1) {
      const fa = k * 2.4; const fr = 0.2 + (k % 3) * 0.22;
      const f = mesh(new THREE.SphereGeometry(0.12, 8, 6), mat(flowerColors[k % flowerColors.length]), Math.cos(fa) * fr, 0.45, Math.sin(fa) * fr, look); /* (316 ④: the stand-in's flowers one pattern for all beds) */
      f.castShadow = false;
    }
    propBatch('prop.planter', bedSpots, look); }
  for (const st of STATUE_SPOTS) { // 기부 동상 자리: an empty round plinth with a laurel ring (the statues come later)
    mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.5, 24), mat(0xe9e2d4), st.x, PH + 0.25, st.z);
    mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.9, 20), mat(0xf4efe6), st.x, PH + 0.95, st.z);
    const ring = mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 26), mat(0x8fbf6a), st.x, PH + 1.41, st.z); ring.rotation.x = Math.PI / 2;
    solids.push({ x: st.x, z: st.z, r: 1.3 });
  }
  // A-7: the contest winner's plinth, the same as the donation ones -- there (and in the way) only while a winner stands on it
  const contestPlinth = new THREE.Group(); scene.add(contestPlinth); contestPlinth.visible = false;
  { const cs = globalThis.IslandTerrain.CONTEST_STATUE;
    mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.5, 24), mat(0xe9e2d4), cs.x, PH + 0.25, cs.z, contestPlinth);
    mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.9, 20), mat(0xf4efe6), cs.x, PH + 0.95, cs.z, contestPlinth);
    const ring = mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 26), mat(0xd9a520), cs.x, PH + 1.41, cs.z, contestPlinth); ring.rotation.x = Math.PI / 2;
    solids.push({ x: cs.x, z: cs.z, r: 1.3, off: () => !contestPlinth.visible }); }
  // (v1.10.238 총괄 검토 1) the game contest's winner's plinth before the 게임관, the same, there only while a winner stands
  const soloPlinth = new THREE.Group(); scene.add(soloPlinth); soloPlinth.visible = false;
  { const cs = globalThis.IslandTerrain.SOLO_STATUE; const y = heightAt(cs.x, cs.z);
    mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.5, 24), mat(0xe9e2d4), cs.x, y + 0.25, cs.z, soloPlinth);
    mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.9, 20), mat(0xf4efe6), cs.x, y + 0.95, cs.z, soloPlinth);
    const ring = mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 26), mat(0xd9a520), cs.x, y + 1.41, cs.z, soloPlinth); ring.rotation.x = Math.PI / 2;
    solids.push({ x: cs.x, z: cs.z, r: 1.3, off: () => !soloPlinth.visible }); }
  // A-7: the winter festival's things on the plaza are walked round while they are out
  for (const [x, z, r] of [[-8, -6, 0.6], [-9.7, -6.5, 0.4], [8, 5.5, 1.1], [-9, 5.8, 0.2], [9, -6, 0.2], [-9, -7.8, 0.7], [9, 7, 0.9], [8, 4, 0.35], [9.1, 4.2, 0.35], [7.4, 5.3, 0.35]]) solids.push({ x: PLAZA_C.x + x, z: PLAZA_C.z + z, r, off: () => !winterOn });

  // (간판 ④, 검토 「파사드 유리를 반투명으로」) the 백화점 facade's glass see-through -- the model is one vertex-coloured mesh, so
  // the glass is told by place and colour: in the glass band (facility frame |x| < 13.4, y 0.6-8.1) the bluish panes
  // (about 0.37, 0.45, 0.49 with the baked shade, z 0.82-0.85) get alpha 0.18, and the model's own wall just behind them
  // (z 0.63-0.65) lit warm like a shop inside (brighter at night, shopGlow) and left out where a shop window stands
  // (STORE_WINDOWS, 2.7 m wide and high), so the window and the warm wall behind it show -- those solid, drawn before the
  // glass. The rest as it was (night glow kept); a copy of the material per mesh (its frame a uniform), drawn with the
  // see-through things. Only the facade (a vertex-coloured mesh 25 m and more across), not what stands by it
  const STORE_WINDOWS = [-12, -7.5, 7.5, 12]; const shopGlow = { value: 0.55 };
  const GLASS_BAND = 'abs(vFacade.x) < 13.4 && vFacade.y > 0.6 && vFacade.y < 8.1';
  const BACKING = `${GLASS_BAND} && vFacade.z > 0.55 && vFacade.z < 0.74`;
  const IN_WINDOW = `(vFacade.y < 2.75 && (${STORE_WINDOWS.map((x) => `abs(vFacade.x - (${x.toFixed(1)})) < 1.35`).join(' || ')}))`;
  function seeThroughGlass(root) {
    root.updateMatrixWorld(true); const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.color || o.material.userData.facadeGlass) return; /* (398 결정 55: its own mark -- a building's material is a see-through copy (userData.seeThrough) now, the glass made over it) */
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; const sx = new THREE.Vector3(); o.getWorldScale(sx); if ((b.max.x - b.min.x) * sx.x < 25) return;
      const m = o.material.clone(); const prev = o.material.onBeforeCompile; const pk = o.material.customProgramCacheKey?.bind(o.material); m.transparent = true; m.userData.facadeGlass = true; m.userData.seeThrough = true;
      const frame = { value: new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld) };
      m.onBeforeCompile = (shader, renderer) => {
        prev?.call(m, shader, renderer); shader.uniforms.uFacade = frame; shader.uniforms.uShopGlow = shopGlow;
        shader.vertexShader = `uniform mat4 uFacade;\nvarying vec3 vFacade;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacade = (uFacade * vec4(transformed, 1.0)).xyz;')}`;
        shader.fragmentShader = `uniform float uShopGlow;\nvarying vec3 vFacade;\n${shader.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>\nif (${BACKING} && ${IN_WINDOW}) discard;\n#ifdef USE_COLOR\nif (${GLASS_BAND} && vFacade.z >= 0.74 && vColor.b > vColor.r * 1.15) diffuseColor.a *= 0.18;\n#endif`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nif (${BACKING}) totalEmissiveRadiance += vec3(0.48, 0.33, 0.15) * uShopGlow;`)}`;
      };
      m.customProgramCacheKey = () => `facade-glass-${o.uuid}|${pk ? pk() : ''}`; o.material = m;
    });
  }
  // 간판 (gamecenter-notes docs/signboards-design-20261025.md, 사용자 「띄워 놓은 이름을 앞에 간판을 다는 방식으로」, assets 69):
  // a name is written on a board standing before the place -- read from the front only, nothing floating over a building.
  // FACE: each sign model's text spot in its own frame (front -Z): [x, y, width, height, z]
  const textures = []; const signboards = [];
  // (I8-4, 문제 기록 8회차 4) boards on buildings only: these small places go without one -- their own shape says it
  const SIGNLESS_KINDS = new Set(['board', 'donation', 'mapboard', 'gazebo', 'npc', 'stall', 'desk']); // (검토: the 노점 and the 작명소's desk aren't buildings either -- their look and 「SPACE · …」 tell them)
  const SIGN_FACE = { stand: [0, 1.45, 2.24, 0.7, -0.05], post: [0.05, 1.6, 1.08, 0.44, -0.035], wall: [0, 0, 2.36, 0.52, -0.09], station: [0, 2.2, 2.56, 0.5, -0.045], plaque: [0, 0.72, 0.6, 0.27, -0.045] };
  function signboard(kind, text, parent, x, y, z, yaw, look = null) { // (look: { scale, colors } -- v1.10.231 the gate's plaque)
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; if (look?.scale) g.scale.setScalar(look.scale); parent.add(g);
    const [fx, fy, fw, fh, fz] = SIGN_FACE[kind]; const v = new THREE.Group(); g.add(v); // (the stand-in until the model comes)
    mesh(new THREE.BoxGeometry(fw + 0.12, fh + 0.12, 0.08), mat(0x9c7a52), fx, fy, 0, v); if (kind !== 'wall') mesh(new THREE.BoxGeometry(0.1, fy, 0.1), mat(0x7a5a3a), fx, fy / 2, 0.06, v);
    assets.attach(`sign.${kind}`, g, v);
    const face = boardText(text, fw, fh, fy, fz - 0.002, look?.colors || (kind === 'station' ? ['#fbfaf6', '#2f3a44'] : ['#f4ead6', '#4a3828'])); face.position.x = fx; g.add(face);
    if (look?.glow) { face.material.emissive.set(0xffffff); face.material.emissiveMap = face.material.map; face.material.emissiveIntensity = look.glow; } /* (the gate's: lit a little, light in the shade too) */
    g.userData.signboard = text; g.userData.signKind = kind; signboards.push(g); return g;
  }
  // (문제 기록 1104 A 「통과할 수 없는 물건들은 통과할 수 없어야」) a board standing on the island (its group at the world's
  // origin) is walked round: a 'stand' along its width, a 'plaque' its post; `off` while it is not there
  function blockSign(g, off = null) {
    const k = g.userData.signKind; const { x, z } = g.position; const yaw = g.rotation.y;
    for (const d of k === 'stand' ? [-1.1, 0, 1.1] : [0]) solids.push({ x: x + Math.cos(yaw) * d, z: z - Math.sin(yaw) * d, r: k === 'stand' ? 0.35 : 0.25, ...(off ? { off } : {}) });
    return g;
  }

  // v1.10.2 미니맵: a small round map in the top-right corner of the island view (redrawn about 8 times a second).
  const minimap = document.createElement('canvas'); minimap.className = 'islandMinimap'; minimap.width = 176; minimap.height = 176;
  minimap.setAttribute('role', 'button'); minimap.setAttribute('aria-label', '미니맵 · 누르면 전체 지도'); minimap.tabIndex = -1;
  host.append(minimap);
  /* (1.10.370: a tap or a click on it opens the 전체 지도 (app.js) -- not a camera drag or a walk under it) */
  for (const type of ['pointerdown', 'pointerup', 'touchstart', 'mousedown']) minimap.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  minimap.addEventListener('click', (e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('gc:minimap')); });
  let minimapAt = 0; let minimapTurn = 0; let minimapShown = 0; let mapMarkers = []; let festMarks = []; // (X2: the snow field) // markers: the events near me (v1.10.11)
  function refreshMinimap(now) {
    if (now - minimapAt < 120) return;
    minimapAt = now;
    const places = Object.entries(doors).filter(([id, d]) => !id.startsWith('room:') && !id.startsWith('trophy:') && !id.startsWith('quarry:') /* (1.10.323: the rocks' many spots -- the chip says 채석장) */ && !id.endsWith(':back') && (!id.startsWith('home:') || d.mine)).map(([, d]) => ({ x: d.x, z: d.z, name: d.mapName || d.name })); // (v1.10.84: the map says 관공서, the hint 관공서 들어가기)
    { const D2 = globalThis.IslandTerrain.DOCK2; if (D2) places.push({ x: D2.x, z: D2.z, name: '부두' }, { x: D2.x + 8.8, z: D2.z, name: '부두 문' }); } /* (1.10.389 N3-a: 별마루섬 부두 and its gate -- the map shows one name where they meet) */
    if (pinMark && now > pinMark.until) pinMark = null;
    if (now - placeChipAt > 1000) { placeChipAt = now; const w = placeWords(); if (w !== placeText.textContent) placeText.textContent = w; placeChip.hidden = !w; }
    ({ turn: minimapTurn, shown: minimapShown } = island.drawMinimap(minimap.getContext('2d'), minimap.width, { x: me.root.position.x, z: me.root.position.z }, camYaw, places, festMarks.length || tentMarks.length || pinMark ? mapMarkers.concat(festMarks, tentMarks, pinMark ? [pinMark] : []) : mapMarkers));
  }
  // 1.10.322 편의 1 U5 「지금 자리」 (notes mokpo-onxdo-ui-ideas-20261115): over the minimap's top, where I am -- the nearest named part
  // of the island and, within 14 m, the nearest named place (「대청마당 · 섬 증권거래소 곁」, 「이웃골 · 3번지」); in a room, its name
  const placeChip = document.createElement('div'); placeChip.className = 'islandPlaceChip'; placeChip.hidden = true; const placeText = document.createElement('span'); placeChip.append(placeText); host.append(placeChip);
  let placeChipAt = 0;
  const ROOM_WORDS = { townhall: '관공서 안', store: '백화점 안', furniture: '백화점 가구점', petshop: '백화점 펫샵', fashion: '백화점 옷가게', jail: '구치소 안', museum: '섬 박물관 안', exchange: '섬 증권거래소 안', home: '집 안' };
  function placeWords() {
    if (mySpace && mySpace !== 'island') return ROOM_WORDS[mySpace] || '';
    const T = globalThis.IslandTerrain; const p = me.root.position; let area = ''; let best = Infinity;
    if (T?.inPlaza?.(p.x, p.z) && T.AREAS?.plaza?.label) area = T.AREAS.plaza.label; /* (대청마당's own bounds first -- 알림마루 is on its edge) */
    else { /* (368, 총괄: 「별지기 느티」 on the bridge and at the camp ground 52 m off -- a name with its own reach (`r`) only within it; 별마루섬's bridge and camp ground by name) */
      const D = T?.dalmaru; const I2 = D?.NEW_ISLE;
      if (I2 && p.x > 160 && Math.abs(p.z - I2.bridgeZ) < 5 && T.onBridge?.(p.x, p.z)) area = D.NAMES.newBridge;
      else if (I2 && Math.hypot(p.x - I2.camp.x, p.z - I2.camp.z) < I2.camp.r + 12) area = `${D.NAMES.camp} 터`;
      else for (const a of Object.values(T?.AREAS || {})) { const d = Math.hypot(a.x - p.x, a.z - p.z); if (a.label && !(a.r && d > a.r) && d < best) { best = d; area = a.label; } }
    }
    let spot = ''; let near = 14;
    for (const lot of HOME?.LOTS || []) { const d = Math.hypot(lot.x - p.x, lot.z - p.z); if (d < Math.min(near, 9)) { near = d; spot = `${String(lot.id).replace(/^lot/, '')}번지`; } }
    for (const [id, d] of Object.entries(doors)) { const name = d.mapName || (SPOTS[id] ? d.name : ''); if (!name || id.startsWith('home:') || name === area) continue; const k = Math.hypot(d.x - p.x, d.z - p.z); if (k < near) { near = k; spot = `${name.replace(/ 들어가기$/, '').replace(/^\p{Extended_Pictographic}\s*/u, '')} 곁`; } }
    if (spot && `${area} · ${spot}`.length > 12) spot = spot.replace(/^섬 /, '').replace(/ 곁$/, ''); /* (491 ②: the chip one short line) */
    return spot && `${area} · ${spot}`.length <= 14 ? `${area} · ${spot}` : area || spot;
  }
  // (v1.10.267 대화 나무: a hint's place on the minimap for 3 s -- the 📍 under their words)
  let pinMark = null; let pinLast = null; /* (tests: the last one, after its 3 s) */
  const pinMap = (at, ms = 3000) => { if (!Number.isFinite(at?.x) || !Number.isFinite(at?.z)) return; pinMark = { x: at.x, z: at.z, until: performance.now() + ms }; pinLast = { x: at.x, z: at.z }; minimapAt = 0; };

  // The map board's picture (redrawn as I walk; the window version draws into the caller's canvas).
  const mapCanvas = document.createElement('canvas'); mapCanvas.width = 640; mapCanvas.height = 470;
  const mapTexture = new THREE.CanvasTexture(mapCanvas); mapTexture.colorSpace = THREE.SRGBColorSpace; textures.push(mapTexture);
  let mapDrawnAt = null;
  function refreshMapBoard() {
    const p = me.root.position;
    if (mapDrawnAt && Math.hypot(mapDrawnAt.x - p.x, mapDrawnAt.z - p.z) < 1.5) return;
    mapDrawnAt = { x: p.x, z: p.z };
    island.drawMap(mapCanvas.getContext('2d'), mapCanvas.width, mapCanvas.height, mapDrawnAt); mapTexture.needsUpdate = true;
  }

  // Facilities: each faces its walk or the fountain; the door point is where "near" is measured.
  const firstBuildingSolid = solids.length; // v1.10.21: the facilities' and houses' circles, kept for the camera
  const facilityRoots = []; const buildingRoots = [];
  // (사용자 제보 10/26 「점원이 뒤를 봄」) every keeper at a counter, desk or window and where its customer stands -- the
  // debug counterFacing() measures the two; a keeper's home yaw (its head turning toward me) is its real world yaw
  const counterKeepers = [];
  const posted = new Map(); let roster = null; let rosterCheck = 0; let rosterOn = false; let rosterShift = 0; /* (the server's word: setRoster -- its day, a tests' server's pinned one too) */ // v1.10.215 주민 근무표: post -> its keeper (dressPost, stepRoster below)
  const worldYaw = (o) => { o.updateWorldMatrix(true, false); return new THREE.Euler().setFromQuaternion(o.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y; };
  const npcs = []; // ponytail: NPCs only idle-breathe; real NPC behaviour is a later plaza version
  const doors = {};
  let mapFace = null; // v1.10.29: places the map picture on the board's look (procedural or model)
  // v1.10.2: the gazebo stays as a place to sit in the nature area; chat is an overlay now, not a facility.
  const hwSpots = []; // v1.10.38 섬 전체 할로윈: October's door decorations, laid out with the buildings
  for (const facility of [...facilities, { id: 'chat', name: '', decor: true }]) {
    const spot = SPOTS[facility.id];
    if (!spot || (facility.decor && facilities.some((f) => f.id === facility.id))) continue;
    const { x, z } = spot;
    const root = new THREE.Group(); root.position.set(x, heightAt(x, z), z); root.rotation.y = Math.atan2(spot.face[0] - x, spot.face[1] - z);
    scene.add(root); root.userData.building = true; buildingRoots.push(root); // v1.10.21: faded when it hides me
    // v1.10.15: `root` is the gameplay object (place, facing, sign, keeper; collision and door are worked out from the
    // spot below); `visual` is only the procedural look, the part a registered model replaces.
    const visual = new THREE.Group(); root.add(visual);
    if (!facility.decor) { root.userData.facility = facility.id; facilityRoots.push(root); }
    const toCentre = new THREE.Vector2(Math.sin(root.rotation.y), Math.cos(root.rotation.y)); // the way the front faces
    let depth = 0;
    // a point in this facility's own frame (lx right, lz toward the front) in world coordinates
    const at = (lx, lz) => ({ x: x + Math.cos(root.rotation.y) * lx + Math.sin(root.rotation.y) * lz, z: z - Math.sin(root.rotation.y) * lx + Math.cos(root.rotation.y) * lz });
    const boxSolids = (cx, cz, w, d, r = 1.2) => { // fill a rectangle with circles that stay inside its edges
      for (let lx = -w / 2 + r * 0.85; lx <= w / 2 - r * 0.85 + 1e-6; lx += Math.max(0.1, Math.min(1.7, w - r * 1.7))) {
        for (let lz = -d / 2 + r * 0.85; lz <= d / 2 - r * 0.85 + 1e-6; lz += Math.max(0.1, Math.min(1.7, d - r * 1.7))) solids.push({ ...at(cx + lx, cz + lz), r });
      }
    };
    // v1.10.45: the grid above leaves gaps a character slips through (circles 1.7 apart), so a box's edges are walled round
    // too with circles that overlap -- 0.5 m ones every 0.5 m, 0.3 in: reaching 0.2 m past the edge
    // 간판: the place's name on a board by the way to its door (lx beside the door's line, lz out from the front), facing out,
    // on the ground there; its legs walked round
    // (간판 ④, assets 75) a piece that tells the place by its shape, in this facility's frame (its front -Z turned out)
    const deck = (id, lx, y, lz) => { const g = new THREE.Group(); g.position.set(lx, y, lz); g.rotation.y = Math.PI; root.add(g); const f = new THREE.Group(); g.add(f); assets.attach(id, g, f); return g; };
    // (I8-4, 사용자 「간판은 집이나 랜드마크, 관공서 같은 건물에만」: the small ones -- 게시판·안내 지도·기부함·정자·출석대·노점·작명소
    // 책상 -- tell what they are by their shape, no board; SIGNLESS_KINDS)
    const facilitySign = (kind, lx, lz) => { if (SIGNLESS_KINDS.has(spot.kind)) return; const w = at(lx, lz); signboard(kind, facility.name, root, lx, heightAt(w.x, w.z) - root.position.y, lz, Math.PI); for (const ox of kind === 'stand' ? [-1.25, 0, 1.25] : [0]) solids.push({ ...at(lx + ox, lz), r: 0.3 }); }; /* (1104 A: its middle too) */
    const edgeSolids = (cx, cz, ew, ed) => { for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { const len = Math.hypot((bx - ax) * ew, (bz - az) * ed) / 2; for (let d = 0; d < len; d += 0.5) { const t = d / len; solids.push({ ...at(cx + (ax + (bx - ax) * t) * (ew / 2 - 0.3), cz + (az + (bz - az) * t) * (ed / 2 - 0.3)), r: 0.5 }); } } };
    if (spot.kind === 'hall') { // v1.10.1 게임관: the island's landmark -- a columned hall with a dome and two towers
      depth = 10; const w = 15; const h = 6.2;
      const wall = mat(spot.wall); const trim = mat(0xfff6e6); const roofM = mat(spot.roof); const gold = mat(0xf6c945, { metalness: 0.5, roughness: 0.35 });
      // v1.10.29: the terrace and its steps are the hall's ground (its collision and the way up), so they stay under the
      // hall model too, which stands on the terrace (facility.games offset)
      mesh(new THREE.BoxGeometry(w + 1.2, 0.5, depth + 2.6), mat(0xe9dcc4), 0, 0.25, 0.7, root); // terrace
      for (let k = 0; k < 3; k += 1) mesh(new THREE.BoxGeometry(6.4 - k * 0.6, 0.17, 0.5), mat(0xefe4cf), 0, 0.085 + k * 0.17, depth / 2 + 2.2 - k * 0.45, root); // steps
      mesh(new THREE.BoxGeometry(w, h, depth), wall, 0, 0.5 + h / 2, 0, visual);
      mesh(new THREE.BoxGeometry(w + 0.4, 0.35, depth + 0.4), trim, 0, 0.5 + h, 0, visual); // cornice
      const roof = mesh(new THREE.ConeGeometry(Math.max(w, depth) * 0.74, 2.2, 4), roofM, 0, 0.5 + h + 1.25, 0, visual); roof.rotation.y = Math.PI / 4; roof.scale.z = depth / w;
      const dome = mesh(new THREE.SphereGeometry(2.6, 28, 16, 0, TAU, 0, Math.PI / 2), mat(0x7ec4e8, { roughness: 0.4 }), 0, 0.5 + h + 1.4, 0, visual); dome.scale.y = 1.1;
      mesh(new THREE.CylinderGeometry(2.7, 2.7, 0.5, 28), trim, 0, 0.5 + h + 1.3, 0, visual);
      mesh(new THREE.SphereGeometry(0.35, 14, 10), gold, 0, 0.5 + h + 4.45, 0, visual);
      for (const sx of [-1, 1]) { // side towers with flags
        const tx = sx * (w / 2 + 0.6);
        mesh(new THREE.CylinderGeometry(1.35, 1.5, h + 2.6, 18), trim, tx, 0.5 + (h + 2.6) / 2, -depth / 2 + 1.6, visual);
        mesh(new THREE.ConeGeometry(1.7, 2.4, 18), roofM, tx, 0.5 + h + 2.6 + 1.2, -depth / 2 + 1.6, visual);
        mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), mat(0x4a3828), tx, 0.5 + h + 5, -depth / 2 + 1.6, visual);
        const flag = mesh(new THREE.PlaneGeometry(0.9, 0.55), mat(sx < 0 ? 0x26272e : 0xfafafa, { side: THREE.DoubleSide }), tx + 0.45, 0.5 + h + 5.4, -depth / 2 + 1.6, visual); flag.castShadow = false;
        solids.push({ ...at(tx, -depth / 2 + 1.6), r: 1.6 });
      }
      for (const cx of [-5.4, -3.4, -1.5, 1.5, 3.4, 5.4]) mesh(new THREE.CylinderGeometry(0.32, 0.36, h - 0.4, 14), trim, cx, 0.5 + (h - 0.4) / 2, depth / 2 + 1.25, visual); // the colonnade
      mesh(new THREE.BoxGeometry(12.4, 0.6, 1.4), trim, 0, 0.5 + h - 0.1, depth / 2 + 0.95, visual);
      const pediment = mesh(new THREE.CylinderGeometry(1.6, 1.6, 12.6, 3), roofM, 0, 0.5 + h + 0.75, depth / 2 + 0.95, visual); pediment.rotation.set(0, 0, Math.PI / 2); pediment.scale.set(1, 1, 0.6);
      const b = mesh(new THREE.SphereGeometry(0.62, 20, 14), mat(0x26272e, { roughness: 0.35 }), -0.7, 0.5 + h + 1.3, depth / 2 + 1.6, visual); b.scale.z = 0.5;
      const ws = mesh(new THREE.SphereGeometry(0.62, 20, 14), mat(0xfafafa, { roughness: 0.35 }), 0.7, 0.5 + h + 1.3, depth / 2 + 1.6, visual); ws.scale.z = 0.5;
      mesh(new THREE.BoxGeometry(2.2, 3.4, 0.1), mat(0x8a5a3b), 0, 0.5 + 1.7, depth / 2 + 0.03, visual); // the big door
      for (const sx of [-0.55, 0.55]) mesh(new THREE.SphereGeometry(0.1, 8, 6), gold, sx, 0.5 + 1.8, depth / 2 + 0.12, visual);
      for (const wx of [-5.6, -3.2, 3.2, 5.6]) for (const wy of [2.1, 4.4]) mesh(new THREE.BoxGeometry(1.1, 1.3, 0.08), mat(0xbfe9ff, { roughness: 0.2, emissive: 0x6fb7e0, emissiveIntensity: 0.15 }), wx, 0.5 + wy, depth / 2 + 0.03, visual);
      facilitySign('stand', 4.6, depth / 2 + 3.6); // (outside the steps)
      // (간판 ④ 「밝은 기둥 건물이라 관공서와 헷갈림」: dice, a board and cards on the roof, banners at its front, an arch of
      // lights over its door with its name -- the hall model's top 11.05, its front 6.4 out)
      deck('games.roof', 0, 11.05, 0.9); for (const bx of [-5.2, 5.2]) deck('games.banner', bx, 7.0, 6.55);
      deck('games.marquee', 0, 0.5, 6.7).add(boardText(facility.name, 2.6, 0.6, 3.45, -0.264));
      boxSolids(0, 0.7, w + 1.2, depth + 2.6);
      for (const cx of [-5.4, -3.4, -1.5, 1.5, 3.4, 5.4]) solids.push({ ...at(cx, depth / 2 + 1.25), r: 0.4 });
    } else if (spot.kind === 'facade') { // 달마루섬 2단계: 관공서·백화점 set against 영웅마루 (assets 55 facade.*: 30 x 14, 4.6 out of the cliff)
      const F = globalThis.IslandTerrain.FACADE; depth = F.d;
      mesh(new THREE.BoxGeometry(F.w, 14, F.d), mat(facility.id === 'store' ? 0xd9c9ad : 0xf2ede4), 0, 7, F.d / 2, visual);
      mesh(new THREE.BoxGeometry(4, 5, 0.1), mat(0x8a5a3b), 0, 2.5, F.d + 0.05, visual); // the door
      facilitySign('stand', 5, F.d + 2.6);
      // (간판 ④ 「가까이선 유리 벽만 보임」: the 백화점's glass made see-through (seeThroughGlass, when its model comes) and shop
      // windows behind it, their fronts 0.3 m inside, an awning over each on the glass, a warm back wall behind -- the glass
      // 0.65-1.08 m out of the cliff, two floors high (its vertex colour 0.3, 0.35, 0.4))
      if (facility.id === 'store') {
        for (const wx of STORE_WINDOWS) { deck('store.window', wx, 0, -0.35); deck('store.awning', wx, 3.1, 1.1); }
        lamps.push(mesh(new THREE.BoxGeometry(27.4, 7.6, 0.1), mat(0xe9dcc4, { emissive: 0x7a5426, emissiveIntensity: 0.55 }), 0, 4.35, -0.5, root)); // (the shop inside, seen through: a warm shop-window light, brighter at night with the lamps)
      }
      boxSolids(0, F.d / 2, F.w, F.d, 1.1);
    } else if (spot.kind === 'jail') { // R4 구치소 (assets 67 jail.exterior: 9.8 x 7.4 m, 6.7 high; its sign the game's)
      depth = 7.4;
      mesh(new THREE.BoxGeometry(9.8, 4.6, 7.4), mat(0x9a948a), 0, 2.3, 0, visual); mesh(new THREE.ConeGeometry(6.6, 2.1, 4), mat(0x4f5560), 0, 5.65, 0, visual).rotation.y = Math.PI / 4;
      mesh(new THREE.BoxGeometry(1.4, 2.3, 0.1), mat(0x3b3f45), 0, 1.15, 3.75, visual); // the door
      const plaque = new THREE.Group(); plaque.rotation.y = Math.PI; plaque.add(boardText(facility.name, 2.5, 0.62, 3.75, -3.85)); root.add(plaque); // (the board over the door, assets 67: 2.6 x 0.7 m at 3.75 m, its face 3.84 m out -- the model turned half round)
      boxSolids(0, 0, 9.8, 7.4, 0.9); edgeSolids(0, 0, 9.8, 7.4); // (7회차 3 「구치소를 파고들어갈 수 있어」: the walls between the inner circles -- its floor's edge all round, 0.2 m out; the door's steps outside it)
    } else if (spot.kind === 'exchange') { // v1.10.320 섬 증권거래소 (assets 118 facility.stocks: 9.6 x 7.7 m with its steps, the board over the door; its solids T.structureSolids)
      depth = 7.7;
      mesh(new THREE.BoxGeometry(9.2, 6.4, 6.6), mat(0xf1e6cf), 0, 3.2, -0.3, visual); mesh(new THREE.ConeGeometry(6.9, 2.0, 4), mat(0x2f4d7a), 0, 7.4, -0.3, visual).rotation.y = Math.PI / 4;
      mesh(new THREE.BoxGeometry(6.0, 2.25, 0.2), mat(0x1d2a4a), 0, 4.7, 3.1, visual); mesh(new THREE.BoxGeometry(2.0, 2.6, 0.1), mat(0x8fb3c8), 0, 1.3, 3.05, visual); // (the board, the glass door)
      mesh(new THREE.BoxGeometry(3.2, 0.36, 1.2), mat(0xd9d2c4), 0, 0.18, 3.7, visual); // (the steps)
      facilitySign('stand', 3.6, 5.6);
    } else if (spot.kind === 'tower') { // v1.10.1 등반 도전: a tall stone tower on the hill, a landmark from anywhere on the island
      depth = 6.4;
      const stone = mat(0xd8d0c2); const band = mat(0xb8ae9e); const roofM = mat(0x6f8fd8);
      let y = 0;
      for (const [r0, r1, hh] of [[3.2, 3.4, 4], [2.8, 3.1, 5], [2.4, 2.75, 5], [2.1, 2.35, 4]]) { // tapering stages with bands between
        mesh(new THREE.CylinderGeometry(r0, r1, hh, 22), stone, 0, y + hh / 2, 0, visual); y += hh;
        mesh(new THREE.CylinderGeometry(r0 + 0.2, r0 + 0.2, 0.35, 22), band, 0, y, 0, visual);
        for (let k = 0; k < 4; k += 1) { const a = (k / 4) * TAU + Math.PI / 4 + y; mesh(new THREE.BoxGeometry(0.5, 0.9, 0.12), mat(0x3d4a63), Math.sin(a) * (r0 + 0.02), y - hh / 2, Math.cos(a) * (r0 + 0.02), visual).rotation.y = a; }
      }
      const ring = mesh(new THREE.TorusGeometry(2.6, 0.12, 8, 30), band, 0, y - 1.6, 0, visual); ring.rotation.x = Math.PI / 2; // the balcony rail
      mesh(new THREE.ConeGeometry(2.7, 3.6, 22), roofM, 0, y + 1.8, 0, visual);
      mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), mat(0x4a3828), 0, y + 4.6, 0, visual);
      const flag = mesh(new THREE.PlaneGeometry(1.3, 0.8), mat(0xe83c46, { side: THREE.DoubleSide }), 0.65, y + 5.3, 0, visual); flag.castShadow = false;
      mesh(new THREE.BoxGeometry(1.4, 2.3, 0.2), mat(0x6b4a33), 0, 1.15, 3.25, visual); // the door
      const arch = mesh(new THREE.TorusGeometry(0.72, 0.12, 8, 16, Math.PI), band, 0, 2.3, 3.32, visual); arch.castShadow = false;
      facilitySign('stand', 2.8, 5.2);
      solids.push({ x, z, r: 3.5 });
    } else if (spot.kind === 'townhall') { // v1.10.41 관공서 확장: the marble hall (15 x 10, 6.2 high) on its terrace, steps to the yard
      depth = 12.6; const w = 15; const h = 6.2;
      const marble = mat(0xf2ede4); const trim = mat(0xdcd3c4); const roofM = mat(spot.roof);
      mesh(new THREE.BoxGeometry(16.2, 0.5, 12.6), trim, 0, 0.25, 0, visual); // the terrace
      for (let k = 0; k < 3; k += 1) mesh(new THREE.BoxGeometry(6 - k * 0.4, 0.17, 0.35), trim, 0, 0.085 + k * 0.17, 7.2 - k * 0.35, visual); // the steps
      mesh(new THREE.BoxGeometry(w, h, 10), marble, 0, 0.5 + h / 2, -0.6, visual);
      for (const cx of [-5, -3, -1, 1, 3, 5]) mesh(new THREE.CylinderGeometry(0.34, 0.38, h - 0.3, 14), marble, cx, 0.5 + (h - 0.3) / 2, 5.4, visual); // the colonnade
      const ped = mesh(new THREE.ConeGeometry(8.6, 1.8, 4), roofM, 0, 0.5 + h + 0.9, -0.6, visual); ped.rotation.y = Math.PI / 4; ped.scale.z = 0.72;
      mesh(new THREE.CylinderGeometry(1.4, 1.6, 1.2, 8), marble, 0, 0.5 + h + 2.2, -0.6, visual); // the lantern dome's drum
      mesh(new THREE.SphereGeometry(1.4, 16, 10, 0, TAU, 0, Math.PI / 2), mat(0x5f8f7f), 0, 0.5 + h + 2.8, -0.6, visual);
      facilitySign('stand', 4.6, 8.4); // (outside the steps)
      boxSolids(0, -0.6, w, 10, 1.4); boxSolids(0, 0, 16.2, 12.6, 0.8); // the hall, and its terrace (the steps are the way up)
      edgeSolids(0, 0, 16.2, 12.6); edgeSolids(0, 6.85, 6, 1.1);
    } else if (spot.kind === 'shop' || spot.kind === 'house' || spot.kind === 'office' || spot.kind === 'mall') { // (v1.10.92 mall: the 백화점, 24 x 14 m)
      // v1.10.13: one merged build per facility (island.js `building`): a level body on a stone plinth, a real pitched
      // or hip roof lined up with the walls (the old roof was a square cone squashed along its diagonal -- it looked
      // crooked), framed door and windows; each facility its own silhouette. Footprint and door are unchanged.
      // (assets 75 기록관: a `size`d spot -- its stand-in as big as what blocks, centred between `back` and `front`)
      const big = spot.kind === 'mall'; const sized = spot.size; const w = big ? 23.6 : sized ? sized[0] : 3.2; const h = big ? 8 : 2.4; depth = big ? 13.6 : sized ? sized[1] : 2.7;
      const looks = {
        shop: { roof: 'front', rise: 1.35, windows: [[-1.08, 0.6], [1.08, 0.6], [0, 0.55, 'l'], [0, 0.55, 'r']], awning: [0xffffff, 0xff8aa8], planters: true },
        avatar: { roof: 'gable', rise: 1.05, chimney: 0.9, windows: [[-1.08, 0.6], [1.08, 0.6], [0, 0.55, 'l'], [0, 0.55, 'r']], awning: [0xffffff, 0xff8aa8], shutters: 0xe87a9e },
        records: { roof: 'front', rise: 1.7, windows: [[-1.08, 0.62], [1.08, 0.62], [-0.6, 0.55, 'l'], [0.6, 0.55, 'l'], [-0.6, 0.55, 'r'], [0.6, 0.55, 'r']], porch: true },
        admin: { roof: 'hip', rise: 0.85, windows: [[-1.08, 0.6], [1.08, 0.6], [0, 0.55, 'r']], lamp: true },
        townhall: { roof: 'hip', rise: 1.0, windows: [[-1.12, 0.6], [1.12, 0.6], [-0.6, 0.55, 'l'], [0.6, 0.55, 'l'], [-0.6, 0.55, 'r'], [0.6, 0.55, 'r']], lamp: true },
      };
      const bodyMesh = new THREE.Mesh(building({ w, d: depth, h, wall: spot.wall, roofColor: spot.roof, ...looks[facility.id] }), vcMat);
      bodyMesh.castShadow = true; bodyMesh.receiveShadow = true; visual.add(bodyMesh); if (sized) bodyMesh.position.z = (spot.front - spot.back) / 2;
      if (spot.kind === 'townhall') { // v1.10.10 관공서: two columns by the door and a flag on the roof
        for (const px of [-0.75, 0.75]) mesh(new THREE.CylinderGeometry(0.12, 0.14, h * 0.9, 12), mat(0xfffaf0), px, h * 0.45, depth / 2 + 0.25, visual);
        mesh(new THREE.BoxGeometry(2.0, 0.14, 0.6), mat(0xfffaf0), 0, h * 0.92, depth / 2 + 0.2, visual);
        mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 8), mat(0x8a8f99), w * 0.32, h + 1.4, 0, visual);
        mesh(new THREE.PlaneGeometry(0.62, 0.4), mat(0x5fb0ff, { side: THREE.DoubleSide }), w * 0.32 + 0.32, h + 1.95, 0, visual);
      }
      if (spot.kind === 'house') { // the records hall carries a trophy
        mesh(new THREE.CylinderGeometry(0.3, 0.18, 0.5, 16), mat(0xf6c945, { metalness: 0.25, roughness: 0.5 }), 0, h + 2.5, 0, visual);
        mesh(new THREE.CylinderGeometry(0.1, 0.22, 0.25, 12), mat(0xf6c945, { metalness: 0.25, roughness: 0.5 }), 0, h + 2.15, 0, visual);
      }
      if (sized) { // (its own footprint, from `back` behind the spot to `front` before it)
        const [sw, sd] = sized; const cz = (spot.front - spot.back) / 2; facilitySign('stand', sw / 2 + 1.6, spot.front + 0.8); boxSolids(0, cz, sw, sd, 1); edgeSolids(0, cz, sw, sd);
        const plate = boardText(facility.name, 1.4, 0.4, 3.45, 4.527); plate.rotation.y = 0; root.add(plate); // (its porch board, assets 75 FACE z -4.525 -- the model turned half round: out at +4.525)
      }
      else if (big) facilitySign('stand', 5, depth / 2 + 2.4); else facilitySign('post', w / 2 + 0.7, depth / 2 + 0.8);
      if (sized) { /* (walled above) */ } else if (big) boxSolids(0, 0, w, depth, 2.2); else solids.push({ x, z, r: Math.max(w, depth) * 0.62 });
      if (!sized) footing(root, w + 0.6, depth + 0.6); // (a sized one stands on its own plinth)
    } else if (spot.kind === 'board') { // a notice board on two posts, papers pinned on it
      depth = 0.3;
      for (const px of [-1.25, 1.25]) mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.6, 10), mat(0x8a5a3b), px, 1.3, 0, visual);
      mesh(new THREE.BoxGeometry(2.8, 1.6, 0.16), mat(spot.tint || 0xc58b5a), 0, 1.75, 0, visual);
      mesh(new THREE.BoxGeometry(3.1, 0.18, 0.4), mat(0x8a5a3b), 0, 2.65, 0, visual);
      const paper = [0xffffff, 0xfff3b0, 0xd7f0ff, 0xffd9e6];
      for (let k = 0; k < 5; k += 1) {
        const p = mesh(new THREE.PlaneGeometry(0.55, 0.5), mat(paper[k % 4]), -0.95 + k * 0.47, 1.7 + (k % 2 ? 0.25 : -0.2), 0.09, visual);
        p.rotation.z = (k % 2 ? 1 : -1) * 0.06; p.castShadow = false;
      }
      facilitySign('post', 2.2, 0.5);
      solids.push({ x, z, r: 1.5 });
    } else if (spot.kind === 'donation') { // v1.10.5 기부함: a wooden chest with a coin slot and a gold band
      depth = 0.9;
      mesh(new THREE.BoxGeometry(1.2, 0.9, 0.8), mat(0xa06a3f), 0, 0.45, 0, visual);
      mesh(new THREE.BoxGeometry(1.26, 0.12, 0.86), mat(0xf6c945, { metalness: 0.5, roughness: 0.35 }), 0, 0.6, 0, visual);
      const lid = mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.2, 16, 1, false, 0, Math.PI), mat(0x8a5a3b), 0, 0.9, 0, visual); lid.rotation.z = Math.PI / 2;
      mesh(new THREE.BoxGeometry(0.42, 0.04, 0.08), mat(0x2b2220), 0, 1.31, 0, visual); // the slot
      mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 16), mat(0xffd23f, { metalness: 0.6, roughness: 0.3 }), 0.3, 1.32, 0.1, visual).rotation.x = 0.4;
      facilitySign('post', 1.3, 0.4);
      solids.push({ x, z, r: 0.95 });
    } else if (spot.kind === 'mapboard') { // v1.10.0 안내 지도: the island drawn on a board, with where I am
      depth = 0.3;
      for (const px of [-1.5, 1.5]) mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 10), mat(0x8a5a3b), px, 1.4, 0, visual);
      mesh(new THREE.BoxGeometry(3.3, 2.5, 0.14), mat(0x8a5a3b), 0, 1.85, 0, visual);
      const face = mesh(new THREE.PlaneGeometry(3, 2.2), new THREE.MeshBasicMaterial({ map: mapTexture, ...SIGN_PUSH }), 0, 1.85, 0.08, root); face.castShadow = false;
      // v1.10.29: on the board model the picture fills its blank panel (`Map_Panel`: centre (0, 1.60, -0.13), 2.20 x 1.23,
      // facing the model's front -z, turned to +z by the entry), the map cropped top and bottom to the panel's shape
      mapFace = (entry) => {
        const k = entry ? entry.scale ?? 1 : 1;
        face.scale.set(entry ? (2.2 * k) / 3 : 1, entry ? (1.23 * k) / 2.2 : 1, 1); face.position.set(0, entry ? 1.6 * k : 1.85, entry ? 0.13 * k + 0.012 : 0.08);
        const crop = entry ? (mapCanvas.width / mapCanvas.height) / (2.2 / 1.23) : 1; mapTexture.repeat.set(1, crop); mapTexture.offset.set(0, (1 - crop) / 2);
      };
      const roofBar = mesh(new THREE.BoxGeometry(3.6, 0.16, 0.5), mat(0x6b4f3a), 0, 3.18, 0, visual); roofBar.rotation.x = 0.1;
      facilitySign('post', 2.4, 0.5);
      solids.push({ x, z, r: 1.7 });
    } else if (spot.kind === 'gate') { // v1.9.4: a stone gate in front of a little mountain with a flag on top
      depth = 1.2;
      const stone = mat(0xb8b0a4);
      for (const px of [-1.4, 1.4]) mesh(new THREE.BoxGeometry(0.55, 2.6, 0.7), stone, px, 1.3, 0, visual);
      mesh(new THREE.BoxGeometry(3.6, 0.5, 0.85), mat(0x8a6a4a), 0, 2.85, 0, visual);
      const hill = mesh(new THREE.ConeGeometry(2.6, 4.2, 7), mat(0x7cb46a), 0, 2.1, -2.3, visual); hill.rotation.y = 0.3;
      mesh(new THREE.ConeGeometry(0.9, 0.9, 7), mat(0xf4f7fb), 0, 3.95, -2.3, visual); // snow cap
      mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), mat(0x4a3828), 0, 4.75, -2.3, visual);
      const flag = mesh(new THREE.PlaneGeometry(0.6, 0.38), mat(0xe83c46, { side: THREE.DoubleSide }), 0.3, 5.1, -2.3, visual); flag.castShadow = false;
      facilitySign('post', 2.4, 1.2);
      solids.push({ x: x - Math.sin(root.rotation.y) * 2.3, z: z - Math.cos(root.rotation.y) * 2.3, r: 2.4 });
      for (const px of [-1.4, 1.4]) solids.push({ x: x + Math.cos(root.rotation.y) * px, z: z - Math.sin(root.rotation.y) * px, r: 0.45 });
    } else if (spot.kind === 'gazebo') { // a small round gazebo with a bench inside
      depth = 2.4;
      for (let k = 0; k < 6; k += 1) { const a = (k * TAU) / 6; mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.2, 8), mat(0xffffff), Math.cos(a) * 1.4, 1.1, Math.sin(a) * 1.4, visual); }
      mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.15, 24), mat(0xe8d8bf), 0, 0.08, 0, visual);
      mesh(new THREE.ConeGeometry(1.95, 1.1, 24), mat(0x7cc4b5), 0, 2.75, 0, visual);
      mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.4, 20), mat(0xc58b5a), 0, 0.35, 0, visual);
      if (!facility.decor) facilitySign('post', 2.3, 1.4);
      solids.push({ x, z, r: 1.7 });
    } else if (spot.kind === 'npc') { // the attendance keeper: a friendly villager next to a stamp stand
      depth = 0.9;
      const npcSpec = { shirt: 0xffb86b, hair: 0x5b3a29, skin: 0xffdcbc, hat: 0x6bc4a6 };
      const npc = makeCharacter(npcSpec);
      npc.root.position.set(-0.7, 0, 0); root.add(npc.root); if (facility.id === 'attendance') posted.set('plaza', npc); /* (v1.10.215: the day's 노을·바람이·누리 -- once the table is on) */ assets.dress([`character.${facility.id}`, 'character.npc'], npc); dressUp(npc, { gender: 'female' }, npcSpec); npc.root.userData.npc = npc; npc.home = { x, z, yaw: root.rotation.y, id: facility.id }; counterKeepers.push({ id: facility.id, k: npc, spot: () => root.localToWorld(new THREE.Vector3(npc.root.position.x, 0, 2.5)) });
      mesh(new THREE.BoxGeometry(1.0, 0.95, 0.7), mat(0xc58b5a), 0.7, 0.48, 0, visual);
      mesh(new THREE.BoxGeometry(1.1, 0.08, 0.8), mat(0xffe9b8), 0.7, 0.99, 0, visual);
      mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 16), mat(0xe2574c), 0.7, 1.12, 0, visual);
      facilitySign('post', 1.6, 0.6);
      solids.push({ x, z, r: 1.2 });
      npcs.push(npc);
    } else if (spot.kind === 'stall') { // v1.10.10 상점가 상인: a trader behind a market stall with crates of produce
      depth = 1.3;
      const npcSpec = { shirt: 0x6bbf73, hair: 0x6b4a2b, skin: 0xffdcbc, hat: 0xf2c14e };
      const npc = makeCharacter(npcSpec);
      npc.root.position.set(0, 0, -0.85); root.add(npc.root); assets.dress([`character.${facility.id}`, 'character.npc'], npc); dressUp(npc, { gender: 'male' }, npcSpec); npc.root.userData.npc = npc; npc.home = { x, z, yaw: root.rotation.y, id: facility.id }; counterKeepers.push({ id: facility.id, k: npc, spot: () => root.localToWorld(new THREE.Vector3(npc.root.position.x, 0, 2.5)) });
      const wood = mat(0xb07a4f);
      mesh(new THREE.BoxGeometry(2.0, 0.9, 0.8), wood, 0, 0.45, 0.1, visual); // the counter
      for (const [lx, color] of [[-0.6, 0x8fd16b], [0, 0xe2574c], [0.6, 0xc9a27a]]) { // herbs, berries, mushrooms
        mesh(new THREE.BoxGeometry(0.5, 0.18, 0.5), mat(0xc58b5a), lx, 0.99, 0.1, visual);
        for (let k = 0; k < 4; k += 1) mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(color), lx - 0.12 + (k % 2) * 0.24, 1.12, 0.0 + Math.floor(k / 2) * 0.2, visual);
      }
      for (const px of [-0.95, 0.95]) mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 8), wood, px, 1.15, -0.25, visual);
      for (let k = 0; k < 5; k += 1) { // a striped awning over the stall
        const strip = mesh(new THREE.BoxGeometry(0.42, 0.06, 1.3), mat(k % 2 ? 0xffffff : 0x6bbf73), -0.84 + k * 0.42, 2.25, 0.05, visual);
        strip.rotation.x = 0.22;
      }
      facilitySign('post', 1.5, 0.9);
      solids.push({ ...at(0, 0.1), r: 1.1 }, { ...at(0, -0.85), r: 0.45 });
      npcs.push(npc);
    } else if (spot.kind === 'desk') { // v1.10.9 작명소: a name-giver behind a folding desk set out in the street
      depth = 1.2;
      const npcSpec = { shirt: 0x3f5f8f, hair: 0xd9d4cc, skin: 0xffdcbc, hat: 0x2b2b2b };
      const npc = makeCharacter(npcSpec);
      npc.root.position.set(0, 0, -0.75); root.add(npc.root); assets.dress([`character.${facility.id}`, 'character.npc'], npc); dressUp(npc, { gender: 'male' }, npcSpec); npc.root.userData.npc = npc; npc.home = { x, z, yaw: root.rotation.y, id: facility.id }; counterKeepers.push({ id: facility.id, k: npc, spot: () => root.localToWorld(new THREE.Vector3(npc.root.position.x, 0, 2.5)) });
      const wood = mat(0xb07a4f);
      mesh(new THREE.BoxGeometry(1.6, 0.07, 0.8), wood, 0, 0.78, 0.1, visual); // the desk top
      for (const [lx, lz] of [[-0.7, -0.22], [0.7, -0.22], [-0.7, 0.42], [0.7, 0.42]]) mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.76, 8), wood, lx, 0.38, lz, visual);
      mesh(new THREE.BoxGeometry(0.62, 0.012, 0.42), mat(0xfffaf0), -0.15, 0.82, 0.15, visual); // a sheet of paper
      mesh(new THREE.BoxGeometry(0.22, 0.05, 0.16), mat(0x2b2b2b), 0.48, 0.835, 0.05, visual); // the ink stone
      const brush = mesh(new THREE.CylinderGeometry(0.018, 0.012, 0.34, 8), mat(0x8a5a3b), 0.25, 0.84, 0.3, visual); brush.rotation.z = Math.PI / 2;
      const pole = mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), mat(0x8a5a3b), 0.95, 1.1, -0.35, visual);
      pole.castShadow = false;
      const cloth = mesh(new THREE.PlaneGeometry(0.42, 1.1), mat(0xfff3d6, { side: THREE.DoubleSide }), 0.95, 1.5, -0.33, visual); cloth.position.x = 0.73;
      facilitySign('post', -1.4, 0.7);
      solids.push({ ...at(0, 0.1), r: 0.95 }, { ...at(0, -0.75), r: 0.45 });
      npcs.push(npc);
    }
    assets.attach(`facility.${facility.id}`, root, visual, spot.kind === 'mapboard' ? (entry) => mapFace?.(entry) : facility.id === 'store' ? (entry) => entry && seeThroughGlass(root) : facility.id === 'stocks' ? (entry) => entry && fitStockScreen(root) : null);
    if (!facility.decor) doors[facility.id] = { ...globalThis.IslandTerrain.facilityDoor(facility.id), name: facility.name };
    // v1.10.38: October's pumpkins either side of a building's door (the hall's on its terrace)
    const hwRy = root.rotation.y + Math.PI;
    if (spot.kind === 'hall') for (const lx of [-4.2, 4.2]) hwSpots.push({ kind: 'stack', ...at(lx, 6.3), y: root.position.y + 0.5, ry: hwRy });
    else if (spot.kind === 'townhall') for (const lx of [-3.4, 3.4]) hwSpots.push({ kind: 'stack', ...at(lx, 7.9), ry: hwRy }); // v1.10.41: either side of the steps
    else if (['house', 'shop', 'office'].includes(spot.kind)) hwSpots.push({ kind: 'stack', ...at(-1.3, depth / 2 + 0.5), ry: hwRy }, { kind: 'pumpkinA', ...at(1.3, depth / 2 + 0.45), ry: hwRy + 0.3 });
  }

  // v1.10.1: the shop street's reserved lot (외형 변경 시설 comes later): a low fence around levelled ground, no entrance yet.
  for (const lot of RESERVED_LOTS) {
    const g = new THREE.Group(); g.position.set(lot.x, heightAt(lot.x, lot.z), lot.z); g.rotation.y = Math.atan2(lot.face[0] - lot.x, lot.face[1] - lot.z); scene.add(g); g.userData.building = true; buildingRoots.push(g);
    const dirt = mesh(new THREE.BoxGeometry(6.5, 0.06, 5.5), mat(0xd9c49a), 0, 0.03, 0, g); dirt.castShadow = false;
    for (let k = 0; k <= 12; k += 1) {
      const t = k / 12; const px = -3.4 + t * 6.8;
      for (const pz of [-2.9, 2.9]) { if (pz > 0 && Math.abs(px) < 1.2) continue; mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.8, 6), mat(0xc58b5a), px, 0.4, pz, g); }
    }
    for (const pz of [-2.9, 2.9]) for (const side of [-1, 1]) { const rail = mesh(new THREE.BoxGeometry(pz > 0 ? 2.2 : 6.8, 0.08, 0.06), mat(0xc58b5a), pz > 0 ? side * 2.3 : 0, 0.62, pz, g); if (pz < 0 && side > 0) rail.visible = false; }
    for (const [cx, cz] of [[-1.8, -1], [-1.1, -1.4], [2, 0.6]]) mesh(new THREE.BoxGeometry(0.7, 0.6, 0.7), mat(0xb98b62), cx, 0.3, cz, g);
    solids.push({ x: lot.x, z: lot.z, r: 3.2 });
  }

  // v1.10.13 생활 마을: the islanders' cottages (island-terrain COTTAGES). A few shared parts in different combinations
  // -- roof kind and pitch, proportions, door place, windows, shutters, chimney, porch, planters, lamp -- so no two are
  // the same house in another colour; each with a mailbox, a short side fence and stepping stones out to the walk.
  // Decoration only: walked around like any building, nothing to open.
  // v1.10.29 접지: stones (and a touch of the season) round a building's plinth, the door side left open
  // (deco.foundation: 3.58 x 2.73, sized to the plinth); decoration only, under the building's own circles
  function footing(parent, w, d) {
    const holder = new THREE.Group(); holder.scale.set(w / 3.58, 1, d / 2.73); parent.add(holder);
    assets.attach('deco.foundation', holder, new THREE.Group());
  }
  const allStones = []; // v1.10.29: every yard's stepping stones, one batch (prop.steppingStone) after the houses
  const FENCE_SEG = 1.35; // v1.10.29: one fence model's length on the island (the 2.25 m model at the entry's scale 0.6)
  const COTTAGE_LOOKS = [
    { w: 3.4, d: 2.8, h: 2.3, wall: 0xfff1d6, roofColor: 0xd9705a, roof: 'gable', rise: 1.15, chimney: 1.0, porch: true, shutters: 0x6aa9e8, planters: true },
    { w: 3.0, d: 3.0, h: 2.2, wall: 0xe8f4e4, roofColor: 0x5f9e7a, roof: 'hip', rise: 1.2, lamp: true, door: -0.55 },
    { w: 3.8, d: 2.6, h: 2.0, wall: 0xf6e0e8, roofColor: 0x8f6fb8, roof: 'front', rise: 1.5, porch: true, planters: true },
    { w: 3.2, d: 2.7, h: 2.6, wall: 0xdcecff, roofColor: 0x4f7fb0, roof: 'gable', rise: 1.0, chimney: -0.9, shutters: 0xffffff, door: 0.5 },
    { w: 2.8, d: 2.6, h: 2.1, wall: 0xfff8e8, roofColor: 0xc9894f, roof: 'front', rise: 1.3, lamp: true, planters: true },
    { w: 3.6, d: 3.0, h: 2.2, wall: 0xf3e4cf, roofColor: 0x7a8f5a, roof: 'hip', rise: 1.1, chimney: 1.0, porch: true, door: -0.6 },
    { w: 3.0, d: 2.6, h: 2.4, wall: 0xffe7d1, roofColor: 0xd96a6a, roof: 'gable', rise: 1.25, shutters: 0x7bbf8a, lamp: true },
    { w: 3.4, d: 2.8, h: 2.3, wall: 0xe4ecf2, roofColor: 0x6a7f99, roof: 'front', rise: 1.4, chimney: -0.8, planters: true, door: 0.55 },
    { w: 3.0, d: 2.8, h: 2.2, wall: 0xfbefd9, roofColor: 0xb5654a, roof: 'hip', rise: 1.0, porch: true, shutters: 0x5f9e7a },
  ];
  for (const c of COTTAGES) {
    const look = COTTAGE_LOOKS[c.style % COTTAGE_LOOKS.length];
    const door = look.door || 0; const side = door > 0 ? -1 : 1; const ww = look.w / 2 - 0.62;
    const windows = door ? [[side * ww, 0.6], [0, 0.55, 'l'], [0, 0.55, 'r'], [0, 0.58, 'b']] : [[-ww, 0.6], [ww, 0.6], [0, 0.55, 'l'], [0, 0.55, 'r']];
    const g = new THREE.Group(); const y0 = heightAt(c.x, c.z); g.position.set(c.x, y0, c.z); g.rotation.y = Math.atan2(c.face[0] - c.x, c.face[1] - c.z); scene.add(g); g.userData.building = true; buildingRoots.push(g);
    const visual = new THREE.Group(); g.add(visual); // v1.10.15: the look only; the solids below stay the house's
    const body = new THREE.Mesh(building({ ...look, windows }), vcMat); body.castShadow = true; body.receiveShadow = true; visual.add(body);
    // the yard: a mailbox by the way out, a short fence along each side, stepping stones to the walk
    const toWalk = Math.hypot(c.face[0] - c.x, c.face[1] - c.z) - 1.6;
    // v1.10.29: the house model replaces only the house (`visual`); the yard stays, and each fence run is a row of
    // fence models (prop.fence) -- segments of about FENCE_SEG, stretched a little to fill the run exactly
    // the mailbox is its own model too (prop.mailbox.<0 blue | 1 red>, the procedural one's colour)
    if (!look.planters) { const yardMesh = new THREE.Mesh(props([['planter', -look.w / 2 + 0.2, look.d / 2 + 0.9, 0, c.style]]), vcMat); yardMesh.castShadow = true; yardMesh.receiveShadow = true; g.add(yardMesh); }
    const box = new THREE.Group(); box.position.set(look.w / 2 + 0.5, 0, look.d / 2 + 1.5); g.add(box);
    const boxLook = new THREE.Mesh(props([['mailbox', 0, 0, 0, c.style % 2]]), vcMat); boxLook.castShadow = true; box.add(boxLook);
    assets.attach(`prop.mailbox.${c.style % 2}`, box, boxLook);
    footing(g, look.w + 0.6, look.d + 0.6);
    for (const [fx, fz, len] of [[-look.w / 2 - 0.9, 0.4, look.d + 1.6], [look.w / 2 + 0.9, -0.6, look.d - 0.4]]) {
      const n = Math.max(1, Math.round(len / FENCE_SEG)); const stretch = len / n / FENCE_SEG;
      for (let k = 0; k < n; k += 1) {
        const seg = new THREE.Group(); seg.position.set(fx, 0, fz - len / 2 + ((k + 0.5) * len) / n); seg.rotation.y = Math.PI / 2; seg.scale.x = stretch; g.add(seg);
        const look2 = new THREE.Mesh(props([['fence', 0, 0, 0, FENCE_SEG]]), vcMat); look2.castShadow = true; look2.receiveShadow = true; seg.add(look2);
        assets.attach('prop.fence', seg, look2);
      }
    }
    for (let z = look.d / 2 + 0.95; z < toWalk; z += 0.8) {
      const lx = door + Math.sin(z * 3.1) * 0.12;
      const wx = c.x + Math.sin(g.rotation.y) * z + Math.cos(g.rotation.y) * lx; const wz = c.z + Math.cos(g.rotation.y) * z - Math.sin(g.rotation.y) * lx;
      allStones.push({ x: wx, z: wz, y: heightAt(wx, wz) + 0.03, ry: g.rotation.y + z });
    }
    assets.attach([`cottage.${c.style % COTTAGE_LOOKS.length}`, 'cottage'], g, visual);
    // walked around: the house, the two fences and the mailbox
    const local = (lx, lz) => ({ x: c.x + Math.cos(g.rotation.y) * lx + Math.sin(g.rotation.y) * lz, z: c.z - Math.sin(g.rotation.y) * lx + Math.cos(g.rotation.y) * lz });
    for (let lx = -look.w / 2 + 0.7; lx <= look.w / 2 - 0.69; lx += 0.75) for (let lz = -look.d / 2 + 0.7; lz <= look.d / 2 - 0.69; lz += 0.75) solids.push({ ...local(lx, lz), r: 0.95 });
    for (const [fx, z0, len] of [[-look.w / 2 - 0.9, 0.4 - (look.d + 1.6) / 2, look.d + 1.6], [look.w / 2 + 0.9, -0.6 - (look.d - 0.4) / 2, look.d - 0.4]]) for (let t = 0; t <= len; t += 0.6) solids.push({ ...local(fx, z0 + t), r: 0.22 });
    solids.push({ ...local(look.w / 2 + 0.5, look.d / 2 + 1.5), r: 0.3 });
    const hwRy = g.rotation.y + Math.PI; // v1.10.38: pumpkins by the door, a hay bale in a yard without a planter there
    hwSpots.push({ kind: 'stack', ...local(door - 0.85, look.d / 2 + 0.45), ry: hwRy }, { kind: 'pumpkinB', ...local(door + 0.8, look.d / 2 + 0.4), ry: hwRy - 0.3 });
    if (look.planters) hwSpots.push({ kind: 'hay', ...local(-look.w / 2 + 0.3, look.d / 2 + 1.6), ry: hwRy + Math.PI / 2 });
  }

  { // v1.10.29: the yards' stepping stones, one instanced batch (each stone placed and turned; the model replaces them)
    const geo = mergeColored([part(STONE, 0xddd5c6, 0, 0, 0, { sx: 0.62, sy: 0.08, sz: 0.5 })]);
    const im = new THREE.InstancedMesh(geo, vcMat, allStones.length); const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const up = new THREE.Vector3(0, 1, 0); const one = new THREE.Vector3(1, 1, 1);
    const matrices = allStones.map((st, i) => { m.compose(new THREE.Vector3(st.x, st.y, st.z), q.setFromAxisAngle(up, st.ry), one); im.setMatrixAt(i, m); return m.clone(); });
    im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
    if (allStones.length) assets.batch('prop.steppingStone', [{ x: 0, z: 0, parent: scene, procedural: [im], matrices, colors: null, shadow: false }]);
  }
  assets.ambient(scene); // v1.10.29 the seasonal falling flakes round me

  // 달마루섬 2단계 (assets 55): 초승등대, 달끝나루, 배 타는 곳, the ridge's stairs, and 물가 거리's railing, lamps and benches
  // -- each a holder with a plain stand-in until its model comes; what one cannot walk through is solid
  const pieces = []; // (달마루섬's structures, for mapCheck)
  let towerBed = null; // (v1.10.253: the long garden 기록의 탑 stands on)
  const beacon = { glows: [], hatch: null, story: { hatch: false, final: false } }; // (S2: the lighthouse's lamp and little door)
  function applyStoryScene() {
    const h = beacon.hatch; if (!h) return; h.visible = Boolean(beacon.story.hatch);
    const door = h.getObjectByName('door'); if (door) { door.userData.shut ??= door.rotation.y; door.rotation.y = door.userData.shut + (beacon.story.final ? 1.75 : 0); }
  }
  function beaconStep(clock) { // (night only; still and softly lit when less motion is asked)
    let on = Boolean(night);
    if (night && !lessMotion?.matches) {
      const beat = globalThis.IslandStory?.BLINK?.[beacon.story.final ? 'welcome' : 'dalmaru'];
      if (beat) { const total = beat.reduce((a, b) => a + b, 0); let t = (clock * 1000) % total; let k = 0; while (t >= beat[k]) { t -= beat[k]; k += 1; } on = k % 2 === 0; }
    }
    for (const m of beacon.glows) m.emissiveIntensity = night ? (on ? 2.4 : 0.15) : 0.4;
    if (beacon.halo) beacon.halo.material.opacity = night ? (on ? 0.95 : 0.06) : 0;
  }
  const nicheSigns = []; // (영웅마루's empty niches' 「곧 새겨질 자리」, by niche)
  function dalmaruStructures() {
    const T = globalThis.IslandTerrain; if (!T.STRUCTURES) return;
    const S = T.STRUCTURES;
    const piece = (id, x, y, z, yaw, fallback, walked = false, onSwap = null) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; scene.add(g); g.add(fallback); assets.attach(id, g, fallback, onSwap); g.userData.piece = id; g.userData.walked = walked; g.userData.fallback = fallback; pieces.push(g); return g; }; /* (316 ③: the stand-in kept by name -- off the tree once the model is in) */
    const box = (w, h, d, color, oz = 0) => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(w, h, d), mat(color), 0, h / 2, oz, g); return g; };
    const L = S.lighthouse; const lighthouse = piece('dalmaru.lighthouse_choseung', L.x, heightAt(L.x, L.z), L.z, 0, box(4, 14, 4, 0xf4f1ea), false, (entry) => { if (entry) lighthouse.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.name === 'glow' && !beacon.glows.includes(m)) { m.emissive?.set(0xffd98a); beacon.glows.push(m); } }); });
    // S2 섬 이야기 (assets 80): the little door at the lighthouse's foot (its origin and turn) and the box by it -- seen once
    // 가람's 3장 found it, its door open after my last chapter; the lamp beats 「달·마·루」 at night (「어·서·와」 after)
    { // (총괄 검토: the lamp seen from the island -- a soft halo round it, 13 m up, on with the beat; additive, never hiding anything)
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(0.25, 'rgba(255,214,140,0.75)'); r.addColorStop(1, 'rgba(255,190,90,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      beacon.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false, toneMapped: false }));
      beacon.halo.scale.set(12, 12, 1); beacon.halo.position.set(0, 13.2, 0); lighthouse.add(beacon.halo);
    }
    beacon.hatch = piece('story.lighthouse_hatch', L.x, heightAt(L.x, L.z), L.z, 0, new THREE.Group(), false, () => applyStoryScene());
    const foot = new THREE.Group(); foot.position.set(0.75, 0, -4.15); foot.rotation.y = Math.PI; beacon.hatch.add(foot); assets.attach('story.lantern_box', foot, new THREE.Group());
    applyStoryScene();
    solids.push(...T.structureSolids()); // (the shared circles: the islanders' routes keep off them too)
    piece('dalmaru.pier_dalkkeut', S.pier.x, S.pier.y, S.pier.z, S.pier.yaw, box(3.6, 0.2, 20, 0xc58b5a, 10), true);
    /* (1.10.409 assets 172: both docks the wide one -- a 22 x 4 m float and its unloading arm) */
    piece('dalmaru.dock_boat_wide', S.dock.x, S.dock.y, S.dock.z, S.dock.yaw, box(22, 0.15, 4, 0xc58b5a), true);
    if (S.dock2) piece('dalmaru.dock_boat_wide', S.dock2.x, S.dock2.y, S.dock2.z, S.dock2.yaw, box(22, 0.15, 4, 0xc58b5a), true); // (1.10.389 N3-a 별마루섬 부두: the same, its gangway east)
    /* (1.10.399 assets 168 dock_dest_board, 에셋 검사 2회차: where each dock's boat goes -- its `plate` both faces (the back's u turned round) the words,
       drawn as the taxi stops' signs; its two posts block (T.structureSolids), a stand-in box over each) */
    const destBoard = (text, bx, by, bz, yaw) => {
      const c = document.createElement('canvas'); c.width = 780; c.height = 250; const x = c.getContext('2d'); x.fillStyle = '#fff6e3'; x.fillRect(0, 0, 780, 250); x.strokeStyle = '#8a6b45'; x.lineWidth = 12; x.strokeRect(6, 6, 768, 238);
      x.fillStyle = '#4a3828'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 112px sans-serif'; x.fillText(text, 390, 132);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
      const fb = new THREE.Group(); for (const s of [-0.75, 0.75]) mesh(new THREE.BoxGeometry(0.28, 1.0, 0.28), mat(0x8a6440), s, 0.5, 0, fb); mesh(new THREE.BoxGeometry(1.56, 0.5, 0.08), mat(0xfff6e3), 0, 1.85, 0, fb);
      const g = piece('dalmaru.dock_board', bx, by, bz, yaw, fb, false, () => g.traverse((o) => { if (o.isMesh && [].concat(o.material).some((m) => m?.name === 'dest_plate')) o.material = face; })); return g;
    };
    for (const b of T.DOCK_BOARDS || []) destBoard(b.text, b.x, heightAt(b.x, b.z), b.z, b.yaw);
    /* (1.10.409 assets 172 §5 「표지판 따로」: on each float's shore edge, facing whoever comes down the gangway -- 「타는 곳」 by the boarding berths,
       「내리는 곳」 by the arm (no arrow: the plate's two faces show one picture, an arrow would point wrong from the sea side)) */
    for (const D of [S.dock, S.dock2]) { if (!D) continue; const c = Math.cos(D.yaw); const s = Math.sin(D.yaw);
      for (const [mx, mz, text] of [[-3, -1.5, '타는 곳'], [5, -1.5, '내리는 곳']]) { const bx = D.x + mx * c + mz * s; const bz = D.z - mx * s + mz * c; const g = destBoard(text, bx, D.y + 0.15, bz, D.yaw); if (g) g.userData.onDeck = true; /* (on the float's deck, not the sea's bottom: dalmaru-walk's floating check) */
        for (const k of [-0.75, 0.75]) solids.push({ x: bx + k * c, z: bz - k * s, r: 0.2 }); } }
    // the stairs: its model runs along local -x from its foot; the low wall on its open side (and its back, the stone
    // under the steps) are walked round, its ends are open
    const st = T.STAIRS; const stairs = new THREE.Group(); const flights = new THREE.Group(); stairs.add(flights);
    for (let u = 0; u < st.len; u += 1) { const y = T.heightAt(st.x + st.ux * (u + 0.5) + st.nx * 1.7, st.z + st.uz * (u + 0.5) + st.nz * 1.7) - S.stairs.base; mesh(new THREE.BoxGeometry(1, Math.max(0.1, y), 3), mat(0xc9bfae), -(u + 0.5), y / 2, 1.7, flights); }
    stairs.position.set(S.stairs.x, S.stairs.base, S.stairs.z); stairs.rotation.y = S.stairs.yaw; scene.add(stairs); assets.attach('dalmaru.stairs_ridge', stairs, flights);
    // (묶음 1: its sides each in one face, under the steps' edge -- each step showed its own side, a row of planks)
    const side = new THREE.Shape(); side.moveTo(0, 0);
    for (let u = 0; u <= st.len + 1e-6; u += 0.5) side.lineTo(-u, Math.max(0, T.heightAt(st.x + st.ux * u + st.nx * 1.7, st.z + st.uz * u + st.nz * 1.7) - S.stairs.base - 0.05));
    side.lineTo(-st.len, 0); side.lineTo(0, 0);
    const sideGeo = new THREE.ShapeGeometry(side); const sideMat = mat(0xc9bfae, { side: THREE.DoubleSide });
    for (const z of [st.w1 + 0.04, st.w0 - 0.04]) mesh(sideGeo, sideMat, 0, 0, z, stairs); // (and its cliff side: the stairs run straight, the cliff curves away from their middle)
    // 영웅마루's niches: the frame stands out of the cliff, its foot walked round; an empty one says what it waits for
    for (const [k, n] of (T.NICHES || []).entries()) {
      const g = piece('dalmaru.niche_hero', n.x, heightAt(n.x, n.z), n.z, n.yawToCentre, box(0.85, 1.28, 0.22, 0xcfc6b6, 0.04)); g.scale.setScalar(n.m);
    } /* (an empty one's plaque: showStatues) */
    // 툇마루섬: the players' houses (묶음 4 내 집) -- the board at the way in says where one applies (assets: the notice board's look)
    const I = T.dalmaru.ISLE; const post = new THREE.Group(); mesh(new THREE.BoxGeometry(2.2, 1.2, 0.12), mat(0xe9d8b4), 0, 1.5, 0, post); for (const x of [-0.9, 0.9]) mesh(new THREE.BoxGeometry(0.12, 1.6, 0.12), mat(0x8a6a48), x, 0.8, 0, post);
    if (T.STREET_Z) { // (v1.10.230 울타리 마을: on the isle where the way down starts, and at the village's street where it comes in)
      blockSign(signboard('stand', '울타리 마을 ↓', scene, -23.5, heightAt(-23.5, 150), 150, 0));
      blockSign(signboard('stand', '울타리 마을', scene, -24.5, heightAt(-24.5, T.STREET_Z - 6), T.STREET_Z - 6, 0));
    }
    if (T.ANCIENT?.sign) { const s = T.ANCIENT.sign; blockSign(signboard('stand', `${T.ANCIENT.name} · 천 년 된 거목`, scene, s.x, heightAt(s.x, s.z), s.z, s.yaw)); } /* (1.10.367 N1b §8: at its clearing's edge, read from the forest loop) */
    { const SZ = I.z - 8.3; /* (T1 길 넓히기: 1 m further in, off the taxi road's walk -- dalmaru-island ISLE_SIGN_IN) */ piece('dalmaru.isle_sign', I.x - 4, heightAt(I.x - 4, SZ), SZ, 0, post); blockSign(signboard('stand', '툇마루섬 · 집터는 관공서에서 신청', scene, I.x - 7.6, heightAt(I.x - 7.6, SZ), SZ, Math.PI)); /* (361 문제 기록 70b45159 「길에서 반대편을 향하고 있어서」: its words to the taxi road) */ } // (2회차 15: beside the trunk walk, clear of the cross walk; 간판 beside the board)
    // 묶음 1 대청마당 바닥 (assets 59): the disc, ring and kerbs walked over, just above the paving (the kerbs one batch);
    // the channels and gardens walked round (dalmaru-island's pavingSolids)
    if (T.paving) {
      const V = T.paving(); const y = T.dalmaru.PLAZA.h + 0.035; const none = () => new THREE.Group();
      piece('plaza.medallion', V.disc.x, y, V.disc.z, 0, none(), true); piece('plaza.band_ring', V.disc.x, y, V.disc.z, 0, none(), true);
      for (const k of V.corners) piece('plaza.curb_corner', k.x, y - 0.015, k.z, k.yaw, none(), true);
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(3.98, 0.14, 0.36).translate(0, 0.07, 0), mat(0xc9bfae), V.curbs.length); const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const up = new THREE.Vector3(0, 1, 0); const one = new THREE.Vector3(1, 1, 1);
      const matrices = V.curbs.map((k, i) => { m4.compose(new THREE.Vector3(k.x, y - 0.015, k.z), q.setFromAxisAngle(up, k.yaw), one); im.setMatrixAt(i, m4); return m4.clone(); });
      im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im);
      assets.batch('plaza.curb', [{ x: V.disc.x, z: V.disc.z, parent: scene, procedural: [im], matrices, colors: null, shadow: false }]);
      for (const ch of V.channels) piece(ch.end ? 'plaza.channel_end' : 'plaza.channel', ch.x, y, ch.z, ch.yaw, ch.end ? box(2, 0.34, 2, 0xd8d0c2) : box(4, 0.2, 1.3, 0xd8d0c2));
      for (const g of V.gardens) {
        // (v1.10.253 탑 자리 옮기기: 사용자 「그 화단에 있는 나무는 없애」 → 「따로 만들게 해서 병합해」) the long garden under 기록의 탑:
        // assets 104's 나무 없는 긴 화단 (and no flowers under the podium); the other gardens as ever
        const R = T.RECORD_TOWER; const B = T.AUCTION_BOARD; const under = (R && Math.hypot(g.x - R.x, g.z - R.z) < 3) || (B && Math.hypot(g.x - B.x, g.z - B.z) < 3); /* (437 34141e35: and the 벼룩시장 board's) */
        const p = piece(under ? 'plaza.garden_long_bare' : `plaza.garden_${g.kind}`, g.x, heightAt(g.x, g.z), g.z, 0, g.kind === 'round' ? box(6, 0.45, 6, 0x9fbf7f) : box(10, 0.45, 3.6, 0x9fbf7f));
        if (under) towerBed = p;
      }
    }
    const W = T.WATERFRONT;
    /* (316 ④: 물가 거리's rails, lamps and benches one batch a kind and square -- they were 39 models of their own) */
    const shore = (list) => list.map((p) => ({ x: p.x, y: heightAt(p.x, p.z), z: p.z, yaw: p.yaw || 0 }));
    propBatch('dalmaru.rail_waterfront', shore(W.rails), box(4.2, 1, 0.15, 0x8a6a48));
    propBatch('dalmaru.lamp_waterfront', shore(W.lamps), box(0.2, 4.4, 0.2, 0x4d5560));
    propBatch('dalmaru.bench_waterfront', shore(W.benches), box(1.8, 0.5, 0.5, 0xc58b5a));
  }
  const buildingSolids = solids.slice(firstBuildingSolid); // facilities, keepers' stands, the reserved lot, the houses
  const train = trainScene({ scene, assets, solids, vcMat, signboard }); // v1.10.47 관광열차 (its steps are walked round)
  // v1.10.271 섬 택시: the two stops and every ride's car; SPACE by a stop asks (app: the fare, then 타기)
  const TX = globalThis.IslandTaxi; const taxiView = taxiScene({ scene, assets, mark: () => { const t = makeTag('빵!', null); t.scale.multiplyScalar(0.8); return t; }, tag: (text) => { const t = makeTag(text, null); t.scale.multiplyScalar(1.6); return t; } }); /* (294 7: the stop's 「돌아오는 중 · N초」, big) */
  const taxiParked = { at: null }; /* (403 #18: whether a car stands in a terminal's place -- set once the fleet is known, below) */
  for (const id of Object.keys(TX.STOPS)) {
    const s = TX.stopOf(id); doors[`taxi:${id}`] = { x: s.out.x, z: s.out.z, name: s.sign, mapName: '🚕 택시' };
    // v1.10.285 (사용자 「승강장이랑 택시 둘다 그냥 뚫고 지나다닐 수 있고」): the shelter (its roof 2.9 m along its own x) and the car
    // standing there (1.7 x 3.2 m) block -- three circles along the shelter, two along the car; the car's door side left clear
    const sh = s.shelter; for (const k of [-0.8, 0, 0.8]) solids.push({ x: sh.x + Math.cos(sh.yaw) * k, z: sh.z - Math.sin(sh.yaw) * k, r: 0.7, taxi: true });
    /* (1.10.403 Codex 391~400 #18: a place's two circles only while a car stands in it -- the one behind pulled up or gone, its place walked through) */
    for (const k of [-0.75, 0.75]) solids.push({ x: s.x + Math.sin(s.yaw) * k, z: s.z + Math.cos(s.yaw) * k, r: 0.9, taxi: true, off: () => taxiParked.at !== null && !taxiParked.at(id, 0) });
    { const b = TX.placeOf(id, 1); for (const k of [-0.75, 0.75]) solids.push({ x: b.x + Math.sin(b.yaw) * k, z: b.z + Math.cos(b.yaw) * k, r: 0.9, taxi: true, off: () => taxiParked.at !== null && !taxiParked.at(id, 1) }); } /* (1.10.391 N4-a: the second car's place behind) */
  }
  /* (1.10.392 N4-b) the road stops: SPACE by the sign (its name, 「택시 부르기」 or 타기 in app's window); the sign's post walked round (assets 163 [0, 0, 0.18]) */
  for (const id of Object.keys(TX.ROADSTOPS || {})) for (const side of [1, -1]) { const at = TX.curbOf(id, side).sign; doors[`taxi:${id}${side < 0 ? '#2' : ''}`] = { x: at.x, z: at.z, name: `🚕 택시 · ${TX.labelOf(id)}`, mapName: '🚕 택시' }; solids.push({ x: at.x, z: at.z, r: 0.2, taxi: true }); } /* (1.10.410 결정 65-3 A: both sides' signs -- the far one `#2`, the same stop) */
  // (v1.10.285) a car on its way or parked: I am put out of its box (0.85 + 0.35 across, 1.6 + 0.35 along) -- it never stops
  // for me (the same clock on every screen), so it pushes; walking islanders step 2 m to its right while it is within 5 m
  // v1.10.317 A3: a car standing or creeping by (the server's rate under half) eases me aside at 2.5 m/s -- not a shove; one
  // still at speed (on my screen before the server saw me) puts me out at once as before
  let pushAt = 0;
  function taxiPush(cars) {
    const p = me.root.position; const t = performance.now(); const dt = Math.min(0.1, Math.max(0, (t - pushAt) / 1000)); pushAt = t;
    for (const car of cars) {
      if (car.ghost) continue; /* (1.10.340 133A: see-through, it goes by -- no one pushed) */
      const dx = p.x - car.x; const dz = p.z - car.z; const al = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw); const ac = dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw);
      const HA = 1.2; const HL = 1.95; if (Math.abs(ac) >= HA || Math.abs(al) >= HL) continue;
      const pa = HA - Math.abs(ac); const pl = HL - Math.abs(al); const slow = (car.rate ?? 1) < 0.5;
      const spot = (nac, nal) => ({ x: car.x + nac * Math.cos(car.yaw) + nal * Math.sin(car.yaw), z: car.z - nac * Math.sin(car.yaw) + nal * Math.cos(car.yaw) });
      /* (317 A3: a slow car eases one to its side -- the side they are on, else the other -- not ahead of its nose down the road) */
      const to = (slow ? [spot(Math.sign(ac || 1) * HA, al), spot(-Math.sign(ac || 1) * HA, al)] : []).find((q) => walkable(q.x, q.z)) || spot(pa < pl ? Math.sign(ac || 1) * HA : ac, pa < pl ? al : Math.sign(al || 1) * HL);
      const nx = to.x; const nz = to.z;
      if (!walkable(nx, nz)) continue;
      const gx = nx - p.x; const gz = nz - p.z; const gap = Math.hypot(gx, gz); const k = !slow || gap < 1e-3 ? 1 : Math.min(1, (2.5 * dt) / gap);
      p.x += gx * k; p.z += gz * k; p.y = heightAt(p.x, p.z);
    }
  }
  // the walker's step aside now: off the car's way (to 2 m from its middle line, the side they are on, else the other, if walkable),
  // else none. v1.10.317 A4: for a car coming at them -- up to 12 m before its middle (it never waits for an islander: they
  // make room in time), 2.5 m behind -- not for one beside or gone by; the step taken at a walk (asideStep)
  function asideOf(w, cars) {
    for (const car of cars) {
      if (!car.running) continue;
      const dx = w.x - car.x; const dz = w.z - car.z; const al = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw); const ac = dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw);
      if (al < -2.5 || al > 12 || Math.abs(ac) > 2.2) continue;
      const need = 2 - Math.abs(ac); if (need <= 0) continue;
      for (const side of ac >= 0 ? [1, -1] : [-1, 1]) { const m = side === Math.sign(ac || 1) ? need : 2 + Math.abs(ac); const ox = Math.cos(car.yaw) * m * side; const oz = -Math.sin(car.yaw) * m * side; if (walkable(w.x + ox, w.z + oz)) return { x: ox, z: oz }; }
    }
    return { x: 0, z: 0 };
  }
  // (317 A4) the aside eased toward `want` at a walk, 1.4 m/s; true while it moves (the walker's legs go)
  function asideStep(c, want, dt) {
    c.aside ||= { x: 0, z: 0 }; const gx = want.x - c.aside.x; const gz = want.z - c.aside.z; const gap = Math.hypot(gx, gz);
    if (gap < 1e-3) return false; const k = Math.min(1, (1.4 * dt) / gap); c.aside.x += gx * k; c.aside.z += gz * k; c.asideYaw = Math.atan2(gx, gz); return gap > 0.05;
  }
  // v1.10.275 그래픽 시범: the patch west of the north path -- assets 106's plants and trees, blades of grass, wind and its own
  // tone (island-pilot-scene.js); pilotOn above
  const pilotPhone = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const pilotSoftware = /swiftshader|llvmpipe|softpipe|software/i.test(made.gpu || ''); /* (v1.10.276: no ambient occlusion without a GPU -- 8.4 → 2.4 fps in the measure) */
  const pilot = pilotOn ? pilotScene({ scene, assets, phone: pilotPhone, groundMaps: () => island.groundMaps() }) : null;
  let pilotCuts = []; let pilotCutsAt = 0;
  const pilotThings = (now) => { /* (no blade round a weed, an insect or an event's thing: 4 times a second) */
    if (now - pilotCutsAt < 250) return pilotCuts; pilotCutsAt = now; const out = []; const m = me.root.position;
    for (const w of weedById.values()) out.push(w);
    for (const b of insectList) if (Number.isFinite(b?.x)) out.push(b);
    for (const o of eventObjs.values()) { const p = o.root?.position; if (p) out.push({ x: p.x, z: p.z }); }
    /* (v1.10.284 G1: the grass is everywhere now -- the 24 nearest me, within its reach) */
    pilotCuts = out.map((t) => [Math.hypot(t.x - m.x, t.z - m.z), t]).filter(([d]) => d < 50).sort((a, b) => a[0] - b[0]).slice(0, 24).map(([, t]) => t); return pilotCuts;
  };
  const firstYardSolid = solids.length;
  const yard = townhallYard({ scene, assets, solids, vcMat, makeCharacter, dressUp, makeTag, fitTag, hall: buildingRoots.find((r) => r.userData.facility === 'townhall') }); // v1.10.41
  buildingSolids.push(...solids.slice(firstYardSolid).filter(s => !s.gate));
  yard.group.userData.building = true; yard.group.userData.occlusionAt = buildingRoots.find((r) => r.userData.facility === 'townhall')?.position; buildingRoots.push(yard.group); // (문제 기록 7: its walls fade too)
  doors.mayor = yard.door;
  dalmaruStructures(); // 달마루섬 2단계
  const decor = halloweenDecor({ scene, assets, solids, vcMat, PH, plazaLamps: PROPS.lamps, benches: PROPS.benches, spots: hwSpots, lampModel, keepClear: yard.route }); // v1.10.38
  // v1.10.5 기부 동상: last week's 1st (gold) and 2nd (silver) donors stand on the two plinths, in the look they had
  // when the week closed, with a small plate. Rebuilt only when the server sends a different pair.
  let statueList = []; let statueKey = '[]'; const statueRoots = []; const statueChars = [];
  const STATUE_SIZE = 2.6; // v1.10.30: the 1st donor's statue, in player heights (the 2nd is 70% of it)
  // 달마루섬 3단계 (docs/dalmaru-implementation-20261019.md 3): 영웅마루's niches (assets 55 niche.hero, 14·10·10·7·7·7·7 m) --
  // the 1st donor in the middle one, the 2nd and the contest winner either side, the rest 「곧 새겨질 자리」. Each statue
  // is the player as they look, frozen in a wave, then baked into one still mesh of one stone (one draw); a new carving
  // raises a little dust. The old plaza's plinths are not on this island.
  const NICHES = globalThis.IslandTerrain.NICHES || null;
  // 문제 기록 10 (2026-10-21 「원래처럼 색도 있는 동상으로」): the baked statue keeps each part's colour (its vertex colour
  // times its material's), a fifth of the way to stone -- still one mesh, one draw
  const STATUE_STONE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  const STONE_TINT = new THREE.Color(0xd8d0c2); const STONE_MIX = 0.2; const STATUE_LIFT = 0.006; // (a player's units)
  // (a week is its Monday, 'YYYY-MM-DD': its ISO week number -- the old 'W' form never came, so every plaque said 이번 주)
  const weekLabel = (week) => {
    const t = Date.parse(`${week}T00:00:00Z`); if (!Number.isFinite(t)) return '이번 주 ';
    const j4 = Date.UTC(new Date(t + 3 * 864e5).getUTCFullYear(), 0, 4); const w1 = j4 - ((new Date(j4).getUTCDay() + 6) % 7) * 864e5;
    return `제 ${1 + Math.round((t - w1) / (7 * 864e5))}주 `;
  };
  // 5회차 B2 7: the week's 낚시왕 and 제초왕 in the two 7 m niches either side of the contest's, rod in hand / pulling a weed
  // (경제 점검 ⑥-B: the week's 1st climber, 등반왕, in the next empty 7 m niche)
  const KING = { fishking: { niche: 3, name: '낚시왕', clip: 'fishWait', rod: true }, weedking: { niche: 4, name: '제초왕', clip: 'gather', at: 1.2 }, climbking: { niche: 5, name: '등반왕' } }; // (the weed up, standing: crouched, only the head showed over the plaque)
  const nicheOf = (st) => (st.king ? KING[st.king]?.niche : st.contest ? 2 : st.rank - 1);
  function bakeStone(c) { // the frozen model as one mesh in its root's frame
    c.root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(c.root.matrixWorld).invert(); const m = new THREE.Matrix4(); const v = new THREE.Vector3(); const col = new THREE.Color(); const geos = [];
    (c.assetRoot || c.body).traverseVisible((o) => {
      if (!o.isMesh || !o.geometry?.attributes.position) return;
      const src = o.geometry; const pos = src.attributes.position; const vc = src.attributes.color; const out = new Float32Array(pos.count * 3); const rgb = new Float32Array(pos.count * 3); const nout = new Float32Array(pos.count * 3); m.multiplyMatrices(inv, o.matrixWorld);
      const mats = [].concat(o.material); const matOf = (i) => { const g = src.groups.find((x) => i >= x.start && i < x.start + x.count); return mats[g?.materialIndex ?? 0] || mats[0]; };
      // the model's own (smooth) normals carried through the pose -- normals worked out afresh on the unshared triangles were
      // per face and made the hair and clothes a faceted patchwork once they had colours; hair and clothes also sit a few
      // millimetres off the skin so the layers never show through each other
      const nrm = src.attributes.normal; const lift = new Float32Array(pos.count).fill(STATUE_LIFT); const n0 = new THREE.Vector3(); const w = new THREE.Vector3();
      for (let k = 0; k < (src.index ? src.index.count : pos.count); k += 1) if (matOf(k)?.name === 'skin') lift[src.index ? src.index.getX(k) : k] = 0;
      const skin = (vec, i) => { if (o.isSkinnedMesh) o.applyBoneTransform(i, vec); return vec.applyMatrix4(m); };
      for (let i = 0; i < pos.count; i += 1) {
        v.fromBufferAttribute(pos, i); if (nrm) { w.copy(v).addScaledVector(n0.fromBufferAttribute(nrm, i), 1e-3); skin(w, i); }
        skin(v, i); if (nrm) { w.sub(v).normalize(); v.addScaledVector(w, lift[i]); nout.set([w.x, w.y, w.z], i * 3); }
        out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
      }
      const n = src.index ? src.index.count : pos.count; const tint = new Float32Array(n * 3); // (by index position: groups count indices)
      for (let k = 0; k < n; k += 1) { const i = src.index ? src.index.getX(k) : k; col.set(matOf(k)?.color ?? 0xffffff); if (vc) col.multiply({ r: vc.getX(i), g: vc.getY(i), b: vc.getZ(i) }); col.lerp(STONE_TINT, STONE_MIX); tint.set([col.r, col.g, col.b], k * 3); }
      let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nout, 3)); if (src.index) { g.setIndex(src.index.clone()); g = g.toNonIndexed(); }
      g.attributes.color.array.set(tint); if (!nrm) g.computeVertexNormals(); geos.push(g);
    });
    if (!geos.length) return null;
    const join = (name) => { const all = new Float32Array(geos.reduce((n, g) => n + g.attributes[name].array.length, 0)); let at = 0; for (const g of geos) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; } return new THREE.BufferAttribute(all, 3); }; // (no addon fetched for this -- an island without models loads none)
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', join('position')); geometry.setAttribute('color', join('color')); geometry.setAttribute('normal', join('normal')); for (const g of geos) g.dispose();
    const stone = new THREE.Mesh(geometry, STATUE_STONE); stone.castShadow = true; stone.receiveShadow = true;
    if (c.assetRoot) c.assetRoot.visible = false; c.body.visible = false; c.root.add(stone); return stone;
  }
  // 문제 기록 10 「이름이 너무 작아 멀리선 안 보여」: a statue's plate is twice a name tag near it and grows with the distance
  // past that, so it keeps about the same size on screen from anywhere 영웅마루 is seen; the fog does not swallow it
  // 문제 기록 2회차 7·17 (사용자 2026-10-21 「안내 문구는 정면에서만 보이는 명판(간판)으로, 어디서나 보이는 이름표는 필요
  // 없어」): a statue's name is a plaque on its plinth's front -- carved letters on a stone board, read from in front only
  // (v1.10.115's name tag that grew with the distance is gone). h: the board's height (m); facing yaw (its front, +z)
  const statuePlates = [];
  // letters on a board's face (its -Z), w x h at height y, the face at z -- a canvas texture, unlit by the back
  function boardText(text, w, h, y, z, [ground, ink] = ['#efe4cc', '#4a3a2a']) {
    const font = '800 72px Pretendard, "Malgun Gothic", system-ui, sans-serif'; const canvas = document.createElement('canvas'); canvas.width = Math.round((256 * w) / h); canvas.height = 256;
    const c = canvas.getContext('2d'); c.fillStyle = ground; c.fillRect(0, 0, canvas.width, canvas.height); c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    // (v1.10.222 총괄 검토 2: measured at the size it is drawn -- a long name stays inside its board; '\n': two lines)
    const lines = String(text).split('\n'); let size = Math.min(144, Math.floor(220 / lines.length)); c.font = font.replace('72px', `${size}px`);
    const widest = Math.max(...lines.map((l) => c.measureText(l).width)); size = Math.floor(size * Math.min(1, (canvas.width * 0.9) / widest)); c.font = font.replace('72px', `${size}px`);
    lines.forEach((l, k) => c.fillText(l, canvas.width / 2, canvas.height / 2 + 6 + (k - (lines.length - 1) / 2) * size * 1.1));
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; textures.push(texture);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, ...SIGN_PUSH })); face.position.set(0, y, z); face.rotation.y = Math.PI; face.userData.boardText = text; return face;
  }
  // 1.10.377 N2a 별마루섬's two signs (assets 136; places isle2-props.js): the reserve's board inside the gate with its title, the trail post at the
  // camp's edge with its three arrows' places -- the letters painted at the README's FACE spots, 1.5 mm in front of each board
  const isle2Signs = [];
  (() => {
    const P2 = globalThis.Isle2Props; if (!P2?.SIGN_RESERVE && !P2?.SIGN_TRAIL) return;
    const INK = ['#efe6cf', '#2f4a2c'];
    const place = (id, [x, z, yaw], standIn, faces) => {
      const g = new THREE.Group(); g.position.set(x, heightAt(x, z), z); g.rotation.y = yaw; scene.add(g);
      const v = new THREE.Group(); g.add(v); standIn(v); assets.attach(id, g, v);
      for (const [text, fx, fy, fz, ry, w, h] of faces) { const f = new THREE.Group(); f.position.set(fx, fy, fz); f.rotation.y = ry; f.add(boardText(text, w, h, 0, -0.0015, INK)); g.add(f); }
      g.userData.signboard = faces.map((k) => k[0]).join(' / '); isle2Signs.push(g); return g;
    };
    if (P2.SIGN_RESERVE) place('newisle.sign_reserve', P2.SIGN_RESERVE, (v) => { for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.14, 1.9, 0.14), mat(0x6b4a30), s * 0.66, 0.95, 0, v); mesh(new THREE.BoxGeometry(1.5, 0.6, 0.08), mat(0x3f5a3a), 0, 1.45, 0, v); },
      [['별마루섬 자연 구역', 0, 1.5, -0.061, 0, 1.2, 0.3]]);
    if (P2.SIGN_TRAIL) { const [x, z, yaw, names] = P2.SIGN_TRAIL; place('newisle.sign_trail', [x, z, yaw], (v) => { mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.6, 8), mat(0x6b4a30), 0, 0.8, 0, v); },
      [[names[0], 0.3, 1.4, -0.068, 0, 0.5, 0.12], [names[1], -0.294, 1.19, -0.092, (150 * Math.PI) / 180, 0.5, 0.12], [names[2], 0.227, 0.98, 0.207, (-55 * Math.PI) / 180, 0.5, 0.12]]); }
  })();
  // 1.10.377 N2a 별마루다리's people gate (assets 152 fence_gate: its leaf hinged at x -0.52, opened turning +Y): on its own with its nodes kept, the
  // leaf swinging open while anyone stands within 2.6 m of it and shut again after
  // (1.10.389 N3-a: and the 부두 문 by 별마루섬 부두 -- every gate in the list, the first 별마루다리's)
  /* (1.10.394 N4-c, assets 163 fence_gate_wide: 별마루다리's gate the taxi's now -- 4.4 m between its posts, no bar over, two leaves (leaf_l
     turning -1.45, leaf_r +1.45, both into the island), open while anyone is within 3.5 m or a taxi within 20 m; the ground inside cut for
     them (dalmaru-terrain gateCut). Still first in the list) */
  /* (1.10.413 S1 assets 174 fence_wicket: the camp's four people's wickets -- 1.2 m between posts at ±0.8, wings at ±1.0, one leaf `side` opening
     inward (-1.45) only while a person is within 2 m of its middle (side_way), never for a tiger; its stand-ins over its circles (dalmaru-walk)) */
  const isle2Gates = (globalThis.Isle2Props?.FENCE || []).filter((a) => /^fence_(gate|wicket)/.test(globalThis.Isle2Props.FENCE_KINDS[a[3]])).map((f) => {
    const kind = globalThis.Isle2Props.FENCE_KINDS[f[3]]; const road = kind === 'fence_gate_road'; const wide = road || kind === 'fence_gate_wide'; const wicket = /^fence_wicket/.test(kind);
    const g = new THREE.Group(); g.position.set(f[0], heightAt(f[0], f[1]), f[1]); g.rotation.y = f[2]; scene.add(g);
    const v = new THREE.Group(); g.add(v);
    if (wicket) {
      if (kind === 'fence_wicket_stone') { for (const x of [-0.735, 0.735]) mesh(new THREE.BoxGeometry(0.27, 2.5, 0.66), mat(0x8f8a7c), x, 1.25, 0, v); mesh(new THREE.BoxGeometry(0.84, 2.9, 0.84), mat(0x8f8a7c), 1.2, 1.45, 0, v); } /* (1.10.415 assets 175: the stone jambs and its pillar at +x) */
      else { for (const x of [-0.8, 0.8]) mesh(new THREE.BoxGeometry(0.36, 3.7, 0.36), mat(0x8a6440), x, 1.85, 0, v); for (const x of [-1.0, 1.0]) mesh(new THREE.BoxGeometry(0.4, 3.4, 0.3), mat(0x8a6440), x, 1.7, 0, v); }
      assets.attach(`byeolmaru.${kind}`, g, v); let open = 0; let leaves = []; let lookedAt = 0;
      return { g, at: { x: f[0], z: f[1] }, wide: false, road: false, wicket: true, open: () => open, sideOpen: () => [], step(dt, people) {
        const now = performance.now(); if (now - lookedAt > 1000) { lookedAt = now; leaves = []; g.traverse((o) => { if (o.name === 'side') leaves.push(o); }); }
        const near = people.some((p) => Math.hypot(p.x - f[0], p.z - f[1]) < 2); open += ((near ? 1 : 0) - open) * (1 - Math.exp(-dt * 6));
        for (const l of leaves) { l.rotation.y = -1.45 * open; l.updateMatrix?.(); l.matrixAutoUpdate = true; }
      } };
    }
    /* (1.10.408 assets 171 fence_gate_road, 결정 67-1 A: the car gate 5.4 m and a people's wicket either side -- its posts at ±2.9 · ±4.5 and wings at ±5.33,
       the stand-ins over their circles (dalmaru-walk)) */
    if (road) { for (const x of [-4.5, -2.9, 2.9, 4.5]) mesh(new THREE.BoxGeometry(0.36, 2.5, 0.36), mat(0x8a6440), x, 1.25, 0, v); for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(1.34, 2.2, 0.45), mat(0x8a6440), s * 5.33, 1.1, 0, v); }
    else { const px = wide ? 2.4 : 1.08; for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.24, wide ? 2.5 : 2.42, 0.24), mat(0x8a6440), s * px, wide ? 1.25 : 1.21, 0, v); if (!wide) mesh(new THREE.BoxGeometry(2.4, 0.16, 0.2), mat(0x8a6440), 0, 2.34, 0, v);
      if (wide) for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(1.16, 2.2, 0.45), mat(0x8a6440), s * 3.11, 1.1, 0, v); /* (its wings' stand-ins, over their circles: dalmaru-walk) */ }
    assets.attach(road ? 'byeolmaru.fence_gate_road' : wide ? 'byeolmaru.fence_gate_wide' : 'byeolmaru.fence_gate', g, v);
    /* (the wickets: each its own -- open only while a person is within 2 m of its way (side_way_l/_r, lx ∓3.7), never for a taxi or a tiger) */
    const sideAt = road ? [-3.7, 3.7].map((lx) => ({ x: f[0] + Math.cos(f[2]) * lx, z: f[1] - Math.sin(f[2]) * lx })) : [];
    let open = 0; const side = [0, 0]; let leaves = []; let lookedAt = 0; const reach = wide ? 3.5 : 2.6;
    return { g, at: { x: f[0], z: f[1] }, wide, road, open: () => open, sideOpen: () => side.slice(), step(dt, people, cars = []) {
      const now = performance.now(); if (now - lookedAt > 1000) { lookedAt = now; leaves = []; g.traverse((o) => { if (/^(leaf|leaf_l|leaf_r|side_l|side_r)$/.test(o.name)) leaves.push(o); }); }
      const ease = 1 - Math.exp(-dt * 6);
      const near = people.some((p) => Math.hypot(p.x - f[0], p.z - f[1]) < reach) || (wide && cars.some((c) => Math.hypot(c.x - f[0], c.z - f[1]) < 20)); open += ((near ? 1 : 0) - open) * ease;
      sideAt.forEach((w, k) => { const by = people.some((p) => Math.hypot(p.x - w.x, p.z - w.z) < 2); side[k] += ((by ? 1 : 0) - side[k]) * ease; });
      for (const l of leaves) { const o = l.name === 'side_l' ? side[0] : l.name === 'side_r' ? side[1] : open; l.rotation.y = (/_l$/.test(l.name) ? -1 : 1) * o * 1.45; l.updateMatrix?.(); l.matrixAutoUpdate = true; }
    } };
  });
  const isle2Gate = isle2Gates[0] || null;
  /* 1.10.414 S2 캠핑장 안 (사용자 결정 72 · 73, 검토 safe-zones-visible §2-2; assets 164 · 176 · 177): the office (176, 「관리소」 written on its `office_plate`,
     snow, its lamp at night), 164's hearth set (embers at night), three tents (land-v1) -- each on its own with its stand-ins over its circles
     (Isle2Props.CAMP2: what blocks is in its solids); 모락 (177) standing at the office's `keeper` (1.4, 0, -3.3), facing the fire, 「말 걸기」 */
  /* 1.10.416 S4 망루 (assets 178): on the ground at its middle, its stand-in the whole 6.8 m square over its guard rails; its stairs and deck walked by the
     island's own heights (IslandTerrain.onTower) */
  (() => { const W = globalThis.IslandTerrain.TOWER; const P2 = globalThis.Isle2Props; if (!W || !P2?.TOWER) return;
    const g = new THREE.Group(); g.position.set(W.x, W.base, W.z); g.rotation.y = W.yaw; scene.add(g); const v = new THREE.Group(); g.add(v); const B = P2.BOXES.lookout_tower;
    mesh(new THREE.BoxGeometry(B[0], B[1], B[2]), mat(0x8a6440), 0, B[1] / 2, 0, v); assets.attach('byeolmaru.lookout_tower', g, v); })();
  /* 1.10.423 다듬기 164 ④ 개울 돌 (assets 164 placements): 24 on the banks and mid-stream, each at the creek's water line there (its origin), turned along
     the flow and sized as placed; a bank stone's stand-in covers its round (Isle2Props.solids) */
  (() => { const P2 = globalThis.Isle2Props; const T = globalThis.IslandTerrain; if (!P2?.CREEK_STONES) return;
    for (const [x, z, yaw, k, s, r] of P2.CREEK_STONES) {
      const g = new THREE.Group(); g.position.set(x, T.creekWaterY ? T.creekWaterY(x, z) : heightAt(x, z), z); g.rotation.y = yaw; g.scale.setScalar(s); scene.add(g); const v = new THREE.Group(); g.add(v);
      const w = r > 0 ? (r * 2) / s : 0.8; mesh(new THREE.BoxGeometry(w, 0.4, w), mat(0x8a8478), 0, 0.1, 0, v); assets.attach(`byeolmaru.${P2.CREEK_KINDS[k]}`, g, v);
    } })();
  let campKeeper = null;
  (() => {
    const P2 = globalThis.Isle2Props; if (!P2?.CAMP2) return;
    const ID = { camp_office: 'byeolmaru.camp_office', camp_hearth_set: 'newisle.camp_hearth_set', tent_peaked: 'land.tent_peaked', tent_round: 'land.tent_round', tent_ridge: 'land.tent_ridge' };
    const COLOR = { camp_office: 0x8a6440, camp_hearth_set: 0x6f5a48, tent_peaked: 0xc8a46a, tent_round: 0x6f8f5a, tent_ridge: 0xb86a4a };
    const plateFace = () => { const c = document.createElement('canvas'); c.width = 512; c.height = 192; const x = c.getContext('2d'); x.fillStyle = '#f6ead0'; x.fillRect(0, 0, 512, 192); x.fillStyle = '#3f3426'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 104px sans-serif'; x.fillText('관리소', 256, 100);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; textures.push(tex); return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }); };
    for (const [x, z, yaw, k] of P2.CAMP2) {
      const kind = P2.CAMP2_KINDS[k]; const g = new THREE.Group(); g.position.set(x, heightAt(x, z), z); g.rotation.y = yaw; scene.add(g); const v = new THREE.Group(); g.add(v);
      const B = P2.BOXES[kind]; if (B) mesh(new THREE.BoxGeometry(B[0], B[1], B[2]), mat(COLOR[kind]), 0, B[1] / 2, B[3], v);
      if (kind === 'camp_hearth_set') for (const [bx, by, bz, w, h, d] of [[0, 0.7, 0, 1.6, 1.4, 1.6], [-1.55, 0.25, 0.2, 0.4, 0.5, 1.6], [0.2, 0.25, 1.55, 1.6, 0.5, 0.4]]) mesh(new THREE.BoxGeometry(w, h, d), mat(COLOR[kind]), bx, by, bz, v); /* (164 props164 boxes) */
      const face = kind === 'camp_office' ? plateFace() : null;
      assets.attach(ID[kind], g, v, face ? (entry) => { if (entry) g.traverse((o) => { if (o.isMesh && [].concat(o.material).some((m) => m?.name === 'office_plate')) o.material = face; }); } : undefined);
      if (kind !== 'camp_office') continue;
      const kx = x + Math.cos(yaw) * 1.4 + Math.sin(yaw) * -3.3; const kz = z - Math.sin(yaw) * 1.4 + Math.cos(yaw) * -3.3; const C = globalThis.IslandTerrain.dalmaru?.NEW_ISLE?.camp || { x: 259, z: 250 };
      queueMicrotask(() => { /* (the scene's own builders -- makeCharacter's -- all set up first) */
        const m = makeCharacter({ shirt: 0x5a6b3a, hair: 0x6a5a48, skin: 0xd8c8b0 }); m.root.position.set(kx, heightAt(kx, kz), kz); m.root.rotation.y = Math.atan2(C.x - kx, C.z - kz); scene.add(m.root);
        assets.dress(['character.walker.morak_work', 'character.npc'], m); m.headTop = 1.75; m.resident = 'morak'; m.root.userData.resident = 'morak';
        m.home = { x: kx, z: kz, yaw: m.root.rotation.y, id: 'camp:keeper' }; npcs.push(m); campKeeper = m;
      });
      { const d = Math.hypot(C.x - kx, C.z - kz) || 1; const dx = kx + ((C.x - kx) / d) * 1.2; const dz = kz + ((C.z - kz) / d) * 1.2; solids.push({ x: kx, z: kz, r: 0.4 }); doors['camp:keeper'] = { x: dx, z: dz, name: '모락 · 말 걸기' }; } /* (talked to from 1.2 m before him -- dalmaru-walk reaches it, not his own round) */
    }
  })();
  // 1.10.390 N3-b 자연 구역 탐방선 (island-boat.js; notes n3-plan §4-2, 사용자 결정 37): the four boats on the server's clock -- the same on every
  // screen -- the model (assets 134) at the waterline rocking a little, a captain at each wheel (결정 37-5: an islander's look and hat, each
  // boat's shirt its own colour; drawn within 40 m), the riders on its seats; within 180 m of me (the fog's far side)
  const BT = globalThis.IslandBoat; const boatSea = globalThis.IslandTerrain.dalmaru?.SEA ?? -0.6;
  let boatsState = null; let myBoat = null; let boatPlace = {}; let boatsAt = 0;
  /* 1.10.435 문제 기록 9fc80a32 「배 탈 때 순간이동」: on, not put there -- from where one stood across the float to the berth's step, through the
     boat's side gate (the one toward the float), down its middle and in front of the seat, then sat (3.4 m/s; the part on board in the boat's own
     frame, so a boat that goes meanwhile carries them along); 95bff217 「모자가 지붕을 뚫음」: the hat put away from the gate on (the roof 2.5 m
     over the deck), back once off, as in a taxi; mine and others' alike */
  const WALK_ON = BT?.WALK_ON ?? 3.36; /* (the server holds the boat for it: island-boat walkMsOf) */ const walkOns = new Map(); let meWalkedOn = 0; /* (CI 정리 결정 250 A: my walk-ons through a boat's gate -- the tests read it, not how often they looked) */ const PET_DECK = [2.9, 2.9, 2.2, 2.2]; /* (each seat's pet on the back deck: model z, the stern +4) */
  const boatOf = (id) => boatObjs.find((x) => x.id === id) || null;
  function seatOnBoat(c, mine) { if (mine) c.anim?.play?.('sitDown'); c.anim?.loop?.('sitIdle'); c.tailTucked = true; c.tuckTail?.(true); assets.hat?.(c, true); }
  function startWalkOn(c, bs) {
    const b = boatsState?.boats?.find((x) => x.id === bs.id); const o = boatOf(bs.id); const s = c.root.position;
    if (!b || !o?.pose || !BT.DOCKS[b.at] || !['hold', 'docked', 'back'].includes(b.phase)) return false; /* (seen first already out at sea: sat at once) */
    const e = BT.exitOf(b.at, b.berth); if (!BT.nearDock(b.at, s.x, s.z)) return false; /* (461 Codex P2-16: the server's own boarding region -- the far berth ~17 m off the landing side's pier is walked, not jumped) */
    const N = BT.NODES; const seat = N.seats[bs.seat]; const near = [-1, 1].map((k) => { const p = BT.worldOf(o.pose, [k * N.beam / 2, 0, N.gateZ]); return Math.hypot(p.x - e.x, p.z - e.z); });
    const k = near[0] < near[1] ? -1 : 1; const stand = seat[2] - 0.45; /* (in front of the seat -- the bow -Z) */
    walkOns.set(c, { id: bs.id, d: 0, t: performance.now(), on: false, pts: [{ w: [s.x, s.z] }, { w: [e.x, e.z] }, { m: [k * (N.beam / 2 - 0.2), N.gateZ], gate: true }, { m: [0, N.gateZ] }, { m: [0, stand] }, { m: [seat[0], stand] }] });
    return true;
  }
  /* (one frame on: true while still walking; at the end sat, false) */
  function stepWalkOn(c, dt) {
    const w = walkOns.get(c); if (!w) return false; const o = boatOf(w.id); const b0 = boatsState?.boats?.find((x) => x.id === w.id);
    const done = () => { walkOns.delete(c); seatOnBoat(c, c === me); return false; };
    if (!o?.pose || (!w.on && !['hold', 'docked', 'back'].includes(b0?.phase))) return done(); /* (the boat off before they were through its gate: sat) */
    const P = w.pts.map((q) => (q.w ? { x: q.w[0], y: heightAt(q.w[0], q.w[1]), z: q.w[1] } : BT.worldOf(o.pose, [q.m[0], BT.NODES.deck, q.m[1]])));
    const t = performance.now(); w.d += WALK_ON * Math.min(6, (t - (w.t ?? t)) / 1000); /* (#650 CI 네온: the clock from SPACE, and a slow frame's whole time -- up to past the server's walkMs) */ w.t = t; let left = w.d; /* (CI 정리 네온: by the clock, not the frame's dt capped at 50 ms -- the server holds the boat by the clock; at 3 fps one never reached the gate and was put on the seat when it sailed) */
    for (let i = 1; i < P.length; i += 1) { const a = P[i - 1]; const b = P[i]; const L = Math.hypot(b.x - a.x, b.z - a.z);
      if (left <= L && L > 1e-3) { const t = left / L; c.root.position.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); w.yaw = Math.atan2(b.x - a.x, b.z - a.z); c.targetYaw = w.yaw; return true; }
      left -= L;
      if (!w.on && w.pts[i].gate) { w.on = true; if (c === me) meWalkedOn += 1; w.pts = w.pts.slice(i); w.d = left; assets.hat?.(c, true); return stepWalkOn(c, 0); } /* (through the gate: on board -- the rest in the boat's own frame, so a boat that goes carries them; the hat away) */
    }
    return done();
  }
  /* (1.10.399 에셋 검사 2회차 「배 물결 자국」: two pale lines from the hull's sides back past the stern while it moves -- one canvas, a strip a side;
     lit, so darker at night) */
  const wakeTex = (() => { const c = document.createElement('canvas'); c.width = 32; c.height = 128; const x = c.getContext('2d');
    const along = x.createLinearGradient(0, 0, 0, 128); along.addColorStop(0, 'rgba(255,255,255,0)'); along.addColorStop(1, 'rgba(255,255,255,0.75)'); x.fillStyle = along; x.fillRect(0, 0, 32, 128);
    x.globalCompositeOperation = 'destination-in'; const across = x.createLinearGradient(0, 0, 32, 0); across.addColorStop(0, 'rgba(0,0,0,0)'); across.addColorStop(0.5, 'rgba(0,0,0,1)'); across.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = across; x.fillRect(0, 0, 32, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const wakeGeo = new THREE.PlaneGeometry(0.7, 14).rotateX(-Math.PI / 2).translate(0, 0, -7); /* (its bright end at z 0, fading back along -z) */
  const boatObjs = BT && globalThis.IslandTerrain.DOCK2 ? BT.createFleet({ now: 0 }).boats.map((b, k) => {
    const g = new THREE.Group(); g.visible = false; g.userData.noPhysics = true; /* (474: a boat, docked or sailing, is no wall -- docked it stood still, became a shape, and held me off its seat) */ scene.add(g); const v = new THREE.Group(); g.add(v);
    mesh(new THREE.BoxGeometry(3, 1.1, 8), mat(0xf1e6cf), 0, 0.15, 0, v); mesh(new THREE.BoxGeometry(3, 0.12, 4.2), mat(0x5f7f4a), 0, 2.55, 0.4, v); /* (the stand-in: hull and roof) */
    assets.attach('dalmaru.ferry', g, v);
    for (const s of [-1, 1]) { const n = plaque('자연 구역 탐방선', s * 1.52, 2.36, 0.75, s * Math.PI / 2, 0.17); g.add(n); } /* (assets 134 nameFACE: the cream boards each side under the roof's rim) */
    /* (1.10.435 문제 기록 7f7ee860: the boat as it is, no one at its wheel -- run unmanned; 결정 37-5's captains gone) */
    const wakeMat = new THREE.MeshStandardMaterial({ map: wakeTex, color: 0xeaf6ff, roughness: 1, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const wake = new THREE.Group(); wake.visible = false; scene.add(wake);
    for (const s of [-1, 1]) { const w = new THREE.Mesh(wakeGeo, wakeMat); w.position.set(s * 1.55, 0, 1.5); w.rotation.y = -s * 0.14; wake.add(w); } /* (opening outward a little) */
    return { id: b.id, k, g, pose: null, wake, wakeMat, wakeK: 0, last: null };
  }) : [];
  /* (399: a warm pool on each dock's boarding steps and across each long bridge's first planks at both ends, at night -- drawn, no real light) */
  { const wayGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd38a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const wayGlow = (geo, x, y, z, yaw) => { const m = new THREE.Mesh(geo, wayGlowMat); m.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ'); m.position.set(x, y, z); m.visible = wayDark; scene.add(m); wayLights.push(m); };
    if (BT && globalThis.IslandTerrain.DOCK2) { const lit = []; const disc = new THREE.CircleGeometry(0.8, 20);
      for (const id of Object.keys(BT.DOCKS)) for (let k = 0; k < BT.DOCKS[id].berths.length; k += 1) { const e = BT.exitOf(id, k); if (lit.some((q) => Math.hypot(q.x - e.x, q.z - e.z) < 1.2)) continue; lit.push(e); wayGlow(disc, e.x, heightAt(e.x, e.z) + 0.04, e.z, 0); } }
    const TT = globalThis.IslandTerrain; for (const b of TT.bridges || []) if (b.model) { const strip = new THREE.PlaneGeometry(b.w - 0.8, 0.8);
      for (const s of [-1, 1]) { const u = s * (b.half - 0.5); wayGlow(strip, b.x + b.ux * u, TT.deckAt({ b, u }) + 0.1, b.z + b.uz * u, Math.atan2(b.ux, b.uz)); } } }
  function stepBoats(dt, at) {
    const live = boatsState && mySpace === 'island'; const now = taxiNow(); const S = boatsState?.scale || 1;
    for (const o of boatObjs) {
      const b = live && boatsState.boats.find((x) => x.id === o.id); if (!b) { o.g.visible = false; o.pose = null; o.wake.visible = false; o.last = null; continue; }
      const p = BT.poseAt(b, now, S); const bob = Math.sin(now / 900 + o.k) * 0.04; o.pose = { x: p.x, z: p.z, yaw: p.yaw, y: boatSea + bob };
      o.g.position.set(p.x, boatSea + bob, p.z); o.g.rotation.set(Math.sin(now / 1300 + o.k) * 0.015, p.yaw, Math.sin(now / 1100 + o.k) * 0.02, 'YXZ');
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      { const sp = o.last && dt > 0 ? Math.hypot(p.x - o.last.x, p.z - o.last.z) / dt : 0; o.last = { x: p.x, z: p.z }; /* (399: the wake by its pace -- in and out as it eases, the slower stretch too) */
        const want = d < 120 && sp > 0.5 && p.wake !== false /* (409 결정 75: none astern or sideways) */ ? Math.min(1, sp / BT.FAST) : 0; o.wakeK += (want - o.wakeK) * Math.min(1, dt * 1.5);
        o.wake.visible = o.wakeK > 0.02; if (o.wake.visible) { o.wake.position.set(p.x, boatSea + 0.05, p.z); o.wake.rotation.y = p.yaw; o.wakeMat.opacity = 0.55 * o.wakeK; o.wake.scale.z = 0.5 + 0.5 * o.wakeK; } }
      o.g.visible = d < 180;
    }
    const seatOf = (bs) => { const o = boatObjs.find((x) => x.id === bs.id); return o?.pose ? BT.seatAt(o.pose, bs.seat) : null; };
    if (myBoat && live) { const b = boatsState.boats.find((x) => x.id === myBoat.id); if (b && b.n > myBoat.n) { const at = b.outAt || b.at; const e = BT.DOCKS[at] ? BT.exitOf(at, b.outAt ? b.outBerth : b.berth) : null; setMyBoat(null); if (e) { me.root.position.set(e.x, heightAt(e.x, e.z), e.z); correction = null; } } } /* (395 Codex 9: where it let me off -- it may have taken the next four and gone in the same tick) */ /* (let off: on the float at once -- the server's word follows with the next pose) */
    /* (1.10.398 에셋 검사 2회차 「승객 둘이 겹침·이름표 겹침」: the seats are the model's, 1.1 m apart -- the right-hand two's tags a little higher,
       so two side by side are read; back as it was once off) */
    const lift = (c, seat) => { const want = seat !== null && seat % 2 === 1; if (!c?.tag || Boolean(c.tagLift) === want) return; c.tagLift = want; fitTag(c); if (want) c.tag.position.y += 0.42; };
    if (myBoat && !stepWalkOn(me, dt)) { const s = seatOf(myBoat); if (s) { me.root.position.set(s.x, s.y, s.z); me.root.rotation.y = s.yaw; me.targetYaw = s.yaw; } }
    lift(me, myBoat && !walkOns.has(me) ? myBoat.seat : null);
    for (const [, o] of others) { if (o.boatSeat && !stepWalkOn(o.c, dt)) { const s = seatOf(o.boatSeat); if (s) { o.c.root.position.set(s.x, s.y, s.z); o.c.root.rotation.y = s.yaw; } } lift(o.c, o.boatSeat && !walkOns.has(o.c) ? o.boatSeat.seat : null); }
    /* (435 문제 기록 3faca5e1: a seated rider's pet on the boat's back deck, behind its owner's seat, facing the bow -- here, after the boat has
       moved this frame; stepPets leaves it be) */
    for (const [, p] of pets) { const o = p.boat && boatOf(p.boat.id); if (!o?.pose) continue; const sp = BT.NODES.seats[p.boat.seat];
      const q = BT.worldOf(o.pose, [sp[0], BT.NODES.deck, PET_DECK[p.boat.seat]]); p.c.root.position.set(q.x, q.y, q.z); p.c.root.rotation.y = o.pose.yaw + Math.PI + (p.c.yawOffset || 0); }
  }
  function setMyBoat(bs) {
    if (bs && Number.isInteger(bs.n) && bs.n < (boatsState?.boats?.find((b) => b.id === bs.id)?.n ?? -1)) bs = null; /* (474: an answer sent before the boat let me off -- its trip over: not back aboard) */
    const next = bs && Number.isInteger(bs.seat) ? { id: bs.id, seat: bs.seat, n: boatsState?.boats?.find((b) => b.id === bs.id)?.n ?? 0 } : null; if (Boolean(next) === Boolean(myBoat) && (!next || (next.id === myBoat.id && next.seat === myBoat.seat))) return;
    if (next && !myBoat) { keys.clear(); if (sitting) standUp?.(); trainChangedAt = Date.now(); if (!startWalkOn(me, next)) seatOnBoat(me, true); } /* (435 9fc80a32: walked on) */
    if (!next && myBoat) { walkOns.delete(me); assets.hat?.(me, false); /* (435 95bff217: the hat back once off) */ me.anim?.release?.(); /* (1.10.404 문제 기록 a720f494·78b5ccc5: let go, not held at idle -- off the boat one walked in the standing pose) */ me.tailTucked = false; me.tuckTail?.(false); trainChangedAt = Date.now(); }
    myBoat = next;
  }
  // (1.10.352 무게 ⑥ §9-2: a board taken down for good -- its texture, material and plane let go, and out of `textures`)
  function dropBoard(face) { if (!face) return; face.removeFromParent(); const m = face.material; const t = m?.map; if (t) { t.dispose(); const k = textures.indexOf(t); if (k >= 0) textures.splice(k, 1); } m?.dispose?.(); face.geometry?.dispose?.(); }
  function plaque(text, x, y, z, yaw, h) {
    const font = '800 64px Pretendard, "Malgun Gothic", system-ui, sans-serif';
    const probe = document.createElement('canvas').getContext('2d'); probe.font = font;
    const canvas = document.createElement('canvas'); canvas.width = Math.max(512, Math.ceil(probe.measureText(text).width) + 96); canvas.height = 128;
    const c = canvas.getContext('2d'); c.fillStyle = '#d9d2c2'; c.fillRect(0, 0, canvas.width, canvas.height); c.strokeStyle = '#9c927e'; c.lineWidth = 10; c.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
    c.fillStyle = '#3d362c'; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, canvas.width / 2, 68);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; textures.push(texture);
    const w = (h * canvas.width) / canvas.height; const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, ...SIGN_PUSH })); face.position.z = 0.03; g.add(face);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.05), mat(0xb8ad97)));
    g.userData.plaque = text; g.userData.w = +w.toFixed(2); statuePlates.push(g); return g;
  }
  let carvings = []; // the dust of a new carving (2.5 s)
  function carveDust(spot) {
    const n = 70; const pos = new Float32Array(n * 3); const vel = [];
    for (let i = 0; i < n; i += 1) { pos.set([spot.x + (Math.random() - 0.5) * spot.m * 0.5, heightAt(spot.x, spot.z) + Math.random() * spot.m * 0.8, spot.z + Math.random() * 1.5], i * 3); vel.push([(Math.random() - 0.5) * 1.2, -0.4 - Math.random(), (Math.random() - 0.2) * 1.2]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe9e2d4, size: 0.45, transparent: true, opacity: 0.85, depthWrite: false })); scene.add(pts);
    carvings.push({ pts, vel, t: 0 });
  }
  function stepCarvings(dt) {
    carvings = carvings.filter((d) => {
      d.t += dt; const a = d.pts.geometry.attributes.position.array;
      for (let i = 0; i < d.vel.length; i += 1) { a[i * 3] += d.vel[i][0] * dt; a[i * 3 + 1] += d.vel[i][1] * dt; a[i * 3 + 2] += d.vel[i][2] * dt; }
      d.pts.geometry.attributes.position.needsUpdate = true; d.pts.material.opacity = 0.85 * Math.max(0, 1 - d.t / 2.5);
      if (d.t < 2.5) return true; scene.remove(d.pts); d.pts.geometry.dispose(); d.pts.material.dispose(); return false;
    });
  }
  let statueWeek = null;
  function setStatues(list, week = statueWeek) {
    statueWeek = week;
    const all = Array.isArray(list) ? list : [];
    const next = [...all.filter((s) => s && !s.contest && !s.king && (s.rank === 1 || s.rank === 2)).slice(0, 2), ...all.filter((s) => s?.contest).slice(0, 1), ...all.filter((s) => s?.solo).slice(0, 1), ...Object.keys(KING).map((k) => all.find((s) => s?.king === k)).filter(Boolean)]; // (A4: and the contest's winner; B2: the kings)
    const key = JSON.stringify([week, next.map(({ rank, name, look, title, king, week: w, label, solo }) => [rank, name, look, title, king, w, label, solo])]); // (C3 ⑩: and the plate's contest name)
    if (key === statueKey) return;
    const id = (s) => JSON.stringify([s.rank, s.name, s.contest, s.king, s.solo]);
    const carved = NICHES && statueKey !== '[]' ? true : null; const before = new Set(statueList.map(id));
    statueKey = key; statueList = next;
    for (const c of statueChars.splice(0)) { occlusion.remove(c.root); assets.release(c); const i = buildingRoots.indexOf(c.root); if (i >= 0) buildingRoots.splice(i, 1); }
    statuePlates.length = 0;
    // (Codex 검토 P3: a plaque's own face -- its material and letters' texture -- let go too; the shared stone stays)
    const dropTexture = (t) => { if (!t) return; t.dispose(); const i = textures.indexOf(t); if (i >= 0) textures.splice(i, 1); };
    for (const r of statueRoots.splice(0)) { const own = Boolean(r.userData.plaque); /* (the statues' figures are the asset cache's: their materials stay) */ r.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (own && o.material?.map) { dropTexture(o.material.map); o.material.dispose(); } } if (o.isSprite) { dropTexture(o.material.map); o.material.dispose(); } }); r.parent?.remove(r); }
    // v1.10.30 기부 동상 (사용자 결정 2026-10-05): the donors as they look -- their own colours, hair, clothes and face, the
    // common-rig character when they have it (no gold or silver any more) -- at landmark size: the 1st STATUE_SIZE times
    // a player, the 2nd 70% of that, waving, frozen. Over everyone's heads they never stand in the way (the plinth's
    // circle is the walking limit); one that hides me from the camera fades like a building.
    contestPlinth.visible = !NICHES && next.some((st) => st.contest); soloPlinth.visible = next.some((st) => st.solo);
    if (NICHES) { // 영웅마루 (v1.10.238: the game contest's winner before the 게임관 on its own plinth)
      placeFree(next.filter((st) => st.solo));
      next.filter((st) => !st.solo).forEach((st) => {
        const spot = NICHES[nicheOf(st)]; if (!spot) return; const king = KING[st.king];
        const c = makeCharacter({ ...ME_BASE, look: st.look || {} }); const y = heightAt(spot.x, spot.z) + spot.m * 0.07;
        c.root.position.set(spot.x + Math.sin(spot.yawToCentre) * spot.m * 0.02, y, spot.z + Math.cos(spot.yawToCentre) * spot.m * 0.02); c.root.rotation.y = spot.yawToCentre; c.root.scale.setScalar(spot.m * 0.3);
        if (king) c.armR.rotation.x = -1.1; else c.armR.rotation.z = 2.4; c.stoneStatue = true; c.bornAt = performance.now(); c.statueClip = king?.clip; c.statueAt = king?.at;
        scene.add(c.root); statueRoots.push(c.root); statueChars.push(c); dressUp(c, st.look || {});
        if (king?.rod) { c.wantsRod = true; assets.hold(c, 'fishing.rod', 0, { key: 'rod' }); } // (baked with it once it is in the hand)
        const text = king ? `${weekLabel(st.week)}${king.name} ${st.name}` : st.contest ? `🏆 ${st.label || '주말 섬 대회'} 우승 ${st.name}` /* (E1: 토요일 낚시 대회) */ : `${weekLabel(statueWeek)}기부 ${st.rank}위 ${st.name}`;
        /* (361 문제 기록 0f995a22 「좀 묻혔어 등반왕 동상이」: the plaque stood at the feet' height before them -- lower and a little out) */
        const plate = plaque(text, spot.x + Math.sin(spot.yawToCentre) * 2, heightAt(spot.x, spot.z) + 0.42, spot.z + Math.cos(spot.yawToCentre) * 2, spot.yawToCentre, 0.7); scene.add(plate); statueRoots.push(plate);
        if (carved && !before.has(id(st))) carveDust(spot);
      });
      /* (361 문제 기록 a3933cc0 「없는 것도 지금 현재 잇는것 명패처럼 아래에 어떤 동상인지는 나오게」: every empty niche the plaque a statue has,
         whose place it is -- made once, shown while none stands there) */
      NICHES.forEach((n, k) => {
        const empty = !next.some((st) => nicheOf(st) === k);
        if (!nicheSigns[k]) { const whose = ['기부 1위', '기부 2위', '주말 섬 대회 우승', '낚시왕', '제초왕', '등반왕'][k] || '다음 동상'; nicheSigns[k] = plaque(`${whose} 자리 · 곧 새겨질 자리`, n.x + Math.sin(n.yawToCentre) * 2, heightAt(n.x, n.z) + 0.42, n.z + Math.cos(n.yawToCentre) * 2, n.yawToCentre, 0.7); statuePlates.pop(); scene.add(nicheSigns[k]); }
        nicheSigns[k].visible = empty;
      });
      return;
    }
    placeFree(next);
  }
  function placeFree(list) { // a statue on its own plinth (the donors' and contests' off 영웅마루; the game contest's anywhere)
    for (const st of list) {
      const spot = st.solo ? globalThis.IslandTerrain.SOLO_STATUE : st.contest ? globalThis.IslandTerrain.CONTEST_STATUE : STATUE_SPOTS[st.rank - 1]; if (!spot) continue; const ph = st.solo ? heightAt(spot.x, spot.z) : PH;
      const size = st.contest || st.solo ? STATUE_SIZE * 0.6 : st.rank === 1 ? STATUE_SIZE : STATUE_SIZE * 0.7;
      const c = makeCharacter({ ...ME_BASE, look: st.look || {} });
      const walk = globalThis.IslandTerrain.walkCurves.flatMap((w) => w.pts).reduce((p, q) => (Math.hypot(q[0] - spot.x, q[1] - spot.z) < Math.hypot(p[0] - spot.x, p[1] - spot.z) ? q : p)); // (toward the walk it is seen from -- not the old island's middle)
      c.root.position.set(spot.x, ph + 1.4, spot.z); c.root.rotation.y = Math.atan2(walk[0] - spot.x, walk[1] - spot.z) + 0.35; c.root.scale.setScalar(size);
      c.armR.rotation.z = 2.4; // a wave, frozen (the procedural character)
      scene.add(c.root); statueRoots.push(c.root); statueChars.push(c); c.root.userData.building = true; buildingRoots.push(c.root);
      dressUp(c, st.look || {});
      const face = Math.atan2(walk[0] - spot.x, walk[1] - spot.z); // (toward the walk, as the statue)
      const plate = plaque(st.contest || st.solo ? `🏆 ${st.label || (st.solo ? '섬 대회' : '주말 섬 대회')} 우승 ${st.name}` /* (v1.10.241: the 섬 대회 every day) */ : `${st.rank}위 ${st.name}`, spot.x + Math.sin(face) * 0.97, ph + 0.95, spot.z + Math.cos(face) * 0.97, face, 0.32); scene.add(plate); statueRoots.push(plate);
    }
  }

  // The player's character: a big head on a short body.
  const ME_BASE = { shirt: 0x7cb8ff, hair: 0x4a3326, skin: 0xffe0c4 };
  let me = makeCharacter(ME_BASE);
  me.root.position.set(SPAWN.x + (Math.random() - 0.5) * 3, 0, SPAWN.z + Math.random() * 0.8); // the plaza, a little apart from whoever arrived just before
  me.root.position.y = heightAt(me.root.position.x, me.root.position.z);
  scene.add(me.root); assets.dress('character.player', me);
  // v1.9.2: wear an avatar look and show a name tag; the character is rebuilt in place (position and facing kept).
  let myName = '';
  function setAvatar({ look = {}, name = '', title = null, champion = false, hoguking = false, delinquent = false } = {}) {
    const old = me; me = makeCharacter({ ...ME_BASE, look });
    me.tailTucked = old.tailTucked; me.noTuck = old.noTuck;
    me.root.position.copy(old.root.position); me.root.rotation.y = old.root.rotation.y; me.targetYaw = old.targetYaw;
    disposeCharacter(old); scene.add(me.root); assets.dress('character.player', me); dressUp(me, look);
    if (name) { me.tag = makeTag(name, delinquent ? null : title, champion, hoguking, delinquent); me.root.add(me.tag); fitTag(me); myName = name; }
    me.look = look; me.title = title; me.champion = Boolean(champion); me.hoguking = Boolean(hoguking);
  }

  // v1.10.89 상점 미리보기 (사용자 2026-10-17): my character in a look (mine with one item changed) on its own small canvas
  // -- a second renderer of its own (the island's is not touched), the same asset cache and wardrobe as on the island;
  // it turns slowly in Idle. Stood where I stand (the wardrobe's near/far band is measured from there), in its own scene.
  let tryOnView = null;
  function tryOn(canvas, look) {
    if (tryOnView?.canvas !== canvas) {
      tryOnClose();
      const phone = window.matchMedia?.('(pointer: coarse)').matches; // (bugs 12: a phone -- pixel ratio 1, no antialias, not turning by itself, drawn when it changes)
      let r; try { r = new THREE.WebGLRenderer({ canvas, antialias: !phone, alpha: true }); } catch { return false; }
      r.outputColorSpace = renderer.outputColorSpace; r.toneMapping = renderer.toneMapping; r.toneMappingExposure = renderer.toneMappingExposure;
      r.setPixelRatio(phone ? 1 : Math.min(2, window.devicePixelRatio || 1)); r.setSize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height, false);
      const s = new THREE.Scene(); s.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2.4));
      const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(2, 5, 4); s.add(sun); s.add(sun.target);
      const cam = new THREE.PerspectiveCamera(30, (canvas.clientWidth || canvas.width) / (canvas.clientHeight || canvas.height), 0.1, 50);
      // 3-1 꾸미기 창: it turns by itself until it is turned by hand (tryOnPose), zooms, and walks on the spot or stands
      const v = tryOnView = { canvas, renderer: r, scene: s, camera: cam, sun, c: null, key: '', yaw: 0.4, auto: !phone, dist: 5.4, walk: false, last: performance.now(), raf: 0, phone, dirty: true, drawnAt: -Infinity };
      const loop = (now) => {
        if (tryOnView !== v) return; if (!canvas.isConnected) { tryOnClose(); return; }
        const dt = Math.min(0.1, (now - v.last) / 1000); v.last = now; if (v.auto) v.yaw += dt * 0.7;
        const w = canvas.clientWidth; const h = canvas.clientHeight; // (the window's layout can change: phone turned, window resized)
        if (w && h && (w !== v.w || h !== v.h)) { v.w = w; v.h = h; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); v.dirty = true; }
        if (v.phone && !v.auto && !v.walk && !v.dirty && now - v.drawnAt < 500) { v.raf = requestAnimationFrame(loop); return; } // (a late model shows within half a second)
        if (v.c?.model) { // (묶음 2 가구 창고: a piece of furniture, framed by its size once it is in)
          v.c.root.rotation.y = v.yaw; const b = new THREE.Box3().setFromObject(v.c.root); const size = b.isEmpty() ? 1 : Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
          const p = v.c.root.position; const d = 1.2 + size * 2.2 * (v.dist / 5.4); const y = b.isEmpty() ? 0.5 : (b.min.y + b.max.y) / 2; cam.position.set(p.x, y + d * 0.25, p.z + d); cam.lookAt(p.x, y, p.z);
        } else if (v.c) {
          v.c.root.rotation.y = v.yaw; v.c.targetYaw = v.yaw;
          if (v.c.anim) v.c.anim.update(dt, v.walk ? SLOW_SPEED * 1.6 : 0); else animate(v.c, dt, v.walk, v.walk ? SLOW_SPEED * 1.6 : 0);
          const p = v.c.root.position; cam.position.set(p.x, 1.05 + v.dist * 0.05, p.z + v.dist); cam.lookAt(p.x, 1.05, p.z);
        }
        r.render(s, cam); v.drawnAt = now; v.dirty = false; v.raf = requestAnimationFrame(loop);
      };
      v.raf = requestAnimationFrame(loop);
    }
    const v = tryOnView; const key = JSON.stringify(look || {});
    if (key !== v.key) {
      v.key = key; v.dirty = true; if (v.c?.model) v.c.root.removeFromParent(); else if (v.c) disposeCharacter(v.c);
      const p = me.root.position;
      if (look?.model) { const root = new THREE.Group(); const stand = new THREE.Group(); mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), mat(0xcfc4b0), 0, 0.4, 0, stand); root.add(stand); root.position.set(p.x, 0, p.z); v.scene.add(root); assets.attach(look.model, root, stand); v.c = { root, model: look.model }; }
      else { v.c = makeCharacter({ ...ME_BASE, look }); v.c.root.position.set(p.x, 0, p.z); v.scene.add(v.c.root); dressUp(v.c, look || {}); }
      v.camera.position.set(p.x, 1.3, p.z + 5.4); v.camera.lookAt(p.x, 1.05, p.z); v.sun.position.set(p.x + 2, 5, p.z + 4); v.sun.target.position.set(p.x, 1, p.z);
    }
    return true;
  }
  // 3-1: the preview turned by hand (yaw: a view -- 0 its back to me, π its face; turn: a drag), zoomed (zoom: + nearer),
  // walking on the spot or standing (walk)
  function tryOnPose({ yaw = null, turn = 0, zoom = 0, walk = null } = {}) {
    const v = tryOnView; if (!v) return null;
    v.dirty = true;
    if (yaw != null) { v.yaw = yaw; v.auto = false; }
    if (turn) { v.yaw += turn; v.auto = false; }
    if (zoom) v.dist = Math.max(2.6, Math.min(8, v.dist - zoom));
    if (walk != null) v.walk = Boolean(walk);
    return { yaw: v.yaw, auto: v.auto, dist: v.dist, walk: v.walk };
  }
  // 3-1 꾸미기 창 「착용 전 → 착용 후」: a still picture of me in a look (a small renderer of its own, kept), facing the
  // front; `done(url)` comes at once and again once the models are in (they load a moment later)
  let shotView = null;
  function tryOnShot(look, done, { w = 150, h = 190 } = {}) {
    if (!shotView) {
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      let r; try { r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return false; }
      r.outputColorSpace = renderer.outputColorSpace; r.toneMapping = renderer.toneMapping; r.toneMappingExposure = renderer.toneMappingExposure; r.setSize(w, h, false);
      const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2.4)); const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(2, 5, 4); sc.add(sun);
      const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 50); cam.position.set(0, 1.3, 5.2); cam.lookAt(0, 1.0, 0);
      shotView = { canvas, renderer: r, scene: sc, camera: cam, seq: 0 };
    }
    const v = shotView; const seq = ++v.seq;
    if (v.c) { v.scene.remove(v.c.root); disposeCharacter(v.c); } // (one look at a time on its little stage)
    const c = v.c = makeCharacter({ ...ME_BASE, look }); c.root.position.set(0, 0, 0); v.scene.add(c.root); dressUp(c, look || {});
    const take = () => { if (v.seq !== seq) return; v.renderer.render(v.scene, v.camera); done(v.canvas.toDataURL('image/png')); };
    take(); setTimeout(take, 1600);
    return true;
  }
  /* 1.10.437 문제 기록 22f4502e 「인벤토리 가구도 다른 인벤토리처럼 동그라미 안에 그림」: a furniture model's still (it has no picture of its own --
     only the model), from the front and a little above, on a little stage of its own (one renderer, kept); one at a time, each kept by its model.
     `done(url)` once it is in -- null when it never came (the 🪑 stays) */
  let furnStage = null; const furnPics = new Map(); const furnQueue = []; let furnBusy = false;
  function furnShot(model, done) {
    if (!model) return false; if (furnPics.has(model)) { done(furnPics.get(model)); return true; }
    furnQueue.push([model, done]); pumpFurnShots(); return true;
  }
  function pumpFurnShots() {
    if (furnBusy || !furnQueue.length) return; const [model, done] = furnQueue.shift();
    if (furnPics.has(model)) { done(furnPics.get(model)); pumpFurnShots(); return; }
    if (!furnStage) {
      const S = 128; const canvas = document.createElement('canvas'); canvas.width = S; canvas.height = S;
      let r; try { r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { furnPics.set(model, null); done(null); return; }
      r.outputColorSpace = renderer.outputColorSpace; r.toneMapping = renderer.toneMapping; r.toneMappingExposure = renderer.toneMappingExposure; r.setSize(S, S, false);
      const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7a66, 2.4)); const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(3, 6, 5); sc.add(sun);
      furnStage = { canvas, renderer: r, scene: sc, camera: new THREE.PerspectiveCamera(30, 1, 0.05, 100) };
    }
    furnBusy = true; const v = furnStage; const g = new THREE.Group(); v.scene.add(g); let over = false;
    const finish = (timedOut = false) => {
      if (over) return; over = true; clearTimeout(late); let url = null;
      const box = new THREE.Box3().setFromObject(g);
      if (!box.isEmpty()) {
        const c = box.getCenter(new THREE.Vector3()); const r = Math.max(0.05, box.getSize(new THREE.Vector3()).length() / 2); const dist = (r / Math.sin((15 * Math.PI) / 180)) * 1.02;
        const dir = new THREE.Vector3(0.45, 0.5, 0.74).normalize(); v.camera.position.copy(c).addScaledVector(dir, dist); v.camera.near = Math.max(0.01, dist - r * 2); v.camera.far = dist + r * 2; v.camera.updateProjectionMatrix(); v.camera.lookAt(c);
        v.renderer.render(v.scene, v.camera); url = v.canvas.toDataURL('image/png');
      }
      assets.detach(g); v.scene.remove(g); if (url || !timedOut) furnPics.set(model, url); /* (443 Codex #18: a slow phone's 9 s out -- not kept as none: the next showing tries again) */ furnBusy = false; done(url); pumpFurnShots();
    };
    const late = setTimeout(() => finish(true), 9000); /* (never in: an empty stage -- no picture) */
    assets.attach(model, g, new THREE.Group(), (entry) => { if (entry) requestAnimationFrame(() => requestAnimationFrame(() => finish())); else finish(); }); /* (no model for it: at once) */
  }
  function tryOnClose() {
    const v = tryOnView; if (!v) return; tryOnView = null; cancelAnimationFrame(v.raf);
    if (v.c?.model) v.c.root.removeFromParent(); else if (v.c) disposeCharacter(v.c); v.renderer.dispose(); v.renderer.forceContextLoss?.();
  }

  // v1.9.3 V3: everyone else in the plaza. The server's snapshots move a target; each frame the character glides
  // toward it (so ~7 updates a second still look smooth) and plays the same walk/idle animation as mine.
  const others = new Map(); // id -> { c, target: { x, z, yaw, moving }, key }
  const OTHER_BASE = { shirt: 0x7cb8ff, hair: 0x4a3326, skin: 0xffe0c4 };
  function setOthers(list) {
    const seen = new Set();
    for (const p of list || []) {
      if (!p?.id) continue;
      seen.add(p.id);
      const key = JSON.stringify([p.look || {}, p.name, p.title || null, Boolean(p.champion), Boolean(p.hoguking), Boolean(p.delinquent)]);
      let o = others.get(p.id);
      if (o && o.key !== key) { // a new look or title: rebuild in place
        const pos = o.c.root.position.clone(); const yaw = o.c.root.rotation.y; const tucked = o.c.tailTucked; const noTuck = o.c.noTuck; disposeCharacter(o.c);
        o.c = makeCharacter({ ...OTHER_BASE, look: p.look || {} }); o.c.player = true; o.c.tailTucked = tucked; o.c.noTuck = noTuck; o.c.root.position.copy(pos); o.c.root.rotation.y = yaw; o.key = key;
        o.c.tag = makeTag(p.name || '', p.title || null, p.champion, p.hoguking, p.delinquent, Boolean(p.away)); o.away = Boolean(p.away); o.c.tag.material.fog = false; o.c.root.add(o.c.tag); fitTag(o.c); scene.add(o.c.root); assets.dress('character.player', o.c); dressUp(o.c, p.look || {});
      }
      if (!o) {
        const c = makeCharacter({ ...OTHER_BASE, look: p.look || {} }); c.player = true; // v1.10.37: seen from far (asset-loader wearMaterial)
        c.root.position.set(p.x, heightAt(p.x, p.z), p.z); c.root.rotation.y = p.yaw;
        c.tag = makeTag(p.name || '', p.title || null, p.champion, p.hoguking, p.delinquent, Boolean(p.away)); c.tag.material.fog = false; c.root.add(c.tag); fitTag(c); scene.add(c.root); assets.dress('character.player', c); dressUp(c, p.look || {});
        o = { away: Boolean(p.away), c, key, champion: Boolean(p.champion), track: createTrack(), follow: createFollower({ maxSpeed: 12 }) } /* (the fastest anyone goes: a bike with Shift, 2026-10-21) */; c.player = true; /* (1.10.352 186A: a player is never hidden by distance) */ others.set(p.id, o);
      }
      // v1.10.8: every pose goes into their track (stamped with the server time it was taken); the newest one and its
      // walking speed also feed my collision's look-ahead (v1.9.9)
      const now = performance.now();
      if (o.track.push({ t: p.t, x: p.x, z: p.z, yaw: p.yaw, moving: Boolean(p.moving) }, now)) {
        const latest = o.track.latest(); o.vel = latest.vel;
        const speed = Math.hypot(o.vel.x, o.vel.z); const cap = RUN_SPEED * 1.1; if (speed > cap) { o.vel.x *= cap / speed; o.vel.z *= cap / speed; }
        o.target = { x: p.x, z: p.z, yaw: p.yaw, moving: Boolean(p.moving) }; o.targetAt = now;
      }
      o.champion = Boolean(p.champion); o.hoguking = Boolean(p.hoguking); o.look = p.look || {};
      { /* (380 자리 비움: the server's word -- the pill on their name, drawn see-through, and walked through (otherCircles, the islanders' people)) */
        const away = Boolean(p.away);
        if (away !== Boolean(o.away)) { o.away = away; disposeTag(o.c.tag); o.c.tag = makeTag(p.name || '', p.title || null, p.champion, p.hoguking, p.delinquent, away); o.c.tag.material.fog = false; o.c.root.add(o.c.tag); fitTag(o.c); }
        if (away || o.ghosted) { awayLook(o.c, away); o.ghosted = away; } }
      setCarry(o.c, p.carry || null); // v1.10.32 운반
      // v1.10.44: their act -- sitting (the clips, on their seat), or a new wave or cheer
      if (p.act === 'sit' && p.seat) { takenSeats.set(p.seat, p.id); if (o.act !== 'sit') { o.c.anim?.play('sitDown'); o.c.anim?.loop?.('sitIdle'); o.c.tailTucked = true; o.c.tuckTail?.(true); } }
      else if (o.act === 'sit') { o.c.anim?.release?.(); if (!o.c.anim?.play('sitDown', { reverse: true })) o.c.anim?.play('standUp'); o.c.tailTucked = false; o.c.tuckTail?.(false); }
      if ((p.snack || null) !== (o.snack || null)) { o.snack = p.snack || null; snackLook(o.c, o.snack); } /* (1.10.325: their 크리스마스 마켓 snack) */
      if (p.act === 'pickaxe' && p.actN !== o.actN) { o.c.anim?.loop?.('pickaxeSwing'); if (p.actTarget) o.c.root.rotation.y = Math.atan2(p.actTarget.x - p.x, p.actTarget.z - p.z); } /* (1.10.323 채석장: their swings, then the putting down) */
      else if (o.act === 'pickaxe' && p.act !== 'pickaxe') { o.c.anim?.release?.(); o.c.anim?.play('pickaxeEnd'); }
      if (['gather','pickup','pickFruit'].includes(o.act) && !['gather','pickup','pickFruit'].includes(p.act)) { o.c.anim?.finishOnce?.(); assets.letGo(o.c,'fruit'); }
      if (['gather','pickup','pickFruit'].includes(p.act) && p.actN !== o.actN) { o.c.anim?.play(p.act,{ms:p.actMs,hold:true,elapsed:Math.max(0,(Date.now()+serverOffset-p.actAt)/1000)}); if (p.actTarget) o.c.root.rotation.y=Math.atan2(p.actTarget.x-p.x,p.actTarget.z-p.z); }
      remoteEmote(o, p); /* (v1.10.263: the game's wave·cheer·nod·clap·bow and emote:<id>, with the face and mark near) */
      remoteXmas(o, p); /* (1.10.334 썰매·눈싸움) */ remoteFish(o, p); remoteShow(o, p); remoteNet(o, p); // v1.10.89 · v1.10.257 자랑 · v1.10.260 곤충 손맛
      if (p.act?.startsWith('show:') && p.act !== o.act) playShow(o.c, p.act.slice(5)); // v1.10.92 잡화점: their firework, balloon or bubbles
      for (const [seat, id] of takenSeats) if (id === p.id && (p.act !== 'sit' || p.seat !== seat)) takenSeats.delete(seat);
      o.collect = p.actTarget ? {target:p.actTarget,at:p.actAt} : null; o.act = p.act || null; o.actN = p.actN || 0; o.seat = p.seat || null;
      // v1.10.47: riding the train -- drawn on their seat by the same clock (the server only says which train and seat)
      const ride = p.ride && Number.isInteger(p.ride.id) && Number.isInteger(p.ride.seat) && R.TRAINS.some((t) => t.id === p.ride.id) && R.SEATS[p.ride.seat] ? { id: p.ride.id, seat: p.ride.seat } : null;
      if (ride && !o.ride) { o.c.anim?.loop?.('rideLook') || o.c.anim?.loop?.('sitIdle'); o.c.noTuck = true; o.c.tailTucked = true; o.c.tuckTail?.(true); }
      if (!ride && o.ride) { o.c.noTuck = false; o.c.anim?.release?.(); o.c.tailTucked = false; o.c.tuckTail?.(false); }
      // (v1.10.160: onto a station's platform or off it -- not from or onto the train -- the lift ride drawn, as mine, from where
      // they were drawn; the first sight of them is where they are)
      const plat = p.platform || null;
      if (o.platform !== undefined && !ride && !o.ride && (plat?.station || null) !== (o.platform?.station || null)) {
        const station = plat?.station || o.platform.station; const q = plat ? R.platformClamp(plat.line, plat.station, p.x, p.z) : { x: p.x, y: heightAt(p.x, p.z), z: p.z };
        o.liftRide = liftRideOf(station, o.c.root.position.clone(), q);
      }
      o.ride = ride; o.platform = plat; o.space = p.space || 'island'; o.home = p.home || null; // v1.10.84 (묶음 4: which house)
      { /* (v1.10.271 섬 택시: their ride, drawn by the same road and clock -- seated in its car) */
        const tx = p.taxi && (TX.STOPS[p.taxi.from] || TX.ROADSTOPS?.[p.taxi.from]) && Number.isFinite(p.taxi.startedAt) ? { from: p.taxi.from, startedAt: p.taxi.startedAt, ...(Number.isFinite(p.taxi.runMs) ? { runMs: p.taxi.runMs } : {}), ...roadClockOf(p.taxi) } : null; /* (317: the road's clock and wait as the server moves them) */
        if (tx && !o.taxi) { o.taxiClips = taxiClipsIn(o.c, tx); o.taxiOut = false; o.c.noTuck = true; o.c.tailTucked = true; o.c.tuckTail?.(true); assets.hat?.(o.c, true); /* (v1.10.285: the hat away in the car) */ }
        if (!tx && o.taxi) taxiOff(o.c);
        o.taxi = tx; }
      { /* (1.10.390 탐방선: their seat in a boat -- placed there each frame by stepBoats, sitting) */
        const bs = p.boat && Number.isInteger(p.boat.seat) ? { id: p.boat.id, seat: p.boat.seat } : null;
        if (bs && !o.boatSeat && !startWalkOn(o.c, bs)) seatOnBoat(o.c, false); /* (435: walked on as mine, from where they stood) */
        if (!bs && o.boatSeat) { walkOns.delete(o.c); assets.hat?.(o.c, false); o.c.anim?.release?.(); /* (404: the same on others' screens) */ o.c.tailTucked = false; o.c.tuckTail?.(false); }
        o.boatSeat = bs; }
      o.pet = p.pet || null; // B 47 반려동물
      o.run = Boolean(p.run); /* (1.10.387 펫 태우기: running, as they sent it) */
      o.bike = ['mint', 'red', 'sky', 'butter'].includes(p.bike) && (p.space || 'island') === 'island' ? p.bike : null; o.space = p.space || 'island'; // (자전거)
      { const held = TOOL_HOLD[p.held] && !o.bike && !String(p.act || '').startsWith('fish:') ? p.held : null; /* (fishing: the cast's own rod) */ if (held !== (o.held ?? null)) { o.held = held; holdLook(o.c, held); } } // (v1.10.236: their tool or thing to use, in hand)
    }
    for (const [id, o] of others) if (!seen.has(id)) { walkOns.delete(o.c); /* (443 Codex #13: one gone mid-walk-on -- not kept) */ disposeCharacter(o.c); others.delete(id); for (const [seat, who] of takenSeats) if (who === id) takenSeats.delete(seat); }
  }
  // v1.9.6: the server moved me out of someone (it saw an overlap my screen did not): glide there, through tryMove.
  let correction = null;
  function correctTo(x, z) {
    if (liftRide || riding || taxiRide || myBoat || sitting) return; /* (484 네온: seated, a late /plaza/state answer from where I stood no longer stands me up 0.9 m off the seat) (1.10.436 문제 기록 ca8229cf 「택시 타고 움직일 때 캐릭터가 엄청 떨려」: a ride sets where I am each frame -- not the server's word from the stop) */
    if (platform) { const q = R.platformClamp(platform.line, platform.station, x, z); me.root.position.set(q.x, q.y, q.z); correction = null; return; }
    const d = Math.hypot(x - me.root.position.x, z - me.root.position.z);
    if (mySpace === 'townhall') { const q = globalThis.IslandTerrain.roomClamp(x, z); if (d > 0.3) { me.root.position.set(q.x, ROOM.y, q.z); correction = null; } else if (d > 0.05) correction = q; return; } // v1.10.84
    if (mallRoom(mySpace) || mySpace === 'home' || mySpace === 'jail' || mySpace === 'museum' || mySpace === 'exchange' || mySpace === 'den') { const R = mallRoom(mySpace) || (mySpace === 'jail' ? jailRoom : mySpace === 'museum' ? museumRoom : mySpace === 'exchange' ? exchangeRoom : mySpace === 'den' ? denRoom : homeRoom); const q = R.clamp(x, z); if (d > 0.3) { me.root.position.set(q.x, R.ROOM.y, q.z); correction = null; } else if (d > 0.05) correction = q; return; } // v1.10.92, 묶음 2
    if (d > 0.3) { me.root.position.set(x, heightAt(x, z), z); correction = null; } // the server's word, at once (a short hop)
    else if (d > 0.05) correction = { x, z };
  }
  function stepCorrection(dt) {
    if (!correction) return;
    /* (436 ca8229cf: one caught as I got in was glided toward after the taxi had sat me each frame -- never reached, so all the way: I shook between
       the seat and the stop. A ride's seat is mine; the glide dropped) */
    if (taxiRide || riding || myBoat || liftRide) { correction = null; return; }
    const p = me.root.position; const k = Math.min(1, dt * 8);
    const nx = p.x + (correction.x - p.x) * k; const nz = p.z + (correction.z - p.z) * k;
    tryMove(nx, nz);
    if (Math.hypot(correction.x - p.x, correction.z - p.z) < 0.05) correction = null;
  }
  function stepOthers(dt) {
    stepCorrection(dt); stepRising();
    const now = performance.now();
    for (const o of others.values()) {
      // v1.10.8: drawn a little in the past between two real poses (even speed however the updates arrive), walking
      // on through a short gap, a changed path blended in by how far off it is, a warp at once (remote-motion.js)
      const p = o.c.root.position; const at = o.track.at(now); const f = o.follow;
      if (!at) continue;
      f.step(at, dt);
      const warped = Math.hypot(f.x - p.x, f.z - p.z) > 6;
      p.x = f.x; p.z = f.z;
      // v1.9.9: their glide never sinks into my character (the server already keeps the real positions apart; a late
      // snapshot would otherwise draw them inside me for a moment). Moving apart is never held back.
      const m = me.root.position; const dx = p.x - m.x; const dz = p.z - m.z; const d = Math.hypot(dx, dz);
      const min = playerRadiusAt(m.x, m.z) + playerRadiusAt(p.x, p.z);
      if (!warped && !o.platform && !o.ride && !platform && !riding && d < min && d < o.drawnGap - 1e-4) {
        const ux = d > 1e-4 ? dx / d : 0; const uz = d > 1e-4 ? dz / d : 1; const keep = Math.min(min, o.drawnGap);
        p.x = m.x + ux * keep; p.z = m.z + uz * keep; f.nudge(p.x, p.z);
      }
      o.drawnGap = Math.hypot(p.x - m.x, p.z - m.z);
      p.y = o.space === 'townhall' ? ROOM.y : mallRoom(o.space) ? mallRoom(o.space).ROOM.y : o.space === 'home' ? HOME.ROOM.y : o.space === 'jail' ? JAIL.ROOM.y : o.space === 'museum' ? MUS.ROOM.y : o.space === 'exchange' ? EX.ROOM.y : o.space === 'den' ? DEN.ROOM.y /* (1.10.459 문제 기록 ff5b6754 「파묻혀 보여」: the 도박장's floor too -- one there was drawn at the island's ground under it) */ : heightAt(p.x, p.z);
      o.c.root.visible = o.space === mySpace && (mySpace !== 'home' || o.home === (homeHere?.lot ? `${homeHere.lot.id}${homeHere.floor === 2 ? ':2' : ''}` : null)) && (mySpace !== 'museum' || MUS.roomOf(p.x, p.z, 3) === MUS.roomOf(m.x, m.z, 3)); /* (R8: the same floor; 254: the same museum room) */ // v1.10.84: the 민원실 and the island never show each other (묶음 4: nor two houses)
      // facing: the way they are drawn walking, and the server's facing once they stand
      o.c.targetYaw = f.speed > 0.8 && f.heading != null ? f.heading : at.yaw;
      if (o.collect && ['gather','pickup','pickFruit'].includes(o.act)) {
        o.c.targetYaw=Math.atan2(o.collect.target.x-p.x,o.collect.target.z-p.z);
        const t=(Date.now()+serverOffset-o.collect.at)/1000;
        if(o.act==='pickFruit' && t>=0.98 && t<1.48 && !o.c.holding?.fruit) assets.hold(o.c,'prop.harvest.fruit',0,{key:'fruit'});
        if(t>=1.48) assets.letGo(o.c,'fruit');
      }
      if (o.act === 'sit') { const s = SEATS.find((x) => x.id === o.seat); if (s) { p.x = s.x; p.z = s.z; p.y = (s.y ?? heightAt(s.x, s.z)) + SEAT_LIFT; o.c.targetYaw = s.anyDir ? at.yaw : s.yaw; } } /* (v1.10.189: a stool, the way they turned) */ // v1.10.44 (B 44: a room seat has its floor)
      if (o.liftRide) { const r = o.liftRide; const u = liftPath(r, p); if (liftRide?.station !== r.station) train.liftAt?.(r.station, p.y); /* (its car with them; mine first when I ride it) */ if (u === 1) o.liftRide = null; animate(o.c, dt, u < 0.2 || u > 0.8, 1.5); continue; }
      if (o.platform && !o.ride) { const q = R.platformClamp(o.platform.line, o.platform.station, p.x, p.z); p.set(q.x, q.y, q.z); animate(o.c, dt, f.speed > .4, f.speed); continue; }
      if (o.ride) { const q = R.seatAt(o.ride.id, o.ride.seat, trainNow()); p.set(q.x, q.y, q.z); o.c.root.rotation.y = q.yaw; o.c.targetYaw = q.yaw; animate(o.c, dt, false, 0); continue; } // v1.10.47
      if (remoteSled(o)) { animate(o.c, dt, false, 0); continue; } /* (1.10.334: on the sled hill's run) */
      { const w = walkOns.get(o.c); if (w) { if (w.yaw != null) o.c.targetYaw = w.yaw; animate(o.c, dt, true, WALK_ON); continue; } } /* (435: walking onto a boat -- placed by stepBoats) */
      if (o.taxi) { const q = taxiView.seatOf(o.taxi, taxiNow()); if (q.phase === 'exit' && !o.taxiOut) { o.taxiOut = true; o.taxiClips = taxiClipsOut(o.c, o.taxi); } if (q.phase !== 'done' && (o.taxiClips || q.phase !== 'exit')) { p.set(q.x, q.y, q.z); o.c.root.rotation.y = q.yaw; o.c.targetYaw = q.yaw; animate(o.c, dt, false, 0); continue; } } // v1.10.271 (their getting in and out as mine)
      animate(o.c, dt, o.act !== 'sit' && f.speed > 0.4, o.act === 'sit' ? 0 : f.speed);
      bikeOf(o.c, o.bike, f.speed, dt); // (자전거: theirs too)
    }
  }
  // CI 3차 검토: t never goes back (the server keeps the newest pose by it) -- a better clock reading can move serverOffset back
  let poseT = 0; const poseClock = () => (poseT = Math.max(poseT + 1, Math.round(Date.now() + serverOffset)));
  const myRun = () => paceRun && !cycling && (keys.size > 0 || Boolean(stick)) && !isBlocked(); /* (1.10.387 펫 태우기: running as I mean it -- a slow frame's ground speed not asked) */
  const pose = () => ({ t: Number.isFinite(clockRtt) ? poseClock() : undefined, ...(myRun() ? { run: true } : {}), x: liftRide?.to.x ?? me.root.position.x, z: liftRide?.to.z ?? me.root.position.z, yaw: sitting ? sitting.yaw : me.root.rotation.y, moving: (keys.size > 0 || Boolean(stick)) && !isBlocked() && !riding && !liftRide && !sledRun, /* (5회차: the phone's stick walks too -- it said standing) */ act: myAct.act, actN: myAct.n, seat: myAct.seat, bike: cycling, held: mySpace === 'island' && !cycling ? heldTool : null }); // (v1.10.236: what is in my hand) // v1.10.44 act, 자전거

  // v1.10.30 공통 캐릭터: put a character in the common-rig look (island-assets wardrobeOf -> asset-loader wear) --
  // a player by their look (gender, the items worn, face, dyes), a keeper, visitor or islander in its own colours
  // (`spec`: the procedural colours it is made with) and a gender. Without a part for something worn (or without the
  // models) the procedural character stays as it is.
  function dressUp(c, look = {}, spec = null) {
    const hexOf = (n) => `#${Number(n).toString(16).padStart(6, '0')}`; // (called while the scene is still being built)
    const plan = globalThis.IslandAssets?.wardrobeOf?.(look, spec ? { tint: { shirt: hexOf(spec.shirt), hair: hexOf(spec.hair) }, hat: spec.hat ? hexOf(spec.hat) : null } : {});
    if (plan) assets.wear(c, plan);
  }
  // v1.10.213 주민 근무표 A: a post's islander in their own model (assets 84·83·88 -- no wardrobe over it, as the warden's), their
  // height for the tag and the bubble; false when the post has no islander yet (its old look stays)
  function dressResident(c, post, fallback = []) {
    const look = globalThis.IslandAssets?.residentLook?.(post); if (!look) return false;
    assets.dress([look.model, ...fallback, 'character.npc'], c); c.headTop = look.headTop; c.modelLean = look.lean ? (look.lean * Math.PI) / 180 : 0; c.resident = look.resident; c.root.userData.resident = look.resident; if (c.tag) fitTag(c); return true;
  }
  // v1.10.215 주민 근무표 C1 (gamecenter-notes docs/resident-roster-c-plan-20261031.md): today's table by Seoul's date (the same
  // on every screen and the server, island-roster.js) -- a rotating post's keeper in that day's islander, a walker at a counter
  // not walking, the 관공서's resting desk empty with its sign; looked at again every few seconds (a day turned while playing)
  const rosterToday = () => { const C = globalThis.IslandCalendar; const d = rosterOn && C && C.addDays(C.dayOf(Date.now() + serverOffset), rosterShift); return d && globalThis.IslandRoster ? globalThis.IslandRoster.rosterOf(d) : null; };
  const atCounter = (n) => Boolean(roster) && globalThis.IslandRoster.counterOf(n, roster.day) != null;
  // (대회 순위: 가락 out walking while the server sends him to the 대회 천막 or home from it -- a counter day too -- not while he stands at it)
  const contestHold = (n) => { const h = residentStates[n]?.hold; return h && String(h.eventId).startsWith('contest:') ? h : null; };
  const walksNow = (n) => (contestTent && n === contestTent.n ? !contestTent.keeper.root.visible && (Boolean(contestHold(n)) || rosterWalks(n)) : rosterWalks(n)); /* (v1.10.238: 가락 at the 대회 천막, not walking) */
  const rosterWalks = (n) => (roster ? globalThis.IslandRoster.walks(n, roster.day) : n < (globalThis.IslandCast?.WALKERS.length ?? 10)); // (C2 v1.10.216: everyone not at a post)
  function dressPost(c, post) {
    posted.set(post, c); const n = (roster ||= rosterToday())?.posts[post]; const look = n == null ? null : globalThis.IslandAssets?.lookOf?.(n);
    if (!look || c.postN === n) return Boolean(look);
    if (c.assetRoot || c.assetPending) assets.release(c); // (the look before: its keeper's own, or yesterday's islander)
    assets.dress([look.model, 'character.npc'], c); c.postN = n; c.headTop = look.headTop; c.modelLean = look.lean ? (look.lean * Math.PI) / 180 : 0; c.resident = look.resident; c.root.userData.resident = look.resident; if (c.tag) fitTag(c);
    return true;
  }
  const postName = (post) => { const n = roster?.posts[post]; return n == null ? null : globalThis.IslandCast?.RESIDENTS[n]?.name || null; };
  // (v1.10.283 총괄: the 민원실 desk's clerk named at its seat -- the islander keeping it (v1.10.288: 개명 too, 다래); none at a resting desk)
  function deskClerk(id) {
    const c = room?.clerks.find((k) => k.deskId === id); if (!c || !c.root.visible) return '';
    const n = c.resident ? globalThis.IslandCast?.RESIDENTS.findIndex((_, k) => globalThis.IslandAssets?.lookOf?.(k)?.resident === c.resident) : -1;
    return n >= 0 ? globalThis.IslandCast.RESIDENTS[n].name : '';
  }
  function setDesks() { // (총괄 ③: the resting desk's clerk away, 「오늘은 쉬어요」 over it -- its work at the desk beside it)
    if (!room || !roster) return; const { rest } = globalThis.IslandRoster.deskRest(roster.day);
    for (const c of room.clerks) if (c.desk) { c.root.visible = c.desk !== rest; if (c.restSign) c.restSign.visible = c.desk === rest; }
  }
  function setRoster(day) { const C = globalThis.IslandCalendar; rosterOn = Boolean(day && C); rosterShift = rosterOn ? Math.round((Date.parse(day) - Date.parse(C.dayOf(Date.now() + serverOffset))) / 86400000) : 0; rosterCheck = 0; }
  // C2 (총괄 C1 검토 1): the station's keeper of the day (철이, on a Sunday 반디) at the station whenever no story islander
  // stands there for a 부탁 (철이's week but a Sunday, or another week) -- talked to as one at a counter
  let stationKeeper = null;
  // v1.10.219 (총괄 #362 검토 「역 철이는 손님 쪽을 보게」): at the station the keeper faces the path beside it, where people come
  // by -- not the plaza behind it (the nearest way 2 m round; none that close: the plaza as before)
  function facePath(x, z) {
    const T = globalThis.IslandTerrain; let best = 0; let bd = Infinity;
    for (let k = 0; k < 24; k += 1) { const a = (k / 24) * TAU; const d = T.walkDist?.(x + Math.sin(a) * 2, z + Math.cos(a) * 2) ?? Infinity; if (d < bd) { bd = d; best = a; } }
    return bd < 0.5 ? best : Math.atan2(PLAZA_C.x - x, PLAZA_C.z - z);
  }
  function setStation() {
    const at = globalThis.IslandTerrain.VILLAGE?.stationmaster; if (!at) return;
    const n = roster?.posts.station; const taken = [...eventObjs].some(([k, o]) => k.startsWith('ev:quest_npc:') && o.npc?.root.visible && Math.hypot(o.root.position.x - at.x, o.root.position.z - at.z) < 3);
    const show = n != null && !taken;
    if (show && !stationKeeper) {
      const c = makeCharacter({ shirt: 0x34507e, hair: 0x3d2b1f, skin: 0xffdcbc }); c.root.position.set(at.x, heightAt(at.x, at.z), at.z); c.root.rotation.y = facePath(at.x, at.z); scene.add(c.root);
      c.home = { x: at.x, z: at.z, yaw: c.root.rotation.y, id: 'station:keeper' }; stationKeeper = c; npcs.push(c);
    }
    if (!stationKeeper) return;
    stationKeeper.root.visible = show;
    if (show) { dressPost(stationKeeper, 'station'); doors['station:keeper'] = { x: at.x, z: at.z, name: `${postName('station')} · 말 걸기` }; } else delete doors['station:keeper'];
  }
  // (문제 기록 1103 9) 느티 at the 정자 every day: his 부탁's week he is its figure (quest_npc); the other weeks this one
  // (한들 at the farm is every week's already)
  let pavilionKeeper = null;
  // v1.10.238 문제 기록 1103 7 대회 천막 (gamecenter-notes docs/issue-log-review-20261103.md 7-2): from 10 minutes before the
  // contest till half an hour after it, a tent beside the 대청마당 stall -- the event stall with a striped roof, a flag and
  // 「섬 대회 · ○○」 over it -- and 가락 before it under a star, its door `contest:tent`; the minimap marks it. Meanwhile 가락
  // walks nowhere else and his 거리 악단 figure stands down (one 가락 on the island).
  let contestTent = null; let tentMarks = [];
  // 대회 순위 (notes docs/contest-results-20261110.md 2): the tent stands all day while contests are on (`stands`); 가락 before it
  // only once he has walked there (the server's `contest:tent` hold, arrived) -- or, with no hold (the server could not send him),
  // for its hours as before; without him its sign is 「섬 대회 안내」
  function setContestTent(c) {
    const P = globalThis.IslandCalendar?.PLACES; const show = Boolean((c?.stands || c?.tent) && P?.tent);
    if (show && !contestTent) {
      const root = new THREE.Group(); root.position.set(P.tent.x, heightAt(P.tent.x, P.tent.z), P.tent.z); root.rotation.y = P.tent.yaw; scene.add(root);
      // (v1.10.241 assets 100) the tent's model -- its front -Z to the disc, 가락 at its `keeper`, the flags swayed, its `glow` lit at
      // night; the 238 stand-in (the stall, the striped roof) as its fallback
      const tentHold = new THREE.Group(); root.add(tentHold); const stand238 = new THREE.Group(); tentHold.add(stand238);
      { const stall = new THREE.Group(); stand238.add(stall); const fb = new THREE.Group(); mesh(new THREE.BoxGeometry(2.2, 1.0, 1.0), mat(0x7b5cc4), 0, 0.5, 0, fb); stall.add(fb); assets.attach('event.stall', stall, fb);
        for (const [x, z] of [[-1.25, -0.75], [1.25, -0.75], [-1.25, 0.75], [1.25, 0.75]]) mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 8), mat(0xe8e0d0), x, 1.5, z, stand238);
        const roof = new THREE.Group(); roof.position.y = 3; stand238.add(roof);
        for (let k = 0; k < 8; k += 1) { const m = mesh(new THREE.ConeGeometry(1.95, 1.1, 8, 1, true, (k * Math.PI) / 4, Math.PI / 4), mat(k % 2 ? 0xf4efe6 : 0xc8463c, { side: THREE.DoubleSide }), 0, 0.55, 0, roof); m.rotation.y = Math.PI / 8; }
        mesh(new THREE.CylinderGeometry(1.98, 1.98, 0.2, 24, 1, true), mat(0xd9a520, { side: THREE.DoubleSide, metalness: 0.4, roughness: 0.45 }), 0, 0.02, 0, roof); }
      let flags = []; const glows = []; assets.attach('event.contest_tent', tentHold, stand238, (entry) => { flags = entry ? ['flag_L', 'flag_R'].map((id) => tentHold.getObjectByName(id)).filter(Boolean).map((o) => ({ o, z: o.rotation.z })) : []; glows.length = 0; if (entry) tentHold.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.name === 'glow' && !glows.includes(m)) { m.emissive?.set(0xffc46b); glows.push(m); } }); }); /* (its nodes kept for the flags: its `glow` lit here at night, not by the loader's flattened windows) */
      // the standing sign before it, front left, turned to the disc's middle (총괄 238 검토: no longer seen aslant from the plaza);
      // its blank plate written on (the model's `sign_plate`, else the stand-in's board)
      const disc = { x: 0, z: -84 }; const SL = { x: 2.4, z: -2.9 }; const sw = { x: P.tent.x + SL.x * Math.cos(P.tent.yaw) + SL.z * Math.sin(P.tent.yaw), z: P.tent.z - SL.x * Math.sin(P.tent.yaw) + SL.z * Math.cos(P.tent.yaw) };
      const stand = new THREE.Group(); stand.position.set(sw.x, heightAt(sw.x, sw.z), sw.z); stand.rotation.y = Math.atan2(-(disc.x - sw.x), -(disc.z - sw.z)); scene.add(stand); /* (its front, -Z, to the disc) */
      const signBoard = new THREE.Group(); stand.add(signBoard);
      for (const x of [-1.15, 1.15]) mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), mat(0x8a6a4a), x, 0.65, 0.05, signBoard);
      mesh(new THREE.BoxGeometry(2.7, 1.0, 0.06), mat(0xd9a520), 0, 1.62, 0.06, signBoard);
      const signCanvas = document.createElement('canvas'); signCanvas.width = 512; signCanvas.height = 288; const signTex = new THREE.CanvasTexture(signCanvas); signTex.colorSpace = THREE.SRGBColorSpace; signTex.flipY = false; textures.push(signTex);
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.85, ...SIGN_PUSH }); let plate = null;
      assets.attach('event.contest_sign', stand, signBoard, (entry) => { plate = null; if (!entry) return; stand.traverse((o) => { if (o.isMesh && [].concat(o.material).some((m) => m?.name === 'sign_plate')) { o.material = signMat; plate = o; } }); });
      const n = (globalThis.IslandCast?.RESIDENTS || []).findIndex((r) => r.reg === 'garak'); const look = n >= 0 ? globalThis.IslandAssets?.lookOf?.(n) : null;
      const keeper = makeCharacter({ shirt: 0x6a8a3a, hair: 0xc9b26a, skin: 0xe9cfa0 }); keeper.root.position.set(P.keeper.x, heightAt(P.keeper.x, P.keeper.z), P.keeper.z); keeper.root.rotation.y = P.keeper.yaw; scene.add(keeper.root);
      if (look) { assets.dress([look.model, 'character.npc'], keeper); keeper.headTop = look.headTop; keeper.resident = look.resident; keeper.root.userData.resident = look.resident; }
      keeper.tag = makeStarMark(); keeper.root.add(keeper.tag); fitTag(keeper); keeper.home = { x: P.keeper.x, z: P.keeper.z, yaw: P.keeper.yaw, id: 'contest:tent' }; npcs.push(keeper);
      const rings = [[P.tent.x, P.tent.z, 2.3], [P.keeper.x, P.keeper.z, 0.45], [sw.x, sw.z, 0.6]].map(([x, z, r]) => ({ x, z, r: 0, on: r })); setGridSolids('contest:tent', rings); /* (272 A: made after the grid -- tagged, so the circles' grid and Rapier both have it) */ /* (none under the roof: the 4 m tent's edge) */
      contestTent = { root, stand, signBoard, signCanvas, signTex, plate: () => plate, flags: () => flags, glows, keeper, rings, sign: null, on: null, n, name: n >= 0 ? globalThis.IslandCast.RESIDENTS[n].name : '가락', busker: null };
    }
    if (!contestTent) return;
    const T = contestTent; T.root.visible = show; T.stand.visible = show; T.staffed = Boolean(c?.tent); for (const r of T.rings) r.r = show ? (r === T.rings[1] ? 0 : r.on) : 0; /* (his own ring only with him there: placeKeeper) */
    if (!show) { T.keeper.root.visible = false; delete eventDoors['contest:tent']; tentMarks = []; minimapAt = 0; freeBusker(); return; }
    if (T.on !== c.name) { // (the sign's words: on the model's plate, and the stand-in's board)
      const game = c.name.replace(/ 대회$/, ''); const g = T.signCanvas.getContext('2d'); const W = T.signCanvas.width; const H = T.signCanvas.height;
      g.fillStyle = '#fff6e3'; g.fillRect(0, 0, W, H); g.fillStyle = '#5a3a1a'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '800 64px Pretendard, "Malgun Gothic", system-ui, sans-serif'; g.fillText('🏆 섬 대회', W / 2, H * 0.32);
      let size = 92; g.font = `800 ${size}px Pretendard, "Malgun Gothic", system-ui, sans-serif`; while (g.measureText(game).width > W * 0.9 && size > 40) { size -= 4; g.font = `800 ${size}px Pretendard, "Malgun Gothic", system-ui, sans-serif`; } g.fillText(game, W / 2, H * 0.68); T.signTex.needsUpdate = true;
      if (T.sign) { T.signBoard.remove(T.sign); T.sign.material.map?.dispose(); T.sign.material.dispose(); T.sign.geometry.dispose(); } T.sign = boardText(`🏆 섬 대회\n${game}`, 2.5, 0.88, 1.62, 0.02); T.signBoard.add(T.sign); T.sign.userData.boardText = `🏆 섬 대회 · ${game}`; T.on = c.name; }
    tentMarks = [{ x: P.tent.x, z: P.tent.z }]; minimapAt = 0; T.here = null; /* (placeKeeper puts the door: 가락's, or the sign's) */
    stepContestTent();
  }
  function freeBusker() { // (가락 away from the tent: his 거리 악단 figure as it was)
    const T = contestTent; const busker = eventObjs.get('ev:quest_npc:busker');
    if (T?.busker && busker?.npc) { busker.npc.root.visible = !busker.post && busker.walker == null; if (busker.npc.root.visible) eventDoors['ev:quest_npc:busker'] = T.busker; }
    if (T) T.busker = null;
  }
  // 가락 at the tent or not, each frame: his own hold (arrived on this screen; home-going: not), none -- its hours; the door his
  // talk, or the sign's 「섬 대회 안내」 before the standing sign; his 2층 counter empty while the server has him out
  function keeperHere() {
    const T = contestTent; const h = contestHold(T.n); const id = h ? String(h.eventId) : '';
    if (id === 'contest:tent') { const o = wanderers.find((x) => x.n === T.n); return o ? Boolean(o.w.arrived && o.w.pose?.contest === 'contest:tent') || viewNow() > (h.arriveAt || 0) + 20000 : !(h.arriveAt > viewNow()); } /* (a screen whose walker is wedged on the way: there 20 s after the server has him there) */
    return id ? false : Boolean(T.staffed);
  }
  function placeKeeper() {
    const T = contestTent; const P = globalThis.IslandCalendar.PLACES; const here = keeperHere();
    const counter = posted.get('mall2'); if (counter?.postN === T.n) counter.root.visible = !contestHold(T.n);
    if (here === T.here) { if (!here && T.busker && !contestHold(T.n)) freeBusker(); /* (Codex 301~310 #7: left while still held -- once the hold lets go, his 거리 악단 figure back; once: freeBusker clears T.busker) */ return; } T.here = here; T.keeper.root.visible = here; T.rings[1].r = here ? T.rings[1].on : 0;
    if (here) { const ahead = { x: P.keeper.x + Math.sin(P.keeper.yaw) * 1.1, z: P.keeper.z + Math.cos(P.keeper.yaw) * 1.1 }; eventDoors['contest:tent'] = { ...ahead, name: `섬 대회 · ${T.name} · 말 걸기` }; }
    else { const s = T.stand.position; const f = T.stand.rotation.y; eventDoors['contest:tent'] = { x: s.x - Math.sin(f) * 1.2, z: s.z - Math.cos(f) * 1.2, name: '섬 대회 안내' }; if (!contestHold(T.n)) freeBusker(); } /* (before the sign's face, -Z; walking there or home he is the one 가락 out) */
  }
  // v1.10.250 기록의 탑 (gamecenter-notes docs/gamehall-ranking-board-20261103.md §1, assets 100 record_tower): before the 게임관's
  // door on 대청마당's east edge -- its front to the door, its back (the gold star) to the plaza; three written faces (the week's
  // 1·2·3 of one game a time, 6 s each, with its all-time best; the leaders' strip running; 명예의 칸 last week's firsts), their
  // canvases lit at night too (emissiveMap); the 32 bulbs soft by day and chasing by night, the flags in the wind; SPACE opens its
  // window (door board:records). The board's data comes from the page (setRecordBoard).
  const TOWER = globalThis.IslandTerrain.RECORD_TOWER || Object.freeze({ x: 23.3, z: -65.6, yaw: Math.PI }); // (dalmaru-island: its solids are the shared structureSolids; v1.10.253 on the long garden)
  const recordTower = (() => {
    const root = new THREE.Group(); root.position.set(TOWER.x, heightAt(TOWER.x, TOWER.z) + (TOWER.lift || 0), TOWER.z); root.rotation.y = TOWER.yaw; scene.add(root);
    const fb = new THREE.Group(); root.add(fb); // the stand-in: a dark board on two cream posts
    mesh(new THREE.BoxGeometry(6.1, 3.9, 0.3), mat(0x3b2a1e), 0, 3.05, 0, fb); for (const x of [-3.3, 3.3]) mesh(new THREE.CylinderGeometry(0.2, 0.2, 5, 10), mat(0xf4efe6), x, 2.5, 0, fb);
    mesh(new THREE.BoxGeometry(1.1, 2.1, 0.3), mat(0x3b2a1e), -4.3, 1.55, 0, fb); mesh(new THREE.BoxGeometry(1.0, 0.5, 0.8), mat(0xd9a520), 0, 0.25, 0.9, fb); /* (v1.10.251: the podium behind, to the plaza) */ /* (명예의 칸 and the podium too: all its solids drawn -- dalmaru-walk's mapCheck) */
    const face = (w, h) => { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; /* (v1.10.251: twice the pixels, drawn at the same sizes) */ const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; textures.push(t);
      return { c, t, m: new THREE.MeshStandardMaterial({ name: 'record_face', map: t, emissiveMap: t, emissive: 0x000000, roughness: 0.85 }) }; };
    const F = { board_face: face(1120, 520), board_ticker: face(1536, 128) /* (its 5.6 × 0.5 m: 12 to 1, the words not squeezed) */, board_honor: face(320, 544) };
    F.board_ticker.t.wrapS = THREE.RepeatWrapping;
    const T = { root, F, bulbs: [], glows: [], flags: [], data: null, shown: 0, turnAt: 0, drawnKey: '', ribbon: null };
    assets.attach('gamehall.record_tower', root, fb, (entry) => {
      T.bulbs = []; T.glows = []; T.flags = []; if (!entry) return;
      root.traverse((o) => { if (!o.isMesh) return; const name = [].concat(o.material || [])[0]?.name; if (F[name]) o.material = F[name].m; /* (no vertex colours: the words would turn navy) */ });
      const named = (name) => { const out = []; root.traverse((o) => { if (o.name === name) out.push(o); }); return out; }; // (High and Low both: the one shown moves)
      for (let k = 0; k < 32; k += 1) { const ms = []; for (const b of named('bulb_' + String(k).padStart(2, '0'))) b.traverse((o) => { if (o.isMesh) { o.material = [].concat(o.material)[0].clone(); o.material.emissive?.set(0xffd27a); ms.push(o.material); } }); if (ms.length) T.bulbs.push(ms); }
      root.traverse((o) => { if (o.isMesh && !T.bulbs.some((ms) => ms.includes(o.material))) for (const m of [].concat(o.material || [])) if (m.name === 'glow' && !T.glows.includes(m)) { m.emissive?.set(0xffffff); T.glows.push(m); } });
      T.flags = ['flag_L', 'flag_R'].flatMap((id) => named(id)).map((o) => ({ o, z: o.rotation.z }));
      for (const p of named('podium')) if (!p.userData.turned) { p.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI); p.rotation.y += Math.PI; p.userData.turned = true; } /* (사용자: the podium seen from the plaza -- turned behind the board, the same height; still only for show) */
      T.drawnKey = ''; backFaces(root); mergeBulbs(root);
    });
    // v1.10.316 렉 줄이기 2차 ①: the bulbs -- 32 on the front and their 32 copies on the back, in High and in Low -- were 128
    // meshes, a draw each; now each level's are one mesh (their places baked in, out of the model's quantized numbers), each
    // vertex carrying its bulb's number and the chase's 32 brightnesses one shared uniform (T.lit)
    T.lit = { value: new Float32Array(32).fill(0.35) };
    function mergeBulbs(root) {
      root.updateMatrixWorld(true); const groups = new Map();
      root.traverse((o) => { const k = /^bulb_(\d\d)$/.exec(o.name); if (k && o.parent) { if (!groups.has(o.parent)) groups.set(o.parent, []); groups.get(o.parent).push([o, Number(k[1])]); } });
      const rel = new THREE.Matrix4(); const nm = new THREE.Matrix3(); const v = new THREE.Vector3(); let merged = 0;
      for (const [P, list] of groups) {
        const inv = P.matrixWorld.clone().invert(); const pos = []; const nor = []; const col = []; const num = []; const idx = []; let base = null; let shadow = false; let at = 0;
        for (const [g, k] of list) g.traverse((m) => {
          if (!m.isMesh) return; base ||= [].concat(m.material)[0]; shadow ||= m.castShadow;
          rel.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(rel); const G = m.geometry; const p = G.attributes.position; const n = G.attributes.normal; const c = G.attributes.color;
          for (let i = 0; i < p.count; i += 1) {
            v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(rel); pos.push(v.x, v.y, v.z);
            if (n) { v.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); } else nor.push(0, 1, 0);
            col.push(c ? c.getX(i) : 1, c ? c.getY(i) : 1, c ? c.getZ(i) : 1); num.push(k);
          }
          if (G.index) for (let i = 0; i < G.index.count; i += 1) idx.push(at + G.index.getX(i)); else for (let i = 0; i < p.count; i += 1) idx.push(at + i);
          at += p.count;
        });
        if (!base || !at) continue;
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('bulbNum', new THREE.Float32BufferAttribute(num, 1)); geo.setIndex(idx); geo.computeBoundingSphere();
        const m2 = base.clone(); m2.emissive?.set(0xffd27a); m2.emissiveIntensity = 1; m2.vertexColors = Boolean(base.vertexColors);
        m2.onBeforeCompile = (sh) => {
          sh.uniforms.bulbLit = T.lit;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float bulbNum;\nvarying float vBulb;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vBulb = bulbNum;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float bulbLit[32];\nvarying float vBulb;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= bulbLit[int(vBulb + 0.5)];');
        };
        m2.customProgramCacheKey = () => 'record-bulbs-316';
        const all = new THREE.Mesh(geo, m2); all.name = 'bulbs_merged'; all.castShadow = shadow; all.receiveShadow = true; P.add(all);
        for (const [g] of list) g.removeFromParent(); merged += list.length;
      }
      T.mergedBulbs = (T.mergedBulbs || 0) + merged;
    }
    // (v1.10.251 양면, 사용자: the plaza side too) each written face copied onto the board's back -- turned 180° about its own middle,
    // 1.5 cm off the back found by a ray from behind; the same material, so the turning, the strip, the ribbon and the night are one
    function backFaces(root) {
      root.updateMatrixWorld(true); const faces = []; const others = [];
      const mine = new Set(Object.values(F).map((f) => f.m)); /* (the faces already wear these) */
      root.traverse((o) => { if (!o.isMesh || o.userData.backOf) return; (mine.has(o.material) ? faces : others).push(o); });
      const ray = new THREE.Raycaster(); let n = 0;
      for (const o of faces) {
        const P = o.parent; if (P.children.some((c) => c.userData.backOf === o.uuid)) continue;
        o.geometry.computeBoundingBox(); const c = o.geometry.boundingBox.clone().applyMatrix4(o.matrix).getCenter(new THREE.Vector3());
        const from = new THREE.Vector3(c.x, c.y, c.z + 4).applyMatrix4(P.matrixWorld); const at = c.clone().applyMatrix4(P.matrixWorld);
        ray.set(from, at.sub(from).normalize()); ray.far = 4.5; const hit = ray.intersectObjects(others, false)[0];
        const zb = (hit ? P.worldToLocal(hit.point.clone()).z : -c.z) + 0.015;
        const b = new THREE.Mesh(o.geometry, o.material); b.matrixAutoUpdate = false; b.userData.backOf = o.uuid;
        b.matrix.makeTranslation(c.x, 0, zb).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z)).multiply(o.matrix);
        b.matrixWorldNeedsUpdate = true; /* (439: its place worked out once -- nothing above it forces it now) */ P.add(b); n += 1;
      }
      T.backs = (T.backs || 0) + n;
      // (총괄 251 3차) the 32 bulbs on the back's frame too -- their materials shared, so the same chase; set on the back found by
      // a ray (the bulbs and the flags not in its way)
      const bulbs = []; const flags = []; root.traverse((o) => { if (o.userData.backOf) return; if (/^bulb_\d\d$/.test(o.name)) bulbs.push(o); else if (/^flag_[LR]$/.test(o.name)) flags.push(o); });
      const skip = new Set(); for (const g of [...bulbs, ...flags]) g.traverse((m) => { if (m.isMesh) skip.add(m); });
      const frame = others.filter((m) => !skip.has(m)); let lit = 0;
      for (const g of bulbs) {
        const P = g.parent; if (P.children.some((c) => c.userData.backOf === g.uuid)) continue;
        const inv = P.matrixWorld.clone().invert(); const box = new THREE.Box3();
        g.traverse((m) => { if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))); } });
        const c = box.getCenter(new THREE.Vector3()); const from = new THREE.Vector3(-c.x, c.y, 4).applyMatrix4(P.matrixWorld);
        ray.set(from, new THREE.Vector3(-c.x, c.y, 0).applyMatrix4(P.matrixWorld).sub(from).normalize()); ray.far = 4.5; const hit = ray.intersectObjects(frame, false)[0];
        const dz = (hit ? P.worldToLocal(hit.point.clone()).z : -box.max.z) + box.max.z; // (its foot, -max.z once turned, onto the back)
        const k = g.clone(); k.userData.backOf = g.uuid; k.matrixAutoUpdate = false;
        k.matrix.makeTranslation(0, 0, dz).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(g.matrix); k.matrixWorldNeedsUpdate = true; P.add(k); lit += 1;
      }
      T.backBulbs = (T.backBulbs || 0) + lit;
    }
    // (its front, local -Z, and its back 2.6 m out -- by its turn: v1.10.253 on the long garden, the front north, the back south)
    const fx = -Math.sin(TOWER.yaw); const fz = -Math.cos(TOWER.yaw);
    doors['board:records'] = { x: TOWER.x + fx * 2.6, z: TOWER.z + fz * 2.6, name: '기록의 탑 · 순위 보기' };
    doors['board:records:back'] = { x: TOWER.x - fx * 2.6, z: TOWER.z - fz * 2.6, name: '기록의 탑 · 순위 보기' }; /* (양면: from the plaza side too) */
    return T;
  })();
  // 1.10.338 섬 경매장 (notes island-auction-20261115 51C 「특색있게 화려하게, 잘 보이게」, plaza-relayout 55A; assets 137): the 경매 게시판
  // by the 물가 거리, across the 「경제 거리」 from the 증권거래소 -- its name on the sign face (FACE: cream, burgundy letters, 1-2 mm before
  // it), its bulbs and lamps lit at night (the model's `glow`, nightGlow); a stand-in its solids' box (solids.json fallbackBoxes)
  const AUCTION = globalThis.IslandTerrain.AUCTION_BOARD;
  const auctionBoard = AUCTION ? (() => {
    const root = new THREE.Group(); root.position.set(AUCTION.x, heightAt(AUCTION.x, AUCTION.z) + (AUCTION.lift || 0) /* (437: on the garden's soil) */, AUCTION.z); root.rotation.y = AUCTION.yaw; scene.add(root);
    const glows = []; /* (1.10.339: a model kept whole -- its `glow` bulbs lit here at night, as the record tower's) */
    const fb = new THREE.Group(); mesh(new THREE.BoxGeometry(3.98, 4.1, 1.04), mat(0x2a3556), 0, 2.05, 0.06, fb); root.add(fb);
    assets.attach('plaza.auction_board', root, fb, (entry) => { glows.length = 0; if (entry) root.traverse((o) => { for (const m of [].concat(o.material || [])) if (m?.name === 'glow' && !glows.includes(m)) { m.emissive?.set(0xffd27a); glows.push(m); } }); });
    root.add(boardText('섬 벼룩시장', 2.3, 0.42, 3.03, -0.074, ['#f3e6c8', '#7a1f2b'])); return { root, glows };
  })() : null;
  // 1.10.339 섬 벼룩시장 (138A): SPACE before the board opens its window; money waiting for me (135B) -- a gold 「받을 돈」 over it
  if (AUCTION?.stand) doors['board:flea'] = { x: AUCTION.stand.x, z: AUCTION.stand.z, name: '섬 벼룩시장 · 사고팔기' };
  let fleaBadge = null;
  function setFleaBadge(on) {
    if (!auctionBoard) return;
    if (on && !fleaBadge) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d');
      g.fillStyle = '#f2c94c'; g.strokeStyle = '#7a1f2b'; g.lineWidth = 6; g.beginPath(); g.roundRect(6, 6, 244, 84, 40); g.fill(); g.stroke();
      g.fillStyle = '#5a1620'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('💰 받을 돈', 128, 50);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; textures.push(tex);
      fleaBadge = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })); fleaBadge.scale.set(1.6, 0.6, 1); fleaBadge.position.set(0, 4.75, 0); fleaBadge.name = 'fleaBadge'; auctionBoard.root.add(fleaBadge);
    }
    if (fleaBadge) fleaBadge.visible = Boolean(on);
  }
  const fmtLeft = (ms) => { const m = Math.max(0, Math.floor(ms / 60000)); const d = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60); return d ? d + '일 ' + h + '시간' : h ? h + '시간 ' + (m % 60) + '분' : (m % 60) + '분'; };
  function drawRecordFaces(now) {
    const T = recordTower; const d = T.data; const R = globalThis.SoloRanking; const games = d?.games || [];
    if (!d || !R || !games.length) { /* (1.10.346 총괄 #4: before the board's data or when it failed -- a face that says so, never a dark screen) */
      if (T.drawnKey === 'loading') return; T.drawnKey = 'loading'; const { c, t } = T.F.board_face; const x = c.getContext('2d'); const W = c.width / 2; const H = c.height / 2; x.setTransform(2, 0, 0, 2, 0, 0);
      x.fillStyle = '#121a3a'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffd34d'; x.font = '900 52px system-ui, sans-serif'; x.fillText('🏆 기록의 탑', W / 2, H / 2 - 40);
      x.fillStyle = '#f4f5fc'; x.font = '800 36px system-ui, sans-serif'; x.fillText('순위를 불러오는 중', W / 2, H / 2 + 34); x.setTransform(1, 0, 0, 1, 0, 0); t.needsUpdate = true; return;
    }
    if (now >= T.turnAt) { T.shown = (T.shown + (T.turnAt ? 1 : 0)) % games.length; T.turnAt = now + 6000; }
    const g = games[T.shown]; const left = fmtLeft(d.endsAt - (Date.now() + serverOffset)); const rib = T.ribbon && now < T.ribbon.until ? T.ribbon : null;
    const key = d.week + '|' + T.shown + '|' + JSON.stringify(g) + '|' + left + '|' + (rib ? rib.name : ''); if (key === T.drawnKey) return; T.drawnKey = key;
    { // the big face: the head line, the game, its 1·2·3 on a podium, its all-time best in gold
      const { c, t } = T.F.board_face; const x = c.getContext('2d'); const W = c.width / 2; const H = c.height / 2; x.setTransform(2, 0, 0, 2, 0, 0);
      x.fillStyle = '#121a3a'; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#ffd34d'; x.font = '900 46px system-ui, sans-serif'; x.fillText('🏆 기록의 탑 · 이번 주', W / 2 - 130, 44);
      x.fillStyle = 'rgba(244,245,252,.75)'; x.font = '800 28px system-ui, sans-serif'; x.fillText('정산까지 ' + left, W - 165, 46);
      x.fillStyle = '#f4f5fc'; x.font = '900 76px system-ui, sans-serif'; x.fillText(g.name, W / 2, 120);
      x.fillStyle = 'rgba(244,245,252,.7)'; x.font = '800 26px system-ui, sans-serif'; x.fillText(R.levelName(g.game, g.level), W / 2, 172);
      if (g.allTime) { x.fillStyle = '#ffd34d'; x.font = '800 32px system-ui, sans-serif'; x.fillText('역대 최고 · ' + g.allTime.name + ' · ' + R.format(g.game, g.allTime.best), W / 2, 214); }
      const top = g.top || [];
      if (!top.length) { x.fillStyle = '#f4f5fc'; x.font = '900 52px system-ui, sans-serif'; x.fillText('이번 주 첫 1위가 되어 보세요!', W / 2, 370); }
      else for (const [place, cx, h, col] of [[2, W / 2 - 350, 210, '#c9ced8'], [1, W / 2, 250, '#ffd34d'], [3, W / 2 + 350, 185, '#d8925a']]) { // (총괄 #400: each one's name and record inside its own step, big -- read 6 m away)
        const r = top.find((v) => v.rank === place); const y0 = H - 10; const top0 = y0 - h; x.fillStyle = col; x.globalAlpha = 0.24; x.fillRect(cx - 165, top0, 330, h); x.globalAlpha = 1;
        x.fillStyle = col; x.fillRect(cx - 165, top0, 330, 6); x.font = '900 34px system-ui, sans-serif'; x.fillText(place + '위', cx, top0 + 36);
        if (!r) { x.fillStyle = 'rgba(244,245,252,.45)'; x.font = '800 30px system-ui, sans-serif'; x.fillText('비어 있어요', cx, top0 + 100); continue; }
        const nm = r.name.length > 7 ? r.name.slice(0, 6) + '…' : r.name; x.fillStyle = place === 1 ? '#ffd34d' : '#f4f5fc'; x.font = '900 48px system-ui, sans-serif'; x.fillText(nm, cx, top0 + 96);
        x.fillStyle = '#f4f5fc'; x.font = '800 42px system-ui, sans-serif'; x.fillText(R.format(g.game, r.best), cx, top0 + 152);
      }
      if (rib) { x.fillStyle = '#ff5a79'; x.beginPath(); x.roundRect(W - 330, 76, 300, 60, 30); x.fill(); x.fillStyle = '#fff'; x.font = '900 32px system-ui, sans-serif'; x.fillText('새 1위! ' + (rib.name.length > 7 ? rib.name.slice(0, 6) + '…' : rib.name), W - 180, 107); } /* (v1.10.251: 3 s, everyone's) */
      x.setTransform(1, 0, 0, 1, 0, 0); t.needsUpdate = true;
    }
  }
  function drawRecordStrips() { // the leaders' strip and 명예의 칸 -- drawn when the data comes
    const T = recordTower; const d = T.data; const R = globalThis.SoloRanking; if (!d || !R) return;
    { const { c, t } = T.F.board_ticker; let x = c.getContext('2d'); const cw = 1536; const ch = 128; const FONT = '800 78px system-ui, sans-serif';
      const items = (d.games || []).filter((g) => g.top?.[0]).map((g) => g.name + ' · ' + g.top[0].name + ' ' + R.format(g.game, g.top[0].best));
      const line = (items.length ? items : ['이번 주 첫 1위를 기다려요']).join('   ★   ') + '   ★   ';
      x.font = FONT; const w = Math.max(1, x.measureText(line).width);
      /* (a whole number of lines on the canvas: the wrap without a seam. Codex 10판 ②: the letters keep their own width -- a long line
         makes the canvas wider and the strip shows 1536 of it at a time (repeat), not the line squeezed into it) */
      const n = Math.max(1, Math.round(cw / w)); const lw = n * w; const p = Math.min(2, Math.min(8192, renderer.capabilities.maxTextureSize) / lw);
      const pw = Math.ceil(lw * p); const ph = Math.round(ch * p); if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; t.dispose(); x = c.getContext('2d'); }
      x.setTransform(pw / lw, 0, 0, ph / ch, 0, 0); x.fillStyle = '#0b1028'; x.fillRect(0, 0, lw, ch); x.font = FONT; x.textBaseline = 'middle'; x.fillStyle = '#ffd34d';
      for (let k = 0; k < n; k += 1) x.fillText(line, k * w, ch / 2); x.setTransform(1, 0, 0, 1, 0, 0); t.repeat.x = cw / lw; t.needsUpdate = true; T.tickerScale = [pw / lw, ph / ch]; }
    { const { c: big, t } = T.F.board_honor; const x = big.getContext('2d'); x.setTransform(2, 0, 0, 2, 0, 0); const c = { width: big.width / 2, height: big.height / 2 }; x.fillStyle = '#121a3a'; x.fillRect(0, 0, c.width, c.height); x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = '#ffd34d'; x.font = '900 34px system-ui, sans-serif'; x.fillText('명예의 칸', c.width / 2, 34); x.fillStyle = 'rgba(244,245,252,.7)'; x.font = '700 20px system-ui, sans-serif'; x.fillText('지난주 1위', c.width / 2, 68);
      const rows = d.lastWeek || []; x.textAlign = 'left';
      if (!rows.length) { x.textAlign = 'center'; x.fillStyle = '#f4f5fc'; x.font = '700 22px system-ui, sans-serif'; x.fillText('다음 주에 처음', c.width / 2, 200); x.fillText('이름이 올라요', c.width / 2, 232); }
      rows.slice(0, 14).forEach((r, i) => { const y = 104 + i * 31; x.fillStyle = 'rgba(244,245,252,.7)'; x.font = '700 18px system-ui, sans-serif'; x.fillText(r.short, 16, y); x.fillStyle = '#f4f5fc'; x.font = '800 20px system-ui, sans-serif'; x.textAlign = 'right'; x.fillText(r.name.length > 8 ? r.name.slice(0, 7) + '…' : r.name, c.width - 14, y); x.textAlign = 'left'; });
      x.setTransform(1, 0, 0, 1, 0, 0); t.needsUpdate = true; }
  }
  function setRecordBoard(data) { recordTower.data = data || null; recordTower.drawnKey = ''; drawRecordStrips(); }
  // (v1.10.251) a new week's 1st somewhere: the big face turns to that game with a 3 s ribbon, the bulbs run fast meanwhile
  function recordRibbon(news) { const T = recordTower; const k = (T.data?.games || []).findIndex((g) => g.game === news?.game); if (k < 0) return; T.shown = k; T.turnAt = performance.now() + 6000; T.ribbon = { name: String(news.name || ''), until: performance.now() + 3000 }; T.drawnKey = ''; }
  function stepRecordTower(dt) {
    const T = recordTower; const now = performance.now(); const t = now / 1000;
    for (const [k, fl] of T.flags.entries()) fl.o.rotation.z = fl.z + Math.sin(t * 2.2 + k * 1.7) * 0.12;
    { const tk = T.F.board_ticker.t; tk.offset.x = (tk.offset.x + (dt || 0.016) * 0.045 * tk.repeat.x) % 1; } /* (the same speed on the strip, however long the line) */
    for (const m of treeOrn.glows) m.emissiveIntensity = night ? m.userData.nightGlow : 0; /* (483 ②) */
    for (const m of yardTrophyGlows) m.emissiveIntensity = night ? (m.userData.nightGlow ?? 1.4) : 0; /* (v1.10.251: the yard trophies' symbols at night) */
    const lit = Boolean(night); for (const f of Object.values(T.F)) f.m.emissive.setScalar(lit ? 0.85 : 0.35); /* (a little by day too: a screen's words, not paper) */
    const fast = T.ribbon && now < T.ribbon.until; const head = Math.floor(t * (fast ? 32 : 8)) % 32; T.bulbs.forEach((ms, k) => { const on = lit ? ((k - head + 32) % 32) < 6 : true; const e = lit ? (on ? 2.2 : 0.25) : 0.35; for (const m of ms) m.emissiveIntensity = e; T.lit.value[k] = e; }); /* (316 ①: the merged bulbs read T.lit) */
    for (const m of T.glows) m.emissiveIntensity = lit ? 1.6 : 0.3;
    if (auctionBoard) for (const m of auctionBoard.glows) m.emissiveIntensity = lit ? 1.8 : 0; /* (1.10.339 벼룩시장 게시판: its bulbs at night) */
    if (me && mySpace === 'island' && Math.hypot(me.root.position.x - TOWER.x, me.root.position.z - TOWER.z) < 180) drawRecordFaces(now); /* (1.10.352 무게 ⑦: its 930만-pixel board drawn again only within the fog and outdoors -- once seen again, at once) */
  }
  function stepContestTent() { // (an event refresh may stand the 거리 악단 figure up again while the tent stands)
    if (!contestTent?.root.visible) return; placeKeeper(); const t = performance.now() / 1000; for (const [k, fl] of contestTent.flags().entries()) fl.o.rotation.z = fl.z + Math.sin(t * 2.2 + k * 1.7) * 0.12; /* (v1.10.241: the flags in the wind) */ for (const m of contestTent.glows) m.emissiveIntensity = night ? 0.9 : 0; const o = eventObjs.get('ev:quest_npc:busker');
    if ((contestTent.keeper.root.visible || contestHold(contestTent.n)) && o?.npc?.root.visible) { o.npc.root.visible = false; if (eventDoors['ev:quest_npc:busker']) contestTent.busker = eventDoors['ev:quest_npc:busker']; delete eventDoors['ev:quest_npc:busker']; }
  }
  function setPavilion() {
    const at = globalThis.IslandTerrain.VILLAGE?.grandpa; if (!at) return;
    const n = roster?.posts.pavilion; const taken = [...eventObjs].some(([k, o]) => k.startsWith('ev:quest_npc:') && o.npc?.root.visible && Math.hypot(o.root.position.x - at.x, o.root.position.z - at.z) < 3);
    const show = n != null && !taken;
    if (show && !pavilionKeeper) {
      const c = makeCharacter({ shirt: 0x6b7f4f, hair: 0xd8d2c8, skin: 0xf3d2b0 }); c.root.position.set(at.x, heightAt(at.x, at.z), at.z); c.root.rotation.y = facePath(at.x, at.z); scene.add(c.root);
      c.home = { x: at.x, z: at.z, yaw: c.root.rotation.y, id: 'pavilion:keeper' }; pavilionKeeper = c; npcs.push(c);
    }
    if (!pavilionKeeper) return;
    pavilionKeeper.root.visible = show;
    if (show) { dressPost(pavilionKeeper, 'pavilion'); doors['pavilion:keeper'] = { x: at.x, z: at.z, name: `${postName('pavilion')} · 말 걸기` }; } else delete doors['pavilion:keeper'];
  }
  // v1.10.222 섬 가꾸기 사업 (island-projects.js): what is at its works -- the fence round it, the sign 「… 공사 중 · 내일 열려요」, 바위
  // by it (the roster's works post, talked to there) -- and what is open: the new fountain in the old one's place, the flower
  // path's planters each with a tree in bloom, a sign before each (SPACE: who gave). Built once each; an open one stays.
  const projectBits = new Map(); let projectsView = null; let worksKeeper = null;
  // v1.10.224 능선 전망대의 망원경: the camera at its eyepiece, a narrow view of the glacier out at sea (←/→ turn it a little),
  // a round frame over the screen; Esc, SPACE or 「닫기」 back
  let photoCam = null; /* (1.10.340 debug: PlazaDebug().photoCam) */ let scope = null; const scopeFrame = document.createElement('div'); scopeFrame.className = 'scopeFrame hidden'; scopeFrame.innerHTML = '<button type="button" class="ghost">닫기</button>'; host.append(scopeFrame);
  function lookScope(on) {
    scope = on ? { pan: 0 } : null; scopeFrame.classList.toggle('hidden', !on); placeCamera(true);
  }
  scopeFrame.querySelector('button').addEventListener('click', () => lookScope(false));
  window.addEventListener('keydown', (event) => { if (!scope) return; if (event.key === 'Escape' || event.code === 'Space') { lookScope(false); event.preventDefault(); } else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') { scope.pan = Math.max(-1, Math.min(1, scope.pan + (event.code === 'ArrowLeft' ? -0.08 : 0.08))); event.preventDefault(); } if (/^(Key[WASD]|Arrow)/.test(event.code)) event.stopPropagation(); /* (no walking off while looking) */ }, true);
  function projectPiece(id, parent, x, z, yaw, fallback) { const g = new THREE.Group(); g.position.set(x, heightAt(x, z), z); g.rotation.y = yaw; parent.add(g); const f = new THREE.Group(); if (fallback) fallback(f); g.add(f); assets.attach(id, g, f); return g; } /* (v1.10.223: their lamps lit at night by the loader -- registry nightGlow) */
  function buildProject(key) {
    const P = globalThis.IslandProjects; const [kind, id] = key.split(':'); const site = P.SITES[id]; const p = P.byId(id); if (!site || !p) return null;
    const g = new THREE.Group(); scene.add(g);
    if (kind === 'works') {
      for (const f of site.fence) projectPiece('project.works', g, f.x, f.z, f.yaw, (v) => mesh(new THREE.BoxGeometry(3, 0.9, 0.1), mat(0xe8a33a), 0, 0.45, 0, v));
      const s = site.sign; blockSign(signboard('stand', `${p.short} 공사 중\n내일 열려요`, g, s.x, heightAt(s.x, s.z), s.z, s.yaw), () => !g.parent);
      return g;
    }
    if (id === 'fountain') { // (in the fountain's own group: the 할로윈 pumpkin and the winter tree still take its place in their season)
      const nf = new THREE.Group(); fountain.add(nf); const f = new THREE.Group(); nf.add(f); assets.attach('project.fountain', nf, f);
      for (const c of oldFountain) c.visible = false; dropTop = 2.95; g.userData.inFountain = nf;
      /* (1.10.423 다듬기 164 ②: its water -- the falls, the jet and two ripples, moving (stepFountainWater); the eight drops put away) */
      const w = new THREE.Group(); nf.add(w); fountainWater = { g: w, parts: null };
      assets.attach('project.fountain_water', w, new THREE.Group(), (entry) => { if (!entry) return; const n = {}; w.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m) m.depthWrite = false; if (/^(ripple|ripple_top|jet)$/.test(o.name) && !n[o.name]) { n[o.name] = o; o.matrixAutoUpdate = true; o.userData.y0 = o.position.y; } }); n.ripple_top?.traverse((m) => { if (m.isMesh && !Array.isArray(m.material)) m.material = m.material.clone(); }); /* (its sheen its own: the two ripples share one material) */ fountainWater.parts = n; for (const d of drops) d.visible = false; });
    }
    if (id === 'flower_path') for (const s of P.PLANTERS) {
      projectPiece('project.flower_planter', g, s.x, s.z, s.yaw, (v) => mesh(new THREE.BoxGeometry(3, 0.5, 0.8), mat(0xb9a98f), 0, 0.25, 0, v));
      projectPiece('project.blossom', g, s.x, s.z, s.yaw, null);
      for (const k of [-1.1, 0, 1.1]) solids.push({ x: s.x + Math.sin(s.yaw) * k, z: s.z + Math.cos(s.yaw) * k, r: 0.5 }); // (its length: three small rings)
    }
    if (id === 'promenade') { // (v1.10.223 물가 거리: a lamp and a bench every 12 m by the water -- its bench sat on)
      for (const u of P.PROMENADE) { projectPiece('project.promenade', g, u.x, u.z, u.yaw, (v) => mesh(new THREE.BoxGeometry(2.4, 0.45, 0.4), mat(0x5a6470), 0, 0.22, 0, v)); solids.push({ x: u.x, z: u.z, r: 0.35 }); }
      for (const s of P.PROMENADE_SEATS) if (!SEATS.some((x) => x.id === s.id)) SEATS.push({ ...s });
    }
    if (id === 'night_lights') { // (v1.10.223 야경 조명: bulbs over the pier road, lights on the ground at the fountain and the lighthouse)
      for (const s of P.STRINGS) projectPiece('project.string_lights', g, s.x, s.z, s.yaw, null);
      for (const u of P.UPLIGHTS) projectPiece('project.uplight', g, u.x, u.z, u.yaw, null);
      // (v1.10.224 총괄 223 검토: by night each throws a soft beam up the fountain or the lighthouse and a glow round its foot --
      // drawn light, added on, no real lamp)
      for (const u of P.UPLIGHTS) {
        const y = heightAt(u.x, u.z); const beam = new THREE.Group(); beam.position.set(u.x, y + 0.2, u.z); beam.rotation.y = u.yaw;
        const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.12, 5.5, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe1a6, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        cone.position.set(0, 2.6, 0.9); cone.rotation.x = 0.36; beam.add(cone); // (leaning in toward what it lights)
        const pool = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), new THREE.MeshBasicMaterial({ color: 0xffd38a, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.03, 0.5); beam.add(pool);
        beam.visible = Boolean(night); g.add(beam); uplightBeams.push(beam);
      }
    }
    if (id === 'bridge') { // (v1.10.224 동쪽 강 새 다리: walked over -- the terrain's own bridge rule, as the server's)
      const T = globalThis.IslandTerrain; if (!T.bridges.some((b) => b.project === 'bridge')) T.bridges.push(P.bridgeEntry(T));
      const e = T.bridges.find((b) => b.project === 'bridge'); const B = P.BRIDGE; const root = new THREE.Group(); root.position.set(B.x, e.base + 0.43 - 0.3, B.z); root.rotation.y = B.yaw - Math.PI / 2; g.add(root); /* (the model's length along x: turned onto the bridge's line) */
      const f = new THREE.Group(); mesh(new THREE.BoxGeometry(10, 0.3, 2.6), mat(0x9a9286), 0, 0.15, 0, f); root.add(f); assets.attach('project.bridge_stone', root, f);
      const S = P.FISHING_SPOT; doors['fish:mouth'] = { x: S.x, z: S.z, name: `${S.name} · 낚시`, mapName: S.name }; // (across it: 강 어귀 낚시터 -- SPACE fishes, the map names it)
    }
    if (id === 'lookout') { // (v1.10.224 능선 전망대: its telescope looked through from its back step)
      const L = P.LOOKOUT; projectPiece('project.lookout', g, L.x, L.z, L.yaw, (v) => mesh(new THREE.BoxGeometry(4, 0.4, 4), mat(0x9c7a52), 0, 0.2, 0, v)); solids.push({ x: L.x, z: L.z, r: 2.2 });
      doors['lookout:scope'] = { x: L.door.x, z: L.door.z, name: '망원경으로 보기' };
    }
    const at = site.plaque;
    signboard('plaque', `함께 만든 ${p.thing}`, g, at.x, heightAt(at.x, at.z), at.z, at.yaw); // (명판: small, its words on it; SPACE -- 「섬 사람들이 함께 만든 …」, who gave)
    doors[`plaque:${id}`] = { x: at.x, z: at.z, name: `${p.thing} 명판 · 보탠 사람` };
    return g;
  }
  function setWorksKeeper() { // (C2's station keeper the same way: 바위 on a works day, at its fence)
    const w = projectsView?.works; const site = w && globalThis.IslandProjects?.SITES[w.id]; const show = Boolean(site && roster?.posts.works != null);
    if (show && !worksKeeper) { const c = makeCharacter({ shirt: 0x8a6a3a, hair: 0x3d2b1f, skin: 0xe8c4a0 }); scene.add(c.root); c.home = { x: 0, z: 0, yaw: 0, id: 'works:keeper' }; worksKeeper = c; npcs.push(c); }
    if (!worksKeeper) return;
    worksKeeper.root.visible = show;
    if (show) { const k = site.keeper; worksKeeper.root.position.set(k.x, heightAt(k.x, k.z), k.z); worksKeeper.root.rotation.y = k.yaw; Object.assign(worksKeeper.home, { x: k.x, z: k.z, yaw: k.yaw }); dressPost(worksKeeper, 'works'); doors['works:keeper'] = { x: k.x, z: k.z, name: `${postName('works') || '바위'} · 말 걸기` }; } else delete doors['works:keeper'];
  }
  function setProjects(v) {
    projectsView = v || null; const P = globalThis.IslandProjects; if (!P) return;
    globalThis.IslandRoster?.setWorks?.((day) => projectsView?.works?.day === day); roster = null; rosterCheck = 0; // (the roster read again: 바위's post)
    const want = new Set([...(v?.open || []).map((o) => `open:${o.id}`), ...(v?.works ? [`works:${v.works.id}`] : [])]);
    for (const [k, g] of projectBits) if (!want.has(k) && k.startsWith('works:')) { scene.remove(g); projectBits.delete(k); }
    for (const k of want) if (!projectBits.has(k)) { const g = buildProject(k); if (g) projectBits.set(k, g); }
    setWorksKeeper();
  }
  function stepRoster(dt) {
    if ((rosterCheck -= dt) > 0) return; rosterCheck = 5;
    const r = rosterToday(); if (!r) { roster = null; return; } const turned = r.day !== roster?.day; roster = r;
    for (const [post, c] of posted) if (turned || c.postN == null) dressPost(c, post); /* (the plaza's keeper: its first) */ if (turned) { setDesks(); addWanderers(); setStation(); setPavilion(); } setWorksKeeper(); /* (v1.10.222) */ /* (C2: the day's walkers out, the station's keeper) */
  }
  function makeCharacter({ shirt, hair, skin, hat = null, look = {} }) {
    const root = new THREE.Group(); root.userData.noPhysics = true; /* (473: a person is no wall -- a baked body stood still was made one, me in it) */
    const body = new THREE.Group(); root.add(body);
    const limb = (r, len, color, x, y, z, parent) => {
      const pivot = new THREE.Group(); pivot.position.set(x, y, z); parent.add(pivot);
      mesh(new THREE.CapsuleGeometry(r, len, 6, 12), mat(color), 0, -len / 2 - r * 0.5, 0, pivot);
      return pivot;
    };
    const legL = limb(0.13, 0.22, 0x5b6b8c, -0.16, 0.5, 0, body);
    const legR = limb(0.13, 0.22, 0x5b6b8c, 0.16, 0.5, 0, body);
    const torso = mesh(new THREE.CapsuleGeometry(0.33, 0.28, 8, 16), mat(shirt), 0, 0.8, 0, body);
    torso.scale.z = 0.85;
    const armL = limb(0.09, 0.3, shirt, -0.42, 1.0, 0, body);
    const armR = limb(0.09, 0.3, shirt, 0.42, 1.0, 0, body);
    const head = new THREE.Group(); head.position.set(0, 1.5, 0); body.add(head);
    mesh(new THREE.SphereGeometry(0.52, 28, 20), mat(skin), 0, 0, 0, head);
    const hairCap = mesh(new THREE.SphereGeometry(0.55, 28, 16, 0, TAU, 0, Math.PI * 0.55), mat(hair), 0, 0.04, -0.03, head);
    hairCap.rotation.x = -0.25;
    const parts = { head, body, hairCap, setShirt: (color) => { torso.material = mat(color); tint(armL, color); tint(armR, color); } };
    if (look.gender === 'female') { // v1.10.3: the chosen base body; avatar items still replace hair and clothes
      if (!look.outfit) { parts.setShirt(0xff9fbf); mesh(new THREE.ConeGeometry(0.46, 0.42, 18, 1, true), mat(0xf26d9a, { side: THREE.DoubleSide }), 0, 0.52, 0, body); }
      if (!look.hair) {
        const back = mesh(new THREE.SphereGeometry(0.5, 20, 14), mat(hair), 0, -0.2, -0.26, head); back.scale.set(1.06, 1.2, 0.62);
        for (const s of [-1, 1]) { const lock = mesh(new THREE.CapsuleGeometry(0.12, 0.42, 6, 10), mat(hair), s * 0.48, -0.32, -0.04, head); lock.rotation.z = s * 0.12; }
      }
    }
    for (const slot of ['outfit', 'hair', 'hat']) {
      AVATAR_PARTS[look[slot]]?.(parts);
      if (slot === 'hair') {
        const color = look.hair ? look.dye?.[look.hair] : look.hairColor;
        const original = hairCap.material.color.getHex();
        if (color) head.traverse((o) => { if (o.isMesh && o.material.color?.getHex() === original) tint(o, color); });
      }
    }
    for (const ex of [-0.17, 0.17]) {
      const eye = mesh(new THREE.SphereGeometry(0.065, 12, 10), mat(0x2b2220, { roughness: 0.3 }), ex, -0.02, 0.48, head); eye.scale.y = 1.35; eye.castShadow = false;
      const cheek = mesh(new THREE.SphereGeometry(0.08, 12, 8), mat(0xffa6a6), ex * 1.55, -0.16, 0.42, head); cheek.scale.set(1, 0.6, 0.4); cheek.castShadow = false;
    }
    if (hat) {
      mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 24), mat(hat), 0, 0.36, 0, head);
      mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.34, 20), mat(hat), 0, 0.55, 0, head);
    }
    // headTop: the top of the head (a hat or a halo counted) over the feet; a worn model measures its own (onWorn)
    const c = { root, body, head, legL, legR, armL, armR, cape: parts.cape || null, halo: parts.halo || null, yaw: 0, phase: 0, lean: 0, roll: 0, hop: 0, headYaw: 0,
      headTop: hat || look.hat ? 2.45 : 2.12 };
    c.onWorn = () => fitTag(c);
    return c;
  }

  // Input: arrows move, Space interacts; both Space and a click on a facility call `interact`.
  // v1.10.62 모바일: a touch stick (app.js) walks like the arrows, relative to the view ({x, y}: right / toward me, -1..1)
  const keys = new Set(); let stick = null;
  const tapped = new Set(); // (v1.10.239 3b: a walk key pressed since the last frame -- a tap down and up between two frames still stands me up; CI's 3 fps phone run lost them)
  const shifts = new Set(); let pace = 'walk'; let paceDownAt = 0; let paceRun = false; let paceTimer = 0;
  const paceDown = () => { if (paceDownAt) return; paceDownAt = performance.now(); clearTimeout(paceTimer); paceTimer = setTimeout(() => { if (paceDownAt) paceRun = true; }, RUN_HOLD_MS); };
  const paceUp = () => { if (!paceDownAt) return; if (!paceRun && !cycling) pace = pace === 'walk' ? 'slow' : 'walk'; /* (on a bike Shift only speeds up) */ shifts.clear(); paceDownAt = 0; paceRun = false; clearTimeout(paceTimer); };
  const paceSpeed = () => (netAim?.aiming && !cycling ? SNEAK_SPEED : cycling ? (paceRun || shifts.size ? BIKE_FAST : BIKE_SPEED) : paceRun ? RUN_SPEED : pace === 'slow' ? SLOW_SPEED : SPEED);
  // 자전거 (gamecenter-notes docs/bicycle-20261020.md, assets 61): B (or the phone's button) gets on and off one of the
  // bikes in my bag; 9 m/s, 12 while Shift is held (the phone: the 뛰기 button) (사용자 2026-10-21); off by itself indoors, on stairs and on the
  // train, among people (3 within 5 m) -- on a bridge it rides on (문제 기록 2회차 6); bumping into
  // something just stops it. Everyone sees it (the pose's `bike`, the colour). Under a rider: the frame, two wheels
  // turning with the ground and the crank turning with BikeRide (one turn a loop, its rate the speed / 4).
  const BIKE_SPEED = 9; const BIKE_FAST = 12; const SWAMP_BIKE = 4.3; /* (1.10.375 N2a, notes 「호랑이 결정 2차」: 늪 속 자전거 4.3 m/s -- a run's 0.7) */ const BIKE = { wheelR: 0.3, front: [0, 0.3, -0.525], rear: [0, 0.3, 0.525], crank: [0, 0.28, 0.03], gear: 5, basket: [0, 0.695, -0.7], hook: [0, 0.65, 0.8] }; /* (1.10.387 assets 161 bike.json, 결정 33·34: 1.25 times, the front rack's crate and the tow hook behind; BikeRide by the speed / 5 -- the bigger wheels) */
  let bikes = []; let cycling = null; let onBike = null; // (the colours in my bag; the one I ride; the app's ear)
  function bikeWhy() { // why not here, or null
    if (mySpace !== 'island') return '실내에서는 자전거에서 내려요.';
    if (riding || platform || liftRide) return '열차에서는 자전거에서 내려요.';
    if (taxiRide) return '택시에서는 자전거에서 내려요.'; // (v1.10.271)
    const T = globalThis.IslandTerrain; const p = me.root.position;
    if (T.onStairs?.(p.x, p.z)) return '계단에서는 자전거에서 내려요.';
    let near = 0; for (const o of others.values()) if ((o.space || 'island') === 'island' && Math.hypot(o.c.root.position.x - p.x, o.c.root.position.z - p.z) < 5) near += 1;
    return near >= 3 ? '사람이 많은 곳이라 자전거에서 내려요.' : null;
  }
  // off by itself where it may not go: every frame, and at once when I am put somewhere (a warp or a door) -- a frame can be
  // seconds away while a new place's models come in
  function bikeCheck() { if (!cycling) return; const why = bikeWhy(); if (why) { cycling = null; onBike?.(false, why); } }
  function setBikes(list) { bikes = (list || []).filter((c) => ['mint', 'red', 'sky', 'butter'].includes(c)); if (cycling && !bikes.includes(cycling)) cycling = null; }
  function toggleBike(color = null) { // -> 'on' | 'off' | the reason not
    if (cycling) { cycling = null; return 'off'; }
    if (!bikes.length) return '자전거가 없어요. 잡화점에서 살 수 있어요.';
    const why = bikeWhy(); if (why) return why;
    if (sitting) standUp();
    cycling = color && bikes.includes(color) ? color : bikes[0]; return 'on';
  }
  function bikeOf(c, color, speed, dt) { // a rider's bike (or none), turning as it goes
    if (c.bike && c.bike.color !== color) { c.bike.group.removeFromParent(); c.bike = null; if (c.anim?.held?.startsWith('bike')) c.anim.release(); }
    if (!color) return;
    if (!c.bike) {
      const group = new THREE.Group(); group.rotation.y = Math.PI; c.root.add(group); // (its front -Z, as the character's model)
      const part = (id, at, stand) => { const root = new THREE.Group(); root.position.set(...at); group.add(root); const f = new THREE.Group(); stand(f); root.add(f); assets.attach(id, root, f); return root; };
      part(`bike.frame__${color}`, [0, 0, 0], (f) => mesh(new THREE.BoxGeometry(0.12, 0.5, 0.8), mat(0x6fcf9f), 0, 0.5, 0, f));
      const wheel = (at) => part('bike.wheel', at, (f) => { const m = mesh(new THREE.CylinderGeometry(BIKE.wheelR, BIKE.wheelR, 0.05, 16), mat(0x333333), 0, 0, 0, f); m.rotation.z = Math.PI / 2; });
      c.bike = { color, group, front: wheel(BIKE.front), rear: wheel(BIKE.rear), crank: part('bike.crank', BIKE.crank, (f) => mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), mat(0x555555), 0, 0, 0, f)) };
    }
    const b = c.bike; const ride = speed > 0.4;
    // (문제 기록 2회차 2: on a slope the front wheel went into the ground -- the bike leans with the ground under its two
    // wheels and stands at their middle height; the rider's root is level, facing +z)
    {
      const p = c.root.position; const yaw = c.root.rotation.y; const half = Math.abs(BIKE.front[2]); const sx = Math.sin(yaw) * half; const sz = Math.cos(yaw) * half;
      const hf = heightAt(p.x + sx, p.z + sz); const hr = heightAt(p.x - sx, p.z - sz);
      b.group.rotation.x = -Math.atan2(hf - hr, half * 2); b.group.position.y = (hf + hr) / 2 - p.y; b.pitch = b.group.rotation.x;
    }
    for (const w of [b.front, b.rear]) w.rotation.x -= (speed / BIKE.wheelR) * dt;
    if (c.anim) { c.anim.loop(ride ? 'bikeRide' : 'bikeIdle', ride ? speed / BIKE.gear : 1); b.crank.rotation.x = ride ? -2 * Math.PI * c.anim.heldTime() : -1.5 * Math.PI; }
    else b.crank.rotation.x -= ride ? speed / BIKE.gear * 2 * Math.PI * dt : 0;
  }
  const isTyping = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  // (1.10.352 무게 ⑤ gpu-weak-audit: `dialog[open]` looked up three times a frame over 6,700 elements -- once a frame now; a window
  // opened within a frame is seen the next)
  /* (488 사용자 「완전히 나가거나 들어가질 때까지 조작을 막아」: a place change -- held till its shapes and models are in and two frames drawn
     (8 s at most); the page's own (a door's request, the loading cover) on top -- keys, the stick, SPACE and clicks let go meanwhile, never replayed) */
  const inputHolds = []; /* (each door's own start -- 482~490 검토 C1: a stuck one no longer keeps a newer one's 10 s going) */ let placeHoldUntil = 0; let placeReadyFrames = 0; let placeShapedAt = 0; let coverHeld = false; /* (the cover's own apart: it waits for the others -- 네온 P1) */
  const placeHeld = () => inputHolds.some((h) => performance.now() - h.at < 10000) || placeHoldUntil > 0; /* (488 API 검토: a door request that never answers lets go after 10 s) */ let heldSeenAt = -1e9; const held = () => { const h = placeHeld() || coverHeld; if (h) heldSeenAt = performance.now(); return h; }; const afterHold = () => performance.now() - heldSeenAt < 500 /* (488 CI: SPACE mashed through a door -- the press just after the hold is let go too, not straight back out by the way out) */;
  const holdStart = () => { keys.clear(); camKeys.clear(); tapped.clear(); grabDownAt = 0; netAimEnd(); window.dispatchEvent(new Event('gc:held')); }; /* (a press begun before: let go, not finished under the hold -- 네온 P2) */
  let blockedAt = -1; let blockedNow = false; /* (by the time, not the render count: a frame not drawn must not keep an old answer) */
  const isBlocked = () => { const t = Math.floor(performance.now() / 4); if (t !== blockedAt) { blockedAt = t; blockedNow = Boolean(blocked?.()); } return blockedNow || !running; };
  const onKeyDown = (event) => {
    if (editView && running && (event.code === 'KeyQ' || event.code === 'KeyE') && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target)) { event.preventDefault(); yawGoal += (event.code === 'KeyQ' ? 1 : -1) * (Math.PI / 12); return; } // (v1.10.315 꾸미기: Q/E turn the room or yard round, 15° a press -- its window open too)
    if (isBlocked() || isTyping(event.target) || (placeAim && placeAim.kind !== 'island' && !placeAim.hand)) return;
    if (held() || (event.code === 'Space' && afterHold())) { if (event.code === 'Space' || WALK_KEYS[event.code]) event.preventDefault(); return; } /* (488) */ /* (455: held in the hand -- walking about; SPACE · Q · E are app.js's then) */ // (v1.10.232: the tool's keys are app.js's; 443 A1: on the island one walks about while placing)
    if (event.code === 'Space' && event.target.closest?.('button')) return;
    if (showOff && WALK_KEYS[event.code]) showSkip(); // (v1.10.257: a step skips the 자랑)
    // v1.10.217 조작 개편 (gamecenter-notes docs/controls-fp-revamp-20261030.md A, 사용자 「움직이는 걸 전부 asdw로 통일하고 카메라
    // 전환 방향키로」): W/A/S/D walk -- the physical keys, a Korean input mode too -- kept as the arrows they stand for; the
    // arrows turn the view (as W/A/S/D did); at a bite the arrows are the fishing game's (app.js)
    const mod = event.ctrlKey || event.metaKey || event.altKey; const walk = !mod && WALK_KEYS[event.code];
    if (fishing && event.key.startsWith('Arrow')) { event.preventDefault(); return; }
    if (walk && sitting?.seat.anyDir && !photoMode && (walk === 'ArrowLeft' || walk === 'ArrowRight')) { event.preventDefault(); if (!event.repeat) turnSeat(walk === 'ArrowLeft' ? 1 : -1); return; } // v1.10.189: turned, not stood up (A/D)
    if (walk) { keys.add(walk); tapped.add(walk); event.preventDefault(); return; }
    if (event.key === 'Shift') { if (!event.repeat) { shifts.add(event.code); paceDown(); } return; } // (Codex: either Shift, until both are up)
    if (event.key === 'Escape' && actLocked()) actLock = 0; // v1.10.89: Esc lets a motion's hold go too (Codex review)
    if (event.key === 'Escape' && emoting.get(me)?.e.loop) emoteEnd(me, false); /* (v1.10.263: Esc ends a dance) */
    if (event.key === 'Escape' && gather?.waitServer) { endGather(false); event.preventDefault(); return; }
    if (event.code === 'KeyV' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && (event.target === document.body || host.contains(event.target))) { event.preventDefault(); toggleView(); return; } // (V1: 「👁 시점」)
    // v1.10.21: W/A/S/D turn the camera (the physical keys, so a Korean input mode works too); the arrows still walk -- in the
    // first person too (v1.10.210, 사용자 「3인칭이 방향키가 걷기 wasd가 카메라 전환인데 맞추는게」: ↑↓ where I look, ←→ a side step)
    if (LOOK_KEYS[event.key] && !mod) { camKeys.add(LOOK_KEYS[event.key]); event.preventDefault(); return; }
    // 문제 기록 9: Q nearer, E further -- a wheel notch's step, kept the same way (gc.islandZoom); held, it goes on
    if ((event.code === 'KeyQ' || event.code === 'KeyE') && !event.ctrlKey && !event.metaKey && !event.altKey && (event.target === document.body || host.contains(event.target))) { event.preventDefault(); setZoom(zoomDist * Math.exp((event.code === 'KeyQ' ? -100 : 100) * 0.0012)); return; }
    if (event.code === 'KeyB' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && (event.target === document.body || host.contains(event.target))) { event.preventDefault(); const r = toggleBike(); onBike?.(r === 'on', r === 'on' || r === 'off' ? null : r); return; } // (자전거)
    if (event.code === 'KeyR' && grab && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); turnGrab(); return; } // (2회차 11: turn the held piece; Codex 검토 P3: Ctrl+R still reloads)
    if (event.code === 'Space' && (event.target === document.body || host.contains(event.target))) {
      event.preventDefault();
      if (!event.repeat) actDown(); // (2회차 11: held before a piece of my house it grabs it -- actUp on the key's release)
    }
  };
  const onKeyUp = (event) => { if (event.code === 'Space') actUp(); keys.delete(WALK_KEYS[event.code]); camKeys.delete(LOOK_KEYS[event.key]); if (event.key === 'Shift') { shifts.delete(event.code); if (!shifts.size) paceUp(); } };
  const onBlur = () => { keys.clear(); camKeys.clear(); paceDownAt = 0; paceRun = false; clearTimeout(paceTimer); netAimEnd(); }; // (총괄 #410: the window left with SPACE down -- no keyup comes: the aim ends, no swing)
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const facilityAt = (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    for (const hit of raycaster.intersectObjects(facilityRoots, true)) {
      for (let o = hit.object; o; o = o.parent) if (o.userData.facility) return o.userData.facility === 'townhall' ? null : o.userData.facility; // v1.10.45: the town hall only by SPACE at its door, in the yard (past the mayor)
    }
    return null;
  };
  // v1.10.257 잡기 카드·설명: in the museum a plaque (a wall tank, an insect case too) clicked or tapped -- the item it shows
  const museumSlotAt = (event) => {
    if (mySpace !== 'museum' || !museum) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const targets = []; for (const s of museum.slots.values()) { if ((s.kind === 'case' ? 'insects' : 'aquarium') !== museum.shownRoom) continue; targets.push(s.plaque.p); if (s.kind !== 'tank') targets.push(s.parent); }
    for (const hit of raycaster.intersectObjects(targets, true)) for (let o = hit.object; o; o = o.parent) if (o.userData.museumSlot) return o.userData.museumSlot;
    return null;
  };
  // v1.10.2 시점 회전: dragging with the left button turns the camera around my character (a press that hardly moves
  // stays a click on a facility). The arrow keys follow the view, so ↑ always walks into the screen.
  let camYaw = 0; let drag = null; let dragged = false;
  // V1 시점 (gamecenter-notes docs/view-modes-20261029.md): out on the island the third person (this camera) unless the first
  // is chosen, indoors the first unless the third -- each side chosen apart, kept on this device (gc.view.out / gc.view.in).
  // The first: at my eyes, my own body hidden, 75°, no bob; W/A/S/D walk (the view turns by dragging -- on a phone the right
  // half of the screen, slower). The special cameras (a 3rd person talk, fishing, a seat, the 꾸미기 view, a counter) keep
  // theirs and come back to the chosen view after. Tests keep the third unless gc.testRealView.
  const VIEW_KEY = { out: 'gc.view.out', in: 'gc.view.in' }; const viewPick = { out: 'third', in: 'first' };
  try { for (const k of ['out', 'in']) { const v = localStorage.getItem(VIEW_KEY[k]); if (v === 'first' || v === 'third') viewPick[k] = v; else if (navigator.webdriver && !localStorage.getItem('gc.testRealView')) viewPick[k] = 'third'; } } catch {}
  const viewSide = () => (mySpace === 'island' ? 'out' : 'in');
  const FP_PLACES = new Set(['island', 'home', 'store', 'fashion', 'furniture', 'petshop', 'townhall', 'jail', 'museum', 'exchange', 'den']); /* (361 문제 기록 a7f35fb1: and the 도박장) */ // (V1: out and in my house; v1.10.211 the 백화점's four floors, their ceilings with them; V2 the 민원실, the 구치소 and the 박물관 -- every room)
  let viewReady = false; // (the states below are declared further on -- read from the first frame on: a first chosen before, at start, threw)
  const fpNow = () => viewReady && FP_PLACES.has(mySpace) && (viewPick[viewSide()] === 'first' || Boolean(placeAim?.hand)) /* (455: held in the hand -- the first person) */ && !overview && !editView && !riding && !liftRide && !(showOff?.phase === 'hold'); // (v1.10.257: the 자랑 in the third, then back) // (1104 G 「1인칭 낚시는 1인칭 그대로」: a cast in the first stays in it; 문제 기록 1103 3: seated, the first stays -- at the seated eyes, the head turned ±100° from the seat's way)
  let onView = null; let viewSideWas = null;
  function toggleView() {
    const side = viewSide(); viewPick[side] = viewPick[side] === 'first' ? 'third' : 'first';
    try { localStorage.setItem(VIEW_KEY[side], viewPick[side]); } catch {}
    pitchGoal = 0; camPitch = 0; onView?.(viewPick[side]); return viewPick[side];
  }
  const FP_UP = (75 * Math.PI) / 180; const FP_DOWN = (70 * Math.PI) / 180; const FP_FOV = 70; /* (v1.10.217 B2·B3: 75° -> 70°, up 75° and down 70°) */ const FP_TALK_FOV = 64; const FP_CONE = Math.cos(Math.PI / 6); // (the talk: a little drawn in; what SPACE talks to: within 60° of the screen's middle)
  let eyeAt = { t: -Infinity, h: 1.2 }; let satAt = -Infinity; let standEyeH = 1.4; const eyeBox = new THREE.Box3(); const partBox = new THREE.Box3();
  function figureFrame(root) { // (V1 총괄 검토: a talk framed by who they are -- their eyes and their head's top)
    const u = root.userData; if (u.fpFrame && clock - u.fpFrameAt < 3) return u.fpFrame;
    const y0 = root.getWorldPosition(new THREE.Vector3()).y; const shown = (o) => { for (let x = o; x && x !== root.parent; x = x.parent) if (!x.visible) return false; return true; };
    eyeBox.makeEmpty(); root.updateMatrixWorld(true); let headBone = null;
    root.traverse((o) => { if (o.isBone && /^Head$/.test(o.name)) headBone = o; if (!o.isMesh || o.isSprite || !o.geometry || !shown(o)) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); partBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); eyeBox.union(partBox); });
    const top = eyeBox.isEmpty() ? 1.5 : Math.max(0.6, Math.min(3, eyeBox.max.y - y0));
    const c = wanderers.find((w) => w.c.root === root)?.c || [...others.values()].find((o) => o.c.root === root)?.c || null;
    const eye = headBone ? headBone.getWorldPosition(new THREE.Vector3()).y - y0 + 0.05 : c?.head && shown(c.head) ? c.head.getWorldPosition(new THREE.Vector3()).y - y0 : top * 0.78;
    u.fpFrame = { top, eye: Math.min(eye, top - 0.1) }; u.fpFrameAt = clock; return u.fpFrame;
  }
  const talkFill = new THREE.PointLight(0xfff0d8, 0, 3.5, 1.4); scene.add(talkFill); // (V1: a soft light on their face while we talk -- always there, dark otherwise: no shader rebuilt)
  // v1.10.218 B4 걸음 흔들림 (docs/controls-fp-revamp-20261030.md): in the first person a very light rise and fall as I walk -- a
  // little more running, none standing; off in ☰ (gc.walkBob) and with 움직임 줄이기
  let bobPhase = 0; let bobAmp = 0; let walkBob = true; try { walkBob = localStorage.getItem('gc.walkBob') !== 'off'; } catch {}
  function fpBob(dt) {
    const st = me.anim?.state; const want = !walkBob || lessMotion?.matches || sitting || riding || liftRide ? 0 : st === 'run' ? 0.045 : st === 'walk' || st === 'slow' ? 0.022 : 0;
    bobAmp += (want - bobAmp) * Math.min(1, dt * 8); if (bobAmp < 0.001) { bobAmp = 0; bobPhase = 0; return 0; }
    bobPhase += dt * (st === 'run' ? 11 : 8); return (Math.abs(Math.sin(bobPhase)) * 2 - 1) * bobAmp; // (a step's up and down: twice a stride)
  }
  const eyeV = new THREE.Vector3(); const EYE_ABOVE_HEAD = 0.02; /* (사용자 2026-11-01 「1.4로 가자」: the plaza's 1.5 -> 1.4 m) */
  function eyeHeight() { // (my body's own height -- the 꼬마 lower -- read now and then: its meshes, not the name tag)
    if (clock - eyeAt.t < (sitting || clock - satAt < 2 ? 0.2 : 2)) return eyeAt.h; // (1103 3: seated, and just stood up -- the eyes follow the body down and up)
    eyeBox.makeEmpty(); me.root.updateMatrixWorld(true);
    me.root.traverse((o) => { if (!o.isMesh || o.isSprite || !o.geometry) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); partBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); eyeBox.union(partBox); });
    const top = eyeBox.isEmpty() ? 1.5 : eyeBox.max.y - me.root.position.y;
    // (v1.10.217 B1, 사용자 「시점이 생각보다 너무 높아」: a big hat put the eyes up with it -- by the head's bone now, the eyes a
    // little above it; a body without one (the drawn character) by its height, lower than before)
    let head = null; me.root.traverse((o) => { if (!head && o.isBone && /^Head$/.test(o.name)) head = o; });
    const eye = head ? head.getWorldPosition(eyeV).y - me.root.position.y + EYE_ABOVE_HEAD : top * 0.68;
    const h = Math.max(0.5, Math.min(2.0, eye)); if (!sitting) standEyeH = h; /* (1103 3: seated, the eyes at most some 58% of standing -- a body drawn without a seated pose too) */
    eyeAt = { t: clock, h: sitting ? Math.min(h, standEyeH * 0.58) : h }; return eyeAt.h;
  }
  const DRAG_START = 5; const DRAG_TURN = 0.008; // pixels before a press becomes a drag, radians per pixel
  // v1.10.21 카메라 회전 확장 (IDEAS 2026-10-05): the camera turns round my character (yaw) and tilts a little (pitch)
  // -- mouse drag and W/A/S/D move one shared goal, and what is drawn eases toward it, so switching between them never
  // jumps. Pitch is 0 at the default quarter view, + from higher up, held within ±PITCH_MAX (never straight down, never
  // level with the ground). A held key turns at a speed that builds up over CAM_RAMP seconds and stops on release.
  const camKeys = new Set(); // (v1.10.217: the arrows, kept by the W/A/S/D names turnCamera reads)
  const WALK_KEYS = { KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight' }; const LOOK_KEYS = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
  // v1.10.40 하늘 보기 카메라 (IDEAS 2026-10-07): W / dragging up now looks up toward the sky, as far as SKY_MAX past the
  // default view (the camera comes down toward the ground, then its aim lifts above me); S / dragging down looks down
  // from higher up, PITCH_MAX as before. Still the same orbit round my character, never free flight.
  const PITCH_MAX = (15 * Math.PI) / 180; const SKY_MAX = (45 * Math.PI) / 180; const DRAG_PITCH = 0.004; // radians per pixel up or down
  const YAW_SPEED = 1.9; const PITCH_SPEED = 0.55; const CAM_RAMP = 0.25; // radians per second at full speed
  let camPitch = 0; let yawGoal = 0; let pitchGoal = 0; let camHeld = 0; let camDt = 0;
  const clampPitch = (v) => (fpNow() ? Math.max(-FP_UP, Math.min(FP_DOWN, v)) : Math.max(-SKY_MAX, Math.min(PITCH_MAX, v))); // - toward the sky, + from higher up (V1 the first: up and down as far as 60°)
  function turnCamera(dt) {
    if (camKeys.size && !isBlocked()) {
      camHeld = Math.min(CAM_RAMP, camHeld + dt); const speed = 0.35 + (0.65 * camHeld) / CAM_RAMP;
      if (camKeys.has('KeyA')) yawGoal += YAW_SPEED * speed * dt; // A turns like dragging left, D like dragging right
      if (camKeys.has('KeyD')) yawGoal -= YAW_SPEED * speed * dt;
      if (camKeys.has('KeyW')) pitchGoal -= PITCH_SPEED * speed * dt; // W: up toward the sky, like dragging up
      if (camKeys.has('KeyS')) pitchGoal += PITCH_SPEED * speed * dt;
    } else { camHeld = 0; if (isBlocked()) camKeys.clear(); }
    pitchGoal = clampPitch(pitchGoal);
    /* (1.10.336 사용자 「앉거나 택시를 타면 화면이 고정되는데 … 평소랑 같이 돌아볼 수 있게」: seated, all the way round -- 1103 3's ±100° from the seat's way gone) */
    const ease = lessMotion?.matches ? 1 : 1 - Math.exp(-dt * 14);
    camYaw += (yawGoal - camYaw) * ease; camPitch = clampPitch(camPitch + (pitchGoal - camPitch) * ease);
  }
  // v1.10.62 확대·축소: the wheel on a PC (down = farther), two fingers on a phone (apart = closer) -- a pinch ends the
  // one-finger turn, and the press does not count as a tap on a facility
  const pinch = new Map(); let pinchFrom = null; // touch pointer id -> {x, y}; the span and zoom when the second finger came
  const pinchSpan = () => { const [a, b] = [...pinch.values()]; return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)); };
  const onWheel = (event) => { if (placeAim?.hand && running) { event.preventDefault(); if (Math.abs(event.deltaY) >= 1) placeAim.onTurn?.(Math.sign(event.deltaY)); return; } /* (455: the wheel turns the held piece) */ if (editView && running) { event.preventDefault(); setEditZoom(editZoom - event.deltaY * 0.0012); return; } /* (v1.10.315: 꾸미기's own, its window open too) */ if (isBlocked()) return; event.preventDefault(); setZoom(zoomDist * Math.exp(event.deltaY * 0.0012)); };
  const pinchTwist = () => { const [a, b] = [...pinch.values()]; return Math.atan2(b.y - a.y, b.x - a.x); };
  const onDown = (event) => {
    if (showSkip()) { dragged = true; return; } // (v1.10.257: a tap on the island skips the 자랑 -- and is no click)
    if (event.pointerType === 'touch') {
      pinch.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch.size === 2) { pinchFrom = { span: pinchSpan(), zoom: zoomDist, editZoom, twist: pinchTwist(), yaw: yawGoal }; drag = null; dragged = true; placePress = null; return; }
    }
    if (placeAim && !placeAim.hand && placeDown(event)) return; // v1.10.232 배치 도구 (455: in the hand -- a drag turns the view as walking)
    if (event.button !== 0 || pinch.size > 1) return;
    const touch = event.pointerType === 'touch'; if (touch && fpNow()) { const r = host.getBoundingClientRect(); if (event.clientX - r.left < r.width / 2) return; } // (V1: the left half is the stick's)
    drag = { x: event.clientX, y: event.clientY, id: event.pointerId, k: touch && fpNow() ? 0.55 : 1 }; dragged = false;
  };
  const onClick = (event) => {
    if (placeAim?.hand) { /* (455: a PC's click puts down -- or picks up -- at the middle; the first only takes the mouse (the view's turning); a finger's tap does nothing -- the bar's buttons) */
      if (dragged) { dragged = false; return; } if (isBlocked() || held() || event.pointerType === 'touch') return;
      if (!locked() && lockOk()) { lockPointer(); return; } placeAim.onUse?.(handPoint()); return;
    }
    if (placeAim) { dragged = false; return; } // (v1.10.232: the tool's own, on its pointer up)
    if (dragged) { dragged = false; return; } if (isBlocked() || held() || locked()) return; // (locked: a click only looks -- SPACE does the rest)
    const id = facilityAt(event); if (id) { interact(id); return; }
    const slot = museumSlotAt(event); if (slot) { onInteract(`museum:plaque:${slot}`); return; } // (v1.10.257: its 설명, from where it is seen)
    if (event.pointerType !== 'touch' && lockOk()) lockPointer();
  };
  // v1.10.217 조작 개편 A 포인터 잠금: a click on the island (a PC, first or third) hides the arrow and the mouse's movement turns
  // the view; let go by Esc (the browser's), a window or a talk opening, the house's editing, the photo mode, a field focused,
  // the window left (each frame, stepLock). Unlocked, dragging still turns it. 감도: ☰ (gc.mouseSens)
  const LOOK_TURN = 0.0026; let mouseSens = 1; let onLockTip = null;
  try { mouseSens = Math.max(0.3, Math.min(3, Number(localStorage.getItem('gc.mouseSens')) || 1)); } catch {}
  const locked = () => document.pointerLockElement === renderer.domElement;
  const lockOk = () => !isBlocked() && !talkView && !editView && !photoMode && !mineGame /* (1.10.342: mining -- the mouse points at the cracks) */ && !isTyping(document.activeElement) && document.hasFocus(); /* (1.10.336: seated in the third too -- the mouse turns the view as standing) */
  // v1.10.281 (문제 기록 1, 사용자 「내가 직접 푼게 아니면 그대로」): the lock wanted until I let it go myself (Esc, the
  // browser's) -- let go by the game (a window, a talk...) it is taken again at my next click or key once that is over
  let lockWant = false; let lockGameExit = false; let relocks = 0;
  function lockPointer() {
    lockWant = true;
    try { const p = renderer.domElement.requestPointerLock?.(); p?.catch?.(() => {}); } catch {}
    let seen = false; try { seen = localStorage.getItem('gc.lockTip') === '1'; localStorage.setItem('gc.lockTip', '1'); } catch {}
    if (!seen) onLockTip?.();
  }
  const fpDot = document.createElement('div'); fpDot.className = 'fpDot'; fpDot.hidden = true; host.append(fpDot);
  function stepLock() { if (locked() && !lockOk()) { lockGameExit = true; document.exitPointerLock?.(); } fpDot.hidden = !((locked() || placeAim?.hand) && fpNow()); } /* (455: the cross while holding, a phone too) */
  const onLockChange = () => { if (locked()) return; if (!lockGameExit) lockWant = false; lockGameExit = false; }; document.addEventListener('pointerlockchange', onLockChange);
  const relock = (event) => { if (event.pointerType === 'touch') return; setTimeout(() => { if (lockWant && !locked() && lockOk()) { relocks += 1; lockPointer(); } }, 0); }; // (after the click or key has closed its window; still within its user activation)
  document.addEventListener('click', relock); document.addEventListener('keyup', relock);
  const onLockMove = (event) => { if (locked() && !isBlocked()) lookMove(event); };
  const lookMove = (event) => {
    yawGoal -= event.movementX * LOOK_TURN * mouseSens; pitchGoal = clampPitch(pitchGoal + event.movementY * LOOK_TURN * mouseSens * (fpNow() ? 1 : 0.5)); // (as a drag: right turns right, up toward the sky)
  };
  document.addEventListener('mousemove', onLockMove);
  const onMove = (event) => {
    if (pinch.has(event.pointerId)) {
      pinch.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinchFrom && pinch.size >= 2) {
        if (editView) { setEditZoom(pinchFrom.editZoom + Math.log(pinchSpan() / pinchFrom.span) * 0.9); const t = pinchTwist() - pinchFrom.twist; yawGoal = pinchFrom.yaw - Math.atan2(Math.sin(t), Math.cos(t)); return; } // (v1.10.315 꾸미기: apart -- closer; two fingers turned -- the view turns)
        if (!isBlocked()) setZoom(pinchFrom.zoom * pinchFrom.span / pinchSpan()); return;
      }
    }
    if (placeAim && !placeAim.hand && placeMove(event)) return;
    if (drag && drag.id === event.pointerId && (!isBlocked() || (editView && running))) { // (v1.10.315: 꾸미기's window open -- the room or yard still turned by a drag)
      const dx = event.clientX - drag.x;
      if (!dragged && Math.hypot(dx, event.clientY - drag.y) >= DRAG_START) { dragged = true; renderer.domElement.setPointerCapture?.(event.pointerId); }
      if (dragged) {
        yawGoal -= (event.clientX - (drag.lastX ?? drag.x)) * DRAG_TURN * drag.k; drag.lastX = event.clientX;
        pitchGoal = clampPitch(pitchGoal + (event.clientY - (drag.lastY ?? drag.y)) * DRAG_PITCH * (fpNow() ? 2 * drag.k : 1)); drag.lastY = event.clientY; // dragging up: toward the sky
        renderer.domElement.style.cursor = 'grabbing'; return;
      }
    }
    if (placeAim && !placeAim.hand) return; renderer.domElement.style.cursor = !isBlocked() && (canInteract(facilityAt(event)) || museumSlotAt(event)) ? 'pointer' : 'grab'; /* (257: a plaque too) */
  };
  const onUp = (event) => {
    if (placeAim && !placeAim.hand && event.type === 'pointerup') placeUp(event); else if (event.type === 'pointercancel') placePress = null;
    if (pinch.delete(event.pointerId) && pinch.size < 2) pinchFrom = null;
    if (drag?.id === event.pointerId) { drag = null; renderer.domElement.style.cursor = 'grab'; }
  };
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  renderer.domElement.addEventListener('contextmenu', (event) => { if (placeAim) event.preventDefault(); }); // (v1.10.232: the right button the tool's)
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);
  renderer.domElement.addEventListener('pointercancel', onUp);
  renderer.domElement.addEventListener('click', onClick);
  renderer.domElement.addEventListener('pointermove', onMove);

  // v1.10.11 공용 이벤트: what the server says lies near me -- a small object (or an NPC) at each, a short 「SPACE · 줍기」
  // when I stand by it, a click on it does the same, and a 「!」 on the minimap. Keys: `ev:<kind>:<id>`.
  // v1.10.31 잡초 채집 (IDEAS 「잡초 채집」, 사용자 확정 2026-10-05): the island's weeds as the server lists them, drawn
  // square by square (one instanced batch: the weed model, or the old tuft shape without it). Only the one nearest me
  // within WEED_REACH is offered (a soft ring round it, 「SPACE · 잡초 뽑기」); pulling plays GatherWeed for about a
  // second -- moving, a window opening or leaving the island in that time calls it off -- and only the server's answer
  // takes the weed away (for everyone: removeWeeds).
  const WEED_CELL = 30; const WEED_GRID = 4; const WEED_REACH = 1.6; const WEED_MS = 1400; const WEED_LIFT = 620; /* v1.10.89 assets 37: 1.4 s, the weed comes up at the clip's lift event (0.62 s) */ const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0);
  let weedCells = []; let weedBatches = { broad: [], tuft: [], fern: [] }; let pulledKind = 'broad'; let pulledSize = 1; const weedById = new Map(); let weedGrid = new Map(); let weedKey = null; let gather = null;
  const weedRing = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff7c2, transparent: true, opacity: 0.85, depthWrite: false }));
  weedRing.visible = false; weedRing.renderOrder = 1; scene.add(weedRing);
  const gridKey = (x, z) => `${Math.floor(x / WEED_GRID)},${Math.floor(z / WEED_GRID)}`;
  // v1.10.90 잡초 게시판 (IDEAS #future-weed-board): a notice board by the town hall's gate, off the path (the farm sign's
  // model, its face toward the plaza); SPACE opens the rankings (app.js)
  let weedBoard = null;
  function prepareWeedBoard() {
    if (weedBoard) return;
    const T = globalThis.IslandTerrain; const p = T.townhallWorld(-5, T.TOWNHALL.yard.z1 + 2.5);
    const root = new THREE.Group(); root.position.set(p.x, heightAt(p.x, p.z), p.z); root.rotation.y = Math.atan2(p.x, p.z); scene.add(root); // its face (-z) toward the plaza
    const post = new THREE.Group(); mesh(new THREE.BoxGeometry(1.4, 0.7, 0.08), mat(0xe9d8b4), 0, 1.29, 0, post); mesh(new THREE.BoxGeometry(0.1, 1.3, 0.1), mat(0x8a6a48), 0, 0.65, 0, post);
    root.add(post); assets.attach('farm.sign', root, post);
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 228; const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#2f5a2a'; ctx.textAlign = 'center'; ctx.font = 'bold 58px sans-serif'; ctx.fillText('🌱 잡초 게시판', 256, 100); ctx.font = '32px sans-serif'; ctx.fillStyle = '#4a3020'; ctx.fillText('오늘 뽑은 순위 · 납품 순위', 256, 170);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.6), new THREE.MeshBasicMaterial({ map: texture, transparent: true, ...SIGN_PUSH })); face.position.set(0, 1.29, -0.0995); face.rotation.y = Math.PI; root.add(face);
    const d = { x: p.x - Math.sin(root.rotation.y) * 1.2, z: p.z - Math.cos(root.rotation.y) * 1.2 };
    eventDoors.weedboard = { x: d.x, z: d.z, name: '잡초 게시판' };
    weedBoard = { root, door: d };
  }
  function setWeeds(list) {
    prepareWeedBoard();
    if (weedCells.length) { for (const k of Object.keys(weedBatches)) assets.unbatch(weedBatches[k]); for (const c of weedCells) { scene.remove(c.procedural[0]); c.procedural[0].dispose(); } }
    weedCells = []; weedBatches = { broad: [], tuft: [], fern: [] }; weedById.clear(); weedGrid = new Map();
    if (weedKey) { delete eventDoors[weedKey]; weedKey = null; }
    const byCell = new Map();
    const kindOf = (x, z) => globalThis.IslandPilot?.weedKind?.(x, z) || 'broad'; /* (v1.10.310 잡초 편입: broad · tuft · fern, 60 : 30 : 10 by place) */
    for (const [id, x, z] of list || []) { const kind = kindOf(x, z); const k = `${Math.floor(x / WEED_CELL)},${Math.floor(z / WEED_CELL)},${kind}`; if (!byCell.has(k)) byCell.set(k, []); byCell.get(k).push({ id, x, z, kind }); }
    const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const up = new THREE.Vector3(0, 1, 0); const v = new THREE.Vector3(); const sc = new THREE.Vector3();
    for (const [k, items] of byCell) {
      const im = new THREE.InstancedMesh(island.weedGeometry, island.natureMaterial, items.length);
      const [cx, cz] = k.split(',').map(Number); const kind = items[0].kind;
      const cell = { x: (cx + 0.5) * WEED_CELL, z: (cz + 0.5) * WEED_CELL, parent: scene, procedural: [im], matrices: [], colors: null, shadow: false };
      items.forEach((w, i) => {
        const h = Math.abs(Math.sin(w.x * 12.9898 + w.z * 78.233) * 43758.5453) % 1; const size = 0.85 + h * 0.35;
        m4.compose(v.set(w.x, heightAt(w.x, w.z), w.z), q.setFromAxisAngle(up, h * TAU), sc.set(size, size, size));
        im.setMatrixAt(i, m4); cell.matrices.push(m4.clone());
        weedById.set(w.id, { cell, i, x: w.x, z: w.z, kind, size });
        const g = gridKey(w.x, w.z); if (!weedGrid.has(g)) weedGrid.set(g, []); weedGrid.get(g).push(w.id);
      });
      im.computeBoundingSphere(); im.receiveShadow = true; scene.add(im); weedCells.push(cell); weedBatches[kind].push(cell);
    }
    for (const [kind, cells] of Object.entries(weedBatches)) if (cells.length) assets.batch(`weed.${kind}`, cells);
  }
  // a weed's copy moved (lifted while pulled) or gone (NOTHING)
  function weedMatrix(w, matrix) { w.cell.procedural[0].setMatrixAt(w.i, matrix); w.cell.procedural[0].instanceMatrix.needsUpdate = true; w.cell.matrices[w.i] = matrix.clone(); assets.refill(w.cell); }
  function removeWeeds(ids) {
    for (const id of ids || []) {
      const w = weedById.get(id); if (!w) continue;
      if (gather?.id === id && !gather.pending) endGather(false);
      weedMatrix(w, NOTHING); weedById.delete(id); pulledKind = w.kind || 'broad'; pulledSize = w.size || 1; /* (v1.10.310: the one pulled shown in the hand -- holdWeed right after; 313 A1: as big as it stood) */
      const g = weedGrid.get(gridKey(w.x, w.z)); if (g) g.splice(g.indexOf(id), 1);
      if (weedKey === `weed:${id}`) { delete eventDoors[weedKey]; weedKey = null; }
    }
  }
  function nearestWeed() {
    const p = me.root.position; let best = null; let bestD = WEED_REACH;
    for (let gx = -1; gx <= 1; gx += 1) for (let gz = -1; gz <= 1; gz += 1) {
      for (const id of weedGrid.get(`${Math.floor(p.x / WEED_GRID) + gx},${Math.floor(p.z / WEED_GRID) + gz}`) || []) {
        const w = weedById.get(id); if (!w) continue; const d = Math.hypot(w.x - p.x, w.z - p.z); if (d < bestD) { best = id; bestD = d; }
      }
    }
    return best;
  }
  function stepWeeds(dt) {
    // (문제 기록 2회차 공통 오류: the weed being pulled can leave the list -- a whole new list after the weeds grew or
    // wilted, or taken while the pull was waiting on the server -- and its id pointed at nothing)
    if (gather?.kind === 'weed' && !weedById.has(gather.id) && !gather.pending) endGather(false);
    const id = gather?.kind === 'weed' ? (weedById.has(gather.id) ? gather.id : null) : nearestWeed(); const key = id ? `weed:${id}` : null;
    if (key !== weedKey) { if (weedKey) delete eventDoors[weedKey]; weedKey = key; if (key) { const w = weedById.get(id); eventDoors[key] = { x: w.x, z: w.z, name: '잡초 · 뽑기', resource: true }; } }
    const w = id && weedById.get(id);
    let selected = w; let nearest = w ? Math.hypot(w.x-me.root.position.x,w.z-me.root.position.z) : WEED_REACH;
    let resourceKey = null;
    for (const [k,d] of Object.entries(eventDoors)) if (d.resource && !k.startsWith('weed:')) { const dist = Math.hypot(d.x-me.root.position.x,d.z-me.root.position.z); if (dist<nearest) { nearest=dist; selected=d; resourceKey=k; } }
    if (resourceKey && weedKey) { delete eventDoors[weedKey]; weedKey=null; }
    weedRing.visible = Boolean(selected); weedRing.scale.setScalar(selected?.tree ? 2.5 : 1);
    if (selected) { const p=selected.tree || selected; weedRing.position.set(p.x,heightAt(p.x,p.z)+0.04,p.z); }
    stepGather(dt); stepQuarry(dt);
  }
  // v1.10.40 채집 상호작용 공통 시스템 (IDEAS 잡초 채집 후속 확정 2026-10-07): one gathering at a time, any kind --
  // { kind, id, ms, anim, at, onStep(t), onDone(ok) }. While it runs I stay where I stand (the arrows do nothing, step()),
  // the camera still turns; it ends done after `ms`, or called off by a window, leaving the island or endGather(false).
  // v1.10.89 행동 중 이동 잠금 (IDEAS #future-action-move-lock): a one-off motion (an emote, standing up, a hand-over, a
  // pick-up) holds me where I stand until its clip has played out -- the arrows stay pressed and move me the moment it
  // ends. The clip's own length (a short default without one), never past 3 s; a window, Esc or leaving lets go at once.
  let actLock = 0;
  const actLocked = () => performance.now() < actLock;
  // standing up: on the seat while the clip plays, then a short glide out (another move, a door or a ride cancels it)
  let rising = null;
  function stepRising() {
    if (!rising) return; if (rising.space !== mySpace || sitting || me.root.position.distanceTo(rising.last || rising.from) > 0.05) { rising = null; return; } // (moved by something else meanwhile)
    const u = (performance.now() - rising.at) / 350; if (u < 0) return;
    const k = Math.min(1, u); me.root.position.lerpVectors(rising.from, rising.to, k * k * (3 - 2 * k)); rising.last = me.root.position.clone(); if (k >= 1) rising = null;
  }
  function lockForClip(played) { actLock = performance.now() + Math.min(3000, (played && me.anim?.onceLeft?.() * 1000) || 900); }
  function startGather({ kind, id = null, ms, anim = 'gather', at = null, onStep = null, waitServer = false, fruit = false, clock = false, onDone }) {
    if (gather) return false;
    gather = { kind, id, ms, anim, fruit, t: 0, startedAt: performance.now(), onStep, onDone, waitServer, clock, pending: false }; /* (clock: by the wall clock, as the server times it -- 1.10.323 mining) */
    if (at) { me.targetYaw = Math.atan2(at.x - me.root.position.x, at.z - me.root.position.z); if(waitServer) me.root.rotation.y=me.targetYaw; }
    if (anim && !me.anim?.play(anim, waitServer ? { ms, hold: true } : {})) me.hop = 1;
    return true;
  }
  function stepGather(dt) {
    if (!gather) return;
    if (isBlocked() && gather.kind !== 'sit') { endGather(false); return; } // (A-7: a window's chair keeps me seated while its window is open; 사용자 2026-10-27 「의자에 앉았다가 채팅 치려고 엔터 치면 일어나」: any seat -- sitting is standing still, a chat or a window is no reason to get up; an arrow, a move, a warp still do)
    if (gather.waitServer && me.anim && me.anim.state !== gather.anim) me.anim.play(gather.anim,{ms:gather.ms,hold:true,elapsed:gather.t});
    if (gather.pending) return;
    gather.t = gather.waitServer || gather.clock ? (performance.now()-gather.startedAt)/1000 : gather.t+dt;
    if (gather.waitServer) me.anim?.seekOnce?.(gather.t);
    gather.onStep?.(gather.t);
    if (gather.t * 1000 >= gather.ms) endGather(true);
  }
  function endGather(done) { const g = gather; if (!g) return;
    if (done && g.waitServer) { g.pending = true; g.onDone(true); return; }
    gather = null; if (g.waitServer) { me.anim?.finishOnce?.(); assets.letGo(me,'fruit'); }
    g.onDone(done);
  }
  function finishGather(ok = false) { const g = gather; if (!g?.waitServer) return false; gather=null; me.anim?.finishOnce?.(); assets.letGo(me,'fruit'); if (!ok) g.onDone(false); return true; }
  function gatherResource(ev, spec, done) {
    if (spec.pos) { me.root.position.set(spec.pos.x,heightAt(spec.pos.x,spec.pos.z),spec.pos.z); correction=null; }
    const at = ev.tree || {x:ev.x,z:ev.z};
    return startGather({kind:'resource',id:ev.id,ms:spec.ms,anim:spec.anim,at,waitServer:true,fruit:Boolean(ev.tree),
      onStep:t => { if (!ev.tree) return; if (t>=0.98 && t<1.48 && !me.holding?.fruit) assets.hold(me,'prop.harvest.fruit',0,{key:'fruit'}); if (t>=1.48) assets.letGo(me,'fruit'); },
      onDone:done});
  }
  // v1.10.42 낚시 (IDEAS ①, Codex 12): a cast on the gathering system (I stay put, the camera turns). The server picked
  // the fish and the bite; here only what shows -- FishCast (the bobber lands at its cast_line, 0.48 s), FishWait until the
  // bite, then FishBite with the bobber bobbing under a 「!」 for the bite's window; FishCatch (the rod let go at 0.42 s,
  // the fish in the hand at 0.68 s) or FishMiss. The line runs from the rod's tip (FISH_TIP in the rod's own space).
  const FISH_TIP = new THREE.Vector3(0.08, 1.38, 0); const lineFrom = new THREE.Vector3(); /* (1.10.353 ③: the line's start, kept) */
  const FISH_HOLD = { default: { at: [0, 0, -0.12], rot: [0, Math.PI / 2, 0] }, giant_tuna: { at: [0.18, -0.12, -0.14], rot: [0, Math.PI / 2, 0] },
    // v1.10.231 assets 85 (its manifest's hand: Hand.R, measured): the flank to the palm, the crab's shell upright, the sturgeon in both hands
    ...Object.fromEntries(Object.entries({ yellowtail: -0.1653, red_seabream: -0.1333, horse_mackerel: -0.1119, filefish: -0.1057, cod: -0.1538, squid: -0.1264, seahorse: -0.1073, crayfish: -0.1064, medaka: -0.0996, masu_salmon: -0.1247 }).map(([sp, z]) => [sp, { at: [0, 0, z], rot: [0, Math.PI / 2, 0] }])),
    blue_crab: { at: [0, 0, -0.1139], rot: [Math.PI / 2, 0, 0] }, sturgeon: { at: [-0.3129, -0.0681, -0.0977], rot: [-Math.PI / 2, 1.3565, Math.PI / 2] },
    // v1.10.259 assets 91 (two palms, measured) and 93 (one hand, its flank's thickness)
    dotdom: { at: [-0.3012, -0.0656, -0.2008], rot: [-1.1299, 1.3347, 1.1407] }, giant_squid: { at: [-0.4068, -0.1025, -0.0406], rot: [-2.3323, 1.2787, 2.3107] }, sunfish: { at: [-0.2367, -0.2715, -0.2799], rot: [-2.0117, 1.3347, 2.7009] }, giant_octopus: { at: [-0.4537, -0.0847, -0.1754], rot: [-0.0977, -0.0212, -1.3576] }, snakehead: { at: [-0.3423, -0.0605, -0.086], rot: [-2.0117, 1.3347, 2.0009] }, salmon: { at: [-0.3833, -0.0694, -0.0815], rot: [-1.5708, 1.3565, 1.5708] }, king_catfish: { at: [-0.3423, -0.0045, -0.1794], rot: [-0.8093, 1.2787, 0.8309] }, taimen: { at: [-0.2074, -0.0451, -0.1448], rot: [-2.3323, 1.2787, 2.3107] }, golden_carp: { at: [-0.3305, -0.0859, -0.0539], rot: [-2.0117, 1.3347, 2.0009] },
    minnow: { at: [0, 0, -0.1027], rot: [0, 1.5708, 0] }, bitterling: { at: [0, 0, -0.0984], rot: [0, 1.5708, 0] }, bluegill: { at: [0, 0, -0.1083], rot: [0, 1.5708, 0] }, barbel_steed: { at: [0, 0, -0.1242], rot: [0, 1.5708, 0] }, bass: { at: [0, 0, -0.1384], rot: [0, 1.5708, 0] }, rainbow_trout: { at: [0, 0, -0.1297], rot: [0, 1.5708, 0] },
    lenok: { at: [0, 0, -0.12548], rot: [0, 1.5708, 0] }, kumgang_minnow: { at: [0, 0, -0.10104], rot: [0, 1.5708, 0] } /* (1.10.378 assets 132 manifest hand; 돌돔 the default) */ };
  let fishing = null;
  const fishLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xf4f1ea, transparent: true, opacity: 0.85 }));
  fishLine.frustumCulled = false; fishLine.visible = false; scene.add(fishLine);
  const bobberHolder = new THREE.Group(); bobberHolder.visible = false; scene.add(bobberHolder);
  const bobberLook = new THREE.Group(); bobberHolder.add(bobberLook);
  // v1.10.259 (총괄 #409) a big one fighting: white drops thrown up round the bobber -- the page says when (fishTugFight)
  const tugSplash = new THREE.Group(); tugSplash.visible = false; bobberHolder.add(tugSplash);
  { const dropMat = new THREE.MeshBasicMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.85, depthWrite: false }); const dropGeo = new THREE.SphereGeometry(0.09, 6, 5);
    for (let k = 0; k < 10; k += 1) { const d = new THREE.Mesh(dropGeo, dropMat); d.userData.a = (k / 10) * Math.PI * 2; d.userData.ph = k * 0.37; tugSplash.add(d); } }
  mesh(new THREE.SphereGeometry(0.06, 10, 8), mat(0xe2574c), 0, 0.03, 0, bobberLook); mesh(new THREE.SphereGeometry(0.06, 10, 8, 0, TAU, Math.PI / 2, Math.PI / 2), mat(0xffffff), 0, 0.03, 0, bobberLook);
  assets.attach('fishing.bobber', bobberHolder, bobberLook);
  // where the water is from here: the nearest open water round me (sea), a few metres out
  function waterFrom(x, z) {
    const T = globalThis.IslandTerrain; let best = null;
    if (T.dalmaru && ['river', 'lake', 'pool'].includes(T.fishWater(x, z))) { // (달마루섬: rivers, 거울호수, pools -- the ground cut below the sea's level, the surface at it)
      const D = T.dalmaru;
      for (let k = 0; k < 24; k += 1) for (const r of [1.6, 2.4, 3.2]) {
        const a = (k / 24) * TAU; const wx = x + Math.sin(a) * r; const wz = z + Math.cos(a) * r; const g = D.ground(wx, wz);
        if (D.isWater(wx, wz) && D.coastDist(wx, wz) >= 0 && !T.onBridge(wx, wz) && (!best || g < best.cd)) best = { x: wx, z: wz, cd: g, yaw: a, y: D.inCreek?.(wx, wz) && T.creekWaterY ? T.creekWaterY(wx, wz) : D.SEA }; /* (362 Codex #7: the creek's own face) */
      }
      if (best) return best;
    }
    if (T.fishWater?.(x, z) === 'river') { // v1.10.90 강 낚시: the nearest point of the stream, the float at its surface
      for (let k = 0; k < 24; k += 1) for (const r of [1.6, 2.4, 3.2]) {
        const a = (k / 24) * TAU; const wx = x + Math.sin(a) * r; const wz = z + Math.cos(a) * r; const d = T.streamDist(wx, wz);
        if (d < T.STREAM_HALF * .7 && !T.onBridge(wx, wz) && (!best || d < best.cd)) best = { x: wx, z: wz, cd: d, yaw: a, y: T.streamWaterHeight(wx, wz) };
      }
      if (best) return best;
    }
    for (let k = 0; k < 24; k += 1) {
      const a = (k / 24) * TAU; const wx = x + Math.sin(a) * 5; const wz = z + Math.cos(a) * 5;
      if (T.walkable(wx, wz) || T.coastDist(wx, wz) > -0.5) continue;
      const cd = T.coastDist(wx, wz); if (!best || cd < best.cd) best = { x: wx, z: wz, cd, yaw: a };
    }
    return best;
  }
  // v1.10.89 원격 낚시 (IDEAS #future-remote-action-animation): my phase goes out as the act 'fish:<phase>' (the server
  // takes it only while it holds my cast, and names the catch itself); the others play the same rod and clips
  function fishAct(phase) { if (phase) { myAct.act = `fish:${phase}`; myAct.seat = null; } else if (myAct.act?.startsWith('fish:')) myAct.act = null; }
  // v1.10.92 잡화점 놀이 물건: used from the bag, seen by everyone near -- a firework bursts over me, bubbles float up round
  // me, a balloon in my hand for a while. Small particles of their own (nothing kept on the server but the act).
  const shows = [];
  const SHOW_COLORS = [0xff6b6b, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xc77dff, 0xffffff];
  function playShow(c, kind) {
    if (!c?.root) return;
    if (kind === 'balloon') { assets.hold(c, 'good.balloon', 0, { key: 'balloon', at: [0, -0.015, 0] }); shows.push({ c, kind, t: 0, life: 30, parts: [] }); return; }
    // (1.10.353 재사용 ①: one InstancedMesh a show -- one draw, not 36 -- taken from a pool kept per kind and given back at its end;
    // its parts' numbers in the mesh's own Float32Array [x y z vx vy vz delay] a part -- nothing made a frame)
    const im = showMesh(kind); const n = im.count; const d = im.userData.parts; const p0 = c.root.position;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2; const up = kind === 'firework' ? (Math.random() - 0.3) * 3 : 0.5 + Math.random() * 0.6; const v = kind === 'firework' ? 3 : 0.4; const k = i * 7;
      d[k] = p0.x; d[k + 1] = p0.y + (kind === 'firework' ? 4.2 : 1.2); d[k + 2] = p0.z; d[k + 3] = Math.cos(a) * v; d[k + 4] = up; d[k + 5] = Math.sin(a) * v; d[k + 6] = kind === 'bubbles' ? Math.random() * 3 : 0;
    }
    shows.push({ c, kind, t: 0, life: kind === 'firework' ? 2.4 : 5, parts: [], im });
  }
  // 1.10.355 섬 미니게임 타격감 (notes island-expansion 「캐기 미니게임 다듬기」, fishing-minigames 「타격감」): bits thrown from a point
  // -- stone chips, sparks, dust, water drops -- one InstancedMesh a burst from a pool kept per kind (as the fireworks'); a rare
  // ore's column of light; a fish leaping out of the water at the catch. The page's words, shakes and sounds: island-feel.js
  const FEEL = {
    chips: { n: 12, size: [0.07, 0.05, 0.08], color: 0x8f877b, speed: 2.2, up: 2.4, g: 9, life: 0.6, opacity: 1 },
    sparks: { n: 10, r: 0.028, color: 0xffd36a, speed: 3.4, up: 1.4, g: 3, life: 0.34, opacity: 1, add: true },
    dust: { n: 8, r: 0.09, color: 0xcdbfa9, speed: 0.7, up: 0.45, g: -0.4, life: 0.75, opacity: 0.55, grow: 2.4 },
    drops: { n: 16, r: 0.045, color: 0xe2f5ff, speed: 1.5, up: 3.1, g: 9, life: 0.7, opacity: 0.9 },
  };
  const feelPool = {}; const feels = []; const feelGeo = {}; const feelM = new THREE.Matrix4(); const feelQ = new THREE.Quaternion(); const feelS = new THREE.Vector3(); const feelP = new THREE.Vector3();
  function feelBurst(kind, at, scale = 1) {
    const k = FEEL[kind]; if (!k || !at || document.hidden) return null;
    let im = (feelPool[kind] ||= []).pop();
    if (!im) {
      feelGeo[kind] ||= k.size ? new THREE.BoxGeometry(...k.size) : new THREE.SphereGeometry(k.r, 6, 4);
      im = new THREE.InstancedMesh(feelGeo[kind], new THREE.MeshBasicMaterial({ color: k.color, transparent: true, depthWrite: false, ...(k.add ? { blending: THREE.AdditiveBlending } : {}) }), k.n);
      im.frustumCulled = false; im.userData.d = new Float32Array(k.n * 7); im.renderOrder = 3;
    }
    const d = im.userData.d; const s = Math.max(0.5, Math.min(2.5, scale));
    for (let i = 0; i < k.n; i += 1) { const a = Math.random() * Math.PI * 2; const v = k.speed * s * (0.45 + Math.random() * 0.75); const o = i * 7; d[o] = at.x; d[o + 1] = at.y; d[o + 2] = at.z; d[o + 3] = Math.cos(a) * v; d[o + 4] = k.up * s * (0.5 + Math.random() * 0.7); d[o + 5] = Math.sin(a) * v; d[o + 6] = Math.random() * Math.PI; }
    im.material.opacity = k.opacity; scene.add(im); feels.push({ im, kind, t: 0, life: k.life * (0.85 + s * 0.15), s }); return im;
  }
  let feelPillarMesh = null; let feelPillarT = -1; let feelFish = null;
  function feelPillar(at, color = 0xfff1b0) { /* (a rare ore: a column of light up from the rock, 1.4 s) */
    if (!at) return; if (!feelPillarMesh) { feelPillarMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 6, 20, 1, true).translate(0, 3, 0), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); feelPillarMesh.frustumCulled = false; }
    feelPillarMesh.material.color.setHex(color); feelPillarMesh.position.copy(at); scene.add(feelPillarMesh); feelPillarT = 0;
  }
  function feelFishJump(at, size = 1) { /* (the catch: a fish out of the water and back, 0.7 s -- its shape plain, the real one is in my hands after) */
    if (!at) return;
    if (!feelFish) { const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 7).scale(1, 0.55, 2.2), new THREE.MeshStandardMaterial({ color: 0x8fb3c4, roughness: 0.35, metalness: 0.3 })); const tail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 3).rotateX(-Math.PI / 2).translate(0, 0, -0.42), body.material); g.add(body, tail); feelFish = { g, t: -1 }; }
    feelFish.at = at.clone(); feelFish.t = 0; feelFish.size = Math.max(0.7, Math.min(2.2, size)); feelFish.g.scale.setScalar(feelFish.size); scene.add(feelFish.g);
    feelBurst('drops', at, 1.2 * feelFish.size);
  }
  function stepFeel(dt) {
    for (let i = feels.length - 1; i >= 0; i -= 1) {
      const f = feels[i]; const k = FEEL[f.kind]; f.t += dt; const d = f.im.userData.d; const u = Math.min(1, f.t / f.life);
      f.im.material.opacity = k.opacity * (1 - u * u);
      for (let j = 0; j < k.n; j += 1) {
        const o = j * 7; d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt; d[o + 4] -= k.g * dt; d[o + 6] += dt * 9;
        const sc = (k.grow ? 1 + (k.grow - 1) * u : 1 - u * 0.4) * f.s; feelQ.setFromAxisAngle(Y_UP, d[o + 6]); feelM.compose(feelP.set(d[o], d[o + 1], d[o + 2]), feelQ, feelS.set(sc, sc, sc)); f.im.setMatrixAt(j, feelM);
      }
      f.im.instanceMatrix.needsUpdate = true;
      if (u >= 1) { f.im.removeFromParent(); feelPool[f.kind].push(f.im); feels.splice(i, 1); }
    }
    if (feelPillarT >= 0 && feelPillarMesh) { feelPillarT += dt; const u = feelPillarT / 1.4; feelPillarMesh.material.opacity = u < 0.2 ? u * 3 : Math.max(0, 0.6 * (1 - (u - 0.2) / 0.8)); feelPillarMesh.scale.set(1, Math.min(1, u * 4), 1); feelPillarMesh.rotation.y += dt * 2; if (u >= 1) { feelPillarMesh.removeFromParent(); feelPillarT = -1; } }
    if (feelFish && feelFish.t >= 0) { feelFish.t += dt; const u = feelFish.t / 0.7; const g = feelFish.g; g.position.set(feelFish.at.x + (u - 0.5) * 0.9 * feelFish.size, feelFish.at.y + Math.sin(Math.min(1, u) * Math.PI) * 1.1 * feelFish.size, feelFish.at.z); g.rotation.set(0, Math.PI / 2, (0.5 - u) * 2.2); if (u >= 1) { g.removeFromParent(); feelFish.t = -1; feelBurst('drops', feelFish.at, 0.8 * feelFish.size); } }
  }
  const Y_UP = new THREE.Vector3(0, 1, 0);
  // a point of the world on the page (client px) -- where a word or the bag's flight starts
  function toClient(p) { const v = feelP.copy(p).project(camera); const r = renderer.domElement.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; }
  const showPool = { firework: [], bubbles: [] }; const showGeo = {}; const showM = new THREE.Matrix4(); const showTint = new THREE.Color();
  function showMesh(kind) {
    let im = showPool[kind].pop();
    if (!im) {
      const n = kind === 'firework' ? 36 : 14; showGeo[kind] ||= new THREE.SphereGeometry(kind === 'firework' ? 0.07 : 0.11, 8, 6);
      im = new THREE.InstancedMesh(showGeo[kind], new THREE.MeshBasicMaterial({ color: kind === 'firework' ? 0xffffff : 0xcfe9ff, transparent: true, depthWrite: false }), n);
      im.frustumCulled = false; im.userData.parts = new Float32Array(n * 7);
      if (kind === 'firework') for (let i = 0; i < n; i += 1) im.setColorAt(i, showTint.setHex(SHOW_COLORS[i % SHOW_COLORS.length]));
    }
    scene.add(im); return im;
  }
  function stepShows(dt) {
    for (let i = shows.length - 1; i >= 0; i -= 1) {
      const s = shows[i]; s.t += dt;
      if (s.im) {
        const d = s.im.userData.parts; const base = s.kind === 'firework' ? 1 : 0.55; s.im.material.opacity = Math.max(0, base * Math.min(1, (1 - s.t / s.life) * (s.kind === 'firework' ? 1 : 2.5)));
        for (let j = 0; j < s.im.count; j += 1) {
          const k = j * 7; const delay = d[k + 6]; let size = 0;
          if (s.t >= delay) { d[k] += d[k + 3] * dt; d[k + 1] += d[k + 4] * dt; d[k + 2] += d[k + 5] * dt; if (s.kind === 'firework') d[k + 4] -= 2.2 * dt; size = s.kind === 'firework' ? 1 : Math.max(0.15, Math.min(1, (1 - (s.t - delay) / (s.life - delay)) * 1.5)); } /* (a bubble from its own moment, smaller as its own time runs out) */
          showM.makeScale(size, size, size).setPosition(d[k], d[k + 1], d[k + 2]); s.im.setMatrixAt(j, showM);
        }
        s.im.instanceMatrix.needsUpdate = true;
      }
      if (s.t >= s.life) { if (s.im) { s.im.removeFromParent(); showPool[s.kind].push(s.im); } if (s.kind === 'balloon') assets.letGo(s.c, 'balloon'); shows.splice(i, 1); }
    }
  }
  // B 47 함께하는 섬: the 우체통 east of the plaza (always; a letter's notice is the app's), the birthday corner north-west
  // (banner with today's names drawn on, balloons, a cake) only on someone's birthday, and a cheer's confetti over them
  let together = null;
  function prepareTogether() {
    if (together) return together;
    const V = globalThis.IslandTerrain.VILLAGE;
    const holder = (parent, x, y, z, yaw, id, fallback) => { const root = new THREE.Group(); root.position.set(x, y, z); root.rotation.y = yaw; parent.add(root); root.add(fallback); assets.attach(id, root, fallback); return root; };
    const box = (w, h, d, color) => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(w, h, d), mat(color), 0, h / 2, 0, g); return g; };
    const M = V.mailbox; holder(scene, M.x, heightAt(M.x, M.z), M.z, M.yaw, 'together.mailbox', box(0.55, 1.4, 0.5, 0xc0392b));
    eventDoors.mailbox = { x: M.x - Math.sin(M.yaw) * 1.1, z: M.z - Math.cos(M.yaw) * 1.1, name: '우체통' };
    const MU = globalThis.IslandTerrain.MUSEUM; holder(scene, MU.x, heightAt(MU.x, MU.z), MU.z, MU.yaw, 'together.museum_exterior', box(9, 5, 7, 0xe8dcc4)); // B 47 박물관 (the outside)
    eventDoors.museum = { x: MU.x - Math.sin(MU.yaw) * 4.9, z: MU.z - Math.cos(MU.yaw) * 4.9, name: '섬 박물관 들어가기', mapName: '섬 박물관' }; // (v1.10.231: in, the 전시관) // (lib/island-together.js museumDoor, the server's)
    const B = V.birthday; const corner = new THREE.Group(); corner.position.set(B.x, heightAt(B.x, B.z), B.z); corner.rotation.y = B.yaw; corner.visible = false; scene.add(corner);
    holder(corner, 0, 0, 0, 0, 'together.birthday_banner', box(3.2, 2.3, 0.1, 0xf6d6e0));
    for (const x of [-2.1, 2.1]) holder(corner, x, 0, 0.1, 0, 'together.birthday_balloons', box(0.6, 2, 0.4, 0xff8fab));
    holder(corner, 0, 0, -1.3, 0, 'together.birthday_cake', box(0.5, 0.5, 0.5, 0xfff1e6));
    const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 192;
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.5), new THREE.MeshBasicMaterial({ map: texture, transparent: true, ...SIGN_PUSH })); label.position.set(0, 1.62, -0.24); label.rotation.y = Math.PI; corner.add(label);
    together = { corner, canvas, texture, names: [] };
    return together;
  }
  // B 47 안내 주민: always by the spawn (talking to her teaches again); while a guide step points somewhere, an arrow on
  // the ground a little ahead of me turns toward it (gone once I am there)
  let guide = null;
  function prepareGuide() {
    if (guide) return guide;
    // (문제 기록 1103 9 「안내 주민은 현재 근무표에 안 맞는데」) the guide's work is the attendance desk's day keeper's now --
    // no one stands apart for it; the arrow stays
    const c = null;
    const arrow = new THREE.Group(); arrow.visible = false; scene.add(arrow);
    const fallback = new THREE.Group(); const cone = mesh(new THREE.ConeGeometry(0.25, 0.6, 12), mat(0xffd166), 0, 0.05, 0, fallback); cone.rotation.x = -Math.PI / 2; arrow.add(fallback); assets.attach('together.guide_arrow', arrow, fallback);
    guide = { c, arrow, target: null };
    return guide;
  }
  function setGuideTarget(target) { prepareGuide().target = target && Number.isFinite(target.x) ? { x: target.x, z: target.z } : null; }
  function stepGuideArrow() {
    if (!guide) return; const t = guide.target; const p = me.root.position;
    const dx = t ? t.x - p.x : 0; const dz = t ? t.z - p.z : 0; const d = Math.hypot(dx, dz);
    guide.arrow.visible = Boolean(t) && d > 3 && !photoMode; if (!guide.arrow.visible) return;
    const x = p.x + (dx / d) * 1.6; const z = p.z + (dz / d) * 1.6; guide.arrow.position.set(x, Math.max(heightAt(x, z), p.y) + 0.06, z); /* (5회차 9 「바닥에 뭔가 파고들어가 있어」: on 대청마당's raised paving the ground under it put the arrow into the stone -- at least my own floor) */ guide.arrow.rotation.y = Math.atan2(-dx, -dz); // (its front, -Z, toward the place)
  }
  // 묶음 5 보이는 곤충 (docs/insects-visible-20261020.md, assets 62 insects-v1): the server's insects where they live, each
  // moving its own way about its spot on the server's clock (so every screen sees much the same) -- butterflies and
  // dragonflies round it in the air (now and then settling or hovering), a firefly drifting and glowing, a cicada or a
  // beetle on its tree's trunk, a grasshopper hopping about, a ladybird or a snail creeping round its flower; drawn near
  // me only; run or ridden at, it flies off (app.js tells the server: gone for everyone); with a 잠자리채, walked up to,
  // SPACE catches it (the net swung, app.js)
  const INSECT_FLY = new Set(['butterfly_cabbage', 'butterfly_blue', 'butterfly_swallowtail', 'dragonfly_red', 'dragonfly_emperor', 'butterfly_yellow', 'honeybee', 'hawkmoth_hummingbird']); // (v1.10.261: three more over the flowers)
  const INSECT_HOP = new Set(['grasshopper', 'cricket', 'snow_springtail']); // (v1.10.261: the hoppers)
  const INSECT_TREE = new Set(['cicada', 'rhinoceros_beetle', 'stag_beetle']);
  const INSECT_HALF = 0.15; // (3회차 1 곤충 크기: every insect 0.3 m long -- island-assets INSECT_LONG)
  const INSECT_NEAR = 40; const INSECT_SCARE = 5; const INSECT_REACH = 2 + INSECT_HALF;
  let insectList = []; const insectShown = new Map(); let insectNet = false; let onInsectScare = null;
  // v1.10.260 곤충 손맛 (gamecenter-notes docs/insect-catch-improve-20261107.md 1~3절, assets 103): SPACE (a phone's 상호작용) held
  // with the net aims it (NetReady), walking then is a sneak (NetSneak at its 0.444 m/s); let go, it swings -- down over a thing
  // on a flower or the grass, sideways at one flying, a jump at one on a trunk (none near: sideways); a short tap swings at once.
  // At the swing's hit (its clip's own place for the hoop) an insect within 0.9 m of the hoop goes into the bag (0.7x, Struggle),
  // the bag closes (NetTwist); the server's yes: a plain one a cheer, a good one peeked at and held out (258); a miss: a stumble,
  // dust, and the insect away (Alert, TakeOff, Flee -- landing where the server says; a snail hides in its shell)
  const NET_SW = { down: { clip: 'netSwingDown', hit: 180, ms: 400, fx: 'fx.net_swoosh_down' }, side: { clip: 'netSwingSide', hit: 160, ms: 400, fx: 'fx.net_swoosh_side' }, jump: { clip: 'netJumpSwing', hit: 250, ms: 550, fx: 'fx.net_swoosh_up' } };
  const NET_HOOP_AT = { down: [0.05, 0.14, -1.0], side: [0, 0.945, -1.01], jump: [0.05, 1.95, -0.8] }; // (net-moves.json: the hoop at the hit, my own frame)
  const NET_CLIPS = { ready: 'netReady', sneak: 'netSneak', down: 'netSwingDown', side: 'netSwingSide', jump: 'netJumpSwing', twist: 'netTwist', miss: 'netMiss', cheer: 'netCheer', peek: 'netPeek' };
  const NET_HIT_R = 0.9; const SNEAK_SPEED = 0.444; const NET_TAP_MS = 200; const NET_TWIST_MS = 300; const NET_CLOSE_MS = 200;
  let netAim = null; let netBag = null; let netPoseUntil = 0; const fxs = []; let camNear = null; let poseHeld = 0; // (camNear, poseHeld: the tests' photos only)
  const netLog = []; const netAct = (a) => { myAct.act = a ? `net:${a}` : null; myAct.seat = null; myAct.n += 1; if (a) { netLog.push(a); if (netLog.length > 20) netLog.shift(); } }; // (the debug's: the moves in order)
  // where (x, y, z) of my own frame is in the world (x right, -z ahead: the clips' frame)
  function mine([x, y, z]) { const p = me.root.position; const r = me.root.rotation.y; return new THREE.Vector3(p.x - x * Math.cos(r) - z * Math.sin(r), p.y + y, p.z + x * Math.sin(r) - z * Math.cos(r)); }
  // a short effect: the model where it is, grown a little, gone after ms
  const fxPool = new Map(); /* (1.10.353 재사용 ④: the swoosh's holder by its id, as the marks') */
  function fxAt(id, at, yaw, ms, grow = 1.3) { let g = fxPool.get(id)?.pop(); if (!g) { g = new THREE.Group(); assets.attach(id, g, null); } g.position.copy(at); g.rotation.set(0, yaw, 0); g.scale.setScalar(1); scene.add(g); fxs.push({ g, id, t: 0, ms, grow }); }
  function stepFx(dt) { for (let i = fxs.length - 1; i >= 0; i -= 1) { const f = fxs[i]; f.t += dt * 1000; const k = Math.min(1, f.t / f.ms); f.g.scale.setScalar(1 + (f.grow - 1) * k); if (k >= 1) { f.g.removeFromParent(); const list = fxPool.get(f.id) || []; if (list.length >= 4) assets.detach?.(f.g); else { list.push(f.g); fxPool.set(f.id, list); } fxs.splice(i, 1); } } }
  // its small sounds (WebAudio, quiet): the swish, the bag's close, the flutter inside, a sparkle
  let netAudio = null;
  function netSound(kind) {
    try {
      netAudio ||= new (window.AudioContext || window.webkitAudioContext)(); const a = netAudio; const t = a.currentTime; const g = a.createGain(); g.connect(a.destination);
      const note = (type, f0, f1, at, len, vol) => { const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t + at); o.frequency.exponentialRampToValueAtTime(f1, t + at + len); const v = a.createGain(); v.gain.setValueAtTime(vol, t + at); v.gain.exponentialRampToValueAtTime(0.0001, t + at + len); o.connect(v); v.connect(g); o.start(t + at); o.stop(t + at + len + 0.02); };
      if (kind === 'swish') note('sawtooth', 900, 180, 0, 0.16, 0.025);
      else if (kind === 'close') { note('square', 420, 300, 0, 0.05, 0.02); note('square', 380, 260, 0.06, 0.05, 0.02); }
      else if (kind === 'flutter') for (let k = 0; k < 4; k += 1) note('triangle', 260, 200, k * 0.08, 0.04, 0.018);
      else if (kind === 'bonk') { note('sine', 180, 70, 0, 0.14, 0.09); note('triangle', 520, 240, 0, 0.06, 0.03); } /* (313 A8: a net on an islander) */
      else if (kind === 'sparkle') { note('sine', 1320, 1760, 0, 0.12, 0.03); note('sine', 1760, 2350, 0.08, 0.14, 0.025); }
    } catch {}
  }
  // the bag's two looks on my net (its nodes)
  // (v1.10.261 총괄: both looks showed till the first close -- set open as the net comes into my hand, in stepTool)
  function setBag(closed) { const o = me.holding?.bugnet?.object; if (!o) return; const u = o.userData; u.bagSet = true; u.bagOpen ??= o.getObjectByName('bag_open') || null; u.bagClosed ??= o.getObjectByName('bag_closed') || null; if (u.bagOpen) u.bagOpen.visible = !closed; if (u.bagClosed) u.bagClosed.visible = Boolean(closed); }
  // an insect off: Alert (0.8 s) then TakeOff and Flee up and away (the server puts it elsewhere); a snail into its shell
  function insectAway(h, alert = false) { if (!h || h.flee || h.hide > performance.now()) return; /* (Codex 251-260 #10: hidden once, it may hide again) */ if (h.b.species === 'snail') { h.hide = performance.now() + 4000; return; } h.flee = { t: alert ? -0.8 : 0, x: Math.random() - 0.5, z: Math.random() - 0.5 }; }
  function setInsects(list, net) { if (Array.isArray(list)) insectList = list; if (net !== undefined) insectNet = Boolean(net); }
  function insectsGone(ids) { const gone = new Set(ids || []); insectList = insectList.filter((b) => !gone.has(b.id)); for (const id of gone) { const h = insectShown.get(id); if (h && !h.flee) h.flee = { t: 0, x: Math.random() - 0.5, z: Math.random() - 0.5 }; } } // (v1.10.260: my own catch's gone comes too, maybe before my answer -- the bag is let go only by netFail)
  // (v1.10.260) run off: where the server put it -- the one shown here flies off first, then comes back there
  function insectsMoved(list) { for (const m of list || []) { const b = insectList.find((x) => x.id === m.id); if (b) Object.assign(b, m); const h = insectShown.get(m.id); if (h) insectAway(h); } }
  const insectHash = (id, k) => { let h = 2166136261; for (const ch of `${id}:${k}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 10000) / 10000; };
  function insectHolder(species) {
    const c = { root: new THREE.Group(), mixer: null, actions: {}, want: 'Rest', now: null, gone: false,
      play(name) { c.want = name; if (!c.mixer || c.now === name) return; const next = c.actions[name] || c.actions.Rest || c.actions.Crawl; if (!next) return; next.reset().fadeIn(0.15).play(); c.actions[c.now]?.fadeOut(0.15); c.now = name; },
      dispose() { c.gone = true; c.root.removeFromParent(); } };
    scene.add(c.root); assets.creature([`insect.${species}`], c); return c;
  }
  // where the insect is now, its facing and its clip (t: seconds on the server's clock)
  function insectPose(b, t) {
    const ph = insectHash(b.id, 1) * TAU; const g = heightAt(b.x, b.z);
    // (v1.10.261) a moth round its lamp, 0.3 m under its top; a water strider out on its water by the bank, gliding about
    if (b.type === 'lamp') { const a = ph + t * 1.3; return { x: b.x + Math.cos(a) * 0.5, y: g + 2.35 + Math.sin(t * 2.1 + ph) * 0.1, z: b.z + Math.sin(a) * 0.5, yaw: Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI, clip: 'Fly' }; }
    if (b.type === 'shore') { const ox = b.x + (b.wx || 0) * 0.9; const oz = b.z + (b.wz || 0) * 0.9; const a = ph + t * 0.35; const x = ox + Math.cos(a) * 0.25; const z = oz + Math.sin(a) * 0.25; const wy = globalThis.IslandTerrain.streamWaterHeight?.(x, z); return { x, y: Number.isFinite(wy) ? wy + 0.01 : heightAt(x, z), z, yaw: Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI, clip: Math.sin(t * 0.8 + ph) > 0.3 ? 'Fly' : 'Rest' }; }
    if (INSECT_FLY.has(b.species) || b.species === 'firefly') {
      const dragon = b.species.startsWith('dragonfly'); const cycle = 14; const at = (t + ph * 3) % cycle;
      if (!dragon && b.species !== 'firefly' && at > cycle - 4) return { x: b.x, y: g + 0.32, z: b.z, yaw: ph, clip: 'Rest' }; // (a butterfly on its flower)
      const hover = dragon && at % 6 > 4.5; const a = ph + (t - (hover ? (at % 6) - 4.5 : 0)) * (dragon ? 1.4 : b.species === 'firefly' ? 0.35 : 0.8); const R = b.species === 'firefly' ? 1.6 : 1.4;
      return { x: b.x + Math.cos(a) * R, y: g + (b.species === 'firefly' ? 0.9 : 1.1) + Math.sin(t * 1.7 + ph) * 0.3, z: b.z + Math.sin(a) * R, yaw: Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI, clip: hover ? 'Rest' : 'Fly' };
    }
    if (b.type === 'tree') { const r = (b.r || 0.3) + 0.06; /* (v1.10.261: by its spot -- a winter moth or a scorpionfly too) */ const up = 1.3 + insectHash(b.id, 2) * 0.5 + Math.max(0, Math.sin(t * 0.3 + ph)) * 0.25; return { x: b.x + Math.cos(ph) * r, y: g + up, z: b.z + Math.sin(ph) * r, trunk: ph, clip: Math.cos(t * 0.3 + ph) > 0.2 && Math.sin(t * 0.3 + ph) > 0 ? 'Crawl' : 'Rest' }; }
    if (INSECT_HOP.has(b.species)) { const k = Math.floor((t + ph) / 5); const u = ((t + ph) % 5) / 0.6; const spot = (n) => ({ x: b.x + (insectHash(b.id, 10 + (n % 7)) - 0.5) * 1.6, z: b.z + (insectHash(b.id, 20 + (n % 7)) - 0.5) * 1.6 }); const p0 = spot(k - 1); const p1 = spot(k); const hop = u < 1; const q = hop ? { x: p0.x + (p1.x - p0.x) * u, z: p0.z + (p1.z - p0.z) * u } : p1; return { x: q.x, y: heightAt(q.x, q.z), z: q.z, yaw: Math.atan2(p1.x - p0.x, p1.z - p0.z) + Math.PI, clip: hop ? 'Hop' : 'Rest' }; }
    const a = ph + t * (b.species === 'snail' ? 0.05 : 0.18); const R = 0.35; // (the creepers, round their flower or tuft)
    return { x: b.x + Math.cos(a) * R, y: g + (b.type === 'flower' ? 0.24 : 0.02), z: b.z + Math.sin(a) * R, yaw: Math.atan2(-Math.sin(a), Math.cos(a)) + Math.PI, clip: 'Crawl' };
  }
  let insectHeld = null; /* (475: a test holds the drawn insects still -- CI's slow page let one wander out of the swing's fan) */
  function stepInsects(dt, moving) {
    const m = me.root.position; const t = insectHeld ?? (Date.now() + serverOffset) / 1000; const near = INSECT_NEAR * (quality === 0 ? 0.6 : 1);
    const want = mySpace === 'island' ? insectList.filter((b) => Math.hypot(b.x - m.x, b.z - m.z) < near) : [];
    const ids = new Set(want.map((b) => b.id));
    for (const [id, h] of insectShown) if (!ids.has(id) && !h.flee) { h.c.dispose(); insectShown.delete(id); }
    const fast = moving && (paceRun || cycling);
    for (const b of want) {
      let h = insectShown.get(b.id); if (!h) { h = { c: insectHolder(b.species), b }; insectShown.set(b.id, h); }
      const q = insectPose(b, t); h.c.root.position.set(q.x, q.y, q.z);
      if (q.trunk !== undefined) h.c.root.rotation.set(Math.PI / 2, Math.atan2(Math.cos(q.trunk), Math.sin(q.trunk)), 0, 'YXZ'); // (stood up on the trunk, -Z up, its belly to the bark)
      else h.c.root.rotation.set(0, q.yaw, 0, 'YXZ');
      const nowMs = performance.now();
      if (h.hide > nowMs) { h.c.play(h.hide - nowMs > 3500 ? 'TakeOff' : 'Flee'); continue; } // (v1.10.260: a snail in its shell)
      h.c.play(h.alertUntil > nowMs ? 'Alert' : q.clip);
      // (v1.10.260 3절) walked up to (not aiming): a common or normal one notices at 2 m, a rare one at 4 m (Alert); come on
      // within 1.5 s and it is off
      if (moving && !fast && !netAim?.aiming && !h.flee) { const d = Math.hypot(q.x - m.x, q.z - m.z); if (d < (b.grade === 'rare' ? 4 : 2)) { if (!h.alertAt || nowMs - h.alertAt > 3000) { h.alertAt = nowMs; h.alertD = d; h.alertUntil = nowMs + 800; } else if (nowMs - h.alertAt < 1500 && d < h.alertD - 0.3 && !h.scared) { h.scared = true; insectAway(h); onInsectScare?.(b.id); } } }
      if (b.species === 'firefly') { h.glow ||= (() => { let found = null; h.c.root.traverse((o) => { for (const mm of [].concat(o.material || [])) if (mm.name === 'glow') found = mm; }); return found; })(); if (h.glow) h.glow.emissiveIntensity = 1.2 + Math.sin(t * 3 + insectHash(b.id, 3) * 6) * 1.0; }
      if (fast && !h.scared && Math.hypot(q.x - m.x, q.z - m.z) < INSECT_SCARE) { h.scared = true; insectAway(h); onInsectScare?.(b.id); }
    }
    for (const [id, h] of insectShown) { // flying off (scared, or caught by someone else): up and away, then gone
      if (!h.flee) continue; h.flee.t += dt; if (h.flee.t < 0) { h.c.play('Alert'); continue; } /* (260: noticed first) */ const p = h.c.root.position; p.y += dt * 2.4; p.x += h.flee.x * dt * 4; p.z += h.flee.z * dt * 4; h.c.root.rotation.set(0, Math.atan2(h.flee.x, h.flee.z) + Math.PI, 0); h.c.play(h.flee.t < 0.5 ? 'TakeOff' : 'Flee');
      if (h.flee.t > 1.4) { h.c.dispose(); insectShown.delete(id); }
    }
  }
  // the insect nearest me within reach (not flying off) -- the catch prompt's
  function nearInsect() { const m = me.root.position; let best = null; let bd = INSECT_REACH; for (const [, h] of insectShown) { if (h.flee) continue; const p = h.c.root.position; const d = Math.hypot(p.x - m.x, p.z - m.z); if (d < bd) { bd = d; best = h; } } return best; }
  // caught (by me, the net's swing): the insect gone at once, a cheer once the swing is down
  function insectSwing(id) {
    insectList = insectList.filter((b) => b.id !== id);
    if (netBag?.id === id) { netBag.ok = true; setTimeout(netNext, 0); return; } // (v1.10.260: in my bag -- the cheer or the peek after its flutter; next tick: the page's 자랑 asked first)
    const h = insectShown.get(id); if (h) { h.c.dispose(); insectShown.delete(id); }
    setTimeout(() => { if (!gather && !fishing && !showOff) me.anim?.play('cheer'); }, 400); // (v1.10.257: a 자랑 to come -- no cheer)
  }
  // (문제 기록 3회차 22 「낚싯대·잠자리채를 들면 손에 장착, 상호작용 키로 휘두르기」, assets 66) the tool in my hand, taken
  // from the bag: the 잠자리채 swings at SPACE (NetSwing 0.8 s; at 56 % the net is down about 1 m ahead -- what is then in
  // a 1.5 m fan before me is caught, or an islander struck), the 낚싯대 is the one I fish with
  // (사용자 2026-10-26 「채 머리가 얼굴을 파고들고 휘두르기가 작아」, after 6회차 9's forward-and-up hold: two angles in the hand
  // -- carried low and ahead, the hoop at the waist before me; and NetSwing's own while it swings (assets 66 made the clip
  // for [0, 0, -0.95]: any other angle shrinks its arc) -- turned between in 0.1 s by stepTool)
  /* (361 문제 기록 090e3a14·a7dbc058 「낚시대를 뒤로 들어」: carried, the tip went up and back over the shoulder (0.39 back, 0.87 mid-step);
     turned in the hand to up and ahead -- tip (right, up, ahead) 0.11, 0.89, 0.45 standing; a cast holds it as before) */
  const ROD_CARRY = [-0.886, 0.05, 0.005];
  const NET_CARRY = [-1.4, 0.9, -0.6]; const NET_SWING = [0, 0, -0.95]; // (carried: hand to hoop about [0.5 right, 0.05 up, 0.85 ahead], the hoop 1.7 m off the head -- an angle grid, standing and walking)
  const TOOL_HOLD = { bugnet: ['together.tool_bugnet', { key: 'bugnet', at: [-0.06507324, -0.046534647, 0], rot: NET_CARRY }], fishing_rod: ['fishing.rod', { key: 'rod', rot: ROD_CARRY }],
    // (v1.10.236 빠른 칸, 사용자 「도구처럼 장착한 후에 상호작용키를 누르면 쓰는 걸로」) the things to use, in the hand as the 잡화점's (store41)
    // (총괄 236 검토: big enough to tell from afar -- the 폭죽's stick and the 비눗방울 wand in the hand, the 풍선 at my side from the hand up over my head, always up)
    firework: ['good.firework', { key: 'good', size: 0.85 }], balloon: ['good.balloon', { key: 'good', bone: 'Root', proc: [0.8, 1.0, 0], size: 1.55 }] /* (총괄 236 뒤: beside the name tag, not over it) */, bubbles: ['good.bubbles', { key: 'good', size: 0.7 }],
    pickaxe: ['quarry.pickaxe', { key: 'pickaxe', at: [-0.06507324, -0.046534647, 0], rot: [-1.4839, 0.0794, -0.1154] }] /* (1.10.323 채석장, assets 130 PICK_CARRY; PICK_SWING while it swings) */ };
  const PICK_SWING = [-2.2654, 0.0638, -1.0341];
  const HELD_GOODS = { firework: '폭죽', balloon: '풍선', bubbles: '비눗방울' };
  function holdLook(c, kind) { assets.letGo(c, 'held'); const t = TOOL_HOLD[kind]; if (t) assets.hold(c, t[0], 0, { ...t[1], key: 'held' }); } // (someone else's: what is in their hand)
  const netTurn = { carry: new THREE.Quaternion().setFromEuler(new THREE.Euler(...NET_CARRY)), swing: new THREE.Quaternion().setFromEuler(new THREE.Euler(...NET_SWING)) };
  const SWING_REACH = 1.5; const SWING_FAN = Math.PI / 3; const SWING_HIT_MS = 450; const SWING_MS = 800;
  let heldTool = null; let swingUntil = 0; let lastSwing = null;
  function showTool() {
    assets.letGo(me, 'bugnet'); assets.letGo(me, 'good'); assets.letGo(me, 'pickaxe'); if (!fishing) assets.letGo(me, 'rod');
    const t = TOOL_HOLD[heldTool]; if (t && !(heldTool === 'fishing_rod' && fishing)) assets.hold(me, t[0], 0, t[1]);
  }
  function setHeldTool(kind) { heldTool = TOOL_HOLD[kind] ? kind : null; showTool(); }
  // the thing in my hand by its hold key (v1.10.241 Codex 10판 P2: the 폭죽 and 비눗방울 too, not only the net and the rod; the 풍선 floats at my side, not in the first-person hand)
  const heldObject = () => (heldTool && heldTool !== 'balloon' ? me.holding?.[TOOL_HOLD[heldTool][1].key]?.object : null);
  // v1.10.221 도구 닳기 「툭!」: the tool in my hand snaps -- a few splinters fall from it (the page puts it away if none is left)
  const snaps = []; const snapGeo = new THREE.BoxGeometry(0.09, 0.09, 0.26); const snapMat = new THREE.MeshStandardMaterial({ color: 0xb8814a, roughness: 0.8 });
  function toolBreak() {
    const at = new THREE.Vector3(); const held = heldObject();
    if (fpHand.visible && fpTool) at.setFromMatrixPosition(fpTool.matrix); else if (held) held.getWorldPosition(at); else at.copy(me.root.position).setY(me.root.position.y + 1);
    for (let k = 0; k < 10; k += 1) { const m = new THREE.Mesh(snapGeo, snapMat); m.position.copy(at); scene.add(m); snaps.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 2.4, 1.2 + Math.random() * 1.2, (Math.random() - 0.5) * 2.4), t: 0 }); }
  }
  function stepSnaps(dt) { for (let i = snaps.length - 1; i >= 0; i -= 1) { const s = snaps[i]; s.t += dt; s.v.y -= 9 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += dt * 9; s.m.rotation.z += dt * 6; if (s.t > 1.3) { scene.remove(s.m); snaps.splice(i, 1); } } }
  // v1.10.218 B5 1인칭 손·도구: my body is not drawn in the first (V1), so the tool in my hand is drawn again at the screen's
  // lower right with a fist at its grip -- held as my body holds it, so the walk's sway and the net's swing move it too (a
  // half of the hand's travel: the grip kept about FP_GRIP before my eyes)
  // v1.10.228 1인칭 손 (gamecenter-notes docs/fp-hands-20261102.md, 사용자 「잡초 제거할 때 라거나 상호작용 할 때 손이 뭔가 하는게
  // 보이게」): the fist a low hand -- palm, the four fingers one block, the thumb -- in my own skin, my top's colour a cuff at the
  // wrist; the tool's grip as before, and an empty hand only while it does something (fpBusy): a weed pulled (the weed in it from
  // the lift), a fruit picked (the fruit in it), a SPACE's short reach, a lost thing handed back. It comes up from below the screen
  // and goes down again in about 0.2 s; its travel is the body's same move (the hand bone, as the tool's), kept on the screen.
  const fpHand = new THREE.Group(); fpHand.visible = false; scene.add(fpHand);
  const fpSkin = new THREE.MeshStandardMaterial({ color: 0xffe0c4, roughness: 0.85 }); const fpCuff = new THREE.MeshStandardMaterial({ color: 0x7cb8ff, roughness: 0.9 });
  const fpFist = new THREE.Group(); fpFist.matrixAutoUpdate = false; fpHand.add(fpFist); // (where the hand is, turned as my eyes are)
  const fpPalm = new THREE.Group(); fpPalm.scale.setScalar(0.7); fpFist.add(fpPalm); // (turned by FP_POSE)
  mesh(new THREE.BoxGeometry(0.085, 0.095, 0.036), fpSkin, 0, 0, 0, fpPalm);
  mesh(new THREE.BoxGeometry(0.08, 0.065, 0.03), fpSkin, 0, 0.075, -0.014, fpPalm).rotation.x = -0.55;
  mesh(new THREE.BoxGeometry(0.028, 0.06, 0.028), fpSkin, -0.054, 0.004, -0.012, fpPalm).rotation.z = 0.6;
  mesh(new THREE.CylinderGeometry(0.05, 0.053, 0.045, 10), fpCuff, 0, -0.07, 0, fpPalm);
  const fpHeld = new THREE.Group(); fpHeld.position.set(0, 0.07, -0.07); fpPalm.add(fpHeld); let fpHeldOf = null; // (what the hand has: in the fingers)
  const fpWeed = new THREE.Group(); for (const [x, r] of [[-0.02, 0.35], [0.016, -0.25], [0, 0]]) mesh(new THREE.ConeGeometry(0.012, 0.11, 5), mat(0x5f9a3c), x, 0.06, 0, fpWeed).rotation.z = r;
  mesh(new THREE.SphereGeometry(0.022, 6, 5), mat(0x7a5a3a), 0, -0.004, 0, fpWeed); // (a tuft, its roots: the weed out of the ground)
  const fpFruit = new THREE.Group(); mesh(new THREE.SphereGeometry(0.036, 8, 6), mat(0xd4552f), 0, 0.03, 0, fpFruit); mesh(new THREE.BoxGeometry(0.03, 0.006, 0.014), mat(0x5f9a3c), 0.012, 0.068, 0, fpFruit); // (the fruit picked: in the hand from 0.98 s, as the body's, till the hand goes down)
  fpHand.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
  /* drawn over what is before my eyes (a tree's leaves at my face, a shop's glass): its own parts last, the cuff first and the fingers over the palm */
  for (const [k, o] of [fpPalm.children[3], fpPalm.children[0], fpPalm.children[2], fpPalm.children[1], ...fpWeed.children, ...fpFruit.children].entries()) { o.renderOrder = 1000 + k; if (o.material !== fpSkin && o.material !== fpCuff) o.material = o.material.clone(); o.material.depthTest = false; o.material.transparent = true; } /* (the weed's and the fruit's colours are shared ones: their own copies; in the see-through pass, last -- with no depth test there is no depth written, and a glass front drawn after would cover it) */
  const FP_GRIP = new THREE.Vector3(0.22, -0.2, -0.45); const FP_TILT = { bugnet: new THREE.Matrix4().makeRotationX(0.5), fishing_rod: new THREE.Matrix4().makeRotationX(-0.45), catch: new THREE.Matrix4().makeRotationX(0.35) /* (1104 G: the fish raised a little toward the eyes) */ }; FP_TILT.firework = FP_TILT.catch; FP_TILT.bubbles = FP_TILT.catch; const FP_GOOD = { firework: 0.4, bubbles: 0.28 }; /* (the jar wider than the sticks) */ /* (v1.10.241: the stick and the wand held up, as the fish) */ /* (the rod leant forward) */ /* (the net tipped up from the body's low carry: the hoop in sight) */
  const FP_REST = new THREE.Vector3(0.16, -0.17, -0.42); const FP_FREE = { x: [-0.1, 0.26], y: [-0.21, 0.04], z: [-0.6, -0.32] }; /* (the empty hand: where it rests, and the screen's part it keeps to -- 70° high at 0.42 m: 0.29 either way) */
  const FP_POSE = { free: new THREE.Euler(-0.55, 0, 0.25), tool: new THREE.Euler(0.15, 0.3, 1.35) }; /* (the empty hand its back to me, the fingers ahead and a little up; round a tool's handle, across it) */
  const fpM = { cam: new THREE.Matrix4(), bone: new THREE.Matrix4(), turn: new THREE.Matrix4().makeRotationY(Math.PI), grip: new THREE.Vector3(), ref: new THREE.Vector3(), from: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1), t: new THREE.Matrix4(), box: new THREE.Box3(), size: new THREE.Vector3() };
  let fpToolOf = null; let fpTool = null; let fpUp = 0; let fpWasTool = false; let fpPulse = null; let fpTapMs = 380; /* (a test's photo may hold the reach longer) */ // fpPulse: { kind: 'tap' | 'give', at, ms, item }
  const fpPulseOn = () => Boolean(fpPulse) && performance.now() - fpPulse.at < fpPulse.ms;
  const fpBusy = () => Boolean(gather && ['weed', 'resource'].includes(gather.kind)) || fpPulseOn();
  const fpAnchor = new THREE.Object3D(); // on my right hand's bone (the model's), else the procedural arm's end
  function handAnchor() {
    if (me.fpBoneOf !== me.assetRoot) { let bone = null; me.assetRoot?.traverse((o) => { if (!bone && o.isBone && /^Hand\.?R$/.test(o.name)) bone = o; }); me.fpBone = bone; me.fpBoneOf = me.assetRoot; }
    const at = me.fpBone || me.armR; if (!at) return null;
    if (fpAnchor.parent !== at) { at.add(fpAnchor); fpAnchor.position.set(0, me.fpBone ? 0 : -0.5, me.fpBone ? 0 : 0.1); }
    return fpAnchor;
  }
  function fpCopy(o) { // a held thing again in the first person's hand, a hand's size (its own size under a bone may be anything)
    const c = o.clone(); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1); c.traverse((x) => { x.castShadow = false; if (x.material) { x.material = [].concat(x.material).map((m) => Object.assign(m.clone(), { depthTest: false, transparent: true })); if (x.material.length === 1) [x.material] = x.material; x.renderOrder = 1010; } }); // (over what is before my eyes, as the hand)
    fpM.box.setFromObject(c).getSize(fpM.size); const big = Math.max(fpM.size.x, fpM.size.y, fpM.size.z); if (big > 0) c.scale.setScalar(0.16 / big);
    return c;
  }
  function stepFpHand(on, dt) {
    const caught = on && !photoMode ? me.holding?.catch?.object : null; // (1104 G, 총괄 237 검토: a fish caught in the first person in the hand, held up before the eyes as a tool is)
    const held = caught?.parent ? caught : on && !photoMode ? heldObject() : null; const tool = held?.parent ? held : null;
    const busy = !tool && on && !photoMode && !isBlocked() && fpBusy();
    fpUp = tool ? 1 : Math.max(0, Math.min(1, fpUp + (busy ? dt : -dt) / 0.14));
    const src = tool || (fpUp > 0 ? handAnchor() : null);
    const was = fpHand.visible; fpHand.visible = Boolean(src?.parent); if (!fpHand.visible) { fpUp = 0; return; }
    const skin = me.look?.skinColor || '#ffe0c4'; if (fpSkin.userData.of !== skin) { fpSkin.color.set(skin); fpSkin.userData.of = skin; }
    const cuff = me.sleeve || '#7cb8ff'; if (fpCuff.userData.of !== cuff) { fpCuff.color.set(cuff); fpCuff.userData.of = cuff; }
    /* the hand's bone in my body's frame, turned to face the camera's -z (made now: a draw skipped, or the eyes' head bone made
    alone, leaves the hand's a body's step behind) */
    src.parent.updateWorldMatrix(true, false); src.updateMatrix(); fpM.bone.copy(me.root.matrixWorld).invert().multiply(src.parent.matrixWorld).premultiply(fpM.turn); fpM.grip.setFromMatrixPosition(fpM.bone);
    fpM.cam.compose(camera.position, camera.quaternion, fpM.one);
    if (tool) {
      if (fpToolOf !== src) { if (fpTool) fpHand.remove(fpTool); fpTool = src.clone(); fpTool.matrixAutoUpdate = false; fpTool.traverse((o) => { o.castShadow = false; }); fpHand.add(fpTool); fpToolOf = src; }
      fpTool.visible = true;
      if (was && fpWasTool && tool !== caught) fpM.ref.lerp(fpM.grip, Math.min(1, dt * 1.5)); else fpM.ref.copy(fpM.grip); /* (1104 G: the catch held still before the eyes -- not after the body's lift) */
      fpM.bone.premultiply(fpM.t.makeTranslation(-fpM.grip.x, -fpM.grip.y, -fpM.grip.z)).premultiply(FP_TILT[tool === caught ? 'catch' : heldTool] || FP_TILT.fishing_rod);
      fpM.p.copy(fpM.grip).sub(fpM.ref).multiplyScalar(0.5).add(FP_GRIP); fpM.bone.premultiply(fpM.t.makeTranslation(fpM.p.x, fpM.p.y, fpM.p.z));
      fpM.bone.premultiply(fpM.cam);
      fpTool.matrix.multiplyMatrices(fpM.bone, src.matrix); if (tool !== caught && FP_GOOD[heldTool]) fpTool.matrix.multiply(fpM.t.makeScale(FP_GOOD[heldTool], FP_GOOD[heldTool], FP_GOOD[heldTool])); /* (v1.10.241: a thing to use at a hand's size before the eyes -- its body size is for being seen from afar) */
      fpM.p.setFromMatrixPosition(fpM.bone);
    } else {
      if (fpTool) fpTool.visible = false;
      if (!was || fpWasTool) fpM.from.copy(fpM.grip); // (where the hand was when it began: its travel from there)
      fpM.p.copy(fpM.grip).sub(fpM.from).multiplyScalar(0.35).add(FP_REST); // (the body's reach, smaller before the eyes)
      for (const k of ['x', 'y', 'z']) fpM.p[k] = Math.min(FP_FREE[k][1], Math.max(FP_FREE[k][0], fpM.p[k]));
      const up = fpUp * fpUp * (3 - 2 * fpUp); fpM.p.y -= (1 - up) * 0.3; // (from below the screen)
      if (fpPulseOn()) { const k = Math.sin(Math.PI * Math.min(1, (performance.now() - fpPulse.at) / fpPulse.ms)); fpM.p.z -= k * (fpPulse.kind === 'give' ? 0.16 : 0.1); fpM.p.y += k * 0.04; } // (reached out, and back)
      fpM.p.applyMatrix4(fpM.cam);
    }
    if (fpWasTool !== Boolean(tool) || !was) fpPalm.rotation.copy(tool ? FP_POSE.tool : FP_POSE.free);
    fpWasTool = Boolean(tool);
    fpFist.matrix.compose(fpM.p, camera.quaternion, fpM.one);
    const item = tool ? null : gather?.kind === 'weed' && gather.t * 1000 >= WEED_LIFT ? fpWeed : (gather?.fruit && gather.t >= 0.98 ? fpFruit : null) || (fpPulseOn() && fpPulse.kind === 'give' ? fpPulse.item : null) || null;
    if (item !== fpHeldOf) { fpHeld.clear(); fpHeldOf = item; if (item) fpHeld.add(item === fpWeed || item === fpFruit ? item : fpCopy(item)); }
  }
  // how far before me (x, z) is, Infinity outside the fan (game yaw 0 faces +z)
  function inFan(x, z, reach = SWING_REACH) {
    const m = me.root.position; const dx = x - m.x; const dz = z - m.z; const d = Math.hypot(dx, dz); if (d > reach) return Infinity;
    const a = Math.atan2(dx, dz) - me.root.rotation.y; return d < 0.4 || Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= SWING_FAN ? d : Infinity;
  }
  // SPACE with the net: the swing; resolves when the net is down with what it met -- { insect } or { resident } -- or null
  // (v1.10.260) the insect the swing is for: the nearest before me within 2.6 m; and the swing for where it is
  function netTarget() { let best = null; let bd = Infinity; for (const [, h] of insectShown) { if (h.flee || h.hide > performance.now()) continue; const p = h.c.root.position; const d = inFan(p.x, p.z, 2.6); if (d < bd) { bd = d; best = h; } } return best; }
  function netSwing() {
    const now = performance.now(); if (heldTool !== 'bugnet' || now < swingUntil || gather || fishing || sitting || netBag) return Promise.resolve(null);
    const target = netTarget(); const kind = !target ? 'side' : ['tree', 'lamp'].includes(target.b.type) ? 'jump' : target.b.type === 'shore' ? 'down' : target.c.now === 'Fly' ? 'side' : 'down'; /* (v1.10.261: a lamp's moth jumped at, a strider covered) */ const sw = NET_SW[kind];
    swingUntil = now + sw.ms; netPoseUntil = now + sw.ms + 200; me.anim?.release?.(); me.anim?.play(sw.clip); netAct(kind); netSound('swish');
    fxAt(sw.fx, me.root.position.clone(), me.root.rotation.y + Math.PI, sw.ms, 1.0); // (the streak from my feet, turned as I am: its -Z my front)
    // (Q2, CI #350 「missed, near []」: an islander squarely before me as I swing, walked a step on in the swing's 0.45 s, was
    // missed -- a hit I saw land; the one aimed at when SPACE went still counts within a step more)
    let aimed = null; let ad = Infinity; for (const { n, c, w } of wanderers) { if (!c.root.visible) continue; const d = inFan(w.x, w.z); if (d < ad) { ad = d; aimed = n; } }
    return new Promise((done) => setTimeout(() => {
      let best = null; let bd = Infinity; const hoop = mine(NET_HOOP_AT[kind]); let caught = null;
      for (const [, h] of insectShown) { if (h.flee || h.hide > performance.now()) continue; const d = h.c.root.position.distanceTo(hoop); if (d < NET_HIT_R && d < bd) { bd = d; best = { insect: h.b.id }; caught = h; } } // (260: the hoop within 0.9 m)
      if (kind === 'down') fxAt('fx.leaf_puff', new THREE.Vector3(hoop.x, heightAt(hoop.x, hoop.z), hoop.z), me.root.rotation.y, 500, 1.4);
      if (caught) { netIn(caught); setTimeout(() => netClose(), sw.ms - sw.hit); }
      else setTimeout(() => { if (!best && !netBag) netMissed(target); }, sw.ms - sw.hit); // (nothing met -- an islander struck is no miss)
      bd = best ? bd : Infinity;
      if (!best) for (const { n, c, w } of wanderers) { if (!c.root.visible) continue; const d = inFan(w.x, w.z); if (d < bd) { bd = d; best = { resident: n }; } }
      if (!best && aimed !== null) { const w = wanderers.find((o) => o.n === aimed)?.w; const m = me.root.position; if (w && Math.hypot(w.x - m.x, w.z - m.z) <= SWING_REACH + 0.8) best = { resident: aimed }; }
      const m = me.root.position; lastSwing = { t: Math.round(now), kind, x: +m.x.toFixed(2), z: +m.z.toFixed(2), yaw: +me.root.rotation.y.toFixed(2), hit: best, near: [...insectShown].map(([id, h]) => ({ id, dx: +(h.c.root.position.x - m.x).toFixed(2), dz: +(h.c.root.position.z - m.z).toFixed(2) })).filter((o) => Math.hypot(o.dx, o.dz) < 4) }; // (the debug's)
      done(best);
    }, sw.hit));
  }
  // into the bag: the insect off the island into the net's socket, small, fluttering
  const BAG_FIT = 0.18; // (총괄 #410 사진: at bag_in -- the tip -- even 0.7x stuck out; about 0.8 of the bag's width where it sits)
  function bagPut(c, o) { const sock = o?.getObjectByName('bag_1') || o?.getObjectByName('bag_in'); if (!sock) return false; sock.add(c.root); c.root.position.set(0, 0, -0.05); c.root.rotation.set(0, 0, 0); c.root.scale.setScalar(1); let tries = 0; const fit = () => { if (c.gone || c.root.parent !== sock) return; c.root.scale.setScalar(1); const m = heldSize(c.root); if (m > 1e-4) c.root.scale.setScalar(BAG_FIT / m); else if ((tries += 1) < 30) setTimeout(fit, 100); }; fit(); return true; } // (a model still loading: fitted when it comes)
  function netIn(h) {
    insectShown.delete(h.b.id); const o = me.holding?.bugnet?.object; const sock = o?.getObjectByName('bag_1') || o?.getObjectByName('bag_in');
    netBag = { id: h.b.id, h, ok: false, at: performance.now() }; const mineBag = netBag;
    setTimeout(() => { if (netBag === mineBag && !mineBag.ok) netLose(); }, 8000); // (총괄 #410: no answer in 8 s -- a dropped line: let it go, the net free again)
    if (!sock) { h.c.root.visible = false; return; }
    bagPut(h.c, o); h.c.play('Struggle'); netSound('flutter');
  }
  // the swing over with it in: NetTwist, the bag closed at its close (0.2 s)
  function netClose() { if (!netBag) return; me.anim?.play('netTwist'); netAct('twist'); netPoseUntil = performance.now() + NET_TWIST_MS + 1500; setTimeout(() => { if (netBag) { setBag(true); netBag.closed = performance.now(); netSound('close'); netNext(); } }, NET_CLOSE_MS); }
  // the server's yes (app.js), the bag closed: a plain one -- 0.5 s of flutter, NetCheer; a good one (the 자랑 asked) -- 0.8 s,
  // NetPeek (the left hand into the bag at its grab, 0.62 s), then the 자랑 (258)
  function netNext() {
    const b = netBag; if (!b?.ok || !b.closed || b.going) return; b.going = true;
    const good = showOff?.kind === 'insect' && showOff.phase === 'wait';
    setTimeout(() => {
      if (netBag !== b) return;
      if (good) { me.anim?.play('netPeek'); netAct('peek'); netPoseUntil = performance.now() + 1100; setTimeout(() => { b.h.c.dispose(); }, 620); setTimeout(() => { netBag = null; setBag(false); netAct(null); if (showOff?.phase === 'wait') showBegin(); }, 1000); }
      else { b.h.c.dispose(); me.anim?.play('netCheer'); netAct('cheer'); netPoseUntil = performance.now() + 1100; setTimeout(() => { if (netBag === b) { netBag = null; setBag(false); netAct(null); } }, 1000); }
    }, good ? 800 : 500);
  }
  // the server said no: the bag opens, the insect out and away
  function netLose() { const b = netBag; if (!b) return; netBag = null; setBag(false); b.h.c.root.removeFromParent(); scene.add(b.h.c.root); b.h.c.root.position.copy(mine([0, 1.2, -1])); b.h.c.root.scale.setScalar(1); insectShown.set(b.id, b.h); insectAway(b.h); me.anim?.play('netMiss'); netAct('miss'); netPoseUntil = performance.now() + 700; setTimeout(() => netAct(null), 600); }
  // nothing met: a stumble, the dust at my feet, the one I swung at away (the server moves it)
  function netMissed(target) {
    me.anim?.play('netMiss'); netAct('miss'); netPoseUntil = performance.now() + 700; setTimeout(() => { if (!netBag) netAct(null); }, 600);
    fxAt('fx.dust_puff', me.root.position.clone(), me.root.rotation.y, 600, 1.5);
    if (target && !target.flee) { target.scared = true; insectAway(target, true); onInsectScare?.(target.b.id); } // (Alert first, then away)
  }
  // SPACE (or 상호작용) down with the net: aiming after 0.2 s held; let go: the swing (a short tap: at once)
  function netAimStart() {
    if (heldTool !== 'bugnet' || mySpace !== 'island' || gather || fishing || sitting || netBag || near !== 'tool:swing' || performance.now() < swingUntil) return false;
    netAim = { at: performance.now(), aiming: false, kind: null }; netAim.timer = setTimeout(() => { if (netAim) netAim.aiming = true; }, NET_TAP_MS); return true;
  }
  function netAimEnd() { const a = netAim; if (!a) return false; netAim = null; clearTimeout(a.timer); if (a.aiming) me.anim?.release?.(); if (a.kind) netAct(null); return true; } /* (Codex 251-260 #3: the others' screens let go of my ready/sneak too; a swing sends its own) */
  // (each frame) aiming: NetReady standing, NetSneak walking; the net's swing angle kept
  function stepNetAim(moving) {
    const a = netAim; if (!a?.aiming) return; const kind = moving ? 'sneak' : 'ready'; netPoseUntil = performance.now() + 150;
    if (a.kind !== kind) { a.kind = kind; me.anim?.loop?.(NET_CLIPS[kind]); netAct(kind); }
  }
  // (by the clock, not the frames -- CI #307: a slow runner's few frames left the hand half turned): the swing's angle
  // 0.1 s into it, the carrying one 0.1 s after
  function stepTool() {
    const o = me.holding?.bugnet?.object; if (!o || me.holding.bugnet.bone === 'Hand.L') return; /* (v1.10.257: in the left hand for a 자랑 -- its own angle there) */ const now = performance.now();
    if (!o.userData.bagSet) setBag(false);
    const until = Math.max(swingUntil, netPoseUntil); const u = o.userData; const dtm = Math.min(100, now - (u.netT ?? now)); u.netT = now; // (v1.10.260: every Net* move -- aiming, the swings, the bag -- at the swing's angle, turned in 0.1 s either way, by the clock)
    const k = u.netK = Math.max(0, Math.min(1, (u.netK ?? 0) + (now < until ? 1 : -1) * dtm / 100));
    o.quaternion.slerpQuaternions(netTurn.carry, netTurn.swing, k);
  }
  // (tests) the net's hoop, my hand and head, from my feet in my own frame: [right, up, forward]
  function toolTip(rot = null) {
    const o = me.holding?.bugnet?.object; if (!o) return null;
    if (rot) { const keep = o.quaternion.clone(); o.rotation.set(...rot); const out = toolTip(); o.quaternion.copy(keep); return out; } // (as it would be at that angle)
    o.updateWorldMatrix(true, true);
    if (!o.userData.tip) { // (the hoop: the middle of the model's top quarter along its handle, local +y)
      const inv = o.matrixWorld.clone().invert(); const pts = []; const v = new THREE.Vector3();
      o.traverse((m) => { const p = m.isMesh && m.geometry.attributes.position; if (!p) return; for (let i = 0; i < p.count; i += 1) pts.push(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv).clone()); });
      const top = Math.max(...pts.map((p) => p.y)); const hoop = pts.filter((p) => p.y > top - 0.3); o.userData.tip = hoop.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(hoop.length);
    }
    const r = me.root.rotation.y; const at = (w) => { const d = w.clone().sub(me.root.position); return [+(-d.x * Math.cos(r) + d.z * Math.sin(r)).toFixed(2), +d.y.toFixed(2), +(d.x * Math.sin(r) + d.z * Math.cos(r)).toFixed(2)]; };
    const bone = (re) => { let b = null; me.assetRoot?.traverse((x) => { if (x.isBone && re.test(x.name)) b = x; }); return b ? b.getWorldPosition(new THREE.Vector3()) : null; };
    const hand = bone(/^Hand\.?R$/); const head = bone(/^Head$/);
    return { hoop: at(o.userData.tip.clone().applyMatrix4(o.matrixWorld)), hand: hand && at(hand), head: head && at(head), turn: +o.quaternion.angleTo(netTurn.carry).toFixed(3) }; // (turn: off the carrying angle, radians)
  }
  // an islander struck: knocked back a little (HitReact 0.7 s), then cross (Angry, about 2 s, a cross word over the head),
  // standing where it was struck, facing me -- then on their way again (stepWanderers)
  const ANGRY_WORDS = ['아야! 뭐 하는 거예요!', '잠자리채로 치면 어떡해요!', '나 곤충 아니에요!'];
  function residentHit(n) {
    const r = wanderers.find((x) => x.n === n); if (!r) return; const { c } = r; const m = me.root.position;
    c.hitUntil = performance.now() + 2700; c.hitYaw = Math.atan2(m.x - c.root.position.x, m.z - c.root.position.z);
    /* (313 A8 「타격감이 없고」: knocked 0.35 m back from me at once, a thump and a puff of dust; back on their spot over the last half second) */
    c.hitStart = performance.now(); c.hitAt = { x: c.root.position.x, z: c.root.position.z }; c.knock = { x: -Math.sin(c.hitYaw) * 0.35, z: -Math.cos(c.hitYaw) * 0.35 };
    netSound('bonk'); fxAt('fx.dust_puff', { x: c.root.position.x, y: c.root.position.y + 0.9, z: c.root.position.z }, c.hitYaw, 700, 0.8);
    c.anim?.play('hitReact'); say(c, globalThis.IslandCast?.say?.(n, 'hit')[0] || ANGRY_WORDS[Math.floor(Math.random() * ANGRY_WORDS.length)]); // (T: cross in their own words)
    const hitN = (c.hitN = (c.hitN || 0) + 1); // (Codex 검토 P3: a second hit's anger is let go by its own timer, not the first's)
    setTimeout(() => { if (c.hitN === hitN && c.hitUntil > performance.now()) c.anim?.loop?.('angry'); }, 700);
    setTimeout(() => { if (c.hitN !== hitN) return; c.anim?.release?.(); c.rejoin = 0.6; }, 2700);
  }
  // B 47 반려동물: one small animal walks a little behind and beside its owner (me or another player), Walk while it
  // catches up, Sit when the owner sits, Idle otherwise; its name over it. Far off (a door, a ride) it is simply there.
  const pets = new Map(); let myPet = null;
  function setMyPet(want) { myPet = want?.kind ? { kind: want.kind, coat: want.coat || null, name: want.name || '' } : null; }
  // (문제 기록 3회차 21) a transformation small (`tf_<id>`): a character in that transformation -- its own model and rig, the
  // common Idle / Walk / SitIdle -- at pet size; its front +z as a player's (yawOffset), its name tag over its own head
  const TF_PET_SCALE = 0.42;
  function transformPet(id) {
    const k = makeCharacter({ shirt: 0x7fb3d5, hair: 0x5a3a28, skin: 0xffdcbc, look: { transform: id } }); k.root.scale.setScalar(TF_PET_SCALE); scene.add(k.root); dressUp(k, { transform: id });
    /* (1.10.387 펫 태우기: its held poses -- sitting, on the owner's head, in the crate, the heroes' own -- each a held loop; Walk and Run its gait) */
    const c = { root: k.root, now: null, rate: 1, yawOffset: Math.PI, tagY: 0.95, gone: false,
      play(name, rate = 1) { if (name === c.now && (!PET_POSE[name] || Math.abs(rate - c.rate) < 0.05)) return; if (PET_POSE[c.now] && !PET_POSE[name]) k.anim?.release?.(); if (PET_POSE[name]) k.anim?.loop?.(PET_POSE[name], rate); c.now = name; c.rate = rate; },
      step(dt) { const run = c.now === 'Run'; animate(k, dt, c.now === 'Walk' || run, run ? 6.2 : c.now === 'Walk' ? 4.2 : 0); },
      ready: () => Boolean(k.assetRoot), /* (1.10.400: its model in -- its name tag fitted, its night colours) */
      model: () => k.assetRoot || null, /* (assets 181: the bones Iron Man's jets come out of) */
      dispose() { c.gone = true; disposeCharacter(k); } };
    return c;
  }
  const PET_POSE = { Sit: 'sitIdle', BasketSit: 'basketSit', BasketSitPaw: 'basketSitPaw', WebSwing: 'webSwing', KiteHang: 'kiteHang', WebSki: 'webSki', Glide: 'glide', Fly: 'fly', FlyRepulsor: 'flyRepulsor', Hover: 'hover', Sprint: 'sprint' };
  // 1.10.387 펫 태우기 (사용자 결정 26·33·34, assets 161 README §2~4): walking as ever; running or riding each kind its own way -- the small ones
  // (8 transformations and the bird, 메타몽 running) on the owner's head, 메타몽 riding and the quick four (dog, cat, fox, rabbit -- the old
  // puppy and kitten too) in the bike's crate or running alongside, the big five following and back beside the owner when left behind,
  // the heroes: Spider-Man on a web (a kite behind the bike), Batman gliding, Superman and Iron Man flying, Captain America sprinting
  /* (1.10.401 사용자 결정 61 「A, 새는 날며 따라오기」, assets 169b: no riding on the head any more -- the small eight sit on the crate's cushion
     (it stays), the bird flies beside the bike) */
  const PET_SMALL = new Set(['tf_kuromi', 'tf_hellokitty', 'tf_mymelody', 'tf_cinnamoroll', 'tf_pompompurin', 'tf_pochacco', 'tf_pikachu', 'tf_animal-hamster']);
  const PET_QUICK = new Set(['tf_animal-dog', 'tf_animal-cat', 'tf_animal-fox', 'tf_animal-rabbit', 'puppy', 'kitten']);
  const PET_BIG = new Set(['tf_animal-bear', 'tf_animal-panda', 'tf_animal-cow', 'tf_animal-pig', 'tf_animal-sheep']);
  const PET_HERO = { tf_batman: 'glide', tf_superman: 'fly', tf_ironman: 'flyR', tf_captainamerica: 'sprint' };
  /* (1.10.396 문제 기록 38e19523, 사용자 「달릴 때는 모든 펫 다 기존처럼 달려오는걸로 … 자전거탈 때만 다르게」 -- 결정 26's running part
     changed: walking or running every pet follows as before; only on a bike its own way) */
  function petRole(kind, mode) {
    if (mode !== 'bike') return 'follow';
    if (PET_SMALL.has(kind) || kind === 'ditto' || PET_QUICK.has(kind)) return 'basket';
    if (kind === 'bird') return 'birdFly';
    if (PET_BIG.has(kind)) return 'big';
    if (kind === 'tf_spiderman') return mode === 'bike' ? 'kite' : 'web';
    return PET_HERO[kind] || 'follow';
  }
  // (what each adds to the crate's basket_seat, game metres in its own frame -- 161 README §3; 1.10.401 assets 169 (feet down, the cat's paw on
  // the rail -- not centred front to back) and 169b (the small eight on the cushion, chins 4.5 cm over the crate's rim))
  const PET_SEAT = { tf_kuromi: [0, 0.087, 0], tf_hellokitty: [0, 0.085, 0], tf_mymelody: [0, 0.087, 0], tf_cinnamoroll: [0, 0.084, 0], tf_pompompurin: [0, 0.08, 0], tf_pochacco: [0, 0.066, 0], tf_pikachu: [0, 0.087, 0], 'tf_animal-hamster': [0, 0.064, 0],
    'tf_animal-dog': [0, 0.018, 0], 'tf_animal-cat': [0, 0.018, 0], 'tf_animal-fox': [0, 0.017, -0.078], 'tf_animal-rabbit': [0, 0.015, 0], puppy: [0, 0.023, 0], kitten: [0, 0.022, 0], ditto: [0, 0.004, 0] };
  const PET_CLIP = { basket: 'BasketSit', run: 'Run', web: 'WebSwing', kite: 'WebSki', glide: 'Glide', fly: 'Fly', flyR: 'FlyRepulsor', sprint: 'Sprint', birdFly: 'Fly' };
  const PET_KIND_CLIP = { 'tf_animal-cat:basket': 'BasketSitPaw' }; // (169: the cat's own crate pose)
  const PET_AIR = { web: 1.9, glide: 1.35, fly: 1.4, flyR: 1.4, birdFly: 1.05 }; // (README §2 영웅 자리: the origin's height over the ground; 169b the bird beside the head)
  const WEB_UP = 1.7; const BIG_BACK = 6;
  /* (assets 182, 사용자 결정 85 A, notes docs/pet-bike-heroes-20261123.md §2-3 A: Spider-Man towed on the ground, both hands on a 1.9 m web from
     the bike's rear ring (BIKE.hook) -- WEB_FLAT the rope's run over the ground (the ring 0.34 m over his hands); WEB_HOLD his hands' grip in his
     own frame, model metres (his root is scaled); side to side on a straight, banked into a turn; under 1 m/s he stands, the web slack) */
  const WEB_LEN = 1.9; const WEB_HOLD = [0, 0.7293, 0]; const WEB_FLAT = Math.sqrt(WEB_LEN ** 2 - (0.65 - 0.7293 * 0.42) ** 2); const WEB_NEAR = 0.8;
  const WEB_SWAY = 0.4; const WEB_SWAY_S = 2.6; const WEB_STILL = 1; const WEB_SAG = 0.1; const WEB_BANK = 12 * Math.PI / 180; const webMid = new THREE.Vector3(); const webEnd = new THREE.Vector3();
  /* (1.10.400 결정 56, notes asset-eyes-2 덧붙임 「펫」: Batman gliding farther behind (his ears met the back of the head), his cape spread while he
     glides (1.10.401 assets 169: morph cape_spread, High and Low); 1.10.401 결정 61: the bird beside the bike at its pace) */
  const GLIDE_BACK = 1.9; const BIRD_SIDE = 0.9; const BIRD_BACK = 0.1; const CAPE_FADE = 0.25;
  function capeSpread(p, on, dt) { // (eased like a clip's fade; every mesh with the morph -- High and Low both)
    const w = Math.max(0, Math.min(1, (p.cape || 0) + (on ? 1 : -1) * (dt / CAPE_FADE))); if (w === p.cape) return; p.cape = w;
    p.c.root.traverse((o) => { const i = o.morphTargetDictionary?.cape_spread; if (i !== undefined) o.morphTargetInfluences[i] = w; });
  }
  /* (Iron Man 불꽃, 사용자 「다리, 팔에서 불꽃 효과를 넣고 날아오게 해」, notes docs/pet-bike-heroes-20261123.md §1, assets 181: four jets --
     each hand's along LowerArm -> Hand (blue, white inside), each foot's along LowerLeg -> Foot (orange, pale inside): behind him flying, under
     him hovering; longer the faster he goes, flickering, additive, none past 40 m. His body tipped by his pace (-25 deg slow ... +15 deg fast on
     the clip's own lean), banked into a turn (up to 20 deg), bobbing 6 cm over 1.3 s; under 1.5 m/s he hovers (assets 181 Hover)) */
  const JET_BONES = [['LowerArm.L', 'Hand.L', 0], ['LowerArm.R', 'Hand.R', 0], ['LowerLeg.L', 'Foot.L', 1], ['LowerLeg.R', 'Foot.R', 1]];
  const JET_SIZE = [[0.035, 0.16, 0.30, 0.05], [0.045, 0.22, 0.42, 0.025]]; // (radius, length slow, length fast, out past the bone's joint -- game m)
  const JET_COLOR = [[0x6fd0ff, 0xffffff], [0xffb24a, 0xfff3d0]]; // (outer, inner)
  const JET_FAR = 40; const HOVER_BELOW = 1.5; const FLY_FAST = 12; const FLY_TILT = [-25, 15].map((d) => d * Math.PI / 180); const FLY_BANK = 20 * Math.PI / 180;
  const FLY_BOB = 0.06; const FLY_BOB_S = 1.3;
  let jetGeo = null; const jetM = new THREE.Matrix4(); const jetQ = new THREE.Quaternion(); const jetS = new THREE.Vector3(); const jetA = new THREE.Vector3(); const jetB = new THREE.Vector3();
  function petJets(p, on, k = 0) {
    if (!on || !p.c.model?.() || p.c.root.position.distanceTo(camera.position) > JET_FAR) { if (p.jets) p.jets.visible = false; return; }
    if (!p.jets) {
      jetGeo ||= new THREE.ConeGeometry(1, 1, 10, 1, true).translate(0, 0.5, 0); /* (its wide end at the hand or foot, its tip out along the way it points) */
      p.jets = new THREE.Group(); p.jets.name = 'petJets';
      for (const layer of [0, 1]) {
        /* (the outer its own colour over the day's bright ground -- added, it washed to white there; the core added, a glow at night) */
        const im = new THREE.InstancedMesh(jetGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: layer ? 0.95 : 0.72, blending: layer ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }), 4);
        im.frustumCulled = false; im.castShadow = false; im.renderOrder = 3 + layer; JET_BONES.forEach(([, , kind], i) => im.setColorAt(i, new THREE.Color(JET_COLOR[kind][layer]))); p.jets.add(im);
      }
      scene.add(p.jets);
    }
    const model = p.c.model();
    if (p.jetOf !== model) { p.jetOf = model; const by = {}; model.traverse((o) => { if (o.isBone) by[o.name.replace('.', '')] = o; }); /* (the loader drops the dot: Hand.L is HandL) */ p.jetBones = JET_BONES.map(([a, b]) => { const [x, y] = [by[a.replace('.', '')], by[b.replace('.', '')]]; return x && y ? [x, y] : null; }); }
    if (p.jetBones.some((b) => !b)) { p.jets.visible = false; return; }
    p.jets.visible = true; const t = performance.now() / 1000;
    JET_BONES.forEach(([, , kind], i) => {
      const [a, b] = p.jetBones[i]; a.getWorldPosition(jetA); b.getWorldPosition(jetB); const dir = jetB.sub(jetA).normalize(); b.getWorldPosition(jetA);
      const [r, l0, l1, out] = JET_SIZE[kind]; const flick = 0.86 + 0.09 * Math.sin(t * 37 + i * 1.9) + 0.07 * Math.random();
      jetQ.setFromUnitVectors(upY, dir); jetA.addScaledVector(dir, out);
      p.jets.children.forEach((im, layer) => { const w = layer ? 0.5 : 1; const len = (l0 + (l1 - l0) * k) * flick * (layer ? 0.6 : 1); jetM.compose(jetA, jetQ, jetS.set(r * w * (0.92 + 0.08 * flick), len, r * w * (0.92 + 0.08 * flick))); im.setMatrixAt(i, jetM); im.instanceMatrix.needsUpdate = true; });
    });
  }
  function flyStep(p, dt, now) { // (the flying pet's own frame: its pace's tip, a turn's bank, the bob -- then the jets)
    const root = p.c.root; const sp = p.speed || 0; p.hover = p.hover ? sp < HOVER_BELOW + 0.5 : sp < HOVER_BELOW; /* (0.5 m/s apart: no flicking between the two at the edge) */
    const k = Math.max(0, Math.min(1, (sp - HOVER_BELOW) / (FLY_FAST - HOVER_BELOW)));
    const yaw = root.rotation.y; const turn = p.flyYaw == null || dt <= 0 ? 0 : Math.atan2(Math.sin(yaw - p.flyYaw), Math.cos(yaw - p.flyYaw)) / dt; p.flyYaw = yaw;
    const tilt = p.hover ? 0 : FLY_TILT[0] + (FLY_TILT[1] - FLY_TILT[0]) * k; const bank = p.hover ? 0 : Math.max(-FLY_BANK, Math.min(FLY_BANK, -turn * 0.3));
    const e = 1 - Math.exp(-dt * 4); p.tilt = (p.tilt || 0) + (tilt - (p.tilt || 0)) * e; p.bank = (p.bank || 0) + (bank - (p.bank || 0)) * e;
    root.rotation.order = 'YXZ'; root.rotation.x = p.tilt; root.rotation.z = p.bank; /* (yaw outermost: the tip about his own side, the bank about his own front) */
    root.position.y += FLY_BOB * Math.sin((now / 1000) * 2 * Math.PI / FLY_BOB_S);
    p.flying = true; petJets(p, true, p.hover ? 0 : k);
  }
  function flyEnd(p) { if (!p.flying && !p.bank) return; /* (Spider-Man's bank too, off the web) */ p.flying = false; p.tilt = p.bank = 0; p.flyYaw = null; p.c.root.rotation.x = p.c.root.rotation.z = 0; petJets(p, false); }
  const PET_NIGHT = 0.45; // (night: a pet's own colours lifted a little -- a dark muzzle had swallowed eyes and nose)
  const petV = new THREE.Vector3(); const petV2 = new THREE.Vector3(); const upY = new THREE.Vector3(0, 1, 0);
  // a white line (the web) from a to b, made once a pet (key 'line2': the slack web's second half)
  function petLine(p, a, b, key = 'line') {
    if (!p[key]) { p[key] = mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 5), mat(0xffffff, { roughness: 0.6 }), 0, 0, 0, scene); p[key].castShadow = false; }
    const l = p[key]; const len = a.distanceTo(b); l.position.copy(a).add(b).multiplyScalar(0.5); l.scale.set(1, Math.max(0.01, len), 1);
    l.quaternion.setFromUnitVectors(upY, petV2.copy(b).sub(a).normalize()); l.visible = true;
  }
  const petLinesOff = (p) => { if (p.line) p.line.visible = false; if (p.line2) p.line2.visible = false; };
  function petHolder(kind, coat = null) { // (play: the clip to show, crossfaded once the model is in; dispose: away)
    if (kind.startsWith('tf_')) return transformPet(kind.slice(3));
    const c = { root: Object.assign(new THREE.Group(), { userData: { noPhysics: true } }) /* (473) */, mixer: null, actions: {}, want: 'Idle', now: null, gone: false,
      play(name) { c.want = name; if (!c.mixer || c.now === name) return; const next = c.actions[name] || c.actions.Idle; if (!next) return; next.reset().fadeIn(0.2).play(); c.actions[c.now]?.fadeOut(0.2); c.now = name; },
      dispose() { c.gone = true; c.root.removeFromParent(); } };
    scene.add(c.root); assets.creature([...(coat ? [`pet.${kind}__${coat}`] : []), `together.pet_${kind}`], c); return c;
  }
  let petClock = 0;
  function stepPets() {
    const now = performance.now(); const dt = Math.min(0.5, (now - (petClock || now)) / 1000); petClock = now; // (real time: a slow or hidden frame does not leave it behind)
    const want = new Map([['me', myPet], ...[...others].map(([id, o]) => [id, o.pet])]);
    for (const [key, p] of pets) {
      const w = want.get(key);
      // (펫 깜빡임: another's pet through a moment of none -- a server just up -- while they are still here: kept 3 s, then gone)
      if (!w && key !== 'me' && others.has(key) && now - (p.goneAt ||= now) < 3000) { want.set(key, p.want); continue; }
      p.goneAt = 0;
      if (!w || w.kind !== p.kind || (w.name || null) !== p.name || (w.coat || null) !== p.coat) { p.c.dispose(); for (const m of p.nightMats || []) m.dispose(); for (const l of [p.line, p.line2]) if (l) { l.removeFromParent(); l.geometry?.dispose(); } if (p.jets) { p.jets.removeFromParent(); for (const im of p.jets.children) { im.material.dispose(); im.dispose(); } } pets.delete(key); } else p.want = w; /* (1.10.395 Codex 381~390 #15: a nameless pet's '' and null the same -- not made again every frame; its own line's geometry freed) */
    }
    for (const [key, w] of want) {
      const owner = key === 'me' ? me : others.get(key)?.c; if (!w || !owner?.root) continue;
      let p = pets.get(key);
      if (!p) { p = { c: petHolder(w.kind, w.coat || null), kind: w.kind, name: null, coat: w.coat || null }; const o = owner.root.position; p.c.root.position.set(o.x + 0.8, Math.max(o.y - 0.05, heightAt(o.x + 0.8, o.z)), o.z); pets.set(key, p); }
      // (문제 기록 2회차 10: a named pet wears a name tag as the players do -- mine and others', changed when renamed)
      if ((w.name || null) !== p.name) { p.tag?.removeFromParent(); p.name = w.name || null; p.tag = p.name ? makeTag(p.name, null) : null; if (p.tag) { const s = p.c.root.scale.x || 1; p.tag.scale.multiplyScalar(0.7 / s); p.tag.position.y = (p.tagTop ?? (p.c.tagY || 1.15)) / s; p.c.root.add(p.tag); } } // (3회차 21: on a small transformation, its own size undone)
      /* (1.10.400 결정 56: a creature pet's name just over its ears -- its own height once its model is in, not 1.15 m for every kind;
         and its own copies of its colours, lifted a little at night) */
      if ((p.c.mixer || p.c.ready?.()) && !p.nightMats) { p.nightMats = []; p.c.root.traverse((o) => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; const was = o.material; if (!was.color) return; const m = was.clone(); m.onBeforeCompile = was.onBeforeCompile; if (was.customProgramCacheKey) m.customProgramCacheKey = was.customProgramCacheKey; m.userData = { ...was.userData, base: was.color.clone() }; o.material = m; p.nightMats.push(m); }); /* (the colour itself scaled -- vertex colours and maps under it; an emissive lift had washed them flat grey) */
        p.fitAt = now + 500; }
      if (p.nightMats && now >= (p.fitAt ?? Infinity)) { p.fitAt = Infinity; /* (its top as posed -- sat in the crate or standing -- a few vertices of what is drawn, a transformation's own procedural body hidden; again after each change of role) */
        let top = -Infinity; p.c.root.updateMatrixWorld(true); p.c.root.traverseVisible((o) => { const a = o.isMesh && o.geometry?.attributes?.position; if (!a) return; const step = Math.max(1, Math.floor(a.count / 400)); for (let i = 0; i < a.count; i += step) { (o.isSkinnedMesh ? o.getVertexPosition(i, petV) : petV.fromBufferAttribute(a, i)).applyMatrix4(o.matrixWorld); if (petV.y > top) top = petV.y; } });
        if (Number.isFinite(top)) { p.tagTop = top - p.c.root.position.y + 0.06; if (p.tag) p.tag.position.y = p.tagTop / (p.c.root.scale.x || 1); } }
      if (p.nightMats) { const k = wayDark ? PET_NIGHT : 0; if (p.nightK !== k) { p.nightK = k; for (const m of p.nightMats) m.color.copy(m.userData.base).multiplyScalar(1 + k); } }
      { const bs = key === 'me' ? myBoat : others.get(key)?.boatSeat; p.boat = bs && !walkOns.has(owner) && boatOf(bs.id)?.pose ? bs : null; /* (435 3faca5e1: its owner seated in a boat -- on its back deck, placed by stepBoats) */
        if (p.boat) { p.c.play('Sit'); p.c.step?.(dt); petLinesOff(p); flyEnd(p); p.last = null; continue; } }
      const yaw = owner.root.rotation.y; const fx = Math.sin(yaw); const fz = Math.cos(yaw); // (game yaw 0 faces +z)
      // (387: how the owner goes -- riding, running (its pace over the last moments, held 1.5 s), else walking)
      { const o = owner.root.position; if (p.last && dt > 0) { const v = Math.hypot(o.x - p.last.x, o.z - p.last.z) / dt; p.speed = (p.speed || 0) * 0.8 + Math.min(v, 30) * 0.2; } p.last = { x: o.x, z: o.z }; if (key === 'me' ? myRun() : others.get(key)?.run) p.runUntil = now + 1500; } /* (running as the owner means it -- mine, or as they sent it; held 1.5 s) */
      const riding = key === 'me' ? Boolean(cycling) : Boolean(others.get(key)?.bike);
      const role = petRole(w.kind, riding && owner.bike?.group ? 'bike' : now < (p.runUntil || 0) ? 'run' : 'walk'); const was = p.role; p.role = role; if (was !== role && p.nightMats) p.fitAt = now + 500;
      /* (1.10.399 assets 168: the crate's cushion away while a pet rides in it, back when it is out -- mine and others' bikes alike; 1.10.401
         169b: the small eight sit on it, so it stays) */
      if (owner.bike?.group) { const b = owner.bike; if (!b.cushions?.length || !b.cushions[0].parent) { b.cushions = []; b.group.traverse((o) => { if (o.name === 'basket_cushion') b.cushions.push(o); }); } for (const o of b.cushions) o.visible = role !== 'basket' || PET_SMALL.has(w.kind); } /* (High and Low each their own) */
      if (w.kind === 'tf_batman') capeSpread(p, role === 'glide', dt);
      const r = p.c.root.position; const lift = (o) => Math.max(owner.root.position.y - 0.05, heightAt(o.x, o.z));
      const seat = (k) => { const s = PET_SEAT[`${w.kind}:${k}`] || PET_SEAT[w.kind] || [0, 0, 0]; const a = yaw + Math.PI; return [s[0] * Math.cos(a) + s[2] * Math.sin(a), s[1], -s[0] * Math.sin(a) + s[2] * Math.cos(a)]; }; /* (its own frame turned to the world) */
      if (role === 'basket') { // (riding in its owner's bike: placed there, facing as they do)
        owner.bike.group.updateWorldMatrix(true, false); const s = seat('basket');
        owner.bike.group.localToWorld(petV.set(...BIKE.basket)); r.set(petV.x + s[0], petV.y + s[1], petV.z + s[2]);
        p.c.root.rotation.y = yaw + Math.PI + (p.c.yawOffset || 0); p.c.play(PET_KIND_CLIP[`${w.kind}:${role}`] || PET_CLIP[role]); p.c.step?.(dt);
        petLinesOff(p); continue;
      }
      if (role === 'kite') { // (182: towed like a cart -- kept WEB_FLAT from the ring, so a turn swings him out; on the ground, facing the ring)
        const b = owner.bike.group; b.updateWorldMatrix(true, false); const hook = b.localToWorld(petV.set(...BIKE.hook));
        if (was !== 'kite' || !p.tow || Math.hypot(p.tow.x - hook.x, p.tow.z - hook.z) > WEB_FLAT + 3) p.tow = { x: hook.x - fx * WEB_FLAT, z: hook.z - fz * WEB_FLAT };
        let dx = p.tow.x - hook.x; let dz = p.tow.z - hook.z; const dd = Math.hypot(dx, dz) || 1;
        if (dd > WEB_FLAT || dd < WEB_NEAR) { const k = (dd > WEB_FLAT ? WEB_FLAT : WEB_NEAR) / dd; dx *= k; dz *= k; p.tow.x = hook.x + dx; p.tow.z = hook.z + dz; } /* (pulled once the web is taut; never under the bike) */
        const turn = p.kiteYaw == null || dt <= 0 ? 0 : Math.atan2(Math.sin(yaw - p.kiteYaw), Math.cos(yaw - p.kiteYaw)) / dt; p.kiteYaw = yaw;
        const going = (p.speed || 0) >= WEB_STILL; const straight = going ? Math.max(0, 1 - Math.abs(turn) / 0.6) : 0; const e = 1 - Math.exp(-dt * 3);
        p.sway = (p.sway || 0) + (straight * WEB_SWAY * Math.sin((now / 1000) * 2 * Math.PI / WEB_SWAY_S) - (p.sway || 0)) * e;
        const len = Math.hypot(dx, dz) || 1; r.x = p.tow.x - (dz / len) * p.sway; r.z = p.tow.z + (dx / len) * p.sway; r.y = lift(r);
        p.c.root.rotation.y = Math.atan2(-(hook.x - r.x), -(hook.z - r.z)) + (p.c.yawOffset || 0);
        const bank = going ? Math.max(-WEB_BANK, Math.min(WEB_BANK, -turn * 0.25)) : 0; p.bank = (p.bank || 0) + (bank - (p.bank || 0)) * e;
        p.c.root.rotation.order = 'YXZ'; p.c.root.rotation.z = p.bank; p.c.play(going ? PET_CLIP.kite : 'Idle'); p.c.step?.(dt);
        p.c.root.updateWorldMatrix(false, false); const hand = p.c.root.localToWorld(petV2.set(...WEB_HOLD));
        if (going) { petLine(p, hook, hand); if (p.line2) p.line2.visible = false; }
        else { webEnd.copy(hand); webMid.copy(hook).add(webEnd).multiplyScalar(0.5); webMid.y -= WEB_SAG; petLine(p, hook, webMid); petLine(p, webMid, webEnd, 'line2'); } /* (standing: the web slack, its middle 10 cm down) */
        continue;
      }
      if (p.line2) p.line2.visible = false; if (p.line && role !== 'web') p.line.visible = false;
      const bird = role === 'birdFly'; const back = bird ? BIRD_BACK : role === 'glide' ? GLIDE_BACK : role === 'run' || role === 'sprint' ? 1.3 : 0.9; const out = bird ? BIRD_SIDE : 0.6;
      const tx = owner.root.position.x - fx * back + fz * out; const tz = owner.root.position.z - fz * back - fx * out;
      const dx = tx - r.x; const dz = tz - r.z; const d = Math.hypot(dx, dz);
      const air = PET_AIR[role] || 0; const from = ['basket', 'kite'].includes(was); /* (out of the crate or off the kite: down by its owner at once) */
      if (d > 12 || from || (role === 'big' && d > BIG_BACK)) { const side = role === 'big' ? [owner.root.position.x + fz * 1.3, owner.root.position.z - fx * 1.3] : [tx, tz]; r.set(side[0], lift({ x: side[0], z: side[1] }) + air, side[1]); } // (3회차 21: up the lift too -- the island's ground lay under the floor there, and it stayed under it; 387: a big one left behind back beside its owner)
      else if (d > 0.2) { const step = Math.min(d, Math.max(2.5, d * (bird ? 8 : 3)) * dt); /* (401: the bird keeps up with the bike -- ~1.5 m behind its place at 12 m/s) */ r.x += (dx / d) * step; r.z += (dz / d) * step; r.y = lift(r) + air; p.c.root.rotation.y = Math.atan2(-dx, -dz) + (p.c.yawOffset || 0); } // (its front, -Z, the way it goes)
      else if (air) r.y = lift(r) + air;
      if (role === 'web') petLine(p, r, petV.copy(r).setY(r.y + WEB_UP));
      const sat = key === 'me' ? Boolean(sitting) : Boolean(others.get(key)?.seat);
      if (PET_CLIP[role] && role !== 'run') p.c.play(role === 'flyR' && p.hover ? 'Hover' : PET_CLIP[role], role === 'sprint' ? Math.max(0.5, (p.speed || 0) / 6) : 1);
      else p.c.play(d > 0.3 ? (role === 'run' ? 'Run' : 'Walk') : sat ? 'Sit' : 'Idle');
      p.c.step?.(dt);
      if (role === 'flyR') flyStep(p, dt, now); else flyEnd(p); /* (assets 181) */
    }
  }
  function setBirthdays(names) {
    const t = prepareTogether(); t.names = (names || []).slice(0, 4); t.corner.visible = t.names.length > 0; if (!t.names.length) return;
    const ctx = t.canvas.getContext('2d'); ctx.clearRect(0, 0, 1024, 192); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#b8325a'; ctx.font = 'bold 84px sans-serif'; ctx.fillText(`🎂 ${t.names.map((n) => `${n}님`).join(' · ')} 생일 축하해요`, 512, 96, 1000); t.texture.needsUpdate = true;
  }
  function birthdayCheer(toId) { // confetti over the one cheered (the pack's burst, popping up and away) and the firework's sparks
    const c = toId === 'me' ? me : others.get(toId)?.c; if (!c?.root) return; // ('me': the app knows my id)
    playShow(c, 'firework');
    const root = new THREE.Group(); root.position.copy(c.root.position); root.position.y += 2.2; scene.add(root); const fallback = new THREE.Group(); root.add(fallback); assets.attach('together.confetti_burst', root, fallback);
    const t0 = performance.now(); const tick = () => { const k = (performance.now() - t0) / 1800; if (k >= 1) { scene.remove(root); return; } root.scale.setScalar(0.4 + k); root.position.y += 0.004; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  }
  function useShow(kind) { playShow(me, kind); myAct.act = `show:${kind}`; myAct.seat = null; const n = ++myAct.n; setTimeout(() => { if (myAct.n === n && myAct.act === `show:${kind}`) myAct.act = null; }, 8000); } // (8 s: a slow screen nearby still gets it)
  function remoteFish(o, p) {
    const was = o.act?.startsWith('fish:') ? o.act.slice(5) : null; const now = p.act?.startsWith('fish:') ? p.act.slice(5) : null;
    if (was === now) return;
    const c = o.c;
    if (!now) { clearTimeout(o.fishTimer); assets.letGo(c, 'rod'); assets.letGo(c, 'catch'); c.noTuck = false; c.anim?.release?.(); return; }
    if (!was) { c.noTuck = true; assets.hold(c, 'fishing.rod', 0, { key: 'rod' }); const w = waterFrom(p.x, p.z); if (w) c.root.rotation.y = Math.atan2(w.x - p.x, w.z - p.z); }
    if (now === 'cast') c.anim?.play('fishCast');
    else if (now === 'wait') c.anim?.loop?.('fishWait');
    else if (now === 'reel') { c.anim?.play('fishBite'); c.anim?.loop?.('fishReel'); }
    else if (now === 'miss') { c.anim?.release?.(); c.anim?.play('fishMiss'); }
    else if (now === 'catch') {
      c.anim?.release?.(); c.anim?.play('fishCatch'); clearTimeout(o.fishTimer);
      o.fishTimer = setTimeout(() => { if (o.act !== 'fish:catch') return; assets.letGo(c, 'rod');
        o.fishTimer = setTimeout(() => { if (o.act !== 'fish:catch' || !p.fish) return; const fit = FISH_HOLD[p.fish] || FISH_HOLD.default; assets.hold(c, `fish.${p.fish}`, 0, { key: 'catch', at: fit.at, rot: fit.rot }); }, 260); }, 420);
    }
  }
  // (3회차 4) at the bite onBite(arrows, ms): the page's arrows to press within the bite (the last one pulls it in)
  function fishBegin({ biteIn, window: biteMs, arrows = 4, mode = 'arrows', timing = null }, onEnd, onBite) {
    const water = waterFrom(me.root.position.x, me.root.position.z); if (!water || fishing) return false;
    const ok = startGather({ kind: 'fish', ms: Infinity, anim: 'fishCast', at: water, onDone: () => fishStop(false) });
    if (!ok) return false;
    fishing = { t: 0, start: performance.now(), phase: 'cast', water, biteAt: biteIn / 1000, biteEnd: biteIn / 1000 + biteMs / 1000, onEnd, onBite, arrows, hits: mode === 'timing' ? timing?.hits || 2 : 0, landed: false };
    fishAct('cast');
    me.noTuck = true; assets.hold(me, 'fishing.rod', 0, { key: 'rod', rot: [0, 0, 0] }); /* (361: the cast's own way -- not the carry's turn) */
    if (fpNow()) { const dx = water.x - me.root.position.x; const dz = water.z - me.root.position.z; yawGoal = camYaw + Math.atan2(Math.sin(Math.atan2(-dx, -dz) - camYaw), Math.cos(Math.atan2(-dx, -dz) - camYaw)); pitchGoal = clampPitch(0.3); } // (1104 G: the eyes on the water where the float lands)
    return true;
  }
  function fishStop(release = true) {
    const f = fishing; if (!f) return; fishing = null; fishAct(null);
    fishLine.visible = false; bobberHolder.visible = false; if (f.mark) { disposeTag(f.mark); f.mark = null; }
    assets.letGo(me, 'rod'); assets.letGo(me, 'catch'); me.noTuck = false; me.anim?.release?.(); showTool(); // (3회차 22: the held rod back in hand)
    if (release && gather?.kind === 'fish') { gather.onDone = () => {}; endGather(false); }
    f.onEnd?.();
  }
  // the server's answer: the fish (species) or none (missed)
  // v1.10.259 대어 줄다리기: the bite held on while the page's tug lasts (no running out), the reel looping -- fishResult ends it
  function fishTugOn() { const f = fishing; if (!f || f.phase !== 'bite') return; f.phase = 'tug'; f.fight = false; fishAct('reel'); me.anim?.loop?.('fishReel'); }
  const fishTugFight = (on) => { if (fishing?.phase === 'tug') { if (on && !fishing.fight) feelBurst('drops', bobberHolder.getWorldPosition(new THREE.Vector3()), 1.8); fishing.fight = Boolean(on); } };
  // (1.10.355 낚시 타격감) the page's game felt on the water: 'hit' a slap of drops and the rod's tip down a moment, 'perfect' more,
  // 'miss' a plop, 'catch' the fish leaping out (size: its grade); -> where the float is on the page, for the page's words
  function fishFeel(kind, size = 1) {
    const f = fishing; if (!f || !bobberHolder.visible) return null; const at = bobberHolder.getWorldPosition(new THREE.Vector3());
    if (kind === 'hit' || kind === 'perfect') { feelBurst('drops', at, kind === 'perfect' ? 1.3 : 0.8); f.kick = kind === 'perfect' ? 0.32 : 0.16; }
    else if (kind === 'miss') feelBurst('drops', at, 0.5);
    else if (kind === 'catch') feelFishJump(at, size);
    return toClient(at);
  }
  function fishResult(species) {
    const f = fishing; if (!f) return;
    f.phase = species ? 'catch' : 'miss'; f.t0 = f.t; f.species = species; fishAct(f.phase);
    me.anim?.release?.(); me.anim?.play(species ? 'fishCatch' : 'fishMiss');
    if (f.mark) { disposeTag(f.mark); f.mark = null; }
  }
  function stepFishing(dt) {
    const f = fishing; if (!f) return;
    f.t = (performance.now() - f.start) / 1000; // real time: the bite is the server's, a slow frame rate must not show it late
    const sea = (f.water.y ?? SEA_Y) + 0.02; // (a river's own surface, v1.10.90)
    if (f.phase === 'cast' && f.t >= 0.48 && !f.landed) { f.landed = true; bobberHolder.visible = true; fishLine.visible = true; bobberHolder.position.set(f.water.x, sea, f.water.z); }
    if (f.phase === 'cast' && f.t >= 1.0) { f.phase = 'wait'; me.anim?.loop?.('fishWait'); fishAct('wait'); }
    if (f.phase === 'wait' && f.t >= f.biteAt) { f.phase = 'bite'; fishAct('reel'); me.anim?.play('fishBite'); me.anim?.loop?.('fishReel'); f.mark = makeStarMark(); f.mark.position.set(0, 0.7, 0); bobberHolder.add(f.mark); f.onBite?.(f.arrows, (f.biteEnd - f.t) * 1000); }
    if (f.phase === 'bite' && f.t >= f.biteEnd + 0.8) fishResult(null); // nobody pulled: it got away
    if (f.phase === 'catch') {
      const t = f.t - f.t0;
      if (t >= 0.42 && !f.dropped) { f.dropped = true; assets.letGo(me, 'rod'); fishLine.visible = false; bobberHolder.visible = false; }
      if (t >= 0.68 && !f.held) { f.held = true; const fit = FISH_HOLD[f.species] || FISH_HOLD.default; assets.hold(me, `fish.${f.species}`, 0, { key: 'catch', at: fit.at, rot: fit.rot }); }
      if (t >= 0.95 && showOff?.phase === 'wait' && showOff.kind === 'fish') showBegin(); // (v1.10.257: the fish in hand -- held out)
      if (t >= 2.4 && !showOff) fishStop();
    }
    if (f.phase === 'miss' && f.t - f.t0 >= 0.9) fishStop();
    // the bobber rides the water; at the bite it dips and jerks
    if (bobberHolder.visible) bobberHolder.position.y = sea + (f.phase === 'bite' || (f.phase === 'tug' && !f.fight) ? -0.06 + Math.sin(clock * 22) * 0.05 : f.phase === 'tug' ? -0.12 + Math.sin(clock * 31) * 0.08 : Math.sin(clock * 2.2) * 0.015);
    // (v1.10.259 줄다리기: while it fights the bobber jerks about, the drops fly, the rod's tip shakes -- my screen)
    const fight = f.phase === 'tug' && f.fight; tugSplash.visible = fight;
    if (bobberHolder.visible) bobberHolder.position.set(f.water.x + (fight ? Math.sin(clock * 17) * 0.14 : 0), bobberHolder.position.y, f.water.z + (fight ? Math.cos(clock * 13) * 0.14 : 0));
    if (fight) for (const d of tugSplash.children) { const k = ((clock * 1.6 + d.userData.ph) % 1); d.position.set(Math.cos(d.userData.a) * (0.2 + k * 0.6), Math.sin(k * Math.PI) * 0.8, Math.sin(d.userData.a) * (0.2 + k * 0.6)); d.scale.setScalar(1.2 - k * 0.8); }
    if (f.kick) f.kick = Math.max(0, f.kick - dt * 1.6); /* (1.10.355: a hit's bend, back in a moment) */
    const rodNow = me.holding?.rod?.object; if (rodNow) { rodNow.userData.rest ??= rodNow.rotation.x; rodNow.rotation.x = rodNow.userData.rest + (fight ? Math.sin(clock * 34) * 0.12 : 0) + (f.kick || 0); }
    if (fishLine.visible) {
      const body = me.holding?.rod?.object; const rod = fpNow() && fpTool?.visible && fpToolOf === body ? fpTool : body; const from = lineFrom; // (1104 G, 총괄 237 검토: the first person's line from the rod in my hand; 1.10.353 ③: one vector kept)
      if (rod) { rod.updateWorldMatrix(true, false); rod.localToWorld(from.copy(FISH_TIP)); } else from.set(me.root.position.x, me.root.position.y + 1.6, me.root.position.z);
      const to = bobberHolder.position;
      const pts = fishLine.geometry.attributes.position; pts.setXYZ(0, from.x, from.y, from.z); pts.setXYZ(1, to.x, to.y + 0.08, to.z); pts.needsUpdate = true; fishLine.geometry.computeBoundingSphere();
    }
  }
  // v1.10.257 자랑 장면 (gamecenter-notes docs/catch-card-20261103.md 9절, assets 97): a good catch -- the page says so
  // (showCatch) -- is held out to the screen: the camera comes round to my front, three quarters, chest high and a little
  // low (0.5 s, at once with less motion; the side clear of trees), I turn to it and hold the catch out (ShowCatch, a big
  // one in both hands ShowCatchBig, an insect pinched -- the net to the left hand -- ShowInsect), its Hold looping while the
  // card is up; then put away (ShowPutaway…) and the camera back. SPACE, Esc, a tap or a step skips it at once (SPACE
  // casts nothing then). The first person comes out to the third for it only. Others see the move (act fish:/insect:show).
  const BIG_FISH = new Set(['giant_tuna', 'sturgeon', 'dotdom', 'giant_squid', 'sunfish', 'giant_octopus', 'snakehead', 'salmon', 'king_catfish', 'taimen', 'golden_carp']); // (the grade 「big」 ones -- their own measured two-hand fit; 259: all eleven)
  const SHOW_HIDE = { fish: 0.3025, big: 0.24, insect: 0.3025 }; const SHOW_NET_BACK = 0.385; const SHOW_NET_TO_L = 0.12;
  const NET_L = { bone: 'Hand.L', at: [0.06507324, -0.046534647, 0], rot: [0, 0, 0.95] }; // (assets 97 show-moves.json events)
  let showOff = null; let onShowSkip = null; const SHOW_DIST = 3.6;
  // (총괄 #408) the catch seen: at least this long while shown (a big one as it is); every fish in both hands (259)
  const SHOW_MIN = { fish: 0.5, insect: 0.22 }; const showBox = new THREE.Box3(); const showC = new THREE.Vector3();
  // (164 ⑧ holds.json, measured on body_core in ShowInsectHold 0.6 s) the insect's back to the camera, its head up, 0.10 m above the
  // hand -- was lying on its side; the wide-winged ten (butterflies, moths, dragonflies) a little bigger
  const INSECT_WIDE = new Set(['butterfly_blue', 'butterfly_cabbage', 'butterfly_swallowtail', 'butterfly_yellow', 'dragonfly_emperor', 'dragonfly_red', 'hawkmoth_hummingbird', 'moth_longtail', 'moth_silk', 'winter_moth']);
  const insectHold = (sp) => ({ key: 'catch', at: [-0.0343, 0.0939, -0.03], rot: [1.5707, 0.35, -3.1415], size: INSECT_WIDE.has(sp) ? 0.26 : SHOW_MIN.insect });
  function showCatch({ kind = 'fish', species = null, rare = false } = {}, onSkip = null) {
    if (showOff || overview || riding || sitting || !me.anim || (kind === 'fish' && fishing?.phase !== 'catch')) return false;
    showOff = { kind, species, rare, big: kind === 'fish' && BIG_FISH.has(species), phase: 'wait', since: performance.now() }; onShowSkip = onSkip;
    if (kind === 'insect') setTimeout(() => { if (showOff?.phase === 'wait' && !netBag) showBegin(); }, SWING_MS); // (the net's swing over first; v1.10.260 one in the bag: its peek begins it)
    return true;
  }
  function showBegin() {
    const s = showOff; if (!s || s.phase !== 'wait') return;
    s.phase = 'hold'; s.at = performance.now(); s.side = showSide();
    const cam = showPose(me.root.position).want; me.targetYaw = Math.atan2(cam.x - me.root.position.x, cam.z - me.root.position.z); me.root.rotation.y = lessMotion?.matches ? me.targetYaw : me.root.rotation.y;
    const into = s.kind === 'insect' ? 'showInsect' : 'showCatchBig'; // (v1.10.259 총괄 #408: every fish in both hands, laid across them -- stepShow)
    me.anim.release(); me.anim.play(into); me.anim.loop(`${into}Hold`);
    if (s.kind === 'insect') setTimeout(() => { if (showOff !== s) return; assets.reseat(me, 'bugnet', NET_L); if (s.species) assets.hold(me, `insect.${s.species}`, 0, insectHold(s.species)); }, SHOW_NET_TO_L * 1000);
    myAct.act = s.kind === 'insect' ? 'insect:show' : 'fish:show'; myAct.seat = null; myAct.n += 1;
    if (s.rare) { fxAt('fx.pollen_burst', mine([0.25, 1.0, -0.5]), me.root.rotation.y, 900, 1.6); netSound('sparkle'); } // (v1.10.260: a rare insect's pollen before my hand)
    /* (294: no time limit -- held till the card is closed, I walk or tap: showDone / showSkip) */
  }
  // put away: the catch hidden at its moment, the net back in the right hand, the camera home; skip: all at once
  function showEnd(skip = false) {
    const s = showOff; if (!s) return; showOff = null; clearTimeout(s.limit);
    if (myAct.act === 'fish:show' || myAct.act === 'insect:show') myAct.act = s.kind === 'fish' && fishing ? 'fish:catch' : null;
    const was = fishing; /* (Codex 251-260 #14: a cast made in the 0.6 s after is not this show's to stop) */
    const done = () => { assets.letGo(me, 'catch'); if (s.kind === 'insect') showTool(); else if (fishing) { if (fishing === was) fishStop(); } else me.anim?.release?.(); };
    if (skip || s.phase === 'wait' || lessMotion?.matches) { me.anim?.release?.(); done(); return; }
    const out = s.kind === 'insect' ? 'showPutawayInsect' : 'showPutawayBig';
    me.anim.release(); me.anim.play(out);
    setTimeout(() => assets.letGo(me, 'catch'), SHOW_HIDE[s.kind === 'insect' ? 'insect' : 'big'] * 1000);
    setTimeout(done, (s.kind === 'insect' ? SHOW_NET_BACK : 0.6) * 1000);
  }
  const showSkip = () => { if (!showOff) return false; showEnd(true); onShowSkip?.(); return true; };
  // where the camera stands: before me, three quarters off (the side with no tree, bush or lamp between), 2.2 m, a little below my chest
  function showSide() {
    const p = me.root.position; const r = me.root.rotation.y; if (mySpace !== 'island') return 1;
    const solids = globalThis.IslandTerrain.natureSolids().filter((o) => Math.hypot(o.x - p.x, o.z - p.z) < 5);
    const clear = (s) => { const a = r + s * 0.65; const cx = p.x + Math.sin(a) * SHOW_DIST; const cz = p.z + Math.cos(a) * SHOW_DIST; return solids.every((o) => { const dx = p.x - cx; const dz = p.z - cz; const u = Math.max(0, Math.min(1, ((o.x - cx) * dx + (o.z - cz) * dz) / (dx * dx + dz * dz))); return Math.hypot(cx + dx * u - o.x, cz + dz * u - o.z) > o.r + 0.2; }); };
    return [1, -1].find(clear) ?? 1;
  }
  function showPose(p) {
    const s = showOff; const r = s ? (s.yaw ??= me.root.rotation.y) : me.root.rotation.y; const a = r + (s?.side ?? 1) * 0.65; // (my facing as it began: the camera stays put while I turn to it)
    // (총괄 #408: 3.6 m, level with the lifted catch -- the head no longer half the picture; panned so I and the catch stand left
    // of the middle, clear of the card on the right: a fifth of the half width)
    const k = Math.tan((21 * Math.PI) / 180) * SHOW_DIST * (camera.aspect || 16 / 9) * 0.2; const sx = Math.cos(a) * k; const sz = -Math.sin(a) * k;
    const want = new THREE.Vector3(p.x + Math.sin(a) * SHOW_DIST + sx, p.y + 1.1, p.z + Math.cos(a) * SHOW_DIST + sz);
    return { want, look: new THREE.Vector3(p.x + sx, p.y + 1.15, p.z + sz) };
  }
  // a held thing's longest side in the world, by its meshes' own boxes (Box3.setFromObject reads a skinned insect as nothing);
  // its box left in showBox
  function heldSize(o) {
    showBox.makeEmpty(); o.updateWorldMatrix(true, true);
    o.traverse((m) => { if (!m.isMesh || !m.geometry) return; if (m.isSkinnedMesh) { showBox.union(partBox.setFromObject(m, true)); return; } /* (a skinned one by its posed vertices: its bind-space box is another size) */ if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); showBox.union(partBox.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)); });
    return showBox.isEmpty() ? 0 : Math.max(...showBox.getSize(showC).toArray());
  }
  // each frame of the hold: the catch at its least size (once); a fish (v1.10.259 총괄 #408: no more lifting -- it floated off
  // the hand) laid across between my two hands of ShowCatchBig, its length from hand to hand and its height upright, whatever
  // the model's own axes (the sturgeon keeps its measured fit). The light: placeCamera's
  const handBone = (name) => { let b = null; me.assetRoot?.traverse((x) => { if (!b && x.isBone && x.name.replace(/[. _]/g, '') === name) b = x; }); return b; };
  const acrossL = new THREE.Vector3(); const acrossR = new THREE.Vector3(); const acrossM = new THREE.Matrix4(); const acrossS = new THREE.Vector3(); const acrossC = new THREE.Vector3();
  function stepShow() {
    const s = showOff; if (s?.phase !== 'hold') return;
    const o = me.holding?.catch?.object; if (!o?.parent) return;
    if (s.obj !== o) {
      s.obj = o; const min = s.kind === 'insect' ? SHOW_MIN.insect : s.big ? 0 : SHOW_MIN.fish; const m = heldSize(o); if (m > 1e-4 && m < min) o.scale.multiplyScalar(min / m);
      if (s.kind === 'fish' && !s.big) { // (its box in its own space, once: which way is its length, which its height)
        o.updateWorldMatrix(true, true); const inv = o.matrixWorld.clone().invert(); showBox.makeEmpty();
        o.traverse((x) => { if (!x.isMesh || !x.geometry) return; if (!x.geometry.boundingBox) x.geometry.computeBoundingBox(); showBox.union(partBox.copy(x.geometry.boundingBox).applyMatrix4(acrossM.multiplyMatrices(inv, x.matrixWorld))); });
        const d = showBox.getSize(new THREE.Vector3()).toArray(); const order = [0, 1, 2].sort((a, b) => d[b] - d[a]);
        s.across = { long: order[0], tall: order[1], tallH: d[order[1]], center: showBox.getCenter(new THREE.Vector3()), hl: handBone('HandL'), hr: handBone('HandR') };
      }
    }
    const a = s.across; if (!a?.hl || !a.hr) return;
    a.hl.getWorldPosition(acrossL); a.hr.getWorldPosition(acrossR);
    const L = acrossL.clone().sub(acrossR); if (L.length() < 0.05) return; L.normalize();
    const U = new THREE.Vector3(0, 1, 0).addScaledVector(L, -L.y).normalize(); const cols = []; cols[a.long] = L; cols[a.tall] = U;
    const k = 3 - a.long - a.tall; cols[k] = new THREE.Vector3().crossVectors(cols[(k + 1) % 3], cols[(k + 2) % 3]); // (a right-handed turn)
    o.getWorldScale(acrossS); acrossM.makeBasis(cols[0], cols[1], cols[2]).scale(acrossS);
    acrossC.copy(a.center).applyMatrix4(acrossM); acrossM.setPosition(acrossL.add(acrossR).multiplyScalar(0.5).sub(acrossC).addScaledVector(U, (a.tallH * acrossS.getComponent(a.tall)) / 2 + 0.03)); // (its middle between the hands; 164 ⑧: its belly on the fingers, half its height + 3 cm up -- the body was in the fists)
    acrossM.premultiply(o.parent.matrixWorld.clone().invert()).decompose(o.position, o.quaternion, o.scale); s.placed = true;
  }
  // (v1.10.260) others' net: aiming and sneaking held, the swings, the bag and the cheer played once each
  function remoteNet(o, p) {
    const a = p.act?.startsWith('net:') ? p.act.slice(4) : null; if (a === o.netAct && (!a || p.actN === o.netN)) return; const was = o.netAct; o.netAct = a; o.netN = p.actN; const c = o.c;
    if (!a) { if (was === 'ready' || was === 'sneak') c.anim?.release?.(); return; }
    if (a === 'ready' || a === 'sneak') c.anim?.loop?.(NET_CLIPS[a]); else { c.anim?.release?.(); c.anim?.play(NET_CLIPS[a]); }
  }
  // others: the move only (the camera and the card are mine)
  function remoteShow(o, p) {
    const was = o.showAct || null; const now = p.act === 'fish:show' || p.act === 'insect:show' ? p.act : null; if (was === now) return; o.showAct = now; const c = o.c;
    if (!now) { c.anim?.release?.(); /* (Codex 251-260 #13: the Hold loop let go too, as remoteNet) */ if (was === 'insect:show') assets.letGo(c, 'catch'); return; }
    const insect = now === 'insect:show'; const into = insect ? 'showInsect' : 'showCatchBig'; // (259: every fish in both hands)
    c.anim?.release?.(); c.anim?.play(into); c.anim?.loop?.(`${into}Hold`);
    if (insect && p.fish) assets.hold(c, `insect.${p.fish}`, 0, insectHold(p.fish));
  }
  // start pulling a weed (the app has told the server); `done(true)` after about a second, `done(false)` when called off
  function gatherWeed(id, done) {
    const w = weedById.get(id); if (!w) return false;
    const matrix = w.cell.matrices[w.i].clone();
    return startGather({ kind: 'weed', id, ms: WEED_MS, at: w, waitServer: true,
      onStep: (t) => { const g = weedById.get(id); if (g) weedMatrix(g, new THREE.Matrix4().makeTranslation(0, Math.min(1, Math.max(0, t * 1000 - WEED_LIFT) / (WEED_MS - WEED_LIFT)) * 0.18, 0).multiply(matrix)); }, // the weed gives, from the lift on
      onDone: (ok) => { const g = weedById.get(id); if (g && !ok) weedMatrix(g, matrix); done(ok); } }); // let go: back as it was
  }
  // v1.10.318 내 마당 잡초: a yard weed's pull (the island weed's motion and time, nothing held on the server meanwhile) -> true
  // when it ran its course, false when called off
  function playPull(id) { const d = doors[id]; return new Promise((resolve) => { if (!startGather({ kind: 'yardweed' /* (not 'weed': that one is called off when its id is no island weed) */, id, ms: WEED_MS, at: d || null, onDone: (ok) => resolve(Boolean(ok)) })) resolve(false); }); }
  const eventDoors = {}; // key -> { x, z, name } (only what I can act on)
  const eventObjs = new Map(); // key -> { root, npc }
  const EVENT_REACH = 1.9;
  // v1.10.31: each find shows its interaction-prop model (2026-10-05 packs) over this procedural look -- the trash as a
  // can and a bottle on the shore, paper on the grass
  const EVENT_PROPS = { beach_trash: [['prop.event.trash_can', 0.12, 0], ['prop.event.trash_bottle', -0.2, -0.1]], grass_trash: [['prop.event.paper_litter', 0, 0]], herb: [['prop.event.herb', 0, 0]],
    berry: [['prop.event.berry', 0, 0]], mushroom: [['prop.event.mushroom', 0, 0]], coin: [['prop.event.coin', 0, 0]], wallet: [['prop.event.wallet', 0, 0]], lost_item: [['prop.event.lost_item', 0, 0]], candy: [['halloween.candyBag', 0, 0]], // v1.10.39 사탕 주머니
    /* G4b 채집 (lib/island-gather.js, assets 112 + the 106 pilot's two mushrooms) */
    mushroom_brown: [['pilot.mushroom_brown', 0, 0]], mushroom_red: [['pilot.mushroom_red', 0, 0]], mushroom_brown_cap: [['gather.mushroom_brown_cap', 0, 0]], mushroom_red_cone: [['gather.mushroom_red_cone', 0, 0]],
    mushroom_bolete: [['gather.mushroom_bolete', 0, 0]], mushroom_blue: [['gather.mushroom_blue', 0, 0]], twig_branch: [['gather.branch_fork', 0, 0]], twig_bundle: [['gather.twigs', 0, 0]], clover_four: [['gather.clover_four_leaf', 0, 0]], stone_small: [['gather.rock_pebble', 0, 0]] /* (318 작은 돌) */,
    mushroom_glow: [['gather.mushroom_glow', 0, 0]], mushroom_parasol: [['gather.mushroom_parasol', 0, 0]], mushroom_lionsmane: [['gather.mushroom_lionsmane', 0, 0]] /* (378 별마루섬 버섯) */ };
  // v1.10.32: some finds come in two looks, each event its own (from its id: the same on every screen and in the hands)
  const twoLooks = (id, a, b) => ([...String(id)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 2 ? b : a);
  const lostProp = (id) => twoLooks(id, 'prop.event.lost_item', 'prop.event.lost_pouch');
  function eventModel(kind, root, eventId) {
    const visual = new THREE.Group(); root.add(visual);
    const looks = kind === 'lost_item' ? [[lostProp(eventId), 0, 0]] : kind === 'berry' ? [[twoLooks(eventId, 'prop.event.berry', 'prop.event.fruit'), 0, 0]] : EVENT_PROPS[kind];
    const big = /^mushroom_|^clover_four$/.test(kind) ? 1.5 : 1; visual.scale.setScalar(big); /* (G4b, 사용자 「추천대로」: the mushrooms and the four-leaf clover 1.5 times, the twigs as made) */
    for (const [id, x, z] of looks || []) { const h = new THREE.Group(); h.position.set(x, 0, z); h.scale.setScalar(big); root.add(h); assets.attach(id, h, visual); if (kind === 'coin') { h.position.y = 0.2; root.userData.spin = h; } }
    const add = (geo, color, x, y, z, extra) => mesh(geo, mat(color, extra), x, y, z, visual);
    if (kind === 'beach_trash' || kind === 'grass_trash') {
      const can = add(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 10), 0xc9d1d9, 0, 0.1, 0); can.rotation.z = Math.PI / 2;
      add(new THREE.DodecahedronGeometry(0.14), 0xf3f0e8, 0.25, 0.1, 0.15);
      const bottle = add(new THREE.CylinderGeometry(0.06, 0.08, 0.32, 10), kind === 'beach_trash' ? 0x6fc3a8 : 0x9aa5b1, -0.22, 0.08, -0.1); bottle.rotation.set(Math.PI / 2, 0, 0.6);
    } else if (kind === 'herb') {
      for (let k = 0; k < 5; k += 1) { const leaf = add(new THREE.ConeGeometry(0.06, 0.42, 5), 0x4fbf6a, Math.cos(k * 1.26) * 0.09, 0.2, Math.sin(k * 1.26) * 0.09); leaf.rotation.set(Math.sin(k) * 0.4, 0, Math.cos(k) * 0.4); }
      add(new THREE.SphereGeometry(0.07, 10, 8), 0xd9fbe4, 0, 0.45, 0, { emissive: 0x8ff0b0, emissiveIntensity: 0.8 });
    } else if (kind === 'berry') {
      add(new THREE.SphereGeometry(0.32, 8, 6), 0x5aa94f, 0, 0.3, 0);
      for (let k = 0; k < 7; k += 1) add(new THREE.SphereGeometry(0.07, 8, 6), 0xd83a4a, Math.cos(k) * 0.26, 0.3 + Math.sin(k * 2) * 0.12, Math.sin(k) * 0.26);
    } else if (kind === 'candy') { // v1.10.39: an orange cloth bag with sweets peeping out (the model replaces it)
      add(new THREE.SphereGeometry(0.17, 12, 9), 0xf08a24, 0, 0.17, 0);
      for (let k = 0; k < 3; k += 1) add(new THREE.SphereGeometry(0.06, 8, 6), k % 2 ? 0xb46cff : 0xfff1c8, Math.cos(k * 2.1) * 0.07, 0.36, Math.sin(k * 2.1) * 0.07);
    } else if (kind.startsWith('mushroom')) { /* (G4b: each kind its cap's colour under its model) */
      const cap = { mushroom_brown: 0x8a5a36, mushroom_brown_cap: 0x7a4a2a, mushroom_bolete: 0xd8b04a, mushroom_blue: 0x4a7fd8 }[kind] || 0xd8453a;
      for (const [mx, mz, s] of [[0, 0, 1], [0.22, 0.12, 0.7], [-0.18, 0.15, 0.6]]) {
        add(new THREE.CylinderGeometry(0.04 * s, 0.05 * s, 0.18 * s, 8), 0xf6efe0, mx, 0.09 * s, mz);
        add(new THREE.SphereGeometry(0.13 * s, 12, 8, 0, TAU, 0, Math.PI / 2), cap, mx, 0.17 * s, mz);
      }
    } else if (kind === 'twig_branch' || kind === 'twig_bundle') { /* (G4b) a stick or two on the ground */
      for (const [a, l] of kind === 'twig_branch' ? [[0.3, 0.8]] : [[0.2, 0.5], [-0.5, 0.45], [1.1, 0.4]]) { const t = add(new THREE.CylinderGeometry(0.025, 0.03, l, 6), 0x7a5634, 0, 0.04, 0); t.rotation.set(Math.PI / 2, 0, a); }
    } else if (kind === 'stone_small') { /* (318) a grey stone, two pebbles by it */
      for (const [x, z, r] of [[0, 0, 0.12], [0.16, 0.08, 0.06], [-0.12, 0.1, 0.05]]) add(new THREE.DodecahedronGeometry(r), 0x9a958c, x, r * 0.7, z);
    } else if (kind === 'clover_four') { /* (G4b) four heart leaves on a stem */
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5), 0x4f8f3a, 0, 0.06, 0);
      for (let k = 0; k < 4; k += 1) add(new THREE.SphereGeometry(0.035, 8, 6), 0x5fcf4a, Math.cos((k * Math.PI) / 2) * 0.035, 0.13, Math.sin((k * Math.PI) / 2) * 0.035);
    } else if (kind === 'coin') {
      const coin = add(new THREE.CylinderGeometry(0.16, 0.16, 0.035, 18), 0xf6c945, 0, 0.35, 0, { metalness: 0.6, roughness: 0.3, emissive: 0x6b4d00, emissiveIntensity: 0.25 });
      coin.rotation.x = Math.PI / 2; root.userData.spin ||= coin;
    } else if (kind === 'wallet') {
      add(new THREE.BoxGeometry(0.34, 0.06, 0.24), 0x7a4b2a, 0, 0.04, 0);
      add(new THREE.BoxGeometry(0.34, 0.02, 0.1), 0x5e3920, 0, 0.08, 0.07);
    } else if (kind === 'lost_item') { // a little teddy bear
      add(new THREE.SphereGeometry(0.16, 12, 10), 0xc68a55, 0, 0.16, 0);
      add(new THREE.SphereGeometry(0.12, 12, 10), 0xc68a55, 0, 0.38, 0);
      for (const ex of [-0.08, 0.08]) add(new THREE.SphereGeometry(0.045, 8, 6), 0xa86f3f, ex, 0.48, 0);
    }
  }
  // v1.10.32 운반·전달 (CarryIdle / Receive): a lost thing picked up stays in the hands -- in front of the chest, the arms
  // holding it over standing, walking or running -- until it is given back; others see it in theirs (the server's
  // `carry`). Giving it back: the owner turns to me, I hand it over (Give), they take it in their hand (Receive), and
  // only then do they go with it.
  // the thing as drawn without its model (a teddy, or a pouch), in front of the chest until the model takes its place
  function lostThing(id) {
    const g = new THREE.Group(); const add = (geo, color, x, y, z) => mesh(geo, mat(color), x, y, z, g);
    if (lostProp(id) === 'prop.event.lost_pouch') { add(new THREE.SphereGeometry(0.17, 12, 10), 0x6f9a7c, 0, 0.15, 0).scale.set(1, 0.9, 0.75); add(new THREE.CylinderGeometry(0.05, 0.08, 0.08, 10), 0xf1e6c8, 0, 0.31, 0); }
    else { add(new THREE.SphereGeometry(0.16, 12, 10), 0xc68a55, 0, 0.16, 0); add(new THREE.SphereGeometry(0.12, 12, 10), 0xc68a55, 0, 0.38, 0); for (const ex of [-0.08, 0.08]) add(new THREE.SphereGeometry(0.045, 8, 6), 0xa86f3f, ex, 0.48, 0); }
    g.traverse((m) => { if (m.isMesh) m.castShadow = false; });
    return g;
  }
  function setCarry(c, id) {
    if ((c.carryId || null) === (id || null)) return;
    if (c.carryStand) { c.carryStand.removeFromParent(); c.carryStand = null; }
    c.carryId = id || null; c.carrying = Boolean(id);
    if (!id) { assets.letGo(c, 'carry'); return; }
    c.carryStand = lostThing(id); c.carryStand.position.set(0, 0.6, 0.38); c.root.add(c.carryStand);
    assets.hold(c, lostProp(id), null, { key: 'carry', bone: 'Chest', at: [0, -0.4, -0.32], proc: [0, 0.6, 0.38], stand: c.carryStand });
  }
  const returning = new Set(); let carriedOwner = null; let lastReturn = null; // lastReturn: the steps, for tests
  function returnLost(id) {
    returning.add(id); const o = eventObjs.get(`ev:lost_owner:${id}`);
    const t0 = performance.now(); lastReturn = { id, steps: [['give', 0]] }; const step = (name) => lastReturn?.id === id && lastReturn.steps.push([name, Math.round(performance.now() - t0)]);
    if (!o?.npc) { setCarry(me, null); returning.delete(id); return; }
    o.leaving = true; delete eventDoors[`ev:lost_owner:${id}`];
    const p = me.root.position; const q = o.root.position;
    me.targetYaw = Math.atan2(q.x - p.x, q.z - p.z); o.root.rotation.y = Math.atan2(p.x - q.x, p.z - q.z) - o.npc.root.rotation.y; if (o.resident != null) {
      o.npc.returnYaw = Math.atan2(p.x-q.x,p.z-q.z);
    } else o.npc.home.yaw = o.root.rotation.y;
    const gave = me.anim?.play('give'); if (!gave) me.hop = 1; lockForClip(gave);
    fpPulse = { kind: 'give', at: performance.now(), ms: 900, item: me.holding?.carry?.object || me.carryStand || null }; // (v1.10.228: held out in the first person's hand)
    o.npc.anim?.play('receive');
    o.giveTimer = setTimeout(() => { // Give's release, Receive's grip: into the owner's hand
      if (!o.root.parent) { returning.delete(id); return; }
      const stand = me.carryStand; me.carryStand = null; me.carryId = null; me.carrying = false;
      if (stand?.parent) { o.receivedStand = stand; o.npc.root.add(stand); stand.position.set(0.32, 0.8, 0.3); }
      assets.handOver(me, o.npc, 'carry'); step('received');
      // Begin the owner's hold after the actual handover: a delayed Give timer must
      // not consume Receive's visible time on a busy or backgrounded page.
      o.receiveTimer = setTimeout(() => { if (o.root.parent) removeEvent(`ev:lost_owner:${id}`, o); returning.delete(id); step('gone'); }, 1400);
    }, 700);
  }
  function removeEvent(key, o) {
    clearTimeout(o.giveTimer); clearTimeout(o.receiveTimer);
    scene.remove(o.root); const rootIndex=facilityRoots.indexOf(o.root); if(rootIndex>=0) facilityRoots.splice(rootIndex,1);
    if (o.resident != null) {
      const c=o.npc;
      if(c?.residentKey===key) {
        delete c.residentKey; delete c.returnYaw; delete c.talkYaw; c.waving=false; c.lookAt=null;
        delete c.root.userData.facility; const index=facilityRoots.indexOf(c.root); if(index>=0) facilityRoots.splice(index,1);
        disposeTag(c.tag); c.tag=null; fitQuestTag(c); /* (386) */ assets.letGo(c,'cameraBag'); assets.letGo(c,'carry');
        o.receivedStand?.removeFromParent(); c.anim?.release?.();
      }
    } else if (o.npc) { const index=npcs.indexOf(o.npc); if(index>=0) npcs.splice(index,1); disposeCharacter(o.npc); }
    o.root.traverse((m) => { if (m.isMesh) m.geometry.dispose(); });
    eventObjs.delete(key); delete eventDoors[key];
  }
  let questScenes = null;
  function prepareQuestScenes() {
    if (questScenes) return questScenes;
    const holder = (id, x, z, y = heightAt(x, z)) => {
      const root = new THREE.Group(); root.position.set(x, y, z); scene.add(root);
      const fallback = new THREE.Group(); root.add(fallback); assets.attach(id, root, fallback); return root;
    };
    // Account-local scenery follows the same weekly server document as the existing stories.
    const T = globalThis.IslandTerrain;
    // (5회차 8: on 달마루섬 the flower bed in the gardener's garden, her watering can by it, the frame by the photographer --
    // they stood at the old island's spots)
    const Q = T.dalmaru?.PLACES.quests; const bed = Q ? { x: Q.gardener.x - 2.2, z: Q.gardener.z + 0.9 } : { x: 8, z: 39 }; const frame = Q ? { x: Q.photographer.x + 1.6, z: Q.photographer.z + 0.6 } : { x: 7, z: 39 };
    if (Q) holder('quest.watering_can', bed.x + 1.3, bed.z - 0.7);
    questScenes = { empty: holder('quest.flowerbed_empty', bed.x, bed.z), bloom: holder('quest.flowerbed_bloom', bed.x, bed.z),
      frame: holder('quest.photo_frame', frame.x, frame.z), boat: holder('sea.boat', T.PIER.x + 4, T.PIER.z + T.PIER.half + 5, -0.6), departure: null, departurePending: false };
    questScenes.bloom.visible = false; questScenes.frame.visible = false; questScenes.boat.visible = false;
    return questScenes;
  }
  // v1.10.80 농부 밭 (IDEAS #future-island-minigames C안): the same field on every screen -- the week's stage from the
  // server (setFarm, app.js asks /api/island/farm), the helpers' names on the sign's face (its board 1.34 x 0.6 m at
  // [0, 1.29, -0.0995], assets 26 README)
  let farm = null;
  function prepareFarm() {
    if (farm) return farm;
    const F = globalThis.IslandTerrain.FARM;
    const place = (id, x, z, fallback, yaw = 0) => {
      const root = new THREE.Group(); root.position.set(x, heightAt(x, z), z); root.rotation.y = yaw; scene.add(root);
      root.add(fallback); assets.attach(id, root, fallback); return root;
    };
    const soil = (h) => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(F.w, h, F.d), mat(0x8a5a3b), 0, h / 2, 0, g); return g; };
    const fields = [0, 1, 2, 3].map((s) => place(`farm.field.${s}`, F.x, F.z, soil(0.08 + s * 0.04)));
    // (3회차 15) the farm yard: the other plots grown, the fence round it (the season's fence, 1.36 m a piece), the shed and the scarecrow
    const Y = F.yard;
    for (const [x, z] of Y.plots) place('farm.field.3', x, z, soil(0.2));
    const runs = [[Y.x0, Y.z0, Y.gate[0], Y.z0], [Y.gate[1], Y.z0, Y.x1, Y.z0], [Y.x1, Y.z0, Y.x1, Y.z1], [Y.x1, Y.z1, Y.x0, Y.z1], [Y.x0, Y.z1, Y.x0, Y.z0]];
    for (const [ax, az, bx, bz] of runs) { const l = Math.hypot(bx - ax, bz - az); const n = Math.max(1, Math.round(l / 1.36)); const yaw = Math.atan2(-(bz - az), bx - ax);
      for (let k = 0; k < n; k += 1) { const t = (k + 0.5) / n; place('prop.fence', ax + (bx - ax) * t, az + (bz - az) * t, (() => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(l / n, 0.5, 0.08), mat(0x9a7652), 0, 0.45, 0, g); return g; })(), yaw); } }
    { const s = Y.shed; const g = new THREE.Group(); mesh(new THREE.BoxGeometry(s.w, 2.1, s.d), mat(0xb98b62), 0, 1.05, 0, g); mesh(new THREE.BoxGeometry(s.w + 0.4, 0.25, s.d + 0.4), mat(0x8a5a3b), 0, 2.3, 0, g); mesh(new THREE.BoxGeometry(1, 1.7, 0.06), mat(0x6b4f3a), 0, 0.85, -s.d / 2 - 0.03, g); place('farm.shed', s.x, s.z, g); }
    { const s = Y.scarecrow; const g = new THREE.Group(); mesh(new THREE.BoxGeometry(0.08, 1.8, 0.08), mat(0x8a6a48), 0, 0.9, 0, g); mesh(new THREE.BoxGeometry(1.2, 0.08, 0.08), mat(0x8a6a48), 0, 1.35, 0, g); mesh(new THREE.SphereGeometry(0.2, 10, 8), mat(0xe9d8b4), 0, 1.9, 0, g); place('farm.scarecrow', s.x, s.z, g); }
    const post = new THREE.Group(); mesh(new THREE.BoxGeometry(1.4, 0.7, 0.08), mat(0xe9d8b4), 0, 1.29, 0, post); mesh(new THREE.BoxGeometry(0.1, 1.3, 0.1), mat(0x8a6a48), 0, 0.65, 0, post);
    const sign = place('farm.sign', F.sign.x, F.sign.z, post); // its face (-z) toward the lane
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 228;
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.6), new THREE.MeshBasicMaterial({ map: texture, transparent: true, ...SIGN_PUSH }));
    face.position.set(0, 1.29, -0.0995); face.rotation.y = Math.PI; sign.add(face);
    eventDoors['farm:board'] = { x: F.sign.x, z: F.sign.z - 1.2, name: '밭 안내판 읽기' }; // (6회차 7 「게시판을 읽을 수 있게 해」: before its face, SPACE opens it -- app.js)
    farm = { fields, canvas, texture, stage: -1, names: null };
    setFarm({ stage: 0, names: [] });
    return farm;
  }
  // v1.10.93 마을 공동 진행도 (assets 39): the mural (one of four stages shown -- this week's helpers), the painter's easel and
  // the busker's stage; once someone helped the busker this week, he plays (a cheer now and then) for everyone
  // E1 계절 행사 (docs/season-events-design-20261025.md): while a festival is on, its stall (assets 72, the name on its board)
  // and its host on 대청마당's south side, the festival's decor round the square, and what SPACE does there -- talk to the
  // host, the stall's goods, the farm's festival harvest, the feast on the last evening (app.js asks /api/island/festival)
  let festival = null;
  // X2 크리스마스: the stall's dress (assets 76, on the stall's own origin) and the host's sack; the gift I carry (in my hand
  // while the server has it for me); the snow field -- my ball as it rolls (as big as the server will make it: the same rate
  // by its clock), my stack, the day's snowmen for everyone (others' on the Low files); the gathering by the plaza's tree
  let xmas = null; let snowSay = null; const SNOW_RATE = 0.09; // (lib/island-festival SNOW.RATE)
  function snowmanModel(balls, parts = {}, low = false) {
    const root = new THREE.Group(); const L = low ? '_low' : ''; let y = 0; const at = [];
    const put = (id, x, py, z, ry = 0, sc = 1, parent = root) => { const g = new THREE.Group(); g.position.set(x, py, z); g.rotation.y = ry; g.scale.setScalar(sc); parent.add(g); assets.attach(id + L, g, new THREE.Group()); return g; };
    for (const size of balls) { const fb = new THREE.Group(); mesh(new THREE.SphereGeometry(0.5, 12, 8), mat(0xf4f6f8), 0, 0.5, 0, fb); const g = new THREE.Group(); g.position.y = y; g.scale.setScalar(size); root.add(g); g.add(fb); assets.attach(low ? 'snow.ball_low' : 'snow.ball', g, fb); at.push({ y, size }); y += size * 0.82; }
    if (balls.length === 3) { // (the parts' origins where they stick -- assets 76 README; the front is -Z)
      const [, mid, head] = at; const hc = head.y + head.size / 2; const mc = mid.y + mid.size / 2;
      if (parts.carrot) put('snowman.part.carrot', 0, hc, -head.size * 0.48);
      const coal = [[-0.16 * head.size, hc + 0.12 * head.size, -head.size * 0.44], [0.16 * head.size, hc + 0.12 * head.size, -head.size * 0.44], ...[0.22, 0, -0.22].map((dy) => [0, mc + dy * mid.size, -mid.size * 0.49])];
      for (const [x, cy, z] of coal.slice(0, parts.coal || 0)) put('snowman.part.coal', x, cy, z);
      if ((parts.twig || 0) > 0) put('snowman.part.twig', mid.size * 0.45, mc, 0);
      if ((parts.twig || 0) > 1) put('snowman.part.twig', -mid.size * 0.45, mc, 0, Math.PI);
      if (parts.bucket) put('snowman.part.bucket', 0, head.y + head.size * 0.92, 0, 0, head.size / 0.62);
      if (parts.scarf) put('snowman.part.scarf', 0, head.y + 0.02, 0, 0, (head.size * 0.8) / 0.44);
    }
    return root;
  }
  // the day's twelve places on the field (four across, three deep), each snowman turned to the plaza's tree
  const snowSlot = (k) => { const S = globalThis.IslandCalendar.PLACES.snow; return { x: S.x - 3.75 + (k % 4) * 2.5, z: S.z - 2.3 + Math.floor(k / 4) * 2.3 }; };
  // X2 카운트다운 (gamecenter-notes docs/asset-proposal-christmas-20261027.md 「X2 행사 결정」): the board on 대청마당 and its two
  // launchers while the festival is on; the board's words by the server's clock (the years, then minutes and seconds, the
  // last ten seconds one big number, then the new year), at midnight fireworks from the launchers for three minutes -- a
  // phone's fewer (the particles' cap), with less motion only their flashes
  let countdown = null; let cdOffset = 0; let cdNowSeen = 0;
  const CD_CAP = window.matchMedia?.('(pointer: coarse)').matches ? 200 : 600; const CD_COLORS = [0xffcf4a, 0xff4b4b, 0x5cff7a, 0xffffff]; // (총괄 검토: gold, red, green, white -- one or two a shell)
  function setCountdown(fest, view) {
    const Cal = globalThis.IslandCalendar; const P = Cal?.PLACES; const on = Boolean(fest?.id.startsWith('countdown') && P?.board);
    if (view?.now && view.now !== cdNowSeen) { cdNowSeen = view.now; cdOffset = view.now - Date.now(); } // (the server's festival time -- a test's clock too; a view handed on again later is not new)
    if (!on) { if (countdown) { countdown.root.visible = false; for (const r of countdown.rings) r.r = 0; } return; }
    if (!countdown) {
      const root = new THREE.Group(); scene.add(root);
      const place = (id, x, z, yaw, fb) => { const g = new THREE.Group(); g.position.set(x, heightAt(x, z), z); g.rotation.y = yaw; root.add(g); g.add(fb); assets.attach(id, g, fb); return g; };
      const box = (w, h, d, color) => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(w, h, d), mat(color), 0, h / 2, 0, g); return g; };
      const board = place('newyear.countdown_board', P.board.x, P.board.z, P.board.yaw, box(2.1, 2.55, 0.4, 0x24305e));
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 340; const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.9), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, ...SIGN_PUSH })); face.position.set(0, 1.6, -0.082); face.rotation.y = Math.PI; board.add(face); // (the model's FACE: x 0, y 1.6, 1.7 x 0.9 m, read from its -Z)
      const launchers = P.launchers.map((l) => place('newyear.firework_launcher', l.x, l.z, P.board.yaw, box(0.8, 0.7, 0.8, 0x8a3b3b)));
      const geo = new THREE.BufferGeometry(); const pos = new Float32Array(CD_CAP * 3); const col = new Float32Array(CD_CAP * 3); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setDrawRange(0, 0);
      const dot = document.createElement('canvas'); dot.width = dot.height = 32; { const g = dot.getContext('2d'); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); } // (round, soft sparks -- not squares)
      const dotTex = new THREE.CanvasTexture(dot);
      const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ size: CD_CAP > 300 ? 1.1 : 1.5, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sparks.frustumCulled = false; root.add(sparks); // (a phone's fewer, bigger)
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CD_CAP * 6), 3)); sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(CD_CAP * 6), 3)); sg.setDrawRange(0, 0);
      const streaks = new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); streaks.frustumCulled = false; root.add(streaks); // (each spark's tail -- the way it came)
      const glows = Array.from({ length: 8 }, () => { const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 })); g.visible = false; root.add(g); return g; }); // (a burst's light, spread soft)
      const rings = [{ x: P.board.x, z: P.board.z, r: 0, on: 1.2 }, ...P.launchers.map((l) => ({ x: l.x, z: l.z, r: 0, on: 0.55 }))]; setGridSolids('fest:countdown', rings); /* (272 A: made after the grid -- tagged, so the circles' grid and Rapier both have it) */
      countdown = { root, board, face, canvas, tex, text: null, launchers, sparks, streaks, glows, parts: [], rockets: [], flashes: [], nextBurst: 0, volley: 0, side: 0, rings };
    }
    countdown.root.visible = true; countdown.fest = fest; for (const r of countdown.rings) r.r = r.on;
  }
  function drawCountdown(c) { // (the board's face: navy, gold words -- the last ten seconds and the new year big)
    const g = countdown.canvas.getContext('2d'); const W = countdown.canvas.width; const H = countdown.canvas.height;
    g.fillStyle = '#16213e'; g.fillRect(0, 0, W, H); g.strokeStyle = '#d9b45a'; g.lineWidth = 10; g.strokeRect(10, 10, W - 20, H - 20);
    const big = c.phase === 'last' || c.phase === 'new'; g.fillStyle = c.phase === 'new' ? '#ffe28a' : '#f6e3b0'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${big ? 210 : c.phase === 'clock' ? 170 : 120}px Pretendard, "Malgun Gothic", system-ui, sans-serif`; g.fillText(c.text, W / 2, c.sub ? H * 0.43 : H / 2 + 8, W - 60);
    if (c.sub) { g.font = '800 46px Pretendard, "Malgun Gothic", system-ui, sans-serif'; g.fillStyle = '#d9b45a'; g.fillText(c.sub, W / 2, H * 0.82, W - 60); }
    countdown.tex.needsUpdate = true;
  }
  function stepCountdown(dt) {
    if (!countdown?.root.visible || !countdown.fest) return;
    const Cal = globalThis.IslandCalendar; const t = Date.now() + cdOffset; const c = Cal.countdownText(t, countdown.fest);
    const key = `${c.phase}:${c.text}`; if (countdown.text !== key) { countdown.text = key; countdown.phase = c.phase; drawCountdown(c); }
    if (c.phase === 'new' && !countdown.lookedUp) { countdown.lookedUp = true; const P = globalThis.IslandCalendar.PLACES; const m = me.root.position; if (mySpace === 'island' && Math.hypot(m.x - P.board.x, m.z - P.board.z) <= P.COUNT_R + 8) pitchGoal = clampPitch(fpNow() ? -0.5 : -0.75); } // (midnight in the third, by the board: the camera turned up once to the sky -- the fireworks above; dragged back as ever)
    const since = t - Cal.kstAt(countdown.fest.end); const B = Cal.PLACES.board; const back = B.yaw === Math.PI ? -1 : 1;
    // (총괄 검토: at 0:00 a volley -- six shells in the first three seconds -- then one every 0.7~1 s for three minutes)
    if (since >= 0 && since < 180000 && clock >= countdown.nextBurst) {
      const volley = since < 3000 && countdown.volley < 6; if (volley) countdown.volley += 1;
      countdown.nextBurst = clock + (volley ? 0.4 : 0.7 + Math.random() * 0.3);
      const l = countdown.launchers[countdown.side++ % countdown.launchers.length].position;
      const top = new THREE.Vector3(B.x + (Math.random() - 0.5) * 14, heightAt(B.x, B.z) + 12 + Math.random() * 6, B.z + back * (2 + Math.random() * 6));
      const pick = () => new THREE.Color(CD_COLORS[Math.floor(Math.random() * CD_COLORS.length)]); const colors = Math.random() < 0.5 ? [pick()] : [pick(), pick()];
      if (lessMotion?.matches) countdown.flashes.push({ at: top, color: colors[0], life: 0.5 });
      else countdown.rockets.push({ p: new THREE.Vector3(l.x, l.y + 0.8, l.z), to: top, colors, life: 0.9 });
    }
    const P = countdown.sparks.geometry.attributes.position; const C = countdown.sparks.geometry.attributes.color;
    const SP = countdown.streaks.geometry.attributes.position; const SC = countdown.streaks.geometry.attributes.color; let n = 0; let m = 0;
    const glowAt = (at, color, size) => { const g = countdown.glows.find((x) => !x.visible); if (!g) return; g.visible = true; g.position.copy(at); g.material.color.copy(color); g.userData.life = 0.45; g.userData.size = size; };
    countdown.rockets = countdown.rockets.filter((r) => { // (up on a thin trail, then the shell bursts)
      r.life -= dt; const k = Math.max(0, r.life / 0.9); const was = r.p.clone(); r.p.lerpVectors(r.to, r.p, k > 0 ? Math.pow(k, 1 + dt) : 0);
      if (r.life > 0) { if (m < CD_CAP) { SP.setXYZ(m * 2, was.x, was.y - 0.9, was.z); SP.setXYZ(m * 2 + 1, r.p.x, r.p.y, r.p.z); SC.setXYZ(m * 2, 0.3, 0.2, 0.05); SC.setXYZ(m * 2 + 1, 1, 0.85, 0.5); m += 1; } return true; }
      const per = Math.max(12, Math.round(CD_CAP / 10)); glowAt(r.to, r.colors[0], 9);
      for (let k = 0; k < per && countdown.parts.length < CD_CAP; k += 1) { const u = Math.random() * 2 - 1; const a = Math.random() * Math.PI * 2; const rr = Math.sqrt(1 - u * u); const v = 6.5 + Math.random() * 2.5; countdown.parts.push({ p: r.to.clone(), v: new THREE.Vector3(rr * Math.cos(a) * v, u * v, rr * Math.sin(a) * v), color: r.colors[k % r.colors.length], life: 1.6 + Math.random() * 0.6 }); }
      return false;
    });
    countdown.parts = countdown.parts.filter((q) => (q.life -= dt) > 0);
    for (const q of countdown.parts) { // (out to some 4 m, then falling, fading, a tail behind each)
      q.v.y -= 2.4 * dt; q.v.multiplyScalar(1 - 1.4 * dt); q.p.addScaledVector(q.v, dt); const k = Math.min(1, q.life / 0.9);
      P.setXYZ(n, q.p.x, q.p.y, q.p.z); C.setXYZ(n, q.color.r * k, q.color.g * k, q.color.b * k); n += 1;
      if (m < CD_CAP) { SP.setXYZ(m * 2, q.p.x - q.v.x * 0.12, q.p.y - q.v.y * 0.12 + 0.12, q.p.z - q.v.z * 0.12); SP.setXYZ(m * 2 + 1, q.p.x, q.p.y, q.p.z); SC.setXYZ(m * 2, 0, 0, 0); SC.setXYZ(m * 2 + 1, q.color.r * k * 0.8, q.color.g * k * 0.8, q.color.b * k * 0.8); m += 1; }
    }
    countdown.flashes = countdown.flashes.filter((q) => (q.life -= dt) > 0);
    for (const q of countdown.flashes) { glowAt(q.at, q.color, 7); q.life = Math.min(q.life, 0.01); } // (less motion: only the burst's light, still)
    for (const g of countdown.glows) { if (!g.visible) continue; g.userData.life -= dt; if (g.userData.life <= 0) { g.visible = false; continue; } const k = g.userData.life / 0.45; g.material.opacity = k * 0.9; g.scale.setScalar(g.userData.size * (1.2 - k * 0.4)); }
    countdown.sparks.geometry.setDrawRange(0, n); P.needsUpdate = true; C.needsUpdate = true;
    countdown.streaks.geometry.setDrawRange(0, m * 2); SP.needsUpdate = true; SC.needsUpdate = true;
  }
  // what the page needs: the board's phase, and whether I stand round it in the new year's first ten minutes
  function countdownState() {
    if (!countdown?.root.visible || !countdown.fest) return null; const Cal = globalThis.IslandCalendar; const P = Cal.PLACES;
    const t = Date.now() + cdOffset; const since = t - Cal.kstAt(countdown.fest.end); const m = me.root.position;
    return { phase: countdown.phase || null, text: countdown.text, sparks: countdown.sparks.geometry.drawRange.count, rockets: countdown.rockets.length, glows: countdown.glows.filter((g) => g.visible).length, cap: CD_CAP, inWindow: since >= 0 && since < 600000, near: mySpace === 'island' && Math.hypot(m.x - P.board.x, m.z - P.board.z) <= P.COUNT_R - 0.5 };
  }
  function setXmas(fest, snowmen) {
    const P = globalThis.IslandCalendar.PLACES; const on = Boolean(fest && fest.id.startsWith('christmas'));
    if (on && !xmas) {
      const dress = new THREE.Group(); festival.stall.add(dress); assets.attach('xmas.stall_dress', dress, new THREE.Group());
      const sackAt = { x: P.host.x - 1.2, z: P.host.z + 0.5 }; const sack = new THREE.Group(); sack.position.set(sackAt.x, heightAt(sackAt.x, sackAt.z), sackAt.z); sack.rotation.y = P.host.yaw; scene.add(sack);
      const fb = new THREE.Group(); mesh(new THREE.SphereGeometry(0.4, 10, 8), mat(0xb3262e), 0, 0.4, 0, fb); sack.add(fb); assets.attach('xmas.gift_sack', sack, fb);
      const field = new THREE.Group(); scene.add(field); const mine = new THREE.Group(); scene.add(mine); const ball = new THREE.Group(); scene.add(ball);
      { // (총괄 검토: where to roll -- a snow cover over the field's paving and 「☃️ 눈밭」 by its front)
        const S = P.snow; const shape = new THREE.Shape(); const N = 72; // (a rounded rectangle, its edge gently uneven)
        for (let k = 0; k < N; k += 1) { const a = (k / N) * Math.PI * 2; const c = Math.cos(a); const s = Math.sin(a); const r = 1 / ((Math.abs(c) / (S.w / 2)) ** 4 + (Math.abs(s) / (S.d / 2)) ** 4) ** 0.25; const j = 0.96 + 0.04 * Math.sin(k * 0.9) + 0.02 * Math.sin(k * 2.3); const x = c * r * j; const y = s * r * j; if (k) shape.lineTo(x, y); else shape.moveTo(x, y); }
        const cover = new THREE.Mesh(new THREE.ShapeGeometry(shape), snowMat(new THREE.MeshLambertMaterial({ color: 0xf6f8fb }))); /* (1.10.336 103A: white in the sun, a little blue -- the snow models' own) */ cover.rotation.x = -Math.PI / 2; cover.position.set(S.x, heightAt(S.x, S.z) + 0.09, S.z); /* (over the paving's slabs, which stand 0.035 up and more) */ cover.receiveShadow = true; field.add(cover);
        blockSign(signboard('stand', '☃️ 눈밭', field, S.x - S.w / 2 - 0.4, heightAt(S.x - S.w / 2, S.z + S.d / 2), S.z + S.d / 2 + 0.4, 0), () => !field.visible); // (at its front corner: the snowmen in sight)
      }
      const fbb = new THREE.Group(); mesh(new THREE.SphereGeometry(0.5, 12, 8), mat(0xf4f6f8), 0, 0.5, 0, fbb); ball.add(fbb); assets.attach('snow.ball', ball, fbb); ball.visible = false;
      xmas = { dress, sack, sackAt, field, mine, mineKey: '', mineAt: null, ball, rollFrom: 0, men: new Map(), gift: '', snow: null, snowOpen: false, play: makeXmasPlay(scene) }; /* (1.10.334: the sled hill and the forts) */
      xmas.sackRing = { x: sackAt.x, z: sackAt.z, r: 0, on: 0.45, festival: true }; setGridSolids('xmas:sack', [xmas.sackRing]); /* (272 A: made after the grid -- tagged, so the circles' grid and Rapier both have it) */
    }
    if (!xmas) return;
    for (const g of [xmas.dress, xmas.sack, xmas.field, xmas.mine, xmas.play.root]) g.visible = on; for (const s of [...xmas.play.rings, xmas.sackRing]) s.r = on ? s.on : 0; /* (#652 review: the sack's ring too -- gone with it) */ festMarks = on ? [{ x: P.snow.x, z: P.snow.z }, { x: XP.HILL.at.x, z: XP.HILL.at.z }] : []; minimapAt = 0;
    const fight = on ? fest.tasks.find((t) => t.id === 'snowfight') : null; snowRound.open = Boolean(fight && fight.today < fight.perDay); if (!snowRound.open) snowRound.n = 0;
    const box = on && fest.gift ? fest.gift.box : ''; // (my gift: in my hand till it is handed over)
    if (box !== xmas.gift) { xmas.gift = box; if (box) assets.hold(me, `xmas.gift_hand_${box}`, 0, { key: 'gift', at: [0, -0.05, 0.12] }); else assets.letGo(me, 'gift'); }
    const snowTask = on ? fest.tasks.find((t) => t.id === 'snowman') : null; xmas.snowOpen = Boolean(snowTask && snowTask.today < snowTask.perDay); xmas.snow = on ? fest.snow : null;
    if (!xmas.snow?.rolling) { xmas.rollFrom = 0; xmas.ball.visible = false; } else if (!xmas.rollFrom) xmas.rollFrom = performance.now();
    const balls = xmas.snow?.balls || []; const key = balls.join(',');
    if (key !== xmas.mineKey) { // (my stack, where my first ball was set down -- or the field's front)
      xmas.mineKey = key; xmas.mine.clear(); if (!balls.length) xmas.mineAt = null;
      if (balls.length) { const S = P.snow; const p = xmas.mineAt || (xmas.mineAt = { x: S.x, z: S.z + S.d / 2 - 0.6 }); const m = snowmanModel(balls); m.position.set(p.x, heightAt(p.x, p.z), p.z); m.rotation.y = Math.atan2(P.tree.x - p.x, P.tree.z - p.z) + Math.PI; xmas.mine.add(m); }
    }
    if (Array.isArray(snowmen)) { // (the day's snowmen, mine among them; a new one in its place)
      const seen = new Set();
      for (const sm of snowmen) {
        const k = `${sm.made}`; seen.add(k); if (xmas.men.has(k)) continue;
        const p = snowSlot(sm.slot); const m = snowmanModel(sm.balls, sm.parts, !sm.mine); m.position.set(p.x, heightAt(p.x, p.z), p.z); m.rotation.y = Math.atan2(P.tree.x - p.x, P.tree.z - p.z) + Math.PI; m.userData.name = sm.name;
        xmas.field.add(m); xmas.men.set(k, m);
      }
      for (const [k, m] of xmas.men) if (!seen.has(k)) { xmas.field.remove(m); xmas.men.delete(k); }
    }
    const giftTask = on ? fest.tasks.find((t) => t.id === 'gift') : null;
    if (giftTask && !fest.gift && giftTask.today < giftTask.perDay) eventDoors['fest:sack'] = { x: xmas.sackAt.x + Math.sin(P.host.yaw) * 0.9, z: xmas.sackAt.z + Math.cos(P.host.yaw) * 0.9, name: `${fest.name} · 선물 받기 (${giftTask.today}/${giftTask.perDay})` };
    const gather = on ? fest.tasks.find((t) => t.id === 'gather') : null;
    if (gather?.open && gather.today < gather.perDay) eventDoors['fest:gather'] = { x: P.tree.x, z: P.tree.z - 7.5, name: `${fest.name} · 성탄 저녁 모임에 함께하기` };
  }
  function snowDress(parts) {
    const balls = xmas?.snow?.balls || []; if (balls.length !== 3) return; const P = globalThis.IslandCalendar.PLACES; const p = xmas.mineAt;
    xmas.mine.clear(); const m = snowmanModel(balls, parts || {}); m.position.set(p.x, heightAt(p.x, p.z), p.z); m.rotation.y = Math.atan2(P.tree.x - p.x, P.tree.z - p.z) + Math.PI; xmas.mine.add(m);
  }
  // 206 구경 C안 (gamecenter-notes docs/interact-quests-20261029.md 2-1): a visit's small task where it is -- its things set out
  // only while the step is under way (lib/island-quests trackOf's task: places, the options, never a pick's answer but the
  // fallen scarecrow's, seen), a ✨ over each and a SPACE by each (visit:<story>:<act>:<i>); the timings run here (the boat
  // leaving, the beat's ring, the lamp's flicker, the crossing), the server only their time and place
  const visits = new Map(); // story -> { key, root, run }
  const COLOR_HEX = { red: 0xe04848, yellow: 0xf2c94c, white: 0xf5f5f0, pink: 0xf48fb1, purple: 0x9b6bd6 };
  const COLOR_KO = { red: '빨간', yellow: '노란', white: '하얀', pink: '분홍', purple: '보라' };
  const sparkle = (parent, x, z, y = 1.6) => { const t = makeTag('✨', null); t.position.set(x, heightAt(x, z) + y, z); t.scale.multiplyScalar(0.95); parent.add(t); return t; };
  const thing = (parent, id, x, z, yaw = 0, fallback = null, scale = 1) => { const g = new THREE.Group(); g.position.set(x, heightAt(x, z), z); g.rotation.y = yaw; g.scale.setScalar(scale); parent.add(g); const fb = fallback || new THREE.Group(); g.add(fb); assets.attach(id, g, fb); return g; };
  function setVisitTasks(list) {
    const seen = new Set();
    for (const t of Array.isArray(list) ? list : []) {
      const task = t.task; if (!task) continue; seen.add(t.story);
      const key = JSON.stringify([task.type, task.options, task.shown, task.run?.k || 0, Boolean(task.run?.basket)]); const had = visits.get(t.story);
      if (had?.key === key) continue; if (had) { scene.remove(had.root); }
      const root = new THREE.Group(); scene.add(root); const v = { key, root, task, story: t.story, run: had?.run || null }; visits.set(t.story, v);
      if (task.type === 'pick' && task.spots && task.options) task.spots.forEach((p, i) => { // (the flowers: one clump of each colour)
        for (let k = 0; k < 5; k += 1) { const a = k * 1.3; const fb = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 5), mat(0x4f8a3c), 0, 0.22, 0, fb); mesh(new THREE.SphereGeometry(0.17, 8, 6), mat(COLOR_HEX[task.options[i]] || 0xffffff), 0, 0.5, 0, fb); thing(root, `plant.flower_stage3_${task.options[i]}`, p.x + Math.sin(a) * 0.45 * (k ? 1 : 0), p.z + Math.cos(a) * 0.45 * (k ? 1 : 0), a, fb); }
        sparkle(root, p.x, p.z, 1.1);
      });
      else if (task.type === 'pick' && task.spots) task.spots.forEach((p, i) => { // (the scarecrows: the fallen one on its side)
        const fb = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 6), mat(0x8b6b4a), 0, 0.9, 0, fb); mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), mat(0x8b6b4a), 0, 1.3, 0, fb); mesh(new THREE.SphereGeometry(0.2, 8, 6), mat(0xe8d39a), 0, 1.75, 0, fb);
        const g = thing(root, 'farm.scarecrow', p.x, p.z, 0.4 * i, fb); if (i === task.shown) { g.rotation.z = Math.PI / 2; g.position.y += 0.25; } sparkle(root, p.x, p.z, i === task.shown ? 1 : 2.3);
      });
      else if (task.type === 'order') task.spots.forEach((p) => sparkle(root, p.x, p.z, 1.4));
      else if (task.type === 'candy') { const bk = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.3, 10), mat(0xc08a4a), 0, 0.15, 0, bk); thing(root, 'halloween.candyBasket', task.basket.x, task.basket.z, 0, bk, 1.4); sparkle(root, task.run?.basket ? task.door.x : task.basket.x, task.run?.basket ? task.door.z : task.basket.z, 1.4); }
      else { const p = task.at || task.from; sparkle(root, p.x, p.z, task.type === 'timed' ? 2.2 : 1.6); }
    }
    for (const [story, v] of visits) if (!seen.has(story)) { scene.remove(v.root); v.run?.end?.(false); visits.delete(story); }
    riverFlowersShow(); /* (1.10.350: the riverside flowers stand always -- the errand's own colours while it is on) */
    for (const k in eventDoors) if (k.startsWith('visit:')) delete eventDoors[k];
    for (const v of visits.values()) { // the SPACEs by the things (what each does, never which is right)
      const t = v.task; const d = (act, i, p, name) => { eventDoors[`visit:${v.story}:${act}:${i}`] = { x: p.x, z: p.z, name }; };
      if (t.type === 'pick' && t.spots) t.spots.forEach((p, i) => d('choose', i, p, t.options ? `${COLOR_KO[t.options[i]] || ''} 꽃 · 냄새 맡기` : `허수아비 · ${i === t.shown ? '세우기' : '살펴보기'}`));
      else if (t.type === 'pick') d('choose', 0, t.at, '책 수레 · 책 찾기');
      else if (t.type === 'train') d('choose', 0, t.at, '역 이름판 · 다음 열차 세기');
      else if (t.type === 'timed') d('start', 0, t.at, t.id === 'pier' ? '부두 끝 · 배웅하기' : t.id === 'busk' ? '무대 앞 · 박자 맞춰 박수' : '가로등 · 지켜보기');
      else if (t.type === 'cross') d('start', 0, t.from, '징검돌 · 건너기 시작');
      else if (t.type === 'order') t.spots.forEach((p, i) => d('tap', i, p, '벽화 · 가까이 보기'));
      else if (t.type === 'knock') d('tap', 0, t.at, `큰 호박 · 두드리기 (${t.run?.k || 0}/${t.times})`);
      else if (t.type === 'candy') { if (t.run?.basket) d('door', 0, t.door, '꽃님 댁 · 문 두드리기'); else d('basket', 0, t.basket, '바구니 · 사탕 넣기'); }
    }
  }
  // 1.10.350 강가 꽃 늘 보이기 (사용자 「퀘스트 할 때만 꽃이 잠깐 노출될 게 아니라 계속 노출」, notes issue-log-review 끝): 꽃님's errand's
  // three clumps by the river (lib/island-quests TASK.flowers: the place and its three spots) stand always -- red, yellow, white; while
  // the errand is on, its own clumps (the drawn colours) in their place. Walked through as before; SPACE (냄새 맡기) only with the errand
  let riverFlowers = null;
  function riverFlowersShow() {
    const F = globalThis.IslandTerrain?.dalmaru?.PLACES?.quests?.flowers; if (!F) return;
    if (!riverFlowers) {
      riverFlowers = new THREE.Group(); scene.add(riverFlowers);
      [[0, 2], [2.5, 0], [0, -2]].forEach(([dx, dz], i) => { const p = { x: F.x + dx, z: F.z + dz }; const c = ['red', 'yellow', 'white'][i];
        for (let k = 0; k < 5; k += 1) { const a = k * 1.3; const fb = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 5), mat(0x4f8a3c), 0, 0.22, 0, fb); mesh(new THREE.SphereGeometry(0.17, 8, 6), mat(COLOR_HEX[c] || 0xffffff), 0, 0.5, 0, fb); thing(riverFlowers, `plant.flower_stage3_${c}`, p.x + Math.sin(a) * 0.45 * (k ? 1 : 0), p.z + Math.cos(a) * 0.45 * (k ? 1 : 0), a, fb); } });
    }
    riverFlowers.visible = ![...visits.values()].some((v) => v.task.type === 'pick' && v.task.options && v.task.spots);
  }
  // a timing run here: resolves true when it is done as asked (then the server's 「finish」), false when given up or walked off
  function visitRun(story) {
    const v = visits.get(story); if (!v) return Promise.resolve(false); const t = v.task; v.run?.end?.(false);
    return new Promise((done) => {
      const fx = new THREE.Group(); scene.add(fx); const t0 = performance.now(); const run = { t0, fx, hits: 0, last: -1e9 };
      run.end = (ok) => { if (v.run !== run) return; v.run = null; scene.remove(fx); disposeOwn(run.ring); disposeOwn(run.glow); done(ok); }; // (the boat is the asset cache's)
      if (t.id === 'pier') { const P = globalThis.IslandTerrain.PIER; const boat = thing(fx, 'sea.boat', t.at.x + P.ux * 4, t.at.z + P.uz * 4, Math.atan2(P.ux, P.uz)); boat.position.y = Math.max(boat.position.y, -0.6); /* (the island's own boat -- the fisher's -- on the sea; dalmaru.dock_boat is the float with its gangway, not a boat) */ run.boat = boat; run.dir = { x: P.ux, z: P.uz }; run.sea = seaWay(t.at, Math.atan2(P.ux, P.uz)); run.at = { x: boat.position.x, z: boat.position.z, yaw: Math.atan2(P.ux, P.uz), t: 0 }; me.anim?.play?.('greet'); }
      if (t.id === 'busk') { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.07, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.4 })); ring.position.set(t.at.x, heightAt(t.at.x, t.at.z) + 2.6, t.at.z); fx.add(ring); run.ring = ring; }
      if (t.id === 'lamp') { const glow = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0.15 })); glow.position.set(t.at.x, heightAt(t.at.x, t.at.z) + 3.6, t.at.z); fx.add(glow); run.glow = glow; run.bright = 1500 + Math.random() * 1500; }
      v.run = run;
    });
  }
  // SPACE while a timing runs: a clap on the beat, the lamp caught bright -- what the screen judges
  function visitPress() {
    for (const v of visits.values()) { const r = v.run; if (!r) continue; const t = v.task; const now = performance.now() - r.t0;
      if (t.id === 'busk') { const on = (now % 1100) < 380; if (on && now - r.last > 500) { r.hits += 1; r.last = now; me.anim?.play?.('clap'); } else if (!on) r.hits = 0; return { hits: r.hits, of: 3 }; }
      if (v.task.id === 'lamp') { const bright = now >= r.bright && now < r.bright + 900; if (bright) { r.caught = true; return { caught: true }; } r.t0 = performance.now(); r.bright = 1500 + Math.random() * 1500; return { caught: false }; } }
    return null;
  }
  const visitBusy = () => [...visits.values()].some((v) => v.run);
  // (1104 D) from the pier's end the way out with no land for 300 m, the nearest to the pier's own heading (5° steps)
  function seaWay(at, base) {
    const T = globalThis.IslandTerrain;
    for (let k = 0; k <= 36; k += 1) for (const sgn of k ? [1, -1] : [1]) { const a = base + (sgn * k * Math.PI) / 36; let open = true; for (let d = 4; d <= 300 && open; d += 4) if (T.heightAt(at.x + Math.sin(a) * d, at.z + Math.cos(a) * d) > -0.3) open = false; if (open) return a; }
    return base;
  }
  /* 1.10.481 캡틴 방패 (throw-hit.js): the trial's three targets before 초승역 while that step is on, and 「방패 던지기」 -- in the
     trial (at night by the station) or for good once the story is done and 캡틴 아메리카 is worn. The shield flies its path
     (Rapier's walls), spinning, at chest height; the server checks the path's numbers and which targets it touched after a bounce */
  const shield = { abilities: [], trial: null, marks: null, flying: [] };
  const SHIELD_GEO = new THREE.CylinderGeometry(0.3, 0.3, 0.05, 20); const SHIELD_MAT = mat(0xc8343a);
  const nightNow = () => { if (shield.night) return true; const h = new Date(Date.now() + serverOffset + 9 * 3600000).getUTCHours(); return h >= 20 || h < 5; }; /* (481 네온: the server's clock, as its NOT_NIGHT) */
  function setShield({ abilities, track } = {}) {
    if (Array.isArray(abilities)) shield.abilities = abilities;
    if (Array.isArray(track)) { const t = track.find((q) => q.trial); shield.trial = t ? t.trial : null; }
    const key = shield.trial ? JSON.stringify(shield.trial.hit) : ''; if (key === shield.key) return; shield.key = key; /* (481 review.mjs: only when the targets or hits change -- not every place reply) */
    if (shield.marks) { scene.remove(shield.marks); disposeOwn(shield.marks); shield.marks = null; }
    if (!shield.trial) return;
    const g = new THREE.Group(); for (const t of shield.trial.targets) { const y = heightAt(t.x, t.z); const done = shield.trial.hit.includes(t.id);
      mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 8), mat(0x6b4b2a), 0, 0.6, 0, g).position.set(t.x, y + 0.6, t.z);
      const face = mesh(new THREE.CylinderGeometry(t.r, t.r, 0.06, 24), mat(done ? 0x7f8c8d : 0xe8e2d0), 0, 0, 0, g); face.position.set(t.x, y + 1.25, t.z); face.rotation.x = Math.PI / 2;
      const eye = mesh(new THREE.CylinderGeometry(t.r * 0.4, t.r * 0.4, 0.07, 20), mat(done ? 0x95a5a6 : 0xc0392b), 0, 0, 0, g); eye.position.set(t.x, y + 1.25, t.z); eye.rotation.x = Math.PI / 2; }
    scene.add(g); shield.marks = g;
  }
  const shieldTrialHere = () => { const T = shield.trial; const m = me.root.position; return Boolean(T && nightNow() && Math.hypot(m.x - T.spot.x, m.z - T.spot.z) <= T.r); };
  const shieldWorn = () => shield.abilities.includes('shield') && me.look?.transform === 'captainamerica';
  function shieldThrow() { // -> { path, trial } thrown, or null
    if (mySpace !== 'island' || sitting || cycling || gather || fishing || !(shieldTrialHere() || shieldWorn())) return null; /* (네온 471~481 P1) */
    const now = performance.now(); if (now - (shield.at || 0) < 900) return null; shield.at = now;
    const p = throwPath('shield'); me.anim?.play?.('fishCast');
    const m = mesh(SHIELD_GEO, SHIELD_MAT, 0, 0, 0, scene); m.position.set(p.path[0].x, heightAt(p.path[0].x, p.path[0].z) + 1.1, p.path[0].z); shield.flying.push({ m, path: p.path, t0: now + THROW_RELEASE, ms: p.ms });
    return { path: p.path.map((q) => ({ x: +q.x.toFixed(2), z: +q.z.toFixed(2) })), trial: shieldTrialHere() };
  }
  function stepShield() {
    if (mySpace === 'island' && !sitting && !cycling && !gather && !fishing && (shieldTrialHere() || shieldWorn())) { const m = me.root.position; eventDoors['shield:throw'] = { x: m.x, z: m.z, name: '🛡️ 방패 던지기' }; } else delete eventDoors['shield:throw'];
    { const T = globalThis.IslandCalendar?.PLACES?.tree; const m = me.root.position; if (mySpace === 'island' && treeOrn.view && T && Math.hypot(m.x - T.x, m.z - T.z) < 6.5) { const d = Math.max(0.01, Math.hypot(m.x - T.x, m.z - T.z)); eventDoors['tree:decorate'] = { x: T.x + ((m.x - T.x) / d) * 3.6, z: T.z + ((m.z - T.z) / d) * 3.6, name: '🎄 트리 꾸미기' }; } else delete eventDoors['tree:decorate']; } /* (483: by the tree while it can be dressed) */
    const now = performance.now();
    for (let i = shield.flying.length - 1; i >= 0; i -= 1) { const s = shield.flying[i]; const u = Math.max(0, Math.min(1, (now - s.t0) / s.ms)); const L = window.ThrowHit.lengthOf(s.path); let want = u * L; let k = 1;
      for (; k < s.path.length; k += 1) { const seg = Math.hypot(s.path[k].x - s.path[k - 1].x, s.path[k].z - s.path[k - 1].z); if (want <= seg || k === s.path.length - 1) { const f = seg ? Math.min(1, want / seg) : 1; const x = s.path[k - 1].x + (s.path[k].x - s.path[k - 1].x) * f; const z = s.path[k - 1].z + (s.path[k].z - s.path[k - 1].z) * f; s.m.position.set(x, heightAt(x, z) + 1.1, z); break; } want -= seg; }
      s.m.rotation.y += 0.5; if (u >= 1) { scene.remove(s.m); shield.flying.splice(i, 1); } }
  }
  function stepVisits() {
    for (const v of visits.values()) { const r = v.run; if (!r) continue; const t = v.task; const m = me.root.position; const now = performance.now() - r.t0;
      const from = t.from || t.at; const away = Math.hypot(m.x - from.x, m.z - from.z);
      if (t.id === 'pier') { // (slowly: some 8 m in the six seconds -- 문제 기록 1104 D: turning out from the pier to the open sea, the camera after it)
        const b = r.at; const dt = Math.min(0.1, (now - b.t) / 1000); b.t = now; const turn = Math.atan2(Math.sin(r.sea - b.yaw), Math.cos(r.sea - b.yaw)); b.yaw += Math.sign(turn) * Math.min(Math.abs(turn), 0.6 * dt);
        b.x += Math.sin(b.yaw) * 1.3 * dt; b.z += Math.cos(b.yaw) * 1.3 * dt; r.boat.position.set(b.x, r.boat.position.y, b.z); r.boat.rotation.y = b.yaw;
        const dx = b.x - m.x; const dz = b.z - m.z; yawGoal = camYaw + Math.atan2(Math.sin(Math.atan2(-dx, -dz) - camYaw), Math.cos(Math.atan2(-dx, -dz) - camYaw));
        if (away > t.r + 1) r.end(false); else if (now >= 6000) r.end(true); }
      else if (t.id === 'busk') { const on = (now % 1100) < 380; r.ring.material.opacity = on ? 0.95 : 0.25; r.ring.scale.setScalar(on ? 1.25 : 1); if (away > t.r + 1) r.end(false); else if (r.hits >= 3 && now >= 3000) r.end(true); }
      else if (v.task.id === 'lamp') { const bright = now >= r.bright && now < r.bright + 900; r.glow.material.opacity = bright ? 1 : (Math.sin(now / 45) > 0.3 ? 0.55 : 0.12); r.glow.scale.setScalar(bright ? 1.8 : 1); if (now >= r.bright + 900 && !r.caught) { r.t0 = performance.now(); r.bright = 1500 + Math.random() * 1500; } if (r.caught && now >= 2000) r.end(true); else if (away > t.r + 1) r.end(false); }
      else if (t.type === 'cross') { if (Math.hypot(m.x - t.to.x, m.z - t.to.z) <= t.r - 0.3 && now >= t.minMs) r.end(true); else if (away > 25 || now > 90000) r.end(false); }
    }
  }
  // each frame: the snow field's SPACE follows me on it (roll, set down, dress); my ball grows as it rolls, before me
  function stepSnow() {
    delete eventDoors['fest:snow']; if (!xmas?.field.visible || !xmas.snowOpen) { if (xmas) xmas.ball.visible = false; return; }
    const S = globalThis.IslandCalendar.PLACES.snow; const m = me.root.position; const inField = Math.abs(m.x - S.x) <= S.w / 2 && Math.abs(m.z - S.z) <= S.d / 2;
    const balls = xmas.snow?.balls?.length || 0; const rolling = Boolean(xmas.snow?.rolling);
    const name = rolling ? '눈덩이 내려놓기' : balls >= 3 ? '눈사람 꾸미기' : `눈덩이 굴리기 (${balls + 1}/3)`;
    eventDoors['fest:snow'] = inField ? { x: m.x, z: m.z, name } : { x: S.x, z: S.z + S.d / 2 + 0.4, name: `눈밭 · ${name}` };
    xmas.ball.visible = rolling;
    if (rolling) {
      const size = Math.min(1.1, 0.35 + (SNOW_RATE * Math.min(12000, performance.now() - xmas.rollFrom)) / 1000); const yaw = me.root.rotation.y; const d = 0.6 + size / 2;
      const x = m.x + Math.sin(yaw) * d; const z = m.z + Math.cos(yaw) * d; xmas.ball.position.set(x, heightAt(x, z), z); xmas.ball.scale.setScalar(size); xmas.ball.rotation.y = yaw;
    }
  }
  // 1.10.334 크리스마스 3 ② (xmas-play.js, assets 128, 사용자 18A·95A·96A·97A): the sled hill on the grass south of 대청마당 and the
  // two snow forts between it and the snow field, out with the Christmas decor (setXmas). 「썰매 타기」 by the hill's foot puts me
  // on its start and down its track (SitIdle on the sled, tilted with the slope; seen so by everyone: the act `sled`, drawn on
  // the hill where they are). In the forts' ground SPACE throws a snowball (FishCast's overhand, at the nearest one before me
  // within reach, else as far as it goes): the one it hits says so -- HitReact, snow on them (`snow:hit`) --, a fort's wall
  // stops it; five throws a round, the stamp once a day (app.js festivalSnowball)
  const XP = globalThis.XmasPlay; let sledRun = null; let sledPeak = null; /* (the debug's: my last ride's highest) */ const snowBalls = []; let snowThrowAt = 0; const snowRound = { n: 0, open: false };
  const BALL_GEO = new THREE.SphereGeometry(0.11, 10, 8); const BALL_MAT = new THREE.MeshLambertMaterial({ color: 0xf6f8fb }); const THROW_RELEASE = 380; /* (ms into FishCast: the arm over and forward) */
  // 1.10.336 하얀 눈 (사용자 103A: 「낮 햇빛에서도 흰 눈으로」): the snow models' and the snow field's whites lifted and a little blue
  // light in them -- lost in the sun, seen in the shade; one copy of each material, shared
  const SNOW_TINT = new THREE.Color(0x9fb3d6); const snowMats = new Map(); const SNOW_LIFT = { day: 0.42, evening: 0.24, night: 0.1 }; /* (the light added by the time of day: white in the sun, a soft blue glow at night) */
  const snowMat = (m) => { if (!m || m.userData.snowWhite) return m; let x = snowMats.get(m.uuid); if (!x) { x = m.clone(); x.userData.snowWhite = true; x.color?.multiplyScalar(1.2); if (x.emissive) { x.emissive.copy(SNOW_TINT); x.emissiveIntensity = SNOW_LIFT.day; } snowMats.set(m.uuid, x); } return x; };
  const snowLift = () => { const k = SNOW_LIFT[phase] ?? SNOW_LIFT.day; for (const x of snowMats.values()) x.emissiveIntensity = k; };
  const snowWhite = (root) => root.traverse((o) => { if (o.isMesh && !o.userData.snowWhite) { o.material = Array.isArray(o.material) ? o.material.map(snowMat) : snowMat(o.material); o.userData.snowWhite = true; } });
  function makeXmasPlay(parent) {
    const H = XP.HILL; const play = new THREE.Group(); parent.add(play); const base = heightAt(H.at.x, H.at.z);
    const put = (id, at, yaw, fb, y = heightAt(at.x, at.z)) => { const g = new THREE.Group(); g.position.set(at.x, y, at.z); g.rotation.y = yaw; play.add(g); g.add(fb); assets.attach(id, g, fb, id === 'xmas.ride_sled' ? undefined : () => snowWhite(g)); if (id !== 'xmas.ride_sled') snowWhite(fb); return g; };
    { // the hill: its stand-in the track's side drawn across its width (its foot at z 0, its top +Z)
      const side = new THREE.Shape(); side.moveTo(-0.6, 0); for (let k = H.y.length - 1; k >= 0; k -= 1) side.lineTo(H.startZ - k * H.step, H.y[k]); side.lineTo(H.startZ + 0.9, 2.5); side.lineTo(H.len, 0); side.lineTo(-0.6, 0);
      const geo = new THREE.ExtrudeGeometry(side, { depth: H.half * 2, bevelEnabled: false }); const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xf4f1ea })); m.rotation.y = -Math.PI / 2; m.position.x = H.half; m.receiveShadow = true;
      const fb = new THREE.Group(); fb.add(m); put('xmas.snow_hill', H.at, H.at.yaw, fb, base);
    }
    const parkAt = XP.hillPoint(H.half + 0.8, -0.4); const sledFb = () => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(0.46, 0.2, 1.22), mat(0xc0392b), 0, 0.28, 0, g); mesh(new THREE.BoxGeometry(0.4, 0.06, 0.6), mat(0xb7895a), 0, 0.38, 0.05, g); return g; };
    put('xmas.ride_sled', parkAt, H.at.yaw + Math.PI, sledFb()); // (one standing by the foot, its front -Z down the run)
    for (const f of XP.FORTS) for (const pc of XP.FORT_PIECES) { // (fort.json: corners, the front wall, the side walls; the stand-ins solids.json's boxes)
      const c = XP.turn(f, pc.x, pc.z); const fb = new THREE.Group(); const corner = pc.kind === 'corner';
      mesh(new THREE.BoxGeometry(corner ? 0.8 : 3, corner ? 1.3 : 1.1, corner ? 0.8 : 0.62), mat(0xf2f0ea), 0, corner ? 0.65 : 0.55, 0, fb);
      put(corner ? 'xmas.snow_fort_corner' : 'xmas.snow_fort_wall', c, f.yaw + pc.yaw, fb);
    }
    const rings = XP.solids().map((s) => ({ ...s, r: 0, on: s.r, festival: true })); for (const p of [-0.42, 0.12]) { const q = XP.turn({ ...parkAt, yaw: H.at.yaw + Math.PI }, 0, p); rings.push({ x: q.x, z: q.z, r: 0, on: 0.26, festival: true }); }
    setGridSolids('xmas:play', rings); /* (272 A: made after the grid -- tagged, so the circles' grid and Rapier both have it) */ return { root: play, rings, base, walls: rings.filter((s) => s.kind === 'fort') };
  }
  function sledOf(c, on) { // a rider's sled under them (its front -Z, as the bike's), or none
    if (!on) { if (c.sled) { c.sled.removeFromParent(); assets.detach(c.sled); disposeOwn(c.sled); c.sled = null; } return; } /* (1.10.344 Codex 331~340 P2-7: its loader record and LOD let go -- a new one each ride) */
    if (c.sled) return; const g = new THREE.Group(); g.rotation.y = Math.PI; g.position.y = -XP.HILL.rider; c.root.add(g);
    const fb = new THREE.Group(); mesh(new THREE.BoxGeometry(0.46, 0.2, 1.22), mat(0xc0392b), 0, 0.28, 0, fb); g.add(fb); assets.attach('xmas.ride_sled', g, fb); c.sled = g;
  }
  const sledYaw = () => XP.HILL.at.yaw + Math.PI; // (down the run: the model's -Z)
  function sledRide() { // -> started
    if (sledRun || !xmas?.play?.root.visible || mySpace !== 'island' || riding || taxiRide || liftRide || platform) return false;
    if (sitting) standUp(); if (cycling) { cycling = null; onBike?.(false, null); } keys.clear(); correction = null;
    sledRun = { t0: performance.now() }; sledPeak = -Infinity; myAct.act = 'sled'; myAct.seat = null; myAct.n += 1;
    me.root.rotation.order = 'YXZ'; sledOf(me, true); me.anim?.loop?.('sitIdle'); me.tailTucked = true; me.tuckTail?.(true); stepSled(); placeCamera(true); return true;
  }
  function sledPose(c, z) { // on the track at the model's z (its height over the hill's foot; past the foot, the ground)
    const q = XP.hillPoint(0, z); const y = z > 0 ? xmas.play.base + XP.trackY(z) : heightAt(q.x, q.z);
    c.root.position.set(q.x, y + XP.HILL.rider, q.z); c.root.rotation.y = sledYaw(); c.targetYaw = sledYaw();
  }
  function stepSled() {
    if (!sledRun) return; const r = XP.rideAt(performance.now() - sledRun.t0);
    sledPose(me, r.z); me.root.rotation.x = r.pitch; sledPeak = Math.max(sledPeak, me.root.position.y);
    if (!r.done && xmas?.play?.root.visible && mySpace === 'island') return;
    sledRun = null; me.root.rotation.x = 0; me.root.rotation.order = 'XYZ'; sledOf(me, false); me.anim?.release?.(); me.anim?.play?.('standUp'); me.tailTucked = false; me.tuckTail?.(false);
    const p = me.root.position; p.y = heightAt(p.x, p.z); if (myAct.act === 'sled') myAct.act = null;
  }
  // a throw from c toward yaw, through chest height d metres off; mine or someone's
  function snowLaunch(c, yaw, d, mine) {
    const b = XP.throwOf({ x: c.root.position.x, y: c.root.position.y, z: c.root.position.z }, yaw, d); const m = new THREE.Mesh(BALL_GEO, BALL_MAT); m.castShadow = true; scene.add(m);
    snowBalls.push({ b, t0: performance.now(), m, mine, by: c });
  }
  function snowThrow() { // -> { d } thrown, or null
    if (!xmas?.play?.root.visible || sledRun || mySpace !== 'island' || sitting) return null;
    const now = performance.now(); if (now - snowThrowAt < XP.THROW.gap) return null; snowThrowAt = now;
    const m = me.root.position; let yaw = me.root.rotation.y; let d = 0; let best = Infinity;
    for (const o of others.values()) { // (aimed: the nearest one before me, within 35° and reach)
      if (!o.c.root.visible || (o.space || 'island') !== 'island') continue; const dx = o.c.root.position.x - m.x; const dz = o.c.root.position.z - m.z; const dist = Math.hypot(dx, dz);
      const off = Math.atan2(Math.sin(Math.atan2(dx, dz) - me.root.rotation.y), Math.cos(Math.atan2(dx, dz) - me.root.rotation.y));
      if (dist >= XP.THROW.near && dist <= XP.THROW.far + 1 && Math.abs(off) < 0.61 && dist < best) { best = dist; yaw = Math.atan2(dx, dz); d = dist; }
    }
    me.root.rotation.y = yaw; me.targetYaw = yaw; me.anim?.play?.('fishCast'); myAct.act = XP.throwAct(d); myAct.seat = null; const n = ++myAct.n;
    setTimeout(() => snowLaunch(me, yaw, d || XP.THROW.far, true), THROW_RELEASE);
    setTimeout(() => { if (myAct.n === n && myAct.act?.startsWith('snow:')) myAct.act = null; }, 1500);
    return { d: Math.round(d) };
  }
  function snowOnBody(c) { // a few clumps of snow on the chest and shoulder, shaken off after 6 s
    if (c.snowed) c.snowed.g.removeFromParent();
    const g = new THREE.Group(); for (const [x, y, z, r] of [[0.08, 1.15, 0.17, 0.09], [-0.1, 1.02, 0.16, 0.07], [0.16, 1.4, 0.05, 0.08], [-0.02, 1.27, 0.18, 0.06]]) { const s = new THREE.Mesh(BALL_GEO, BALL_MAT); s.position.set(x, y, z); s.scale.setScalar(r / 0.11); g.add(s); }
    c.root.add(g); c.snowed = { g, until: performance.now() + 6000 };
  }
  let snowHits = 0; // (the debug's: how often I was hit)
  function snowHitMe() {
    snowHits += 1; me.anim?.play?.('hitReact'); snowOnBody(me); myAct.act = 'snow:hit'; myAct.seat = null; const n = ++myAct.n;
    setTimeout(() => { if (myAct.n === n && myAct.act === 'snow:hit') myAct.act = null; }, 2500); /* (long enough for a slow screen's next pose to carry it) */
  }
  function remoteXmas(o, p) { // their throw, their being hit, their ride (before o.act/o.actN take the new pose's)
    const act = p.act || ''; const fresh = (p.actN || 0) !== o.actN || act !== o.act;
    if (fresh && act.startsWith('snow:throw:')) { const yaw = p.yaw; const d = Number(act.slice(11)); o.c.anim?.play?.('fishCast'); setTimeout(() => { if (others.get(p.id) === o) snowLaunch(o.c, yaw, d, false); }, THROW_RELEASE); }
    if (fresh && act === 'snow:hit') { o.c.anim?.play?.('hitReact'); snowOnBody(o.c); o.snowHits = (o.snowHits || 0) + 1; }
    const on = act === 'sled' && (p.space || 'island') === 'island';
    if (on && !o.sledding) { o.c.root.rotation.order = 'YXZ'; o.c.anim?.loop?.('sitIdle'); o.c.tailTucked = true; o.c.tuckTail?.(true); }
    if (!on && o.sledding) { o.c.root.rotation.x = 0; o.c.root.rotation.order = 'XYZ'; o.c.anim?.release?.(); o.c.tailTucked = false; o.c.tuckTail?.(false); }
    o.sledding = on; sledOf(o.c, on && Boolean(xmas?.play));
  }
  function remoteSled(o) { // where they are on the run: on the track's height, tilted with it -> drawn
    if (!o.sledding || !xmas?.play) return false; const p = o.c.root.position; const l = XP.hillLocal(p.x, p.z);
    if (Math.abs(l.u) > XP.HILL.half || l.v < -XP.HILL.run - 1 || l.v > XP.HILL.len) return false;
    sledPose(o.c, l.v); o.c.root.position.x = p.x; o.c.root.position.z = p.z; o.sledPeak = Math.max(o.sledPeak ?? -Infinity, p.y); o.c.root.rotation.x = Math.atan((XP.trackY(l.v + 0.2) - XP.trackY(l.v - 0.2)) / 0.4); return true;
  }
  // 1.10.336 주민 크리스마스 차림 (assets 138, 사용자 76A·99A): in the Christmas festival -- or this screen's preview -- the islanders
  // within 40 m wear their hats and scarves (two pieces each, 느티 seven: only those near, for the draws); a second apart
  let xmasDressAt = 0; let xmasDressed = 0;
  function stepXmasDress() {
    const now = performance.now(); if (now - xmasDressAt < 1000) return; xmasDressAt = now; snowLift(); /* (103A: the snow's light by the time of day) */
    const on = mySpace === 'island' && (Boolean(xmas?.dress?.visible) || Boolean(xmasPreview)); const m = me.root.position; let n = 0;
    for (const c of [...wanderers.map((w) => w.c), ...npcs]) {
      if (!c?.walkerLook) continue; const near = on && c.root.visible !== false && Math.hypot(c.root.position.x - m.x, c.root.position.z - m.z) < 40;
      if ((near || c.xmasOn) && assets.xmasDress?.(c, near) && near) n += 1;
    }
    xmasDressed = n;
  }
  function stepXmasPlay() {
    stepXmasDress(); delete eventDoors['fest:sled']; delete eventDoors['fest:snowball']; stepSled();
    const now = performance.now(); const T = globalThis.IslandTerrain;
    for (let i = snowBalls.length - 1; i >= 0; i -= 1) { // the balls in the air: a hit, a fort's wall, the ground, or gone after 3 s
      const s = snowBalls[i]; const t = (now - s.t0) / 1000; let end = t * 1000 > XP.THROW.life;
      for (let u = Math.min(t, s.u ?? 0); !end && u <= t + 1e-6; u = u < t ? Math.min(t, u + 0.03) : t + 1) { // (along the way since the last frame, 3 cm of time a step: a slow screen -- 3 frames a second -- moves it 4 m a frame)
        const p = XP.ballAt(s.b, u); s.m.position.set(p.x, p.y, p.z);
        if (p.y < T.heightAt(p.x, p.z) + 0.05) end = true;
        if (!end && xmas?.play) for (const w of xmas.play.walls) if (w.r && Math.hypot(w.x - p.x, w.z - p.z) < w.r + 0.11 && p.y - T.heightAt(w.x, w.z) < w.h) { end = true; break; }
        if (!end && !s.mine && s.by !== me && !sledRun && mySpace === 'island' && XP.hits(p, me.root.position)) { end = true; snowHitMe(); }
        if (!end && s.mine) for (const o of others.values()) if (o.c.root.visible && o.c !== s.by && XP.hits(p, o.c.root.position)) { end = true; break; } /* (their screen says it hit them) */
      }
      s.u = t; if (end) { scene.remove(s.m); snowBalls.splice(i, 1); }
    }
    for (const c of [me, ...[...others.values()].map((o) => o.c)]) if (c.snowed && now > c.snowed.until) { c.snowed.g.removeFromParent(); c.snowed = null; }
    if (!xmas?.play?.root.visible || mySpace !== 'island' || sledRun) return;
    const q = XP.hillPoint(0, XP.HILL.door); eventDoors['fest:sled'] = { x: q.x, z: q.z, name: '🛷 썰매 타기' };
    const m = me.root.position; if (XP.inFight(m.x, m.z)) eventDoors['fest:snowball'] = { x: m.x, z: m.z, name: snowRound.open ? `☃️ 눈덩이 던지기 (${snowRound.n}/${XP.THROW.round})` : '☃️ 눈덩이 던지기' };
  }
  function setFestival(view) {
    const Cal = globalThis.IslandCalendar; const fest = view?.festival || null; const contest = view?.contest || null; const P = Cal?.PLACES; // (E1: a festival, or a contest day without one: the host and the stall all the same)
    if (view) festSky = { fest: Cal?.FESTIVALS?.find((f) => f.id === fest?.id) || null, offset: Number.isFinite(view.now) ? view.now - Date.now() : festSky?.offset || 0 }; /* (1.10.329: its snow and the tree's lighting, by its clock) */
    for (const k of ['fest:host', 'fest:stall', 'fest:harvest', 'fest:feast', 'fest:sack', 'fest:gather']) delete eventDoors[k];
    if ((!fest && !contest) || !P) { if (festival) { festival.root.visible = false; festival.on = null; for (const s of festival.rings) s.r = 0; setXmas(null); } setCountdown(null, view); return; }
    if (!festival) {
      const root = new THREE.Group(); scene.add(root);
      const place = (id, x, z, yaw, fallback, y = heightAt(x, z)) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; root.add(g); g.add(fallback); assets.attach(id, g, fallback); return g; };
      const box = (w, h, d, color, y = h / 2) => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(w, h, d), mat(color), 0, y, 0, g); return g; };
      const stall = place('event.stall', P.stall.x, P.stall.z, P.stall.yaw, box(2.2, 1.0, 1.0, 0xc9874f));
      const host = makeCharacter({ shirt: 0xd9822b, hair: 0x4a3326, skin: 0xffe0c4, hat: 0xe2c27a }); host.root.position.set(P.host.x, heightAt(P.host.x, P.host.z), P.host.z); host.root.rotation.y = P.host.yaw; root.add(host.root);
      assets.dress(['character.visitor', 'character.islander'], host); dressUp(host, { gender: 'female', hat: 'avatar_hat_1' }, { shirt: 0xd9822b, hair: 0x4a3326, skin: 0xffe0c4, hat: 0xe2c27a }); host.tag = makeStarMark(); host.root.add(host.tag); fitTag(host); host.home = { x: P.host.x, z: P.host.z, yaw: P.host.yaw, id: 'fest:host' }; npcs.push(host); // (home: every keeper's -- the frame's greeting reads it)
      // the decor: sheaves at the square's south corners and by the stall, baskets at its front, the strings on its posts, the feast table
      const S = globalThis.IslandTerrain.dalmaru.PLAZA; const decor = [];
      for (const [x, z] of [[-40, -108.5] /* (1.10.325: out of the 벽화's new place) */, [36, -106], [6, -106.5], [17.5, -105.5]]) decor.push(place('harvest.straw_sheaf', x, z, 0, box(0.45, 1.05, 0.45, 0xd9b45a)));
      for (const [dx, dz] of [[-1.1, 1.2], [1.2, 1.25]]) decor.push(place('harvest.basket', P.stall.x + dx, P.stall.z + dz, 0.4, box(0.6, 0.6, 0.6, 0xa0703f)));
      const feast = place('harvest.feast_table', P.feast.x, P.feast.z, P.feast.yaw, box(1.1, 0.5, 1.1, 0x8a5a3b));
      void S;
      // walked round while shown (their circles shrink to nothing when the festival is over)
      const rings = [[P.stall.x, P.stall.z, 1.3], [P.host.x, P.host.z, 0.45], [P.feast.x, P.feast.z, 0.8]].map(([x, z, r]) => ({ x, z, r: 0, on: r, festival: true })); setGridSolids('festival:stall', rings); /* (272 A: made after the grid and Rapier's start -- a push into `solids` was walked through, Rapier or not; tagged: the grid's cells and Rapier's columns, then its model's shape) */
      festival = { root, stall, host, decor: [...decor, feast], feast, rings, sign: null, on: null };
    }
    const harvestOn = Boolean(fest?.id.startsWith('harvest')); // (X2: each festival its own decor -- the harvest's sheaves and table only in it)
    festival.root.visible = true; for (const s of festival.rings) s.r = s === festival.rings[2] && !harvestOn ? 0 : s.on; for (const d of festival.decor) d.visible = harvestOn;
    setXmas(fest, view?.snowmen); setCountdown(fest, view);
    const id = fest ? fest.id : `contest:${contest.kind}`; if (festival.on !== id) { // (its name on the stall's board: carved letters, read from in front -- the 간판 법칙)
      if (festival.sign) { festival.stall.remove(festival.sign); festival.sign.material.map?.dispose(); festival.sign.material.dispose(); festival.sign.geometry.dispose(); }
      const santa = Boolean(fest?.id.startsWith('christmas')); const hostN = fest ? globalThis.IslandRoster?.HOSTS[fest.id.split('-')[0]] : null; const hostLook = hostN != null ? globalThis.IslandAssets?.lookOf?.(hostN) : null;
      if (hostLook) { const h = festival.host; if (h.postN !== hostN) { if (h.assetRoot || h.assetPending) assets.release(h); assets.dress([hostLook.model, 'character.npc'], h); h.postN = hostN; h.headTop = hostLook.headTop; h.resident = hostLook.resident; h.root.userData.resident = hostLook.resident; fitTag(h); } } // (1103 9: 「수확제 · 한들」 -- the table rests them those days)
      else dressUp(festival.host, santa ? { gender: 'female', hat: 'avatar_winter_hat_santa', outfit: 'avatar_winter_outfit_santa' } : { gender: 'female', hat: 'avatar_hat_1' }, { shirt: 0xd9822b, hair: 0x4a3326, skin: 0xffe0c4, hat: 0xe2c27a });
      festival.sign = boardText(fest ? `${fest.id.startsWith('christmas') ? '🎄' : '🌾'} ${fest.name}` : `${contest.kind === 'fish' ? '🎣' : '🦋'} ${contest.name}`, 1.4, 0.36, 2.62, 0.295); festival.stall.add(festival.sign); festival.on = id;
    }
    const ahead = (p, d, sign) => ({ x: p.x + sign * Math.sin(p.yaw) * d, z: p.z + sign * Math.cos(p.yaw) * d }); // (a character's front is its +Z, the stall model's its -Z)
    const hostName = fest ? globalThis.IslandCast?.RESIDENTS[globalThis.IslandRoster?.HOSTS[fest.id.split('-')[0]]]?.name : null; // (1103 9: the host by name)
    eventDoors['fest:host'] = { ...ahead(P.host, 1.1, 1), name: fest ? (hostName ? `${fest.name} · ${hostName} · 말 걸기` : `${fest.host}과 이야기`) : `${contest.name} · 주민과 이야기` };
    if (!fest) return;
    if (fest.shop?.length) eventDoors['fest:stall'] = { ...ahead(P.stall, 1.6, -1), name: `${fest.name} 가판대` }; // (X2 카운트다운: no stall goods)
    const F = globalThis.IslandTerrain.FARM; const harvest = fest.tasks?.find((t) => t.id === 'harvest');
    if (harvest && harvest.today < harvest.perDay) eventDoors['fest:harvest'] = { x: F.x, z: F.z, name: `${fest.name} · 밭 수확 (${harvest.today}/${harvest.perDay})`, resource: true };
    const feastTask = fest.tasks?.find((t) => t.id === 'feast');
    if (feastTask?.open && feastTask.today < feastTask.perDay) eventDoors['fest:feast'] = { x: P.feast.x, z: P.feast.z - 1.4, name: `${fest.name} · 잔치에 함께하기` };
  }
  let village = null;
  function prepareVillage() {
    if (village) return village;
    const V = globalThis.IslandTerrain.VILLAGE;
    const place = (id, at, fallback) => { const root = new THREE.Group(); root.position.set(at.x, heightAt(at.x, at.z), at.z); root.rotation.y = at.yaw || 0; scene.add(root); root.add(fallback); assets.attach(id, root, fallback); return root; };
    const board = (s) => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(4, 2.4, 0.2), mat(0xf3ead8), 0, 1.2, 0, g); if (s) mesh(new THREE.BoxGeometry(3.6 * s / 3, 1.5, 0.05), mat(0x6aa9e8), -1.8 + 1.8 * s / 3, 1.43, -0.13, g); return g; };
    const murals = [0, 1, 2, 3].map((s) => place(`village.mural.${s}`, V.mural, board(s)));
    const easel = new THREE.Group(); mesh(new THREE.BoxGeometry(0.8, 1.0, 0.06), mat(0xf3ead8), 0, 1.1, 0, easel); place('village.easel', V.easel, easel);
    const stage = new THREE.Group(); mesh(new THREE.BoxGeometry(3, 0.21, 2), mat(0xb07a4f), 0, 0.105, 0, stage); const stageRoot = place('village.busk_stage', V.busk, stage);
    // (거리 악단 자리 2026-10-25: the benches facing the stage, a lamp beside it, a music stand on it, flowers at its back corners)
    for (const b of V.buskBenches || []) place('dalmaru.bench_waterfront', b, (() => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(1.8, 0.5, 0.5), mat(0xc58b5a), 0, 0.25, 0, g); return g; })());
    if (V.buskLamp) place('dalmaru.lamp_waterfront', V.buskLamp, (() => { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(0.2, 4.4, 0.2), mat(0x4d5560), 0, 2.2, 0, g); return g; })());
    if (V.buskBenches) {
      const stand = new THREE.Group(); stand.position.set(0.9, 0.21, 0.5); stageRoot.add(stand); const iron = mat(0x2f3338);
      mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.0, 6), iron, 0, 0.5, 0, stand); mesh(new THREE.BoxGeometry(0.5, 0.34, 0.02), iron, 0, 1.08, 0.04, stand).rotation.x = -0.35;
      for (const s of [-1, 1]) { const f = new THREE.Group(); f.position.set(s * 1.85, 0, -0.85); stageRoot.add(f); const k = `nature.flower.${s < 0 ? 1 : 3}`; const fb = new THREE.Group(); mesh(new THREE.SphereGeometry(0.2, 8, 6), mat(0xe58fb0), 0, 0.2, 0, fb); f.add(fb); assets.attach(k, f, fb); }
    }
    // A2b: the lamps (broken, or mended -- one more per helper of the week), the stepping stones on the stream (their parent at the
    // water, assets 39 README: streamWaterHeight - 0.23), the electrician's toolbox and the book cart (out once the librarian was helped)
    const post = (lit) => { const g = new THREE.Group(); mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.8, 8), mat(0x56606a), 0, 1.4, 0, g); mesh(new THREE.SphereGeometry(0.22, 12, 8), mat(lit ? 0xfff3c2 : 0x8a8f96), 0, 2.85, 0, g); return g; };
    const lamps = V.lamps.map((at) => ({ broken: place('village.lamp_broken', at, post(false)), fixed: place('village.lamp_fixed', at, post(true)) }));
    const rock = (n) => { const g = new THREE.Group(); for (let i = 0; i < n; i += 1) mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.3, 10), mat(0x9a958c), -2.4 + i * 1.2, 0.12, 0, g); return g; };
    const stones = [0, 2, 4, 5].map((n, s) => { const root = place(`village.stepstones.${s}`, V.stones, rock(n)); root.position.y = globalThis.IslandTerrain.streamWaterHeight(V.stones.x, V.stones.z) - 0.23; return root; });
    const box = new THREE.Group(); mesh(new THREE.BoxGeometry(0.6, 0.35, 0.35), mat(0xc0392b), 0, 0.18, 0, box); place('village.toolbox', V.toolbox, box);
    const table = new THREE.Group(); mesh(new THREE.BoxGeometry(1.1, 0.7, 1.1), mat(0x9a6b45), 0, 0.35, 0, table); place('village.table_omok', V.omokTable, table); // A2c (always there)
    const cartBox = new THREE.Group(); mesh(new THREE.BoxGeometry(1.2, 0.9, 0.6), mat(0x8a5a3b), 0, 0.45, 0, cartBox); const cart = place('village.bookcart', V.bookcart, cartBox); cart.visible = false;
    // (while he plays: notes rising over him and drifting off -- one each 0.6 s, four at a time)
    const nc = document.createElement('canvas'); nc.width = 64; nc.height = 64; const nx = nc.getContext('2d'); nx.fillStyle = '#ffffff'; nx.strokeStyle = 'rgba(40,30,20,.55)'; nx.lineWidth = 4; nx.font = '700 48px sans-serif'; nx.textAlign = 'center'; nx.textBaseline = 'middle'; nx.strokeText('♪', 32, 34); nx.fillText('♪', 32, 34);
    const noteTex = new THREE.CanvasTexture(nc); noteTex.colorSpace = THREE.SRGBColorSpace; textures.push(noteTex);
    const notes = [0, 1, 2, 3].map((k) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTex, transparent: true, depthWrite: false, color: [0xfff3c2, 0xffc4dd, 0xc8e6ff, 0xd8f5c8][k] })); s.scale.setScalar(0.4); s.visible = false; scene.add(s); return { s, t: k * 0.6, side: k % 2 ? 1 : -1 }; });
    village = { murals, mural: -1, busk: false, cheerAt: 0, lamps, lit: 0, stones, stone: 0, cart, notes };
    return village;
  }
  function setVillage(view) {
    const v = prepareVillage(); const stage = Math.max(0, Math.min(3, Number(view?.mural) || 0));
    v.murals.forEach((root, s) => { root.visible = s === stage; }); v.mural = stage; v.busk = Boolean(view?.busk);
    const lit = Math.max(0, Math.min(3, Number(view?.lamps) || 0)); v.lamps.forEach((l, i) => { l.fixed.visible = i < lit; l.broken.visible = i >= lit; }); v.lit = lit;
    const stone = Math.max(0, Math.min(3, Number(view?.stones) || 0)); v.stones.forEach((root, s) => { root.visible = s === stone; }); v.stone = stone;
    v.cart.visible = Boolean(view?.books);
  }
  function stepVillage(dt) { // the busker plays once helped this week
    stepContestTent(); stepRecordTower(dt); /* (v1.10.250 기록의 탑) */
    if (!village) return;
    const B = globalThis.IslandTerrain.VILLAGE.busker; const playing = village.busk && !lessMotion?.matches && Math.hypot(me.root.position.x - B.x, me.root.position.z - B.z) < 60;
    for (const n of village.notes) {
      n.s.visible = playing; if (!playing) continue; n.t = (n.t + dt) % 2.4; const k = n.t / 2.4;
      n.s.position.set(B.x + n.side * (0.3 + k * 0.5) + Math.sin(n.t * 3) * 0.12, heightAt(B.x, B.z) + 2.0 + k * 1.4, B.z); n.s.material.opacity = Math.min(1, k * 5, (1 - k) * 3);
    }
    if (!village.busk) return; village.cheerAt -= dt; if (village.cheerAt > 0) return; village.cheerAt = 4 + Math.random() * 3;
    const o = eventObjs.get('ev:quest_npc:busker'); if (o?.npc && !talkView) o.npc.anim?.play?.('cheer');
  }
  function setFarm(view) {
    if (view?.village) setVillage(view.village); // (v1.10.93: the village comes with the farm's answer)
    const f = prepareFarm(); const stage = Math.max(0, Math.min(3, Number(view?.stage) || 0)); const names = (view?.names || []).slice(0, 8);
    f.fields.forEach((root, s) => { root.visible = s === stage; }); f.stage = stage;
    // v1.10.89 밭 수확: a grown field is harvested from its middle (SPACE · 밭 · 수확), until I have this week's
    const F = globalThis.IslandTerrain.FARM;
    if (stage === 3 && !view?.harvested) eventDoors['farm:harvest'] = { x: F.x, z: F.z, name: '밭 · 수확', resource: true }; else delete eventDoors['farm:harvest'];
    const key = names.join('|'); if (f.names === key) return; f.names = key;
    const ctx = f.canvas.getContext('2d'); ctx.clearRect(0, 0, 512, 228);
    ctx.fillStyle = '#4a3020'; ctx.textAlign = 'center'; ctx.font = 'bold 34px sans-serif'; ctx.fillText('🥕 농부의 밭 · 이번 주 도와준 사람', 256, 46, 492);
    ctx.font = '28px sans-serif';
    const lines = names.length ? [names.slice(0, 4).join(' · '), names.slice(4).join(' · ')].filter(Boolean) : ['아직 없어요 — 농부를 도와주세요!'];
    lines.forEach((line, i) => ctx.fillText(line, 256, 110 + i * 46, 492));
    f.texture.needsUpdate = true;
  }
  // v1.10.84 관공서 실내 — 1층 민원실 (IDEAS 2026-10-07, IslandTerrain.TOWNHALL_ROOM): its own room far off the island. In
  // through the hall's door (SPACE · 관공서 들어가기), the counter's clerk takes what the hall took outside before (SPACE ·
  // 민원 창구), the door at the front goes back out (SPACE · 나가기). The server moves me in and out (setSpace).
  const ROOM = globalThis.IslandTerrain.TOWNHALL_ROOM; let mySpace = 'island'; let room = null; let roomHidden = [];
  const roomAt = (lx, lz) => globalThis.IslandTerrain.roomWorld(lx, lz);
  function buildRoom() {
    if (room) return room;
    // B 44 민원실 넓히기 (assets 44): the 28 x 18 m marble hall, the 민원·세금·예금 desks 9 m apart each with its clerk, 18 marble
    // seats (sat on like the plaza's benches), the lobby props; each piece has a plain stand-in until its model is in
    const g = new THREE.Group(); g.position.set(ROOM.x, ROOM.y, ROOM.z); scene.add(g);
    const L = ROOM.layout;
    mesh(new THREE.BoxGeometry(90, 0.2, 90), mat(0x2a2f3a), 0, -0.4, 0, g); // the dark around it (no island here)
    const put = (id, lx, y, lz, yaw, stand) => { const root = new THREE.Group(); root.position.set(lx, y, lz); root.rotation.y = yaw; g.add(root); const fallback = new THREE.Group(); root.add(fallback); stand?.(fallback); assets.attach(id, root, fallback); return root; };
    put('townhall3.townhall_interior', 0, 0, 0, Math.PI, (f) => { mesh(new THREE.BoxGeometry(ROOM.w, 0.2, ROOM.d), mat(0xf2efe8), 0, -0.1, 0, f); const wall = mat(0xf2efe8); mesh(new THREE.BoxGeometry(ROOM.w, 3.2, 0.3), wall, 0, 1.6, ROOM.d / 2, f); for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.3, 3.2, ROOM.d), wall, s * ROOM.w / 2, 1.6, 0, f); });
    const SHIRT = { civil: 0x3f7d68, tax: 0x7f1d1d, bank: 0xb45309, rename: 0x4c3a8f };
    const clerks = L.desks.map((d) => {
      put(`townhall3.desk_${d.id === 'rename' ? 'civil' : d.id}`, d.lx, /* (개명 신청: the 민원 desk's model again) */ 0, d.lz, Math.PI, (f) => mesh(new THREE.BoxGeometry(3.4, 1.05, 1.1), mat(0xd9d4c8), 0, 0.525, 0, f));
      const c = makeCharacter({ shirt: SHIRT[d.id], hair: 0x2b2b2b, skin: 0xffdcbc }); c.root.position.set(d.lx, 0, d.keeper); g.add(c.root); c.deskId = d.id;
      if (dressResident(c, `clerk:${d.id}`, [`character.clerk_${d.id}`])) { if (d.id === 'civil') { c.root.position.y = 0.28; mesh(new THREE.BoxGeometry(1.2, 0.28, 0.9), mat(0xb9ad98), d.lx, 0.14, d.keeper, g); } } /* (v1.10.213: 단비 on a low step behind the 민원 desk -- 84 검토) */
      else { assets.dress([`character.clerk_${d.id}`, 'character.npc'], c); dressUp(c, { gender: d.id === 'tax' ? 'male' : 'female', outfit: 'npc_outfit_suit' }, { shirt: SHIRT[d.id] }); }
      const id = d.id === 'civil' ? 'room:desk' : `room:${d.id}`; const chair = globalThis.IslandTerrain.COUNTERS.find((x) => x.id === d.id);
      counterKeepers.push({ id: `townhall:${d.id}`, k: c, spot: () => roomAt(chair.lx, chair.lz) });
      c.desk = d.id; c.restSign = makeTag('오늘은 쉬어요', null); c.restSign.position.set(d.lx, 2.1, d.lz); c.restSign.visible = false; g.add(c.restSign); /* (v1.10.215 근무표; v1.10.288 the 개명 desk too -- 다래 in the rotation, no role tag) */
      return Object.assign(c, { home: { x: ROOM.x + d.lx, z: ROOM.z + d.keeper, yaw: worldYaw(c.root), id } });
    });
    for (const c of globalThis.IslandTerrain.COUNTERS) put('townhall3.chair_marble', c.lx, 0, c.lz, 0, (f) => mesh(new THREE.BoxGeometry(1.1, 0.54, 1.1), mat(0xd9d4c8), 0, 0.27, 0, f)); // A-7: the customer's chair at each window, toward its clerk
    for (const [, lx, lz, yaw] of L.seats.filter(([id]) => id.startsWith('desk.'))) put('townhall3.chair_marble', lx, 0, lz, yaw + Math.PI, (f) => mesh(new THREE.BoxGeometry(1.1, 0.54, 1.1), mat(0xd9d4c8), 0, 0.27, 0, f)); // (a seat's yaw faces the sitter's way; the chair's front is -z)
    for (const [file, lx, y, lz, yaw] of L.props) put(`townhall3.${file}`, lx, y, lz, yaw, (f) => mesh(new THREE.BoxGeometry(0.5, 0.8, 0.5), mat(0xd9d4c8), 0, 0.4, 0, f));
    for (const { lx } of L.desks) { const light = new THREE.PointLight(0xffe7bc, 22, 16, 1.2); light.position.set(lx, 4, -1); g.add(light); } // a lit hall at any hour
    // (V2: 4.5 m -- a big hall, the 관공서 6.2 m outside; white panels, long lights over the desks; its way out at +Z, so the lid turned round)
    const lidAt = new THREE.Group(); lidAt.rotation.y = Math.PI; g.add(lidAt);
    const lid = roomLid(lidAt, ROOM, 0xf2efe8, -ROOM.exit.lx, { H: 4.5, ceil: 0xf7f6f1, lamps: [-9, 0, 9].flatMap((x) => [[x, -3.5, 4.2, 0.5], [x, 3.5, 4.2, 0.5]]) });
    room = { group: g, clerks, lid }; npcs.push(...clerks); roster ||= rosterToday(); setDesks();
    return room;
  }
  doors['room:exit'] = { ...roomAt(ROOM.exit.lx, ROOM.exit.lz), name: '나가기' };
  // (A-7: the three windows -- 민원 v1.10.84, 예금 v1.10.85, 세금 v1.10.86 -- open from their customer's chair, not from a spot)
  if (doors.townhall) { doors.townhall.mapName = doors.townhall.name; doors.townhall.name = '관공서 들어가기'; }
  // v1.10.92 잡화점 (IslandStore, assets 41): its room far off the island like the 민원실 -- the keeper behind the counter,
  // the goods where the manifest stands them; SPACE by a good buys it (the price on the prompt), by the door goes out
  const STORE = globalThis.IslandStore; let store = null; let goodsPrices = {};
  // v1.10.211 백화점 개편 A안: the four floors' rooms by their space (1 store, 2 fashion, 3 furniture, 4 the roof's petshop)
  const mallRoom = (space) => ({ store: STORE, fashion: FASH, furniture: FURN, petshop: PETS })[space] || null;
  const FASH = globalThis.IslandFashion; let fashion = null;
  function buildStore() {
    if (store) return store;
    const g = new THREE.Group(); g.position.set(STORE.ROOM.x, STORE.ROOM.y, STORE.ROOM.z); g.rotation.y = Math.PI; scene.add(g); // (turned half round: its door toward the camera)
    mesh(new THREE.BoxGeometry(90, 0.2, 90), mat(0x2a2f3a), 0, -0.4, 0, g); // the dark around it
    const put = mallPut(g);
    // v1.10.211 백화점 개편 A안 (assets 82): the 1st floor, 잡화·생활 -- its room with its rugs, lamps and pots, the 오늘의 물건
    // table, the gondolas, the wall shelf, the tool wall, one counter and the sell baskets by it
    put('mall.floor1', 0, 0, 0, 0, (f) => { mesh(new THREE.BoxGeometry(STORE.ROOM.w, 0.2, STORE.ROOM.d), mat(0xeadfc8), 0, -0.1, 0, f); mesh(new THREE.BoxGeometry(STORE.ROOM.w, 4, 0.3), mat(0xf6ecd4), 0, 2, STORE.ROOM.d / 2, f); });
    for (const p of STORE.PROPS) if (p.id) put(p.id, p.x, 0, p.at, p.yaw, (f) => mesh(new THREE.BoxGeometry(Math.max(p.w, 0.1), 1.0, Math.max(p.d, 0.1)), mat(0xc9955c), 0, 0.5, p.z - p.at, f));
    for (const s of STORE.SHELF) { const at = new THREE.Group(); at.position.set(s.at[0], s.at[1], s.at[2]); at.rotation.y = s.yaw; g.add(at); if (s.id.startsWith('today:')) { todayHolders[s.id] = at; dressToday(s.id); continue; } /* (456: the day's, dressed from its list) */ const v = new THREE.Group(); mesh(new THREE.BoxGeometry(0.14, 0.18, 0.1), mat(0xd8c3a0), 0, 0.09, 0, v); at.add(v); assets.attach(`good.${s.look || s.id}`, at, v);
      if (s.id.startsWith('bike_')) for (const w of [BIKE.front, BIKE.rear]) { const r = new THREE.Group(); r.position.set(...w); at.add(r); assets.attach('bike.wheel', r, new THREE.Group()); } } // (문제 기록 1104 C 「자전거가 땅을 파고」: the frame alone lay on its mudguards -- its two wheels under it, as big as one ridden)
    // the counter's keeper (the 잡화점's own look)
    const keepers = STORE.SECTORS.filter((s) => s.keeper).map((s) => {
      const k = makeCharacter({ shirt: 0xf3e6c8, hair: 0x3d2b1f, skin: 0xffdcbc });
      k.root.position.set(s.keeper[0], 0, s.keeper[1]); k.root.rotation.y = s.keeper[2] + Math.PI; g.add(k.root);
      if (!dressPost(k, 'mall1')) { assets.dress(['character.storekeeper'], k); dressUp(k, { gender: 'male' }, { shirt: 0xf3e6c8 }); } // (v1.10.215: the day's 물결·다온·두리)
      const w = STORE.world(s.keeper[0], s.keeper[1]); k.home = { x: w.x, z: w.z, yaw: worldYaw(k.root), id: s.place }; counterKeepers.push({ id: `store:${s.id}`, k, spot: () => STORE.world(s.interact[0], s.interact[1]) }); return k;
    });
    signboard('stand', '잡화·생활', g, 3.4, 0, -7.6, 0); // (간판: the floor's name by the door, assets 69 sign.stand)
    for (const [lx, lz] of [[-9, -4], [0, -4], [9, -4], [-9, 4], [0, 4], [9, 4]]) { const light = new THREE.PointLight(0xfff1d6, 14, 16, 1.2); light.position.set(lx, 3.6, lz); g.add(light); }
    liftAt(g, STORE.LIFT);
    const lid = roomLid(g, STORE.ROOM, 0xf6ecd4, STORE.ROOM.exit.lx);
    store = { group: g, keepers, lid }; npcs.push(...keepers);
    return store;
  }
  // v1.10.211: a piece of a floor at its room-local spot (its stand-in drawn until the model comes)
  const mallPut = (g) => (id, lx, y, lz, yaw, stand) => { const root = new THREE.Group(); root.position.set(lx, y, lz); root.rotation.y = yaw; g.add(root); const fallback = new THREE.Group(); root.add(fallback); stand?.(fallback); assets.attach(id, root, fallback); return root; };
  // V1/V2 시점 (docs/view-modes-20261029.md 순서 6, 사용자 「새 층을 만들 때 1인칭도 처음부터」): a floor's ceiling and its walls up to
  // it, and its front wall (with the way out where there is one) -- the rooms are made for the camera from above, open at the
  // top and low at the front; shown in the first only
  // (V2, docs/view-v2-interiors-20261108.md 2: `H` the room's height, `ceil` its ceiling's colour, `lamps` [x, z, w, d] flat lights
  // under it -- round when w === d -- in the light's colour only: no more real lights, the phones' sake)
  function roomLid(g, R, color, doorLx = null, { H = 4.4, ceil = 0xf1eadb, lamps = [], lamp = 0xfff3d6 } = {}) {
    const lid = new THREE.Group(); lid.visible = false; g.add(lid); const wallMat = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
    const plane = (w, h, x, y, z, rx, ry, m = wallMat) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.set(rx, ry, 0); lid.add(p); return p; };
    plane(R.w, R.d, 0, H, 0, Math.PI / 2, 0, new THREE.MeshBasicMaterial({ color: ceil, side: THREE.DoubleSide })); // (the ceiling: its own colour, not the sky's tint)
    if (lamps.length) { const lm = new THREE.MeshBasicMaterial({ color: lamp }); lm.name = 'glow'; for (const [x, z, w, d] of lamps) { const m = w === d ? new THREE.Mesh(new THREE.CircleGeometry(w / 2, 20), lm) : new THREE.Mesh(new THREE.PlaneGeometry(w, d), lm); m.position.set(x, H - 0.02, z); m.rotation.x = Math.PI / 2; lid.add(m); } }
    plane(R.w, H, 0, H / 2, R.d / 2 + 0.02, 0, Math.PI); plane(R.d, H, -R.w / 2 - 0.02, H / 2, 0, 0, Math.PI / 2); plane(R.d, H, R.w / 2 + 0.02, H / 2, 0, 0, -Math.PI / 2);
    plane(R.w, H, 0, H / 2, -R.d / 2 - 0.02, 0, 0); // (the front)
    if (doorLx != null) plane(1.8, 2.4, doorLx, 1.2, -R.d / 2 + 0.01, 0, 0, new THREE.MeshLambertMaterial({ color: 0x6b5340 })); // (the way out)
    return lid;
  }
  // v1.10.211 백화점 개편 A안: the 2nd floor, 옷·꾸미기 (IslandFashion; assets 60's room, assets 82's wear.*) -- the racks, the
  // case and the costume rail open their shops; the two 꾸미기 mirrors' chairs open hair, colour and face (a seat each)
  function buildFashion() {
    if (fashion) return fashion;
    const g = new THREE.Group(); g.position.set(FASH.ROOM.x, FASH.ROOM.y, FASH.ROOM.z); g.rotation.y = Math.PI; scene.add(g);
    mesh(new THREE.BoxGeometry(90, 0.2, 90), mat(0x2a2f3a), 0, -0.4, 0, g); // the dark around it
    const put = mallPut(g);
    put('petshop.floor3', 0, 0, 0, 0, (f) => { mesh(new THREE.BoxGeometry(FASH.ROOM.w, 0.2, FASH.ROOM.d), mat(0xf3e6e2), 0, -0.1, 0, f); mesh(new THREE.BoxGeometry(FASH.ROOM.w, 4, 0.3), mat(0xf4dcd4), 0, 2, FASH.ROOM.d / 2, f); });
    for (const p of FASH.PROPS) put(p.id, p.x, 0, p.at, p.yaw, (f) => mesh(new THREE.BoxGeometry(p.w, 1.4, p.d), mat(0xe2b8a8), 0, 0.7, p.z - p.at, f));
    const k = makeCharacter({ shirt: 0xe87a9e, hair: 0x6b4a2b, skin: 0xffdcbc }); const [kx, kz, ky] = FASH.COUNTER.keeper; k.root.position.set(kx, 0, kz); k.root.rotation.y = ky + Math.PI; g.add(k.root);
    k.home = { ...FASH.world(kx, kz), yaw: worldYaw(k.root), id: 'fashion:counter' }; counterKeepers.push({ id: 'fashion', k, spot: () => FASH.world(...FASH.COUNTER.customer) });
    if (!dressPost(k, 'mall2')) { assets.dress(['character.npc'], k); dressUp(k, { gender: 'female' }, { shirt: 0xe87a9e }); } // (v1.10.215: the day's 빛나·고은·가락)
    signboard('wall', '2층 옷·꾸미기', g, 0, 3.1, FASH.ROOM.d / 2 - 0.2, 0);
    for (const [lx, lz] of [[-9, -4], [0, -4], [9, -4], [-9, 4], [0, 4], [9, 4]]) { const light = new THREE.PointLight(0xfff1d6, 14, 16, 1.2); light.position.set(lx, 3.6, lz); g.add(light); }
    liftAt(g, FASH.LIFT);
    // 마네킹 B (assets 82 README): the game's body on each stage's two spots, all of it one mannequin colour (no hair, no face),
    // wearing the shop's clothes -- standing still in the first frame of its idle
    const mannequins = []; const OUTFITS = ['avatar_outfit_6', 'avatar_outfit_14', 'avatar_outfit_3', 'avatar_outfit_10']; /* (casual, dress, hanbok, explorer) */
    for (const [n, [lx, lz]] of [[-5.55, -8.9], [-4.45, -8.9], [4.45, -8.9], [5.55, -8.9]].entries()) {
      const m = makeCharacter({ shirt: 0xeee4d4, hair: 0xeee4d4, skin: 0xeee4d4 }); m.root.position.set(lx, 0.15, lz); m.root.rotation.y = 0; g.add(m.root); /* (facing into the room) */
      const plan = globalThis.IslandAssets?.wardrobeOf?.({ gender: n % 2 ? 'female' : 'male', outfit: OUTFITS[n], skinColor: '#eee4d4' });
      if (plan) assets.wear(m, { ...plan, parts: plan.parts.filter((id) => !/^wear\.(hair|face)/.test(id)) });
      mannequins.push(m);
    }
    const lid = roomLid(g, FASH.ROOM, 0xf4dcd4);
    fashion = { group: g, keeper: k, lid, mannequins }; npcs.push(k);
    return fashion;
  }
  doors['store:exit'] = { ...STORE.world(STORE.ROOM.exit.lx, STORE.ROOM.exit.lz), name: '나가기' };
  // 묶음 2 가구점 (IslandFurniture, assets 57): the 2nd floor, its own room far off like the 1st (turned half round the
  // same way) -- four zones on their rugs, a plinth for each of the day's pieces with its price, what hangs on the back
  // wall, the wide place for a wall tank, the always-on-sale ones by the counter; the lift on each floor between them
  const FURN = globalThis.IslandFurniture; let furniture = null; let furnitureState = null;
  function liftAt(g, L) { if (L.house) return; { const p = new THREE.Group(); p.position.set(L.lx + 1.91, 0, L.lz - 0.8); p.rotation.y = -Math.PI / 2; g.add(p); assets.attach('mall.lift_panel', p, new THREE.Group()); } /* (v1.10.211: the floors' buttons beside its door) */ const root = new THREE.Group(); root.position.set(L.lx, 0, L.lz); root.rotation.y = L.yaw; g.add(root); const v = new THREE.Group(); mesh(new THREE.BoxGeometry(2.1, 3.2, 1.9), mat(0xb8b2a6), 0, 1.6, -0.95, v); root.add(v); assets.attach('mall.elevator', root, v); }
  const PETS = globalThis.IslandPetShop; let petshop = null; let petshopState = null;
  // v1.10.211 백화점 개편 A안: four floors, each lift's hint the floor's own name
  for (const [n, R] of [[1, STORE], [2, FASH], [3, FURN], [4, PETS]]) doors[`lift:${n}`] = { ...R.world(...R.LIFT.stand), name: `승강기 · 지금 ${n}층 ${STORE.FLOORS[n]}` };
  // 묶음 2-2 펫샵 (IslandPetShop, assets 60): the 3rd floor, its fenced yard and what stands, the ten pets of the day
  // walking the rounds IslandPetShop works out (the server's too) -- one taken is gone from the yard
  function buildPetshop() {
    if (petshop) return petshop;
    const g = new THREE.Group(); g.position.set(PETS.ROOM.x, PETS.ROOM.y, PETS.ROOM.z); g.rotation.y = Math.PI; scene.add(g);
    const put = (id, lx, y, lz, yaw, stand, onSwap = null) => { const root = new THREE.Group(); root.position.set(lx, y, lz); root.rotation.y = yaw; g.add(root); const fallback = new THREE.Group(); root.add(fallback); stand?.(fallback); assets.attach(id, root, fallback, onSwap); return root; };
    // v1.10.211 백화점 개편 A안: up on the roof (assets 82 roof.*) -- its garden floor under the sky, the yard 14 x 10, the lift's house
    put('roof.floor', 0, 0, 0, 0, (f) => mesh(new THREE.BoxGeometry(PETS.ROOM.w, 0.2, PETS.ROOM.d), mat(0xcfe3c0), 0, -0.1, 0, f));
    // (문제 기록 1104 B 「펫 들어가는 문이 너무 낮아서」) the gate's paw board 0.9 m up, its posts with it -- over a head and a
    // hat as an indoor door; in the model's own frame (front -Z, the 2 m gap in the middle), once
    const penRoot = put('roof.pet_yard', PETS.PEN.lx, 0, PETS.PEN.lz, 0, (f) => mesh(new THREE.BoxGeometry(PETS.PEN.w, 0.03, PETS.PEN.d), mat(0x9fcf8a), 0, 0.015, 0, f), (entry) => { if (entry) queueMicrotask(raiseGate); }); /* (told at once when the model is already in: after the root is named) */
    function raiseGate() { penRoot.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(penRoot.matrixWorld).invert(); const v = new THREE.Vector3();
      penRoot.traverse((o) => { const pos = o.isMesh && o.geometry.attributes.position; if (!pos || o.geometry.userData.gateUp) return; o.geometry.userData.gateUp = true; const to = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); const back = to.clone().invert();
        for (let i = 0; i < pos.count; i += 1) { v.fromBufferAttribute(pos, i).applyMatrix4(to); if (Math.abs(v.x) > 1.35 || v.z > -PETS.PEN.d / 2 + 0.45 || v.y < 1.0) continue; v.y += 0.9; v.applyMatrix4(back); pos.setXYZ(i, v.x, v.y, v.z); }
        pos.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }); }
    for (const p of PETS.PROPS) { if (p.id === 'petshop.sign') signboard('stand', '옥상 펫샵', g, -8.6, 0, -2.6, -Math.PI / 2); else put(p.id, p.x, 0, p.z, p.yaw, p.w ? (f) => mesh(new THREE.BoxGeometry(p.w, 1, p.d), mat(0xd9c3a0), 0, 0.5, 0, f) : null); } // (간판: the floor's name on a wall board)
    // (사용자 제보 10/26 「점원이 뒤를 봄」: a keeper's data yaw is its back, as the 잡화점's sectors -- + half a turn faces the counter)
    const k = makeCharacter({ shirt: 0x5fa39a, hair: 0x6b4a2b, skin: 0xffdcbc }); const [kx, kz, ky] = PETS.COUNTER_KEEPER; k.root.position.set(kx, 0, kz); k.root.rotation.y = ky + Math.PI; g.add(k.root);
    k.home = { ...PETS.world(kx, kz), yaw: worldYaw(k.root), id: 'petshop:counter' }; counterKeepers.push({ id: 'petshop', k, spot: () => PETS.world(kx, kz - 2.3) }); // (v1.10.211: before the counter, its customer spot)
    if (!dressPost(k, 'roof')) { assets.dress(['character.npc'], k); dressUp(k, { gender: 'male' }, { shirt: 0x5fa39a }); } // (v1.10.215: the day's 꽃님·봄이·가람)
    liftAt(g, PETS.LIFT);
    petshop = { group: g, pets: new Map(), keeper: k }; npcs.push(k); /* (v1.10.191: a keeper to talk to -- the talk camera finds it among them, as the 잡화점's) */
    if (petshopState) setPetshop(petshopState);
    return petshop;
  }
  function setPetshop(state) {
    petshopState = state || null; if (!petshop) return;
    const want = new Map((state?.pets || []).filter((p) => !p.sold).map((p) => [p.slot, p]));
    for (const [slot, h] of petshop.pets) { const w = want.get(slot); if (!w || w.kind !== h.kind || w.coat !== h.coat || state.day !== h.day) { h.c.dispose(); petshop.pets.delete(slot); } }
    for (const [slot, p] of want) if (!petshop.pets.has(slot)) {
      const c = petHolder(p.kind, p.coat); c.root.visible = mySpace === 'petshop';
      // (v1.10.191) its name over it -- a special's own, 「강아지 (갈색)」 for the others; its price when by it (the hint)
      const tag = makeTag(p.name, null); const k = c.root.scale.x || 1; tag.scale.multiplyScalar(1.0 / k); tag.position.y = (c.tagY || 1.15) / k; c.root.add(tag);
      petshop.pets.set(slot, { c, kind: p.kind, coat: p.coat, day: state.day, tag });
    }
  }
  function stepFashion() { // (the mannequins: once its model is on, the idle's first frame -- then still)
    if (!fashion || mySpace !== 'fashion') return;
    for (const m of fashion.mannequins) if (m.anim && !m.posed) { m.anim.update(0.05, 0, { reduceIdle: true }); m.posed = true; }
  }
  function stepPetshop() { // each where its round has it now (the server's clock), walking or standing
    if (!petshop || mySpace !== 'petshop' || !petshopState) return; const ms = Date.now() + serverOffset; const now = performance.now(); const dt = Math.min(0.5, (now - (petshop.clock || now)) / 1000); petshop.clock = now;
    for (const [slot, h] of petshop.pets) { const q = PETS.petAt(petshopState.day, slot, ms); h.c.root.position.set(q.x, PETS.ROOM.y, q.z); h.c.root.rotation.y = q.yaw + (h.c.yawOffset || 0); h.c.play(q.moving ? 'Walk' : 'Idle'); h.c.step?.(dt); } // (v1.10.191 a special: a transformation small walks by its step)
    // (v1.10.191 총괄 검토: ten tags at once covered each other) only the nearest three within 3.5 m, fading in and out; none while talking
    const m = me.root.position; const lit = [...petshop.pets.values()].map((h) => [h, Math.hypot(h.c.root.position.x - m.x, h.c.root.position.z - m.z)]).filter(([, d]) => d < 3.5).sort((a, b) => a[1] - b[1]).slice(0, 3).map(([h]) => h);
    for (const h of petshop.pets.values()) { const mt = h.tag.material; mt.opacity += ((!talkView && lit.includes(h) ? 1 : 0) - mt.opacity) * Math.min(1, dt * 8); h.tag.visible = mt.opacity > 0.02; }
  }
  function buildFurniture() {
    if (furniture) return furniture;
    const g = new THREE.Group(); g.position.set(FURN.ROOM.x, FURN.ROOM.y, FURN.ROOM.z); g.rotation.y = Math.PI; scene.add(g);
    mesh(new THREE.BoxGeometry(90, 0.2, 90), mat(0x2a2f3a), 0, -0.4, 0, g); // the dark around it
    const put = (id, lx, y, lz, yaw, stand) => { const root = new THREE.Group(); root.position.set(lx, y, lz); root.rotation.y = yaw; g.add(root); const fallback = new THREE.Group(); root.add(fallback); stand?.(fallback); assets.attach(id, root, fallback); return root; };
    const shell = put('mall.floor2', 0, 0, 0, 0, (f) => { mesh(new THREE.BoxGeometry(30, 0.2, 20), mat(0xd9c3a0), 0, -0.1, 0, f); mesh(new THREE.BoxGeometry(30, 4, 0.3), mat(0xf2ede4), 0, 2, 10, f); });
    shell.scale.set(FURN.ROOM.w / 30, 1, FURN.ROOM.d / 20); /* (v1.10.319 111b: the floor's model is the 30 x 20 room -- stretched to 38 x 26, its height kept) */
    for (const sl of FURN.SLOTS) if (sl.kind === 'floor') put(`shop.rug_zone__${sl.zone}`, sl.lx, 0, sl.lz, 0, (f) => mesh(new THREE.BoxGeometry(4, 0.02, 4), mat(0xe6d6b8), 0, 0.01, 0, f)); // (v1.10.211: one under each plinth, assets 82 README)
    const plinths = {};
    for (const s of [...FURN.SLOTS, ...FURN.BASE_SLOTS, ...FURN.YARD_SLOTS, ...FURN.WEEK_SLOTS]) {
      if (s.plinth === false) { plinths[s.id] = { root: put('shop.price_stand', s.lx, 1.0, s.lz - 0.9, 0), top: 0 }; continue; }
      if (s.plat) { /* (v1.10.319 111b: a big yard piece at its own size, on a low platform 0.3 m round it -- the price at its front edge) */
        const [pw, pd] = s.plat; mesh(new THREE.BoxGeometry(pw, 0.1, pd), mat(0xcfc4b0), s.lx, 0.05, s.lz, g);
        plinths[s.id] = { root: put('shop.price_stand', s.lx, 0.1, s.lz - pd / 2 + 0.15, 0), top: 0.1 }; continue;
      }
      const small = Boolean(s.good); put(small ? 'shop.plinth_s' : 'shop.plinth_l', s.lx, 0, s.lz, 0, (f) => mesh(new THREE.BoxGeometry(small ? 1.2 : 2.4, 0.14, small ? 1.2 : 2.4), mat(0xcfc4b0), 0, 0.07, 0, f));
      plinths[s.id] = { root: put('shop.price_stand', s.lx, 0.14, s.lz - (small ? 0.5 : 1.1), 0), top: 0.14 };
    }
    put('mall.counter__f3', FURN.CHECKOUT.lx, 0, FURN.CHECKOUT.lz, FURN.CHECKOUT.yaw, (f) => mesh(new THREE.BoxGeometry(2.3, 1.0, 0.85), mat(0xb07a4f), 0, 0.5, 0, f)); // (v1.10.211: the floors' counters one family)
    const k = makeCharacter({ shirt: 0x8a6a48, hair: 0x3d2b1f, skin: 0xffdcbc }); const [kx, kz, ky] = FURN.CHECKOUT.keeper; k.root.position.set(kx, 0, kz); k.root.rotation.y = ky + Math.PI; g.add(k.root); // (its back the data yaw, as the pet shop's)
    k.home = { ...FURN.world(kx, kz), yaw: worldYaw(k.root), id: 'furniture:checkout' }; counterKeepers.push({ id: 'furniture', k, spot: () => FURN.world(FURN.CHECKOUT.lx, FURN.CHECKOUT.lz - 1) });
    if (!dressPost(k, 'mall3')) { assets.dress(['character.npc'], k); dressUp(k, { gender: 'female' }, { shirt: 0x8a6a48 }); } // (v1.10.215: the day's 바위·해송)
    liftAt(g, FURN.LIFT);
    signboard('wall', '3층 가구', g, 0, 3.1, FURN.ROOM.d / 2 - 0.2, 0); // (간판: the floor's name on a wall board)
    for (const [lz, yaw] of [[-1.8, 0], [1.8, Math.PI]]) signboard('plaque', '마당', g, -11.0, 0, lz, yaw); /* (v1.10.319: the corner both sides of the way from the lift) */
    signboard('plaque', '큰 마당 물건', g, 15.2, 0, -5.4, 0); signboard('plaque', '큰 마당 물건', g, -0.9, 0, -9.0, Math.PI); /* (111b: the right strip's, and the front band's read from the walk behind it) */
    signboard('plaque', '이번 주 신상', g, 9.0, 0, 0.6, 0); // (v1.10.227: the week's shelf, at its open front corner -- 총괄 검토: behind the clerk it was hidden) // (v1.10.225: the 「마당」 shelf either side of the way from the lift)
    for (const [lx, lz] of [[-12, -5], [0, -5], [12, -5], [-12, 5], [0, 5], [12, 5]]) { const light = new THREE.PointLight(0xfff1d6, 16, 20, 1.2); /* (v1.10.319: spread over 38 x 26, the same six) */ light.position.set(lx, 3.6, lz); g.add(light); }
    furniture = { group: g, plinths, shown: {}, put, keeper: k, lid: roomLid(g, FURN.ROOM, 0xf2ede4) };
    if (furnitureState) setFurniture(furnitureState);
    return furniture;
  }
  // the day's display from the server (app.js): each place its piece -- or, sold, the 「다시 들어와요」 box -- and its price
  function setFurniture(state) {
    furnitureState = state ? { ...state, items: Object.fromEntries([...(state.display || []), ...(state.base || []), ...(state.yard || []), ...(state.weekly || [])].map((d) => [d.slot, d])) } : null;
    if (!furniture || !furnitureState) return;
    for (const s of [...FURN.SLOTS, ...FURN.BASE_SLOTS, ...FURN.YARD_SLOTS, ...FURN.WEEK_SLOTS]) {
      const d = furnitureState.items[s.id]; const key = d ? `${d.id}:${d.sold ? 'sold' : 'on'}` : ''; const was = furniture.shown[s.id];
      if (was?.key === key) continue;
      if (was) { was.root.removeFromParent(); was.tag?.removeFromParent(); }
      if (!d) { delete furniture.shown[s.id]; continue; }
      const P = furniture.plinths[s.id]; const good = FURN.good(d.id);
      const root = d.sold ? furniture.put('shop.sold_sign', s.lx, P.top, s.lz, 0, (f) => mesh(new THREE.BoxGeometry(0.6, 0.5, 0.3), mat(0xcfb58a), 0, 0.25, 0, f))
        : furniture.put(good.model, s.lx, P.top, s.lz, s.yaw, (f) => mesh(new THREE.BoxGeometry(1, 0.8, 0.6), mat(0xc9a77c), 0, 0.4, 0, f));
      if (s.scale && !d.sold) root.scale.setScalar(s.scale); /* (318: the 텃밭 shown small) */
      const tag = boardText(d.sold ? '팔렸어요' : `${Number(d.price).toLocaleString('ko-KR')}P`, 0.44, 0.18, 0.55, -0.04, ['#fffaf0', '#4a3828']); P.root.add(tag); // (간판: a paper card on the price stand, read from the front)
      furniture.shown[s.id] = { key, root, tag };
    }
  }
  // 묶음 4 내 집 (IslandHome, assets 58): on 툇마루섬 each lot's house (its roof, the owner's name over the door) or the
  // empty lot's sign; inside, one room far off (put where the house's own is) -- its floor and wallpaper, the pieces where
  // the owner put them, the tanks' fish swimming and bubbling (the insect case's insect still), a frame's photo card, the
  // owner's pets that stay home roaming, the seats sat on; the 꾸미기 창 shows a piece where it would go (green or red)
  const HOME = globalThis.IslandHome; const homesShown = new Map(); let homePreview = null; let homeGain = null; let homeMean = null; /* (450 photos: the painted zones' brightness tried -- PlazaDebug homeGain) */ let homesLast = []; let decorZoom = null; let homeRoomV = null; let homeHere = null; let homeGhostV = null;
  const homeRoom = { ROOM: HOME.ROOM, clamp: (x, z) => (homeHere?.lot ? HOME.clamp(homeHere.lot, x, z, homeHere.home.pieces, homeHere.home.stage) : { x, z }) };
  const homesGroup = new THREE.Group(); scene.add(homesGroup);
  // 1.10.331 M2 집 장식 (assets 125, notes christmas-boost M2 「125 넣을 때 할 일」): with the winter decor each house its dressing --
  // the door wreath, the eave lights, the window candles -- over the house at its own transform, fetched only once the decor is
  // up. Its `glow` (bulbs, flames and the windows' light panes) lit at night in each vertex's own colour (red, green, gold),
  // the saturated bulbs brighter (dots far off); by day off, and the panes' warm beige turned toward a glass blue
  const houseDress = new Set(); const DRESS_GLOW = { value: 0 }; const dressMats = new WeakSet();
  function dressHouse(g) {
    if (!g.parent) { houseDress.delete(g); return; }
    g.visible = winterOn; if (!winterOn || g.userData.attached) return; g.userData.attached = true; const fb = new THREE.Group(); g.add(fb); assets.attach(g.userData.dress, g, fb);
  }
  function dressGlow() { /* (every 2 s: the materials of dressings come in later -- each patched once) */
    DRESS_GLOW.value = night ? 1 : 0;
    for (const g of houseDress) { if (!g.parent) { houseDress.delete(g); continue; } if (!g.visible) continue; g.traverse((o) => { for (const m of [].concat(o.material || [])) if (m?.name === 'glow' && !dressMats.has(m)) { dressMats.add(m); m.onBeforeCompile = (s) => { s.uniforms.dressGlow = DRESS_GLOW;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float dressGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n{ float sat = max(vColor.r, max(vColor.g, vColor.b)) - min(vColor.r, min(vColor.g, vColor.b)); float pane = 1.0 - smoothstep(0.15, 0.4, sat);\ntotalEmissiveRadiance = mix(vColor.rgb * 1.7, vec3(1.0, 0.77, 0.42) * 0.75, pane) * dressGlow;\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.69, 0.78) * dot(diffuseColor.rgb, vec3(0.3333)), 0.5 * pane * (1.0 - dressGlow)); }\n#endif'); };
        m.needsUpdate = true; } }); }
  }
  // 1.10.450 집 꾸미기 ①: my house in the colours I am trying (this screen only; null back to its own); the band's camera -- drawn back, facing the house
  function previewHome(lotId, look, shape = null, add = null, mat = null) { homePreview = lotId && look ? { lot: lotId, look: { ...look }, shape: shape ? { ...shape } : null, add: add ? { ...add } : null, mat } : null; setHomes(homesLast); }
  // 1.10.453 ③ (assets 165 HANDOFF §8): an add-on's parts at its place's spots -- chimneys on every chimney top (scaled to its width), the vane on the
  // ridge, a flower box under each front window, the canopy over the door, lamps by it, the eave piece (its stage's node) at the front eave's middle;
  // `hide` the body's own piece it takes the place of
  function addonParts(stage, S, add) {
    const A = S.addons; const out = []; const hide = [];
    for (const [slot, id] of Object.entries(add || {})) {
      const part = `home2.addon.${id}`;
      if (slot === 'roof' && id.startsWith('weathervane')) out.push({ id: part, at: A.ridge.at });
      else if (slot === 'roof') { A.roof.at.forEach((at, i) => { const k = Math.max(A.roof.w[i], 0.55) / 0.7; out.push({ id: part, at, scale: [k, 1, k] }); }); hide.push(A.roof.replaces); }
      else if (slot === 'sill') { A.sill.at.forEach((at, i) => out.push({ id: part, at, scale: [A.sill.w[i] / 1.2, 1, 1] })); hide.push(A.sill.replaces); }
      else if (slot === 'porch') { out.push({ id: part, at: A.porch.at, scale: [(S.door.w + 0.6) / 1.8, 1, 1] }); if (A.porch.replaces) hide.push(A.porch.replaces); }
      else if (slot === 'doorside') { A.doorside.at.forEach((at) => out.push({ id: part, at })); if (A.doorside.replaces) hide.push(A.doorside.replaces); }
      else if (slot === 'eave') { const keep = stage === 'manor2' ? 'manor' : stage; out.push({ id: part, at: A.eave.from.map((v, i) => (v + A.eave.to[i]) / 2), hide: ['hut', 'house', 'manor'].filter((n) => n !== keep) }); }
    }
    return { out, hide: hide.filter(Boolean) };
  }
  // 1.10.452 (assets 165 HANDOFF §3): a house's parts for the loader's attachHome -- the body and the chosen roof at its origin, the door in its
  // socket (one leaf or two, scaled to the opening), a window in each window socket; far off the body and roof's Low (their own plain door and windows)
  function homeSpec(stage, look, shape, add = null, mat = 'plaster') {
    const S = globalThis.HomeV2Data.STAGES[stage]; const d = S.door; const two = d.kind === 'double';
    const roof = `home2.roof.${stage}.${shape.roof}`; const body = `home2.body.${stage}`; const ad = addonParts(stage, S, add); /* (453) */
    return { ids: [body], near: 90, snow: roof, paint: HOME.EXT.paintOf(look, homeGain ?? HOME.EXT.GAIN), paintMean: homeMean ?? HOME.EXT.MEAN, wallMap: mat && mat !== 'plaster' ? `/assets/island/home-v2/wall_${mat}.webp` : null,
      high: [{ id: body, ...(ad.hide.length ? { hide: ad.hide } : {}) }, { id: roof }, ...ad.out, { id: `home2.door.${shape.door}`, at: d.at, yaw: d.yaw, scale: two ? [d.w / 1.64, d.h / 2.3, 1] : [d.w / 1.2, d.h / 2.1, 1], hide: [two ? 'single' : 'double'] }, ...S.windows.map((w) => ({ id: `home2.win.${shape.win}`, at: w.at, yaw: w.yaw, scale: [w.w, w.h, 1] }))],
      low: [{ id: body, low: true }, { id: roof, low: true }] };
  }
  /* 1.10.463 집 공사 연출 (결정 176 A, HOME.BUILD): a house being grown or re-walled / re-roofed is drawn in pieces -- the body under a
     height cut (its own material copy, a world plane), the roof settling, the door · windows · add-ons one by one -- each a holder of the
     loader's attachHome; one clock from the server's start and end, the pose set each frame into the same objects. The finished house is
     the usual one (the server's next stage / look), the old one stays meanwhile; the solids are the old house's and the scaffold's. */
  const builds = []; let buildPin = null; /* (PlazaDebug().buildPin(p): a photo's moment) */
  const BUILD_UP = new THREE.Vector3(0, -1, 0);
  function buildPart(root, spec, part, extra = {}) { const holder = new THREE.Group(); root.add(holder); assets.attachHome(holder, new THREE.Group(), { ids: spec.ids /* (the body id: the house see-through and its glass, as the finished house) */, near: spec.near, paint: spec.paint, paintMean: spec.paintMean, wallMap: spec.wallMap, high: [part], ...extra }, extra.onSwap || null); return holder; }
  function cutCopy(m, plane, list, tag) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = () => `${m.customProgramCacheKey?.() || ''}:${tag}`; c.clippingPlanes = [plane]; c.clipShadows = true; c.side = THREE.DoubleSide; list.push(c); return c; }
  /* (the old house while it grows: its chimneys and gable tops are its body's -- cut at its eaves once its roof is away) */
  function cutOldHouse(root) { const u = root.userData; u.oldCut ||= { plane: new THREE.Plane(BUILD_UP, 1e6), mats: [] }; const old = root.children.find((o) => o.isLOD); if (!old) return;
    old.traverse((o) => { if (!o.isMesh || o.userData.oldCut) return; o.userData.oldCut = true; o.material = [].concat(o.material).map((m) => cutCopy(m, u.oldCut.plane, u.oldCut.mats, 'oldCut')); if (o.material.length === 1) o.material = o.material[0]; }); }
  function startBuild(lot, root, plan, spec, old = null) {
    const y0 = root.position.y; const b = { lot: lot.id, root, plan, out: {}, p: 0, bodies: [], mats: [], roof: null, oldRoof: old, trims: [] };
    const clip = (holder, plane, box) => () => holder.traverse((o) => { if (!o.isMesh || o.userData.buildCut) return; o.userData.buildCut = true; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.min = Math.min(box.min, o.geometry.boundingBox.min.y); box.max = Math.max(box.max, o.geometry.boundingBox.max.y);
      o.material = [].concat(o.material).map((m) => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = () => `${m.customProgramCacheKey?.() || ''}:buildCut`; c.clippingPlanes = [plane]; c.clipShadows = true; c.side = THREE.DoubleSide; c.polygonOffset = true; c.polygonOffsetFactor = -1; c.polygonOffsetUnits = -1; b.mats.push(c); return c; }); if (o.material.length === 1) o.material = o.material[0]; });
    const [body, roof, ...trims] = spec.high;
    if (plan.kind === 'up' || plan.wall) { const plane = new THREE.Plane(BUILD_UP, 0); const box = { min: Infinity, max: -Infinity }; const rec = { plane, box, y0, holder: null }; rec.holder = buildPart(root, spec, body, { onSwap: () => clip(rec.holder, plane, box)() }); b.bodies.push(rec); }
    if (plan.kind === 'up' || plan.roof) b.roof = buildPart(root, spec, roof, { snow: roof.id });
    if (plan.kind === 'up') b.trims = trims.map((t) => buildPart(root, spec, t));
    builds.push(b); poseBuild(b, Date.now() + serverOffset); return b;
  }
  function poseBuild(b, now) {
    const p = buildPin ?? HOME.BUILD.clock(now, b.plan.from, b.plan.to); b.p = p; const o = HOME.BUILD.pose(p, { kind: b.plan.kind, wall: b.plan.wall, roof: b.plan.roof, trims: b.trims.length }, b.out);
    let cut = -Infinity; /* (the walls' cut, over the lot: to the eaves only -- the gables and chimneys come once the roof is seated) */
    for (const r of b.bodies) { r.holder.visible = o.body > 0; const lo = Number.isFinite(r.box.min) ? r.box.min : 0; const hi = Number.isFinite(r.box.max) ? r.box.max : 8; const top = Math.min(hi, b.plan.wallTop ?? hi); cut = lo + (top - lo) * o.body; r.plane.constant = o.body >= 1 && o.roof >= 1 ? r.y0 + hi + 10 : r.y0 + cut; }
    if (b.roof) { b.roof.visible = o.roof > 0; b.roof.position.y = o.roofDrop; }
    if (b.oldRoof) b.oldRoof.visible = b.plan.kind === 'up' ? o.body < 1 && cut < (b.plan.oldEave ?? Infinity) : o.roof <= 0;
    const oc = b.root.userData.oldCut; if (oc) oc.plane.constant = b.oldRoof && !b.oldRoof.visible && b.plan.kind === 'up' ? b.root.position.y + b.plan.oldEave : 1e6; /* (the old roof away once the new walls pass its eaves, or the new roof starts down -- the old body and door stay) */
    for (let k = 0; k < b.trims.length; k += 1) { const t = b.trims[k]; t.visible = o.trims[k] > 0; t.position.y = o.trimDrop[k]; }
  }
  function dropBuilds(root) { const oc = root.userData.oldCut; if (oc) { for (const m of oc.mats) m.dispose(); root.userData.oldCut = null; } for (let i = builds.length - 1; i >= 0; i -= 1) { if (builds[i].root !== root) continue; for (const m of builds[i].mats) m.dispose(); builds.splice(i, 1); } }
  function decorView(lotId) {
    const lot = lotId && HOME.lotById(lotId);
    if (!lot) { if (decorZoom != null) setZoom(decorZoom); decorZoom = null; return; }
    if (decorZoom == null) decorZoom = zoomDist; setZoom(Math.min(ZOOM_MAX, 16)); camYaw = Math.atan2(lot.x - me.root.position.x, lot.z - me.root.position.z) + Math.PI; yawGoal = camYaw; placeCamera(true);
  }
  function setHomes(lots) { // the server's lots (app.js: /api/home, again on SSE 'homes')
    homesLast = lots || homesLast; let yardsMoved = false;
    for (const l of lots || []) {
      const lot = HOME.lotById(l.id); if (!lot) continue;
      yardsMoved = noteYard(l) || yardsMoved; // (v1.10.225: its yard, whatever else changed)
      const decay = l.owner !== null ? globalThis.IslandFarm.decayOf(l.wear || 0) : null; /* (1.10.348 4b: 낡음 / 부서짐 over the house) */
      /* (1.10.450 집 꾸미기 ①: its colours -- mine as 미리 보기 shows them while the band is open -- and its painting, kept beside the key the specs read) */
      const look = HOME.EXT.lookOf({ roof: l.roof, ext: l.ext ? { wall: l.ext.wall, door: l.ext.door, trim: l.ext.trim } : null }); if (homePreview && homePreview.lot === l.id) Object.assign(look, homePreview.look);
      const work = l.ext?.work || null; const shape = { ...HOME.EXT.shapeOf({ ext: l.ext?.shape ? { shape: l.ext.shape } : null }), ...(homePreview && homePreview.lot === l.id ? homePreview.shape || {} : {}) }; /* (452: its roof · door · windows' shapes) */
      const pv = homePreview && homePreview.lot === l.id ? homePreview : null; const sn = l.owner !== null ? HOME.stageOf(l.stage).n : 2; /* (453 ③: its add-ons -- none from 부서짐 on, as the winter dress -- and its wall) */
      const add = decay === 'broken' || decay === 'seized' ? {} : { ...HOME.EXT.addOf({ ext: { add: l.ext?.add || {} } }, sn), ...(pv?.add || {}) }; for (const k of Object.keys(add)) if (!add[k]) delete add[k];
      const wallMat = pv?.mat ?? HOME.EXT.matOf({ ext: { mat: l.ext?.mat } }, sn);
      const ext = JSON.stringify([homeGain, homeMean, look, shape, add, wallMat, work ? [work.size, work.next] : null, l.box?.fill ?? null]);
      const key = `${l.owner}:${look.roof}:${l.mine}:${l.visit}:${l.stage}:${l.building}`; const lv = l.yardLevel || 1; const was = homesShown.get(l.id); if (was?.key === key && was.lv === lv && was.decay === decay && was.ext === ext) continue; // (v1.10.230: its fence's level too; 1.10.348: its overlay -- kept apart from the key the specs read)
      if (was) { dropBuilds(was.root); was.root.removeFromParent(); occlusion.remove(was.root); const k = buildingRoots.indexOf(was.root); if (k >= 0) buildingRoots.splice(k, 1);
        /* (461 Codex P2-9 · #605: each colour swatch built a new house -- the old one and its children let go of in the loader (records, LODs), then its own stand-ins freed) */
        const holders = []; was.root.traverse((o) => holders.push(o)); for (const o of holders) assets.detach(o); disposeOwn(was.root); }
      const root = new THREE.Group(); root.position.set(lot.x, heightAt(lot.x, lot.z), lot.z); root.rotation.y = lot.yaw; homesGroup.add(root); // (the model's front, -Z, toward the walk)
      const f = new THREE.Group(); root.add(f); const d = HOME.doorOf(lot, l.owner !== null ? HOME.stageOf(l.stage).n : 2); const who = l.owner || '이웃';
      if (l.owner !== null) {
        const st = HOME.stageOf(l.stage); const w = { 1: [4.4, 2.6, 3.8], 2: [6, 3.2, 5], 3: [9.4, 3.6, 6.6], 4: [9.4, 6.4, 6.6] }[st.n]; // (R8 4: the 2층 큰 집) // (묶음 4-2: the 오두막 first, then the 작은 집, the 큰 집)
        const big = work?.size === 'big' && work.from != null && (work.next?.shape?.roof || work.next?.mat) ? { kind: 'work', wall: Boolean(work.next.mat), roof: Boolean(work.next.shape?.roof), from: work.from, to: work.until } : null; /* (1.10.463) */
        const oldSpec = homeSpec(st.house, look, shape, add, wallMat); const oldRoofId = oldSpec.high[1].id; const EAVE = { 1: 2.6, 2: 3.2, 3: 3.6, 4: 6.4 }; /* (the walls' heights, as the stand-in boxes) */
        const growing = Boolean(l.building && l.build && st.n < HOME.TOP_STAGE); const apart = Boolean(big?.roof) || growing; let oldRoof = null;
        mesh(new THREE.BoxGeometry(w[0], w[1], w[2]), mat(0xe9dcc4), 0, w[1] / 2, 0, f); assets.attachHome(root, f, apart ? { ...oldSpec, snow: null, high: oldSpec.high.filter((p) => p.id !== oldRoofId), low: oldSpec.low.filter((p) => p.id !== oldRoofId) } : oldSpec, growing ? () => cutOldHouse(root) : null);
        dropBuilds(root); if (apart) oldRoof = buildPart(root, oldSpec, oldSpec.high[1], { snow: oldRoofId }); /* (1.10.463: the old roof apart while it is built over) */ root.userData.look = look; root.userData.shape = shape; root.userData.add = add; root.userData.mat = wallMat; /* (452: body + roof + door + windows, painted, one mesh -- assets 165) */
        const S2 = globalThis.HomeV2Data.STAGES[st.house]; const toWorld = ([x, z, r]) => { const c = Math.cos(lot.yaw); const s = Math.sin(lot.yaw); return { x: lot.x + x * c + z * s, z: lot.z - x * s + z * c, r }; };
        let workSolids = [];
        if (work) { /* (450 · 452 §8-1: a colour -- the paint kit; a door or windows -- the step platform by the side window; a roof -- the scaffold round the house, the way blocked but the door's front (31-3 B); the old look till then) */
          const z = HOME.EXT.ZONES.find((k) => work.next[k]);
          if (work.size === 'big') { const sc = new THREE.Group(); root.add(sc); const sf = new THREE.Group(); sc.add(sf); for (const [x, zz, sx, sz, h] of S2.standins) mesh(new THREE.BoxGeometry(sx, h, sz), mat(0x6f8f4f), x, h / 2, zz, sf); assets.attach(`home2.scaffold.${st.house}`, sc, sf); sc.userData.scaffold = true; workSolids = S2.scaffold; }
          else if (work.size === 'medium') { const [px, , pz, pyaw] = S2.platform; const pl = new THREE.Group(); pl.position.set(px, 0, pz); pl.rotation.y = pyaw; root.add(pl); const pf = new THREE.Group(); pl.add(pf); for (const [x, zz, sx, sz, h] of globalThis.HomeV2Data.PLATFORM.standins) mesh(new THREE.BoxGeometry(sx, h, sz), mat(0x9a7a52), x, h / 2, zz, pf); assets.attach('home2.step_platform', pl, pf); pl.userData.platform = true; const pc = Math.cos(pyaw); const ps = Math.sin(pyaw); workSolids = globalThis.HomeV2Data.PLATFORM.solids.map(([x, zz, r]) => [px + x * pc + zz * ps, pz - x * ps + zz * pc, r]); }
          if (z) { const k = HOME.EXT.KIT[st.n]; const kit = new THREE.Group(); kit.position.set(k[0], k[1], k[2]); root.add(kit); assets.attach('home.paint_kit', kit, new THREE.Group(), null, { paint: { paint: HOME.EXT.linear(HOME.EXT.colorOf(z, work.next[z]).hex) } }); kit.userData.paintKit = work.next; }
          const b = new THREE.Group(); b.position.set(-2.2, 0, -3.2); root.add(b); const bf = new THREE.Group(); b.add(bf); mesh(new THREE.BoxGeometry(2.4, 1.2, 0.1), mat(0xf2c94c), 0, 0.9, 0, bf); assets.attach('home.build_sign', b, bf); signboard('plaque', work.size === 'small' ? '칠하는 중' : '공사 중', b, 0, 0, 0.8, Math.PI);
        }
        setGridSolids(`work:${l.id}`, workSolids.map(toWorld)); /* (452 §8-5: the platform's or the scaffold's circles while it stands; none else) */
        if (big) startBuild(lot, root, { ...big, wallTop: EAVE[st.n] }, homeSpec(st.house, look, { ...shape, ...(work.next.shape || {}) }, add, work.next.mat || wallMat), big.roof ? oldRoof : null); /* (1.10.463: the new walls, then the new roof, under the scaffold) */
        if (l.building && l.build) { const n2 = Math.min(HOME.TOP_STAGE, st.n + 1); const st2 = HOME.stageOf(n2); const add2 = decay === 'broken' || decay === 'seized' ? {} : HOME.EXT.addOf({ ext: { add: l.ext?.add || {} } }, n2); for (const k of Object.keys(add2)) if (!add2[k]) delete add2[k];
          if (st2.house !== st.house) startBuild(lot, root, { kind: 'up', from: l.build.from, to: l.build.to, wallTop: EAVE[n2], oldEave: EAVE[st.n] }, homeSpec(st2.house, look, shape, add2, HOME.EXT.matOf({ ext: { mat: l.ext?.mat } }, n2)), oldRoof); } /* (1.10.463 넓히기: the next stage rises round the old house) */
        { /* (452 §6-3: the materials crate by the door, for everyone -- half or full as its box fills) */
          const cr = new THREE.Group(); cr.position.set(S2.crate[0], 0, S2.crate[2]); root.add(cr); const cf = new THREE.Group(); cr.add(cf); mesh(new THREE.BoxGeometry(0.9, 0.5, 0.62), mat(0x9a6b45), 0, 0.25, 0, cf);
          const fill = l.box?.fill ?? 0; assets.attach('home2.crate', cr, cf, (entry) => { if (!entry) return; const half = cr.getObjectByName('fill_half'); const full = cr.getObjectByName('fill_full'); if (half) half.visible = fill > 0 && fill < 0.999; if (full) full.visible = fill >= 0.999; });
          cr.userData.crate = fill;
        }
        if (decay !== 'broken' && decay !== 'seized') { const dress = new THREE.Group(); dress.userData.dress = `xmas.house_dress.${st.house}`; root.add(dress); houseDress.add(dress); dressHouse(dress); } /* (1.10.331 M2; 1.10.348: off from 부서짐 -- 139's boards over the wreath and candles) */
        if (decay) { // (1.10.348 4b, assets 139: the stage's overlay at the house's transform -- its leaning fence (and 압류's rope) block; the stand-in boxes cover those circles)
          const solids = globalThis.IslandFarm.decaySolids(st.house, decay); const fb = new THREE.Group(); for (const [x, z, r] of solids) mesh(new THREE.BoxGeometry(r * 2, 1, r * 2), mat(0x8a6a48), x, 0.5, z, fb);
          const dg = new THREE.Group(); root.add(dg); dg.add(fb); assets.attach(shape.roof === 'tile' && decay !== 'worn' ? [`decay.${decay}.${st.house}.tile`, `decay.${decay}.${st.house}`] : `decay.${decay}.${st.house}`, dg, fb, /* (452: a tiled roof's boards 7 cm higher -- 167) */ (entry) => { dg.userData.loaded = Boolean(entry); }); dg.userData.decay = decay;
          const c = Math.cos(lot.yaw); const s = Math.sin(lot.yaw); setGridSolids(`decay:${l.id}`, solids.map(([x, z, r]) => ({ x: lot.x + x * c + z * s, z: lot.z - x * s + z * c, r })));
        } else setGridSolids(`decay:${l.id}`, []);
        if (l.building) { const b = new THREE.Group(); b.position.set(-2.2, 0, -3.2); root.add(b); const bf = new THREE.Group(); b.add(bf); mesh(new THREE.BoxGeometry(2.4, 1.2, 0.1), mat(0xf2c94c), 0, 0.9, 0, bf); assets.attach('home.build_sign', b, bf); signboard('plaque', '공사 중 · 내일 완성', b, 0, 0, 0.8, Math.PI); } // (that day only: 「집 넓히기」)
        // (문제 기록 2회차 5: the plate stood 2.6 m out whatever the house -- inside the 큰 집's front wall, the name cut; now
        // 0.6 m before each stage's front, and a long name shortened with …)
        const plate = new THREE.Group(); plate.position.set(1.1, 0, -(w[2] / 2 + 0.6)); root.add(plate); assets.attach('home.nameplate', plate, new THREE.Group());
        const name = [...who].length > 8 ? `${[...who].slice(0, 7).join('')}…` : who;
        // (문제 기록 3회차 16 「게임 밖 글자처럼 보이게 하지 말고」: the name lettered on the nameplate's board -- its inset
        // panel, 0.5 x 0.22 m at 1 m, face at z -0.097 (assets 58) -- read only from the front, as the statues' plaques)
        plate.add(boardText(l.mine ? '내 집' : `${name}의 집`, 0.5, 0.22, 1.0, -0.099)); plate.userData.plate = l.mine ? '내 집' : `${name}의 집`;
        doors[`home:${l.id}`] = { x: d.x, z: d.z, mine: l.mine, mapName: '내 집', name: l.mine ? '내 집 들어가기' : l.visit === 'none' ? `${who}의 집 · 손님을 받지 않아요` : `${who}의 집 구경하기`, plain: !l.mine && l.visit === 'none' };
      } else {
        setGridSolids(`decay:${l.id}`, []); setGridSolids(`work:${l.id}`, []); /* (1.10.348: a house gone, its overlay's solids too; 452: its work's) */
        assets.attach('home.lot_sign', root, f); signboard('plaque', '빈 집터', root, 0, 0, 1.0, Math.PI);
        doors[`home:${l.id}`] = { x: d.x, z: d.z, name: '빈 집터 · 관공서 민원 창구에서 신청해요', plain: true };
      }
      // (v1.10.230 울타리 마을: by the gate, the owner's name on a post -- the gate 10 m before the house; the widest fence's corners
      // staked while the yard is smaller, 「넓히면 여기까지」; the gate's two posts a little stouter)
      { const [, , gz] = YARD.fenceOf(1); const name = [...who].length > 8 ? `${[...who].slice(0, 7).join('')}…` : who; signboard('plaque', l.owner !== null ? (l.mine ? '내 집' : [...name].length > 3 ? `${name}의\n집` : `${name}의 집`) : '빈 집터', root, YARD.GATE / 2 + 0.9, 0, gz - 0.4, 0, { scale: 1.5, colors: ['#fffaf0', '#3b2410'], glow: 0.45 }); // (v1.10.231 총괄: a light board, dark-brown bold words, read from about 5 m -- half again as big, a long name on two lines)
        for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.2, 1.2, 0.2), mat(0x8a6a48), sx * (YARD.GATE / 2 + 0.1), 0.6, gz, root);
        const lv = l.owner !== null ? l.yardLevel || 1 : 1; if (lv < YARD.LEVELS) { const [x0, x1, , z1] = YARD.fenceOf(YARD.LEVELS); for (const [sx, sz] of [[x0, gz], [x1, gz], [x0, z1], [x1, z1]]) mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 6), mat(0xc9a77a), sx, 0.3, sz, root); } }
      homesShown.set(l.id, { key, ext, lv, decay, root, owned: l.owner !== null, stage: l.owner !== null ? HOME.stageOf(l.stage).n : null }); if (l.owner !== null) buildingRoots.push(root); // (faded when it stands between the camera and me, like the other buildings)
    }
    if (yardsMoved) drawYards();
    drawFarm(lots); /* (318: the beds' crops, the box, the yard weeds, 허름함) */
  }
  // v1.10.225 마당 꾸미기 (IslandYard, assets 70 yard-v1): each lot's yard, for everyone -- one batch a shape over all the
  // lots (instanced, Low far off; a stone lantern's and garden light's `glow` lit at night), what they block put into the
  // walking grid, a bench's two seats; while I decorate mine, the piece where it would go (green or red) and the camera
  // over the yard
  const YARD = globalThis.IslandYard; const yardGroup = new THREE.Group(); scene.add(yardGroup);
  const yardsShown = new Map(); let yardCells = []; const yardStandIns = new Map(); let yardGhostV = null; let yardHere = null;
  function noteYard(l) {
    const lot = YARD.lotById(l.id); const items = l.owner !== null ? l.yard || [] : []; const stage = l.owner !== null ? HOME.stageOf(l.stage).n : 1; const level = l.yardLevel || 1;
    const roof = HOME.EXT.has('roof', l.roof) ? l.roof : 'red'; /* (1.10.386 마당 창고: its roof the house's colour; 450: any of the eight) */
    const key = JSON.stringify([items, stage, level, roof]); if (yardsShown.get(l.id)?.key === key) return false;
    yardsShown.set(l.id, { key, lot, stage, level, items, roof });
    setGridSolids(`yard:${l.id}`, [...items.flatMap((p) => YARD.solidsOf(lot, p)), ...YARD.fenceSolids(lot, level)]); // (v1.10.230: its fence -- in only by the gate)
    for (let i = SEATS.length - 1; i >= 0; i -= 1) if (String(SEATS[i].id).startsWith(`yard:${l.id}:`)) SEATS.splice(i, 1);
    SEATS.push(...items.flatMap((p) => YARD.seatsOf(lot, p)));
    return true;
  }
  const yardMatrix = (lot, p) => { const w = YARD.world(lot, p.x, p.z); return new THREE.Matrix4().compose(new THREE.Vector3(w.x, heightAt(w.x, w.z), w.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), lot.yaw + (p.rot * Math.PI) / 2), new THREE.Vector3(1, 1, 1)); };
  function yardStandIn(shape) { // (a plain block the piece's size, until its model is in -- or if it never comes)
    if (!yardStandIns.has(shape)) { const [w, d] = YARD.ITEMS[shape].foot; const g = new THREE.BoxGeometry(w * 0.9, 0.5, d * 0.9); g.translate(0, 0.25, 0); yardStandIns.set(shape, [g, mat(0xb08a5a)]); }
    return yardStandIns.get(shape);
  }
  function drawYards() { // (all the batches again: a yard changes seldom, a few dozen pieces a lot)
    for (const cells of yardCells) { assets.unbatch(cells); for (const c of cells) { yardGroup.remove(c.procedural[0]); c.procedural[0].dispose(); } }
    yardCells = []; const by = new Map();
    // (v1.10.230 울타리 마을: each lot's own fence at its level, the same pieces as a yard's wooden fence, stretched to fit)
    for (const y of yardsShown.values()) for (const p of YARD.fencePieces(y.level)) { if (!by.has('fence_wood')) by.set('fence_wood', new Map()); const per = by.get('fence_wood'); if (!per.has(y.lot.id)) per.set(y.lot.id, []); per.get(y.lot.id).push(yardMatrix(y.lot, p).multiply(new THREE.Matrix4().makeScale(p.len, 1, 1))); }
    drawYardTrophies();
    for (const y of yardsShown.values()) for (const p of y.items) { const shape = YARD.shapeOf(p.id); if (!shape || YARD.ITEMS[shape].trophy || YARD.ITEMS[shape].store) continue; if (!by.has(shape)) by.set(shape, new Map()); const per = by.get(shape); if (!per.has(y.lot.id)) per.set(y.lot.id, []); per.get(y.lot.id).push(yardMatrix(y.lot, p)); }
    drawStorehouses();
    for (const [shape, per] of by) {
      const [geo, m] = yardStandIn(shape);
      /* (314 렉 줄이기 ㄱ, 검토 render-scale-and-house-lag 4절: the lots' fences cast no shadow -- 41만~65만 triangles off the shadow pass on 집 거리 (10.5 → 9.7 ms); the yard's other pieces keep theirs) */
      const shadow = shape !== 'fence_wood';
      const cells = [...per].map(([id, matrices]) => { const lot = YARD.lotById(id); const im = new THREE.InstancedMesh(geo, m, matrices.length); matrices.forEach((x, i) => im.setMatrixAt(i, x)); im.castShadow = shadow; yardGroup.add(im); return { x: lot.x, z: lot.z, parent: yardGroup, procedural: [im], matrices, colors: null, shadow }; });
      assets.batch(`yard.${shape}`, cells); yardCells.push(cells);
    }
  }
  // 1.10.386 마당 창고 (assets 160): each lot's own, a model of its own (not batched) -- its roof the house's colour (yard.storehouse_N.<roof>,
  // the `roof` material painted) and its winter snow, as the houses'
  const storeHolds = new Map();
  function drawStorehouses() {
    const want = new Map();
    for (const y of yardsShown.values()) { const p = y.items.find(YARD.isStore); const shape = p && YARD.shapeOf(p.id); if (shape) want.set(y.lot.id, { y, p, shape, key: `${p.id}|${p.x}|${p.z}|${p.rot}|${y.roof}` }); }
    for (const [id, s] of storeHolds) if (want.get(id)?.key !== s.key) { s.h.removeFromParent(); assets.detach(s.h); disposeOwn(s.f); storeHolds.delete(id); }
    for (const [id, w] of want) {
      if (storeHolds.has(id)) continue;
      const h = new THREE.Group(); yardMatrix(w.y.lot, w.p).decompose(h.position, h.quaternion, h.scale); yardGroup.add(h);
      const f = new THREE.Group(); const [geo, m] = yardStandIn(w.shape); const box = new THREE.Mesh(geo.clone(), m); box.scale.y = 4; f.add(box); h.add(f);
      assets.attach(`yard.${w.shape}.${w.y.roof}`, h, f); storeHolds.set(id, { key: w.key, h, f });
    }
  }
  // v1.10.318 마당 농사 F1 + 집 손보기 (IslandFarm, assets 115): on each lot's beds what grows in each cell (its stage by the server
  // clock -- the shared mound and sprout, then the crop's own), the 「손보기 상자」 by each house's door, the yard's weeds, a house
  // 허름함 weathered (its colours dulled); for me, SPACE at my beds' cells and my box, and at anyone's yard weed
  const FARM = globalThis.IslandFarm; const farmGroup = new THREE.Group(); scene.add(farmGroup);
  let farmLots = []; const farmShown = new Map(); let farmCheckAt = 0;
  const farmModel = (cell, stage) => (stage <= 1 ? `farm.crop.${Math.max(0, stage)}` : `farm.crop.${cell.crop}.${stage}`);
  function cellPlace(lot, p, i, out = 0) { const s = FARM.SLOTS[i]; const sz = s.z + Math.sign(s.z) * out; const a = (p.rot * Math.PI) / 2; const lx = p.x + s.x * Math.cos(a) + sz * Math.sin(a); const lz = p.z - s.x * Math.sin(a) + sz * Math.cos(a); const w = YARD.world(lot, lx, lz); return { x: w.x, y: heightAt(w.x, w.z) + s.y, z: w.z }; } /* (`out`: that far past its row's edge -- where one stands to reach it: the near row from the front, the far row from behind) */
  function cellWord(cell, now) {
    if (!cell) return '빈 칸 · 씨앗 심기'; const c = FARM.CROPS[cell.crop]; const st = FARM.stageOf(cell, now);
    if (st >= 3) return `${c.name} · 거두기`; const left = Math.max(0, FARM.ripeAt(cell) - now);
    return `${c.name} · ${FARM.leftWord(left)} 뒤 다 자라요${cell.fed ? '' : ' · 퇴비 주기'}`;
  }
  function weather(root, on) { // (허름함: each mesh its own material once, its colour pulled toward a dull grey-brown; back as it was)
    root.traverse((o) => { if (!o.isMesh || o.userData.farmSkip) return; if (on && !o.userData.shabbyOf) { o.userData.shabbyOf = o.material; o.material = [].concat(o.material).map((m) => { const c = m.clone(); c.color?.lerp(new THREE.Color(0x8b8070), 0.38); c.roughness = Math.min(1, (c.roughness ?? 0.8) + 0.15); return c; }); if (!Array.isArray(o.userData.shabbyOf)) o.material = o.material[0]; } else if (!on && o.userData.shabbyOf) { for (const m of [].concat(o.material)) m.dispose(); o.material = o.userData.shabbyOf; delete o.userData.shabbyOf; } });
  }
  function drawFarm(lots = farmLots, force = false) {
    farmLots = lots || []; const now = viewNow();
    for (const k of Object.keys(doors)) if (/^(bed|yardweed):|^upkeep:box$|^storehouse:door$/.test(k)) delete doors[k];
    for (const l of farmLots) {
      const lot = YARD.lotById(l.id); if (!lot) continue; const owned = l.owner !== null; const stage = owned ? HOME.stageOf(l.stage).n : 1;
      const beds = owned ? (l.yard || []).filter((p) => YARD.shapeOf(p.id) === 'farm_bed') : [];
      const looks = beds.map((p) => (l.farm?.[p.uid] || []).map((c) => (c ? farmModel(c, FARM.stageOf(c, now)) : '')));
      const key = JSON.stringify([owned, stage, beds.map((p) => [p.uid, p.x, p.z, p.rot]), looks, l.weeds || []]);
      const was = farmShown.get(l.id);
      if (force || was?.key !== key) {
        if (was) { was.root.removeFromParent(); for (const [h, f] of was.held) { assets.detach(h); disposeOwn(f); } } /* (Codex 311-320 #8: each holder let go of -- out of the loader's records and LODs -- and its stand-in's geometry) */
        const root = new THREE.Group(); farmGroup.add(root); const held = [];
        const hold = (id, h, f) => { held.push([h, f]); assets.attach(id, h, f); };
        beds.forEach((p, b) => looks[b].forEach((id, i) => { if (!id) return; const at = cellPlace(lot, p, i); const h = new THREE.Group(); h.position.set(at.x, at.y, at.z); h.rotation.y = lot.yaw + (p.rot * Math.PI) / 2; root.add(h); const f = new THREE.Group(); mesh(new THREE.SphereGeometry(0.16, 8, 6), mat(id.endsWith('.0') ? 0x6b4f3a : 0x6aa84f), 0, 0.04, 0, f).scale.y = 0.5; h.add(f); hold(id, h, f); }));
        if (owned) { const bx = HOME.upkeepBoxOf(lot, stage); const h = new THREE.Group(); h.position.set(bx.x, heightAt(bx.x, bx.z), bx.z); h.rotation.y = bx.yaw; root.add(h); const f = new THREE.Group(); mesh(new THREE.BoxGeometry(0.7, 0.45, 0.45), mat(0x9a6b45), 0, 0.22, 0, f); h.add(f); hold('village.toolbox', h, f); }
        for (const w of l.weeds || []) { const at = YARD.world(lot, w.lx, w.lz); const h = new THREE.Group(); h.position.set(at.x, heightAt(at.x, at.z), at.z); h.rotation.y = (w.lx * 7 + w.lz * 13) % TAU; root.add(h); const f = new THREE.Group(); mesh(new THREE.ConeGeometry(0.12, 0.35, 5), mat(0x5f9e4f), 0, 0.17, 0, f); h.add(f); hold('weed.tuft', h, f); }
        farmShown.set(l.id, { key, root, held });
      }
      const house = homesShown.get(l.id)?.root; if (house) weather(house, Boolean(owned && l.shabby));
      for (const w of l.weeds || []) { const at = YARD.world(lot, w.lx, w.lz); doors[`yardweed:${l.id}:${w.id}`] = { x: at.x, z: at.z, name: '잡초 뽑기' }; }
      if (!l.mine) continue;
      beds.forEach((p, b) => FARM.SLOTS.forEach((s, i) => { const at = cellPlace(lot, p, i, 0.85); doors[`bed:${p.uid}:${i}`] = { x: at.x, z: at.z, name: `텃밭 · ${cellWord((l.farm?.[p.uid] || [])[i] || null, now)}` }; }));
      const bx = HOME.upkeepBoxOf(lot, stage); doors['upkeep:box'] = { x: bx.x, z: bx.z, name: l.wear >= 1 ? `손보기 상자 · 집이 「${FARM.WEAR[l.wear]}」이에요` : l.shabby ? '손보기 상자 · 집이 허름해졌어요' : '손보기 상자' };
      const dc = HOME.decorOf(lot, stage); doors['home:decor'] = { x: dc.x, z: dc.z, name: l.ext?.work ? `집 꾸미기 · 칠하는 중 ${Math.max(1, Math.ceil(l.ext.work.left / 60000))}분` : '집 꾸미기' }; /* (1.10.450 집 꾸미기 ①: left of the door) */
      /* (1.10.386 마당 창고: at its door, mine only -- its things in and out) */
      const store = (l.yard || []).find(YARD.isStore); const sd = store && YARD.storeDoor(lot, store); if (sd) doors['storehouse:door'] = { x: sd.x, z: sd.z, name: '마당 창고 열기' };
    }
  }
  // 1.10.348 4b 바퀴벌레 (assets 145; notes gather-must-ideas 104A~107A, 125B): a worn house's bugs -- 허름함 3, 낡음 8, 부서짐 15
  // (FARM.BUGS) in its yard while I am within 30 m, and as many in its room while I am inside (the owner's and a visitor's alike).
  // They crawl (the tripod gait: 145's leg / antenna turns), stop, turn; within 1.6 m they scatter with a rustle and hide a while,
  // then come back elsewhere; now and then one runs at me. The room's floor its stains and trails (145's decals). 「벌레 흐리게」
  // (☰, gc.bugsDim): the same bugs as black dots. Not caught, never in the way (no solids)
  const BUG_NEAR = 30; const BUG_CRAWL = 0.25; const BUG_RUN = 1.3; const BUG_DEG = Math.PI / 180;
  let bugsDim = false; try { bugsDim = localStorage.getItem('gc.bugsDim') === 'on'; } catch {}
  const bugGroup = new THREE.Group(); scene.add(bugGroup); const bugSets = new Map(); let bugCheckAt = 0; let bugDashAt = performance.now() + 20000; let bugSoundAt = 0; let bugAudio = null;
  const bugDecals = {}; const bugDecal = (file) => (bugDecals[file] ||= (() => { const t = new THREE.TextureLoader().load(`/assets/island/house-bugs-v1/decals/${file}.webp`); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.9 }); })());
  function bugRustle() { /* (a short dry rustle: filtered noise, quiet) */
    if (performance.now() < bugSoundAt) return; bugSoundAt = performance.now() + 2500;
    try { bugAudio ||= new (window.AudioContext || window.webkitAudioContext)(); const a = bugAudio; const len = Math.floor(a.sampleRate * 0.35); const buf = a.createBuffer(1, len, a.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.35 ? 1 : 0.2) * (1 - i / len);
      const src = a.createBufferSource(); src.buffer = buf; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 0.8; const g = a.createGain(); g.gain.value = 0.05; src.connect(f); f.connect(g); g.connect(a.destination); src.start(); } catch {}
  }
  function bugPlaces() { // what should crawl now: { key, n, spot(), inside(x, z), y(x, z), room }
    const out = new Map(); const p = me.root.position;
    if (homeHere) { const l = farmLots.find((x) => x.id === homeHere.home.lot); const n = FARM.BUGS[Math.min(5, l?.wear || 0)] || 0;
      if (n) { const { lot } = homeHere; const stage = homeHere.home.stage; out.set(`room:${lot.id}:${homeHere.floor}`, { n, room: true, lot, spot: () => homeSpot(), inside: (x, z) => HOME.inRoom(lot, x, z, -0.35, stage), y: () => HOME.ROOM.y }); }
      return out; }
    for (const l of farmLots) {
      if (l.owner === null || !(l.wear >= 1)) continue; const lot = YARD.lotById(l.id); if (!lot || Math.hypot(lot.x - p.x, lot.z - p.z) > BUG_NEAR + 8) continue;
      // (about the house: 3 m round its walls, inside the fence -- not in the house's box)
      const st = HOME.stageOf(l.stage).n; const hw = { 1: [4.4, 3.8], 2: [6, 5], 3: [9.4, 6.6], 4: [9.4, 6.6] }[st]; const [fx0, fx1, fz0, fz1] = YARD.fenceOf(l.yardLevel || 1);
      const x0 = Math.max(fx0 + 0.3, -hw[0] / 2 - 3); const x1 = Math.min(fx1 - 0.3, hw[0] / 2 + 3); const z0 = Math.max(fz0 + 0.3, -hw[1] / 2 - 3); const z1 = Math.min(fz1 - 0.3, hw[1] / 2 + 3);
      const ok = (lx, lz) => lx > x0 && lx < x1 && lz > z0 && lz < z1 && !(Math.abs(lx) < hw[0] / 2 + 0.25 && Math.abs(lz) < hw[1] / 2 + 0.25);
      out.set(`yard:${l.id}`, { n: FARM.BUGS[Math.min(5, l.wear)], lot,
        spot: () => { for (let k = 0; k < 30; k += 1) { const lx = x0 + Math.random() * (x1 - x0); const lz = z0 + Math.random() * (z1 - z0); if (ok(lx, lz)) return YARD.world(lot, lx, lz); } return YARD.world(lot, 0, -(hw[1] / 2) - 1); },
        inside: (x, z) => { const q = YARD.local(lot, x, z); return ok(q.lx, q.lz); }, y: (x, z) => heightAt(x, z) });
    }
    return out;
  }
  function bugDrop(set) { for (const b of set.bugs) { assets.detach?.(b.h); b.h.removeFromParent(); } for (const d of set.decals || []) { d.geometry.dispose(); d.removeFromParent(); } }
  function bugMake(set) {
    const id = bugsDim ? 'bug.cockroach_dot' : 'bug.cockroach';
    set.bugs = Array.from({ length: set.n }, () => { const h = new THREE.Group(); bugGroup.add(h); const fb = new THREE.Group(); const m = mesh(new THREE.SphereGeometry(0.05, 6, 4), mat(0x3a1f14), 0, 0.02, 0, fb); m.scale.set(0.75, 0.35, 1.6); h.add(fb); assets.attach(id, h, fb);
      const s = set.spot(); return { h, x: s.x, z: s.z, yaw: Math.random() * TAU, mode: 'stop', t: Math.random() * 2, phase: Math.random(), ant: Math.random() * TAU, nodes: [], nodesAt: 0 }; });
    if (set.room) { const files = [['trail_floor_a', 0.8], ['stain_floor', 0.5], ['trail_floor_b', 0.8], ['stain_floor', 0.5]]; set.decals = files.slice(0, set.n >= 15 ? 4 : set.n >= 8 ? 2 : 1).map(([f, size]) => { const s = set.spot(); const d = new THREE.Mesh(new THREE.PlaneGeometry(size, size), bugDecal(f)); d.rotation.set(-Math.PI / 2, 0, Math.random() * TAU); d.position.set(s.x, HOME.ROOM.y + 0.004, s.z); d.renderOrder = 1; bugGroup.add(d); return d; }); }
  }
  function stepBugs(dt) {
    const now = performance.now();
    if (now > bugCheckAt) { bugCheckAt = now + 1000; const want = bugPlaces();
      for (const [k, s] of bugSets) { const w = want.get(k); if (!w || w.n !== s.n || s.dim !== bugsDim) { bugDrop(s); bugSets.delete(k); } }
      for (const [k, w] of want) if (!bugSets.has(k)) { const s = { ...w, key: k, dim: bugsDim }; bugMake(s); bugSets.set(k, s); } }
    if (!bugSets.size) return; const p = me.root.position; const step = Math.min(dt, 0.1);
    let dash = null; if (now > bugDashAt) { bugDashAt = now + 25000 + Math.random() * 25000; const all = [...bugSets.values()].flatMap((s) => s.bugs).filter((b) => b.mode !== 'hide' && Math.hypot(b.x - p.x, b.z - p.z) < 8); dash = all[Math.floor(Math.random() * all.length)] || null; }
    for (const s of bugSets.values()) for (const b of s.bugs) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (b === dash) { b.mode = 'dash'; b.t = 1.4; }
      if (b.mode === 'hide') { b.t -= step; if (b.t > 0) continue; let q = s.spot(); for (let k = 0; k < 6 && Math.hypot(q.x - p.x, q.z - p.z) < 3; k += 1) q = s.spot(); Object.assign(b, { x: q.x, z: q.z, mode: 'stop', t: 0.5 + Math.random() * 2 }); b.h.visible = true; }
      else if ((b.mode !== 'run' && b.mode !== 'dash' && d < 1.6) || (b.mode === 'dash' && d < 0.8)) { b.mode = 'run'; b.t = 1 + Math.random() * 0.6; b.yaw = Math.atan2(b.x - p.x, b.z - p.z) + (Math.random() - 0.5); bugRustle(); }
      let v = 0;
      if (b.mode === 'crawl') { v = BUG_CRAWL; b.yaw += (Math.random() - 0.5) * 3 * step; b.t -= step; if (b.t <= 0) { b.mode = 'stop'; b.t = 0.4 + Math.random() * 2.2; } }
      else if (b.mode === 'stop') { b.t -= step; if (b.t <= 0) { b.mode = 'crawl'; b.t = 1 + Math.random() * 3; b.yaw += (Math.random() - 0.5) * 2.4; } }
      else if (b.mode === 'dash') { v = 0.9; b.yaw = Math.atan2(p.x - b.x, p.z - b.z); b.t -= step; if (b.t <= 0) { b.mode = 'stop'; b.t = 1 + Math.random(); } }
      else if (b.mode === 'run') { v = BUG_RUN; b.t -= step; if (b.t <= 0) { b.mode = 'hide'; b.t = 6 + Math.random() * 8; b.h.visible = false; continue; } }
      if (v) { const nx = b.x + Math.sin(b.yaw) * v * step; const nz = b.z + Math.cos(b.yaw) * v * step; if (s.inside(nx, nz)) { b.x = nx; b.z = nz; } else b.yaw += Math.PI * (0.5 + Math.random() * 0.5); }
      b.h.position.set(b.x, s.y(b.x, b.z) + 0.002, b.z); b.h.rotation.y = b.yaw;
      if (now > b.nodesAt) { b.nodesAt = now + 1000; b.nodes = []; b.h.traverse((o) => { const m = /^(leg|antenna)_([LR])([123])?/.exec(o.name || ''); if (m) { o.rotation.order = m[1] === 'leg' ? 'YZX' : 'YXZ'; b.nodes.push({ o, leg: m[1] === 'leg', left: m[2] === 'L', b: m[3] && ((m[2] === 'R') === (m[3] !== '2')) }); } }); }
      if (!b.nodes.length) continue; b.phase += step * Math.min(14, v / 0.062); b.ant += step * TAU * 2.5;
      for (const n of b.nodes) {
        if (n.leg) { const th = TAU * (b.phase + (n.b ? 0.5 : 0)); const swing = v ? 18 * Math.sin(th) : 0; const lift = v ? 5 * Math.max(0, Math.cos(th)) : 0; n.o.rotation.set(0, swing * (n.left ? -1 : 1) * BUG_DEG, lift * (n.left ? 1 : -1) * BUG_DEG); }
        else { const run = b.mode === 'run'; const yaw = run ? 22 : 6 + 9 * Math.sin(b.ant + (n.left ? 0 : 1.7)); const pitch = run ? 16 : 4 + 6 * Math.sin(b.ant * 0.7 + (n.left ? 0.9 : 0)); n.o.rotation.set(-pitch * BUG_DEG, yaw * (n.left ? 1 : -1) * BUG_DEG, 0); }
      }
    }
  }
  const setBugsDim = (on) => { bugsDim = Boolean(on); bugCheckAt = 0; };
  // 1.10.323 Q1 채석장 (public/plaza/island-quarry.js, assets 129·130): on the ridge the rocks -- full or mined, as the server keeps
  // them --, the sign written 「채석장」 on its FACE, the ore pile; each rock's mining spots (its stage's: a mined rock's are further
  // in) are doors -- SPACE mines there (app.js): I stand where the pickaxe's tip lands on it and swing till the server's time is up
  const QY = globalThis.IslandQuarry; const quarryGroup = new THREE.Group(); scene.add(quarryGroup); const quarryRocks = new Map(); let quarryState = new Map();
  const quarryStandIn = (box, color) => { const f = new THREE.Group(); mesh(new THREE.BoxGeometry(box[0], box[1], box[2]), mat(color), 0, box[3], 0, f); return f; }; /* (the stand-in covers the rock's circle: dalmaru-walk) */
  // (1.10.342: a prop's stand-in -- its solids.json boxes, which cover its circles)
  const shapeStandIn = (model, color) => { const f = new THREE.Group(); for (const [x, y, z, w, h, d] of QY.SHAPES[model]?.b || []) mesh(new THREE.BoxGeometry(w, h, d), mat(color), x, y, z, f); return f; };
  let quarryWallPlaque = null; /* (1.10.350) */ let quarryWall = null; /* (1.10.351: the 화강암 벽 as a mined rock -- { r: WALL, stage, h: its model's holder }) */
  function setQuarry(rocks) {
    if (!QY) return; if (Array.isArray(rocks)) quarryState = new Map(rocks.map((x) => [x.id, x]));
    for (const q of quarryRocks.values()) {
      const st = quarryState.get(q.r.id)?.stage === 'mined' ? 'mined' : 'full';
      if (q.stage !== st) {
        if (q.h) { q.h.removeFromParent(); assets.detach(q.h); if (q.v) assets.detach(q.v); if (q.s) assets.detach(q.s); disposeOwn(q.f); }
        q.h = new THREE.Group(); q.h.position.set(q.r.x, heightAt(q.r.x, q.r.z), q.r.z); q.h.rotation.y = q.r.yaw; quarryGroup.add(q.h);
        q.f = quarryStandIn(QY.SOLIDS[q.r.kind].box, 0xb7ad9e); q.h.add(q.f); assets.attach(`quarry.rock_${q.r.kind}${st === 'mined' ? '_mined' : ''}`, q.h, q.f); q.stage = st;
        q.v = new THREE.Group(); q.h.add(q.v); const none = new THREE.Group(); q.v.add(none); assets.attach(`quarry.vein.${q.r.ore || 'granite'}.${q.r.kind}${st === 'mined' ? '_mined' : ''}`, q.v, none); /* (1.10.342 assets 140: its main ore's vein over it, the same transform) */
        q.s = new THREE.Group(); q.h.add(q.s); assets.attach(`quarry.skirt_${q.r.kind}`, q.s, new THREE.Group()); /* (1.10.423 164 ⑤: its spill of stone dust round its foot, full or mined; flat -- no round) */
      }
      for (let i = 0; i < QY.spotCount(q.r); i += 1) { const s = QY.standOf(q.r, st, i); doors[`quarry:${q.r.id}:${i}`] = { x: s.x, z: s.z, tool: 'pickaxe', name: st === 'mined' ? '다 캔 바위 · 다시 차는 중' : `바위 캐기 · ${QUARRY_ORE_NAMES[q.r.ore] || '광석'}` }; }
    }
    // 1.10.350 화강암 벽 (사용자 182): its spots along the face (granite only, never empty) and its plaque on the face above them
    if (QY.WALL) {
      for (let i = 0; i < QY.spotCount(QY.WALL); i += 1) { const s = QY.standOf(QY.WALL, 'full', i); doors[`quarry:wall:${i}`] = { x: s.x, z: s.z, tool: 'pickaxe', name: '화강암 벽 캐기 · 화강암만 나와요' }; }
      if (!quarryWallPlaque) { const p = QY.WALL.plaque; quarryWallPlaque = new THREE.Group(); quarryWallPlaque.position.set(p.x, heightAt(p.x, p.z), p.z); quarryGroup.add(quarryWallPlaque); signboard('plaque', '화강암 채석 벽', quarryWallPlaque, 0, p.y, 0, p.yaw, { scale: 1.2, colors: ['#efe9dc', '#3b3127'] }); }
    }
  }
  const QUARRY_ORE_NAMES = { granite: '화강암', clay: '점토', coal: '석탄', iron: '철광석', copper: '구리 광석', silver: '은 광석', crystal: '수정', gold: '금 광석', sandstone: '사암', tin: '주석 광석', jade: '옥', obsidian: '흑요석' }; /* (366 광석 개편 2) */
  // 1.10.342 the developed look (assets 141/143, IslandQuarry.PROPS): one holder each for the big ones -- the cart on the rail (its own
  // `rail` hidden, tilted as the rail runs), the cranes' boom and wheel turning slowly; the small ones repeated (instanced: propBatch);
  // the rail laid piece after piece, each tilted from its start's ground to its end's (assets 143: the ballast down to -0.15 hides the
  // bumps between)
  const QUARRY_BATCHED = new Set((QY?.BATCHED || []).filter((m) => !m.startsWith('rail_'))); /* (the rail's apart: tilted) */
  const quarryTurning = { booms: [], wheels: [] }; let quarryRails = [];
  function quarryRailAt(x, z) { // (the rail's height and tilt under a place: the nearest straight piece)
    let best = null; for (const p of quarryRails) { if (!p.len) continue; const t = Math.max(0, Math.min(p.len, (x - p.x) * p.dx + (z - p.z) * p.dz)); const d = Math.hypot(p.x + p.dx * t - x, p.z + p.dz * t - z); if (!best || d < best.d) best = { d, y: p.y + Math.tan(p.pitch) * t, pitch: p.pitch }; }
    return best;
  }
  function quarryModelIn(holder, model, entry) {
    if (!entry) return; const found = (name) => { const out = []; holder.traverse((o) => { if (o.name === name) out.push(o); }); return out; };
    if (model === 'ore_cart') for (const o of found('rail')) o.visible = false; /* (assets 141: on 143's rail its own goes) */
    if (model === 'crane_big') quarryTurning.booms.push(...found('boom').map((o) => ({ o, y0: o.rotation.y })));
    if (model === 'crane_small') quarryTurning.wheels.push(...found('wheel'));
  }
  function stepQuarry(dt) { // (the big crane's boom swings slowly to and fro over the waterfall, the pulley's wheel turns)
    if (!quarryTurning.booms.length && !quarryTurning.wheels.length) return; const s = clock * 0.07;
    for (const b of quarryTurning.booms) if (b.o.parent) b.o.rotation.y = b.y0 + Math.sin(s) * 0.5;
    for (const w of quarryTurning.wheels) if (w.parent) w.rotation.x += dt * 0.4;
  }
  if (QY) {
    const put = (x, z, yaw, id, box, color) => { const h = new THREE.Group(); h.position.set(x, heightAt(x, z), z); h.rotation.y = yaw; quarryGroup.add(h); h.add(quarryStandIn(box, color)); assets.attach(id, h, h.children[0]); return h; };
    const sign = put(QY.SIGN.x, QY.SIGN.z, QY.SIGN.yaw, 'quarry.sign', QY.SOLIDS.sign.box, 0x9a6b45);
    { const c = document.createElement('canvas'); c.width = 512; c.height = 184; const g = c.getContext('2d'); g.fillStyle = '#efe2c4'; g.fillRect(0, 0, 512, 184); g.fillStyle = '#4a3222'; g.font = 'bold 112px Pretendard, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('채석장', 256, 100);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; textures.push(tex);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.28), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, ...SIGN_PUSH })); face.position.set(0, 0.92, -0.048); face.rotation.y = Math.PI; sign.add(face); } /* (assets 129 FACE: (0, 0.92), 0.78 x 0.28, its front z -0.046 -- the board 2 mm before it) */
    put(QY.PILE.x, QY.PILE.z, QY.PILE.yaw, 'quarry.ore_pile_tint', QY.SOLIDS.pile.box, 0xc27a3e); /* (1.10.342: assets 140's pile, its lumps in copper) */
    for (const r of QY.ROCKS) quarryRocks.set(r.id, { r, stage: null, h: null, f: null, v: null });
    setQuarry(null);
    quarryRails = QY.RAIL.map((p) => { const dx = -Math.sin(p.yaw); const dz = -Math.cos(p.yaw); const len = p.model === 'rail_end' ? 0 : 2; const y = heightAt(p.x, p.z); const y1 = len ? heightAt(p.x + dx * len, p.z + dz * len) : y; return { ...p, dx, dz, len, y, pitch: len ? Math.atan2(y1 - y, len) : 0 }; });
    const railLook = (model) => { const f = new THREE.Group(); if (model === 'rail_end') mesh(new THREE.BoxGeometry(1.6, 0.8, 0.7), mat(0x7a5a3a), 0, 0.4, -1.3, f); else { mesh(new THREE.BoxGeometry(1.5, 0.1, 2), mat(0x8d857a), 0, 0.05, -1, f); for (const x of [-0.45, 0.45]) mesh(new THREE.BoxGeometry(0.07, 0.08, 2), mat(0x5d5f63), x, 0.16, -1, f); } return f; };
    for (const model of ['rail_straight_2', 'rail_end']) propBatch(`quarry.${model}`, quarryRails.filter((p) => p.model === model).map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch })), railLook(model), true);
    for (const model of QUARRY_BATCHED) propBatch(`quarry.${model}`, QY.PROPS.filter((p) => p.model === model).map((p) => ({ x: p.x, y: heightAt(p.x, p.z), z: p.z, yaw: p.yaw })), shapeStandIn(model, model === 'work_lamp' ? 0x5d5f63 : 0x9a8c7a), true);
    for (const p of QY.PROPS) {
      if (QUARRY_BATCHED.has(p.model)) continue;
      let y = heightAt(p.x, p.z); let pitch = 0;
      if (p.model === 'view_deck') y -= QY.deckLift(p.x, p.z) ?? 0; /* (its foot: the boards' height is the terrain's heightAt over it) */
      if (p.model === 'ore_cart') { const r = quarryRailAt(p.x, p.z); if (r && r.d < 1.5) { y = r.y; pitch = r.pitch; } } /* (141 layout: a cart turned as the rail piece under it -- its -Z the rail's way on) */
      const h = new THREE.Group(); h.position.set(p.x, y, p.z); h.rotation.set(pitch, p.yaw, 0, 'YXZ'); quarryGroup.add(h);
      if (p.model === 'rock_wall_a_granite' && QY.WALL) quarryWall = { r: QY.WALL, stage: 'full', h };
      const f = p.model === 'view_deck' ? (() => { const g = shapeStandIn('view_deck', 0x8a6a48); mesh(new THREE.BoxGeometry(4, 0.1, 3), mat(0x9a7a55), 0, 0.4, 0, g); return g; })() : shapeStandIn(p.model, /^(rock_wall|bench_face)/.test(p.model) ? 0xb7ad9e : 0x8a6a48);
      h.add(f); assets.attach(`quarry.${p.model}`, h, f, (entry) => quarryModelIn(h, p.model, entry));
    }
  }
  // mining: stood at the spot facing the rock, the pickaxe turned to its swing (assets 130 PICK_SWING) and PickaxeSwing looped till
  // the server's time is up, then PickaxeEnd (the carry angle back half way through) -- done(true) to finish, done(false) if stopped
  // 1.10.342 the crack-light game (98B, review-plan §1-8; IslandQuarry.planOf/judge): five cracks drawn on the rock's face toward me (a
  // ray finds its surface), the server's plan lights one a swing for the ore's moment; a click or tap near it (a phone's ring wider)
  // is kept as { crack, ms after its light came on } -- the server judges them again at finish; the camera comes in beside me onto
  // the rock while it runs, the mouse let go to point
  let mineGame = null; let crackTexture = null;
  const MINE_RING = pilotPhone ? 72 : 44; /* (css px round a crack a press counts in) */
  function crackTex() {
    if (crackTexture) return crackTexture; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.strokeStyle = '#ffffff'; g.lineCap = 'round'; g.lineJoin = 'round';
    const line = (w, pts) => { g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    line(9, [[20, 70], [44, 58], [60, 72], [82, 50], [108, 60]]); line(6, [[60, 72], [66, 96], [58, 114]]); line(5, [[82, 50], [78, 26], [90, 12]]); line(4, [[44, 58], [36, 36]]);
    crackTexture = new THREE.CanvasTexture(c); crackTexture.colorSpace = THREE.SRGBColorSpace; textures.push(crackTexture); return crackTexture;
  }
  const CRACK_DIM = new THREE.Color(0x2c2620); const CRACK_LIT = new THREE.Color(0xffd65a);
  function startMineGame(q, spec) {
    const face = spec.stand.yaw; const ahead = { x: Math.sin(face), z: Math.cos(face) }; const right = { x: -Math.cos(face), z: Math.sin(face) };
    const S = QY.standOf(q.r, q.stage, spec.spot)?.S || { x: q.r.x, z: q.r.z }; const base = heightAt(q.r.x, q.r.z); const tall = q.r.kind === 'wall' ? QY.SHAPES.rock_wall_a_granite.b[0][4] : QY.SOLIDS[q.r.kind].box[1];
    const ray = new THREE.Raycaster(); q.h.updateMatrixWorld(true); const cracks = [];
    for (const [dx, share] of QY.CRACKS) {
      const px = S.x + right.x * dx; const pz = S.z + right.z * dx; const py = base + share * tall;
      ray.set(new THREE.Vector3(px - ahead.x * 1.6, py, pz - ahead.z * 1.6), new THREE.Vector3(ahead.x, 0, ahead.z)); ray.far = 3.4;
      const hit = ray.intersectObject(q.h, true).find((h) => h.object.visible !== false); const at = hit ? hit.point : new THREE.Vector3(px, py, pz);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ map: crackTex(), color: CRACK_DIM.clone(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(at.x - ahead.x * 0.015, at.y, at.z - ahead.z * 0.015); m.rotation.y = face + Math.PI; m.renderOrder = 2; scene.add(m); cracks.push(m);
    }
    const hint = document.createElement('div'); hint.className = 'mineHint'; hint.style.cssText = 'position:absolute;left:50%;top:12%;transform:translateX(-50%);padding:6px 14px;border-radius:999px;background:rgba(20,18,14,.72);color:#fff3c4;font-weight:800;font-size:15px;pointer-events:none;z-index:5;white-space:nowrap'; host.append(hint);
    const cam = { want: new THREE.Vector3(spec.stand.x - ahead.x * 0.9 + right.x * 2.6, base + 2.1, spec.stand.z - ahead.z * 0.9 + right.z * 2.6), look: new THREE.Vector3(S.x + right.x * 0.2, base + tall * 0.45, S.z + right.z * 0.2) }; /* (from my right side, a little behind and over: me at the left, the rock's face and its cracks clear) */
    // (1.10.355 다듬기: the ring closing in on the crack to light -- its smallest, round the crack, at the light's middle (the bonus);
    // three pips over the rock, ● hit ✕ missed ○ to come; a phone's big 「캐기」 presses the crack that is lit; the other prompts away)
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.185, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide })); ring.rotation.y = face + Math.PI; ring.renderOrder = 4; ring.visible = false; scene.add(ring);
    const pips = document.createElement('div'); pips.className = 'minePips'; pips.setAttribute('aria-hidden', 'true'); host.append(pips);
    const top = new THREE.Vector3(S.x, base + tall + 0.35, S.z);
    let pad = null; if (pilotPhone) { pad = document.createElement('button'); pad.type = 'button'; pad.className = 'mineDig'; pad.textContent = '⛏ 캐기'; pad.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const gg = mineGame; if (!gg) return; const ms = pressMs(e, gg); const kk = Math.floor(ms / QY.ROUND_MS); if (kk >= 0 && kk < gg.plan.length) minePress(kk, gg.plan[kk].spot, ms); }); host.append(pad); }
    document.body.classList.add('islandMining');
    mineGame = { q, plan: spec.plan, cracks, taps: spec.plan.map(() => null), t0: performance.now(), hint, cam, hits: 0, onTap: typeof spec.onTap === 'function' ? spec.onTap : null, ring, pips, top, pad, early: null };
    if (locked()) { lockGameExit = true; document.exitPointerLock?.(); }
    try { spec.onShown?.(); } catch { /* (383 총괄 #534: the server told the game shows now -- its presses' lateness from here) */ }
    stepMineGame(0);
  }
  const CRACK_WAIT = new THREE.Color(0xf4efe6); /* (the crack to come: a white glow before its light) */
  function stepMineGame(ms) {
    const g = mineGame; if (!g) return; const k = Math.min(g.plan.length - 1, Math.floor(ms / QY.ROUND_MS)); const r = g.plan[k]; const local = ms - k * QY.ROUND_MS;
    const on = local >= r.at && local <= r.at + r.light; const b = on ? 1 - Math.abs(local - r.at - r.light / 2) / (r.light / 2) : 0; const done = Boolean(g.taps[k]);
    g.cracks.forEach((m, i) => { const mine = i === r.spot && !done; const lit = on && mine; m.material.color.copy(CRACK_DIM).lerp(lit ? CRACK_LIT : CRACK_WAIT, lit ? 0.55 + 0.45 * b : mine && local < r.at ? 0.35 : 0); m.scale.setScalar(lit ? 1.2 + 0.4 * b : 1); });
    { const c = g.cracks[r.spot]; const u = (local - (r.at - 350)) / (r.light / 2 + 350); /* (from 0.35 s before the light to its middle: 1 at the middle) */
      g.ring.visible = Boolean(c) && !done && u >= 0 && local <= r.at + r.light + QY.GRACE_MS;
      if (g.ring.visible) { g.ring.position.copy(c.position); g.ring.scale.setScalar(u < 1 ? 1 + (1 - u) * 2.6 : 1); g.ring.material.color.copy(on ? CRACK_LIT : CRACK_WAIT); g.ring.material.opacity = u < 1 ? 0.35 + 0.6 * u : Math.max(0, 0.95 - (u - 1) * 1.6); } }
    g.pips.innerHTML = g.plan.map((_, i) => { const t = g.taps[i]; const h = t && t.hit; return `<span class="${h ? 'hit' : t ? 'miss' : i === k ? 'now' : ''}">${h ? '●' : t ? '✕' : '○'}</span>`; }).join('');
    { const p = toClient(g.top); const hr = host.getBoundingClientRect(); if (g.hintBottom == null) { const h = g.hint.getBoundingClientRect(); g.hintBottom = h.bottom - hr.top; } g.pips.style.left = `${p.x - hr.left}px`; g.pips.style.top = `${Math.max(p.y - hr.top, g.hintBottom + 40)}px`; } /* (over the rock, never under the hint at the top) */
    g.hint.textContent = `빛나는 금을 ${pilotPhone ? '눌러요' : '클릭해요'} · 고리가 딱 겹칠 때 완벽! · 두 번 맞히면 광석`;
  }
  // a press on crack `spot` in swing k at ms after the start: kept and sent (the server times it), judged here only for the show
  function minePress(k, spot, ms) {
    const g = mineGame; if (!g || g.taps[k]) return; const r = g.plan[k]; const after = Math.round(ms - k * QY.ROUND_MS - r.at);
    g.taps[k] = { spot, ms: after }; g.onTap?.(k, { spot, ms: after }); /* (1.10.351: sent now -- the server times it) */
    const hit = spot === r.spot && after >= 0 && after <= r.light + QY.GRACE_MS; const perfect = hit && Math.abs(after - r.light / 2) <= QY.BONUS_MS; g.taps[k].hit = hit;
    const at = g.cracks[spot].position; const p = toClient(at); const F = globalThis.IslandFeel;
    if (hit) { g.hits += 1; feelBurst('chips', at, perfect ? 1.4 : 1); feelBurst('sparks', at, perfect ? 1.5 : 1); F?.word(perfect ? '완벽!' : '쨍!', p.x, p.y, perfect ? 'perfect' : 'hit'); F?.sound(perfect ? 'perfect' : 'clink'); F?.shake(renderer.domElement, perfect); F?.vibrate(perfect ? 45 : 25); }
    else { feelBurst('dust', at); F?.word('툭', p.x, p.y, 'miss'); F?.sound('thud'); }
    stepMineGame(ms);
    if (g.hits >= QY.HITS_NEEDED && !g.early) g.early = setTimeout(() => { if (mineGame === g && gather?.kind === 'mine') endGather(true); }, 420); /* (두 번 맞히면 바로 결과 -- the server ends it on its own two timed hits) */
  }
  /* (384 총괄 #534 채석장 폰: a press timed when it happened (the event's own time), not when a slow frame let it be handled -- a phone at a few
     frames a second lost hits it made in time) */
  const pressMs = (event, g) => { const now = performance.now(); const at = event?.timeStamp; return (Number.isFinite(at) && at > 0 && at <= now ? at : now) - g.t0; };
  function onMineDown(event) {
    const g = mineGame; if (!g) return; event.stopImmediatePropagation(); event.preventDefault();
    const ms = pressMs(event, g); const k = Math.floor(ms / QY.ROUND_MS); if (k < 0 || k >= g.plan.length || g.taps[k]) return;
    const rect = renderer.domElement.getBoundingClientRect(); let best = -1; let bestD = MINE_RING;
    g.cracks.forEach((m, i) => { const v = m.position.clone().project(camera); const d = Math.hypot(rect.left + ((v.x + 1) / 2) * rect.width - event.clientX, rect.top + ((1 - v.y) / 2) * rect.height - event.clientY); if (d < bestD) { bestD = d; best = i; } });
    if (best < 0) return; /* (not near a crack: nothing kept -- press again) */
    minePress(k, best, ms);
  }
  renderer.domElement.addEventListener('pointerdown', onMineDown, true);
  function endMineGame() { const g = mineGame; if (!g) return; mineGame = null; clearTimeout(g.early); for (const m of g.cracks) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } g.ring.removeFromParent(); g.ring.geometry.dispose(); g.ring.material.dispose(); g.hint.remove(); g.pips.remove(); g.pad?.remove(); document.body.classList.remove('islandMining'); lastMine = { q: g.q, at: g.top.clone() }; }
  // (1.10.355) the server's answer shown: the ore off the rock into the bag, a rare one's column of light; rubble a puff
  let lastMine = null; const RARE_ORES = new Set(['silver', 'crystal', 'gold', 'jade', 'obsidian']); const GEM_LIGHT = { moonstone: 0xcfe2ff, ruby: 0xff4a64, sapphire: 0x4f7dff, emerald: 0x37d37f }; /* (366: a gem's own colour) */
  function mineResult(r) {
    const m = lastMine; if (!m || !r) return; const F = globalThis.IslandFeel; const p = toClient(m.at);
    if (r.ore) { const ore = String(r.itemId || '').replace(/^ore_/, ''); F?.flyToBag(r.icon || '🪨', p.x, p.y + 30); if (r.gem && GEM_LIGHT[r.gem]) { feelPillar(m.at.clone().setY(m.at.y - 1.6), GEM_LIGHT[r.gem]); F?.sound('sparkle'); } else if (RARE_ORES.has(ore)) { feelPillar(m.at.clone().setY(m.at.y - 1.6), ore === 'gold' ? 0xffd75e : ore === 'crystal' ? 0xbfe8ff : ore === 'jade' ? 0x6fd59a : ore === 'obsidian' ? 0x8a6bd0 : 0xe8eef2); F?.sound('sparkle'); } }
    else feelBurst('dust', m.at, 1.4);
  }
  function mineRock(spec, done) {
    if (!spec?.stand) return false;
    const q = QY && (spec.rock === 'wall' ? quarryWall : quarryRocks.get(spec.rock)); /* (Codex 341-350 #6: the 화강암 벽 too -- its game ran nowhere) */ const plan = Array.isArray(spec.plan) && spec.plan.length ? spec.plan : null;
    const ok = startGather({ kind: 'mine', ms: spec.ms, anim: null, clock: true, onStep: plan ? (t) => stepMineGame(t * 1000) : null, onDone: (fin) => { const taps = mineGame?.taps || null; endMineGame(); me.anim?.release?.(); me.anim?.play('pickaxeEnd'); setTimeout(() => { if (!gather) showTool(); }, 500); done(fin, taps); } });
    if (!ok) return false;
    me.root.position.set(spec.stand.x, heightAt(spec.stand.x, spec.stand.z), spec.stand.z); correction = null; me.root.rotation.y = spec.stand.yaw; me.targetYaw = spec.stand.yaw;
    assets.letGo(me, 'pickaxe'); assets.hold(me, 'quarry.pickaxe', 0, { ...TOOL_HOLD.pickaxe[1], rot: PICK_SWING }); me.anim?.loop?.('pickaxeSwing');
    if (plan && q?.h) startMineGame(q, { ...spec, plan }); return true;
  }
  // v1.10.251 기록의 탑 트로피 (assets 98): its model's trophy_metal a gold, silver or bronze of its own, trophy_plate its words
  // (「칭호 · 이름 · 2026년 11월 2주」), its symbol's glow lit at night -- one root each (a yard holds a few)
  let yardTrophyRoots = []; const yardTrophyGlows = []; const METAL_HEX = { gold: 0xe8b53a, silver: 0xc0c8cf, bronze: 0xb9845a };
  function plateMaterial(words) {
    const c = document.createElement('canvas'); c.width = 384; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#f3ead2'; x.fillRect(0, 0, 384, 128);
    const [title, ...rest] = String(words || '').split(' · '); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#3d2f20';
    x.font = '900 38px system-ui, sans-serif'; x.fillText(title || '', 192, 44, 360); x.font = '800 24px system-ui, sans-serif'; x.fillText(rest.join(' · '), 192, 96, 360);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 });
  }
  function drawYardTrophies() {
    for (const r of yardTrophyRoots) { r.removeFromParent(); r.traverse((o) => { if (o.material?.map?.isCanvasTexture) { o.material.map.dispose(); o.material.dispose(); } }); assets.detach?.(r); /* (Codex PR #401 P2: the loader's record too -- after the plate's canvas is let go) */ }
    for (const m of yardTrophyGlows) m.dispose(); /* (Codex 251-260 #11: the metal and glow copies made below -- this list is just them) */ yardTrophyRoots = []; yardTrophyGlows.length = 0; for (const k of Object.keys(doors)) if (k.startsWith('trophy:')) delete doors[k];
    for (const y of yardsShown.values()) for (const p of y.items) {
      const shape = YARD.shapeOf(p.id); if (!shape || !YARD.ITEMS[shape].trophy) continue; const metal = /__(gold|silver|bronze)$/.exec(p.id)?.[1] || 'gold';
      { const f = YARD.world(y.lot, p.x, p.z); const line = p.line || p.plate || ''; if (line) doors[`trophy:${p.uid}`] = { x: f.x, z: f.z, name: `${line} · 보기`, short: `${line.split(' · ')[0]} 트로피 · 보기`, line }; } /* (short: a phone's hint) */ /* (§3-1: SPACE by it, anyone's yard -- its one line) */
      const root = new THREE.Group(); root.matrixAutoUpdate = false; root.matrix.copy(yardMatrix(y.lot, p)); root.userData.trophy = { id: p.id, plate: p.plate || '' }; yardGroup.add(root); yardTrophyRoots.push(root);
      const fallback = new THREE.Group(); root.add(fallback); mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.3, 16), mat(0x8a7a66), 0, 0.15, 0, fallback); mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.3, 12), mat(METAL_HEX[metal]), 0, 0.95, 0, fallback);
      assets.attach(`yard.${shape}`, root, fallback, (entry) => { if (!entry) return; root.traverse((o) => { if (!o.isMesh) return; const m = [].concat(o.material)[0];
        if (m?.name === 'trophy_metal') { o.material = m.clone(); o.material.color.setHex(METAL_HEX[metal]); o.material.emissive?.setHex(METAL_HEX[metal]); o.material.userData.nightGlow = metal === 'gold' ? 0.42 : 0.3; yardTrophyGlows.push(o.material); } /* (at night the metal too, gold a little brighter -- 11 of the 15 models have no `glow`) */
        else if (m?.name === 'trophy_plate') o.material = plateMaterial(p.plate);
        else if (m?.name === 'glow') { o.material = m.clone(); o.material.emissive?.set(0xffe9a8); yardTrophyGlows.push(o.material); } }); });
    }
  }
  function yardGhost(p) { // -> why not (Korean) or null; p lot-local in my yard (yardEdit), null to clear
    if (yardGhostV) { yardGhostV.root.removeFromParent(); yardGhostV = null; }
    const y = yardHere && yardsShown.get(yardHere); if (!p || !y) { editFocus = null; return null; }
    { const w = YARD.world(y.lot, p.x, p.z); editFocus = { x: w.x, y: heightAt(w.x, w.z) + 0.3, z: w.z }; } /* (v1.10.315: the camera zooms in to it) */
    const why = YARD.placeError(p, y.items.filter((x) => x.uid !== p.uid), y.lot, y.stage, y.level); const shape = YARD.shapeOf(p.id); if (!shape) return why;
    const root = new THREE.Group(); root.matrixAutoUpdate = false; root.matrix.copy(yardMatrix(y.lot, p)); yardGroup.add(root);
    const fallback = new THREE.Group(); root.add(fallback); const [geo, m] = yardStandIn(shape); fallback.add(new THREE.Mesh(geo, m)); assets.attach(YARD.ITEMS[shape].store ? `yard.${shape}.${y.roof}` : `yard.${shape}`, root, fallback); /* (386: the storehouse in its roof's colour) */
    const [w, d] = YARD.ITEMS[shape].foot; const mark = mesh(new THREE.BoxGeometry(w, 0.03, d), mat(why ? 0xe05050 : 0x4fbf6f, { transparent: true, opacity: 0.55 }), 0, 0.06, 0, root); mark.castShadow = false;
    yardGhostV = { root }; return why;
  }
  // an arrow pressed while decorating: a step on the yard's own grid, the way it points on the screen (whatever the camera's turn)
  function yardStep(right, ahead) {
    const y = yardHere && yardsShown.get(yardHere); if (!y) return [0, 0];
    let fx = camLook.x - camPos.x; let fz = camLook.z - camPos.z; const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const wx = -fz * right + fx * ahead; const wz = fx * right + fz * ahead; const c = Math.cos(y.lot.yaw); const sn = Math.sin(y.lot.yaw);
    const lx = wx * c - wz * sn; const lz = wx * sn + wz * c;
    return Math.abs(lx) >= Math.abs(lz) ? [Math.sign(lx) * YARD.STEP, 0] : [0, Math.sign(lz) * YARD.STEP];
  }
  function buildHomeRoom() {
    if (homeRoomV) return homeRoomV;
    const g = new THREE.Group(); g.rotation.y = Math.PI; scene.add(g); // (turned half round like the 백화점's floors: the doorway toward the camera)
    mesh(new THREE.BoxGeometry(90, 0.2, 90), mat(0x2a2f3a), 0, -0.4, 0, g); // the dark around it
    // (the room itself, its floor and wallpaper: layers set by the house's stage -- setHome)
    for (const lx of [-2, 2]) { const light = new THREE.PointLight(0xfff1d6, 10, 12, 1.2); light.position.set(lx, 2.8, 0); g.add(light); }
    homeRoomV = { group: g, layers: {}, pieces: new Map(), pets: [] };
    return homeRoomV;
  }
  const homeLayer = (kind, id, scale = 1, stand = null, onSwap = null) => { const R = homeRoomV; const key = `${id}:${scale}`; if (R.layers[kind]?.key === key) return; R.layers[kind]?.root.removeFromParent(); const root = new THREE.Group(); root.scale.set(scale, 1, scale); if (kind === 'room') root.position.y = 0.02; /* (문제 기록 2회차 14: the room's floor 2 cm under the 4 cm boards -- they hid its skirting and stood out as a raised slab) */ R.group.add(root); const f = new THREE.Group(); root.add(f); stand?.(f); assets.attach(id, root, f, onSwap && ((entry) => { if (entry) queueMicrotask(() => onSwap(root)); })); R.layers[kind] = { key, root }; };
  // (문제 기록 1103 2 「벽이 다 이어지지 않고」) the 큰 집's half wall: its front piece ended 1 m short of the front wall -- its end
  // drawn out to it (the model's own vertices, in its frame; IslandHome's fixed piece to match), once
  function halfWallOn(root) {
    root.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); const v = new THREE.Vector3(); let moved = 0;
    root.traverse((o) => { const pos = o.isMesh && o.geometry.attributes.position; if (!pos || o.geometry.userData.halfWall) return; o.geometry.userData.halfWall = true; const to = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); const back = to.clone().invert();
      for (let i = 0; i < pos.count; i += 1) { v.fromBufferAttribute(pos, i).applyMatrix4(to); if (Math.abs(v.x - 2.67) > 0.2 || Math.abs(v.z + 5.3) > 0.12 || v.y < 0.03) continue; v.z = -6.38; v.applyMatrix4(back); pos.setXYZ(i, v.x, v.y, v.z); moved += 1; }
      if (moved) { pos.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); } });
    homeRoomV.halfWall = moved;
  }
  // V1 시점 (docs/view-modes-20261029.md 「실내에 필요한 것」): the rooms are made for the camera from above -- no ceiling.
  // In the first, a ceiling high over the floor (사용자 「층고를 좀 높여줘」: the wallpaper's top 2.89 m -- the 큰 집's 3.29 --
  // carried up in its own colour, a wood rail over the seam, the ceiling at about 3.8 m -- 4.0 in the 큰 집) for each stage's
  // room, the 2층's too. The third as before.
  const LID_WALL = { cream: 0xefe5cf, mint: 0xd6ebdd, pink: 0xf3dcdf, sky: 0xd9e7f2 };
  let lidOverride = null; // (tests: the photos at another height)
  function homeLid(st, wall) {
    const R = homeRoomV; const top = st.tile === '_s3' ? 3.29 : 2.89; const ceil = lidOverride ?? (st.tile === '_s3' ? 4.0 : 3.8);
    const key = `${st.w}x${st.d}:${wall}:${ceil}`; if (R.lid?.userData.key === key) return; R.lid?.removeFromParent(); disposeOwn(R.lid);
    const g = new THREE.Group(); g.userData.key = key; g.visible = false; R.group.add(g); R.lid = g;
    const hx = st.w / 2 - 0.05; const hz = st.d / 2 - 0.05; const band = ceil - top + 0.02; const wm = mat(LID_WALL[wall] || LID_WALL.cream); const rail = mat(0x9a7652);
    for (const [w, d, x, z] of [[st.w, 0.12, 0, hz], [st.w, 0.12, 0, -hz], [0.12, st.d, hx, 0], [0.12, st.d, -hx, 0]]) {
      mesh(new THREE.BoxGeometry(w, band, d), wm, x, top - 0.02 + band / 2, z, g);
      mesh(new THREE.BoxGeometry(w + (d > 1 ? 0.04 : 0), 0.06, d + (w > 1 ? 0.04 : 0)), rail, x, top + 0.01, z, g);
    }
    mesh(new THREE.BoxGeometry(st.w + 0.2, 0.1, st.d + 0.2), new THREE.MeshBasicMaterial({ color: 0xd8cebb }), 0, ceil + 0.05, 0, g); // (flat: the room's lights just under it would burn two white spots in)
    for (const x of [-1, 1]) mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 16), new THREE.MeshBasicMaterial({ color: 0xfff1cf }), x * Math.min(2, st.w / 4), ceil - 0.02, 0, g); // (two lamps, where the room's lights are)
    // (v1.10.239, 사용자 「집 안쪽 칸 나누는 부분이 이상해」: the rooms' camera side, -Z, is a low wall for the camera from above --
    // in the first its top, the doorway's posts and the night over it showed) the front wall to the ceiling, just behind the
    // low one (never in its face): the doorway open (IslandHome.doorwayOf, its posts the model's), a lintel over it, a window
    // either side; the first only, as the rest of the lid
    { const fz = -st.d / 2 - 0.08; const door = 0.9; const doorTop = 2.35; const side = (st.w + 0.24) / 2 - door; const wd = 0.1;
      for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(side, ceil, wd), wm, s * (door + side / 2), ceil / 2, fz, g);
      mesh(new THREE.BoxGeometry(door * 2, ceil - doorTop, wd), wm, 0, doorTop + (ceil - doorTop) / 2, fz, g);
      mesh(new THREE.BoxGeometry(door * 2 + 0.16, 0.12, 0.16), rail, 0, doorTop + 0.06, fz + 0.06, g); // (the lintel)
      const glass = mat(0xbcd6e6, { roughness: 0.25 }); const wx = Math.min(st.w / 4 + 0.6, st.w / 2 - 1.2);
      for (const s of [-1, 1]) { mesh(new THREE.BoxGeometry(1.3, 1.0, 0.04), glass, s * wx, 1.95, fz + 0.06, g); for (const [w, h, dx, dy] of [[1.42, 0.08, 0, 0.54], [1.42, 0.08, 0, -0.54], [0.08, 1.16, 0.67, 0], [0.08, 1.16, -0.67, 0], [0.05, 1.0, 0, 0]]) mesh(new THREE.BoxGeometry(w, h, 0.08), rail, s * wx + dx, 1.95 + dy, fz + 0.08, g); } }
    g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  }
  const roomStand = (st) => (f) => { const wall = mat(0xf2ede4); mesh(new THREE.BoxGeometry(st.w, 0.2, st.d), mat(0xd9c3a0), 0, -0.1, 0, f); mesh(new THREE.BoxGeometry(st.w, 3, 0.2), wall, 0, 1.5, st.d / 2, f); for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.2, 3, st.d), wall, s * st.w / 2, 1.5, 0, f); for (const b of st.fixed) mesh(new THREE.BoxGeometry(b.x1 - b.x0, 2.3, b.z1 - b.z0), wall, (b.x0 + b.x1) / 2, 1.15, (b.z0 + b.z1) / 2, f); };
  const pieceKey = (p) => `${homeHere.home.stage || 2}:${p.id}:${p.x}:${p.z}:${p.rot}:${p.photo || ''}:${(homeHere.home.tanks[p.uid] || []).map((f) => f.fid).join(',')}`;
  const BACK = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // (a piece's back, +Z as made, after rot quarters -- IslandHome)
  function hungAt(p) { // a hung piece drawn flat against its wall (it is placed on the 0.25 m steps, within 0.2 of it)
    const s = HOME.SIZE[HOME.shapeOf(p.id)]; if (!HOME.HUNG.has(HOME.shapeOf(p.id)) || !s) return { x: p.x, z: p.z };
    const [bx, bz] = BACK[p.rot]; const { hx, hz } = HOME.stageOf(homeHere?.home.stage);
    return bz === 1 ? { x: p.x, z: hz - s[1] / 2 } : bx === 1 ? { x: hx - s[1] / 2, z: p.z } : bx === -1 ? { x: -hx + s[1] / 2, z: p.z } : { x: p.x, z: p.z };
  }
  const swimTo = (T, bottom) => { if (T.cylinder) { const r = Math.sqrt(Math.random()) * (T.max[0] - T.min[0]) * 0.45; const a = Math.random() * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * r, bottom ? T.min[1] : T.min[1] + Math.random() * (T.max[1] - T.min[1]), Math.sin(a) * r); } return new THREE.Vector3(T.min[0] + Math.random() * (T.max[0] - T.min[0]), bottom ? T.min[1] : T.min[1] + Math.random() * (T.max[1] - T.min[1]), T.min[2] + Math.random() * (T.max[2] - T.min[2])); };
  // v1.10.227: a tuna in a big or pillar tank -- made small enough for the glass, swimming the tank's length (the pillar: round it)
  const tunaTo = (T, from) => {
    if (T.cylinder) { const a = (from ? Math.atan2(from.z, from.x) : Math.random() * Math.PI * 2) + 0.7; return new THREE.Vector3(Math.cos(a) * 0.25, T.min[1] + 0.3 + Math.random() * (T.max[1] - T.min[1] - 0.6), Math.sin(a) * 0.25); }
    return new THREE.Vector3((from && from.x > 0 ? -1 : 1) * (0.3 + Math.random() * (T.max[0] - 0.65)), (T.min[1] + T.max[1]) / 2 + (Math.random() - 0.5) * 0.2, 0);
  };
  function drawPiece(p, ghost = false) {
    const shape = HOME.shapeOf(p.id); const good = globalThis.IslandFurniture?.good(p.id); const onTop = shape === 'insect_case' && HOME.supportOf(p, homeHere.home.pieces); // (V1, assets 86: on a top the tabletop case)
    const s = onTop ? [0.36, 0.24, 0.28] : HOME.SIZE[shape] || [1, 1, 1]; const T = HOME.TANKS[onTop ? 'insect_case_desk' : shape];
    const root = new THREE.Group(); const at = hungAt(p); root.position.set(at.x, 0.04 + HOME.liftOf(p, homeHere.home.pieces), at.z); /* (207: on a desk's top -- what is in it up with it) */ root.rotation.y = (p.rot * Math.PI) / 2; homeRoomV.group.add(root);
    const f = new THREE.Group(); root.add(f); mesh(new THREE.BoxGeometry(s[0], s[2], s[1]), mat(0xc9a77c), 0, s[2] / 2, 0, f);
    /* (368 민물·바다 수조 1A: a fresh tank's water clear light green over gravel, a sea one's blue over sand -- its own copy of the
       model's `tank_water`; empty or mixed keep today's look) */
    const water = T && !T.insects && !ghost ? HOME.tankWater(homeHere.home.tanks[p.uid] || []) : null; const look = water === 'fresh' || water === 'sea' ? water : null;
    const tint = look ? () => root.traverse((o) => { if (!o.isMesh || o.material?.name !== 'tank_water') return; if (!o.userData.ownWater) { o.material = o.material.clone(); o.userData.ownWater = true; } o.material.color.set(look === 'fresh' ? 0xa8e6b8 : 0x4f9fe0); o.material.opacity = look === 'fresh' ? 0.26 : 0.36; }) : null;
    if (good) assets.attach(onTop ? good.model.replace('furn.insect_case__', 'furn.insect_case_desk__') : good.model, root, f, tint);
    if (look) { const floor = mat(look === 'fresh' ? 0x8c8577 : 0xe6d2a0); const w = T.max[0] - T.min[0]; const d = T.max[2] - T.min[2];
      const bed = T.cylinder ? mesh(new THREE.CylinderGeometry(w * 0.47, w * 0.47, 0.02, 20), floor, 0, T.min[1] - 0.012, 0, root) : mesh(new THREE.BoxGeometry(w, 0.02, d), floor, (T.min[0] + T.max[0]) / 2, T.min[1] - 0.012, (T.min[2] + T.max[2]) / 2, root);
      bed.castShadow = false; bed.userData.tankBed = look; }
    const v = { root, key: ghost ? '' : pieceKey(p), swim: [], bubbles: [], rock: shape === 'xmas_rocking_reindeer' && !ghost ? { seat: `home:${p.uid}:0`, base: root.position.clone(), yaw: root.rotation.y, t: 0, a: 0 } : null }; /* (1.10.338 assets 149: the 흔들목마 rocks while sat on -- stepHome) */
    if (shape === 'picture_frame' && p.photo) { // a photo card in the frame: the place and 「기념사진」 (the shot itself stays on the PC)
      const c = document.createElement('canvas'); c.width = 256; c.height = 200; const x = c.getContext('2d'); const sky = x.createLinearGradient(0, 0, 0, 200); sky.addColorStop(0, '#9fd3f0'); sky.addColorStop(1, '#f6e7c8'); x.fillStyle = sky; x.fillRect(0, 0, 256, 200);
      x.fillStyle = '#3d2b1f'; x.font = '700 30px Pretendard, "Malgun Gothic", sans-serif'; x.textAlign = 'center'; x.fillText(homeHere.photos[p.photo] || '', 128, 110); x.font = '500 20px Pretendard, "Malgun Gothic", sans-serif'; x.fillText('기념사진', 128, 150);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; textures.push(tex);
      const card = new THREE.Mesh(new THREE.PlaneGeometry(s[0] * 0.78, s[2] * 0.72), new THREE.MeshBasicMaterial({ map: tex, ...SIGN_PUSH })); card.rotation.y = Math.PI; card.position.set(0, s[2] / 2 + 1.1, -s[1] / 2 - 0.005); root.add(card); // (the frame hangs at the height made; its face is -Z)
    }
    for (const fish of ghost || !T ? [] : homeHere.home.tanks[p.uid] || []) {
      const fr = new THREE.Group(); root.add(fr); const fb = new THREE.Group(); fr.add(fb); mesh(new THREE.BoxGeometry(0.16, 0.06, 0.05), mat(0x9fb8c8), 0, 0, 0, fb);
      if (T.insects) { assets.attach(`together.${fish.itemId}`, fr, fb); fr.position.set(0, T.min[1], 0); continue; } // (the insect sits)
      const tuna = Boolean(HOME.FISH_ROOM[fish.itemId]) && T.biggest === 'medium'; // (v1.10.227)
      const base = tuna ? (T.cylinder ? 0.45 : 0.55) : T.fishScale || 1;
      /* (364: the fifty in tanks -- a model taller or longer than 80 % of the tank's swim space made smaller to fit it: the sunfish and
         the giant octopus are 1.3~1.4 m tall, the giant squid 1.6 m long; never bigger than before) */
      const fitTank = (entry) => { if (!entry) return; fr.scale.setScalar(1); fr.updateWorldMatrix(true, true); const box = new THREE.Box3().setFromObject(fr); const ws = fr.getWorldScale(new THREE.Vector3()).x || 1; const size = box.getSize(new THREE.Vector3()).divideScalar(ws);
        const h = Math.max(size.y, 1e-3); const len = Math.max(size.x, size.z, 1e-3); const roomH = T.max[1] - T.min[1]; const roomL = T.max[0] - T.min[0];
        fr.scale.setScalar(Math.min(base, (0.8 * roomH) / h, (0.8 * roomL) / len)); };
      /* (1.10.423 다듬기 164: in the deep wall tank the fish a little lit -- their backs and tails read; their own copies, no light added) */
      const litFish = shape === 'aquarium_wall' ? (entry) => { fitTank(entry); if (!entry) return; fr.traverse((o) => { if (!o.isMesh || o.userData.litFish) return; o.userData.litFish = true; o.material = [].concat(o.material).map((m) => { if (!m?.color) return m; const c = m.clone(); c.color.multiplyScalar(1.3); textures.push(c); return c; }); /* (their colour x1.3 -- picture or vertex colours alike; disposed with the scene's own) */ if (o.material.length === 1) o.material = o.material[0]; }); } : fitTank;
      fr.scale.setScalar(base); assets.attach(`fish.${fish.itemId.slice(5)}`, fr, fb, litFish); /* (the scale first: a model already loaded calls fitTank at once) */
      const bottom = HOME.BOTTOM.has(fish.itemId); fr.position.copy(tuna ? tunaTo(T, null) : swimTo(T, bottom)); v.swim.push({ root: fr, T, bottom, tuna, to: tuna ? tunaTo(T, fr.position) : swimTo(T, bottom), speed: 0.12 + Math.random() * 0.12, phase: Math.random() * 6 });
    }
    if (T && !T.insects && !ghost) for (let k = 0; k < 4; k += 1) { const b = mesh(new THREE.SphereGeometry(0.025, 6, 4), mat(0xeaf6ff, { transparent: true, opacity: 0.6 }), T.min[0] * 0.6, T.min[1] + Math.random() * (T.max[1] - T.min[1]), 0, root); b.castShadow = false; v.bubbles.push(b); }
    return v;
  }
  function setHome(inside) { // the house I am in (app.js: /api/home/inside), null when out -- the room laid out again as it is now
    homeGhost(null);
    for (let i = SEATS.length - 1; i >= 0; i -= 1) if (String(SEATS[i].id).startsWith('home:')) SEATS.splice(i, 1);
    delete doors['home:exit']; delete doors['home:stairs_up']; delete doors['home:stairs_down'];
    // (R8 2층: the server sends the floor I am on -- the 2층 a room of its own, IslandHome.upperLot)
    const baseLot = inside?.home ? HOME.lotById(inside.home.lot) : null;
    homeHere = inside?.home ? { lot: inside.floor === 2 ? HOME.upperLot(baseLot) : baseLot, floor: inside.floor === 2 ? 2 : 1, home: inside.home, mine: Boolean(inside.mine), photos: inside.photos || {} } : null;
    if (!homeHere?.lot) { homeHere = null; if (homeRoomV) { for (const h of homeRoomV.pets) h.c.dispose(); homeRoomV.pets = []; } return; }
    const R = buildHomeRoom(); const { lot, home } = homeHere; const r = HOME.roomOf(lot); R.group.position.set(r.x, HOME.ROOM.y - 0.04, r.z); // (the floor's layer, 4 cm, under my feet)
    const st = HOME.stageOf(home.stage); const en = HOME.entryOf(home.stage); const e = HOME.world(lot, en[0], en[1] - 0.6);
    const S = HOME.STAIRS;
    if (homeHere.floor === 2) { const d = HOME.world(lot, S.down.x, S.down.z + 1.0); doors['home:stairs_down'] = { x: d.x, z: d.z, name: '1층으로 내려가기' }; } // (R8: the way down, by the hole)
    else doors['home:exit'] = { x: e.x, z: e.z, name: '나가기' };
    if (homeHere.floor === 1 && st.n >= 4) { const u = HOME.world(lot, S.foot.x + 1.0, S.foot.z + 0.2); doors['home:stairs_up'] = { x: u.x, z: u.z, name: '2층으로 올라가기' }; }
    // (the floor and wallpaper made for each room's size -- assets 58 _s1 9 x 9, as named 12 x 12, _s3 16 x 13, the 2층 _s4)
    const [fk, fv] = String(home.floor).split('__'); homeLayer('room', `home.${st.room}`, 1, roomStand(st), st.room === 'manor_room' ? halfWallOn : null); homeLayer('floor', `home.floor_${fk}${st.tile}__${fv}`); homeLayer('wall', `home.wallpaper${st.tile}__${home.wall}`); homeLid(st, home.wall);
    if (homeHere.floor === 1 && st.n >= 4) { homeLayer('stairs', `home.stairs_in__${fv === 'walnut' ? 'walnut' : 'oak'}`); R.layers.stairs.root.position.set(S.x, 0.04, S.z); } // (R8: up to the 2층, its foot by the front wall)
    else if (R.layers.stairs) { R.layers.stairs.root.removeFromParent(); delete R.layers.stairs; }
    const want = new Map(home.pieces.map((p) => [p.uid, p]));
    const roomKey = `${lot.id}:${homeHere.floor}`; // (R8: another floor -- another room's pieces)
    for (const [uid, v] of R.pieces) { const p = want.get(uid); if (!p || v.key !== pieceKey(p) || R.lot !== roomKey) { v.root.removeFromParent(); R.pieces.delete(uid); } }
    R.lot = roomKey;
    for (const p of home.pieces) if (!R.pieces.has(p.uid)) R.pieces.set(p.uid, drawPiece(p));
    SEATS.push(...HOME.allSeatsOf(lot, home).map((s) => ({ ...s, name: '앉기' }))); // (the 큰 집's window seat too)
    if (inside.pets) { // (the pets: only when the server sends them -- a placing keeps those roaming)
      for (const h of R.pets) h.c.dispose(); R.pets = [];
      for (const p of inside.pets.slice(0, 12)) { const c = petHolder(p.kind, p.coat); const q = homeSpot(); c.root.position.set(q.x, HOME.ROOM.y, q.z); R.pets.push({ c, to: null, wait: Math.random() * 3 }); }
    }
  }
  const homeSpot = () => { const { hx, hz } = HOME.stageOf(homeHere.home.stage); const w = HOME.world(homeHere.lot, (Math.random() - 0.5) * (hx - 0.5) * 2, (Math.random() - 0.5) * (hz - 0.5) * 2); return HOME.clamp(homeHere.lot, w.x, w.z, homeHere.home.pieces, homeHere.home.stage); };
  // 문제 기록 2회차 11 (사용자 「꾸미기가 너무 어려워. 캐릭터로 직접 밀고 당기기, 돌리기」, assets 64): in my house, held
  // SPACE (the phone: the 상호작용 button held) before a piece grabs it -- forward pushes it, back pulls it, a 0.5 m step at a
  // time (the same checks as placing it: the room, the walls, the other pieces), R (the phone: 돌리기) turns it a quarter;
  // SPACE again lets go. The hands 0.32 m before me on its near side; the server keeps each step (app.js /api/home/place).
  // (문제 기록 3회차 7 「딱딱 끊겨서 이동」: held, the piece slides with me; let go or turned, it settles on its step or
  // against the wall -- and only then is the server told)
  const GRAB_HOLD_MS = 450; const GRAB_SPEED = 0.9; const HAND = 0.32;
  let editView = false; // (3회차 5: 꾸미기 open -- the room camera)
  let editZoom = 0; let editFocus = null; const EDIT_NEAR = 1.5; // (v1.10.315: 꾸미기's zoom, 0 the whole room or yard .. 1 at 1.5 m, toward the piece in hand)
  const setEditZoom = (z) => { editZoom = Math.max(0, Math.min(1, z)); editStart = false; };
  let editStart = false; let editMe = null; const EDIT_START = 9; // (총괄 #465: each opening starts 9 m off, slanting -- toward where I stand till a piece is in hand)
  const editOpen = () => { editStart = true; const p = me.root.position; editMe = { x: p.x, y: p.y + 0.3, z: p.z }; };
  // (v1.10.239 place-tool 5-3, 사용자 「말풍선이 아래 부분을 다 가리고 있어서」: the 꾸미기 view's middle raised above the bar -- the
  // camera's view offset by half its height, so the yard's front edge shows over it; the picking and the screen spots follow)
  let placeInsetPx = 0; let insetKey = '';
  const insetZoom = () => (editView && placeAim && placeInsetPx ? 1 + (1.4 * Math.min(placeInsetPx, renderer.domElement.clientHeight * 0.6)) / Math.max(1, renderer.domElement.clientHeight) : 1); // (and back by the bar's share: the whole room or yard in the space over it)
  function stepInset() {
    const w = renderer.domElement.clientWidth; const h = renderer.domElement.clientHeight; const px = editView && placeAim ? placeInsetPx : 0; const key = `${px}:${w}x${h}`; if (key === insetKey || !w || !h) return; insetKey = key;
    if (px) camera.setViewOffset(w, h, 0, Math.min(px, h * 0.6) * 0.6, w, h); else camera.clearViewOffset();
  }
  let grab = null; let grabDownAt = 0; let onHomeMove = null; let onGrab = null; // (grabDownAt: when the button went down before a piece -- a time, not a timer: slow frames held timers back)
  const pieceOf = (uid) => homeHere?.home.pieces.find((p) => p.uid === uid) || null;
  function grabCandidate() {
    if (mySpace !== 'home' || !homeHere?.mine || !homeRoomV || grab) return null;
    const p = me.root.position; const yaw = me.root.rotation.y; const ahead = HOME.local(homeHere.lot, p.x + Math.sin(yaw) * 0.7, p.z + Math.cos(yaw) * 0.7);
    let best = null; let bd = 0.6;
    for (const piece of homeHere.home.pieces) {
      if (HOME.HUNG.has(HOME.shapeOf(piece.id))) continue; const b = HOME.boxOf(piece); if (!b) continue;
      const d = Math.hypot(Math.max(b.x0 - ahead.lx, 0, ahead.lx - b.x1), Math.max(b.z0 - ahead.lz, 0, ahead.lz - b.z1)); if (d < bd) { bd = d; best = piece; }
    }
    return best;
  }
  const heldAt = (piece) => ({ ...piece, x: piece.x + grab.axis[0] * grab.off, z: piece.z + grab.axis[1] * grab.off }); // where it is drawn now
  function standAtGrab() { // me on the held piece's near side, facing it
    const piece = heldAt(pieceOf(grab.uid)); const b = HOME.boxOf(piece); const cx = (b.x0 + b.x1) / 2; const cz = (b.z0 + b.z1) / 2; const half = grab.axis[0] ? (b.x1 - b.x0) / 2 : (b.z1 - b.z0) / 2;
    const w = HOME.world(homeHere.lot, cx - grab.axis[0] * (half + HAND), cz - grab.axis[1] * (half + HAND)); const yaw = Math.atan2(-grab.axis[0], -grab.axis[1]); // (local axes run against the world's: HOME.local)
    me.root.position.set(w.x, HOME.ROOM.y, w.z); me.root.rotation.y = yaw; me.targetYaw = yaw;
  }
  function startGrab(piece = grabCandidate()) {
    if (!piece) return false;
    const yaw = me.root.rotation.y; const a = HOME.local(homeHere.lot, me.root.position.x + Math.sin(yaw), me.root.position.z + Math.cos(yaw)); const o = HOME.local(homeHere.lot, me.root.position.x, me.root.position.z);
    const dx = a.lx - o.lx; const dz = a.lz - o.lz; const axis = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)];
    grab = { uid: piece.uid, axis, off: 0, blocked: null }; standAtGrab(); me.anim?.loop('furnGrab'); onGrab?.(true); return true;
  }
  function settleGrab() { // the slid piece onto its step (or the wall), the server told; back where it was if it may not stand there
    const piece = pieceOf(grab.uid); if (!piece || !grab.off) return null;
    const others = homeHere.home.pieces.filter((p) => p.uid !== piece.uid);
    const at = heldAt(piece); const next = { ...piece, ...HOME.snapPos(at, homeHere.home.stage, others) }; grab.off = 0;
    const same = next.x === piece.x && next.z === piece.z; const why = same ? null : moveHeld(next);
    if (why || same) { const v = homeRoomV.pieces.get(piece.uid); v?.root.position.set(piece.x, 0.04 + HOME.liftOf(piece, others), piece.z); } // (Codex 검토 #11: a little slide that snaps back to its own step -- the model there too, nothing saved)
    standAtGrab(); return why;
  }
  function endGrab() { if (!grab) return; if (pieceOf(grab.uid)) settleGrab(); grab = null; if (me.anim?.held?.startsWith('furn')) me.anim.release(); onGrab?.(false); }
  function moveHeld(next) { // the piece to its new place on my screen at once (the server told by the app)
    const why = HOME.placeError(next, homeHere.home.pieces.filter((p) => p.uid !== next.uid), homeHere.home.stage); if (why) return why;
    const home = { ...homeHere.home, pieces: homeHere.home.pieces.map((p) => (p.uid === next.uid ? next : p)) };
    setHome({ home, mine: true, photos: homeHere.photos }); onHomeMove?.(next); return null;
  }
  function stepGrab(dt, wx, wz) { // wx, wz: the way the keys or the stick point (world), 0 when none
    const piece = pieceOf(grab.uid); if (!piece || mySpace !== 'home') { endGrab(); return; }
    const yaw = me.root.rotation.y; const f = wx * Math.sin(yaw) + wz * Math.cos(yaw);
    if (Math.abs(f) < 0.35) { me.anim?.loop('furnGrab'); return; }
    const others = homeHere.home.pieces.filter((p) => p.uid !== piece.uid); const st = homeHere.home.stage;
    if (HOME.heldOn(piece, others).length) { grab.blocked = '위에 놓인 물건을 먼저 치워 주세요.'; me.anim?.loop('furnGrab'); return; } // (207: a desk with things on it stays -- moving them with it later)
    const dir = Math.sign(f); me.anim?.loop(dir > 0 ? 'furnPush' : 'furnPull', 1);
    // as far as it may go this frame (up against a wall or a piece: the last free place, found by halving)
    const free = (off) => !HOME.placeError({ ...piece, x: piece.x + grab.axis[0] * off, z: piece.z + grab.axis[1] * off }, others, st, { free: true });
    let to = grab.off + dir * GRAB_SPEED * dt;
    if (!free(to)) { let ok = grab.off; for (let k = 0; k < 8; k += 1) { const mid = (ok + to) / 2; if (free(mid)) ok = mid; else to = mid; } to = ok; }
    grab.blocked = Math.abs(to - grab.off) < 1e-4 ? HOME.placeError({ ...piece, x: piece.x + grab.axis[0] * (grab.off + dir * 0.05), z: piece.z + grab.axis[1] * (grab.off + dir * 0.05) }, others, st, { free: true }) : null;
    if (grab.blocked) { me.anim?.loop('furnGrab'); return; }
    grab.off = to; const at = heldAt(piece); homeRoomV.pieces.get(piece.uid)?.root.position.set(at.x, 0.04 + HOME.liftOf({ ...piece, ...at }, others), at.z); standAtGrab();
  }
  function turnGrab() {
    const piece = grab && pieceOf(grab.uid); if (!piece) return null;
    if (HOME.heldOn(piece, homeHere.home.pieces).length) { grab.blocked = '위에 놓인 물건을 먼저 치워 주세요.'; return grab.blocked; }
    const settled = settleGrab(); if (settled) { grab.blocked = settled; return settled; }
    const now = pieceOf(grab.uid); const why = moveHeld({ ...now, rot: (now.rot + 1) % 4 }); if (why) { grab.blocked = why; return why; }
    me.anim?.play('furnTurn'); standAtGrab(); return null;
  }
  // the phone's 상호작용 button: held before a piece it grabs, a tap does what a tap did (and lets go of a held one)
  function actDown() { if (showSkip()) return; /* (v1.10.257: SPACE skips the 자랑 -- casts nothing) */ if (netAimStart()) return; /* (v1.10.260: held, the net aims) */ if (grab) { endGrab(); return; } if (grabCandidate()) { grabDownAt = performance.now(); return; } if (!isBlocked() && near) interact(near); }
  function actUp() { if (netAimEnd()) { if (!isBlocked()) interact('tool:swing'); return; } /* (v1.10.260: let go, it swings) */ if (!grabDownAt) return; const held = performance.now() - grabDownAt >= GRAB_HOLD_MS; grabDownAt = 0; if (held) startGrab(); else if (!isBlocked() && near) interact(near); }
  function stepGrabHold() { if (grabDownAt && performance.now() - grabDownAt >= GRAB_HOLD_MS) { grabDownAt = 0; startGrab(); } } // (held on: grabbed without waiting for the release)
  function stepHome(dt) {
    if (mySpace !== 'home' || !homeRoomV || !homeHere) return;
    for (const v of homeRoomV.pieces.values()) { // (1.10.338 assets 149 흔들목마: sat on -- by me or another -- it rocks ±8° about its `rock` point, 1 m up; let go, it settles)
      const r = v.rock; if (!r) continue; const sat = sitting?.seat?.id === r.seat || takenSeats.has(r.seat);
      r.t = sat ? r.t + dt : 0; r.a = sat ? ((8 * Math.PI) / 180) * Math.sin(r.t * 2.4) : r.a * (1 - Math.min(1, dt * 5));
      v.root.rotation.order = 'YXZ'; v.root.rotation.x = r.a; v.root.position.set(r.base.x - Math.sin(r.yaw) * Math.sin(r.a), r.base.y + 1 - Math.cos(r.a), r.base.z - Math.cos(r.yaw) * Math.sin(r.a));
    }
    for (const v of homeRoomV.pieces.values()) {
      for (const f of v.swim) {
        const p = f.root.position; const d = p.distanceTo(f.to); if (d < 0.04) { f.to = f.tuna ? tunaTo(f.T, p) : swimTo(f.T, f.bottom); continue; }
        // (the head forward: a fish's front is -Z like every model -- 문제 기록 3회차 12 「뒤로만 움직여」; the tail's wag)
        p.lerp(f.to, Math.min(1, (f.speed * dt) / d)); f.root.rotation.y = Math.atan2(f.to.x - p.x, f.to.z - p.z) + Math.PI + Math.sin(clock * 9 + f.phase) * 0.18;
      }
      for (const b of v.bubbles) { const T = HOME.TANKS[HOME.shapeOf(homeHere.home.pieces.find((x) => v.root === homeRoomV.pieces.get(x.uid)?.root)?.id)]; if (!T) continue; b.position.y += dt * 0.25; if (b.position.y > T.max[1]) b.position.y = T.min[1]; }
    }
    for (const h of homeRoomV.pets) { // slowly about the floor, now and then a rest
      if (h.wait > 0) { h.wait -= dt; continue; }
      if (!h.to) { h.to = homeSpot(); h.c.play('Walk'); }
      const p = h.c.root.position; const dx = h.to.x - p.x; const dz = h.to.z - p.z; const d = Math.hypot(dx, dz);
      if (d < 0.1) { h.to = null; h.wait = 2 + Math.random() * 5; h.c.play(Math.random() < 0.4 ? 'Sit' : 'Idle'); continue; }
      const q = homeRoom.clamp(p.x + (dx / d) * Math.min(d, 0.7 * dt), p.z + (dz / d) * Math.min(d, 0.7 * dt));
      if (Math.hypot(q.x - p.x, q.z - p.z) < 1e-4) { h.to = null; continue; } // (a piece in the way: elsewhere)
      p.x = q.x; p.z = q.z; h.c.root.rotation.y = Math.atan2(-dx, -dz) + (h.c.yawOffset || 0); // (문제 기록 11-03 1: it walked backwards -- the island's pets' way, stepPets)
    }
  }
  function homeGhost(p) { // -> why not (Korean) or null; the placed piece hides while its ghost shows
    if (homeGhostV) { homeGhostV.root.removeFromParent(); homeGhostV.mark.removeFromParent(); if (homeGhostV.hid) homeGhostV.hid.visible = true; homeGhostV = null; }
    if (!p || !homeRoomV || !homeHere) { editFocus = null; return null; }
    { const w = homeRoomV.group.localToWorld(new THREE.Vector3(p.x, 0.3 + HOME.liftOf(p, homeHere.home.pieces), p.z)); editFocus = { x: w.x, y: w.y, z: w.z }; } /* (v1.10.315: the camera zooms in to it) */
    const why = HOME.placeError(p, homeHere.home.pieces.filter((x) => x.uid !== p.uid), homeHere.home.stage); const b = HOME.boxOf(p); if (!b) return why;
    const hid = homeRoomV.pieces.get(p.uid)?.root || null; if (hid) hid.visible = false;
    const s = HOME.SIZE[HOME.shapeOf(p.id)] || [b.x1 - b.x0, 0, b.z1 - b.z0]; const v = drawPiece(p, true); const mark = mesh(new THREE.BoxGeometry(s[0], 0.03, s[1]), mat(why ? 0xe05050 : 0x4fbf6f, { transparent: true, opacity: 0.55 }), p.x, 0.06 + HOME.liftOf(p, homeHere.home.pieces), p.z, homeRoomV.group); mark.rotation.y = (p.rot * Math.PI) / 2; mark.castShadow = false; /* (v1.10.315: its own footprint, turned with it -- 15° too) */
    homeGhostV = { root: v.root, mark, hid }; return why;
  }

  // v1.10.232 배치 도구 (docs/place-tool-20261103.md): app.js's tool on -- the house's or my yard's camera from above, no
  // walking; where the mouse or a finger points on the floor (or a table's top, nearest first) is told in room- or lot-local
  // metres. A PC: the mouse moving aims, a left click acts, a right drag turns the view (a right click without one lets go).
  // A phone: a finger down on the held piece drags it (aimed 60 px above the finger, out from under it), elsewhere it turns
  // the view; a tap acts. The house and the yard alike -- only the floor and the grid differ (app.js).
  let placeAim = null; // { kind: 'home' | 'yard', onAim(pt), onClick(pt, touch), onPress(pt) -> true: drag the held piece, onCancel() }
  const placeRay = new THREE.Raycaster(); const placeNdc = new THREE.Vector2(); const placeV = new THREE.Vector3();
  function placePoint(clientX, clientY) {
    if (!placeAim) return null; const r = renderer.domElement.getBoundingClientRect();
    placeNdc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1); placeRay.setFromCamera(placeNdc, camera);
    const at = (y) => { const o = placeRay.ray.origin; const d = placeRay.ray.direction; if (Math.abs(d.y) < 1e-6) return null; const t = (y - o.y) / d.y; return t > 0 ? { t, w: placeRay.ray.at(t, new THREE.Vector3()) } : null; };
    if (placeAim.kind === 'island') { /* (1.10.443 ④ A1 섬 배치: the island's ground where the ray meets it -- a few steps onto the heights -- in world metres) */
      let hit = at(me.root.position.y); for (let k = 0; k < 4 && hit; k += 1) hit = at(heightAt(hit.w.x, hit.w.z)); if (!hit) return null;
      return { lx: Math.round(hit.w.x * 100) / 100, lz: Math.round(hit.w.z * 100) / 100, top: null, t: hit.t };
    }
    if (placeAim.kind === 'home') {
      if (!homeRoomV || !homeHere) return null; const g = homeRoomV.group; const floor = g.localToWorld(placeV.set(0, 0, 0)).y;
      const local = (w) => { const q = g.worldToLocal(w.clone()); return { lx: Math.round(q.x * 1000) / 1000, lz: Math.round(q.z * 1000) / 1000 }; };
      let best = null; // (a table's top before the floor behind it)
      for (const p of homeHere.home.pieces) { const h = HOME.TOPS[HOME.shapeOf(p.id)]; const b = h && HOME.boxOf(p); const hit = b && at(floor + h); if (!hit) continue; const q = local(hit.w); if (q.lx >= b.x0 && q.lx <= b.x1 && q.lz >= b.z0 && q.lz <= b.z1 && (!best || hit.t < best.t)) best = { t: hit.t, ...q, top: p.uid }; }
      if (best) return { lx: best.lx, lz: best.lz, top: best.top, t: best.t };
      const hit = at(floor); return hit ? { ...local(hit.w), top: null, t: hit.t } : null;
    }
    const y = yardHere && yardsShown.get(yardHere); if (!y) return null;
    const c = YARD.world(y.lot, 0, 0); const hit = at(heightAt(c.x, c.z)); if (!hit) return null; const q = YARD.local(y.lot, hit.w.x, hit.w.z);
    return { lx: Math.round(q.lx * 1000) / 1000, lz: Math.round(q.lz * 1000) / 1000, top: null, t: hit.t };
  }
  // 1.10.455 배치 도구 2단계 (notes placement-tool-v2 §2단계, 결정 122 · 123 A): held in the hand -- where the middle of the view meets the floor,
  // within reach (HAND_REACH from the eyes; else { far: true }); aimed each frame, the ghost following it
  const HAND_REACH = 4.5; let handLast = '';
  function handPoint() { const r = renderer.domElement.getBoundingClientRect(); const pt = placePoint(r.left + r.width / 2, r.top + r.height / 2); return pt && pt.t <= HAND_REACH ? pt : { far: true }; }
  function stepHand() { if (!placeAim?.hand || isBlocked()) return; const pt = handPoint(); const k = pt.far ? 'far' : `${pt.lx},${pt.lz},${pt.top}`; if (k === handLast) return; handLast = k; placeAim.onAim?.(pt); }
  // tests: where a room- or lot-local point is on the screen (top: a table's height over the floor)
  function placeScreen(lx, lz, top = 0) {
    let w;
    if (placeAim?.kind === 'island') w = new THREE.Vector3(lx, heightAt(lx, lz) + top, lz); /* (443 A1) */
    else if (placeAim?.kind === 'home' || (!placeAim && mySpace === 'home')) { if (!homeRoomV) return null; w = homeRoomV.group.localToWorld(new THREE.Vector3(lx, top, lz)); }
    else { const y = yardHere && yardsShown.get(yardHere); if (!y) return null; const p = YARD.world(y.lot, lx, lz); w = new THREE.Vector3(p.x, heightAt(p.x, p.z) + top, p.z); }
    const v = w.project(camera); const r = renderer.domElement.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }
  let placePress = null; // { id, x, y, held: dragging the held piece, touch, button, moved }
  const PLACE_LIFT = 60; // (a finger's: aimed this far above it)
  function placeDown(event) {
    if (event.pointerType === 'touch' && pinch.size > 1) { placePress = null; return false; }
    const touch = event.pointerType === 'touch'; const pt = placePoint(event.clientX, event.clientY);
    const held = Boolean(touch && pt && placeAim.onPress?.(pt));
    placePress = { id: event.pointerId, x: event.clientX, y: event.clientY, held, touch, button: event.button, moved: false };
    if (held) { renderer.domElement.setPointerCapture?.(event.pointerId); return true; } // (it follows once the finger moves)
    if (!touch && event.button === 2) { drag = { x: event.clientX, y: event.clientY, id: event.pointerId, k: 1 }; dragged = false; } // (the right button turns the view)
    return !touch || false;
  }
  function placeMove(event) {
    const pr = placePress && placePress.id === event.pointerId ? placePress : null;
    if (pr && Math.hypot(event.clientX - pr.x, event.clientY - pr.y) >= DRAG_START) pr.moved = true;
    if (pr?.held) { if (pr.moved) { const pt = placePoint(event.clientX, event.clientY - PLACE_LIFT); if (pt) placeAim.onAim?.(pt); } return true; }
    if (event.pointerType !== 'touch' && !(event.buttons & 2)) { const pt = placePoint(event.clientX, event.clientY); if (pt) placeAim.onAim?.(pt); renderer.domElement.style.cursor = 'crosshair'; }
    return false;
  }
  function placeUp(event) {
    const pr = placePress && placePress.id === event.pointerId ? placePress : null; placePress = null; if (!pr) return;
    if (pr.held && pr.moved) return; // (let go after a drag: it stays there; a tap on it is a tap)
    if (pr.moved || dragged) return; // (a turn of the view)
    if (!pr.touch && pr.button === 2) { placeAim.onCancel?.(); return; }
    if (pr.touch || pr.button === 0) { const pt = placePoint(event.clientX, event.clientY); if (pt) placeAim.onClick?.(pt, pr.touch); }
  }
  function placeTool(opts) { placeAim = opts && (opts.kind === 'home' || opts.kind === 'yard' || opts.kind === 'island') ? opts : null; placePress = null; handLast = ''; if (!placeAim?.hand) keys.clear(); renderer.domElement.style.cursor = placeAim && !placeAim.hand ? 'crosshair' : 'grab'; if (!placeAim) layoutMarks([]); }
  /* (1.10.443 ④ A1 섬 배치: rings on the ground -- the piece picked, where it would go (green, or red with why), what is moved or taken away and not yet
     saved -- [{ x, z, r, tone: 'pick' | 'ok' | 'bad' | 'moved' | 'gone' }]) */
  const layoutGroup = new THREE.Group(); layoutGroup.name = 'layout_marks'; scene.add(layoutGroup);
  const LAYOUT_TONES = { pick: 0xffffff, ok: 0x3ad16b, bad: 0xff4d4d, moved: 0x4aa8ff, gone: 0xff9f2e };
  function layoutMarks(list) {
    while (layoutGroup.children.length > list.length) { const m = layoutGroup.children.pop(); m.geometry.dispose(); m.material.dispose(); }
    list.forEach((o, k) => { let m = layoutGroup.children[k]; if (!m) { m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.renderOrder = 20; layoutGroup.add(m); }
      const r = Math.max(0.35, o.r || 0.5) + 0.15; m.scale.set(r, r, 1); m.position.set(o.x, heightAt(o.x, o.z) + 0.06, o.z); m.material.color.setHex(LAYOUT_TONES[o.tone] ?? 0xffffff); m.updateMatrix(); m.matrixWorldNeedsUpdate = true; });
  }
  // each sector's spot carries its old facility id (the shop's window and the server's place check stay the same)
  for (const s of STORE.SECTORS) doors[s.place] = { ...STORE.world(s.interact[0], s.interact[1]), name: s.name };
  for (const s of FASH.SECTORS) doors[s.place] = { ...FASH.world(s.interact[0], s.interact[1]), name: s.name }; // (v1.10.211 2층: the racks, the costume rail, the case)
  if (doors.store) { doors.store.mapName = '백화점'; doors.store.name = '백화점 들어가기'; }
  function setGoodsPrices(prices) { goodsPrices = { ...(prices || {}) }; for (const id of Object.keys(todayHolders)) dressToday(id); }
  // 1.10.456 「오늘의 물건」: a front-row place in the day's good -- a sack or a basket (assets 185, keepNodes) its `fill` material copied and coloured
  // the material's, or the 소모품's own model; drawn again when the day's list changes
  const todayHolders = {};
  function dressToday(id) {
    const at = todayHolders[id]; if (!at?.parent) { delete todayHolders[id]; return; } const g = goodsPrices[id]; const key = g?.look ? `${g.look}|${g.fill || ''}` : 'none'; if (at.userData.today === key) return;
    at.userData.today = key; for (const c of [...at.children]) at.remove(c); if (!g?.look) return;
    const v = new THREE.Group(); mesh(new THREE.BoxGeometry(0.18, 0.2, 0.15), mat(g.fill ? new THREE.Color(g.fill).getHex() : 0xd8c3a0), 0, 0.1, 0, v); at.add(v);
    assets.attach(`good.${g.look}`, at, v, (entry) => { if (!entry || !g.fill) return; at.traverse((o) => { if (o.isMesh && !Array.isArray(o.material) && o.material?.name === 'fill' && !o.userData.filled) { o.material = o.material.clone(); o.material.color.set(g.fill); o.userData.filled = true; } }); });
  }
  // R4 구치소 (IslandJail, assets 67): its room far off like the 백화점's (turned half round) -- the cell at the back, its
  // door open for one let out today, the warden at his desk (the essay's sentence over his head, its time left a ring),
  // two benches, the day's board (its list opens from before it)
  const JAIL = globalThis.IslandJail; let jail = null; let jailInmate = false; let wardenLine = null;
  const jailRoom = { ROOM: JAIL.ROOM, clamp: (x, z) => JAIL.clamp(x, z, jailInmate) };
  function buildJail() {
    if (jail) return jail;
    const g = new THREE.Group(); g.position.set(JAIL.ROOM.x, JAIL.ROOM.y, JAIL.ROOM.z); g.rotation.y = Math.PI; scene.add(g);
    mesh(new THREE.BoxGeometry(90, 0.2, 90), mat(0x2a2f3a), 0, -0.4, 0, g); // the dark around it
    const put = (id, lx, y, lz, yaw, stand) => { const root = new THREE.Group(); root.position.set(lx, y, lz); root.rotation.y = yaw; g.add(root); const fallback = new THREE.Group(); root.add(fallback); stand?.(fallback); assets.attach(id, root, fallback); return root; };
    const R = JAIL.ROOM; const C = JAIL.CELL; const stone = mat(0xb8b2a6); const iron = mat(0x3b3f45);
    const room = new THREE.Group(); g.add(room); const roomStandIn = new THREE.Group(); room.add(roomStandIn);
    mesh(new THREE.BoxGeometry(R.w, 0.2, R.d), mat(0x8f8a80), 0, -0.1, 0, roomStandIn); mesh(new THREE.BoxGeometry(R.w, 3.6, 0.3), stone, 0, 1.8, R.d / 2, roomStandIn); for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.3, 3.6, R.d), stone, s * R.w / 2, 1.8, 0, roomStandIn);
    // the model has its front wall (the doorway in it) -- the other rooms have none: from the door it hid the room. Cut
    // away what stands past 4.8 m to the front (world +z, the room turned half round), on the room's own copy of its material
    const front = new THREE.Plane(new THREE.Vector3(0, 0, -1), R.z + 4.8);
    const clipFront = () => room.traverse((o) => { if (!o.isMesh || o.userData.clipped) return; o.userData.clipped = true; o.material = [].concat(o.material).map((m) => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = () => `${m.customProgramCacheKey?.() || ''}:clipFront`; c.clippingPlanes = [front]; c.clipShadows = true; return c; }); if (o.material.length === 1) o.material = o.material[0]; });
    assets.attach('jail.room', room, roomStandIn, () => clipFront());
    put('jail.cell', 0, 0, C.z0, 0, (f) => { for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.08, 2.7, C.z1 - C.z0), iron, s * 2.5, 1.35, (C.z1 - C.z0) / 2, f); mesh(new THREE.BoxGeometry(1.9, 2.7, 0.08), iron, -1.55, 1.35, 0, f); mesh(new THREE.BoxGeometry(1.9, 2.7, 0.08), iron, 1.55, 1.35, 0, f); });
    const door = put('jail.cell_door', C.door.lx, 0, C.door.lz, 0, (f) => mesh(new THREE.BoxGeometry(C.door.w, 2.58, 0.06), iron, C.door.w / 2, 1.29, 0, f));
    for (const p of JAIL.PROPS) { const root = put(p.id, p.x, 0, p.z, p.yaw, (f) => mesh(new THREE.BoxGeometry(p.id === 'jail.board' ? 1.5 : 1.8, p.id === 'jail.board' ? 1.95 : 0.8, p.id === 'jail.board' ? 0.1 : 0.6), mat(0x8a6a48), 0, p.id === 'jail.board' ? 0.98 : 0.4, 0, f)); if (p.id === 'jail.board') root.add(boardText('오늘의 반성문', 1.2, 0.3, 1.75, -0.095)); } /* (1.10.340 flicker-signs §2-11: the model's papers stood 10~20 mm before it on 3 of 8 points -- 25 mm on, before them) */
    const w = makeCharacter({ shirt: 0x4b5320, hair: 0x2b2b2b, skin: 0xffdcbc }); w.root.position.set(JAIL.WARDEN.lx, 0, JAIL.WARDEN.lz); w.root.rotation.y = JAIL.WARDEN.yaw; g.add(w.root);
    if (!dressResident(w, 'warden', ['character.warden'])) assets.dress(['character.warden', 'character.npc'], w); // (his own model, as the 역무원's -- no wardrobe over it; v1.10.213 김우성's)
    const at = JAIL.world(JAIL.WARDEN.lx, JAIL.WARDEN.lz); w.home = { x: at.x, z: at.z, yaw: worldYaw(w.root), id: 'jail:warden' };
    counterKeepers.push({ id: 'jail:warden', k: w, spot: () => JAIL.world(JAIL.TALK.lx, JAIL.TALK.lz) });
    for (const [lx, lz] of [[-4, -2], [3, -2], [0, 3]]) { const light = new THREE.PointLight(0xffe7bc, 12, 14, 1.2); light.position.set(lx, 3.2, lz); g.add(light); }
    // (V2: 3.4 m, low and close; grey concrete, a bulb over the cell and one over the warden's desk)
    const lid = roomLid(g, R, 0xb8b2a6, R.exit.lx, { H: 3.4, ceil: 0x9c9890, lamps: [[0, C.z0 + 1.5, 0.35, 0.35], [-4, -2, 0.35, 0.35], [3, -2, 0.35, 0.35]], lamp: 0xffe7bc });
    jail = { group: g, door, warden: w, lid }; npcs.push(w); setJail({ inmate: jailInmate });
    return jail;
  }
  function setJail(state) { // app.js: am I shut in (true), let out today ('free'), or looking on (false)
    jailInmate = state?.inmate ?? false; if (!jail) return;
    const shut = jail.door.rotation.y; jail.door.rotation.y = jailInmate === 'free' ? (100 * Math.PI) / 180 : 0; if (shut !== jail.door.rotation.y) { jail.door.updateMatrixWorld(true); physicsNow(); } // (its leaf runs +x from the hinge: +100° swings it out, toward the room's -Z)
  }
  function wardenSay(text, leftMs = 0, totalMs = JAIL.SECONDS * 1000) { // the warden's line; with time: a ring counting down (null text: quiet)
    wardenLine = text ? { text, end: leftMs ? performance.now() + leftMs : 0, total: totalMs, shown: -1 } : null;
    if (!text && jail) { dropBubble(jail.warden.bubble); jail.warden.bubble = null; }
  }
  const WARDEN_TO_CELL = Math.atan2(JAIL.CELL.stand.lx - JAIL.WARDEN.lx, JAIL.CELL.stand.lz - JAIL.WARDEN.lz);
  function stepJail(now) {
    if (!jail || mySpace !== 'jail') return;
    { /* (361 문제 기록 a6797d63 「체납자로부터 몸을 돌리고 있어서 뒤통수만」: while I am the one in the cell he turns to it, eased; else to his desk) */
      const w = jail.warden; const want = jailInmate === true ? WARDEN_TO_CELL : JAIL.WARDEN.yaw; let d = want - w.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 1e-3) { const y = w.root.rotation.y + d * Math.min(1, ((now - (jail.turnAt || now)) / 1000) * 4); w.root.rotation.y = Math.atan2(Math.sin(y), Math.cos(y)); w.home.yaw = worldYaw(w.root); } jail.turnAt = now; }
    if (!wardenLine) return;
    const w = jail.warden; const left = wardenLine.end ? Math.max(0, wardenLine.end - now) : null; const step = left === null ? 0 : Math.ceil(left / 250);
    if (step !== wardenLine.shown || !w.bubble) { wardenLine.shown = step; dropBubble(w.bubble); w.bubble = bubbleOf(w, wardenLine.text, left === null ? null : left / wardenLine.total); w.bubble.position.y = bubbleY(w); w.bubble.userData.until = Infinity; w.root.add(w.bubble); }
  }
  doors['jail:exit'] = { ...JAIL.world(JAIL.ROOM.exit.lx, JAIL.ROOM.exit.lz), name: '나가기' };
  doors['jail:board'] = { ...JAIL.world(-5.6, -0.5), name: '오늘의 반성문' };
  if (doors.jail) { doors.jail.mapName = '구치소'; doors.jail.name = '구치소 들어가기'; }

  // v1.10.320 섬 증권거래소 안 (IslandExchange, assets 118b·119): its room far off like the 구치소's (turned half round) -- one
  // board (the thirty companies drawn on its screen from the server's view; SPACE before it opens the trade window), the small
  // counter and 테드 창 behind it (his own model, at work only, now and then his arms folded; a short dry line when spoken to).
  // The outside model's screen over the door shows the same board.
  const EX = globalThis.IslandExchange; let exchange = null; let stocksBoard = null; let stocksTex = null;
  const exchangeRoom = { ROOM: EX.ROOM, clamp: (x, z) => EX.clamp(x, z) };
  function stocksTexture() {
    if (stocksTex) return stocksTex; const c = document.createElement('canvas'); c.width = 2400; c.height = 1000;
    stocksTex = new THREE.CanvasTexture(c); stocksTex.flipY = false; stocksTex.colorSpace = THREE.SRGBColorSpace; paintStocks(); return stocksTex;
  }
  function paintStocks() {
    if (!stocksTex) return; const c = stocksTex.image; const x = c.getContext('2d'); const v = stocksBoard;
    x.fillStyle = '#0f1830'; x.fillRect(0, 0, c.width, c.height); x.textBaseline = 'middle'; x.textAlign = 'left';
    x.font = '800 56px system-ui, sans-serif'; x.fillStyle = '#ffd34d'; x.fillText(`섬 증권거래소 · ${v ? (v.open ? '장 열림' : '장 닫힘 · 오전 9시~오후 11시') : '시세 받는 중'}`, 36, 52);
    { const nw = v?.news?.[0]; if (nw) { /* (102A 섬 소식: the latest, once its hour's price is up -- right of the title, shortened to fit) */
      x.font = '700 40px system-ui, sans-serif'; x.textAlign = 'right'; x.fillStyle = nw.pct >= 0 ? '#ff7d7d' : '#6fb0ff'; let t = `📰 ${nw.name}, ${nw.line} ${nw.pct >= 0 ? '▲' : '▼'}${Math.abs(nw.pct)}%`;
      while (x.measureText(t).width > c.width * 0.5 && t.length > 12) t = `${t.slice(0, t.length - 3)}…`; x.fillText(t, c.width - 36, 54); x.textAlign = 'left'; } }
    const list = (v?.companies || []).slice(0, 30); const colW = c.width / 3; const rowH = (c.height - 110) / 10;
    list.forEach((co, i) => {
      const X = Math.floor(i / 10) * colW + 30; const Y = 110 + (i % 10) * rowH + rowH / 2; const name = co.name.length > 8 ? `${co.name.slice(0, 7)}…` : co.name;
      x.font = '600 42px system-ui, sans-serif'; x.textAlign = 'left';
      if (co.status === 'gone') { x.fillStyle = '#69728c'; x.fillText(`${name} · 상장 폐지`, X, Y); return; }
      const ch = co.prevClose ? ((co.price - co.prevClose) / co.prevClose) * 100 : 0;
      x.fillStyle = co.status === 'cleanup' ? '#f0a35c' : '#e8ecf5'; x.fillText(name, X, Y);
      x.textAlign = 'right'; x.fillStyle = '#ffffff'; x.fillText(Number(co.price).toLocaleString('ko-KR'), X + colW - 230, Y);
      x.fillStyle = ch > 0 ? '#ff6b6b' : ch < 0 ? '#5aa9ff' : '#c9ced8'; x.fillText(`${ch > 0 ? '▲' : ch < 0 ? '▼' : '–'}${Math.abs(ch).toFixed(1)}%`, X + colW - 50, Y);
    });
    stocksTex.needsUpdate = true;
  }
  function fitStockScreen(root) { const sc = root.getObjectByName('board_screen'); if (!sc) return; sc.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ map: stocksTexture(), toneMapped: false }); }); }
  function setStocksBoard(v) { stocksBoard = v || null; paintStocks(); }
  function buildExchange() {
    if (exchange) return exchange;
    const g = new THREE.Group(); g.position.set(EX.ROOM.x, EX.ROOM.y, EX.ROOM.z); g.rotation.y = Math.PI; scene.add(g);
    mesh(new THREE.BoxGeometry(60, 0.2, 60), mat(0x2a2f3a), 0, -0.4, 0, g); // the dark around it
    const room = new THREE.Group(); g.add(room); const standIn = new THREE.Group(); room.add(standIn); const wall = mat(0xf1e6cf);
    mesh(new THREE.BoxGeometry(10.2, 0.2, 8.2), mat(0x9a7b5a), 0, -0.1, 0, standIn); mesh(new THREE.BoxGeometry(10.2, 4.4, 0.3), wall, 0, 2.2, 4.1, standIn); for (const sd of [-1, 1]) mesh(new THREE.BoxGeometry(0.3, 4.4, 8.2), wall, sd * 5.1, 2.2, 0, standIn);
    const geo = new THREE.PlaneGeometry(6.0, 2.5); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i += 1) uv.setY(i, 1 - uv.getY(i)); /* (the canvas not flipped, as the model's screen) */
    const screen = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: stocksTexture(), toneMapped: false })); screen.position.set(0, 2.4, 3.55); screen.rotation.y = Math.PI; standIn.add(screen);
    mesh(new THREE.BoxGeometry(1.1, 1.05, 0.5), mat(0x2c3a66), EX.CLERK.lx, 0.52, EX.CLERK.lz - 0.75, standIn); // (the small counter)
    assets.attach('stocks.room', room, standIn, (entry) => { if (!entry) return; fitStockScreen(room); const front = room.getObjectByName('front_wall'); if (front) front.visible = false; }); // (the door's wall toward the camera: not drawn, as the other rooms have none)
    const t = makeCharacter({ shirt: 0x24305a, hair: 0x1f1a17, skin: 0xffdcbc }); t.root.position.set(EX.CLERK.lx, 0, EX.CLERK.lz); t.root.rotation.y = EX.CLERK.yaw; g.add(t.root);
    assets.dress(['character.walker.ted_work', 'character.npc'], t); t.headTop = 2.4; t.resident = 'ted'; t.root.userData.resident = 'ted';
    const at = EX.world(EX.CLERK.lx, EX.CLERK.lz); t.home = { x: at.x, z: at.z, yaw: worldYaw(t.root), id: 'exchange:clerk' };
    counterKeepers.push({ id: 'exchange:clerk', k: t, spot: () => EX.world(EX.TALK.lx, EX.TALK.lz) }); npcs.push(t);
    for (const [lx, lz] of [[-2.5, -1], [2.5, -1], [0, 2]]) { const light = new THREE.PointLight(0xfff1d6, 12, 12, 1.2); light.position.set(lx, 3.6, lz); g.add(light); }
    const lid = roomLid(g, { w: 10.2, d: 8.2 }, 0xf1e6cf, EX.ROOM.exit.lx, { H: 4.4 });
    exchange = { group: g, ted: t, lid, nextArms: performance.now() + 9000 }; buildDenDoor(); /* (1.10.341: the bookcase) */
    return exchange;
  }
  function tedSay(text) { if (!exchange || !text) return; const t = exchange.ted; dropBubble(t.bubble); t.bubble = bubbleOf(t, text, null); t.bubble.position.y = bubbleY(t); t.bubble.userData.until = Infinity; t.root.add(t.bubble); exchange.quietAt = performance.now() + 4500; }
  function stepExchange(now) {
    if (!exchange || mySpace !== 'exchange') return; const t = exchange.ted;
    if (t.bubble && exchange.quietAt && now > exchange.quietAt) { dropBubble(t.bubble); t.bubble = null; exchange.quietAt = 0; }
    if (now > exchange.nextArms) { exchange.nextArms = now + 14000 + Math.random() * 10000; t.anim?.play?.('armsCrossed'); } // (now and then, his arms folded)
  }
  doors['exchange:exit'] = { ...EX.world(EX.ROOM.exit.lx, EX.ROOM.exit.lz), name: '나가기' };
  doors['exchange:board'] = { ...EX.world(EX.BOARD.lx, EX.BOARD.lz), name: '시세 보드' };
  doors['exchange:clerk'] = { ...EX.world(EX.TALK.lx, EX.TALK.lz), name: '테드 창' };
  if (doors.stocks) { doors.stocks.mapName = '섬 증권거래소'; doors.stocks.name = '섬 증권거래소 들어가기'; }

  // 1.10.341 지하 도박장 (IslandDen -- public/plaza/island-den-room.js; assets 147 den-v1; notes underground-den-20261116): the bookcase
  // in the 증권거래소's room (its leaf opens for one who said the day's word to 테드), the room below (its own, far off, turned half
  // round as the others; its front wall, stairs and low ceiling not drawn from the room camera), its four tables played by the
  // server's draws (the dice rolled, the card turned, the wheel and ball, the reels and the lever), the lamps that flicker before a
  // raid; on the island: the day's note on its bench, and a raid -- 마루 and the three clerks walking from the 관공서 to the exchange and
  // back by the server's times, the 관공서's 「잠시 자리 비움」 at its door, 마루 off his gate
  const DEN = globalThis.IslandDen; let den = null; let denRaidV = null; let denOpen = false; let denDoorV = null; let denNoteV = null; let raidCrew = null; let awaySign = null;
  const denRoom = { ROOM: DEN.ROOM, clamp: (x, z) => DEN.clamp(x, z) };
  function buildDenDoor() {
    if (denDoorV || !exchange) return denDoorV;
    const holder = new THREE.Group(); holder.position.set(DEN.DOOR.lx, 0, DEN.DOOR.lz); holder.rotation.y = DEN.DOOR.yaw; exchange.group.add(holder);
    const fb = new THREE.Group(); mesh(new THREE.BoxGeometry(1.4, 2.4, 0.4), mat(0x5a3d26), 0, 1.2, 0, fb); holder.add(fb);
    denDoorV = { holder, leaf: null, leaf0: 0, open: 0 };
    assets.attach('den.secret_door', holder, fb, (entry) => { denDoorV.leaf = entry ? holder.getObjectByName('leaf') : null; denDoorV.leaf0 = denDoorV.leaf?.rotation.y ?? 0; const pass = holder.getObjectByName('passage'); if (pass) pass.visible = denOpen; });
    return denDoorV;
  }
  function setDenDoor(open) {
    denOpen = Boolean(open);
    if (denOpen) doors['den:door'] = { ...EX.world(DEN.DOOR.stand.lx, DEN.DOOR.stand.lz), name: '책장 · 아래로' }; else delete doors['den:door'];
    const pass = denDoorV?.holder.getObjectByName('passage'); if (pass) pass.visible = denOpen;
  }
  function stepDenDoor(dt) { if (!denDoorV?.leaf) return; const want = denOpen ? 1 : 0; denDoorV.open += Math.sign(want - denDoorV.open) * Math.min(Math.abs(want - denDoorV.open), dt * 1.6); denDoorV.leaf.rotation.y = denDoorV.leaf0 - (95 * Math.PI / 180) * denDoorV.open; }
  // the room below
  const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  function cardTexture(rank) { const c = document.createElement('canvas'); c.width = 128; c.height = 180; const g = c.getContext('2d'); g.fillStyle = '#f7f1e3'; g.fillRect(0, 0, 128, 180); g.fillStyle = rank % 2 ? '#a31f2b' : '#1d1d24'; g.font = '800 72px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(RANKS[rank] || '?', 64, 92); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; textures.push(t); return t; }
  function faceCard(node, rank) { if (!node) return; node.traverse((o) => { if (!o.isMesh) return; for (const [i, m] of [].concat(o.material).entries()) if (m?.name === 'card_face') { const own = m.userData.own ? m : Object.assign(m.clone(), { name: 'card_face' }); own.userData.own = true; own.map = cardTexture(rank); own.needsUpdate = true; if (Array.isArray(o.material)) o.material[i] = own; else o.material = own; } }); }
  function buildDen() {
    if (den) return den;
    const g = new THREE.Group(); g.position.set(DEN.ROOM.x, DEN.ROOM.y, DEN.ROOM.z); g.rotation.y = Math.PI; scene.add(g);
    mesh(new THREE.BoxGeometry(60, 0.2, 60), mat(0x15121a), 0, -0.4, 0, g);
    const room = new THREE.Group(); g.add(room); const standIn = new THREE.Group(); room.add(standIn); const wall = mat(0x3a2a2a);
    mesh(new THREE.BoxGeometry(9.2, 0.2, 7.2), mat(0x2b2230), 0, -0.1, 0, standIn); mesh(new THREE.BoxGeometry(9.2, 2.8, 0.3), wall, 0, 1.4, 3.6, standIn); for (const sd of [-1, 1]) mesh(new THREE.BoxGeometry(0.3, 2.8, 7.2), wall, sd * 4.6, 1.4, 0, standIn);
    const lamps = [];
    assets.attach('den.room', room, standIn, (entry) => { lamps.length = 0; if (!entry) return; for (const nm of ['front_wall', 'stairs', 'ceiling']) { const o = room.getObjectByName(nm); if (o) o.visible = false; } room.traverse((o) => { for (const m of [].concat(o.material || [])) if (m?.name === 'lamp' && !lamps.includes(m)) { m.emissive?.set(0xffc77a); lamps.push(m); } }); });
    const tables = DEN.TABLES.map((t) => { const h = new THREE.Group(); h.position.set(t.lx, 0, t.lz); room.add(h); const fb = new THREE.Group(); mesh(new THREE.BoxGeometry(t.id === 'slots' ? 0.7 : 1.4, t.id === 'slots' ? 1.6 : 0.9, t.id === 'slots' ? 0.6 : 0.9), mat(0x1f4a2e), 0, t.id === 'slots' ? 0.8 : 0.45, 0, fb); h.add(fb);
      const rec = { t, h, nodes: {} }; assets.attach(t.model, h, fb, (entry) => { rec.nodes = {}; if (!entry) return; h.traverse((o) => { if (o.name) { rec.nodes[o.name] = o; o.userData.r0 ||= o.rotation.clone(); o.userData.p0 ||= o.position.clone(); } }); if (t.id === 'hilo') { faceCard(rec.nodes.card_face_shown, den?.shown || 7); } }); return rec; });
    for (const [lx, lz] of [[-2.5, -1], [2, 1], [-2.5, 2.5]]) { const light = new THREE.PointLight(0xffc77a, 9, 10, 1.4); light.position.set(lx, 2.4, lz); g.add(light); }
    if (DEN.BAR) signboard('plaque', '칩 바꾸기 · 지갑 전부를 칩으로', g, DEN.BAR.NOTE.lx, DEN.BAR.top, DEN.BAR.NOTE.lz, -Math.PI / 2, { scale: 0.7, colors: ['#f3e6c4', '#3b2410'] }); /* (1.10.350: no bartender yet -- the counter's 안내 종이) */
    const lid = roomLid(g, { w: 9.2, d: 7.2 }, 0x3a2a2a, DEN.ROOM.exit.lx, { H: 2.8 });
    den = { group: g, tables, lamps, lid, anims: [], shown: 7 };
    return den;
  }
  doors['den:exit'] = { ...DEN.world(DEN.ROOM.exit.lx, DEN.ROOM.exit.lz), name: '계단 · 올라가기' };
  DEN.TABLES.forEach((t, k) => { doors[`den:table:${k}`] = { ...DEN.world(t.spot.lx, t.spot.lz), name: `${t.name} · 하기` }; });
  if (DEN.BAR) doors['den:bar'] = { ...DEN.world(DEN.BAR.stand.lx, DEN.BAR.stand.lz), name: '바 카운터 · 칩 바꾸기' }; /* (1.10.350 사용자 「안쪽 바텐더에게」) */
  function denTween(node, axis, to, ms, delay = 0, kind = 'rotation') { if (!node || !den) return; den.anims.push({ node, axis, kind, from: node[kind][axis], to, t0: performance.now() + delay, ms }); }
  // a play's draw shown on its table (the server's outcome): the dice tumbling, the card turned, the wheel and its ball, the reels
  function denShow(k, game, o) {
    const rec = den?.tables[k]; if (!rec) return; const N = rec.nodes; const r0 = (nd) => nd?.userData.r0 || nd?.rotation;
    if (game === 'dice') { const cup = N.cup; if (cup) { denTween(cup, 'y', (cup.userData.p0?.y ?? cup.position.y) + 0.25, 250, 0, 'position'); denTween(cup, 'y', cup.userData.p0?.y ?? cup.position.y, 300, 900, 'position'); } (o.dice || []).forEach((v, i) => { const d = N[`die_${i}`]; const e = DEN.RESULTS.dice[i]?.[v - 1]; if (!d || !e) return; d.rotation.set(0, 0, 0); denTween(d, 'x', e[0] + Math.PI * 6, 900, 150); denTween(d, 'y', e[1] + Math.PI * 2, 900, 150); denTween(d, 'z', e[2] + Math.PI * 4, 900, 150); }); } /* (1.10.342 147b: each die's own rotation with that face up) */
    if (game === 'hilo') { const c = N.card_flip; faceCard(N.card_face_flip, o.next); if (c) { c.rotation.z = r0(c).z; denTween(c, 'z', r0(c).z + Math.PI, 600, 100); } setTimeout(() => { faceCard(N.card_face_shown, o.next); if (c) c.rotation.z = r0(c).z; if (den) den.shown = o.next; }, 1800); }
    if (game === 'roulette') { /* (1.10.342 147b: pocket n at the wheel's turn + POCKETS[n]; the ball spun the other way onto it, then in from its track) */
      const w = N.roulette_wheel; const b = N.roulette_ball; const R = DEN.RESULTS; if (!w || !b) return; const p0 = b.userData.p0 || b.position.clone();
      const wEnd = w.rotation.y + Math.PI * 6 + Math.random() * Math.PI * 2; const bEnd = wEnd + R.pockets[o.n] - Math.PI * 10;
      b.position.copy(p0); denTween(w, 'y', wEnd, 2600); denTween(b, 'y', bEnd, 2600);
      denTween(b, 'x', p0.x + R.ball.dr * Math.cos(bEnd), 350, 2450, 'position'); denTween(b, 'y', p0.y + R.ball.dy, 350, 2450, 'position'); denTween(b, 'z', p0.z - R.ball.dr * Math.sin(bEnd), 350, 2450, 'position');
    }
    if (game === 'slots') { const lever = N.lever; if (lever) { denTween(lever, 'x', r0(lever).x + 40 * Math.PI / 180, 200); denTween(lever, 'x', r0(lever).x, 300, 300); } (o.reels || []).forEach((s, i) => { const rl = N[`reel_${i}`]; if (!rl) return; rl.rotation.x = r0(rl).x; denTween(rl, 'x', r0(rl).x - Math.PI * 2 * (3 + i) - s * Math.PI / 3, 1200 + i * 400, 200); }); }
  }
  function setDenShown(rank) { if (!den) return; den.shown = rank; const h = den.tables.find((t) => t.t.id === 'hilo'); if (h) faceCard(h.nodes.card_face_shown, rank); }
  function stepDen(now) {
    if (!den || mySpace !== 'den') return;
    den.anims = den.anims.filter((a) => { if (now < a.t0) return true; const k = Math.min(1, (now - a.t0) / a.ms); const e = 1 - (1 - k) ** 3; a.node[a.kind][a.axis] = a.from + (a.to - a.from) * e; return k < 1; });
    const sn = viewNow(); const flick = denRaidV && sn >= denRaidV.hintAt && sn < denRaidV.searchEnd; /* (141A: before they come down) */
    for (const m of den.lamps) m.emissiveIntensity = flick ? (Math.random() < 0.35 ? 0.15 : 1.1) : 1;
  }
  // the day's note on its bench (the island), read with SPACE
  function setDenNote(spot) {
    if (denNoteV) { scene.remove(denNoteV); denNoteV = null; } delete doors['den:note'];
    if (!spot) return; const g = new THREE.Group(); g.position.set(spot.x, heightAt(spot.x, spot.z) + 0.47, spot.z); g.rotation.y = (spot.x * 7 + spot.z * 3) % (Math.PI * 2); scene.add(g);
    const fb = new THREE.Group(); mesh(new THREE.BoxGeometry(0.1, 0.02, 0.14), mat(0xf4ecd8), 0, 0.01, 0, fb); g.add(fb); assets.attach('den.note_code', g, fb); denNoteV = g;
    const front = Number.isFinite(spot.yaw) ? 0.9 : 0; doors['den:note'] = { x: spot.x + Math.sin(spot.yaw || 0) * front, z: spot.z + Math.cos(spot.yaw || 0) * front, name: '접힌 쪽지' }; /* (1.10.342 dalmaru-walk: before the bench -- the seat is inside its circle) */
  }
  // a raid on the island, by the server's times
  const CREW = [['mayor', 23], ['clerk:civil', 24], ['clerk:tax', 25], ['clerk:bank', 26]];
  function setDenRaid(v) {
    denRaidV = v && Array.isArray(v.path) && v.path.length > 1 ? v : null;
    if (denRaidV && !raidCrew) raidCrew = CREW.map(([post, rn]) => { const c = makeCharacter({ shirt: 0x24305a, hair: 0x1f1a17, skin: 0xffdcbc }); dressResident(c, post); c.resident = rn; c.root.visible = false; scene.add(c.root); return c; });
    if (!awaySign) { const t = globalThis.IslandTerrain; const w = t.townhallWorld ? t.townhallWorld(DEN.SIGN.lx, DEN.SIGN.lz) : null; if (w) { awaySign = new THREE.Group(); awaySign.position.set(w.x, heightAt(w.x, w.z), w.z); awaySign.rotation.y = (t.TOWNHALL?.ry || 0) + DEN.SIGN.yaw; const fb = new THREE.Group(); mesh(new THREE.BoxGeometry(0.42, 1.13, 0.06), mat(0xe9dcc0), 0, 0.57, 0, fb); awaySign.add(fb); assets.attach('den.sign_away', awaySign, fb); scene.add(awaySign); } }
    if (awaySign) awaySign.visible = Boolean(denRaidV);
  }
  function pathAt(path, d) { let left = d; for (let i = 1; i < path.length; i += 1) { const a = path[i - 1]; const b = path[i]; const l = Math.hypot(b.x - a.x, b.z - a.z); if (left <= l || i === path.length - 1) { const k = l ? Math.min(1, Math.max(0, left / l)) : 1; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.x - a.x, b.z - a.z) }; } left -= l; } return { x: path[0].x, z: path[0].z, yaw: 0 }; }
  function stepRaid(dt) {
    const v = denRaidV; const on = Boolean(v) && mySpace === 'island'; const sn = viewNow(); const active = v && sn < v.end;
    if (yard?.mayor?.root) yard.mayor.root.visible = !active; /* (122A: no one at the 관공서) */
    if (active) delete doors.mayor; else if (yard?.door && !doors.mayor) doors.mayor = yard.door;
    if (!raidCrew) return;
    let len = 0; if (v) for (let i = 1; i < v.path.length; i += 1) len += Math.hypot(v.path[i].x - v.path[i - 1].x, v.path[i].z - v.path[i - 1].z);
    raidCrew.forEach((c, i) => {
      if (!on || !active) { c.root.visible = false; return; }
      const walkMs = v.arrive - v.start; let d; let back = false;
      if (sn < v.arrive) d = ((sn - v.start) / walkMs) * len - i * 1.3; else if (sn < v.searchEnd) d = null; else { back = true; d = len - ((sn - v.searchEnd) / walkMs) * len - i * 1.3; }
      if (d === null || d < 0 || d > len) { c.root.visible = false; return; } /* (inside the exchange while they search) */
      const p = pathAt(v.path, d); c.root.visible = true; c.root.position.set(p.x, heightAt(p.x, p.z), p.z); c.targetYaw = back ? p.yaw + Math.PI : p.yaw; animate(c, dt, true, (len / walkMs) * 1000);
    });
  }

  // v1.10.231 M 박물관 전시관 (IslandMuseum, assets 74): its room far off like the 구치소's (turned half round) -- the hall
  // (its front wall cut away like the 구치소's, or from the door it hid the room), the big tank of the sea's fish, a wall
  // tank for each river fish, a case for each insect and the glass dome the butterflies and dragonflies fly in, the curator
  // behind his desk; only what was given is in its tank or case (an empty one water or glass only), each slot's plaque
  // its words (IslandMuseum.plaqueText). A phone at its lowest quality keeps eight fish in the big tank.
  const MUS = globalThis.IslandMuseum; let museum = null; let museumData = null;
  const museumRoom = { ROOM: MUS.ROOM, clamp: (x, z) => MUS.clamp(x, z) };
  // v1.10.254 박물관 나누기 (docs/museum-wings-20261104.md): three rooms, each its own group far apart -- only the one I am in drawn
  // (and the people in it: the others' rooms are someone else's view)
  function buildMuseum() {
    if (museum) return museum;
    const g = new THREE.Group(); scene.add(g); const rooms = {};
    for (const [id, RR] of Object.entries(MUS.ROOMS)) { const r = new THREE.Group(); r.position.set(RR.x, RR.y, RR.z); r.rotation.y = Math.PI; g.add(r); mesh(new THREE.BoxGeometry(90, 0.2, 90), mat(0x2a2f3a), 0, -0.4, 0, r); rooms[id] = r; } // (the dark around each)
    const put = (id, lx, y, lz, yaw, stand, parent, onSwap = null) => { const root = new THREE.Group(); root.position.set(lx, y, lz); root.rotation.y = yaw; parent.add(root); const fallback = new THREE.Group(); root.add(fallback); stand?.(fallback); assets.attach(id, root, fallback, onSwap ? () => onSwap(root) : null); return root; };
    // (총괄 254 검토 1) each room's own walls the full height, its colour, a band at the top and a skirting (the insect hall's
    // grass to 1 m); a doorway an opening in them. Not lowered for the camera: a piece between the camera and me fades
    const fadeWalls = [];
    const wallLine = (parent, room, { len, h, x, z, alongX, col, band, foot = band, footH = 0.22, door = null }) => {
      const T = 0.3; const at = door?.at ?? 0; const dw = door ? 2.05 : 0; const dh = door ? 3.35 : 0;
      const pieces = door ? [[-len / 2, at - dw / 2, 0, h], [at + dw / 2, len / 2, 0, h], [at - dw / 2, at + dw / 2, dh, h]] : [[-len / 2, len / 2, 0, h]]; const lineMats = [];
      for (const [u0, u1, y0, y1] of pieces) {
        const u = (u0 + u1) / 2; const lu = u1 - u0; if (lu < 0.01) continue; const mats = lineMats;
        const box = (c, y, hh, t) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, transparent: true, opacity: 1 }); mats.push(m); const geo = alongX ? new THREE.BoxGeometry(lu, hh, t) : new THREE.BoxGeometry(t, hh, lu); return mesh(geo, m, alongX ? x + u : x, y, alongX ? z : z + u, parent); };
        box(col, (y0 + y1) / 2, y1 - y0, T);
        box(band, y1 - 0.11, 0.22, T + 0.08); /* (the band at the top) */ if (y0 === 0) box(foot, footH / 2, footH, T + 0.04); /* (the skirting) */
      }
      const nx = alongX ? 0 : -Math.sign(x); const nz = alongX ? -Math.sign(z) : 0; /* (inward, room-local) */
      fadeWalls.push({ room, mats: lineMats, parent, lx: alongX ? 0 : x + nx * T / 2, lz: alongX ? z + nz * T / 2 : 0, nx, nz });
    };
    // (총괄 231 검토 2·3) what is drawn above a height goes, on the room's own copy of a model's solid material (water and glass
    // stay): the wing walls by the old arches kept 1.2 m high (from the camera above they hid me), and the lids of the tanks and
    // cases (from above the big tank was a table) -- the water's own top shows. test: GLSL on vCutW (world) and vCutL (the hall)
    const cutAbove = (root, test, key) => root.traverse((o) => {
      if (!o.isMesh || o.userData[key]) return; o.userData[key] = true;
      o.material = [].concat(o.material).map((m) => { if (m.transparent) return m; const c = m.clone(); const before = m.onBeforeCompile;
        c.onBeforeCompile = (sh, r) => { before?.call(c, sh, r); sh.uniforms.uMusRoom = { value: new THREE.Vector3(MUS.ROOM.x, MUS.ROOM.y, MUS.ROOM.z) };
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;').replace('#include <project_vertex>', '#include <project_vertex>\nvCutW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;\nuniform vec3 uMusRoom;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n{ vec3 vCutL = vec3(uMusRoom.x - vCutW.x, vCutW.y - uMusRoom.y, uMusRoom.z - vCutW.z); if (${test}) discard; }`); };
        c.customProgramCacheKey = () => `${m.customProgramCacheKey?.() || ''}:${key}`; c.side = THREE.DoubleSide; return c; });
      if (o.material.length === 1) o.material = o.material[0];
    });
    const plaster = mat(0xefe6d6); const navy = mat(0x2f4a63); const water = new THREE.MeshStandardMaterial({ color: 0x8fd0e6, transparent: true, opacity: 0.32, depthWrite: false }); const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false });
    const slots = new Map(); // itemId -> { plaque holder, its board size, the swimmer or the insect, where it moves }
    const plaqueAt = (parent, x, y, z, w, h) => { const p = new THREE.Group(); p.position.set(x, 0, 0); parent.add(p); return { p, w, h, y, z }; };
    const wallTank = (s, parent) => put('museum.tank_wall', s.lx, 0, s.lz, s.yaw, (f) => { mesh(new THREE.BoxGeometry(2, 0.7, 0.9), navy, 0, 0.35, 0, f); mesh(new THREE.BoxGeometry(1.85, 1.1, 0.75), water, 0, 1.33, 0, f); }, parent, (r) => cutAbove(r, 'vCutL.y > 1.875', 'lidCut'));
    const insectCase = (s, parent) => put('museum.insect_case', s.lx, 0, s.lz, s.yaw, (f) => { mesh(new THREE.BoxGeometry(0.9, 0.85, 0.9), mat(0x9c744c), 0, 0.425, 0, f); mesh(new THREE.BoxGeometry(0.84, 0.75, 0.84), glass, 0, 1.3, 0, f); }, parent, (r) => cutAbove(r, 'vCutL.y > 1.67', 'lidCut'));
    // ---- the hall (assets 74's room, its wings cut away at |lx| 4.75: their side walls, by the old arches, now its own) ----
    const R = MUS.ROOM; const H = rooms.hall; const HH = MUS.HALL_HALF;
    const room = new THREE.Group(); H.add(room); const roomStandIn = new THREE.Group(); room.add(roomStandIn);
    mesh(new THREE.BoxGeometry(HH * 2 + 0.4, 0.2, R.d), mat(0xb98f62), 0, -0.1, 0, roomStandIn); mesh(new THREE.BoxGeometry(HH * 2 + 0.4, 4.2, 0.3), plaster, 0, 2.1, R.d / 2, roomStandIn); for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.3, 1.2, R.d), plaster, s * HH, 0.6, 0, roomStandIn);
    const clips = [new THREE.Plane(new THREE.Vector3(0, 0, -1), R.z + R.d / 2 - 0.2) /* the front, as the 구치소's */, new THREE.Plane(new THREE.Vector3(1, 0, 0), -(R.x - (HH + 0.25))), new THREE.Plane(new THREE.Vector3(-1, 0, 0), R.x + HH + 0.25) /* the wings */];
    const clipHall = () => room.traverse((o) => { if (!o.isMesh || o.userData.clipped) return; o.userData.clipped = true; o.material = [].concat(o.material).map((m) => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = () => `${m.customProgramCacheKey?.() || ''}:clipHall`; c.clippingPlanes = clips; c.clipShadows = true; return c; }); if (o.material.length === 1) o.material = o.material[0]; });
    assets.attach('museum.hall', room, roomStandIn, () => { clipHall(); cutAbove(room, 'abs(abs(vCutL.x) - 4.5) < 0.3 && vCutL.y > 1.2', 'wingCut'); });
    const hallWall = { h: 4.2, col: 0xf1e6cf, band: 0x8a6a48 };
    for (const s of [-1, 1]) wallLine(H, 'hall', { ...hallWall, len: R.d, x: s * (HH - 0.1 + 0.15), z: 0, alongX: false, door: { at: 0 } }); /* (the side doorways') */
    wallLine(H, 'hall', { ...hallWall, len: HH * 2 + 0.3, x: 0, z: -(R.d / 2 - 0.1 + 0.15), alongX: true, door: { at: MUS.ROOM.exit.lx } }); /* (the front: the way out) */
    // the curator's desk (its little board 「기증 창구」), three benches, the board by the door (전시 n/46), four plants
    const desk = put('museum.curator_desk', MUS.DESK.lx, 0, MUS.DESK.lz, 0, (f) => mesh(new THREE.BoxGeometry(3.4, 1.0, 0.6), mat(0xb98f62), 0, 0.5, 0, f), H);
    const deskBoard = boardText('기증 창구', 0.6, 0.3, 1.6, 0.245); deskBoard.position.x = -0.9; desk.add(deskBoard);
    for (const b of MUS.BENCHES) put('museum.bench', b.lx, 0, b.lz, b.yaw, (f) => mesh(new THREE.BoxGeometry(1.8, 0.5, 0.45), mat(0x8f3b34), 0, 0.25, 0, f), H);
    for (const p of MUS.PLANTS) { const pot = new THREE.Group(); pot.position.set(p.lx, 0, p.lz); H.add(pot); mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.45, 12), mat(0xa0613a), 0, 0.225, 0, pot); mesh(new THREE.SphereGeometry(0.42, 12, 8), mat(0x5f8f4a), 0, 0.85, 0, pot); }
    const board = new THREE.Group(); board.position.set(MUS.BOARD.lx, 0, MUS.BOARD.lz); H.add(board);
    mesh(new THREE.BoxGeometry(1.3, 1.0, 0.08), mat(0x7a5a3a), 0, 1.35, 0, board); mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), mat(0x7a5a3a), 0, 0.45, 0, board);
    const curatorLook = { shirt: 0x5f7f4f, hair: 0x8f8a80, skin: 0xffdcbc, hat: 0x6b5a44 }; const curator = makeCharacter(curatorLook); curator.root.position.set(MUS.CURATOR.lx, 0, MUS.CURATOR.lz); curator.root.rotation.y = MUS.CURATOR.yaw; H.add(curator.root);
    if (!dressPost(curator, 'museum')) { assets.dress(['character.npc'], curator); dressUp(curator, { gender: 'male' }, curatorLook); } // (1103 9: the day's 한결·하람·이솔; the table off, 관장: an islander's clothes)
    const at = MUS.world(MUS.CURATOR.lx, MUS.CURATOR.lz); curator.home = { x: at.x, z: at.z, yaw: worldYaw(curator.root), id: 'museum:curator' };
    counterKeepers.push({ id: 'museum:curator', k: curator, spot: () => MUS.world(MUS.TALK.lx, MUS.TALK.lz) }); npcs.push(curator);
    for (const lz of [-4, 3]) { const light = new THREE.PointLight(0xfff1d6, 14, 16, 1.2); light.position.set(0, 3.6, lz); H.add(light); }
    // ---- the aquarium (28 x 18, cool and dim): the sea's big tank, the big fish's behind it, each water's wall ----
    const AR = MUS.AQUA; const A = rooms.aquarium; const deep = mat(0x2f5a66); const tile = mat(0xcfe3e8);
    mesh(new THREE.BoxGeometry(AR.w, 0.2, AR.d), deep, 0, -0.1, 0, A);
    const aquaWall = { h: 3.8, col: 0xa9d3e0, band: 0x2f5a66 }; void tile;
    wallLine(A, 'aquarium', { ...aquaWall, len: AR.w + 0.6, x: 0, z: AR.d / 2 + 0.15, alongX: true }); for (const s of [-1, 1]) wallLine(A, 'aquarium', { ...aquaWall, len: AR.d, x: s * (AR.w / 2 + 0.15), z: 0, alongX: false });
    wallLine(A, 'aquarium', { ...aquaWall, len: AR.w + 0.6, x: 0, z: -(AR.d / 2 - 0.1 + 0.15), alongX: true, door: { at: 0 } });
    const T = MUS.TANK; const tank = put('museum.tank_big', T.lx, 0, T.lz, T.yaw, (f) => { mesh(new THREE.BoxGeometry(6.2, 0.5, 2.6), navy, 0, 0.25, 0, f); mesh(new THREE.BoxGeometry(5.9, 1.6, 2.3), water, 0, 1.42, 0, f); }, A, (r) => cutAbove(r, 'vCutL.y > 2.2', 'lidCut'));
    const rows = [-1, 1].map((side) => { const r = new THREE.Group(); r.rotation.y = side < 0 ? 0 : Math.PI; tank.add(r); return r; });
    MUS.SEA.forEach((sp, k) => { const tp = MUS.tankPlaque(k); slots.set(`fish_${sp}`, { kind: 'tank', sp, k, plaque: plaqueAt(rows[tp.side < 0 ? 0 : 1], tp.x, tp.y, -1.33, 0.52, 0.22), parent: tank, box: T.swim }); });
    for (const r of rows) r.add(boardText('바다', 1.2, 0.3, 0.3, MUS.NAME_Z, ['#dfeef2', '#24505c'])); /* (1.10.340 flicker-signs §3 A: on the model's blank plate) */
    const B = MUS.BIG; const big = put('museum.tank_big', B.lx, 0, B.lz, B.yaw, (f) => { mesh(new THREE.BoxGeometry(6.2, 0.5, 2.6), navy, 0, 0.25, 0, f); mesh(new THREE.BoxGeometry(5.9, 1.6, 2.3), water, 0, 1.42, 0, f); }, A, (r) => cutAbove(r, `vCutL.y > ${(2.2 * B.tall).toFixed(2)}`, 'bigLidCut'));
    big.scale.y = B.tall; const bigSign = boardText('대어 수조', 1.2, 0.3, 0.3 * B.tall, B.lz + MUS.NAME_Z, ['#dfeef2', '#24505c']); bigSign.position.x = B.lx; A.add(bigSign); // (its sign on the room, not the taller tank -- 1.10.340: on its blank plate, as tall as the tank made it)
    { // v1.10.259 the sea's 대어 swim here: a holder at the tank (not the 1.3x tall one -- the fish their own shape), the plaques on its front
      const holder = new THREE.Group(); holder.position.set(B.lx, 0, B.lz); holder.rotation.y = B.yaw; A.add(holder);
      MUS.BIG_SEA.forEach((sp, k) => slots.set(`fish_${sp}`, { kind: 'big', sp, k, plaque: plaqueAt(holder, MUS.bigPlaque(k).x, 0.3, -1.33, 0.7, 0.22), parent: holder, box: B.swim }));
    }
    MUS.FRESH.forEach((sp, k) => { const s = MUS.WALLS[k]; const t = wallTank(s, A); slots.set(`fish_${sp}`, { kind: 'wall', sp, k, plaque: plaqueAt(t, 0, 0.36, -0.48, 0.8, 0.22), parent: t, box: { x: 0.72, z: 0.18, y0: 0.95, y1: 1.65 } }); });
    for (const s of MUS.SPARE_WALLS) wallTank(s, A); // (water and glass: the next fish's)
    for (const w of MUS.WATERS) { const s = MUS.WALL_SIGNS[w.id]; const holder = new THREE.Group(); holder.position.set(s.lx, 0, s.lz); holder.rotation.y = s.yaw; A.add(holder); holder.add(boardText(w.name, 1.6, 0.42, 2.75, -0.02, ['#2f5a66', '#f4fbfd'])); }
    for (const lx of [-8, 0, 8]) { const light = new THREE.PointLight(0xcfeaff, 12, 18, 1.2); light.position.set(lx, 3.4, 1); A.add(light); }
    // ---- the insect hall (18 x 14, warm): a case each, the glass for the next ones, the dome, grass and twigs ----
    const BR = MUS.BUGS; const I = rooms.insects; const wood = mat(0x8a6a48); const warm = mat(0xf2e3c4);
    mesh(new THREE.BoxGeometry(BR.w, 0.2, BR.d), wood, 0, -0.1, 0, I);
    const bugWall = { h: 3.6, col: 0xdcb98a, band: 0x6b4a2e, foot: 0x7d9a52, footH: 1.0 }; void warm;
    wallLine(I, 'insects', { ...bugWall, len: BR.w + 0.6, x: 0, z: BR.d / 2 + 0.15, alongX: true }); for (const s of [-1, 1]) wallLine(I, 'insects', { ...bugWall, len: BR.d, x: s * (BR.w / 2 + 0.15), z: 0, alongX: false });
    wallLine(I, 'insects', { ...bugWall, len: BR.w + 0.6, x: 0, z: -(BR.d / 2 - 0.1 + 0.15), alongX: true, door: { at: 0 } });
    for (const [lx, lz, w, d] of [[-5.5, 2.2, 3.2, 1.6], [5.2, 2.6, 2.6, 1.4], [-4.6, -2.8, 2.4, 1.2], [5.0, -2.4, 2.8, 1.3]]) { const p = mesh(new THREE.PlaneGeometry(w, d), mat(0x7d9a52), lx, 0.012, lz, I); p.rotation.x = -Math.PI / 2; } // (grass)
    for (const [lx, lz, yaw] of [[-5.2, 2.0, 0.4], [5.6, 2.8, -0.7], [-4.2, -2.6, 1.1]]) { const t = mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.4, 6), mat(0x6b4a2e), lx, 0.06, lz, I); t.rotation.set(0, yaw, Math.PI / 2); } // (twigs)
    MUS.INSECTS.forEach((sp, k) => { const c = insectCase(MUS.CASES[k], I); slots.set(`insect_${sp}`, { kind: 'case', sp, k, plaque: plaqueAt(c, 0, 0.5, -0.48, 0.5, 0.18), parent: c }); });
    for (const s of MUS.SPARE_CASES) insectCase(s, I);
    const D = MUS.DOME; const dome = put('museum.butterfly_dome', D.lx, 0, D.lz, D.yaw, (f) => { mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.3, 24), plaster, 0, 0.15, 0, f); mesh(new THREE.SphereGeometry(1.5, 20, 10, 0, TAU, 0, Math.PI / 2), glass, 0, 0.32, 0, f); }, I);
    const domePlaque = plaqueAt(dome, 0, 0.2, -1.6, 0.6, 0.2);
    for (const lx of [-5, 5]) { const light = new THREE.PointLight(0xffd9a0, 12, 14, 1.2); light.position.set(lx, 3.2, 0); I.add(light); }
    for (const [id, s] of slots) { s.plaque.p.userData.museumSlot = id; if (s.kind !== 'tank' && s.kind !== 'big') s.parent.userData.museumSlot = id; } // (v1.10.257: a plaque, a wall tank, a case -- clicked, its 설명)
    g.updateMatrixWorld(true); for (const w of fadeWalls) { w.p = w.parent.localToWorld(new THREE.Vector3(w.lx, 0, w.lz)); w.n = new THREE.Vector3(-w.nx, 0, -w.nz); } /* (the rooms turned half round: the normal too) */
    // (V2: dark wood with spotlights; the hall 4.25 m over its 4.2 walls, the aquarium 5 m for its tall tanks, the insect hall 4.2)
    const lidSpots = (RR) => [-1, 0, 1].flatMap((i) => [-1, 1].map((j) => [i * RR.w / 4, j * RR.d / 4, 0.3, 0.3]));
    const lids = { hall: roomLid(rooms.hall, MUS.ROOMS.hall, 0xf1e6cf, MUS.ROOMS.hall.exit.lx, { H: 4.25, ceil: 0x5a4632, lamps: lidSpots(MUS.ROOMS.hall), lamp: 0xfff1cf }),
      aquarium: roomLid(rooms.aquarium, MUS.ROOMS.aquarium, 0xa9d3e0, MUS.ROOMS.aquarium.exit.lx, { H: 5.0, ceil: 0x3e4a52, lamps: lidSpots(MUS.ROOMS.aquarium), lamp: 0xe8f6ff }),
      insects: roomLid(rooms.insects, MUS.ROOMS.insects, 0xdcb98a, MUS.ROOMS.insects.exit.lx, { H: 4.2, ceil: 0x5a4632, lamps: lidSpots(MUS.ROOMS.insects), lamp: 0xfff1cf }) };
    museum = { group: g, rooms, slots, domePlaque, board, boardFace: null, fadeWalls, flyers: [], shownRoom: null, lids };
    showMuseumRoom();
    if (museumData) setMuseum(museumData);
    return museum;
  }
  function museumCounts() {
    const n = { aquarium: [0, 0], insects: [0, 0] }; for (const x of museumData?.exhibits || []) { const k = x.kind === 'insect' ? 'insects' : 'aquarium'; n[k][1] += 1; if (x.by) n[k][0] += 1; }
    return { aquarium: `물고기 ${n.aquarium[0]} / ${n.aquarium[1]}`, insects: `곤충 ${n.insects[0]} / ${n.insects[1]}` };
  }
  // only the room I am in drawn (its lights with it); called on coming in and each frame inside
  function showMuseumRoom() {
    if (!museum) return; const here = MUS.roomOf(me.root.position.x, me.root.position.z, 3) || 'hall'; if (museum.shownRoom === here) return;
    museum.shownRoom = here; for (const [id, r] of Object.entries(museum.rooms)) r.visible = id === here;
  }
  // a plaque's face (its words changed: a new face)
  function setPlaque(pl, text) { if (pl.face?.userData.boardText === text) return; if (pl.face) dropBoard(pl.face); pl.face = boardText(text, pl.w, pl.h, pl.y, pl.z, ['#fbf6ea', '#3a2a1a']); pl.p.add(pl.face); }
  const swimmerOf = (s) => { const h = new THREE.Group(); s.parent.add(h); if (s.kind === 'big') h.userData.museumSlot = `fish_${s.sp}`; /* (Codex 251-260 #9: each 대어 its own -- they share a holder) */ const f = new THREE.Group(); h.add(f); mesh(new THREE.BoxGeometry(0.06, 0.1, 0.3), mat(0xb8c4cc), 0, 0, 0, f); assets.attach(`fish.${s.sp}`, h, f); h.userData.ph = Math.random() * TAU; return h; };
  function insectIn(parent, sp) { const c = { root: new THREE.Group(), mixer: null, actions: {}, want: 'Rest', now: null, gone: false, play(name) { c.want = name; if (!c.mixer || c.now === name) return; const next = c.actions[name] || c.actions.Rest || c.actions.Crawl; if (!next) return; next.reset().fadeIn(0.15).play(); c.actions[c.now]?.fadeOut(0.15); c.now = name; } }; parent.add(c.root); assets.creature([`insect.${sp}`], c); c.root.userData.ph = Math.random() * TAU; return c; }
  // app.js: what is on show (GET /api/island/museum) -- each slot shown or empty, its plaque; one new since the last a 「톡」
  function setMuseum(d) {
    const before = museumData; museumData = d; if (!museum || !d) return;
    const shown = new Map((d.exhibits || []).map((x) => [x.id, x]));
    let seaShown = 0; const now = performance.now();
    for (const [id, s] of museum.slots) {
      const x = shown.get(id); const on = Boolean(x?.by) && (s.kind !== 'tank' || quality > 0 || (seaShown += 1) <= 8);
      setPlaque(s.plaque, MUS.plaqueText(x?.name || '', x, MUS.BIGS.has(s.sp)));
      if (on && !s.thing) { s.thing = s.kind === 'case' ? insectIn(s.parent, s.sp) : swimmerOf(s); if (s.kind === 'case') s.thing.root.position.set(0, 1.0, 0); if (before) s.pop = now; }
      if (!on && s.thing) { (s.thing.root || s.thing).removeFromParent(); if (s.thing.root) s.thing.gone = true; s.thing = null; }
      if (on && before && x.size !== (before.exhibits || []).find((e) => e.id === id)?.size) s.pop = now; // (a bigger one hung)
    }
    const flyers = MUS.FLYERS.filter((sp) => shown.get(`insect_${sp}`)?.by);
    if (flyers.join() !== museum.flyerIds) { for (const f of museum.flyers) { f.gone = true; f.root.traverse((o) => { if (o.isSkinnedMesh) o.skeleton?.dispose(); }); f.root.removeFromParent(); } /* (1.10.352 §9-2: their bone textures let go) */ museum.flyers = flyers.map((sp) => insectIn(museum.rooms.insects, sp)); museum.flyerIds = flyers.join(); } // (room-local: round the dome)
    setPlaque(museum.domePlaque, `나비 정원\n${flyers.length ? `${flyers.length}종이 날아요` : '아직 기증받지 못했어요'}`);
    if (museum.boardFace) dropBoard(museum.boardFace); museum.boardFace = boardText(`섬 박물관\n전시 ${d.shown}/${d.total}`, 1.15, 0.85, 1.35, -0.045); museum.board.add(museum.boardFace);

  }
  function stepMuseum(now) {
    if (!museum || mySpace !== 'museum') return; const t = now / 1000; showMuseumRoom();
    { const c = camera.position; for (const w of museum.fadeWalls) { if (w.room !== museum.shownRoom) continue; const near = (c.x - w.p.x) * w.n.x + (c.z - w.p.z) * w.n.z < 0; const want = near ? 0.14 : 1; for (const m of w.mats) { if (Math.abs(m.opacity - want) < 0.01) continue; m.opacity += (want - m.opacity) * 0.25; m.depthWrite = m.opacity > 0.98; } } } /* (총괄 254 검토 1: the wall between the camera and me) */
    for (const s of museum.slots.values()) {
      if (!s.thing) continue; const h = s.thing.root || s.thing; const ph = h.userData.ph;
      if (s.kind === 'case') { h.position.y = 1.0 + Math.max(0, Math.sin(t * 0.7 + ph)) * 0.08; h.rotation.y = ph + Math.sin(t * 0.3 + ph) * 0.6; s.thing.play(Math.sin(t * 0.5 + ph) > 0.4 ? 'Crawl' : 'Rest'); }
      else { const b = s.box; const w = s.kind === 'tank' ? 0.18 + (s.k % 5) * 0.03 : 0.35; const x = Math.sin(t * w + ph) * b.x; const z = Math.sin(t * w * 1.7 + ph * 2) * b.z; const y = b.y0 + (b.y1 - b.y0) * (0.5 + 0.5 * Math.sin(t * 0.4 + ph * 3));
        const dx = Math.cos(t * w + ph) * b.x * w; const dz = Math.cos(t * w * 1.7 + ph * 2) * b.z * w * 1.7; h.position.set(x, y, z); h.rotation.y = Math.atan2(-dx, -dz); /* (its front, -Z, the way it swims) */ }
      const pop = s.pop ? (now - s.pop) / 600 : 1; if (pop < 1) h.scale.setScalar(Math.max(0.01, Math.sin(pop * Math.PI * 0.75) / Math.sin(Math.PI * 0.75))); else if (s.pop) { h.scale.setScalar(1); s.pop = 0; }
    }
    museum.flyers.forEach((f, k) => { const a = t * (0.5 + k * 0.07) + f.root.userData.ph; const D = MUS.DOME; f.root.position.set(D.lx + Math.cos(a) * D.r * 0.8, D.y0 + (D.y1 - D.y0) * (0.5 + 0.5 * Math.sin(t * 0.9 + k)), D.lz + Math.sin(a) * D.r * 0.8); f.root.rotation.y = -a; f.play('Fly'); });
  }
  doors['museum:exit'] = { ...MUS.world(MUS.ROOM.exit.lx, MUS.ROOM.exit.lz), name: '나가기' };
  doors['museum:board'] = { ...MUS.world(MUS.BOARD.lx, MUS.BOARD.lz - 0.9), name: '전시 안내판' };
  // (v1.10.254) the ways between the rooms: each by its doorway, 0.9 m in from the wall (SPACE there, or walked through)
  for (const [id, p] of Object.entries(MUS.PASSAGES)) { const inward = p.from === 'hall' ? [Math.sign(p.door.lx) * -0.9, 0] : [0, 0.9]; doors[`museum:go:${id}`] = { ...MUS.worldIn(p.from, p.door.lx + inward[0], p.door.lz + inward[1]), name: p.from === 'hall' ? `${p.sign} 들어가기` : '입구 홀로' }; }
  function setSpace(space, x, z) { // the server moved me (in or out): there at once, the camera with me
    if (placeAim) { const end = placeAim.onEnd; placeTool(null); end?.(); } // (총괄 232 검토: the 배치 도구 never outlives the place it was for)
    mySpace = ['townhall', 'store', 'fashion', 'furniture', 'petshop', 'home', 'jail', 'museum', 'exchange', 'den'].includes(space) ? space : 'island'; quiet(); // (5회차 1: a room's load is not a slow PC)
    if (mySpace === 'home') buildHomeRoom(); else if (homeHere) setHome(null); // (묶음 4: out of a house, its pets go)
    physicsNow(true); physicsWas = null; placeWas.x = NaN; /* (482: a place change -- gc:place) */ indoors = mySpace !== 'island'; openSky = mySpace === 'petshop'; lightKey = null; /* (v1.10.211: the roof under the sky) */ halloweenCheckedAt = -Infinity; // (bugs 9: the weather stays outside; 3회차 18: the black or the sky at once, not up to 5 s later)
    if (mySpace === 'townhall') buildRoom();
    if (mySpace === 'store') buildStore();
    if (mySpace === 'fashion') buildFashion();
    if (mySpace === 'furniture') buildFurniture();
    if (mySpace === 'petshop') buildPetshop();
    if (mySpace === 'jail') buildJail(); else wardenSay(null);
    if (mySpace === 'museum') buildMuseum(); // v1.10.231
    if (mySpace === 'exchange') buildExchange(); // v1.10.320
    if (mySpace === 'den') buildDen(); // 1.10.341
    for (const [space, r] of [['store', store], ['fashion', fashion], ['furniture', furniture], ['petshop', petshop]]) if (r) r.group.visible = mySpace === space; /* (v1.10.211 총괄 검토: floor to floor, the one left stayed drawn -- its dark ground 40 m off showed in the roof's sky) */
    if (petshop) for (const h of petshop.pets.values()) h.c.root.visible = mySpace === 'petshop'; // (the yard's pets stand in the world: only on the 3rd floor)
    // the island is not drawn while I am inside (IDEAS: no terrain, trees or sea in the room) -- only what is drawn now
    // is put away, and comes back as it was; the lights stay (they light the room too), people show by their space
    if (mySpace !== 'island' && !roomHidden.length) { const people = new Set([me.root, ...[...others.values()].map((o) => o.c.root), ...(mySpace === 'home' ? (homeRoomV?.pets || []).map((h) => h.c.root) : [])]); /* (v1.10.232: the house's pets, made just before, stay -- they were hidden till the next placing) */ const here = mySpace === 'store' ? store.group : mySpace === 'fashion' ? fashion.group : mySpace === 'furniture' ? furniture.group : mySpace === 'petshop' ? petshop.group : mySpace === 'home' ? homeRoomV.group : mySpace === 'jail' ? jail.group : mySpace === 'museum' ? museum.group : mySpace === 'exchange' ? exchange.group : mySpace === 'den' ? den.group : room.group; roomHidden = scene.children.filter((o) => o.visible && !o.isLight && o !== here && !people.has(o)); for (const o of roomHidden) o.visible = false; }
    if (mySpace !== 'island' && roomHidden.length) { for (const r of [room, store, furniture, petshop, homeRoomV, jail, museum, exchange, den]) if (r) r.group.visible = r.group === ({ store, furniture, petshop, townhall: room, home: homeRoomV, jail, museum, exchange, den })[mySpace]?.group; } // (from floor to floor: the one I am on)
    if (mySpace === 'island') { for (const o of roomHidden) o.visible = true; roomHidden = []; if (room) room.group.visible = true; if (store) store.group.visible = true; if (furniture) furniture.group.visible = true; if (petshop) petshop.group.visible = true; if (homeRoomV) homeRoomV.group.visible = true; if (jail) jail.group.visible = true; if (museum) museum.group.visible = true; if (exchange) exchange.group.visible = true; if (den) den.group.visible = true; }
    { // (1.10.352 사용자 189A, gpu-weak-audit ⑥: a room I am not in is taken off the scene -- kept in memory, back at once -- so its
      // hundreds of objects are not walked each frame; the one I am in on it)
      const rooms = { townhall: room, store, fashion, furniture, petshop, home: homeRoomV, jail, museum, exchange, den };
      for (const [space, r] of Object.entries(rooms)) { const g = r?.group; if (!g) continue; if (space === mySpace) { if (!g.parent) scene.add(g); } else if (g.parent === scene) scene.remove(g); }
    }
    placeHoldUntil = performance.now() + 8000; placeReadyFrames = 0; placeShapedAt = 0; holdStart(); /* (488) */
    keys.clear(); me.root.position.set(x, spaceFloor(x, z), z); me.targetYaw = mySpace !== 'island' ? Math.PI : me.root.rotation.y; if (mySpace !== 'island' && fpNow()) { camYaw = yawGoal = me.targetYaw - Math.PI; camPitch = pitchGoal = 0; } /* (V1: in the first, in through the door looking into the room) */ else if (mySpace !== 'island') camYaw = yawGoal = me.targetYaw - Math.PI; /* (1.10.423 다듬기 164: the third too -- behind me looking in, me and the first counter in one picture; a phone's view kept its outside turn: the door frame, a wall, the black) */
    if (mySpace !== 'island') me.root.rotation.y = Math.PI;
    placeCamera(true); return true;
  }
  let questDepartureHeld = false;
  function holdQuestDeparture(on) {
    questDepartureHeld = Boolean(on);
    if (!on && questScenes?.departurePending) {
      questScenes.departurePending = false; questScenes.departure = lessMotion?.matches ? null : 0;
      questScenes.boat.visible = !lessMotion?.matches;
    }
  }
  // the floor where I stand in the space I am in (a room's own, the island's ground outside)
  // (문제 기록 1103 6, 사용자 「푹 파인 공간이 있어서 거기로 가면 자동으로 나가는」) every way out a doorway at the front wall:
  // 1.6 m wide, 1.2 deep, its frame and 「나가기」 kept when the third person's front wall is cut, the mat darker in and
  // lighter out, light past it. Walked into toward the outside: out in 0.3 s (the same as SPACE, which stays). Not till I
  // have been out of it once since coming in; not turned back in; not in a window, decorating, placing or seated.
  const DOORWAY = { w: 1.6, d: 1.2, near: 0.95, hold: 0.3 };
  function doorwayOf(space) {
    if (space === 'townhall') return { id: 'room:exit', key: space, at: roomAt, ex: ROOM.exit, wall: ROOM.d / 2 - 0.1, out: 1, y: ROOM.y, framed: true }; /* (framed: the model's own door frame -- 총괄 235 검토: no second one in it) */
    if (space === 'store') return { id: 'store:exit', key: space, at: STORE.world, ex: STORE.ROOM.exit, wall: STORE.ROOM.d / 2 - 0.1, out: -1, y: STORE.ROOM.y, framed: true };
    if (space === 'jail') return { id: 'jail:exit', key: space, at: JAIL.world, ex: JAIL.ROOM.exit, wall: JAIL.ROOM.d / 2 - 0.1, out: -1, y: JAIL.ROOM.y, shut: jailInmate === true };
    if (space === 'museum') return museumDoorway();
    if (space === 'den') return { id: 'den:exit', key: space, at: DEN.world, ex: DEN.ROOM.exit, wall: DEN.ROOM.d / 2 + 0.35, out: -1, y: DEN.ROOM.y }; /* (1.10.341: up the stairs) */
    if (space === 'exchange') return { id: 'exchange:exit', key: space, at: EX.world, ex: EX.ROOM.exit, wall: EX.ROOM.d / 2 + 0.35, out: -1, y: EX.ROOM.y }; /* (v1.10.320: its own frame drawn -- the model's door wall is not shown) */
    if (space === 'home' && homeHere?.floor === 1) { const st = HOME.stageOf(homeHere.home.stage); const lot = homeHere.lot; return { id: 'home:exit', key: `home:${lot.id}:${st.n}`, at: (lx, lz) => HOME.world(lot, lx, lz), ex: { lx: 0 }, wall: st.hz, out: -1, y: HOME.ROOM.y }; }
    return null;
  }
  // (v1.10.254) the museum's ways: the hall's front door and its two side doorways (수족관 west, 곤충관 east), each wing's back
  // to the hall -- all of my room's drawn (the others' hidden), the nearest the one walked through
  function museumDoorway() {
    const p = me.root.position; const room = MUS.roomOf(p.x, p.z, 3) || 'hall'; const y = MUS.ROOM.y;
    const list = room === 'hall'
      ? [{ id: 'museum:exit', key: 'museum:hall', at: MUS.world, ex: MUS.ROOM.exit, wall: MUS.ROOM.d / 2 - 0.1, out: -1, y, tall: true },
        ...['aquarium', 'insects'].map((id) => { const P = MUS.PASSAGES[id]; return { id: `museum:go:${id}`, key: `museum:${id}`, at: (u, v) => MUS.world(v, u), ex: { lx: 0 }, wall: MUS.HALL_HALF - 0.1, out: Math.sign(P.door.lx), y, sign: museumData ? `${P.sign}\n${museumCounts()[id]}` : P.sign, tall: true }; })]
      : [{ id: `museum:go:hall:${room}`, key: `museum:${room}:out`, at: (lx, lz) => MUS.worldIn(room, lx, lz), ex: { lx: 0 }, wall: MUS.ROOMS[room].d / 2 - 0.1, out: -1, y, sign: '입구 홀', tall: true }];
    const mine = new Set(list.map((dw) => doorwayLook(dw)));
    for (const [k, g] of doorways) if (k.startsWith('museum:')) g.visible = mine.has(g);
    let best = null; let bd = Infinity; for (const dw of list) { const g = doorways.get(dw.key); const d = Math.hypot(p.x - g.position.x, p.z - g.position.z); if (d < bd) { bd = d; best = dw; } }
    return best;
  }
  const doorways = new Map();
  function doorwayLook(dw) {
    let g = doorways.get(dw.key); if (g) { doorwaySign(g, dw); return g; }
    if (dw.key.startsWith('home:')) for (const [k, v] of doorways) if (k.startsWith('home:')) { scene.remove(v); disposeOwn(v); doorways.delete(k); } // (one house shown at a time)
    const a = dw.at(dw.ex.lx, dw.out * dw.wall); const b = dw.at(dw.ex.lx, dw.out * (dw.wall - 1));
    g = new THREE.Group(); g.position.set(a.x, dw.y, a.z); g.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); scene.add(g); // (its +Z into the room, 0 the wall's face)
    const W = DOORWAY.w; const D = DOORWAY.d; const wood = mat(0x8a6a48); const PH = dw.tall ? 3.0 : 2.5; /* (총괄 254 검토 2: the museum's over a head) */
    const cv = document.createElement('canvas'); cv.width = 16; cv.height = 128; const c = cv.getContext('2d'); const grad = c.createLinearGradient(0, 0, 0, 128); grad.addColorStop(0, '#efe0c0'); grad.addColorStop(1, '#5e4630'); c.fillStyle = grad; c.fillRect(0, 0, 16, 128);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; textures.push(tex);
    const floor = mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }), 0, 0.03, D / 2, g); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; // (the mat: light by the way out, dark toward the room)
    if (!dw.framed) { for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.16, PH, D), wood, sx * (W / 2 + 0.08), PH / 2, D / 2, g); mesh(new THREE.BoxGeometry(W + 0.32, 0.28, 0.16), wood, 0, PH + 0.14, D, g); }
    const glow = mesh(new THREE.PlaneGeometry(W - 0.1, PH - 0.1), new THREE.MeshBasicMaterial({ color: 0xfff1cf }), 0, (PH - 0.1) / 2, 0.04, g); glow.name = 'doorwayLight'; // (light from outside)
    g.userData.signAt = { framed: dw.framed, D, PH }; doorwaySign(g, dw); // (in a model's frame: just inside its top)
    g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    doorways.set(dw.key, g); return g;
  }
  // a doorway's sign (its words changed -- a wing's count -- a new one); the museum's big, two lines
  function doorwaySign(g, dw) {
    const text = dw.sign || '나가기'; const old = g.getObjectByName('doorwaySign'); if (old?.userData.boardText === text) return; if (old) { old.removeFromParent(); disposeOwn(old); }
    const { framed, D, PH } = g.userData.signAt; const two = text.includes('\n');
    const sign = dw.tall ? boardText(text, 1.5, two ? 0.62 : 0.4, PH + (two ? 0.31 : 0.2), D + 0.085, ['#2f6b4f', '#fdf8ee']) : boardText(text, 0.84, 0.24, framed ? 2.3 : 2.64, framed ? 0.12 : D + 0.085, ['#2f6b4f', '#fdf8ee']);
    sign.rotation.y = 0; sign.name = 'doorwaySign'; g.add(sign);
  }
  const doorShade = document.createElement('div'); doorShade.className = 'doorShade'; host.append(doorShade);
  let doorwayAt = null; let doorwayArmed = false; let doorwayFor = 0; let doorwayShut = false; let doorwayIn = false;
  function stepDoorway(dt, moving) {
    const dw = doorwayOf(mySpace); if (!dw) { doorwayAt = null; return; }
    const g = doorwayLook(dw); g.getObjectByName('doorwayLight').material.color.set(dw.shut ? 0x6b6258 : 0xfff1cf);
    if (doorwayAt !== dw.key) { doorwayAt = dw.key; doorwayArmed = false; doorwayFor = 0; } // (just come in: not till I have stepped out of it)
    const p = me.root.position; const c = Math.cos(g.rotation.y); const s = Math.sin(g.rotation.y); const dx = p.x - g.position.x; const dz = p.z - g.position.z;
    const lx = dx * c - dz * s; const lz = dx * s + dz * c;
    doorwayIn = !(Math.abs(lx) > DOORWAY.w / 2 || lz > DOORWAY.d || lz < -0.5); if (!doorwayIn) { doorwayArmed = true; doorwayFor = 0; doorwayShut = false; return; }
    const out = Math.sin(me.targetYaw) * -s + Math.cos(me.targetYaw) * -c; // (my way, toward the outside: the doorway's -Z)
    const quiet = isBlocked() || editView || placeAim || sitting || talkView || photoMode || gather || grab || liftRide;
    if (!doorwayArmed || quiet || !moving || out < 0.5 || lz > DOORWAY.near) { doorwayFor = 0; return; }
    doorwayFor += dt; if (doorwayFor < DOORWAY.hold) return;
    doorwayFor = 0; doorwayArmed = false; // (once: out of it again before another try)
    if (dw.shut) { if (!doorwayShut) { doorwayShut = true; interact(dw.id); } return; } // (the cell: the server says why -- once)
    doorShade.classList.add('on'); setTimeout(() => doorShade.classList.remove('on'), 700);
    interact(dw.id);
  }

  const spaceFloor = (x, z) => (mySpace === 'townhall' ? ROOM.y : mallRoom(mySpace) ? mallRoom(mySpace).ROOM.y : mySpace === 'home' ? HOME.ROOM.y : mySpace === 'jail' ? JAIL.ROOM.y : mySpace === 'museum' ? MUS.ROOM.y : mySpace === 'exchange' ? EX.ROOM.y : mySpace === 'den' ? DEN.ROOM.y : heightAt(x, z));
  function stepQuestScenes(dt) {
    if (!questScenes || questScenes.departure === null) return;
    questScenes.departure += dt;
    const T = globalThis.IslandTerrain; const t = questScenes.departure;
    questScenes.boat.position.set(T.PIER.x + 4 + t * 0.4, -0.6, T.PIER.z + T.PIER.half + 5 + t * 2);
    if (t >= 8) { questScenes.boat.visible = false; questScenes.departure = null; }
  }
  let lastResidentEvents = [];
  function setEvents(list) {
    lastResidentEvents = list || [];
    const seen = new Set(); let carried = null;
    for (const ev of list || []) {
      if (!ev?.id || !Number.isFinite(ev.x) || !Number.isFinite(ev.z)) continue;
      if (ev.kind === 'carrying') { if (!returning.has(ev.id)) carried = ev; continue; }
      const key = `ev:${ev.kind}:${ev.id}`; seen.add(key);
      const resident = ['photo','lost_owner'].includes(ev.kind) && Number.isInteger(ev.resident) && ev.resident>=0 && ev.resident<IslandNpcs.COUNT ? ev.resident : null;
      const borrowed = resident == null ? null : wanderers.find(w=>w.n===resident)?.c;
      // Never create a replacement while the initial ten characters load, or interrupt an actual handover.
      if (resident != null && (!borrowed || (borrowed.residentKey && borrowed.residentKey!==key && eventObjs.get(borrowed.residentKey)?.leaving))) continue;
      if (!eventObjs.has(key)) {
        const root = new THREE.Group(); root.position.set(ev.x, heightAt(ev.x, ev.z), ev.z); root.rotation.y = (ev.x * 7 + ev.z * 3) % TAU; scene.add(root);
        let npc = null;
        if (ev.kind === 'quest_npc') { // v1.10.37 연계 퀘스트: the islander with a story, standing at their place, facing the plaza
          const QUEST_LOOKS = { granny: [{ gender: 'female', outfit: 'avatar_outfit_9', hat: 'avatar_hat_1', hairColor: '#b9b8b4' }, { shirt: 0x8fbf6a, hair: 0xb9b8b4, skin: 0xffe0c4, hat: 0xe2c27a }],
            fisher: [{ gender: 'male', outfit: 'avatar_outfit_11', hat: 'avatar_hat_6' }, { shirt: 0xf2c94c, hair: 0x4a3326, skin: 0xffd6b0, hat: 0x34507e }],
            farmer: [{ gender: 'male', outfit: 'avatar_outfit_1', hat: 'avatar_hat_1' }, { shirt: 0x6b8f3a, hair: 0x4a3326, skin: 0xffd6b0, hat: 0xe2c27a }], // v1.10.80 (until his model is in)
            kid: [{ gender: 'male', outfit: 'avatar_outfit_16', hat: 'avatar_hat_14' }, { shirt: 0xf08a24, hair: 0x6b4a2b, skin: 0xffe0c4, hat: 0xf08a24 }] }; // v1.10.39: in a pumpkin costume
          const [look, spec] = QUEST_LOOKS[ev.story] || [{gender:'female',outfit:'avatar_outfit_16',hat:'avatar_hat_1'},{shirt:0xffd166,hair:0x2b2b2b,skin:0xffdcbc,hat:0xff8a5c}];
          npc = makeCharacter(spec); root.rotation.y = ev.story === 'stationmaster' ? facePath(ev.x, ev.z) : Math.atan2(PLAZA_C.x - ev.x, PLAZA_C.z - ev.z); // (facing 대청마당, not the old island's middle -- the station's 철이 the path: v1.10.219)
          root.add(npc.root); npc.home = { x: ev.x, z: ev.z, yaw: root.rotation.y, id: key };
          if (dressResident(npc, ev.story)) { if (ev.story === 'farmer') prepareFarm(); } /* (v1.10.213: the islander of that story -- the model holds its own hoe, camera, flute...) */
          else if (ev.story === 'farmer') { assets.dress(['character.farmer'], npc); assets.hold(npc, 'farm.mallet', 0, { key: 'questTool', at: [0, -0.18, -0.025] }); prepareFarm(); } // v1.10.80 his own model, the mallet in hand
          else if (['painter', 'stationmaster', 'busker', 'electrician', 'builder', 'librarian', 'grandpa'].includes(ev.story)) { assets.dress([`character.${ev.story === 'grandpa' ? 'gazebo_grandpa' : ev.story}`, 'character.npc'], npc); if (ev.story === 'busker') assets.hold(npc, 'village.guitar', 0, { key: 'questTool', at: [0, -0.505, 0] }); prepareVillage(); } // v1.10.93 assets 39
          else dressUp(npc, look, spec);
          if (ev.story === 'kid' && !npc.resident) { npc.root.scale.setScalar(0.72); assets.hold(npc, 'halloween.candyBasket', 0, { key: 'basket' }); } // a child, the candy basket in hand
          if (ev.story === 'granny' && !npc.resident) assets.hold(npc, 'quest.watering_can', 0, { key: 'questTool' });
          if (['photographer','photomemory'].includes(ev.story) && !npc.resident) assets.hold(npc,'quest.camera_bag',0,{key:'questTool',bone:'Chest',at:[0.28,-0.5,-0.12],proc:[0.28,0.65,0.1]});
          if (ev.story === 'fisher' && !npc.resident) assets.hold(npc, 'quest.fishing_rod', 0, { key: 'questTool' });
          npcs.push(npc);
        } else if (ev.kind === 'quest_spot') { // where a step asks me to go: only on the map
        } else if (ev.kind === 'photo' || ev.kind === 'lost_owner') { // a visitor: a tourist with a camera, or someone who lost something
          const spec = ev.kind === 'photo' ? { shirt: 0xffd166, hair: 0x2b2b2b, skin: 0xffdcbc, hat: 0xff8a5c } : { shirt: 0x9ad0ff, hair: 0x8b5a2b, skin: 0xffe0c4 };
          npc = borrowed || makeCharacter(spec);
          if (borrowed) {
            const previous=eventObjs.get(npc.residentKey); if(previous) removeEvent(npc.residentKey,previous);
            npc.residentKey=key; npc.root.userData.facility=key; facilityRoots.push(npc.root);
            root.rotation.y=Number.isFinite(ev.yaw)?ev.yaw:0;
          } else {
            root.add(npc.root); npc.home = { x: ev.x, z: ev.z, yaw: root.rotation.y, id: key };
            assets.dress(['character.visitor', 'character.islander'], npc); dressUp(npc, { gender: ev.kind === 'photo' ? 'female' : 'male' }, spec);
          }
          if (ev.kind === 'photo' && !borrowed) { const cam = mesh(new THREE.BoxGeometry(0.26, 0.18, 0.12), mat(0x2b2b2b), 0.32, 1.05, 0.28, root); const h = new THREE.Group(); h.position.copy(cam.position); root.add(h); assets.attach('prop.event.camera', h, cam); } // the tourist's camera
          if (ev.kind === 'photo' && !borrowed) assets.hold(npc, 'quest.camera_bag', 0, { key: 'cameraBag', bone: 'Chest', at: [0.28, -0.5, -0.12], proc: [0.28, 0.65, 0.1] });
          // what they want, at a glance: the tourist's camera; the owner of a lost thing a yellow star 「!」 (v1.10.34)
          /* (386 문제 기록 5e510d4d·d783b6d1, notes issue-quest-mark-20261120: a borrowed walker's 심부름 mark let go first -- it stayed over them with no owner) */
          if (borrowed) { disposeTag(npc.tag); npc.tag = null; npc.errandMark = null; }
          if (ev.kind !== 'photo') { npc.tag = makeStarMark(); npc.root.add(npc.tag); } else { npc.tag = makeTag('📷', null); npc.tag.scale.multiplyScalar(0.7); npc.root.add(npc.tag); } fitTag(npc); if (borrowed) fitQuestTag(npc);
          if (!borrowed) npcs.push(npc);
        } else if (ev.kind === 'berry' && ev.tree) { root.position.set(ev.tree.x,heightAt(ev.tree.x,ev.tree.z),ev.tree.z); root.rotation.y=ev.tree.yaw; const h=new THREE.Group(); root.add(h); const fallback=new THREE.Group(); for(const a of [[.74,1.3,0],[.37,1.42,.64086],[-.37,1.3,.64086],[-.74,1.42,0],[-.37,1.3,-.64086],[.37,1.42,-.64086]]) mesh(new THREE.SphereGeometry(.09,6,4),mat(0xfbbf24),...a,fallback); h.add(fallback); assets.attach('tree.fruitLayer',h,fallback); root.userData.fruit=h; } else { eventModel(ev.kind, root, ev.id); root.traverse((m) => { if (m.isMesh) m.castShadow = false; }); } // small props: no shadow to draw
        root.userData.facility = key; facilityRoots.push(root);
        eventObjs.set(key, { root, npc, resident });
      }
      if (ev.verb) eventDoors[key] = { x: ev.x, z: ev.z, name: ev.resource ? `${ev.name} · ${ev.verb}` : ev.verb, resource: ev.resource, tree: ev.tree }; else delete eventDoors[key];
      if (ev.kind === 'photo' && ev.asked && !eventObjs.get(key)?.posing) setTimeout(() => photoAsk(ev.id)); // (Q2: asked before a reload -- posing again)
      const o = eventObjs.get(key);
      o.root.userData.facility = ev.verb ? key : null;
      if(o.resident != null) o.npc.root.userData.facility=ev.verb?key:null;
      if (ev.kind === 'quest_npc') { // (v1.10.215 근무표 C1: at a counter today -- not here; 반디 on a Sunday at the station)
        o.post = ev.post || null; o.walker = Number.isInteger(ev.walker) ? ev.walker : null; o.npc.root.visible = !o.post && o.walker == null; if (o.post || o.walker != null) { delete eventDoors[key]; o.root.userData.facility = null; } /* (C2: walking -- 부탁 from them) */
        if (o.root.position.x !== ev.x || o.root.position.z !== ev.z) { o.root.position.set(ev.x, heightAt(ev.x, ev.z), ev.z); if (o.npc.home) Object.assign(o.npc.home, { x: ev.x, z: ev.z }); }
      }
      if (o.root.userData.fruit) o.root.userData.fruit.visible = ev.available !== false;
      if (ev.kind === 'quest_npc' && ['granny', 'fisher'].includes(ev.story)) {
        const s = prepareQuestScenes();
        if (ev.story === 'granny') { s.empty.visible = !ev.done; s.bloom.visible = Boolean(ev.done); s.frame.visible = Boolean(ev.done); }
        if (ev.story === 'fisher') {
          if (o.done === false && ev.done) { s.departurePending = questDepartureHeld; s.departure = questDepartureHeld || lessMotion?.matches ? null : 0; s.boat.visible = questDepartureHeld || !lessMotion?.matches; }
          else if (!ev.done) { s.departure = null; s.departurePending = false; s.boat.visible = true; const T = globalThis.IslandTerrain; s.boat.position.set(T.PIER.x + 4, -0.6, T.PIER.z + T.PIER.half + 5); }
          else if (s.departure === null && !s.departurePending) s.boat.visible = false;
        }
        o.done = Boolean(ev.done);
      }
      if (ev.kind === 'quest_npc') o.requested = Boolean(ev.requested); // retain an accepted resident position independently of the head mark
      if (ev.kind === 'quest_npc' && o.mark !== (ev.mark || null)) { // its mark follows the story: new, ready, or none under way
        o.mark = ev.mark || null; disposeTag(o.npc.tag); o.npc.tag = null;
        if (o.mark) { o.npc.tag = o.mark === 'ready' ? makeCheckMark() : makeStarMark(); o.npc.root.add(o.npc.tag); fitTag(o.npc); }
      }
    }
    if(questScenes) {
      if(!(list||[]).some(e=>e.kind==='quest_npc'&&e.story==='granny')) { questScenes.empty.visible=true;questScenes.bloom.visible=false;questScenes.frame.visible=false; }
      if(!(list||[]).some(e=>e.kind==='quest_npc'&&e.story==='fisher')) { questScenes.boat.visible=false;questScenes.departure=null;questScenes.departurePending=false; }
    }
    for (const [key, o] of eventObjs) if (!seen.has(key) && !o.leaving) removeEvent(key, o); // one being handed its thing goes after
    if (!returning.size) setCarry(me, carried?.id || null);
    carriedOwner = carried ? { x: carried.x, z: carried.z } : null;
    questMarks(); setStation(); setPavilion(); // (1103 9: 느티 daily) (C2: a walking story islander's mark over them; the station's keeper when no 부탁 stands there)
    mapMarkers = [...eventObjs.keys()].filter((key) => (key.startsWith('ev:quest_npc:') ? !eventObjs.get(key).post && (eventObjs.get(key).mark || eventObjs.get(key).requested) : (key.startsWith('ev:photo:') || key.startsWith('ev:lost_owner:')) && eventDoors[key] || key.startsWith('ev:lost_item:') || key.startsWith('ev:quest_spot:'))).map((key) => ({ x: eventObjs.get(key).root.position.x, z: eventObjs.get(key).root.position.z }))
      .concat(carriedOwner ? [carriedOwner] : []); // whose it is: where to take it
    minimapAt = 0;
  }
  // Q2 사진 부탁 B안: the tourist I asked poses (a wave now and then) till the shot; the shot counts only with them in my
  // camera's frame (its frustum, 12 m) -- what the server cannot see, the page checks before it asks
  // (v1.10.274 사진 부탁은 주민이, docs 2-2: an islander says it in their words and holds their own pose -- 263's feeling, again
  // and again till the shot; not in the picture: their 「안 나온 것 같아요」 and a shrug; in it: their thanks and a jump for joy)
  const C274 = () => globalThis.IslandCast;
  function photoAsk(id, data = null) {
    const o = eventObjs.get(`ev:photo:${id}`); if (!o?.npc) return; o.posing = performance.now(); clearTimeout(o.poseTimer);
    if (o.resident != null) { if (data?.say) say(o.npc, data.say); const feel = data?.pose || C274()?.photoPose?.(o.resident) || 'thumbsup'; const dur = (EM.of(feel)?.dur || 2) * 1000 + 800;
      const pose = () => { if (!eventObjs.has(`ev:photo:${id}`) || !o.posing || performance.now() - o.posing > 60000) return; if (!emoting.has(o.npc)) emoteRun(o.npc, feel, { near: o.npc.root.position.distanceTo(camera.position) < EM.NEAR }); o.poseTimer = setTimeout(pose, dur); };
      o.poseTimer = setTimeout(pose, data?.say ? 1200 : 0); return; }
    const pose = () => { if (!eventObjs.has(`ev:photo:${id}`) || performance.now() - o.posing > 60000) return; o.npc.anim?.play('greet'); o.poseTimer = setTimeout(pose, 2600); }; pose();
  }
  function photoMiss(id) { const o = eventObjs.get(`ev:photo:${id}`); if (o?.resident == null) return null; const line = C274()?.photoLine?.(o.resident, 'miss') || '제가 안 나온 것 같아요…'; emoteEnd(o.npc, false); say(o.npc, line); emoteRun(o.npc, 'shrug'); return { name: C274()?.RESIDENTS?.[o.resident]?.name || '', say: line }; }
  function photoThanks(id, photo) { const o = eventObjs.get(`ev:photo:${id}`); if (!o?.npc || o.resident == null) return; o.posing = 0; clearTimeout(o.poseTimer); emoteEnd(o.npc, false); if (photo?.say) say(o.npc, photo.say); if (!(o.resident === 12 && o.npc.anim?.play('shoot'))) emoteRun(o.npc, 'jumpjoy'); } /* (447 D2: 빛나 takes one of me back) */
  const frustum = new THREE.Frustum(); const projM = new THREE.Matrix4();
  function photoTarget() {
    camera.updateMatrixWorld(); projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projM);
    let first = null; // (Codex 검토 5차 P3-7: two posing -- the one in the picture, whichever; 「안 들어왔어요」 only when none is)
    for (const [key, o] of eventObjs) {
      if (!key.startsWith('ev:photo:') || !o.posing || !o.npc) continue;
      const p = new THREE.Vector3(); o.npc.root.getWorldPosition(p); const near = Math.hypot(p.x - me.root.position.x, p.z - me.root.position.z) <= 12;
      const body = [0.4, 1.0, 1.5].map((h) => p.clone().setY(p.y + h)); // (feet, middle, head: any of them in the picture)
      const t = { id: key.slice('ev:photo:'.length), inFrame: near && body.some((q) => frustum.containsPoint(q)) };
      if (t.inFrame) return t; first ||= t;
    }
    return first;
  }
  const doorOf = (id) => doors[id] || eventDoors[id];
  // v1.10.218 B6 SPACE 대상: in the first person a thin ring on the ground under what SPACE would do -- the one looked at
  // among several -- not for what stands where I am (a swing, the train) or a note only
  const targetRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.47, 40), new THREE.MeshBasicMaterial({ color: 0xfff6dc, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  targetRing.rotation.x = -Math.PI / 2; targetRing.visible = false; scene.add(targetRing);
  // (1.10.423 다듬기 164: the one rock SPACE would mine now -- a clear gold ring round its foot; none on a mined one, none elsewhere)
  const quarryRing = new THREE.Mesh(new THREE.RingGeometry(1, 1.08, 48), new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  quarryRing.rotation.x = -Math.PI / 2; quarryRing.visible = false; scene.add(quarryRing);
  function stepQuarryRing() {
    const m = near && !photoMode ? /^quarry:([^:]+):/.exec(near) : null; const q = m && m[1] !== 'wall' ? quarryRocks.get(m[1]) : null; const on = Boolean(q?.h && q.stage === 'full');
    quarryRing.visible = on; if (on) { quarryRing.scale.setScalar(Math.max(0.8, (QY.SOLIDS[q.r.kind]?.box?.[0] || 2) * 0.62)); quarryRing.position.set(q.r.x, heightAt(q.r.x, q.r.z) + 0.05, q.r.z); }
  }
  function stepTargetRing() {
    stepQuarryRing();
    const t = near && fpNow() && !talkView && !photoMode ? doorOf(near) : null; const p = me.root.position;
    targetRing.visible = Boolean(t && !t.plain && Math.hypot(t.x - p.x, t.z - p.z) > 0.6); if (targetRing.visible) targetRing.position.set(t.x, Math.max(heightAt(t.x, t.z), p.y) + 0.04, t.z);
  }

  // v1.10.12 배회 NPC: islanders strolling between stopping places on the walks. Where each is comes from the shared
  // round (island-npcs.js) at the server's clock, so every screen agrees and nothing is sent; the drawing goes through
  // the same follower as other people (remote-motion.js), which also lets one step around me instead of through me.
  const wanderers = []; // { n, c, w } -- w: the islander's walker state (island-npcs.js createWalkers)
  let walkers = null;
  let residentStates = [];
  // v1.10.278 주민 내기: the 「♠」 over an islander in a bet (one texture, a sprite each)
  let betSpadeTex = null;
  const betSpade = () => {
    if (!betSpadeTex) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = 'rgba(255,255,255,0.9)'; x.beginPath(); x.arc(32, 32, 28, 0, Math.PI * 2); x.fill(); x.font = '700 40px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#2b2b2b'; x.fillText('♠', 32, 35); betSpadeTex = new THREE.CanvasTexture(cv); betSpadeTex.colorSpace = THREE.SRGBColorSpace; }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: betSpadeTex, depthTest: false })); s.scale.setScalar(0.32); s.position.y = 2.35; s.renderOrder = 5; s.name = 'betMark'; return s;
  };
  function setResidents(list) {
    if (!Array.isArray(list) || list.length !== IslandNpcs.COUNT) return;
    if (!list.every((s,n)=>s?.n===n && Number.isFinite(s.delay) && s.delay>=0 &&
      (!s.hold || (typeof s.hold.eventId==='string' && Number.isFinite(s.hold.x) && Number.isFinite(s.hold.z) && Number.isFinite(s.hold.yaw))))) return;
    residentStates = list.map(s=>({...s,hold:s.hold?{...s.hold}:null}));
    if (contestTent && contestHold(contestTent.n)) addWanderers(); /* (대회 순위: 가락 sent out on a counter day -- out walking now) */
  }
  function residentPose(n,ms) {
    const o=[...eventObjs.values()].find(o=>o.resident===n && o.leaving);
    // Keep the recipient visible until the actual delayed Give/Receive timers finish on this screen.
    if(o) return {x:o.root.position.x,z:o.root.position.z,yaw:o.npc.returnYaw??o.root.rotation.y,moving:false,held:true};
    return IslandNpcs.residentAt(n,ms,residentStates[n]);
  }
  let serverOffset = 0; let clockRtt = Infinity; // server ms minus my ms, from the quickest answer seen
  function setServerTime(serverMs, sentAt, receivedAt) {
    const rtt = receivedAt - sentAt;
    if (!Number.isFinite(serverMs) || rtt < 0 || rtt > clockRtt * 1.5 + 50) return;
    clockRtt = Math.min(clockRtt, rtt); serverOffset = serverMs + rtt / 2 - receivedAt;
  }
  // v1.10.294 6 (사용자 「택시가 이동이 끊기는 것」): each clock answer moved serverOffset at once, tens of ms -- a moving car jumped that
  // far. What moves by the clock on screen (the taxis, the walking islanders) reads `viewNow`, easing to it <= VIEW_EASE ms a
  // frame (at once past 1 s: a first reading, a sleep); the server's own judging keeps serverOffset
  const VIEW_EASE = 2; let viewOffset = null;
  const stepViewClock = () => { viewOffset = TX.easeClock(viewOffset, serverOffset, VIEW_EASE); };
  /* (1.10.403 문제 기록 조사 ③(가), notes issues-taxi-resident-20261122: Date.now is whole milliseconds -- a car at 16 m/s went 0.24~0.30 m a frame
     where even is 0.267; the frame's own time (requestAnimationFrame's, fractional) on a wall clock eased to Date.now 1 ms a frame -- even steps) */
  let frameAt = 0; let frameWall = null; let wallBase = null;
  const stepFrameClock = (ts) => { wallBase = TX.easeClock(wallBase, Date.now() - ts, 1); frameAt = ts; frameWall = ts + wallBase; };
  const viewNow = () => (frameWall !== null && performance.now() - frameAt < 100 ? frameWall : Date.now()) + (viewOffset ?? serverOffset); /* (between frames, or a debug call long after one: the wall clock) */
  // (문제 기록 3회차 후속) the islanders' map a few ms at a time (island-npcs buildGridSlice: made at once it held the page
  // 1.5 s and more), then they come out -- on a timer between frames, not a slice a frame: a row is one slice where frames
  // are slow (CI's software drawing, a phone), and a frame each made it a minute and more (#283 CI, plaza 배회 NPC); the
  // timer's turns wait behind the drawing too (21 s on a quick PC), so past 3 s the rest is made at once.
  // (주민 길 격자를 서버에서) On the server's own island the grid comes from the server as it made it (/api/island/npc-grid,
  // a few KB): nothing made here but the connected parts; the above only when that fails or on another map (the preview).
  let wanderersGone = false; let gridGrowing = false;
  function startWanderers() {
    if (walkers || wanderersGone || !IslandNpcs) return;
    if (!IslandNpcs.hasGrid()) {
      if (!gridGrowing) {
        gridGrowing = true;
        const grow = (until) => { if (wanderersGone) return; /* (Codex 검토 P3: the island left -- no more) */ if (performance.now() > until) IslandNpcs.buildGrid(); else if (!IslandNpcs.buildGridSlice(12)) setTimeout(() => grow(until), 0); };
        const makeHere = () => setTimeout(() => grow(performance.now() + 3000), 0);
        if (globalThis.GC_ISLAND_LIVE) fetch('/api/island/npc-grid').then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { if (!IslandNpcs.useGrid(b && new Uint8Array(b))) makeHere(); }).catch(makeHere);
        else makeHere();
      }
      return;
    }
    // v1.10.16: walked through the scene's own collision circles and ground (the route grid is only the long plan)
    walkers = IslandNpcs.createWalkers({ walkable, solidsNear, poseAt:residentPose });
    addWanderers();
    setEvents(lastResidentEvents);
  }
  // C2 (v1.10.216): one more islander out walking -- each the first day they walk (the table can turn on, or a day turn,
  // after the island is drawn); the ten in their own models, the 17 in their day-off look (assets 84·83 `_off`)
  function addWanderers() {
    if (!walkers) return;
    for (let n = 0; n < IslandNpcs.COUNT; n += 1) {
      if (!walksNow(n) || wanderers.some((o) => o.n === n)) continue;
      const r = IslandNpcs.round(n);
      const c = makeCharacter(r.look); c.groundedWalk = true;
      // starts where its round has it now, not at the origin walking over to it
      const w = walkers.add(n, Date.now() + serverOffset);
      c.root.position.set(w.x, heightAt(w.x, w.z), w.z);
      // (F3, assets 51: each their own model -- no wardrobe over it, as the warden's; their own height for the bubble)
      const own = globalThis.IslandAssets?.lookOf?.(n, 'off') || globalThis.IslandAssets?.WALKER_LOOKS?.[n];
      scene.add(c.root);
      if (own) { assets.dress([own.model, 'character.islander'], c); c.headTop = own.headTop; c.modelLean = ((own.lean || 0) * Math.PI) / 180; } else { assets.dress('character.islander', c); dressUp(c, { gender: n % 2 ? 'female' : 'male' }, r.look); }
      wanderers.push({ n, c, w });
    }
    setEvents(lastResidentEvents);
  }
  // C2: the mark of a walking story islander's 부탁 (new 「!」, ready 「✓」) over the walker, as it was over them at their place
  function questMarks() {
    for (const { n, c } of wanderers) {
      const o = [...eventObjs].find(([k, x]) => k.startsWith('ev:quest_npc:') && x.walker === n)?.[1]; const want = o?.mark || null;
      if ((c.questMark ?? null) === want) { fitQuestTag(c); continue; }
      c.questMark = want; disposeTag(c.questTag); c.questTag = null; // (its own mark -- a walker borrowed for a lost thing keeps that star on c.tag)
      if (want) { c.questTag = want === 'ready' ? makeCheckMark() : makeStarMark(); c.root.add(c.questTag); fitQuestTag(c); }
    }
  }
  /* (386 문제 기록 5e510d4d: the 부탁 mark's height again whenever the other mark (c.tag) comes or goes -- set once, ✓ and ★ were drawn on each
     other, or the 부탁 one left 0.5 m up) */
  function fitQuestTag(c) { if (c?.questTag) c.questTag.position.y = (c.headTop || 2) + TAG_GAP + (c.tag ? 0.5 : 0); }
  function stepWanderers(dt) {
    if (!walkers) { startWanderers(); return; }
    const m = me.root.position;
    // v1.10.16: the shared round, stepped around solids, each other and people (island-npcs.js createWalkers): me,
    // other players and event visitors are circles to give way to
    const people = [{ x: m.x, z: m.z, r: playerRadiusAt(m.x, m.z) }];
    for (const o of others.values()) if (!o.away) people.push({ x: o.c.root.position.x, z: o.c.root.position.z, r: playerRadiusAt(o.c.root.position.x, o.c.root.position.z) }); /* (380: not one away) */
    for (const o of eventObjs.values()) if (o.npc && o.resident == null && o.npc.root.visible) people.push({ x: o.root.position.x, z: o.root.position.z, r: PLAYER_R }); /* (231 검토: not the hidden quest double of a walking islander -- it stood on the islander and pushed it about) */
    walkers.step(viewNow(), dt, people); /* (294: the eased clock) */
    const nowMs = performance.now();
    for (const { c, w } of wanderers) {
      if (c.hitUntil > nowMs) { if (c.hitAt) { const k = Math.min(1, (nowMs - c.hitStart) / 120) * Math.min(1, (c.hitUntil - nowMs) / 500); c.root.position.set(c.hitAt.x + c.knock.x * k, 0, c.hitAt.z + c.knock.z * k); c.root.position.y = heightAt(c.root.position.x, c.root.position.z); } c.targetYaw = c.hitYaw; c.lookAt = null; animate(c, dt, false, 0); continue; } // (3회차 22: struck by a net, where it was struck; 313 A8 knocked back and on it again)
      if (c.rejoin > 0) { c.rejoin -= dt; const k = Math.min(1, dt / Math.max(dt, c.rejoin)); const p = c.root.position; p.x += (w.x - p.x) * k; p.z += (w.z - p.z) * k; p.y = heightAt(p.x, p.z); } // (then back to its shared walk)
      else { if (c.groundX !== w.x || c.groundZ !== w.z) { c.groundX = w.x; c.groundZ = w.z; c.groundY = heightAt(w.x, w.z); } c.root.position.set(w.x, c.groundY, w.z); } // the exact ground (slopes, bridge decks) every frame -- 1.10.354: asked again only when the walk moved (one standing still kept its answer)
      { /* (v1.10.285: a taxi near -- stepped aside, eased in and out; their shared walk goes on under it) */
        c.asideMoving = asideStep(c, asideOf(w, taxiCars), dt); /* (317 A4: at a walk, the legs going) */
        if (Math.abs(c.aside.x) + Math.abs(c.aside.z) > 0.02) { const p = c.root.position; p.x += c.aside.x; p.z += c.aside.z; p.y = heightAt(p.x, p.z); }
      }
      c.root.visible = Math.hypot(w.x - m.x, w.z - m.z) < 85 && walksNow(w.n); // (v1.10.215: at their counter today; C2: anyone at a post)
      if (!c.root.visible) continue;
      { const betting = String(residentStates[w.n]?.hold?.eventId || '').startsWith('bet:'); /* (v1.10.278 주민 내기: 「♠」 over one in a bet -- every screen, from the server's hold) */
        if (betting !== Boolean(c.betMark)) { if (betting) { c.betMark = betSpade(); c.root.add(c.betMark); } else { c.root.remove(c.betMark); c.betMark.material.dispose(); c.betMark = null; } } }
      if (w.pose.held) {
        const hold=residentStates[w.n]?.hold;
        if(hold?.returning && c.returnYaw==null && c.returnEmote!==hold.eventId) {
          c.returnEmote=hold.eventId; c.anim?.play('receive');
        }
        const close=Boolean(c.residentKey && near===c.residentKey);
        c.targetYaw=c.returnYaw??c.talkYaw??(!w.arrived && w.speed>.3 && w.heading!=null ? w.heading : w.pose.yaw); // v1.10.73: facing the way while walking to the place
        c.lookAt=close && c.returnYaw==null && c.talkYaw==null ? Math.atan2(m.x-w.x,m.z-w.z)-c.targetYaw : null; // in a talk the body already faces me: no head turn on top
        c.waving=close && c.returnYaw==null && w.arrived;
        animate(c,dt,!w.arrived && w.speed>.3,w.speed); continue;
      }
      c.waving=false; delete c.returnEmote;
      const reacting = c.reactUntil > nowMs; /* (v1.10.264: turned to me answering my feeling, or to another it waves at) */
      c.targetYaw = c.talkYaw ?? (reacting ? c.reactYaw : null) ?? c.chatYaw ?? (w.speed > 0.4 && w.heading != null ? w.heading : c.asideMoving ? c.asideYaw : w.pose.yaw); // (v1.10.91: turned to me in a talk; A-6: to the one they chat with; 317: standing, turned the way they step aside)
      c.lookAt = reacting || c.talkYaw != null || c.chatYaw != null || w.pose.moving || lessMotion?.matches ? null : Math.sin(clock * 0.35 + w.n * 1.7) * 0.6; // standing: looking about
      greetMe(c, w, m, nowMs); idleFeel(c, w, nowMs);
      animate(c, dt, w.speed > 0.3 || c.asideMoving, c.asideMoving ? Math.max(w.speed, 1.4) : w.speed);
    }
    if ((chatCheck -= dt) <= 0) { chatCheck = 0.25; chatter(); }
    const now = performance.now(); for (const { c } of wanderers) stepBubble(c, now);
  }
  // R2 ① 주민이 먼저 말 걸기: an islander I know (아는 사이 and on: setAffinity, the server's) says a line over their head as I
  // pass within 4 m -- the last thing done together the first time today, else their level's greeting; 친한 사이 and on also
  // a small greeting move. Once in 10 minutes each, one in 20 s at most (never in a talk, a chat or a fuss)
  const affinity = new Map(); const greeted = new Map(); let lastGreet = 0;
  function setAffinity(list) { for (const r of list || []) affinity.set(r.n, { level: r.level ?? 0, memory: r.memory ?? affinity.get(r.n)?.memory ?? null }); }
  function greetMe(c, w, m, now) {
    const a = affinity.get(w.n); if (!a || a.level < 1 || mySpace !== 'island' || c.talkYaw != null || c.chatYaw != null || c.bubble || c.hitUntil > now) return;
    if (now - lastGreet < 20000 || now - (greeted.get(w.n) || -Infinity) < 600000 || Math.hypot(w.x - m.x, w.z - m.z) > 4) return;
    greeted.set(w.n, now); lastGreet = now;
    const C = globalThis.IslandCast;
    const line = a.memory || C?.say?.(w.n, `greet${Math.min(3, a.level)}`)[0]; if (!line) return; // (T 주민 말투: in their own words)
    a.memory = null; say(c, C.fill(line, myName));
    if (a.level >= 2) c.anim?.play('greet');
  }
  // A-6 주민끼리 수다: two islanders standing at the same stop (within CHAT_R) face each other and trade lines over their
  // heads (IslandCast.chatLine, by the server clock's 3-second slots: the same on every screen). A talk with me comes first.
  const CHAT_R = 3.2; let chatCheck = 0;
  function chatter() {
    const slot = Math.floor((Date.now() + serverOffset) / 3000);
    const free = wanderers.filter(({ c, w }) => c.root.visible && !w.pose.moving && !w.pose.held && c.talkYaw == null && w.speed < 0.2);
    const paired = new Set();
    for (let i = 0; i < free.length; i += 1) for (let j = i + 1; j < free.length; j += 1) {
      const A = free[i]; const B = free[j];
      if (paired.has(A.n) || paired.has(B.n) || Math.hypot(A.w.x - B.w.x, A.w.z - B.w.z) > CHAT_R) continue;
      paired.add(A.n); paired.add(B.n);
      A.c.chatYaw = Math.atan2(B.w.x - A.w.x, B.w.z - A.w.z); B.c.chatYaw = Math.atan2(A.w.x - B.w.x, A.w.z - B.w.z);
      const [a, b] = A.n < B.n ? [A, B] : [B, A]; const line = globalThis.IslandCast?.chatLine(a.n, b.n, slot);
      const speaker = line && (line.who === a.n ? a : b);
      if (speaker && speaker.c.chatSlot !== slot) { speaker.c.chatSlot = slot; say(speaker.c, line.text); }
    }
    for (const { n, c } of wanderers) if (!paired.has(n)) delete c.chatYaw;
  }

  let near = null; let nearName = null;
  function canInteract(id) {
    if (!running || typeof id !== 'string') return false;
    const door = doorOf(id);
    if (!door || door.plain) return false;
    const actor=eventObjs.get(id);
    if(actor?.resident!=null && !wanderers.find(w=>w.n===actor.resident)?.w.arrived) return false;
    if (id === 'fish:spot') return Boolean(fishing || globalThis.IslandTerrain.canFish(me.root.position.x, me.root.position.z));
    if (id.startsWith('player:')) {
      const other = others.get(id.slice(7));
      if (!other) return false;
      return Math.hypot(other.c.root.position.x - me.root.position.x, other.c.root.position.z - me.root.position.z) < 2.2;
    }
    if (id.startsWith('seat:') && takenSeats.has(id.slice(5))) return false;
    if ((riding || platform) && !id.startsWith('train:')) return false;
    const reach = id.startsWith('train:enter:') ? 2.6 : id.startsWith('seat:') ? 1.6 : id.startsWith('player:') || id.startsWith('resident:') ? 2.2 : door.resource || id.startsWith('weed:') ? WEED_REACH : eventDoors[id] ? EVENT_REACH : REACH;
    return Math.hypot(door.x - me.root.position.x, door.z - me.root.position.z) < reach;
  }
  function interact(id) {
    if (photoMode || !canInteract(id)) return; // (v1.10.81: nothing started or finished from the photo mode)
    if (cycling) { cycling = null; onBike?.(false, null); } // (자전거: off to do it)
    if (!id.startsWith('weed:') && !eventDoors[id]?.resource) keys.clear();
    const door = doorOf(id);
    if (id === 'tool:swing' || id === 'tool:use') { onInteract?.(id); return; } // (3회차 22: swung the way I face -- no turn, no hop; v1.10.236: a thing held, used)
    if (door) me.targetYaw = Math.atan2(door.x - me.root.position.x, door.z - me.root.position.z); // turn to face it
    lastTalk = door ? { id, x: door.x, z: door.z } : null; // who a talk that follows is with (talkCamera)
    me.hop = 1;
    if (!id.startsWith('weed:') && !eventDoors[id]?.resource && !heldTool) fpPulse = { kind: 'tap', at: performance.now(), ms: fpTapMs }; // (v1.10.228: the first person's short reach -- a weed's or a find's is its own)
    onInteract?.(id);
  }

  // Movement with circle collisions.
  // The radius of a character standing at (x, z): smaller near any facility's door.
  // (1.10.354 지형 호출 줄이기: by the water? asked again only when I moved -- standing still, the last answer)
  const fishAsk = { x: NaN, z: NaN, can: false };
  const canFishHere = (x, z) => { if (x !== fishAsk.x || z !== fishAsk.z) { fishAsk.x = x; fishAsk.z = z; fishAsk.can = Boolean(globalThis.IslandTerrain.canFish(x, z)); } return fishAsk.can; };
  // (1.10.355, 총괄: every person every frame went over all the doors -- some hundreds. Now the doors are put in DOOR_ZONE-sized
  // cells, into arrays kept, again every half second of the clock (going over the doors object is what costs -- each frame it
  // cost more than before), and a person looks in the 3 x 3 cells round them: the same answer as going over them all for those
  // doors; a door put or moved counts within half a second)
  const doorCells = new Map(); let doorCellsAt = -Infinity; const DOOR_Z2 = DOOR_ZONE * DOOR_ZONE;
  const doorCellKey = (cx, cz) => (cx + 4096) * 8192 + (cz + 4096);
  function doorGrid(force = false) {
    if (!force && clock >= doorCellsAt && clock - doorCellsAt < 0.5) return; doorCellsAt = clock;
    for (const list of doorCells.values()) list.length = 0;
    for (const id in doors) { const d = doors[id]; if (!Number.isFinite(d?.x) || !Number.isFinite(d?.z)) continue; const k = doorCellKey(Math.floor(d.x / DOOR_ZONE), Math.floor(d.z / DOOR_ZONE)); let list = doorCells.get(k); if (!list) doorCells.set(k, (list = [])); list.push(d); }
  }
  const playerRadiusAt = (x, z) => {
    doorGrid(); const cx = Math.floor(x / DOOR_ZONE); const cz = Math.floor(z / DOOR_ZONE);
    for (let i = -1; i <= 1; i += 1) for (let j = -1; j <= 1; j += 1) { const list = doorCells.get(doorCellKey(cx + i, cz + j)); if (!list) continue; for (let k = 0; k < list.length; k += 1) { const dx = list[k].x - x; const dz = list[k].z - z; if (dx * dx + dz * dz < DOOR_Z2) return DOOR_PLAYER_R; } }
    return PLAYER_R;
  };
  /* (482 문제 기록 1facb261: Rapier's body thin by a door too -- every door, and the jail cell's) */
  const slimAt = (x, z) => { if (playerRadiusAt(x, z) < PLAYER_R) return true; if (mySpace !== 'jail') return false; const d = JAIL.world(JAIL.CELL.door.lx + JAIL.CELL.door.w / 2, JAIL.CELL.door.lz); return Math.hypot(d.x - x, d.z - z) < DOOR_ZONE; };
  const playerRadiusAll = (x, z) => { for (const id in doors) { const door = doors[id]; if (Math.hypot(door.x - x, door.z - z) < DOOR_ZONE) return DOOR_PLAYER_R; } return PLAYER_R; }; /* (the old way -- the debug's check that both agree) */
  // Other players as circles where they are drawn right now (their glide toward the server's position). Kept in one
  // function so a spatial grid can replace the plain loop if the plaza ever holds many people.
  function otherCircles() {
    const out = [];
    for (const o of eventObjs.values()) if (o.npc && o.resident == null && o.npc.root.visible) out.push({ x: o.root.position.x, z: o.root.position.z, r: PLAYER_R }); // v1.10.11: event NPCs stand like people
    for (const { c, w } of wanderers) if (c.root.visible && playerRadiusAt(w.x, w.z) === PLAYER_R) out.push({ x: w.x, z: w.z, r: PLAYER_R }); // v1.10.12: and the islanders (never at a door: an islander passing by never blocks an entrance)
    for (const o of others.values()) {
      if (o.ride || o.platform || o.away) continue; /* (380: one away is walked through) */
      const p = o.c.root.position; out.push({ x: p.x, z: p.z, r: playerRadiusAt(p.x, p.z) }); // where they are drawn
      const t = o.target; // and where the server last had them (ahead of the drawing while they move), so lag cannot open a gap
      if (t && Math.hypot(t.x - p.x, t.z - p.z) > 0.05) out.push({ x: t.x, z: t.z, r: playerRadiusAt(t.x, t.z) });
      // v1.9.9: and, while they walk, where they are by now (the snapshot is already old when it arrives). On a slow PC
      // two people walking at each other otherwise each stop against the other's old spot and end up drawn overlapping.
      if (t?.moving && o.vel && (o.vel.x || o.vel.z)) {
        const ahead = Math.min(0.35, (performance.now() - o.targetAt) / 1000 + 0.12);
        const ax = t.x + o.vel.x * ahead; const az = t.z + o.vel.z * ahead;
        out.push({ x: ax, z: az, r: playerRadiusAt(ax, az) });
      }
    }
    return out;
  }
  // Move from (px, pz) toward (nx, nz) without walking into another player: a step into someone is projected onto
  // the contact circle, which drops the part of the step that points into them and keeps the part along the contact
  // -- so a head-on push stops and anything at an angle slides past. Nobody is pushed; only my step changes.
  function collidePlayers(px, pz, nx, nz) {
    const mine = playerRadiusAt(nx, nz);
    for (const o of otherCircles()) {
      const min = mine + o.r;
      let dx = nx - o.x; let dz = nz - o.z; let d = Math.hypot(dx, dz);
      if (d >= min) continue;
      const bx = px - o.x; const bz = pz - o.z; const before = Math.hypot(bx, bz);
      if (before < min - 0.01) { // already overlapping (lag): ease apart a little, back toward the side I came from
        const ux = before > 1e-4 ? bx / before : (d > 1e-4 ? dx / d : 1); const uz = before > 1e-4 ? bz / before : (d > 1e-4 ? dz / d : 0);
        const target = Math.min(min, before + SEPARATE_STEP);
        nx = o.x + ux * target; nz = o.z + uz * target;
        continue;
      }
      // the step would end past their centre (or on it): stop at the contact on my side, never on the far side
      if (d < 1e-4 || dx * bx + dz * bz <= 0) { dx = bx; dz = bz; d = before || 1; }
      nx = o.x + (dx / d) * min; nz = o.z + (dz / d) * min;
    }
    return [nx, nz];
  }

  // v1.10.0: hundreds of trees and lamps on the island, so the solids are looked up in a coarse grid.
  // v1.10.16: each circle is listed in every cell from which a character (radius up to 0.5) could touch it -- listed
  // only where the circle itself lies, one standing just across a cell edge from it was not checked against it.
  // v1.10.93 마을 소품 (the mural, easel, stage, lamps, toolbox, book cart): solid from the start, as the grid is made once
  // -- A-7: the book cart only while it is out (the librarian's ask; it stood unseen in the town hall's yard)
  for (const v of globalThis.IslandTerrain.villageSolids()) {
    if (v === globalThis.IslandTerrain.MUSEUM && globalThis.IslandTerrain.dalmaru) { /* (361 문제 기록 975ab8e0 「몇몇 건물 파고들어가져」: the 9 x 7.2 m 박물관 under one 4 m circle -- its ends and corners walked into, up to 1.5 m; its walls' outline now, 0.5 m circles every 0.6 m, and its middle) */
      const c = Math.cos(v.yaw); const s = Math.sin(v.yaw); const W = 4.5 - 0.5; const D = 3.6 - 0.5; const add = (lx, lz, r) => solids.push({ x: v.x + lx * c + lz * s, z: v.z - lx * s + lz * c, r, shaped: 'museum' }); /* (464: Rapier has the model's box instead) */
      for (let t = -W; t <= W + 1e-6; t += (2 * W) / Math.ceil((2 * W) / 0.6)) { add(t, -D, 0.5); add(t, D, 0.5); }
      for (let t = -D; t <= D + 1e-6; t += (2 * D) / Math.ceil((2 * D) / 0.6)) { add(-W, t, 0.5); add(W, t, 0.5); }
      add(0, 0, 3.1); add(-1.5, 0, 3.1); add(1.5, 0, 3.1); continue;
    }
    solids.push({ x: v.x, z: v.z, r: v.r * 0.8, ...(v === globalThis.IslandTerrain.VILLAGE.bookcart ? { off: () => !village?.cart?.visible } : {}) });
  }
  prepareTogether(); prepareGuide(); // B 47: the 우체통 and the guide resident (their solids are village ones)
  // 묶음 4: a house stands in the way, an empty lot does not -- 4-2: as big as its stage (the 오두막 one circle, the 작은 집
  // 6 x 5 m two, the 큰 집 9.4 x 6.6 m and its veranda six; house-local x, z (front -z), r)
  const HOUSE_CIRCLES = { 1: [[0, 0.2, 2.2]], 2: [[-1.5, 0.3, 2.5], [1.5, 0.3, 2.5]], 3: [[-3.2, 1.2, 3], [0, 1.2, 3], [3.2, 1.2, 3], [-3.3, -2.3, 2.3], [0, -2.3, 2.3], [3.3, -2.3, 2.3],
    /* (313 A5 「여기로 그냥 뚫고 지나가버릴수가 있어」: the 큰 집's four bushes before its veranda (model z -6.18 ~ -5.32, x ±1.27 ~ ±3.03)
       and the veranda's front corners (its edge at z -5.2) stood outside the circles -- walked through; the steps' foot open, the door's spot (island-home DOOR: 6.9 out) 1.5 m off any; the veranda itself blocked -- SPACE from the steps) */
    [-1.3, -4.75, 0.5], [0, -4.6, 0.55], [1.3, -4.75, 0.5], [-2.45, -5.75, 0.55], [-1.6, -5.75, 0.45], [1.6, -5.75, 0.45], [2.45, -5.75, 0.55], [-3.7, -4.75, 0.55], [-4.7, -4.75, 0.5], [3.7, -4.75, 0.55], [4.7, -4.75, 0.5]] };
  for (const lot of HOME.LOTS) for (const [st, list] of Object.entries(HOUSE_CIRCLES)) for (const [lx, lz, r] of list) { const c = Math.cos(lot.yaw); const s = Math.sin(lot.yaw); solids.push({ x: lot.x + lx * c + lz * s, z: lot.z - lx * s + lz * c, r, ...(st === '3' ? { shaped: 'house3' } : {}), off: () => !homesShown.get(lot.id)?.owned || Math.min(3, homesShown.get(lot.id).stage) !== Number(st) }); } // (v1.10.225: the 2층 큰 집 stands on the 큰 집's ground -- it had none)
  const GRID = 8; const grid = new Map();
  for (const s of solids) {
    const reach = s.r + 0.5;
    for (let gx = Math.floor((s.x - reach) / GRID); gx <= Math.floor((s.x + reach) / GRID); gx += 1) {
      for (let gz = Math.floor((s.z - reach) / GRID); gz <= Math.floor((s.z + reach) / GRID); gz += 1) {
        const key = `${gx},${gz}`; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(s);
      }
    }
  }
  // v1.10.41: the mayor's gate, open once he has let me in; v1.10.38: October's decorations only while they are out (A-7:
  // by the decorations, not the night -- v1.10.90 parted them); A-7: what is not there now (`off`) is not in the way
  const gridTagged = new Map(); // (v1.10.225: circles put in after the grid was made -- a yard's pieces -- by their tag)
  /* 1.10.464 Rapier 시험판 (결정 178 B): with ?physics=rapier (or PlazaDebug().physics('rapier')) my walk goes through Rapier -- the
     circles as cylinders, the 박물관 and the 큰 집 as boxes from their models (museum_exterior 9 x 7.2 m; home_manor_body: the walls
     x -4.9 ~ 5.5 (its side boxes), back 3.5, the veranda's edge -5.2, and the two bush rows x ±1.27 ~ ±3.03, z -6.18 ~ -5.32 -- the
     steps' foot open) instead of their circles; the same blocksNow. Off: nothing fetched, the circles as ever; a failed load: the circles. */
  let physics = null; let physicsLoading = null; const physicsInfo = { want: false, on: false, failed: false, loadMs: null, readyMs: null, colliders: 0, models: { hull: 0, mesh: 0 }, columns: 0, shaped: 0, scanMs: 0 }; const taggedLists = new Map();
  const HOUSE_BOXES = [[0.3, -0.85, 5.2, 4.35], [-2.15, -5.75, 0.88, 0.43], [2.15, -5.75, 0.88, 0.43]]; /* (house-local x, z, half x, half z; front -z) */
  const physicsShapes = () => { const out = []; const M = globalThis.IslandTerrain.MUSEUM; if (globalThis.IslandTerrain.dalmaru) out.push({ x: M.x, z: M.z, hx: 4.5, hz: 3.6, yaw: M.yaw });
    for (const lot of HOME.LOTS) { const c = Math.cos(lot.yaw); const s = Math.sin(lot.yaw); for (const [lx, lz, hx, hz] of HOUSE_BOXES) out.push({ x: lot.x + lx * c + lz * s, z: lot.z - lx * s + lz * c, hx, hz, yaw: lot.yaw, off: () => !homesShown.get(lot.id)?.owned || Math.min(3, homesShown.get(lot.id).stage) !== 3 }); }
    { const R = globalThis.IslandTerrain.TOWNHALL_ROOM; out.push({ x: R.x, z: R.z + globalThis.IslandTerrain.deskLine() - 0.45 - 0.05, hx: R.w / 2, hz: 0.05, yaw: 0 }); } /* (473 결정 204 C: a see-through wall before the 관공서's desks -- the clerks' side not walked into; 0.45 my body) */
    return out; };
  /* (474, #629 검토: one start at a time, loading and its passes -- asked again meanwhile, its answer; off drops it, and a start left behind never clears a newer one) */
  let physicsStarting = null;
  function physicsSet(on) {
    physicsInfo.want = Boolean(on);
    if (!on) physicsStarting = null;
    if (on && physicsStarting) return physicsStarting;
    const p = physicsStart(on); if (!on || physics) return p;
    physicsStarting = p; const clear = () => { if (physicsStarting === p) physicsStarting = null; }; p.then(clear, clear); return p;
  }
  async function physicsStart(on) {
    if (!on) { physics?.free(); physics = null; physicsSeen.clear(); physicsWalk = null; physicsInfo.on = false; return { ...physicsInfo }; }
    if (physics) return { ...physicsInfo };
    physicsLoading ||= createRapierWalk({ load: () => import(RAPIER_URL), radius: PLAYER_R, doorRadius: DOOR_PLAYER_R /* (482) */, solids: solids.filter((o) => !o.shaped), shapes: physicsShapes(), blocks: (o) => blocksNow(o), ground: (x, z) => heightAt(x, z) /* (472: the ground from the same function the island is drawn from) */ });
    const w = await physicsLoading; physicsLoading = null;
    if (!w) { physicsInfo.failed = true; physicsInfo.want = false; return { ...physicsInfo }; }
    if (w === physics) { while (physics === w && !physicsInfo.on) await new Promise((q) => setTimeout(q, 0)); return { ...physicsInfo }; } /* (off and on again while it loaded: the first start took it -- its end) */
    if (!physicsInfo.want || physics) { w.free(); return { ...physicsInfo }; }
    for (const [tag, list] of taggedLists) w.setTagged(tag, list);
    physics = w; const ts = performance.now(); const p0 = physicsInfo.passes || 0; /* (474: two whole passes in 8 ms slices -- at once they held the page 2 s; the cover waits, on only after) */
    while ((physicsInfo.passes || 0) < p0 + 2 && physics === w) { if (running) physicsScan(8); await new Promise((r) => setTimeout(r, running ? 0 : 200)); } /* (474 결정 214 A ②: gone to a game room -- 오목, 윷 -- the start waits; nothing shaped there) */
    if (physics !== w) return { ...physicsInfo };
    Object.assign(physicsInfo, { on: true, failed: false, loadMs: w.loadMs, readyMs: w.readyMs, shapeMs: Math.round(performance.now() - ts), onAt: Math.round(performance.now()) }); /* (474: the loading cover's 「땅·충돌 준비」 ends after this -- onAt) */ /* (two whole passes: the second shapes what the first found still) */ return { ...physicsInfo };
  }
  /* 1.10.471 Rapier 1단계 a (결정 182 A): what is drawn stands for its circles -- every 3 s while on, each still mesh in the scene (twice found at
     the same place: not a walker, a car, a held thing; no skinned body, nothing on a bone) not yet looked at, and each of a batch's
     instances: the blocking circles whose middle it covers and whose body band (BAND over the ground) it reaches -- its triangles in that
     band go to Rapier (rapier-walk addModel) and those circles' columns away. A circle no model covers keeps its column (a fence of rings,
     a moving car's, a festival's); one a model covers keeps its own blocksNow. */
  const physicsSeen = new Map(); const physicsSkip = new WeakSet(); const physicsRest = new WeakMap(); /* (473: moved three times -- left 10 s, then looked at again: a home's piece carried, then set down) */ /* (mesh -> { key, made: its models | null }; the bones', the moving: in physicsSkip -- gone with them, #626) */ const shapeBox = new THREE.Box3(); const shapeM = new THREE.Matrix4(); const shapeV = new THREE.Vector3();
  /* (#626 검토: the band from the lowest to the highest ground under the circle -- on a slope my feet below its middle's ground still meet it) */
  /* 1.10.473 Rapier 1단계 c (결정 203 B 「장소에 동일하게」): the rooms the same way -- each room a rectangle (1 m past its walls) that owns the
     meshes in it as a circle does, the band over its floor, cut to the rectangle; the walk inside through Rapier on that floor. Off: the rooms' clamps */
  let physRooms = null;
  const PHYS_ROOMS = () => physRooms ||= [
    ROOM, STORE.ROOM, FASH.ROOM, FURN.ROOM, PETS.ROOM, JAIL.ROOM, ...Object.values(MUS.ROOMS), EX.ROOM, DEN.ROOM,
    ...HOME.LOTS.flatMap((lot) => [HOME.roomOf(lot), HOME.roomOf({ ...lot, upper: true })].map((q) => ({ ...q, w: 16, d: 13 }))),
  ].map((q) => ({ room: true, x: q.x, z: q.z, hx: q.w / 2 + 1, hz: q.d / 2 + 1, r: Math.hypot(q.w / 2 + 1, q.d / 2 + 1), floor: q.y }));
  const groundSpan = (o) => { if (o.room) return [o.floor, o.floor]; const h = [heightAt(o.x, o.z), heightAt(o.x + rr(o), o.z), heightAt(o.x - rr(o), o.z), heightAt(o.x, o.z + rr(o)), heightAt(o.x, o.z - rr(o))]; return [Math.min(...h), Math.max(...h)]; };
  const OCT = Array.from({ length: 8 }, (_, e) => [Math.cos(e * Math.PI / 4), Math.sin(e * Math.PI / 4)]);
  /* (272 A 행사 가판대: a festival's rings -- shown now and then, r 0 when off -- shaped from their models at their shown size `on` (only ever smaller than
     the ring: the SPACE spot in front stays open); whether one blocks now is still blocksNow's, so a festival over lets them go with its rings) */
  const rr = (o) => Math.max(o.r || 0, o.on || 0);
  const PHYS_SKIP = (o) => !(rr(o) > 0) || o.taxi || o.shaped;
  /* (474 결정 214 A: a generator -- it stops every few hundred triangles and after each shape made, and the scan picks it up in its next slice: one big mesh came in whole, 71 ms on the phone) */
  function* physicsShapeOne(geo, mw, into) {
    if (!geo.boundingBox) geo.computeBoundingBox(); shapeBox.copy(geo.boundingBox).applyMatrix4(mw);
    if (shapeBox.max.x - shapeBox.min.x > 60 || shapeBox.max.z - shapeBox.min.z > 60) return into; /* (the ground, the sea) */
    const owners = [];
    for (let gx = Math.floor(shapeBox.min.x / GRID); gx <= Math.floor(shapeBox.max.x / GRID); gx += 1) for (let gz = Math.floor(shapeBox.min.z / GRID); gz <= Math.floor(shapeBox.max.z / GRID); gz += 1) for (const o of grid.get(`${gx},${gz}`) || []) {
      if (PHYS_SKIP(o) || owners.includes(o) || o.x < shapeBox.min.x - rr(o) || o.x > shapeBox.max.x + rr(o) || o.z < shapeBox.min.z - rr(o) || o.z > shapeBox.max.z + rr(o)) continue; /* (#626 검토: any mesh over the circle -- a shop's walls each their own mesh -- not only the one over its middle) */
      const g = groundSpan(o); if (shapeBox.max.y > g[0] + BAND[0] && shapeBox.min.y < g[1] + BAND[1]) owners.push(o);
    }
    for (const o of PHYS_ROOMS()) if (shapeBox.max.x > o.x - o.hx && shapeBox.min.x < o.x + o.hx && shapeBox.max.z > o.z - o.hz && shapeBox.min.z < o.z + o.hz && shapeBox.max.y > o.floor + BAND[0] && shapeBox.min.y < o.floor + BAND[1]) owners.push(o); /* (473) */
    if (!owners.length) return into;
    const pos = geo.attributes.position; const idx = geo.index; const n = idx ? idx.count : pos.count; const outs = owners.map(() => []); const grounds = owners.map(groundSpan);
    /* (the circles by 2 m cell: a triangle asks only the few round it, not all of a big cell's hundreds) */
    const cells = new Map(); owners.forEach((o, oi) => { for (let cx = Math.floor((o.x - rr(o)) / 2); cx <= Math.floor((o.x + rr(o)) / 2); cx += 1) for (let cz = Math.floor((o.z - rr(o)) / 2); cz <= Math.floor((o.z + rr(o)) / 2); cz += 1) { const key = cx * 100003 + cz; let l = cells.get(key); if (!l) cells.set(key, (l = [])); l.push(oi); } }); const asked = new Set(); const t = [0, 0, 0, 0, 0, 0, 0, 0, 0]; /* (each circle its own shape: one hull round two circles would fill the way between) */
    for (let k = 0; k + 2 < n; k += 3) {
      if (k && k % 768 === 0) yield;
      for (let j = 0; j < 3; j += 1) { shapeV.fromBufferAttribute(pos, idx ? idx.getX(k + j) : k + j).applyMatrix4(mw); t[j * 3] = shapeV.x; t[j * 3 + 1] = shapeV.y; t[j * 3 + 2] = shapeV.z; }
      if (!t.every(Number.isFinite)) continue; /* (an instance never placed) */
      const tx0 = Math.min(t[0], t[3], t[6]); const tx1 = Math.max(t[0], t[3], t[6]); const tz0 = Math.min(t[2], t[5], t[8]); const tz1 = Math.max(t[2], t[5], t[8]); const ty0 = Math.min(t[1], t[4], t[7]); const ty1 = Math.max(t[1], t[4], t[7]);
      asked.clear(); for (let cx = Math.floor(tx0 / 2); cx <= Math.floor(tx1 / 2); cx += 1) for (let cz = Math.floor(tz0 / 2); cz <= Math.floor(tz1 / 2); cz += 1) for (const oi of cells.get(cx * 100003 + cz) || []) asked.add(oi);
      for (const oi of asked) {
        const o = owners[oi]; if (tx1 < o.x - rr(o) || tx0 > o.x + rr(o) || tz1 < o.z - rr(o) || tz0 > o.z + rr(o)) continue; /* (not near this circle) */
        const lo = grounds[oi][0] + BAND[0]; const hi = grounds[oi][1] + BAND[1]; if (ty1 <= lo || ty0 >= hi) continue; /* (the band over this circle's ground) */
        /* (only the part in the band -- a canopy dipping to 1.6 m is not its whole width at my chest: cut at both planes; and only inside
           the circle -- an octagon round it: what the circles left open (under a tent, a path past a rock drawn wider than its circle)
           stays open; the model only makes a circle smaller -- thin, hollow -- never bigger. Then fanned) */
        let q = [[t[0], t[1], t[2]], [t[3], t[4], t[5]], [t[6], t[7], t[8]]];
        const cut = (side) => { const next = []; for (let k2 = 0; k2 < q.length; k2 += 1) { const p0 = q[k2]; const p1 = q[(k2 + 1) % q.length]; const sa = side(p0); const sb = side(p1); if (sa <= 0) next.push(p0); if ((sa <= 0) !== (sb <= 0)) { const u = sa / (sa - sb); next.push([p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u, p0[2] + (p1[2] - p0[2]) * u]); } } q = next; };
        cut((p) => lo - p[1]); if (q.length >= 3) cut((p) => p[1] - hi);
        if (o.room) { cut((p) => p[0] - o.x - o.hx); if (q.length >= 3) cut((p) => o.x - o.hx - p[0]); if (q.length >= 3) cut((p) => p[2] - o.z - o.hz); if (q.length >= 3) cut((p) => o.z - o.hz - p[2]); } /* (473: a room -- its rectangle) */
        else for (let e = 0; e < 8 && q.length >= 3; e += 1) { const nx = OCT[e][0]; const nz = OCT[e][1]; cut((p) => (p[0] - o.x) * nx + (p[2] - o.z) * nz - rr(o)); }
        const out = outs[oi]; for (let k2 = 1; k2 + 1 < q.length; k2 += 1) out.push(...q[0], ...q[k2], ...q[k2 + 1]);
      }
    }
    for (let oi = 0; oi < owners.length; oi += 1) { if (!outs[oi].length) continue; const m = physics.addModel(new Float32Array(outs[oi]), [owners[oi]]); if (m) into.push(m); yield; }
    return into;
  }
  /* (a pass over the scene in slices -- 3 ms every 0.2 s, picked up where it stopped: a whole walk at once was 13 ms; Rapier's start and
     the tests' 'scan' do it whole) */
  let physicsWalk = null; let physicsLive = new Set();
  function physicsVisit(o, until = Infinity) {
    if (o.userData.noPhysics) return 'skip'; /* (473: people and pets, all of them) */
    if (!o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || physicsSkip.has(o) || physicsRest.get(o) > performance.now()) return;
    if (o.material?.transparent && o.material.depthWrite === false) { if (physicsSeen.has(o)) physicsLive.add(o); return; } /* (474: glass and the like never shaped; one shaped already and faded now -- a building before the camera -- keeps its shape) */
    for (let a = o.parent; a; a = a.parent) if (a.isBone || a.isSkinnedMesh) { physicsSkip.add(o); return; }
    physicsLive.add(o); const e = o.matrixWorld.elements; const key = `${e[0]},${e[2]},${e[5]},${e[12]},${e[13]},${e[14]}` + (o.isInstancedMesh ? `|${o.count}|${o.userData.fillRev || 0}` : '') /* (not the batch's version: it ticks as the batch is redrawn) */;
    let st = physicsSeen.get(o);
    const eager = !st && shapeFor?.hold && mySpace !== 'island' && mySpace !== 'home'; /* (482 총괄 2 ②: in a room, its things are fixed -- shaped on the first look, no still-check) */
    if (eager) { physicsDirty += 1; st = { key, made: null, moves: 0 }; physicsSeen.set(o, st); }
    else if (!st || st.key !== key) { if (!st && !physicsRest.has(o)) physicsDirty += 1; /* (#636 review: the movers -- cars, boats -- not counted: else every frame forever) */ if (st?.made) for (const m of st.made) physics.removeModel(m); const moves = st ? (st.moves || 0) + (st.key.split('|').slice(0, -1).join('|') === key.split('|').slice(0, -1).join('|') && o.isInstancedMesh ? 0 : 1) : 0; /* (485 B5: copies re-arranged -- not a move) */ if (moves >= 3) { physicsSeen.delete(o); physicsRest.set(o, performance.now() + 10000); } else physicsSeen.set(o, { key, made: null, moves }); return; } /* (new or moved: still there next pass? Moved three times -- a bobbing decoration, a batch redrawn as it goes: left to its circles) */
    if (st.made && !st.gen && !(st.next < o.count)) return true;
    st.moves = 0; /* (473: still -- its moves start again) */
    st.made ||= [];
    const run = () => { while (!st.gen.next().done) if (performance.now() > until) return false; st.gen = null; return true; }; /* (474: one mesh over several slices -- its own matrix, the shared one moves on) */
    if (st.gen && !run()) return false;
    if (o.isInstancedMesh) { for (let i = st.next || 0; i < o.count; i += 1) { if (performance.now() > until) { st.next = i; return false; } o.getMatrixAt(i, shapeM); st.next = i + 1; st.gen = physicsShapeOne(o.geometry, shapeM.clone().premultiply(o.matrixWorld), st.made); if (!run()) return false; } st.next = o.count; } /* (a batch of thousands: in slices too) */
    else if (!st.started) { st.started = true; st.gen = physicsShapeOne(o.geometry, o.matrixWorld.clone(), st.made); if (!run()) return false; }
    return true;
  }
  /* (482 문제 기록 b7d82baf · 1facb261: a room just entered, a door just swung -- shaped at once, not when the slow pass comes round: two whole
     passes, a new mesh taken on the second; a room's change is a still moment) */
  /* (482 총괄: on a place change the short cover waits for this place's shapes -- two whole passes, 8 ms a frame; my walk held till then, 8 s at most) */
  let shapeFor = null; const shapeTimes = {};
  /* (482 총괄 ①, CI: a room's hold waited for a whole scene's pass -- 24~35 s on a slow runner: the scene's top groups over my room
     first (their boxes kept), the hold over when they are done; the whole pass after, as before) */
  const topBoxes = new WeakMap(); let physicsPart = null;
  function roomParts() {
    const m = me.root.position; const R = PHYS_ROOMS().find((o) => Math.abs(m.x - o.x) < o.hx && Math.abs(m.z - o.z) < o.hz); if (!R) return null;
    const out = []; for (const c of scene.children) { const k = `${c.position.x},${c.position.y},${c.position.z},${c.children.length}`; let t = topBoxes.get(c); if (!t || t.k !== k) { t = { k, b: new THREE.Box3().setFromObject(c) }; topBoxes.set(c, t); } const b = t.b; /* (482~490 검토 C3: kept with where the group stood -- a home's group moves lot to lot) */ if (!b.isEmpty() && b.max.x > R.x - R.hx && b.min.x < R.x + R.hx && b.max.z > R.z - R.hz && b.min.z < R.z + R.hz && b.max.y > R.floor - 1 && b.min.y < R.floor + 6) out.push(c); }
    return out.length ? out : null;
  }
  const physicsNow = (hold = false) => { if (!physics) return; physicsWalk = null; const held = mySpace !== 'island' && (hold || Boolean(shapeFor?.hold)); /* (482~490 검토 C4: a room's unfinished hold not carried out onto the island) */ physicsPart = null; shapeFor = { p0: physicsInfo.passes || 0, t0: performance.now(), spent: 0, last: performance.now(), hold: held, part: held ? 'ask' : false, space: mySpace }; }; /* (the part found on the next frame: setSpace asks before it puts me there) */ /* (482 CI: on the island no hold -- a whole island's pass is 24~35 s on a slow runner; its shapes eager, the walk free; the rooms, small, held) */
  function stepShaping() {
    if (!shapeFor) { if (physics && running && (physicsWalk || physicsDirtyLast)) physicsScan(3); return; } if (!physics) { shapeFor = null; return; }
    if (shapeFor.part === 'ask') { physicsPart = roomParts(); shapeFor.part = Boolean(physicsPart); physicsInfo.partTop = physicsPart ? `${physicsPart.length}/${scene.children.length}` : null; }
    if (shapeFor.part && !physicsPart && shapeFor.space === 'home' && !shapeFor.again) { shapeFor.again = true; physicsPart = roomParts(); } /* (482~490 검토 C2: a home's things are shaped on their second, still look -- its part walked twice, as its whole pass is) */
    physicsScan(8); const tn = performance.now(); shapeFor.spent += Math.min(100, tn - shapeFor.last); shapeFor.last = tn; const ms = shapeFor.spent; /* (#636 review: frames' time -- a phone's app in the back no 8 s) */
    if (shapeFor.part ? !physicsPart : (physicsInfo.passes || 0) >= shapeFor.p0 + (shapeFor.hold && shapeFor.space !== 'island' && shapeFor.space !== 'home' ? 1 : 2)) { if (shapeFor.hold) shapeTimes[shapeFor.space] = Math.round(ms); shapeFor = null; }
    else if (ms > 8000) { physicsInfo.shapeTimedOut = shapeFor.space; if (shapeFor.hold) try { window.dispatchEvent(new CustomEvent('gc:shape-slow', { detail: { space: shapeFor.space } })); } catch { /* (no window) */ } shapeFor = null; }
  }
  let physicsDirty = 0; let physicsDirtyLast = 1; /* (482 ④: a pass that found something new or moved -- the next runs every frame) */
  function physicsScan(budget = Infinity) {
    if (!physics) return; const t0 = performance.now();
    if (physicsPart) { if (!physicsLive) physicsLive = new Set(); const until = t0 + budget; while (physicsPart.length && performance.now() < until) { const o = physicsPart.pop(); const v = physicsVisit(o, until); if (v === false) { physicsPart.push(o); break; } if (v !== 'skip') for (const c of o.children) physicsPart.push(c); } if (!physicsPart.length) physicsPart = null; return; } /* (482 ①: my room first -- no end-of-pass sweep for a part) */
    if (!physicsWalk) { physicsWalk = [scene]; physicsLive = new Set(); if (budget === Infinity) scene.updateMatrixWorld(); /* (a whole pass before the first frame: its places as they will be) */ }
    const until = t0 + budget;
    while (physicsWalk.length && performance.now() < until) { const o = physicsWalk.pop(); const v = physicsVisit(o, until); if (v === false) { physicsWalk.push(o); break; } if (v !== 'skip') for (const c of o.children) physicsWalk.push(c); }
    if (budget !== Infinity) physicsInfo.scanMs = Math.max(physicsInfo.scanMs || 0, Math.round((performance.now() - t0) * 10) / 10);
    if (physicsWalk.length) return;
    physicsWalk = null; physicsDirtyLast = physicsDirty; physicsDirty = 0;
    for (const [o, st] of physicsSeen) if (st && !physicsLive.has(o)) { if (st.made) for (const m of st.made) physics.removeModel(m); physicsSeen.delete(o); } /* (gone from the scene) */
    let hull = 0; let mesh = 0; const shaped = new Set(); for (const st of physicsSeen.values()) if (st?.made) for (const m of st.made) { if (m.kind === 'hull') hull += 1; else mesh += 1; for (const w of m.owners) shaped.add(w); }
    Object.assign(physicsInfo, { models: { hull, mesh }, colliders: physics.count(), columns: physics.columns(), shaped: shaped.size, passes: (physicsInfo.passes || 0) + 1 });
  }
  /* (482 총괄: any jump of mine -- a taxi's or train's stop, a door, a warp, carried off, the first place after login -- shaped at once there and
     again 1.5 s on, when the near models have come; the slow pass only for the rest) */
  let physicsWas = null; let physicsAgain = 0;
  setInterval(() => { if (!physics || !running) return; const p = me.root.position; const aboard = Boolean(riding || taxiRide || myBoat); const jumped = physicsWas && ((Math.hypot(p.x - physicsWas.x, p.z - physicsWas.z) > 8 && !aboard) || (physicsWas.aboard && !aboard)); physicsWas = { x: p.x, z: p.z, aboard };
    if (jumped && mySpace !== 'island') { physicsNow(true); /* (482 CI, 네온: on the island a jump keeps the background scan -- a whole island's pass every frame slowed a slow runner's frames) */ physicsAgain = performance.now() + 1500; } else if (physicsAgain && performance.now() > physicsAgain && !shapeFor) { physicsAgain = 0; physicsNow(); } /* (#636 review: not over a hold still going -- its passes kept) */ else if (!shapeFor) physicsScan(3); }, 200);
  function setGridSolids(tag, list) {
    taggedLists.set(tag, list); physics?.setTagged(tag, list); /* (464) */
    for (const { key, s: o } of gridTagged.get(tag) || []) { const l = grid.get(key); const i = l ? l.indexOf(o) : -1; if (i >= 0) l.splice(i, 1); }
    const added = [];
    for (const o of list) { const reach = Math.max(o.r || 0, o.on || 0) + 0.5; /* (272 A: a ring shown now and then -- at its shown size) */ for (let gx = Math.floor((o.x - reach) / GRID); gx <= Math.floor((o.x + reach) / GRID); gx += 1) for (let gz = Math.floor((o.z - reach) / GRID); gz <= Math.floor((o.z + reach) / GRID); gz += 1) { const key = `${gx},${gz}`; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(o); added.push({ key, s: o }); } }
    gridTagged.set(tag, added);
  }
  const blocksNow = (o) => !((o.hw && !decorOn) || (o.gate && yard.isOpen()) || o.off?.() || (o.on && !(o.r > 0))); /* (486: a ring shown now and then, off while its r is 0 -- Rapier's column is made at its `on`) */
  /* 1.10.481 던지고 맞히기 (throw-hit.js): a throw's path from (x, z) toward yaw at chest height -- Rapier's ray when on, the circles when not */
  const throwPath = (kind = 'shield', yaw = me.root.rotation.y, x = me.root.position.x, z = me.root.position.z) => { const y = heightAt(x, z) + 1.1; const cast = physics?.castWall ? (px, pz, dx, dz, max) => physics.castWall(px, y, pz, dx, dz, max) : window.ThrowHit.castCircles(solids, blocksNow); return { ...window.ThrowHit.fly({ x, z }, yaw, kind, cast), rapier: Boolean(physics?.castWall) }; };
  const solidsNear = (x, z) => { const list = grid.get(`${Math.floor(x / GRID)},${Math.floor(z / GRID)}`) || []; return list.every(blocksNow) ? list : list.filter(blocksNow); };
  const pushOutRadius = (nx, nz, radius) => {
    // A move can be inside two nearby circles (for example a fence next to a tree), so settle a few times.
    for (let pass = 0; pass < 3; pass += 1) {
      let changed = false;
      for (const s of solidsNear(nx, nz)) {
        let dx = nx - s.x; let dz = nz - s.z; let dist = Math.hypot(dx, dz); const min = s.r + radius;
        if (dist >= min) continue;
        if (dist < 1e-6) { dx = 1; dz = 0; dist = 1; }
        nx = s.x + (dx / dist) * min; nz = s.z + (dz / dist) * min; changed = true;
      }
      if (!changed) break;
    }
    return [nx, nz];
  };
  const pushOut = (nx, nz) => pushOutRadius(nx, nz, PLAYER_R);
  if (window.__testPhysics ? window.__testPhysics === 'rapier' : wantRapier(location.search)) physicsSet(true); /* (474: on unless ?physics=circles; a test run PHYSICS=circles|rapier) */

  // v1.10.7 당일 위치: today's last spot from the server (already on standable ground there); out of a tree, a lamp or
  // a building it may have been put into since, and the plaza if that still leaves it somewhere one cannot stand.
  if (startAt && Number.isFinite(startAt.x) && Number.isFinite(startAt.z)) {
    const [sx, sz] = pushOut(startAt.x, startAt.z);
    if (walkable(sx, sz)) me.root.position.set(sx, heightAt(sx, sz), sz);
  }
  // (361 문제 기록 4f5588e0 「이렇게 되고 앞으로 올라갈 수가 없어」, 사용자 2A: a slow frame's step (0.5~1 m) went over a cliff's 1 m face --
  // down the 2.5 m ledge above the quarry, no way back up. The way there looked at every 0.3 m: standable, and no drop over 0.9 m in one)
  const clearWay = (ax, az, bx, bz) => {
    const len = Math.hypot(bx - ax, bz - az); if (len > 3) return walkable(bx, bz); /* (a jump -- a door's place, a warp: where it lands only) */
    const n = Math.max(1, Math.ceil(len / 0.3)); let y = heightAt(ax, az);
    for (let k = 1; k <= n; k += 1) { const x = ax + ((bx - ax) * k) / n; const z = az + ((bz - az) * k) / n; if (!walkable(x, z)) return false; const h = heightAt(x, z); if (y - h > 0.9) return false; y = h; }
    return true;
  };
  const tryMove = (nx, nz) => {
    if (shapeFor?.hold) return; /* (482: not into a place whose walls are not made yet) */
    const p = me.root.position;
    if (platform) { const q = R.platformClamp(platform.line, platform.station, nx, nz); p.set(q.x, q.y, q.z); return; }
    const roomY = mySpace === 'townhall' ? ROOM.y : (mallRoom(mySpace) || (mySpace === 'jail' ? jailRoom : mySpace === 'museum' ? museumRoom : mySpace === 'exchange' ? exchangeRoom : mySpace === 'den' ? denRoom : mySpace === 'home' ? homeRoom : null))?.ROOM.y;
    if (physics && roomY !== undefined) { [nx, nz] = collidePlayers(p.x, p.z, nx, nz); if (Math.hypot(nx - p.x, nz - p.z) <= 3) [nx, nz] = physics.move(p.x, p.z, nx, nz, roomY, true, slimAt(p.x, p.z)); if (mySpace === 'jail' && (jailInmate === true || (jailInmate === false && JAIL.inCell(nx, nz, 0.35)))) ({ x: nx, z: nz } = JAIL.clamp(nx, nz, jailInmate)); p.set(nx, roomY, nz); return; } /* (473 결정 203 B: a room as outside -- its models in Rapier; the cell kept as the jail's rule) */
    if (mySpace === 'townhall') { [nx, nz] = collidePlayers(p.x, p.z, nx, nz); const q = globalThis.IslandTerrain.roomClamp(nx, nz); p.set(q.x, ROOM.y, q.z); return; } // v1.10.84
    if (mallRoom(mySpace) || mySpace === 'home' || mySpace === 'jail' || mySpace === 'museum' || mySpace === 'exchange' || mySpace === 'den') { const R = mallRoom(mySpace) || (mySpace === 'jail' ? jailRoom : mySpace === 'museum' ? museumRoom : mySpace === 'exchange' ? exchangeRoom : mySpace === 'den' ? denRoom : homeRoom); [nx, nz] = collidePlayers(p.x, p.z, nx, nz); const q = R.clamp(nx, nz); p.set(q.x, R.ROOM.y, q.z); return; } // v1.10.92, 묶음 2
    [nx, nz] = collidePlayers(p.x, p.z, nx, nz);
    /* (1.10.441 ④ C2, notes engine-borrow §2-3: swept -- a step over 0.3 m pushed out every 0.3 m on the way, as the islanders' (island-npcs move):
       a fast bike's 0.69 m step went past a fence's 0.65 m half; a jump over 3 m (a door's place, a warp) only where it lands) */
    const stepLen = Math.hypot(nx - p.x, nz - p.z);
    if (physics && stepLen <= 3) [nx, nz] = physics.move(p.x, p.z, nx, nz, p.y, false, slimAt(p.x, p.z)); /* (471: at my feet's height -- the models stand where they are drawn) */ /* (464 Rapier: the capsule swept and slid; a jump over 3 m lands as ever) */
    else if (stepLen > 0.3 && stepLen <= 3) { const n = Math.ceil(stepLen / 0.3); const sx = (nx - p.x) / n; const sz = (nz - p.z) / n; let cx = p.x; let cz = p.z; for (let k = 0; k < n; k += 1) [cx, cz] = pushOut(cx + sx, cz + sz); nx = cx; nz = cz; }
    else [nx, nz] = pushOut(nx, nz);
    if (!clearWay(p.x, p.z, nx, nz)) { // the sea, a stream, the pond or a cliff edge: slide along it if one axis still works
      if (clearWay(p.x, p.z, nx, p.z)) nz = p.z; else if (clearWay(p.x, p.z, p.x, nz)) nx = p.x; else return;
    }
    p.x = nx; p.z = nz; p.y = heightAt(nx, nz);
  };
  const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

  let overview = false; let overviewAt = [20, 550, -45]; let riding = null; // initialize before the first camera placement
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const OFFSET = new THREE.Vector3(0, 7.4, 10.8);
  const CAM_DIST = Math.hypot(OFFSET.y, OFFSET.z); const CAM_ELEV = Math.atan2(OFFSET.y, OFFSET.z); // the default view: 13.1 away, 34.4° up
  const CAM_CLEAR = 1.0; let camDist = CAM_DIST; let camWall = null; let camWallOn = true; const CAM_WALL_MIN = 3; /* (272 A: what pulled the camera in, its distance; off only for the see-through tests) */ let bridgeK = 0; /* (399: an upright screen on a long bridge) */  // 문제 기록 7 (2026-10-21 「카메라는 직접 조작해서 보이게」): no lift over walls any more (a building in the way is
  // see-through); the camera keeps CAM_CLEAR over gentle ground only -- ground rising CAM_STEEP..+3 m above my feet
  // (a cliff, the ridge) lets go of it smoothly and the camera stays where it is, the ground seen through from inside
  const CAM_STEEP = 3;
  const camFloor = (x, z, py, y) => { const h = heightAt(x, z); const g = h + CAM_CLEAR; if (g <= y) return y; const w = Math.max(0, Math.min(1, (py + CAM_STEEP + 3 - h) / 3)); return y + (g - y) * w; }; // (the ground's own rise, not the camera's: it let go from 2 m up, behind the 백화점)
  // v1.10.62 확대·축소 (사용자 2026-10-11): how far the camera stands is the player's own choice -- the mouse wheel on a PC,
  // two fingers apart / together on a phone -- and nothing else changes it (it no longer comes in by a building: there it
  // rises over the walls at the same distance, so things keep their size). Kept per browser. A later interaction camera
  // (IDEAS 몰입형 카메라: in behind my character for a talk) is meant to ease to its own view and back to this one.
  const ZOOM_MIN = 6; const ZOOM_MAX = 26;
  let zoomDist = CAM_DIST;
  try { const saved = Number(localStorage.getItem('gc.islandZoom')); if (saved >= ZOOM_MIN && saved <= ZOOM_MAX) zoomDist = saved; } catch {}
  function setZoom(d) {
    zoomDist = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, d));
    try { localStorage.setItem('gc.islandZoom', zoomDist.toFixed(2)); } catch {}
  }
  // v1.10.63 몰입형 대화 카메라 (IDEAS 2026-10-11): while a resident talks, the camera eases (about half a second) in
  // behind my shoulder toward them, both turned to each other; a quest taken or done, a reward or a big choice gets a
  // two-shot from the side. Closing the talk eases back to the player's own view (zoomDist untouched). Reduced motion:
  // the views switch without the glide.
  let lastTalk = null; let talkView = null;
  // (사용자 2026-10-12) the camera frames the one I talk to where they really stand (their figure, not the spot of the
  // talk), and they turn to me for the talk: an event visitor's body (put back after), a walking islander by talkYaw
  // (apart from the hand-over's returnYaw); a shop keeper already turns its head
  let talkTurned = null; let talkWalk = false; const TALK_GAP = 1.6;
  const talkFigure = (id) => {
    const o = eventObjs.get(id);
    if (o?.npc) return o.resident != null || o.npc.resident ? o.npc.root : o.root; // (v1.10.213: an islander in their own model -- them, not the props of their spot)
    if (id.startsWith('player:')) return others.get(id.slice(7))?.c.root || null;
    if (id.startsWith('resident:')) { const n = Number(id.slice(9)); return (atCounter(n) && [...posted.values()].find((c) => c.postN === n)?.root) || wanderers.find((w) => w.n === n)?.c.root || null; } // v1.10.91 (v1.10.215: at their counter)
    if (id === 'mayor') return yard.mayor.root;
    return npcs.find((n) => n.home?.id === id)?.root || null;
  };
  function untalk() {
    yard.talk(null); // (v1.10.196: 마루 back to his gate's facing)
    const t = talkTurned; talkTurned = null;
    if (!t) return;
    if (t.walker) delete t.walker.talkYaw;
    else if (!t.o.leaving) { t.o.root.rotation.y = t.yaw; if (t.o.npc.home) t.o.npc.home.yaw = t.homeYaw; }
  }
  const talkAt = new THREE.Vector3();
  function talkCamera(mode) {
    talkView = null; untalk();
    const t = lastTalk; const p = me.root.position;
    if (!mode || !t || overview || riding) return false;
    const figure = talkFigure(t.id); let at = figure?.getWorldPosition(new THREE.Vector3()) || { x: t.x, z: t.z }; let drawn = Boolean(figure);
    if (Math.hypot(at.x - p.x, at.z - p.z) > 6) { at = { x: t.x, z: t.z }; drawn = false; } /* (1.10.326 흔들림 §6: a model still drawn where it was held or behind -- the server's spot) */
    if (Math.hypot(at.x - p.x, at.z - p.z) > 6) return false;
    // stepping back only from a person standing loose on the island (a gate or a counter keeps its own spot and reach)
    talkView = { id: t.id, x: at.x, z: at.z, shot: mode === 'shot', step: drawn && (eventObjs.has(t.id) || t.id.startsWith('player:') || t.id.startsWith('resident:')) };
    me.targetYaw = Math.atan2(at.x - p.x, at.z - p.z);
    const o = eventObjs.get(t.id);
    const walker = t.id.startsWith('resident:') ? wanderers.find((w) => w.n === Number(t.id.slice(9)))?.c : null; // v1.10.91
    if (t.id === 'mayor') yard.talk(talkPose(p).want); // (v1.10.196 총괄 검토: 마루 turns from his gate to the picture -- his face, not his side)
    // (v1.10.218, 총괄 「대화 때 이야기 주민이 등을 보여요」: they did turn to me -- but the talk's camera stands well off to my right
    // (v1.10.213, my head out of their face), and a small islander close by showed it their side or back. Turned now to between
    // me and that camera: still toward me, their face in the picture)
    // (in the first person the camera is my eyes: straight at me)
    const cam = fpNow() && talkView.step && !talkView.shot ? p : talkPose(p).want; const toTalk = Math.atan2((p.x + cam.x) / 2 - at.x, (p.z + cam.z) / 2 - at.z);
    if (walker) { walker.talkYaw = toTalk; talkTurned = { walker }; }
    else if (o?.npc && !o.leaving && o.resident != null) { o.npc.talkYaw = toTalk; talkTurned = { walker: o.npc }; }
    else if (o?.npc && !o.leaving) {
      talkTurned = { o, yaw: o.root.rotation.y, homeYaw: o.npc.home?.yaw };
      o.root.rotation.y = toTalk - o.npc.root.rotation.y; if (o.npc.home) o.npc.home.yaw = o.root.rotation.y;
    }
    else if (t.id === 'camp:keeper' && campKeeper) { /* (1.10.414 S2: 모락 too -- his face in the talk's picture (resident-looks faceSeen), back to the fire after) */
      const k = campKeeper; talkTurned = { o: { root: k.root, npc: k }, yaw: k.root.rotation.y, homeYaw: k.home?.yaw }; k.root.rotation.y = toTalk; if (k.home) k.home.yaw = toTalk;
    }
    return true;
  }
  const TALK_SIDES = [[1, 1], [-1, 1], [1, 0.6], [-1, 0.6]];
  function talkSide(p, t, ux, uz, rx, rz, k) {
    if (mySpace !== 'island') { // (v1.10.234 총괄 #380 검토 「구치소 대화가 벽으로 꽉 막혀요」: 김우성's desk 3.8 m right of the room's middle -- 4.2 m to my right is past its wall; in a room, the first side that stays inside it)
      const M = mallRoom(mySpace) || (mySpace === 'jail' ? JAIL : mySpace === 'museum' ? MUS : mySpace === 'exchange' ? EX : null); if (!M?.local) return TALK_SIDES[0];
      const inside = ([s, f]) => { const q = M.local(p.x - ux * 1.5 * k * f + rx * 4.2 * k * f * s, p.z - uz * 1.5 * k * f + rz * 4.2 * k * f * s); return Math.abs(q.lx) <= M.ROOM.w / 2 - 0.3 && Math.abs(q.lz) <= M.ROOM.d / 2 - 0.3; };
      return TALK_SIDES.find(inside) || TALK_SIDES[0];
    }
    const solids = globalThis.IslandTerrain.natureSolids().filter((o) => Math.hypot(o.x - t.x, o.z - t.z) < 8 * k);
    const clear = ([s, f]) => { const cx = p.x - ux * 1.5 * k * f + rx * 4.2 * k * f * s; const cz = p.z - uz * 1.5 * k * f + rz * 4.2 * k * f * s; const dx = t.x - cx; const dz = t.z - cz; const len2 = dx * dx + dz * dz || 1;
      return solids.every((o) => { const u = Math.max(0, Math.min(1, ((o.x - cx) * dx + (o.z - cz) * dz) / len2)); return u > 0.92 || Math.hypot(cx + dx * u - o.x, cz + dz * u - o.z) > o.r + 0.15; }); }; /* (by them -- the last 8 % -- a tree behind them is no wall) */
    return TALK_SIDES.find(clear) || TALK_SIDES[0];
  }
  function talkPose(p) {
    const t = talkView; const dx = t.x - p.x; const dz = t.z - p.z; const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len; const uz = dz / len; const rx = uz; const rz = -ux; // toward them, and to my right
    const ty = spaceFloor(t.x, t.z); // (v1.10.191: a room's floor -- the island's ground under the 펫샵 aimed the camera 1 m low, my head over the keeper's face)
    let c; let look;
    if (t.shot) { // the moment itself: wider, from further behind and to the side -- both of us, their face toward me
      c = { x: p.x - ux * 3.4 + rx * 2.6, z: p.z - uz * 3.4 + rz * 2.6, y: p.y + 2.9 };
      look = new THREE.Vector3((p.x + t.x * 2) / 3, (p.y + ty * 2) / 3 + 0.9, (p.z + t.z * 2) / 3); // faces above the bubble
    } else { // behind me, past my right shoulder: their face and upper body in the picture, my head at the side
      // (v1.10.191 총괄 검토: the 펫샵 keeper stands 1.6 m off, my head over its face -- from higher and further aside there)
      // (v1.10.196 총괄 검토: my head over their face -- 마루's, 봄이's; every talk from higher and further aside, as the 펫샵's)
      // (v1.10.213 주민 근무표 A: every islander in their own model talked to from there, the camera aimed by their height -- 콩이
      // at 0.98 m was hidden behind my head)
      const fig = talkFigure(t.id); const top = fig ? figureFrame(fig).top : 1.6;
      // (v1.10.213 총괄 검토 「내 머리가 주민을 가려요」: from beside me more than behind -- 4.2 m to my right, 1.5 m back, about my
      // head's height -- aimed by their height a little away from me: they whole from head to waist above the talk's card, my head at the
      // picture's edge; a small one the same. A shop's counter by its wall keeps its close shot, a wide one goes into the wall)
      const counter = t.id === 'petshop:counter';
      if (counter) { c = { x: p.x - ux * 2.7 + rx * 3.4, z: p.z - uz * 2.7 + rz * 3.4, y: p.y + 2.9 }; look = new THREE.Vector3(t.x - rx * 0.5, ty + Math.min(1.0, top * 0.6), t.z - rz * 0.5); }
      else {
        // (v1.10.219 대화 자리 잡기, 총괄 218 검토 「물결 대화 카메라가 나무 기둥에 막혀요」: on the island a tree, bush or lamp across
        // the camera's line to them -- the other side of me, then nearer on either, the first one clear (chosen once a talk))
        // (v1.10.219 총괄 검토 「콩이가 작게, 내 몸이 크게 잡혀요」: a small one -- 콩이 0.98 m -- nearer and lower too, down to 0.6 of
        // the way: their head as high in the picture as a grown one's)
        const k = top > 2.6 ? top / 2.6 : Math.max(0.6, Math.min(1, top / 2.1)); /* (a grown one, 2.1 m, as before) */ const [s, f] = talkView.side ??= talkSide(p, t, ux, uz, rx, rz, k);
        c = { x: p.x - ux * 1.5 * k * f + rx * 4.2 * k * f * s, z: p.z - uz * 1.5 * k * f + rz * 4.2 * k * f * s, y: p.y + 1.9 * Math.min(1, k) }; // (a tall one, 가락 3.5 m: further off)
        const h = Math.hypot(t.x - c.x, t.z - c.z) * 0.38; // (half the picture's height where they stand: tan 21°, the 42° view)
        const off = 0.3 + (1 - Math.min(1, k)) * 1.2; /* (a small one: aimed further from me -- my body at the picture's edge) */
        look = new THREE.Vector3(t.x - rx * off * s, ty + top * 0.75 - h * 0.45, t.z - rz * off * s); // (their head near the top, their waist above the middle -- the card below)
      }
    }
    return { want: new THREE.Vector3(c.x, camFloor(c.x, c.z, p.y, c.y), c.z), look };
  }
  // N1 새 섬 (notes island-expansion §8-4 「안개 밖은 안 그리기」): from its side (the camera past x 200) a top-level thing lying wholly
  // past the fog -- 230 m off to its nearest edge, all of it fogged -- is not drawn (전망대 drew 500 calls of the main island in
  // the fog). Never lights, sprites, points, anything with a fog-less material (the sky's, name tags) or what the island keeps
  // (keepFar); its bounds measured once, again when it moves or gets new children; only what this hid is shown again
  const farInfo = new WeakMap(); const farHidden = new Set(); let farAt = null; const farBox = new THREE.Box3(); const farSphere = new THREE.Sphere();
  function farCull(x, z) {
    const away = x > 200 && !overview && !riding;
    if (!away && !farHidden.size) return;
    if (farAt && Math.hypot(x - farAt.x, z - farAt.z) < 4 && away === farAt.away) return; farAt = { x, z, away };
    for (const o of scene.children) {
      if (o.userData.keepFar || o.isLight || o.isCamera || o.isSprite || o.isPoints) continue;
      let f = farInfo.get(o);
      if (!f || f.n !== o.children.length || f.px !== o.position.x || f.pz !== o.position.z) {
        let fogless = false; let any = false; o.traverse((m) => { if (m.isSprite || m.isPoints || m.isLight) { fogless = true; return; } if (!m.material) return; any = true; for (const mm of [].concat(m.material)) if (mm.fog === false) fogless = true; });
        farBox.setFromObject(o); if (farBox.isEmpty()) { farInfo.set(o, { n: o.children.length, px: o.position.x, pz: o.position.z, skip: true }); continue; }
        farBox.getBoundingSphere(farSphere); f = { n: o.children.length, px: o.position.x, pz: o.position.z, skip: fogless || !any, x: farSphere.center.x, z: farSphere.center.z, r: farSphere.radius }; farInfo.set(o, f);
      }
      if (f.skip) continue;
      const far = away && Math.hypot(f.x - x, f.z - z) - f.r > 230;
      if (far && o.visible) { o.visible = false; farHidden.add(o); } else if (!far && farHidden.has(o)) { o.visible = true; farHidden.delete(o); }
    }
  }
  function placeCamera(snap) {
    const p = me.root.position;
    // The wide sea lobes must still show the island from the carriage.
    /* (검토 369 #4: on the lowest tier by 별마루섬 its fog ends where its drawn wood does, over 15 m -- island.isle2FogFar) */
    /* (1.10.416 S4 결정 166A: on the lookout tower's deck (or its top landing) the far view of one riding -- fog 600, drawn to 650 -- and the main island's
       woods in one far shape (island.setMainFar); its things past 230 m still not drawn (farCull)) */
    const T0 = globalThis.IslandTerrain; const onTop = Boolean(T0.TOWER && T0.onTower?.(p.x, p.z)?.top && p.y > T0.TOWER.base + 5); const wide = riding || onTop;
    if (island.mainFarShown?.() !== onTop) island.setMainFar?.(onTop);
    { const w = forestAir.tint(); /* (1.10.371 §3: the wood's fog nearer, eased with how deep in it I am) */
      scene.fog.far = overview ? 2000 : wide ? 600 : Math.min(175, island.isle2FogFar?.() ?? 175, w.fogFar); scene.fog.near = Math.min(overview || wide ? 70 : w.fogNear, 70, scene.fog.far - 15); }
    const far = overview ? 1100 : wide ? 650 : VIEW_FAR;
    if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
    if (photoCam) { const c = photoCam; camera.position.set(c.cam[0], c.cam[1], c.cam[2]); camera.lookAt(c.at[0], c.at[1], c.at[2]); if (camera.fov !== c.fov || camera.near !== 0.1) { camera.fov = c.fov; camera.near = 0.1; camera.updateProjectionMatrix(); } return; } /* (1.10.340 debug photoCam: a far sign through a narrow lens -- flicker-signs' check) */
    if (scope) { const L = globalThis.IslandProjects.LOOKOUT; const y = heightAt(L.x, L.z); const fx = -Math.sin(L.yaw); const fz = -Math.cos(L.yaw); camera.position.set(L.x + fx * 1.6, y + 4.2, L.z + fz * 1.6); camera.lookAt(L.aim.x - fz * scope.pan * 60, L.aim.y, L.aim.z + fx * scope.pan * 60); /* (from its eyepiece, at its front) */ if (camera.fov !== 22) { camera.fov = 22; camera.updateProjectionMatrix(); } return; } // (v1.10.224: through the telescope)
    if (mineGame) { camera.position.lerp(mineGame.cam.want, snap ? 1 : cameraEase(0.18, camDt)); camera.lookAt(mineGame.cam.look); return; } /* (1.10.342 review-plan §1-8: mining -- beside and behind me, onto the rock's face) */
    if (overview) { const [ox, oy, oz] = overviewAt; camera.position.set(ox, oy, oz); camera.lookAt(ox, 0, oz); return; }
    const sin = Math.sin(camYaw); const cos = Math.cos(camYaw); // the low quarter view, turned by dragging (v1.10.2)
    // v1.10.21: tilted by camPitch around the same distance (문제 기록 7: inside a building it stays -- the building fades)
    // v1.10.40: toward the sky the camera comes down to SKY_LOW above the level of my head, and what is left of the tilt
    // lifts its aim (the look point raised as far as that angle) -- the sky and the moon above, me at the bottom
    /* (1.10.399 에셋 검사 2회차 「폰 다리 위 시점이 널빤지 길」: an upright screen is ~20° wide -- 4.6 m at 13 m, the deck 5.6: on a long bridge's middle
       the view eases 8° lower, a fifth farther and 2.2 m aside (aimed at me still -- the keys keep their way) -- a rail and the sea in the picture;
       a landscape window never) */
    const onB = camera.aspect < 0.8 && mySpace === 'island' ? globalThis.IslandTerrain.onBridge?.(p.x, p.z) : null;
    const bWant = onB && onB.b.half > 10 && Math.abs(onB.u) < onB.b.half * 0.7 ? 1 : 0; bridgeK = snap || lessMotion?.matches ? bWant : bridgeK + (bWant - bridgeK) * cameraEase(0.05, camDt);
    const pitchNow = camPitch - 0.14 * bridgeK;
    const SKY_LOW = 0.1; const lift = Math.max(0, SKY_LOW - (CAM_ELEV + pitchNow));
    const elev = Math.max(SKY_LOW, CAM_ELEV + pitchNow); const at = (d) => ({ x: p.x + sin * Math.cos(elev) * d, z: p.z + cos * Math.cos(elev) * d });
    const dist = zoomDist * (1 + 0.2 * bridgeK); // v1.10.62: the player's zoom, never pulled in
    snap ||= Boolean(lessMotion?.matches);
    camDist = snap ? dist : camDist + (dist - camDist) * cameraEase(0.2, camDt);
    /* (272 A Rapier 카메라: a building, wall, rock or trunk between me and the camera -- the camera in front of it at once, out again eased as ever; a level ray at
       1.6 m over my feet, near the body band's top: a bench or a low fence never pulls it in; the ground's tiles (a hill) left to camFloor; leaves are 491 ③'s) */
    camWall = null; if (camWallOn && physics?.castWall && !fpNow() && mySpace === 'island') { /* (290: not in a room -- no ceiling, pulled in it looked over the walls into the black; its walls see-through as before) */ const hd = Math.cos(elev) * dist; /* (#652 review: the ray as long as the zoom wants -- not the pulled-in distance, which would miss the wall next frame and ease out through it) */ const hit = hd > 1.2 ? physics.castWall(p.x, p.y + 1.6, p.z, sin, cos, hd) : null; if (hit && !hit.stop && hit.d > 0.5 && (hit.d - 0.35) / Math.cos(elev) >= CAM_WALL_MIN) { /* (290: a wall right behind me -- pulled in to it my back filled the screen: seen through as before) */ /* (#652 CI: a ray from inside or against what I stand by (d 0 -- a board's, a gate's own shape) is not a wall behind me) */ camWall = Math.round(hit.d * 100) / 100; camDist = Math.min(camDist, (hit.d - 0.35) / Math.cos(elev)); } }
    const c = at(camDist); c.x += cos * 2.2 * bridgeK; c.z -= sin * 2.2 * bridgeK;
    const orbitY = p.y + Math.sin(elev) * camDist;
    const want = new THREE.Vector3(c.x, camFloor(c.x, c.z, p.y, orbitY), c.z); // v1.10.0: follow the player across the island
    const lookY = p.y + 1.3 + Math.tan(lift) * (camDist * Math.cos(elev) + 2.4);
    const look = new THREE.Vector3(p.x - sin * 2.4, cameraSkyAim(lookY, p.y + Math.sin(elev) * camDist, want.y, lift), p.z - cos * 2.4);
    const fp = fpNow(); const fpTalk = fp && talkView?.step && !talkView.shot; // (V1: a talk face to face in the first; a shot keeps its camera)
    if (fp) {
      let eye = p.y + eyeHeight();
      if (fpTalk) { // (turned to their face over ~0.3 s -- at once with less motion -- the look held while the window is open)
        // (총괄 검토: at their eyes' height -- a little above only when I am taller; far enough that head to shoulders is
        // about 45% of the screen's height -- 1.2 m at the least, kept by the step back; their face in the upper third, over
        // the talk window)
        const fig = talkFigure(talkView.id); const q = fig ? fig.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(talkView.x, p.y, talkView.z);
        const fr = fig ? figureFrame(fig) : { top: 1.5, eye: 1.2 }; const theirEye = q.y + fr.eye; eye = theirEye + Math.max(0, Math.min(0.15, eye - theirEye));
        const half = (FP_TALK_FOV * Math.PI) / 360; talkView.fpGap = Math.min(1.8, Math.max(1.2, Math.max(0.6, (fr.top - fr.eye) * 2.4) / (0.45 * 2 * Math.tan(half)))); /* (head to shoulders -- about 2.4 times the eyes to the head's top -- some 45% of the screen; 1.8 m at most, within a talk's reach) */
        const dx = q.x - p.x; const dz = q.z - p.z; const d = Math.max(0.3, Math.hypot(dx, dz));
        yawGoal = camYaw + Math.atan2(Math.sin(Math.atan2(-dx, -dz) - camYaw), Math.cos(Math.atan2(-dx, -dz) - camYaw));
        const aimY = Math.max(theirEye - d * 0.34 * Math.tan(half), q.y + fr.top - d * 0.86 * Math.tan(half)); // (aimed below their eyes: the face a sixth of the screen above its middle -- lower still if a tall hat would leave the screen)
        pitchGoal = clampPitch(-Math.atan2(aimY - eye, d));
        talkFill.position.set(p.x + dx * 0.35, theirEye + 0.5, p.z + dz * 0.35); talkFill.intensity = 1.6;
      }
      if (!fpTalk) { talkFill.intensity = 0; eye += fpBob(camDt); } /* (B4: not in a talk) */
      const v = -camPitch; want.set(p.x, eye, p.z); look.set(p.x - sin * Math.cos(v) * 4, eye + Math.sin(v) * 4, p.z - cos * Math.cos(v) * 4);
    }
    if (!fp) talkFill.intensity = 0;
    if (talkView && !fpTalk) { const v = talkPose(p); want.copy(v.want); look.copy(v.look); }
    if (camNear) { const sock = camNear.look === 'bag' ? me.holding?.bugnet?.object?.getObjectByName('bag_in') : null; if (sock) { const b = sock.getWorldPosition(new THREE.Vector3()); look.copy(b); want.copy(b).add(mine(camNear.at)).sub(mine([0, 0, 0])); } else { want.copy(mine(camNear.at)); look.copy(mine(camNear.look)); } } // (tests' photos: a camera near me, in my own frame -- or by the bag)
    else if (showOff?.phase === 'hold') { const v = showPose(p); want.copy(v.want); look.copy(v.look); talkFill.position.lerpVectors(p, v.want, 0.35).setY(p.y + 1.7); talkFill.intensity = 2.2; } // (v1.10.257 자랑: before me; 총괄 #408 the talk's fill on the catch and me -- night)
    me.root.visible = !fp; // (V1: my own body not in my eyes -- the others see it)
    if (homeRoomV?.lid) homeRoomV.lid.visible = fp && mySpace === 'home'; // (V1: the ceiling and the walls up to it -- the first only)
    for (const [space, r] of [['store', store], ['fashion', fashion], ['furniture', furniture], ['townhall', room], ['jail', jail], ['exchange', exchange], ['den', den]]) if (r?.lid) r.lid.visible = fp && mySpace === space;
    if (museum?.lids) for (const l of Object.values(museum.lids)) l.visible = fp && mySpace === 'museum'; /* (V2: each room's own -- only the one I am in is drawn) */
    { const fov = fp ? (fpTalk ? FP_TALK_FOV : FP_FOV) : 42; const near = fp ? 0.05 : 0.1; if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); } } // (near: the walls and pieces never cut at my eyes)
    for (const c of [...[...others.values()].map((o) => o.c), ...wanderers.map((w) => w.c)]) { // (V1: a name tag close by in the first no bigger than at 4 m)
      const t = c?.tag; if (!t) continue;
      if (!fp) { if (t.userData.fpBase) { t.scale.copy(t.userData.fpBase); delete t.userData.fpBase; } continue; }
      t.userData.fpBase ||= t.scale.clone(); const k = Math.max(0.3, Math.min(1, c.root.position.distanceTo(p) / 4)); t.scale.copy(t.userData.fpBase).multiplyScalar(k);
    }
    /* (1.10.396 문제 기록 b718b5ab 「자전거탔을 때 이름표가 시야를 가려 1인칭이면」: in my own eyes' view my tag and my pet's (in the crate before me,
       on my head) are not drawn -- they stood big over the road) */
    { const on = !talkView; const own = on && !fpNow(); if (me.tag) me.tag.visible = own; for (const o of others.values()) if (o.c.tag) o.c.tag.visible = on && !placeAim; /* (v1.10.239 5-1: placing -- my own tag only) */ for (const [k, pt] of pets) if (pt.tag) pt.tag.visible = k === 'me' ? own : on; if (yard.mayor.tag) yard.mayor.tag.visible = on; } // (v1.10.194 총괄 검토: while talking no name tags over heads -- mine and theirs, the pets' -- in the picture)
    // (v1.10.315 배치 도구 1단계, 사용자 「카메라 돌려서 볼 수 있게와 확대해서 미세조정」: zoomed in (editZoom 0..1) the camera comes down to
    // 1.5 m and lower, its middle going over to the piece in hand (editFocus) -- turned as ever with the view's yaw)
    // (총괄 #465, 사용자 「너무 위에서 크게 보면서 하니까」: opened, it starts slanting in about 9 m off -- toward the piece in hand, or
    // where I stand -- the whole from above a zoom out away)
    const editAt = (cx, cy, cz, dFull, eFull) => { if (editStart) { editZoom = dFull > EDIT_START ? Math.log(EDIT_START / dFull) / Math.log(EDIT_NEAR / dFull) : 0; editStart = false; } const z = editZoom; const d = dFull * Math.pow(EDIT_NEAR / Math.max(EDIT_NEAR, dFull), z); const e = eFull + (0.5 - eFull) * z; const f = z > 0 ? editFocus || editMe : null; const lx = f ? cx + (f.x - cx) * z : cx; const ly = f ? cy + (f.y - cy) * z : cy; const lz = f ? cz + (f.z - cz) * z : cz; want.set(lx + sin * Math.cos(e) * d, ly + Math.sin(e) * d, lz + cos * Math.cos(e) * d); look.set(lx, ly, lz); };
    if (editView && mySpace === 'home' && homeHere) { // (3회차 5: 꾸미기 -- the whole room from above, turned with the camera)
      const st = HOME.stageOf(homeHere.home.stage); const c = HOME.world(homeHere.lot, 0, 0); const d = Math.max(st.w, st.d) * 1.6 * Math.max(1, 0.9 / camera.aspect) * insetZoom(); // (v1.10.232: a phone held upright -- farther, the whole room across)
      editAt(c.x, HOME.ROOM.y, c.z, d, 1.05);
    }
    if (editView && mySpace === 'island' && yardHere && yardsShown.get(yardHere)) { // (v1.10.225: 마당 꾸미기 -- the yard from above, turned with the camera)
      const y = yardsShown.get(yardHere); const b = YARD.boxOf(y.lot, y.stage, y.level); const c = YARD.world(y.lot, (b[0] + b[1]) / 2, (b[2] + b[3]) / 2); const d = Math.max(b[1] - b[0], b[3] - b[2]) * 1.15 * Math.max(1, 0.9 / camera.aspect) * insetZoom(); const h = heightAt(c.x, c.z); // (v1.10.232: upright, farther)
      editAt(c.x, h, c.z, d, 1.0);
    }
    if (snap || fp) { camPos.copy(want); camLook.copy(look); } else { camPos.lerp(want, cameraEase(0.08, camDt)); camLook.lerp(look, cameraEase(0.1, camDt)); } // (V1: the first at my eyes, no lag, no bob)
    if (!fp) camPos.y = camFloor(camPos.x, camPos.z, p.y, camPos.y); // easing never dips it into a gentle slope either
    camera.position.copy(camPos); camera.lookAt(camLook); stepInset();
    stepFpHand(fp && !fpTalk && !talkView, camDt); stepSnaps(camDt); /* (v1.10.218 B5; v1.10.221 툭!) */
    fadeInWay(p);
  }
  // v1.10.21: a building or house between the camera and me is drawn see-through, so no view loses my character --
  // 문제 기록 2회차 1 (사용자 2026-10-21 「건물 가려지면 투명화되는 거 섬에선 그러지 마」): not out on the island any more
  // (the camera turned by hand finds the view); inside (the 백화점, a house, the 민원실) as before
  const occlusion = createOcclusion(camera);
  /* (1.10.398 사용자 결정 55 A: 달마루섬's buildings on the camera's line to me -- their own instance, the indoor fade's records left alone) */
  const sight = createOcclusion(camera);
  const buildingBlocked = (p) => !globalThis.IslandTerrain.onIsle2?.(p.x, p.z) && sight.blocked(assets.seeHolders?.() || [], p);
  function fadeInWay(p) { occlusion.update(mySpace === 'island' ? [] : buildingRoots, p, clock); seeStep(p); }
  // 1.10.369 §6 가려도 내 캐릭터 보이기 (see-through.js): out on the island in the third person, a tree's crown or trunk -- or 별지기 느티's
  // -- on the line from the camera to my chest opens the hole round me on the screen (0.2 s in and out); its circle 13 % of the
  // screen's height, only what is nearer the camera than me. Where the trees stand: nature()'s, in 8 m squares, made once
  let seeOf = null; let seeHash = null; let seeAncient = null; const seeP = new THREE.Vector3(); const seeSize = new THREE.Vector2();
  function seeTrees() {
    const n = globalThis.IslandTerrain?.nature?.(); if (!n) return null; if (seeOf === n) return seeHash; seeOf = n; seeHash = new Map();
    /* (검토 369 P3: a tree is its trunk (thin) up to its crown's foot, then its crown -- not a crown-wide pillar from the ground, which opened
       the hole when I only stood beside one) */
    const add = (x, z, trunk, r, base, top) => { const k = `${Math.floor(x / 8)},${Math.floor(z / 8)}`; let l = seeHash.get(k); if (!l) seeHash.set(k, (l = [])); const g = heightAt(x, z); l.push([x, z, trunk * trunk, r * r, g + base, g + top]); };
    for (const t of n.trees) add(t.x, t.z, 0.35 * t.s, 2.4 * t.s, 1.4 * t.s, 5.6 * t.s);
    const BIG = { tree_big_oak: [1.1, 5.6, 4.5], tree_big_pine: [0.55, 4.4, 7.5], tree_big_fir: [0.6, 3.3, 2.5] }; /* (trunk r, crown r, crown foot) */
    for (const o of n.forest?.big || []) { const [tr, cr, foot] = BIG[o.kind] || [0.6, 3.5, 3]; add(o.x, o.z, tr * o.s, cr * o.s, foot * o.s, 14.5 * o.s); }
    const A = n.forest?.ancient; seeAncient = A ? { x: A.x, z: A.z, y: heightAt(A.x, A.z) } : null; return seeHash;
  }
  let seeWide = false; // (the camera itself inside a crown: the whole screen leaves -- the hole made wider)
  function seeBlocked(p) {
    const hash = seeTrees(); seeWide = false; if (!hash) return false; const c = camera.position; const px = p.x; const py = p.y + 1.1; const pz = p.z;
    const L = Math.hypot(px - c.x, py - c.y, pz - c.z); if (L < 1.5) return false;
    for (let s = 0; s < L - 0.9; s += s ? 0.7 : 0.6) {
      const u = s / L; const x = c.x + (px - c.x) * u; const y = c.y + (py - c.y) * u; const z = c.z + (pz - c.z) * u;
      if (seeAncient) { const d = Math.hypot(x - seeAncient.x, z - seeAncient.z); if ((d < 9.5 && y < seeAncient.y + 16) || (d < 17.5 && y > seeAncient.y + 18 && y < seeAncient.y + 40)) { seeWide = s === 0; return true; } } // (its trunk, fins and arches; its crown)
      const cx = Math.floor(x / 8); const cz = Math.floor(z / 8);
      for (let i = cx - 1; i <= cx + 1; i += 1) for (let j = cz - 1; j <= cz + 1; j += 1) for (const [tx, tz, t2, r2, base, top] of hash.get(`${i},${j}`) || []) { const dx = x - tx; const dz = z - tz; const d2 = dx * dx + dz * dz; if (y < top && (y < base ? d2 < t2 : d2 < r2)) { seeWide = s === 0; return true; } }
    }
    return false;
  }
  /* (380 사용자 「건물, 절벽 등에만」: a coast cliff (angular.cliff_*, ~4 m tall, ~1.8 m round) on the line from the camera to me (every 0.5 m, the
     last metre by me left out). The ground's own cliffs need nothing: the camera stays inside them and sees out (camFloor)) */
  const CLIFF_R2 = 1.8 * 1.8; const CLIFF_H = 4.2;
  function cliffBlocked(p) {
    const list = island.seeCliffs || []; if (!list.length) return false;
    const c = camera.position; const px = p.x; const py = p.y + 1.1; const pz = p.z; const L = Math.hypot(px - c.x, py - c.y, pz - c.z); if (L < 2) return false;
    const near = list.filter((k) => Math.hypot(k.x - px, k.z - pz) < L + 3); if (!near.length) return false;
    for (let s = 0.3; s < L - 1; s += 0.5) { const u = s / L; const x = c.x + (px - c.x) * u; const y = c.y + (py - c.y) * u; const z = c.z + (pz - c.z) * u; for (const k of near) { const dx = x - k.x; const dz = z - k.z; if (dx * dx + dz * dz < CLIFF_R2 && y < k.y + CLIFF_H) return true; } }
    return false;
  }
  let cliffWant = 0;
  let seeCheckedAt = -Infinity; let seeWant = 0;
  let photoMode = false; /* (v1.10.43 기념사진 모드 -- declared here: seeStep reads it from the first frame, before the photo code below) */
  function seeStep(p) {
    /* (379 사용자 「별마루에서만 사용하고 달마루섬에서는 해당 기법을 건물에만」: the trees' hole and near fade on 별마루섬 only -- on 달마루섬 the trees stay
       whole, its buildings seen through as before (occlusion.js)) */
    if (clock - seeCheckedAt > 0.1) { seeCheckedAt = clock; const out3 = mySpace === 'island' && !fpNow() && !photoMode; const third = out3 && Boolean(globalThis.IslandTerrain.onIsle2?.(p.x, p.z)); /* (검토 369: a photo the trees whole) */ seeWant = third && seeBlocked(p) ? 1 : 0; SEE.near.value = third ? 1 : 0; cliffWant = out3 && (cliffBlocked(p) || buildingBlocked(p)) ? 1 : 0; /* (380: both islands; 398 결정 55: and 달마루섬's buildings) */ if (seeHold != null) { seeWant = seeHold; cliffWant = seeHold; } /* (439 성능 재기: held off for its 「건물 구멍 없이」) */ } /* (ten times a second: the line, a few hundred steps at most; the near fade in the third person outside) */
    const on = SEE.on.value; SEE.on.value = photoMode ? 0 : Math.max(0, Math.min(1, on + (seeWant ? 1 : -1) * camDt / 0.2)); if (photoMode) SEE.near.value = 0;
    SEE.cliff.value = photoMode ? 0 : Math.max(0, Math.min(1, SEE.cliff.value + (cliffWant ? 1 : -1) * camDt / 0.2)); /* (380) */
    if (!SEE.on.value && !SEE.near.value && !SEE.cliff.value) return; /* (1.10.373: the near fade's circle round me kept where I am too) */
    camera.updateMatrixWorld(); seeP.set(p.x, p.y + 1.1, p.z).project(camera); renderer.getDrawingBufferSize(seeSize);
    SEE.center.value.set(((seeP.x + 1) / 2) * seeSize.x, ((seeP.y + 1) / 2) * seeSize.y); SEE.radius.value = (seeWide ? 0.22 : 0.13) * seeSize.y; /* (the camera in a crown: a little wider -- the near fade takes the leaves round the camera) */
    seeP.set(p.x, p.y + 1.1, p.z).applyMatrix4(camera.matrixWorldInverse); SEE.depth.value = Math.max(0, -seeP.z - 0.8);
  }

  let running = false; let raf = 0; let last = 0; let clock = 0;
  let seasonCheckedAt = -Infinity; let seasonOverride = null; // tests may hold a season day (debug().setSeasonDay)
  let whiteCheckedAt = -Infinity; // (1.10.329)
  let xmasMusic = null; // (1.10.331 M4: public/plaza/xmas-music.js, made once the winter decor is up)
  let seasonHold = null; // A5 계절 고정: the administrator's held day (null: by the date)
  let halloweenCheckedAt = -Infinity; // v1.10.36: October's night, checked every few seconds by the server clock
  // (bugs 12: a window over nearly all of the island -- 꾸미기·가방·게시판 -- the island drawn twice a second under it, not
  // every frame beside the window's own 3D picture; it still steps: places, sounds, the server)
  let coverCheckedAt = -Infinity; let covered = false; let drawnAt = -Infinity; let draws = 0;
  const windowCovers = () => { const d = document.querySelector('dialog[open]'); if (!d) return false; const r = d.getBoundingClientRect(); return r.width * r.height >= 0.6 * window.innerWidth * window.innerHeight; };
  // (313 ㅁ, 검토 docs/render-scale-and-house-lag-20261114 4절: a 문제 기록 says how heavy a frame was -- the JS of one (step and the
  // render call, eased), the pixels drawn, the GPU's name -- so a 「렉」 tells CPU from graphics card)
  let frameJsMs = null; let gpuName; const jsRing = new Float32Array(240); let jsAt = 0;
  const perfNow = () => { const c = renderer.domElement; if (gpuName === undefined) { try { const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); gpuName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').slice(0, 120) : null; } catch { gpuName = null; } }
    const ring = [...jsRing.slice(0, Math.min(jsAt, jsRing.length))].sort((x, y) => x - y); const q = (k) => (ring.length ? +ring[Math.min(ring.length - 1, Math.floor(k * ring.length))].toFixed(2) : null); return { jsMs: frameJsMs == null ? null : +frameJsMs.toFixed(1), jsMed: q(0.5), jsP95: q(0.95), px: `${c.width}x${c.height}`, pixelRatio: +renderer.getPixelRatio().toFixed(2), renderScale, gpu: gpuName }; };
  /* 1.10.439 ④ 폰 실측 P1 「성능 재기」 (notes docs/engine-borrow-feasibility-20261122.md §3-4, 결정 62: 관리자만): about a minute over five places --
     대청마당, 정류장 앞 (건물 구멍 398: once with it, once without), 별마루다리, 마을 거리, 숲 -- at 낮음 and 높음: frame gaps (p50 · p95, over 50 ms),
     the script's own ms (its median), draw calls and triangles. The same for the PC harness and a phone (PlazaDebug().perfRun, the admin's button).
     `warp(x, z)` is the page's (app.js PlazaWarp: leave and stand there). The tier and the see-through come back as they were */
  const PERF_PLACES = [['plaza', 0, -80, 1.5708], ['stop', 9.3, -51.6, 1.5708, true], ['bridge', 196, 226, -1.5708], ['street', -2.2, 234.6, -1.5708], ['forest', -100, -20, 0]];
  let seeHold = null; let perfBusy = false;
  /* (1.10.440 ④ P2, notes §3-4: one yardstick -- a frame over LONG_MS is a long one, the same in 성능 재기's table (`long`, %) and in the
     15-minute report the day's [client] line sums (app.js reportFrames → longFrames(): the share since the last ask, then counted afresh)) */
  const LONG_MS = 50; let longAll = 0; let longN = 0;
  const longFrames = () => { const r = { n: longAll, pct: longAll ? +((longN / longAll) * 100).toFixed(1) : null }; longAll = 0; longN = 0; return r; };
  const frameGaps = (ms) => new Promise((resolve) => { const t = []; const js0 = jsAt; let lastAt = performance.now(); const end = lastAt + ms; const tick = (now) => { t.push(now - lastAt); lastAt = now; if (now < end) requestAnimationFrame(tick); else {
    t.shift(); /* (443 Codex 433~440 #14: a phone locked through it -- no frame left: a row of nothing, the run goes on and puts the tier back) */ if (!t.length) { resolve({ fps: null, p50: null, p95: null, over50: 0, long: null, js: null }); return; }
    const s = t.slice().sort((a, b) => a - b); const q = (p) => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1); const sum = t.reduce((a, b) => a + b, 0) || 1;
    const js = []; for (let k = js0; k < jsAt; k += 1) js.push(jsRing[k % jsRing.length]); js.sort((a, b) => a - b);
    resolve({ fps: +((t.length * 1000) / sum).toFixed(1), p50: q(0.5), p95: q(0.95), over50: t.filter((v) => v > LONG_MS).length, long: t.length ? +((t.filter((v) => v > LONG_MS).length / t.length) * 100).toFixed(1) : null, js: js.length ? +js[Math.floor(js.length / 2)].toFixed(1) : null }); } }; requestAnimationFrame(tick); });
  async function perfRun({ warp, tiers = [0, 2], ms = 3000, onStep = null } = {}) {
    if (perfBusy || typeof warp !== 'function') return null; perfBusy = true;
    const wait = (t) => new Promise((r) => setTimeout(r, t)); const held = qualityHeld; const was = quality; const rows = []; const total = tiers.length * (PERF_PLACES.length + 1);
    try {
      for (const tier of tiers) {
        setQualityMode(String(tier)); await wait(1500);
        for (const [place, x, z, yaw, holes] of PERF_PLACES) {
          /* (443 Codex 433~440 #19: there, or the place's rows a failure -- a warp past 15 s measured the place before under this one's name) */
          const arrived = await Promise.race([Promise.resolve(warp(x, z)).then(() => true, () => false), wait(15000).then(() => false)]);
          if (!arrived || Math.hypot(me.root.position.x - x, me.root.position.z - z) > 8) { for (const see of holes ? [true, false] : [true]) { rows.push({ place, tier, see, fail: true }); onStep?.(rows.length, total); } continue; }
          camYaw = yaw; await wait(2500);
          for (const see of holes ? [true, false] : [true]) {
            seeHold = see ? null : 0; await wait(see ? 0 : 500);
            /* (440: one whole frame's draws -- a PC's 「높음」 draws through the pilot's passes, each render() starting the count again: it read 1) */
            const f = await frameGaps(ms); renderer.info.autoReset = false; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))); /* (frame() starts the count at its own top meanwhile) */
            const calls = renderer.info.render.calls; const tris = renderer.info.render.triangles; renderer.info.autoReset = true;
            rows.push({ place, tier, see, ...f, calls, tris }); onStep?.(rows.length, total);
          }
        }
      }
    } finally { seeHold = null; setQualityMode(held ? String(was) : 'auto'); perfBusy = false; }
    const p = perfNow(); return { phone: Boolean(globalThis.matchMedia?.('(pointer:coarse)').matches), gpu: p.gpu, dpr: +(window.devicePixelRatio || 1).toFixed(2), px: p.px, rows };
  }
  // 368 로딩 안정화 (사용자 「이런것도 로딩창 중 다 안정화 되고 넘어가게 할 순 없어?」): the scene says when it is ready -- every ground
  // picture arrived (island texturesPending), no model or its pictures still on the way (assets pending), and the shaders compiled
  // for what is in the scene (compileAsync, once more after anything new came in). A place change -- a jump of 30 m in a frame (a
  // room's door, a taxi, the train, the boat, a warp) or the scene started again (a reconnect) -- counts up `place` and tells the
  // page (gc:place), which covers the screen again only if the scene is not ready (app.js, LoadingCover)
  let placeGen = 0; let compiledEpoch = -1; let compiling = false; const placeWas = { x: NaN, z: NaN };
  // (CI #519 quarry-phone, 총괄: three's compile walks the whole scene -- hidden rooms, far levels, fading copies too -- and with no
  // parallel compile (a software renderer, a weak phone) it held the page for seconds; once more after every load it fell in the middle
  // of a game. Now once, the first entry's, under its cover; later what comes compiles as it is first drawn, as before 368)
  function readiness() {
    const textures = Number(island.texturesPending?.()) || 0; const files = Number(assets.pending?.()) || 0;
    if (!textures && !files && compiledEpoch < 0 && !compiling) {
      compiling = true; const done = () => { compiling = false; compiledEpoch = 0; };
      try { const p = renderer.compileAsync ? renderer.compileAsync(scene, camera) : renderer.compile(scene, camera); if (p && typeof p.then === 'function') p.then(done, done); else done(); } catch { done(); }
    }
    const compiled = !textures && !files && compiledEpoch >= 0;
    /* (groundReady: the ground's pictures in and the first compile done -- what the short cover waits for; a model streaming in near me
       comes in as before 368, under no cover: CI #519) */
    const physicsWait = physicsInfo.want && !physicsInfo.on && !physicsInfo.failed; /* (1.10.467 로딩 화면 b: Rapier, once on, getting its world ready -- the cover's 「땅·충돌 준비」 waits for it) */
    return { held: placeHeld() /* (488: a door's or a place's -- not the cover's own) */, running, textures, files, compiled, physics: physicsWait, ready: running && compiled && !physicsWait, shaped: !shapeFor?.hold /* (482: this place's shapes made) */, shapeTimes, groundReady: running && !textures /* (369 검토 #5: not the compile's -- where the first never ran, every place change brought the cover back for 8 s) */, place: placeGen };
  }
  function placeMoved(force = false) {
    const { x, z } = me.root.position; const jump = !Number.isFinite(placeWas.x) || Math.hypot(x - placeWas.x, z - placeWas.z) > 30; placeWas.x = x; placeWas.z = z;
    if (!force && !jump) return; placeGen += 1; try { window.dispatchEvent(new CustomEvent('gc:place', { detail: { place: placeGen } })); } catch { /* (no window: tests) */ }
  }
  function frame(now) {
    const t0 = performance.now();
    raf = requestAnimationFrame(frame); viewReady = true; stepViewClock(); /* (294) */ stepFrameClock(Number.isFinite(now) ? now : t0); /* (403) */
    placeMoved(); stepShaping(); /* (482) */
    const real = Math.max(0, (now - (last || now)) / 1000); /* (439: never back in time -- a test's fake clock starts below the real one: a step back put NaN in my place) */ const dt = Math.min(0.05, real); last = now; clock += dt;
    camDt = Math.min(0.25, real); // v1.10.21: turning keeps to the clock on a slow PC (the animation step is capped)
    step(dt);
    if (placeHoldUntil) { const r = readiness(); if (performance.now() > placeHoldUntil) placeHoldUntil = 0; else if (r.groundReady && r.shaped && (placeShapedAt ||= performance.now()) && (mySpace === 'island' || !r.files || performance.now() - placeShapedAt > 2000)) { if (++placeReadyFrames >= 2) placeHoldUntil = 0; } /* (488 API 검토 P3: files counts the island's far ones too -- a room shaped waits for them 2 s at most; ponytail: a count per place if 2 s still shows) */ /* (a room: its models in; out on the island: its ground -- the island's far ones stream as before, 네온 P2) */ else placeReadyFrames = 0; } /* (488) */
    if (builds.length) { const sn = Date.now() + serverOffset; for (const b of builds) poseBuild(b, sn); } /* (1.10.463 집 공사 연출) */
    if (now - coverCheckedAt > 250) { coverCheckedAt = now; covered = windowCovers(); }
    if (covered && now - drawnAt < 500) return;
    const postWant = Boolean(pilot) && quality === 2 && !pilotPhone && !pilotSoftware && !photoMode && mySpace === 'island'; /* (v1.10.276 그래픽 시범 ③: PC 「높음」; G3: the whole island outside, not only by the patch) */
    if (!renderer.info.autoReset) renderer.info.reset(); /* (440: perfRun counting one whole frame, every pass) */
    if (!pilot?.draw(renderer, scene, camera, postWant, dt)) renderer.render(scene, camera); drawnAt = now; draws += 1;
    { const ms = performance.now() - t0; frameJsMs = frameJsMs == null ? ms : frameJsMs * 0.95 + ms * 0.05; jsRing[jsAt++ % jsRing.length] = ms; } /* (313 ㅁ; v1.10.316: the last 240 frames kept too -- their median and p95) */
    if (covered) return; // (the quality is measured on frames drawn every frame)
    if (real > 0) { longAll += 1; if (real * 1000 > LONG_MS) longN += 1; } /* (1.10.440 ④ P2: the day's report's share over 50 ms) */
    adaptQuality(Math.min(real, 1)); // real time, so a very slow PC steps down after 3 seconds, not 3 seconds of capped frames
  }
  // A slow PC steps the picture down instead of stuttering: first a lower pixel ratio, then no shadows.
  // v1.10.15 tiers: 2 high (pixel ratio up to 1.5, shadows, registered LOD distances), 1 medium (pixel ratio 1, LOD
  // switches nearer), 0 low (no shadows, nearer still) -- the model LOD part is asset-pipeline.js `lodDistance`.
  // 문제 기록 5회차 1 (「단조로워」 -- every record at tier 0, at 33~74 fps): it only ever stepped down, so the hitches of
  // coming in (shaders compiled, models loaded) left a good PC at tier 0 the whole visit. Now nothing is measured for
  // QUALITY_QUIET after coming in, a room change or a load; 20 s fast steps one up again; the menu's 「화질」 may fix a tier
  // (kept on this device: 'auto', or 0 1 2)
  // v1.10.290 6: the steps themselves are AssetPipeline.qualityGovernor (~9 s slow down, 60 s fast up, held after flip-flops);
  // `tierAt` the times of every change (문제 기록 counts the last 10 minutes), `onAutoTier` app.js's once-a-day note
  const QUALITY_QUIET = 10000; const gov = AssetPipeline.qualityGovernor(2); let tierAt = []; let onAutoTier = null; let shadowFrame = 0;
  let quality = 2; let slowTime = 0; let sampled = 0; let qualityHeld = false; let quietUntil = performance.now() + QUALITY_QUIET; // tests may hold a tier (debug().holdQuality)
  // (1.10.352 187A) the tier the governor fell to, kept on this device for its GPU -- where the next visit starts; 7 days on, once
  // from 「높음」 again; a tier picked in ☰ (qualityHeld) first. Not in automated tests
  const TIER_KEY = 'gc.autoTier'; const TIER_DAYS = 7 * 86400000; const tierGpu = String(made.gpu || '');
  const tierKept = () => { try { const v = JSON.parse(localStorage.getItem(TIER_KEY) || 'null'); return v && v.gpu === tierGpu && Date.now() - v.since < TIER_DAYS ? v : null; } catch { return null; } };
  const tierKeep = (tier) => { if (navigator.webdriver) return; try { const v = tierKept(); localStorage.setItem(TIER_KEY, JSON.stringify({ gpu: tierGpu, tier, since: v ? v.since : Date.now() })); } catch {} };
  function resetFrameSample() { last = 0; sampled = 0; slowTime = 0; gov.reset(); }
  document.addEventListener('visibilitychange', resetFrameSample);
  const quiet = () => { quietUntil = performance.now() + QUALITY_QUIET; resetFrameSample(); };
  const BASE_RATIO = Math.min(window.devicePixelRatio || 1, TEST_DRAW ? 0.5 : 1.5);
  // (314 렉 줄이기 ㄹ, 사용자 「추천대로하되, 해상도를 더 세부화 해서」: ☰ 「그리기 해상도」 -- the 3D drawn at a share of the screen's
  // pixels, the page's own words and buttons as they are. 'auto': by the tier -- 높음 100 %, 중간 75 %, 낮음 60 % (never more than
  // the 1 these two drew before: a phone's no heavier; a 100 % screen now gets lighter too); or 100·90·80·70·60·50 % fixed, this device's)
  let renderScale = 'auto'; const RENDER_SCALES = ['100', '90', '80', '70', '60', '50'];
  const ratioFor = (q) => {
    if (renderScale !== 'auto') return BASE_RATIO * (Number(renderScale) / 100);
    if (q === 2 || TEST_DRAW) return q === 2 ? BASE_RATIO : 0.5; // (automated tests: 0.5 at every tier, as before)
    return Math.min(1, BASE_RATIO * (q === 1 ? 0.75 : 0.6));
  };
  function setRenderScale(v) { const next = RENDER_SCALES.includes(String(v)) ? String(v) : 'auto'; if (next === renderScale) return; renderScale = next; renderer.setPixelRatio(ratioFor(quality)); resize(); }
  function setTier(q) {
    if (q === quality) return; quality = q; const now = performance.now(); tierAt = tierAt.filter((t) => now - t < 600000).concat(now);
    renderer.setPixelRatio(ratioFor(q));
    const shadows = q >= 1; if (renderer.shadowMap.enabled !== shadows) { renderer.shadowMap.enabled = shadows; sun.castShadow = shadows; mats.forEach((m) => { m.needsUpdate = true; }); }
    assets.setQuality(q); island.setQuality(q); pilot?.setQuality(q); // v1.10.73: the ground cover by tier (v1.10.276: the pilot's blades too)
    resize();
  }
  const TOUCH_SLOW = Boolean(globalThis.matchMedia?.('(pointer:coarse)').matches); /* (439 결정 101: a touch screen's own line) */
  function adaptQuality(dt) {
    if (document.hidden || performance.now() < quietUntil) { sampled = 0; slowTime = 0; return; }
    if (qualityHeld) return;
    sampled += dt; slowTime += dt > 1 / 35 ? dt : 0;
    if (sampled < 3) return;
    /* (1.10.439 사용자 결정 101 A, notes docs/phone-perf-20261128: a phone warm at 「높음」 ran 46~56 fps -- its slow frames 40~57 % of the time, under the
       half, so it never stepped down; on a touch screen (phone, tablet) 30 % steps it down, a PC as before) */
    gov.tier = quality; const to = gov.step(performance.now() / 1000, { slow: slowTime / sampled > (TOUCH_SLOW ? 0.3 : 0.5), fast: slowTime / sampled < 0.1, secs: sampled });
    sampled = 0; slowTime = 0; if (to === null) return;
    const up = to > quality; setTier(to); if (up) { quietUntil = performance.now() + 3000; resetFrameSample(); } /* (a step up measured again after its load -- 3 s, 187A: heavy within 10 s goes back) */ tierKeep(to); onAutoTier?.(to);
  }
  function setQualityMode(mode) { // 'auto', or a fixed tier
    if (mode === 'auto') { qualityHeld = false; const kept = navigator.webdriver ? null : tierKept(); if (kept && kept.tier < quality) { setTier(kept.tier); gov.tier = kept.tier; } quiet(); return; } /* (1.10.352 187A: start where this device fell to) */
    qualityHeld = true; setTier(Math.max(0, Math.min(2, Number(mode) || 0)));
  }
  // v1.10.29 고래 (해상 풍경 결정 2026-10-05): now and then -- every WHALE_EVERY seconds or so -- a whale breaches once
  // out at sea in front of me (sea.whale, BreachOnce: up out of the water, over and down, then gone), with a splash
  // (sea.splash, SplashOnce) where it breaks the surface and where it falls back. Only on open sea well off the coast,
  // the harbour and the breakwater; nothing to interact with. Tests can call one now (debug().whale()).
  const WHALE_EVERY = [55, 120]; const SEA_Y = -0.6; let whaleAt = 40 + Math.random() * 40;
  function whale(force = false) {
    const T = globalThis.IslandTerrain; const p = me.root.position;
    for (let k = 0; k < 16; k += 1) {
      const a = camYaw + Math.PI + (Math.random() - 0.5) * 1.3; const d = 22 + Math.random() * 23; // in front of the camera, close enough to be in the picture
      const x = p.x + Math.sin(a) * d; const z = p.z + Math.cos(a) * d;
      if (T.coastDist(x, z) > -14 || Math.hypot(x - T.PIER.x, z - T.PIER.z) < 25 || Math.hypot(x - T.BREAKWATER.x, z - T.BREAKWATER.z) < 25 || byBridge(x, z)) continue; /* (396 문제 기록 a3408e31: not by a bridge) */
      const splash = (at) => assets.once('sea.splash', { parent: scene, x: at.x, y: SEA_Y, z: at.z });
      assets.once('sea.whale', { parent: scene, x, y: SEA_Y, z, ry: Math.random() * TAU }, { onCross: splash });
      return true;
    }
    return false;
  }
  function stepWhale() {
    if (clock < whaleAt || indoors) return;
    whaleAt = clock + WHALE_EVERY[0] + Math.random() * (WHALE_EVERY[1] - WHALE_EVERY[0]);
    if (quality > 0 && !overview && seaFree()) { whale(); seaLast = clock; }
  }

  // v1.10.32 해상 볼거리 (IDEAS 「섬 밖 원경·해상 풍경 확장」 후보): now and then, never something to do -- a small boat
  // crossing out at sea, a few gulls flying by over the water, a pod of dolphins leaping in a row (a splash going in and
  // coming out), a lone splash. Out at sea only (past the coast, never by the harbour), and where the default camera
  // shows it -- it looks down over the island, so the horizon is above the picture: a place is kept only if it falls
  // inside the picture (the sights come nearer and lower instead of the camera changing). At most two at a time and
  // never two starting together (the whale counts too); none on the lowest quality or the overview map. One set of
  // holders, made once and reused.
  const SEA = { boat: [80, 160], gulls: [45, 100], dolphins: [70, 140], splash: [35, 80] };
  const seaNext = Object.fromEntries(Object.entries(SEA).map(([k, [a, b]]) => [k, 30 + Math.random() * (b - a) + a / 2]));
  const seaActive = new Map(); let seaLast = -Infinity; let seaPool = null; const seaShown = {};
  const GULL_FRONT = Math.PI; // (6회차 8 「갈매기가 뒤로 날아」: the gull model's beak is its -z -- its beak's vertices z 0..0.13 of 1)
  const seaFree = () => seaActive.size < 2 && clock - seaLast > 12;
  function seaHolders() {
    if (seaPool) return seaPool;
    const make = (id, n) => Array.from({ length: n }, () => { const h = new THREE.Group(); h.visible = false; scene.add(h); assets.attach(id, h, new THREE.Group()); return h; });
    seaPool = { boat: make('sea.boat', 1), gulls: make('sea.gull', 7), dolphins: make('sea.dolphin', 3) };
    return seaPool;
  }
  // a spot out at sea, `d` from me, at least `clear` past the coast (and off the harbour), seen by the camera at height y
  const seen = new THREE.Vector3();
  const inPicture = (x, y, z) => { seen.set(x, y, z).project(camera); return seen.z < 1 && Math.abs(seen.x) < 0.88 && seen.y > -0.55 && seen.y < 0.82; };
  const seaRay = new THREE.Raycaster(); const ndc = new THREE.Vector2(); const level = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); const hitAt = new THREE.Vector3();
  /* (1.10.396 문제 기록 a3408e31 「윤슬다리 옆 고래」, 검토 isle2-fence-bridge-whale: a whale (up to 19.5 m from where it comes up, 10.4 m tall)
     came out beside the bridges -- the sea's shows keep 25 m off every long bridge, along it and to its sides) */
  const byBridge = (x, z) => (globalThis.IslandTerrain?.bridges || []).some((b) => b.half > 10 && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) < b.half + 25 && Math.abs((z - b.z) * b.ux - (x - b.x) * b.uz) < 25);
  function seaSpot(dMin, dMax, clear, above = 0) { // `above`: the height over the sea it will be seen at
    const T = globalThis.IslandTerrain; const p = me.root.position;
    level.constant = -SEA_Y;
    for (let k = 0; k < 80; k += 1) { // a point of the picture's upper part, down onto that height
      seaRay.setFromCamera(ndc.set((Math.random() - 0.5) * 1.7, 0.05 + Math.random() * 0.75), camera);
      if (!seaRay.ray.intersectPlane(level, hitAt)) continue;
      const { x, z } = hitAt; const d = Math.hypot(x - p.x, z - p.z);
      if (d < dMin || d > dMax || T.coastDist(x, z) > -clear || Math.hypot(x - T.PIER.x, z - T.PIER.z) < 30 || Math.hypot(x - T.BREAKWATER.x, z - T.BREAKWATER.z) < 30 || byBridge(x, z)) continue;
      if (above && !inPicture(x, SEA_Y + above, z)) continue;
      return { x, z, a: Math.atan2(x - p.x, z - p.z) };
    }
    return null;
  }
  function seaSight(kind) {
    const T = globalThis.IslandTerrain; const pool = seaHolders();
    if (kind === 'splash') { const at = seaSpot(18, 45, 8); if (!at) return false; assets.once('sea.splash', { parent: scene, x: at.x, y: SEA_Y, z: at.z }); seaShown.splash = (seaShown.splash || 0) + 1; return true; }
    if (seaActive.has(kind)) return false;
    if (kind === 'boat') { // across the view, along the horizon
      const mid = seaSpot(22, 60, 12, 1.5); if (!mid) return false;
      const e = 0.5; const gx = T.coastDist(mid.x + e, mid.z) - T.coastDist(mid.x - e, mid.z); const gz = T.coastDist(mid.x, mid.z + e) - T.coastDist(mid.x, mid.z - e);
      const gl = Math.hypot(gx, gz) || 1; const dir = { x: -gz / gl, z: gx / gl }; // along the shore
      const L = 35; const side = Math.random() < 0.5 ? 1 : -1;
      const from = { x: mid.x - dir.x * L * side, z: mid.z - dir.z * L * side }; const to = { x: mid.x + dir.x * L * side, z: mid.z + dir.z * L * side };
      if (T.coastDist(from.x, from.z) > -6 || T.coastDist(to.x, to.z) > -6) return false;
      const h = pool.boat[0]; h.visible = true; h.scale.setScalar(2.2); h.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      seaActive.set(kind, { t: 0, dur: (2 * L) / 1.3, step(s) { const u = s.t / s.dur; h.position.set(from.x + (to.x - from.x) * u, SEA_Y - 0.1 + Math.sin(s.t * 1.3) * 0.08, from.z + (to.z - from.z) * u); h.rotation.z = Math.sin(s.t * 0.9) * 0.05; }, end() { h.visible = false; } });
    } else if (kind === 'gulls') { // v1.10.46: a few flying by over the sea, across the picture, and gone (they wheeled round one spot)
      const c = seaSpot(16, 45, 8, 4); if (!c) return false; // over the sea, low enough to be in the picture
      const T = globalThis.IslandTerrain; const p = me.root.position; const L = 36; const SPEED = 5.5;
      let dir = null; // across the line of sight, a way whose both ends are still over the sea
      for (const turn of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2]) for (const sign of Math.random() < 0.5 ? [1, -1] : [-1, 1]) {
        if (dir) break; const a = c.a + sign * (Math.PI / 2) + turn; const d = { x: Math.sin(a), z: Math.cos(a) };
        // (the whole flock's way over the sea, not only its middle line: the birds fly up to 6 m to either side and the last
        // ones start up to 6 m further back -- one over the beach failed the sea-sights test now and then)
        if ([-1.2, -1, -0.5, 0, 0.5, 1].every((k) => [-7, 0, 7].every((w) => T.coastDist(c.x + d.x * L * k + d.z * w, c.z + d.z * L * k - d.x * w) < -1))) dir = d;
      }
      if (!dir) return false;
      const n = 4 + Math.floor(Math.random() * 3);
      const birds = pool.gulls.slice(0, n).map((h, i) => ({ h, side: (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (1.2 + Math.random() * 0.8), back: Math.ceil(i / 2) * (1.4 + Math.random()) + Math.random() * 0.6, y: 3 + Math.random() * 2, ph: Math.random() * TAU }));
      for (const b of birds) b.h.visible = true;
      const back = Math.max(...birds.map((b) => b.back));
      seaActive.set(kind, { t: 0, dur: (2 * L + back) / SPEED, step(s) {
        for (const b of birds) {
          const u = s.t * SPEED - L - b.back; const sway = Math.sin(s.t * 0.7 + b.ph);
          b.h.position.set(c.x + dir.x * u + dir.z * b.side, b.y + Math.sin(s.t * 0.45 + b.ph) * 0.7, c.z + dir.z * u - dir.x * b.side); // rising and gliding down
          b.h.rotation.set(Math.sin(s.t * 0.45 + b.ph + 1.2) * 0.12, Math.atan2(dir.x, dir.z) + GULL_FRONT + sway * 0.12, sway * 0.2); // its front along the way, banking a little
        }
      }, end() { for (const b of birds) b.h.visible = false; } });
    } else if (kind === 'dolphins') { // two or three leaping one after another
      const at = seaSpot(18, 40, 8); if (!at) return false;
      const n = 2 + Math.floor(Math.random() * 2); const heading = Math.random() * TAU; const fwd = { x: Math.sin(heading), z: Math.cos(heading) };
      const pod = pool.dolphins.slice(0, n).map((h, i) => ({ h, delay: i * 0.45, side: (i - (n - 1) / 2) * 1.6, splashed: 0 }));
      const LEAP = 1.15; const GAP = 0.7; const LEAPS = 3; const RUN = 4.5;
      seaActive.set(kind, { t: 0, dur: LEAPS * (LEAP + GAP) + 1.2, step(s) {
        for (const d of pod) {
          const t = s.t - d.delay; const k = Math.floor(t / (LEAP + GAP)); const u = (t - k * (LEAP + GAP)) / LEAP;
          const inAir = t >= 0 && k < LEAPS && u <= 1; d.h.visible = inAir;
          if (!inAir) continue;
          const along = (k + u) * RUN; const y = SEA_Y - 0.5 + Math.sin(u * Math.PI) * 1.9;
          d.h.position.set(at.x + fwd.x * along - fwd.z * d.side, y, at.z + fwd.z * along + fwd.x * d.side);
          d.h.rotation.set(Math.cos(u * Math.PI) * 0.9, heading + Math.PI, 0, 'YXZ'); // nose up going out, down going in (6회차 8: its head is the model's -z too -- it leapt tail first; the pitch round its own side)
          const edge = u < 0.08 ? k * 2 + 1 : u > 0.92 ? k * 2 + 2 : 0; // a splash going out and coming back in
          if (edge && edge > d.splashed) { d.splashed = edge; assets.once('sea.splash', { parent: scene, x: d.h.position.x, y: SEA_Y, z: d.h.position.z }); }
        }
      }, end() { for (const d of pod) d.h.visible = false; } });
    }
    seaShown[kind] = (seaShown[kind] || 0) + 1;
    return true;
  }
  function stepSea(dt) {
    if (indoors) { for (const s of seaActive.values()) s.end(); seaActive.clear(); return; } // (3회차 18: no dolphins seen from a room)
    for (const [kind, s] of seaActive) { s.t += dt; if (s.t >= s.dur) { s.end(); seaActive.delete(kind); } else s.step(s); }
    if (quality === 0 || overview) return;
    for (const [kind, [a, b]] of Object.entries(SEA)) {
      if (clock < seaNext[kind]) continue;
      seaNext[kind] = clock + a + Math.random() * (b - a);
      if (seaFree() && seaSight(kind)) seaLast = clock;
    }
  }
  function step(dt) {
    let ix = 0; let iz = 0;
    if (isBlocked()) actLock = 0;
    if (held()) { keys.clear(); tapped.clear(); } /* (488) */
    if (sitting && !photoMode && !isBlocked() && !held() && (stick || ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].some((k) => keys.has(k) || tapped.has(k)))) standUp(); // v1.10.44: an arrow stands me up
    tapped.clear();
    if (!isBlocked() && !held() && (!placeAim || placeAim.kind === 'island') && !gather && !actLocked() && !riding && !taxiRide && !myBoat && !liftRide && !photoMode && !sledRun) { // (v1.10.232: no walking with the 배치 도구) v1.10.40: gathering holds me in place (the keys stay pressed for after); v1.10.47 so does the train
      if (keys.has('ArrowLeft')) ix -= 1; if (keys.has('ArrowRight')) ix += 1;
      if (keys.has('ArrowUp')) iz -= 1; if (keys.has('ArrowDown')) iz += 1;
      if (stick) { ix += stick.x; iz += stick.y; if (showOff && Math.hypot(stick.x, stick.y) > 0.2) showSkip(); } // (v1.10.257: the stick too)
    } else if (isBlocked()) keys.clear();
    turnCamera(camDt); // v1.10.21
    if (viewSide() !== viewSideWas) { viewSideWas = viewSide(); pitchGoal = 0; camPitch = 0; } // (V1: in or out -- level again)
    if (fpNow() && !talkView) me.targetYaw = camYaw + Math.PI; // (V1: the first -- facing where I look)
    const moving = ix !== 0 || iz !== 0;
    if (moving && emoting.has(me)) emoteEnd(me, false); /* (v1.10.263: walking cuts a feeling after its 0.3 s) */
    if (moving) {
      const len = Math.hypot(ix, iz); ix /= len; iz /= len;
      const sin = Math.sin(camYaw); const cos = Math.cos(camYaw); // keys are relative to the view
      const wx = ix * cos + iz * sin; const wz = -ix * sin + iz * cos;
      if (grab) stepGrab(dt, wx, wz); else { const v = cycling && mySpace === 'island' && globalThis.Isle2Props?.inSwamp(me.root.position.x, me.root.position.z) ? SWAMP_BIKE /* (1.10.375 N2a 늪: a bike there slower than a run -- the tigers' catch) */ : paceSpeed() * (mySpace === 'island' ? globalThis.GroundSpeed?.factorAt(globalThis.IslandTerrain, me.root.position.x, me.root.position.z, undefined, island.speedCover?.()) ?? 1 : 1); // (5회차 6: faster on a walk, slower in the woods)
        tryMove(me.root.position.x + wx * v * dt, me.root.position.z + wz * v * dt);
        me.targetYaw = fpNow() ? camYaw + Math.PI : Math.atan2(wx, wz); }
    } else if (grab) { stepGrab(dt, 0, 0);
    } else if (talkView?.step) { talkWalk = false; // (사용자 2026-10-12) standing right against them, I step back to a talking distance so the
      // camera behind me sees their face past my head (still within reach of the talk: EVENT_REACH 1.9)
      const fig = talkFigure(talkView.id); if (fig) { const q = fig.getWorldPosition(talkAt); talkView.x = q.x; talkView.z = q.z; } /* (#355 CI: a walker held after the talk began settles on the server's spot -- the step back from where they stand now, not from where the talk caught them) */
      const p = me.root.position; const d = Math.hypot(talkView.x - p.x, talkView.z - p.z);
      const gap = fpNow() ? talkView.fpGap || 1.2 : TALK_GAP; // (V1: face to face -- as far as the framing wants, 1.2 m at the least)
      if (d > 0.01 && d < gap - 0.02) { const s = Math.min(gap - d, 2.2 * dt) / d; tryMove(p.x - (talkView.x - p.x) * s, p.z - (talkView.z - p.z) * s); }
      // (v1.10.219 대화 자리 잡기, 총괄 218 검토 「콩이가 3 m 떨어져 내 몸이 크게 잡혀요」: caught further off, I walk up to the same
      // distance -- walking, not sliding)
      else if (d > gap + 0.3) { const s = Math.min(d - gap, 1.6 * dt) / d; tryMove(p.x + (talkView.x - p.x) * s, p.z + (talkView.z - p.z) * s); me.targetYaw = Math.atan2(talkView.x - p.x, talkView.z - p.z); talkWalk = true; }
    }
    stepPlatform(); stepRide(); stepTaxi(); stepQuestScenes(dt); stepGrabHold(); stepTool(); stepMarks(); stepBlink(); /* (v1.10.263) */
    if (farmLots.length && performance.now() > farmCheckAt) { farmCheckAt = performance.now() + 20000; drawFarm(); } /* (318: a crop's next stage, the prompts' times, a house model in since -- weathered too) */
    stepBugs(dt); /* (1.10.348 4b 바퀴벌레) */
    bikeCheck();
    if (!talkView) talkWalk = false; const boarding = walkOns.has(me); /* (435: walking onto a boat) */ animate(me, dt, (moving && !grab) || talkWalk || boarding, talkWalk ? 1.6 : boarding ? WALK_ON : moving && !grab ? paceSpeed() : 0); // (holding a piece: the furniture clips, stepGrab)
    bikeOf(me, cycling, moving ? paceSpeed() : 0, dt);
    stepOthers(dt);
    stepWanderers(dt);
    const now = performance.now(); stepBubble(me, now); for (const o of others.values()) stepBubble(o.c, now);
    // v1.10.37 원거리 (사용자 2026-10-07 「말풍선은 숨겨도 이름표는 보이게」): far off the bubble goes, the name tag stays --
    // out of the fog like the figure, even where its place is only roughly right
    for (const o of others.values()) { const far = Math.hypot(o.c.root.position.x - me.root.position.x, o.c.root.position.z - me.root.position.z) > FAR_TAG; if (o.c.bubble) o.c.bubble.visible = !far; }
    for (const npc of npcs) { // the keeper turns to a player who comes close and waves
      const close = near === npc.home.id && !(talkView && talkView.id === npc.home.id); // in a talk: the body faces me (talkCamera)
      npc.lookAt = close || npc.reactUntil > performance.now() ? Math.atan2(me.root.position.x - npc.home.x, me.root.position.z - npc.home.z) - npc.home.yaw : null; /* (v1.10.264: at a counter, the head turns to my feeling) */
      npc.waving = close;
      // v1.10.79 (assets 36): a small greeting when I come up (not again within 20 s), and now and then a look around
      // while nobody is there -- only over its plain idle, never over another clip it is playing
      if (close && !npc.wasClose && clock - (npc.greetedAt ?? -99) > 20 && npc.anim?.state === 'idle' && npc.anim.play('greet')) npc.greetedAt = clock;
      else if (!close && npc.anim?.state === 'idle' && clock > (npc.lookNext ??= clock + 10 + Math.random() * 20)) { npc.anim.play('look'); npc.lookNext = clock + 20 + Math.random() * 25; }
      npc.wasClose = close;
      animate(npc, dt, false);
    }
    stepGuideArrow(); stepSnow(); stepXmasPlay(); stepShield(); stepVisits(); stepDoorway(dt, moving); stepCountdown(dt); stepInsects(dt, moving); stepNetAim(moving); stepFx(dt); /* (v1.10.260) */ stepPets(); stepPetshop(); stepFashion(); stepRoster(dt); stepLock(); stepHand(); /* (455) */ stepHome(dt); stepJail(performance.now()); stepMuseum(performance.now()); stepExchange(performance.now()); stepDen(performance.now()); stepDenDoor(dt); stepRaid(dt); /* (1.10.341) */ // B 47, 묶음 2-2, 묶음 4, R4
    // Nearest facility within reach: hint + the head turns toward it.
    let best = null; let bestD = REACH;
    for (const id in doors) { const door = doors[id]; /* (1.10.352 ⑨) */
      if (door.tool && heldTool !== door.tool) continue; /* (1.10.350: a door needing a tool -- only with it in hand) */
      const d = Math.hypot(door.x - me.root.position.x, door.z - me.root.position.z);
      if (d < bestD) { best = id; bestD = d; }
    }
    const atDoor = best && bestD < 1 ? best : null; // (206 CI: in the evening an islander stood in the 관공서 doorway -- SPACE talked, never went in)
    const lookDir = fpNow() ? { x: -Math.sin(camYaw), z: -Math.cos(camYaw) } : null; // (V1: the first -- someone to talk to is the one I look at)
    const talkish = (id, door) => /^(resident|player):/.test(id) || id.startsWith('ev:quest_npc:') || Boolean(door?.name?.startsWith('말 걸기')); // (an islander, a lost thing's owner, the tourist)
    for (const id in eventDoors) { const door = eventDoors[id]; // v1.10.11: an event right by me comes first (1.10.352 ⑨: no array)
      if (id === 'tool:stow' || id === 'shield:throw' || id === 'tree:decorate') continue; /* (481 review.mjs: the throw only when nothing else is in reach -- below) */
      if (lookDir && talkish(id, door)) { const dx = door.x - me.root.position.x; const dz = door.z - me.root.position.z; if ((dx * lookDir.x + dz * lookDir.z) / (Math.hypot(dx, dz) || 1) < FP_CONE) continue; } // (206 총괄 검토: the stow note stands where I am -- picked as the nearest, it flickered off every other frame)
      const d = Math.hypot(door.x - me.root.position.x, door.z - me.root.position.z);
      if (d < (door.resource ? WEED_REACH : EVENT_REACH) && d < bestD + 1) { best = id; bestD = d - 1; }
    }
    if (atDoor && best !== atDoor && (talkish(best, eventDoors[best]) || eventDoors[best]?.resource)) best = atDoor; // (in a doorway the door; someone there -- #355 CI: a lost thing's owner held in the 관공서 doorway, 「말 걸기」 -- or a thing lying there is had a step off it)
    // (묶음 3: a weed beside someone to talk to -- the one I face is talked to first; the weed is pulled facing it)
    const facing = (x, z) => { const m = me.root.position; const d = Math.hypot(x - m.x, z - m.z) || 1; return ((x - m.x) * Math.sin(me.root.rotation.y) + (z - m.z) * Math.cos(me.root.rotation.y)) / d > 0.5; };
    if (best && eventDoors[best]?.resource) for (const [id, door] of Object.entries(eventDoors)) if (!door.resource && !door.plain && door.name?.startsWith('말 걸기') && Math.hypot(door.x - me.root.position.x, door.z - me.root.position.z) < EVENT_REACH && facing(door.x, door.z)) { best = id; break; }
    // v1.10.47 관광열차: on board, SPACE gets off at a stop (between stops the hint says which comes next); by a stop's
    // boarding spot, SPACE gets on the train standing there (or the hint says when the next one comes)
    for (const k in eventDoors) if (k.startsWith('train:') || k.startsWith('boat:')) delete eventDoors[k];
    if (best && !doorOf(best)) best = null;
    // 1.10.390 탐방선: aboard, 「내리기」 before it goes (then where it is going); by a dock's float, SPACE boards (the sign's words: how many
    // boats, the hold's seconds, or one coming and my place in the queue)
    const boatNow = myBoat && boatsState ? boatsState.boats.find((b) => b.id === myBoat.id) : null;
    if (!myBoat && boatsState && BT && mySpace === 'island' && !taxiRide && !riding && !platform && !gather && !fishing) {
      const m = me.root.position;
      for (const d of Object.values(BT.DOCKS)) { if (!BT.nearDock(d.id, m.x, m.z, 2.0)) continue; const near = best && doorOf(best); if (near && !near.plain && Math.hypot(near.x - m.x, near.z - m.z) < 1.2) break;
        const key = `boat:board:${d.id}`; eventDoors[key] = { x: m.x, z: m.z, name: `⛴ ${BT.signOf(boatsState, d.id, taxiNow(), boatPlace[d.id] || 0)} · ${d.other === 'byeol' ? '별마루섬' : '달마루섬'}행 타기` }; best = key; break; } /* (1.10.398 에셋 검사 2회차 「부두에서 행선지가 안 보임」: where it goes) */
    }
    if (boatNow) { const m = me.root.position; const to = BT.DOCKS[boatNow.to || BT.DOCKS[boatNow.at]?.other]?.label || '';
      eventDoors['boat:ride'] = ['hold', 'back'].includes(boatNow.phase) ? { x: m.x, z: m.z, name: `⛴ 내리기 · 곧 출발 ${Math.max(0, Math.ceil((boatNow.until - taxiNow()) / 1000))}초` } : boatNow.phase === 'sail' ? { x: m.x, z: m.z, name: `⛴ ${to}까지 가는 중`, plain: true } : { x: m.x, z: m.z, name: '⛴ 내리는 중', plain: true };
      best = 'boat:ride'; }
    else if (taxiRide) { const m = me.root.position; const to = TX.labelOf(TX.toOf(taxiRide.ride)); eventDoors['train:taxi'] = { x: m.x, z: m.z, name: TX.toOf(taxiRide.ride) === taxiRide.ride.from ? '🚕 섬 한 바퀴 도는 중' /* (412) */ : `🚕 ${to}까지 가는 중`, plain: true }; /* (392: any place) */ best = 'train:taxi'; } // (v1.10.271: no 내리기 -- two stops only)
    else if (riding) {
      const st = R.trainAt(riding.id, trainNow()); const m = me.root.position;
      eventDoors['train:ride'] = st.held ? { x: m.x, z: m.z, name: '안전 대기', plain: true } : st.stop && st.wait > .7 && st.wait <= R.DWELL - .7 ? { x: m.x, z: m.z, name: `내리기 · ${R.stationOf(st.stop).name}` } : st.stop ? { x: m.x, z: m.z, name: `정차 중 · ${R.stationOf(st.stop).name}`, plain: true } : { x: m.x, z: m.z, name: `다음 정류장 · ${R.stationOf(st.next).name} ${Math.ceil(st.eta)}초`, plain: true };
      best = 'train:ride';
    } else if (platform) {
      const dock = R.docked(trainNow(), platform.station).find((d) => d.line === platform.line);
      const m = me.root.position;
      const key = dock && !liftRide ? 'train:board' : 'train:platform';
      eventDoors[key] = { x: m.x, z: m.z, plain: Boolean(liftRide), name: liftRide ? '승강기' : dock ? R.LINES[platform.line].name + ' 타기' : R.LINES[platform.line].name + ' · 도착 ' + (R.nextAt(platform.station, trainNow())[platform.line] === null ? '대기' : R.waitText(R.nextAt(platform.station, trainNow())[platform.line])) }; /* (문제 기록 1103 8: 「도착 2분 15초」) */
      best = key;
    } else if (!gather && !fishing && !liftRide) {
      const m = me.root.position;
      for (const [id, st] of Object.entries(R.STATIONS)) {
        if (Math.hypot(st.entry[0] - m.x, st.entry[1] - m.z) > 2.6) continue;
        const near = best && (eventDoors[best] || doors[best]); if (near && Math.hypot(near.x - m.x, near.z - m.z) < Math.hypot(st.entry[0] - m.x, st.entry[1] - m.z)) continue; /* (1.10.326 흔들림 §6: a nearer person or thing keeps SPACE -- a lost item's owner by the lift) */
        eventDoors['train:enter:' + id] = { x: st.entry[0], z: st.entry[1], name: st.name + ' 승강기' };
        best = 'train:enter:' + id; break;
      }
    }
    // v1.10.92 잡화점: in the store, the good nearest me (within reach) is what SPACE buys
    for (const k in eventDoors) if (k.startsWith('good:')) delete eventDoors[k];
    if (best && !doorOf(best)) best = null; // (last frame's good, picked above)
    if (mySpace === 'store' && !best) { const s = STORE.goodAt(me.root.position.x, me.root.position.z); if (s) { const w = STORE.world(s.at[0], s.at[2]); const g = goodsPrices[s.id]; const on = Boolean(g?.price) && !s.soon; eventDoors[`good:${s.id}`] = { x: w.x, z: w.z, name: on ? `${g.name} · ${Number(g.price).toLocaleString('ko-KR')}P` : `${g?.name || '물건'} · 곧 판매`, plain: !on }; /* (prices: the server's, app.js) */ best = `good:${s.id}`; } }
    for (const k in eventDoors) if (k.startsWith('furn:') || k.startsWith('adopt:') || k === 'petshop:counter' || k === 'fashion:counter' || k === 'furniture:checkout' || k === 'jail:warden' || k === 'museum:curator') delete eventDoors[k];
    if (best && !doorOf(best)) best = null;
    if (mySpace === 'petshop' && !best && petshopState && petshop) { const m = me.root.position; let pick = null; let pd = PETS.REACH; for (const [slot, h] of petshop.pets) { const d = Math.hypot(h.c.root.position.x - m.x, h.c.root.position.z - m.z); if (d < pd) { pd = d; pick = slot; } } const p = pick && petshopState.pets.find((x) => x.slot === pick); if (p) { const h = petshop.pets.get(pick).c.root.position; eventDoors[`adopt:${pick}`] = { x: h.x, z: h.z, name: `${p.name} · ${Number(p.price).toLocaleString('ko-KR')}P` }; best = `adopt:${pick}`; } }
    if (mySpace === 'petshop' && !best) { const m = me.root.position; const w = PETS.world(PETS.COUNTER_KEEPER[0], PETS.COUNTER_KEEPER[1] - 2.3); if (Math.hypot(w.x - m.x, w.z - m.z) < 1.8) { eventDoors['petshop:counter'] = { x: w.x, z: w.z, name: postName('roof') ? `${postName('roof')} · 펫샵` : '펫샵 점원' }; best = 'petshop:counter'; } } // (v1.10.191: the keeper tells where today's are -- nothing on sale)
    for (const [space, id, post, at] of [['fashion', 'fashion:counter', 'mall2', () => FASH.world(...FASH.COUNTER.customer)], ['furniture', 'furniture:checkout', 'mall3', () => FURN.world(FURN.CHECKOUT.lx, FURN.CHECKOUT.lz - 1)]]) { // (v1.10.215: that day's islander)
      if (mySpace !== space || best || !postName(post)) continue; const w = at(); const m = me.root.position;
      if (Math.hypot(w.x - m.x, w.z - m.z) < 1.8) { eventDoors[id] = { x: w.x, z: w.z, name: `${postName(post)} · 말 걸기` }; best = id; }
    }
    if (mySpace === 'jail' && !best) { const m = me.root.position; const w = JAIL.world(JAIL.TALK.lx, JAIL.TALK.lz); if (jailInmate === true || Math.hypot(w.x - m.x, w.z - m.z) < 1.8) { eventDoors['jail:warden'] = { x: jailInmate === true ? m.x : w.x, z: jailInmate === true ? m.z : w.z, name: jailInmate === true ? '김우성 구치소장 · 반성문' : '김우성 구치소장' }; /* (사용자 2026-10-26: his name) */ best = 'jail:warden'; } } // (R4: from anywhere in the cell)
    if (mySpace === 'museum' && !best) { const m = me.root.position; const w = MUS.world(MUS.TALK.lx, MUS.TALK.lz); if (Math.hypot(w.x - m.x, w.z - m.z) < 1.8) { eventDoors['museum:curator'] = { x: w.x, z: w.z, name: `${postName('museum') ? `박물관 · ${postName('museum')}` : '박물관 관장'} · 말 걸기` }; best = 'museum:curator'; } } // v1.10.231
    if (mySpace === 'furniture' && !best && furnitureState) { const s = FURN.placeAt(me.root.position.x, me.root.position.z); const d = s && furnitureState.items[s.id]; if (d) { const w = FURN.world(s.lx, s.lz); eventDoors[`furn:${s.id}`] = { x: w.x, z: w.z, name: d.sold ? '팔렸어요 · 내일 새 가구가 들어와요' : `${d.name} · ${Number(d.price).toLocaleString('ko-KR')}P`, plain: d.sold }; best = `furn:${s.id}`; } }
    for (const k in eventDoors) if (k.startsWith('tank:') || k.startsWith('frame:')) delete eventDoors[k];
    if (best && !doorOf(best)) best = null;
    // (6회차 B3: a seat picked above gives way to a tank I stand nearer -- the sofa's seats 1.12 m apart reached the tank beside it)
    const seatDoor = best?.startsWith('seat:') ? doorOf(best) : null; const seatD = seatDoor ? Math.hypot(seatDoor.x - me.root.position.x, seatDoor.z - me.root.position.z) : null;
    if (mySpace === 'home' && (!best || seatD !== null) && homeHere?.mine) { // (묶음 4) the tank, insect case or frame by me
      const { lx, lz } = HOME.local(homeHere.lot, me.root.position.x, me.root.position.z); let pick = null; let pd = seatD !== null ? Math.min(1.0, seatD) : 1.0;
      for (const p of homeHere.home.pieces) { const shape = HOME.shapeOf(p.id); if (!HOME.TANKS[shape] && shape !== 'picture_frame') continue; const b = HOME.boxOf(p); const d = Math.hypot(Math.max(b.x0 - lx, 0, lx - b.x1), Math.max(b.z0 - lz, 0, lz - b.z1)); if (d < pd) { pd = d; pick = p; } }
      if (pick) { const shape = HOME.shapeOf(pick.id); const w = HOME.world(homeHere.lot, pick.x, pick.z); const key = `${shape === 'picture_frame' ? 'frame' : 'tank'}:${pick.uid}`; eventDoors[key] = { x: w.x, z: w.z, name: shape === 'picture_frame' ? '액자 · 기념사진 걸기' : shape === 'insect_case' ? '곤충 상자 · 넣고 꺼내기' : '수조 · 물고기 넣고 꺼내기' }; best = key; }
    }
    for (const k in eventDoors) if (k.startsWith('insect:') || k.startsWith('tool:')) delete eventDoors[k];
    if (best && !doorOf(best)) best = null;
    // (3회차 22) the net in hand: SPACE swings it -- over a weed, by an islander or a seat too (a door still comes first);
    // a bug by me without it in hand: how to catch it
    // (Q2 5, 사용자 「장착한 동안은 다른 상호작용(잡초채집, 열매채집 등)이 안되게」: with a tool in hand nothing is picked up and no
    // seat taken -- a door, an islander, a counter, my tank still are)
    const handsFull = (id) => { const d = eventDoors[id]; return Boolean(d?.resource) || id.startsWith('weed:') || id.startsWith('ev:lost_item:') || Boolean(d?.sit); };
    if (mySpace === 'island' && heldTool === 'bugnet' && (!best || best === weedKey || handsFull(best)) && !gather && !fishing) { const m = me.root.position; const h = nearInsect(); eventDoors['tool:swing'] = { x: m.x, z: m.z, name: h ? `휘두르기 · ${h.b.name}` : '휘두르기' }; best = 'tool:swing'; }
    /* (1.10.350: a bug without the net in hand -- nothing said) */
    // v1.10.44: a free seat right by me (SPACE · 앉기), or another player beside me (SPACE · 인사) when nothing else is near
    for (const k in eventDoors) if (k.startsWith('seat:') || k.startsWith('player:') || k.startsWith('resident:')) delete eventDoors[k];
    if (best && !doorOf(best)) best = null; // the one picked above may have been last frame's seat or player
    if ((!best || eventDoors[best]?.resource) && !gather && !fishing) { // v1.10.91 주민 대화: an islander by me (not one an event holds) talks -- A-6: walking too
      const m = me.root.position; let who = null; let wd = 2.2; const overWeed = Boolean(best); // (묶음 3: over a weed only the one I face)
      for (const { n, c, w } of wanderers) { if ((w.pose.held && !residentStates[n]?.hold?.eventId?.startsWith('talk:') && !(residentStates[n]?.hold?.arriveAt > taxiNow())) || !c.root.visible || w.rejoining) continue; /* (검토 TOO_FAR: walking back to the walk the server already counts it on -- no talk till it is there) */ /* (v1.10.274: one on the way to a photo spot talks as they go) */ /* (in someone else's talk: the server says with whom) */ const d = Math.hypot(w.x - m.x, w.z - m.z); if (d < wd && (!overWeed || facing(w.x, w.z))) { who = { n, w }; wd = d; } }
      if (who) { eventDoors[`resident:${who.n}`] = { x: who.w.x, z: who.w.z, name: `말 걸기 · ${globalThis.IslandCast?.RESIDENTS[who.n]?.name || '주민'}` }; best = `resident:${who.n}`; }
    }
    if ((!best || best === 'home:decor') && !gather && !fishing) { /* (450: the 집 꾸미기 spot by the door gives way to a free seat nearer than it -- a yard bench there) */
      const m = me.root.position; const dc = best ? doorOf(best) : null; let seat = null; let sd = dc ? Math.min(1.6, Math.hypot(dc.x - m.x, dc.z - m.z)) : 1.6;
      for (const s of SEATS) { const d = Math.hypot(s.x - m.x, s.z - m.z); if (d < sd && !takenSeats.has(s.id)) { seat = s; sd = d; } }
      const busyCounter = !seat && SEATS.find((s) => s.counter && takenSeats.has(s.id) && Math.hypot(s.x - m.x, s.z - m.z) < 1.6); // (A-7)
      if (seat) { const who = seat.room === 'townhall' ? deskClerk(seat.counter) : ''; eventDoors[`seat:${seat.id}`] = { x: seat.x, z: seat.z, name: seat.counter ? seat.hint || `앉아서 ${seat.name} 업무${who ? ` · ${who}` : ''}` : '앉기', sit: !seat.counter }; best = `seat:${seat.id}`; }
      else if (busyCounter && !best) { eventDoors[`seat:${busyCounter.id}`] = { x: busyCounter.x, z: busyCounter.z, name: busyCounter.door === 'mirror' ? '거울이 다 찼어요' : '다른 분이 업무 중이에요', plain: true }; best = `seat:${busyCounter.id}`; }
      else if (!best) {
        let who = null; let wd = 2.2;
        for (const [id, o] of others) { const d = Math.hypot(o.c.root.position.x - m.x, o.c.root.position.z - m.z); if (d < wd) { who = [id, o]; wd = d; } }
        if (who) { eventDoors[`player:${who[0]}`] = { x: who[1].c.root.position.x, z: who[1].c.root.position.z, name: '인사' }; best = `player:${who[0]}`; }
      }
    }
    if (mySpace === 'island' && HELD_GOODS[heldTool] && !best && !gather && !fishing && !cycling) { const m = me.root.position; eventDoors['tool:use'] = { x: m.x, z: m.z, name: `${HELD_GOODS[heldTool]} 쓰기` }; best = 'tool:use'; } else { delete eventDoors['tool:use']; if (best === 'tool:use') best = null; } // (v1.10.236: what is near first, as with the tools; Codex 236 검토: never a stale one)
    if (heldTool && best && !fishing && handsFull(best)) { const m = me.root.position; eventDoors['tool:stow'] = { x: m.x, z: m.z, name: doorOf(best)?.sit ? '도구를 넣으면 앉을 수 있어요' : '도구를 넣으면 주울 수 있어요', plain: true }; best = 'tool:stow'; } else delete eventDoors['tool:stow'];
    // v1.10.42 낚시: by the water with nothing else near -- SPACE casts; while fishing it pulls in (or stops before the bite);
    // (Q2 5, 사용자 「낚시대를 장착해야 할 수 있게」) the rod in hand to cast -- else how
    if (fishing || (!best && !gather && mySpace === 'island' && canFishHere(me.root.position.x, me.root.position.z))) {
      const w = fishing ? fishing.water : waterFrom(me.root.position.x, me.root.position.z);
      if (w && !fishing && heldTool !== 'fishing_rod') delete eventDoors['fish:spot']; /* (1.10.350: the water without the rod in hand -- nothing said) */
      else if (w) { eventDoors['fish:spot'] = fishing?.phase === 'tug' ? { x: w.x, z: w.z, name: '대어다! 누르고 버티기', plain: true } : fishing?.phase === 'bite' ? { x: w.x, z: w.z, name: fishing.hits ? `입질! 초록 칸에서 ${fishing.hits}번` : `입질! 화살표 ${fishing.arrows}개를 순서대로${document.body.classList.contains('touchIsland') ? '' : ' (WASD도 돼요)'}`, plain: true } /* (3회차 4: the arrows pull it in; 259 the bar's hits, the tug) */ : { x: w.x, z: w.z, name: fishing ? '그만하기' : '낚시' }; best = 'fish:spot'; } else delete eventDoors['fish:spot'];
    } else delete eventDoors['fish:spot'];
    { const t = eventDoors['tree:decorate']; if (!best && t && Math.hypot(t.x - me.root.position.x, t.z - me.root.position.z) < REACH) best = 'tree:decorate'; } /* (483 CI: the benches round the tree first -- the tree only when nothing else is in reach) */
    if (!best && !eventDoors['fish:spot'] && eventDoors['shield:throw']) best = 'shield:throw'; /* (481: only when nothing else is in reach -- 네온 471~481 P1: after the talks, seats, tools and the water, not before them) */
    // (2회차 11: holding a piece, the hint says how to let go and turn it -- not the seat or tank in front)
    if (grab) { eventDoors['grab:hold'] = { x: me.root.position.x, z: me.root.position.z, name: grab.blocked ? `${grab.blocked} · 놓기` : '가구 놓기 · R 돌리기' }; best = 'grab:hold'; } else delete eventDoors['grab:hold'];
    // (문제 기록 3회차 공통 오류 「reading 'name' at step」: best may still be last frame's grab:hold or fish:spot, taken
    // away just above when the piece was let go or the line pulled in)
    if (best && !doorOf(best)) best = null; if (held() || afterHold()) best = null; /* (488 CI: no prompt while a press would be let go -- the place still coming in, and the half second after) */
    if (best !== near || (best && doorOf(best)?.name !== nearName)) { near = best; nearName = near ? doorOf(near).name : null; onNear?.(near ? { id: near, name: nearName, short: doorOf(near).short || null, plain: Boolean(doorOf(near).plain) } : null); }
    stepTargetRing(); /* (v1.10.218 B6) */
    me.lookAt = near && !talkView ? Math.atan2(doorOf(near).x - me.root.position.x, doorOf(near).z - me.root.position.z) : null;
    const ambientClock = lessMotion?.matches ? 0 : clock;
    for (const o of eventObjs.values()) { const spin = o.root.userData.spin; if (spin) { if (spin.isMesh) spin.rotation.z = ambientClock * 2.4; else spin.rotation.y = ambientClock * 2.4; spin.position.y = (spin.isMesh ? 0.35 : 0.2) + Math.sin(ambientClock * 2) * 0.05; } }
    stepWeeds(dt); // v1.10.31
    stepFishing(dt); // v1.10.42
    stepShow(); // v1.10.258 자랑 (총괄 #408)
    stepVillage(dt); // v1.10.93
    stepWeather(dt); // A4 날씨
    stepTreeGlow(dt); // (1.10.329 트리 점등식)
    stepSleigh(dt); // (1.10.333 M6 산타 썰매)
    if (winterOn || xmasMusic) { xmasMusic ||= globalThis.XmasMusic?.create({ isOn: () => window.RoomSound?.isOn?.() ?? true }) || null; const m = me.root.position; xmasMusic?.step(Math.hypot(m.x - PLAZA_C.x, m.z - PLAZA_C.z), winterOn && mySpace === 'island' && !indoors); } /* (1.10.331 M4: the tree's music box and bell) */
    stepShows(dt); // v1.10.92
    stepFeel(dt); // 1.10.355 타격감
    if (photoMode) hideForPhoto(); // v1.10.43 (bubbles are shown again by their own updates)
    // v1.10.46: the shadow's square moves in whole texels of its map across the light (it followed me smoothly, so the
    // edges of every shadow crawled as I walked -- seen on the town hall's marble)
    const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x; const at = me.root.position;
    const a = at.dot(SUN_U); const b = at.dot(SUN_V);
    // (1.10.352 사용자 185A: 「중간」 -- the shadow map drawn every other frame, the sun's square moved only then: shadows as sharp, a
    // walker's at 30 a second; 「높음」 every frame as before)
    const halfShadow = quality === 1 && renderer.shadowMap.enabled; shadowFrame = (shadowFrame + 1) % 2; renderer.shadowMap.autoUpdate = !halfShadow; if (halfShadow && shadowFrame === 0) renderer.shadowMap.needsUpdate = true;
    if (!halfShadow || shadowFrame === 0) {
      sun.target.position.copy(at).addScaledVector(SUN_U, Math.round(a / texel) * texel - a).addScaledVector(SUN_V, Math.round(b / texel) * texel - b);
      sun.position.copy(sun.target.position).add(SUN_OFF);
    }
    assets.update(me.root.position.x, me.root.position.z); // v1.10.17: near squares of registered nature show their model
    assets.tick(dt, me.root.position.x, me.root.position.z, Boolean(lessMotion?.matches) || indoors); // one-off actions keep playing; ambient flakes stop (and none fall indoors)
    if (pilot) { pilot.setOutdoors(mySpace === 'island'); /* (G1: the island's tone outside only) */ pilot.group.visible = mySpace === 'island'; if (pilot.group.visible) pilot.step(lessMotion?.matches ? 0 : dt, performance.now(), pilotThings(performance.now()), taxiRide ? taxiAhead() : me.root.position); /* (294 6b: riding, the grass made where the car will be in 1.5 s) */ } /* (v1.10.275 그래픽 시범) */
    for (const c of statueChars) if (c.anim && !c.frozen) { c.anim.play(c.statueClip || 'wave'); c.anim.update(c.statueAt || 0.7, 0); c.frozen = true; c.root.userData.occlusionRevision = (c.root.userData.occlusionRevision || 0) + 1; } // v1.10.30: a statue's wave, set once (B2: a king's own act)
    for (const c of statueChars) if (c.stoneStatue) { // (달마루섬: then one stone -- the model once frozen, or the drawn one if no model came; again if a model comes later)
      const rodIn = !c.wantsRod || c.holding?.rod?.object || performance.now() - c.bornAt > 8000; // (낚시왕: the rod in the stone too)
      const src = c.assetRoot && c.frozen && rodIn ? c.assetRoot : !c.assetRoot && performance.now() - c.bornAt > 4000 ? c.body : null;
      if (src && c.stoneOf !== src) { if (c.stone) { c.root.remove(c.stone); c.stone.geometry.dispose(); } c.stone = bakeStone(c); c.stoneOf = src; }
    }
    if (carvings.length) stepCarvings(dt);
    stepWhale(); stepSea(dt); // v1.10.32: the sea's other sights
    // v1.10.27: the season day by the server clock, checked every few seconds -- at 00:00 KST every season moves one zone
    // clockwise and the models swap in place for whoever is on the island (their files are already in the resource cache)
    if (clock - seasonCheckedAt > 2 && seasonOverride === null && seasonHold === null) { seasonCheckedAt = clock; setSeasonDay(globalThis.IslandTerrain.seasonDay(Date.now() + serverOffset)); }
    if (performance.now() - whiteCheckedAt > 2000) { whiteCheckedAt = performance.now(); /* (wall time: CI's 2.7 fps frames run the scene clock 1/7 as fast -- CI #480) */ const w = xmasSnow() === 'white'; if (w !== whiteNow) { whiteNow = w; setSeasonDay(seasonDayNow); } setPlazaSnow(whiteNow && winterOn); /* (1.10.338 131A) */ stepTreeLights(); dressGlow(); } /* (1.10.329: the 화이트 크리스마스 on and off; the plaza tree's lighting) */
    island.step(clock, Boolean(lessMotion?.matches)); refreshMapBoard(); refreshMinimap(performance.now());
    island.isle2View?.(camera.position.x, camera.position.z, quality <= 0 ? 0.6 : 1); /* (N1 새 섬: in and out by the camera's distance; the lowest tier nearer) */
    { /* (1.10.371 §3 숲의 빛·공기: forest-air.js -- its shafts, leaves, fireflies and sound, then the light's share) */
      const p = me.root.position; const outdoors = mySpace === 'island' && !indoors; sunDirNow.copy(sun.position).sub(sun.target.position).normalize();
      forestAir.step(dt, { me: { x: p.x, y: p.y, z: p.z }, sunDir: sunDirNow, phase, quality, lessMotion: Boolean(lessMotion?.matches), outdoors, season: globalThis.IslandTerrain.seasonAt?.(p.x, p.z, Date.now() + serverOffset) || 'summer', now, woodNow: island.isle2Wood?.() || 0, sound: !photoMode });
      woodLight();
      tigerView.step(dt, p, outdoors); /* (1.10.376 N2a-2 별마루섬 호랑이: tigers-view.js) */
      for (const gate of isle2Gates) if (Math.hypot(p.x - gate.at.x, p.z - gate.at.z) < 60 || (gate.wide && taxiCars.some((c) => Math.hypot(c.x - gate.at.x, c.z - gate.at.z) < 25))) { /* (1.10.406 결정 65-1: a taxi by the wide gate opens it on every screen, near or far) */ const people = [p]; for (const o of others.values()) people.push(o.c.root.position); gate.step(dt, people, taxiCars); } /* (1.10.377: the gate's leaf; 389: each gate's) */
      if (boatObjs.length) stepBoats(dt, p); /* (1.10.390 탐방선: the boats, their captains, the riders on their seats) */
    }
    farCull(camera.position.x, camera.position.z);
    drops.forEach((d) => { const t = (ambientClock * 0.7 + d.userData.phase) % 1; const a = d.userData.phase * TAU; d.position.set(Math.cos(a) * t * 1.4, dropTop + Math.sin(t * Math.PI) * 0.9 - t * 1.6, Math.sin(a) * t * 1.4); }); stepFountainWater(ambientClock);
    lamps.forEach((l, i) => { l.material.emissiveIntensity = (night ? 1.7 : 0.55) + Math.sin(ambientClock * 1.5 + i) * 0.05; }); lampPools.visible = Boolean(night) && mySpace === 'island'; /* (1.10.423: their pools at night) */ shopGlow.value = night ? 1.7 : 0.55; beaconStep(clock); // (S2: 초승등대 at night)
    if (clock - halloweenCheckedAt > 5) { halloweenCheckedAt = clock; setIsland(halloweenOverride ?? (decorMode === 'halloween' ? true : decorMode === 'auto' ? isHalloween(Date.now() + serverOffset) : false), Date.now() + serverOffset); } // (A5: the administrator's decorations)
    decor.step(clock, camera, Boolean(lessMotion?.matches));
    yard.step(dt, me, animate); // v1.10.41 the mayor
    train.step(trainNow()); // v1.10.47 the three trains, where the server clocks have them
    if (night) { // a candle inside: slow, small changes; still when less motion is asked
      const f = lessMotion?.matches ? 1 : 0.88 + Math.sin(clock * 2.3) * 0.06 + Math.sin(clock * 5.1 + 1.3) * 0.04;
      candle.intensity = 38 * f; for (const m of lanternGlows) m.emissiveIntensity = 1.6 * f;
    }
    placeCamera(false);
  }
  // v1.10.8: the gait follows how fast the character is drawn moving (`speed`): it blends from standing to walking
  // and, faster than a walk (someone catching up), toward a run -- never a sudden switch.
  const LOOK_EULER = new THREE.Euler();
  // v1.10.316 렉 줄이기 2차 ⑥: someone neither in the camera's frame (2.5 m round them, last frame's camera) nor in the
  // sun's shadow square (round me, 3 m over) rests -- no clip, no turn; on waking the rest is played on at once (half a
  // second at most), so their pose is where it would have been. Me never; the 85 m hide stays as it was.
  const restFrustum = new THREE.Frustum(); const restM = new THREE.Matrix4(); const restBall = new THREE.Sphere(new THREE.Vector3(), 2.5); let restFrame = -1; let restReach = 0;
  const restCount = { resting: 0, frame: -1 }; const NPC_FAR = 85;
  function resting(c) {
    if (c === me || !me) return false;
    const f = renderer.info.render.frame;
    if (f !== restFrame) { restFrame = f; restM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); restFrustum.setFromProjectionMatrix(restM); const sc = sun.shadow.camera; restReach = Math.max(sc.right - sc.left, sc.top - sc.bottom) * Math.SQRT1_2 + 3; restCount.frame = f; restCount.resting = 0; }
    c.root.getWorldPosition(restBall.center); restBall.center.y += 1;
    if (!c.player && Math.hypot(restBall.center.x - me.root.position.x, restBall.center.z - me.root.position.z) > NPC_FAR) { restCount.resting += 1; return true; } /* (1.10.352 사용자 186A: an islander or a keeper standing past 85 m -- as the walkers -- not drawn) */
    if (restFrustum.intersectsSphere(restBall)) return false;
    const at = me.root.position; if (Math.hypot(restBall.center.x - at.x, restBall.center.z - at.z) <= restReach) return false;
    restCount.resting += 1; return true;
  }
  // (1.10.352 무게 ② gpu-weak-audit: one resting is not drawn either -- its model hidden (no main or shadow pass, no bone texture
  // sent), not its root: the game's own `root.visible` (the 85 m hide, a post's islander) still means what it meant. Only one we
  // hid is shown again -- a statue's model stays hidden. Indoors the island's are all out of frame and the shadow square: hidden)
  const restHide = (c, on) => { const a = c.assetRoot; if (!a) return; if (on && a.visible) { a.visible = false; c.restHidden = a; } else if (!on && c.restHidden) { if (c.restHidden === a) a.visible = true; c.restHidden = null; } };
  function animate(c, dt, moving, speed = moving ? SPEED : 0) {
    if (resting(c)) { c.restDt = Math.min(0.5, (c.restDt || 0) + dt); restHide(c, true); return; }
    restHide(c, false);
    if (c.restDt) { dt += c.restDt; c.restDt = 0; }
    const yaw = c.root.rotation.y;
    const target = c.targetYaw ?? yaw;
    const turn = angleTo(yaw, target);
    const rate = Math.min(1, dt * 12);
    c.root.rotation.y = yaw + turn * rate;
    if (c.anim) {
      // (F3: an islander's own stoop -- over the frame's pose, the spine 60 % and the chest 40 %. 16 of the 41 motions leave
      // one of them alone (Give, Receive, the fishing ones...), so last frame's is taken off first: a bone the mixer poses
      // again is its pose, one it leaves is back where it was -- never bent further each frame)
      const lean = c.modelLean && c.assetRoot ? (c.leanBones ||= ['Spine', 'Chest'].map((n, k) => { const b = c.assetRoot.getObjectByName(n); return b && { b, on: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -c.modelLean * (k ? 0.4 : 0.6)), applied: false }; }).filter(Boolean)) : null; // (-x: toward the model's front, -Z -- measured)
      if (lean) for (const l of lean) if (l.applied) { l.b.quaternion.multiply(l.off ||= l.on.clone().invert()); l.applied = false; }
      const look = c.assetRoot ? ((c.lookBone?.root === c.assetRoot && c.lookBone) || (c.lookBone = { root: c.assetRoot, b: c.assetRoot.getObjectByName('Head'), q: new THREE.Quaternion(), inv: new THREE.Quaternion(), on: false })) : null; /* (v1.10.287 3절) */
      if (look?.on) { look.b.quaternion.multiply(look.inv); look.on = false; }
      c.anim.update(c === me && poseHeld > performance.now() ? 0 : dt, speed, { reduceIdle: Boolean(lessMotion?.matches) }); // gait and explicit actions keep playing (tests' photos: my pose held)
      if (lean) for (const l of lean) { l.b.quaternion.multiply(l.on); l.applied = true; }
      if (look?.b) { /* (to the one picked in 0.3 s, back to the front slower; the bone's own Y the turn aside (+ to its left), X up and down (+ up) -- measured by the eyes) */
        const w = c.lookWant; const k = 1 - Math.exp(-dt / (w ? EM.LOOK.ease / 3 : EM.LOOK.ease)); const v = (c.headTurn ||= { yaw: 0, pitch: 0 }); /* (not c.look: a player's looks) */
        v.yaw += ((w?.yaw || 0) - v.yaw) * k; v.pitch += ((w?.pitch || 0) - v.pitch) * k;
        if (Math.abs(v.yaw) + Math.abs(v.pitch) > 1e-3) { look.q.setFromEuler(LOOK_EULER.set(v.pitch, v.yaw, 0, 'YXZ')); look.b.quaternion.multiply(look.q); look.inv.copy(look.q).invert(); look.on = true; }
      }
      return;
    }
    c.roll += (THREE.MathUtils.clamp(-turn * 0.25, -0.18, 0.18) - c.roll) * Math.min(1, dt * 10); // lean into a turn
    c.gait = (c.gait || 0) + (Math.min(1.7, Math.max(0, speed) / SPEED) - (c.gait || 0)) * Math.min(1, dt * 7);
    const walk = Math.min(1, c.gait); const run = Math.max(0, Math.min(1, (c.gait - 1.1) / 0.5));
    c.lean += ((0.14 * walk + 0.1 * run) - c.lean) * Math.min(1, dt * 8); // lean forward while walking, more running
    if (speed > 0.2) c.phase += dt * speed * 2.1; else c.phase *= Math.max(0, 1 - dt * 8); // the stride matches the ground
    const swing = Math.sin(c.phase) * (0.65 * walk + 0.25 * run);
    c.legL.rotation.x = swing; c.legR.rotation.x = -swing;
    const ambientClock = lessMotion?.matches ? 0 : clock;
    const idle = lessMotion?.matches ? 0 : (1 - walk) * Math.sin(clock * 2.2 + (c === me ? 0 : 1.7)) * 0.05;
    c.armL.rotation.x = -swing * 0.9 + idle; c.armR.rotation.x = swing * 0.9 - idle;
    c.hop = Math.max(0, c.hop - dt * 2.8);
    const hopT = c.hop > 0 ? Math.sin((1 - c.hop) * Math.PI) : 0;
    c.armL.rotation.z = -hopT * 1.1; c.armR.rotation.z = hopT * 1.1; // a little cheer when interacting
    if (c.waving) { c.armR.rotation.z = 2.5 + Math.sin(clock * 9) * 0.35; c.armR.rotation.x = 0; }
    if (c.carrying) { c.armL.rotation.set(-1.15, 0, -0.35); c.armR.rotation.set(-1.15, 0, 0.35); } // v1.10.32: holding it in front
    // Islanders keep their feet visually planted: their root already follows exact terrain height, so only a tiny
    // pelvis bob remains. Player/remote-player animation keeps the existing livelier bounce.
    const bodyBob = c.groundedWalk ? 0.012 : 0.07;
    c.body.position.y = Math.abs(Math.sin(c.phase)) * bodyBob * walk * (1 + run * 0.6) + hopT * 0.28 - (c.groundedWalk ? FOOT_LIFT : 0);
    c.body.rotation.x = c.lean; c.body.rotation.z = c.roll;
    c.body.scale.y = 1 + (1 - walk) * Math.sin(ambientClock * 2.2) * 0.012;
    // the head turns toward a nearby facility (limited), and nods on interaction
    const wantHead = c.lookAt != null ? THREE.MathUtils.clamp(angleTo(c.root.rotation.y, c.lookAt), -0.7, 0.7) : 0;
    c.headYaw += (wantHead - c.headYaw) * Math.min(1, dt * 6);
    c.head.rotation.y = c.headYaw; c.head.rotation.x = -hopT * 0.25;
    if (c.cape) c.cape.rotation.x = 0.18 + c.lean * 2.2 + Math.sin(ambientClock * 7 + c.phase) * (lessMotion?.matches ? 0.06 * walk : 0.02 + 0.06 * walk);
    if (c.halo) c.halo.position.y = 0.8 + Math.sin(ambientClock * 2.4) * 0.04;
  }

  const resize = () => {
    const w = host.clientWidth || 1; const h = host.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize); observer.observe(host);
  resize(); placeCamera(true);

  function start() { if (running) return; running = true; last = 0; quiet(); placeWas.x = NaN; /* (368: started again -- a place change) */ raf = requestAnimationFrame(frame); }
  function stop() {
    xmasMusic?.stop(); /* (1.10.344 P2-8: the music with the scene) */ forestAir.stop(); /* (374 Codex 봇 #522: the wood's sound with it -- into the game hall or a room it went on, deaf to the sound switch there; the next frame after start() makes it again) */ setPhotoMode(false); if (gather?.waitServer) endGather(false);
    if (questScenes && (questScenes.departurePending || questScenes.departure !== null)) { questScenes.departurePending = false; questScenes.departure = null; questScenes.boat.visible = false; }
    questDepartureHeld = false; running = false; cancelAnimationFrame(raf); keys.clear();
    near = null; nearName = null; onNear?.(null); tigerView.step(0, me.root.position, false); /* (1.10.376: the tigers' warning off with the scene) */
  }
  const disposeWanderers = () => { wanderersGone = true; for (const w of wanderers) disposeCharacter(w.c); wanderers.length = 0; };
  function dispose() {
    tryOnClose(); stop(); observer.disconnect(); forestAir.stop(); /* (1.10.371: its sound off) */ tigerView.dispose();
    document.removeEventListener('visibilitychange', resetFrameSample);
    for(const [key,o] of [...eventObjs]) removeEvent(key,o);
    returning.clear();
    occlusion.dispose(); assets.dispose();
    for (const o of others.values()) disposeCharacter(o.c); others.clear(); disposeWanderers();
    window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);    renderer.domElement.removeEventListener('click', onClick); renderer.domElement.removeEventListener('pointermove', onMove);
    renderer.domElement.removeEventListener('pointerdown', onDown); renderer.domElement.removeEventListener('wheel', onWheel); renderer.domElement.removeEventListener('pointerup', onUp); renderer.domElement.removeEventListener('pointercancel', onUp);
    scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); if (o.isSprite) o.material.dispose(); });
    mats.forEach((m) => m.dispose()); vcMat.dispose(); textures.forEach((t) => t.dispose()); island.dispose(); decor.dispose(); yard.dispose(); train.dispose();
    pilot?.dispose(); /* (v1.10.283 Codex #11: its grass, trees and the bloom's targets -- each new scene added them again) */
    document.removeEventListener('pointerlockchange', onLockChange); document.removeEventListener('click', relock); document.removeEventListener('keyup', relock); /* (v1.10.281's, left behind) */
    renderer.dispose(); renderer.domElement.remove(); minimap.remove();
  }
  // 달마루섬 2단계 자동 검사 (docs/dalmaru-implementation-20261019.md 0. 원칙): what is drawn blocks and what blocks is drawn
  // (「보이는 것 = 막는 것」), nothing floats over or sinks into the ground, and every door, house and landmark can be
  // walked to from the first spot (1 m cells: walkable, clear of every circle by a body's half width, no step over 0.9 m)
  function mapCheck() {
    const T = globalThis.IslandTerrain; scene.updateMatrixWorld(true);
    const live = solids.filter(blocksNow); const box = new THREE.Box3(); const boxes = [];
    scene.traverseVisible((o) => {
      if (!o.isMesh || o.isInstancedMesh || (o.material?.transparent && o.material.depthWrite === false)) return; // (not the nature's batches, the walks' strips)
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); if (box.max.x - box.min.x > 60 || box.max.z - box.min.z > 60) return; boxes.push(box.clone());
    });
    const r1 = (v) => Math.round(v * 10) / 10; /* (묶음 1: drawn = standing 0.15 m over the ground -- a plaza channel's bank is 0.17) */
    const unseen = live.filter((s) => s.r > 0 /* (a hidden board's ring: blocks nothing) */ && !s.nature && !s.batch && !s.hw && !boxes.some((b) => s.x > b.min.x - 0.3 && s.x < b.max.x + 0.3 && s.z > b.min.z - 0.3 && s.z < b.max.z + 0.3 && b.max.y > heightAt(s.x, s.z) + 0.15)).map((s) => [r1(s.x), r1(s.z), s.r]);
    const things = [...buildingRoots.filter((r) => !r.userData.occlusionAt /* (the yard: a group laid out in world coordinates, its own place the origin) */).map((r) => [r.userData.facility || 'house', r]), ...pieces.map((g) => [g.userData.piece, g])].filter(([, r]) => r.visible && r.parent);
    const unblocked = []; const floating = []; const sunk = [];
    for (const [name, root] of things) {
      box.setFromObject(root); if (box.isEmpty()) continue;
      const walked = root.userData.walked;
      if (!walked && !live.some((s) => s.x > box.min.x - s.r && s.x < box.max.x + s.r && s.z > box.min.z - s.r && s.z < box.max.z + s.r)) unblocked.push(name);
      if (walked || root.userData.onDeck || name.includes('stairs')) continue; /* (409: what stands on a float's deck -- the ground under it the sea's bottom) */
      const g = [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z], [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2]].map(([x, z]) => T.meshGroundHeight(x, z));
      const y = root.position.y;
      if (y - Math.min(...g) > 1.2 && y - g[4] > 0.4) floating.push([name, r1(y - Math.min(...g))]);
      if (Math.max(...g) - y > 2.2 && SPOTS[root.userData.facility]?.kind !== 'facade' && !name.includes('niche')) sunk.push([name, r1(Math.max(...g) - y)]);
    }
    // walk the island from the first spot
    const R = Math.ceil(T.ISLAND_RADIUS); const W = R * 2 + 1; const seen = new Uint8Array(W * W); const hAt = new Float32Array(W * W);
    const ok = (x, z) => T.walkable(x, z) && (physics ? physics.clearAt(x, z, heightAt(x, z), 0.3, (o) => o.gate || o.wicket) /* (471: Rapier on -- its shapes judge; a gate the same as below) */ : !solidsNear(x, z).some((o) => !o.gate && !o.wicket && blocksNow(o) && Math.hypot(o.x - x, o.z - z) < o.r + 0.3)); // (the mayor's gate: opened by him, not the map; 1.10.414 a camp wicket's 1.2 m -- walked through by a 0.3 body (test/camp-s1), narrower than this grid)
    const idx = (i, j) => (j + R) * W + (i + R);
    const s0 = [Math.round(T.SPAWN.x), Math.round(T.SPAWN.z)]; const queue = [s0]; seen[idx(...s0)] = 1; hAt[idx(...s0)] = heightAt(...s0);
    for (let q = 0; q < queue.length; q += 1) {
      const [i, j] = queue[q]; const h = hAt[idx(i, j)];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di; const b = j + dj; if (Math.abs(a) > R || Math.abs(b) > R) continue; const k = idx(a, b); if (seen[k]) continue;
        if (!ok(a, b)) { seen[k] = 2; continue; }
        const hb = heightAt(a, b); if (Math.abs(hb - h) > 0.9) continue; // (a cliff, not a step: maybe reached another way)
        seen[k] = 1; hAt[k] = hb; queue.push([a, b]);
      }
    }
    const reached = (x, z, near = 1.5) => { for (let i = Math.floor(x - near); i <= Math.ceil(x + near); i += 1) for (let j = Math.floor(z - near); j <= Math.ceil(z + near); j += 1) if (Math.abs(i) <= R && Math.abs(j) <= R && seen[idx(i, j)] === 1 && Math.hypot(i - x, j - z) <= near) return true; return false; };
    const targets = [...Object.entries(doors).filter(([id, d]) => !id.startsWith('room:') && T.coastDist(d.x, d.z) > -20).map(([id, d]) => [id, d.x, d.z]) /* (v1.10.230: on the land -- the rooms lie far out at sea; the island's radius now reaches the jail's) */, ...COTTAGES.map((c, k) => [`house${k}`, c.x + (c.face[0] - c.x) * 0.45, c.z + (c.face[1] - c.z) * 0.45])];
    if (T.STRUCTURES) {
      const S = T.STRUCTURES; const st = T.STAIRS;
      targets.push(['lighthouse', S.lighthouse.x + 5, S.lighthouse.z - 1], ['pierEnd', T.PIER.x + T.PIER.ux * 8, T.PIER.z + T.PIER.uz * 8], ['dock', T.DOCK.x, T.DOCK.z], ...(T.DOCK2 ? [['dock2', T.DOCK2.x, T.DOCK2.z]] : []), ['isle', T.dalmaru.ISLE.x, T.dalmaru.ISLE.z], ['stairsTop', st.x + st.ux * 34 + st.nx * 1.7, st.z + st.uz * 34 + st.nz * 1.7], ['ridge', st.x + st.ux * 35 - st.nx * 8, st.z + st.uz * 35 - st.nz * 8]);
      for (const [id, st] of Object.entries(globalThis.IslandTrain?.STATIONS || {})) if (st.entry) targets.push([`station:${id}`, ...st.entry]);
      for (const k of ['MUSEUM', 'FARM', 'CONTEST_STATUE']) { const p = T[k]; targets.push([k, p.x + (k === 'MUSEUM' ? -Math.sin(p.yaw) * 6 : 0), p.z + (k === 'MUSEUM' ? -Math.cos(p.yaw) * 6 : k === 'FARM' ? -4 : 0)]); }
    }
    const unreachable = targets.filter(([, x, z]) => !reached(x, z)).map(([name, x, z]) => [name, r1(x), r1(z)]);
    return { solids: live.length, unseen, unblocked, floating, sunk, reachedCells: queue.length, unreachable };
  }
  // For tests and support: where things are, and a way to stand at a facility's door.
  function debug() {
    const p = me.root.position;
    const webgl = { attempt: made.attempt, gpu: made.gpu }; // v1.10.23: which renderer try succeeded
    const screenOf = (id) => {
      const root = facilityRoots.find((r) => r.userData.facility === id);
      if (!root) return null;
      const v = new THREE.Vector3(root.position.x, root.position.y + 1.8, root.position.z).project(camera); // low on the building: a tall tower's middle can be off screen
      const rect = renderer.domElement.getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
    };
    return { perfRun /* (439: the PC harness and a phone the same) */, throwPath, shieldInfo: () => ({ trial: shield.trial, marks: shield.marks?.children.length || 0, abilities: shield.abilities }), shieldNight: (on) => { shield.night = Boolean(on); } /* (481 tests: the trial by day) */, setSpace /* (473: a room by its space, for the walk checks) */, setJail /* (482 walk check: let out) */, whoAt: (x, z, y, r) => physics?.whoAt(x, z, y, r) ?? null /* (473: what Rapier stands there) */, meshesAt: (x, y, z) => { const out = []; const b = new THREE.Box3(); const v = new THREE.Vector3(x, y, z); scene.traverse((o) => { if (!o.isMesh || o.isInstancedMesh) return; b.setFromObject(o); if (b.containsPoint(v)) { const path = []; for (let a = o; a && path.length < 4; a = a.parent) path.push(a.name || a.type); out.push({ path: path.join('<'), size: [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map((n) => +n.toFixed(2)) }); } }); return out; } /* (473: the meshes over a point) */, walkToward: (tx, tz, n = 200, len = 0.12) => { const p = me.root.position; for (let k = 0; k < n; k += 1) { const dx = tx - p.x; const dz = tz - p.z; const d = Math.hypot(dx, dz); if (d < 0.05) break; const st = Math.min(len, d); tryMove(p.x + (dx / d) * st, p.z + (dz / d) * st); } return { x: p.x, z: p.z, y: p.y }; } /* (464: my steps as the keys make them, for the walk checks) */, physics: (mode) => (mode === undefined ? { ...physicsInfo, models: { ...physicsInfo.models }, colliders: physics?.count() ?? 0 } : mode === 'scan' ? (physicsWalk = null, physicsScan(), physicsScan(), { ...physicsInfo }) : mode && typeof mode === 'object' ? (() => { const n = new Map(); for (let x = mode.x0; x <= mode.x1; x += 1) for (let z = mode.z0; z <= mode.z1; z += 1) { if (!globalThis.IslandTerrain.walkable(x, z) || solidsNear(x, z).some((o) => blocksNow(o) && Math.hypot(o.x - x, o.z - z) < o.r + 0.3)) continue; const h = physics?.whoAt(x, z, heightAt(x, z)); if (h) { const k = JSON.stringify([Math.round(h.x * 10) / 10, Math.round(h.z * 10) / 10, h.r, h.shape]); n.set(k, (n.get(k) || 0) + 1); } } return [...n].sort((p, q) => q[1] - p[1]).slice(0, 12); })() /* (471: what Rapier blocks where the circles did not) */ : physicsSet(mode === 'rapier')) /* (464) */, buildPin: (p) => { buildPin = p == null ? null : Math.min(1, Math.max(0, Number(p))); for (const b of builds) poseBuild(b, Date.now() + serverOffset); return builds.map((b) => ({ lot: b.lot, kind: b.plan.kind, p: b.p, body: b.out.body, roof: b.out.roof, trims: b.out.trims.slice(), bodyLoaded: b.bodies.every((r) => Number.isFinite(r.box.max)), cut: b.bodies.map((r) => { let n = 0; let m = 0; r.holder.traverse((o) => { if (o.isMesh) { n += 1; if ([].concat(o.material).every((x) => x.clippingPlanes?.length)) m += 1; } }); return { y0: r.y0, lo: r.box.min, hi: r.box.max, c: r.plane.constant, meshes: n, clipped: m, vis: r.holder.visible }; }) })); } /* (1.10.463) */, forestAir: () => ({ ...forestAir.info(), fogFar: scene.fog.far, fogNear: scene.fog.near, hemi: Math.round(hemi.intensity * 1000) / 1000 }), /* (1.10.371 §3) */ storyDebug: () => ({ hatch: Boolean(beacon.hatch?.visible), door: beacon.hatch?.getObjectByName('door')?.rotation.y ?? null, glows: beacon.glows.length, lamp: beacon.glows[0]?.emissiveIntensity ?? null, halo: beacon.halo?.material.opacity ?? null }), jail: () => ({ inmate: jailInmate, line: wardenLine?.text || null, door: jail ? Math.round(jail.door.rotation.y * 100) / 100 : null, warden: jail ? Math.round(jail.warden.root.rotation.y * 100) / 100 : null /* (361: his local yaw) */ }), homePets: () => (homeRoomV?.pets || []).map((h) => ({ x: h.c.root.position.x, z: h.c.root.position.z, yaw: h.c.root.rotation.y, off: h.c.yawOffset || 0, walking: Boolean(h.to) && !(h.wait > 0), shown: h.c.root.visible })), /* (v1.10.232) */ museum: () => (museum ? { slots: Object.fromEntries([...museum.slots].map(([id, s]) => [id, { shown: Boolean(s.thing), plaque: s.plaque.face?.userData.boardText || '', pop: Boolean(s.pop) }])), flyers: museum.flyers.length, board: museum.boardFace?.userData.boardText || '', room: museum.shownRoom, /* (and v1.10.257 showOff below, outside the museum) */ plaqueOnScreen: (id) => { const s = museum.slots.get(id); const f = s?.plaque.face; if (!f) return null; const v = f.getWorldPosition(new THREE.Vector3()).project(camera); const r = renderer.domElement.getBoundingClientRect(); return Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && v.z < 1 ? { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height } : null; }, /* (257: where a plaque is on the screen -- a test clicks it) */ counts: museumCounts(), walls: museum.fadeWalls.filter((w) => w.room === museum.shownRoom).map((w) => +w.mats[0].opacity.toFixed(2)) } : null), /* (v1.10.231, 254: the room shown, the doorways' counts) */ pieceY: (uid) => homeRoomV?.pieces.get(uid)?.root.position.y ?? null, countdown: () => countdownState(), /* (X2) */ talkAim: () => { const fig = talkView && talkFigure(talkView.id); if (!fig) return null; const q = fig.getWorldPosition(new THREE.Vector3()); const fr = figureFrame(fig); const top = fr.top; const e = new THREE.Vector3(q.x, q.y + fr.eye, q.z).project(camera); const h = new THREE.Vector3(q.x, q.y + top, q.z).project(camera); return { eyeY: +e.y.toFixed(3), topY: +h.y.toFixed(3), x: +e.x.toFixed(3), dist: +Math.hypot(q.x - me.root.position.x, q.z - me.root.position.z).toFixed(2), gap: talkView.fpGap ?? null, top: +top.toFixed(2), fill: talkFill.intensity }; }, /* (V1 총괄 검토: the talk's framing) */ roomLids: () => ({ townhall: room?.lid?.visible ?? null, jail: jail?.lid?.visible ?? null, museum: museum?.lids ? Object.values(museum.lids).some((l) => l.visible) : null }), /* (V2: the rooms' ceilings) */ lid: (h) => { if (h !== undefined) { lidOverride = h; if (homeHere) homeLid(HOME.stageOf(homeHere.floor === 2 ? 'upper' : homeHere.home.stage), homeHere.home.wall); } return homeRoomV?.lid ? { visible: homeRoomV.lid.visible, key: homeRoomV.lid.userData.key } : null; }, /* (V1) */ view: () => ({ mode: fpNow() ? 'first' : 'third', side: viewSide(), pick: { ...viewPick }, eye: +(camera.position.y - me.root.position.y).toFixed(2), fov: camera.fov, body: me.root.visible, yaw: camYaw, pitch: camPitch }), /* (V1) */ /* (207: on a top) */ home: () => (homeHere ? { lot: homeHere.lot.id, floor: homeHere.floor, stage:homeHere.home.stage || 2, room: homeRoomV?.layers.room?.key || null, pieces: homeRoomV ? [...homeRoomV.pieces.keys()] : [], ids: Object.fromEntries(homeHere.home.pieces.map((p) => [p.uid, p.id])), /* (v1.10.226: a colour changed) */ fish: homeRoomV ? [...homeRoomV.pieces.values()].reduce((n, v) => n + v.swim.length, 0) : 0, pets: homeRoomV?.pets.length || 0, seats: SEATS.filter((s) => String(s.id).startsWith('home:')).length } : null), homes: () => Object.fromEntries([...homesShown].map(([k, v]) => [k, v.key])), homeGain: (g) => { homeGain = g ?? null; setHomes(homesLast); }, homeMean: (on) => { homeMean = on ?? null; setHomes(homesLast); }, previewHome, /* (450 photos: a brightness, the mean-matched paint, colours tried) */ storeToday: () => Object.fromEntries(Object.entries(todayHolders).map(([k, at]) => { let filled = 0; at.traverse((o) => { if (o.userData.filled) filled += 1; }); return [k, { look: at.userData.today, filled }]; })), /* (456 e2e: the table's day goods, coloured) */ draws, covered, grab: () => (grab ? { uid: grab.uid, axis: grab.axis, off: +grab.off.toFixed(3), blocked: grab.blocked, clip: me.anim?.held || null } : null), grabCandidate: () => grabCandidate()?.uid || null, mapCheck, cycling, speedNow: () => paceSpeed(), faceYaw: (y) => { me.root.rotation.y = y; me.targetYaw = y; }, bikeWheels: () => (me.bike ? [me.bike.front, me.bike.rear].map((w) => { const q = w.getWorldPosition(new THREE.Vector3()); return +(q.y - BIKE.wheelR - heightAt(q.x, q.z)).toFixed(3); }) : null), bikes: () => bikes, othersBikes: () => Object.fromEntries([...others].map(([id, o]) => [id, o.bike || null])), petshop: () => (petshop ? [...petshop.pets.keys()] : null), petshopTags: () => (petshop ? [...petshop.pets].map(([slot, h]) => ({ slot, kind: h.kind, tag: Boolean(h.tag?.parent), lit: Boolean(h.tag?.visible), shown: h.c.root.visible })) : null), furniture: () => (furniture ? Object.fromEntries(Object.entries(furniture.shown).map(([k, v]) => [k, v.key])) : null), carveStatues: (list, week) => { if (list) { statueKey = '[]'; statueList = []; setStatues(list, week); } return statueChars.map((c) => ({ stone: Boolean(c.stone), x: c.root.position.x, z: c.root.position.z })); }, blocksAt: (x, z) => solidsNear(x, z).filter(blocksNow).some((o) => Math.hypot(o.x - x, o.z - z) < o.r), hwAt: () => { const o = solids.find((s) => s.hw && !solids.some((t) => t !== s && !t.hw && Math.hypot(t.x - s.x, t.z - s.z) < t.r + s.r)); return o ? { x: o.x, z: o.z, decorOn } : null; }, contestPlinth: () => contestPlinth.visible, /* A-7 */ x: p.x, z: p.z, yaw: me.root.rotation.y, near, talkSideAt: (px, pz, tx, tz, k = 1) => { const len = Math.hypot(tx - px, tz - pz) || 1; const ux = (tx - px) / len; const uz = (tz - pz) / len; return talkSide({ x: px, z: pz }, { x: tx, z: tz }, ux, uz, uz, -ux, k); }, /* (v1.10.219) */ pinned: pinLast, talkView:talkView ? { id: talkView.id, shot: talkView.shot, side: talkView.side ?? null, gap: +Math.hypot(talkView.x - me.root.position.x, talkView.z - me.root.position.z).toFixed(2) } : null, running, quality, qualityAuto: !qualityHeld, qualityChanges: tierAt.filter((t) => performance.now() - t < 600000).length, webgl, assets: assets.debug(), environment: { edgeDecor: island.edgeDecor, groundCover: island.groundCover(), water: island.waterMotion?.(), ambient: { bodyScale: me.body.scale.y, arms: [me.armL.rotation.x, me.armR.rotation.x], drops: drops.slice(0, 3).map(d => d.position.toArray()), lamps: lamps.slice(0, 3).map(l => l.material.emissiveIntensity) } }, setAvatar, autoTier: (to) => { setTier(to); onAutoTier?.(to); }, /* (290 6: as the governor steps -- the note) */ holdQuality: (tier) => { qualityHeld = tier !== null; if (tier !== null) { quality = tier; assets.setQuality(tier); island.setQuality(tier); pilot?.setQuality(tier); /* (v1.10.284: the grass's tier too) */ } resetFrameSample(); }, quietQuality: (ms) => { quietUntil = performance.now() + ms; }, setSeasonDay: (d) => { seasonOverride = d; setSeasonDay(d ?? globalThis.IslandTerrain.seasonDay(Date.now() + serverOffset)); }, seasonDay: () => globalThis.IslandTerrain.seasonDay(Date.now() + serverOffset), gait: me.anim?.state ?? null, doors: Object.fromEntries(Object.entries(doors).filter(([id]) => !id.startsWith('room:'))) /* (the 민원실's doors are not on the island) */, screenOf, place: (id) => { const d = doorOf(id); if (d) { tryMove(d.x, d.z); correction = null; trainChangedAt = Date.now(); /* (a correction sent from before the jump is stale -- one from the spawn's crowd pulled a loaded test back to the guide) */ placeCamera(true); } }, look: me.look || {}, title: me.title || null, champion: Boolean(me.champion), hoguking: Boolean(me.hoguking), statues: statueList.map(({ rank, name, king, solo }) => (king ? { king, name } : solo ? { solo, name } : { rank, name })), wardrobe: me.wardrobe || null, transformation: me.transformation || null, nativeRig: me.nativeRig || null, bodyUrl: me.bodyUrl || null, space: mySpace, farm: () => (farm ? { stage: farm.stage, names: farm.names } : null), plants: () => [...plants.values()].map(({ data, key }) => ({ id: data.id, stage: data.stage, key })), islandLook: () => ({ seasonHold, decorMode, winter: winterOn, fountain: fountain.visible }), insects: () => [...insectShown].map(([id, h]) => ({ id, species: h.b.species, x: h.c.root.position.x, z: h.c.root.position.z, flee: Boolean(h.flee), model: Boolean(h.c.mixer) })), insectList: () => insectList.map((b) => b.id), holdInsects: (on) => { insectHeld = on ? (Date.now() + serverOffset) / 1000 : null; }, insectsDrawn: () => [...insectShown].filter(([, h]) => !h.flee).map(([id, h]) => ({ id, species: h.b.species, x: +h.c.root.position.x.toFixed(2), z: +h.c.root.position.z.toFixed(2) })), faceTo: (x, z) => { const p = me.root.position; me.root.rotation.y = me.targetYaw = Math.atan2(x - p.x, z - p.z); },heldTool: () => heldTool, lastSwing: () => lastSwing, /* (v1.10.260 photos, 총괄 #410: the camera near me, my pose held at a swing's hit, a swing tried, a demo bag with an insect in it) */ camNear: (at, look) => { camNear = at ? { at, look } : null; }, poseHold: (ms) => { poseHeld = performance.now() + ms; },
      netTry: (kind) => { const sw = NET_SW[kind]; if (!sw) return; swingUntil = performance.now() + sw.ms; netPoseUntil = swingUntil + 200; me.anim?.release?.(); me.anim?.play(sw.clip); netAct(kind); fxAt(sw.fx, me.root.position.clone(), me.root.rotation.y + Math.PI, sw.ms + 3000, 1.0); setTimeout(() => { poseHeld = performance.now() + 3000; }, sw.hit); },
      netDemo: (species) => { const o = me.holding?.bugnet?.object; const c = insectHolder(species); if (!bagPut(c, o)) { c.dispose(); return false; } c.play('Struggle'); setBag(true); me.anim?.play('netTwist'); netPoseUntil = performance.now() + 4000; setTimeout(() => { poseHeld = performance.now() + 3500; }, 290); setTimeout(() => { c.dispose(); setBag(false); }, 4000); return true; },
      insectDemo: (b) => { const id = `demo-${insectList.length}-${b.species}`; insectList.push({ id, name: b.species, grade: 'common', ...b }); return id; }, /* (v1.10.261 photos: one of a kind at a spot, this screen only) */
      missDemo: () => { const t = netTarget(); netMissed(t); return t?.b.id || null; }, insectSpot: (id) => { const b = insectList.find((x) => x.id === id); return b ? { x: b.x, z: b.z } : null; }, lodFade: (on, slow = 1) => assets.setFade(on, slow), /* (v1.10.290 a check of the cross-fade) */ sayAs: (n, text) => say(n == null ? me : residentChar(n), text), faceLife: (n = null) => { const c = n == null ? me : residentChar(n); if (!c) return null; const head = c.lookBone?.b; let facing = null; let tilt = null; if (head && c.assetRoot) { const box = new THREE.Box3(); const eyesOf = c.npcBase?.eyes?.size ? [...c.npcBase.eyes] : []; if (!eyesOf.length) c.assetRoot.traverse((m) => { if (m.isSkinnedMesh && /^wear\.(eyes_|face_eyes_cheeks)/.test(m.userData.wearId || '')) eyesOf.push(m); }); for (const m of eyesOf) box.expandByObject(m, true); if (!box.isEmpty()) { const e = box.getCenter(new THREE.Vector3()); const h = head.getWorldPosition(new THREE.Vector3()); const a = Math.atan2(e.x - h.x, e.z - h.z) - c.root.rotation.y; facing = Math.atan2(Math.sin(a), Math.cos(a)); tilt = Math.atan2(e.y - h.y, Math.hypot(e.x - h.x, e.z - h.z)); } } return { talking: Boolean(c.talkUntil), flaps: c.talkFlaps || 0, blinks: c.blinks || 0, want: c.lookWant ? { yaw: c.lookWant.yaw, pitch: c.lookWant.pitch } : null, look: c.headTurn ? { ...c.headTurn } : null, facing, tilt, state: c.anim?.state || null }; }, /* (v1.10.287) */ residentShoot: (n) => Boolean(residentChar(n)?.anim?.play('shoot')), /* (447 D2: 빛나's shot -- tests, photos) */ residentFace: (n) => { const c = residentChar(n); if (!c) return null; const vis = (set) => [...(set || [])].some((m) => m.visible); return { person: c.npcPerson || null, visible: Boolean(c.root.visible && c.root.parent && (c.root.parent === scene || c.root.parent.visible !== false)), run: emoting.get(c)?.id || null, clip: c.anim?.clip || null, parts: [...(c.npcParts || new Map())].filter(([, o]) => o.visible).map(([k]) => k), eyesBase: c.npcBase ? vis(c.npcBase.eyes) : null, mouthBase: c.npcBase ? vis(c.npcBase.mouth) : null, marks: marks.filter((m) => m.c === c).map((m) => m.id), said: c.reactSaid || null, bubble: c.bubble?.userData.text || null, blinks: c.blinks || 0, idle: c.idleFelt || null, props: (() => { let on = null; c.assetRoot?.traverse((m) => { if (m.isMesh && [].concat(m.material).some((x) => x?.name === 'held')) on = (on ?? false) || m.visible; }); return on; })(), body: (() => { let on = null; c.assetRoot?.traverse((m) => { if (m.isMesh && [].concat(m.material).some((x) => x?.name === 'equipment') && !/^face_/.test(m.name) && !/^face_/.test(m.parent?.name || '')) on = (on ?? true) && !m.userData.faceHidden; }); return on; })() /* (v1.10.280: its hats, necks, flowers -- never put away by a gesture; its own eyes and mouth (102) are the face's) */, at: { x: c.root.position.x, z: c.root.position.z }, yaw: c.root.rotation.y }; }, idleNow: (n) => { const c = residentChar(n); if (c) c.idleAt = 0; return Boolean(c); }, lastReact: () => lastReact, feel: (id) => feel(id), talkFace: (n, f, ms = 1500) => faceFor(residentChar(n), f, ms), /* (v1.10.264 tests: an islander's face, its pieces and its own) */ feeling: (who = null) => { const c = who ? others.get(who)?.c : me; if (!c) return null; const run = emoting.get(c); const own = []; c.assetRoot?.traverse((o) => { if (o.isSkinnedMesh && o.visible && (o.userData.expression || /^wear\.(eyes_|mouth_|face_eyes)/.test(o.userData.wearId || ''))) own.push(o.userData.expression || o.userData.wearId); }); return { felt: c.felt || null, id: run?.id || null, act: c === me ? myAct.act : null, blocked: c === me ? feelBlocked() : null, clip: c.anim?.clip || null, face: c.faceOn || null, shown: [...new Set(own)], marks: marks.filter((m) => m.c === c).map((m) => m.id), blinks: c.blinks || 0, hands: Object.values(c.holding || {}).map((h) => Boolean(h.object?.visible)) }; }, /* (v1.10.263 tests: a feeling on me or another) */ facePose: (id) => { const e = id && EM.of(id); me.emoteFace = Boolean(e); me.blinkUntil = 0; assets.face(me, e ? { eyes: e.eyes && `wear.eyes_x_${e.eyes}`, mouth: e.mouth && `wear.mouth_x_${e.mouth}` } : null); for (const m of marks) if (m.c === me) m.until = 0; if (e?.mark) emoteMark(me, e.mark, 5000); return Boolean(e); }, /* (photos: a face and its mark held) */ awayState: () => [...others].map(([id, o]) => ({ id, away: Boolean(o.away), pill: (o.c.tag?.userData.rows?.marks || []).includes('자리 비움'), ghost: (() => { let n = 0; let all = 0; o.c.root.traverse((m) => { if (m.isMesh && m.visible) { all += 1; if (m.userData.awayMat && m.material === m.userData.awayMat) n += 1; } }); return all ? +(n / all).toFixed(2) : 0; })() })), /* (380 자리 비움) */ netState: () => ({ aiming: Boolean(netAim?.aiming), pose: netAim?.kind || null, bag: netBag ? { id: netBag.id, ok: netBag.ok, closed: Boolean(netBag.closed) } : null, bagShown: (() => { const u = me.holding?.bugnet?.object?.userData; return u ? { open: u.bagOpen?.visible ?? null, closed: u.bagClosed?.visible ?? null } : null; })(), clip: me.anim?.clip || null, act: myAct.act, log: [...netLog] }), /* (v1.10.260) */ toolTip, counterFacing: () => { buildRoom(); buildStore(); buildFashion(); buildPetshop(); buildFurniture(); buildJail(); /* (each keeper: the angle between where it faces and where its customer stands, and its home yaw's from its body, degrees) */
      return counterKeepers.map(({ id, k, spot }) => { const p = k.root.getWorldPosition(new THREE.Vector3()); const s = spot(); const f = k.root.getWorldDirection(new THREE.Vector3()); const off = k.home.yaw - worldYaw(k.root);
        return { id, angle: Math.round(THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp((f.x * (s.x - p.x) + f.z * (s.z - p.z)) / (Math.hypot(f.x, f.z) * Math.hypot(s.x - p.x, s.z - p.z) || 1), -1, 1)))), home: Math.round(THREE.MathUtils.radToDeg(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))))) }; }); },

    beams: (on) => { for (const x of uplightBeams) x.visible = Boolean(on); }, /* (v1.10.224: the before/after photos) */
    headMarks: () => wanderers.map(({ n, c }) => { const all = c.root.children.filter((o) => o.userData?.mark); return { n, marks: all.length, orphans: all.filter((o) => o !== c.tag && o !== c.questTag).length, tag: c.tag?.userData?.mark || (c.tag ? 'other' : null), quest: c.questTag?.userData?.mark || null, tagY: c.tag ? +c.tag.position.y.toFixed(2) : null, questY: c.questTag ? +c.questTag.position.y.toFixed(2) : null }; }), setMarks: (m) => setResidentMarks(m || {}) /* (386 문제 기록 5e510d4d: tests -- every walker's marks over its head, none without an owner; 심부름 marks as the errands' answer would set them) */, storehouses: () => [...storeHolds].map(([lot, s]) => { const w = [...yardsShown.values()].find((y) => y.lot.id === lot); const p = w?.items.find(YARD.isStore); let model = false; s.h.traverse((o) => { if (o.isMesh && !s.f.children.includes(o) && o.parent !== s.f) model = true; }); return { lot, model: p ? `yard.${YARD.shapeOf(p.id)}.${w.roof}` : null, drawn: model }; }) /* (1.10.386 마당 창고: tests) */, yards: () => ({ lots: [...yardsShown].filter(([, y]) => y.items.length).map(([id, y]) => ({ id, n: y.items.length, level: y.level })), batches: yardCells.length, trophies: yardTrophyRoots.map((r) => { let model = false; let metal = null; let plateDrawn = false; r.traverse((o) => { const m = o.isMesh && [].concat(o.material)[0]; if (m?.name === 'trophy_metal') { model = true; metal = m.color.getHexString(); } if (o.isMesh && o.material?.map?.isCanvasTexture) plateDrawn = true; }); return { ...r.userData.trophy, model, metal, plateDrawn }; }), /* (v1.10.251) */ seats: SEATS.filter((x) => String(x.id).startsWith('yard:')).map((x) => ({ id: x.id, x: x.x, z: x.z })), solids: [...gridTagged.values()].reduce((n, l) => n + new Set(l.map((e) => e.s)).size, 0), ghost: Boolean(yardGhostV), editing: yardHere }), /* (v1.10.225) */ solidAt: (x, z, r = 0.3) => solidsNear(x, z).some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r), /* (v1.10.225: what blocks there, a character's width round it) */
    projects: () => ({ scope: Boolean(scope), beams: uplightBeams.filter((b) => b.visible).length, bridge: Boolean(globalThis.IslandTerrain.bridges.some((b) => b.project === 'bridge')), night: Boolean(night), seats: SEATS.filter((s) => String(s.id).startsWith('pm-')).length, bits: [...projectBits.keys()].sort(), keeper: Boolean(worksKeeper?.root.visible), dropTop, plaques: Object.keys(doors).filter((k) => k.startsWith('plaque:')) }), /* (v1.10.222) */
    whatAt: (nx, ny) => { /* (v1.10.239: what the house's room shows at a screen point -- its layer, the mesh, where in the room) */ const R = homeRoomV; if (!R) return []; raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera); return raycaster.intersectObject(R.group, true).filter((h) => h.object.visible).slice(0, 4).map((h) => { const layer = Object.entries(R.layers).find(([, l]) => { let o = h.object; while (o) { if (o === l.root) return true; o = o.parent; } return false; })?.[0] || (R.lid && (() => { let o = h.object; while (o) { if (o === R.lid) return true; o = o.parent; } return false; })() ? 'lid' : 'other'); const p = R.group.worldToLocal(h.point.clone()); const names = []; for (let o = h.object; o && o !== R.group && names.length < 3; o = o.parent) if (o.name) names.push(o.name); return { layer, names, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), d: +h.distance.toFixed(2) }; }); },
    contestTent: () => (contestTent ? { shown: contestTent.root.visible, keeper: contestTent.keeper.root.visible, resident: contestTent.keeper.resident || null, name: contestTent.name, sign: contestTent.sign?.userData.boardText || null, plate: Boolean(contestTent.plate()), flags: contestTent.flags().length, door: eventDoors['contest:tent'] || null, buskerShown: Boolean(eventObjs.get('ev:quest_npc:busker')?.npc?.root.visible) } : null), /* (v1.10.238) */
    frozenMoved: () => island.frozenMoved?.() || null, /* (1.10.352 무게 ①: the island's frozen objects none moved since) */
    houseLook: (id) => { const r = homesShown.get(id)?.root; const dg = r?.children.find((c) => c.userData.decay); return r ? { decay: dg?.userData.decay || null, decayModel: Boolean(dg?.userData.loaded), dress: r.children.some((c) => c.userData.dress) } : null; }, /* (1.10.348 4b) */
    bugs: () => [...bugSets.values()].map((s) => ({ key: s.key, n: s.bugs.length, dim: s.dim, shown: s.bugs.filter((b) => b.h.visible).length, legs: s.bugs.reduce((k, b) => k + b.nodes.filter((n) => n.leg).length, 0), decals: (s.decals || []).length })), /* (1.10.348 4b 바퀴벌레) */
    fpHeld: () => ({ hand: fpHand.visible, of: !fpTool?.visible ? null : fpToolOf === me.holding?.catch?.object ? 'catch' : fpToolOf === me.holding?.rod?.object ? 'rod' : 'other', caught: Boolean(me.holding?.catch?.object?.parent) }), /* (1104 G: what the first person's hand holds) */
    heldSize: () => { const o = me.holding?.good?.object; if (!o?.parent) return null; const b = new THREE.Box3().setFromObject(o); const s = b.getSize(new THREE.Vector3()); return { size: +Math.max(s.x, s.y, s.z).toFixed(2), top: +(b.max.y - me.root.position.y).toFixed(2) }; }, /* (v1.10.236: a thing held, how big in the world) */ trainBoards: () => train.boards(), /* (문제 기록 1103 8) */ doorway: () => { const dw = doorwayOf(mySpace); const g = dw && doorways.get(dw.key); if (!g) return null; const at = (k) => { const v = new THREE.Vector3(0, 0, k).applyMatrix4(g.matrixWorld); return { x: v.x, z: v.z }; }; return { id: dw.id, armed: doorwayArmed, inside: doorwayIn, shut: Boolean(dw.shut), mouth: at(0.6), room: at(DOORWAY.d + 0.2), yawOut: Math.atan2(at(0).x - at(1).x, at(0).z - at(1).z) }; }, /* (1103 6) */ halfWall: () => homeRoomV?.halfWall ?? null, /* (1103 2) */ showSignboards: (on) => { for (const g of signboards) g.visible = Boolean(on); }, /* (간판 ④ 생김새 점검: the places by their shape alone) */ signboards: () => signboards.filter((g) => g.parent).map((g) => { const p = g.getWorldPosition(new THREE.Vector3()); const f = new THREE.Vector3(0, 0, -1).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())); return { text: g.userData.signboard, x: +p.x.toFixed(2), z: +p.z.toFixed(2), fx: +f.x.toFixed(2), fz: +f.z.toFixed(2), model: Boolean(g.children.some((c) => c.userData?.assetId || c.isGroup && !c.visible)) }; }),swingNow: () => { netSwing(); return performance.now() < swingUntil; }, greeted: () => [...greeted.keys()], setAffinity: (list) => setAffinity(list), greetState: (n) => { const r = wanderers.find((x) => x.n === n); const m = me.root.position; return r ? { level: affinity.get(n)?.level ?? null, talk: r.c.talkYaw ?? null, chat: r.c.chatYaw ?? null, bubble: Boolean(r.c.bubble), held: Boolean(r.w.pose.held), visible: r.c.root.visible, d: +Math.hypot(r.w.x - m.x, r.w.z - m.z).toFixed(2), sinceLast: Math.round(performance.now() - lastGreet), space: mySpace } : null; }, residentBubble: (n) => wanderers.find((x) => x.n === n)?.c.bubble?.userData?.text ?? (wanderers.find((x) => x.n === n)?.c.bubble ? true : null), struck: () => wanderers.filter(({ c }) => c.hitUntil > performance.now()).map(({ n, c }) => ({ n, clip: c.anim?.clip || null, bubble: Boolean(c.bubble) })), wanderersAt: (all = false) => wanderers.filter(({ c }) => all || c.root.visible).map(({ n, w }) => ({ n, x: +w.x.toFixed(2), z: +w.z.toFixed(2), moving: Boolean(w.pose?.moving || w.speed > 0.3) })),petFit: (key = 'me') => { /* (1.10.400 결정 56: a riding pet against its owner, skinned as drawn -- the gap from its lowest point to the owner's top under it, its own name tag's and the owner's tag heights) */ const p = pets.get(key); const owner = key === 'me' ? me : others.get(key)?.c; if (!p || !owner?.root) return null; const v = new THREE.Vector3(); const pts = (root) => { const out = []; root.updateMatrixWorld(true); root.traverseVisible((o) => { if (!o.isMesh || !o.geometry?.attributes?.position) return; const n = o.geometry.attributes.position.count; const step = Math.max(1, Math.floor(n / 4000)); for (let i = 0; i < n; i += step) { (o.isSkinnedMesh ? o.getVertexPosition(i, v) : v.fromBufferAttribute(o.geometry.attributes.position, i)).applyMatrix4(o.matrixWorld); out.push([v.x, v.y, v.z]); } }); return out; }; const pp = pts(p.c.root); if (!pp.length) return null; const low = Math.min(...pp.map((q) => q[1])); const top = Math.max(...pp.map((q) => q[1])); const cx = pp.reduce((s, q) => s + q[0], 0) / pp.length; const cz = pp.reduce((s, q) => s + q[2], 0) / pp.length; const op = pts(owner.assetRoot || owner.root).filter((q) => Math.hypot(q[0] - cx, q[2] - cz) < 0.14 && q[1] < low + 0.5); const ownTop = op.length ? Math.max(...op.map((q) => q[1])) : null; const tagW = owner.tag ? owner.tag.getWorldPosition(new THREE.Vector3()) : null; return { role: p.role, low: +low.toFixed(3), top: +top.toFixed(3), ownTop: ownTop == null ? null : +ownTop.toFixed(3), gap: ownTop == null ? null : +(low - ownTop).toFixed(3), headTop: +(owner.root.position.y + (owner.headTop || 0)).toFixed(3), tagY: tagW ? +tagW.y.toFixed(3) : null, petTagY: p.tag ? +p.tag.getWorldPosition(new THREE.Vector3()).y.toFixed(3) : null, petX: +cx.toFixed(2), petZ: +cz.toFixed(2), cape: p.cape ?? null, capeMeshes: (() => { let n = 0; p.c.root.traverse((o) => { const i = o.morphTargetDictionary?.cape_spread; if (i !== undefined && o.morphTargetInfluences[i] > 0.99) n += 1; }); return n; })() }; }, pets: () => [...pets].map(([key, p]) => ({ key, kind: p.kind, name: p.name, tag: Boolean(p.tag), clip: p.c.now, role: p.role || null, line: Boolean(p.line?.visible) /* (1.10.387 펫 태우기) */, jets: Boolean(p.jets?.visible), speed: +(p.speed || 0).toFixed(1), tilt: +((p.tilt || 0) * 180 / Math.PI).toFixed(1) /* (assets 181) */, loaded: Boolean(p.c.mixer), x: +p.c.root.position.x.toFixed(2), y: +p.c.root.position.y.toFixed(2), z: +p.c.root.position.z.toFixed(2), visible: p.c.root.visible, inScene: Boolean(p.c.root.parent), meshes: (() => { let n = 0; p.c.root.traverse((o) => { if (o.isMesh && o.visible) n += 1; }); return n; })() })), guide: () => ({ arrow: Boolean(guide?.arrow.visible), target: guide?.target || null, door: eventDoors.guide || null }), together: () => ({ birthday: Boolean(together?.corner.visible), names: together?.names || [], mailbox: Boolean(eventDoors.mailbox) }), weather: () => ({ indoors, flakes: Object.values(assets.ambientCounts?.() || {}).reduce((a, b) => a + b, 0), kind: weatherKind, rain: Boolean(weatherFx?.rain.visible), snow: Boolean(weatherFx?.snow.visible), bow: Boolean(document.getElementById('plazaRainbow')?.classList.contains('on')) }), village: (view) => { if (view) setVillage(view); return village ? { mural: village.mural, busk: village.busk, lamps: village.lit, stones: village.stone, books: village.cart.visible } : null; }, pace: (paceRun ? "run" : pace), showStatues: (list, week) => setStatues(list, week), festival: () => (festival?.root.visible ? { on: festival.on, sign: festival.sign?.userData.boardText || null, xmas: xmas?.field.visible ? { gift: xmas.gift || null, rolling: xmas.ball.visible, mine: xmas.mineKey, snowmen: [...xmas.men.values()].map((m) => m.userData.name) } : null, doors: Object.keys(eventDoors).filter((k) => k.startsWith('fest:')), at: Object.fromEntries(Object.entries(eventDoors).filter(([k]) => k.startsWith('fest:')).map(([k, d]) => [k, [+d.x.toFixed(2), +d.z.toFixed(2)]])) } : null), statueSizes: statueChars.map((c) => +c.root.scale.x.toFixed(2)), statueLook: () => ({ colors: statueChars.map((c) => { const a = c.stone?.geometry.attributes.color?.array; const seen = new Set(); if (a) for (let i = 0; i < a.length; i += 3) seen.add(`${Math.round(a[i] * 10)},${Math.round(a[i + 1] * 10)},${Math.round(a[i + 2] * 10)}`); return seen.size; }), plates: statuePlates.map((p) => ({ w: p.userData.w, text: p.userData.plaque, sprite: Boolean(p.isSprite) })), emptySigns: nicheSigns.map((s) => s?.visible ?? null), rods: statueChars.map((c) => Boolean(c.holding?.rod?.object)) }), whale: () => whale(true), sea: { show: (kind) => seaSight(kind), inPicture, active: () => [...seaActive.keys()], shown: () => ({ ...seaShown }), at: () => (seaPool ? Object.fromEntries(Object.entries(seaPool).map(([k, hs]) => [k, hs.filter((h) => h.visible).map((h) => ({ x: +h.position.x.toFixed(1), y: +h.position.y.toFixed(1), z: +h.position.z.toFixed(1) }))])) : {}) }, carry: { mine: me.carryId || null, arms: Boolean(me.carrying), held: Boolean(me.carryStand?.parent || me.holding?.carry), on: me.holding?.carry?.object?.parent?.name || (me.carryStand?.parent ? 'stand' : null), others: [...others.values()].filter((o) => o.c.carryId).length }, gather: gather ? { kind: gather.kind, id: gather.id, t: gather.t, pending:gather.pending } : null, perf: perfNow /* (313 ㅁ) */, yardFarm: () => { drawFarm(); /* (318: not `farm` -- the 농부 quest's field reads that one) */ let crops = 0; let shabby = 0; for (const s of farmShown.values()) crops += s.root.children.length; for (const s of homesShown.values()) s.root.traverse((o) => { if (o.userData.shabbyOf) shabby += 1; }); return { doors: Object.keys(doors).filter((k) => /^(bed|yardweed):|^upkeep:box$/.test(k)).sort(), names: Object.fromEntries(Object.entries(doors).filter(([k]) => /^(bed|yardweed):|^upkeep:box$/.test(k)).map(([k, d]) => [k, d.name])), drawn: crops, shabbyMeshes: shabby, near, nearName, lots: farmLots.length }; } /* (v1.10.318) */, sceneStats: (top = 0) => { let n = 0; let shown = 0; let auto = 0; let meshes = 0; scene.traverse((o) => { n += 1; if (o.visible) shown += 1; if (o.matrixAutoUpdate) auto += 1; if (o.isMesh) meshes += 1; }); const out = { n, shown, auto, meshes, resting: restCount.resting, bulbs: recordTower.mergedBulbs || 0 }; if (top) { const count = (o) => { let k = 0; o.traverse(() => { k += 1; }); return k; }; out.top = scene.children.map((c) => [c.name || c.type, count(c), c.children.length]).sort((a, b) => b[1] - a[1]).slice(0, top); } return out; } /* (v1.10.316 렉 줄이기 2차: what the scene holds -- measured before and after) */, editCam: (z) => { if (z != null) setEditZoom(Number(z)); return { zoom: editZoom, focus: editFocus ? { ...editFocus } : null, dist: camera.position.distanceTo(camLook) }; } /* (v1.10.315; tests set the zoom too) */, weeds: { count: weedById.size, near: weedKey, gathering: gather?.kind === 'weed' ? gather.id : null, at: (id) => { const w = weedById.get(id); return w ? { x: w.x, z: w.z } : null; } }, tag: Boolean(me.tag), wornColors: me.wornColors || null, farSight: () => [...others.entries()].map(([id, o]) => ({ id, tag: Boolean(o.c.tag?.visible && o.c.tag.material.fog === false), bubble: o.c.bubble ? o.c.bubble.visible : null, clear: (o.c.wearMats || []).every((r) => r.material.fog === false) && (o.c.wearMats || []).length > 0 })), resources: () => [...eventObjs].filter(([k,o])=>o.root.userData.fruit).map(([key,o])=>({key,fruit:o.root.userData.fruit.visible,x:o.root.position.x,z:o.root.position.z})), resourceRing:()=>({visible:weedRing.visible,x:weedRing.position.x,z:weedRing.position.z}), questScenes: () => questScenes ? { flower: questScenes.bloom.visible ? 'bloom' : 'empty', frame: questScenes.frame.visible, boat: questScenes.boat.visible, departing: questScenes.departure !== null } : null, quests: () => [...eventObjs].filter(([k]) => k.startsWith('ev:quest_npc:')).map(([k, o]) => ({ id: k.split(':')[2], mark: o.mark ?? null, worn: Boolean(o.npc?.assetRoot) })), fishBiteNow: (sec = 1.5) => { if (fishing && (fishing.phase === 'wait' || fishing.phase === 'cast' || fishing.phase === 'bite')) { fishing.biteAt = fishing.t; fishing.biteEnd = fishing.t + sec; } }, fishing: () => (fishing ? { phase: fishing.phase, rod: Boolean(me.holding?.rod?.object), held: Boolean(me.holding?.catch?.object), line: fishLine.visible, bobber: bobberHolder.visible, at: { x: bobberHolder.position.x, z: bobberHolder.position.z }, clip: me.anim?.clip || null } : null), showTry: (kind, species) => showCatch({ kind, species }), /* (tests: a 자랑 without a catch) */ showKeep: () => { if (showOff) clearTimeout(showOff.limit); }, /* (photos: past its 6 s for a second light) */ showOff: () => (showOff ? { kind: showOff.kind, phase: showOff.phase, big: showOff.big, clip: me.anim?.clip || null, held: Boolean(me.holding?.catch?.object), size: me.holding?.catch?.object ? +heldSize(me.holding.catch.object).toFixed(2) : null, across: Boolean(showOff.placed), /* (259: a fish laid across both hands) */ /* (총괄 #408: seen) */ netLeft: me.holding?.bugnet?.bone === 'Hand.L', fp: fpNow(), cam: { x: +camera.position.x.toFixed(2), y: +camera.position.y.toFixed(2), z: +camera.position.z.toFixed(2) } } : null), /* (v1.10.257) */ canFish: () => globalThis.IslandTerrain.canFish(me.root.position.x, me.root.position.z), photo: () => ({ on: photoMode, hidden: photoHidden.size }), wearLod: () => assets.wearLodCounts?.() || null, talkFrame3: () => { if (!talkView || fpNow()) return null; const fig = talkFigure(talkView.id); if (!fig) return null; const q = fig.getWorldPosition(new THREE.Vector3()); const top = figureFrame(fig).top; const m = me.root.position; const myTop = figureFrame(me.root).top; const ndc = (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return { x: +v.x.toFixed(3), y: +v.y.toFixed(3) }; }; return { head: ndc(q.x, q.y + top, q.z), waist: ndc(q.x, q.y + top * 0.5, q.z), myHead: ndc(m.x, m.y + myTop * 0.85, m.z), myTop: +myTop.toFixed(2), top: +top.toFixed(2) }; } /* (v1.10.213: a talk's picture -- their head and waist, my head) */, seesWalker: (n) => { const w = wanderers.find((o) => o.n === n); if (!w) return null; const root = w.c.root; const q = root.getWorldPosition(new THREE.Vector3()); const top = figureFrame(root).top; const ray = new THREE.Raycaster(); ray.camera = camera; const mine = (o) => { for (let x = o; x; x = x.parent) { if (x === root) return true; if (!x.visible) return true; } return false; }; const seen = (m) => [].concat(m || []).some((x) => x.visible !== false && x.colorWrite !== false && !(x.transparent && x.opacity < 0.3)); for (const y of [top, top * 0.5]) { const to = new THREE.Vector3(q.x, q.y + y, q.z); const v = to.clone().project(camera); if (v.z > 1 || Math.abs(v.x) > 0.7 || Math.abs(v.y) > 0.85) return 'out'; const dir = to.clone().sub(camera.position); const d = dir.length(); ray.set(camera.position, dir.normalize()); ray.far = d - 0.2; const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.isMesh && !h.object.isSprite && seen(h.object.material) && !mine(h.object)); if (hit) return hit.object.name || hit.object.parent?.name || 'mesh'; } return true; } /* (v1.10.213: a walking islander's head and waist in the picture, not behind a tree, a wall or my head -- the photos) */, pointerLock: () => ({ locked: locked(), ok: lockOk(), dot: !fpDot.hidden, sens: mouseSens, want: lockWant, relocks }), lockWant: (on) => { lockWant = Boolean(on); }, /* (v1.10.281: as if my click had taken it -- headless has no real lock) */ bob: () => ({ on: walkBob, amp: +bobAmp.toFixed(3) }), /* (v1.10.218 B4) */ fpTap: (ms) => { fpTapMs = ms || 380; }, /* (v1.10.228: a photo's longer reach) */ fpHand: () => { camera.updateMatrixWorld(); const v = fpHand.visible ? new THREE.Vector3().setFromMatrixPosition(fpFist.matrix).project(camera) : null; return { shown: fpHand.visible, tool: fpHand.visible && Boolean(fpTool?.visible), fist: v && [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(3)], up: +fpUp.toFixed(2), held: fpHeldOf === fpWeed ? 'weed' : fpHeldOf ? 'item' : null, heldAt: fpHeldOf && fpHand.visible ? (() => { fpHand.updateMatrixWorld(true); const h = new THREE.Vector3().setFromMatrixPosition(fpHeld.matrixWorld).project(camera); const box = new THREE.Box3().setFromObject(fpHeld).getSize(new THREE.Vector3()); return [+h.x.toFixed(2), +h.y.toFixed(2), +box.length().toFixed(3)]; })() : null, pulse: fpPulseOn() ? fpPulse.kind : null, skin: `#${fpSkin.color.getHexString()}`, cuff: `#${fpCuff.color.getHexString()}` }; }, /* (B5: the fist on the screen, -1..1) */ snaps: () => snaps.length, /* (v1.10.221 툭!) */ targetRing: () => (targetRing.visible ? { id: near, x: +targetRing.position.x.toFixed(2), z: +targetRing.position.z.toFixed(2) } : null), /* (B6) */ lookBy: (mx, my) => lookMove({ movementX: mx, movementY: my }), /* (v1.10.217: a test moves the mouse as locked -- headless has no lock) */ faceSeen: () => { if (!talkView) return null; const fig = talkFigure(talkView.id); if (!fig) return null; fig.updateMatrixWorld(true); const o = fig.getWorldPosition(new THREE.Vector3()); let face = null; fig.traverse((m) => { if (!face && m.isMesh && /face/i.test([].concat(m.material).map((x) => x.name).join(' '))) face = m; }); if (!face) return { id: talkView.id, face: null }; let fc; if (face.isSkinnedMesh) { face.skeleton.update(); face.computeBoundingBox(); fc = face.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(face.matrixWorld); } else { if (!face.geometry.boundingBox) face.geometry.computeBoundingBox(); fc = face.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(face.matrixWorld); } /* (skinned: the face as drawn, posed by its bones) */ const toFace = new THREE.Vector2(fc.x - o.x, fc.z - o.z); const toCam = new THREE.Vector2(camera.position.x - o.x, camera.position.z - o.z); const m = me.root.position; const toMe = new THREE.Vector2(m.x - o.x, m.z - o.z); return { id: talkView.id, faceToCam: +(toFace.clone().normalize().dot(toCam.clone().normalize())).toFixed(2), faceToMe: +(toFace.clone().normalize().dot(toMe.clone().normalize())).toFixed(2), faceOff: +toFace.length().toFixed(2) }; }, /* (v1.10.218: does the face point at me and the camera in a talk) */ setRoster, roster: () => ({ day: roster?.day || null, posts: Object.fromEntries([...posted].map(([p, c]) => [p, { n: c.postN ?? null, resident: c.resident || null, model: Boolean(c.assetRoot) }])), walkersAway: wanderers.filter((w) => atCounter(w.n)).map((w) => w.n), shownAway: wanderers.filter((w) => atCounter(w.n) && w.c.root.visible).length, desks: room ? room.clerks.filter((c) => c.desk).map((c) => ({ desk: c.desk, shown: c.root.visible, sign: Boolean(c.restSign?.visible) })) : null, quests: [...eventObjs].filter(([k]) => k.startsWith('ev:quest_npc:')).map(([k, o]) => ({ id: k.split(':')[2], post: o.post || null, walker: o.walker ?? null, shown: o.npc.root.visible })), walking: wanderers.filter((w) => walksNow(w.n)).map((w) => w.n).sort((a, b) => a - b), marks: wanderers.filter((w) => w.c.questMark).map((w) => ({ n: w.n, mark: w.c.questMark })), models: wanderers.filter((w) => walksNow(w.n) && w.c.assetRoot).length, station: stationKeeper ? { shown: stationKeeper.root.visible, resident: stationKeeper.resident || null } : null }), /* (v1.10.215 근무표; C2: who walks, the marks over them, the station's keeper) */ residentPosts: () => [...npcs, ...counterKeepers.map((k) => k.k), yard?.mayor].filter((c) => c?.resident).map((c) => { const p = c.root.getWorldPosition(new THREE.Vector3()); const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(c.root.getWorldQuaternion(new THREE.Quaternion())); return { id: c.home?.id || 'mayor', resident: c.resident, n: c.postN ?? null, yaw: +Math.atan2(fw.x, fw.z).toFixed(2), model: Boolean(c.assetRoot), x: +p.x.toFixed(2), z: +p.z.toFixed(2) }; }) /* (v1.10.213: who stands at a post, their model on) */, mallShown: () => [['store', store], ['fashion', fashion], ['furniture', furniture], ['petshop', petshop]].filter(([, r]) => r?.group.visible).map(([space]) => space) /* (v1.10.211: the floors' rooms drawn) */, act: () => ({ ...myAct, tail: Boolean(me.tailTucked), sitting: Boolean(sitting), seatYaw: sitting ? sitting.yaw : null, yaw: +me.root.rotation.y.toFixed(2), clip: me.anim?.clip || null, lift: +(me.root.position.y - heightAt(me.root.position.x, me.root.position.z)).toFixed(2) }), takenSeats: () => Object.fromEntries(takenSeats), seats: SEATS, othersShown: () => [...others].filter(([, o]) => o.c.root.visible).map(([id]) => id), /* (R8: who this screen draws -- the same floor) */ othersActs: () => [...others].map(([id, o]) => ({ id, act: o.act, seat: o.seat, yaw: +o.c.root.rotation.y.toFixed(2), clip: o.c.anim?.clip || null, lift: +(o.c.root.position.y - heightAt(o.c.root.position.x, o.c.root.position.z)).toFixed(2), y: +o.c.root.position.y.toFixed(2), myY: +me.root.position.y.toFixed(2), space: o.space, shown: o.c.root.visible /* (459: the floor they stand on, beside mine) */ })), townhall: () => yard.debug(), sightBlock: () => { const to = me.root.position.clone(); to.y += 1; const d = to.clone().sub(camera.position); const far = d.length(); const rc = new THREE.Raycaster(camera.position.clone(), d.normalize(), 0, far); rc.camera = camera; return rc.intersectObjects(scene.children, true).filter((h) => h.object.visible && !h.object.isSprite).slice(0, 6).map((h) => { let o = h.object; const path = []; while (o && o !== scene) { path.push(o.userData.piece || o.userData.facility || o.name || o.type); o = o.parent; } return { at: +h.distance.toFixed(1), path: path.slice(0, 5).join("<"), faded: Boolean(h.object.material?.transparent) }; }); }, train: () => ({ ...train.debug(), shift: trainShift, platform, lifting: Boolean(liftRide), riding: riding ? { id: riding.id, seat: riding.seat } : null, taxi: { ride: taxiRide ? { ...taxiRide.ride } : null, carYaw: taxiRide?.carYaw ?? null /* (1.10.353: the ride's camera on the car's way -- its first frame done) */, clip: taxiRide ? me.anim?.state || null : null, clips: taxiRide?.clips ?? null, stops: taxiView.stops(), moving: taxiView.moving(), others: [...others.values()].filter((o) => o.taxi).length }, /* (v1.10.271) */ y: +me.root.position.y.toFixed(2), othersRiding: [...others.values()].filter((o) => o.ride).length }), halloween: { decor: () => decor.debug(), launchBats: (at) => decor.launchBats(at), on: () => night, set: (v) => { halloweenOverride = v; halloweenCheckedAt = -Infinity; }, fountain: () => fountain.visible, candle: () => candle.intensity, glows: () => lanternGlows.length, glass: () => assets.debug().glass, background: () => scene.background.getHex() }, tagLayout: me.tag ? { headTop: me.headTop, bottom: me.tag.position.y, top: me.tag.position.y + me.tag.scale.y, rows: me.tag.userData.rows, bubbleBottom: me.bubble ? me.bubble.position.y - me.bubble.scale.y / 2 : null } : null,
      // (tests) by islander n and talking to them at once -- the server still checks I stand by them
      talkResident: (n) => { const o = wanderers.find((w) => w.n === n); if (!o) return false; const at = residentPose(n, Date.now() + serverOffset); const x = at.x + 1.1; const z = at.z; /* (by where the server has them -- a slow screen draws a walker behind) */ me.root.position.set(x, heightAt(x, z), z); correction = null; lastTalk = { id: `resident:${n}`, x: at.x, z: at.z }; /* (1.10.396 검토 resident-396: the server's spot I was put by -- a walker let go from an event is drawn walking back far off) */ onInteract?.(`resident:${n}`); return true; },
      tryOn: () => (tryOnView?.c ? { worn: tryOnView.c.wardrobe || null, model: Boolean(tryOnView.c.assetRoot) } : null), actLocked: actLocked(), emote: (k) => emote(k), standUpNow: () => standUp(), time: () => ({ mode: timeMode, phase }), setTime: (m) => setTimeMode(m), setMotionMode,setWeather: (k) => setWeather(k), xmasSnow: (k) => { if (k !== undefined) { xmasSnowSet = k; whiteCheckedAt = -Infinity; } return { mode: xmasSnow(), white: whiteNow, falling: Boolean(weatherFx?.snow.visible) }; } /* (1.10.329 M1: 'light' | 'white' | 'none' | null by the date) */, treeLight: (s) => { if (s !== undefined) { treeLightSet = s; whiteCheckedAt = -Infinity; } return { state: treeLight?.state || null, glow: treeGlow?.[0]?.emissiveIntensity ?? null, board: Boolean(lightBoard?.root.visible), text: lightBoard?.text || null }; } /* (M5: 'dark' | 'count' | 'lit' | null by the date) */, houseDress: () => { const all = [...houseDress].filter((g) => g.parent); return { houses: all.length, shown: all.filter((g) => g.visible).length, models: all.filter((g) => assets.shownOf(g.userData.dress) === 'model').length, glow: DRESS_GLOW.value }; } /* (1.10.331 M2) */, xmasMusic: () => xmasMusic?.state() || null /* (M4) */, sleigh: () => (sleigh ? { shown: sleigh.root.visible, x: sleigh.root.position.x, y: sleigh.root.position.y, z: sleigh.root.position.z, clip: sleigh.now, model: Boolean(sleigh.mixer) } : null) /* (1.10.333 M6) */, mine: () => mineGame ? { plan: mineGame.plan, taps: mineGame.taps, hits: mineGame.hits, t0: mineGame.t0, pad: Boolean(mineGame.pad), pips: mineGame.pips.textContent /* (1.10.355) */, cracks: mineGame.cracks.map((m) => { const v = m.position.clone().project(camera); const r = renderer.domElement.getBoundingClientRect(); return { x: Math.round(r.left + ((v.x + 1) / 2) * r.width), y: Math.round(r.top + ((1 - v.y) / 2) * r.height), on: v.z < 1 && v.x > -1 && v.x < 1 && v.y > -1 && v.y < 1 }; }) } : null, mineAuto: (hit = true) => { const g = mineGame; if (!g) return false; g.plan.forEach((r, k) => setTimeout(() => { if (mineGame !== g) return; const i = hit ? r.spot : (r.spot + 1) % g.cracks.length; const v = g.cracks[i].position.clone().project(camera); const rect = renderer.domElement.getBoundingClientRect(); renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: rect.left + ((v.x + 1) / 2) * rect.width, clientY: rect.top + ((1 - v.y) / 2) * rect.height, pointerId: 9, pointerType: 'mouse' })); }, Math.max(0, g.t0 + k * QY.ROUND_MS + r.at + r.light / 2 - performance.now()))); return true; }, /* (1.10.342 the crack-light mining) */ den: () => ({ open: denOpen, raid: denRaidV, note: doors['den:note'] || null, crew: (raidCrew || []).filter((c) => c.root.visible).length, sign: Boolean(awaySign?.visible), built: Boolean(den), lamps: den?.lamps.length || 0, tables: den ? den.tables.map((t) => Object.keys(t.nodes).length) : [], dice: den ? ['die_0', 'die_1', 'die_2'].map((n) => { const d = den.tables[0].nodes[n]; return d ? [d.rotation.x, d.rotation.y, d.rotation.z].map((v) => +v.toFixed(2)) : null; }) : null, results: Boolean(DEN.RESULTS) }) /* (1.10.341) */, photoCam: (o) => { photoCam = o && Array.isArray(o.cam) && Array.isArray(o.at) ? { cam: o.cam.map(Number), at: o.at.map(Number), fov: Number(o.fov) || 42 } : null; }, signs: () => { const out = []; scene.traverse((m) => { if (m.userData?.boardText) { const p = new THREE.Vector3(); m.getWorldPosition(p); out.push({ text: String(m.userData.boardText), x: p.x, y: p.y, z: p.z }); } }); return out; } /* (1.10.340) */, flea: () => ({ badge: Boolean(fleaBadge?.visible), door: doors['board:flea'] || null }) /* (1.10.340) */, xmasPlay: () => ({ shown: Boolean(xmas?.play?.root.visible), peak: sledPeak, sled: sledRun ? { ms: performance.now() - sledRun.t0, y: me.root.position.y, pitch: me.root.rotation.x, x: me.root.position.x, z: me.root.position.z } : null, act: myAct.act, balls: snowBalls.length, snowed: Boolean(me.snowed), hits: snowHits, round: { ...snowRound }, others: [...others.entries()].map(([id, o]) => ({ id, sledding: Boolean(o.sledding), sled: Boolean(o.c.sled), y: o.c.root.position.y, pitch: o.c.root.rotation.x, snowed: Boolean(o.c.snowed), hits: o.snowHits || 0, peak: o.sledPeak ?? null, act: o.act })), blocked: xmas?.play?.rings.filter((s) => s.r > 0).length || 0, dressed: xmasDressed, snowWhite: snowMats.size, plazaSnow: Boolean(plazaSnow?.sheet.visible) }) /* (1.10.334) */, placeNow: () => ({ x: me.root.position.x, z: me.root.position.z, words: placeWords() }) /* (1.10.322 U3·U5) */, groundPaint: (on) => island.setGroundPaint?.(on) /* (1.10.323 땅 질감: before/after) */, boats: () => ({ mine: myBoat, place: { ...boatPlace }, state: boatsState, walking: walkOns.has(me), walkedOn: meWalkedOn, /* (435) */ hatOff: Boolean(me.hatHidden), pet: (() => { const p = pets.get('me'); return p ? { x: +p.c.root.position.x.toFixed(2), y: +p.c.root.position.y.toFixed(2), z: +p.c.root.position.z.toFixed(2), aboard: Boolean(p.boat) } : null; })(),shown: boatObjs.map((o) => ({ id: o.id, visible: o.g.visible,x: o.pose ? +o.pose.x.toFixed(2) : null, z: o.pose ? +o.pose.z.toFixed(2) : null, yaw: o.pose ? +o.pose.yaw.toFixed(3) : null })) }), /* (1.10.390 탐방선) */ teleport: (x, z) => { me.root.position.set(x, spaceFloor(x, z), z); /* (3회차 21: in a room, its floor) */ physicsWas = { x, z, aboard: false }; /* (482: the tests' warp -- not a place change that holds the walk) */ correction = null; trainChangedAt = Date.now(); placeCamera(true); bikeCheck(); },
      bubble: me.bubble?.userData.text || null, isle2: () => island.isle2Info?.() ?? null /* (N1 새 섬: in or out) */, render: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }, camYaw, minimap: { turn: minimapTurn, markers: minimapShown }, events: Object.fromEntries(Object.entries(eventDoors).map(([k, d]) => [k, { ...d }])), events: [...eventObjs.keys()], lastReturn, residentReservations:residentStates.map(s=>({...s,hold:s.hold?{...s.hold}:null})), eventResidents:[...eventObjs].filter(([,o])=>o.resident!=null).map(([key,o])=>({key,n:o.resident,x:o.npc.root.position.x,z:o.npc.root.position.z,leaving:Boolean(o.leaving),reused:wanderers.some(w=>w.c===o.npc)})), doorRadiusCheck: (n = 2000) => { /* (1.10.355: the door cells' answer against going over every door -- near me and round each door, the edge of its zone too) */ const pts = []; const m = me.root.position; for (let i = 0; i < n; i += 1) pts.push([m.x + Math.sin(i * 1.7) * 60, m.z + Math.cos(i * 0.83) * 60]); for (const id in doors) { const d = doors[id]; for (const r of [0.5, DOOR_ZONE - 0.01, DOOR_ZONE + 0.01, 4]) for (let a = 0; a < 6; a += 1) pts.push([d.x + Math.cos(a) * r, d.z + Math.sin(a) * r]); } doorGrid(true); let bad = 0; for (const [x, z] of pts) if (playerRadiusAt(x, z) !== playerRadiusAll(x, z)) bad += 1; return { points: pts.length, bad }; }, placeWanderer:(n,x,z)=>{const o=wanderers.find(o=>o.n===n); if(o) Object.assign(o.w,{x,z,route:null,routeTo:null});}, wanderers: wanderers.map(({ n, c, w }) => ({ n, clip: c.anim?.clip || null, rate: c.anim?.rate ?? null /* (1.10.328 assets 123: the loop it plays) */, held:Boolean(w.pose.held), rejoining: Boolean(w.rejoining), x: w.x, y: c.root.position.y, z: w.z, visible: c.root.visible, speed: w.speed, grounded: Math.abs(c.root.position.y - heightAt(w.x, w.z)) < 1e-4, walkable: walkable(w.x, w.z), clear: walkers.clear(w.x, w.z), bx: w.bx, bz: w.bz, baseClear: walkers.clear(w.bx, w.bz) && walkable(w.bx, w.bz), off: Math.hypot(w.x - w.bx, w.z - w.bz), resyncs: walkers.resyncs() })), wandererR: IslandNpcs?.WALKER.R, wandererSep: IslandNpcs?.WALKER.SEP, serverNow: () => Date.now() + serverOffset, markers: [...mapMarkers, ...festMarks, ...tentMarks, ...(pinMark ? [pinMark] : [])].map((m) => ({ ...m })), /* (as the minimap draws them -- the 대회 천막's mark there all day since v1.10.305) */ walkable, heightAt, bridges: island.bridges, pier: island.pier, spawn: SPAWN, overview: (on, at) => { overview = Boolean(on); if (at) overviewAt = at; placeCamera(true); } /* (v1.10.190: `at` [x, y, z] frames the app icon shot) */, setCamYaw: (y) => { camYaw = y; yawGoal = y; placeCamera(true); }, pilotPost: (o) => pilot?.setPost(o), pilotGrassAt: (x, z) => (pilot ? pilot.grassAt(x, z) : null), /* (v1.10.284 G1: how thick the grass is there -- 0 on a walk, by a solid) */ taxiCars: () => taxiCars, taxiStopsShown: () => taxiView.stops(), /* (294 7: each stop's car -- standing, or away) */ taxiRoadSigns: () => taxiView.roadSigns(), taxiParked: () => taxiView.parked(), /* (392 N4-b: the road stops' signs; the cars standing) */ taxiAside: () => wanderers.filter(({ c }) => Math.hypot(c.aside?.x || 0, c.aside?.z || 0) > 1).map(({ n }) => n), hatHidden: () => Boolean(me.hatHidden), taxiTrace: (on) => { if (on === true) taxiTrace = []; else if (on === false) taxiTrace = null; return taxiTrace; }, viewClock: () => ({ view: viewOffset, server: serverOffset }), hairCut: () => { let cut = null; me.assetRoot?.traverse((m) => { if (m.isMesh && m.userData.bareHair) cut = m.geometry === m.userData.hatHair; }); return cut; }, /* (294 C: is my hair the hat's cut one now) */ solidsAt: (x, z, any = false) => (any ? grid.get(`${Math.floor(x / GRID)},${Math.floor(z / GRID)}`) || [] : solidsNear(x, z)).some((o) => (any || blocksNow(o)) && Math.hypot(o.x - x, o.z - z) < o.r), /* (441 C1: `any` -- one there but off now, the book cart put away, counts) */ asideOf: (x, z, car) => asideOf({ x, z }, [car]), taxiPush: (car) => { taxiPush([car]); return { x: me.root.position.x, z: me.root.position.z }; }, /* (v1.10.285) */ pilot:(set = null) => { if (!pilot) return null; if (set) for (const [k, v] of Object.entries(set)) if (pilot.uniforms[k]) pilot.uniforms[k].value = v; return { ...pilot.counts(), visible: pilot.group.visible, tone: pilot.uniforms.uPilotTone.value, exposure: pilot.uniforms.uPilotExposure.value, cuts: pilot.uniforms.uPilotCutN.value, post: pilot.postShown(), tier: quality, models: pilot.group.children.filter((o) => o.isInstancedMesh && o.visible && o.name !== 'pilot_grass').length }; }, /* (v1.10.275 그래픽 시범) */ recordTower: () => { const T = recordTower; let faces = 0; let backs = 0; T.root.traverse((o) => { if (o.isMesh && o.material?.name === 'record_face') { if (o.userData.backOf) backs += 1; else faces += 1; } }); return { bed: towerBed ? { id: towerBed.userData.piece, model: !towerBed.userData.fallback.visible /* (its stand-in hidden: the model in) */ } : null, backs, backBulbs: T.backBulbs || 0, bulbs: T.bulbs.length, flags: T.flags.length, faces, game: T.data?.games?.[T.shown]?.game ?? null, at: { ...TOWER }, ticker: ((k, s) => [Math.round((k.c.width * k.t.repeat.x) / s[0]), Math.round(k.c.height / s[1]), k.t.repeat.x < 1])(T.F.board_ticker, T.tickerScale || [2, 2]) /* (251 ②: the units the strip shows across and down, and a line longer than it) */ }; }, setRecordBoard, /* (v1.10.250) */ setCamPitch: (v) => { camPitch = pitchGoal = clampPitch(v); placeCamera(true); }, camPitch, pitchGoal, pitchMax: PITCH_MAX, skyMax: SKY_MAX, camDist, camWall /* (272 A) */, setCamWall: (on) => { camWallOn = Boolean(on); }, zoom: zoomDist, zoomRange: [ZOOM_MIN, ZOOM_MAX], setCamPitch: (v) => { camPitch = clampPitch(v); pitchGoal = camPitch; placeCamera(true); },
      camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z, clear: camera.position.y - heightAt(camera.position.x, camera.position.z),faded: occlusion.debug().faded, occlusion: occlusion.debug(), inBuilding: buildingSolids.some((s) => Math.hypot(camera.position.x - s.x, camera.position.z - s.z) < s.r), rise: heightAt(camera.position.x, camera.position.z) - me.root.position.y }, radiusAt: playerRadiusAt, others: [...others].map(([id, o]) => ({ id, x: o.c.root.position.x, z: o.c.root.position.z, y: o.c.root.position.y, lifting: Boolean(o.liftRide), /* (the lift ride they are drawn on: its length and the heights it passes -- a slow page's few frames may miss its middle) */ ride: o.liftRide ? { ms: o.liftRide.ms, ys: [0.3, 0.5, 0.7].map((u) => { const q = new THREE.Vector3(); liftPath({ ...o.liftRide, start: Date.now() - u * o.liftRide.ms }, q); return +q.y.toFixed(2); }) } : null,tag: Boolean(o.c.tag), champion: Boolean(o.champion), hoguking: Boolean(o.hoguking), bubble: o.c.bubble?.userData.text || null, look: o.look || {}, shown: o.c.root.visible })) };
  }
  // The island map in a window (안내 지도): drawn into the caller's canvas with where I stand now.
  /* (1.10.370 전체 지도: `onMe` puts its middle on me; my way as an arrow) */
  const drawMap = (canvas, view) => { const p = me.root.position; if (view?.onMe) Object.assign(view, { x: p.x, z: p.z }); return island.drawMap(canvas.getContext('2d'), canvas.width, canvas.height, { x: p.x, z: p.z, yaw: me.root.rotation.y }, view); };
  // v1.10.2: a chat message over someone's head ('me' or another player's id)
  const speak = (id, text) => say(id === 'me' ? me : others.get(id)?.c, text);
  const setStatuesPublic = (list, week) => setStatues(list, week);
  const setEventsPublic = (list) => setEvents(list);
  // v1.10.31: an event's motion when the server took it (pick up, give back, a photo), the weed in hand
  const playMine = (name) => { const played = Boolean(me.anim?.play(name)); lockForClip(played); return played; };
  const holdWeed = () => { const p = me.root.position; assets.hold(me, `weed.${pulledKind}`, 900, { season: globalThis.IslandTerrain.seasonAt?.(p.x, p.z, Date.now()) || 'summer', worldScale: pulledSize }); }; /* (v1.10.310 잡초 편입: the weed's own model in the hand, its season) */
  const holdBasket = () => assets.hold(me, 'prop.event.basket', 1400); // v1.10.32: picking herbs, berries, mushrooms
  const setMapMarkers = (list) => { mapMarkers = Array.isArray(list) ? list.filter((m) => Number.isFinite(m?.x) && Number.isFinite(m?.z)) : []; minimapAt = 0; };
  const setTownhallPass = (on) => yard.setPass(on); const mayorLine = () => yard.line(); // v1.10.41
  const fishingNow = () => (fishing ? fishing.phase : null); // v1.10.42
  // v1.10.44 앉기·이모트 (IDEAS ④): a seat on a plaza bench (the server keeps who sits), a wave or a cheer -- each sent with
  // my pose (act, a count telling a new wave from the last), played on everyone's screen with the same clips
  const SEATS = [...globalThis.IslandTerrain.plazaProps().seats, ...(globalThis.IslandFashion?.SEATS || []), ...(globalThis.IslandJail?.SEATS || [])]; /* (361: the 구치소's benches) */ // (묶음 4: a house's seats join while I am in it; v1.10.211 the 꾸미기 mirrors' two chairs)
  // v1.10.46: SEATS 0.18 ahead of the bench's middle (island-terrain): a cape (0.41 behind the hips at most) clears its back
  // v1.10.45: SitIdle has the hips 0.38 up and the seat of the body 0.26 up; the bench's seat (at its 0.85 size) is 0.54
  // up -- lifted by the difference, I sit on it instead of in it
  const SEAT_LIFT = 0.28;
  const myAct = { act: null, n: 0, seat: null }; let sitting = null; let onSeatTurn = null; const takenSeats = new Map(); // seat -> other player id
  // v1.10.47 관광열차: on board (the server gave me train k's seat), I sit on it wherever the train is -- the arrows do nothing,
  // the camera turns as ever; SPACE at a stop gets off (app: /api/island/train/alight) onto that stop's boarding spot
  const R = globalThis.IslandTrain; let platform = null; let liftRide = null; let trainChangedAt = 0; let trainShift = 0; // tests only: the server moved the trains' clock
  const trainNow = () => Date.now() + serverOffset + trainShift;
  function board(id, seat) {
    if (riding || !R.TRAINS.some((t) => t.id === id) || !R.SEATS[seat]) return false;
    if (sitting) standUp(); if (gather) endGather(false); if (fishing) fishStop?.(); actLock = 0;
    trainChangedAt = Date.now(); platform = null; liftRide = null; riding = { id, seat, at: Date.now(), from: me.root.position.clone() }; keys.clear(); me.anim?.play?.('sitDown'); me.anim?.loop?.('rideLook') || me.anim?.loop?.('sitIdle'); // RideLookAround: seated, looking about
    me.noTuck = true; me.tailTucked = true; me.tuckTail?.(true); stepRide();
    return true;
  }
  function alight(spot) {
    if (!riding) return false; trainChangedAt = Date.now(); riding = null; me.noTuck = false;
    if (!spot) { const m = me.root.position; spot = Object.values(R.STATIONS).map((s) => ({ x: s.entry[0], z: s.entry[1] })).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0]; } // the server lost my ride (a restart): off at the nearest stop
    me.anim?.release?.(); me.tailTucked = false; me.tuckTail?.(false);
    if (spot?.platform) { me.anim?.play?.('standUp'); setPlatform(spot); return true; }
    if (spot && Number.isFinite(spot.x) && Number.isFinite(spot.z)) { me.root.position.set(spot.x, heightAt(spot.x, spot.z), spot.z); correction = null; placeCamera(true); }
    return true;
  }
  const rideTo = new THREE.Vector3(); const taxiSeat = new THREE.Vector3(); const taxiOut = new THREE.Vector3(); const taxiRides = []; const taxiFoot = []; const taxiMine = { key: 'me', ride: null }; const taxiOthers = new Map(); /* (1.10.353 재사용 ③: kept between frames) */
  function stepRide() {
    if (!riding) return;
    const q = R.seatAt(riding.id, riding.seat, trainNow());
    const u = Math.min(1, (Date.now() - riding.at) / 450);
    if (u < 1 && riding.from) me.root.position.lerpVectors(riding.from, rideTo.set(q.x, q.y, q.z), u); else me.root.position.set(q.x, q.y, q.z); /* (1.10.353 ③: one vector kept) */
    me.root.rotation.y = q.yaw; me.targetYaw = q.yaw;
  }
  // v1.10.271 섬 택시: the server's ride (its road and clock) -- I get in, sit by the window the whole way (the keys do nothing,
  // the camera turns as ever), get out at the other stop a half step towards its bench; the cars drawn for everyone's rides
  let taxiRide = null; let onTaxiEnd = null; let taxiCars = []; // (v1.10.285: the cars this frame -- pushing me, the walkers stepping aside)
  const taxiNow = () => viewNow(); /* (294: the eased clock) */ let taxiStops = {}; /* (294 7: the server's { stopId: ride } whose car is out) */
  /* (1.10.403 Codex 391~400 #18: a place taken -- a car standing in it (the one pulled up from behind still behind till its glide starts); before the
     fleet is heard of, every place as before) */
  taxiParked.at = (id, k) => { const cars = taxiStops?.cars; if (!Array.isArray(cars)) return true; const now = taxiNow();
    return cars.some((c) => !c.ride && c.at === id && (k === 0 ? c.place === 0 && !(c.pulledAt && now < c.pulledAt) : c.place === 1 || (c.place === 0 && c.pulledAt && now < c.pulledAt + 2000))); };
  const taxiAhead = () => { const q = taxiView.seatOf(taxiRide.ride, taxiNow() + 1500); return { x: q.x, z: q.z }; }; let taxiTrace = null; /* (294: a ride's frames, measured -- debug taxiTrace) */
  // v1.10.317 택시 서서 기다리기: a ride's road clock (IslandTaxi warp -- the server eases a car to a stop for someone in front and on
  // again) and its wait (blockedAt: the 「빵」 at 2 s), checked number by number; my own ride takes them from each state answer
  function finite(...v) { return v.every(Number.isFinite); }
  function roadClockOf(t) {
    const w = t?.warp; const out = {};
    if (w && finite(w.at, w.tau, w.r0, w.r1, w.ms) && w.ms > 0) out.warp = { at: w.at, tau: w.tau, r0: w.r0, r1: w.r1, ms: w.ms };
    if (Number.isFinite(t?.blockedAt)) out.blockedAt = t.blockedAt;
    const s = t?.side; if (s && finite(s.at, s.from, s.to, s.ms) && s.ms > 0 && Math.abs(s.to) <= 2 && Math.abs(s.from) <= 2) out.side = { at: s.at, from: s.from, to: s.to, ms: s.ms }; /* (1.10.340 133A: aside) */
    const g = t?.ghost; if (g && Number.isFinite(g.at)) out.ghost = { at: g.at, until: Number.isFinite(g.until) ? g.until : null }; /* (see-through going by) */
    if (typeof t?.car === 'string') out.car = t.car; if (Number.isInteger(t?.seat)) out.seat = t.seat; if (typeof t?.to === 'string') out.to = t.to; if (t?.empty) out.empty = true; /* (392: where to; a car going empty) */ /* (1.10.391 N4-a: which car, which seat; where it goes after -- decided as the rider gets out) */
    if (typeof t?.stay === 'boolean') { out.stay = t.stay; out.park = Number.isInteger(t.park) ? t.park : 0; }
    if (t?.curb === 1 || t?.curb === -1) out.curb = t.curb; /* (1.10.410 결정 65-3 A: the side of a road stop its car set off from) */
    return out;
  }
  function setTaxiRide(t) {
    if (!taxiRide || !t || t.from !== taxiRide.ride.from || t.startedAt !== taxiRide.ride.startedAt) return;
    const { warp, blockedAt, side, ghost, car, stay, park } = roadClockOf(t); taxiRide.ride.warp = warp; taxiRide.ride.blockedAt = blockedAt; taxiRide.ride.side = side; taxiRide.ride.ghost = ghost; if (car) taxiRide.ride.car = car; if (stay !== undefined) { taxiRide.ride.stay = stay; taxiRide.ride.park = park; }
  }
  function startTaxi(ride) {
    if (taxiRide || riding || !ride || !(TX.STOPS[ride.from] || TX.ROADSTOPS?.[ride.from]) || !Number.isFinite(ride.startedAt)) return false;
    if (sitting) standUp(); if (gather) endGather(false); if (fishing) fishStop?.(); actLock = 0; if (cycling) { cycling = null; onBike?.(false, null); }
    taxiRide = { ride: { from: ride.from, startedAt: ride.startedAt, ...(ride.runMs ? { runMs: ride.runMs } : {}), ...roadClockOf(ride) }, from: (() => { const o = TX.STOPS[ride.from] ? TX.stopOf(ride.from).out : TX.boardOf(ride.from, ride.curb); return new THREE.Vector3(o.x, heightAt(o.x, o.z), o.z); })(), out: false }; /* (from enter_L, where TaxiEnter's first frame stands) */
    keys.clear(); correction = null; trainChangedAt = Date.now(); /* (436 ca8229cf: a correction sent before getting in is let go -- app.js) */ taxiRide.clips = taxiClipsIn(me, taxiRide.ride); me.noTuck = true; me.tailTucked = true; me.tuckTail?.(true); assets.hat?.(me, true); /* (v1.10.285) */
    return true;
  }
  // (총괄 271 검토 「타고/출발하고/멈추고/내려주는 애니메이션이 자연스럽게 이어지게」, assets 99 motions.json: each clip is from the
  // seat -- the character's root stays on the seat and the Hips carry the way from and to the door; TaxiEnter over the getting
  // in, TaxiSit held, TaxiExit over the getting out, held at its end till I am put at exit_L. With no such clips (the model not
  // in yet): sitting down and standing up, the root eased from the door to the seat and back)
  function taxiClipsIn(c, ride) {
    const elapsed = Math.max(0, (taxiNow() - ride.startedAt) / 1000);
    const ok = elapsed < TX.ENTER / 1000 && Boolean(c.anim?.play?.('taxiEnter', { ms: TX.ENTER, elapsed }));
    if (!ok && elapsed < TX.ENTER / 1000) c.anim?.play?.('sitDown');
    c.anim?.loop?.('taxiSit') || c.anim?.loop?.('sitIdle');
    return ok;
  }
  function taxiClipsOut(c, ride) {
    const elapsed = Math.max(0, (TX.roadNow(ride, taxiNow()) - ride.startedAt - TX.durationOf(ride) + TX.EXIT) / 1000 /* (317: the road's clock) */);
    return Boolean(c.anim?.play?.('taxiExit', { ms: TX.EXIT, hold: true, elapsed })) || (c.anim?.play?.('standUp'), false);
  }
  const taxiOff = (c) => { c.noTuck = false; c.anim?.release?.(); c.anim?.finishOnce?.(); c.tailTucked = false; c.tuckTail?.(false); assets.hat?.(c, false); /* (v1.10.285: out of the car, the hat back) */ };
  function stepTaxi() {
    const rides = taxiRides; rides.length = 0; const onFoot = taxiFoot; onFoot.length = 0; /* (1.10.353 ③: the arrays and each rider's { key, ride } kept) */
    if (taxiRide) { taxiMine.ride = taxiRide.ride; rides.push(taxiMine); } else onFoot.push(me.root.position);
    for (const [id, o] of others) { if (o.taxi) { let r = taxiOthers.get(id); if (!r) taxiOthers.set(id, (r = { key: id, ride: null })); r.ride = o.taxi; rides.push(r); } else onFoot.push(o.c.root.position); } /* (v1.10.285: who a car honks at) */
    if (taxiOthers.size > others.size + 8) for (const id of taxiOthers.keys()) if (!others.has(id)) taxiOthers.delete(id);
    taxiView.setNight(phase === 'night'); taxiView.step(taxiNow(), rides, onFoot, taxiStops); taxiCars = taxiView.cars(); /* (294 7: the server's stops -- their cars out, there and back) */
    if (taxiTrace && taxiRide && taxiTrace.length < 4000) { const q0 = taxiView.seatOf(taxiRide.ride, taxiNow()); const cr = taxiCars.find((c) => c.key === taxiRide.ride.car); taxiTrace.push({ t: performance.now(), x: q0.x, z: q0.z, y: q0.y, yaw: q0.yaw, car: cr ? { x: cr.x, z: cr.z, yaw: cr.yaw, slope: cr.slope } : null, was: { x: me.root.position.x, z: me.root.position.z, corr: Boolean(correction) } /* (436 ca8229cf: the seat against the car drawn the same frame; where the frame before left me) */, phase: q0.phase, off: viewOffset, srv: serverOffset, cells: pilot?.counts?.().made ?? null, fades: assets.debug?.().fade?.started ?? null }); }
    if (!taxiRide && mySpace === 'island') taxiPush(taxiCars);
    if (!taxiRide) return;
    const q = taxiView.seatOf(taxiRide.ride, taxiNow()); const out = TX.arrivalOf(taxiRide.ride);
    if (q.phase === 'done') { // (out at the other stop: exit_L, where TaxiExit's last frame stands)
      taxiRide = null; taxiOff(me);
      me.root.position.set(out.x, heightAt(out.x, out.z), out.z); correction = null; trainChangedAt = Date.now(); /* (436: and one sent from the seat) */ placeCamera(true); onTaxiEnd?.(); return;
    }
    const seat = taxiSeat.set(q.x, q.y, q.z);
    if (q.phase === 'exit' && !taxiRide.out) { taxiRide.out = true; taxiRide.clips = taxiClipsOut(me, taxiRide.ride); }
    if (taxiRide.clips || (q.phase !== 'enter' && q.phase !== 'exit')) me.root.position.copy(seat);
    else if (q.phase === 'enter') me.root.position.lerpVectors(taxiRide.from, seat, Math.min(1, q.k));
    else me.root.position.lerpVectors(seat, taxiOut.set(out.x, heightAt(out.x, out.z), out.z), Math.min(1, q.k));
    /* (1.10.360 사용자 「택시가 방향을 바꿀 때마다 시점이 조금씩 돌아가서 멀미 … 아예 시점을 건드리지 않게, 플레이어가 둔 그대로」: the view is
       only mine -- getting in, on the way and out the game turns it never (1.10.336 turned it with the car, and swung it behind
       the car at the start); it only follows where the car is. carYaw: the car's heading, kept for the tests' look) */
    taxiRide.carYaw = q.yaw;
    me.root.rotation.y = q.yaw; me.targetYaw = q.yaw;
  }
  function setPlatform(result) {
    trainChangedAt = Date.now(); const prev = platform; platform = result.platform || null;
    if (sitting) standUp(); if (gather) endGather(false); if (fishing) fishStop(); actLock = 0;
    const station = platform?.station || prev?.station || result.stop;
    const target = platform ? R.platformSpot(platform.line, platform.station, platform.slot) : { x: result.x, y: heightAt(result.x, result.z), z: result.z };
    liftRide = liftRideOf(station, me.root.position.clone(), target);
    keys.clear(); correction = null; me.anim?.release?.();
  }
  // the lift's way, mine and theirs (v1.10.160 「다른 사람은 순간이동」): to the lift, up or down in it, out to the spot -- a
  // short step (a small height) straight there; returns how far along (1: there)
  function liftPath(r, pos) {
    const u = Math.min(1, (Date.now() - r.start) / r.ms); const target = new THREE.Vector3(r.to.x, r.to.y, r.to.z);
    if (r.ms < 1000) pos.lerpVectors(r.from, target, u);
    else if (u < 0.2) pos.lerpVectors(r.from, new THREE.Vector3(r.lift.x, r.from.y, r.lift.z), u / 0.2);
    else if (u < 0.8) pos.set(r.lift.x, THREE.MathUtils.lerp(r.from.y, r.to.y, (u - 0.2) / 0.6), r.lift.z);
    else pos.lerpVectors(new THREE.Vector3(r.lift.x, r.to.y, r.lift.z), target, (u - 0.8) / 0.2);
    return u;
  }
  const liftRideOf = (station, from, to) => ({ station, from, to, lift: R.liftOf(station), start: Date.now(), ms: Math.abs(from.y - to.y) > 1 ? 1800 : 450 });
  function stepPlatform() {
    if (liftRide) {
      const r = liftRide; const u = liftPath(r, me.root.position);
      train.liftAt?.(r.station, me.root.position.y); if (u === 1) liftRide = null;
    } else if (platform && !riding) {
      const q = R.platformClamp(platform.line, platform.station, me.root.position.x, me.root.position.z); me.root.position.set(q.x, q.y, q.z);
    }
  }
  // A-7: seated at a window, the talk camera on its clerk (as with an islander)
  function counterCamera(doorId) { const s = SEATS.find((x) => x.door === doorId); if (!s) return false; lastTalk = { id: doorId, x: s.x, z: s.z - 3.25 }; return talkCamera('talk'); }
  function sit(seatId) {
    const s = SEATS.find((x) => x.id === seatId); if (!s || gather || fishing) return false;
    if (!startGather({ kind: 'sit', ms: Infinity, anim: 'sitDown', onDone: () => standUp(false) })) return false;
    const yaw = s.anyDir ? snapYaw(me.root.rotation.y) : s.yaw; // v1.10.189: a stool or cushion -- the way I faced
    sitting = { seat: s, yaw, t: 0, from: { x: me.root.position.x, z: me.root.position.z } }; satAt = clock;
    if (fpNow()) { const c = yaw - Math.PI; yawGoal = camYaw + Math.atan2(Math.sin(c - camYaw), Math.cos(c - camYaw)); } // (1103 3: the first, looking the seat's way)
    me.root.position.set(s.x, (s.y ?? heightAt(s.x, s.z)) + SEAT_LIFT, s.z); me.root.rotation.y = yaw; me.targetYaw = yaw;
    me.anim?.loop?.('sitIdle'); me.tailTucked = true; me.tuckTail?.(true); myAct.act = 'sit'; myAct.seat = s.id;
    if (s.anyDir) onSeatTurn?.(true);
    return true;
  }
  const snapYaw = (y) => { const k = ((Math.round(y / (Math.PI / 4)) % 8) + 8) % 8; return (k > 4 ? k - 8 : k) * (Math.PI / 4); }; // (-135°..180°)
  function turnSeat(dir) { // dir 1: to my left (←, ↺), -1: right -- a short turn (the frame's own turning), at once with less motion
    if (!sitting?.seat.anyDir) return false;
    sitting.yaw = snapYaw(sitting.yaw + dir * (Math.PI / 4)); me.targetYaw = sitting.yaw; if (lessMotion.matches) me.root.rotation.y = sitting.yaw;
    return true;
  }
  function standUp(release = true) {
    if (!sitting) return; const s = sitting.seat; const sitting0 = sitting; sitting = null; satAt = clock;
    myAct.act = null; myAct.seat = null; me.tailTucked = false; me.tuckTail?.(false); me.anim?.release?.(); if (s.anyDir) onSeatTurn?.(false);
    const reversed = Boolean(me.anim?.play('sitDown', { reverse: true })); lockForClip(reversed || me.anim?.play('standUp')); // (문제 기록 6: sitting down, backwards)
    // off the seat to where I came from (the side I sat down from; a step forward if that was far) -- A-7: indoors on the
    // room's floor and kept inside it (the island's ground under the 민원실, out at sea, sank me into the floor)
    const back = sitting0?.from && Math.hypot(sitting0.from.x - s.x, sitting0.from.z - s.z) < 2.2 ? sitting0.from : null;
    const step = s.counter ? -1.0 : 1.0; let x = back ? back.x : s.x + Math.sin(sitting0.yaw) * step; let z = back ? back.z : s.z + Math.cos(sitting0.yaw) * step; let y; // (a window's chair: back, away from the desk)
    if (mySpace === 'townhall') { const q = globalThis.IslandTerrain.roomClamp(x, z); x = q.x; z = q.z; y = ROOM.y; }
    else if (mallRoom(mySpace)) { const R = mallRoom(mySpace); const q = R.clamp(x, z); x = q.x; z = q.z; y = R.ROOM.y; } /* (v1.10.211: the four floors) */
    else if (mySpace === 'home') { const q = homeRoom.clamp(x, z); x = q.x; z = q.z; y = HOME.ROOM.y; }
    else if (mySpace === 'jail') { const q = jailRoom.clamp(x, z); x = q.x; z = q.z; y = JAIL.ROOM.y; }
    else if (mySpace === 'exchange') { const q = exchangeRoom.clamp(x, z); x = q.x; z = q.z; y = EX.ROOM.y; }
    else if (mySpace === 'den') { const q = denRoom.clamp(x, z); x = q.x; z = q.z; y = DEN.ROOM.y; }
    else if (mySpace === 'museum') { const q = museumRoom.clamp(x, z); x = q.x; z = q.z; y = MUS.ROOM.y; }
    else y = heightAt(x, z);
    rising = { from: me.root.position.clone(), to: new THREE.Vector3(x, y, z), at: performance.now() + Math.max(0, (me.anim?.onceLeft?.() || 0.6) * 1000 - 350), space: mySpace }; // (glides off as the clip ends)
    if (release && gather?.kind === 'sit') { gather.onDone = () => {}; endGather(false); }
    onInteract?.('seat:stand');
  }
  // v1.10.263 감정 표현 (docs/emotes-20261107.md 1~4절, assets 101): a feeling is its move, a face worn a moment and a mark
  // over the head, at island-emotes' times. Mine from the wheel (`feel`) or the game's own (`emote`: wave, cheer, nod, clap,
  // bow -- the same way, its act as before); the others' from their act, the face and the mark only within 40 m of the
  // camera (farther, the move only). The thing in the hand is put away meanwhile.
  const EM = globalThis.IslandEmotes; const emoting = new Map(); const marks = []; let lastFeel = { id: null, at: 0 }; let lastReact = null;
  const handProps = (c, on) => { for (const k of Object.keys(c.holding || {})) { const o = c.holding[k]?.object; if (o) o.visible = on; } if (c.npcPerson) assets.props(c, on); /* (v1.10.264: an islander's net, jar, can...) */ };
  const markY = (c) => { let y = (c.headTop || 1.85) + EM.MARK_UP; if (c.tag?.visible) y = Math.max(y, c.tag.position.y + c.tag.scale.y + 0.05); if (c.bubble?.visible) y = Math.max(y, c.bubble.position.y + c.bubble.scale.y / 2 + 0.05); return y; }; /* (over the name tag and a chat bubble) */
  // (1.10.353 재사용 ④: a mark's holder -- its model copied in by assets.attach -- given back to a pool by its id at its end, up to
  // POOL_KEEP each, and taken again by the next of that mark; before, a new copy every mark, a dance a new note each round)
  const markPool = new Map(); const POOL_KEEP = 4;
  const poolTake = (pool, key) => pool.get(key)?.pop() || null;
  const poolGive = (pool, key, h) => { h.removeFromParent(); const list = pool.get(key) || []; if (list.length >= POOL_KEEP) { assets.detach(h); return; } list.push(h); pool.set(key, list); };
  function emoteMark(c, id, ms) { let h = poolTake(markPool, id); if (!h) { h = new THREE.Group(); assets.attach(`emote.mark_${id}`, h, new THREE.Group()); } h.scale.setScalar(0.001); h.rotation.set(0, 0, 0); c.root.add(h); marks.push({ h, c, id, at: performance.now(), until: performance.now() + ms }); }
  const markAt = new THREE.Vector3();
  function stepMarks() {
    const now = performance.now(); const calm = lessMotion.matches;
    for (let i = marks.length - 1; i >= 0; i -= 1) {
      const m = marks[i]; const t = now - m.at; const left = m.until - now;
      if (left <= 0 || !m.c.root.parent) { poolGive(markPool, m.id, m.h); marks.splice(i, 1); continue; }
      const pop = calm || t >= 150 ? 1 : 1.15 * Math.sin((t / 150) * Math.PI / 2); /* (0.15 s up, a little over) */
      m.h.scale.setScalar(Math.max(0.001, EM.MARK_SCALE * pop * Math.min(1, left / 300))); /* (0.3 s away) */
      m.h.position.y = markY(m.c); m.h.rotation.z = calm ? 0 : Math.sin(t / 220) * 0.12;
      m.h.getWorldPosition(markAt); m.h.rotation.y = Math.atan2(camera.position.x - markAt.x, camera.position.z - markAt.z) + Math.PI - m.c.root.rotation.y; /* (its front -Z to the camera) */
    }
  }
  // a feeling on a character: `near` with its face and mark; `done` when it ran its course (else cut: walking, Esc, another)
  function emoteRun(c, id, { near = true, mark = undefined, ms = null } = {}) { /* (v1.10.264: an islander's reaction -- its own mark, a dance 4 s) */
    const e = EM.of(id); if (!e) return null; emoteEnd(c, false);
    if (c.felt?.clip && c.anim?.clip === c.felt.clip && c.anim.onceLeft?.() > 0) c.anim.finishOnce?.(); /* (흔들림 3차 emotes:8: the last feeling's one-off still playing -- its run over by the clock, its clip by frames: cut for this one, not waited on) */
    const clip = e.clip === 'shy' && c.shyFront ? 'shyFront' : e.clip;
    const played = e.loop ? c.anim?.loop?.(clip) : c.anim?.play(clip);
    const run = { id, e, c, played, timers: [], every: 0 }; const later = (sec, f) => run.timers.push(setTimeout(f, sec * 1000));
    const felt = c.felt = { id, clip: c.anim?.clip || null, face: null, marks: [] }; /* (v1.10.288: what it showed, kept after it -- a slow screen's test reads it) */
    if (near) {
      if (e.eyes || e.mouth) { later(e.at, () => { c.emoteFace = true; c.blinkUntil = 0; const f = { eyes: e.eyes && `wear.eyes_x_${e.eyes}`, mouth: e.mouth && `wear.mouth_x_${e.mouth}` }; felt.face = [f.eyes, f.mouth].filter(Boolean); assets.face(c, f); }); if (!e.loop) later(e.back, () => { c.emoteFace = false; assets.face(c, null); }); }
      const mk = mark !== undefined ? mark : e.mark; const markOnce = () => { if (mk) later(e.markAt || 0.3, () => { felt.marks.push(mk); emoteMark(c, mk, (e.markFor || 1) * 1000); }); if (e.then && mark === undefined) later(e.then.at, () => emoteMark(c, e.then.mark, e.then.for * 1000)); };
      markOnce(); if (e.loop) run.every = setInterval(markOnce, e.dur * 1000); /* (the dance: a note each round) */
    }
    handProps(c, false); emoting.set(c, run);
    later(ms ? ms / 1000 : e.loop ? EM.DANCE_MS / 1000 : e.dur, () => emoteEnd(c, true)); /* (a dance 30 s at most) */
    return run;
  }
  function emoteEnd(c, done) {
    const run = emoting.get(c); if (!run) return; emoting.delete(c);
    for (const t of run.timers) clearTimeout(t); clearInterval(run.every);
    if (c.emoteFace) { c.emoteFace = false; assets.face(c, null); }
    if (!done) { const now = performance.now(); for (const m of marks) if (m.c === c) m.until = Math.min(m.until, now); } /* (Codex 261-270 #11: cut short -- its mark goes too, not over the next one) */
    handProps(c, true);
    if (run.e.loop) c.anim?.release?.(); else if (!done) c.anim?.finishOnce?.();
    if (c === me && run.n === myAct.n && myAct.act === run.act) myAct.act = null;
  }
  // mine: not while fishing, gathering, carrying, holding a piece, cycling, seated, aiming the net, on a ride or with a window
  // open; once a second the same one; it holds me 0.3 s, then walking cuts it
  const feelBlocked = () => Boolean(gather || fishing || me.carrying || grab || cycling || sitting || netAim || netBag || riding || liftRide || showOff || photoMode || isBlocked());
  function feel(id) {
    if (!EM.BY[id]) return false; if (feelBlocked()) return 'blocked';
    const now = performance.now(); if (lastFeel.id === id && now - lastFeel.at < EM.SAME_MS) return false; lastFeel = { id, at: now };
    const run = emoteRun(me, id); if (!run) return false; if (!run.played) me.hop = 1;
    actLock = now + 300; run.act = myAct.act = `emote:${id}`; run.n = ++myAct.n; lastReact = npcReact(id); return true; /* (v1.10.264: an islander in front answers) */
  }
  function emote(kind) { if (gather || fishing || me.carrying || actLocked() || !['wave', 'cheer', 'nod', 'clap', 'bow'].includes(kind)) return false; const run = emoteRun(me, kind); if (!run?.played) me.hop = 1; lockForClip(run?.played); run.act = myAct.act = kind; const n = run.n = ++myAct.n; setTimeout(() => { if (myAct.n === n && myAct.act === kind) myAct.act = null; }, kind === 'clap' ? 1800 : 1500); return true; } /* (v1.10.263: with its face and mark) */
  // the others': a new act starts its feeling; a dance ends when their act does
  function remoteEmote(o, p) {
    const id = p.act?.startsWith('emote:') ? p.act.slice(6) : ['wave', 'cheer', 'nod', 'clap', 'bow'].includes(p.act) ? p.act : null;
    const run = emoting.get(o.c); if (run && p.act !== o.act && (run.e.loop || String(o.act || '').startsWith('emote:')) && (run.e.loop || p.act || p.moving)) emoteEnd(o.c, !run.e.loop && !p.moving); /* (Codex 261-270 #9: a feeling's act ends with it -- cut by walking off or another act, its face and the things in hand back at once; a one-off ended in place is ended by its own timer (검토 2026-11-11, notes docs/emotes-spec-31-20261111.md: a screen held 1~2 s got the end before the face's and the mark's timers and cleared them -- emotes.spec:31)) */
    if (id && EM.of(id) && (p.actN !== o.actN || p.act !== o.act)) emoteRun(o.c, id, { near: o.c.root.position.distanceTo(camera.position) < EM.NEAR });
  }
  // everyday blinks (4절): every 3~6 s, 0.12 s, within 15 m of the camera -- not in an expression, not my own in the first
  // person. v1.10.287 (notes docs/face-life-20261108.md 1절): sleepy eyes too (half open -> shut a moment); not while the mouth talks
  // (1.10.353 재사용 ③: me, the others and the shown islanders in one array kept and filled once a frame -- before, blink and talk each
  // made four arrays and a Set a frame)
  const frameChars = []; const residentSeen = new Set();
  function charsNow() {
    frameChars.length = 0; residentSeen.clear(); frameChars.push(me); for (const o of others.values()) frameChars.push(o.c);
    const add = (c) => { if (c?.npcPerson && c.root.visible && c.root.parent && !residentSeen.has(c)) { residentSeen.add(c); frameChars.push(c); } };
    for (const c of posted.values()) add(c); for (const w of wanderers) add(w.c); return frameChars;
  }
  function stepBlink() {
    const chars = charsNow(); stepTalk(chars); stepLook(chars);
    const now = performance.now();
    for (const c of chars) { /* (v1.10.264: the islanders too) */
      if (!c?.wearRec) continue;
      if (c.blinkUntil) { if (now >= c.blinkUntil) { c.blinkUntil = 0; if (!c.emoteFace) assets.face(c, null); } continue; }
      if (!c.blinkAt) c.blinkAt = now + 3000 + Math.random() * 3000;
      if (now < c.blinkAt) continue; c.blinkAt = now + (EM.BLINK.every[0] + Math.random() * (EM.BLINK.every[1] - EM.BLINK.every[0])) * 1000;
      if (c.emoteFace || c.faceOn || c.talkUntil || (c === me && fpNow()) || c.root.position.distanceTo(camera.position) > EM.BLINK.near) continue;
      assets.face(c, { eyes: 'wear.eyes_x_blink' }); c.blinkUntil = now + EM.BLINK.hold * 1000; c.blinks = (c.blinks || 0) + 1;
    }
  }
  // v1.10.287 말할 때 입 (2절): a line said -- in a bubble, or an islander's in the talk window -- its mouth to 「o」 and back every
  // 0.12~0.18 s for its length (EM.talkMs), over whatever face it has (a talk face: c.faceBase); not in a feeling, not my own in the
  // first person, within 15 m of the camera
  function startTalk(c, text) { if (!c || (!c.wearRec && !c.npcPerson)) return; const now = performance.now(); c.talkUntil = now + EM.talkMs(text); c.talkNext ||= now; }
  function stepTalk(chars) {
    const now = performance.now();
    for (const c of chars) {
      if (!c?.talkUntil) continue;
      const base = c.faceBase || null; const stop = now >= c.talkUntil || emoting.has(c) || (c === me && fpNow()) || c.root.position.distanceTo(camera.position) > EM.BLINK.near;
      if (stop) { c.talkUntil = 0; c.talkNext = 0; if (c.talkO) { c.talkO = false; assets.face(c, base); } continue; }
      if (now < c.talkNext) continue;
      c.talkO = !c.talkO; c.talkNext = now + (EM.TALK.flip[0] + Math.random() * (EM.TALK.flip[1] - EM.TALK.flip[0])) * 1000; c.blinkUntil = 0; c.talkFlaps = (c.talkFlaps || 0) + (c.talkO ? 1 : 0);
      assets.face(c, c.talkO ? { ...(base || {}), mouth: 'wear.mouth_x_o' } : base);
    }
  }
  // (3절) the head to the nearest one within 4 m (the one I talk with, alone) -- picked every 0.25 s for me, the others and the
  // islanders within 15 m of the camera, turned in animate(); not in a feeling or any pose but standing and walking (sitting,
  // fishing, a bike, a taxi, a photo's...), not my own in the first person or the photo mode; the body's own turn (a talk) first
  const GAIT = new Set(['idle', 'walk', 'slow', 'run']); let lookAt = 0;
  // (1.10.353 재사용 ③: the eye points kept per character -- c.eyesAt -- and the arrays and vectors kept between turns)
  const lookW = new THREE.Vector3(); const lookQ = new THREE.Quaternion(); const lookE = new THREE.Euler(); const lookChars = []; const lookPeople = []; const lookOthers = []; const lookSelf = { c: null, x: 0, y: 0, z: 0, yaw: 0 };
  function stepLook(all) {
    const now = performance.now(); if (now < lookAt) return; lookAt = now + EM.LOOK.every * 1000;
    lookChars.length = 0; for (const c of all) if (c?.assetRoot && c.root.visible !== false) lookChars.push(c); const chars = lookChars;
    /* (Codex 281~290 #6: in the world's coordinates -- a counter's clerk stands in its room's group, turned) */
    const eyes = (c) => { c.root.getWorldPosition(lookW); const e = (c.eyesAt ||= { c, x: 0, y: 0, z: 0 }); e.x = lookW.x; e.y = lookW.y + 1.5; e.z = lookW.z; return e; };
    lookPeople.length = 0; for (const c of chars) lookPeople.push(eyes(c));
    const yawOf = (c) => (c.root.parent === scene ? c.root.rotation.y : lookE.setFromQuaternion(c.root.getWorldQuaternion(lookQ), 'YXZ').y);
    const tf = talkView ? talkFigure(talkView.id) : null; const them = tf ? chars.find((c) => c.root === tf) : null;
    for (const c of chars) {
      const free = c.anim && GAIT.has(c.anim.state) && !emoting.has(c) && !(c === me && (fpNow() || photoMode || sitting || fishing)) && c.root.getWorldPosition(lookW).distanceTo(camera.position) <= EM.LOOK.cam;
      if (!free) { c.lookWant = null; continue; }
      const partner = them && (c === me ? them : c === them ? me : null); const e = eyes(c); lookSelf.c = c; lookSelf.x = e.x; lookSelf.y = e.y; lookSelf.z = e.z; lookSelf.yaw = yawOf(c);
      lookOthers.length = 0; for (const p of lookPeople) if (p.c !== c) lookOthers.push(p);
      c.lookWant = EM.lookPick(lookSelf, lookOthers, partner ? { ...eyes(partner) } : null);
    }
  }
  // v1.10.264 주민 표정 (docs/emotes-20261107.md 5~6절, assets 102): the islanders in their own models -- at a counter
  // (posted) or walking (wanderers), shown; their number in the cast (n) and whether they are taken up with something
  const residentChars = () => [...new Set([...posted.values(), ...wanderers.map((w) => w.c)])].filter((c) => c?.npcPerson && c.root.visible && c.root.parent);
  const castNOf = (c) => c.postN ?? wanderers.find((w) => w.c === c)?.n ?? null;
  const residentChar = (n) => (atCounter(n) && [...posted.values()].find((c) => c.postN === n)) || wanderers.find((w) => w.n === n)?.c || null;
  function npcBusy(c) {
    const w = wanderers.find((x) => x.c === c)?.w; const t = talkView && talkFigure(talkView.id) === c.root;
    return Boolean(t || c.talkYaw != null || c.chatYaw != null || c.hitUntil > performance.now() || emoting.has(c) || w?.pose.held); /* (talking, chatting, an island event's hold; walking by is fine) */
  }
  // an islander's face a moment (what it says: talkFace), then its own again
  function faceFor(c, f, ms) {
    if (!c || !f || emoting.has(c)) return false;
    c.emoteFace = true; c.blinkUntil = 0; c.faceBase = { eyes: f.eyes && `wear.eyes_x_${f.eyes}`, mouth: f.mouth && `wear.mouth_x_${f.mouth}` }; assets.face(c, c.faceBase); /* (v1.10.287: the talking mouth goes over it) */
    clearTimeout(c.faceForT); c.faceForT = setTimeout(() => { c.faceBase = null; if (emoting.has(c)) return; c.emoteFace = false; assets.face(c, null); }, ms); return true;
  }
  // 6절: my feeling seen by the nearest islander within 4 m in front of me (±60°), not taken up with something: it turns to me,
  // then answers (reactOf) with a line over its head; the same islander again within 20 s only turns its head
  function npcReact(id) {
    const m = me.root.position; const fx = Math.sin(me.root.rotation.y); const fz = Math.cos(me.root.rotation.y); let best = null; let bd = Infinity;
    for (const c of residentChars()) { const p = c.root.position; const dx = p.x - m.x; const dz = p.z - m.z; const d = Math.hypot(dx, dz); if (d > EM.REACT_R || d < 0.01 || (dx * fx + dz * fz) / d < 0.5) continue; if (d < bd) { bd = d; best = c; } }
    if (!best || npcBusy(best)) return null;
    const now = performance.now(); const c = best; c.reactYaw = Math.atan2(m.x - c.root.position.x, m.z - c.root.position.z); c.reactUntil = now + 4500;
    if (now - (c.reactedAt ?? -Infinity) < EM.REACT_MS) { c.reactUntil = now + 1500; return { head: true }; }
    c.reactedAt = now; const n = castNOf(c);
    const r = EM.reactOf(id, { night: Boolean(night), rain: weatherKind === 'rain', level: affinity.get(n)?.level ?? 0 }); if (!r) return null;
    c.reacting = setTimeout(() => {
      if (!c.root.parent || npcBusy(c)) return; /* (Codex 261-270 #10: talked to in the meantime -- the talk wins) */ emoteRun(c, r.move, { mark: r.mark ?? undefined, ms: r.ms || null });
      const C = globalThis.IslandCast; const line = r.lines[Math.floor(Math.random() * r.lines.length)]; say(c, n != null && C?.withTail ? C.withTail(line, n) : line); c.reactSaid = line;
      if (r.then) setTimeout(() => { if (c.root.parent && !emoting.has(c)) emoteRun(c, r.then); }, 1000);
    }, 400);
    return { move: r.move, n };
  }
  // 5절 혼자 있을 때: a walking islander standing a while, now and then (each its own 2~4 minutes), within 30 m of the camera --
  // a yawn at night, a shrug in the rain, else a laugh or a wave to another islander nearby
  function idleFeel(c, w, now) {
    if (!c.npcPerson || w.pose.moving || w.pose.held || w.speed > 0.2 || c.talkYaw != null || c.chatYaw != null || c.bubble || emoting.has(c) || c.reactUntil > now) return;
    const gap = () => EM.IDLE_MS[0] + Math.random() * (EM.IDLE_MS[1] - EM.IDLE_MS[0]); c.idleAt ??= now + gap(); if (now < c.idleAt) return; c.idleAt = now + gap();
    if (c.root.position.distanceTo(camera.position) > EM.IDLE_NEAR) return;
    /* (447 D2 문제 기록 16615fe1, assets 184: 빛나 the photographer -- by day now and then the camera taken up from her chest, a shot, and down; no
       emote's props put away for it) */
    if (!night && weatherKind !== 'rain' && w.n === 12 && Math.random() < 0.5 && c.anim?.play('shoot')) { c.idleFelt = 'shoot'; return; }
    let id = night ? 'yawn' : weatherKind === 'rain' ? 'shrug' : Math.random() < 0.5 ? 'laugh' : 'wave';
    if (id === 'wave') { const o = wanderers.find((x) => x.c !== c && x.c.root.visible && Math.hypot(x.w.x - w.x, x.w.z - w.z) < 6); if (o) { c.reactYaw = Math.atan2(o.w.x - w.x, o.w.z - w.z); c.reactUntil = now + 2500; } else id = 'laugh'; }
    emoteRun(c, id); c.idleFelt = id;
  }
  // v1.10.43 기념사진 모드 (IDEAS ③): I stay put (the camera turns, up to the sky), every name tag and bubble hidden; the
  // shot is the canvas alone (no page UI), drawn and read in the same task, saved as a PNG on the PC (nothing uploaded)
  const photoHidden = new Set(); /* (photoMode itself above seeStep, which reads it from the first frame) */
  function setPhotoMode(on) {
    if (on === photoMode) return true;
    // v1.10.81 즉시 촬영: the photo mode is its own state now (it took the gathering lock before) -- it can open in the
    // middle of a pull, a cast or a seat and leaves them running; it only holds me still and takes no SPACE
    if (on) { photoMode = true; return true; }
    photoMode = false; for (const o of photoHidden) o.visible = true; photoHidden.clear();
    onPhotoEnd?.();
    return true;
  }
  let onPhotoEnd = null;
  const hideForPhoto = () => scene.traverse((o) => { if (o.isSprite && o.visible) { o.visible = false; photoHidden.add(o); } });
  const actionBusy = () => Boolean(gather || fishing || sitting || riding || liftRide); // v1.10.81: 포즈 촬영 waits for these
  const photoPose = (on = true) => { if (!on) return me.anim?.release?.(); me.targetYaw = Math.atan2(camera.position.x - me.root.position.x, camera.position.z - me.root.position.z); return me.anim?.loop?.('photo'); }; // turned to the camera, held through the countdown and the shot
  function snapshot() { // (관리자 「문제 기록」)
    renderer.render(scene, camera); const src = renderer.domElement; const w = 480; const h = Math.round((w * src.height) / Math.max(1, src.width));
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(src, 0, 0, w, h);
    for (const q of [0.7, 0.5, 0.35, 0.2]) { const url = c.toDataURL('image/jpeg', q); if (url.length <= 60000) return Promise.resolve(url); }
    return Promise.resolve(null);
  }
  function capture() { if (!photoMode) return Promise.resolve(null); hideForPhoto(); renderer.render(scene, camera); return new Promise((resolve) => renderer.domElement.toBlob(resolve, 'image/png')); }
  // v1.10.91 주민 심부름: a yellow star over an islander with an ask for me, a check over one I bring news or a thing to
  let residentMarks = {};
  function setResidentMarks(marks = {}) {
    residentMarks = { ...marks };
    for (const { n, c } of wanderers) {
      const want = marks[n] || null;
      if (c.tag && !c.tag.userData.errand) continue; // (an event's own mark on a held islander comes first)
      if ((c.errandMark || null) === want && (!want || c.tag)) continue;
      if (c.tag?.userData.errand) { disposeTag(c.tag); c.tag = null; }
      c.errandMark = want;
      if (want) { c.tag = want === 'ready' ? makeCheckMark() : makeStarMark(); c.tag.userData.errand = true; c.root.add(c.tag); fitTag(c); }
      fitQuestTag(c); /* (386) */
    }
  }
  return { setTreeOrnaments /* (483) */, readiness /* (368 로딩 안정화) */, seeThrough: () => ({ on: +SEE.on.value.toFixed(2), want: seeWant, radius: Math.round(SEE.radius.value), depth: +SEE.depth.value.toFixed(1), blocked: seeBlocked(me.root.position), cliff: +SEE.cliff.value.toFixed(2), cliffBlocked: cliffBlocked(me.root.position), buildingBlocked: buildingBlocked(me.root.position), buildingHolders: (assets.seeHolders?.() || []).length, cliffs: (island.seeCliffs || []).map((k) => [+k.x.toFixed(1), +k.z.toFixed(1)]) }) /* (1.10.369 §6: tests; 380 the ground's) */, setQuarry, mineRock /* (1.10.323 채석장) */, mineResult, fishFeel /* (1.10.355 타격감) */, setMySnack /* (1.10.325 크리스마스 마켓) */, sledRide, snowThrow, shieldThrow, setShield, setSnowRound: (k) => { snowRound.n = Math.max(0, Number(k) || 0); } /* (1.10.334 썰매 언덕·눈싸움) */, setXmasPreview /* (1.10.332 관리자 미리 보기) */, setStory: (st) => { beacon.story = { hatch: Boolean(st?.hatch), final: Boolean(st?.final) }; applyStoryScene(); } /* (S2: the little door, the lamp's beat) */, setInsects, insectsGone, insectSwing, setAffinity, setHeldTool, heldTool: () => heldTool, netSwing, residentHit, onInsectScare: (fn) => { onInsectScare = fn; }, setHomes, previewHome, decorView, homeGain: (g) => { homeGain = g ?? null; setHomes(homesLast); }, setHome, homeGhost, yardGhost, yardStep, yardHand: (lotId) => { if (editView) return; yardHere = lotId || null; if (!lotId) yardGhost(null); } /* (455: my yard to aim at, held in the hand -- no overhead view) */, yardEdit: (lotId) => { yardHere = lotId || null; if (!lotId || !editView) { setEditZoom(0); if (lotId) editOpen(); } editView = Boolean(lotId); if (!lotId) yardGhost(null); } /* (v1.10.315: each time from the whole yard) */, setBikes, toggleBike: (color) => { const r = toggleBike(color); onBike?.(r === 'on', r === 'on' || r === 'off' ? null : r); return r; }, onBike: (fn) => { onBike = fn; }, cycling: () => cycling, setSpace, space: () => mySpace, setGoodsPrices, setJail, wardenSay, setMuseum, setFurniture, setPetshop, furniture: () => (furniture ? Object.fromEntries(Object.entries(furniture.shown).map(([k, v]) => [k, v.key])) : null), useShow, shows: () => shows.map((s) => s.kind), setFarm, toggleView: () => toggleView(), viewMode: () => (fpNow() ? 'first' : 'third'), onViewChange: (fn) => { onView = fn; }, countdownState: () => countdownState(), placeInset: (px) => { placeInsetPx = Math.max(0, Number(px) || 0); }, /* (v1.10.239) */ setFestival, setContestTent, /* (v1.10.238 대회 천막) */ contestKeeperHere: () => Boolean(contestTent?.keeper.root.visible), /* (대회 순위: 가락 at it, or its sign's window) */ setRecordBoard, /* (v1.10.250 기록의 탑) */ recordRibbon, /* (v1.10.251) */ trophyLine: (id) => doors[id]?.line || null, /* (v1.10.251 §3-1: a yard trophy pressed) */ setVisitTasks: (list) => setVisitTasks(list), visitRun: (story) => visitRun(story), visitPress: () => visitPress(), visitBusy: () => visitBusy(), photoAsk: (id, data) => photoAsk(id, data), photoMiss: (id) => photoMiss(id), photoThanks: (id, photo) => photoThanks(id, photo), photoTarget: () => photoTarget(), snowDress: (parts) => snowDress(parts), setResidentMarks, residentMarks: () => ({ ...residentMarks }), setStick: (x, y) => { stick = x || y ? { x, y } : null; }, setTaxiStops: (s) => { taxiStops = s && typeof s === 'object' ? s : {}; }, setTaxiRide /* (317) */, setBoats: (v) => { if (v && Array.isArray(v.boats) && (!Number.isFinite(v.at) || v.at >= boatsAt)) { boatsState = v; boatsAt = v.at || 0; } }, setMyBoat, myBoat: () => myBoat, setBoatPlace: (dock, n) => { boatPlace = { ...boatPlace, [dock]: Number(n) || 0 }; }, /* (1.10.390 탐방선) */
    setTigers: (list) => tigerView.set(list), tigers: () => ({ ...tigerView.debug(), gateOpen: isle2Gate ? Math.round(isle2Gate.open() * 100) / 100 : null, gateSides: isle2Gate?.sideOpen ? isle2Gate.sideOpen().map((v) => Math.round(v * 100) / 100) : null /* (408: the road gate's wickets) */, signs: isle2Signs.map((g) => g.userData.signboard) }), /* (377: the gate's leaf, the signs' words) */ /* (1.10.376 N2a-2: the server's two; caught -- whatever I was doing ends, off the bike, in front of 마루 시장님) */
    tigerCaught: (x, z) => { if (sitting) standUp(); if (gather) endGather(false); if (fishing) fishStop?.(); actLock = 0; if (cycling) { cycling = null; onBike?.(false, null); } keys.clear(); correctTo(x, z); placeCamera(true); }, playPull /* (318) */, setStocksBoard, tedSay /* (320) */, setFleaBadge /* (339) */, setDenDoor, setDenNote, setDenRaid, setDenShown, denShow, serverNow: () => viewNow() /* (341) */, setQualityMode, setRenderScale /* (314) */, onAutoTier: (fn) => { onAutoTier = fn; }, screenNow: () => ({ tier: quality, held: qualityHeld, scale: Math.round((renderer.getPixelRatio() / BASE_RATIO) * 100) }) /* (1.10.322 U2: 「지금 화면」 -- the tier and the share drawn) */, longFrames /* (1.10.440 ④ P2) */, setMotionMode, paceDown, paceUp, pace: () => (paceRun ? 'run' : pace),
    // v1.10.84 조작 배치: the phone's own 걷기 (a tap switches the two walks) and 뛰기 (runs while held) buttons
    paceTap: () => { pace = pace === 'walk' ? 'slow' : 'walk'; return pace; }, setRun: (on) => { paceRun = Boolean(on); }, walkPace: () => pace, act: () => { if (held() || afterHold()) return; if (grab) { endGrab(); return; } if (!isBlocked() && near) interact(near); }, actDown: () => { if (!held() && !afterHold()) actDown(); }, actUp, holdInput: (on, hold) => { if (on) { const h = { at: performance.now() }; inputHolds.push(h); holdStart(); return h; } const i = inputHolds.indexOf(hold); inputHolds.splice(i >= 0 ? i : inputHolds.length - 1, 1); /* (488 API 검토 2 + 482~490 C1 + #654 review: each door's own 10 s, let go by its own answer -- the hold it was given back) */ }, coverHold: (on) => { coverHeld = Boolean(on); if (on) holdStart(); }, inputHeld: () => held() /* (488) */, actCancel: () => { if (!netAimEnd()) actUp(); }, grabTurn: () => turnGrab(), homeEditView: (on) => { if (!on || !editView) { setEditZoom(0); if (on) editOpen(); } editView = Boolean(on); }, editZoom: (z) => { if (z != null) setEditZoom(Number(z)); return editZoom; } /* (v1.10.315: tests, and the window’s buttons) */, placeTool, placeScreen, placePoint, layoutMarks /* (443 A1) */, placing: () => Boolean(placeAim), grabEnd: () => endGrab(), onHomeMove: (fn) => { onHomeMove = fn; }, onGrab: (fn) => { onGrab = fn; }, onSeatTurn: (fn) => { onSeatTurn = fn; }, seatTurn: (dir) => turnSeat(dir < 0 ? -1 : 1), /* 2회차 11 */ // v1.10.62 모바일: the stick, and the hint tapped (= Space)
    canInteract, holdQuestDeparture, talkCamera, counterCamera, setProjects, /* (v1.10.222) */ lookScope, /* (v1.10.224) */ setWalkBob: (on) => { walkBob = Boolean(on); }, /* (v1.10.218 B4) */ setBugsDim, /* (1.10.348 「벌레 흐리게」) */ toolBreak, /* (v1.10.221) */ setMouseSens: (v) => { mouseSens = Math.max(0.3, Math.min(3, Number(v) || 1)); }, setLockTip: (fn) => { onLockTip = fn; }, unlockPointer: () => { if (locked()) document.exitPointerLock?.(); }, /* (v1.10.217) */ roster: () => roster, setRoster, postQuest: (post) => [...eventObjs].find(([k, o]) => k.startsWith('ev:quest_npc:') && o.post === post)?.[0] || null, questsOf: (n) => [...eventObjs].filter(([k, o]) => k.startsWith('ev:quest_npc:') && (o.walker === n || (o.post && roster?.posts[o.post] === n))).map(([k]) => k), /* (481 네온: an islander with their own story and an ability story -- both) */ /* (C2: the 부탁 in their talk) */ /* (v1.10.215: the day's table; a story islander's 부탁 at that counter) */ trainDocked: (station) => R.docked(trainNow(), station), trainChangedAt: () => trainChangedAt, setPlatform, platform: () => platform, board, alight, riding: () => (riding ? { ...riding } : null), startTaxi, taxiRiding: () => (taxiRide ? { ...taxiRide.ride } : null), onTaxiEnd: (fn) => { onTaxiEnd = fn; }, /* (v1.10.271) */ setTrainService: (snapshot) => R.setService(snapshot), setTrainShift: (ms) => { trainShift = Number(ms) || 0; }, sit, standUp, emote, setTimeMode: (m) => { walkTime = ['auto', 'morning', 'day', 'evening', 'night'].includes(m) ? m : 'auto'; return setTimeMode(m); }, setWeather, setIslandLook, setPlants, nearestPlant, tryOn, tryOnClose, tryOnPose, tryOnShot, furnShot /* (437) */, perfRun /* (439 성능 재기) */, tryOnShown: () => (tryOnView?.c ? { worn: tryOnView.c.wardrobe || null, model: Boolean(tryOnView.c.assetRoot) } : null), setPhotoMode: (on, onEnd = null) => { if (on) onPhotoEnd = onEnd; return setPhotoMode(on); }, photoPose, actionBusy, capture, fishBegin, fishResult, fishStop, fishingNow, insectsMoved, feel, feelBlocked, /* (v1.10.263 감정 표현) */ residentTalkFace: (n, f) => faceFor(residentChar(n), f, EM.TALK_FACE_MS), residentTalk: (n, text) => startTalk(residentChar(n), text), /* (v1.10.287) */ residentEmote: (n, id) => { const c = residentChar(n); return c ? emoteRun(c, id) : null; }, /* (v1.10.278 주민 내기: their wave, think, a win's pose, a loss's face) */
    residentSay: (n, text) => say(residentChar(n), text), nearResident: (r = 4) => { if (mySpace !== 'island') return null; const m = me.root.position; let best = null; for (const { n, c, w } of wanderers) { if (!c.root.visible || w.pose.held) continue; const d = Math.hypot(w.x - m.x, w.z - m.z); if (d < r && (!best || d < best.d)) best = { n, d, x: m.x, z: m.z }; } return best; }, /* (v1.10.278: one walking near me, for their own ask) */ /* (v1.10.264: what an islander says, its face) */ netFail: (id) => { if (netBag?.id === id && !netBag.ok) netLose(); }, fishTug: fishTugOn, fishTugFight, showCatch, showDone: () => showEnd(false), /* (v1.10.257 자랑 장면) */ setTownhallPass, mayorLine, start, stop, dispose, debug, interact, setAvatar, setOthers, pose, correctTo, drawMap, speak, setMapMarkers, pinMap, setStatues: setStatuesPublic, setBirthdays, birthdayCheer, setGuideTarget, setMyPet, snapshot, setEvents: setEventsPublic, setResidents, setServerTime, setWeeds, removeWeeds, gatherWeed, gatherResource, finishGather, holdWeed, holdBasket, returnLost, playMine,
    lostName: (id) => (lostProp(id) === 'prop.event.lost_pouch' ? '작은 주머니' : '곰 인형') }; // v1.10.34: what the owner lost (its look)
}
