'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/plaza/asset-pipeline.js');
const { REGISTRY } = require('../public/plaza/island-assets.js');
const { staticGlb, riggedGlb } = require('../test-support/gltf-fixture.js');

// v1.10.15 고품질 에셋 파이프라인: the rules (registry, load-once cache, gait, LOD tiers, lazy loader) and the Three.js
// pieces the loader relies on (GLTFLoader, SkeletonUtils.clone, AnimationMixer) with generated glTF files.
const three = () => import('three');
async function parse(buffer) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js'); // v1.10.26 pipeline output
  const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const { Texture } = await three(); /* (v1.10.272 99b: textured models -- node has no image decoder, a blank texture stands in) */
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(() => ({ name: 'test_blank_texture', loadTexture: () => Promise.resolve(new Texture()) }));
  loader.pluginCallbacks.unshift(loader.pluginCallbacks.pop()); /* (1.10.376 152e: before three's own EXT_texture_webp one -- it would decode the WebP picture, which node cannot) */
  return new Promise((resolve, reject) => loader.parse(ab, '', resolve, reject));
}

// v1.10.18/19: the real models -- every file is in public/assets/island (so in the game resource pack, with its
// content revision), in all four seasons, and is a valid glTF binary
// v1.10.29: plus the 2026-10-05 additions (additions-v1): the last tree kinds, the second bush, a flower per colour,
// houses, facilities, the lamp, and the v2 bridge, fence and tall stump; High and Low files alike.
test('운영 등록부: 연결한 모델은 (계절 대상은 사계절) 파일이 모두 리소스 팩 폴더에 있고 실제 GLB로 읽힌다', async () => {
  const fs = require('node:fs'); const path = require('node:path');
  const { buildAssetManifest } = require('../lib/asset-manifest');
  const FACILITIES = ['games', 'climb', 'shop', 'avatar', 'records', 'admin', 'townhall', 'board', 'missions', 'map', 'donate', 'attendance', 'trader', 'naming'];
  const HUMAN_TRANSFORMS = ['ironman', 'superman', 'batman', 'spiderman', 'captainamerica'];
  const NONHUMAN_TRANSFORMS = ['kuromi', 'hellokitty', 'mymelody', 'cinnamoroll', 'pompompurin', 'pochacco', 'pikachu', // (v1.10.92 포차코)
    ...['cat', 'dog', 'sheep', 'rabbit', 'bear', 'panda', 'fox', 'hamster', 'pig', 'cow'].map(id => `animal-${id}`)];
  const TRANSFORMS = [...HUMAN_TRANSFORMS, ...NONHUMAN_TRANSFORMS];
  const transformAliases = TRANSFORMS.map(id => `character.transform.${id}`);
  const transformModes = [...TRANSFORMS.map(id => `character.transform.${id}.current`), ...NONHUMAN_TRANSFORMS.map(id => `character.transform.${id}.native`)];
  assert.equal(transformAliases.length, 22);
  assert.equal(transformModes.length, 39);
  assert.deepEqual(require('../public/plaza/character-transformations.js').characters.map(c => c.id).sort(), [...TRANSFORMS].sort());
  for (const id of TRANSFORMS) {
    const mode = HUMAN_TRANSFORMS.includes(id) ? 'current' : 'native';
    assert.equal(REGISTRY[`character.transform.${id}`], REGISTRY[`character.transform.${id}.${mode}`], `${id} 기본 체형 별칭`);
  }
  assert.deepEqual(Object.keys(REGISTRY).sort(), [...transformAliases, ...transformModes, ...['bench_waterfront', 'bridge_yunseul', 'bridge_yunseul_high', 'bridge_yunseul_wide', 'dock_boat', 'dock_boat_wide', 'bridge_river_wide', 'ferry', 'facade_mall', 'facade_townhall', 'lamp_waterfront', 'lighthouse_choseung', 'niche_hero', 'pier_dalkkeut', 'rail_waterfront', 'stairs_ridge'].map((f) => `dalmaru.${f}`), ...['band_ring', 'channel', 'channel_end', 'curb', 'curb_corner', 'garden_long', 'garden_round', 'garden_long_bare' /* (v1.10.253 assets 104) */, 'medallion'].map((f) => `plaza.${f}`), ...require('../public/plaza/island-furniture.js').GOODS.map((g) => g.model), 'furn.insect_case_desk__oak', 'furn.insect_case_desk__walnut', ...['plinth_l', 'plinth_s', 'price_stand', 'sold_sign', 'checkout', 'rug_zone__living', 'rug_zone__bedroom', 'rug_zone__kitchen', 'rug_zone__garden'].map((f) => `shop.${f}`), 'mall.floor2', 'mall.elevator', 'mall.floor2_sign', 'together.pet_ditto', 'facility.jail', ...['room', 'cell', 'cell_door', 'desk', 'bench', 'board'].map((f) => `jail.${f}`), 'character.warden', 'event.stall', 'event.contest_tent', 'event.contest_sign', 'gamehall.record_tower', ...['fish', 'bug'].flatMap((k) => ['gold', 'silver', 'bronze'].map((m) => `event.trophy_${k}_${m}`)), ...['basket', 'straw_sheaf', 'corn_string', 'persimmon_string', 'feast_table'].map((f) => `harvest.${f}`) /* E1 (assets 72) */, ...['lighthouse_hatch', 'lantern_box', 'choseung_lantern'].map((f) => `story.${f}`) /* S2 (assets 80) */, ...['tree_small', 'fireplace', 'snow_globe', 'stocking', 'gingerbread_house', 'stall_dress', 'gift_sack'].map((f) => `xmas.${f}`), 'snow.ball', ...['carrot', 'coal', 'twig', 'bucket', 'scarf'].map((f) => `snowman.part.${f}`), 'newyear.countdown_board', 'newyear.firework_launcher' /* X1 (assets 76) */, 'snow.ball_low', ...['carrot', 'coal', 'twig', 'bucket', 'scarf'].map((f) => `snowman.part.${f}_low`), ...['red', 'green', 'blue'].map((c) => `xmas.gift_hand_${c}`) /* X2 */,...['stand', 'post', 'wall', 'station', 'plaque'].map((k) => `sign.${k}`) /* 간판 (assets 69) */, 'games.roof', 'games.banner', 'games.marquee', 'store.window', 'store.awning' /* 건물 생김새 (assets 75) */, 'bike.crank', 'bike.wheel', ...['mint', 'red', 'sky', 'butter'].flatMap((c) => [`bike.frame__${c}`, `good.bike_${c}`]), ...['puppy__tan', 'puppy__white', 'puppy__black', 'puppy__choco', 'kitten__grey', 'kitten__cheese', 'kitten__black', 'kitten__white', 'bird__green', 'bird__yellow', 'bird__blue', 'bird__pink'].map((f) => `pet.${f}`), ...['floor3', 'playpen', 'cat_tower__beige', 'cat_tower__grey', 'bird_perch', 'pet_bed__pink', 'pet_bed__blue', 'pet_bed__brown', 'food_bowls', 'toys', 'counter', 'sign'].map((f) => `petshop.${f}`), ...['house__red', 'house__blue', 'house__green', 'house__brown', ...['_s1', '', '_s3', '_s4'].flatMap((t) => [...['boards__oak', 'boards__walnut', 'boards__birch', 'tiles__mint', 'tiles__pink'].map((k) => `floor_${k.split('__')[0]}${t}__${k.split('__')[1]}`), ...['cream', 'mint', 'pink', 'sky'].map((w) => `wallpaper${t}__${w}`)]), 'room', 'nameplate', 'lot_sign', 'hut__red', 'hut__blue', 'hut__green', 'hut__brown', 'hut', 'house', 'manor', 'manor2', 'paint_kit' /* (450 집 꾸미기 ①, assets 162) */, 'hut_room', 'build_sign', 'manor__red', 'manor__blue', 'manor__green', 'manor__brown', 'manor_room', 'manor2__red', 'manor2__blue', 'manor2__green', 'manor2__brown', 'upper_room', 'stairs_in__oak', 'stairs_in__walnut'].map((f) => `home.${f}`), ...['tree_block', 'tree_stack', 'tree_spire', 'bush', 'rock_block', 'rock_lump', 'rock_small', 'rock_stack', 'cliff_a', 'cliff_b', 'grass_a', 'grass_b', 'grass_c', 'grass_d'].map((f) => `angular.${f}`), ...['butterfly_cabbage', 'butterfly_swallowtail', 'butterfly_blue', 'dragonfly_red', 'dragonfly_emperor', 'cicada', 'rhinoceros_beetle', 'stag_beetle', 'ladybird', 'firefly', 'grasshopper', 'snail', ...["butterfly_yellow","honeybee","hawkmoth_hummingbird","moth_silk","winter_moth","mantis","jewel_beetle","longhorn_giant","water_strider","cricket","snow_springtail","snow_scorpionfly"], 'moth_longtail', 'stag_giant' /* (378) */].map((f) => `insect.${f}`), ...["together.insect_butterfly_yellow","together.insect_honeybee","together.insect_hawkmoth_hummingbird","together.insect_moth_silk","together.insect_winter_moth","together.insect_mantis","together.insect_jewel_beetle","together.insect_longhorn_giant","together.insect_water_strider","together.insect_cricket","together.insect_snow_springtail","together.insect_snow_scorpionfly", "together.insect_moth_longtail", "together.insect_stag_giant"], /* v1.10.261 assets 105; 378 assets 131 */ 'facility.chat', 'nature.bush', 'nature.bush.1', 'nature.rock.0', 'nature.rock.1', 'nature.rock.2', 'nature.tree.blossom', 'nature.tree.pine', 'nature.tree.round', 'nature.tree.sapling', 'nature.tree.stump', 'nature.tree.stump.1',
    'nature.tree.tall', 'nature.tree.tiered', 'prop.bench', 'prop.bridge', 'prop.fence', 'prop.lamp', 'prop.planter',
    ...[0, 1, 2, 3, 4].map((c) => `nature.flower.${c}`), ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => `cottage.${i}`), ...FACILITIES.map((f) => `facility.${f}`),
    // v1.10.29 gap assets (gaps-v1)
    'deco.layer.sparse', 'deco.layer.cluster', 'deco.layer.edge', 'deco.foundation', 'prop.mailbox.0', 'prop.mailbox.1', 'prop.steppingStone', 'prop.pierDeck', 'prop.pierPost',
    'fx.petal', 'fx.leaf', 'fx.snow', 'sea.coastLong', 'sea.coastCove', 'sea.ridgeSoft', 'sea.ridgeRugged', 'sea.peak', 'sea.glacier', 'sea.floe', 'sea.whale', 'sea.splash',
    // v1.10.30 the specialist shops, the common-rig body and its wardrobe (face, hair, clothes, shoes, hats, faces)
    'facility.faces', 'facility.hair', 'facility.accessories', 'facility.dye', 'character.base', ...Object.keys(REGISTRY).filter((id) => id.startsWith('wear.')),
    // v1.10.31 the weed (standing, pulled) and the finds' props
    'weed.broad', 'weed.tuft', 'weed.fern' /* v1.10.310 잡초 편입 */, ...['trash_can', 'trash_bottle', 'paper_litter', 'herb', 'berry', 'mushroom', 'coin', 'wallet', 'lost_item', 'camera'].map((k) => `prop.event.${k}`),
    // v1.10.32 the pouch, the fruit and the basket; the snowcaps, the shore and bank stones; the boat, the gull, the dolphin
    'prop.event.lost_pouch', 'prop.event.fruit', 'prop.event.basket', 'struct.snowcap.flat', 'struct.snowcap.gable', 'struct.snowcap.round', 'nature.shoreStones', 'nature.riverBank',
    'sea.boat', 'sea.gull', 'sea.dolphin',
    // v1.10.36 10월 할로윈: the plaza landmark (pedestal and jack-o'-lantern)
    'landmark.halloween.pedestal', 'landmark.halloween.lantern',
    'halloween.pumpkinA', 'halloween.pumpkinB', 'halloween.stack', 'halloween.hay', 'halloween.scarecrow', 'halloween.cauldron', 'halloween.broom',
    'halloween.bunting', 'halloween.lights', 'halloween.bat', 'halloween.candyBag', 'halloween.candyBasket',
    'townhall.wall', 'townhall.post', 'townhall.corner', 'townhall.gatePillar', 'townhall.planter', 'townhall.lampA', 'townhall.lampB',
    ...['spring', 'summer', 'autumn', 'winter'].flatMap((s) => [`tree.harvest.${s}`, `tree.fruitLayer.${s}`]), 'tree.harvest', 'tree.fruitLayer', 'prop.harvest.fruit',
    ...['flowerbed_empty', 'flowerbed_bloom', 'photo_frame', 'fishing_rod', 'watering_can', 'camera_bag'].map((s) => `quest.${s}`),
    // v1.10.73 마을 환경정비사업 ① 길 3단계 (assets/24): the 11 path pieces in use
    ...Object.keys(REGISTRY).filter((id) => id.startsWith('path.')),
    // v1.10.80 농부 × 두더지 잡기 (assets 26): the field's four stages, the helpers' sign, the farmer and his mallet
    ...[0, 1, 2, 3].map((s) => `farm.field.${s}`), 'farm.sign', 'farm.shed', 'farm.scarecrow', 'farm.mallet', 'character.farmer',
    // v1.10.318 마당 농사 F1 (assets 115): the crops' shared mound and sprout, each crop's growing and ripe; the 작은 돌
    'farm.crop.0', 'farm.crop.1', ...['carrot', 'potato', 'tomato', 'corn', 'pumpkin', 'cabbage'].flatMap((c) => [2, 3].map((k) => `farm.crop.${c}.${k}`)), 'gather.rock_pebble', 'yard.farm_bed', ...['hut', 'house', 'manor', 'manor2'].flatMap((st) => [`home2.body.${st}`, `home2.scaffold.${st}`, ...['gable', 'hip', 'tile'].map((r) => `home2.roof.${st}.${r}`), ...['broken', 'seized'].map((k) => `decay.${k}.${st}.tile`)]), ...['plank', 'glass', 'arch', 'lattice'].map((d) => `home2.door.${d}`), ...['square', 'round', 'shutter'].map((w) => `home2.win.${w}`), 'home2.crate', 'home2.step_platform' /* (452 집 꾸미기 ②, assets 165 · 167) */, ...require('../public/plaza/island-home').EXT.ADDONS.map((a) => `home2.addon.${a.id}`) /* (453 ③) */, ...[1, 2, 3, 4].flatMap((s) => ['red', 'blue', 'green', 'brown', 'charcoal', 'orange', 'mint', 'purple'].map((r) => `yard.storehouse_${s}.${r}`)) /* (450: eight roofs) */ /* (1.10.386 마당 창고, 160) */,
    'facility.stocks', 'stocks.room', 'quarry.rock_a', 'quarry.rock_a_mined', 'quarry.rock_b', 'quarry.rock_b_mined', 'quarry.rock_c', 'quarry.rock_c_mined', 'quarry.ore_chunk', 'quarry.ore_pile', 'quarry.pickaxe', 'quarry.sign', 'good.pickaxe', ...Object.keys(REGISTRY).filter((id) => /^(ore\.|quarry\.(vein\.|ore_pile_tint|rock_wall_|work_tent|ore_cart|tool_rack|rubble_|bench_face|crane_|rail_|rope_rail|stone_blocks|view_deck|work_lamp|ore_crate))/.test(id)) /* (1.10.342 4a: assets 140·141·143) */ /* (1.10.323 채석장) */, ...['cocoa', 'sweetpotato', 'fishbread'].flatMap((x) => [`xmas.market.${x}`, `xmas.snack.${x}`]) /* (1.10.325 크리스마스 마켓) */, ...['hut', 'house', 'manor', 'manor2'].map((s) => `xmas.house_dress.${s}`) /* (1.10.331 집 장식, 125) */, ...['bok_pouch', 'hanbok_rack', 'tteokguk_table', 'kite_deco'].map((f) => `seollal.${f}`) /* (설날, assets 191) */, 'xmas.santa_sleigh' /* (1.10.333 M6, 127) */, 'xmas.ride_sled', 'xmas.snow_hill', 'xmas.snow_fort_wall', 'xmas.snow_fort_corner', 'xmas.sled_start_sign', 'xmas.sled_arrival_gate', 'xmas.sled_hay_bale' /* (1.10.334 썰매 언덕·눈 요새, 128) */, ...['santa_hat', 'scarf_red', 'scarf_green', 'scarf_cream', 'bow_bell', 'holly', 'bauble_red', 'bauble_gold', 'bauble_blue', 'star'].map((s) => `xmas.resident.${s}`) /* (1.10.336 주민 크리스마스 차림, 138) */, ...['check_sofa', 'gift_pile', 'rocking_reindeer', 'snowman_lamp', 'gingerbread_shelf', 'rug_snowflake'].map((s) => `xmas.${s}`) /* (1.10.338 도장 가게 새 가구, 149) */, ...['garland', 'arch', 'gift_tower', 'snowman_big', 'reindeer_lights', 'snow_bank'].map((s) => `xmas.plaza.${s}`), ...['ball', 'ribbon', 'bell', 'candy', 'bulb', 'star_small'].map((s) => `xmas.orn.${s}`) /* (483, 192) */, 'plaza.auction_board' /* (1.10.340 섬 벼룩시장, 137) */, 'den.room', 'den.handcuffs', ...['table_dice', 'table_cards', 'table_roulette', 'slot_machine', 'secret_door', 'sign_away', 'note_code'].map((f) => `den.${f}`) /* (1.10.341 지하 도박장, 147) */, ...['worn', 'broken', 'seized'].flatMap((st) => ['hut', 'house', 'manor', 'manor2'].map((s) => `decay.${st}.${s}`)), 'bug.cockroach', 'bug.cockroach_dot' /* (1.10.348 4b 집 낡음·바퀴벌레, 139·145) */, 'character.walker.ted_work', 'npc_face.ted', 'character.walker.morak_work', 'character.walker.bamgyeol_work', 'npc_face.morak', 'npc_face.bamgyeol', 'byeolmaru.camp_office', 'newisle.camp_hearth_set' /* (414 S2 assets 164 · 176 · 177) */, 'byeolmaru.lookout_tower' /* (416 S4 assets 178) */, 'project.fountain_water', 'byeolmaru.creek_stone_a', 'byeolmaru.creek_stone_b', 'byeolmaru.creek_stone_c', 'quarry.skirt_a', 'quarry.skirt_b', 'quarry.skirt_c' /* (423 다듬기, assets 164; 218: taxi.roof_sign in the car file) */, ...['fragment', 'fragment_shiny', 'lamp', 'mobile', 'rug'].map((s) => `star.${s}`), 'yard.star_ornament' /* (366 별 조각·별 가구, 154) */, 'yard.starlight_lamp', 'yard.starlight_arch', 'yard.starlight_tower' /* (457 assets 186) */, ...['moonstone', 'ruby', 'sapphire', 'emerald'].map((g) => 'gem.' + g) /* (366 광석 개편 2, 155) */, ...['tree_big_fir', 'tree_big_pine', 'tree_big_oak', 'rock_mossy_a', 'rock_mossy_b', 'log_fallen_big', 'log_fallen_mid', 'fern_wide', 'fern_tall', 'tree_ancient', 'clump_conifer', 'clump_broad', 'clump_mixed', 'tree_ancient_far'].map((f) => `forest.${f}`) /* (367 N1b 별마루섬 숲, 156) */, ...['fence_segment', 'fence_palisade_b', 'fence_palisade_e', 'fence_stonewall', 'fence_gate', 'fence_gate_wide' /* (394 assets 163) */, 'fence_gate_road', 'bridge_byeolmaru_wide' /* (408 assets 171) */, 'fence_palisade_tall', 'fence_wicket' /* (413 S1 assets 174) */, 'fence_stonewall_tall', 'fence_wicket_stone' /* (415 S3 assets 175) */, 'fence_corner', 'tiger_rock', 'sign_tiger', 'tiger', 'tiger_angae' /* (376 N2a-2: the tigers) */,'reeds_a', 'reeds_b', 'reeds_c', 'swamp_lily_a', 'swamp_lily_b', 'swamp_fungus', 'swamp_grass_a', 'swamp_grass_b', 'swamp_planks', 'swamp_stones'].map((f) => `byeolmaru.${f}`), 'newisle.campfire', 'newisle.log_bench', 'newisle.log_stool', 'newisle.sign_reserve', 'newisle.sign_trail' /* (377) */, 'spring.cave' /* (375 N2a-1, 152 · 136 · 157) */, /* v1.10.320 섬 주식 (assets 118·118b·119) */
    /* v1.10.319 111b 새 마당 물건 25 (assets 111 README) */
    ...['fence_veg_a', 'fence_veg_b', 'gate_stick', 'gate_plank', 'wooden_pin', 'fence_lattice', 'gate_iron', 'wall_brick_high', 'watering_can', 'hay_bale', 'milk_can', 'ladder', 'farm_sign', 'barrel', 'bucket',
      'hand_cart', 'water_jar', 'wooden_box', 'spade', 'log_bench', 'stall_awning', 'fountain', 'greenhouse_small', 'pebbles', 'duck'].map((f) => `yard.${f}`),
    'facility.store', 'character.storekeeper', 'character.transformer', /* v1.10.92 (assets 41·42; v1.10.211 its room assets 82's) */
    // v1.10.211 백화점 개편 A안 (assets 82): the floors' pieces, the 2nd floor's (as mall.wear_*), the roof
    ...['floor1', 'today_table', 'gondola', 'wall_shelf', 'tool_wall', 'sell_basket', 'lift_panel', 'counter__f1', 'counter__f2', 'counter__f3', 'counter__f4'].map((f) => `mall.${f}`),
    ...['rack_straight__plain', 'rack_straight__costume', 'rack_round', 'mannequin_stage', 'display_shelf', 'acc_case', 'fitting_room', 'vanity'].map((f) => `mall.wear_${f}`),
    ...['floor', 'lift_house', 'pet_yard', 'yard_tree', 'shade', 'flowerbed_long__6', 'flowerbed_long__4'].map((f) => `roof.${f}`),
    ...['bridge_stone', 'flower_planter', 'promenade', 'lookout', 'string_lights', 'uplight', 'works', 'fountain'].map((f) => `project.${f}`), 'project.blossom', ...['fence_wood', 'fence_stone', 'fence_flower', 'stepping_stones', 'garden_light', 'birdhouse', 'flowerbed', 'planter_box', 'mailbox', 'bench', 'lantern_stone', 'arch'].map((f) => `yard.${f}`), /* v1.10.225 마당 (assets 70) */ ...['mole', 'reaction', 'color', 'numbers', 'beat', 'sky', 'mines', 'sudoku', 'nonogram', 'bridges', 'circuit', 'klondike', 'freecell', 'spider', 'star', 'lights', 'slide', 'blocks', 'apple', 'melon' /* (H1 assets 180) */, 'bullets', 'racing' /* (460 H2 assets 187) */].map((s) => `yard.trophy_${s}`), /* v1.10.251 기록의 탑 트로피 (assets 98) */ // v1.10.222 섬 가꾸기 (assets 71; the flower path's spring tree)
    ...['townhall_interior', 'desk_civil', 'desk_tax', 'desk_bank', 'chair_marble', 'bench_marble', 'ticket_machine', 'notice_board', 'plant_pot', 'mayor_door', 'flag_stand', 'water_cooler', 'counter_bell', 'rope_stand'].map((f) => `townhall3.${f}`), ...['civil', 'tax', 'bank'].map((n) => `character.clerk_${n}`), /* B 44 */
    ...["flower_stage0","flower_stage1","flower_stage2_red","flower_stage3_red","flower_stage2_yellow","flower_stage3_yellow","flower_stage2_white","flower_stage3_white","flower_stage2_pink","flower_stage3_pink","flower_stage2_purple","flower_stage3_purple","tree_stage0","tree_stage1","tree_stage2","tree_stage3","fertilized_mark"].map((f) => `plant.${f}`), /* B 45 */
    ...['landmark_winter_tree', 'landmark_winter_base', 'snowman_classic', 'snowman_little', 'gift_box_red', 'gift_box_green', 'gift_box_blue', 'wreath', 'garland', 'candy_cane', 'snow_pile_round', 'snow_pile_long', 'sleigh', 'lights_string', 'bench_snow', 'lamp_winter'].map((f) => `winter.${f}`), /* (B 46) */ ...["birthday_balloons","birthday_banner","birthday_cake","confetti_burst","mailbox","letter","parcel","guide_arrow","tool_bugnet","insect_butterfly_cabbage","insect_butterfly_swallowtail","insect_butterfly_blue","insect_dragonfly_red","insect_dragonfly_emperor","insect_cicada","insect_rhinoceros_beetle","insect_stag_beetle","insect_ladybird","insect_firefly","insect_grasshopper","insect_snail","museum_exterior","museum_case","museum_tank","museum_frame","pet_puppy","pet_kitten","pet_bird"].map((f) => `together.${f}`), 'character.guide', /* (B 47) */ 'character.player211', /* (211 · 470 D: the new player body, ?body=211) */ 'character.player226', 'character.player228', ...['overalls', 'outfit_stripes', 'outfit_hanbok', 'outfit_space', 'outfit_royal', 'outfit_casual', 'outfit_hoodie', 'outfit_sailor', 'outfit_apron', 'outfit_explorer', 'outfit_raincoat', 'outfit_knight', 'outfit_robe', 'outfit_dress', 'outfit_sports'].map((n) => `wear226.${n}`), /* (545: the new body, the default -- a man and a woman) */ ...['painter', 'stationmaster', 'busker', 'electrician', 'builder', 'librarian', 'gazebo_grandpa'].map((n) => `character.${n}`), ...['sea_grandpa', 'noeul_granny', 'barami', 'garam', ...['bomi', 'haram', 'duri', 'detective_oh', 'daon', 'isol'].flatMap((n) => [`${n}_work`, `${n}_off`]) /* (204 454 A: two looks) */].map((n) => `character.walker.${n}`) /* (F3, assets 51) */, ...['bandi', 'bawi', 'bitna', 'cheori', 'garak', 'goeun', 'handeul', 'hangyeol', 'kkotnim', 'kongi', 'maru', 'mulgyeol', 'neuti', 'useong', 'danbi', 'hansol', 'saerom', 'darae'].flatMap((n) => [`character.walker.${n}_work`, `character.walker.${n}_off`]) /* (v1.10.213 주민 근무표 A, assets 84·83·88) */,...[0, 1, 2, 3].flatMap((s) => [`village.mural.${s}`, `village.stepstones.${s}`]), ...['easel', 'busk_stage', 'guitar', 'lamp_broken', 'lamp_fixed', 'toolbox', 'bookcart', 'table_omok', 'table_cards'].map((p) => `village.${p}`), /* v1.10.93 assets 39 */ ...['bait', 'bait_premium', 'seed_flower_red', 'seed_flower_yellow', 'seed_flower_white', 'seed_flower_pink', 'seed_flower_purple', 'sapling', 'fertilizer', 'firework', 'balloon', 'bubbles', 'gift_wrap', 'bread', 'milk', 'bouquet', 'letter_paper', 'bulb', 'paint', 'guitar_string', 'nail_box', 'frame', 'badge', 'bugnet', 'fishing_rod', 'pet_puppy', 'pet_kitten', 'pet_bird', 'sack', 'basket' /* (456 assets 185) */].map((id) => `good.${id}`), // v1.10.92 잡화점 (assets 41)
    'ground.season', 'ground.moss', 'ground.fern', 'ground.shrub', 'ground.flowers', // ② 땅 다듬기 (assets/25)
    'nature.bush.0', /* G2 (assets 109): the round bush its own entry */ ...['road_mud_straight', 'road_mud_curve', 'road_mud_t', 'creek_straight', 'creek_corner', 'creek_end', 'creek_bridge', 'footbridge', 'stone_arch_bridge', 'rope_bridge', 'shell', 'starfish', 'crab', 'treasure_chest', 'shipwreck', 'rowboat', 'rowboat_light', 'tent_peaked', 'tent_round', 'tent_ridge', 'stall_stripes', 'stall_counter', 'stall_counter_blue', 'cliff_tall', 'cliff_tall_moss', 'cliff_wide', 'cliff_wide_moss', 'crag', 'lantern', 'mountain_rock', 'mountain_snow', 'mountain_tall', 'mountain_tall_snow', 'hill_green'].map((f) => `land.${f}`), /* 113 (assets 113): registered, placed in G4a/G4b */ ...[0, 1, 2].flatMap((k) => [`nature.log.${k}`, `nature.palm.${k}`, `ground.tallgrass.${k}`]), 'nature.vine.0', 'nature.vine.1' /* v1.10.310 덩굴 */, 'water.lily.0', 'water.lily.1', 'water.lotus.0', 'water.lotus.1', /* G4a (assets 112) */ ...['mushroom_brown_cap', 'mushroom_red_cone', 'mushroom_bolete', 'mushroom_blue', 'branch_fork', 'twigs', 'clover_four_leaf', 'mushroom_glow', 'mushroom_parasol', 'mushroom_lionsmane' /* (378 assets 136) */].map((f) => `gather.${f}`), /* G4b (assets 112) */ 'train.car', 'train.platform', 'taxi.car', 'bike.bat_car', 'shield.throw', 'taxi.stop', 'taxi.stop_sign' /* (392 assets 163) */, 'taxi.stop_mark', 'taxi.lane', 'dalmaru.dock_board' /* (399 assets 168) */, ...require('../public/plaza/island-pilot.js').IDS.map((f) => `pilot.${f}`), /* v1.10.275 그래픽 시범 (assets 106) */ 'fishing.rod', 'fishing.bobber', ...['anchovy', 'mackerel', 'goby', 'cutlassfish', 'pufferfish', 'octopus', 'stingray', 'giant_tuna', 'crucian_carp', 'carp', 'pale_chub', 'sweetfish', 'catfish', 'mandarin_fish', 'eel', 'smelt', 'mullet', 'flatfish', 'sea_bass', 'gizzard_shad', 'rockfish', 'yellowtail', 'red_seabream', 'horse_mackerel', 'filefish', 'cod', 'squid', 'blue_crab', 'seahorse', 'crayfish', 'medaka', 'bagrid_catfish', 'masu_salmon', 'sturgeon', 'dotdom', 'giant_squid', 'sunfish', 'giant_octopus', 'snakehead', 'salmon', 'king_catfish', 'taimen', 'golden_carp', 'minnow', 'bitterling', 'bluegill', 'barbel_steed', 'bass', 'rainbow_trout', 'aucha_perch', 'lenok', 'kumgang_minnow', 'striped_beakperch' /* (378) */].map((f) => `fish.${f}`), /* v1.10.259 +16 (assets 91·93) */ ...['hall', 'tank_big', 'tank_wall', 'insect_case', 'butterfly_dome', 'curator_desk', 'bench'].map((f) => `museum.${f}`), ...["leaf_puff","pollen_burst","dust_puff","net_swoosh_down","net_swoosh_side","net_swoosh_up"].map((f) => `fx.${f}`) /* v1.10.260 assets 103 */, ...['exclaim', 'question', 'heart', 'note', 'anger', 'sweat', 'tears', 'sparkle', 'zzz', 'idea', 'sigh', 'flower'].map((m) => `emote.mark_${m}`) /* v1.10.263 assets 101 */, ...['barami', 'duri', 'detective_oh', 'hansol', 'bawi', 'cheori', 'saerom', 'darae', 'mulgyeol', 'goeun', 'bandi', 'daon', 'handeul', 'isol', 'kkotnim', 'neuti', 'noeul_granny', 'useong', 'danbi', 'bomi', 'sea_grandpa', 'kongi', 'garak', 'garam', 'hangyeol', 'haram', 'bitna', 'maru'].map((p) => `npc_face.${p}`) /* v1.10.264 assets 102 */].sort()); // v1.10.90 +13 (assets 40); v1.10.231 +13 (assets 85), the museum's hall (assets 74)
  // v1.10.32: the base (9: face, two hairs, four clothes, shoes, overalls), every avatar item's part (hair 12, clothes 14, hats 12 with the cat ears, capes, tails,
  // shoes, necklaces 10 each) and the 30 face designs
  assert.equal(Object.keys(REGISTRY).filter((id) => id.startsWith('wear.')).length, 9 + 12 + 14 + 12 + 40 + 30 + 27 + 1 + 112 + 6 + 2 + 12); /* v1.10.263: + the 12 expression parts (assets 101) */ /* B 46 + 겨울 의상 6; X1 + 크리스마스 스웨터·귀마개; 2026-10-21 변신 옷 정리: the animal 50, character 44 and 포차코 4 parts gone */ // v1.10.36: + the 27 Halloween parts; v1.10.41 + the mayor's suit; v1.10.74 + 스킨 2배 112 + 캐릭터 44
  assert.equal(Object.keys(REGISTRY).filter((id) => id.startsWith('path.')).length, 11); // the pieces in use
  const pack = buildAssetManifest(path.join(__dirname, '..', 'public'), (ext) => ['.svg', '.png', '.glb'].includes(ext));
  assert.ok(!pack.required.includes('island.transformations'), '캐릭터 체형은 선택할 때 받는 묶음');
  const parsed = new Map();
  const check = async (id, url, what) => {
    const asset = pack.assets.find((a) => a.url === url);
    assert.ok(asset, `${id} ${what} 리소스 팩`);
    if (id.startsWith('character.transform.')) assert.equal(asset.group, 'island.transformations', `${id} ${what} 선택형 묶음`);
    if (!parsed.has(url)) {
      const gltf = await parse(fs.readFileSync(path.join(__dirname, '..', 'public', url)));
      let meshes = 0; gltf.scene.traverse((o) => { if (o.isMesh) meshes += 1; });
      parsed.set(url, meshes);
    }
    assert.ok(parsed.get(url) > 0, `${id} ${what} 메시`);
  };
  for (const [id, entry] of Object.entries(REGISTRY)) {
    for (const url of new Set([...Object.values(entry.clips || {}), ...Object.values(entry.preset?.clips || {})])) { // v1.10.30 the motions: one clip each, no mesh (1.10.328: an islander's own, assets 123)
      assert.ok(pack.assets.some((a) => a.url === url), `${id} ${url} 리소스 팩`);
      const gltf = await parse(fs.readFileSync(path.join(__dirname, '..', 'public', url)));
      assert.equal(gltf.animations.length, 1, url); parsed.set(url, 0);
    }
    const scale = entry.scale ?? 1;
    if (id.startsWith('sea.') && entry.haze) assert.ok(scale >= 2 && scale <= 4 && entry.haze > 0 && entry.haze < 1, `${id} 원경 크기·대기색`); // far landmarks at sea
    else if (id.startsWith('insect.')) assert.ok(scale >= 2 && scale < 5, `${id} 곤충 크기`); // (3회차 1: each 0.3 m long; 12-19: 0.6 m -- e2e insect-size measures it)
    else if (id.startsWith('character.walker.kongi_')) assert.ok(scale >= 0.35 && scale < 0.45, `${id} 콩이 크기`); // (v1.10.213: knee high -- 84 검토 0.34 → 0.45; 203 0.39 사용자)
    else if (id.startsWith('xmas.snack.')) assert.ok(scale >= 1.5 && scale <= 2, `${id} 손 간식 크기`); // (1.10.325, assets 124: held at 1.8)
    else if (id === 'gather.rock_pebble') assert.ok(scale >= 0.3 && scale <= 0.4, `${id} 작은 돌 크기`); // (318: the island's 0.78 m pebble rock made a hand's stone, about 0.27 m)
    else if (id === 'xmas.santa_sleigh') assert.ok(scale >= 1.5 && scale <= 2, `${id} 하늘 썰매 크기`); // (1.10.333 assets 127: seen 60~100 m off, drawn 1.8x)
    else if (id === 'byeolmaru.tiger' || id === 'byeolmaru.tiger_angae') assert.equal(scale, 2.4, `${id} 호랑이 크기`); // (1.10.376 사용자 2A: the island's giant tigers, 1.6x; 377 「지금의 1.5배로」 2.4x)
    else if (id === 'byeolmaru.tiger_rock') assert.equal(scale, 1.8, `${id} 우레 바위 크기`); // (446 결정 108 A: 2.4x 우레 on it; isle2-props ROCK_S)
    else assert.ok(scale > 0.5 && scale < 1.5, `${id} 크기 보정`);
    if (!entry.seasons) { // the same in every season
      assert.match(entry.url, /^\/assets\/island\/(seollal-v1|seasonal-v2\/common|additions-v1\/(houses|facilities|props)|gaps-v1\/(props|sea|structure)|characters|additions-v1\/common|finish-v1\/sea|halloween-v1|home-v2|signs-v1|identity-v1|winter-v1|townhall-v3|planting-v1|together-v1|halloween-decor-v1|townhall-v2|fishing-v1|museum-v1|train-v1|taxi-v1|transform-v1|shield-v1|life-v1|path-tiers-v1|ground-cover-v1|farmer-v1|store-v1|mall-v1|village-v1|dalmaru-v1|plaza-v1|furniture-v1|petshop-v1|mall-v2|bike-v1|home-v1|angular-v1|insects-v1|jail-v1|season-v1|story-v1|xmas-v1|projects-v1|yard-v1|stocks-v1|quarry-v1|xmas-v2|xmas-v3|xmas-v4|auction-v1|den-v1|den-v2|ore-v1|ore-v2|star-v1|quarry-v2|quarry-v3|decay-v1|house-bugs-v1|byeolmaru-v1|newisle-v1|seasonal-v2\/spring\/nature|nature109\/spring)\//, id); /* (1.10.375 N2a-1: assets 152 · 136) */ /* (G2: the flower path's tree, spring's) */ // v1.10.32 + snowcaps, the sea sights
      for (const season of P.SEASONS) assert.equal(P.entryOf(REGISTRY, id, [], season).url, entry.url);
      await check(id, entry.url, 'High');
      if (entry.low) await check(id, entry.low.url, 'Low');
      for (const level of entry.lod || []) await check(id, level.url, 'far'); // (1.10.342: a far file past its distance -- assets 141/143)
      for (const body of [entry.body, entry.bare].filter(Boolean)) { await check(id, body.url, 'body High'); await check(id, body.lowUrl, 'body Low'); } // v1.10.79 the bodies worn under 운동복·후드 and with no clothes
      continue;
    }
    assert.deepEqual(Object.keys(entry.seasons), P.SEASONS, `${id} 사계절`);
    for (const season of P.SEASONS) {
      const e = P.entryOf(REGISTRY, id, [], season);
      // v1.10.73 ground cover: a season is a different piece (petals, clover, leaves, snow), not a folder per season
      if (e.url.startsWith(`/assets/island/nature109/${season}/`)) { assert.equal(e.lowUrl, /^nature\.flower\.[1-4]$/.test(id) ? e.url.replace(/\.glb$/, '_low.glb') : null, `${id}: G2 no Low (316 assets 122: but the four flowers)`); await check(id, e.url, season); if (e.lowUrl) await check(id, e.lowUrl, `${season} Low`); continue; } /* (G2 assets 109, 사용자 「로우 모델 넣지 마」: the season's own file, one at every distance) */
      if (['yard-v2', 'land-v1', 'nature112', 'farm-v1' /* (318 assets 115) */, 'forest156' /* (367 N1b, assets 156) */, 'spring157' /* (375 N2a-1, assets 157) */].some((d) => e.url.startsWith(`/assets/island/${d}/${season}/`))) { assert.equal(e.lowUrl, entry.low ? (id === 'yard.fence_wood' ? e.url.replace(/fence_rail\.glb$/, 'fence_rail_far.glb') : e.url.replace(/\.glb$/, '_low.glb')) : null, `${id}: Low only where made`); /* (314 assets 120: the wooden fence's far file is fence_rail_far -- fence_rail_low is prop.fence's own) */ await check(id, e.url, season); if (e.lowUrl) await check(id, e.lowUrl, `${season} Low`); continue; } /* (111 assets yard-v2: the three filled; 113 land-v1: the far hills, the rope bridge, the wreck) */
      assert.match(e.url, id.startsWith('ground.') ? /^\/assets\/island\/ground-cover-v1\/(flat|low)\.[a-z]+\.[a-c]\.glb$/ : id.startsWith('tree.') ? new RegExp(`^/assets/island/life-v1/tree_(harvest|fruit_layer)_${season}\\.glb$`) : id.startsWith('plaza.') ? new RegExp(`^/assets/island/plaza-v1/plaza_garden_(long_bare|long|round)_${season}\\.glb$`) : id.startsWith('angular.') ? new RegExp(`^/assets/island/angular-v1/angular_[a-z_]+__${season}\\.glb$`) : new RegExp(`^/assets/island/(seasonal-v2|additions-v1|gaps-v1|pilot106)/${season}/`), `${id} ${season}`); /* (v1.10.275 pilot106: 그래픽 시범) */
      await check(id, e.url, season);
      if (entry.low) { assert.ok(id.startsWith('ground.') ? e.lowUrl === e.url.replace(/\.glb$/, '_low.glb') : e.lowUrl.includes(id.startsWith('tree.') || id.startsWith('plaza.') || id.startsWith('angular.') ?`_${season}_low.glb` : `/${season}/`), `${id} ${season} Low`); await check(id, e.lowUrl, `${season} Low`); }
    }
    assert.equal(P.entryOf(REGISTRY, id, [], null), null, `${id}: 계절 없이 쓰는 파일은 없음`);
  }
  const config = require('../tools/assets/island-models.json');
  assert.equal(parsed.size, config.files.length + config.files.filter((f) => f.low || f.lowSrc).length); // every file built (tools/assets/island-models.json) is used
  // the clips the game plays: the falling flakes loop, the whale and the splash once
  for (const [id, clip] of [['fx.petal', 'PetalFallLoop'], ['fx.leaf', 'LeafFallLoop'], ['fx.snow', 'SnowflakeFallLoop'], ['sea.whale', 'BreachOnce'], ['sea.splash', 'SplashOnce']]) {
    const gltf = await parse(fs.readFileSync(path.join(__dirname, '..', 'public', REGISTRY[id].url)));
    assert.deepEqual(gltf.animations.map((a) => a.name), [clip], id);
    assert.ok(gltf.animations[0].duration > 1, id);
  }
});

