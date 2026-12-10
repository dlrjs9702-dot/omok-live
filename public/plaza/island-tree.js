// 1.10.483 광장 트리 장식 고르기 (결정 242 A+, assets 192): a player pays points to hang an ornament on the plaza tree -- its kind,
// its colour, one of the tree's 80 places. Everyone sees it and who hung it. A person 3 a day; the tree 80 in all; open with
// Christmas (to 12-30), all down on the 31st. Browser and server.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.IslandTree = api;
}(typeof self !== 'undefined' ? self : this, () => {
  // price (P, gone from the economy), colours (#rrggbb -- the model's `orn_color`; none: its own)
  const KINDS = Object.freeze({
    ball: Object.freeze({ name: '장식 공', price: 500, colors: ['#d8262c', '#e6b13c', '#c0c8cf', '#3d6fb0', '#2f8a52', '#e48aa8'] }),
    ribbon: Object.freeze({ name: '리본', price: 500, colors: ['#d8262c', '#e6b13c', '#3d6fb0', '#f4f0e6'] }),
    bell: Object.freeze({ name: '종', price: 1000, colors: ['#e6b13c', '#c0c8cf'] }),
    candy: Object.freeze({ name: '지팡이 사탕', price: 1000, colors: [] }),
    bulb: Object.freeze({ name: '반짝 전구', price: 2000, colors: ['#ff5a4a', '#ffd24a', '#5ee07a', '#5aa8ff'] }),
    star_small: Object.freeze({ name: '작은 별', price: 2000, colors: [] }),
  });
  /* (assets 192 tree-slots.json: each place in the tree model's own frame -- at x, y, z and its turn qx, qy, qz, qw; an ornament put there
     with no turn of its own lies down the slope, its hook at the place) */
  const PLACES = Object.freeze([2.311,1.224,0.095,0.205,-0.7146,0.2338,0.6266,2.106,1.224,0.937,0.1728,-0.7902,0.2586,0.528,1.544,1.224,1.719,-0.1,0.9,-0.2945,-0.3055,0.717,1.224,2.197,-0.0607,0.9322,-0.305,-0.1854,-0.242,1.224,2.292,0.0204,0.9484,-0.3103,0.0622,-1.158,1.224,2.014,0.0607,0.9322,-0.305,0.1854,-1.864,1.224,1.355,0.1375,0.8524,-0.2789,0.4204,-2.261,1.224,0.478,0.205,0.7146,-0.2338,0.6266,-2.261,1.224,-0.478,0.2338,0.6266,-0.205,0.7146,-1.864,1.224,-1.355,0.2789,0.4204,-0.1375,0.8524,-1.158,1.224,-2.014,0.305,0.1854,-0.0607,0.9322,-0.242,1.224,-2.292,0.3103,0.0622,-0.0204,0.9484,0.717,1.224,-2.197,0.305,-0.1854,0.0607,0.9322,1.544,1.224,-1.719,0.2945,-0.3055,0.1,0.9,2.106,1.224,-0.937,0.2586,-0.528,0.1728,0.7902,1.557,1.774,1.094,-0.1375,0.8524,-0.2789,-0.4204,0.871,1.774,1.697,-0.0607,0.9322,-0.305,-0.1854,-0.018,1.774,1.915,0.0204,0.9484,-0.3103,0.0622,-0.773,1.724,1.777,0.0607,0.9322,-0.305,0.1854,-1.574,1.774,1.071,0.1375,0.8524,-0.2789,0.4204,-1.899,1.774,0.141,0.205,0.7146,-0.2338,0.6266,-1.772,1.774,-0.688,0.2586,0.528,-0.1728,0.7902,-1.251,1.774,-1.436,0.2945,0.3055,-0.1,0.9,-0.44,1.774,-1.859,0.3103,0.0622,-0.0204,0.9484,0.468,1.774,-1.856,0.3103,-0.0622,0.0204,0.9484,1.273,1.774,-1.419,0.2945,-0.3055,0.1,0.9,1.783,1.774,-0.662,0.2586,-0.528,0.1728,0.7902,1.885,1.774,0.243,0.205,-0.7146,0.2338,0.6266,1.166,2.224,1.061,-0.1375,0.8524,-0.2789,-0.4203,0.314,2.224,1.543,-0.0204,0.9484,-0.3103,-0.0622,-0.648,2.224,1.432,0.0607,0.9322,-0.305,0.1854,-1.378,2.224,0.778,0.1728,0.7902,-0.2586,0.528,-1.562,2.224,-0.176,0.2338,0.6266,-0.205,0.7146,-1.166,2.224,-1.061,0.2789,0.4203,-0.1375,0.8524,-0.253,2.224,-1.551,0.3103,0.0622,-0.0204,0.9484,0.648,2.224,-1.432,0.305,-0.1854,0.0607,0.9322,1.378,2.224,-0.778,0.2586,-0.528,0.1728,0.7902,1.562,2.224,0.176,0.205,-0.7146,0.2338,0.6266,0.249,2.871,1.835,-0.0178,0.9602,-0.2715,-0.0628,-0.714,2.871,1.708,0.0531,0.9438,-0.2669,0.1878,-1.525,2.871,1.054,0.1203,0.8631,-0.244,0.4255,-1.859,2.871,0.064,0.1794,0.7235,-0.2046,0.6345,-1.597,2.871,-0.96,0.244,0.4255,-0.1203,0.8631,-0.823,2.871,-1.663,0.2669,0.1877,-0.0531,0.9438,0.277,2.871,-1.831,0.2715,-0.0629,0.0178,0.9602,1.166,2.871,-1.439,0.2577,-0.3094,0.0875,0.9112,1.763,2.871,-0.583,0.2263,-0.5346,0.1512,0.8001,1.806,2.871,0.463,0.1794,-0.7235,0.2046,0.6344,1.26,2.871,1.367,-0.0875,0.9112,-0.2577,-0.3094,0.139,3.421,1.508,-0.0178,0.9602,-0.2715,-0.0628,-0.866,3.421,1.243,0.0875,0.9112,-0.2577,0.3094,-1.471,3.421,0.404,0.1511,0.8002,-0.2263,0.5344,-1.375,3.421,-0.634,0.2262,0.5347,-0.1512,0.8001,-0.619,3.429,-1.47,0.3821,0.1522,-0.0639,0.9093,0.385,3.421,-1.476,0.2715,-0.063,0.0178,0.9602,1.237,3.421,-0.874,0.244,-0.4255,0.1203,0.8631,1.509,3.421,0.128,0.1794,-0.7234,0.2046,0.6345,1.085,3.421,1.071,-0.1203,0.8631,-0.244,-0.4255,-0.803,3.921,0.904,0.0875,0.9112,-0.2577,0.3094,-1.207,3.921,-0.069,0.2046,0.6345,-0.1794,0.7235,-0.701,3.921,-0.983,0.2577,0.3094,-0.0875,0.9112,0.338,3.921,-1.165,0.2669,-0.1877,0.0531,0.9438,1.114,3.921,-0.463,0.2263,-0.5346,0.1512,0.8001,1.064,3.921,0.582,0.1511,-0.8002,0.2263,0.5344,0.202,3.921,1.19,-0.0178,0.9602,-0.2715,-0.0628,-0.755,4.568,0.995,0.0738,0.9217,-0.2174,0.3128,-1.255,4.568,0.034,0.1514,0.7317,-0.1726,0.6418,-0.801,4.568,-0.959,0.2175,0.3128,-0.0738,0.9217,0.247,4.568,-1.227,0.2291,-0.0636,0.015,0.9712,1.117,4.568,-0.568,0.1909,-0.5407,0.1276,0.8093,1.139,4.568,0.514,0.1276,-0.8093,0.1909,0.5407,0.305,4.568,1.22,-0.015,0.9712,-0.2291,-0.0637,-0.947,5.168,-0.075,0.1726,0.6418,-0.1514,0.7317,-0.221,5.168,-0.928,0.2291,0.0636,-0.015,0.9712,0.81,5.168,-0.503,0.2059,-0.4305,0.1016,0.8729,0.725,5.168,0.614,-0.1016,0.8729,-0.2059,-0.4305,-0.362,5.168,0.877,0.0448,0.9546,-0.2252,0.1899,-0.589,6.268,0.106,0.1546,0.7309,-0.1763,0.641,0.203,6.268,-0.564,0.23,-0.1897,0.0458,0.9534,0.387,6.268,0.457,-0.0754,0.9205,-0.222,-0.3125]);
  const placeOf = (n) => PLACES.slice(n * 7, n * 7 + 7);
  const SLOTS = 80; const DAILY = 3; const SCALE = 1.8; /* (총괄 192 ①: big enough from afar -- one number) */
  const OPEN = /^christmas-/; const LAST_DAY = (fest) => fest.end; /* (12-30: the festival's own end) */
  const empty = () => ({ slots: {}, daily: {} });

  // a hang asked: the error code, or null
  function check(tree, { kind, color, slot }, account, day) {
    const K = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null; if (!K) return 'BAD_KIND'; /* (482~490 검토 C5: not 'constructor') */
    if (K.colors.length ? !K.colors.includes(color) : color != null) return 'BAD_COLOR';
    if (!Number.isInteger(slot) || slot < 0 || slot >= SLOTS) return 'BAD_SLOT';
    if (Object.keys(tree.slots).length >= SLOTS) return 'TREE_FULL'; /* (482~490 검토 C6: a full tree says so first) */
    if (tree.slots[slot]) return 'SLOT_TAKEN';
    const d = tree.daily[account]; if (d && d.day === day && d.n >= DAILY) return 'DAILY_LIMIT';
    return null;
  }
  // the tree with it hung (`pending`: its points not yet taken -- a server stopped between keeps a claim to look up)
  function hang(tree, ask, account, name, day, at, pending = null) {
    const t = structuredClone(tree || empty()); const d = t.daily[account]?.day === day ? t.daily[account] : { day, n: 0 };
    t.slots[ask.slot] = { kind: ask.kind, ...(ask.color ? { color: ask.color } : {}), by: account, name, at, ...(pending ? { pending } : {}) };
    t.daily[account] = { day, n: d.n + 1 }; return t;
  }
  function unhang(tree, slot, account, day) {
    const t = structuredClone(tree); const s = t.slots[slot]; if (!s) return t; delete t.slots[slot];
    const d = t.daily[account]; if (d && d.day === day && d.n > 0) d.n -= 1; return t;
  }
  // what everyone sees (no accounts): slot -> { kind, color, name }; my count today
  const view = (tree, account, day) => ({
    slots: Object.fromEntries(Object.entries(tree?.slots || {}).filter(([, s]) => !s.pending).map(([k, s]) => [k, { kind: s.kind, color: s.color || null, name: s.name }])),
    mine: tree?.daily?.[account]?.day === day ? tree.daily[account].n : 0, daily: DAILY, slotsAll: SLOTS,
  });
  const keyOf = (fest) => `plaza:tree:${fest.id}`;
  return { PLACES, placeOf, KINDS, SLOTS, DAILY, SCALE, OPEN, LAST_DAY, empty, check, hang, unhang, view, keyOf };
}));
