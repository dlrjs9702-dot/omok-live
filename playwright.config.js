const os = require('node:os');
const path = require('node:path');
const { defineConfig, devices } = require('@playwright/test');

const port = Number(process.env.PLAYWRIGHT_PORT || 4173);
const externalBaseURL = Boolean(process.env.PLAYWRIGHT_BASE_URL);
const managedServer = !externalBaseURL && process.env.PLAYWRIGHT_MANUAL_SERVER !== '1';
const baseURL = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${port}`;
const adminPassword = process.env.PLAYWRIGHT_ADMIN_PASSWORD || 'playwright-test-password';
const dataDir = process.env.PLAYWRIGHT_DATA_DIR
  || path.join(os.tmpdir(), `omok-live-playwright-${process.pid}`);

module.exports = defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.js',
  // the phone parts: the general specs (PLAYWRIGHT_SKIP_ISLAND, tools/ci-split.js) and the island ones in $PLAZA_MOBILE
  testIgnore: [...(process.env.PLAYWRIGHT_SKIP_ISLAND === '1' ? ['**/river-fishing.spec.js', '**/weed-board.spec.js', '**/island-time.spec.js', '**/island-weather.spec.js', '**/island-stars.spec.js', '**/island-contest.spec.js', '**/island-admin-look.spec.js', '**/island-plants.spec.js', '**/island-together.spec.js', '**/island-guide.spec.js', '**/island-insects.spec.js', '**/island-pets.spec.js', '**/asset-inspector.spec.js', '**/shop-browse.spec.js', '**/title-hall.spec.js', '**/action-lock.spec.js', '**/resident-talk.spec.js', '**/transform-shop.spec.js', '**/general-store.spec.js', '**/mayor-gait.spec.js', '**/island-solids.spec.js', '**/dalmaru-preview.spec.js', '**/dalmaru-walk.spec.js', '**/dress-room.spec.js'] : [])],
  timeout: process.env.CI ? 60_000 : 30_000, // (CI 2차: a test with two or three pages on the software-rendered runner sat at 29-30 s -- the budget, not the waits)
  expect: {
    timeout: 15_000, // (CI 2026-10-19: the GitHub runner draws the island at a few frames a second -- a state the page sets a moment later is missed at 5 s; local too since 2026-11-10: each guest's resource pack, ~3,000 files, held the lobby past 5 s when specs ran together)
  },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // One retry locally too: a test that fails once and passes on the retry is reported as "flaky" (with a trace, see
  // `trace: 'on-first-retry'`), so an occasional infrastructure hiccup is told apart from a real failure, which fails twice.
  retries: process.env.CI ? 2 : 1, // (v1.10.98 CI 단축: 2 → 1; CI B안 2026-11-04: 2 on CI again -- a test's retry is ~90 s, a whole run again 35 min; --max-failures=10 still stops a broken run)
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    // CI 3차: failed and flaky tests, and the run's summary, as annotations on the part's check -- read through the checks
    // API without downloading the logs, so the failures of many runs can be gathered
    ...(process.env.GITHUB_ACTIONS ? [['github']] : []),
  ],
  use: {
    baseURL,
    // v1.9.7: 일반 사용자는 기존 로비로 전환할 수 없다. 오래된 e2e만 webdriver 전용 내부 플래그로
    // 기존 DOM을 사용하고, plaza.spec은 그 플래그를 지운 뒤 실제 게임 아일랜드를 검증한다.
    storageState: { cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: 'gc.testClassic', value: '1' }] }] },
    trace: 'on-first-retry',
    // (Q2, CI #349·#350: a click on a talk choice whose window had just shut waited for the whole 10-minute test -- a step
    // held up fails on its own line now, with what it waited for)
    actionTimeout: process.env.CI ? 60_000 : 15_000, // (CI #351: a talk's lines typed out on a slow runner took past 30 s before its choices showed)
    screenshot: 'only-on-failure',
    video: 'on-first-retry', /* (287 A ③: a passing test's pages no longer recorded -- a first failure keeps its shot, the retry its trace and video) */
    // PW_GPU=1 (local only): draw with the graphics card instead of SwiftShader -- island specs about twice as fast; CI stays CPU
    launchOptions: !process.env.CI && process.env.PW_GPU ? { args: ['--use-angle=d3d11'] } : {},
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 5'], deviceScaleFactor: 1 }, /* (287 A ④: touch and phone size as before, one pixel per point -- the phone parts drew ~2.5x a PC's; mobile-island.spec keeps 2.75) */
    },
  ],
  ...(managedServer ? {
    webServer: {
      command: 'node server.js',
      url: `${baseURL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      gracefulShutdown: {
        signal: 'SIGINT',
        timeout: 5_000,
      },
      env: {
        NODE_ENV: 'test',
        ISLAND_QUEST_WEEK: '0', // the 정원사·어부 week whatever the date (lib/island-quests.js)
        HOST: '127.0.0.1',
        PORT: String(port),
        ADMIN_PASSWORD: adminPassword,
        DATA_DIR: dataDir,
        DATABASE_URL: '',
        BUJEOK_HOME: 'https://bujeok.geonmaru.net/', // 583: the way into 부적록 on (bujeok.spec.js answers for that address itself)
      },
    },
  } : {}),
});