test('에셋 등록부 조회: 비활성·운영 차단·주소 없음은 쓰지 않고, 구체 id부터 고른다', () => {
  const registry = {
    'cottage': { url: '/assets/island/cottage.glb' },
    'cottage.3': { url: '/assets/island/cottage-3.glb' },
    'facility.shop': { url: '/assets/island/shop.glb', enabled: false },
    'facility.admin': { url: '' },
    'character.player': { url: '/assets/island/player.glb' },
  };
  assert.equal(P.pick(registry, ['cottage.3', 'cottage']).entry.url, '/assets/island/cottage-3.glb');
  assert.equal(P.pick(registry, ['cottage.5', 'cottage']).id, 'cottage');
  assert.equal(P.pick(registry, 'facility.shop'), null);
  assert.equal(P.pick(registry, 'facility.admin'), null);
  assert.equal(P.pick(registry, 'constructor'), null); // only own entries
  assert.equal(P.pick(registry, ['cottage.3', 'cottage'], ['cottage.3']).id, 'cottage');
  assert.equal(P.pick(registry, 'character.player', ['*']), null);
  assert.deepEqual(P.enabledIds(registry).sort(), ['character.player', 'cottage', 'cottage.3']);
});

test('같은 파일은 여러 대상이 동시에 요청해도 한 번만 받아 파싱하고, 실패는 한 번 기록한 뒤 null', async () => {
  const calls = []; const errors = [];
  const cache = P.createLoadCache(async (url) => { calls.push(url); if (url.includes('missing')) throw new Error('404'); return url.includes('empty') ? null : { url }; },
    (url, error) => errors.push([url, error.message]));
  const [a, b, c] = await Promise.all([cache.get('/a.glb'), cache.get('/a.glb'), cache.get('/a.glb')]);
  assert.equal(a, b); assert.equal(b, c); assert.deepEqual(a, { url: '/a.glb' });
  assert.equal(await cache.get('/missing.glb'), null);
  assert.equal(await cache.get('/missing.glb'), null);
  assert.equal(await cache.get('/empty.glb'), null);
  assert.deepEqual(calls, ['/a.glb', '/missing.glb', '/empty.glb']);
  assert.deepEqual(errors, [['/missing.glb', '404'], ['/empty.glb', 'empty asset']]);
  assert.deepEqual(cache.status(), { '/a.glb': 'loaded', '/missing.glb': 'failed: 404', '/empty.glb': 'failed: empty asset' });
  const freed = []; cache.clear((value) => freed.push(value.url));
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(freed, ['/a.glb']);
  await cache.get('/a.glb'); assert.equal(calls.length, 4, 'cleared: loads again');
});

