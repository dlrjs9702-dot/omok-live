'use strict';
// P5 (12-17): cellBlades passes each blade's `keep` to thick(); a thick() answering its cheap most at once when that most is at or
// under `keep` (skipping its costly checks) must give the very same blades as the full one -- many cells, a field with holes
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/plaza/island-pilot.js');

test('풀 칸: keep을 넘겨 일찍 답해도 풀잎 목록은 그대로', () => {
  const most = (x, z) => { const v = Math.sin(x * 0.37 + z * 0.21) * 0.6 + Math.cos(x * 0.11 - z * 0.29) * 0.5; return v <= 0 ? 0 : Math.min(1, v); }; /* (0 .. 1, bare patches too) */
  const fails = (x, z) => (Math.floor(x * 3.1) + Math.floor(z * 2.7)) % 5 === 0; /* (the costly checks' no: a solid, a slope, the plaza) */
  let costly = 0; let costlyHinted = 0;
  const full = (x, z) => { const k = most(x, z); if (k <= 0) return 0; costly += 1; return fails(x, z) ? 0 : k; };
  const hinted = (x, z, need = -1) => { const k = most(x, z); if (k <= need) return k; if (k <= 0) return 0; costlyHinted += 1; return fails(x, z) ? 0 : k; };
  let blades = 0;
  for (let i = -6; i <= 6; i += 1) for (let j = -6; j <= 6; j += 1) {
    const a = P.cellBlades(i, j, 600, full); const b = P.cellBlades(i, j, 600, hinted);
    assert.deepEqual(b, a, `cell ${i},${j}`); blades += a.length;
  }
  assert.ok(blades > 10000, `풀잎이 충분히 나옴: ${blades}`);
  assert.ok(costlyHinted < costly * 0.8, `비싼 확인이 줄어듦: ${costlyHinted} / ${costly}`);
});

test('풀 칸: 여러 프레임에 나눠 만든 것(다른 칸과 번갈아)도 한 번에 만든 것과 같음', () => {
  const thick = (x, z, need = -1) => { const k = Math.max(0, Math.sin(x * 0.3) * Math.cos(z * 0.2)); return k <= need ? k : (Math.floor(x + z) % 7 === 0 ? 0 : k); };
  for (const [a, b] of [[[0, 0], [3, -2]], [[-5, 4], [-5, 5]], [[7, 7], [-8, -8]]]) {
    const ga = P.cellBladesSteps(a[0], a[1], 2048, thick); const gb = P.cellBladesSteps(b[0], b[1], 2048, thick);
    let ra; let rb; let pauses = 0; /* (one step of each in turn -- two cells being made over the same frames) */
    while (!ra || !rb) { if (!ra) { const s = ga.next(); if (s.done) ra = s.value; else pauses += 1; } if (!rb) { const s = gb.next(); if (s.done) rb = s.value; } }
    assert.ok(pauses >= 30, `나눠서 멈춤: ${pauses}`);
    assert.deepEqual(ra, P.cellBlades(a[0], a[1], 2048, thick)); assert.deepEqual(rb, P.cellBlades(b[0], b[1], 2048, thick));
  }
});
