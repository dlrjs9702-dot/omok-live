'use strict';
// 1.10.469 이용 수 세기 (결정 194 A): how many people used each feature today and how many times -- day sums only, in memory,
// logged once a day as `[usage]` (Render's log, as [economy] and [client]); a restart loses the day so far (fine). Never an account,
// a name or an id in the line: the people are held only to count them once (a Set per feature, gone with the day).
const MAX_FEATURES = 200;
function createUsage() {
  let day = new Map(); // feature -> { times, people: Set }
  function hit(feature, person) {
    const f = String(feature || '').slice(0, 60); if (!f) return;
    let e = day.get(f); if (!e) { if (day.size >= MAX_FEATURES) return; e = { times: 0, people: new Set() }; day.set(f, e); }
    e.times += 1; if (person) e.people.add(String(person));
  }
  const summary = () => Object.fromEntries([...day.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([f, e]) => [f, { people: e.people.size, times: e.times }]));
  return { hit, summary, reset: () => { day = new Map(); }, line: (d, version = '') => `[usage] ${JSON.stringify({ day: d, version, features: summary() })}` };
}
// the routes counted where they answer (server.js: a request's finish, 2xx) -- `METHOD path` -> feature
const ROUTES = new Map([
  ['POST /api/island/taxi/call', 'ride.taxi'], ['POST /api/island/boat/board', 'ride.boat'], ['POST /api/island/train/board', 'ride.train'],
  ['POST /api/island/fish/finish', 'island.fish'], ['POST /api/island/insect/catch', 'island.insect'],
  ['POST /api/island/stocks/order', 'island.stocks'], ['POST /api/island/bank', 'island.bank'],
  ['POST /api/island/flea/list', 'flea.list'], ['POST /api/island/flea/buy', 'flea.buy'],
  ['POST /api/account/login', 'login.id'], ['POST /api/account/device-login', 'login.device'], ['POST /island/guest-entry', 'login.file'], ['POST /guest-entry', 'login.file'],
  ['POST /api/solo/cards/finish', 'solo.cards'], ['POST /api/solo/puzzle/finish', 'solo.puzzle'], ['POST /api/solo/reflex/finish', 'solo.reflex'], ['POST /api/solo/minesweeper/new', 'solo.minesweeper'],
]);
const routeFeature = (method, pathname) => ROUTES.get(`${method} ${pathname}`) || null;
// what a page says it uses with nothing on the server to count (the light theme): only these
const CLIENT_FEATURES = new Set(['theme.light']);
module.exports = { createUsage, routeFeature, CLIENT_FEATURES, ROUTES };