test('걸음 상태: 속도로 Idle·Walk·Run을 고르고, 경계 근처에서 깜빡이지 않는다', () => {
  const W = 5.2;
  assert.equal(P.nextGait('idle', 0, W), 'idle');
  assert.equal(P.nextGait('idle', 0.3, W), 'idle');
  assert.equal(P.nextGait('idle', 0.5, W), 'walk');
  assert.equal(P.nextGait('walk', 0.3, W), 'walk'); // between walkOff and walkOn: stays
  assert.equal(P.nextGait('walk', 0.2, W), 'idle');
  assert.equal(P.nextGait('walk', W * 1.25, W), 'walk');
  assert.equal(P.nextGait('walk', W * 1.35, W), 'run');
  assert.equal(P.nextGait('run', W * 1.2, W), 'run'); // between runOff and runOn: stays
  assert.equal(P.nextGait('run', W * 1.1, W), 'walk');
  assert.equal(P.nextGait('run', 0.1, W), 'idle');
  assert.equal(P.nextGait('idle', W * 1.5, W), 'run');
  assert.equal(P.nextGait('wave', 0, W), 'idle');
});

test('LOD 품질 단계: 등록 거리의 1.5배(v1.10.290), 낮을수록 더 가까이, 그림자 그리는 것은 35 m 안에서 안 바뀜', () => {
  assert.equal(P.lodDistance(40, 2), 60);
  assert.equal(P.lodDistance(40, 1), 45);
  assert.equal(P.lodDistance(40, 0), 30);
  assert.equal(P.lodDistance(40, 7), 60);
  assert.equal(P.lodDistance(22, 0), 16.5); assert.equal(P.lodDistance(22, 0, true), 35); assert.equal(P.lodDistance(22, 2, true), 35); assert.equal(P.lodDistance(40, 2, true), 60); /* (the shadow's reach 30 + 5) */
  assert.equal(P.lodDistance(0, 2, true), 0); /* (an LOD's own first level) */
});

