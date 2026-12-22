// v1.10.15 고품질 에셋 파이프라인 -- the Three.js side of the island's optional 3D models (the rules, the registry
// lookup and the lazy front are public/plaza/asset-pipeline.js). Imported only when the registry has a usable entry,
// so with nothing registered this file, GLTFLoader and SkeletonUtils are never downloaded.
// glTF 2.0 (.glb, or .gltf with .bin and PNG/JPEG/WebP/AVIF textures) through GLTFLoader.
// v1.10.26: models come out of the build pipeline (tools/assets/) quantized (KHR_mesh_quantization) and Meshopt-
// compressed (EXT_meshopt_compression), so the Meshopt decoder is set up (WebAssembly, allowed by the page's CSP
// 'wasm-unsafe-eval'). Draco and KTX2 are not: a model that needs one fails to load and its target stays procedural.
import * as THREE from '/vendor/three/three.module.js';
import { GLTFLoader } from '/vendor/three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '/vendor/three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneRig } from '/vendor/three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from '/vendor/three/addons/utils/BufferGeometryUtils.js';
import { seeThrough, seeBuilding, SEE_IDS, SEE_CLIFF_IDS, SEE_BUILDING_IDS } from './see-through.js'; // (1.10.369 §6 가려도 내 캐릭터 보이기)
import { preparePlatformSurfaces, prepareTownhallSurfaces } from './platform-surfaces.js';
/* (#782: three's clone gives each mesh its own copy of the file's one skeleton, each worked out and sent to the GPU every frame -- 11 for the new body,
   29 in pieces: the meshes of one skin share one copy, as in the file) */
function cloneObject(source) {
  const copy = cloneRig(source); const from = []; source.traverse((o) => { if (o.isSkinnedMesh) from.push(o.skeleton); });
  const shared = new Map(); let i = 0;
  copy.traverse((o) => { if (!o.isSkinnedMesh) return; const s = from[i]; i += 1; if (shared.has(s)) o.skeleton = shared.get(s); else shared.set(s, o.skeleton); });
  return copy;
}

const P = globalThis.AssetPipeline;

// 370 A 팔 내리기: each person's extra arm drop in degrees (asset-pipeline createAnimator armDrop) -- the new models' 45° rest; the rest 0, as they were.
// (392 A: 마루's own 14 motions were baked and checked at 0 -- none for him; 25 put his arms into his body)
const ARM_DROP = Object.freeze({}); /* (413 A: 바람이's own 19 baked at 0, as 마루's -- 25 would put his arms into his body) */

