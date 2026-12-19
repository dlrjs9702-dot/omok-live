const { test, expect } = require('@playwright/test');
const fs = require('node:fs'); const path = require('node:path'); const { execFileSync } = require('node:child_process');
const { shopper } = require('./skin-support');
/* 501 A: a motion's video for review -- each one held on my character, the camera in front of him 45 degrees round, the game's clock slowed
   (SCALE, 0.25 = four times slower), one webm a motion trimmed to start where it does. Run by tools/motion-video.sh only (MOTION_VIDEO set);
   MOTIONS a list of clips (`stand` = no clip held, the idle as the game plays it), QUERY added to the page's address (body=211), GAME_S the
   game seconds each, OUT the folder */
const ON = Boolean(process.env.MOTION_VIDEO);
const MOTIONS = (process.env.MOTIONS || 'idle,walk,run,sitIdle,pickup,fishCast,netSwing,wave,heartHands,dance,stand').split(',').filter(Boolean);
const VIEWS = (process.env.VIEWS || 'front45,side').split(',').filter(Boolean); const SCALE = Number(process.env.SCALE || 0.25); const GAME_S = Number(process.env.GAME_S || 4); const OUT = path.resolve(process.env.OUT || '../work/motion-video');
const FFMPEG = (() => { const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'); try { const d = fs.readdirSync(root).find((n) => n.startsWith('ffmpeg')); return d ? path.join(root, d, fs.readdirSync(path.join(root, d)).find((n) => n.startsWith('ffmpeg'))) : null; } catch { return null; } })();
test.skip(!ON, 'tools/motion-video.sh');
test('motion video', async ({ browser, request }, info) => {
  test.setTimeout(60000 + MOTIONS.length * 150000);
  fs.mkdirSync(OUT, { recursive: true });
  process.env.VIDEO_DIR = path.join(OUT, 'raw'); /* (shopper records its context there -- a guest's login is the tab's own, so one a motion) */
  for (const m of MOTIONS) for (const view of VIEWS) {
    const t0 = Date.now(); const { page, context: ctx } = await shopper(browser, request, `동작${m}`.slice(0, 20), 0, 'male'); await page.evaluate(() => { localStorage.removeItem('gc.testClassic'); localStorage.setItem('gc.view.out', 'third'); }); /* (the third person: in the first he faces where the camera looks) */
    const url = new URL(page.url()); for (const kv of (process.env.QUERY || '').split('&').filter(Boolean)) { const [k, v = ''] = kv.split('='); url.searchParams.set(k, v); } await page.goto(url.toString());
    await expect.poll(() => page.evaluate(() => window.PlazaDebug()?.running), { timeout: 60000 }).toBe(true);
    if (/body=211/.test(process.env.QUERY || '')) await expect.poll(() => page.evaluate(() => window.PlazaDebug().body211().url || ''), { timeout: 40000 }).toContain('player211'); /* (the new body in before the camera starts) */
    await page.waitForTimeout(4000);
    /* (총괄 12-19: weather off, the HUD hidden, the body over half the screen, a nose on the game's front; 45 degrees in front and the side) */
    await page.evaluate(() => { const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; /* (the scene's canvas: every sibling on its way up to the page hidden) */
      for (let n = cv; n && n !== document.body; n = n.parentElement) for (const s of n.parentElement?.children || []) if (s !== n) s.style.visibility = 'hidden'; });
    /* (총괄 12-19 두 번째: the camera in front of his face -- a held action turns him to the camera's back, so the body first, then the camera
       put by where he faces: the camera stands on camYaw's own side (camFront measured), so camYaw = his yaw + 45° or 90°) */
    await page.evaluate(([s, k, z]) => { const d = window.PlazaDebug(); d.setWeather('clear'); d.xmasSnow?.('none'); d.faceYaw(0); d.zoomTo(z); d.noseMark(); d.clockScale(k); if (s !== 'stand') d.body211(s, 1); }, [m, SCALE, Number(process.env.ZOOM || 2.6)]);
    await page.waitForTimeout(300);
    await page.evaluate(([v, p]) => { const d = window.PlazaDebug(); d.setCamYaw(d.body211().yaw + (v === 'side' ? Math.PI / 2 : Math.PI / 4)); if (p != null) d.setCamPitch(p); }, [view, process.env.PITCH ? Number(process.env.PITCH) : null]);
    await page.waitForTimeout(400); console.log('CAMFRONT', m, view, JSON.stringify(await page.evaluate(() => ({ ...window.PlazaDebug().body211(), toesToCam: window.PlazaDebug().toesToCam() })))); const from = (Date.now() - t0) / 1000;
    await page.waitForTimeout((m === 'stand' ? 20 : GAME_S) / SCALE * 1000);
    const video = page.video(); await ctx.close(); const src = await video.path(); const dst = path.join(OUT, `${m}-${view}.webm`);
    if (FFMPEG) execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-ss', from.toFixed(2), '-i', src, '-c:v', 'vp8', '-b:v', '1M', '-an', dst]); else fs.copyFileSync(src, dst);
    fs.rmSync(src, { force: true }); console.log('VIDEO', m, view, dst);
  }
});
