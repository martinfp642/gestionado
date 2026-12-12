const cfg = require('./config');
const db = require('./db');
const store = require('./store');
const { randomCode } = require('./crypto');

const FIELD_TYPES = {
  text: 'Texto corto', textarea: 'Texto largo', email: 'Correo electrónico', tel: 'Teléfono',
  number: 'Número', date: 'Fecha', select: 'Lista desplegable', radio: 'Opción única', checkbox: 'Casilla de aceptación',
};
const TYPE_META = {
  form: { label: 'Formulario', icon: 'forms', color: 'primary', path: 'f' },
  turnos: { label: 'Agenda de turnos', icon: 'calendar-time', color: 'primary', path: 't' },
  votacion: { label: 'Votación', icon: 'checkbox', color: 'primary', path: 'v' },
};
const STATUS = {
  draft: { label: 'Borrador', color: 'secondary' }, open: { label: 'Abierto', color: 'green' }, closed: { label: 'Cerrado', color: 'red' },
};

function nowStamp() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: cfg.tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
function dayLabel(iso, long = true) {
  const d = new Date(iso + 'T12:00:00Z');
  const s = new Intl.DateTimeFormat('es-UY', { timeZone: 'UTC', weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short' }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const str = (v, max = 2000) => String(v == null ? '' : v).trim().slice(0, max);
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// Limpia la definición de campos que arma el constructor de formularios
function sanitizeFields(json) {
  let arr; try { arr = JSON.parse(json); } catch { arr = []; }
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 40).map((f, i) => ({
    id: 'c' + (i + 1),
    label: str(f.label, 200),
    type: FIELD_TYPES[f.type] ? f.type : 'text',
    required: Boolean(f.required),
    options: list(f.options).map((o) => str(o, 200)).filter(Boolean).slice(0, 50),
  })).filter((f) => f.label);
}
// Valida las respuestas contra la definición. Devuelve valores en el orden de los campos.
function validateAnswers(fields, body) {
  const values = [], errors = {};
  for (const f of fields) {
    let v = str(body[f.id], f.type === 'textarea' ? 5000 : 500);
    if (f.type === 'checkbox') v = body[f.id] ? 'Sí' : '';
    if (!v) { if (f.required) errors[f.id] = 'Este dato es obligatorio.'; values.push(f.type === 'checkbox' ? 'No' : ''); continue; }
    if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errors[f.id] = 'El correo no parece válido.';
    if (f.type === 'number' && !/^-?\d+([.,]\d+)?$/.test(v)) errors[f.id] = 'Ingresá un número.';
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errors[f.id] = 'Fecha inválida.';
    if ((f.type === 'select' || f.type === 'radio') && !f.options.includes(v)) errors[f.id] = 'Elegí una de las opciones.';
    values.push(v);
  }
  return { values, errors };
}
function sheetHeaders(mod) {
  const labels = (mod.config.fields || []).map((f) => f.label);
  return mod.type === 'turnos' ? ['Fecha de registro', 'Código', 'Día', 'Hora', ...labels] : ['Fecha de registro', ...labels];
}

// ---- Turnos ----
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const toHHMM = (min) => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
function slotTimes(c) {
  const out = [], step = Math.max(5, Number(c.slotMinutes) || 15);
  for (const r of c.ranges || []) for (let t = toMin(r.from); t + step <= toMin(r.to); t += step) out.push(toHHMM(t));
  return [...new Set(out)].sort();
}
function turnosState(mod) {
  const c = mod.config, times = slotTimes(c), cap = Math.max(1, Number(c.capacity) || 1);
  const taken = Object.fromEntries(db.all('SELECT slot, COUNT(*) n FROM bookings WHERE module_id = ? GROUP BY slot', mod.id).map((r) => [r.slot, r.n]));
  const days = (c.dates || []).map((date) => {
    const slots = times.map((time) => { const used = taken[`${date} ${time}`] || 0; return { time, used, free: Math.max(0, cap - used) }; });
    return { date, label: dayLabel(date), short: dayLabel(date, false), slots, used: slots.reduce((a, s) => a + s.used, 0), total: slots.length * cap };
  });
  return { days, times, cap, used: days.reduce((a, d) => a + d.used, 0), total: days.reduce((a, d) => a + d.total, 0) };
}

// ---- Módulos ----
function loadModule(row) { if (row) row.config = JSON.parse(row.config || '{}'); return row; }
const moduleBySlug = (slug, type) => loadModule(db.get('SELECT * FROM modules WHERE slug = ? AND type = ?', slug, type));
const publicUrl = (mod) => `${cfg.baseUrl}/${TYPE_META[mod.type].path}/${mod.slug}`;
function newSlug() {
  for (;;) { const s = randomCode(8).toLowerCase(); if (!db.get('SELECT 1 FROM modules WHERE slug = ?', s)) return s; }
}
async function createModule(user, project, type, title, config, description = '') {
  const mod = { type, config };
  const sheetId = type === 'votacion' ? null
    : await store.createSheet(user.id, project.folder_id, `${title} - Respuestas`, sheetHeaders(mod));
  const r = db.run('INSERT INTO modules (project_id, owner_id, type, slug, title, description, config, sheet_id) VALUES (?,?,?,?,?,?,?,?)',
    project.id, user.id, type, newSlug(), title, description, JSON.stringify(config), sheetId);
  return Number(r.lastInsertRowid);
}

// Plantilla basada en el caso real: confirmación de inscripciones con agenda previa
// (4 días, 9-12 y 14-17 h, franjas de 15 min, 2 cupos por franja = 192 turnos).
const TEMPLATE_INSCRIPCIONES = {
  title: 'Inscripciones a 7.º año',
  description: 'Elegí día y hora para confirmar la inscripción. La atención es únicamente con agenda previa.',
  config: {
    dates: ['2026-12-22', '2026-12-23', '2026-12-28', '2026-12-29'],
    ranges: [{ from: '09:00', to: '12:00' }, { from: '14:00', to: '17:00' }],
    slotMinutes: 15, capacity: 2,
    info: 'Si el estudiante quedó asignado a este liceo y la familia desea solicitar un cambio de centro, debe hacerlo a través del Formulario Único de Cambio de Centro de CODICEN, disponible en www.anep.edu.uy, del 14/12/2026 al 31/01/2027. En ese caso no corresponde confirmar la inscripción.',
    docs: ['Cédula de identidad o pasaporte vigente del estudiante.', 'Cédula de identidad o pasaporte vigente del adulto responsable.',
      'Carné de aptitud física vigente.', 'Informes psicológicos o psicopedagógicos, en caso de contar con ellos.',
      'Si es posible, la Ficha Socioeducativa y la Ficha de Salud Estudiantil impresas y completas (también se pueden completar en el liceo).'],
    links: [],
    fields: [
      { id: 'c1', label: 'Nombre y apellido del estudiante', type: 'text', required: true, options: [] },
      { id: 'c2', label: 'Cédula del estudiante', type: 'text', required: true, options: [] },
      { id: 'c3', label: 'Nombre y apellido del adulto responsable', type: 'text', required: true, options: [] },
      { id: 'c4', label: 'Teléfono de contacto', type: 'tel', required: true, options: [] },
      { id: 'c5', label: 'Correo electrónico', type: 'email', required: false, options: [] },
    ],
  },
};
const DEFAULTS = {
  form: () => ({ fields: [{ id: 'c1', label: 'Nombre y apellido', type: 'text', required: true, options: [] }] }),
  turnos: () => ({ dates: [], ranges: [{ from: '09:00', to: '12:00' }], slotMinutes: 15, capacity: 1, info: '', docs: [], links: [],
    fields: [{ id: 'c1', label: 'Nombre y apellido', type: 'text', required: true, options: [] }, { id: 'c2', label: 'Teléfono de contacto', type: 'tel', required: true, options: [] }] }),
  votacion: () => ({ question: '', options: [], allowBlank: true }),
};
const BLANK = 'Voto en blanco';
function tally(mod) {
  const counts = Object.fromEntries(db.all('SELECT choice, COUNT(*) n FROM ballots WHERE module_id = ? GROUP BY choice', mod.id).map((r) => [r.choice, r.n]));
  const opts = [...(mod.config.options || []), ...(mod.config.allowBlank ? [BLANK] : [])];
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { total, rows: opts.map((o) => ({ option: o, votes: counts[o] || 0, pct: total ? Math.round(((counts[o] || 0) / total) * 1000) / 10 : 0 })) };
}
const voteStats = (mod) => db.get('SELECT COUNT(*) total, COALESCE(SUM(voted),0) voted FROM voters WHERE module_id = ?', mod.id);
const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

module.exports = { FIELD_TYPES, TYPE_META, STATUS, BLANK, DEFAULTS, TEMPLATE_INSCRIPCIONES, nowStamp, dayLabel, str, list,
  sanitizeFields, validateAnswers, sheetHeaders, slotTimes, turnosState, loadModule, moduleBySlug, publicUrl, createModule,
  tally, voteStats, toCsv };