// v1.10.290 High/Low 바뀜 부드럽게: 0.4 s from one to the other, turned back midway from where it is; the 4x4 Bayer values
test('LOD 섞어 바뀜: 0.4초 동안 몫이 0 → 1, 중간에 되돌아가면 그 자리에서, 점무늬 16칸 고르게', () => {
  assert.equal(P.FADE_MS, 400);
  let s = 0; let frames = 0; while (s < 1) { s = P.fadeStep(s, true, 16); frames += 1; } assert.equal(frames, 25);
  assert.equal(P.fadeStep(0, false, 100), 0); assert.equal(P.fadeStep(1, true, 100), 1); assert.equal(P.fadeStep(0.5, true, 1000), 1);
  let t = P.fadeStep(0, true, 200); assert.equal(t, 0.5); t = P.fadeStep(t, false, 100); assert.equal(t, 0.25); /* (back from where it is) */
  const v = []; for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) v.push(P.bayer(x, y)); assert.equal(new Set(v).size, 16);
  assert.ok(v.every((b) => b > 0 && b < 1)); assert.equal(P.bayer(5, 6), P.bayer(1, 2)); /* (a 4x4 tile repeated) */
  for (const share of [0.25, 0.5, 0.75]) assert.equal(v.filter((b) => b < share).length, share * 16); /* (the share is the pixels' share) */
});

