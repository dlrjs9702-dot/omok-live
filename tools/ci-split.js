#!/usr/bin/env node
'use strict';
// CI 2차 단축 (gamecenter-notes docs/ci-speedup-20261019.md, 사용자 2026-10-19 「두 가지 다 해 보자」): the browser suite in
// parts of about the same length by time, not by count. `node tools/ci-split.js <chromium|mobile> <parts> <index>` prints
// the tests of one part (tests/e2e/<file>:<line>); every part job works out the same split from the same commit, so the
// parts never overlap and together are the whole set (checked here: every test in exactly one part).
//   chromium: every spec on PC; mobile: the general specs (PLAYWRIGHT_SKIP_ISLAND) and the island specs in $PLAZA_MOBILE
// Each test's time is tools/ci-timings.json (seconds by `<project> <file> › <title>`, from a green run's logs: tools/ci-timings.js);
// a new one counts as its file's median (60 s in a new file).
const { listTests } = require('./ci-list');

const [kind, partsArg, indexArg] = process.argv.slice(2);
const parts = Number(partsArg); const index = Number(indexArg);
if (!['chromium', 'mobile'].includes(kind) || !(parts >= 1) || !(index >= 1 && index <= parts)) { console.error('usage: ci-split.js <chromium|mobile> <parts> <index>'); process.exit(2); }
const project = kind === 'chromium' ? 'chromium' : 'mobile-chromium';
const listed = kind === 'chromium' ? listTests(project) : [...listTests(project, [], { PLAYWRIGHT_SKIP_ISLAND: '1' }), ...listTests(project, (process.env.PLAZA_MOBILE || '').split(/\s+/).filter(Boolean))];
const keyOf = new Map(listed.map((t) => [t.loc, t.key])); const tests = [...keyOf.keys()];
const timings = require('./ci-timings.json');
// (notes patch-speed-20261115 안 2, 65A: a test with no time yet counts as its file's known tests' median, 60 s with none)
const fileOf = (key) => key.slice(0, key.indexOf(' › ')); const byFile = new Map();
for (const [k, s] of Object.entries(timings)) { const [p, t] = [k.slice(0, k.indexOf(' ')), k.slice(k.indexOf(' ') + 1)]; if (p !== project) continue; const f = fileOf(t); if (!byFile.has(f)) byFile.set(f, []); byFile.get(f).push(s); }
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 60; };
const time = (loc) => { const key = keyOf.get(loc); return timings[`${project} ${key}`] ?? (byFile.has(fileOf(key)) ? median(byFile.get(fileOf(key))) : 60); };
// longest first, each to the part with the least so far (ties: the lower part, the test's own order)
const load = Array(parts).fill(0); const assigned = Array.from({ length: parts }, () => []);
for (const t of [...tests].sort((a, b) => time(b) - time(a) || a.localeCompare(b))) {
  const k = load.indexOf(Math.min(...load)); load[k] += time(t); assigned[k].push(t);
}
const all = assigned.flat();
if (all.length !== tests.length || new Set(all).size !== tests.length) { console.error('split: a test missing or twice'); process.exit(1); }
const mine = assigned[index - 1].sort();
console.error(`${kind} part ${index}/${parts}: ${mine.length} of ${tests.length} tests, about ${(load[index - 1] / 60).toFixed(1)} min (parts ${load.map((s) => (s / 60).toFixed(1)).join(' ')})`);
if (!mine.length) { console.error('split: an empty part'); process.exit(1); }
console.log(mine.join(' '));
