'use strict';

// 관리자 「문제 기록」 저장 정리 (사용자 2026-10-21 「그 방식으로 하되」, gamecenter-notes docs/admin-issue-log-20261018.md):
// the pictures live apart from the list (world `issueShot:<id>`), a solved record's picture goes 7 days after it was
// solved and the record itself 30 days after; every change leaves one `[issue]` line in the server log (no picture,
// account id, token or address) so the log can be read without signing in.
const crypto = require('node:crypto');
const DAY = 86400e3;
const SHOT_DAYS = 7;
const KEEP_DAYS = 30;

// the day's tidy: { list, dropShots: ids whose picture goes, gone: records removed }
function tidy(list, now) {
  const out = []; const dropShots = []; const gone = [];
  for (const i of list) {
    const age = i.status === 'done' ? now - (i.changedAt ?? i.at) : 0;
    if (age >= KEEP_DAYS * DAY) { gone.push(i); if (i.hasShot) dropShots.push(i.id); continue; }
    if (age >= SHOT_DAYS * DAY && i.hasShot) { dropShots.push(i.id); out.push({ ...i, hasShot: false }); continue; }
    out.push(i);
  }
  return { list: out, dropShots, gone };
}

// one server-log line for a record added / its state changed / removed
// what the writer wore (the client's look and the parts put on; ids only, bounded -- the record's ctx is the writer's own)
const WEAR_KEYS = ['gender', 'hair', 'outfit', 'top', 'bottom', 'hat', 'cape', 'tail', 'shoes', 'necklace', 'transform'];
const id60 = (v) => (typeof v === 'string' ? v.slice(0, 60) : null);
function wearOf(w) {
  if (!w || typeof w !== 'object' || !w.look || typeof w.look !== 'object') return null;
  const o = {}; for (const k of WEAR_KEYS) if (id60(w.look[k])) o[k] = id60(w.look[k]);
  const modes = w.look.transformationModes; if (modes && typeof modes === 'object') { const m = Object.fromEntries(Object.entries(modes).slice(0, 10).filter(([, v]) => id60(v)).map(([k, v]) => [k.slice(0, 40), id60(v)])); if (Object.keys(m).length) o.modes = m; }
  if (id60(w.transformation)) o.shown = id60(w.transformation);
  if (Array.isArray(w.parts)) o.parts = w.parts.filter((p) => id60(p)).slice(0, 20).map(id60);
  return o;
}
// (313 ㅁ, 검토 docs/render-scale-and-house-lag-20261114 4절) how heavy the screen was: fps, a frame's JS ms, the pixels drawn
// (canvas, its pixel ratio), the quality tier, the GPU's name -- what the browser said, bounded, nothing else
const num = (v, hi) => (Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= hi ? Math.round(Number(v) * 10) / 10 : null);
function perfOf(p, fps) {
  if (!p || typeof p !== 'object') return fps == null ? null : { fps: num(fps, 1000) };
  return { fps: num(p.fps ?? fps, 1000), jsMs: num(p.jsMs, 10000), px: /^\d{1,5}x\d{1,5}$/.test(String(p.px)) ? String(p.px) : null, pixelRatio: num(p.pixelRatio, 8), quality: num(p.quality, 9), gpu: typeof p.gpu === 'string' ? p.gpu.slice(0, 120) : null };
}
// (결정 312 기기 점검) the check's numbers for the log line -- bounded, what the browser said
function checkOf(k) {
  if (!k || typeof k !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : null); const sc = k.screen && typeof k.screen === 'object' ? k.screen : {};
  return { gpu: str(k.gpu, 120), webgl2: k.webgl2 === true, texUnits: num(k.maxTextureUnits, 1000), texSize: num(k.maxTextureSize, 100000), cores: num(k.cores, 1000), memGb: num(k.deviceMemory, 1000), heapMb: num(k.jsHeapMb, 100000),
    screen: num(sc.w, 100000) && num(sc.h, 100000) ? `${num(sc.w, 100000)}x${num(sc.h, 100000)}@${num(sc.dpr, 8)}` : null, touch: k.touch === true, quality: num(k.quality, 9), rapier: typeof k.rapier === 'boolean' ? k.rapier : null,
    rows: Array.isArray(k.rows) ? k.rows.slice(0, 5).map((w) => (w?.fail === true ? { place: str(w.place, 12), fail: true } : { place: str(w?.place, 12), stand: num(w?.stand?.fps, 1000), walk: num(w?.walk?.fps, 1000), walkMin: num(w?.walk?.min, 1000), long: num((w?.stand?.over50 || 0) + (w?.walk?.over50 || 0), 100000), shake: num(w?.walk?.shake, 1000) })) : null, /* (결정 327: the five places) */
    tiers: num(k.tierChanges, 100), stopped: k.stopped === true,
    fpsAvg: num(k.fpsAvg, 1000), fpsMin: num(k.fpsMin, 1000), over50: num(k.over50, 100000), loading: k.loading && typeof k.loading === 'object' ? Object.fromEntries(Object.entries(k.loading).slice(0, 8).map(([a, v]) => [String(a).slice(0, 20), num(v, 1e7)])) : null };
}
// (1.10.462 결정 169) the administrator's and 「관리자 취급」 accounts' records (지시) -- the others are users' (제보)
const isOwner = (i) => i.by?.owner === true || (i.by?.id || 'admin') === 'admin';
function logLine(event, i, shot = null) {
  const c = i.ctx || {}; const s = c.island || {}; const d = c.device || {};
  return `[issue] ${JSON.stringify({
    event, id: i.id, at: new Date(i.at).toISOString(), version: i.version, kind: i.kind, status: i.status, who: isOwner(i) ? 'owner' : 'user', by: event === 'reply' ? '' : i.by?.label || '', ...(event === 'reply' ? { reply: i.reply || '' } : {}), /* (1.10.462: who; a reply's line without the name) */
    screen: c.screen || null, space: s.space || null, x: s.x ?? null, z: s.z ?? null, season: s.season || null, time: s.time || null, quality: s.quality ?? null, camera: s.camera || null,
    device: d.w ? `${d.touch ? 'phone' : 'pc'} ${d.w}x${d.h}${num(d.vh, 10000) ? ` vh${num(d.vh, 10000)}` : ''}` : null, /* (1.10.322: its 100vh, measured) */
    perf: perfOf(c.perf, c.fps), /* (313 ㅁ) */
    text: String(i.text || '').replace(/\s*\n\s*/g, ' ').slice(0, 1000),
    error: c.errors?.length ? String(c.errors[0].text || '').split('\n')[0].slice(0, 300) : null,
    ...(i.kind === 'device' ? { check: checkOf(c.check) } : {}), /* (312) */
    wear: wearOf(c.wear), hasShot: Boolean(i.hasShot), shot,
  })}`;
}