test('자동 화질: 느림 9초 뒤 내림, 60초 빠르면 올림, 내린 뒤 2분 막음, 5분에 두 번 바뀌면 10분 머묾', () => {
  const g = P.qualityGovernor(2); let t = 0; const slow = { slow: true }; const fast = { fast: true }; const mid = {};
  const run = (kind, secs) => { const out = []; for (let s = 0; s < secs; s += 3) { t += 3; const to = g.step(t, kind); if (to !== null) out.push([t, to]); } return out; };
  assert.deepEqual(run(slow, 6), []); assert.equal(g.tier, 2); /* (two slow samples: not yet) */
  g.step((t += 3), mid); assert.deepEqual(run(slow, 6), []); /* (a middling sample starts the count again) */
  assert.deepEqual(run(slow, 3), [[t, 1]]); const downAt = t; /* (the third in a row, ~9 s) */
  const ups = run(fast, 150); assert.equal(ups.length, 1); assert.ok(ups[0][0] - downAt >= 120); /* (60 s fast, but not within 2 min) */
  assert.equal(g.tier, 2); assert.ok(g.holdUntil > t); /* (two steps within 5 minutes: held) */
  assert.equal(run(slow, 9).length, 1); assert.equal(g.tier, 1); /* (Codex 281~290 #4: held, but 9 s slow still steps down) */
  const holdEnd = g.holdUntil; assert.ok(holdEnd > t + 590); assert.deepEqual(run(fast, holdEnd - t - 3), []); assert.equal(g.tier, 1); /* (10 minutes held: no step up) */
  const back = run(fast, 66); assert.equal(back.length, 1); assert.ok(back[0][0] - holdEnd >= 54); assert.equal(g.tier, 2); /* (after the hold, 60 s fast again) */
  const h = P.qualityGovernor(0); assert.deepEqual([h.step(3, slow), h.step(6, slow), h.step(9, slow)], [null, null, null]); /* (already lowest) */
  const u = P.qualityGovernor(1); let ut = 0; let to = null; while (to === null && ut < 100) { ut += 3; to = u.step(ut, fast); } assert.equal(to, 2); assert.equal(ut, 60); /* (never stepped down here: up after 60 s fast) */
  // (1.10.352 사용자 187A) heavy again within 10 s of a step up: down at once (no three slow runs), that tier not tried for 30 min
  assert.equal(u.step(ut + 6, slow), 1, '올린 뒤 10초 안에 무거우면 바로 내림');
  let vt = ut + 6; let again = null; while (again === null && vt < ut + 6 + 1700) { vt += 3; again = u.step(vt, fast); } assert.equal(again, null, '30분 동안 다시 안 올림');
  vt = ut + 6 + 1803; let later = null; for (let k = 0; k < 30 && later === null; k += 1) { vt += 3; later = u.step(vt, fast); } assert.equal(later, 2, '30분 뒤에는 다시 올려 봄');
});

test('실제 GLB: 정적 모델과 리깅 모델을 읽고, 복제본은 지오메트리를 공유하되 뼈대는 각자 갖는다', async () => {
  const { clone } = await import('three/addons/utils/SkeletonUtils.js');
  const box = await parse(staticGlb());
  assert.equal(box.scene.getObjectByName('Box').isMesh, true);
  const rig = await parse(riggedGlb());
  assert.deepEqual(rig.animations.map((a) => a.name), ['Idle', 'Walk', 'Run']);
  const skinned = (root) => { let found = null; root.traverse((o) => { if (o.isSkinnedMesh) found = o; }); return found; };
  const a = skinned(clone(rig.scene)); const b = skinned(clone(rig.scene));
  assert.equal(a.geometry, b.geometry);
  assert.notEqual(a.skeleton.bones[0], b.skeleton.bones[0]);
  assert.equal(a.skeleton.bones[0].name, 'Hip');
  await assert.rejects(parse(Buffer.from('not a model at all')));
});

