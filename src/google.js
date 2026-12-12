// Cliente mínimo de las APIs de Google (OAuth, Drive, Sheets, Gmail) usando fetch.
const cfg = require('./config');
const db = require('./db');
const { encrypt, decrypt } = require('./crypto');

const SCOPES = {
  base: ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/drive.file'],
  gmail: 'https://www.googleapis.com/auth/gmail.send',
};
const redirectUri = () => cfg.baseUrl + '/auth/google/callback';

function authUrl(state, { gmail = false } = {}) {
  const p = new URLSearchParams({
    client_id: cfg.googleClientId, redirect_uri: redirectUri(), response_type: 'code',
    scope: [...SCOPES.base, ...(gmail ? [SCOPES.gmail] : [])].join(' '),
    access_type: 'offline', include_granted_scopes: 'true', prompt: 'consent', state,
  });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + p;
}
async function tokenRequest(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.googleClientId, client_secret: cfg.googleClientSecret, ...params }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error('Google OAuth: ' + (j.error_description || j.error || r.status));
  return j;
}
const exchangeCode = (code) => tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() });
async function userInfo(accessToken) {
  const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: 'Bearer ' + accessToken } });
  if (!r.ok) throw new Error('No se pudo leer el perfil de Google');
  return r.json();
}

// Access tokens en memoria; el refresh token vive cifrado en la base.
const cache = new Map();
async function accessToken(userId) {
  const c = cache.get(userId);
  if (c && c.exp > Date.now() + 60000) return c.token;
  const u = db.get('SELECT refresh_token FROM users WHERE id = ?', userId);
  const refresh = u && u.refresh_token && decrypt(u.refresh_token, 'refresh');
  if (!refresh) throw Object.assign(new Error('La cuenta de Google no está conectada. Iniciá sesión de nuevo.'), { reauth: true });
  const j = await tokenRequest({ refresh_token: refresh, grant_type: 'refresh_token' });
  cache.set(userId, { token: j.access_token, exp: Date.now() + j.expires_in * 1000 });
  return j.access_token;
}
function saveTokens(userId, tokens) {
  if (tokens.refresh_token) db.run('UPDATE users SET refresh_token = ? WHERE id = ?', encrypt(tokens.refresh_token, 'refresh'), userId);
  if (tokens.scope) db.run('UPDATE users SET scopes = ? WHERE id = ?', tokens.scope, userId);
  if (tokens.access_token) cache.set(userId, { token: tokens.access_token, exp: Date.now() + (tokens.expires_in || 3000) * 1000 });
}
async function api(userId, method, url, body) {
  const r = await fetch(url, {
    method,
    headers: { authorization: 'Bearer ' + (await accessToken(userId)), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  const j = text ? JSON.parse(text) : {};
  if (!r.ok) throw new Error(`Google API ${r.status}: ${(j.error && j.error.message) || text.slice(0, 200)}`);
  return j;
}
module.exports = { SCOPES, authUrl, exchangeCode, userInfo, saveTokens, api };