// 문제 기록 2회차 (사용자 2026-10-21 「사진도 서버 로그에」): the log line carries a link to the record's picture instead of
// the picture -- signed with the server's own key (HMAC-SHA256 of id and expiry), good for LINK_DAYS, the one JPEG and
// nothing else, no sign-in. A wrong or old signature is a 404 like a missing picture.
const LINK_DAYS = 7;
const shotSig = (key, id, exp) => crypto.createHmac('sha256', key).update(`${id}.${exp}`).digest('hex').slice(0, 32);
function shotLink(key, id, now) { const exp = Math.floor(now / 1000) + LINK_DAYS * 86400; return `/api/issues/shot/${id}?exp=${exp}&sig=${shotSig(key, id, exp)}`; }
function shotLinkOk(key, id, exp, sig, now) {
  if (!/^[\w-]{1,64}$/.test(String(id)) || !/^\d{9,12}$/.test(String(exp)) || !/^[0-9a-f]{32}$/.test(String(sig)) || Number(exp) * 1000 < now) return false;
  const want = Buffer.from(shotSig(key, id, exp)); const got = Buffer.from(String(sig)); return want.length === got.length && crypto.timingSafeEqual(want, got);
}

module.exports = { isOwner, SHOT_DAYS, KEEP_DAYS, LINK_DAYS, tidy, logLine, shotLink, shotLinkOk };