test('AnimationMixer 계층: 속도에 따라 Idle→Walk→Run으로 교차 전환하고, 없는 클립은 가까운 것으로 대신한다', async () => {
  const THREE = await three();
  const rig = await parse(riggedGlb());
  const anim = P.createAnimator(THREE, rig.scene, rig.animations, { idle: 'Idle', walk: 'Walk', run: 'Run' }, { walkSpeed: 5.2, fade: 0.2 });
  assert.equal(anim.state, 'idle'); assert.equal(anim.clip, 'Idle');
  anim.update(0.016, 5.2);
  assert.equal(anim.state, 'walk'); assert.equal(anim.clip, 'Walk');
  anim.update(0.05, 5.2);
  anim.update(0.016, 9);
  assert.equal(anim.state, 'run'); assert.equal(anim.clip, 'Run');
  anim.update(0.016, 0);
  assert.equal(anim.state, 'idle'); assert.equal(anim.clip, 'Idle');
  assert.equal(anim.play('wave'), false);
  anim.dispose();

  const walkOnly = await parse(riggedGlb(['Idle', 'Walk']));
  const anim2 = P.createAnimator(THREE, walkOnly.scene, walkOnly.animations, { idle: 'Idle', walk: 'Walk', run: 'Run' }, { walkSpeed: 5.2 });
  anim2.update(0.016, 9);
  assert.equal(anim2.state, 'run'); assert.equal(anim2.clip, 'Walk'); // no Run clip: the walk, faster
  const noClips = P.createAnimator(THREE, (await parse(staticGlb())).scene, [], { idle: 'Idle' }, { walkSpeed: 5.2 });
  noClips.update(0.016, 5); assert.equal(noClips.clip, null); // a model without clips just stands
});

// 1.10.328 주민 성격별 동작 (assets 123): an 어르신's walk and run are one Walk action -- the speed entry by the state asked, not by
// which action plays (walking at 4.2 m/s was read as running at 6.2: its steps slowed to 0.68x)
test('같은 Walk를 걷기·달리기가 함께 쓸 때: 걷기는 걷기 속도, 달리기는 달리기 속도와 재생률', async () => {
  const THREE = await three(); const root = new THREE.Object3D();
  const clip = (name) => new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('.position[x]', [0, 1], [0, 1])]);
  const anim = P.createAnimator(THREE, root, [clip('Idle_Elder'), clip('Walk_Elder')], { idle: 'Idle_Elder', walk: 'Walk_Elder', run: 'Walk_Elder' }, { walkSpeed: 5.2, speeds: { slow: 1, walk: 4.2, run: 6.2 }, rates: { slow: 1, walk: 1, run: 6.2 / 4.2 } });
  anim.update(0.016, 4.2); assert.equal(anim.state, 'walk'); assert.ok(Math.abs(anim.rate - 1) < 1e-9, `walk ${anim.rate}`);
  anim.update(0.016, 9); assert.equal(anim.state, 'run'); assert.equal(anim.clip, 'Walk_Elder'); assert.ok(Math.abs(anim.rate - (6.2 / 4.2) * (9 / 6.2)) < 1e-9, `run ${anim.rate}`);
  anim.dispose();
});

test('동작 줄이기: 실제 mixer의 Idle만 정지하고 걷기·반응·교차 전환은 유지', async () => {
  const THREE = await three(), root = new THREE.Object3D();
  const clip = (name, lo) => new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('.position[x]', [0, 1], [lo, lo + 1])]);
  const anim = P.createAnimator(THREE, root, [clip('Idle', 0), clip('Walk', 2), clip('Wave', 4)], { idle: 'Idle', walk: 'Walk', wave: 'Wave' }, { walkSpeed: 5.2, fade: 0.1 });
  const reduced = { reduceIdle: true };
  anim.update(0.2, 0, reduced); const idle = root.position.x; anim.update(0.3, 0, reduced);
  assert.equal(root.position.x, idle);
  anim.update(0.3, 5.2, reduced); assert.equal(anim.state, 'walk'); assert.ok(root.position.x > 2);
  anim.update(0.3, 0, reduced); const stopped = root.position.x; anim.update(0.3, 0, reduced);
  assert.equal(anim.state, 'idle'); assert.equal(root.position.x, stopped); assert.equal(anim.weights().walk, 0, '걷기 fade 완료');
  anim.play('wave'); anim.update(0.3, 0, reduced); assert.equal(anim.state, 'wave'); assert.ok(root.position.x > 4);
  anim.update(1, 0, reduced); anim.update(0.3, 0, reduced);
  anim.update(0.3, 0); assert.ok(root.position.x > stopped, '설정 해제하면 Idle 재생 복구'); anim.dispose();
});

test('채집 클립: 서버 시간에 맞춰 재생·마지막 자세 유지·완료 즉시 걷기', async () => {
  const THREE=await three();const root=new THREE.Object3D();const clip=new THREE.AnimationClip('GatherWeed',2.4,[new THREE.NumberKeyframeTrack('.position[x]',[0,2.4],[0,1])]);
  const idle=new THREE.AnimationClip('Idle',1,[]),walk=new THREE.AnimationClip('Walk',1,[]);
  const anim=P.createAnimator(THREE,root,[clip,idle,walk],{gather:'GatherWeed',idle:'Idle',walk:'Walk'});
  anim.play('gather',{ms:900,hold:true});for(let i=0;i<90;i++)anim.update(.01,0);
  assert.equal(anim.clip,'GatherWeed');anim.update(.5,0);assert.equal(anim.clip,'GatherWeed');
  assert.ok(root.position.x>.99);anim.finishOnce();anim.update(.016,2);assert.equal(anim.clip,'Walk');
  anim.play('gather',{ms:900,hold:true});anim.update(.2,0);anim.seekOnce(.9);assert.ok(root.position.x>.99,'프레임 지연에도 서버 경과시점의 최종 자세');anim.finishOnce();anim.update(.016,0);assert.equal(anim.clip,'Idle');anim.dispose();
});

test('교차 전환 중에는 이전 클립과 새 클립이 함께 섞이고, 끝나면 새 클립만 남는다', async () => {
  const THREE = await three();
  const rig = await parse(riggedGlb());
  const anim = P.createAnimator(THREE, rig.scene, rig.animations, { idle: 'Idle', walk: 'Walk' }, { walkSpeed: 5.2, fade: 0.4 });
  anim.update(0.016, 0);
  assert.deepEqual(anim.weights(), { idle: 1, walk: 0 });
  anim.update(0.016, 5.2); // the fade Idle -> Walk starts
  anim.update(0.15, 5.2);
  const mid = anim.weights();
  assert.ok(mid.idle > 0.05 && mid.idle < 0.95 && mid.walk > 0.05 && mid.walk < 0.95, JSON.stringify(mid));
  anim.update(0.5, 5.2);
  assert.deepEqual(anim.weights(), { idle: 0, walk: 1 });
  anim.dispose();
});

