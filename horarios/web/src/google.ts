// Google en el navegador: sesión, proyectos de horarios en Drive y cuestionario de aspiración horaria.
// Usa el mismo cliente y el mismo permiso que el resto de Gestionado (drive.file: solo ve lo que Gestionado creó).
// El ID de cliente es público por diseño; acá no hay ni debe haber ningún secreto.
import type { Project } from './modelo';

const CLIENT_ID = '18740301115-uk8ads2rrp5r5vqmijbk03ijjng5mk5b.apps.googleusercontent.com', ROOT = 'Gestionado Archivos';
const SCOPE = 'https://www.googleapis.com/auth/drive.file', DRIVE = 'https://www.googleapis.com/drive/v3', UPLOAD = 'https://www.googleapis.com/upload/drive/v3', SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const FOLDER = 'application/vnd.google-apps.folder', SHEET = 'application/vnd.google-apps.spreadsheet';
interface TokenClient { requestAccessToken(o: { prompt: string }): void }
declare const google: { accounts: { oauth2: { initTokenClient(o: { client_id: string; scope: string; callback(r: { access_token?: string; expires_in?: string }): void; error_callback(): void }): TokenClient } } };

let tok = '', exp = 0, client: TokenClient | null = null, rootCache: Promise<{ id: string; settings: Record<string, string> }> | null = null;
export const connected = () => Boolean(tok) && Date.now() < exp;
export const remembered = () => { try { return localStorage.getItem('gst_google') === '1'; } catch { return false; } };
const loadGis = () => new Promise<boolean>((res) => {
  if (typeof google !== 'undefined' && google.accounts) return res(true);
  const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s);
});
export async function connect(interactive: boolean): Promise<boolean> {
  if (connected()) return true; if (!(await loadGis())) return false;
  const ok = await new Promise<boolean>((resolve) => { try {
    client ||= google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPE, error_callback: () => resolve(false),
      callback: (r) => { if (r && r.access_token) { tok = r.access_token; exp = Date.now() + (parseInt(r.expires_in || '3600', 10) || 3600) * 1000 - 60000; resolve(true); } else resolve(false); } });
    client.requestAccessToken({ prompt: interactive ? '' : 'none' });
  } catch { resolve(false); } });
  if (ok) try { localStorage.setItem('gst_google', '1'); } catch { /* sin almacenamiento */ }
  return ok;
}
async function api<T = Record<string, unknown>>(url: string, opts: { method?: string; body?: unknown; raw?: string } = {}): Promise<T> {
  if (!connected() && !(await connect(false))) throw new Error('La sesión de Google venció. Volvé a conectar.');
  const r = await fetch(url, { method: opts.method || 'GET', headers: { Authorization: 'Bearer ' + tok, ...(opts.body || opts.raw ? { 'Content-Type': 'application/json' } : {}) }, body: opts.raw ?? (opts.body ? JSON.stringify(opts.body) : undefined) });
  if (r.status === 401) { tok = ''; throw new Error('La sesión de Google venció. Volvé a conectar.'); }
  const text = await r.text(); let j: { error?: { message?: string } } = {}; try { j = text ? JSON.parse(text) : {}; } catch { throw new Error(`Google respondió ${r.status}`); }
  if (!r.ok || j.error) throw new Error((j.error && j.error.message) || `Google respondió ${r.status}`);
  return j as T;
}
const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
interface File { id: string; name: string; description?: string; modifiedTime?: string; appProperties?: Record<string, string> }
const list = (query: string, fields: string) => api<{ files?: File[] }>(`${DRIVE}/files?q=${encodeURIComponent(query + ' and trashed=false')}&fields=${encodeURIComponent(`files(${fields})`)}&pageSize=200&orderBy=modifiedTime desc`).then((j) => j.files || []);
const create = (body: Record<string, unknown>) => api<File>(`${DRIVE}/files?fields=id,name`, { method: 'POST', body });
const parse = (s: string | undefined) => { try { return (JSON.parse(s || '{}') || {}) as Record<string, string>; } catch { return {}; } };

export const user = () => api<{ user: { displayName: string; emailAddress: string } }>(`${DRIVE}/about?fields=user(displayName,emailAddress)`).then((j) => j.user);
/** Carpeta «Gestionado Archivos»: la misma que usa el panel. Su descripción guarda el conector instalado. */
function root() {
  rootCache ||= (async () => {
    const f = (await list(`name='${q(ROOT)}' and mimeType='${FOLDER}' and appProperties has { key='gst' and value='root' }`, 'id,name,description'))[0] || await create({ name: ROOT, mimeType: FOLDER, appProperties: { gst: 'root' } });
    return { id: f.id, settings: parse(f.description) };
  })(); rootCache.catch(() => { rootCache = null; }); return rootCache;
}
async function folder(name: string, tag: string) { const r = await root(); return (await list(`'${r.id}' in parents and mimeType='${FOLDER}' and appProperties has { key='gst' and value='${tag}' } and name='${q(name)}'`, 'id,name'))[0] || create({ name, mimeType: FOLDER, parents: [r.id], appProperties: { gst: tag } }); }
/** Identificador del conector (Apps Script) que se instaló desde el panel, o null si todavía no hay. */
export const connector = async () => { const d = (await root()).settings.dep; return d && /^[\w-]{20,}$/.test(d) ? d : null; };

