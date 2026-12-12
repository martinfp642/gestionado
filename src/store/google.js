// Almacenamiento en el Drive del usuario. Con el permiso drive.file la plataforma
// solo ve los archivos que ella misma creó: el resto del Drive queda fuera de su alcance.
const { api } = require('../google');
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const FOLDER = 'application/vnd.google-apps.folder';
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

module.exports = {
  async findOrCreateFolder(userId, name, parentId) {
    const q = `name = '${esc(name)}' and mimeType = '${FOLDER}' and trashed = false` + (parentId ? ` and '${esc(parentId)}' in parents` : '');
    const found = await api(userId, 'GET', `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`);
    if (found.files && found.files.length) return found.files[0].id;
    return this.createFolder(userId, name, parentId);
  },
  async createFolder(userId, name, parentId) {
    const f = await api(userId, 'POST', `${DRIVE}?fields=id`, { name, mimeType: FOLDER, ...(parentId ? { parents: [parentId] } : {}) });
    return f.id;
  },
  async createSheet(userId, folderId, name, headers) {
    const f = await api(userId, 'POST', `${DRIVE}?fields=id`, { name, mimeType: 'application/vnd.google-apps.spreadsheet', parents: [folderId] });
    if (headers && headers.length) await this.appendRows(userId, f.id, [headers]);
    return f.id;
  },
  // RAW: los valores se guardan como texto, nunca se interpretan como fórmulas.
  async appendRows(userId, sheetId, rows) {
    await api(userId, 'POST', `${SHEETS}/${sheetId}/values/A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: rows });
  },
  async readRows(userId, sheetId) {
    const j = await api(userId, 'GET', `${SHEETS}/${sheetId}/values/A:ZZ`);
    return j.values || [];
  },
  async writeRows(userId, sheetId, rows) {
    await api(userId, 'POST', `${SHEETS}/${sheetId}/values/A:ZZ:clear`, {});
    await api(userId, 'PUT', `${SHEETS}/${sheetId}/values/A1?valueInputOption=RAW`, { values: rows });
  },
  folderUrl: (id) => `https://drive.google.com/drive/folders/${id}`,
  sheetUrl: (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`,
};
