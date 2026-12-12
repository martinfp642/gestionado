const path = require('path');
const fs = require('fs');
// Carga mínima de .env (sin dependencias)
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const cfg = {
  port: Number(process.env.PORT || 3000),
  baseUrl: (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  secret: process.env.SECRET || '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  tz: process.env.TZ_NAME || 'America/Montevideo',
  dataDir: path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')),
  rootFolderName: 'Gestionado Archivos',
};
cfg.googleMode = Boolean(cfg.googleClientId && cfg.googleClientSecret);
cfg.devLogin = !cfg.googleMode && process.env.DEV_LOGIN === '1';
if (cfg.googleMode && cfg.secret.length < 32) {
  throw new Error('SECRET debe tener al menos 32 caracteres cuando se usa Google.');
}
if (!cfg.secret) cfg.secret = 'solo-para-desarrollo-local-no-usar-en-produccion';
cfg.secure = cfg.baseUrl.startsWith('https://');
fs.mkdirSync(cfg.dataDir, { recursive: true });
module.exports = cfg;