// ---------- proyectos de horarios ----------
export interface DriveItem { id: string; name: string; modified: string }
export const driveList = async (): Promise<DriveItem[]> => (await list(`mimeType='application/json' and appProperties has { key='gst' and value='h' }`, 'id,name,modifiedTime')).map((f) => ({ id: f.id, name: f.name.replace(/\.json$/, ''), modified: f.modifiedTime || '' }));
export const driveOpen = (id: string) => api<unknown>(`${DRIVE}/files/${encodeURIComponent(id)}?alt=media`);
/** Guarda el proyecto en «Gestionado Archivos/Horarios». Devuelve el id del archivo. */
export async function driveSave(p: Project): Promise<string> {
  const name = (p.name || 'Horario') + '.json';
  let id = (await list(`mimeType='application/json' and appProperties has { key='gst' and value='h' } and appProperties has { key='pid' and value='${q(p.id)}' }`, 'id'))[0]?.id;
  if (!id) id = (await create({ name, mimeType: 'application/json', parents: [(await folder('Horarios', 'hf')).id], appProperties: { gst: 'h', pid: p.id } })).id;
  else await api(`${DRIVE}/files/${id}?fields=id`, { method: 'PATCH', body: { name } });
  await api(`${UPLOAD}/files/${id}?uploadType=media&fields=id`, { method: 'PATCH', raw: JSON.stringify(p) });
  return id;
}
/** Enlace de solo lectura: lo sirve el conector, y solo si el proyecto guardado está marcado como publicado. */
export const publicLink = (dep: string, file: string) => new URL(`./?d=${dep}&v=${file}`, location.href).href;
export async function fetchPublic(dep: string, file: string): Promise<unknown> {
  if (!/^[\w-]{20,}$/.test(dep) || !/^[\w-]{10,80}$/.test(file)) throw new Error('El enlace no es válido.');
  let j: { ok?: boolean; error?: string; project?: unknown };
  try { j = await (await fetch(`https://script.google.com/macros/s/${dep}/exec`, { method: 'POST', body: JSON.stringify({ a: 'horario', f: file }), redirect: 'follow' })).json(); } catch { throw new Error('No pudimos conectar. Revisá tu conexión e intentá de nuevo.'); }
  if (!j.ok || !j.project) throw new Error(j.error === 'Acción desconocida.' ? 'El centro tiene que actualizar su conector para compartir horarios.' : j.error || 'Este horario no está publicado.');
  return j.project;
}

// ---------- aspiración horaria: un cuestionario de Gestionado ----------
export interface SurveyField { id: string; label: string; type: string; required: boolean; options?: string[]; days?: string[]; periods?: { name: string; start: string; end: string }[] }
const range = (name: string, a1: string) => encodeURIComponent(`'${name}'!${a1}`);
/** Crea el cuestionario (una hoja de cálculo con sus respuestas) en el proyecto «Secretaría» del panel. */
export async function surveyCreate(p: Project): Promise<string> {
  const fields: SurveyField[] = [
    { id: 'c1', label: 'Docente', type: 'select', required: true, options: [...new Set(p.teachers.map((t) => t.name.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')) },
    { id: 'c2', label: 'Correo electrónico', type: 'email', required: false },
    { id: 'c3', label: 'Disponibilidad', type: 'horario', required: true, days: p.days.map((d) => d.name), periods: p.periods.map((x) => ({ ...x })) },
    { id: 'c4', label: '¿Cuántos módulos seguidos podés dar como máximo? (opcional)', type: 'number', required: false },
    { id: 'c5', label: 'Observaciones', type: 'textarea', required: false }];
  const meta = { type: 'form', title: 'Aspiración horaria · ' + (p.name || 'Horario'), status: 'open', config: { fields },
    description: 'Elegí tu nombre y marcá en la grilla cuándo podés dar clase. Tocá cada módulo para cambiar entre «puedo», «prefiero que no» y «no puedo». Si respondés más de una vez, vale la última.' };
  const f = await create({ name: meta.title, mimeType: SHEET, parents: [(await folder('Secretaría', 'p')).id], appProperties: { gst: 'm', type: 'form', status: 'open' } });
  await api(`${SHEETS}/${f.id}:batchUpdate`, { method: 'POST', body: { requests: [{ updateSheetProperties: { properties: { sheetId: 0, title: 'Respuestas' }, fields: 'title' } }, { addSheet: { properties: { title: '_gestionado', hidden: true } } }] } });
  await api(`${SHEETS}/${f.id}/values/${range('_gestionado', 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: [[JSON.stringify(meta)]] } });
  await api(`${SHEETS}/${f.id}/values/${range('Respuestas', 'A1')}?valueInputOption=RAW`, { method: 'PUT', body: { values: [['Fecha de registro', ...fields.map((x) => x.label)]] } });
  return f.id;
}
export const surveyLink = (dep: string, id: string) => new URL(`../../r/?d=${dep}&m=${id}`, location.href).href;
export const surveySheet = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
export async function surveyRead(id: string): Promise<{ fields: SurveyField[]; rows: string[][] }> {
  const [cell, data] = await Promise.all([api<{ values?: string[][] }>(`${SHEETS}/${id}/values/${range('_gestionado', 'A1')}`), api<{ values?: string[][] }>(`${SHEETS}/${id}/values/${range('Respuestas', 'A:ZZ')}`)]);
  let meta: { config?: { fields?: SurveyField[] } } = {}; try { meta = JSON.parse(cell.values?.[0]?.[0] || '{}'); } catch { /* se informa abajo */ }
  if (!meta.config?.fields) throw new Error('No encontramos el cuestionario. ¿Se borró la hoja?');
  return { fields: meta.config.fields, rows: (data.values || []).slice(1) };
}
