// 366 로딩 화면 (사용자 1A 2A, notes docs/install-button-20261118.md 마지막 절): the first island entry after 「게임 접속」 shows the
// island picture, 「섬으로 가는 중…」, a bar by steps (연결 → 섬 그리기 → 주민·물건 → 준비 완료) and one tip.
// 368 로딩 안정화 (사용자 「이런것도 로딩창 중 다 안정화 되고 넘어가게 할 순 없어?」): it lifts on the scene's own word, not on files gone
// quiet -- `ready` (plaza-scene readiness: every ground picture arrived, no model still coming, the shaders compiled) -- then ten
// frames in a row under 50 ms, or at 20 s. `short`: the same cover again on a place change that is not ready (a room, a taxi, the
// train, the boat, a reconnect) -- no tip, five frames under 100 ms, at most 8 s.
// 1.10.467 로딩 화면 (결정 181): the first entry's steps are the real ones -- 받기 (the resource pack, its bytes) → 모델 (the models
// still coming) → 땅·충돌 준비 (the ground's pictures, the shaders' first compile, and Rapier's world once it is on) → 입장 (frames
// running smooth) --, each with its own count, no made-up percent; it lifts only when all four are done (90 s only as a safety
// net, logged), the frames waited at most 3 s once ready (a software-drawn page never runs under 50 ms: 368's 20 s, every time).
// And the cards shown meanwhile (cards(): today's island, my three errands, a resident's line, a dex page, honour, this device's
// controls, what changed) -- the personal ones only with a session.
// The rule alone here (the browser and test/loading-cover.test.js); app.js feeds it and draws the cover.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LoadingCover = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const STEPS = Object.freeze(['받기', '모델', '땅·충돌 준비', '입장']);
  const CAP_MS = 90000; const FRAMES = 10; const FRAME_MS = 50; const SETTLE_MS = 3000; const CARD_MS = 6000;
  const SHORT = Object.freeze({ CAP_MS: 15000, /* (292 B 00ed207f · b3c8c53f: a room's pictures in before the cover lifts -- 「로딩을 더 길게 가져가도 돼」) */ FRAMES: 5, FRAME_MS: 100, READY_MS: 1500 }); /* (a slow phone's 20~25 fps -- 40~50 ms -- would sit out the 8 s every door: the hitches waited out are 200 ms and more) */
  // s (the first entry): { entered, boot: { done, total, finished }, running, files, mostFiles, textures, mostTextures, compiled,
  //   physics (Rapier still getting ready), readyMs, frames, elapsed } -> { step 0..4, label, progress 0..1, lift, timedOut }
  function state(s) {
    if (s.short) return shortState(s);
    const frames = Array.isArray(s.frames) ? s.frames.slice(-FRAMES) : []; const fine = frames.filter((f) => f < FRAME_MS).length;
    const files = Math.max(0, Number(s.files) || 0); const textures = Math.max(0, Number(s.textures) || 0);
    const boot = s.boot || { finished: true };
    const done = [Boolean(s.entered && boot.finished), false, false, false]; /* (모델: the scene built with its models -- running, none still coming) */
    done[1] = done[0] && Boolean(s.running) && !files;
    done[2] = done[1] && !textures && Boolean(s.compiled) && !s.physics;
    done[3] = done[2] && (fine >= FRAMES || Number(s.readyMs) >= SETTLE_MS);
    const step = done.filter(Boolean).length; const timedOut = Number(s.elapsed) >= CAP_MS;
    const part = (left, most) => (most > 0 ? Math.min(1, Math.max(0, 1 - left / most)) : 0);
    const partial = [boot.total ? Math.min(1, boot.done / boot.total) : 0, part(files, Number(s.mostFiles) || files), part(textures, Number(s.mostTextures) || textures), fine / FRAMES][step] || 0;
    return { step, label: STEPS[Math.min(step, 3)], progress: Math.min(1, (step + partial) / 4), lift: step === 4 || timedOut, timedOut: timedOut && step < 4 };
  }
  // the short one (a place change that is not ready, 368): as before -- ground ready, five frames under 100 ms or ready 1.5 s, 8 s
  // s: { entered, running, ready, waiting (things still coming), frames: [ms...], elapsed, short } -> { step (0..4 done), progress 0..1, lift, timedOut }
  function shortState(s) {
    const need = s.short ? SHORT.FRAMES : FRAMES; const cap = s.short ? SHORT.CAP_MS : CAP_MS; const ms = s.short ? SHORT.FRAME_MS : FRAME_MS;
    const frames = Array.isArray(s.frames) ? s.frames.slice(-need) : [];
    const smooth = frames.length >= need && frames.every((f) => f < ms);
    const done = [Boolean(s.entered), Boolean(s.entered && s.running), Boolean(s.entered && s.running && s.ready), false];
    done[3] = done[2] && (smooth || (s.short && Number(s.readyMs) >= SHORT.READY_MS)); /* (the short one: ready 1.5 s is enough -- a slow machine's frames never under 100 ms kept it the whole 8 s, CI #519) */
    const step = done.filter(Boolean).length; const timedOut = Number(s.elapsed) >= cap;
    const waiting = Math.max(0, Number(s.waiting) || 0); const most = Math.max(waiting, Number(s.mostWaiting) || 0);
    const partial = step === 2 ? (most ? (1 - waiting / most) * 0.8 : 0) : step === 3 ? Math.min(1, frames.filter((f) => f < ms).length / need) * 0.9 : 0;
    return { step, label: '', progress: Math.min(1, (step + partial) / 4), lift: step === 4 || timedOut, timedOut };
  }
  // the cards while waiting, from /api/island/loading-cards (d) -- each { kind, icon, title, lines } and only those with something to say;
  // 할 일 · 명예 only when signed in (personal); controls: this device's line (app.js has both)
  const WEATHER = { clear: '맑음', rain: '비', rainbow: '무지개' };
  const hm = (ms) => { try { return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(ms); } catch { return ''; } };
  function cards(d, { personal = false, controls = '' } = {}) {
    const out = []; const add = (kind, icon, title, lines) => { const l = lines.filter(Boolean); if (l.length) out.push({ kind, icon, title, lines: l }); };
    const t = d?.today || {};
    add('today', '🏝️', '오늘의 섬', [t.festival?.name ? `행사: ${t.festival.name}` : t.next?.name ? `다음 행사: ${t.next.name}` : '', WEATHER[t.weather] ? `날씨: ${WEATHER[t.weather]}` : '',
      t.contest?.name && Number.isFinite(t.contest.start) ? `대회: ${hm(t.contest.start)} ${t.contest.name}${t.contest.phase === 'live' ? ' (지금)' : t.contest.phase === 'done' ? ' (끝남)' : ''}` : '']);
    const me = personal ? d?.me : null;
    if (me) add('todo', '📝', '내 할 일', (me.errands || []).slice(0, 3).map((x) => `· ${x}`));
    if (d?.resident?.line) add('resident', '💬', d.resident.name || '주민 한마디', [d.resident.line]);
    if (d?.dex?.name) add('dex', '📖', `도감 · ${d.dex.name}`, [d.dex.line, d.dex.where]);
    if (me) add('honor', '🏅', '명예', [me.streak ? `연속 출석 ${me.streak}일` : '', ...(me.titles || []).slice(0, 2).map((x) => `칭호: ${x}`)]);
    add('controls', '🎮', '조작법', [controls]);
    add('news', '🆕', '그새 바뀐 것', (d?.notices || []).slice(0, 2).map((n) => n.title));
    return out;
  }
  // a tip for this load: one of those given (the server's list), never the same twice running in this tab
  function pickTip(tips, last = null, random = Math.random) {
    const list = (tips || []).filter((t) => t && t !== last); if (!list.length) return tips?.[0] || '';
    return list[Math.floor(random() * list.length) % list.length];
  }
  return { STEPS, CAP_MS, FRAMES, FRAME_MS, SETTLE_MS, CARD_MS, SHORT, state, pickTip, cards };
}));
