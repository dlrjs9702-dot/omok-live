'use strict';
// 583 부적록 입장권 (lib/bujeok.js): an islander into 부적록 by the island's own account, in the same window. It sends them here with its mark
// (#state=); logged in already (this tab, or this device kept logged in) → a ticket and straight back, else the login first. The password
// stays with the island, and no game session is made or ended. Where to go back is the server's own setting, never this address's.
(() => {
  const byId = (id) => document.getElementById(id); const home = document.body.dataset.home;
  const state = new URLSearchParams(location.hash.slice(1)).get('state') || '';
  const read = (store, key) => { try { return window[store].getItem(key) || ''; } catch { return ''; } };
  let held = read('sessionStorage', 'gc.account');
  const hold = (token) => { held = token; try { if (token) sessionStorage.setItem('gc.account', token); else sessionStorage.removeItem('gc.account'); } catch {} };
  const back = (why) => location.replace(`${home}#no=${why}`);
  const show = (login) => { byId('wait').hidden = login; byId('login').hidden = !login; if (login) byId('loginId').focus(); };
  async function api(path, body, headers = {}) {
    let res; try { res = await fetch(path, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); } catch { throw Object.assign(new Error('서버에 연결하지 못했어요.'), { status: 0 }); }
    const data = await res.json().catch(() => ({})); if (!res.ok) throw Object.assign(new Error(data.message || '잠시 후 다시 시도해 주세요.'), { status: res.status, code: data.error });
    return data;
  }
  const NO = { NO_LOGIN_ID: 'guest', ACCOUNT_CLOSED: 'closed', PENDING: 'closed', REVOKED: 'closed' };
  // true: on the way back (a ticket, or a reason); false: the login is no longer good
  async function go() {
    try { location.replace((await api('/api/bujeok/ticket', { state }, { 'X-Account-Token': held })).to); return true; } catch (err) { if (err.status === 401) { hold(''); return false; } back(NO[err.code] || 'later'); return true; }
  }
  async function start() {
    if (!/^[A-Za-z0-9_-]{43}$/.test(state)) return back('later');
    if (held && await go()) return;
    const device = read('localStorage', 'gc.autoLogin') === '1' && read('localStorage', 'gc.messengerDevice'); /* (자동 로그인 on, as the island's own first screen asks) */
    if (device) { try { hold((await api('/api/account/device-login', {}, { 'X-Messenger-Device': device })).accountToken); if (await go()) return; } catch (err) { if (err.status !== 401 && err.status !== 403) return back('later'); } }
    show(true);
  }
  byId('back').addEventListener('click', () => back('cancel'));
  byId('login').addEventListener('submit', async (event) => {
    event.preventDefault(); byId('enter').disabled = true; byId('why').textContent = '';
    try { hold((await api('/api/account/login', { loginId: byId('loginId').value, password: byId('loginPw').value })).accountToken); byId('loginPw').value = ''; show(false); if (!await go()) show(true); }
    catch (err) { if (NO[err.code]) back(NO[err.code]); else byId('why').textContent = err.message; } finally { byId('enter').disabled = false; }
  });
  start();
})();
