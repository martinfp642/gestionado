// Modo local de prueba: imita Drive con carpetas y archivos JSON dentro de DATA_DIR/drive.
const fs = require('fs');
const path = require('path');
const cfg = require('../config');
const root = path.join(cfg.dataDir, 'drive');
const clean = (s) => String(s).replace(/[\/\\:*?"<>|\x00-\x1f]/g, '-').trim().slice(0, 100) || 'sin-nombre';
const abs = (userId, id) => {
  const p = path.resolve(root, String(userId), id || '.');
  if (!p.startsWith(path.resolve(root, String(userId)))) throw new Error('Ruta inválida');
  return p;
};
module.exports = {
  async findOrCreateFolder(userId, name, parentId) {
    const id = path.join(parentId || '', clean(name));
    fs.mkdirSync(abs(userId, id), { recursive: true });
    return id;
  },
  async createFolder(userId, name, parentId) {
    let id = path.join(parentId || '', clean(name)), n = 1;
    while (fs.existsSync(abs(userId, id))) id = path.join(parentId || '', `${clean(name)} (${++n})`);
    fs.mkdirSync(abs(userId, id), { recursive: true });
    return id;
  },
  async createSheet(userId, folderId, name, headers) {
    let id = path.join(folderId, clean(name) + '.json'), n = 1;
    while (fs.existsSync(abs(userId, id))) id = path.join(folderId, `${clean(name)} (${++n}).json`);
    fs.writeFileSync(abs(userId, id), JSON.stringify(headers && headers.length ? [headers] : []));
    return id;
  },
  async appendRows(userId, sheetId, rows) {
    const f = abs(userId, sheetId);
    fs.writeFileSync(f, JSON.stringify([...JSON.parse(fs.readFileSync(f, 'utf8')), ...rows]));
  },
  async readRows(userId, sheetId) { return JSON.parse(fs.readFileSync(abs(userId, sheetId), 'utf8')); },
  async writeRows(userId, sheetId, rows) { fs.writeFileSync(abs(userId, sheetId), JSON.stringify(rows)); },
  folderUrl: () => null,
  sheetUrl: () => null,
};
