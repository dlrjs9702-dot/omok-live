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
  const SLOTS = 80; const DAILY = 3; const SCALE = 1.8; /* (총괄 192 ①: big enough from afar -- one number) */
  const OPEN = /^christmas-/; const LAST_DAY = (fest) => fest.end; /* (12-30: the festival's own end) */
  const empty = () => ({ slots: {}, daily: {} });

  // a hang asked: the error code, or null
  function check(tree, { kind, color, slot }, account, day) {
    const K = KINDS[kind]; if (!K) return 'BAD_KIND';
    if (K.colors.length ? !K.colors.includes(color) : color != null) return 'BAD_COLOR';
    if (!Number.isInteger(slot) || slot < 0 || slot >= SLOTS) return 'BAD_SLOT';
    if (tree.slots[slot]) return 'SLOT_TAKEN';
    if (Object.keys(tree.slots).length >= SLOTS) return 'TREE_FULL';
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
  return { KINDS, SLOTS, DAILY, SCALE, OPEN, LAST_DAY, empty, check, hang, unhang, view, keyOf };
}));
