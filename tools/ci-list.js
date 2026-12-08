'use strict';
// CI 정리 결정 251 A (네온): the browser tests of a project as Playwright lists them (its JSON reporter -- the list log cuts long
// Korean titles): `loc` (tests/e2e/<file>:<line>, what a part runs) and `key` (<file> › <titles>, what tools/ci-timings.json
// keeps -- a test's time stays with it when lines move).
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');
function listTests(project, files = [], env = {}) {
  const cli = require.resolve('@playwright/test/cli', { paths: [root] });
  const out = execFileSync(process.execPath, [cli, 'test', '--list', '--reporter=json', `--project=${project}`, ...files], { cwd: root, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1 << 28 });
  const tests = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs || []) if (spec.tests.some((t) => t.projectName === project)) {
      const file = spec.file.split(path.sep).join('/');
      tests.push({ loc: `tests/e2e/${file}:${spec.line}`, key: [file, ...titles, spec.title].join(' › ') });
    }
    for (const child of suite.suites || []) walk(child, [...titles, child.title]);
  };
  for (const fileSuite of JSON.parse(out.slice(out.indexOf('{'))).suites) walk(fileSuite, []);
  return tests;
}
module.exports = { listTests };
