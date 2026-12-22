'use strict';
// 583 부적록 입장권 (the sister game's own paper, 입장권.md): who an islander is, told to 부적록 without the password -- a signed ticket a minute
// long, and a 「나가기 알림」 when a password changes or an account is stopped. Ed25519 by node's own crypto; the signing key made by the
// server itself and kept in the database, only its public half shown. The secret behind the account numbers (sub) is apart from it and never
// changes: another one and everybody there loses their character.
const crypto = require('node:crypto');

const LIFE_S = 60; const OLD_MS = 10 * 60 * 1000; /* (a key changed: its public half shown this much longer) */
const STATE = /^[A-Za-z0-9_-]{43}$/;
const WAITS = [60e3, 10 * 60e3, 60 * 60e3, ...Array(30).fill(24 * 60 * 60e3)]; /* (a notice with no answer: again after a minute, ten, an hour, then daily for thirty days -- a login there in daily use never runs out by itself) */
const b64u = (x) => Buffer.from(x).toString('base64url');

const newSecret = () => b64u(crypto.randomBytes(32));
function newKey(at) { const { x, d } = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'jwk' }); return { kid: `k${b64u(crypto.createHash('sha256').update(x).digest()).slice(0, 15)}`, x, d, at }; }
// keys: [the one in use, ...public halves on their way out]; `leaked`: those out at once
const turned = (keys, at, leaked = false) => { const [{ kid, x }, ...old] = keys; return [newKey(at), ...(leaked ? [] : [{ kid, x, until: at + OLD_MS }, ...old.filter((k) => k.until > at)])]; };
const publicKeys = (keys, at) => keys.filter((k) => !k.until || k.until > at).map(({ kid, x }) => ({ kty: 'OKP', crv: 'Ed25519', kid, x }));

const subOf = (secret, id) => b64u(crypto.createHmac('sha256', secret).update(id).digest());
function seal(typ, { kid, x, d }, body) {
  const text = `${b64u(JSON.stringify({ alg: 'EdDSA', typ, kid }))}.${b64u(JSON.stringify(body))}`;
  return `${text}.${b64u(crypto.sign(null, Buffer.from(text), crypto.createPrivateKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x, d } })))}`;
}
const ticket = (key, { sub, name, state, at, jti = b64u(crypto.randomBytes(16)) }) => { const iat = Math.floor(at / 1000); return seal('bujeok-ticket', key, { v: 1, iss: 'island', aud: 'bujeokrok', sub, name: [...name].slice(0, 24).join(''), iat, exp: iat + LIFE_S, jti, state }); };
const notice = (key, { sub, iat }) => seal('bujeok-logout', key, { v: 1, iss: 'island', aud: 'bujeokrok', sub, iat }); /* (the same words each time it is sent again) */

module.exports = { STATE, OLD_MS, WAITS, newSecret, newKey, turned, publicKeys, subOf, ticket, notice };