export function createIslandAssets({ registry, off = [], assetUrl = (path) => path, walkSpeed = 1, tier = 2, day = null, fogColor = 0xd7efff, fade = true, onError = () => {}, onSwapped = null }) {
  // v1.10.27: a thing's season is its zone's today (island-terrain.js); the neutral plaza shows NEUTRAL_LOOK. Without
  // a day (or the terrain) every target uses its plain `url`.
  const T = globalThis.IslandTerrain;
  let white = false; /* (1.10.329 화이트 크리스마스, notes christmas-boost M1: every zone's winter look, drawn only -- the seasons themselves stay) */
  const lookOf = (zone) => (day === null || !T ? null : (white && zone >= 0 ? 'winter' : T.zoneSeason(zone, day)) || P.NEUTRAL_LOOK);
  const placeOf = new THREE.Vector3();
// (1.10.352 무게 §9-1: the batched and the skinned meshes' own shadow-depth material, one for each kind -- no shader picked again as they alternate)
const DEPTH_INST = new THREE.MeshDepthMaterial(); const DEPTH_SKIN = new THREE.MeshDepthMaterial();
const depthOf = (o) => { const m = o.material; if (!m || Array.isArray(m) || m.alphaTest > 0 || m.alphaToCoverage || (m.displacementMap && m.displacementScale !== 0)) return o; if (o.isInstancedMesh) o.customDepthMaterial = DEPTH_INST; else if (o.isSkinnedMesh) o.customDepthMaterial = DEPTH_SKIN; return o; };
  // A .gltf names its .bin and textures relative to itself; they are pack files as well, so they too get their
  // revision URL (and with it the resource cache). Already-versioned, data: and blob: URLs pass through.
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => (url.startsWith('/') && !url.includes('?') ? assetUrl(url) : url));
  const managerCount = { started: 0, ended: 0 }; /* (368: a model's own pictures on the way -- the manager's counts are closed in) */
  { const start = manager.itemStart.bind(manager); const end = manager.itemEnd.bind(manager); manager.itemStart = (url) => { managerCount.started += 1; start(url); }; manager.itemEnd = (url) => { managerCount.ended += 1; end(url); }; }
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  const cache = P.createLoadCache((url) => loader.loadAsync(assetUrl(url)).then(gltf => prepareTownhallSurfaces(preparePlatformSurfaces(gltf, url), url)), (url, error) => onError(url, error));
  const lodBase = new Map(); // LOD level object -> its registered distance
  const lods = [];
  const shown = {}; // target id -> 'loading' | 'model' | 'procedural'
  let quality = tier; let disposed = false;
  // v1.10.290 High/Low 바뀜 부드럽게 (notes docs/lod-smooth-20261109.md): for P.FADE_MS both are drawn and a screen dither (4x4
  // Bayer) shares the pixels -- never transparent (no sorting); a see-through material just switches. A fading copy is drawn
  // with a copy of its material that reads its share: `lodFade` (an instanced fade mesh's own attribute) or `uLodFade` (one
  // object's) -- s > 0 kept where the dither < s (the one coming in), s <= 0 kept where it >= -s (the one going). The material's
  // own patches (the pilot's tone...) run first.
  let fadeOn = fade; let fadeStarts = 0; let fadeSlow = 1; /* (a photo's: how many times slower) */
  const DITHER = 'varying float vLodFade;\nfloat lodBayer(vec2 p) { const float B[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0); ivec2 q = ivec2(mod(floor(p), 4.0)); return (B[q.y * 4 + q.x] + 0.5) / 16.0; }';
  const fadeable = (m) => Boolean(m) && !Array.isArray(m) && !m.transparent && !m.isShaderMaterial;
  function fadeCopy(m, instanced) {
    const f = m.clone(); const base = m.onBeforeCompile; const key = m.customProgramCacheKey?.bind(m);
    f.userData = { ...m.userData, lodFadeOf: m }; const u = (f.userData.uLodFade = { value: 1 });
    f.onBeforeCompile = (sh, r) => {
      base?.call(f, sh, r); sh.uniforms.uLodFade = u;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${instanced ? 'attribute float lodFade;' : 'uniform float uLodFade;'}\nvarying float vLodFade;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n  vLodFade = ${instanced ? 'lodFade' : 'uLodFade'};`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${DITHER}`).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  { float lb = lodBayer(gl_FragCoord.xy); if (vLodFade > 0.0 ? lb >= vLodFade : lb < -vLodFade) discard; }');
    };
    f.customProgramCacheKey = () => `${key ? key() : ''}|lodfade-${instanced ? 'i' : 'o'}`;
    return f;
  }
  const instFade = new Map(); const instFadeOf = (m) => { if (!instFade.has(m)) { const f = fadeCopy(m, true); instFade.set(m, f); made.push(f); } return instFade.get(m); };
  // one object's meshes on per-mesh fading copies (put back after); its share: the coming one +s, the going one -s
  const swapIn = (meshes) => meshes.map((o) => { const orig = o.material; o.material = fadeCopy(orig, false); return [o, orig]; });
  const shareTo = (swapped, s) => { for (const [o] of swapped) o.material.userData.uLodFade.value = s; };
  const swapOut = (swapped) => { for (const [o, orig] of swapped) { o.material.dispose(); o.material = orig; } };
  const meshesIn = (object) => { const out = []; object.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };
  const attaches = []; const batches = []; const made = []; // made: geometries/materials this file created (flattened models)

  // One placed copy of a loaded model. Geometry, materials and textures stay shared with the loaded file; SkeletonUtils'
  // clone also gives a skinned mesh its own skeleton (a plain clone() would leave every copy driving the same bones).
  // v1.10.18: a still model of plain colours (a prop, a building) is one flattened mesh (partsOf) -- one draw call
  // instead of one per part; a rigged or textured one is cloned as before.
  // v1.10.29 원경 `haze` (0..1): a landmark far out at sea stands past the scene fog's end, so it is drawn without the
  // fog and mixed toward the fog colour by this much instead -- a pale silhouette on the horizon (one material per file)
  const hazedOf = new Map();
  function hazed(material, h) {
    const key = `${material.uuid}|${h}`;
    if (!hazedOf.has(key)) {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: material.roughness, metalness: 0, fog: false, color: new THREE.Color().setScalar(1 - h), emissive: new THREE.Color(fogColor).multiplyScalar(h) });
      hazedOf.set(key, m); made.push(m);
    }
    return hazedOf.get(key);
  }
  function instance(gltf, entry) {
    if (entry.nightGlow) nightGlowFiles.add(gltf); // (v1.10.223: its `glow` parts lit at night, as windows)
    const flat = !entry.keepNodes && !gltf.animations?.length && partsOf(gltf, entry.paint, entry.paintMean); // (S2: `keepNodes` -- a model with a part that moves, its nodes kept; 1.10.342 `paint`)
    if (flat && flat.length === 1 && flat[0].material.vertexColors) {
      const mesh = new THREE.Mesh(flat[0].geometry, entry.haze ? hazed(flat[0].material, entry.haze) : flat[0].material);
      mesh.applyMatrix4(flat[0].matrix); // its place in the model (a quantized model's dequantizing scale too)
      const object = new THREE.Group(); object.add(mesh);
      object.scale.multiplyScalar(entry.scale ?? 1);
      object.rotation.y += entry.rotationY || 0;
      if (Array.isArray(entry.offset)) object.position.set(...entry.offset);
      if (entry.shadows !== false) { mesh.castShadow = true; mesh.receiveShadow = true; }
      mesh.updateMatrix(); mesh.matrixAutoUpdate = false; /* (1.10.352 무게 ①: its place in the model never changes -- the outer group still free) */
      return object;
    }
    const object = cloneObject(gltf.scene);
    if (entry.paint) object.traverse((o) => { if (!o.isMesh) return; const list = [].concat(o.material).map((m) => paintedOf(m, entry.paint[m.name])); o.material = Array.isArray(o.material) ? list : list[0]; }); // (1.10.342: kept nodes, the painted material a copy)
    object.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.transparent && /^(window_glass|rail_glass|tank_water|wing_glass)$/.test(m.name)) { m.depthWrite = false; if (m.side === THREE.DoubleSide) m.forceSinglePass = true; } /* (assets 59: the plaza channels' water too; 1.10.353 §9 ⓐ: both faces in one pass -- two-sided see-through was drawn back then front, its program picked again twice a draw, 10 a frame for the tanks' water) */ });
    object.animations = gltf.animations || []; // v1.10.38: a looping prop (the Halloween bats' Flap) plays its own clip
    object.scale.multiplyScalar(entry.scale ?? 1);
    object.rotation.y += entry.rotationY || 0;
    if (Array.isArray(entry.offset)) object.position.set(...entry.offset);
    if (entry.shadows !== false) object.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; depthOf(o); } }); /* (1.10.353 ⓐ: a skinned one its kind's depth material too) */
    /* (1.10.352 무게 ①, gpu-weak-audit §4 ①: a model whose parts never move -- no kept nodes, no clip of its own, no bones, not a
       character's -- its parts' matrices made once; the model's own group (placed, held, turned by the page) still free) */
    if (!entry.keepNodes && !gltf.animations?.length && !entry.motions && !entry.baked) { let boned = false; object.traverse((o) => { if (o.isBone || o.isSkinnedMesh) boned = true; }); if (!boned) object.traverse((o) => { if (o !== object) { o.updateMatrix(); o.matrixAutoUpdate = false; } }); }
    return object;
  }

  // A structure's model, with its LOD levels when registered: THREE.LOD switches by camera distance in the renderer
  // itself (no per-frame work here) and the quality tier scales the distances (setQuality). Only the main model is
  // required; a level that fails to load is left out.
  // v1.10.29: an entry's `low` file (its season's) is the far level past `near` -- the same High/Low pair the nature
  // batches use, here through THREE.LOD (the renderer picks per frame; no hysteresis needed for a single object).
  async function build(entry) {
    const levels = [{ url: entry.url, distance: 0 }, ...(entry.lowUrl ? [{ url: entry.lowUrl, distance: entry.near ?? 60 }] : []), ...(Array.isArray(entry.lod) ? entry.lod : [])];
    const loaded = await Promise.all(levels.map((level) => cache.get(level.url)));
    if (!loaded[0]) return null;
    if (levels.length === 1) return instance(loaded[0], entry);
    const lod = new THREE.LOD();
    levels.forEach((level, i) => {
      if (!loaded[i]) return;
      const object = instance(loaded[i], entry); lodBase.set(object, { d: level.distance, shadows: entry.shadows !== false });
      lod.addLevel(object, P.lodDistance(level.distance, quality, entry.shadows !== false), 0.1);
    });
    lod.autoUpdate = false; lods.push(lod); /* (v1.10.290: its level picked in tick -- with a cross-fade) */
    return lod;
  }

  // `holder` is the gameplay object (position, facing; its collision, door and sign are the scene's and stay as they
  // are); `procedural` is the code-built look inside it, hidden only once the model is actually there.
  // v1.10.17: kept as a record, so a change of season can swap the model (setDay).
  // v1.10.29 `onSwap(entry | null)`: told when the model comes in (its registry entry) or goes (null), for game parts
  // that sit on the look (the map board's picture moves onto the model's panel).
  /* (1.10.398 결정 55 A: a building's -- its stand-in now, its model as it comes -- seen through by SEE.cliff; its holder listed for the camera's line) */
  const seeHolders = [];
  // 1.10.452 집 꾸미기 ② (assets 165 HANDOFF §3): a house of parts -- `spec.high` [{ id, at, yaw, scale, hide }] (body, roof, door, windows) and
  // `spec.low` [{ id }] (body, roof), each painted (`spec.paint`, `spec.paintMean` as attach's), put in its socket and merged into one mesh a level
  // (one draw, as a whole house was); `spec.snow` the roof's id for the winter snow. Built once a combination, shared by the houses alike.
  function attachHome(holder, procedural, spec, onSwap = null) { const rec = { ids: spec.ids, holder, procedural, onSwap, url: null, object: null, home: spec }; rec.see = [].concat(spec.ids).some((id) => SEE_BUILDING_IDS.test(id)); if (rec.see) { seeHolders.push(holder); if (procedural) seeBuilding(procedural); } attaches.push(rec); applyAttach(rec); }
  const homeGeos = new Map(); const homeMat = new THREE.Matrix4(); const homeQ = new THREE.Quaternion(); const homeUp = new THREE.Vector3(0, 1, 0);
  // (453 ③ HANDOFF §8-4: a wall material's picture -- metres in its uv, sRGB, repeated; one material a picture, shared by the houses walled alike)
  const wallMats = new Map();
  function wallMaterialOf(url, roughness) { if (!wallMats.has(url)) { const map = new THREE.TextureLoader().load(url); map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; const m = flatMaterial(roughness); m.map = map; made.push(map, m); wallMats.set(url, m); } return wallMats.get(url); }
  function homeLevel(parts, paint, paintMean, wallMap = null) {
    const key = JSON.stringify([parts, paint, paintMean, wallMap]); if (homeGeos.has(key)) return homeGeos.get(key);
    const run = Promise.all(parts.map((p) => { const e = P.pick(registry, [p.id], off, null)?.entry; return Promise.resolve(cache.get(p.low ? e?.lowUrl : e?.url)).then((g) => { if (g && e?.nightGlow) nightGlowFiles.add(g); return g; }); })).then((loaded) => { /* (`low`: the entry's far file; 453: a lamp's glow lit at night) */
      /* (465 Codex 452~460 #16: a part missing (the roof not received this time) -- no house of the parts that came: the stand-in stays, and the
         combination is not kept, so it is built again once the file comes) */
      /* (#620 검토: only a part with a file to get -- one off, or with no far file, is left out as before) */
      const wanted = (p) => { const e = P.pick(registry, [p.id], off, null)?.entry; return Boolean(p.low ? e?.lowUrl : e?.url); };
      if (parts.some((p, i) => !loaded[i] && wanted(p))) { homeGeos.delete(key); throw new Error(`home part missing: ${parts.filter((p, i) => !loaded[i] && wanted(p)).map((p) => p.id).join(',')}`); }
      const geos = []; const walls = []; const loose = []; let material = null; let wallRough = 0.9;
      parts.forEach((p, i) => {
        if (!loaded[i]) return;
        homeMat.compose(new THREE.Vector3(...(p.at || [0, 0, 0])), homeQ.setFromAxisAngle(homeUp, p.yaw || 0), new THREE.Vector3(...(p.scale || [1, 1, 1])));
        for (const part of partsOf(loaded[i], paint, paintMean, p.hide || null, wallMap ? 'wall' : null)) {
          let g = floats(part.geometry.clone()); g.applyMatrix4(part.matrix); g.applyMatrix4(homeMat); if (g.index) { const flat = g.toNonIndexed(); g.dispose(); g = flat; }
          if (part.apart) { walls.push(g); wallRough = part.material.roughness; } else if (part.material.vertexColors && g.attributes.color && g.attributes.glow) { material ||= part.material; geos.push(g); } else loose.push({ geometry: g, material: part.material });
        }
      });
      const geometry = geos.length ? mergeGeometries(geos) : null; geos.forEach((g) => g.dispose()); if (geometry) made.push(geometry);
      const wall = walls.length ? mergeGeometries(walls) : null; walls.forEach((g) => g.dispose()); if (wall) loose.push({ geometry: wall, material: wallMaterialOf(wallMap, wallRough) }); /* (one more draw: the wall under its picture) */
      for (const l of loose) made.push(l.geometry);
      return geometry ? { geometry, material, loose } : null;
    });
    homeGeos.set(key, run); return run;
  }
  async function buildHome(spec) {
    const [high, low] = await Promise.all([homeLevel(spec.high, spec.paint, spec.paintMean, spec.wallMap || null), spec.low?.length ? homeLevel(spec.low, spec.paint, spec.paintMean, spec.wallMap || null) : null]);
    if (!high) return null;
    const levelOf = (lv) => { const g = new THREE.Group(); const m = new THREE.Mesh(lv.geometry, lv.material); g.add(m); for (const l of lv.loose) g.add(new THREE.Mesh(l.geometry, l.material)); g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.updateMatrix(); o.matrixAutoUpdate = false; } }); return g; };
    if (!low) return levelOf(high);
    const lod = new THREE.LOD(); const near = spec.near ?? 90;
    for (const [lv, d] of [[high, 0], [low, near]]) { const o = levelOf(lv); lodBase.set(o, { d, shadows: true }); lod.addLevel(o, P.lodDistance(d, quality, true), 0.1); }
    lod.autoUpdate = false; lods.push(lod); return lod;
  }
  function applyHome(rec) {
    rec.holder.getWorldPosition(placeOf); rec.zone = T ? T.seasonZoneAt(placeOf.x, placeOf.z) : -1;
    const selection = JSON.stringify(rec.home); if (selection === rec.selection) return; rec.selection = selection;
    const id = [].concat(rec.ids)[0]; if (!P.pick(registry, [rec.home.high[0].id], off, null)) { swapAttach(rec, null); return; }
    shown[id] = 'loading'; const snow = rec.home.snow ? P.pick(registry, [rec.home.snow], off, null)?.entry : null;
    buildHome(rec.home).then((object) => {
      if (disposed || rec.dropped || rec.selection !== selection || !rec.holder.parent) { const i = lods.indexOf(object); if (i >= 0) lods.splice(i, 1); return; }
      swapAttach(rec, object, snow); shown[id] = object ? 'model' : 'procedural';
    }).catch((error) => { if (disposed || rec.selection !== selection) return; shown[id] = 'procedural'; onError(id, error);
      rec.selection = null; setTimeout(() => { if (!disposed && !rec.dropped && rec.selection == null && rec.holder.parent) applyHome(rec); }, 30000); }); /* (465 #16: tried again) */
  }
  function attach(ids, holder, procedural, onSwap = null, { paint = null, paintMean = false } = {}) { const rec = { ids, holder, procedural, onSwap, url: null, object: null, paint, paintMean }; /* (450 `paint`: this copy's own material colours over the entry's -- a house's 집 꾸미기; copies painted alike share their parts) */ rec.see = [].concat(ids).some((id) => SEE_BUILDING_IDS.test(id)); if (rec.see) { seeHolders.push(holder); if (procedural) seeBuilding(procedural); } attaches.push(rec); applyAttach(rec); }
  // (Codex PR #401 P2) a holder thrown away (the yard's trophies drawn again): its records, its model's LOD and own geometry
  // go -- a model still loading for it finds no record and is dropped
  function detach(holder) {
    for (let i = attaches.length - 1; i >= 0; i -= 1) {
      const rec = attaches[i]; if (rec.holder !== holder) continue; attaches.splice(i, 1); { const k = seeHolders.indexOf(holder); if (k >= 0) seeHolders.splice(k, 1); }
      if (rec.object) { holder.remove(rec.object); const k = lods.indexOf(rec.object); if (k >= 0) lods.splice(k, 1); for (const g of fittedOwn.get(rec.object) || []) g.dispose(); rec.object = null; }
      rec.onSwap = null; rec.dropped = true;
    }
  }
  // v1.10.36 10월 할로윈: at night every model's window glass glows warm (the materials are shared by a file's copies,
  // so each is set once; those that load later take the current state)
  const glassMats = new Set(); let night = false;
  const lightGlass = (m) => { m.emissive?.set(0xffc46b); m.emissiveIntensity = night ? 0.9 : 0; };
  // a flattened model (one vertex-coloured mesh) lights its window vertices (`glow`) by one shared value: no extra draw
  const nightGlow = { value: 0 }; let flatGlass = 0;
  function flatMaterial(roughness) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.nightGlow = nightGlow;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float nightGlow;\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.77, 0.42) * vGlow * nightGlow;');
    };
    return material;
  }
  // (1.10.353 gpu-weak-audit §9 ⓐ) a material drawn both by a model's own copies and by its batched (instanced) copies had its
  // program picked again at every switch between them, twice a frame each -- instancing is part of the program. The batched copies
  // draw a twin instead: one copy a material, shared by every batch of it, its shader patch and night glass kept
  const instTwin = new Map();
  // 1.10.377: the scene's own materials by a file material's name, for an entry with `swap` (157's cave: its water, falling water and
  // foam the creek's -- flowing with it) -- set by island.js
  const swapMats = {};
  const swapOf = (m, entry) => (entry?.swap && m && !Array.isArray(m) && swapMats[m.name]) || m;
  function instTwinOf(m) {
    if (Array.isArray(m)) return m.map(instTwinOf); if (!m) return m;
    let t = instTwin.get(m);
    if (!t) { t = m.clone(); t.onBeforeCompile = m.onBeforeCompile; t.userData = { ...m.userData, twinOf: m }; if (m.name === 'glass') { glassMats.add(t); lightGlass(t); } instTwin.set(m, t); made.push(t); }
    return t;
  }
  function noteGlass(object) { object?.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.name === 'glass' && !glassMats.has(m)) { glassMats.add(m); lightGlass(m); } }); }
  function setNight(on) { night = Boolean(on); nightGlow.value = night ? 0.9 : 0; for (const m of glassMats) lightGlass(m); }
  const invalidateOcclusion = (object) => {
    for (let root = object; root; root = root.parent) if (root.userData.building) {
      root.userData.occlusionRevision = (root.userData.occlusionRevision || 0) + 1; break;
    }
  };
  // v1.10.316 렉 줄이기 2차 ③: a hidden procedural look still had its matrices worked out every frame (the scene walks
  // hidden subtrees too) -- once the model is there it leaves the tree, and comes back where it was if the model goes.
  // Kept in place: a facility's or a building's look (clicks and the camera's see-through boxes take its whole tree,
  // hidden parts too -- left as they were), and one shared by several holders (the pier's posts) until none shows it.
  const procHome = new WeakMap(); // procedural -> { parent, using: Set of recs showing their model, shared }
  const inFacility = (o) => { for (let p = o; p; p = p.parent) if (p.userData?.facility || p.userData?.building) return true; return false; };
  function parkProcedural(rec, hide) {
    const proc = rec.procedural; let home = procHome.get(proc);    if (hide) {
      if (!home) { if (!proc.parent || inFacility(rec.holder)) return; home = { parent: proc.parent, using: new Set(), shared: attaches.filter((r) => r.procedural === proc).length }; procHome.set(proc, home); }
      home.using.add(rec); if (home.using.size >= home.shared && proc.parent) proc.removeFromParent();
    } else if (home) { home.using.delete(rec); if (!proc.parent) home.parent.add(proc); }
  }
  function swapAttach(rec, object, entry = null) {
    if (rec.see && object) { seeBuilding(object.isLOD ? object.levels[0].object : object); rec.holder.userData.seeRev = (rec.holder.userData.seeRev || 0) + 1; } /* (398 결정 55: before the night glass and onSwap take its materials -- the High level only, as the trees) */
    noteGlass(object);
    if (rec.object) { rec.holder.remove(rec.object); const i = lods.indexOf(rec.object); if (i >= 0) lods.splice(i, 1); for (const g of fittedOwn.get(rec.object) || []) g.dispose(); }
    rec.object = object; if (object) rec.holder.add(object);
    if (rec.procedural) { rec.procedural.visible = !object; parkProcedural(rec, Boolean(object)); } invalidateOcclusion(rec.holder);
    rec.onSwap?.(object ? entry : null); if (object) onSwapped?.(rec.holder); /* (0946e771: its new model shaped for walking at once -- the old one's shape goes at the slow pass's end) */
    rec.snowEntry = object && entry?.snow ? entry : null; rec.snow = null; applySnow(rec);
  }

  // v1.10.32 겨울 지붕 눈 (IDEAS 섬 계절: four zones, the seasons one zone clockwise each day): a building with `snow`
  // in a zone whose season today is winter wears snow on its roof -- the made snowcap (04 pack: flat, gable, round) of
  // its roof's kind, laid over the roof's own faces (asset-pipeline roofShape / drapeSnow), worked out once per model
  // file and shared by its copies; shown or hidden as the day turns its zone's season.
  const roofOf = new Map(); // building url -> Promise<{ geometry, material } | null>
  const isRoof = (name) => /roof/i.test(name || '');
  function roofSnow(entry) {
    if (!roofOf.has(entry.url)) {
      roofOf.set(entry.url, cache.get(entry.url).then(async (gltf) => {
        if (!gltf) return null;
        gltf.scene.updateMatrixWorld(true);
        const tris = []; const v = new THREE.Vector3();
        gltf.scene.traverse((o) => {
          if (!o.isMesh || !isRoof([].concat(o.material)[0]?.name)) return;
          const g = o.geometry; const P = g.attributes.position; const idx = g.index;
          const n = idx ? idx.count : P.count;
          for (let i = 0; i < n; i += 1) { v.fromBufferAttribute(P, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld); tris.push(v.x, v.y, v.z); }
        });
        if (!tris.length) return null;
        const roof = P.roofShape(Float32Array.from(tris));
        const cap = await cache.get(registry[`struct.snowcap.${roof.kind}`]?.url);
        let capMesh = null; cap?.scene.updateMatrixWorld(true); cap?.scene.traverse((o) => { if (o.isMesh && !capMesh) capMesh = o; });
        if (!capMesh) return null;
        const cp = capMesh.geometry.attributes.position; const pos = new Float32Array(cp.count * 3);
        for (let i = 0; i < cp.count; i += 1) { v.fromBufferAttribute(cp, i).applyMatrix4(capMesh.matrixWorld); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; }
        const draped = P.drapeSnow(pos, capMesh.geometry.index ? Array.from(capMesh.geometry.index.array) : null, roof);
        const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(draped.pos, 3)); geometry.setIndex(draped.index);
        geometry.computeVertexNormals(); geometry.computeBoundingSphere(); made.push(geometry);
        return { geometry, material: capMesh.material, kind: roof.kind };
      }));
    }
    return roofOf.get(entry.url);
  }
  function applySnow(rec) {
    const winter = Boolean(rec.snowEntry) && lookOf(rec.zone) === 'winter';
    if (rec.snow) rec.snow.visible = winter;
    if (!winter || rec.snow || rec.snowPending === rec.object) return;
    const object = rec.object; const entry = rec.snowEntry; rec.snowPending = object;
    roofSnow(entry).then((snow) => {
      if (disposed || !snow || rec.object !== object) return;
      const group = new THREE.Group(); group.name = 'roofSnow'; group.userData.kind = snow.kind;
      const mesh = new THREE.Mesh(snow.geometry, rec.see ? seeThrough(snow.material, true) : snow.material); mesh.receiveShadow = true; group.add(mesh); /* (398: a building's roof snow holed with it) */
      if (object.isLOD) place(group, entry); // a LOD's levels carry the entry's scale and turn; a single model carries them itself
      object.add(group); rec.snow = group; group.visible = lookOf(rec.zone) === 'winter'; invalidateOcclusion(rec.holder);
    }).catch((error) => onError(entry.url, error));
  }
  function applyAttach(rec) {
    if (rec.home) { applyHome(rec); return; } /* (452: a house of parts) */
    rec.holder.getWorldPosition(placeOf);
    rec.zone = T ? T.seasonZoneAt(placeOf.x, placeOf.z) : -1; // v1.10.27: the season of the zone it stands in
    const picked = P.pick(registry, rec.ids, off, lookOf(rec.zone)); const hit = picked && rec.paint ? { ...picked, entry: { ...picked.entry, paint: { ...(picked.entry.paint || {}), ...rec.paint }, ...(rec.paintMean ? { paintMean: true } : {}) } } : picked; const url = hit?.entry.url || null;
    const selection = JSON.stringify(hit ? [hit.id, hit.entry] : null);
    if (selection === rec.selection) return;
    rec.selection = selection;
    rec.url = url;
    if (!hit) { swapAttach(rec, null); return; }
    shown[hit.id] = 'loading';
    build(hit.entry).then((object) => {
      if (disposed || rec.dropped || rec.selection !== selection || !rec.holder.parent) {
        const i = lods.indexOf(object); if (i >= 0) lods.splice(i, 1);
        return;
      }
      /* (1.10.404 문제 기록 c086f60d, notes issues-taxi-resident §8: a near/far pair (THREE.LOD) is fitted a level at a time, each in its own place --
         fitted whole it made one group of both, drawn together 0.2 mm apart: the high bridge flickered from 1.10.389) */
      if (object && rec.holder.userData.fit) {
        if (object.isLOD) { const own = []; for (const lv of object.levels) { const f = fitted(lv.object, rec.holder.userData.fit); own.push(...(fittedOwn.get(f) || [])); const base = lodBase.get(lv.object); if (base) { lodBase.set(f, base); lodBase.delete(lv.object); } object.remove(lv.object); object.add(f); lv.object = f; } fittedOwn.set(object, own); }
        else object = fitted(object, rec.holder.userData.fit);
      }
      swapAttach(rec, object, hit.entry); shown[hit.id] = object ? 'model' : 'procedural';
    }).catch((error) => {
      if (disposed || rec.selection !== selection) return;
      shown[hit.id] = 'procedural'; onError(hit.id, error);
    });
  }

  // v1.10.29 a holder with `userData.fit(v)` (a bridge: island.js) gets the model reshaped to the game's own walking
  // surface: every vertex, in the holder's space after the entry's scale/turn/offset, goes through fit(v) into a
  // geometry of its own (flat-shaded, it is low-poly). Disposed when the holder's model changes (fittedOwn).
  const fittedOwn = new WeakMap();
  function fitted(object, fit) {
    object.updateMatrixWorld(true);
    const out = new THREE.Group(); const own = [];
    const inv = new THREE.Matrix4().copy(object.parent ? object.parent.matrixWorld : new THREE.Matrix4()).invert(); const v = new THREE.Vector3();
    object.traverse((o) => {
      if (!o.isMesh) return;
      const g = floats(o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      const P = g.attributes.position;
      for (let i = 0; i < P.count; i += 1) { fit(v.fromBufferAttribute(P, i)); P.setXYZ(i, v.x, v.y, v.z); }
      g.deleteAttribute('normal'); g.computeVertexNormals(); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, o.material); mesh.castShadow = o.castShadow; mesh.receiveShadow = o.receiveShadow;
      out.add(mesh); own.push(g);
    });
    fittedOwn.set(out, own);
    return out;
  }

  // v1.10.17 one model's parts for placing it many times: its meshes, each with its place in the model (`matrix`). A
  // model of plain-coloured materials (no textures, opaque -- the island's are) is flattened into one geometry with the
  // colours in its vertices and one shared material: one draw call per square of the island for all its copies.
  // v1.10.26: the place is kept as a matrix, never baked into the vertices -- a quantized model keeps its vertices in
  // small integers and its dequantizing scale/offset in that matrix, and baking metres into those integers wrecks it
  // (checked with a real quantized tree: it filled the screen). Meshes on one node (the pipeline's output: one mesh,
  // a primitive per colour) merge as they are and keep their index; meshes on different nodes are first turned into
  // plain floats and moved into the model's space. Worked out once per file.
  const partsCache = new WeakMap(); const nightGlowFiles = new WeakSet(); // (v1.10.223: files whose `glow` material lights at night -- the island projects' lamps)
  const TEXTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap'];
  const identity = new THREE.Matrix4();
  // every attribute as plain floats (quantized and normalized values read back as what they mean)
  function floats(geometry) {
    for (const [name, a] of Object.entries(geometry.attributes)) {
      if (a.array instanceof Float32Array && !a.normalized && !a.isInterleavedBufferAttribute) continue;
      const out = new Float32Array(a.count * a.itemSize); const get = [a.getX, a.getY, a.getZ, a.getW];
      for (let i = 0; i < a.count; i += 1) for (let c = 0; c < a.itemSize; c += 1) out[i * a.itemSize + c] = get[c].call(a, i);
      geometry.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
    }
    return geometry;
  }
  // (1.10.342 `paint`: a material's own colour by its name -- a copy per material and colour, shared by every model painted so)
  const painted = new Map();
  function paintedOf(material, colour) { if (!colour) return material; const key = `${material.uuid}|${colour}`; if (!painted.has(key)) { const m = material.clone(); if (Array.isArray(colour)) m.color.setRGB(colour[0], colour[1], colour[2]); else m.color.set(colour); /* (1.10.350: [r, g, b] -- a multiplier, over 1 to lighten a vertex-coloured one) */ painted.set(key, m); made.push(m); } return painted.get(key); }
  // (450 `paintMean`, 총괄 결정 124 시험: a painted part's own baked colours divided by their mean -- the chosen colour then the part's mean,
  // its shade and grain kept; else multiplied over the baked colour as before)
  function partsOf(gltf, paint = null, paintMean = false, hide = null, apart = null) { /* (452 `hide`: node names whose meshes are left out -- a door's other leaf kind) */
    const paintKey = `${paint ? `${paintMean ? 'mean:' : ''}${JSON.stringify(paint)}` : ''}${hide?.length ? `|-${hide.join(',')}` : ''}${apart ? `|a:${apart}` : ''}`; if (!partsCache.has(gltf)) partsCache.set(gltf, new Map()); const cached = partsCache.get(gltf); if (cached.has(paintKey)) return cached.get(paintKey);
    gltf.scene.updateMatrixWorld(true);
    const hidden = (o) => { for (let p = o; p; p = p.parent) if (hide?.includes(p.name)) return true; return false; };
    let meshes = []; gltf.scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !hidden(o)) meshes.push(o); });
    /* (453 `apart`: a material name whose meshes (with their uv) come back on their own, painted as the rest, uv kept, `apart: true` -- the wall under its picture) */
    const away = apart ? meshes.filter((m) => m.material?.name === apart && m.geometry.attributes.uv) : []; if (away.length) meshes = meshes.filter((m) => !away.includes(m));
    // v1.10.36: a model that glows (an emissive material, the jack-o'-lantern's inside) keeps its own materials
    const plain = meshes.every((m) => [].concat(m.material).length === 1 && m.material.isMeshStandardMaterial && !m.material.transparent && TEXTURE_SLOTS.every((slot) => !m.material[slot]) && m.material.emissive.getHex() === 0);
    let parts;
    if (plain && meshes.length) {
      const shared = meshes.every((m) => m.matrixWorld.equals(meshes[0].matrixWorld));
      const indexed = meshes.every((m) => m.geometry.index);
      const colourOf = (m) => (g) => {
        if (!g.attributes.normal) g.computeVertexNormals();
        const count = g.attributes.position.count; const colour = new Float32Array(count * 3); const own = g.attributes.color; const p = paint?.[m.material.name]; const tone = p ? (Array.isArray(p) ? new THREE.Color().setRGB(p[0], p[1], p[2]) : new THREE.Color(p)) : m.material.color;
        if (p && paintMean && own && own.count) { let r = 0; let gg = 0; let b = 0; for (let i = 0; i < own.count; i += 1) { r += own.getX(i); gg += own.getY(i); b += own.getZ(i); } tone.setRGB(tone.r / Math.max(0.02, r / own.count), tone.g / Math.max(0.02, gg / own.count), tone.b / Math.max(0.02, b / own.count)); } /* (450: [r, g, b] linear as paintedOf -- `new Color([..])` was white: the storehouse's roof never took its colour) */
        for (let i = 0; i < count; i += 1) {
          colour[i * 3] = tone.r * (own ? own.getX(i) : 1); colour[i * 3 + 1] = tone.g * (own ? own.getY(i) : 1); colour[i * 3 + 2] = tone.b * (own ? own.getZ(i) : 1);
        }
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name);
        g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
        g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(count).fill(m.material.name === 'glass' || (m.material.name === 'glow' && nightGlowFiles.has(gltf)) ? 1 : 0), 1)); // v1.10.36: a window, lit at night
        return g;
      };
      const build = (bake) => meshes.map((m) => {
        let g = m.geometry.clone();
        if (bake) floats(g).applyMatrix4(m.matrixWorld);
        if (!indexed && g.index) { const flat = g.toNonIndexed(); g.dispose(); g = flat; }
        return colourOf(m)(g);
      });
      let geos = build(!shared);
      let geometry = mergeGeometries(geos); geos.forEach((g) => g.dispose());
      let matrix = shared ? meshes[0].matrixWorld.clone() : identity;
      if (!geometry) { // parts of different kinds (e.g. differently quantized): plain floats in the model's space
        geos = build(true).map(floats); geometry = mergeGeometries(geos); geos.forEach((g) => g.dispose()); matrix = identity;
      }
      const roughness = meshes.reduce((sum, m) => sum + m.material.roughness, 0) / meshes.length;
      const material = flatMaterial(roughness);
      if (meshes.some((m) => m.material.name === 'glass')) flatGlass += 1;
      made.push(geometry, material);
      parts = [{ geometry, material, matrix }];
      if (away.length) { /* (453) the wall: baked to the model's space, painted, its uv back on */
        const ag = away.map((m) => { let g = floats(m.geometry.clone()).applyMatrix4(m.matrixWorld); if (g.index) { const flat = g.toNonIndexed(); g.dispose(); g = flat; } const uv = g.attributes.uv.clone(); colourOf(m)(g); g.setAttribute('uv', uv); return g; });
        const wall = mergeGeometries(ag); ag.forEach((g) => g.dispose()); if (wall) { const wm = flatMaterial(away[0].material.roughness); made.push(wall, wm); parts.push({ geometry: wall, material: wm, matrix: identity, apart: true }); }
      }
    } else {
      meshes = meshes.concat(away);
      // shared with the loaded file (disposed with it), each with its place in the model
      parts = meshes.map((m) => ({ geometry: m.geometry, material: m.material, matrix: m.matrixWorld.clone() }));
    }
    cached.set(paintKey, parts);
    return parts;
  }

  // v1.10.17 nature and props placed many times (island.js `instanced`). `cells`: one square of the island each,
  // { x, z (its centre), parent, procedural: [the square's InstancedMesh of this kind], matrices: [one per copy],
  // colors: [its tint per copy] | null, shadow }. Every copy is drawn with the very matrix the procedural copy had
  // (place, turn, size -- so where things stand, their collision and every game rule stay as they were).
  // v1.10.27 4계절 동시 존재: each copy shows the season of the zone its place is in (fixed per copy), today's season of
  // each zone comes from the day -- so a square holds one group per zone it touches, with that zone's seasonal model;
  // the copies are not multiplied. A new day rebuilds the groups with the moved seasons.
  // v1.10.28 섬 전체 High/Low LOD (사용자 결정 2026-10-05): with a model, a copy shows it at every distance -- the full
  // (High) model near the player, the same design simplified (Low, the entry's `low` file of that season, made by the
  // build pipeline) farther away -- so the island keeps one art style everywhere and never turns procedural with
  // distance. Each zone group has one InstancedMesh per model part for High and one for Low, sharing the loaded
  // geometry and material (disposed with the file, never per copy). A copy turns High inside `near` and back to Low
  // only past `near` x HIGH_BAND (hysteresis, asset-pipeline `highState`); only squares where a copy changed side are
  // filled again. Only High casts shadows (the shadow camera covers about 30 around the player anyway). Without a Low
  // file (rocks, the stump: already light) the High model is used at every distance. The procedural copies are only
  // the fallback: a season with no model (nothing registered, a failed file, switched off).
  function batch(ids, cells) { const rec = { ids, cells, key: null, entry: null, placed: null }; batches.push(rec); applyBatch(rec); }
  const shownOf = (id) => shown[id] || null; // (v1.10.283: 'loading' | 'model' | 'procedural' -- the pilot hides the island's trees only once its own are models)
  // each copy's zone, worked out once (places never move)
  const zonesOf = (cell) => (cell.zones ||= cell.matrices.map((m) => (T ? T.seasonZoneAt(m.elements[12], m.elements[14]) : -1)));
  // the copies into their zone group's High or Low meshes (by p.flags), the ones without a model in the procedural mesh
  // v1.10.29: a cell may have several procedural meshes placed with the same matrices (a lamp's pole and its bulb);
  // each shows the copies without a model.
  // (313 A1 「잡초들이 뽑을 때 작아졌다가 커졌다가 해」: a pulled weed's refill() drew its square with the shared `local` -- the
  // entry matrix of whichever batch update() or a load set last (another kind's scale, a tree's) -- the whole square another
  // size till I next moved a metre. Each placed square keeps its own)
  let fillRev = 0; /* (485 Codex B5: a new arrangement of a cell's copies -- near and far swapped, the same counts -- stamped on its meshes for the walk's shapes; a fade's frames are not one) */
  function fill(p, moved = true) {
    const { cell } = p; let b = 0; const local = p.local;
    for (const g of p.groups.values()) { g.a = 0; g.b = 0; g.c = 0; }
    cell.matrices.forEach((m, i) => {
      const g = p.groups.get(p.zones[i]);
      if (!g) { for (const proc of cell.procedural) { proc.setMatrixAt(b, m); if (cell.colors) proc.setColorAt(b, cell.colors[i]); } b += 1; return; }
      const s = p.share[i]; if (g.fh && s > 0 && s < 1) { /* (v1.10.290: on its way -- both, each its share) */
        for (const im of g.fh) { im.setMatrixAt(g.c, both.multiplyMatrices(m, local).multiply(im.userData.part)); im.geometry.attributes.lodFade.setX(g.c, s); }
        for (const im of g.fl) { im.setMatrixAt(g.c, both.multiplyMatrices(m, local).multiply(im.userData.part)); im.geometry.attributes.lodFade.setX(g.c, -s); }
        g.c += 1; return;
      }
      const high = (g.fh ? s >= 1 : p.flags[i] === 1) || !g.low; // no Low file: High everywhere
      for (const im of (high ? g.high : g.low)) im.setMatrixAt(high ? g.a : g.b, both.multiplyMatrices(m, local).multiply(im.userData.part));
      if (high) g.a += 1; else g.b += 1;
    });
    const set = (meshes, n) => { for (const im of meshes) { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; } }; // none: not even a call
    p.near = 0; p.far = 0;
    if (moved) { fillRev += 1; for (const g of p.groups.values()) for (const im of [...g.high, ...(g.low || [])]) im.userData.fillRev = fillRev; }
    for (const g of p.groups.values()) { set(g.high, g.a); if (g.low) set(g.low, g.b); if (g.fh) { for (const im of [...g.fh, ...g.fl]) im.geometry.attributes.lodFade.needsUpdate = true; set(g.fh, g.c); set(g.fl, g.c); } p.near += g.a; p.far += g.b; }
    for (const proc of cell.procedural) { proc.count = b; proc.visible = b > 0; proc.instanceMatrix.needsUpdate = true; if (proc.instanceColor) proc.instanceColor.needsUpdate = true; }
    p.procedural = b;
  }
  function restoreProcedural(cell) {
    for (const proc of cell.procedural) {
      cell.matrices.forEach((m, i) => { proc.setMatrixAt(i, m); if (cell.colors) proc.setColorAt(i, cell.colors[i]); });
      proc.count = cell.matrices.length; proc.visible = proc.count > 0;
      proc.instanceMatrix.needsUpdate = true; if (proc.instanceColor) proc.instanceColor.needsUpdate = true;
    }
  }
  function clearBatch(rec) {
    if (rec.placed) {
      for (const p of rec.placed) {
        for (const g of p.groups.values()) for (const im of [...g.high, ...(g.low || []), ...(g.fh || []), ...(g.fl || [])]) { p.cell.parent.remove(im); im.dispose(); } // the instance buffers; geometry and material stay the file's
        for (const g of p.groups.values()) for (const im of [...(g.fh || []), ...(g.fl || [])]) { /* (Codex 281~290 #3: a fade mesh's own wrapper -- its lodFade buffer freed, the file's shared ones taken off first) */
          const geo = im.geometry; for (const k of Object.keys(geo.attributes)) if (k !== 'lodFade') geo.deleteAttribute(k); geo.index = null; geo.dispose();
        }
        p.groups.clear(); restoreProcedural(p.cell);
      }
    }
    rec.placed = null; rec.entry = null;
  }
  const local = new THREE.Matrix4(); const both = new THREE.Matrix4();
  const entryMatrix = (entry, out) => out.compose(new THREE.Vector3(...(Array.isArray(entry.offset) ? entry.offset : [0, 0, 0])), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), entry.rotationY || 0), new THREE.Vector3().setScalar(entry.scale ?? 1));
  function applyBatch(rec) {
    // the model (and its Low file) of each zone today (zones -1..3; -1 = the neutral plaza)
    const zones = new Set(rec.cells.flatMap((cell) => zonesOf(cell)));
    const hits = new Map([...zones].map((zone) => [zone, P.pick(registry, rec.ids, off, lookOf(zone))]));
    const key = `${day}|${[...hits].map(([zone, hit]) => `${zone}:${hit?.entry.url || ''}:${hit?.entry.lowUrl || ''}`).sort().join(',')}`;
    if (key === rec.key) return;
    rec.key = key;
    const any = [...hits.values()].find(Boolean);
    if (!any) { clearBatch(rec); return; }
    const urls = [...new Set([...hits.values()].filter(Boolean).flatMap((hit) => [hit.entry.url, hit.entry.lowUrl].filter(Boolean)))];
    for (const hit of hits.values()) if (hit) shown[hit.id] = 'loading';
    Promise.all(urls.map((url) => cache.get(url))).then((loaded) => {
      if (disposed || rec.key !== key) return;
      clearBatch(rec);
      const models = new Map(urls.map((url, i) => [url, loaded[i]]));
      if (![...hits.values()].some((hit) => hit && models.get(hit.entry.url))) { for (const hit of hits.values()) if (hit) shown[hit.id] = 'procedural'; return; } // every file failed
      const entry = any.entry; entryMatrix(entry, local);
      rec.zoneUrls = Object.fromEntries([...hits].map(([zone, hit]) => [zone, hit && models.get(hit.entry.url) ? hit.entry.url : null]));
      rec.zoneLowUrls = Object.fromEntries([...hits].map(([zone, hit]) => [zone, hit?.entry.lowUrl && models.get(hit.entry.lowUrl) && models.get(hit.entry.url) ? hit.entry.lowUrl : null]));
      rec.placed = rec.cells.map((cell) => {
        const p = { cell, local: local.clone() /* (313 A1: its own -- `local` is the last batch's) */, near: 0, far: 0, procedural: 0, zones: zonesOf(cell), flags: new Uint8Array(cell.matrices.length), share: new Float32Array(cell.matrices.length), moving: new Set(), groups: new Map() };
        const counts = new Map(); for (const zone of p.zones) counts.set(zone, (counts.get(zone) || 0) + 1);
        for (const [zone, count] of counts) {
          const hit = hits.get(zone); const gltf = hit && models.get(hit.entry.url);
          if (!gltf) continue; // this zone's season has no model: its copies stay procedural
          const lowGltf = hit.entry.lowUrl ? models.get(hit.entry.lowUrl) : null;
          if (hit.entry.nightGlow) for (const g of [gltf, lowGltf]) if (g) nightGlowFiles.add(g); /* (316 ④: a batched lamp's glow lit at night, as an attached one's) */
          /* (1.10.369 §6: a tree's or bush's batch -- the hole round me; 검토 369: its near (High) copies only -- a `discard` costs a tile GPU its
             early depth test, and the Low and far ones are never between the camera and me) */
          const see = [].concat(rec.ids).some((id) => SEE_IDS.test(id)) ? 'tree' : [].concat(rec.ids).some((id) => SEE_CLIFF_IDS.test(id)) ? 'cliff' : false; /* (380: the cliffs' and rock walls' by SEE.cliff) */
          const meshesOf = (model, shadow, seeHere = false) => partsOf(model, hit.entry.paint, hit.entry.paintMean).map(({ geometry, material, matrix }) => {
            const im = new THREE.InstancedMesh(geometry, seeHere ? seeThrough(instTwinOf(swapOf(material, hit.entry)), seeHere === 'cliff' ? 'rock' : false) : instTwinOf(swapOf(material, hit.entry)), count); /* (1.10.353 ⓐ: the batches' own twin) */ /* (377: a swapped one, the scene's) */
            im.userData.part = matrix; // the part's place in the model, after the copy's own and the entry's
            let k = 0; cell.matrices.forEach((m, i) => { if (p.zones[i] === zone) im.setMatrixAt(k++, both.multiplyMatrices(m, local).multiply(matrix)); });
            im.computeBoundingSphere(); // over every copy of the group, so culling never hides one the update brings in
            im.count = 0; im.visible = false; im.castShadow = shadow; im.receiveShadow = true; im.matrixAutoUpdate = false; if (shadow) depthOf(im); /* (316 ③: at the cell's origin for good -- its copies carry their places) */
            cell.parent.add(im); invalidateOcclusion(cell.parent); return im; // (a building's batched parts: its sight boxes again)
          });
          const high = meshesOf(gltf, cell.shadow && entry.shadows !== false, see); const low = lowGltf ? meshesOf(lowGltf, false) : hit.entry.hideFar ? [] : null; /* (the Low copies plain; a model with no Low -- most trees -- one level at every distance, so its one copy keeps the hole) */ /* (G2 덤불 `hideFar`: an empty Low -- past it nothing, the fade's dither taking it out) */
          /* (v1.10.290: the copies on their way between the two -- their own instanced meshes on the same buffers, each its share) */
          const fadeMeshes = (meshes) => meshes.map((src) => { const geo = new THREE.BufferGeometry(); geo.index = src.geometry.index; for (const [k, a] of Object.entries(src.geometry.attributes)) geo.setAttribute(k, a); geo.groups = src.geometry.groups; geo.boundingBox = src.geometry.boundingBox; geo.boundingSphere = src.geometry.boundingSphere; geo.setAttribute('lodFade', new THREE.InstancedBufferAttribute(new Float32Array(count), 1)); const im = new THREE.InstancedMesh(geo, instFadeOf(src.material), count); im.userData.part = src.userData.part; im.boundingSphere = src.boundingSphere; im.count = 0; im.visible = false; im.castShadow = false; im.receiveShadow = true; im.matrixAutoUpdate = false; cell.parent.add(im); return im; });
          const canFade = Boolean(low) && [...high, ...low].every((im) => fadeable(im.material));
          p.groups.set(zone, { high, low, fh: canFade ? fadeMeshes(high) : null, fl: canFade ? fadeMeshes(low) : null, a: 0, b: 0, c: 0 });
        }
        fill(p); // every copy Low (or High without a Low file) until the next update() works out the near ones
        return p;
      });
      for (const hit of hits.values()) if (hit) shown[hit.id] = models.get(hit.entry.url) ? 'model' : 'procedural';
      rec.entry = entry; lastX = NaN;
      rec.twoLevels = [...hits.values()].some((hit) => hit && (hit.entry.hideFar || (hit.entry.lowUrl && models.get(hit.entry.lowUrl)))); /* (v1.10.316 ⑤: a Low or a hideFar somewhere -- else update() leaves it be) */
    }).catch((error) => { shown[any.id] = 'procedural'; onError(any.id, error); });
  }
  // v1.10.31: a copy of a square changed (a pulled weed's matrix set to nothing) -- the square is drawn again; and a
  // whole batch taken away (the weeds laid out anew on a new day; the caller drops its procedural meshes)
  function refill(cell) {
    for (const rec of batches) {
      if (!rec.cells.includes(cell)) continue;
      const p = rec.placed?.find((q) => q.cell === cell);
      if (p) fill(p); else restoreProcedural(cell);
    }
  }
  function unbatch(cells) { const i = batches.findIndex((rec) => rec.cells === cells); if (i < 0) return; clearBatch(batches[i]); batches.splice(i, 1); }
  // v1.10.31: a model in a character's right hand for a moment (a weed pulled out with its roots)
  // A thing in a character's hands: a moment (`ms`), or kept (`ms` null) under `key` until letGo -- v1.10.32 운반: carried
  // in front of the chest (`bone` Chest, `at` there; `proc` on a procedural character) -- and handed over to another
  // character's right hand (handOver: a lost thing given back). One held thing per key; a character thrown away drops it.
  const boneOf = (c, pattern) => { let hit = null; c.assetRoot?.traverse((o) => { if (o.isBone && pattern.test(o.name)) hit = o; }); return hit; };
  /* (새 몸 211, 에셋: its hand bones point the other way from body_core's -- a thing in the hand sits in a group turned 180° about the hand's up axis:
     the same as at (-x, y, -z) and Y 180° x rot, and what turns the thing later (the net's swing) still turns it as before. The old body as it was) */
  const HOLD211 = 'hold211';
  const unseat = (o) => { const p = o?.parent; o?.removeFromParent(); if (p?.name === HOLD211) p.removeFromParent(); };
  function seat(c, rec) {
    if (rec.object.parent?.name === HOLD211) rec.object.parent.removeFromParent(); /* (handed over: the giver's turned group goes too) */
    const bone = rec.bone === 'Root' ? null : rec.bone === 'Chest' ? boneOf(c, /^Chest$/) : rec.bone === 'Hand.L' ? boneOf(c, /^Hand\.?L$/) : boneOf(c, /^Hand\.?R$/); // (v1.10.257: the left hand too -- the net while an insect is shown)
    if (rec.bone === 'Root') { c.root.add(rec.object); rec.object.position.set(...(rec.proc || [0, 0, 0])); } // (v1.10.236: in the character's own frame, upright -- a 풍선 floating beside)
    else if (bone) {
      let parent = bone, at = rec.at || [0, 0, 0];
      const rig = c.transformationRig;
      if (rig) {
        const norm = s => s.replace(/[. _]/g, '');
        const index = rig.joints.findIndex(j => norm(j.name) === norm(bone.name));
        const scale = rig.positionScales?.[rig.joints[index]?.name] || [1, 1, 1];
        const socketName = rec.bone === 'Chest' || rec.bone === 'Hand.L' ? null : 'Socket.Hand.R';
        const socket = socketName && rig.socketTransforms?.[socketName];
        let anchor = null;
        if (socket) c.assetRoot.traverse(o => { if (norm(o.name) === norm(socketName)) anchor = o; });
        if (anchor) {
          parent = anchor;
          const source = globalThis.CharacterTransformations.commonRig.socketTransforms[socketName].translation;
          at = rec.at ? rec.at.map((v, k) => (v - source[k]) * scale[k]) : [0, 0, 0];
        } else at = at.map((v, k) => v * scale[k]);
      }
      const new226 = c.hero226 || /\/player226\//.test(c.bodyUrl || ''); const p226 = !rig && new226 && rec.at226; /* (545: holds226.json -- the tool on the hand as its motions were made with it, no turn) */
      if (p226) at = rec.at226;
      else if (!rig && (new226 || /\/player211\//.test(c.bodyUrl || '')) && rec.bone !== 'Chest') { const turned = new THREE.Group(); turned.name = HOLD211; turned.rotation.y = Math.PI; parent.add(turned); parent = turned; } /* (226 faces +z as 211) */
      parent.add(rec.object); rec.object.position.set(...at); const rot = p226 ? rec.rot226 : rec.rot; if (rot) rec.object.rotation.set(...rot);
    } // v1.10.42 rot: a fish held side-on
    else if (rec.bone === 'Chest') { c.root.add(rec.object); rec.object.position.set(...(rec.proc || [0, 0.65, 0.38])); }
    else { ((rec.bone === 'Hand.L' ? c.armL : c.armR) || c.root).add(rec.object); /* (Codex 251-260 #12: the left hand's on the left arm) */ rec.object.position.set(0, -0.5, 0.1); } // the procedural arm's end
    if (rec.worldScale && rec.object.parent) { const p = new THREE.Vector3(); rec.object.parent.updateWorldMatrix(true, false); rec.object.parent.getWorldScale(p); if (p.y > 1e-6) rec.object.scale.multiplyScalar(rec.worldScale / p.y); } /* (313 A1 「뽑을 때 작아졌다가 커졌다가」: `worldScale` -- as big in the world as the copy on the ground was, x its entry scale, whatever the hand bone's scale) */
    if (rec.size) { rec.object.updateWorldMatrix(true, true); const box = new THREE.Box3(); const part = new THREE.Box3(); rec.object.traverse((m) => { if (!m.isMesh || !m.geometry) return; if (m.isSkinnedMesh) { box.union(part.setFromObject(m, true)); return; } if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(part.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)); }); const d = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3()); /* (v1.10.258: by the meshes' own boxes -- Box3.setFromObject read a skinned insect as nothing, so it was never sized) */ const m = Math.max(d.x, d.y, d.z); if (m > 1e-4) rec.object.scale.multiplyScalar(rec.size / m); }
  }
  // (v1.10.236 빠른 칸, 총괄 검토 「손에 거의 안 보여요」: `size` -- its longest side that many metres in the world, whatever the bone's scale)
  function hold(c, ids, ms = 900, { key = null, bone = 'Hand.R', at = null, rot = null, at226 = null, rot226 = null, proc = null, stand = null, size = null, season = null, worldScale = null } = {}) {
    const hit = P.pick(registry, ids, off, season); if (!hit) return; /* (v1.10.310 `season`: a seasonal model -- the weed pulled -- as the season where it was) */
    const token = {}; if (key) { letGo(c, key); (c.holding ||= {})[key] = { token, object: null }; }
    cache.get(hit.entry.url).then((gltf) => {
      if (disposed || !gltf || !c.root.parent || (key && c.holding?.[key]?.token !== token)) return;
      const rec = { token, object: instance(gltf, hit.entry), bone, at, rot, at226, rot226, proc, size, worldScale };
      seat(c, rec); stand?.removeFromParent(); // the procedural stand-in gives way
      if (key) c.holding[key] = rec; else setTimeout(() => unseat(rec.object), ms);
    }).catch((error) => onError(hit.id, error));
  }
  function letGo(c, key) { const rec = c.holding?.[key]; if (!rec) return; unseat(rec.object); delete c.holding[key]; }
  // (v1.10.257) a thing held moved to another hand or spot (the net to the left hand while an insect is shown, and back)
  function reseat(c, key, { bone = 'Hand.R', at = null, rot = null, at226 = null, rot226 = null } = {}) { const rec = c.holding?.[key]; if (!rec?.object) return false; unseat(rec.object); Object.assign(rec, { bone, at, rot, at226, rot226 }); seat(c, rec); return true; }
  function handOver(from, to, key) {
    const rec = from.holding?.[key]; if (!rec?.object) return false;
    delete from.holding[key]; letGo(to, key);
    const given = { ...rec, bone: 'Hand.R', at: [0, -0.12, -0.05], at226: null, rot226: null }; (to.holding ||= {})[key] = given; seat(to, given);
    return true;
  }

  // Which copies are near enough for High, worked out again once the player has moved a unit; a square is filled again
  // only when one of its copies changed side.
  let lastX = NaN; let lastZ = NaN;
  // (294 6c: a car's ride started ~20 fades a frame -- at most FADE_STARTS new ones a frame, the rest the next frame: their
  // sides not turned yet, this update asked again)
  const FADE_STARTS = 8;
  function update(x, z) {
    if (Math.hypot(x - lastX, z - lastZ) < 1) return;
    lastX = x; lastZ = z; let starts = 0;
    for (const rec of batches) {
      if (!rec.placed || !rec.twoLevels) continue; /* (v1.10.316 렉 줄이기 2차 ⑤: no Low and no hideFar -- High at every distance; nothing to work out) */
      const near = rec.entry.hideFar || P.lodDistance(rec.entry.near ?? 45, quality, rec.entry.shadows !== false); /* (G2 덤불: `hideFar` m, at every quality) */
      for (const p of rec.placed) {
        let changed = false;
        p.cell.matrices.forEach((m, i) => {
          const high = P.highState(p.flags[i] === 1, Math.hypot(m.elements[12] - x, m.elements[14] - z), near);
          if (high !== (p.flags[i] === 1)) { const fades = fadeOn && p.groups.get(p.zones[i])?.fh; if (fades && !p.moving.has(i) && starts >= FADE_STARTS) { lastX = NaN; return; } /* (294: next frame) */ p.flags[i] = high ? 1 : 0; changed = true; if (fades) { if (!p.moving.has(i)) { fadeStarts += 1; starts += 1; } p.moving.add(i); fadingCells.add(p); } else { p.share[i] = p.flags[i]; p.moving.delete(i); } } /* (v1.10.290: on its way, or at once; v1.10.316 ⑤ its square in the fading list) */
        });
        if (changed) fill(p);
      }
    }
  }

  // v1.10.27: a new day (00:00 KST) -- every season moves one zone clockwise; every structure and batch whose zone's
  // season changed swaps to that season's model (their files are already in the resource cache)
  function setDay(next, nextWhite = false) {
    if (next === day && Boolean(nextWhite) === white) return;
    day = next; white = Boolean(nextWhite);
    for (const rec of attaches) { applyAttach(rec); applySnow(rec); }
    for (const rec of batches) applyBatch(rec);
  }

  // v1.10.29 한 번 재생(고래 브리칭·물보라): a model with a clip of its own (root motion) is placed under a new holder
  // ({ parent, x, y, z, ry }), plays its first clip once (LoopOnce) and is taken away when it ends. `onCross(world)`:
  // each time the moving root passes the holder's level (the sea surface), going up or down. Driven by tick().
  const playing = []; const played = {}; const at = new THREE.Vector3();
  const place = (object, entry) => { object.scale.multiplyScalar(entry.scale ?? 1); object.rotation.y += entry.rotationY || 0; if (Array.isArray(entry.offset)) object.position.set(...entry.offset); };
  function once(ids, { parent, x = 0, y = 0, z = 0, ry = 0 }, { onCross = null } = {}) {
    const hit = P.pick(registry, ids, off, null); if (!hit) return;
    cache.get(hit.entry.url).then((gltf) => {
      if (disposed || !gltf?.animations?.length) return;
      const holder = new THREE.Group(); holder.position.set(x, y, z); holder.rotation.y = ry; parent.add(holder);
      const object = cloneObject(gltf.scene); place(object, hit.entry); holder.add(object);
      object.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
      const mixer = new THREE.AnimationMixer(object); const clip = gltf.animations[0];
      const action = mixer.clipAction(clip); action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; action.play();
      const root = object.getObjectByName(clip.tracks[0]?.name.split('.')[0]) || object;
      playing.push({ holder, object, mixer, root, t: 0, dur: clip.duration, below: null, onCross });
      played[hit.id] = (played[hit.id] || 0) + 1;
    }).catch((error) => onError(hit.id, error));
  }

  // B 47 반려동물: a small animal with its own rig and its clips (Idle, Walk, Sit -- assets 47 petPlayback) loaded into the
  // scene's holder `c` ({ root, want, play, gone }): the model under c.root, c.mixer and c.actions set, its mixer run in tick()
  const creatures = new Set();
  function creature(ids, c) {
    const hit = P.pick(registry, ids, off, null); if (!hit) return; creatures.add(c);
    cache.get(c.low && hit.entry.low?.url ? hit.entry.low.url : hit.entry.url).then((gltf) => { /* (1.10.376: a holder asking for the far file -- the tigers on the lowest quality) */
      if (disposed || !gltf || c.gone) { creatures.delete(c); return; }
      const object = cloneObject(gltf.scene); place(object, hit.entry); c.root.add(object); object.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; depthOf(o); } }); /* (1.10.353 ⓐ) */
      c.mixer = new THREE.AnimationMixer(object); for (const clip of gltf.animations) c.actions[clip.name] = c.mixer.clipAction(clip);
      const w = c.want; c.now = null; c.play(w);
    }).catch((error) => onError(hit.id, error));
  }

  // v1.10.29 계절 낙하 입자: a few falling petals (spring), leaves (autumn) or snowflakes (winter) around the player,
  // each from a ground emitter whose zone's season today picks the kind (summer and the neutral plaza: none). One
  // model each (fx.petal / fx.leaf / fx.snow: a single flake with its FallLoop clip); every emitter is a copy in one
  // InstancedMesh per kind, its clip sampled at its own phase -- no mixer per flake. A flake starts again elsewhere
  // round the player when its loop ends (the clip hides the seam at scale 0). None on the lowest quality tier.
  const AMBIENT = { spring: 'fx.petal', autumn: 'fx.leaf', winter: 'fx.snow' }; const AMBIENT_R = 16; const AMBIENT_N = [0, 18, 36];
  let ambientState = null; let ambientAll = null; /* (N3: a festival's own fall -- petals, leaves or snow over the whole island; null: by each zone's season) */
  function ambient(parent) {
    if (ambientState) return;
    ambientState = { kinds: {}, emitters: [], time: 0, counts: {} };
    for (const [season, id] of Object.entries(AMBIENT)) {
      const hit = P.pick(registry, id, off, null); if (!hit) continue;
      cache.get(hit.entry.url).then((gltf) => {
        if (disposed || !gltf?.animations?.length) return;
        let mesh = null; gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; }); if (!mesh) return;
        const clip = gltf.animations[0];
        const track = (end) => clip.tracks.find((t) => t.name.endsWith(end))?.createInterpolant() || null;
        const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, AMBIENT_N[2]); im.count = 0; im.frustumCulled = false; im.castShadow = false; parent.add(im);
        const k = hit.entry.scale ?? 1;
        ambientState.kinds[season] = { im, k, local: mesh.matrix.clone(), dur: clip.duration, pos: track('.position'), rot: track('.quaternion'), scl: track('.scale') };
        shown[hit.id] = 'model';
      }).catch((error) => onError(hit.id, error));
    }
  }
  const fq = new THREE.Quaternion(); const fp = new THREE.Vector3(); const fs = new THREE.Vector3(); const fm = new THREE.Matrix4(); const fw = new THREE.Matrix4();
  function respawn(e, x, z) {
    const a = Math.random() * Math.PI * 2; const r = 2 + Math.random() * AMBIENT_R;
    e.x = x + Math.cos(a) * r; e.z = z + Math.sin(a) * r; e.y = T ? T.heightAt(e.x, e.z) : 0; e.ry = Math.random() * Math.PI * 2;
    e.season = ambientAll || (T ? lookOf(T.seasonZoneAt(e.x, e.z)) : null); e.phase = Math.random() * 10; e.last = -1; e.born = ambientState.time;
  }
  function tickAmbient(dt, x, z) {
    const st = ambientState; if (!st) return;
    st.time += dt;
    const n = AMBIENT_N[quality] ?? AMBIENT_N[2];
    while (st.emitters.length < n) { const e = {}; respawn(e, x, z); st.emitters.push(e); }
    const counts = {};
    for (const k of Object.values(st.kinds)) k.im.count = 0;
    for (let i = 0; i < n; i += 1) {
      const e = st.emitters[i]; const k = st.kinds[e.season];
      if (!k) { if (st.time - e.born > 4) respawn(e, x, z); continue; } // nothing falls here: look again in a while
      const t = (st.time + e.phase) % k.dur;
      if (t < e.last || Math.hypot(e.x - x, e.z - z) > AMBIENT_R * 1.4) { respawn(e, x, z); continue; }
      e.last = t;
      if (k.pos) fp.fromArray(k.pos.evaluate(t)); else fp.set(0, 0, 0);
      if (k.rot) fq.fromArray(k.rot.evaluate(t)); else fq.identity();
      if (k.scl) fs.fromArray(k.scl.evaluate(t)); else fs.set(1, 1, 1);
      fw.makeTranslation(e.x, e.y, e.z).multiply(fm.makeRotationY(e.ry)).multiply(fm.makeScale(k.k, k.k, k.k)).multiply(fm.compose(fp, fq, fs)).multiply(k.local);
      k.im.setMatrixAt(k.im.count, fw); k.im.count += 1; counts[e.season] = (counts[e.season] || 0) + 1;
    }
    for (const k of Object.values(st.kinds)) k.im.instanceMatrix.needsUpdate = true;
    st.counts = counts;
  }
  // each frame: the one-off clips and the falling flakes
  function tick(dt, x, z, reduceMotion = false, inRoom = false) {
    for (const c of creatures) { if (c.gone) { c.mixer?.stopAllAction(); creatures.delete(c); } else if (!(c.pauseHidden && c.root && !c.root.visible) && c.mixer) { c.beforeMix?.(); c.mixer.update(dt); c.afterMix?.(); } } /* (D 에셋 166: the tigers' bones put back before and kept after) */ // B 47 반려동물 (383 Codex 371~380 #18: a creature that asks -- the tigers -- rests its mixer while hidden)
    for (let i = playing.length - 1; i >= 0; i -= 1) {
      const p = playing[i]; p.t += dt; p.mixer.update(dt);
      p.root.getWorldPosition(at); const below = at.y < p.holder.position.y;
      if (p.below !== null && below !== p.below) p.onCross?.(at.clone());
      p.below = below;
      if (p.t >= p.dur) { p.mixer.stopAllAction(); p.mixer.uncacheRoot(p.object); p.holder.parent?.remove(p.holder); playing.splice(i, 1); }
    }
    if (reduceMotion && ambientState) { for (const k of Object.values(ambientState.kinds)) k.im.count = 0; ambientState.counts = {}; }
    else tickAmbient(dt, x, z);
    const fms = (dt * 1000) / fadeSlow; wearLod(x, z, fms); lodLevels(x, z, fms, inRoom); stepFades(fms);
  }
  // v1.10.290: the copies on their way between High and Low, a step each frame (their squares drawn again only then)
  let fading = 0;
  // (v1.10.316 렉 줄이기 2차 ⑤: only the squares with a copy on its way -- not every square of every batch each frame)
  const fadingCells = new Set();
  function stepFades(ms) {
    let n = 0;
    for (const p of fadingCells) {
      if (!p.moving?.size || !p.groups.size) { fadingCells.delete(p); continue; } // (done, or its batch laid out anew)
      for (const i of p.moving) { p.share[i] = P.fadeStep(p.share[i], p.flags[i] === 1, ms); if (p.share[i] === p.flags[i]) p.moving.delete(i); }
      fill(p, !p.moving.size); n += p.moving.size; if (!p.moving.size) fadingCells.delete(p); // (fill: each square its own matrix since 313 A1)
    }
    for (const l of lods) if (l.userData.lodRun) n += 1; for (const w of wearing) if (w.run) n += 1; fading = n; /* (1.10.352 ⑨: no arrays made each frame) */
  }
  // an LOD object's level by my distance (the batches' band back toward the nearer one); a change cross-fades both levels
  // (1.10.352 무게 ④ gpu-weak-audit: the 351 LOD objects' distances read only when I moved past 1 m or 0.2 s went by -- between, only
  // the ones fading or new)
  const lodFull = { x: Infinity, z: Infinity, t: 0 };
  function lodLevels(x, z, ms, inRoom = false) {
    /* (387 P3 ⑤: in a room the island's are put away -- all read again once a second only, not each metre walked or 0.2 s; a room's own come and go in it at that pace) */
    const now = performance.now(); const full = inRoom ? now - lodFull.t > 1000 || Math.hypot(x - lodFull.x, z - lodFull.z) > 30 : Math.hypot(x - lodFull.x, z - lodFull.z) > 1 || now - lodFull.t > 200; if (full) { lodFull.x = x; lodFull.z = z; lodFull.t = now; }
    for (const lod of lods) {
      if (!lod.parent) continue;
      if (!full && !lod.userData.lodRun && lod.userData.lodAt !== undefined) continue;
      const lv = lod.levels; if (lv.length < 2) continue;
      lod.getWorldPosition(placeOf); const d = Math.hypot(placeOf.x - x, placeOf.z - z); const cur = lod.userData.lodAt; let want = 0;
      for (let k = 1; k < lv.length; k += 1) { if (d >= (cur !== undefined && cur >= k ? lv[k].distance / P.HIGH_BAND : lv[k].distance)) want = k; else break; }
      if (cur === undefined) { lv.forEach((l, k) => { l.object.visible = k === want; }); lod.userData.lodAt = want; continue; }
      let run = lod.userData.lodRun;
      if (run && want !== run.to) { if (want === run.from) { run = lod.userData.lodRun = { ...run, from: run.to, to: run.from, f: 1 - run.f, a: run.b, b: run.a }; } else { swapOut([...run.a, ...run.b]); lv[run.from].object.visible = false; lod.userData.lodAt = run.to; run = lod.userData.lodRun = null; } }
      if (!run && want !== lod.userData.lodAt) {
        const from = lod.userData.lodAt; const A = meshesIn(lv[from].object); const B = meshesIn(lv[want].object);
        if (!fadeOn || ![...A, ...B].every((o) => fadeable(o.material))) { lv[from].object.visible = false; lv[want].object.visible = true; lod.userData.lodAt = want; continue; }
        run = lod.userData.lodRun = { from, to: want, f: 0, a: swapIn(A), b: swapIn(B) }; lv[want].object.visible = true; fadeStarts += 1;
      }
      if (!run) continue;
      run.f = P.fadeStep(run.f, true, ms); shareTo(run.b, Math.max(run.f, 1e-4)); shareTo(run.a, -run.f);
      if (run.f >= 1) { swapOut([...run.a, ...run.b]); lv[run.from].object.visible = false; lod.userData.lodAt = run.to; lod.userData.lodRun = null; }
    }
  }
  const setFade = (on, slow = 1) => { fadeOn = Boolean(on); fadeSlow = Math.max(1, Number(slow) || 1); };

  // A character: the rigged model goes under c.root (the name tag and chat bubble stay), the procedural body is
  // hidden, and plaza-scene's animate() hands the drawn speed to c.anim (Idle/Walk/Run cross-fades) instead of
  // swinging the procedural joints. One model per character, no LOD (a rig's clips bind to one copy of the bones).
  function dress(ids, c) {
    const hit = P.pick(registry, ids, off, null); if (!hit) return; // characters have no season
    c.assetPending = hit.id; shown[hit.id] = 'loading';
    // v1.10.80 `motions`: a whole character on the common rig moved by the common motion files (the farmer)
    const base = hit.entry.motions ? registry['character.base'] : null; const preset = base ? hit.entry.preset || null : null; /* (1.10.328 주민 성격별 동작, assets 123: its own idle and gaits, their speeds at its size) */
    const clipUrls = [...new Set(Object.values({ ...(base?.clips || {}), ...(preset?.clips || {}) }))]; /* (392 A: a preset's file of a common name in its place -- not both fetched, two clips of one name) */
    // (F3 배회 주민, 2026-10-24: a whole character with a Low file -- the islanders, 31k triangles each -- has both: the Low
    // file's meshes bound by joint name to the High one's bones, one mixer for both, the pair switched by distance as a
    // worn character's (wearLod; a phone's lower tier sooner); a rigged model's two copies cannot be a THREE.LOD)
    const lowUrl = hit.entry.motions ? hit.entry.lowUrl : null;
    Promise.all([cache.get(hit.entry.url), lowUrl ? cache.get(lowUrl).catch(() => null) : null, ...clipUrls.map((url) => cache.get(url))]).then(([gltf, lowGltf, ...motions]) => { // (Codex 검토 #10: a Low that fails -- the High alone)
      if (disposed || c.assetPending !== hit.id || !c.root.parent) return;
      if (!gltf) { shown[hit.id] = 'procedural'; return; }
      const object = instance(gltf, hit.entry);
      if (lowGltf) {
        const bones = new Map(); let rootBone = null; const high = []; const low = [];
        object.updateMatrixWorld(true); object.traverse((o) => { if (o.isBone) { bones.set(o.name, o); if (!o.parent?.isBone) rootBone = o; } if (o.isSkinnedMesh) high.push(o); });
        const copy = cloneObject(lowGltf.scene); copy.updateMatrixWorld(true); const meshes = []; copy.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
        for (const m of meshes) {
          const skeleton = new THREE.Skeleton(m.skeleton.bones.map((b) => bones.get(b.name)), m.skeleton.boneInverses.map((x) => x.clone()));
          if (skeleton.bones.some((b) => !b)) { low.length = 0; break; } // (another rig: the High one alone, as before)
          const bindMatrix = m.bindMatrix.clone(); m.removeFromParent(); rootBone.parent.add(m); m.bind(skeleton, bindMatrix);
          m.frustumCulled = false; m.castShadow = true; depthOf(m); m.visible = false; low.push(m);
        }
        if (low.length) { const rec = { c, high, low, isHigh: true }; wearing.push(rec); c.wearRec = rec; for (const m of high) m.userData.lod = 'high'; for (const m of low) m.userData.lod = 'low'; } /* (v1.10.264: a face piece hidden stays hidden across the switch) */
      }
      // v1.10.264 주민 표정 (assets 102): an islander -- its person (the look without _work/_off), its pack fetched early, the
      // two whose tail or coat fills the back do 부끄러움 with their hands in front (emotes.json residentMotion)
      const who = /^character\.walker\.([a-z_]+?)(?:_(?:work|off))?$/.exec(hit.id)?.[1];
      c.walkerLook = hit.id.startsWith('character.walker.') ? hit.id.slice(17) : null; /* (404 A: whose hand-held to put away, by look) */
      if (who && registry[`npc_face.${who}`]?.url) { c.npcPerson = who; c.wearRec ||= { isHigh: true, high: [], low: [] }; cache.get(registry[`npc_face.${who}`].url).catch(() => {}); }
      if (/^character\.walker\.(hangyeol_(work|off)|isol)$/.test(hit.id)) c.shyFront = true;
      c.walkerLook = /^character\.walker\.(.+)$/.exec(hit.id)?.[1] || null; /* (1.10.336: its look, for the Christmas pieces) */
      /* (D 문제 기록 8c44250e 「빛나가 둥둥 떠서 귀신처럼」: assets 151's Photo files carry Dreamy's names inside (Idle_Photo.glb -> Idle_Dreamy, Run_Photo.glb ->
         Run) -- looked up as Idle_Photo, nothing played and 빛나 glided. Each file's clip named by the key it was asked for) */
      const keyOf = new Map(Object.entries({ ...(base?.clips || {}), ...(preset?.clips || {}) }).map(([name, url]) => [url, name]));
      const clips = base ? motions.map((m, i) => { const a = m?.animations?.[0]; const name = keyOf.get(clipUrls[i]); if (!a || !name || a.name === name) return a; const named = a.clone(); named.name = name; return named; }).filter(Boolean) : gltf.animations;
      const anim = P.createAnimator(THREE, object, clips, base ? { ...base.animations, ...(preset?.animations || {}) } : hit.entry.animations || {}, { walkSpeed, speeds: preset?.speeds || (base || hit.entry).speeds, rates: preset?.rates || base?.rates, armDrop: ARM_DROP[who] || 0 });
      c.assetRoot = object; c.anim = anim; c.root.add(object); c.body.visible = false; invalidateOcclusion(c.root); shown[hit.id] = 'model';
    }).catch((error) => { shown[hit.id] = 'procedural'; onError(hit.id, error); });
  }

  // v1.10.30 공통 캐릭터: a character put together from the common-rig body (`character.base`) and wardrobe parts
  // (`plan` from island-assets wardrobeOf: { parts: [ids], colors: { id: { material: colour } }, tint: { material: colour } }).
  // The body is cloned with its own skeleton (SkeletonUtils); every part's skinned meshes -- High and Low files alike --
  // are bound to that same skeleton by joint name (each keeps its own inverse binds and bind matrix), so one
  // AnimationMixer moves everything and a High/Low switch keeps the motion, the sockets and what is worn. Materials are
  // cloned per character before any colour goes on (a dye or a keeper's colours never reach anyone else); a part's
  // dye goes on its dye material only. The clips come from the motion files (one clip each, the same rig).
  // v1.10.32: a material is shared by every character that wears it in the same colours (only a dye or a keeper's own
  // colours make a copy of its own), counted, and freed with the last one; the geometry of a part is shared as loaded,
  // or -- when a combination asks a part to give way (P.fitWardrobe) -- one fitted copy per file and combination.
  const wearMats = new Map(); // key -> { key, material, refs }
  // v1.10.37 원거리 플레이어 가시성: a player's own materials are not faded by the fog (`clear`), so someone walking far
  // off shows from a high or open place; what stands in front still hides them (depth), the islanders fade as before
  function wearMaterial(source, want, clear = false) {
    const key = `${source.uuid}|${want || ''}|${clear ? 'clear' : ''}`;
    let rec = wearMats.get(key);
    if (!rec) { const material = P.tintMaterial(THREE, source, want); if (clear) material.fog = false; made.push(material); rec = { key, material, refs: 0 }; wearMats.set(key, rec); }
    rec.refs += 1; return rec;
  }
  function dropMaterial(rec) {
    rec.refs -= 1; if (rec.refs > 0) return;
    wearMats.delete(rec.key); rec.material.dispose(); const k = made.indexOf(rec.material); if (k >= 0) made.splice(k, 1);
  }
  // a skinned mesh's vertices in the rig's rest space (its file's own pose: the bones as loaded, its inverse binds and
  // bind matrix -- a quantized file's dequantizing scale is in there too), and back
  const restMatrix = (mesh) => new THREE.Matrix4().multiplyMatrices(mesh.skeleton.bones[0].matrixWorld, mesh.skeleton.boneInverses[0]).multiply(mesh.bindMatrix);
  const restCache = new Map(); // geometry uuid -> rest positions
  function restOf(mesh) {
    const key = mesh.geometry.uuid;
    if (!restCache.has(key)) {
      const attr = mesh.geometry.attributes.position; const M = restMatrix(mesh); const v = new THREE.Vector3(); const out = new Float32Array(attr.count * 3);
      for (let i = 0; i < attr.count; i += 1) { v.fromBufferAttribute(attr, i).applyMatrix4(M); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
      restCache.set(key, out);
    }
    return restCache.get(key);
  }
  // v1.10.93 체형 (사용자 2026-10-18 「동물의 숲 DS 정도의 인상」, 시안 v2): the same narrowing on the body and on everything
  // worn over it, so every outfit follows -- in the bind pose, each vertex of an arm or a leg drawn toward its bone's axis
  // (by how much it is skinned to the limb, one field across elbow and knee), the trunk narrowed (Hips·Spine·Chest weight,
  // between the hips and the shoulders); head, hands and feet as they are. `slim` = { width, depth, arm, leg } (1 = as made).
  const slimOf = new Map(); // `${geometry uuid}|${slim}` -> geometry
  function slimmedGeometry(mesh, slim) {
    if (!slim || !mesh.isSkinnedMesh || !mesh.geometry.attributes.skinIndex) return mesh.geometry;
    const key = `${mesh.geometry.uuid}|${slim.width},${slim.depth},${slim.arm},${slim.leg},${slim.hand},${slim.foot}`;
    if (slimOf.has(key)) return slimOf.get(key);
    const g = mesh.geometry; const rest = restOf(mesh); const si = g.attributes.skinIndex; const sw = g.attributes.skinWeight;
    mesh.updateMatrixWorld(true);
    const ends = Object.fromEntries(mesh.skeleton.bones.filter((b) => /^(Hand|Foot)/.test(b.name)).map((b) => [b.name, b.getWorldPosition(new THREE.Vector3())])); // hands and feet drawn in round their own joint
    const chains = []; mesh.skeleton.bones.forEach((bone) => { if (!/^(UpperArm|LowerArm|UpperLeg|LowerLeg)/.test(bone.name)) return; const child = bone.children.find((b) => b.isBone); if (!child) return; const start = bone.getWorldPosition(new THREE.Vector3()); chains.push({ start, axis: child.getWorldPosition(new THREE.Vector3()).sub(start), arm: /Arm/.test(bone.name) }); });
    const names = mesh.skeleton.bones.map((b) => b.name); const v = new THREE.Vector3(); const out = new Float32Array(rest.length); const smooth = THREE.MathUtils.smoothstep;
    for (let i = 0; i < rest.length / 3; i += 1) {
      v.fromArray(rest, i * 3); let trunk = 0; let aw = 0; let lw = 0; let end = null; let ew = 0;
      for (let k = 0; k < 4; k += 1) { const name = names[si.getComponent(i, k)] || ''; const w = sw.getComponent(i, k); if (/^(Hips|Spine|Chest)$/.test(name)) trunk += w; if (/^(UpperArm|LowerArm)/.test(name)) aw += w; if (/^(UpperLeg|LowerLeg)/.test(name)) lw += w; if (ends[name] && w > ew) { ew = w; end = name; } }
      if (end && ew > 0.5) { const o = ends[end]; const s = /^Hand/.test(end) ? slim.hand ?? 1 : slim.foot ?? 1; v.x = o.x + (v.x - o.x) * s; v.z = o.z + (v.z - o.z) * s; if (/^Hand/.test(end)) v.y = o.y + (v.y - o.y) * s; v.toArray(out, i * 3); continue; } // (a foot keeps its sole where it stands)
      trunk *= v.y > 1.4 || v.y < 0.48 ? 0 : smooth(v.y, 0.48, 0.62) * (1 - smooth(v.y, 1.25, 1.4));
      const isArm = aw > lw; const limb = Math.min(1, (isArm ? aw : lw) * 2);
      if (limb > 0.01) { let best = null; let bd = Infinity; for (const ch of chains) { if (ch.arm !== isArm || Math.sign(ch.start.x) !== Math.sign(v.x)) continue; const t = THREE.MathUtils.clamp(v.clone().sub(ch.start).dot(ch.axis) / ch.axis.lengthSq(), 0, 1); const p = ch.start.clone().addScaledVector(ch.axis, t); const d = p.distanceToSquared(v); if (d < bd) { bd = d; best = p; } }
        if (best) { v.lerp(best, (1 - (isArm ? slim.arm : slim.leg)) * limb); trunk *= 1 - limb; } }
      v.x *= 1 + (slim.width - 1) * trunk; v.z *= 1 + (slim.depth - 1) * trunk; v.toArray(out, i * 3);
    }
    const back = restMatrix(mesh).invert(); const arr = new Float32Array(out.length);
    for (let i = 0; i < arr.length; i += 3) { v.set(out[i], out[i + 1], out[i + 2]).applyMatrix4(back); arr[i] = v.x; arr[i + 1] = v.y; arr[i + 2] = v.z; }
    const made1 = new THREE.BufferGeometry(); for (const [name, attr] of Object.entries(g.attributes)) if (name !== 'normal') made1.setAttribute(name, attr);
    made1.setAttribute('position', new THREE.BufferAttribute(arr, 3)); if (g.index) made1.setIndex(g.index); made1.computeVertexNormals();
    made.push(made1); slimOf.set(key, made1); return made1;
  }
  const drapeOf = new Map(); // (564) a new body's url -> its own depth maps; with an outfit's -> how far that stands out (asset-pipeline drapeOver)
  const fittedOf = new Map(); // `${geometry uuid}|${ops}` -> geometry
  function fittedGeometry(mesh, ops) {
    const key = `${mesh.geometry.uuid}|${JSON.stringify(ops)}`;
    if (!fittedOf.has(key)) {
      const g = mesh.geometry; const index = g.index ? Array.from(g.index.array) : null;
      const done = P.applyFit(restOf(mesh), index, ops);
      const out = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(g.attributes)) out.setAttribute(name, attr); // shared, but for a moved position
      if (done.pos) {
        const back = restMatrix(mesh).invert(); const v = new THREE.Vector3(); const arr = new Float32Array(done.pos.length);
        for (let i = 0; i < arr.length; i += 3) { v.set(done.pos[i], done.pos[i + 1], done.pos[i + 2]).applyMatrix4(back); arr[i] = v.x; arr[i + 1] = v.y; arr[i + 2] = v.z; }
        out.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      }
      if (done.index || index) out.setIndex(done.index || index);
      made.push(out); fittedOf.set(key, out);
    }
    return fittedOf.get(key);
  }
  const wearing = []; // characters with a High/Low pair: { c, high: [meshes], low: [meshes], isHigh }
  // Complete identities keep their own bones. Only Low meshes bind to the same character's High bones.
  // Ordinary skin/eye/hair/dye colors never replace a character's fixed face or exterior.
  function wearNative(c, plan, base, native) {
    const token = {}; c.assetPending = token; shown[native.id] = 'loading';
    const mats = []; let installed = false; let stagedObject = null; let stagedAnim = null;
    const urls = [native.entry.url, native.entry.lowUrl, ...Object.values(base.entry.clips || {})].filter(Boolean);
    Promise.all(urls.map(url => cache.get(url))).then(loaded => {
      if (disposed || c.assetPending !== token || !c.root.parent) return;
      const byUrl = new Map(urls.map((url, i) => [url, loaded[i]]));
      if (!byUrl.get(native.entry.url) || !byUrl.get(native.entry.lowUrl)) {
        shown[native.id] = 'procedural'; wear(c, { ...plan, transformation: null }); return;
      }
      const object = cloneObject(byUrl.get(native.entry.url).scene); stagedObject = object; place(object, native.entry);
      const norm = name => name.replace(/[. _]/g, '');
      const bones = new Map(); object.traverse(o => { if (o.isBone) bones.set(norm(o.name), o); });
      const high = []; const low = [];
      const prepare = (mesh) => {
        mesh.frustumCulled = false; mesh.castShadow = true; depthOf(mesh);
        const list = [].concat(mesh.material).map(source => { const rec = wearMaterial(source, null, c.player); mats.push(rec); return rec.material; });
        mesh.material = Array.isArray(mesh.material) ? list : list[0];
      };
      object.traverse(o => { if (o.isSkinnedMesh) { prepare(o); high.push(o); } });
      if (!high.length) throw new Error(`native character has no skinned meshes: ${native.id}`);
      const lowCopy = cloneObject(byUrl.get(native.entry.lowUrl).scene); lowCopy.updateMatrixWorld(true);
      const lowMeshes = []; lowCopy.traverse(o => { if (o.isSkinnedMesh) lowMeshes.push(o); });
      for (const mesh of lowMeshes) {
        const bound = mesh.skeleton.bones.map(b => bones.get(norm(b.name)));
        if (bound.some(b => !b)) throw new Error(`native Low rig mismatch: ${native.id}`);
        const bind = mesh.bindMatrix.clone(); const inverse = mesh.skeleton.boneInverses.map(m => m.clone());
        mesh.removeFromParent(); object.add(mesh); mesh.bind(new THREE.Skeleton(bound, inverse), bind); prepare(mesh); low.push(mesh); mesh.visible = false;
      }
      if (!low.length) throw new Error(`native Low character has no skinned meshes: ${native.id}`);
      const clips = Object.values(base.entry.clips || {}).map(url => byUrl.get(url)?.animations?.[0]).filter(Boolean)
        .map(clip => globalThis.CharacterTransformations.retargetClip(clip, native.entry.nativeRig, undefined, bones));
      const anim = P.createAnimator(THREE, object, clips, { ...(base.entry.animations || {}), ...(c.animNames || {}) }, { walkSpeed, speeds: base.entry.speeds, rates: base.entry.rates });
      stagedAnim = anim;
      const carryClip = clips.find(clip => clip.name === base.entry.animations?.carry);
      const arms = (carryClip?.tracks || []).filter(t => /^(Shoulder|UpperArm|LowerArm|Hand).*\.quaternion$/.test(t.name))
        .map(t => [bones.get(norm(t.name.replace(/\.quaternion$/, ''))), t.createInterpolant(), new THREE.Quaternion()]).filter(([bone]) => bone);
      const update = anim.update.bind(anim); let carrying = false;
      const hips = bones.get('Hips'); const hipAt = new THREE.Vector3(); const originY = object.position.y;
      const syncSeat = () => {
        if (!c.tailTucked || !hips) { object.position.y = originY + (c.seatLift || 0); return; } /* (seatLift: in the batmobile's seat -- put back to 0 every frame, he sank 10 cm into it: 영웅 검토 #9) */
        object.updateWorldMatrix(true, true); hips.getWorldPosition(hipAt); object.worldToLocal(hipAt);
        object.position.y = originY + globalThis.CharacterTransformations.seatOffset(native.entry.nativeRig, hipAt.y) * object.scale.y;
      };
      anim.update = (dt, speed, options) => {
        if (carrying) { for (const [bone, , kept] of arms) bone.quaternion.copy(kept); carrying = false; }
        update(dt, speed, options);
        if (c.carrying && !['Nod', 'Clap', 'Bow', 'PickFruit'].includes(anim.clip)) {
          for (const [bone, pose, kept] of arms) { kept.copy(bone.quaternion); bone.quaternion.fromArray(pose.evaluate(0)); } carrying = true;
        }
        syncSeat();
      };
      c.tuckTail = on => { c.tailTucked = Boolean(on); syncSeat(); }; // native tails move with the character's own hips/rest
      if (c.tailTucked) { if (!c.noTuck || !anim.loop('rideLook')) anim.loop('sitIdle'); }
      c.assetRoot = object; c.anim = anim; c.wearMats = mats; c.wornColors = {}; c.fitted = {};
      c.transformation = native.entry.character; c.transformationMode = native.entry.transformationMode;
      c.transformationRig = native.entry.nativeRig; c.nativeRig = native.entry.nativeRig.id; c.wardrobe = plan.parts.slice();
      c.root.add(object); c.body.visible = false; invalidateOcclusion(c.root); shown[native.id] = 'model';
      c.root.updateMatrixWorld(true); const toRoot = c.root.matrixWorld.clone().invert(); const top = new THREE.Box3();
      for (const mesh of high) { mesh.skeleton.update(); mesh.computeBoundingBox(); top.union(mesh.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld))); }
      if (Number.isFinite(top.max.y) && top.max.y > .5) { c.headTop = top.max.y; c.onWorn?.(); }
      for (const rec of Object.values(c.holding || {})) if (rec.object) seat(c, rec);
      wearing.push({ c, high, low, isHigh: true });
      installed = true;
    }).catch(error => {
      if (!installed) {
        stagedObject?.removeFromParent(); stagedAnim?.dispose?.();
        if (c.assetRoot === stagedObject) { c.assetRoot = null; c.anim = null; c.wearMats = []; c.transformation = null; c.transformationMode = null; c.transformationRig = null; c.nativeRig = null; c.body.visible = true; }
        for (const rec of mats) dropMaterial(rec);
      }
      onError(native.id, error);
      if (!disposed && c.assetPending === token && c.root.parent) { shown[native.id] = 'procedural'; wear(c, { ...plan, transformation: null }); }
    });
  }
  /* (#782: the new body comes in 28 pieces so that an outfit can hide the ones under it -- the shown ones of one material drawn as one mesh again (17 of
     skin), its geometry kept by which they are and shared by everyone dressed so; the body's own file, so the same attributes and one skeleton) */
  const joined = new Map(); // body url | material | piece names -> geometry
  function joinPieces(list, url) {
    const groups = new Map(); const out = [];
    for (const o of list) { const k = Array.isArray(o.material) ? o.uuid : o.material.uuid; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); }
    for (const group of groups.values()) {
      const [first, ...rest] = group; out.push(first); if (!rest.length) continue;
      const names = group.map((o) => o.userData.pieces[0]); const key = `${url}|${first.material.name}|${names.join()}`;
      if (!joined.has(key)) { const g = mergeGeometries(group.map((o) => o.geometry)); if (g) made.push(g); joined.set(key, g); }
      const geometry = joined.get(key); if (!geometry) { out.push(...rest); continue; } /* (not alike after all: drawn apart, as they were) */
      first.geometry = geometry; first.userData.pieces = names; for (const o of rest) o.removeFromParent();
    }
    return out;
  }
  const lifted = new Map(); /* (545: a shared clip for the new body -- one copy per clip and name) */
  function lifted226(a, name, lift) { /* (#777 review P3: kept by the file's own clip -- its uuid -- so a new wear finds the copy made before) */
    const k = `${a.uuid}|${name}|${lift}`; if (lifted.has(k)) return lifted.get(k);
    /* (총괄 12-21 급함: the shared clips were made for the old body -- front -z, L -x; the new one faces +z, L +x -- each turned 180 degrees round Y:
       a turn (x, y, z, w) to (-x, y, -z, w), a place's x and z the other way) */
    const b = a.clone(); b.name = name; if (lift) for (const t of b.tracks) { const v = t.values;
      if (t.name.endsWith('.quaternion')) for (let i = 0; i < v.length; i += 4) { v[i] = -v[i]; v[i + 2] = -v[i + 2]; }
      else if (t.name === 'Hips.position') for (let i = 0; i < v.length; i += 3) { v[i] *= -1.4; v[i + 1] = 0.81 + (v[i + 1] - 0.62) * 1.4; v[i + 2] *= -1.4; }
      else if (t.name.endsWith('.position')) for (let i = 0; i < v.length; i += 3) { v[i] = -v[i]; v[i + 2] = -v[i + 2]; } }
    lifted.set(k, b); return b;
  }
  function wear(c, plan) {
    let base = P.pick(registry, plan?.body226 ? (plan.body226 === 'female' ? 'character.player228' : 'character.player226') : plan?.body211 ? 'character.player211' : 'character.base', off, null); if (!base || !plan) return; /* (211: the new body, my screen only; 545: 226 · 228 the new default, by gender) */
    const parts = plan.parts.map((id) => P.pick(registry, id, off, null));
    if (parts.some((p) => !p)) return; // a part switched off: the procedural character stays
    const native = plan.transformation && P.pick(registry, plan.transformation, off, null);
    if (native && !off.includes(`character.transform.${native.entry.character}`)) {
      if (!native.entry.hero226) { wearNative(c, plan, base, native); return; }
      /* (562: a hero on the new body's bones -- the new body worn, its file the hero's; no clothes over the suit) */
      const own = P.pick(registry, 'character.player226', off, null); if (!own) return;
      base = { ...own, entry: { ...own.entry, url: native.entry.url, lowUrl: native.entry.lowUrl, scale: native.entry.scale } }; plan = { ...plan, parts: [], body226: 'male', hero: native.entry };
    }
    const token = {}; c.assetPending = token; shown['character.base'] = 'loading';
    // v1.10.79: the body worn under this outfit -- its own (운동복·후드), the bare one with no clothes, else the common one
    const clothed = parts.some((p) => ['outfit', 'top', 'bottom'].includes(p.entry.fit?.slot));
    const body = parts.map((p) => p.entry.body).find(Boolean) || (!clothed && base.entry.bare) || base.entry;
    c.bodyUrl = body.url;
    const urls = [body.url, body.lowUrl, ...parts.flatMap((p) => [p.entry.url, p.entry.lowUrl])].filter(Boolean);
    const clipUrls = Object.values(base.entry.clips || {});
    Promise.all([...urls, ...clipUrls].map((url) => cache.get(url))).then((loaded) => {
      if (disposed || c.assetPending !== token || !c.root.parent) return;
      const byUrl = new Map([...urls, ...clipUrls].map((url, i) => [url, loaded[i]]));
      const lost = urls.filter((url) => !byUrl.get(url));
      if (lost.length) { // a file failed: procedural -- the new body in the clothes that came, its own where one did not (#782)
        console.warn('wear: missing', lost); const came = plan.parts.filter((id, i) => [parts[i].entry, parts[i].entry.body].every((e) => !lost.includes(e?.url) && !lost.includes(e?.lowUrl)));
        if (plan.body226 && came.length < plan.parts.length) wear(c, { ...plan, parts: came, short: true /* (not all that is worn: tryOnShot) */ }); else if (plan.hero) wear(c, { ...plan, hero: null, transformation: null }); else shown['character.base'] = 'procedural'; return;
      }
      const object = cloneObject(byUrl.get(body.url).scene);
      place(object, base.entry);
      const bones = new Map(); let rootBone = null;
      object.traverse((o) => { if (o.isBone) { bones.set(o.name, o); if (!o.parent?.isBone) rootBone = o; } });
      const high = []; const low = []; const always = []; const mats = [];
      const worn = {}; // material name -> the colour put on it (tests)
      const own = (m, colors) => { // the shared material in the colours this character wants on it
        const list = [].concat(m.material).map((x) => { const want = colors?.[x.name] || plan.tint?.[x.name]; if (want) worn[x.name] = want; const rec = wearMaterial(x, want, c.player); mats.push(rec); return rec.material; });
        m.material = Array.isArray(m.material) ? list : list[0];
      };
      const meshesOf = (gltf) => { const copy = cloneObject(gltf.scene); copy.updateMatrixWorld(true); const list = []; copy.traverse((o) => { if (o.isSkinnedMesh) list.push(o); }); return list; };
      // what each part gives way to in this combination (asset-pipeline fitWardrobe), worked out on the High files
      /* (564: over an outfit on the new body, a necklace and a cape by how far it stands out of the body's own shirt -- one field a body and outfit) */
      const pieceOf = (o, top = null) => { let name = o.name; for (let p = o.parent; p && p !== top && (top || p.parent); p = p.parent) if (p.name) name = p.name; return name; }; /* (the body's piece a mesh is of: the name highest up, under the file's own root) */
      const triangles = (url, keep) => meshesOf(byUrl.get(url)).filter(keep).map((m) => ({ pos: restOf(m), index: m.geometry.index?.array || null }));
      const fits = plan.body226 ? P.fitWardrobe226(parts.map((p, i) => ({ id: plan.parts[i], fit: p.entry.fit || null })), (hide) => {
        const outfit = parts.find((p) => p.entry.fit?.slot === 'outfit').entry; const key = `${body.url}|${outfit.url}|${hide}`;
        if (!drapeOf.has(body.url)) drapeOf.set(body.url, P.drapeBody(triangles(body.url, (m) => /^(default_(top|bottom)|skin_(neck|chest|belly|hips))/.test(pieceOf(m)))));
        if (!drapeOf.has(key)) drapeOf.set(key, P.drapeOver(drapeOf.get(body.url), triangles(outfit.url, (m) => !hide.includes(m.material.name)))); return drapeOf.get(key);
      }) : P.fitWardrobe(parts.map((p, i) => ({ id: plan.parts[i], fit: p.entry.fit || null, pos: meshesOf(byUrl.get(p.entry.url)).flatMap((m) => Array.from(restOf(m))) })));
      const tails = []; // v1.10.46: seated, a tail is swept up against the back (c.tuckTail)
      const adopt = (gltf, colors, into, fit, slot = null, baked = false, id = null) => {
        const rigs = new Map(); /* (the file's skeleton -> the one on this body's bones: a part of five materials binds one, not five) */
        for (const m of meshesOf(gltf)) {
          if (id) m.userData.wearId = id; /* (v1.10.263: which part -- an expression hides the worn eyes and mouth) */
          if (fit?.hide.some((name) => [].concat(m.material).some((x) => x.name === name))) continue; // given way to a worn part
          if (!baked) m.geometry = slimmedGeometry(m, base.entry.slim); // v1.10.93 체형: every part narrowed as the body is (F1·F2: made so already)
          const sits = P.sitOps(slot, plan.body226, [].concat(m.material)[0]?.name); const sitGeometry = sits && fittedGeometry(m, [...(fit?.ops || []), ...sits]);
          if (fit?.ops.length) { const bare = m.geometry; m.geometry = fittedGeometry(m, fit.ops); if (fit.ops.some((op) => op.kind === 'cover')) { m.userData.bareHair = bare; m.userData.hatHair = m.geometry; } } /* (294 C: the hair uncut kept -- shown while the hat is put away) */
          if (sitGeometry) { m.userData.stand = m.geometry; m.userData.sit = sitGeometry; tails.push(m); }
          if (!rigs.has(m.skeleton)) rigs.set(m.skeleton, new THREE.Skeleton(m.skeleton.bones.map((b) => bones.get(b.name)), m.skeleton.boneInverses.map((x) => x.clone())));
          const skeleton = rigs.get(m.skeleton); if (skeleton.bones.some((b) => !b)) throw new Error(`rig mismatch: ${m.name}`);
          const bindMatrix = m.bindMatrix.clone(); m.removeFromParent(); rootBone.parent.add(m); m.bind(skeleton, bindMatrix);
          m.frustumCulled = false; m.castShadow = true; depthOf(m); own(m, colors); into.push(m);
        }
      };
      const lowBody = body.lowUrl ? byUrl.get(body.lowUrl) : null; const own1 = lowBody ? high : always; /* (구현 2, 12-22: a body without a Low file stays at every distance -- a Low part alone took it away) */
      const pieces = []; object.updateMatrixWorld(true); object.traverse((o) => { if (o.isSkinnedMesh) { if (!body.baked) o.geometry = slimmedGeometry(o, base.entry.slim); o.userData.pieces = [pieceOf(o, object)]; pieces.push(o); } }); // (v1.10.93 체형)
      /* (545 next: an outfit on the new body hides the body's pieces under it -- the default clothes and the skin there; three.js drops the dots of
         the names, a packed piece is a mesh under its named node, one of two materials a group under it) */
      const show226 = parts.flatMap((p) => p.entry.shows226 || []); /* (564: worn shoes take the outfit's own off -- the feet in them back) */
      const hide226 = new Set(parts.flatMap((p) => p.entry.hides226 || []).filter((n) => !show226.includes(n)).map((n) => n.replace(/\./g, '')));
      const kept = pieces.filter((o) => { if (hide226.has(o.userData.pieces[0])) { o.removeFromParent(); return false; } return true; });
      for (const o of base.entry.pieces ? joinPieces(kept, body.url) : kept) { o.frustumCulled = false; o.castShadow = true; depthOf(o); own(o, null); own1.push(o); }
      if (lowBody) adopt(lowBody, null, low, null, null, body.baked);
      let sleeve = null; // v1.10.228: the top's (or the outfit's) own colour, for the first person's cuff
      parts.forEach((p, i) => {
        const colors = plan.colors?.[plan.parts[i]]; const fit = fits[plan.parts[i]];
        const slot = p.entry.fit?.slot || null; const into = p.entry.lowUrl ? high : always; const from = into.length; const fromLow = low.length;
        adopt(byUrl.get(p.entry.url), colors, into, fit, slot, p.entry.baked, plan.parts[i]); // a part without a Low file shows at every distance
        for (const m of into.slice(from)) m.userData.wearSlot = p.entry.fit?.slot || null; /* (v1.10.285: which slot -- the hat put away in a taxi) */
        if (['outfit', 'top'].includes(p.entry.fit?.slot)) { const m = into.slice(from).flatMap((o) => [].concat(o.material)).find((x) => x.name !== 'skin' && x.color); if (m && (!sleeve || p.entry.fit.slot === 'outfit')) sleeve = `#${m.color.getHexString()}`; }
        if (p.entry.lowUrl) { adopt(byUrl.get(p.entry.lowUrl), colors, low, fit, slot, p.entry.baked, plan.parts[i]); for (const m of low.slice(fromLow)) m.userData.wearSlot = p.entry.fit?.slot || null; }
      });
      c.wearMats = mats; c.wornColors = worn; c.sleeve = sleeve; c.fitted = Object.fromEntries(Object.entries(fits).filter(([, f]) => f.ops.length || f.hide.length).map(([id, f]) => [id, f.ops.map((op) => op.kind).concat(f.hide.length ? ['hide'] : [])]));
      /* (545: the new body's own ten are named inside as their files (P226_Walk) -- each clip named by its key, as dress does; and its hips 0.81 m up,
         not the old 0.62 -- a shared clip's Hips track lifted and its legs' sway by 1.40 (0.685 / 0.49 m hips to foot), else the feet 19 cm in the ground) */
      const keyOf = new Map(Object.entries(base.entry.clips || {}).map(([name, url]) => [url, name])); const tall = Boolean(plan.body226);
      const clips = clipUrls.map((url) => { const a = byUrl.get(url)?.animations?.[0]; if (!a) return null; const name = keyOf.get(url) || a.name; const lift = tall && !/\/P226_/.test(url); return lift || a.name !== name ? lifted226(a, name, lift) : a; }).filter(Boolean);
      const anim = P.createAnimator(THREE, object, clips, { ...(base.entry.animations || {}), ...(c.animNames || {}) }, { walkSpeed, speeds: base.entry.speeds, rates: base.entry.rates }); // v1.10.41 c.animNames: a character's own idle (the mayor's GuardIdle)
      // (v1.10.79: the runtime arm tuck is gone -- the assets 36 clips hold the arms in themselves)
      // v1.10.32 운반: while `c.carrying`, the arms hold the thing in front -- CarryIdle's arms over whatever the legs do
      // (Idle, Walk, Run): after the frame's pose the shoulders, arms and hands take that clip's (it holds still); the
      // next frame first puts back what they had, so the tuck and the mixer go on as if nothing had been laid over them
      const carryClip = clips.find((clip) => clip.name === base.entry.animations?.carry);
      const carryArms = (carryClip?.tracks || []).filter((t) => /^(Shoulder|UpperArm|LowerArm|LowerArmTwist|Hand|Fingers|(Index|Middle|Ring|Pinky)[123]|Thumb[23]?)\.?[LR]\.quaternion$/ /* (12-21: the new body's twist and fingers too) */.test(t.name))
        .map((t) => [bones.get(t.name.replace(/\.quaternion$/, '')), t.createInterpolant(), new THREE.Quaternion()]).filter(([bone]) => bone);
      // 옷 뚫림 B (2026-10-21): in a long skirt or robe (fit.skirtArms) the upper arms turn out a little about the body's
      // forward axis -- walking a swinging hand passed through the skirt, seated the hands on the knees sank into it
      const SKIRT_SPREAD = { Walk: 4, SlowWalk: 4, Run: 4, SitDown: 12, SitIdle: 12 };
      const skirtArms = parts.some((p) => p.entry.fit?.skirtArms) ? [['UpperArmL', -1], ['UpperArmR', 1]].map(([n, side]) => [bones.get(n) || bones.get(n.replace(/([LR])$/, '.$1')), side]).filter(([bone]) => bone) : [];
      const pq = new THREE.Quaternion(); const turn = new THREE.Quaternion(); const forward = new THREE.Vector3(); const spreadKept = skirtArms.map(() => new THREE.Quaternion()); let spread = false;
      const play = anim.update.bind(anim); let laid = false;
      anim.update = (dt, speed) => {
        if (laid) { for (const [bone, , kept] of carryArms) bone.quaternion.copy(kept); laid = false; }
        if (spread) { skirtArms.forEach(([bone], i) => bone.quaternion.copy(spreadKept[i])); spread = false; }
        play(dt, speed);
        const posed = ['Nod', 'Clap', 'Bow', 'PickFruit'].includes(anim.clip);
        if (c.carrying && !posed && carryArms.length) { for (const [bone, held, kept] of carryArms) { kept.copy(bone.quaternion); bone.quaternion.fromArray(held.evaluate(0)); } laid = true; }
        const deg = !c.carrying && SKIRT_SPREAD[anim.clip];
        if (deg && skirtArms.length) {
          object.getWorldQuaternion(pq); forward.set(0, 0, 1).applyQuaternion(pq);
          skirtArms.forEach(([bone, side], i) => { spreadKept[i].copy(bone.quaternion); bone.parent.updateWorldMatrix(true, false); bone.parent.getWorldQuaternion(pq); turn.setFromAxisAngle(forward, side * deg * Math.PI / 180); bone.quaternion.premultiply(pq.clone().invert().multiply(turn).multiply(pq)); });
          spread = true;
        }
      };
      const drop = plan.body226 ? P.SEAT_DROP226[plan.body226] * object.scale.y + P.SEAT_UNDER * (object.scale.y - 1) /* (562: a hero is made bigger -- sat on the same seat) */ : 0; let down = 0; // (seated: the new body down onto the seat)
      c.tuckTail = (on) => { c.tailTucked = Boolean(on); object.position.y += down; down = on ? drop : 0; object.position.y -= down; for (const m of tails) m.geometry = on ? m.userData.sit : m.userData.stand; };
      c.tuckTail(c.tailTucked); // dressed while seated: tucked from the start
      if (c.tailTucked) { if (!c.noTuck || !anim.loop('rideLook')) anim.loop('sitIdle'); }
      c.assetRoot = object; c.anim = anim; c.root.add(object); c.body.visible = false; invalidateOcclusion(c.root); shown[native ? native.id : 'character.base'] = 'model';
      c.hero226 = Boolean(plan.hero); if (plan.hero) { c.transformation = plan.hero.character; c.transformationMode = plan.hero.transformationMode; }
      if (c.hatHidden) hat(c, true); /* (v1.10.285: dressed while in a taxi) */
      c.wardrobe = plan.parts.slice();
      // v1.10.35: how tall it stands with what it wears (the bind pose, a hat counted), for the name tag over its head
      c.root.updateMatrixWorld(true); const toRoot = c.root.matrixWorld.clone().invert(); const top = new THREE.Box3();
      for (const m of [...high, ...always]) { m.skeleton.update(); m.computeBoundingBox(); top.union(m.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, m.matrixWorld))); }
      if (Number.isFinite(top.max.y) && top.max.y > 0.5) { c.headTop = top.max.y; c.onWorn?.(); }
      for (const key of Object.keys(c.holding || {})) if (c.holding[key].object) seat(c, c.holding[key]); // a thing held before the model came: into its hands
      const rec = { c, high, low, isHigh: true }; if (low.length) { for (const m of low) m.visible = false; wearing.push(rec); }
      c.wearRec = rec; c.wearPlan = plan; c.faceParts = new Map(); c.faceOn = null; /* (v1.10.263: the expression parts, below) */
      if (!facesAsked && !plan.body226) { facesAsked = true; for (const [id, e] of Object.entries(registry)) if (/^wear\.(eyes|mouth)_x_/.test(id) && e?.url) cache.get(e.url).catch(() => {}); } /* (fetched once, early: the first feeling's face would come after its time) */
      for (const [list, k] of [[high, 'high'], [low, 'low'], [always, 'always']]) for (const m of list) m.userData.lod = k;
    }).catch((error) => { shown['character.base'] = 'procedural'; onError('character.base', error); });
  }
  // v1.10.263 감정 표현 (assets 101): an expression's eyes and mouth (`wear.eyes_x_*`, `wear.mouth_x_*`; null keeps that one)
  // worn a moment over the character's own -- the worn eyes (or the plain face's, as a worn eyes part takes its place) and
  // mouth hidden, the expression's bound to its bones, built once per character and shown again after; face(c, null) puts
  // its own back. The eyes take the character's eye colour; a character without the common rig's model is left as it is.
  // v1.10.264 주민 표정 (assets 102): an islander's expression -- the pieces of its pack (`npc_face.<person>`, the 12 named as
  // 101's, in its Head bone's space) cloned once onto that bone and shown, its own eyes or mouth (face_eyes_base,
  // face_mouth_base, High and Low) hidden while one is; want { eyes, mouth } in short names, a null keeps that one
  const ownVisible = (c, m) => (m.userData.lod === 'high' ? c.wearRec?.isHigh !== false : m.userData.lod === 'low' ? c.wearRec?.isHigh === false : true);
  function npcFace(c, want) {
    if (!c?.assetRoot) return false; c.npcWant = want || null;
    const entry = registry[`npc_face.${c.npcPerson}`]; if (!entry?.url) return false;
    cache.get(entry.url).then((gltf) => {
      if (disposed || !gltf || !c.assetRoot) return;
      if (c.npcBase?.root !== c.assetRoot) { /* (found once per model: a re-dress starts again) */
        const base = { root: c.assetRoot, eyes: new Set(), mouth: new Set() }; c.assetRoot.traverse((o) => { const m = /face_(eyes|mouth)_base/.exec(o.name); if (m) o.traverse((x) => { if (x.isMesh) base[m[1]].add(x); }); });
        c.npcBase = base; c.npcParts = new Map(); c.npcHead = c.assetRoot.getObjectByName('Head');
      }
      const w = c.npcWant; const names = w ? [w.eyes && `eyes_x_${w.eyes}`, w.mouth && `mouth_x_${w.mouth}`].filter(Boolean) : [];
      for (const n of names) if (!c.npcParts.has(n) && c.npcHead) { const node = gltf.scene.getObjectByName(n); if (node) { const copy = node.clone(); copy.traverse((x) => { x.frustumCulled = false; x.castShadow = false; for (const m of [].concat(x.material || [])) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; m.vertexColors = Boolean(x.geometry?.attributes.color); } }); /* (총괄 #414: 0.5~3 mm over the face -- drawn in front of it, not fighting it, farther off too; their own colours kept) */ c.npcHead.add(copy); c.npcParts.set(n, copy); } }
      for (const [n, o] of c.npcParts) o.visible = names.includes(n);
      for (const slot of ['eyes', 'mouth']) { const on = Boolean(w?.[slot]) && c.npcParts.has(`${slot}_x_${w[slot]}`); for (const m of c.npcBase[slot]) { if (on) { m.userData.faceHidden = true; m.visible = false; } else if (m.userData.faceHidden) { m.userData.faceHidden = false; m.visible = ownVisible(c, m); } } }
      c.faceOn = names.length ? names : null;
    }).catch((error) => onError(entry.url, error));
    return true;
  }
  // 1.10.336 주민 크리스마스 차림 (assets 138, resident-xmas-fits.js): an islander's hat, scarf or head things on its own Head / Neck
  // bones -- made once per model on its first `on` (the model's High and Low files, their meshes shared by everyone wearing them), the
  // Low ones shown while its body is on its Low copy; off hides them. -> whether its look has any
  function xmasDress(c, on) {
    const fits = globalThis.ResidentXmasFits?.LOOKS?.[c?.walkerLook]; if (!fits || !c.assetRoot) return false;
    if (c.xmasWear?.root !== c.assetRoot) {
      if (!on) return true; const w = { root: c.assetRoot, parts: [] }; c.xmasWear = w;
      Promise.all(fits.map(([m]) => { const e = registry[`xmas.resident.${m}`]; return e ? Promise.all([cache.get(e.url), e.low?.url ? cache.get(e.low.url).catch(() => null) : null]) : [null, null]; })).then((got) => {
        if (disposed || c.xmasWear !== w || c.assetRoot !== w.root) return;
        fits.forEach(([, bone, at, q, s], i) => {
          const b = w.root.getObjectByName(bone); if (!b) return;
          for (const [k, g] of [['high', got[i][0]], ['low', got[i][1]]]) { if (!g?.scene) continue; const o = g.scene.clone(); o.position.set(...at); o.quaternion.set(...q); o.scale.set(...s); o.traverse((x) => { if (x.isMesh) { x.castShadow = false; x.frustumCulled = false; } }); b.add(o); w.parts.push({ o, k }); }
        });
        showXmas(c);
      }).catch((error) => onError('xmas.resident', error));
    }
    c.xmasOn = Boolean(on); showXmas(c); return true;
  }
  function showXmas(c) { const w = c.xmasWear; if (!w) return; const high = c.wearRec?.isHigh !== false; const low = w.parts.some((p) => p.k === 'low'); for (const p of w.parts) p.o.visible = Boolean(c.xmasOn) && (p.k === 'high' ? high || !low : !high); }
  // v1.10.285 (사용자 「모자가 택시를 뚫고 올라와있어」): a hat put away from getting into a taxi to getting out -- mine and
  // everyone's; a character dressed meanwhile starts so (c.hatHidden, applied as its parts come in)
  function hat(c, off) {
    c.hatHidden = Boolean(off);
    c.assetRoot?.traverse((m) => { if (m.isMesh && m.userData.bareHair) m.geometry = off ? m.userData.bareHair : m.userData.hatHair; }); /* (294 C, 문제 기록 「대머리야」: the hair whole while the hat is away -- every screen) */
    c.assetRoot?.traverse((m) => { if (!m.isMesh || m.userData.wearSlot !== 'hat') return; if (off) { m.userData.faceHidden = true; m.visible = false; } else if (m.userData.faceHidden) { m.userData.faceHidden = false; m.visible = ownVisible(c, m); } });
  }
  // an islander's things in hand (its `held` material, asset 108: 반디's net, 콩이's jar...) put away during a gesture and back;
  // v1.10.280: not `equipment` -- that one has their hats, necks, flowers too, gone during an emote since 264
  function props(c, on) {
    c.assetRoot?.traverse((m) => { if (!m.isMesh || ![].concat(m.material).some((x) => x?.name === 'held')) return; if (!on) { m.userData.faceHidden = true; m.visible = false; } else if (m.userData.faceHidden) { m.userData.faceHidden = false; m.visible = ownVisible(c, m); } });
  }
  let facesAsked = false;
  // (Codex 261-270 #8) the character's own eyes or mouth hidden only under an expression part that is there -- one still
  // loading, or failed, leaves its own face
  function ownFace(c, want) {
    const showOwn = (m) => { m.userData.faceHidden = false; m.visible = m.userData.lod === 'high' ? c.wearRec.isHigh : m.userData.lod === 'low' ? !c.wearRec.isHigh : true; };
    const meshes = []; c.assetRoot.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
    const own = (slot) => (m) => m.userData.wearId && (slot === 'eyes' ? /^wear\.(eyes_(?!x_)|face_eyes_cheeks)/ : /^wear\.mouth_(?!x_)/).test(m.userData.wearId);
    for (const slot of ['eyes', 'mouth']) { const on = Boolean(want?.[slot]) && (c.faceParts.get(want[slot]) || []).length > 0; for (const m of meshes.filter(own(slot))) { if (on) { m.userData.faceHidden = true; m.visible = false; } else if (m.userData.faceHidden) showOwn(m); } }
  }
  function face(c, want) {
    if (c?.npcPerson) return npcFace(c, want && { eyes: want.eyes?.replace(/^wear\.eyes_x_/, '') || null, mouth: want.mouth?.replace(/^wear\.mouth_x_/, '') || null }); /* (v1.10.264: an islander's own pieces) */
    if (!c?.wearRec || !c.assetRoot || /\/player226\//.test(c.bodyUrl || '')) return false; /* (the new body: the old expression pieces came on the back of its head -- its own to come) */
    const ids = want ? [want.eyes, want.mouth].filter(Boolean) : []; c.faceOn = ids.length ? ids : null; c.faceWant = want || null;
    for (const [id, list] of c.faceParts) if (!ids.includes(id)) for (const m of list) m.visible = false;
    ownFace(c, want);
    for (const id of ids) {
      if (c.faceParts.has(id)) { for (const m of c.faceParts.get(id)) m.visible = true; continue; }
      const entry = registry[id]; if (!entry?.url) continue;
      const root = c.assetRoot; const parts = c.faceParts; parts.set(id, []); /* (Codex 261-270 #7: the model asked for -- a re-dress meanwhile drops this one) */
      const failed = () => { if (parts.get(id)?.length === 0) parts.delete(id); }; /* (#8: asked again, tried again) */
      cache.get(entry.url).then((gltf) => {
        if (disposed || c.assetRoot !== root || c.faceParts !== parts) return; if (!gltf) { failed(); return; }
        const bones = new Map(); let rootBone = null; c.assetRoot.traverse((o) => { if (o.isBone) { bones.set(o.name, o); if (!o.parent?.isBone) rootBone = o; } });
        const eyesOf = c.wearPlan?.parts?.find((p) => /^wear\.(eyes_|face_eyes_cheeks)/.test(p)); const colors = id.startsWith('wear.eyes_') ? c.wearPlan?.colors?.[eyesOf] : null;
        const copy = cloneObject(gltf.scene); copy.updateMatrixWorld(true); const list = []; copy.traverse((o) => { if (o.isSkinnedMesh) list.push(o); });
        const made = [];
        for (const m of list) {
          m.geometry = slimmedGeometry(m, registry['character.base']?.slim);
          const skeleton = new THREE.Skeleton(m.skeleton.bones.map((b) => bones.get(b.name)), m.skeleton.boneInverses.map((x) => x.clone())); if (skeleton.bones.some((b) => !b)) continue;
          const bindMatrix = m.bindMatrix.clone(); m.removeFromParent(); rootBone.parent.add(m); m.bind(skeleton, bindMatrix); m.frustumCulled = false; depthOf(m);
          const mats = [].concat(m.material).map((x) => { const r = wearMaterial(x, colors?.[x.name] || c.wearPlan?.tint?.[x.name], c.player); (c.wearMats ||= []).push(r); return r.material; }); m.material = Array.isArray(m.material) ? mats : mats[0];
          m.userData.expression = id; m.visible = Boolean(c.faceOn?.includes(id)); made.push(m); /* (loaded late: shown only if still wanted) */
        }
        parts.set(id, made); ownFace(c, c.faceWant);
      }).catch((error) => { failed(); onError(id, error); });
    }
    return true;
  }
  // High near the player, Low farther (the body's `near`, the same band as the nature), the mixer untouched
  const wpos = new THREE.Vector3();
  function wearLod(x, z, ms = 0) {
    const near = P.lodDistance(registry['character.base']?.near ?? 22, quality, true);
    for (let i = wearing.length - 1; i >= 0; i -= 1) {
      const w = wearing[i]; if (!w.c.root.parent || w.c.assetRoot === null) { if (w.run) swapOut([...w.run.a, ...w.run.b]); wearing.splice(i, 1); continue; }
      w.c.root.getWorldPosition(wpos);
      const high = P.highState(w.isHigh, Math.hypot(wpos.x - x, wpos.z - z), near);
      const show = () => { for (const m of w.high) m.visible = w.isHigh && !m.userData.faceHidden; for (const m of w.low) m.visible = !w.isHigh && !m.userData.faceHidden; }; /* (v1.10.263: an eye or mouth under an expression stays hidden) */
      if (high !== w.isHigh) {
        w.isHigh = high; /* (v1.10.290: both a moment, dithered -- the coming set +s, the going -s; turned back midway, from where it is) */
        if (w.run) w.run = { ...w.run, f: 1 - w.run.f, a: w.run.b, b: w.run.a };
        else if (fadeOn && w.high.length && w.low.length && [...w.high, ...w.low].every((m) => fadeable(m.material))) { const [go, come] = high ? [w.low, w.high] : [w.high, w.low]; w.run = { f: 0, a: swapIn(go), b: swapIn(come) }; fadeStarts += 1; for (const m of [...w.high, ...w.low]) m.visible = !m.userData.faceHidden; }
        else show();
      }
      if (w.run) { w.run.f = P.fadeStep(w.run.f, true, ms); shareTo(w.run.b, Math.max(w.run.f, 1e-4)); shareTo(w.run.a, -w.run.f); if (w.run.f >= 1) { swapOut([...w.run.a, ...w.run.b]); w.run = null; show(); } }
    }
  }

  // Before a character is thrown away: its copy goes, the shared geometry stays for the others.
  function release(c) {
    invalidateOcclusion(c.root);
    for (let i = wearing.length - 1; i >= 0; i -= 1) if (wearing[i].c === c) wearing.splice(i, 1);
    c.anim?.dispose(); if (c.assetRoot) c.root.remove(c.assetRoot);
    for (const rec of c.wearMats || []) dropMaterial(rec);
    for (const key of Object.keys(c.holding || {})) letGo(c, key);
    c.anim = null; c.assetRoot = null; c.assetPending = null; c.wardrobe = null; c.wearMats = null; c.fitted = null;
    c.transformation = null; c.transformationMode = null; c.transformationRig = null; c.nativeRig = null; c.hero226 = false; c.tuckTail = null; c.body.visible = true;
  }

  function setQuality(next) {
    quality = next; lastX = NaN;
    for (const lod of lods) for (const level of lod.levels) { const b = lodBase.get(level.object); level.distance = P.lodDistance(b?.d || 0, quality, b?.shadows); }
  }

  function dispose() {
    disposed = true;
    for (const p of playing.splice(0)) { p.mixer.stopAllAction(); p.holder.parent?.remove(p.holder); }
    for (const k of Object.values(ambientState?.kinds || {})) { k.im.parent?.remove(k.im); k.im.dispose(); }
    for (const rec of batches) clearBatch(rec);
    for (const rec of attaches) for (const g of (rec.object && fittedOwn.get(rec.object)) || []) g.dispose();
    for (const x of made) x.dispose();
    cache.clear((gltf) => gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const material of [].concat(o.material)) { for (const value of Object.values(material)) if (value?.isTexture) value.dispose(); material.dispose(); }
    }));
  }

  // v1.10.27: url = the model of the first copy's zone; zones = per zone (-1 the plaza) its season today, its file and
  // how many copies stand in it
  // v1.10.27/28: url = the model of the first copy's zone; zones = per zone (-1 the plaza) its season today, its High
  // and Low files and how many copies stand in it; near / far / procedural = copies drawn High / Low / procedural;
  // first = how the first copy (at) is drawn
  const batchDebug = () => batches.map((rec) => {
    const zones = {};
    for (const cell of rec.cells) zonesOf(cell).forEach((zone) => { zones[zone] ||= { look: lookOf(zone), url: rec.zoneUrls?.[zone] ?? null, low: rec.zoneLowUrls?.[zone] ?? null, copies: 0 }; zones[zone].copies += 1; });
    const p0 = rec.placed?.[0]; const firstZone = rec.cells[0] ? zonesOf(rec.cells[0])[0] : null; const g0 = p0?.groups.get(firstZone);
    const sum = (key) => (rec.placed ? rec.placed.reduce((n, p) => n + p[key], 0) : 0);
    return { ids: [].concat(rec.ids), url: rec.placed ? rec.zoneUrls?.[firstZone] ?? null : null, low: rec.placed ? rec.zoneLowUrls?.[firstZone] ?? null : null, zones,
      copies: rec.cells.reduce((n, c) => n + c.matrices.length, 0), squares: rec.cells.length, placed: Boolean(rec.placed),
      near: sum('near'), far: sum('far'), procedural: rec.placed ? sum('procedural') : rec.cells.reduce((n, c) => n + c.matrices.length, 0),
      parts: rec.placed ? [...(rec.placed.find((p) => p.groups.size)?.groups.values() || [])][0]?.high.length ?? 0 : 0,
      first: !g0 ? 'procedural' : p0.flags[0] === 1 || !g0.low ? 'high' : 'low',
      at: rec.cells[0]?.matrices[0] ? [rec.cells[0].matrices[0].elements[12], rec.cells[0].matrices[0].elements[14]] : null }; // one copy's place (tests)
  });
  const attachDebug = () => attaches.map((rec) => ({ ids: [].concat(rec.ids), zone: rec.zone, look: lookOf(rec.zone), url: rec.url, ...(rec.snowEntry ? { snow: rec.snow ? (rec.snow.visible ? rec.snow.userData.kind : 'hidden') : 'none' } : {}) }));
  return { ambientAll: (season) => { const next = AMBIENT[season] ? season : null; if (next === ambientAll) return; ambientAll = next; for (const e of ambientState?.emitters || []) e.born = -Infinity; } /* (N3: the falls restarted at once) */, seeHolders: () => seeHolders /* (398 결정 55) */, pending: () => Math.max(0, managerCount.started - managerCount.ended) + cache.pending() /* (368 로딩 안정화: models and their pictures still on the way) */, pendingSince: (mark) => cache.pending(mark) /* (387 P2: the models asked after mark() -- a model's own pictures are in once it is) */, mark: () => cache.mark(), ambientCounts: () => ambientState?.counts || {}, wearLodCounts: () => ({ high: wearing.filter((w) => w.isHigh).length, low: wearing.filter((w) => !w.isHigh).length }) /* (v1.10.213: the characters with a Low file, which copy shows) */, creature, setSwapMaterials: (map) => { Object.assign(swapMats, map || {}); } /* (1.10.377) */, attach, attachHome /* (452) */, detach, dress, wear, face, props, hat, xmasDress /* (1.10.336) */, release, batch, shownOf, refill, unbatch, hold, letGo, handOver, reseat, update, setDay, setNight, setQuality, setFade, once, ambient, tick, dispose, debug: () => ({ fade: { on: fadeOn, fading, started: fadeStarts },
    // (Codex 281~290 #2: each batch filled again with its own matrix -- how many came out different; 0 once the fades are done)
    fillSame: () => { let bad = 0; for (const rec of batches) for (const p of rec.placed || []) { const ims = [...p.groups.values()].flatMap((g) => [...g.high, ...(g.low || [])]); const was = ims.map((im) => [im.count, im.instanceMatrix.array.slice(0, im.count * 16)]); entryMatrix(rec.entry, local); fill(p); if (ims.some((im, k) => im.count !== was[k][0] || im.instanceMatrix.array.slice(0, im.count * 16).some((v, j) => Math.abs(v - was[k][1][j]) > 1e-4))) bad += 1; } return bad; },
    lodsNear: (x, z, r = 80, n = 8) => lods.filter((l) => l.parent && l.levels.length > 1).map((l) => { l.getWorldPosition(placeOf); return { x: +placeOf.x.toFixed(1), z: +placeOf.z.toFixed(1), d: Math.hypot(placeOf.x - x, placeOf.z - z), levels: l.levels.map((v) => +v.distance.toFixed(1)), at: l.userData.lodAt ?? null, fading: Boolean(l.userData.lodRun), name: l.levels[0].object.name || l.parent?.name || '' }; }).filter((l) => l.d <= r).sort((a, b) => a.d - b.d).slice(0, n), glass: { materials: glassMats.size, flat: flatGlass, lit: [...glassMats].filter((m) => m.emissiveIntensity > 0).length + (nightGlow.value > 0 ? flatGlass : 0) }, shown: { ...shown }, files: cache.status(), lods: lods.length, quality, day, batches: batchDebug(), attaches: attachDebug(), played: { ...played }, playing: playing.length, wearing: wearing.map((w) => ({ high: w.isHigh, transformation: w.c.transformation || null, transformationMode: w.c.transformationMode || null, nativeRig: w.c.nativeRig || null, parts: w.c.wardrobe || [], fitted: w.c.fitted || {}, meshes: { high: w.high.length, low: w.low.length } })), ambient: ambientState ? { kinds: Object.keys(ambientState.kinds), drawn: { ...ambientState.counts } } : null }) };
}
