// E1 계절 행사 달력 (gamecenter-notes docs/season-events-design-20261025.md, 사용자 「달마다 큰 행사 + 매주 대회」 · 「행사 도장
// → 한정 물건」 · 「11월 앞당기자」): the festivals and the weekly contests, by Seoul dates. A festival: its days, its host by
// 대청마당, what earns stamps (and how many a day), and its stall's limited goods for stamps -- stamps are the festival's own
// and gone when it ends. The contests: Saturday fishing, Sunday insects, 10:00-22:00, three-minute rounds; the day's three
// best take a trophy and a title. The administrator can switch a festival off or move its days (an override). Browser and server.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IslandCalendar = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const KST = 9 * 3600 * 1000; const DAY = 86400 * 1000;
  const dayOf = (ms) => new Date(ms + KST).toISOString().slice(0, 10); // Seoul's date
  const hourOf = (ms) => new Date(ms + KST).getUTCHours();
  const weekdayOf = (ms) => new Date(ms + KST).getUTCDay(); // 0 Sunday .. 6 Saturday
  const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

  // the limited goods (assets 72): furniture into 가구 창고, a title worn in the title slot
  const GOODS = Object.freeze({
    harvest_basket: { name: '수확 바구니', kind: 'furniture', good: 'harvest_basket__plain' },
    straw_sheaf: { name: '볏단 장식', kind: 'furniture', good: 'straw_sheaf__plain' },
    corn_string: { name: '옥수수 걸이', kind: 'furniture', good: 'corn_string__plain' },
    persimmon_string: { name: '곶감 걸이', kind: 'furniture', good: 'persimmon_string__plain' },
    feast_table: { name: '잔칫상', kind: 'furniture', good: 'feast_table__plain' },
    title_harvest: { name: '칭호 「풍년」', kind: 'title', title: 'title_event_harvest' },
    // X2 크리스마스 (assets 76): the house pieces and the title for the Christmas stamps
    xmas_tree_small: { name: '크리스마스 트리', kind: 'furniture', good: 'xmas_tree_small__plain' },
    xmas_fireplace: { name: '벽난로', kind: 'furniture', good: 'xmas_fireplace__plain' },
    xmas_snow_globe: { name: '스노볼', kind: 'furniture', good: 'xmas_snow_globe__plain' },
    xmas_stocking: { name: '양말 걸이', kind: 'furniture', good: 'xmas_stocking__plain' },
    xmas_gingerbread_house: { name: '과자 집', kind: 'furniture', good: 'xmas_gingerbread_house__plain' },
    title_christmas: { name: '칭호 「메리 크리스마스」', kind: 'title', title: 'title_event_christmas' },
    // 1.10.338 (사용자 128A, assets 149): six more for the longer festival
    xmas_check_sofa: { name: '빨간 체크 소파', kind: 'furniture', good: 'xmas_check_sofa__plain' },
    xmas_gift_pile: { name: '선물 상자 더미', kind: 'furniture', good: 'xmas_gift_pile__plain' },
    xmas_rocking_reindeer: { name: '루돌프 흔들목마', kind: 'furniture', good: 'xmas_rocking_reindeer__plain' },
    xmas_snowman_lamp: { name: '눈사람 램프', kind: 'furniture', good: 'xmas_snowman_lamp__plain' },
    xmas_gingerbread_shelf: { name: '진저브레드 선반', kind: 'furniture', good: 'xmas_gingerbread_shelf__plain' },
    xmas_rug_snowflake: { name: '크리스마스 러그', kind: 'furniture', good: 'xmas_rug_snowflake__plain' },
    title_winter: { name: '칭호 「겨울방학」', kind: 'title', title: 'title_event_winter' }, // (308 A 겨울방학: the year's own title)
    // 설날 (결정 230 A, assets 191 seollal-v1): the stamp shop's four and its title
    seollal_bok_pouch: { name: '복주머니', kind: 'furniture', good: 'seollal_bok_pouch__plain' },
    seollal_kite_deco: { name: '연 장식', kind: 'furniture', good: 'seollal_kite_deco__plain' },
    seollal_tteokguk_table: { name: '떡국상', kind: 'furniture', good: 'seollal_tteokguk_table__plain' },
    seollal_hanbok_rack: { name: '한복 걸이', kind: 'furniture', good: 'seollal_hanbok_rack__plain' },
    title_seollal: { name: '칭호 「복 많이」', kind: 'title', title: 'title_event_seollal' },
  });
  const FESTIVAL_2026 = [
    Object.freeze({
      id: 'harvest-2026', name: '수확제', start: '2026-11-20', end: '2026-11-26', // (소설 무렵, 7일 -- 사용자 2026-10-25)
      host: '수확제 주민', say: '풍년이에요! 밭에서 거두고, 요리 대회에 나오고, 마지막 날 저녁 잔치에 모여요.',
      tasks: Object.freeze({
        harvest: { name: '밭 수확', stamps: 1, perDay: 3 },
        cook: { name: '요리 대회', stamps: 2, perDay: 1 },
        feast: { name: '주민 잔치', stamps: 3, perDay: 1, lastDayFrom: 18, lastDayTo: 22 }, // (the last day's evening, by the feast table)
        contest: { name: '매주 대회 참가', stamps: 1, perDay: 1 }, // (a contest day in the festival: a round started -- 381: shown only while CONTEST.on)
        islandContest: { name: '섬 대회 참가', stamps: 1, perDay: 1 }, // (381 사용자 결정 14 「A, 매일 하는 대회 섬대회로」: a record in the day's 섬 대회)
      }),
      shop: Object.freeze([['harvest_basket', 3], ['straw_sheaf', 3], ['corn_string', 4], ['persimmon_string', 4], ['feast_table', 8], ['title_harvest', 10]].map(([id, stamps]) => Object.freeze({ id, stamps, ...GOODS[id] }))),
    }),
    // X2 (사용자 2026-10-27 「둘로 나눠」, 「모을 수 있는 도장 50개로 넉넉하게」): seven days, 50 stamps to be had for the stall's 37
    // 1.10.338 (사용자 127A·128A, notes christmas-boost 끝): 12-1 to 12-25 -- its mood, play and tasks from the first; the stall's
    // prices doubled and six pieces more (assets 149); the 24th and 25th's own (the white days, the sleigh, the stockings, the gathering) as they were
    // (결정 234 · 271 A: a month -- to 12-30; 성탄 저녁 모임 and the stockings stay on the 25th, `feastDay`, not the festival's last day)
    Object.freeze({
      id: 'christmas-2026', name: '크리스마스', start: '2026-12-01', end: '2026-12-30', feastDay: '2026-12-25',
      host: '크리스마스 주민', say: '메리 크리스마스! 이웃들에게 선물을 배달하고, 눈사람도 만들고, 성탄 저녁엔 트리 곁에 모여요.',
      tasks: Object.freeze({
        gift: { name: '선물 배달', stamps: 1, perDay: 3 }, // (a gift from the host's sack to the islander named on it)
        snowman: { name: '눈사람 만들기', stamps: 3, perDay: 1 }, // (three balls rolled on the snow field, stacked and dressed)
        gather: { name: '성탄 저녁 모임', stamps: 6, perDay: 1, lastDayFrom: 18, lastDayTo: 22 }, // (the last day's evening, by the plaza's tree)
        market: { name: '마켓 들르기', stamps: 1, perDay: 1 }, // (1.10.325 P1: a snack bought at the 크리스마스 마켓)
        snowfight: { name: '눈싸움 한 판', stamps: 1, perDay: 1 }, // (1.10.334 P2 사용자 97A: five snowballs thrown at the snow forts -- xmas-play.js)
        contest: { name: '매주 대회 참가', stamps: 1, perDay: 1 },
        islandContest: { name: '섬 대회 참가', stamps: 1, perDay: 1 }, // (381)
      }),
      shop: Object.freeze([['xmas_tree_small', 16], ['xmas_fireplace', 16], ['xmas_snow_globe', 8], ['xmas_stocking', 6], ['xmas_gingerbread_house', 8], ['title_christmas', 20],
        ['xmas_check_sofa', 16], ['xmas_gift_pile', 8], ['xmas_rocking_reindeer', 14], ['xmas_snowman_lamp', 8], ['xmas_gingerbread_shelf', 12], ['xmas_rug_snowflake', 10]].map(([id, stamps]) => Object.freeze({ id, stamps, ...GOODS[id] }))),
      // 1.10.329 (notes christmas-boost M1·M5): a light snow on the whole island in the evenings and nights (17:00 to 06:00),
      // all day on the 24th and 25th -- the 화이트 크리스마스, the island drawn in its winter look; the plaza tree lit on the
      // first evening at 18:00 (1.10.338: 12-1), its countdown from 17:00
      snow: Object.freeze({ from: 17, to: 6, white: Object.freeze(['2026-12-24', '2026-12-25']) }),
      lighting: Object.freeze({ day: '2026-12-01', hour: 18, countFrom: 17 }),
      // 1.10.333 M6 산타 썰매 (assets 127): the 24th from 21:00 to 22:00 the sleigh and its four deer round the island in the
      // sky, a lap every two minutes
      sleigh: Object.freeze({ day: '2026-12-24', from: 21, to: 22, lapMs: 120000 }),
    }),
    // X2 카운트다운 (gamecenter-notes docs/asset-proposal-christmas-20261027.md 「X2 행사 결정」): the year's last night, 18:00 to
    // 01:00 -- the board on 대청마당 and its launchers; at midnight the fireworks, and whoever is round the board from 0:00 to
    // 0:10 gets the title and a stamp (no stall: the stamp opens the festival's end story -- island-story.js EVENTS.countdown)
    Object.freeze({
      id: 'countdown-2026', name: '연말 카운트다운', start: '2026-12-31', end: '2027-01-01', fromHour: 18, toHour: 1,
      host: '카운트다운 주민', say: '한 해의 마지막 밤이에요! 0시에 대청마당 카운트다운 판 앞에 모여요 — 칭호 「해피 뉴 이어」.',
      tasks: Object.freeze({ midnight: { name: '0시 대청마당', stamps: 1, perDay: 1, midnight: true, title: 'title_event_newyear' } }),
      shop: Object.freeze([]),
    }),
    // 308 A 겨울방학 (결정 230 A · 231 A · 234, notes events-2027-framework): January -- the snow field, the forts and the market as
    // Christmas left them; stamps for a snowman, a snowball round and the 섬 대회; some of Christmas's pieces again, a week's more at a
    // time (N1 `from`), the title the last week; the last weekend its peak (N2: the rare catches x1.5, as an admin's 섬 이벤트)
    Object.freeze({
      id: 'winter-2027', name: '겨울방학', start: '2027-01-02', end: '2027-01-31',
      host: '가람', say: '겨울방학이다! 눈사람 만들고, 눈싸움하고, 섬 대회도 나가 보자!',
      tasks: Object.freeze({
        snowman: { name: '눈사람 만들기', stamps: 3, perDay: 1 },
        snowfight: { name: '눈싸움 한 판', stamps: 1, perDay: 1 },
        islandContest: { name: '섬 대회 참가', stamps: 1, perDay: 1 },
      }),
      shop: Object.freeze([['xmas_snow_globe', 8], ['xmas_snowman_lamp', 8], ['xmas_rug_snowflake', 10], ['xmas_rocking_reindeer', 14, '2027-01-09'], ['xmas_check_sofa', 16, '2027-01-09'], ['title_winter', 20, '2027-01-23']]
        .map(([id, stamps, from]) => Object.freeze({ id, stamps, ...(from ? { from } : {}), ...GOODS[id] }))),
      peak: Object.freeze({ from: '2027-01-29', to: '2027-01-31', catch: Object.freeze([Object.freeze({ target: 'fish_rare', mult: 1.5 }), Object.freeze({ target: 'insect_rare', mult: 1.5 }), Object.freeze({ target: 'pick', mult: 1.5 })]) }),
    }),
    // 설날 (결정 230 A · 231 A · 234, notes events-2027-framework): February, 설날 2-07 -- 노을 hosts; the 섬 대회's stamp; the shop's
    // four (assets 191) and the title a week's more at a time (N1); the holidays 2-06 to 2-09 its peak (N2: the rare catches x1.5).
    // 344 A: 윷놀이 -- a 윷놀이 game in the game hall finished (won or lost, AI games too) once a day, two; 세배 -- the bow by an islander
    // (1.5 m), one each, three islanders a day, a 덕담 back; 떡국 -- in February 대청마당's middle stall is a 떡국 shop, a bowl once a day
    Object.freeze({
      id: 'seollal-2027', name: '설날', start: '2027-02-01', end: '2027-02-28', feastDay: '2027-02-07', defaultOff: true /* (310: 관리자 행사 달력에서 「끄기」를 풀면 켜짐) */,
      host: '노을', say: '새해 복 많이 받으렴! 윷놀이 한 판 하고, 이웃들한테 세배도 하고, 마당 떡국도 한 그릇 먹으렴.',
      tasks: Object.freeze({
        yut: { name: '윷놀이 한 판', stamps: 2, perDay: 1 },
        sebae: { name: '세배', stamps: 1, perDay: 3 },
        tteokguk: { name: '떡국 먹기', stamps: 1, perDay: 1 },
        islandContest: { name: '섬 대회 참가', stamps: 1, perDay: 1 },
      }),
      shop: Object.freeze([['seollal_bok_pouch', 8], ['seollal_kite_deco', 10], ['seollal_tteokguk_table', 14, '2027-02-08'], ['seollal_hanbok_rack', 16, '2027-02-08'], ['title_seollal', 20, '2027-02-15']]
        .map(([id, stamps, from]) => Object.freeze({ id, stamps, ...(from ? { from } : {}), ...GOODS[id] }))),
      peak: Object.freeze({ from: '2027-02-06', to: '2027-02-09', catch: Object.freeze([Object.freeze({ target: 'fish_rare', mult: 1.5 }), Object.freeze({ target: 'insect_rare', mult: 1.5 }), Object.freeze({ target: 'pick', mult: 1.5 })]) }),
    }),
  ];
  // 478 2027 달력 (결정 224 · 226): the same three a year on -- every date of theirs (days, white days, the lighting, the sleigh)
  // one year later, their own ids (stamps are a festival's own)
  const yearOn = (v) => (typeof v === 'string' ? v.replace(/\b20\d\d\b/g, (y) => String(Number(y) + 1)) : Array.isArray(v) ? Object.freeze(v.map(yearOn))
    : v && typeof v === 'object' ? Object.freeze(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'name' || k === 'say' || k === 'host' ? x : yearOn(x)]))) : v);
  // 493 A (사용자 12-19): 2028's 설날 is 1-26, in January -- the winter holidays 1-02 to 1-18 (its last weekend 1-15·16 its peak, the title
  // from 1-16), 설날 1-19 to 2-29 (the holidays 1-25 to 1-27 its peak, the gathering 1-26, the shop a week's more at a time from 1-19)
  const SEOLLAL_2027 = FESTIVAL_2026.find((f) => f.id === 'seollal-2027');
  const SEOLLAL_2028 = Object.freeze({ ...SEOLLAL_2027, id: 'seollal-2028', start: '2028-01-19', end: '2028-02-29', feastDay: '2028-01-26',
    shop: Object.freeze(SEOLLAL_2027.shop.map((g) => (g.from ? Object.freeze({ ...g, from: { '2027-02-08': '2028-01-26', '2027-02-15': '2028-02-02' }[g.from] }) : g))),
    peak: Object.freeze({ ...SEOLLAL_2027.peak, from: '2028-01-25', to: '2028-01-27' }) });
  const winter2028 = (f) => (f.id !== 'winter-2028' ? f : Object.freeze({ ...f, end: '2028-01-18', peak: Object.freeze({ ...f.peak, from: '2028-01-15', to: '2028-01-16' }),
    shop: Object.freeze(f.shop.map((g) => (g.from > '2028-01-16' ? Object.freeze({ ...g, from: '2028-01-16' }) : g))) }));
  const FESTIVALS = Object.freeze([...FESTIVAL_2026, ...FESTIVAL_2026.filter((f) => !f.id.startsWith('seollal')).map(yearOn).map(winter2028), SEOLLAL_2028]); /* (#697 review: 설날 is lunar -- 2028's on 1-26, its own entry then, not 2027's days a year on) */
  // titles the events give (worn like the others; owned once given)
  const TITLES = Object.freeze({
    title_event_harvest: { name: '풍년' },
    title_event_christmas: { name: '메리 크리스마스' },
    title_event_winter: { name: '겨울방학' },
    title_event_seollal: { name: '복 많이' }, // (설날)
    title_event_newyear: { name: '해피 뉴 이어' }, // (X2 카운트다운: round the board at midnight)
    title_story_lighthouse: { name: '등대의 이웃' }, // (S2 섬 이야기: the last chapter's)
    title_hero_captainamerica: { name: '방패의 주인' }, title_hero_batman: { name: '배트모빌 기사' }, title_hero_ironman: { name: '강철 비행사' }, title_hero_superman: { name: '하늘의 망토' }, title_hero_spiderman: { name: '거미줄 곡예사' }, // (497 A: a transformation's story finished)
    title_star_1: { name: '별 줍는 사람' }, title_star_2: { name: '별을 모으는 사람' }, title_star_3: { name: '별빛 수집가' }, // (1.10.457 게임관 별 10 · 25 · 40)
    ...Object.fromEntries(['fish', 'bug'].flatMap((k) => [1, 2, 3].map((r) => [`title_contest_${k}_${r}`, { name: `${k === 'fish' ? '낚시' : '곤충'} 대회 ${['금', '은', '동'][r - 1]}상` }]))),
  });
  const titleOf = (id) => (TITLES[id] ? { id, ...TITLES[id] } : null);

  // the weekly contests: Saturday 낚시, Sunday 곤충, 10:00-22:00 Seoul, from the first one (2026-11-07)
  // v1.10.233 (사용자 2026-11-03, notes docs/issue-log-review-20261103.md 7-4): the weekend contests are off -- no day is a
  // contest day (the admin's too); they come back as the island's game contests later (on: true then)
  const CONTEST = Object.freeze({ on: false, first: '2026-11-07', from: 10, to: 22, roundMs: 3 * 60 * 1000, kinds: Object.freeze({ 6: 'fish', 0: 'bug' }), names: Object.freeze({ fish: '낚시 대회', bug: '곤충 대회' }) });
  const TROPHY = Object.freeze({ fish: ['trophy_fish__gold', 'trophy_fish__silver', 'trophy_fish__bronze'], bug: ['trophy_bug__gold', 'trophy_bug__silver', 'trophy_bug__bronze'] });

  // where an event stands on 대청마당 (its south side, clear of the disc, the channels and the gardens): the stall (its sign
  // read from its -Z, turned to face the disc), its host beside it -- the festival's and the contests' -- and the feast table
  const PLACES = Object.freeze({ stall: Object.freeze({ x: 12, z: -104, yaw: Math.PI }), host: Object.freeze({ x: 9.4, z: -102.6, yaw: 0 }) /* (345 네모 배치: square to the yard, facing into it) */, feast: Object.freeze({ x: 0, z: -98, yaw: 0 }), REACH: 2.6, FEAST_R: 6,
    // (v1.10.238 문제 기록 1103 7) the 섬 대회 tent beside the stall, its keeper 가락 before it, toward the disc
    tent: Object.freeze({ x: 20.5, z: -104.2, yaw: Math.PI }), keeper: Object.freeze({ x: 20.5, z: -101.9, yaw: 0 }), /* (486 문제 기록 3a2e4dbf: square to 대청마당's paving, its front +z into the yard -- not turned to the disc) */ /* (총괄 238 검토 3: the tent's front to the disc, 가락 before it; v1.10.241: at the model's `keeper`, 2.3 m before its middle) */
    // X2 크리스마스: the plaza's tree (B 46, on the disc) for the evening gathering, and the snow field (its south-west paving,
    // clear of the gardens and seats) where the snowmen are rolled and the day's stand
    tree: Object.freeze({ x: 0, z: -84 }), GATHER_R: 9, /* (412: the snow field is the big one by the event hill -- XmasPlay.bigFieldAt) */
    // X2 카운트다운: the board where the feast table stood, read from the disc; its two launchers either side; the circle round it
    board: Object.freeze({ x: 0, z: -98, yaw: Math.PI }), launchers: Object.freeze([Object.freeze({ x: -6, z: -98.5 }), Object.freeze({ x: 6, z: -98.5 })]), COUNT_R: 12,
// 1.10.325 크리스마스 마켓 (notes christmas-boost-20261115 P1, plaza-relayout 54A, assets 124): three stalls east of the contest tent,
// their fronts (the model's -Z) to the fountain; while the winter decor is up a snack is bought at each (its `buy` spot 1.13 m
// before it) and held a while -- price 사용자 확인 필요
market: Object.freeze([['cocoa', '핫초코', 27], ['sweetpotato', '군고구마', 31], ['fishbread', '붕어빵', 35]].map(([id, name, x]) => Object.freeze({ id, name, x, z: -104.5, yaw: Math.PI /* (486 3a2e4dbf: square to the paving, fronts +z -- not each to the fountain) */, price: 300 }))),
    tteokguk: Object.freeze({ id: 'tteokguk', name: '떡국', x: 31, z: -104.5, yaw: Math.PI, price: 300, look: 'sweetpotato' }), /* (344 A: in 설날 the 군고구마 stall's place a 떡국 shop) */ MARKET_REACH: 2.2, SNACK_MS: 5 * 60000 });
  // a festival's days with the administrator's override ({ [id]: { off, start, end } })
  function festivalDays(f, override = {}) { const o = override[f.id] || {}; return { start: o.start || f.start, end: o.end || f.end, off: 'off' in o ? Boolean(o.off) : Boolean(f.defaultOff) }; } /* (310 꺼진 채 합치기: a new one off till the admin turns it on) */
  const kstAt = (day, h = 0) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00+09:00`);
  // on at `ms`: its days -- or, one by the hour, from its first day's hour to its last day's -- and over after them
  const festivalOn = (f, d, ms) => (f.fromHour == null ? dayOf(ms) >= d.start && dayOf(ms) <= d.end : ms >= kstAt(d.start, f.fromHour) && ms < kstAt(d.end, f.toHour));
  const festivalOver = (f, d, ms) => (f.fromHour == null ? dayOf(ms) > d.end : ms >= kstAt(d.end, f.toHour));
  // the festival on at `ms` (its days moved or switched off by the override), or null
  function festivalAt(ms, override = {}) {
    const day = dayOf(ms);
    for (const f of FESTIVALS) { const d = festivalDays(f, override); if (!d.off && festivalOn(f, d, ms)) return { ...f, start: d.start, end: d.end, lastDay: day === d.end, daysLeft: Math.round((Date.parse(`${d.end}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / DAY) }; }
    return null;
  }
  // the next festival from `ms` on (for 「곧」 notes), or null
  function nextFestival(ms, override = {}) {
    let best = null; /* (검토 C 12-22: by its hour -- on 12-31 before 18:00 the countdown is still the next) */
    for (const f of FESTIVALS) { const d = festivalDays(f, override); if (!d.off && kstAt(d.start, f.fromHour ?? 0) > ms && (!best || d.start < best.start)) best = { ...f, start: d.start, end: d.end }; }
    return best;
  }
  // the contest of `ms`'s day (kind, its day, open now or not), or null; `override.contest` { day: kind } puts one on a day (tests, admin)
  function contestAt(ms, override = {}) {
    if (!CONTEST.on) return null;
    const day = dayOf(ms); const forced = override.contest?.[day];
    const kind = forced || (day >= CONTEST.first ? CONTEST.kinds[weekdayOf(ms)] : null); if (!kind) return null;
    const h = hourOf(ms); const allDay = Boolean(override.contestAllDay);
    return { kind, name: CONTEST.names[kind], day, open: allDay || (h >= CONTEST.from && h < CONTEST.to), from: CONTEST.from, to: CONTEST.to };
  }
  // a festival task allowed now (the feast only on the last day's evening)
  function taskOpen(fest, task, ms) {
    const t = fest?.tasks?.[task]; if (!t) return false;
    if (t.from && dayOf(ms) < t.from) return false; /* (N1: a task from its day on) */
    if (task === 'contest' && !CONTEST.on) return false; /* (381: the weekend contests off -- their line can not be done) */
    if (t.hours && !(hourOf(ms) >= t.hours[0] && hourOf(ms) < t.hours[1])) return false; /* (N5: a spot stood on at night -- its hours) */
    if (t.midnight) { const z = kstAt(fest.end); return ms >= z && ms < z + 10 * 60 * 1000; } // (X2: the new year's first ten minutes)
    if (t.lastDayFrom === undefined) return true;
    const h = hourOf(ms); return dayOf(ms) === (fest.feastDay || fest.end) && h >= t.lastDayFrom && h < t.lastDayTo; /* (결정 234: 크리스마스's on its 25th) */
  }
  // N1 주차별 열림: a stall's good from its day on (`from`, Seoul's date) -- before it shown with its day, not sold
  const goodOpen = (g, ms) => !g?.from || dayOf(ms) >= g.from;
  // N2 절정: the festival's peak days at `ms` (or null) and their catch multipliers as the admin's 섬 이벤트 would carry them (the
  // server adds them to its own list -- the larger of the two counts, never their product)
  function peakAt(ms, override = {}) { const f = festivalAt(ms, override); const p = f?.peak; const d = dayOf(ms); return p && d >= p.from && d <= p.to ? { ...p, fest: f } : null; }
  function peakEvents(ms, override = {}) {
    const p = peakAt(ms, override); if (!p) return [];
    return (p.catch || []).map((c) => ({ id: `peak:${p.fest.id}:${c.target}`, kind: 'catch', target: c.target, mult: c.mult, text: `${p.fest.name} 절정`, startAt: kstAt(p.from), endAt: kstAt(addDays(p.to, 1)), createdAt: kstAt(p.from), peak: true }));
  }
  // X2 카운트다운: the board's words -- before 23:00 the years, from 23:00 the minutes and seconds to midnight, the last ten
  // seconds one big number, from midnight the new year
  function countdownText(ms, fest) {
    const z = kstAt(fest.end); const left = z - ms; const from = Number(fest.start.slice(0, 4)); const to = Number(fest.end.slice(0, 4));
    if (left <= 0) return { phase: 'new', text: String(to), sub: '새해 복 많이 받으세요' };
    if (left <= 10000) return { phase: 'last', text: String(Math.ceil(left / 1000)), sub: '' };
    if (left <= 60 * 60 * 1000) { const sec = Math.ceil(left / 1000); return { phase: 'clock', text: `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`, sub: `${to}년까지` }; }
    return { phase: 'wait', text: `${from} → ${to}`, sub: '23시부터 카운트다운' };
  }
  // the day's ranking from each account's best score: [{ account, score, at }] -> sorted, the earlier first on a tie
  const rankOf = (rows) => rows.slice().sort((a, b) => b.score - a.score || a.at - b.at || String(a.account).localeCompare(String(b.account)));

  // 1.10.329: a festival's snow at `ms` -- 'white' (all day, the island its winter look), 'light' (the evening and night's) or null
  /* N3 계절 장식 · 날림 (2-7): a festival's own `decor` ('winter' | 'halloween') and `fall` ('spring' petals | 'autumn' leaves | 'winter' snow) over
     the whole island in its days -- none set: the old rules by the date and each zone's season */
  const decorOf = (fest, ms) => (fest?.decor && dayOf(ms) >= fest.start && dayOf(ms) <= fest.end ? fest.decor : null);
  const fallOf = (fest, ms) => (fest?.fall && dayOf(ms) >= fest.start && dayOf(ms) <= fest.end ? fest.fall : null);
  const snowOf = (fest, ms) => { const s = fest?.snow; const d = dayOf(ms); if (!s || d < fest.start || d > fest.end) return null; if (s.white.includes(d)) return 'white'; const h = hourOf(ms); return h >= s.from || h < s.to ? 'light' : null; };
  // the plaza tree's lighting: 'dark' before it, 'count' its last hour (ms to go), 'lit' after -- null with no lighting that festival
  const lightingOf = (fest, ms) => { const L = fest?.lighting; if (!L) return null; const at = kstAt(L.day, L.hour); if (ms >= at) return { state: 'lit', at }; return ms >= kstAt(L.day, L.countFrom) ? { state: 'count', at, left: at - ms } : { state: 'dark', at }; };
  // the sleigh's flight at `ms`: { k } -- how far round this lap (0..1), the same on every screen -- or null
  const sleighOf = (fest, ms) => { const S = fest?.sleigh; if (!S) return null; const from = kstAt(S.day, S.from); if (ms < from || ms >= kstAt(S.day, S.to)) return null; return { k: ((ms - from) % S.lapMs) / S.lapMs }; };
  return { decorOf, fallOf, snowOf, lightingOf, sleighOf, KST, DAY, dayOf, hourOf, weekdayOf, addDays, GOODS, FESTIVALS, TITLES, titleOf, CONTEST, TROPHY, PLACES, festivalDays, festivalAt, festivalOn, festivalOver, nextFestival, contestAt, taskOpen, goodOpen, peakAt, peakEvents, rankOf, countdownText, kstAt };
}));