test('지연 로더: 등록이 없으면 로더를 받지 않고, 있으면 한 번만 받아 그동안의 요청을 이어 실행하며, 로더가 실패해도 예외 없이 코드 생성형 유지', async () => {
  let imported = 0;
  const none = P.createLazyAssets({ registry: {}, importLoader: () => { imported += 1; return {}; } });
  none.attach('facility.shop', {}, {}); none.dress('character.player', {}); none.setQuality(1);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(imported, 0); assert.deepEqual(none.debug(), { registered: [], loader: 'none', day: null });

  const offAll = P.createLazyAssets({ registry: { 'facility.shop': { url: '/x.glb' } }, off: ['*'], importLoader: () => { imported += 1; return {}; } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(imported, 0); assert.equal(offAll.debug().loader, 'none');

  const seen = [];
  const lazy = P.createLazyAssets({ registry: { 'facility.shop': { url: '/x.glb' } }, importLoader: async () => { imported += 1; return { createIslandAssets: (o) => {
    seen.push(['create', Object.keys(o.registry)]);
    return { attach: (...a) => seen.push(['attach', a[0]]), dress: (...a) => seen.push(['dress', a[0]]), setQuality: (t) => seen.push(['quality', t]), detach: (h) => seen.push(['detach', h.n]), release() {}, dispose() {}, debug: () => ({ shown: {} }) };
  } }; } });
  lazy.attach('facility.shop', {}, {}); lazy.dress('character.player', {});
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  lazy.setQuality(1); lazy.detach({ n: 7 }); /* (Codex 251-260 #4: detach through the wrapper) */
  assert.equal(imported, 1);
  assert.deepEqual(seen, [['create', ['facility.shop']], ['attach', 'facility.shop'], ['dress', 'character.player'], ['quality', 1], ['detach', 7]]);
  assert.equal(lazy.debug().loader, 'ready');

  const errors = [];
  const broken = P.createLazyAssets({ registry: { 'facility.shop': { url: '/x.glb' } }, importLoader: async () => { throw new Error('decoder failed'); }, onError: (what, error) => errors.push([what, error.message]) });
  broken.attach('facility.shop', {}, {});
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  broken.attach('facility.shop', {}, {}); broken.release({}); broken.dispose();
  assert.deepEqual(errors, [['loader', 'decoder failed']]);
  assert.equal(broken.debug().loader, 'failed');
});

// v1.10.17 nature/props and seasons
test('계절 파일: 그 계절 파일 → 기본 url → 없으면 코드 생성형, 꺼진 등록은 계절과 무관하게 코드 생성형', () => {
  const registry = {
    'nature.tree.round': { seasons: { spring: '/a/spring.glb', winter: '/a/winter.glb' } },
    'nature.tree': { url: '/a/any.glb', seasons: { autumn: '/a/autumn.glb' } },
    'nature.bush': { seasons: { summer: '/a/bush.glb' }, enabled: false },
  };
  assert.equal(P.pick(registry, ['nature.tree.round', 'nature.tree'], [], 'spring').entry.url, '/a/spring.glb');
  assert.equal(P.pick(registry, ['nature.tree.round', 'nature.tree'], [], 'winter').entry.url, '/a/winter.glb');
  const summer = P.pick(registry, ['nature.tree.round', 'nature.tree'], [], 'summer'); // round has no summer file: the general id
  assert.deepEqual([summer.id, summer.entry.url], ['nature.tree', '/a/any.glb']);
  assert.equal(P.pick(registry, 'nature.tree', [], 'autumn').entry.url, '/a/autumn.glb');
  assert.equal(P.pick(registry, 'nature.tree.round', [], 'summer'), null);
  assert.equal(P.pick(registry, 'nature.tree.round', [], null), null); // no season, no url
  assert.equal(P.pick(registry, 'nature.bush', [], 'summer'), null);
  assert.equal(registry['nature.tree'].url, '/a/any.glb', '등록부 원본은 그대로');
  assert.deepEqual(P.enabledIds(registry).sort(), ['nature.tree', 'nature.tree.round']);
  assert.deepEqual(P.SEASONS, ['spring', 'summer', 'autumn', 'winter']);
});

test('지연 로더: 자연물 묶음 요청(wants·batch)과 매 프레임 update·계절 변경을 로더에 넘기고, 등록이 없으면 아무것도 하지 않는다', async () => {
  const none = P.createLazyAssets({ registry: {}, importLoader: () => { throw new Error('not expected'); } });
  assert.equal(none.wants(['nature.tree.round', 'nature.tree']), false);
  none.batch('nature.tree', []); none.update(1, 2); none.setDay(3);
  assert.equal(none.debug().day, 3);

  const seen = [];
  const lazy = P.createLazyAssets({ registry: { 'nature.tree': { seasons: { winter: '/w.glb' } } }, options: { day: 1 }, importLoader: async () => ({ createIslandAssets: (o) => {
    seen.push(['create', o.day]);
    return { batch: (ids, cells) => seen.push(['batch', ids, cells.length]), update: (x, z) => seen.push(['update', x, z]), setDay: (d) => seen.push(['day', d]), attach() {}, dress() {}, setQuality() {}, release() {}, dispose() {}, debug: () => ({}) };
  } }) });
  assert.equal(lazy.wants('nature.tree'), true); // a winter file: worth keeping apart even in spring
  assert.equal(lazy.wants('nature.bush'), false);
  lazy.batch('nature.tree', [{}, {}]); lazy.update(5, 6); // update before the loader is in: nothing to move yet
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  lazy.update(7, 8); lazy.setDay(3);
  assert.deepEqual(seen, [['create', 1], ['batch', 'nature.tree', 2], ['update', 7, 8], ['day', 3]]);
});

// v1.10.28 섬 전체 High/Low LOD: a target's far copies use the entry's `low` file of the same season (never the
// procedural look), and the High/Low switch has a band so standing at the edge does not flicker
test('High/Low LOD: low 파일은 계절별로 해석되고, 전환에는 히스테리시스가 있다', () => {
  const P = require('../public/plaza/asset-pipeline.js');
  const reg = { t: { seasons: { spring: '/a/s.glb', winter: '/a/w.glb' }, low: { seasons: { spring: '/a/s_low.glb' }, url: '/a/any_low.glb' } }, r: { url: '/a/rock.glb' } };
  assert.equal(P.entryOf(reg, 't', [], 'spring').lowUrl, '/a/s_low.glb');
  assert.equal(P.entryOf(reg, 't', [], 'winter').lowUrl, '/a/any_low.glb');
  assert.equal(P.entryOf(reg, 'r', [], 'spring').lowUrl, null); // no low file: the full model at every distance
  assert.equal(P.HIGH_BAND, 1.1);
  assert.equal(P.highState(false, 34.9, 35), true);
  assert.equal(P.highState(false, 35.5, 35), false);
  assert.equal(P.highState(true, 37, 35), true); // inside the band: stays High
  assert.equal(P.highState(true, 38.6, 35), false);
  // walking back and forth across the edge: one switch each way, not one per step
  let high = false; let switches = 0;
  for (const d of [36, 35.2, 34.8, 35.3, 36, 37.5, 38, 38.4, 38.6, 38.2, 37]) { const next = P.highState(high, d, 35); if (next !== high) switches += 1; high = next; }
  assert.equal(switches, 2);
  // v1.10.29: flowers too are drawn at every distance (their colours are what makes the island look colourful from
  // afar); their Low is the pipeline's own simplification of the same model, lighter than the artist's
  const { REGISTRY: R } = require('../public/plaza/island-assets.js');
  const config = require('../tools/assets/island-models.json');
  for (const c of [0, 1, 2, 3, 4]) {
    assert.equal(R[`nature.flower.${c}`].far, undefined, `flower ${c}`);
    for (const f of config.files.filter((x) => x.out.includes(`/flower_${c}_`))) { assert.ok(f.low > 0 && f.low < 0.2, f.out); assert.equal(f.lowSrc, undefined, f.out); }
  }
});

test('운영 등록부: 남은 관목은 사계절 Low 파일이 있고 High보다 가볍다, G2 나무·덤불·바위는 Low 없이 하나', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const P = require('../public/plaza/asset-pipeline.js');
  const { REGISTRY } = require('../public/plaza/island-assets.js');
  for (const id of ['nature.tree.round', 'nature.tree.tiered', 'nature.tree.blossom', 'nature.tree.tall', 'nature.bush.0', 'nature.bush.1', 'angular.bush', 'tree.harvest']) for (const season of P.SEASONS) { const e = P.entryOf(REGISTRY, id, [], season); assert.ok(e.url.startsWith(`/assets/island/nature109/${season}/`) && e.lowUrl === null, `${id} ${season}`); } // (G2 사용자 「로우 모델 넣지 마」)
  for (const id of ['nature.bush.0', 'nature.bush.1', 'angular.bush']) assert.deepEqual([REGISTRY[id].hideFar, REGISTRY[id].shadows], [60, false], id); /* (G2 덤불: faded out past 60 m, no shadows) */
  for (const id of ['nature.tree.round', 'nature.rock.0', 'ground.fern']) assert.equal(REGISTRY[id].hideFar, undefined, id); /* (trees and rocks stay) */
  for (const id of ['nature.bush']) {
    for (const season of P.SEASONS) {
      const e = P.entryOf(REGISTRY, id, [], season);
      assert.ok(e.lowUrl && e.lowUrl.endsWith('_low.glb') && e.lowUrl.includes(`/${season}/`), `${id} ${season}`);
      assert.ok(fs.statSync(path.join(__dirname, '..', 'public', e.lowUrl)).size < fs.statSync(path.join(__dirname, '..', 'public', e.url)).size);
    }
  }
  for (const id of ['nature.rock.0', 'nature.tree.stump']) assert.equal(P.entryOf(REGISTRY, id, [], 'spring').lowUrl, null);
});

// v1.10.32 캐릭터 조합 맞춤 (asset-pipeline fitWardrobe / applyFit): worked out from the parts' own shapes in the rig's
// rest space -- a hat's brim line hides the hair faces under its crown, a pendant comes out over the clothes' chest,
// a cape hangs behind the clothes' back band by band (never coming back in lower down), a tail caught in the cape's
// cloth comes out behind it, and a part's own piece gives way to a worn slot
test('조합 맞춤: 모자 덮기·펜던트·망토 드리우기·꼬리·내장 조각 숨김, 겹치지 않으면 손대지 않는다', () => {
  const P = require('../public/plaza/asset-pipeline.js');
  const tri = (...pts) => pts.flat();
  const hair = { id: 'hair', fit: { slot: 'hair' }, pos: tri([0, 1.7, 0], [0.3, 2.05, 0], [-0.3, 2.05, 0], [0.4, 2.1, 0], [0, 2.12, 0.1], [-0.4, 2.1, 0]) };
  const hat = { id: 'hat', fit: { slot: 'hat', cover: 2.0 }, pos: Array.from({ length: 24 }, (_, k) => [[Math.sin((k * Math.PI) / 12) * 0.35, 2.1, Math.cos((k * Math.PI) / 12) * 0.35], [Math.sin((k * Math.PI) / 12) * 0.05, 2.1, Math.cos((k * Math.PI) / 12) * 0.05]]).flat(2) }; /* (294: a brim round the head and its crown over it -- the cut follows the hat over the hair at each angle) */
  const robe = { id: 'robe', fit: { slot: 'outfit' }, pos: tri([0, 0.95, -0.27], [0, 0.6, 0.36], [0, 0.95, 0.24]) };
  const pendant = { id: 'neck', fit: { slot: 'necklace' }, pos: tri([0, 1.07, -0.19], [0, 0.99, -0.255], [0, 0.97, -0.235]) };
  const cape = { id: 'cape', fit: { slot: 'cape' }, pos: tri([0, 1.07, 0.28], [0, 0.95, 0.28], [0, 0.6, 0.28], [0, 0.45, 0.28]) };
  const tail = { id: 'tail', fit: { slot: 'tail' }, pos: tri([0, 0.6, 0.2], [0, 0.6, 0.38], [0, 0.6, 0.6]) };
  const royal = { id: 'royal', fit: { slot: 'outfit', hideWith: { cape: ['cape_main'] } }, pos: [0, 1, 0] };
  const fit = P.fitWardrobe([hair, hat, robe, pendant, cape, tail, royal]);
  assert.deepEqual(fit.hair.ops.map((o) => [o.kind, o.above]), [['cover', 2.0]]); /* (294: and its ring round the head) */
  assert.deepEqual(P.applyFit(hair.pos, [0, 1, 2, 3, 4, 5], fit.hair.ops).index, [0, 1, 2]); // the face above the brim line goes
  const neck = P.applyFit(pendant.pos, null, fit.neck.ops).pos;
  assert.ok(neck[5] < -0.27 - 0.01 && Math.abs(neck[2] - -0.19) < 1e-6, '펜던트만 앞으로(끈은 그대로)');
  const draped = P.applyFit(cape.pos, null, fit.cape.ops).pos;
  assert.ok(draped[8] > 0.36, '치마 높이에서 망토가 뒤로'); assert.ok(draped[11] >= draped[8] - 1e-6, '아래로 갈수록 다시 들어오지 않음'); assert.ok(Math.abs(draped[2] - 0.28) < 1e-6, '어깨는 그대로');
  const tailed = P.applyFit(tail.pos, null, fit.tail.ops).pos;
  assert.ok(Math.abs(tailed[2] - 0.2) < 1e-6 && tailed[5] > draped[8] && Math.abs(tailed[8] - 0.6) < 1e-6, '망토 천 안의 꼬리 점만 그 뒤로(몸 쪽·바깥은 그대로)');
  assert.deepEqual(fit.royal.hide, ['cape_main']);
  // nothing meets: nothing changes
  const plain = P.fitWardrobe([{ id: 'h', fit: { slot: 'hair' }, pos: hair.pos }, { id: 'o', fit: { slot: 'outfit' }, pos: [0, 1, 0] }]);
  assert.deepEqual([plain.h.ops, plain.o.ops, plain.o.hide], [[], [], []]);
});

// v1.10.40 모자 쓰는 깊이: a hat with `sink`/`widen` comes down onto the head and wider round its axis, the hair's cover
// line coming down with it; and every made hat's rim ends up at or below the forehead line, its crown round the head
test('모자 쓰는 깊이: 내려 쓰고 넓혀 머리를 감싸며, 머리카락 덮기 선도 같이 내려간다', () => {
  const P = require('../public/plaza/asset-pipeline.js');
  const { REGISTRY } = require('../public/plaza/island-assets.js');
  const hair = { id: 'hair', fit: { slot: 'hair' }, pos: [0, 1.7, 0, 0.3, 2.05, 0, -0.3, 2.05, 0] };
  const hat = { id: 'hat', fit: { slot: 'hat', cover: 2.04, sink: 0.12, widen: 1.15 }, pos: [0.3, 2.07, 0, 0, 2.3, 0.3] };
  const fit = P.fitWardrobe([hair, hat]);
  assert.deepEqual(fit.hair.ops.map((o) => [o.kind, o.above]), [['cover', 2.04 - 0.12]]);
  const seated = P.applyFit(hat.pos, null, fit.hat.ops).pos;
  for (const [i, v] of [[0, 0.345], [1, 1.95], [4, 2.18], [5, 0.345]]) assert.ok(Math.abs(seated[i] - v) < 1e-6, `${i}: ${seated[i]}`);
  for (const id of ['wear.hat_straw', 'wear.hat_fedora', 'wear.hat_wizard', 'wear.hat_hw_witch', 'wear.hat_crown']) {
    const f = REGISTRY[id].fit; assert.ok(f.sink >= 0.1 && f.widen >= 1 && f.widen <= 1.2, id);
  }
  for (const id of ['wear.hat_beanie', 'wear.hat_cap', 'wear.hat_halo']) assert.equal(REGISTRY[id].fit.sink, undefined, `${id}: 그대로`);
});

// v1.10.294 (문제 기록 「건」: vampire_sweep x coral_tiara -- a skin band under the tiara, a gap in the back hair): the hair under a hat
// is cut round the head at the hat's own lowest point at each angle (never below its brim line), and not at all where no hat is
test('모자 아래 머리: 각도마다 모자 아래 끝까지만 자름, 모자 없는 자리는 안 자름, 건의 조합 띠 0.5 cm 이하', async () => {
  const P = require('../public/plaza/asset-pipeline.js');
  // a tiara at the front only (z < 0), its lowest point 2.05; the brim line 1.95: the front's cut at 2.05, the back's none
  const hat = { id: 'hat', fit: { slot: 'hat', cover: 1.95 }, pos: [0, 2.05, -0.12, 0.05, 2.15, -0.11, -0.05, 2.12, -0.11] };
  const tri = (x, y, z) => [x - 0.01, y, z, x + 0.01, y, z, x, y + 0.001, z + 0.001];
  const hair = { id: 'hair', fit: { slot: 'hair' }, pos: [...tri(0, 2.0, -0.11), ...tri(0, 2.1, -0.11), ...tri(0, 2.1, 0.11), ...tri(0, 2.0, 0.11)] };
  const op = P.fitWardrobe([hair, hat]).hair.ops[0]; assert.equal(op.kind, 'cover');
  assert.deepEqual(P.applyFit(hair.pos, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], [op]).index, [0, 1, 2, 6, 7, 8, 9, 10, 11], '앞 위(2.1)만 잘림, 뒤는 그대로');
  // the reported combo, from its files: the cut line at least the tiara's own edge round the head, nothing cut where it is not
  const fs = require('node:fs'); const path = require('node:path'); const THREE = await three();
  const rest = async (id) => { const g = await parse(fs.readFileSync(path.join(__dirname, '..', 'public', REGISTRY[id].url))); g.scene.updateMatrixWorld(true); const out = [];
    g.scene.traverse((o) => { if (!o.isSkinnedMesh) return; const M = new THREE.Matrix4().multiplyMatrices(o.skeleton.bones[0].matrixWorld, o.skeleton.boneInverses[0]).multiply(o.bindMatrix); const a = o.geometry.attributes.position; const v = new THREE.Vector3(); for (let i = 0; i < a.count; i += 1) { v.fromBufferAttribute(a, i).applyMatrix4(M); out.push(v.x, v.y, v.z); } }); return out; };
  const [tiara, sweep] = [await rest('wear.x2_hat_coral_tiara'), await rest('wear.hair_hw_vampire_sweep')];
  const real = P.fitWardrobe([{ id: 'hat', fit: REGISTRY['wear.x2_hat_coral_tiara'].fit, pos: tiara }, { id: 'hair', fit: { slot: 'hair' }, pos: sweep }]).hair.ops[0];
  const ring = real.ring; assert.equal(ring.length, 24); assert.ok(ring.some((y) => y === null), '티아라가 없는 자리(뒤)'); assert.ok(ring.filter((y) => y !== null).every((y) => y >= real.above), '챙 선보다 아래는 안 자름');
  const low = new Array(24).fill(Infinity); const sec = (x, z) => ((Math.round(((Math.atan2(x - real.cx, z - real.cz) + Math.PI) / (2 * Math.PI)) * 24) % 24) + 24) % 24;
  const sink = REGISTRY['wear.x2_hat_coral_tiara'].fit.sink || 0; assert.ok(sink > 0, '(294: seated lower -- its brim floated over the hair)');
  for (let i = 0; i < tiara.length; i += 3) { const s = sec(tiara[i], tiara[i + 2]); low[s] = Math.min(low[s], tiara[i + 1] - sink); }
  for (let s = 0; s < 24; s += 1) if (ring[s] !== null) assert.ok(ring[s] >= real.above && ring[s] >= low[s] - 0.006, `${s}: ${ring[s]} ${low[s]}`); /* (never below the brim line nor the tiara's own lowest there -- its part over the hair) */});

