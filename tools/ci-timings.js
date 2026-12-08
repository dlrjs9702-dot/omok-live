#!/usr/bin/env node
'use strict';
// CI 2차 단축: refresh tools/ci-timings.json (each browser test's seconds, `<project> <file> › <title>`) from a CI run's green
// part logs -- `node tools/ci-timings.js <run id> [attempt]` (needs the gh CLI), from a checkout of that run's commit (its tests'
// lines are read to their titles here). The parts run one worker each, so a test's time is from the result line before it (or the
// part's start) to its own passing one -- that one only, never times added (CI 정리 결정 250 A, 네온: a test's two tries or two
// tests on one line summed). Refresh every ten releases, at the Codex review (결정 254 A): tools/ci-split.js reads the table.
const { execFileSync } = require('node:child_process');
const { listTests } = require('./ci-list');
const fs = require('node:fs');
const path = require('node:path');

const run = process.argv[2];
if (!/^\d+$/.test(run || '')) { console.error('usage: ci-timings.js <run id> [attempt]'); process.exit(2); }
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const attempt = process.argv[3]; // (optional: an earlier attempt of the run -- a green one before a rerun)
const jobs = JSON.parse(gh('run', 'view', run, ...(attempt ? ['--attempt', attempt] : []), '--json', 'jobs')).jobs.filter((j) => /^e2e part/.test(j.name) && j.conclusion === 'success');
const head = JSON.parse(gh('run', 'view', run, '--json', 'headSha')).headSha; const here = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (head !== here) console.error(`warning: run ${run} is ${head.slice(0, 8)}, this checkout ${here.slice(0, 8)} -- a test whose line moved is left out`);
const keyOf = new Map(['chromium', 'mobile-chromium'].flatMap((p) => listTests(p).map((t) => [`${p} ${t.loc}`, `${p} ${t.key}`])));
const out = {};
for (const job of jobs) {
  let prev = null;
  for (const raw of gh('run', 'view', '--job', String(job.databaseId), '--log').split('\n')) {
    const l = raw.replace(/\x1b\[[0-9;]*m/g, '');
    const ts = l.match(/(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z)/); if (!ts) continue; const t = Date.parse(ts[1]);
    if (/Running \d+ tests? using/.test(l)) { prev = t; continue; }
    if (/\(retry #\d+\)/.test(l)) { prev = t; continue; } // (v1.10.233, 검토: a retry runs with its trace, twice as long -- the table is a first try's)
    const m = l.match(/([✓✘-])\s+\d+ \[(chromium|mobile-chromium)\] › (tests\/e2e\/[^ ]+\.spec\.js:\d+):\d+ ›/);
    if (!m || prev === null) continue;
    const key = keyOf.get(`${m[2]} ${m[3]}`); if (m[1] !== '✘' && key) /* (a skipped one too: its near nothing -- a phone part's PC-only tests) */ out[key] = Math.round((t - prev) / 100) / 10; prev = t;
  }
}
if (!Object.keys(out).length) { console.error('no test lines (is the run green, are its logs kept?)'); process.exit(1); }
const file = path.join(__dirname, 'ci-timings.json');
const kept = Object.fromEntries(Object.entries(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}).filter(([k]) => k.includes(' › ') && [...keyOf.values()].includes(k))); // (a failed part's tests keep their last time; a test gone, or an old line key, dropped)
const all = { ...kept, ...out };
fs.writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`);
console.log(`${Object.keys(out).length} tests from ${jobs.length} parts -> ${path.relative(process.cwd(), file)}`);
