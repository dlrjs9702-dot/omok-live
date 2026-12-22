(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IslandAssets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  // v1.10.15 게임 아일랜드 에셋 등록부: which island targets use an external 3D model instead of their procedural one.
  // Every other target is procedural until a model is registered here (the format is in
  // public/plaza/asset-pipeline.js `entryOf`). Model files go under public/assets/island/, which puts them in the game
  // resource pack (v1.10.14 manifest, content hash, Cache Storage, rollback) without any further step.
  //
  // Target ids the scene asks for (most specific first, then the general one):
  //   facility.<id>                    a facility building (the facility ids of app.js PLAZA_FACILITIES; the gazebo is
  //                                    facility.chat). The model stands in the facility's own frame: origin on the
  //                                    ground at its centre, front (door side) toward +z. Its sign, door point,
  //                                    collision and interaction stay the game's, not the model's.
  //   cottage.<style>, cottage         an islander's house (style 0-8)
  //   character.player                 me and other players
  //   character.<facility id>, character.npc   a facility keeper (attendance, stall, desk)
  //   character.islander               the walking islanders
  //   v1.10.17 nature, placed many times (island.js; each copy keeps the procedural one's place, turn and size, which
  //   the model's own scale/rotationY/offset come on top of; near squares of the island show the model, `near` units):
  //   nature.tree.<kind>, nature.tree  kind: round, tiered, pine, tall, blossom, fruit, sapling, stump
  //   nature.bush.<0|1>, nature.bush   the two bush shapes
  //   nature.rock, nature.flower, nature.grass
  //   v1.10.17 plaza props (one model each, like a facility): prop.bench, prop.lamp, prop.planter
  // A character model faces +z, feet at the origin, about 2 units tall; its clips are named in `animations`.
  // Seasonal files: `seasons: { spring, summer, autumn, winter }` instead of (or besides) `url` -- the island's season
  // picks the file, a season without one uses `url`, and with neither the target stays procedural.
  //
  // Example (next patch):
  //   'facility.townhall': { url: '/assets/island/townhall.glb', scale: 1 },
  //   'character.player': { url: '/assets/island/player.glb', animations: { idle: 'Idle', walk: 'Walk', run: 'Run' } },
  // v1.10.18 first models on the island (360 refinement v2; the files' own front is -z, origin on the ground at the
  // footprint's centre, 1 unit = 1 m). Sizes are matched to the procedural copies they replace -- a round tree about 3.5
  // tall, a bush about 1.6 wide, the plaza bench 1.7 wide -- whose place, turn and size every copy keeps.
  // v1.10.19: every model in four seasons (v1.10.27: each copy shows its zone's season today -- island-terrain.js seasonZoneAt / zoneSeason), and more tree kinds --
  // tiered and blossom take the wide-crowned tree_v2, tall the upright tree_v3; pine, fruit and sapling stay procedural.
  // `near`: the full model within this of the player (thousands of triangles each). v1.10.28: farther copies show the
  // same design simplified (`low`, made by tools/assets/build-island-models.js from the same source, about a quarter of
  // the triangles), never the procedural look; rocks and the stump are light enough to stay full at every distance.
  const BASE = '/assets/island/seasonal-v2';
  const seasonal = (file) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${BASE}/${s}/${file.replace(/\{s\}/g, s)}`]));
  const ADD = '/assets/island/additions-v1';
  const seasonalAdd = (file) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${ADD}/${s}/${file.replace(/\{s\}/g, s)}`]));
  // v1.10.29 each facility model's fit to its procedural look (plaza-scene; footprint, door and keeper stay the game's)
  const FACILITY_FIT = {
    games: { scale: 1.05, offset: [0, 0.5, 0.9] }, // on the hall's terrace (kept), its columns on the procedural colonnade's line
    climb: { scale: 1 }, shop: { scale: 1 }, avatar: { scale: 1 }, records: { scale: 1 }, admin: { scale: 1 }, townhall: { scale: 1 },
    board: { scale: 1.1 }, missions: { scale: 1.1 }, map: { scale: 1.25 }, donate: { scale: 1.1 },
    attendance: { scale: 1, offset: [0.7, 0, 0] }, // the stamp stand beside its keeper (keeper at x -0.7)
    trader: { scale: 1, offset: [0, 0, 0.1] }, naming: { scale: 1, offset: [0, 0, 0.1] }, // in front of the keeper
    // v1.10.30 the specialist shops (2026-10-05 shop candidates, built under their game ids; `avatar` is the clothes shop)
    faces: { scale: 1 }, hair: { scale: 1 }, accessories: { scale: 1 }, dye: { scale: 1, offset: [0, 0, 0.1] },
  };
  // v1.10.29 the 2026-10-05 gap assets (gaps-v1): ground layers, structure footings, yard and harbour props, the
  // seasonal falling flakes, the far scenery at sea and the whale. The ground's own seasonal colours are not files: they
  // are painted on the terrain (island.js setSeasonDay) in the palette of these sheets.
  const GAPS = '/assets/island/gaps-v1';
  const GC = '/assets/island/ground-cover-v1'; // v1.10.73
  const seasonalGaps = (file) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${GAPS}/${s}/${file.replace(/\{s\}/g, s)}`]));
  const gapsProp = (name, extra = {}) => ({ url: `${GAPS}/props/${name}.glb`, low: { url: `${GAPS}/props/${name}_low.glb` }, ...extra });
  const sea = (name, scale) => ({ url: `${GAPS}/sea/${name}.glb`, low: { url: `${GAPS}/sea/${name}_low.glb` }, scale, haze: 0.55, near: 150, shadows: false });
  const REGISTRY = {
    'train.car': { url: '/assets/island/train-v1/train_carriage.glb', low: { url: '/assets/island/train-v1/train_carriage_low.glb' }, near: 45 },
    'train.platform': { url: '/assets/island/train-v1/train_platform.glb', low: { url: '/assets/island/train-v1/train_platform_low.glb' }, near: 45 },
  // v1.10.271 섬 택시 (assets 99): the car (front −Z: turned round, its doors and wheels kept as nodes) and the stop's bench
  'shield.throw': { url: '/assets/island/shield-v1/throw_shield.glb', low: { url: '/assets/island/shield-v1/throw_shield_low.glb' }, near: 40 /* (assets 194: 캡틴's thrown shield -- 0.60 across, its face +Y = the spin's axis) */ },
  'bike.bat_car': { url: '/assets/island/transform-v1/bat_car.glb', low: { url: '/assets/island/transform-v1/bat_car_low.glb' }, near: 40, rotationY: Math.PI, keepNodes: true /* (assets 193 A: 배트맨's own car -- wheel_fl/fr/rl/rr turned on rotation.x, its front -Z turned to the rider's +z) */ },
  'taxi.car': { url: '/assets/island/taxi-v1/taxi_island.glb', low: { url: '/assets/island/taxi-v1/taxi_island_low.glb' }, near: 40, rotationY: Math.PI, keepNodes: true /* (1.10.436 assets 183, 문제 기록 f62f225a-1: door_L · door_R · wheel_* nodes again -- 272's 99b build merged them; kept so they move) */ },
  'taxi.stop': { url: '/assets/island/taxi-v1/taxi_stop.glb', low: { url: '/assets/island/taxi-v1/taxi_stop_low.glb' }, near: 40, rotationY: Math.PI },
  'taxi.stop_sign': { url: '/assets/island/taxi-v1/taxi_stop_sign.glb', low: { url: '/assets/island/taxi-v1/taxi_stop_sign_low.glb' }, near: 40, keepNodes: true }, /* (1.10.392 N4-b, assets 163: a road stop's sign -- its `plate` both faces, the game's words on it) */
  /* (1.10.399 assets 168: where one stands to get in -- a round taxi mark in the ground, read from any side; a terminal's lane of tiles from the bench to it; a dock's board, its `plate` the game's words) */
  'taxi.stop_mark': { url: '/assets/island/taxi-v1/taxi_stop_mark.glb', low: { url: '/assets/island/taxi-v1/taxi_stop_mark_low.glb' }, near: 40 },
  'taxi.lane': { url: '/assets/island/taxi-v1/taxi_lane.glb', low: { url: '/assets/island/taxi-v1/taxi_lane_low.glb' }, near: 40 },
  'dalmaru.dock_board': { url: '/assets/island/dalmaru-v1/dock_dest_board.glb', low: { url: '/assets/island/dalmaru-v1/dock_dest_board_low.glb' }, near: 40, keepNodes: true },
    // v1.10.275 그래픽 시범 (assets 106: Nature Megapack - Low Poly Extended, RG Poly, CC0): the one patch's plants
    // (island-pilot-scene.js), a file per season with its own 512 picture -- light enough to be its own Low everywhere
    ...Object.fromEntries(['grass_broad', 'grass_tuft', 'bush_fern', 'mushroom_red', 'mushroom_brown'] /* (v1.10.310: the patch's own plants gone -- these still drawn: island-pilot IDS) */
      .map((id) => [`pilot.${id}`, { seasons: Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `/assets/island/pilot106/${s}/${id}.glb`])), near: 60 }])),
    'nature.tree.round': { seasons: seasonal('nature/tree_v1_{s}.glb'), low: { seasons: seasonal('nature/tree_v1_{s}_low.glb') }, scale: 0.72, near: 35 },
    'nature.tree.tiered': { seasons: seasonal('nature/tree_v2_{s}.glb'), low: { seasons: seasonal('nature/tree_v2_{s}_low.glb') }, scale: 0.68, near: 35 },
    'nature.tree.blossom': { seasons: seasonal('nature/tree_v2_{s}.glb'), low: { seasons: seasonal('nature/tree_v2_{s}_low.glb') }, scale: 0.62, near: 35 },
    'nature.tree.tall': { seasons: seasonal('nature/tree_v3_{s}.glb'), low: { seasons: seasonal('nature/tree_v3_{s}_low.glb') }, scale: 0.8, near: 35 },
    'nature.bush': { seasons: seasonal('nature/shrub_{s}.glb'), low: { seasons: seasonal('nature/shrub_{s}_low.glb') }, scale: 0.9, near: 22, shadows: false },
    'prop.bench': { seasons: seasonal('bench_{s}_v1.glb'), scale: 0.85, rotationY: Math.PI }, // faces the fountain like the old one
    // v1.10.20 the rest of the environment set: rocks and the stump are the same in every season (common/); the gazebo
    // (the nature area's decor facility, its circle and sign unchanged) and the plaza flower beds follow the season.
    // Rocks sit 0.1 above the ground like the procedural ones did, so their models are lowered by that much.
    'nature.rock.0': { url: `${BASE}/common/rock_v1_round.glb`, scale: 1.1, offset: [0, -0.2, 0], near: 40 },
    'nature.rock.1': { url: `${BASE}/common/rock_v2_wide.glb`, scale: 0.95, offset: [0, -0.2, 0], near: 40 },
    'nature.rock.2': { url: `${BASE}/common/rock_v3_tall.glb`, scale: 0.9, offset: [0, -0.2, 0], near: 40 },
    'nature.tree.stump': { url: `${BASE}/common/stump_v1_short.glb`, scale: 1.0, near: 35 },
    'facility.chat': { seasons: seasonal('gazebo_{s}_v1.glb'), scale: 1.1, rotationY: Math.PI },
    'prop.planter': { seasons: seasonal('planter_{s}_v1.glb'), scale: 1.25 },
    'nature.tree.stump.1': { url: `${BASE}/common/stump_v2_tall.glb`, scale: 0.85, near: 35 },
    // v1.10.29 the 2026-10-05 additions (additions-v1; same palette and rules as v2, the artist's own Low files): the
    // last tree kinds, the second bush, a flower model per colour, the islanders' houses, every facility building and
    // the lamp. Houses and facilities face -z like the others (rotationY: Math.PI) and keep the game's sign, door,
    // keeper, collision and interaction; the far level (`low`) shows past `near`.
    // v1.10.77: no `fruit` -- every tree that bears fruit is a harvest tree (tree.harvest); the plain fruit tree is gone
    ...Object.fromEntries([['pine', 0.95], ['sapling', 1]].map(([kind, scale]) => [`nature.tree.${kind}`, { seasons: seasonalAdd(`tree_${kind}_{s}.glb`), low: { seasons: seasonalAdd(`tree_${kind}_{s}_low.glb`) }, scale, near: 35 }])),
    'nature.bush.1': { seasons: seasonalAdd('bush_mounded_{s}.glb'), low: { seasons: seasonalAdd('bush_mounded_{s}_low.glb') }, scale: 1.05, near: 22, shadows: false },
    // flowers at every distance -- their colours make the island colourful from afar; the far file is the pipeline's
    // own simplification of the same flower (about 160-520 triangles), lighter than the artist's Low
    ...Object.fromEntries([0, 1, 2, 3, 4].map((c) => [`nature.flower.${c}`, { seasons: seasonalAdd(`flower_${c}_{s}.glb`), low: { seasons: seasonalAdd(`flower_${c}_{s}_low.glb`) }, scale: 0.75, near: 20, shadows: false }])),
    // v1.10.32 `snow`: in a winter zone the roof wears snow (asset-loader roofSnow: a snowcap laid over its own roof)
    ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [`cottage.${i}`, { url: `${ADD}/houses/cottage_${i}.glb`, low: { url: `${ADD}/houses/cottage_${i}_low.glb` }, scale: 1, rotationY: Math.PI, near: 45, snow: true }])),
    ...Object.fromEntries(Object.entries(FACILITY_FIT).map(([id, fit]) => [`facility.${id}`, { url: `${ADD}/facilities/${id}.glb`, low: { url: `${ADD}/facilities/${id}_low.glb` }, rotationY: Math.PI, near: 60, snow: true, ...fit }])),
    // v1.10.32 해안·강둑 (04 pack): the beach rocks' low clusters and the bends' bank stones (island.js, their own places)
    'nature.shoreStones': { url: `${GAPS}/props/shore_stone_cluster.glb`, low: { url: `${GAPS}/props/shore_stone_cluster_low.glb` }, scale: 0.75, near: 40 },
    'nature.riverBank': { url: `${GAPS}/props/river_bank.glb`, low: { url: `${GAPS}/props/river_bank_low.glb` }, scale: 0.6, offset: [0, -0.05, 0], near: 40 },
    ...Object.fromEntries(['flat', 'gable', 'round'].map((k) => [`struct.snowcap.${k}`, { url: `${GAPS}/structure/snowcap_${k}.glb`, shadows: false }])), // the made snowcaps (04 pack)
    'prop.lamp': { url: `${ADD}/props/lamp.glb`, low: { url: `${ADD}/props/lamp_low.glb` }, scale: 0.85, near: 30 },
    'prop.bridge': { seasons: seasonal('bridge_{s}_v1.glb'), scale: 1.3, rotationY: -Math.PI / 2 }, // fitted to each bridge's deck (island.js BRIDGE)
    'prop.fence': { seasons: seasonal('fence_{s}_v1.glb'), scale: 0.6 }, // a cottage's yard fence, segment by segment (plaza-scene FENCE_SEG)
    // ground layers in each zone's season (spring petals, summer clover, autumn leaves, winter snow), decoration only
    ...Object.fromEntries(['sparse', 'cluster', 'edge'].map((v) => [`deco.layer.${v}`, { seasons: seasonalGaps(`layer_{s}_${v}.glb`), low: { seasons: seasonalGaps(`layer_{s}_${v}_low.glb`) }, near: 25, shadows: false }])),
    'deco.foundation': { seasons: seasonalGaps('foundation_{s}.glb'), low: { seasons: seasonalGaps('foundation_{s}_low.glb') }, rotationY: Math.PI, near: 45, shadows: false }, // stones round a small building's plinth, the door side open
    'prop.mailbox.0': gapsProp('mailbox_blue', { scale: 0.92, rotationY: Math.PI, near: 30 }),
    'prop.mailbox.1': gapsProp('mailbox_red', { scale: 0.92, rotationY: Math.PI, near: 30 }),
    'prop.steppingStone': gapsProp('stepping_stone', { scale: 0.85, near: 25, shadows: false }),
    // v1.10.73 마을 환경정비사업 ① 길 3단계 (assets/24, Codex 2026-10-12): pieces laid along each walk's centre line by
    // island.js -- 마을 길 slabs, terrazzo and a continuous border, 산책로 edge bands, 오솔길 stepping stones, junction
    // discs and the planters where the town's walk meets the walks outside. 1 unit = 1 m, +x along the walk, origin on
    // the ground at the piece's centre (the files' node scale is their quantization: placed through a parent).
    // The pieces used (of the 24 made: the third slab, two terrazzi, two edge bands, the flagstones, the third stone,
    // the deck, the border cap and the pillar wait for a place -- IDEAS #future-path-tiers)
    ...Object.fromEntries(['town.slab.a', 'town.slab.b', 'town.terrazzo.a', 'town.border.straight', 'walk.edge.a', 'walk.edge.c', 'trail.step.a', 'trail.step.b',
      'junction.disc.town', 'junction.disc.walk', 'gate.planter']
      .map((id) => [`path.${id}`, { url: `/assets/island/path-tiers-v1/${id}.glb`, low: { url: `/assets/island/path-tiers-v1/${id}_low.glb` }, near: 30, shadows: false }])),
    // v1.10.73 마을 환경정비사업 ② 땅 다듬기 (assets/25): flat cover on open grass in each zone's season (spring petals,
    // summer clover, autumn leaves, winter snow), moss under the trees, and near the woods low ferns, shrubs and flower
    // clumps (a winter zone's clump is a bare shrub). island.js shows them by quality tier (1: flat, 2: + low).
    'ground.season': { seasons: { spring: `${GC}/flat.petals.a.glb`, summer: `${GC}/flat.clover.a.glb`, autumn: `${GC}/flat.leaves.a.glb`, winter: `${GC}/flat.snow.a.glb` },
      low: { seasons: { spring: `${GC}/flat.petals.a_low.glb`, summer: `${GC}/flat.clover.a_low.glb`, autumn: `${GC}/flat.leaves.a_low.glb`, winter: `${GC}/flat.snow.a_low.glb` } }, near: 25, shadows: false },
    'ground.moss': { url: `${GC}/flat.moss.a.glb`, low: { url: `${GC}/flat.moss.a_low.glb` }, near: 25, shadows: false },
    'ground.fern': { url: `${GC}/low.fern.a.glb`, low: { url: `${GC}/low.fern.a_low.glb` }, near: 25, shadows: false },
    'ground.shrub': { url: `${GC}/low.shrub.a.glb`, low: { url: `${GC}/low.shrub.a_low.glb` }, near: 25, shadows: false },
    'ground.flowers': { seasons: { spring: `${GC}/low.flowers.a.glb`, summer: `${GC}/low.flowers.a.glb`, autumn: `${GC}/low.flowers.a.glb`, winter: `${GC}/low.shrub.b.glb` },
      low: { seasons: { spring: `${GC}/low.flowers.a_low.glb`, summer: `${GC}/low.flowers.a_low.glb`, autumn: `${GC}/low.flowers.a_low.glb`, winter: `${GC}/low.shrub.b_low.glb` } }, near: 25, shadows: false },
    'prop.pierDeck': gapsProp('pier_deck', { near: 45 }), 'prop.pierPost': gapsProp('pier_post', { near: 45 }), // fitted to the pier (island.js)
    'fx.petal': { url: `${GAPS}/props/atmosphere_petal.glb` }, 'fx.leaf': { url: `${GAPS}/props/atmosphere_leaf.glb` }, 'fx.snow': { url: `${GAPS}/props/atmosphere_snowflake.glb` },
    'sea.coastLong': sea('distant_coast_long', 3), 'sea.coastCove': sea('distant_coast_cove', 3), 'sea.ridgeSoft': sea('mountain_ridge_soft', 2.2), 'sea.ridgeRugged': sea('mountain_ridge_rugged', 2.2),
    'sea.peak': sea('mountain_peak', 2.2), 'sea.glacier': sea('glacier', 2.5), 'sea.floe': sea('ice_floe', 2.5),
    // v1.10.32 해상 볼거리 (2026-10-06 finish pack: made with the skins pack's generator): a small boat, a gull, a dolphin
    'sea.boat': { url: '/assets/island/finish-v1/sea/boat.glb', low: { url: '/assets/island/finish-v1/sea/boat_low.glb' }, near: 90, shadows: false },
    'sea.gull': { url: '/assets/island/finish-v1/sea/gull.glb', shadows: false },
    'sea.dolphin': { url: '/assets/island/finish-v1/sea/dolphin.glb', low: { url: '/assets/island/finish-v1/sea/dolphin_low.glb' }, near: 40, shadows: false },
    'sea.whale': { url: `${GAPS}/sea/whale.glb`, scale: 1.2 }, 'sea.splash': { url: `${GAPS}/sea/splash.glb`, scale: 1.4 }, // played once (BreachOnce / SplashOnce)
  };

  // v1.10.30 공통 캐릭터 (2026-10-05 character + skins packs): one body (`character.base`, High and Low) with the
  // common 20-joint rig, the motions as clip files, and the wardrobe -- face, hair, top, bottom, shoes, hats -- as
  // parts rebound to that body's own skeleton (asset-loader `wear`). `wardrobeOf(look, role)` says which parts a
  // character wears: the base of its gender, the avatar items it wears that have a part, its face (성형) and the
  // colour of each dyed item (염색, the part's dye material only). A player wearing an item that has no part yet keeps
  // the procedural character (WARDROBE null): nobody's item is swapped for something else.
  const CH = '/assets/island/characters';
  const MOTIONS = ['FurnGrab', 'FurnPush', 'FurnPull', 'FurnTurn', 'BikeRide', 'BikeIdle', 'Idle', 'Walk', 'Run', 'Wave', 'Interact', 'Cheer', 'GatherWeed', 'Pickup', 'Give', 'Receive', 'PhotoPose', 'CarryIdle', 'SitDown', 'SitIdle', 'StandUp', 'GuardIdle', 'Bow', 'Usher', 'FishCast', 'FishWait', 'FishReel', 'FishCatch', 'FishBite', 'FishMiss', 'RideLookAround', 'Nod', 'Clap', 'PickFruit',
    'SlowWalk', 'IdleLookAround', 'NoticeNeighbor', 'GreetingSmall', // v1.10.79 assets 36
    'NetSwing', 'HitReact', 'Angry', // (3회차 22, assets 66: the net swung; an islander struck by it)
    'ShowCatch', 'ShowCatchHold', 'ShowCatchBig', 'ShowCatchBigHold', 'ShowInsect', 'ShowInsectHold', 'ShowPutaway', 'ShowPutawayBig', 'ShowPutawayInsect', // (v1.10.257 자랑 장면, assets 97)
    'NetSneak', 'NetReady', 'NetSwingDown', 'NetSwingSide', 'NetJumpSwing', 'NetTwist', 'NetPeek', 'NetMiss', 'NetCheer', // (v1.10.260 곤충 손맛, assets 103)
    'Laugh', 'Cry', 'Surprise', 'Think', 'Shrug', 'ThumbsUp', 'HeartHands', 'JumpJoy', 'Shy', 'ShyFront', 'Yawn', 'Facepalm', 'Dance', // (v1.10.263 감정 표현, assets 101)
    'TaxiEnter', 'TaxiSit', 'TaxiExit', // (v1.10.271 섬 택시, assets 99: in by the door, seated, out -- each from the seat, the Hips carrying the way to and from the door)
    'ArmsCrossed', // (v1.10.320 섬 주식, assets 119: 테드 창's arms folded, 3.2 s once)
  'PickaxeSwing', 'PickaxeEnd', // (1.10.323 채석장, assets 130: 1.2 s a swing -- the hit at 0.80 s --, and the 1 s putting down to Idle)
  'HeadSit', 'BasketSit', 'WebSwing', 'KiteHang', 'Glide', 'Fly', 'FlyRepulsor', 'Sprint', // (1.10.387 펫 태우기, assets 161: a small transformation's poses -- on its owner's head, in the bike's crate, the heroes' own)
  'BasketSitPaw', // (1.10.401 assets 169: the cat in the crate, its right paw on the front rail)
  'Hover', // (assets 181: Iron Man held in the air while the bike is slow or stopped, palms and feet down)
  'FlyJetHover', 'FlyJet', 'FlyCapeHover', 'FlyCape', 'WebHang', 'CarDrive', // (assets 193 A: at the bat car's yoke) // (assets 193 B: the big transformed bodies' own flight -- Iron Man held / forward, Superman held / forward, Spider-Man on the web; origin = Idle's)
  'PolishGlass', 'GlanceGuest', 'ChipExchange', 'FixGramophone', 'HideDown', 'ComeUp', // (D3 assets 189: 밤결 the den's bartender -- the glass polished (looped), a glance, the chips pushed, the gramophone, down the hatch and up)
  'WebSki']; // (assets 182: Spider-Man towed on the ground behind the bike, both hands on the web, knees bent, leaning back)
  const EMOTE_CLIPS = { laugh: 'Laugh', cry: 'Cry', surprise: 'Surprise', think: 'Think', shrug: 'Shrug', thumbsUp: 'ThumbsUp', heartHands: 'HeartHands', jumpJoy: 'JumpJoy', shy: 'Shy', shyFront: 'ShyFront', yawn: 'Yawn', facepalm: 'Facepalm', dance: 'Dance' };
  // v1.10.79 3인칭 동작·어깨 정비 (assets 36): the motions hold the arms where they belong (no runtime arm tuck any more);
  // the shoulders' skin weights were repaired on the bare body and on 운동복·후드 together with a body made for each
  // (`body`: worn with that outfit, `bare`: worn with no clothes) -- every other outfit keeps the original body.
  REGISTRY['character.base'] = { url: `${CH}/body_core.glb`, low: { url: `${CH}/body_core_low.glb` }, near: 22, rotationY: Math.PI,
    bare: { url: `${CH}/body_bare.glb`, lowUrl: `${CH}/body_bare_low.glb` },
    clips: Object.fromEntries(MOTIONS.map((clip) => [clip, `${CH}/motions/${clip}.glb`])),
    animations: { furnGrab: 'FurnGrab', furnPush: 'FurnPush', furnPull: 'FurnPull', furnTurn: 'FurnTurn', idle: 'Idle', walk: 'Walk', run: 'Run', wave: 'Wave', interact: 'Interact', cheer: 'Cheer', gather: 'GatherWeed', pickup: 'Pickup', give: 'Give', receive: 'Receive', photo: 'PhotoPose', carry: 'CarryIdle', sitDown: 'SitDown', sitIdle: 'SitIdle', bikeRide: 'BikeRide', bikeIdle: 'BikeIdle', rideLook: 'RideLookAround', standUp: 'StandUp', guard: 'GuardIdle', bow: 'Bow', usher: 'Usher', fishCast: 'FishCast', fishWait: 'FishWait', fishReel: 'FishReel', fishCatch: 'FishCatch', fishBite: 'FishBite', fishMiss: 'FishMiss', slow: 'SlowWalk', look: 'IdleLookAround', notice: 'NoticeNeighbor', greet: 'GreetingSmall', netSwing: 'NetSwing', hitReact: 'HitReact', angry: 'Angry', showCatch: 'ShowCatch', showCatchHold: 'ShowCatchHold', showCatchBig: 'ShowCatchBig', showCatchBigHold: 'ShowCatchBigHold', showInsect: 'ShowInsect', showInsectHold: 'ShowInsectHold', showPutaway: 'ShowPutaway', showPutawayBig: 'ShowPutawayBig', showPutawayInsect: 'ShowPutawayInsect', netSneak: 'NetSneak', netReady: 'NetReady', netSwingDown: 'NetSwingDown', netSwingSide: 'NetSwingSide', netJumpSwing: 'NetJumpSwing', netTwist: 'NetTwist', netPeek: 'NetPeek', netMiss: 'NetMiss', netCheer: 'NetCheer', taxiEnter: 'TaxiEnter', taxiSit: 'TaxiSit', taxiExit: 'TaxiExit', armsCrossed: 'ArmsCrossed', polishGlass: 'PolishGlass', glanceGuest: 'GlanceGuest', chipExchange: 'ChipExchange', fixGramophone: 'FixGramophone', hideDown: 'HideDown', comeUp: 'ComeUp', pickaxeSwing: 'PickaxeSwing', pickaxeEnd: 'PickaxeEnd', headSit: 'HeadSit', basketSit: 'BasketSit', basketSitPaw: 'BasketSitPaw', webSwing: 'WebSwing', kiteHang: 'KiteHang', glide: 'Glide', fly: 'Fly', flyRepulsor: 'FlyRepulsor', hover: 'Hover', flyJetHover: 'FlyJetHover', flyJet: 'FlyJet', flyCapeHover: 'FlyCapeHover', flyCape: 'FlyCape', webHang: 'WebHang', carDrive: 'CarDrive', flyJetBrake: 'FlyJetBrake', flyCapeBrake: 'FlyCapeBrake', carBrake: 'CarBrake' /* (사용자 12-21 역분사: the new body's only) */, webSki: 'WebSki', sprint: 'Sprint', ...EMOTE_CLIPS },
    speeds: { slow: 1, walk: 4.2, run: 6.2 }, rates: { slow: 1, walk: 1, run: 1 } }; // the ground speed each loop was made for, and its playback rate there (걸음 3판 2026-10-20 사용자 「추천대로」: made for 1, 4.2 and 6.2 m/s -- 2, 2.5 and 4 steps a second, the feet gliding a little as in 동물의 숲)
  // v1.10.32: every part says its `fit` (asset-pipeline fitWardrobe): its slot, what of the base it replaces, a hat's
  // `cover` (the line above which the hair is under its crown, where the crown is wider than the hair) and a part's own
  // pieces that give way to a worn slot (`hideWith`)
  const part = (file, slot, { low = true, dye = null, ...fit } = {}) => ({ url: `${CH}/wear/${file}.glb`, ...(low ? { low: { url: `${CH}/wear/${file}_low.glb` } } : {}), ...(dye ? { dye } : {}), fit: { slot, ...fit } });
  Object.assign(REGISTRY, {
    'wear.face_eyes_cheeks': part('face_eyes_cheeks', 'face', { low: false }), 'wear.hair_cap': part('hair_cap', 'hair', { low: false }), 'wear.hair_long': part('hair_long', 'hair', { low: false }),
    'wear.basic_shirt': part('basic_shirt', 'top'), 'wear.female_shirt': part('female_shirt', 'top'), // (F1: their Low files too)
    'wear.basic_pants': part('basic_pants', 'bottom'), 'wear.short_skirt': part('short_skirt', 'bottom'), 'wear.shoes': part('shoes', 'shoes', { low: false }),
    'wear.overalls': part('overalls', 'outfit', { dye: 'overalls' }), 'wear.cat_ears': part('cat_ears', 'hat', { low: false, dye: 'hair' }),
  });
  // hair (05 skins pack, and the two older looks remade on the common rig: 무지개 머리 in its five colours, 별빛 머리)
  for (const file of ['hair_twin_tail', 'hair_curly', 'hair_ponytail', 'hair_spiky', 'hair_crew', 'hair_side_part', 'hair_bob', 'hair_straight', 'hair_bun', 'hair_braid']) REGISTRY[`wear.${file}`] = part(file, 'hair', { dye: 'hair' });
  for (const file of ['hair_rainbow', 'hair_starlight']) REGISTRY[`wear.${file}`] = part(file, 'hair');
  // outfits: the whole set of clothes (the 05 outfits with the pelvis filled in, the older four remade)
  for (const file of ['casual', 'hoodie', 'sailor', 'apron', 'explorer', 'raincoat', 'knight', 'robe', 'dress', 'sports', 'stripes', 'hanbok', 'space']) REGISTRY[`wear.outfit_${file}`] = part(`outfit_${file}`, 'outfit', { dye: file === 'hanbok' ? ['main', 'chima'] : 'main', replaces: ['top', 'bottom'] });
  for (const file of ['sports', 'hoodie']) REGISTRY[`wear.outfit_${file}`].body = { url: `${CH}/body_${file}.glb`, lowUrl: `${CH}/body_${file}_low.glb` }; // v1.10.79 the body made for it
  REGISTRY['wear.outfit_royal'] = part('outfit_royal', 'outfit', { dye: 'main', replaces: ['top', 'bottom'], hideWith: { cape: ['cape_main', 'cape_trim'] } }); // its cape gives way to a worn one
  // v1.10.40 모자 쓰는 깊이: `seat` [sink, widen] -- the made hats sat on top of the head (their rim at the crown of it,
  // about 2.0, their crown narrower than the head); these come down to about the forehead line, as much wider as the
  // head needs to stay inside (measured from the 05 pack against body_core). Beanie, cap and flower already sat low.
  const SEAT = { straw: [0.12, 1.15], fedora: [0.12, 1.15], wizard: [0.12, 1.18], crown: [0.12, 1.05], bunny: [0.08, 1], beret: [0, 1.05] };
  for (const [file, dye, cover] of [['straw', 'trim', 2.04], ['flower', 'main', null], ['crown', 'accent', null], ['fedora', 'main', 2.04], ['beanie', 'main', 1.87], ['beret', 'main', 2.0],
    ['cap', 'main', 1.86], ['wizard', 'main', 2.04], ['bunny', 'trim', null], ['headphones', 'main', null]]) REGISTRY[`wear.hat_${file}`] = part(`hat_${file}`, 'hat', { dye, ...(cover ? { cover } : {}), ...(SEAT[file] ? { sink: SEAT[file][0], widen: SEAT[file][1] } : {}) });
  REGISTRY['wear.hat_halo'] = part('hat_halo', 'hat');
  REGISTRY['wear.outfit_suit'] = part('outfit_suit', 'outfit', { replaces: ['top', 'bottom'] }); // v1.10.41 the mayor's suit (NPC only)
  for (const file of ['short', 'long', 'hooded', 'split', 'scallop', 'leaf', 'royal', 'star', 'wing', 'poncho']) REGISTRY[`wear.cape_${file}`] = part(`cape_${file}`, 'cape', { dye: file === 'wing' ? 'trim' : 'main' });
  for (const [file, dye] of [['cat', 'main'], ['fox', 'main'], ['bunny', 'trim'], ['raccoon', 'main'], ['squirrel', 'main'], ['dragon', 'main'], ['lion', 'main'], ['dog', 'main'], ['devil', 'main'], ['ribbon', 'rose']]) REGISTRY[`wear.tail_${file}`] = part(`tail_${file}`, 'tail', { dye });
  for (const file of ['sneakers', 'boots', 'rain', 'sandals', 'loafers', 'ribbon', 'hiking', 'armor', 'fur', 'slippers']) REGISTRY[`wear.shoes_${file}`] = part(`shoes_${file}`, 'shoes', { dye: 'main', replaces: ['shoes'] });
  for (const [file, dye] of [['coin', 'accent'], ['star', 'accent'], ['heart', 'accent'], ['moon', 'accent'], ['gem', 'rose'], ['leaf', 'main'], ['shell', 'trim'], ['key', 'accent'], ['bell', 'accent'], ['lock', 'accent']]) REGISTRY[`wear.necklace_${file}`] = part(`necklace_${file}`, 'necklace', { dye });
  // v1.10.36 할로윈 (2026-10-06 Halloween pack): the same rig and fitting; each its own dye material (outfits never dyed)
  const HW = { hair: ['pumpkin_bob', 'moon_buns', 'witch_waves', 'vampire_sweep', 'ghost_curls'], outfit: ['pumpkin', 'witch', 'vampire', 'mummy', 'ghost'],
    hat: ['witch', 'pumpkin', 'bat', 'mummy', 'ghost'], cape: ['bat', 'moon', 'ghost'], tail: ['devil', 'wisp', 'vine'], shoes: ['witch', 'mummy', 'pumpkin'], necklace: ['pumpkin', 'bat', 'moon_key'] };
  const HW_FIT = { 'hair': { dye: 'hair' }, 'outfit': { dye: 'main', replaces: ['top', 'bottom'] }, 'hat_witch': { dye: 'main', cover: 2.04, sink: 0.12, widen: 1.18 }, 'hat_pumpkin': { dye: 'accent', cover: 1.98 }, 'hat_bat': {},
    'hat_mummy': { dye: 'trim', cover: 1.87 }, 'hat_ghost': { dye: 'main', cover: 2.03 }, 'cape': { dye: 'main' }, 'tail_devil': { dye: 'rose' }, 'tail_wisp': { dye: 'main' }, 'tail_vine': { dye: 'leaf' },
    'shoes': { dye: 'main', replaces: ['shoes'] }, 'necklace_pumpkin': { dye: 'accent' }, 'necklace_bat': { dye: 'trim' }, 'necklace_moon_key': { dye: 'accent' } };
  for (const [slot, designs] of Object.entries(HW)) for (const d of designs) REGISTRY[`wear.${slot}_hw_${d}`] = part(`${slot}_hw_${d}`, slot, HW_FIT[`${slot}_${d}`] || HW_FIT[slot]);
  for (const [face, designs] of Object.entries({ eyes: ['oval', 'dot', 'wide', 'sleepy', 'smile', 'wink', 'almond', 'sparkle', 'heart', 'bold'], nose: ['button', 'tiny', 'round', 'triangle', 'bean', 'bridge', 'upturned', 'soft_square', 'animal', 'freckles'], mouth: ['smile', 'wide_smile', 'straight', 'open', 'cheer', 'cat', 'pout', 'tooth', 'tongue', 'dimples'] })) {
    for (const d of designs) REGISTRY[`wear.${face}_${d}`] = part(`${face}_${d}`, 'face');
  }
  // v1.10.263 감정 표현 (assets 101): the expression parts worn a moment over my own (eyes dyed as mine, brows fixed), and the
  // marks over the head (no Low)
  for (const d of ['blink', 'happy', 'surprised', 'sad', 'angry', 'shy']) REGISTRY[`wear.eyes_x_${d}`] = part(`eyes_x_${d}`, 'face');
  for (const d of ['laugh', 'o', 'frown', 'grit', 'wavy', 'grin']) REGISTRY[`wear.mouth_x_${d}`] = part(`mouth_x_${d}`, 'face');
  for (const m of ['exclaim', 'question', 'heart', 'note', 'anger', 'sweat', 'tears', 'sparkle', 'zzz', 'idea', 'sigh', 'flower']) REGISTRY[`emote.mark_${m}`] = { url: `/assets/island/together-v1/mark_${m}.glb`, near: 40, shadows: false };
  // the avatar items (lib/skins.js, ids by position) -> the part that draws each; every item has one (v1.10.32)
  const items = (slot, files) => Object.fromEntries(files.map((file, i) => [`avatar_${slot}_${i + 1}`, `wear.${file}`]));
  const WARDROBE = {
    ...items('hair', ['hair_twin_tail', 'hair_curly', 'hair_ponytail', 'hair_spiky', 'hair_rainbow', 'hair_starlight', 'hair_crew', 'hair_side_part', 'hair_bob', 'hair_straight', 'hair_bun', 'hair_braid']),
    ...items('outfit', ['overalls', 'outfit_stripes', 'outfit_hanbok', 'outfit_space', 'outfit_royal', 'outfit_casual', 'outfit_hoodie', 'outfit_sailor', 'outfit_apron', 'outfit_explorer', 'outfit_raincoat',
      'outfit_knight', 'outfit_robe', 'outfit_dress', 'outfit_sports']),
    ...items('hat', ['hat_straw', 'cat_ears', 'hat_flower', 'hat_crown', 'hat_halo', 'hat_beanie', 'hat_beret', 'hat_cap', 'hat_fedora', 'hat_wizard', 'hat_bunny', 'hat_headphones']),
    ...items('cape', ['short', 'long', 'hooded', 'split', 'scallop', 'leaf', 'royal', 'star', 'wing', 'poncho'].map((d) => `cape_${d}`)),
    ...items('tail', ['cat', 'fox', 'bunny', 'raccoon', 'squirrel', 'dragon', 'lion', 'dog', 'devil', 'ribbon'].map((d) => `tail_${d}`)),
    ...items('shoes', ['sneakers', 'boots', 'rain', 'sandals', 'loafers', 'ribbon', 'hiking', 'armor', 'fur', 'slippers'].map((d) => `shoes_${d}`)),
    ...items('necklace', ['coin', 'star', 'heart', 'moon', 'gem', 'leaf', 'shell', 'key', 'bell', 'lock'].map((d) => `necklace_${d}`)),
  };
  // v1.10.36 할로윈: after each slot's items, in lib/skins.js HALLOWEEN_ITEMS order
  const counts = {};
  for (const id of Object.keys(WARDROBE)) { const slot = id.split('_')[1]; counts[slot] = Math.max(counts[slot] || 0, Number(id.split('_')[2])); }
  for (const [slot, designs] of Object.entries(HW)) designs.forEach((d, i) => { WARDROBE[`avatar_${slot}_${counts[slot] + i + 1}`] = `wear.${slot}_hw_${d}`; });
  WARDROBE.npc_outfit_suit = 'wear.outfit_suit'; // v1.10.41: the mayor's own (not an avatar item)
  const LOOK_SLOTS = ['hair', 'outfit', 'hat', 'cape', 'tail', 'shoes', 'necklace'];
  // look: { gender, hair, outfit, hat, cape, tail, shoes, necklace, face: { eyes, nose, mouth }, dye: { itemId: '#rrggbb' } };
  // tint: { materialName: colour } (keepers and islanders wear their own colours). -> { parts, colors, tint } | null
  const SKIN = '#ffe0c4';
  function wardrobeOf(look = {}, { tint = null, hat = null } = {}) {
    const female = look.gender === 'female';
    const parts = { face: 'wear.face_eyes_cheeks', hair: female ? 'wear.hair_long' : 'wear.hair_cap', top: female ? 'wear.female_shirt' : 'wear.basic_shirt',
      bottom: female ? 'wear.short_skirt' : 'wear.basic_pants', shoes: 'wear.shoes' };
    const colors = {}; // part id -> { material: colour }
    for (const slot of LOOK_SLOTS) {
      const item = look[slot]; if (!item) continue;
      if (!Object.prototype.hasOwnProperty.call(WARDROBE, item) || !REGISTRY[WARDROBE[item]]) return null; // no part for it: the procedural character
      const id = WARDROBE[item];
      for (const replaced of REGISTRY[id].fit?.replaces || []) delete parts[replaced];
      parts[slot] = id;
      const dye = look.dye?.[item]; if (dye && REGISTRY[id].dye) colors[id] = Object.fromEntries([].concat(REGISTRY[id].dye).map((name) => [name, dye]));
    }
    if (hat && !parts.hat) { parts.hat = 'wear.hat_fedora'; colors['wear.hat_fedora'] = { main: hat }; } // a keeper's hat
    for (const face of ['eyes', 'nose', 'mouth']) { const d = look.face?.[face]; if (d && REGISTRY[`wear.${face}_${d}`]) { parts[face] = `wear.${face}_${d}`; if (face === 'eyes') delete parts.face; } }
    // v1.10.35 염색 (머리·눈·피부): the base hair when no hair item is worn, the drawn colour of whichever eyes are on
    // (each design names it its own way), and the skin everywhere it shows
    if (look.hairColor && (parts.hair === 'wear.hair_cap' || parts.hair === 'wear.hair_long')) colors[parts.hair] = { hair: look.hairColor };
    const eyes = parts.eyes || parts.face;
    if (look.eyeColor && eyes) colors[eyes] = { ...colors[eyes], eyes: look.eyeColor, ink: look.eyeColor, rose: look.eyeColor, accent: look.eyeColor };
    // v1.10.86 체납자 (사용자 2026-10-17): the server puts the 줄무늬 outfit on, here in white with black stripes
    if (look.prisoner && parts.outfit === 'wear.outfit_stripes') colors['wear.outfit_stripes'] = { main: '#f4f4f4', stripe: '#161616', trim: '#d9d9d9' };
    // the island's own warm skin (the procedural characters'): the part's paler skin read olive under the island's light
    const transformation = look.prisoner ? null : TRANSFORMATIONS?.match(look);
    return { parts: Object.values(parts), colors, tint: { skin: look.skinColor || SKIN, ...(tint || {}) },
      ...(transformation ? { transformation: `character.transform.${transformation.id}.${TRANSFORMATIONS.modeOf(transformation, look)}` } : {}) };
  }

  // v1.10.36 10월 할로윈: the plaza's landmark in the fountain's place (pedestal, and the jack-o'-lantern on it at 1.05)
  const HWL = '/assets/island/halloween-v1';
  // v1.10.41 관공서 확장 (Codex 16 시장·관공서 v2): the marble town hall (front +Z, its 15 x 10 body on the 16.2 x 12.6
  // terrace), the yard's wall pieces (a 2 m panel from its left end along +x, posts, corners, the gate's pillars), planters
  // and the grand lamps; the mayor's suit (NPC only, never sold)
  const TH2 = '/assets/island/townhall-v2';
  const th2 = (file, extra = {}) => ({ url: `${TH2}/${file}.glb`, low: { url: `${TH2}/${file}_low.glb` }, ...extra });
  REGISTRY['facility.townhall'] = th2('townhall_marble', { near: 90, snow: true });
  Object.assign(REGISTRY, { 'townhall.wall': th2('marble_wall_2m', { near: 40 }), 'townhall.post': th2('marble_wall_post', { near: 40 }), 'townhall.corner': th2('marble_wall_corner', { near: 40 }),
    'townhall.gatePillar': th2('marble_gate_pillar', { near: 50 }), 'townhall.planter': th2('marble_planter', { near: 40 }), 'townhall.lampA': th2('lamp_grand_a', { near: 50 }), 'townhall.lampB': th2('lamp_grand_b', { near: 50 }) });
  // v1.10.42 낚시 (Codex 12): the rod (its tip at FISH_TIP in its own space, the line drawn by the game), the bobber
  // (the water line at y 0) and the eight fish (centred on their grip), held in the right hand
  const FISH = '/assets/island/fishing-v1';
  const fishFile = (file, extra = {}) => ({ url: `${FISH}/${file}.glb`, low: { url: `${FISH}/${file}_low.glb` }, shadows: false, ...extra });
  REGISTRY['fishing.rod'] = fishFile('quest_fishing_rod'); REGISTRY['fishing.bobber'] = fishFile('bobber');
  for (const s of ['anchovy', 'mackerel', 'goby', 'cutlassfish', 'pufferfish', 'octopus', 'stingray', 'giant_tuna']) REGISTRY[`fish.${s}`] = fishFile(`fish_${s}`);
  // v1.10.90 낚시 도감 21종 (assets 40): eight river fish and five sea fish, held the same way as the first eight
  for (const s of ['crucian_carp', 'carp', 'pale_chub', 'sweetfish', 'catfish', 'mandarin_fish', 'eel', 'smelt', 'mullet', 'flatfish', 'sea_bass', 'gizzard_shad', 'rockfish']) REGISTRY[`fish.${s}`] = fishFile(`fish_${s}`);
  for (const s of ['yellowtail', 'red_seabream', 'horse_mackerel', 'filefish', 'cod', 'squid', 'blue_crab', 'seahorse', 'crayfish', 'medaka', 'bagrid_catfish', 'masu_salmon', 'sturgeon']) REGISTRY[`fish.${s}`] = fishFile(`fish_${s}`); // v1.10.231 assets 85: 13 more (the 도감 34)
  for (const s of ['dotdom', 'giant_squid', 'sunfish', 'giant_octopus', 'snakehead', 'salmon', 'king_catfish', 'taimen', 'golden_carp', 'minnow', 'bitterling', 'bluegill', 'barbel_steed', 'bass', 'rainbow_trout', 'aucha_perch', 'lenok', 'kumgang_minnow', 'striped_beakperch' /* (1.10.378 assets 132: 별마루섬's three) */]) REGISTRY[`fish.${s}`] = fishFile(`fish_${s}`); // v1.10.259 assets 91 (big 9) and 93 (fresh 7)
  REGISTRY['landmark.halloween.pedestal'] = { url: `${HWL}/pedestal.glb`, low: { url: `${HWL}/pedestal_low.glb` }, near: 70 };
  REGISTRY['landmark.halloween.lantern'] = { url: `${HWL}/jack_o_lantern.glb`, low: { url: `${HWL}/jack_o_lantern_low.glb` }, near: 70 };
  // v1.10.39 섬 전체 할로윈 꾸미기 (Codex decor pack 2026-10-07): the batches of island-halloween.js, at their stand-ins'
  // matrices (strings: left hook at the origin, 4 m along +x), the bat a looping Flap
  const HWD = '/assets/island/halloween-decor-v1';
  const hwd = (file, extra = {}) => ({ url: `${HWD}/${file}.glb`, low: { url: `${HWD}/${file}_low.glb` }, near: 35, ...extra });
  Object.assign(REGISTRY, {
    'halloween.pumpkinA': hwd('pumpkin_small_a', { scale: 1.45 }), 'halloween.pumpkinB': hwd('pumpkin_small_b', { scale: 1.45 }),
    'halloween.stack': hwd('pumpkin_stack', { scale: 1.2 }), 'halloween.hay': hwd('hay_bale'), 'halloween.scarecrow': hwd('scarecrow'),
    'halloween.cauldron': hwd('cauldron'), 'halloween.broom': hwd('broom_hay'),
    'halloween.bunting': hwd('bunting', { shadows: false }), 'halloween.lights': hwd('string_lights', { shadows: false }),
    'halloween.bat': hwd('bat', { scale: 1.3, shadows: false, near: 60 }),
    'halloween.candyBag': hwd('candy_bag', { scale: 1.3 }), 'halloween.candyBasket': hwd('candy_basket'),
  });

  // v1.10.31 잡초 채집·생활 소품: the weed (a light model that stands apart from the grass, the same in every season)
  // and the one pulled out with its roots (in the hand a moment); the finds of the island events as the 2026-10-05
  // interaction props (their kinds, rules and rewards unchanged -- only their look)
  // (v1.10.310 잡초 편입: the weeds are assets 106's three -- weed.* below; weed_standing / weed_rooted no longer drawn)
  const prop = (name, extra = {}) => ({ url: `${CH}/props/${name}.glb`, shadows: false, ...extra });
  Object.assign(REGISTRY, {
    'prop.event.trash_can': prop('trash_can'), 'prop.event.trash_bottle': prop('trash_bottle'),
    'prop.event.paper_litter': { url: '/assets/island/gaps-v1/props/paper_litter.glb', low: { url: '/assets/island/gaps-v1/props/paper_litter_low.glb' }, shadows: false, near: 40 },
    'prop.event.herb': prop('herb'), 'prop.event.berry': prop('berries'), 'prop.event.mushroom': prop('mushrooms'),
    'prop.event.coin': prop('coin'), 'prop.event.wallet': prop('wallet'), 'prop.event.lost_item': prop('lost_teddy'), 'prop.event.camera': prop('camera'),
    // v1.10.32 생활 소품: a lost thing is a teddy or a pouch, a berry find a bush or fruit on the grass (each event's own,
    // the same everywhere), and a gatherer's basket in the hand while picking (the same events, rules and rewards)
    'prop.event.lost_pouch': { url: '/assets/island/gaps-v1/props/lost_pouch.glb', low: { url: '/assets/island/gaps-v1/props/lost_pouch_low.glb' }, shadows: false, near: 40 },
    'prop.event.fruit': { url: '/assets/island/gaps-v1/props/fruit_pickup.glb', low: { url: '/assets/island/gaps-v1/props/fruit_pickup_low.glb' }, shadows: false, near: 40 },
    'prop.event.basket': prop('collection_basket'),
  });

  // (변신 옷 정리 2026-10-21: the animal and character parts that came with the transformations are gone -- lib/skins.js
  // RETIRED_PART_IDS; the transformations themselves stay, below)
  // v1.10.74 스킨 2배 (Codex 27, plaza/skins-x2.js): the same rig and fitting; each part's own `primary` dye material
  // (only the original designs are dyeable, lib/skins.js DYEABLE)
  const X2 = typeof module === 'object' && module.exports ? require('./skins-x2.js') : globalThis.SkinsX2;
  const TRANSFORMATIONS = typeof module === 'object' && module.exports ? require('./character-transformations.js') : globalThis.CharacterTransformations;
  for (const c of TRANSFORMATIONS?.characters || []) {
    for (const [mode, variant] of Object.entries(c.variants)) REGISTRY[`character.transform.${c.id}.${mode}`] = {
      url: variant.url, low: { url: variant.lowUrl }, near: 22, rotationY: Math.PI,
      nativeRig: variant.rig, character: c.id, transformationMode: mode,
    };
    REGISTRY[`character.transform.${c.id}`] = REGISTRY[`character.transform.${c.id}.${c.defaultVariant}`];
  }
  /* (562, assets 231: the five heroes seven heads tall on the new body's 56 bones, +z ahead -- worn as the new body is (asset-loader wear), its motions,
     holds and seat; made 1.61 m tall, `scale` to the player's) */
  for (const id of ['superman', 'batman', 'ironman', 'spiderman', 'captainamerica']) REGISTRY[`character.transform.${id}`] = REGISTRY[`character.transform.${id}.current`] = {
    url: `${CH}/heroes226/${id}.glb`, low: { url: `${CH}/heroes226/${id}_low.glb` }, near: 22, rotationY: 0, scale: 1.28, hero226: true, character: id, transformationMode: 'current' };
  const X2_FIT = (slot) => (slot === 'outfit' ? { dye: 'primary', replaces: ['top', 'bottom'] } : slot === 'hat' ? { dye: 'primary', cover: 1.95 } : slot === 'shoes' ? { dye: 'primary', replaces: ['shoes'] } : slot === 'necklace' ? {} : { dye: 'primary' });
  // v1.10.294 (문제 기록 「건」): a hat whose brim floated over the hair -- seated lower by its own sink (the hair's cut line with it)
  const X2_HAT_SEAT = Object.freeze({ coral_tiara: { sink: 0.03 } });
  for (const [slot, items] of Object.entries(X2?.X2_ITEMS || {})) for (const [, , file] of items) {
    REGISTRY[`wear.x2_${slot}_${file}`] = part(`x2_${slot}_${file}`, slot, { ...X2_FIT(slot), ...(slot === 'hat' ? X2_HAT_SEAT[file] : null) }); WARDROBE[`avatar_x2_${slot}_${file}`] = `wear.x2_${slot}_${file}`;
  }
  // 옷 뚫림 B (2026-10-21): the long skirts and robes -- their wearers' arms turn out a little (asset-loader skirtArms)
  for (const id of ['wear.outfit_dress', 'wear.outfit_hw_ghost', 'wear.outfit_hw_witch', 'wear.outfit_robe', 'wear.outfit_raincoat', ...['kite_festival', 'rain_gauge', 'noodle_chef', 'bamboo_weaver', 'moon_courier', 'reef_chemist', 'solstice_coat', 'tea_master'].map((f) => `wear.x2_outfit_${f}`)]) if (REGISTRY[id]) REGISTRY[id].fit = { ...REGISTRY[id].fit, skirtArms: true };
  // B 46 겨울 축제 의상: on the common rig like the others; the 산타 옷 wears its own body under it (as 포차코's outfit)
  for (const [slot, , , file] of X2?.WINTER_ITEMS || []) {
    const { dye, ...fit } = X2_FIT(slot); const key = file.slice(5);
    REGISTRY[`wear.winter_${key}`] = { url: `${CH}/wear-winter/${file}.glb`, low: { url: `${CH}/wear-winter/${file}_low.glb` }, fit: { slot, ...fit } }; WARDROBE[`avatar_winter_${key}`] = `wear.winter_${key}`;
  }
  if (REGISTRY['wear.winter_hat_earmuffs']) delete REGISTRY['wear.winter_hat_earmuffs'].fit.cover; // (X1: an open band -- the hair stays, bun and all, assets 77)
  if (REGISTRY['wear.winter_outfit_santa']) REGISTRY['wear.winter_outfit_santa'].body = { url: `${CH}/wear-winter/body_winter_fitted.glb`, lowUrl: `${CH}/wear-winter/body_winter_fitted_low.glb` };
  // v1.10.91 변신 의상실 (assets 42): the booth with its mirror, and its keeper (the common rig)
  REGISTRY['character.transformer'] = { url: `${CH}/npc_transformer.glb`, low: { url: `${CH}/npc_transformer_low.glb` }, rotationY: Math.PI, motions: true };
  Object.assign(REGISTRY['character.base'].animations, { nod: 'Nod', clap: 'Clap', pickFruit: 'PickFruit' });
  // v1.10.93 마을 주민·결과 소품 (assets 39, IDEAS #future-island-minigames): seven residents on the common rig (moved by the
  // common motions) and what their weeks of help change on the island -- the mural in four stages, the easel, the busking
  // stage and the guitar (Hand.R), the lamps, the stepping stones, the tables
  for (const n of ['painter', 'stationmaster', 'busker', 'electrician', 'builder', 'librarian', 'gazebo_grandpa']) REGISTRY[`character.${n}`] = { url: `${CH}/npc_${n}.glb`, low: { url: `${CH}/npc_${n}_low.glb` }, rotationY: Math.PI, motions: true };
  // F3 배회 주민 10명 고유 외형 (assets 51 v2, 2026-10-24): each walking islander their own model on the common rig (island-cast
  // WALKERS order), made at the body's own size (`baked`); 가람 the stone child at 0.75. headTop: the top of ears or hat in
  // game metres (the speech bubble over it); lean: the upper body forward, degrees (the README's -- drawn only)
  const WALKER_LOOKS = Object.freeze([['bomi', 2.75, 0], ['sea_grandpa', 2.12, 5], ['haram', 2.16, 1], ['duri', 2.25, 2], ['noeul_granny', 2.25, 8], ['detective_oh', 2.31, 2], ['daon', 2.54, 1], ['barami', 2.2, 3], ['isol', 2.17, 2], ['garam', 1.63, 1]]
    .map(([id, headTop, lean]) => Object.freeze({ id, headTop, lean, model: `character.walker.${id}` })));
  // v1.10.213 주민 근무표 A (assets 84·83, legs and hands assets 88): the other 17 islanders -- 14 named, 3 civil servants --
  // each in two looks, at work (`_work`) and on a day off (`_off`), on the common rig like the ten (`baked`, their own
  // gameScale; 콩이 0.45). headTop: the top of the model (its bounds) at that scale, for the name tag and the bubble.
  const RESIDENT_LOOKS = Object.freeze([['bandi_off', 0.73, 1.75], ['bandi_work', 0.73, 1.75], ['bawi_off', 1.28, 2.67], ['bawi_work', 1.28, 2.84], ['bitna_off', 1.18, 2.49], ['bitna_work', 1.18, 2.76], ['cheori_off', 0.9, 1.67], ['cheori_work', 0.9, 1.79], ['garak_off', 1.22, 2.74], ['garak_work', 1.22, 2.74], ['goeun_off', 1, 1.94], ['goeun_work', 1, 2.09], ['handeul_off', 1.3, 2.30], ['handeul_work', 1.3, 2.52], ['hangyeol_off', 0.89, 1.99], ['hangyeol_work', 0.89, 1.66], ['kkotnim_off', 0.62, 1.35], ['kkotnim_work', 0.62, 1.35], ['kongi_off', 0.39, 0.95], ['kongi_work', 0.39, 0.95], ['maru_off', 1.02, 2.47], ['maru_work', 1.02, 2.28], ['mulgyeol_off', 1.06, 2.10], ['mulgyeol_work', 1.06, 2.10], ['neuti_off', 0.85, 2.03], ['neuti_work', 0.85, 2.03], ['useong_off', 1.15, 2.39], ['useong_work', 1.15, 2.43], ['danbi_off', 0.82, 1.57], ['danbi_work', 0.82, 1.57], ['hansol_off', 0.95, 1.98], ['hansol_work', 0.95, 1.98], ['saerom_off', 1.12, 2.73], ['saerom_work', 1.12, 2.73],
    ['darae_off', 0.86, 1.79, 6], ['darae_work', 0.86, 1.79, 6],
    /* (204, 454 A: the six walkers in two looks like the islanders -- at their own size, the day's one fetched) */
    ['bomi_off', 1, 2.35], ['bomi_work', 1, 2.35], ['haram_off', 1, 2.09], ['haram_work', 1, 2.09], ['duri_off', 1, 1.98], ['duri_work', 1, 2.01], ['detective_oh_off', 1, 1.94], ['detective_oh_work', 1, 1.94], ['daon_off', 1, 1.73], ['daon_work', 1, 2.06], ['isol_off', 1, 1.70], ['isol_work', 1, 1.70]] /* (v1.10.288 다래, assets 110: 0.86, the upper body 6° forward) */
    .map(([id, scale, headTop, lean = 0]) => Object.freeze({ id, resident: id.replace(/_(work|off)$/, ''), scale, headTop, lean, model: `character.walker.${id}` })));
  for (const r of RESIDENT_LOOKS) REGISTRY[r.model] = { url: `${CH}/npc_walker_${r.id}.glb`, low: { url: `${CH}/npc_walker_${r.id}_low.glb` }, rotationY: Math.PI, motions: true, baked: true, ...(r.scale !== 1 ? { scale: r.scale } : {}) };
  // who stands where today (until the roster, v1.10.215): the quest islanders by their story, the 관공서's desks, the gate, the jail
  const RESIDENT_AT = Object.freeze({ photographer: 'bitna', photomemory: 'bitna', granny: 'kkotnim', fisher: 'mulgyeol', farmer: 'handeul', painter: 'goeun', stationmaster: 'cheori', busker: 'garak', electrician: 'bandi', builder: 'bawi', librarian: 'hangyeol', grandpa: 'neuti', kid: 'kongi',
    'clerk:civil': 'danbi', 'clerk:tax': 'hansol', 'clerk:bank': 'saerom', 'clerk:rename': 'darae', mayor: 'maru', warden: 'useong' });
  const residentLook = (post, kind = 'work') => RESIDENT_AT[post] ? RESIDENT_LOOKS.find((r) => r.id === `${RESIDENT_AT[post]}_${kind}`) || null : null;
  // v1.10.215 주민 근무표: islander n (island-cast RESIDENTS) at a post -- one of the ten in their own model, the others at work
  const RESIDENT_IDS = Object.freeze(['kkotnim', 'mulgyeol', 'bitna', 'handeul', 'kongi', 'goeun', 'cheori', 'garak', 'bandi', 'bawi', 'hangyeol', 'neuti', 'useong', 'maru', 'danbi', 'hansol', 'saerom', 'darae']); // (10..27)
  const lookOf = (n, kind = 'work') => (n < WALKER_LOOKS.length ? RESIDENT_LOOKS.find((r) => r.id === `${WALKER_LOOKS[n].id}_${kind}`) || { ...WALKER_LOOKS[n], resident: WALKER_LOOKS[n].id } : RESIDENT_LOOKS.find((r) => r.id === `${RESIDENT_IDS[n - WALKER_LOOKS.length]}_${kind}`) || null); /* (C2: walking -- 'off') */
  for (const w of WALKER_LOOKS) if (!REGISTRY[`character.walker.${w.id}_work`]) REGISTRY[w.model] = { url: `${CH}/npc_walker_${w.id}.glb`, low: { url: `${CH}/npc_walker_${w.id}_low.glb` }, rotationY: Math.PI, motions: true, baked: true, ...(w.id === 'garam' ? { scale: 0.75 } : {}) };
  // v1.10.264 주민 표정 (assets 102): each islander's 12 expression pieces (101's names), made in its Head bone's space -- the
  // islander files carry their own eyes and mouth apart (face_eyes_base, face_mouth_base) to give way to them
  for (const p of new Set([...WALKER_LOOKS.map((w) => w.id), ...RESIDENT_LOOKS.map((r) => r.resident)])) REGISTRY[`npc_face.${p}`] = { url: `${CH}/npc_face_${p}.glb`, near: 30, shadows: false };
  // v1.10.320 섬 주식 (assets 118·118b·119): the 증권거래소 outside (its board a canvas, the door and footprint read from its nodes)
  // and its room (one board, the small counter); 테드 창, its clerk -- at work only, on the common rig at 1.04, his own faces
  REGISTRY['facility.stocks'] = { url: '/assets/island/stocks-v1/stock_exchange.glb', low: { url: '/assets/island/stocks-v1/stock_exchange_low.glb' }, near: 70, snow: true, keepNodes: true, rotationY: Math.PI }; /* (its front -Z: turned to the spot's face, as the jail's) */
  REGISTRY['stocks.room'] = { url: '/assets/island/stocks-v1/stock_exchange_room.glb', low: null, near: 40, keepNodes: true, shadows: false };
  REGISTRY['character.walker.ted_work'] = { url: `${CH}/npc_walker_ted_work.glb`, low: { url: `${CH}/npc_walker_ted_work_low.glb` }, rotationY: Math.PI, motions: true, baked: true, scale: 1.04 };
  // 1.10.328 주민 성격별 동작 (assets 123 presets.json, notes docs/resident-motion-presets-20261114.md): each kind its own Idle,
  // SlowWalk and Walk (and Run, or the common one; 어르신 run on their Walk, 노을 played faster), made for the common 1 / 4.2 /
  // 6.2 m/s at full size -- times each islander's size (콩이 0.45: its playback at most 2x, asset-pipeline). The lean stays the looks'
  const MOTION_PRESETS = Object.freeze({
    Elder: ['Walk_Elder', 1, { sea_grandpa: 1, kkotnim_work: 0.62, kkotnim_off: 0.62, neuti_work: 0.8, neuti_off: 0.8 }],
    ElderBrisk: ['Walk_ElderBrisk', 6.2 / 4.2, { noeul_granny: 1 }],
    Kid: ['Run_Kid', 1, { garam: 0.75, kongi_work: 0.45, kongi_off: 0.45 }],
    Formal: ['Run', 1, { useong_off: 1.15, useong_work: 1.15, danbi_off: 0.82, danbi_work: 0.82, hansol_off: 0.95, hansol_work: 0.95, saerom_off: 1.12, saerom_work: 1.12, darae_off: 0.86, darae_work: 0.86, hangyeol_off: 0.78, hangyeol_work: 0.78, ted_work: 1.04 }],
    Sleuth: ['Run', 1, { detective_oh_work: 1, detective_oh_off: 1 }],
    /* (447 D2 결정 110 A: 빛나 back on the Dreamy swing -- assets 184 put her camera on her chest, her hands free; 151's *_Photo out of use) */
    Dreamy: ['Run', 1, { haram_work: 1, haram_off: 1, isol_work: 1, isol_off: 1, goeun_off: 0.88, goeun_work: 0.88, garak_off: 1.22, garak_work: 1.22, bitna_off: 1.18, bitna_work: 1.18 }],
    Brisk: ['Run_Brisk', 1, { barami: 1, daon_work: 1, daon_off: 1, cheori_off: 0.82, cheori_work: 0.82, bawi_off: 1.28, bawi_work: 1.28, handeul_off: 1.3, handeul_work: 1.3 }],
  });
  for (const [kind, [run, runRate, residents]] of Object.entries(MOTION_PRESETS)) {
    const animations = { idle: `Idle_${kind}`, slow: `SlowWalk_${kind}`, walk: `Walk_${kind}`, run };
    const clips = Object.fromEntries([...new Set(Object.values(animations))].filter((n) => !MOTIONS.includes(n)).map((n) => [n, `${CH}/motions/${n}.glb`]));
    for (const [id, size] of Object.entries(residents)) {
      const entry = REGISTRY[`character.walker.${id}`]; if (!entry) continue;
      entry.preset = Object.freeze({ kind, animations, clips, speeds: { slow: 1 * size, walk: 4.2 * size, run: 6.2 * size }, rates: { slow: 1, walk: 1, run: runRate } });
    }
  }
  /* (392 A assets 200 마루 최종: his own 14 -- 377 B's arms-in bakes on the same names as the common ones, each in its place (the loader takes a preset's
     file over the common one of the same name); the rest common, his gaits at the common speeds) */
  for (const id of ['maru_off', 'maru_work']) { const e = REGISTRY[`character.walker.${id}`]; if (e) e.preset = Object.freeze({ kind: 'Maru', animations: {}, clips: Object.freeze(Object.fromEntries(['Idle', 'Walk', 'SlowWalk', 'Run', 'SitIdle', 'Wave', 'Give', 'Interact', 'Pickup', 'GreetingSmall', 'Receive', 'Usher', 'Bow', 'Clap'].map((n) => [n, `${CH}/motions/Maru_${n}.glb`]))) }); }
  /* (413 A assets 200 · 201: 바람이 + 2무리 -- each their own bakes on the 마루 392 frame, the same names as the common and their kind's (the loader
     takes a preset's file first); their kind's gaits and speeds kept; 반디 had none -- 마루's way, the common gaits) */
  const COMMON14 = ['Idle', 'Walk', 'SlowWalk', 'Run', 'SitIdle', 'Wave', 'Give', 'Interact', 'Pickup', 'GreetingSmall', 'Receive', 'Cheer', 'Usher', 'Clap'];
  const OWN_CLIPS = { Barami: [...COMMON14, 'Bow', 'Idle_Brisk', 'SlowWalk_Brisk', 'Walk_Brisk', 'Run_Brisk'], Noeul: [...COMMON14, 'Idle_ElderBrisk', 'SlowWalk_ElderBrisk', 'Walk_ElderBrisk'],
    Garam: [...COMMON14, 'Bow', 'Idle_Kid', 'SlowWalk_Kid', 'Walk_Kid', 'Run_Kid'], Bandi: COMMON14, Bawi: [...COMMON14, 'Bow', 'Idle_Brisk', 'SlowWalk_Brisk', 'Walk_Brisk', 'Run_Brisk'],
    Haesong: [...COMMON14, 'Bow', 'Idle_Elder', 'SlowWalk_Elder', 'Walk_Elder'],
    /* (202 3무리, assets 200: 우성's long-armed bakes, 테드 on the same bytes; 단비's short-armed ones, 다래 · 한솔 · 새롬 on the same -- 한결 keeps the common Formal) */
    Useong: [...COMMON14, 'Bow', 'Idle_Formal', 'SlowWalk_Formal', 'Walk_Formal'], Danbi: [...COMMON14, 'Bow', 'Idle_Formal', 'SlowWalk_Formal', 'Walk_Formal'],
    /* (203 4무리, assets 200: 꽃님 Elder · 한들 Brisk on their own frames, 물결 the common only; 빛나 her own Dreamy three and 단비's short-armed
       common ones -- `Owner/Clip`: another's file under the same name. Each kind's own names left to the others who share them) */
    Kkotnim: [...COMMON14, 'Bow', 'Idle_Elder', 'SlowWalk_Elder', 'Walk_Elder'], Mulgyeol: [...COMMON14, 'Bow'], Handeul: [...COMMON14, 'Bow', 'Idle_Brisk', 'SlowWalk_Brisk', 'Walk_Brisk', 'Run_Brisk'],
    Bitna: [...[...COMMON14, 'Bow'].map((n) => `Danbi/${n}`), 'Idle_Dreamy', 'SlowWalk_Dreamy', 'Walk_Dreamy'],
    /* (203 남은 6, assets 200 after 448 A: each on their own bakes and kind) */
    Goeun: [...COMMON14, 'Bow', 'Idle_Dreamy', 'SlowWalk_Dreamy', 'Walk_Dreamy'], Cheori: [...COMMON14, 'Bow', 'Idle_Brisk', 'SlowWalk_Brisk', 'Walk_Brisk', 'Handeul/Run_Brisk'] /* (his kind's run: 한들's bake) */, Garak: [...COMMON14, 'Bow', 'Idle_Dreamy', 'SlowWalk_Dreamy', 'Walk_Dreamy'],
    Hangyeol: [...COMMON14, 'Bow', 'Idle_Formal', 'SlowWalk_Formal', 'Walk_Formal'], Neuti: [...COMMON14, 'Bow', 'Idle_Elder', 'SlowWalk_Elder', 'Walk_Elder'], Kongi: [...COMMON14, 'Bow', 'Idle_Kid', 'SlowWalk_Kid', 'Walk_Kid', 'Run_Kid'],
    /* (204 걷는 이 7명, assets 200 28~34) */
    Bomi: [...COMMON14, 'Bow'], Duri: [...COMMON14, 'Bow'], Morak: [...COMMON14, 'Bow'], Haram: [...COMMON14, 'Bow', 'Idle_Dreamy', 'SlowWalk_Dreamy', 'Walk_Dreamy'], Isol: [...COMMON14, 'Bow', 'Idle_Dreamy', 'SlowWalk_Dreamy', 'Walk_Dreamy'],
    Nuri: [...COMMON14, 'Bow', 'Idle_Sleuth', 'SlowWalk_Sleuth', 'Walk_Sleuth'], Daon: [...COMMON14, 'Bow', 'Idle_Brisk', 'SlowWalk_Brisk', 'Walk_Brisk', 'Run_Brisk'] };
  /* (1.10.414 S2 assets 177: 모락, the camp's keeper -- standing at the office, on the common rig at 0.9, his own faces; 204: his own motions) */
  REGISTRY['character.walker.morak_work'] = { url: `${CH}/npc_walker_morak_work.glb`, low: { url: `${CH}/npc_walker_morak_work_low.glb` }, rotationY: Math.PI, motions: true, baked: true, scale: 0.9 };
  for (const [id, who] of Object.entries({ barami: 'Barami', noeul_granny: 'Noeul', garam: 'Garam', bandi_work: 'Bandi', bandi_off: 'Bandi', bawi_work: 'Bawi', bawi_off: 'Bawi', sea_grandpa: 'Haesong',
    useong_work: 'Useong', useong_off: 'Useong', ted_work: 'Useong', danbi_work: 'Danbi', danbi_off: 'Danbi', darae_work: 'Danbi', darae_off: 'Danbi', hansol_work: 'Danbi', hansol_off: 'Danbi', saerom_work: 'Danbi', saerom_off: 'Danbi',
    kkotnim_work: 'Kkotnim', kkotnim_off: 'Kkotnim', mulgyeol_work: 'Mulgyeol', mulgyeol_off: 'Mulgyeol', handeul_work: 'Handeul', handeul_off: 'Handeul', bitna_work: 'Bitna', bitna_off: 'Bitna',
    goeun_work: 'Goeun', goeun_off: 'Goeun', cheori_work: 'Cheori', cheori_off: 'Cheori', garak_work: 'Garak', garak_off: 'Garak', hangyeol_work: 'Hangyeol', hangyeol_off: 'Hangyeol', neuti_work: 'Neuti', neuti_off: 'Neuti', kongi_work: 'Kongi', kongi_off: 'Kongi',
    bomi_work: 'Bomi', bomi_off: 'Bomi', haram_work: 'Haram', haram_off: 'Haram', duri_work: 'Duri', duri_off: 'Duri', detective_oh_work: 'Nuri', detective_oh_off: 'Nuri', daon_work: 'Daon', daon_off: 'Daon', isol_work: 'Isol', isol_off: 'Isol', morak_work: 'Morak' })) {
    const e = REGISTRY[`character.walker.${id}`]; if (!e) continue; const clips = Object.fromEntries(OWN_CLIPS[who].map((n) => { const [w, c] = n.includes('/') ? n.split('/') : [who, n]; return [c, `${CH}/motions/${w}_${c}.glb`]; }));
    e.preset = Object.freeze(e.preset ? { ...e.preset, clips: Object.freeze(clips) } : { kind: who, animations: {}, clips: Object.freeze(clips) });
  }
  /* (447 D2 문제 기록 16615fe1, assets 184: 빛나's camera taken up from her chest to shoot -- 2.6 s, its click at 1.45; played by plaza-scene) */
  for (const id of ['bitna_off', 'bitna_work']) { const e = REGISTRY[`character.walker.${id}`]; e.preset = Object.freeze({ ...e.preset, animations: { ...e.preset.animations, shoot: 'Photo_Shoot' }, clips: { ...e.preset.clips, Photo_Shoot: `${CH}/motions/Photo_Shoot.glb` } }); }
  REGISTRY['npc_face.ted'] = { url: `${CH}/npc_face_ted.glb`, near: 30, shadows: false };
  REGISTRY['npc_face.morak'] = { url: `${CH}/npc_face_morak.glb`, near: 30, shadows: false };
  REGISTRY['character.walker.bamgyeol_work'] = { url: `${CH}/npc_walker_bamgyeol_work.glb`, low: { url: `${CH}/npc_walker_bamgyeol_work_low.glb` }, rotationY: Math.PI, motions: true, baked: true, scale: 1.03 }; // (D3 assets 189: 밤결, the den's bartender)
  REGISTRY['npc_face.bamgyeol'] = { url: `${CH}/npc_face_bamgyeol.glb`, near: 30, shadows: false };
  const village = (file, extra = {}) => ({ url: `/assets/island/village-v1/${file}.glb`, low: { url: `/assets/island/village-v1/${file}_low.glb` }, near: 50, ...extra });
  for (const s of [0, 1, 2, 3]) { REGISTRY[`village.mural.${s}`] = village(`mural_stage${s}`); REGISTRY[`village.stepstones.${s}`] = village(`stepstones_stage${s}`); }
  for (const p of ['easel', 'busk_stage', 'lamp_broken', 'lamp_fixed', 'toolbox', 'bookcart', 'table_omok', 'table_cards']) REGISTRY[`village.${p}`] = village(p);
  REGISTRY['village.guitar'] = village('guitar', { shadows: false });
  for (const p of ['lamp_broken', 'lamp_fixed']) REGISTRY[`village.${p}`].scale = 0.85; // (the island lamp's own size, prop.lamp)
  // B 44 민원실 넓히기 (assets 44 townhall-v3): the 28 x 18 m room, the three desks, the marble seats and benches, the lobby
  // props, and the three clerks on the common rig
  const th3 = (file) => ({ url: `/assets/island/townhall-v3/${file}.glb`, low: { url: `/assets/island/townhall-v3/${file}_low.glb` } });
  for (const f of ['townhall_interior', 'desk_civil', 'desk_tax', 'desk_bank', 'chair_marble', 'bench_marble', 'ticket_machine', 'notice_board', 'plant_pot', 'mayor_door', 'flag_stand', 'water_cooler', 'counter_bell', 'rope_stand']) REGISTRY[`townhall3.${f}`] = th3(f);
  for (const n of ['civil', 'tax', 'bank']) REGISTRY[`character.clerk_${n}`] = { url: `${CH}/npc_clerk_${n}.glb`, low: { url: `${CH}/npc_clerk_${n}_low.glb` }, rotationY: Math.PI, motions: true };
  // B 45 꽃·나무 심기 (assets 45 planting-v1): the stages of a flower (five colours from the bud on) and of a tree, the
  // fertilizer's mark
  for (const f of ["flower_stage0","flower_stage1","flower_stage2_red","flower_stage3_red","flower_stage2_yellow","flower_stage3_yellow","flower_stage2_white","flower_stage3_white","flower_stage2_pink","flower_stage3_pink","flower_stage2_purple","flower_stage3_purple","tree_stage0","tree_stage1","tree_stage2","tree_stage3","fertilized_mark"]) REGISTRY[`plant.${f}`] = { url: `/assets/island/planting-v1/${f}.glb`, low: { url: `/assets/island/planting-v1/${f}_low.glb` }, near: 40 };
  // B 46 겨울 축제 (assets 46 winter-v1): the plaza's tree on the fountain's spot, the props, the snow laid over the plaza's
  // lamps and benches (overlays, in the props' own frame); the lamp's own 0.85 is the overlay's too
  const winter = (file, extra = {}) => ({ url: `/assets/island/winter-v1/${file}.glb`, low: { url: `/assets/island/winter-v1/${file}_low.glb` }, near: 60, ...extra });
  for (const f of ['landmark_winter_tree', 'landmark_winter_base', 'snowman_classic', 'snowman_little', 'gift_box_red', 'gift_box_green', 'gift_box_blue', 'wreath', 'garland', 'candy_cane', 'snow_pile_round', 'snow_pile_long', 'sleigh', 'lights_string', 'bench_snow', 'lamp_winter']) REGISTRY[`winter.${f}`] = winter(f);
  // B 47 함께하는 섬 (assets 47 together-v1): birthday decorations, the 우체통 and its letter and parcel, the guide's arrow, the
  // bug net and twelve insects, the museum, three pets -- each as together.<file>; the guide on the common rig
  for (const f of ["birthday_balloons","birthday_banner","birthday_cake","confetti_burst","mailbox","letter","parcel","guide_arrow","tool_bugnet","insect_butterfly_cabbage","insect_butterfly_swallowtail","insect_butterfly_blue","insect_dragonfly_red","insect_dragonfly_emperor","insect_cicada","insect_rhinoceros_beetle","insect_stag_beetle","insect_ladybird","insect_firefly","insect_grasshopper","insect_snail","museum_exterior","museum_case","museum_tank","museum_frame","pet_puppy","pet_kitten","pet_bird"]) REGISTRY[`together.${f}`] = { url: `/assets/island/together-v1/${f}.glb`, low: { url: `/assets/island/together-v1/${f}_low.glb` }, near: 40 };
  // v1.10.222 섬 가꾸기 사업 (assets 71 projects-v1): the six works and the works fence, each as project.<file> (shown once a project
  // is at its works or open)
  for (const f of ['bridge_stone', 'flower_planter', 'promenade', 'lookout', 'string_lights', 'uplight', 'works', 'fountain']) REGISTRY[`project.${f}`] = { url: `/assets/island/projects-v1/${f}.glb`, low: { url: `/assets/island/projects-v1/${f}_low.glb` }, near: 45, nightGlow: true }; // (v1.10.223: their lamps and bulbs lit at night only)
  REGISTRY['project.fountain_water'] = { url: '/assets/island/projects-v1/fountain_water.glb', low: { url: '/assets/island/projects-v1/fountain_water_low.glb' }, near: 45, keepNodes: true, shadows: false }; /* (1.10.423 다듬기 164 ②: its ripples and jet move -- plaza-scene stepFountainWater) */
  // v1.10.225 마당 꾸미기 (assets 70 yard-v1): the yard's twelve, yard.<shape> (instanced over the lots, Low far off; the two
  // lamps' glow lit at night only)
  for (const f of ['fence_wood', 'fence_stone', 'fence_flower', 'stepping_stones', 'garden_light', 'birdhouse', 'flowerbed', 'planter_box', 'mailbox', 'bench', 'lantern_stone', 'arch']) REGISTRY[`yard.${f}`] = { url: `/assets/island/yard-v1/${f}.glb`, low: { url: `/assets/island/yard-v1/${f}_low.glb` }, near: 30, nightGlow: true };
  // 1.10.386 마당 창고 (assets 160 storehouse.json, 사용자 결정 32 「A」 붉은 헛간): yard.storehouse_<stage>.<roof> -- each lot's own model, its
  // `roof` material painted the house's roof colour as linear values (setRGB r/255.. as the houses' roof vertex colours -- a hex `color.set`
  // made only this roof darker), the winter snow on its gable, stage 4's lamp lit at night
  const STORE_ROOF = { red: [0.788, 0.416, 0.29], blue: [0.353, 0.498, 0.682], green: [0.435, 0.604, 0.353], brown: [0.541, 0.373, 0.243], charcoal: [0.29, 0.31, 0.341], orange: [0.851, 0.541, 0.239], mint: [0.498, 0.749, 0.659], purple: [0.541, 0.435, 0.69] }; /* (450: the eight roofs of 집 꾸미기 ①) */
  for (let s = 1; s <= 4; s += 1) for (const [roof, rgb] of Object.entries(STORE_ROOF)) REGISTRY[`yard.storehouse_${s}.${roof}`] = { url: `/assets/island/yard-v1/storehouse_${s}.glb`, low: { url: `/assets/island/yard-v1/storehouse_${s}_low.glb` }, near: 45, snow: true, nightGlow: true, paint: { roof: rgb } };
  // v1.10.251 기록의 탑 트로피 (assets 98): yard.trophy_<sym>, one a game and 「게임관의 별」 -- each drawn on its own (its metal and
  // plate are the piece's), keepNodes for those two, its symbol's glow lit at night
  for (const s of ['mole', 'reaction', 'color', 'numbers', 'beat', 'sky', 'mines', 'sudoku', 'nonogram', 'bridges', 'circuit', 'klondike', 'freecell', 'spider', 'star', 'lights', 'slide', 'blocks', 'apple', 'melon' /* (H1 assets 180) */, 'bullets', 'racing' /* (460 H2 assets 187) */]) REGISTRY[`yard.trophy_${s}`] = { url: `/assets/island/yard-v1/trophy_${s}.glb`, low: { url: `/assets/island/yard-v1/trophy_${s}_low.glb` }, near: 30, keepNodes: true };
  REGISTRY['project.blossom'] = { url: `${BASE}/spring/nature/tree_v2_spring.glb`, low: { url: `${BASE}/spring/nature/tree_v2_spring_low.glb` }, scale: 0.55, near: 35 }; // (the flower path's trees: in bloom whatever the season)
  REGISTRY['good.bugnet'] = { ...REGISTRY['together.tool_bugnet'], scale: 0.55 }; // (on the store's table, laid small)
  REGISTRY['good.fishing_rod'] = { ...REGISTRY['fishing.rod'], scale: 0.55 }; // (the rod one fishes with, on the table)
  for (const p of ['puppy', 'kitten', 'bird']) REGISTRY[`good.pet_${p}`] = { ...REGISTRY[`together.pet_${p}`], scale: 0.55 }; // (on the table; walking with one it is full size)
  REGISTRY['character.guide'] = { url: `${CH}/npc_guide.glb`, low: { url: `${CH}/npc_guide_low.glb` }, rotationY: Math.PI, motions: true };
  // v1.10.93 체형 (사용자 2026-10-18, 시안 v2): the body and all it wears narrowed alike (asset-loader slimmedGeometry) --
  // trunk width 82%·depth 80%, arms 55%, legs 50% of their thickness; 1 everywhere is the body as made
  REGISTRY['character.base'].slim = { width: 0.82, depth: 0.8, arm: 0.55, leg: 0.5, hand: 0.82, foot: 0.85 }; // (hands 82%, shoes 85% across -- their soles stay down)
  const life = (file) => ({ url: `/assets/island/life-v1/${file}.glb`, low: { url: `/assets/island/life-v1/${file}_low.glb` }, near: 35 });
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    REGISTRY[`tree.harvest.${season}`] = life(`tree_harvest_${season}`);
    REGISTRY[`tree.fruitLayer.${season}`] = life(`tree_fruit_layer_${season}`);
  }
  REGISTRY['prop.harvest.fruit'] = life('harvest_fruit_hand');
  for (const kind of ['harvest', 'fruitLayer']) REGISTRY[`tree.${kind}`] = { near: 35,
    seasons: Object.fromEntries(['spring','summer','autumn','winter'].map(s => [s, REGISTRY[`tree.${kind}.${s}`].url])),
    low: { seasons: Object.fromEntries(['spring','summer','autumn','winter'].map(s => [s, REGISTRY[`tree.${kind}.${s}`].low.url])) } };
  for (const name of ['flowerbed_empty', 'flowerbed_bloom', 'photo_frame', 'fishing_rod', 'watering_can', 'camera_bag']) REGISTRY[`quest.${name}`] = life(`quest_${name}`);
  // v1.10.80 농부 × 두더지 잡기 (assets 26 farmer-v1): the farmer (the common rig, moved by the common motion files:
  // `motions`), the field's four stages (the same floor, one shown -- the week's shared progress), the helpers' sign and
  // the farmer's mallet (its grip 0.13 m over its floor: plaza-scene holds it there)
  const farm = (file) => ({ url: `/assets/island/farmer-v1/${file}.glb`, low: { url: `/assets/island/farmer-v1/${file}_low.glb` }, near: 35 });
  for (const s of [0, 1, 2, 3]) REGISTRY[`farm.field.${s}`] = farm(`field_stage${s}`);
  REGISTRY['farm.sign'] = farm('sign_helpers');
  for (const f of ['shed', 'scarecrow']) REGISTRY[`farm.${f}`] = farm(`farm_${f}`); // (3회차 15 농장 마당, assets 68: the shed -- its door -Z -- and the scarecrow)
  REGISTRY['farm.mallet'] = { url: `${CH}/props/mallet.glb`, low: { url: `${CH}/props/mallet_low.glb` } };
// 1.10.323 Q1 채석장 (assets 129, public/plaza/island-quarry.js): the ridge's rocks -- full, and mined (the same place and circle) --,
// the ore (in the hand), its pile, the 곡괭이 and the sign (its FACE written 「채석장」 by plaza-scene)
{ const QY = '/assets/island/quarry-v1'; const q = (file, extra = {}) => ({ url: `${QY}/${file}.glb`, low: { url: `${QY}/${file}_low.glb` }, ...extra });
  for (const k of ['a', 'b', 'c']) for (const st of ['', '_mined']) REGISTRY[`quarry.rock_${k}${st}`] = q(`quarry_rock_${k}${st}`, { near: 60 });
  for (const k of ['a', 'b', 'c']) REGISTRY[`quarry.skirt_${k}`] = q(`quarry_skirt_${k}`, { near: 60, shadows: false }); /* (1.10.423 다듬기 164 ⑤: the stone dust at a rock's foot) */
  REGISTRY['quarry.ore_chunk'] = q('ore_chunk'); REGISTRY['quarry.ore_pile'] = q('ore_pile', { near: 50 }); REGISTRY['quarry.pickaxe'] = q('pickaxe'); REGISTRY['quarry.sign'] = q('sign_quarry', { near: 40 });
  REGISTRY['good.pickaxe'] = { ...REGISTRY['quarry.pickaxe'], scale: 0.55 }; } // (on the 잡화점's tool wall)
// 1.10.342 4a 광석 8가지·채석장 전체 (assets 140 ore-v1, 141 quarry-v2, 143 quarry-v3): the eight ores in the hand (finished colours),
// each rock's vein laid over it at its own transform in its main ore's colour (`paint` on the `ore` material, 140 ore-palette; the
// crystal its own pillars, their tips lit at night), the pile; the developed look -- the big ones with a far file past 60 m (`lod`)
{ const OV = '/assets/island/ore-v1'; const V2 = '/assets/island/quarry-v2'; const V3 = '/assets/island/quarry-v3';
  const ORE_HEX = { granite: '#cfc8bd', clay: '#c06f45', coal: '#2e2b2c', iron: '#8e4a32', copper: '#c27a3e', silver: '#b9c3cf', crystal: '#c9b6f0', gold: '#f0c040',
    sandstone: '#d4ad72', tin: '#8f99a0', jade: '#4fa673', obsidian: '#2b2238' }; /* (140 ore-palette materialColor, 140b/c; 366 광석 개편 2: 155 palette155) */
  const pair = (dir, file, extra = {}) => ({ url: `${dir}/${file}.glb`, low: { url: `${dir}/${file}_low.glb` }, ...extra });
  const far = (dir, file, extra = {}) => pair(dir, file, { near: 30, lod: [{ url: `${dir}/${file}_far.glb`, distance: 60 }], ...extra });
  const O2 = '/assets/island/ore-v2'; const NEW = ['sandstone', 'tin', 'jade', 'obsidian'];
  for (const [ore, hex] of Object.entries(ORE_HEX)) {
    REGISTRY[`ore.${ore}`] = pair(NEW.includes(ore) ? O2 : OV, `ore_${ore}`);
    /* (366: 사암·주석·옥 on 140's veins in their colour; 흑요석 its own veins -- black glass where the crystal's pillars stand) */
    for (const k of ['a', 'b', 'c']) for (const st of ['', '_mined']) REGISTRY[`quarry.vein.${ore}.${k}${st}`] = ore === 'obsidian' ? pair(O2, `vein_rock_${k}${st}_obsidian`, { near: 60, paint: { ore: hex } }) : pair(OV, `vein_rock_${k}${st}${ore === 'crystal' ? '_crystal' : ''}`, { near: 60, paint: { ore: hex }, ...(ore === 'crystal' ? { nightGlow: true } : {}) });
  }
  for (const g of ['moonstone', 'ruby', 'sapphire', 'emerald']) REGISTRY[`gem.${g}`] = pair(O2, `gem_${g}`); // (366: the gems in the hand -- their sparkles glow)
  REGISTRY['quarry.ore_pile_tint'] = pair(OV, 'ore_pile', { near: 50, paint: { ore: ORE_HEX.copper } });
  // 366 별 조각·별 가구 (assets 154 star-v1, README §2): the two fragments, the lamp (its `light` node kept), the floor mobile, the rug
  // (its High only, as the shop's rugs -- a flat piece's Low goes thin from afar) and the yard's star; their stars `glass`, lit at
  // night by the loader as the 118 windows (no nightGlow)
  { const SV = '/assets/island/star-v1';
    REGISTRY['star.fragment'] = pair(SV, 'item_star_fragment'); REGISTRY['star.fragment_shiny'] = pair(SV, 'item_star_fragment_shiny');
    REGISTRY['star.lamp'] = pair(SV, 'star_lamp', { near: 26, keepNodes: true }); REGISTRY['star.mobile'] = pair(SV, 'star_mobile', { near: 26 });
    REGISTRY['star.rug'] = pair(SV, 'star_rug', { near: 26, low: null }); REGISTRY['yard.star_ornament'] = pair(SV, 'star_ornament', { near: 50 }); for (const k of ['lamp', 'arch', 'tower']) REGISTRY[`yard.starlight_${k}`] = { url: `/assets/island/yard-v1/starlight_${k}.glb`, low: { url: `/assets/island/yard-v1/starlight_${k}_low.glb` }, near: 30 }; /* (1.10.457 게임관 별 단계 장식, assets 186: their stars `glass` -- lit at night as windows) */ }
  for (const f of ['rock_wall_a', 'rock_wall_b']) REGISTRY[`quarry.${f}`] = far(V2, f);
  REGISTRY['quarry.rock_wall_a_granite'] = far(V2, 'rock_wall_a', { paint: { primary: [1.45, 1.5, 1.62] } }); /* (1.10.350 화강암 벽: the same wall, granite's pale grey) */
  REGISTRY['quarry.work_tent'] = far(V2, 'work_tent', { nightGlow: true });
  REGISTRY['quarry.ore_cart'] = pair(V2, 'ore_cart', { near: 40, keepNodes: true, paint: { ore: ORE_HEX.coal } }); /* (its own `rail` hidden on 143's -- plaza-scene) */
  for (const f of ['tool_rack', 'rubble_small', 'rubble_large']) REGISTRY[`quarry.${f}`] = pair(V2, f, { near: 40 });
  for (const f of ['bench_face', 'bench_face_end_l', 'bench_face_end_r']) REGISTRY[`quarry.${f}`] = far(V3, f);
  REGISTRY['quarry.crane_big'] = far(V3, 'crane_big', { keepNodes: true, nightGlow: true }); REGISTRY['quarry.crane_small'] = far(V3, 'crane_small', { keepNodes: true }); /* (the boom turns, the wheel turns -- plaza-scene) */
  for (const f of ['rail_straight_2', 'rail_end', 'rope_rail', 'rope_rail_post', 'stone_blocks']) REGISTRY[`quarry.${f}`] = pair(V3, f, { near: 35 });
  REGISTRY['quarry.view_deck'] = pair(V3, 'view_deck', { near: 40 }); REGISTRY['quarry.work_lamp'] = pair(V3, 'work_lamp', { near: 40, nightGlow: true });
  REGISTRY['quarry.ore_crate'] = pair(V3, 'ore_crate', { near: 35, paint: { ore: ORE_HEX.iron } }); }
// 1.10.325 크리스마스 마켓 (assets 124, IslandCalendar.PLACES.market): the three stalls (keepNodes: vendor, buy, steam, FACE) and the
// snacks held in the hand (scale 1.8: true to life they read small there -- 124's 192-pose check passed at 1.8)
{ const XM = '/assets/island/xmas-v2'; for (const s of ['cocoa', 'sweetpotato', 'fishbread']) {
  REGISTRY[`xmas.market.${s}`] = { url: `${XM}/market_stall_${s}.glb`, low: { url: `${XM}/market_stall_${s}_low.glb` }, near: 50, keepNodes: true, nightGlow: true };
  REGISTRY[`xmas.snack.${s}`] = { url: `${XM}/snack_${s}.glb`, low: { url: `${XM}/snack_${s}_low.glb` }, scale: 1.8, keepNodes: true }; }
  // 1.10.331 M2 집 장식 (assets 125): a house's December dressing -- the door wreath, the eave lights, the window candles -- laid
  // over the house of that stage at its own transform (no solids); its `glow` lit at night by plaza-scene
  for (const s of ['hut', 'house', 'manor', 'manor2']) REGISTRY[`xmas.house_dress.${s}`] = { url: `${XM}/house_dress_${s}.glb`, low: { url: `${XM}/house_dress_${s}_low.glb` }, near: 90 };
  // 1.10.333 M6 산타 썰매 (assets 127): the sleigh, 산타 and four deer, one skinned mesh -- `Fly` (1 s) and `Wave` (2 s); played as a
  // creature (its own clips), up in the sky on the 24th's night
  REGISTRY['xmas.santa_sleigh'] = { url: `${XM}/santa_sleigh.glb`, low: { url: `${XM}/santa_sleigh_low.glb` }, keepNodes: true, scale: 1.8 /* (seen from the ground 60~100 m off: 7 m was a speck) */ };
    // 1.10.334 썰매 언덕·눈 요새 (assets 128): the sled to ride (its `rider` / `seat` kept), the hill (foot at z 0, top +Z), the forts' wall and corner
    REGISTRY['xmas.ride_sled'] = { url: `${XM}/ride_sled.glb`, low: { url: `${XM}/ride_sled_low.glb` }, near: 30, keepNodes: true };
    for (const s of ['sled_start_sign', 'sled_arrival_gate', 'sled_hay_bale']) REGISTRY[`xmas.${s}`] = { url: `${XM}/${s}.glb`, low: { url: `${XM}/${s}_low.glb` }, near: 60, keepNodes: true }; /* (1.10.573 행사 언덕 썰매장 소품, assets 205: `plate` kept for its words) */
    for (const s of ['snow_hill', 'snow_fort_wall', 'snow_fort_corner']) REGISTRY[`xmas.${s}`] = { url: `${XM}/${s}.glb`, low: { url: `${XM}/${s}_low.glb` }, near: 50 };
    // 1.10.336 주민 크리스마스 차림 (assets 138): the hats, scarves and head things put on an islander's Head / Neck bone (resident-xmas-fits.js)
    for (const s of ['santa_hat', 'scarf_red', 'scarf_green', 'scarf_cream', 'bow_bell', 'holly', 'bauble_red', 'bauble_gold', 'bauble_blue', 'star']) REGISTRY[`xmas.resident.${s}`] = { url: `${XM}/resident_${s}.glb`, low: { url: `${XM}/resident_${s}_low.glb` }, near: 40, shadows: false }; }
  REGISTRY['character.farmer'] = { url: `${CH}/npc_farmer.glb`, low: { url: `${CH}/npc_farmer_low.glb` }, rotationY: Math.PI, motions: true };
  // v1.10.92 잡화점 (assets 41 store-v1): the building (front -Z, its door at local z -2.65), the room one walks into
  // (10 x 8 m, its door at local -Z; plaza-scene turns it half round), its keeper (the common rig) and the 23 goods on the shelves
  const ST = '/assets/island/store-v1';
  const st = (file, extra = {}) => ({ url: `${ST}/${file}.glb`, low: { url: `${ST}/${file}_low.glb` }, ...extra });
  REGISTRY['facility.store'] = { url: '/assets/island/mall-v2/mall_exterior4.glb', low: null, near: 140, rotationY: Math.PI }; /* (its Low lost the roof garden -- test/floor-low) */ // v1.10.92 백화점 (assets 43); v1.10.211 4층 (assets 82 mall.exterior4, the same footprint)
  REGISTRY['character.storekeeper'] = { url: `${CH}/npc_storekeeper.glb`, low: { url: `${CH}/npc_storekeeper_low.glb` }, rotationY: Math.PI, motions: true };
  for (const id of ['bait', 'bait_premium', 'seed_flower_red', 'seed_flower_yellow', 'seed_flower_white', 'seed_flower_pink', 'seed_flower_purple', 'sapling', 'fertilizer', 'firework', 'balloon', 'bubbles', 'gift_wrap', 'bread', 'milk', 'bouquet', 'letter_paper', 'bulb', 'paint', 'guitar_string', 'nail_box', 'frame', 'badge']) REGISTRY[`good.${id}`] = st(id, { shadows: false });
  for (const id of ['sack', 'basket']) REGISTRY[`good.${id}`] = st(id, { shadows: false, keepNodes: true }); /* (1.10.456 「오늘의 물건」, assets 185: its `fill` coloured the day's material's -- keepNodes, or the nodes merge) */
  // 달마루섬 2단계 (assets 55, Claude Code's Blender build): the structures that stand once -- front -Z in the files, turned
  // to the game's +Z; on the preview the 관공서 and 백화점 are their cliff fronts (the rooms inside are as now)
  const DAL = '/assets/island/dalmaru-v1';
  const dal = (file, extra = {}) => ({ url: `${DAL}/${file}.glb`, low: { url: `${DAL}/${file}_low.glb` }, rotationY: Math.PI, near: 90, ...extra });
  for (const f of ['bridge_yunseul', 'bridge_yunseul_high' /* (1.10.389 N3-a, assets 133: the east one, 56 m, drawn at its own length) */, 'bridge_yunseul_wide' /* (1.10.407 assets 170: the east one two lanes and walks, 7.8 m -- the west's model to come too) */, 'ferry' /* (1.10.390 N3-b, assets 134: 자연 구역 탐방선, bow -Z, its origin the waterline) */,'lighthouse_choseung', 'pier_dalkkeut', 'dock_boat', 'stairs_ridge', 'rail_waterfront', 'lamp_waterfront', 'bench_waterfront', 'niche_hero']) REGISTRY[`dalmaru.${f}`] = dal(f);
  REGISTRY['dalmaru.bridge_river_wide'] = dal('bridge_river_wide'); /* (1.10.411 assets 173: the west river's road bridge, 14 m, 7.8 m wide -- symmetric, the π makes no odds) */
  REGISTRY['dalmaru.dock_boat_wide'] = dal('dock_boat_wide', { keepNodes: true }); /* (1.10.409 assets 172: the wide dock, 22 x 4 m float and a 3 x 10 m unloading arm -- berth / step / sign nodes kept) */
  REGISTRY['dalmaru.lighthouse_choseung'].keepNodes = true; // (S2: its lamp's `glow` its own -- the night beat)
  for (const f of ['facade_townhall', 'facade_mall']) REGISTRY[`dalmaru.${f}`] = dal(f, { near: 140 });
  // 묶음 1 대청마당 바닥 (assets 59): the disc (its crescent to the cliff: the file's -Z is north, not turned), ring, kerbs,
  // channels; the gardens in four seasons (each its zone's)
  const PV = '/assets/island/plaza-v1';
  // 1.10.341 지하 도박장 (assets 147 den-v1): the room below (no Low -- a room, as 118b), its tables and slot machine (their moving
  // parts kept), the bookcase (its `leaf`), the 관공서's 「잠시 자리 비움」, the day's note
  REGISTRY['den.room'] = { url: '/assets/island/den-v2/den_room.glb', keepNodes: true, shadows: false }; /* (D1 assets 188: den-v2) */
  for (const f of ['table_dice', 'table_cards', 'table_roulette', 'slot_machine']) REGISTRY[`den.${f}`] = { url: `/assets/island/den-v2/${f}.glb`, low: { url: `/assets/island/den-v2/${f}_low.glb` }, near: 20, keepNodes: true };
  REGISTRY['den.handcuffs'] = { url: '/assets/island/den-v2/handcuffs.glb', low: { url: '/assets/island/den-v2/handcuffs_low.glb' }, near: 12, keepNodes: true, shadows: false }; /* (D4 assets 188: a cuff on each hand bone while walked to the 구치소) */
  REGISTRY['den.secret_door'] = { url: '/assets/island/den-v1/secret_door.glb', low: { url: '/assets/island/den-v1/secret_door_low.glb' }, near: 20, keepNodes: true };
  for (const f of ['sign_away', 'note_code']) REGISTRY[`den.${f}`] = { url: `/assets/island/den-v1/${f}.glb`, low: { url: `/assets/island/den-v1/${f}_low.glb` }, near: 30 };
  // 1.10.348 4b 집 낡음·부서짐 (assets 139 decay-v1): laid over the house at its own transform, the stage's one (it holds the ones
  // before; 압류 for 4c); 바퀴벌레 (assets 145 house-bugs-v1): its legs and antennae their own nodes (turned by plaza-scene),
  // 0.16 m in the game (125B: the files' 0.12 m x1.333), the 「벌레 흐리게」 dot
  for (const st of ['worn', 'broken', 'seized']) for (const s of ['hut', 'house', 'manor', 'manor2']) REGISTRY[`decay.${st}.${s}`] = { url: `/assets/island/decay-v1/house_${st}_${s}.glb`, low: { url: `/assets/island/decay-v1/house_${st}_${s}_low.glb` }, near: 60 };
  REGISTRY['bug.cockroach'] = { url: '/assets/island/house-bugs-v1/cockroach.glb', low: { url: '/assets/island/house-bugs-v1/cockroach_low.glb' }, near: 8, keepNodes: true, scale: 1.333, shadows: false };
  REGISTRY['bug.cockroach_dot'] = { url: '/assets/island/house-bugs-v1/cockroach_dot.glb', scale: 1.333, shadows: false };
  REGISTRY['plaza.auction_board'] = { url: '/assets/island/auction-v1/auction_board.glb', low: { url: '/assets/island/auction-v1/auction_board_low.glb' }, near: 70, keepNodes: true, nightGlow: true }; /* (1.10.338 섬 경매장, assets 137: its nine note slots, the stand and the sign face kept; the bulbs lit at night) */
  for (const f of ['medallion', 'band_ring', 'curb', 'curb_corner', 'channel', 'channel_end']) REGISTRY[`plaza.${f}`] = { url: `${PV}/plaza_${f}.glb`, low: { url: `${PV}/plaza_${f}_low.glb` }, near: 90, shadows: false };
  const pvSeasons = (f) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${PV}/plaza_${f.replace('{s}', s)}.glb`]));
  for (const f of ['garden_long', 'garden_round', 'garden_long_bare' /* (v1.10.253 assets 104: 기록의 탑's bed, no trees) */]) REGISTRY[`plaza.${f}`] = { seasons: pvSeasons(`${f}_{s}`), low: { seasons: pvSeasons(`${f}_{s}_low`) }, near: 90 };
  // 묶음 2 가구점 (assets 57 furniture-v1): every piece in each of its colours (furn.<shape>__<colour>, island-furniture.js),
  // the display's plinths, rugs, price stands and the counter, the 2nd floor, its lift and sign
  const FURN = typeof module === 'object' && module.exports ? require('./island-furniture.js') : globalThis.IslandFurniture;
  const FV = '/assets/island/furniture-v1';
  const fv = (file, extra = {}) => ({ url: `${FV}/${file}.glb`, low: { url: `${FV}/${file}_low.glb` }, near: 26, ...extra });
  // (2회차 9·10 「가구점 바닥이 갑자기 꺼졌어」: a floor one stands in keeps its High -- the Low of a 6 cm slab is squashed
  // to one face looking down, so from a camera far from the room's middle the floor was gone; FLAT_LOW_LOST in the test)
  const FLOOR = { low: null };
  for (const g of FURN?.GOODS || []) REGISTRY[g.model] = fv(`furn_${g.id}`);
  for (const c of ['oak', 'walnut']) REGISTRY[`furn.insect_case_desk__${c}`] = fv(`furn_insect_case_desk__${c}`); // (assets 86: the same 곤충 상자 on a desk's top -- no legs, 0.36 x 0.24 x 0.28 m; not a good of its own)
  for (const f of ['plinth_l', 'plinth_s', 'price_stand', 'sold_sign', 'checkout']) REGISTRY[`shop.${f}`] = fv(`shop_${f}`, { shadows: false });
  for (const zone of ['living', 'bedroom', 'kitchen', 'garden']) REGISTRY[`shop.rug_zone__${zone}`] = fv(`shop_rug_zone__${zone}`, { shadows: false, ...FLOOR });
  for (const f of ['floor2', 'floor2_sign']) REGISTRY[`mall.${f}`] = fv(`mall_${f}`, { near: 60, ...(f === 'floor2' ? FLOOR : {}) });
  // 묶음 2-2 펫샵 (assets 60 petshop-v1): each pet in its four coats (pet.<kind>__<coat>, the same rig and motions as
  // together.pet_<kind>), the 3rd floor and what stands in it, and the lift that goes up to it (in place of assets 57's)
  const PS = '/assets/island/petshop-v1';
  const ps = (file, extra = {}) => ({ url: `${PS}/${file}.glb`, low: { url: `${PS}/${file}_low.glb` }, near: 40, ...extra });
  const PETS = { puppy: 'tan white black choco', kitten: 'grey cheese black white', bird: 'green yellow blue pink' };
  for (const [kind, coats] of Object.entries(PETS)) for (const coat of coats.split(' ')) REGISTRY[`pet.${kind}__${coat}`] = ps(`pet_${kind}__${coat}`);
  for (const f of ['floor3', 'playpen', 'cat_tower__beige', 'cat_tower__grey', 'bird_perch', 'pet_bed__pink', 'pet_bed__blue', 'pet_bed__brown', 'food_bowls', 'toys', 'counter', 'sign']) REGISTRY[`petshop.${f}`] = ps(`petshop_${f}`, { near: 60, ...(f === 'floor3' ? FLOOR : {}) });
  REGISTRY['mall.elevator'] = ps('petshop_elevator3', { near: 60 });
  // v1.10.211 백화점 개편 A안 (assets 82 mall-v2): the 1st floor's room and its pieces, the floors' counters and the lift's
  // buttons, the 2nd floor's racks, cases and mirrors (assets 82's wear.* as mall.wear_*: the wear.* ids are the characters'
  // parts), the roof's garden (a floor one stands on keeps its High, as the others)
  const MV = '/assets/island/mall-v2';
  const mv = (file, extra = {}) => ({ url: `${MV}/${file}.glb`, low: { url: `${MV}/${file}_low.glb` }, near: 60, ...extra });
  for (const f of ['floor1', 'today_table', 'gondola', 'wall_shelf', 'tool_wall', 'sell_basket', 'lift_panel', 'counter__f1', 'counter__f2', 'counter__f3', 'counter__f4']) REGISTRY[`mall.${f}`] = mv(`mall_${f}`, f === 'floor1' || f === 'gondola' ? FLOOR : {}); // (the gondola's shelves gone in its Low too)
  for (const f of ['rack_straight__plain', 'rack_straight__costume', 'rack_round', 'mannequin_stage', 'display_shelf', 'acc_case', 'fitting_room', 'vanity']) REGISTRY[`mall.wear_${f}`] = mv(`wear_${f}`);
  for (const f of ['floor', 'lift_house', 'pet_yard', 'yard_tree', 'shade', 'flowerbed_long__6', 'flowerbed_long__4']) REGISTRY[`roof.${f}`] = mv(`roof_${f}`, f === 'floor' || f === 'pet_yard' || f === 'flowerbed_long__6' ? FLOOR : {});
  REGISTRY['together.pet_ditto'] = ps('pet_ditto'); // (3회차 21 메타몽, assets 65: one coat, Idle·Walk·Sit like the others)
  // E1 계절 행사 (assets 72 season-v1): the festival stall, the harvest festival's goods (also its decor round 대청마당) and
  // the contests' trophies (furniture once won)
  const SV = '/assets/island/season-v1';
  const sv = (file, extra = {}) => ({ url: `${SV}/${file}.glb`, low: { url: `${SV}/${file}_low.glb` }, near: 50, ...extra });
  REGISTRY['event.stall'] = sv('event_stall');
  // (v1.10.241 assets 100) the 섬 대회 tent (front -Z, its 4 m square on the ground, `keeper` 2.3 m before it, `glow` lit at
  // night) and its standing sign (the blank `sign_plate` the game writes on)
  REGISTRY['event.contest_tent'] = sv('contest_tent', { nightGlow: true, keepNodes: true }); REGISTRY['event.contest_sign'] = sv('contest_sign', { near: 30, keepNodes: true }); /* (keepNodes: the flags sway, the plate is written on) */
  REGISTRY['gamehall.record_tower'] = sv('record_tower', { near: 70, keepNodes: true }); /* (v1.10.250 assets 100: 기록의 탑 -- keepNodes: the bulbs, flags and written faces) */
  for (const k of ['fish', 'bug']) for (const m of ['gold', 'silver', 'bronze']) REGISTRY[`event.trophy_${k}_${m}`] = sv(`event_trophy_${k}_${m}`, { near: 26 });
  for (const f of ['basket', 'straw_sheaf', 'corn_string', 'persimmon_string', 'feast_table']) REGISTRY[`harvest.${f}`] = sv(`harvest_${f}`);
  // X1 크리스마스·연말 (assets 76 xmas-v1): the five house pieces, the stall's dress (laid over event.stall, same origin), the
  // gift sack, the snowball (scaled as it rolls) and the snowman's parts (origin = where each sticks), the countdown board and
  // the firework launcher -- placed by the festival (X2)
  const XV = '/assets/island/xmas-v1';
  const xv = (file, extra = {}) => ({ url: `${XV}/${file}.glb`, low: { url: `${XV}/${file}_low.glb` }, near: 50, ...extra });
  for (const f of ['tree_small', 'fireplace', 'snow_globe', 'stocking', 'gingerbread_house', 'stall_dress', 'gift_sack']) REGISTRY[`xmas.${f}`] = xv(`xmas_${f}`);
  REGISTRY['snow.ball'] = xv('snow_ball');
  // 1.10.338 크리스마스 12-1 확장 (사용자 128A, assets 149 xmas-v3): the stamp shop's six new pieces -- the reindeer's `rock` and the lamp's
  // `light` kept; their `glow` (the snowmen, the red nose) lit at night
  for (const f of ['check_sofa', 'gift_pile', 'rocking_reindeer', 'snowman_lamp', 'gingerbread_shelf', 'rug_snowflake']) REGISTRY[`xmas.${f}`] = { url: `/assets/island/xmas-v3/xmas_${f}.glb`, low: { url: `/assets/island/xmas-v3/xmas_${f}_low.glb` }, near: 50, ...(f === 'rocking_reindeer' || f === 'snowman_lamp' ? { keepNodes: true, nightGlow: true } : {}) };
  /* (설날 230 A, assets 191 seollal-v1): the stamp shop's four -- the pouch's gold 福 its `glow`, lit at night */
  for (const f of ['bok_pouch', 'hanbok_rack', 'tteokguk_table', 'kite_deco']) REGISTRY[`seollal.${f}`] = { url: `/assets/island/seollal-v1/seollal_${f}.glb`, low: { url: `/assets/island/seollal-v1/seollal_${f}_low.glb` }, near: 50, ...(f === 'bok_pouch' ? { nightGlow: true } : {}) };
  /* 483 광장 크리스마스 (assets 192 xmas-v4): six plaza pieces (their `glow` lit at night) and six tree ornaments (`orn_color` cloned per colour) */
  for (const f of ['garland', 'arch', 'gift_tower', 'snowman_big', 'reindeer_lights', 'snow_bank']) REGISTRY[`xmas.plaza.${f}`] = { url: `/assets/island/xmas-v4/xmas_plaza_${f}.glb`, low: { url: `/assets/island/xmas-v4/xmas_plaza_${f}_low.glb` }, near: 60, ...(['garland', 'arch', 'reindeer_lights'].includes(f) ? { nightGlow: true } : {}) };
  for (const f of ['ball', 'ribbon', 'bell', 'candy', 'bulb', 'star_small']) REGISTRY[`xmas.orn.${f}`] = { url: `/assets/island/xmas-v4/xmas_orn_${f}.glb`, low: { url: `/assets/island/xmas-v4/xmas_orn_${f}_low.glb` }, near: 40, keepNodes: true /* (#637 네온: kept apart -- else merged into one flat material, no `orn_color` to colour) */, ...(f === 'star_small' ? { nightGlow: true } : {}) };
  for (const f of ['carrot', 'coal', 'twig', 'bucket', 'scarf']) REGISTRY[`snowman.part.${f}`] = xv(`snowman_part_${f}`, { near: 26 });
  for (const f of ['countdown_board', 'firework_launcher']) REGISTRY[`newyear.${f}`] = xv(`newyear_${f}`, { near: 60 });
  // X2: others' snowmen on the Low files only (twelve on the field), and the gift carried in a hand (B 46's boxes, smaller)
  REGISTRY['snow.ball_low'] = { url: `${XV}/snow_ball_low.glb` };
  for (const f of ['carrot', 'coal', 'twig', 'bucket', 'scarf']) REGISTRY[`snowman.part.${f}_low`] = { url: `${XV}/snowman_part_${f}_low.glb` };
  for (const c of ['red', 'green', 'blue']) REGISTRY[`xmas.gift_hand_${c}`] = { ...REGISTRY[`winter.gift_box_${c}`], scale: 0.55 }; // (0.3 m in the hands)
  // S2 섬 이야기 (assets 80 story-v1): the little door under 초승등대 (with the lighthouse's origin and turn; its `door` turns on
  // its hinge), the small box at its foot, the 「초승 등불」 lamp (a house piece, given once)
  const STORY = '/assets/island/story-v1';
  REGISTRY['story.lighthouse_hatch'] = { url: `${STORY}/story_lighthouse_hatch.glb`, low: { url: `${STORY}/story_lighthouse_hatch_low.glb` }, rotationY: Math.PI, near: 60, keepNodes: true };
  REGISTRY['story.lantern_box'] = { url: `${STORY}/story_lantern_box.glb`, low: { url: `${STORY}/story_lantern_box_low.glb` }, near: 30 };
  REGISTRY['story.choseung_lantern'] = { url: `${STORY}/furniture_choseung_lantern.glb`, low: { url: `${STORY}/furniture_choseung_lantern_low.glb` }, near: 26 };
  // 간판 (assets 69 signs-v1, docs/signboards-design-20261025.md): the boards places' names are written on (plaza-scene signboard
  // -- the text on each one's FACE); no letters in the models
  const SG = '/assets/island/signs-v1';
  for (const k of ['stand', 'post', 'wall', 'station', 'plaque']) REGISTRY[`sign.${k}`] = { url: `${SG}/sign_${k}.glb`, low: { url: `${SG}/sign_${k}_low.glb` }, near: 45 };
  // 건물 생김새 보강 (assets 75 identity-v1, 간판 ④ 생김새 점검): the 게임관's roof piece, banners and door arch, the 백화점's
  // shop windows and awnings, and a new 기록관 in place of the small house (its size on its spot, dalmaru-island)
  const IV = '/assets/island/identity-v1';
  for (const f of ['games_roof', 'games_banner', 'games_marquee', 'store_window', 'store_awning']) REGISTRY[f.replace('_', '.')] = { url: `${IV}/${f}.glb`, low: { url: `${IV}/${f}_low.glb` }, near: 90 };
  // (winter roof snow: the hall's roof its own material, 'roof' -- roofSnow finds a roof by that name)
  REGISTRY['facility.records'] = { url: `${IV}/records_hall.glb`, low: { url: `${IV}/records_hall_low.glb` }, rotationY: Math.PI, near: 70, snow: true };
  // R4 구치소 (assets 67 jail-v1): the building by 관공서 (its sign the game's), the room, the cell and its door, the desk,
  // the benches, today's board; the warden on the named islanders' body, moved by the common motions
  const JV = '/assets/island/jail-v1';
  const jv = (file, extra = {}) => ({ url: `${JV}/${file}.glb`, low: { url: `${JV}/${file}_low.glb` }, near: 60, ...extra });
  REGISTRY['facility.jail'] = jv('jail_exterior', { rotationY: Math.PI }); // (its front -Z, as the 백화점's: turned to the spot's face)
  for (const f of ['room', 'cell', 'cell_door', 'desk', 'bench', 'board']) REGISTRY[`jail.${f}`] = jv(`jail_${f}`, f === 'room' ? FLOOR : {});
  // v1.10.231 M 박물관 전시관 (assets 74 museum-v1): the hall (its floor kept High, as the other rooms'), the big tank, a wall
  // tank, an insect case, the butterfly dome, the curator's desk, a bench -- water and glass see-through (asset-loader)
  const MUSV = '/assets/island/museum-v1';
  for (const f of ['hall', 'tank_big', 'tank_wall', 'insect_case', 'butterfly_dome', 'curator_desk', 'bench']) REGISTRY[`museum.${f}`] = { url: `${MUSV}/museum_${f}.glb`, low: { url: `${MUSV}/museum_${f}_low.glb` }, near: 60, ...(f === 'hall' ? FLOOR : {}) };
  REGISTRY['character.warden'] = { url: `${CH}/npc_warden.glb`, low: { url: `${CH}/npc_warden_low.glb` }, rotationY: Math.PI, motions: true };
  // 자전거 (assets 61 bike-v1): the frame in four colours, a wheel (front and back), the crank -- the game turns the last two;
  // in the 잡화점 a small one on the floor
  const BK = '/assets/island/bike-v1'; const bk = (file, extra = {}) => ({ url: `${BK}/${file}.glb`, low: { url: `${BK}/${file}_low.glb` }, near: 30, ...extra });
  for (const c of ['mint', 'red', 'sky', 'butter']) { REGISTRY[`bike.frame__${c}`] = bk(`bike_frame__${c}`, { keepNodes: true }) /* (1.10.399 assets 168: its crate's `basket_cushion` a node of its own -- hidden while a pet rides in it) */; REGISTRY[`good.bike_${c}`] = bk(`bike_frame__${c}`, { shadows: false }); } /* (1104 C, 총괄 235 검토: on show as big as one ridden) */
  REGISTRY['bike.wheel'] = bk('bike_wheel'); REGISTRY['bike.crank'] = bk('bike_crank');
  // 묶음 4 내 집 (assets 58 home-v1): the house in its four roofs (front -Z), the room, its floors and wallpapers (laid in
  // the room, one at a time), the nameplate, an empty lot's sign
  const HV = '/assets/island/home-v1'; const hv = (file, extra = {}) => ({ url: `${HV}/${file}.glb`, low: { url: `${HV}/${file}_low.glb` }, near: 60, ...extra });
  for (const r of ['red', 'blue', 'green', 'brown']) REGISTRY[`home.house__${r}`] = hv(`home_house__${r}`, { near: 90 });
  // 1.10.450 집 꾸미기 ① (assets 162): each stage one zoned file -- wall · roof · awning · trim · door painted per house (plaza-scene's attach
  // `paint`, IslandHome.EXT.paintOf), the winter snow on its `roof` (결정 28-6); the old roof-colour files go the version after
  for (const s of ['hut', 'house', 'manor', 'manor2']) REGISTRY[`home.${s}`] = hv(`home_${s}`, { near: 90, snow: true });
  REGISTRY['home.paint_kit'] = { url: `${HV}/home_paint_kit.glb`, near: 40 }; /* (its ladder, pots and cloth while a house is painted -- `paint` the colour) */
  // 1.10.452 집 꾸미기 ② 모양 (assets 165 HANDOFF §2): a house of parts -- its body and roof (+ Low), its door and windows (High only, in the
  // sockets of home-v2-data.js), put together and painted into one mesh by the loader's attachHome; the crate, the step and the scaffold for the work
  const H2 = '/assets/island/home-v2';
  for (const s of ['hut', 'house', 'manor', 'manor2']) {
    REGISTRY[`home2.body.${s}`] = { url: `${H2}/home_${s}_body.glb`, low: { url: `${H2}/home_${s}_body_low.glb` }, near: 90 };
    for (const r of ['gable', 'hip', 'tile']) REGISTRY[`home2.roof.${s}.${r}`] = { url: `${H2}/home_${s}_roof_${r}.glb`, low: { url: `${H2}/home_${s}_roof_${r}_low.glb` }, near: 90, snow: true };
    REGISTRY[`home2.scaffold.${s}`] = { url: `${H2}/scaffold_${s}.glb`, low: { url: `${H2}/scaffold_${s}_low.glb` }, near: 60 };
    for (const k of ['broken', 'seized']) REGISTRY[`decay.${k}.${s}.tile`] = { url: `/assets/island/decay-v1/house_${k}_${s}_tile.glb`, low: { url: `/assets/island/decay-v1/house_${k}_${s}_tile_low.glb` }, near: 60 }; /* (its roof tiled: 139's boards 7 cm over the tile rows -- 167) */
  }
  for (const d of ['plank', 'glass', 'arch', 'lattice']) REGISTRY[`home2.door.${d}`] = { url: `${H2}/door_${d}.glb`, near: 40 };
  for (const w of ['square', 'round', 'shutter']) REGISTRY[`home2.win.${w}`] = { url: `${H2}/win_${w}.glb`, near: 40 };
  REGISTRY['home2.crate'] = { url: `${H2}/crate.glb`, near: 40, keepNodes: true }; /* (fill_half / fill_full shown as the box fills) */
  REGISTRY['home2.step_platform'] = { url: `${H2}/step_platform.glb`, near: 40 };
  /* (1.10.453 ③ assets 165 HANDOFF §8: the 16 add-ons, High only, merged into the house; the lamps' glow lit at night) */
  for (const a of ['canopy_wood', 'canopy_tile', 'canopy_tent', 'chimney_brick', 'chimney_stone', 'weathervane_fish', 'sill_flowers', 'sill_vegetables', 'sill_mushrooms', 'butterfly_garden', 'lamp_firefly', 'lamp_star', 'lamp_mushroom', 'nameplate_gem', 'eave_gold', 'eave_jade']) REGISTRY[`home2.addon.${a}`] = { url: `${H2}/${a}.glb`, near: 40, ...(a.startsWith('lamp_') ? { nightGlow: true } : {}) };
  // (묶음 4-2 실내 크기, assets 58 2026-10-21: each room's own floor and wallpaper -- _s1 9 x 9, as named 12 x 12, _s3 16 x 13)
  for (const t of ['_s1', '', '_s3', '_s4']) { // (R8 _s4: the 2층's, its floor round the stair hole, walls 3.0 m)
    for (const [k, v] of ['boards__oak', 'boards__walnut', 'boards__birch', 'tiles__mint', 'tiles__pink'].map((f) => f.split('__'))) REGISTRY[`home.floor_${k}${t}__${v}`] = hv(`home_floor_${k}${t}__${v}`, { shadows: false, ...FLOOR });
    for (const w of ['cream', 'mint', 'pink', 'sky']) REGISTRY[`home.wallpaper${t}__${w}`] = hv(`home_wallpaper${t}__${w}`, { shadows: false });
  }
  // 묶음 5 각진 자연물 (assets 63 angular-v1 -- EmaceArt LumaGrove free pack made ours: vertex colours, our sizes, four
  // seasons; in the game only, never handed out apart): three trees and a bush in each season (mixed in with the round
  // ones, island.js), stones, the purple crystal heap, reeds by the water, cliff pieces at the island's edge
  const AV = '/assets/island/angular-v1';
  const av4 = (f, extra = {}) => ({ seasons: Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${AV}/angular_${f}__${s}.glb`])), low: { seasons: Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${AV}/angular_${f}__${s}_low.glb`])) }, near: 35, ...extra });
  for (const f of ['tree_block', 'tree_stack', 'tree_spire']) REGISTRY[`angular.${f}`] = av4(f, { scale: 0.75 }); // (4.8-5.4 m as made: our trees' height)
  REGISTRY['angular.bush'] = av4('bush', { near: 22, shadows: false });
  for (const f of ['rock_block', 'rock_lump', 'rock_small', 'rock_stack', 'cliff_a', 'cliff_b', 'grass_a', 'grass_b', 'grass_c', 'grass_d']) REGISTRY[`angular.${f}`] = { url: `${AV}/angular_${f}.glb`, low: { url: `${AV}/angular_${f}_low.glb` }, near: f.startsWith('grass') ? 22 : 40, ...(f.startsWith('grass') ? { shadows: false } : {}) };
  // G2 나무·덤불·바위 (assets 109: Nature Megapack - Low Poly Extended, RG Poly, CC0; notes docs/graphics-island-wide-20261108.md):
  // the island's trees, bushes, rocks, crystals, cliffs, flowers, reeds and ground cover as the pilot patch's -- made at our
  // sizes (scale 1 but the few noted), a small picture each, four seasons; the same targets, so places, solids and boxes
  // stay. No far file (사용자 「로우 모델 넣지 마」): one model at every distance -- no High/Low switch, nothing to fade.
  // `offset`, `near`, `shadows` kept as they were.
  const N109 = '/assets/island/nature109'; const n109 = (f) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${N109}/${s}/${f}.glb`]));
  const G2 = {
    'nature.tree.round': 'tree_round', 'nature.tree.tiered': 'tree_twin', 'nature.tree.blossom': 'tree_cluster', 'nature.tree.tall': 'tree_poplar', 'nature.tree.pine': 'tree_fir',
    'angular.tree_stack': 'tree_fir_slim', 'nature.tree.sapling': 'tree_sapling', 'angular.tree_block': 'tree_trio', 'angular.tree_spire': 'tree_spire',
    'tree.harvest': 'tree_fruit', 'tree.fruitLayer': 'fruit_layer', 'nature.tree.stump': 'stump_short', 'nature.tree.stump.1': 'stump_tall',
    'nature.bush.0': 'bush_round', 'angular.bush': 'bush_tall', 'nature.bush.1': 'bush_mound',
    'nature.rock.0': 'rock_boulder', 'nature.rock.1': 'rock_flat', 'nature.rock.2': 'rock_tall', 'angular.rock_block': 'rock_block', 'angular.rock_lump': 'rock_lump', 'angular.rock_small': 'rock_pebble',
    'angular.rock_stack': 'crystal_heap', 'nature.shoreStones': 'shore_stones', 'angular.cliff_a': 'cliff_a', 'angular.cliff_b': 'cliff_b',
    'nature.flower.0': 'flower_tulip', 'nature.flower.1': 'flower_daisy_yellow', 'nature.flower.2': 'flower_daisy', 'nature.flower.3': 'flower_lavender', 'nature.flower.4': 'flower_red',
    'angular.grass_b': 'grass_reed', 'angular.grass_a': ['grass_reed', 0.778], 'angular.grass_d': 'reed_cattail', 'angular.grass_c': ['reed_cattail', 0.917],
    'ground.fern': 'plant_low', 'ground.shrub': 'plant_low', 'ground.flowers': 'clover', /* (313 A6 「뽑을 수 없는 잡초가 몇개 있어」: the woods' fern cover was bush_fern -- since 310 the fern weed's own model, pulled at nowhere: the low plant instead) */
  };
  const FLOWER_LOW = new Set(['flower_daisy_yellow', 'flower_daisy', 'flower_lavender', 'flower_red']); /* (316 assets 122 무거운 소품 다이어트: four flowers' far files, each season's) */
  for (const [id, v] of Object.entries(G2)) { const [f, scale = 1] = [].concat(v); const { low, url, seasons, ...kept } = REGISTRY[id] || REGISTRY[id.replace(/\.\d+$/, '')] || {}; REGISTRY[id] = { near: 35, ...kept, seasons: n109(f), scale, ...(FLOWER_LOW.has(f) ? { low: { seasons: n109(`${f}_low`) } } : {}) }; } // ('nature.bush.0' was 'nature.bush')
  // v1.10.310 잡초 편입 (사용자 「섬 전체 잡초를 해당 그림으로 바꿔, 가볍게」): the weeds as assets 106's broad leaves, tufts and ferns
  // (60 : 30 : 10 by place, island-pilot weedKind) -- no shadows; broad leaves faded out past 48 m, tufts and ferns past 25 m (beyond
  // it only the broad ones, the lightest); in the hand the season where I stand (asset-loader hold `season`)
  for (const [k, f, far, scale] of [['broad', 'grass_broad', 48, 1], ['tuft', 'grass_tuft', 25, 1], ['fern', 'bush_fern', 25, 0.65]]) REGISTRY[`weed.${k}`] = { seasons: REGISTRY[`pilot.${f}`].seasons, near: far, shadows: false, hideFar: far, ...(scale !== 1 ? { scale } : {}) }; /* (총괄 #460: the fern 0.65 -- as tall as a character it read as a bush) */
  for (const id of ['nature.bush.0', 'nature.bush.1', 'angular.bush']) REGISTRY[id].hideFar = 60; // (G2 덤불: past 60 m faded out over the 0.4 s dither; never casting shadows -- `shadows: false` kept)
  REGISTRY['project.blossom'] = { url: `${N109}/spring/tree_cluster.glb`, scale: 0.888, near: 35 }; // (the flower path's trees: in bloom whatever the season)
  // G4a 흩뿌리기 (assets 112: Nature Megapack, RG Poly, CC0): fallen logs, palms, tall grass, lily pads and lotus where the
  // terrain scattered them (island.js) -- four seasons, one model at every distance (사용자 「로우 모델 넣지 마」); the lotus
  // in winter only its pads (assets 112: hidden in winter)
  const N112 = '/assets/island/nature112'; const n112 = (f, winter = f) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${N112}/${s}/${s === 'winter' ? winter : f}.glb`]));
  ['log_plain', 'log_mossy', 'log_fork_mossy'].forEach((f, k) => { REGISTRY[`nature.log.${k}`] = { seasons: n112(f), near: 35 }; });
  ['palm_straight', 'palm_lean', 'palm_curve'].forEach((f, k) => { REGISTRY[`nature.palm.${k}`] = { seasons: n112(f), near: 45 }; });
  ['vine_strands', 'vine_drape'].forEach((f, k) => { REGISTRY[`nature.vine.${k}`] = { seasons: n112(f), near: 50, shadows: false, hideFar: 50 }; }); /* (v1.10.310 덩굴: on the cliffs' and banks' tops, island-vines.js -- walked past, faded out past 50 m as the weeds) */
  ['tallgrass_a', 'tallgrass_b', 'tallgrass_c'].forEach((f, k) => { REGISTRY[`ground.tallgrass.${k}`] = { seasons: n112(f), near: 25, shadows: false, hideFar: 40 }; }); /* (240 clumps x 428 triangles: faded out past 40 m like the bushes past 60) */
  ['lily_pads', 'lily_pads_wide'].forEach((f, k) => { REGISTRY[`water.lily.${k}`] = { seasons: n112(f), near: 30, shadows: false }; });
  // 1.10.367 N1b 별마루섬 숲 (assets 156, README 「거리·무게 제안」): the big trees, mossy rocks and logs High near, Low past it (no
  // shadow -- the batches' Low casts none); the ferns faded out past 25 m as the weeds; 별지기 느티 High to 70 m (its shadow
  // always while it is near enough to be in the sun's map), Low past it; the far mesh's clumps and the tree's picture one level
  // each, no shadows (its quads' own -- README)
  { const F = '/assets/island/forest156'; const f156 = (f) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${F}/${s}/${f}.glb`]));
    for (const k of ['tree_big_fir', 'tree_big_pine', 'tree_big_oak']) REGISTRY[`forest.${k}`] = { seasons: f156(k), low: { seasons: f156(`${k}_low`) }, near: 25 }; /* (1.10.369 §9: three times as many -- High within 25 m) */
    for (const k of ['rock_mossy_a', 'rock_mossy_b', 'log_fallen_big', 'log_fallen_mid']) REGISTRY[`forest.${k}`] = { seasons: f156(k), low: { seasons: f156(`${k}_low`) }, near: 40 };
    for (const k of ['fern_wide', 'fern_tall']) REGISTRY[`forest.${k}`] = { seasons: f156(k), near: 25, shadows: false, hideFar: 25 };
    REGISTRY['forest.tree_ancient'] = { seasons: f156('tree_ancient'), low: { seasons: f156('tree_ancient_low') }, near: 70 };
    for (const k of ['conifer', 'broad', 'mixed']) REGISTRY[`forest.clump_${k}`] = { seasons: f156(`forest_clump_${k}`), shadows: false };
    REGISTRY['forest.tree_ancient_far'] = { seasons: f156('tree_ancient_far'), shadows: false }; }
  // 1.10.375 N2a-1 별마루섬's still pieces (assets 152 · 152c byeolmaru-v1, 136 newisle-v1, 157 spring157; places: isle2-props.js): the fence's kinds,
  // its people's gate and corner posts, 우레's rock, the swamps' reeds and 152c's pieces (faded past 40 m as the weeds), the camp's fire, benches and
  // stools, the spring cave -- one season's file for them all but the cave's; High near, Low past it
  { const B1 = '/assets/island/byeolmaru-v1'; const N1 = '/assets/island/newisle-v1';
    const two = (dir, f) => ({ url: `${dir}/${f}.glb`, low: { url: `${dir}/${f}_low.glb` } });
    for (const k of ['fence_segment', 'fence_palisade_b', 'fence_palisade_e', 'fence_stonewall', 'fence_gate', 'fence_gate_wide', 'fence_gate_road' /* (1.10.408 assets 171: the car gate and its two people's wickets, four leaves) */, 'fence_corner', 'fence_palisade_tall', 'fence_wicket' /* (1.10.413 S1 assets 174: the camp's ring -- the wicket's leaf `side` opens) */, 'fence_stonewall_tall', 'fence_wicket_stone' /* (1.10.415 S3 assets 175: the lookout's) */]) REGISTRY[`byeolmaru.${k}`] = { ...two(B1, k), near: 30, ...(/^fence_(gate|wicket)/.test(k) ? { keepNodes: true } : {}) }; /* (1.10.377: the gate's leaf a node of its own -- it opens; 394 assets 163 the taxi's wide gate, leaf_l · leaf_r) */
    REGISTRY['byeolmaru.bridge_byeolmaru_wide'] = { ...two(B1, 'bridge_byeolmaru_wide'), near: 90 }; /* (1.10.408 assets 171: 별마루다리 7.8 m, at its own length -- no rotationY, its cut end +x at the gate) */
    REGISTRY['byeolmaru.tiger_rock'] ={ ...two(B1, 'tiger_rock'), near: 40, scale: 1.8 /* (446 결정 108 A: 우레 at 2.4x on it -- isle2-props ROCK_S) */ }; REGISTRY['byeolmaru.sign_tiger'] = { ...two(B1, 'sign_tiger'), near: 40 }; /* (152e's board) */
    for (const k of ['reeds_a', 'reeds_b', 'reeds_c', 'swamp_lily_a', 'swamp_lily_b', 'swamp_fungus', 'swamp_grass_a', 'swamp_grass_b', 'swamp_planks']) REGISTRY[`byeolmaru.${k}`] = { ...two(B1, k), near: 25, shadows: false, hideFar: 40 };
    REGISTRY['byeolmaru.swamp_stones'] = { ...two(B1, 'swamp_stones'), near: 30 };
    for (const k of ['creek_stone_a', 'creek_stone_b', 'creek_stone_c']) REGISTRY[`byeolmaru.${k}`] = { ...two(B1, k), near: 30 }; /* (1.10.423 다듬기 164 ④: the creek's stones -- Isle2Props.CREEK_STONES) */
    for (const k of ['campfire', 'log_bench', 'log_stool', 'sign_reserve', 'sign_trail' /* (1.10.377: their letters by plaza-scene, at the FACE spots) */]) REGISTRY[`newisle.${k}`] = { ...two(N1, k), near: 30 };
    /* (1.10.414 S2: 164's hearth set -- embers lit at night; 176's office -- 「관리소」 written on its plate, snow on its roof, its lamp and windows at night) */
    REGISTRY['newisle.camp_hearth_set'] = { ...two(N1, 'camp_hearth_set'), near: 40, nightGlow: true };
    REGISTRY['byeolmaru.camp_office'] = { ...two(B1, 'camp_office'), near: 60, keepNodes: true, snow: true, nightGlow: true };
    REGISTRY['byeolmaru.lookout_tower'] = { ...two(B1, 'lookout_tower'), near: 90, snow: true }; /* (1.10.416 S4 assets 178: the lookout's tower -- its hipped roof snowed) */
    const S = (low) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `/assets/island/spring157/${s}/spring_cave${low}.glb`]));
    REGISTRY['spring.cave'] = { seasons: S(''), low: { seasons: S('_low') }, near: 40, swap: true /* (1.10.377: its water, falling water and foam the creek's -- island.js setSwapMaterials) */ };
    /* (1.10.376 N2a-2 별마루섬 호랑이, assets 152e: 우레 and 안개 -- their own rig and ten clips (tigers-view.js, assets.creature), 1.6x (사용자 2A; 안개's
       0.8 is in its file), facing -Z in the file; the far file on the lowest quality) */
    for (const k of ['tiger', 'tiger_angae']) REGISTRY[`byeolmaru.${k}`] = { ...two(B1, k), scale: 2.4 /* (377 사용자 「크기를 지금의 1.5배로」: 1.6 -> 2.4) */, rotationY: Math.PI }; }
  ['lotus_pink', 'lotus_white'].forEach((f, k) => { REGISTRY[`water.lotus.${k}`] = { seasons: n112(f, 'lily_pads'), near: 30, shadows: false }; });
  // G4b 채집 (assets 112; lib/island-gather.js): the collectables lying on their spots -- four of the six mushrooms, the twigs and the
  // four-leaf clover (the other two mushrooms the 106 pilot's, pilot.mushroom_*); one model at every distance
  for (const f of ['mushroom_brown_cap', 'mushroom_red_cone', 'mushroom_bolete', 'mushroom_blue', 'branch_fork', 'twigs', 'clover_four_leaf']) REGISTRY[`gather.${f}`] = { seasons: n112(f), near: 30, shadows: false };
  // 1.10.378 N2b 별마루섬 버섯 (assets 136 newisle-v1): one file all seasons, High near; the glowing one lit at night
  for (const f of ['mushroom_glow', 'mushroom_parasol', 'mushroom_lionsmane']) REGISTRY[`gather.${f}`] = { url: `/assets/island/newisle-v1/${f}.glb`, low: { url: `/assets/island/newisle-v1/${f}_low.glb` }, near: 30, shadows: false, ...(f === 'mushroom_glow' ? { nightGlow: true } : {}) };
  // v1.10.318 집 손보기 「작은 돌」 (lib/island-gather.js stone): the island's own pebble (109), a hand's size by the rocks
  REGISTRY['gather.rock_pebble'] = { seasons: n109('rock_pebble'), scale: 0.35, near: 30, shadows: false }; /* (0.78 m across -> about 0.27 m) */
  // v1.10.318 마당 농사 F1 (assets 115 farm-v1, 4 seasons, Low = High): the 텃밭 (a yard good) and what grows on its cells -- the
  // shared mound and sprout, then each crop's growing and ripe (their root on the cell's slot)
  { const F1 = '/assets/island/farm-v1'; const f1 = (f) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${F1}/${s}/${f}.glb`]));
    REGISTRY['yard.farm_bed'] = { seasons: f1('farm_bed'), near: 30 };
    for (const k of [0, 1]) REGISTRY[`farm.crop.${k}`] = { seasons: f1(`crop_stage${k}`), near: 30, shadows: false };
    for (const c of ['carrot', 'potato', 'tomato', 'corn', 'pumpkin', 'cabbage']) for (const k of [2, 3]) REGISTRY[`farm.crop.${c}.${k}`] = { seasons: f1(`crop_${c}_stage${k}`), near: 30, shadows: false }; }
  // 111 마당과 길 (assets 111: Cute Park, FarmLand, Pirate Island -- RG Poly, CC0; Roadside -- EmacEArt, our baked files only):
  // the yard's and the paths' pieces, the same targets fitted to their boxes (places, turns, solids and stand-ins stay), made
  // at our size (scale 1 but the mailboxes), a picture each, four seasons; the three filled with flowers keep a lighter far
  // file (their flowers all tulips), the rest one model at every distance. `offset`, `near`, `shadows`, `rotationY`,
  // `nightGlow` kept as they were
  const Y2 = '/assets/island/yard-v2'; const y2 = (f) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${Y2}/${s}/${f}.glb`]));
  const YARD111 = {
    'yard.fence_wood': 'fence_rail', 'prop.fence': 'fence_rail_low', 'yard.fence_stone': 'fence_stone_block', 'yard.garden_light': 'garden_lamp', 'prop.lamp': 'street_lamp',
    'yard.bench': 'bench_yard', 'prop.bench': 'bench_path', 'prop.mailbox.0': ['mailbox_blue_flag', 0.821], 'yard.mailbox': 'mailbox_red', 'prop.mailbox.1': ['mailbox_red', 0.821],
    'prop.bridge': 'bridge_arch', 'yard.stepping_stones': 'stepping_stones', 'prop.steppingStone': 'stone_step', 'path.town.slab.a': 'slab_town', 'path.trail.step.a': 'step_trail',
    'path.town.border.straight': 'border_stone', 'path.walk.edge.a': 'pebble_edge', 'yard.flowerbed': 'flowerbed_crate', 'yard.planter_box': 'planter_cabbage',
    'yard.fence_flower': 'fence_flower_lattice', 'yard.arch': 'arch_vines', 'prop.planter': 'plaza_planter_filled', 'path.gate.planter': 'gate_planter_bush',
  };
  const FAR111 = new Set(['flowerbed_crate', 'fence_flower_lattice', 'arch_vines', 'fence_stone_block', 'plaza_planter_filled']); /* (314 assets 120 울타리 다이어트: the stone fence's far file too; 316 assets 122: the plaza planter's) */
  // 113 길과 지형지물 (assets 113: Nature Megapack, Cute Park, Pirate Island -- RG Poly, CC0): registered only, land.<file> -- placed
  // on the island in G4a/G4b with the taxi road's rule (notes docs/taxi-yield-20261109.md); four seasons, a far file for the
  // far hills and mountains (no shadows: background), the rope bridge and the wreck
  const L1 = '/assets/island/land-v1'; const l1 = (f) => Object.fromEntries(['spring', 'summer', 'autumn', 'winter'].map((s) => [s, `${L1}/${s}/${f}.glb`]));
  const LAND113 = ['road_mud_straight', 'road_mud_curve', 'road_mud_t', 'creek_straight', 'creek_corner', 'creek_end', 'creek_bridge', 'footbridge', 'stone_arch_bridge', 'rope_bridge', 'shell', 'starfish', 'crab', 'treasure_chest',
    'shipwreck', 'rowboat', 'rowboat_light', 'tent_peaked', 'tent_round', 'tent_ridge', 'stall_stripes', 'stall_counter', 'stall_counter_blue', 'cliff_tall', 'cliff_tall_moss', 'cliff_wide', 'cliff_wide_moss', 'crag', 'lantern',
    'mountain_rock', 'mountain_snow', 'mountain_tall', 'mountain_tall_snow', 'hill_green'];
  for (const f of LAND113) { const far = /^(mountain|hill)_/.test(f); REGISTRY[`land.${f}`] = { seasons: l1(f), near: far ? 120 : 40, ...(far || f === 'rope_bridge' || f === 'shipwreck' ? { low: { seasons: l1(`${f}_low`) } } : {}), ...(far ? { shadows: false } : {}) }; }
  for (const [id, v] of Object.entries(YARD111)) { const [f, scale = 1] = [].concat(v); const { low, url, seasons, ...kept } = REGISTRY[id] || {}; REGISTRY[id] = { near: 30, ...kept, seasons: y2(f), scale, ...(FAR111.has(f) ? { low: { seasons: y2(`${f}_low`) } } : {}) }; }
  // (313 A2 「의자랑 반대 방향으로 앉아」: the two benches of 111 have their backs at their own -z, the old ones at +z -- the turn kept
  // with them put the back where one sits facing it. 대청마당's bench no longer turned; the yard's turned half round)
  REGISTRY['prop.bench'].rotationY = 0; REGISTRY['yard.bench'].rotationY = Math.PI;
  // (314 assets 120: the wooden fence's far file has its own name -- fence_rail_low is the 오두막·농장 fence, prop.fence)
  REGISTRY['yard.fence_wood'].low = { seasons: y2('fence_rail_far') };
  // v1.10.319 111b 새 마당 물건 25 (assets 111 README 「새 마당 물건」): yard.<id>, its file the id, at our size, four seasons, one
  // model at every distance
  for (const f of ['fence_veg_a', 'fence_veg_b', 'gate_stick', 'gate_plank', 'wooden_pin', 'fence_lattice', 'gate_iron', 'wall_brick_high', 'watering_can', 'hay_bale', 'milk_can', 'ladder', 'farm_sign', 'barrel', 'bucket',
    'hand_cart', 'water_jar', 'wooden_box', 'spade', 'log_bench', 'stall_awning', 'fountain', 'greenhouse_small', 'pebbles', 'duck']) REGISTRY[`yard.${f}`] = { seasons: y2(f), near: 30 };
  // 묶음 5 보이는 곤충 (assets 62 insects-v1): the twelve insects on a small rig with their clips (Fly, Rest, Crawl, Hop) --
  // out on the island (plaza-scene stepInsects); the still ones (together.insect_*) stay for the hand, the case and the museum
  // (3회차 1 곤충 크기, 사용자 2026-10-23: every one 0.3 m on its longest side -- about 1.5 fists; INSECT_LONG: as made, m)
  const INSECT_SIZE = 0.6; /* (12-19 사용자: bigger -- 0.3 m was hard to catch and to see caught; 0.45 still looked small by me, 총괄; plaza-scene INSECT_HALF half of it) */
  const INSECT_LONG = { /* (12-19: the first twelve as assets 220 made them) */ butterfly_cabbage: 0.21, butterfly_swallowtail: 0.216, butterfly_blue: 0.218, dragonfly_red: 0.29, dragonfly_emperor: 0.29, cicada: 0.163, rhinoceros_beetle: 0.199, stag_beetle: 0.201, ladybird: 0.155, firefly: 0.175, grasshopper: 0.202, snail: 0.146,
    butterfly_yellow: 0.2, honeybee: 0.14, hawkmoth_hummingbird: 0.2, moth_silk: 0.26, winter_moth: 0.15, mantis: 0.26, jewel_beetle: 0.17, longhorn_giant: 0.16, water_strider: 0.167, cricket: 0.17, snow_springtail: 0.13, snow_scorpionfly: 0.14, moth_longtail: 0.268, stag_giant: 0.24 /* (1.10.378 N2b assets 131: 별마루섬's two) */ }; // (v1.10.261 assets 105: twelve more -- the longhorn by its body, the water strider 1.2x)
  for (const s of ["butterfly_yellow","honeybee","hawkmoth_hummingbird","moth_silk","winter_moth","mantis","jewel_beetle","longhorn_giant","water_strider","cricket","snow_springtail","snow_scorpionfly","moth_longtail","stag_giant"]) REGISTRY[`together.insect_${s}`] = { url: `/assets/island/together-v1/insect_${s}.glb`, near: 40 }; // (v1.10.261: their still ones -- the case, the museum)
  // v1.10.260 곤충 손맛 (assets 103): the net with its bag (open, closed, the socket a catch goes in -- its nodes kept), the
  // swing's streaks (from my feet), the leaves, the dust and the pollen
  REGISTRY['together.tool_bugnet'] = { url: '/assets/island/together-v1/tool_bugnet_v2.glb', low: { url: '/assets/island/together-v1/tool_bugnet_v2_low.glb' }, near: 40, keepNodes: true };
  for (const f of ["leaf_puff","pollen_burst","dust_puff","net_swoosh_down","net_swoosh_side","net_swoosh_up"]) REGISTRY[`fx.${f}`] = { url: `/assets/island/together-v1/fx_${f}.glb`, near: 30, shadows: false };
  for (const [sp, long] of Object.entries(INSECT_LONG)) REGISTRY[`insect.${sp}`] = { url: `/assets/island/insects-v1/insect_${sp}.glb`, low: { url: `/assets/island/insects-v1/insect_${sp}_low.glb` }, near: 25, shadows: false, scale: Math.round((INSECT_SIZE / long) * 1000) / 1000 };
  for (const r of ['red', 'blue', 'green', 'brown']) REGISTRY[`home.hut__${r}`] = hv(`home_hut__${r}`, { near: 90 }); // (묶음 4-2: the 오두막, its room, the 공사 중 sign)
  for (const r of ['red', 'blue', 'green', 'brown']) REGISTRY[`home.manor__${r}`] = hv(`home_manor__${r}`, { near: 90 }); // (3단계 큰 집)
  // R8 4단계 큰 집 2층 (assets 58 2026-10-25): the two-storey house (the 큰 집's footing and door), the 2층 room (its stair hole
  // front left, seat stairs_down) and the 1층's stairs up (seat stairs_up at its foot)
  for (const r of ['red', 'blue', 'green', 'brown']) REGISTRY[`home.manor2__${r}`] = hv(`home_manor2__${r}`, { near: 90 });
  REGISTRY['home.upper_room'] = hv('home_upper_room__base'); for (const w of ['oak', 'walnut']) REGISTRY[`home.stairs_in__${w}`] = hv(`home_stairs_in__${w}`);
  REGISTRY['home.manor_room'] = hv('home_manor_room__base'); REGISTRY['home.hut_room'] = hv('home_hut_room__base'); REGISTRY['home.build_sign'] = hv('home_build_sign__base', { shadows: false });
  REGISTRY['home.room'] = hv('home_room__base'); REGISTRY['home.nameplate'] = hv('home_nameplate__base', { shadows: false }); REGISTRY['home.lot_sign'] = hv('home_lot_sign__base', { shadows: false });
  if ((typeof globalThis !== 'undefined' ? globalThis : {}).GC_ISLAND_MAP === 'dalmaru') { REGISTRY['facility.townhall'] = REGISTRY['dalmaru.facade_townhall']; REGISTRY['facility.store'] = REGISTRY['dalmaru.facade_mall']; }
  // F1·F2 (assets 49·50, 2026-10-20): the bodies and all worn below the head -- clothes, shoes, necklaces, capes, tails --
  // made on the slim body itself (`baked`: asset-loader does not narrow them again, or the hips swell back); the head's
  // parts (hair, hats, face) and the IP sets are narrowed at run time as before (the head is not narrowed anyway)
  const HEAD = /\/wear\/(hair|hat|eyes|nose|mouth|face_|cat_ears|x2_hair|x2_hat)|\/wear-winter\/wear_hat/;
  const body = REGISTRY['character.base']; body.baked = true; body.bare.baked = true;
  // 211 새 플레이어 몸 (결정 470 D, rules/player-rig-211.md: an 안 until the user OKs it in the game): the grey body (short sleeves and shorts
  // on it), no wardrobe yet; the ten test motions are the player's own copies (a shoulder-blade track -- assets 211 motion-player), the rest the
  // shared ones (the joints' names and rest turns as body_core's). Only my own character, only with ?body=211 (plaza-scene BODY_211)
  const P211 = `${CH}/player211`; const OWN211 = ['Idle', 'Walk', 'Run', 'SitIdle', 'Pickup', 'FishCast', 'NetSwing', 'Wave', 'HeartHands', 'Dance'];
  REGISTRY['character.player211'] = { ...body, url: `${P211}/player_base.glb`, low: undefined, bare: undefined, slim: undefined, baked: true, rotationY: 0 /* (its file faces +z already -- body_core's half turn put his face behind) */,
    clips: { ...body.clips, ...Object.fromEntries(OWN211.map((n) => [n, `${CH}/motions/P211_${n}.glb`])) } };
  // 545 (사용자 12-21 「새 몸을 기본으로」): the new player body, 226 a man and 228 a woman (542 C: 211's 26 joints as they were, the forearm twist and
  // the fingers' joints under them only) -- every player's on everyone's screen unless 「원래 몸」 is chosen; its own ten, the rest the shared ones.
  // No wardrobe on it yet (its clothes are being made): the short sleeves and shorts it comes in; a transformation in the old rig as it was
  const P226 = `${CH}/player226`; const OWN226 = [...OWN211, 'FlyJetBrake', 'FlyCapeBrake', 'CarBrake', 'Angry', 'ArmsCrossed', 'BasketSit', 'BasketSitPaw', 'BikeIdle', 'BikeRide', 'Bow', 'CarDrive', 'CarryIdle', 'Cheer', 'ChipExchange', 'Clap', 'ComeUp', 'Cry', 'Facepalm', 'FishBite', 'FishCatch', 'FishMiss', 'FishReel', 'FishWait', 'FixGramophone', 'Fly', 'FlyCape', 'FlyCapeHover', 'FlyJet', 'FlyJetHover', 'FlyRepulsor', 'FurnGrab', 'FurnPull', 'FurnPush', 'FurnTurn', 'GatherWeed', 'Give', 'GlanceGuest', 'Glide', 'GreetingSmall', 'GuardIdle', 'HeadSit', 'HideDown', 'HitReact', 'Hover', 'IdleLookAround', 'Interact', 'JumpJoy', 'KiteHang', 'Laugh', 'NetCheer', 'NetJumpSwing', 'NetMiss', 'NetPeek', 'NetReady', 'NetSneak', 'NetSwingDown', 'NetSwingSide', 'NetTwist', 'Nod', 'NoticeNeighbor', 'PhotoPose', 'Photo_Shoot', 'PickFruit', 'PickaxeEnd', 'PickaxeSwing', 'PolishGlass', 'Receive', 'RideLookAround', 'ShowCatch', 'ShowCatchBig', 'ShowCatchBigHold', 'ShowCatchHold', 'ShowInsect', 'ShowInsectHold', 'ShowPutaway', 'ShowPutawayBig', 'ShowPutawayInsect', 'Shrug', 'Shy', 'ShyFront', 'SitDown', 'SlowWalk', 'Sprint', 'StandUp', 'Surprise', 'TaxiEnter', 'TaxiExit', 'TaxiSit', 'Think', 'ThumbsUp', 'Usher', 'WebHang', 'WebSki', 'WebSwing', 'Yawn']; /* (페이블 12-21 Fable Shared: the 92 shared moves made on the new body, not lifted) */
  const clips226 = { ...body.clips, ...Object.fromEntries(OWN226.map((n) => [n, `${CH}/motions/P226_${n}.glb`])) };
  /* (545 next, assets 228 05. Wardrobe: the new body's own outfits -- one file for both, its phone one; each hides the body's pieces under it (the default
     clothes and the skin there), the rest of the wardrobe (hats, hair, capes, tails, shoes, necklaces, dyes) not on it yet) */
  const WEAR226_HIDES = Object.freeze({ overalls: ['default_top', 'default_bottom', 'default_shoes', 'skin_chest', 'skin_belly', 'skin_hips', 'skin_foot.L', 'skin_foot.R', 'skin_thigh.L', 'skin_thigh.R', 'skin_shin.L', 'skin_shin.R'], outfit_hanbok: ['default_top', 'default_bottom', 'default_shoes', 'skin_chest', 'skin_belly', 'skin_hips', 'skin_foot.L', 'skin_foot.R', 'skin_upperarm.L', 'skin_upperarm.R', 'skin_forearm.L', 'skin_forearm.R', 'skin_thigh.L', 'skin_thigh.R', 'skin_shin.L', 'skin_shin.R'], outfit_space: ['default_top', 'default_bottom', 'default_shoes', 'skin_chest', 'skin_belly', 'skin_hips', 'skin_foot.L', 'skin_foot.R', 'skin_upperarm.L', 'skin_upperarm.R', 'skin_forearm.L', 'skin_forearm.R', 'skin_thigh.L', 'skin_thigh.R', 'skin_shin.L', 'skin_shin.R'], outfit_royal: ['default_top', 'default_bottom', 'default_shoes', 'skin_chest', 'skin_belly', 'skin_hips', 'skin_foot.L', 'skin_foot.R', 'skin_upperarm.L', 'skin_upperarm.R', 'skin_forearm.L', 'skin_forearm.R', 'skin_thigh.L', 'skin_thigh.R', 'skin_shin.L', 'skin_shin.R'], outfit_explorer: ['default_top', 'default_bottom', 'default_shoes', 'skin_chest', 'skin_belly', 'skin_hips', 'skin_foot.L', 'skin_foot.R'], outfit_casual: ['default_top', 'default_bottom', 'default_shoes', 'skin_chest', 'skin_belly', 'skin_hips', 'skin_foot.L', 'skin_foot.R', 'skin_upperarm.L', 'skin_upperarm.R', 'skin_forearm.L', 'skin_forearm.R', 'skin_thigh.L', 'skin_thigh.R', 'skin_shin.L', 'skin_shin.R'], outfit_robe: ['default_top', 'default_bottom', 'default_shoes', 'skin_chest', 'skin_belly', 'skin_hips', 'skin_foot.L', 'skin_foot.R', 'skin_upperarm.L', 'skin_upperarm.R', 'skin_forearm.L', 'skin_forearm.R', 'skin_thigh.L', 'skin_thigh.R', 'skin_shin.L', 'skin_shin.R'] });
  for (const [n, hides] of Object.entries(WEAR226_HIDES)) REGISTRY[`wear226.${n}`] = { url: `${CH}/wear226/${n}.glb`, fit: { slot: 'outfit', hideWith: { ...REGISTRY[`wear.${n}`]?.fit?.hideWith, shoes: ['shoes', 'sole'] } /* (564: its own shoes give way to worn ones, the royal one's cape to a worn one) */ }, baked: true, hides226: hides, dye: REGISTRY[`wear.${n}`]?.dye }; /* (아스트라 546 물들이기 표: the same dye materials as the old body's -- overalls; main; hanbok main and chima) */
  // 564 새 몸 꾸밈 (assets 232): the rest of the wardrobe made on the new body, by the old part's name (wear.<name>: its slot and its
  // dye materials are taken from there) -- one more is one more name here, its files and its lines in tools/assets. Shoes take the
  // body's own (default_shoes) off and bring its feet back under an outfit that hides them
  const MORE226 = [
    'winter_hat_santa', 'winter_hat_reindeer', 'winter_hat_earmuffs', 'winter_necklace_fur', 'winter_shoes_fur', 'winter_cape_snowflake',
    'hat_halo', 'hat_wizard', 'hat_bunny', 'x2_hat_comet_visor', 'x2_hat_noodle_nest', 'x2_hat_rice_sheaf',
    'hat_straw', 'hat_flower', 'hat_crown', 'hat_beanie', 'hat_beret', 'hat_cap', 'hat_fedora', 'hat_headphones', 'hat_hw_witch', 'hat_hw_pumpkin', 'hat_hw_bat', 'hat_hw_mummy', 'hat_hw_ghost',
    'x2_hat_tide_compass', 'x2_hat_coral_tiara', 'x2_hat_moon_dial', 'x2_hat_orchard_basket', 'x2_hat_snow_beacon', 'x2_hat_pottery_bowl', 'x2_hat_kite_fold', 'x2_hat_lantern_cage', 'x2_hat_harbor_light', 'x2_hat_mushroom_gills', 'x2_hat_planet_ring',
    'cat_ears', 'x2_hat_tea_lid', 'x2_hat_bamboo_canopy',
    'cape_leaf', 'cape_royal', 'cape_star', 'cape_wing', 'x2_cape_snow_quilt',
    'shoes_armor', 'shoes_fur', 'shoes_slippers', 'x2_shoes_comet_toe', 'x2_shoes_kite_tab', 'x2_shoes_snow_cleat',
    'necklace_moon', 'necklace_gem', 'necklace_key', 'necklace_lock', 'x2_necklace_comet_arc', 'x2_necklace_kite_diamond', 'x2_necklace_orbit_instrument', 'x2_necklace_snow_crystal',
    'tail_fox', 'tail_squirrel', 'tail_dragon', 'tail_devil', 'x2_tail_bamboo_joint', 'x2_tail_harbor_rope', 'x2_tail_snow_puff',
    'cape_short', 'cape_long', 'cape_hooded', 'cape_split', 'cape_scallop', 'cape_poncho', 'cape_hw_bat', 'cape_hw_moon', 'cape_hw_ghost', 'x2_cape_tide_sail', 'x2_cape_bamboo_screen', 'x2_cape_nebula_panel', 'x2_cape_kite_rig', 'x2_cape_orchard_leaves', 'x2_cape_harbor_map', 'x2_cape_tea_fold',
    'x2_shoes_harbor_loop', 'shoes_sneakers', 'shoes_boots', 'shoes_rain', 'shoes_sandals', 'shoes_loafers', 'shoes_ribbon', 'shoes_hiking', 'shoes_hw_witch', 'shoes_hw_mummy', 'shoes_hw_pumpkin', 'x2_shoes_tidal_deck', 'x2_shoes_coral_fin', 'x2_shoes_tea_clog', 'x2_shoes_pottery_heel', 'x2_shoes_moon_step', 'x2_shoes_bamboo_lattice', 'x2_shoes_rain_channel', 'x2_shoes_orchard_seed', 'x2_shoes_reef_sample', 'x2_shoes_bakery_puff', 'x2_shoes_noodle_knot', 'x2_shoes_lantern_sole', 'x2_shoes_forest_tone',
    'necklace_coin', 'necklace_star', 'necklace_heart', 'necklace_leaf', 'necklace_shell', 'necklace_bell', 'necklace_hw_pumpkin', 'necklace_hw_bat', 'necklace_hw_moon_key', 'x2_necklace_tide_gauge', 'x2_necklace_coral_branch', 'x2_necklace_tea_cup', 'x2_necklace_pottery_vase', 'x2_necklace_moon_dial', 'x2_necklace_bamboo_knot', 'x2_necklace_rain_vial', 'x2_necklace_orchard_seed', 'x2_necklace_reef_window', 'x2_necklace_bakery_wheat', 'x2_necklace_noodle_bowl', 'x2_necklace_lantern_mini', 'x2_necklace_harbor_wheel', 'x2_necklace_forest_acorn',
    'tail_cat', 'tail_bunny', 'tail_raccoon', 'tail_lion', 'tail_dog', 'tail_ribbon', 'tail_hw_devil', 'tail_hw_wisp', 'tail_hw_vine', 'x2_tail_comet_stream', 'x2_tail_kelp_fan', 'x2_tail_coral_chain', 'x2_tail_bubble_trail', 'x2_tail_rice_tassel', 'x2_tail_tea_whorl', 'x2_tail_kite_ribbon', 'x2_tail_lantern_string', 'x2_tail_meteor_chain', 'x2_tail_planet_orbit', 'x2_tail_noodle_twist', 'x2_tail_leaf_cascade', 'x2_tail_cloud_drift', 'x2_tail_gear_link',
  ];
  for (const n of MORE226) {
    const { fit: { slot }, dye } = REGISTRY[`wear.${n}`]; const url = `${CH}/wear226/${n.replace(/^winter_/, 'wear_')}`;
    REGISTRY[`wear226.${n}`] = { url: `${url}.glb`, low: { url: `${url}_low.glb` }, fit: { slot }, baked: true, dye, ...(slot === 'shoes' ? { hides226: ['default_shoes'], shows226: ['skin_foot.L', 'skin_foot.R'] } : {}) };
  }
  for (const [id, file] of [['character.player226', 'player226'], ['character.player228', 'player228_girl']]) REGISTRY[id] = { ...body, url: `${P226}/${file}.glb`, low: undefined, bare: undefined, slim: undefined, baked: true, pieces: true /* (in named pieces: asset-loader joinPieces) */, rotationY: 0, clips: clips226 };
  for (const e of Object.values(REGISTRY)) {
    if (typeof e.url === 'string' && /\/characters\/wear(-winter)?\//.test(e.url) && !HEAD.test(e.url)) e.baked = true;
    if (e.body && !HEAD.test(e.body.url)) e.body.baked = true;
  }
  return { REGISTRY, WARDROBE, LOOK_SLOTS, WALKER_LOOKS, RESIDENT_LOOKS, RESIDENT_AT, residentLook, lookOf, wardrobeOf };
});