// v1.10.32 겨울 지붕 눈 (asset-pipeline roofShape / drapeSnow): a roof read from its faces -- flat, gable (which way its
// ridge runs) or round -- and a snowcap laid over it, every point on the roof (never inside it), within its extent
test('지붕 눈: 지붕 모양 판별과 눈 덮개를 지붕 위에 맞춰 덮기', () => {
  const P = require('../public/plaza/asset-pipeline.js');
  const quads = (...qs) => Float32Array.from(qs.flatMap(([a, b, c, d]) => [...a, ...b, ...c, ...a, ...c, ...d]));
  const gableZ = quads([[-2, 2, -1.5], [0, 3, -1.5], [0, 3, 1.5], [-2, 2, 1.5]], [[0, 3, -1.5], [2, 2, -1.5], [2, 2, 1.5], [0, 3, 1.5]]);
  const gableX = quads([[-2, 2, -1.5], [2, 2, -1.5], [2, 3, 0], [-2, 3, 0]], [[-2, 3, 0], [2, 3, 0], [2, 2, 1.5], [-2, 2, 1.5]]);
  const pyramid = Float32Array.from([[[-2, 2, -2], [2, 2, -2]], [[2, 2, -2], [2, 2, 2]], [[2, 2, 2], [-2, 2, 2]], [[-2, 2, 2], [-2, 2, -2]]].flatMap(([a, b]) => [...a, ...b, 0, 4, 0]));
  const flat = quads([[-1, 2.5, -1], [1, 2.5, -1], [1, 2.5, 1], [-1, 2.5, 1]]);
  assert.deepEqual([gableZ, gableX, pyramid, flat].map((t) => { const r = P.roofShape(t); return [r.kind, r.ridge]; }), [['gable', 'z'], ['gable', 'x'], ['round', null], ['flat', null]]);
  const roof = P.roofShape(gableX);
  const cap = [-1, 0.1, -1, 1, 0.1, -1, 1, 0.1, 1, -1, 0.1, 1, -1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1];
  const d = P.drapeSnow(cap, [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6], roof);
  assert.ok(d.index.length / 3 === 4 * 4 * 4, '두 번 나눠 지붕을 따라감');
  for (let i = 0; i < d.pos.length; i += 3) {
    assert.ok(d.pos[i + 1] >= roof.height(d.pos[i], d.pos[i + 2]) + 0.029, '지붕 위');
    assert.ok(Math.abs(d.pos[i]) <= 2 && Math.abs(d.pos[i + 2]) <= 1.5, '지붕 범위 안');
  }
});

// v1.10.46: seated, a tail sweeps up close to the back -- the longest (0.92 behind the hips) ends short of the bench's
// back 0.40 behind; the part at the body (z0 and in front) does not move
test('앉은 꼬리: 등받이(엉덩이 뒤 0.40) 앞에서 끝나고 몸에 붙은 쪽은 그대로', () => {
  const pos = new Float32Array([0, 0.5, 0.1, 0, 0.57, 0.92, 0, 0.22, 0.91]);
  const out = P.applyFit(pos, null, [P.TAIL_TUCK]).pos;
  assert.deepEqual(Array.from(out.slice(0, 3)).map((v) => +v.toFixed(3)), [0, 0.5, 0.1]);
  for (const i of [3, 6]) { assert.ok(out[i + 2] < 0.4, `z ${out[i + 2]}`); assert.ok(out[i + 1] > pos[i + 1], '위로 올라감'); }
});

// F2 (2026-10-20): hair follows the head -- a hair part weighted to the hips (two styles once sorted as tails by the
// word 「tail」) stayed put while the head turned. Every hair file, High and Low, is mostly on the Head joint and is
// narrowed at run time like the rest of the head (never `baked`).
test('머리카락: 모든 머리 파일은 Head 가중치가 대부분이고 baked가 아니다', async () => {
  const fs = require('node:fs'); const path = require('node:path');
  const hair = Object.entries(REGISTRY).filter(([, e]) => e.fit?.slot === 'hair' && /\/characters\/wear\//.test(e.url));
  assert.ok(hair.length >= 20, String(hair.length));
  for (const [id, e] of hair) {
    assert.ok(!e.baked, `${id} baked`);
    for (const url of [e.url, e.low?.url].filter(Boolean)) {
      const gltf = await parse(fs.readFileSync(path.join(__dirname, '..', 'public', url)));
      let head = 0; let all = 0;
      gltf.scene.traverse((o) => {
        if (!o.isSkinnedMesh) return;
        const bones = o.skeleton.bones.map((b) => b.name); const idx = o.geometry.attributes.skinIndex; const w = o.geometry.attributes.skinWeight;
        for (let i = 0; i < w.count; i += 1) for (let k = 0; k < 4; k += 1) { const v = w.getComponent(i, k); all += v; if (bones[idx.getComponent(i, k)] === 'Head') head += v; }
      });
      assert.ok(all > 0 && head / all > 0.5, `${url}: Head ${(head / all).toFixed(2)}`);
    }
  }
});

// 387 P2: a room's cover waits only for what it asked for -- the island's models still streaming in do not hold it
test('불러오기 캐시: mark() 뒤에 부른 파일만 pending(since)에 셈', async () => {
  const gates = new Map(); const cache = P.createLoadCache((url) => new Promise((r) => gates.set(url, r)), () => {});
  cache.get('far.glb'); const m = cache.mark(); assert.equal(cache.pending(), 1); assert.equal(cache.pending(m), 0);
  cache.get('room.glb'); assert.equal(cache.pending(), 2); assert.equal(cache.pending(m), 1);
  await new Promise((r) => setTimeout(r, 0)); gates.get('room.glb')({ ok: 1 }); await new Promise((r) => setTimeout(r, 0)); assert.equal(cache.pending(m), 0); assert.equal(cache.pending(), 1);
  const m2 = cache.mark(); cache.get('far.glb'); assert.equal(cache.pending(m2), 1, 'still coming, asked again by the room: counted'); cache.get('room.glb'); assert.equal(cache.pending(m2), 1, 'already in: not counted');
});
